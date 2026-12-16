'use client'

import { clientInvoicePaymentState } from '@/lib/document-status'

import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { useTheme } from 'next-themes'
import useSWR from 'swr'
import { BellRing, Cloud, HardDrive, Loader2, LogOut, Moon, Plus, RefreshCw, Sun, Unlink, X } from '@/components/ui/icons'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { useConfirmDialog } from '@/components/ui/confirm-dialog'
import dynamic from 'next/dynamic'
import { WorkspaceLoading } from '@/components/ui/workspace-loading'
import { PhotoEditor, ProfilePicture, useProfilePhoto } from '@/components/client-portal/profile-photo'
import { WorkspaceSearch } from '@/components/client-portal/workspace-search'
import { WorkspaceNav } from '@/components/layout/workspace-nav'

import { HomeSection } from '@/components/client-portal/home-section'

import type {
  ClientDoc, ClientNavigationTarget, ClientNotification,
  ClientPortalSession, ClientProject,
} from '@/components/client-portal/types'
import { usePushNotifications } from '@/hooks/use-push-notifications'
import { clearDocumentSession, clientPdfUrl, fetchDocumentPdf } from '@/lib/document-pdf-session'
import { useToast } from '@/hooks/use-toast'
import { getGoogleDriveErrorMessage } from '@/lib/google-drive-feedback'
import { markClientNotificationsRead as saveNotificationReads } from '@/lib/client-notification-mutations'
import { fetchPortalSection } from '@/lib/client-portal-fetch'
import { readClientPortalSession, setClientPortalHint } from '@/lib/portal-login-navigation'
import { invalidateCacheByPrefix } from '@/lib/data-cache'
import { hydrateProjectBudgetFields } from '@/lib/project-budget'
import { cn, getInitials } from '@/lib/utils'

function SectionLoading() {
  return <WorkspaceLoading />
}

const DocumentsBillingSection = dynamic(() => import('@/components/client-portal/documents-billing-section').then(m => m.DocumentsBillingSection), { loading: SectionLoading })
const DocumentViewerSection = dynamic(() => import('@/components/client-portal/documents-billing-section').then(m => m.DocumentViewerSection), { loading: SectionLoading })
const MeetingsSection = dynamic(() => import('@/components/client-portal/meetings-section').then(m => m.MeetingsSection), { loading: SectionLoading })
const NotificationsSection = dynamic(() => import('@/components/client-portal/notifications-section').then(m => m.NotificationsSection), { loading: SectionLoading })
const ProjectsWorkspaceSection = dynamic(() => import('@/components/client-portal/projects-section').then(m => m.ProjectsWorkspaceSection), { loading: SectionLoading })
const SupportSection = dynamic(() => import('@/components/client-portal/support-section').then(m => m.SupportSection), { loading: SectionLoading })

const ALLOWED_TABS = [
  'dashboard', 'projects', 'documents', 'invoices', 'support',
  'workspace-reqs', 'workspace-tasks', 'workspace-files',
  'workspace-reports', 'workspace-approvals', 'meetings',
  'notifications', 'profile', 'quotations', 'sow', 'agreements', 'marketing',
]

function ClientDashboardContent() {
  const { theme, setTheme } = useTheme()
  const { confirm: confirmDialog, ConfirmDialog } = useConfirmDialog()
  const router = useRouter()
  const searchParams = useSearchParams()
  const { toast } = useToast()

  const [session, setSession] = useState<ClientPortalSession | null>(null)
  const photo = useProfilePhoto(session?.id)
  const [sessionReady, setSessionReady] = useState(false)
  const [sessionCheckFailed, setSessionCheckFailed] = useState(false)
  const [sessionCheckAttempt, setSessionCheckAttempt] = useState(0)
  const urlTab = searchParams.get('tab')
  const activeTab = urlTab && ALLOWED_TABS.includes(urlTab) ? urlTab : 'dashboard'
  function setActiveTab(tab: string, target?: ClientNavigationTarget) {
    const url = new URL(window.location.href)
    url.searchParams.set('tab', tab)
    for (const key of ['project', 'doc', 'type', 'approval'] as const) {
      const value = target?.[key]
      if (value) url.searchParams.set(key, value)
      else url.searchParams.delete(key)
    }
    if (url.href !== window.location.href) window.history.pushState(null, '', url)
  }

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)
  const [refreshing, setRefreshing] = useState(false)

  // Document viewer orchestration
  const [selectedDoc, setSelectedDoc] = useState<ClientDoc | null>(null)
  const mainRef = useRef<HTMLElement>(null)
  const projectViewId = activeTab === 'projects' ? searchParams.get('project') : null
  useEffect(() => {
    mainRef.current?.scrollTo(0, 0)
  }, [activeTab, selectedDoc?.id, projectViewId])

  const [pdfRevision, setPdfRevision] = useState(0)
  const [documentLoading, setDocumentLoading] = useState(false)
  const [documentError, setDocumentError] = useState('')
  const [documentRetryKey, setDocumentRetryKey] = useState(0)
  const [submittingAction, setSubmittingAction] = useState(false)

  // Reports showcase tab state
  const [selectedAdsReport, setSelectedAdsReport] = useState<any | null>(null)
  const [loadingAdsReport, setLoadingAdsReport] = useState(false)
  const [clientReportsTab, setClientReportsTab] = useState<'performance' | 'audits'>('performance')

  // Support shell state shared with header/sidebar quick triggers
  const [selectedTicket, setSelectedTicket] = useState<ClientNotification | null>(null)
  const [isSubmitModalOpen, setIsSubmitModalOpen] = useState(false)
  const [pushDismissed, setPushDismissed] = useState(false)
  const [pushReady, setPushReady] = useState(false)
  const logoutPending = useRef(false)
  const [signingOut, setSigningOut] = useState(false)

  // Cloud connections state (Profile tab)
  const [googleConn, setGoogleConn] = useState<any>(null)
  const [actioningConn, setActioningConn] = useState(false)

  const clearPortalState = useCallback(() => {
    setSelectedDoc(null)
    setSelectedTicket(null)
    setSelectedAdsReport(null)
    setGoogleConn(null)
  }, [])

  // ── 1. Session validation ──────────────────────────────────────────────
  useEffect(() => {
    const controller = new AbortController()
    void readClientPortalSession<ClientPortalSession>(controller.signal).then(result => {
      if (controller.signal.aborted) return
      if (result.status === 'verified') {
        setSession(result.session)
        setSessionReady(true)
      } else if (result.status === 'signed-out') {
        setClientPortalHint(null)
        clearPortalState()
        router.replace('/client/login')
      } else {
        setSessionCheckFailed(true)
      }
    })
    return () => controller.abort()
  }, [clearPortalState, router, sessionCheckAttempt])

  useEffect(() => {
    invalidateCacheByPrefix('client_portal_')
  }, [])

  useEffect(() => {
    if (sessionReady && !session) {
      router.push('/client/login')
    }
  }, [session, sessionReady, router])

  // Keyboard shortcuts (`Escape` closes drawer; `N` opens new request when not typing)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && mobileMenuOpen) {
        setMobileMenuOpen(false)
        return
      }
      if (e.key.toLowerCase() === 'n' && !e.metaKey && !e.ctrlKey && !e.altKey) {
        const target = e.target as HTMLElement | null
        const tag = target?.tagName?.toLowerCase()
        if (tag === 'input' || tag === 'textarea' || tag === 'select' || target?.isContentEditable || document.querySelector('[role="dialog"], [role="alertdialog"]')) return
        setActiveTab('support')
        setIsSubmitModalOpen(true)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [mobileMenuOpen])

  // Google Drive connection helpers
  const sessionId = session?.id
  const fetchConnection = useCallback(async () => {
    if (!sessionId) return
    try {
      const res = await fetch('/api/storage/google/connection', {
        cache: 'no-store',
        credentials: 'include',
        headers: { Authorization: `Bearer client:${sessionId}` },
      })
      const data = await res.json()
      setGoogleConn(res.ok && data.connected ? data : null)
    } catch (e) {
      console.error('Error fetching Google connection:', e)
    }
  }, [sessionId])

  const connectedParam = searchParams.get('connected')

  useEffect(() => {
    if (!sessionId) return
    let active = true
    fetch('/api/storage/google/connection', {
      cache: 'no-store',
      credentials: 'include',
      headers: { Authorization: `Bearer client:${sessionId}` },
    })
      .then(async res => ({ ok: res.ok, data: await res.json() }))
      .then(({ ok, data }) => {
        if (active) setGoogleConn(ok && data.connected ? data : null)
      })
      .catch(e => console.error('Error fetching Google connection:', e))
    return () => { active = false }
  }, [sessionId, connectedParam])

  useEffect(() => {
    const connected = searchParams.get('connected')
    const error = searchParams.get('error')
    if (connected === 'true') {
      toast({ title: '✅ Google Drive Connected!', description: 'Your Google account has been successfully linked.' })
      window.history.replaceState({}, '', '/client/dashboard?tab=profile')
    }
    if (error === 'google_oauth_not_configured') {
      toast({ title: '⚠️ Google OAuth Not Configured', description: 'Please contact support to configure Google Client Credentials.', variant: 'destructive' })
      window.history.replaceState({}, '', '/client/dashboard?tab=profile')
    } else if (error) {
      toast({ title: '⚠️ Connection Error', description: getGoogleDriveErrorMessage(error), variant: 'destructive' })
      window.history.replaceState({}, '', '/client/dashboard?tab=profile')
    }
  }, [searchParams, toast])

  const handleConnectGoogle = async () => {
    if (!session?.id) return
    setActioningConn(true)
    try {
      const res = await fetch('/api/storage/google/auth-url', {
        credentials: 'include',
        headers: { Authorization: `Bearer client:${session.id}` },
      })
      const data = await res.json()
      if (res.ok && data.url) window.location.href = data.url
      else toast({ title: 'Connection Failed', description: data.error || 'Failed to get auth URL', variant: 'destructive' })
    } catch (err: any) {
      toast({ title: 'Connection Failed', description: err.message, variant: 'destructive' })
    } finally {
      setActioningConn(false)
    }
  }

  const handleDisconnectGoogle = async () => {
    const confirmed = await confirmDialog({
      title: 'Disconnect Google Drive',
      description: 'Are you sure you want to disconnect your Google Drive account?',
      confirmText: 'Disconnect',
      variant: 'destructive',
    })
    if (!confirmed || !session?.id) return
    setActioningConn(true)
    try {
      const res = await fetch('/api/storage/google/connection', {
        method: 'DELETE',
        headers: { Authorization: `Bearer client:${session.id}` },
      })
      if (res.ok) {
        setGoogleConn(null)
        try { localStorage.setItem('netgain-drive-connection-changed', String(Date.now())) } catch { /* the files view also rechecks on focus */ }
        toast({ title: 'Disconnected successfully', description: 'Your Google Drive account has been disconnected.' })
      } else {
        const data = await res.json()
        toast({ title: 'Disconnection Failed', description: data.error || 'Could not disconnect account', variant: 'destructive' })
      }
    } catch (err: any) {
      toast({ title: 'Disconnection Failed', description: err.message, variant: 'destructive' })
    } finally {
      setActioningConn(false)
    }
  }

  const handleRefreshGoogle = async () => {
    if (!session?.id) return
    setActioningConn(true)
    try {
      const res = await fetch('/api/storage/google/connection', {
        method: 'POST',
        headers: { Authorization: `Bearer client:${session.id}` },
      })
      const data = await res.json()
      if (res.ok && data.success) {
        toast({ title: 'Connection Refreshed', description: 'Google Drive connection status and storage usage refreshed successfully.' })
        await fetchConnection()
      } else {
        toast({ title: 'Refresh Failed', description: data.error || 'Could not refresh connection', variant: 'destructive' })
      }
    } catch (err: any) {
      toast({ title: 'Refresh Failed', description: err.message, variant: 'destructive' })
    } finally {
      setActioningConn(false)
    }
  }

  // Web Push notifications
  const { permission: pushPermission, isSupported: pushSupported, isRegistering: pushRegistering, requestPermission: requestPushPermission, unsubscribe: unsubscribePush } = usePushNotifications({
    userType: 'client',
    userId: session?.email || '',
    clientCompany: session?.company || '',
    enabled: !!session?.email,
  })

  useEffect(() => {
    if (pushSupported && pushPermission === 'default' && session?.email) {
      const timer = setTimeout(() => setPushReady(true), 2500)
      return () => clearTimeout(timer)
    }
  }, [pushSupported, pushPermission, session?.email])

  const showPushBanner = Boolean(pushReady && !pushDismissed && pushSupported && pushPermission === 'default' && session?.email)
  const setShowPushBanner = (visible: boolean) => setPushDismissed(!visible)

  const handleEnableClientPush = async () => {
    const granted = await requestPushPermission()
    setPushDismissed(true)
    if (granted) toast({ title: '🔔 Notifications enabled', description: 'You’ll get alerts when documents are shared or requirements are added.' })
  }

  // ── 2. Independent Section Loaders (never block unrelated sections) ───────
  const handleUnauthorizedResponse = useCallback(() => {
    setSession(null)
    clearPortalState()
    router.replace('/client/login')
  }, [clearPortalState, router])

  // 2a. Core documents and projects (session is already verified)
  const clientId = session?.clientId
  const fetchCoreDocsAndProjects = useCallback(async () => {
    if (!clientId) return null
    const coreResponse = await fetch('/api/client/documents', { credentials: 'include', cache: 'no-store' })
    if (coreResponse.status === 401 || coreResponse.status === 403) {
      handleUnauthorizedResponse()
      throw new Error('Session expired')
    }
    if (!coreResponse.ok) throw new Error('Unable to load documents and projects.')
    const core: Record<string, { data: any[]; error?: string }> = await coreResponse.json()

    const matchDoc = (doc: any) => doc.client_id === clientId
    const sectionErrors: string[] = []
    for (const [section, tabs] of [
      [core.quotations, ['quotations', 'documents']],
      [core.sows, ['sow', 'documents']],
      [core.agreements, ['agreements', 'documents']],
      [core.invoices, ['invoices']],
      [core.marketing_reports, ['marketing', 'documents']],
      [core.projects, ['projects', 'workspace-reqs', 'workspace-tasks', 'workspace-files', 'workspace-reports', 'workspace-approvals']],
    ] as const) {
      if (!section || section.error || !Array.isArray(section.data)) sectionErrors.push(...tabs)
    }

    const tokenMap = new Map<string, string>()
    if (core.tokens?.data) {
      core.tokens.data.forEach((t: any) => tokenMap.set(`${t.document_type}_${t.document_id}`, t.token))
    }

    const combined: ClientDoc[] = []
      ; (core.quotations?.data || []).filter(matchDoc).filter(q => q.published && q.visibility_status !== 'hidden').forEach(q => combined.push({
        id: q.id, docId: q.doc_id, type: 'Quotation', title: q.project_title || 'Service Quotation', amount: Number(q.amount) || 0, status: q.status || 'published', date: q.created || q.created_at?.slice(0, 10), token: tokenMap.get(`Quotation_${q.id}`) || null, raw: q, published_version: q.published_version || 1, published_at: q.published_at || q.created_at, viewed_at: q.viewed_at, downloaded_at: q.downloaded_at, signed_at: q.signed_at, visibility_status: q.visibility_status || 'visible',
      }))
      ; (core.sows?.data || []).filter(matchDoc).filter(s => s.published && s.visibility_status !== 'hidden').forEach(s => combined.push({
        id: s.id, docId: s.doc_id, type: 'SOW', title: s.project || 'Scope of Work', amount: Number(s.value) || 0, status: s.status || 'published', date: s.created || s.created_at?.slice(0, 10), token: tokenMap.get(`SOW_${s.id}`) || null, raw: s, published_version: s.published_version || 1, published_at: s.published_at || s.created_at, viewed_at: s.viewed_at, downloaded_at: s.downloaded_at, signed_at: s.signed_at, visibility_status: s.visibility_status || 'visible',
      }))
      ; (core.agreements?.data || []).filter(matchDoc).filter(a => a.published && a.visibility_status !== 'hidden').forEach(a => combined.push({
        id: a.id, docId: a.doc_id, type: 'Agreement', title: a.type || 'Service Agreement', amount: Number(a.value) || 0, status: a.status || 'published', date: a.created || a.created_at?.slice(0, 10), token: tokenMap.get(`Agreement_${a.id}`) || null, raw: a, published_version: a.published_version || 1, published_at: a.published_at || a.created_at, viewed_at: a.viewed_at, downloaded_at: a.downloaded_at, signed_at: a.signed_at, visibility_status: a.visibility_status || 'visible',
      }))
      ; (core.invoices?.data || []).filter(matchDoc).filter(i => i.published && i.visibility_status !== 'hidden').forEach(i => combined.push({
        id: i.id, docId: i.doc_id, type: 'Invoice', title: `Tax Invoice — ${i.doc_id}`, amount: Number(i.amount) || 0, status: i.status || 'published', date: i.created || i.created_at?.slice(0, 10), token: tokenMap.get(`Invoice_${i.id}`) || null, raw: i, published_version: i.published_version || 1, published_at: i.published_at || i.created_at, viewed_at: i.viewed_at, downloaded_at: i.downloaded_at, signed_at: i.signed_at, visibility_status: i.visibility_status || 'visible',
      }))
      ; (core.marketing_reports?.data || []).filter(matchDoc).filter(r => r.published && r.visibility_status !== 'hidden').forEach(r => {
        let titleVal = 'Marketing Performance Report'
        try { const parsed = JSON.parse(r.title); if (parsed?.period) titleVal = `Marketing Report — ${parsed.period}` } catch { }
        combined.push({
          id: r.id, docId: r.doc_id, type: 'Marketing', title: titleVal, amount: 0, status: r.status || 'published', date: r.created || r.created_at?.slice(0, 10), token: null, raw: r, published_version: r.published_version || 1, published_at: r.published_at || r.created_at, viewed_at: r.viewed_at, downloaded_at: r.downloaded_at, signed_at: r.signed_at, visibility_status: r.visibility_status || 'visible',
        })
      })

    const timelineByDoc = new Map<string, any[]>()
    for (const entry of core.timeline?.data || []) {
      const key = JSON.stringify([entry.document_type, entry.document_id])
      const events = timelineByDoc.get(key) || []
      events.push(entry)
      timelineByDoc.set(key, events)
    }
    for (const doc of combined) {
      doc.raw.documentTimeline = timelineByDoc.get(JSON.stringify([doc.type, doc.id])) || []
    }

    const matchedProjects: ClientProject[] = (core.projects?.data || []).filter(matchDoc).map((p: any) => {
      let extra: any = { type: 'Web Development', budget: 0, spent: 0, timeline: '', progress: 0, milestones: [] as string[], pm: 'Netgain Team', currentStage: '', sprintGoal: '' }
      if (p.stack) { try { extra = { ...extra, ...JSON.parse(p.stack) } } catch { extra.pm = p.stack } }
      const budgetInfo = hydrateProjectBudgetFields(extra, Number(extra.budget) || 0, Number(extra.spent) || 0)
      return {
        id: p.id,
        docId: p.doc_id,
        title: p.title,
        client: p.client,
        type: extra.type,
        stack: p.stack || 'Custom Stack',
        status: p.status || 'active',
        created: p.created_at,
        history: Array.isArray(p.history) ? p.history : [],
        progress: Number(extra.progress) || 0,
        milestones: Array.isArray(extra.milestones) ? extra.milestones : [],
        budget: budgetInfo.budget,
        spent: budgetInfo.spent,
        budgetMode: budgetInfo.budgetMode,
        monthlyBudgets: budgetInfo.monthlyBudgets,
        timeline: extra.timeline,
        pm: extra.pm,
        currentStage: extra.currentStage || '',
        sprintGoal: extra.sprintGoal || '',
      }
    })

    const coreDocsIncomplete = [core.quotations, core.sows, core.agreements, core.invoices, core.projects].some(
      s => !s || s.error || !Array.isArray(s.data)
    )

    return { docs: combined, projects: matchedProjects, sectionErrors, coreDocsIncomplete }
  }, [clientId, handleUnauthorizedResponse])

  const {
    data: coreData,
    error: coreSwrError,
    isLoading: coreLoading,
    mutate: mutateCore,
  } = useSWR(
    session?.clientId ? ['client_core_docs', session.clientId, session.email] : null,
    fetchCoreDocsAndProjects,
    { revalidateOnFocus: true, dedupingInterval: 30000 }
  )

  const docs = useMemo(() => coreData?.docs || [], [coreData])
  const projects = useMemo(() => coreData?.projects || [], [coreData])
  // Public portal settings are used by payment and meeting views, not needed
  // to paint the overview. Fetch independently of documents and projects.
  const { data: settingsData, mutate: mutateSettings } = useSWR(
    session?.clientId ? ['client_public_settings', session.clientId] : null,
    () => fetchPortalSection('/api/settings', { credentials: 'include' }),
    { revalidateOnFocus: true, dedupingInterval: 60000 }
  )
  const companySettings = settingsData?.error ? null : settingsData ?? null
  const loading = Boolean(sessionReady && session && coreLoading && !coreData && !coreSwrError)
  const loadFailed = Boolean(coreSwrError)
  const realtimeConnected = Boolean(coreData && !coreSwrError)

  // 2b. Independent Notifications & Support section
  const {
    data: notifData,
    error: notificationsLoadError,
    isLoading: notifLoading,
    mutate: mutateNotifications,
  } = useSWR(
    session?.clientId ? ['client_notifications', session.clientId] : null,
    async () => {
      const result = await fetchPortalSection('/api/client/notifications')
      if (result.error || !Array.isArray(result.data)) throw new Error('Notifications unavailable')
      return result
    },
    { revalidateOnFocus: true, dedupingInterval: activeTab === 'support' ? 3000 : 30000,
      refreshInterval: activeTab === 'support' ? 15000 : 0 }
  )

  const notifications: ClientNotification[] = useMemo(
    // Support stores the team's read flag. The client's own messages are not new alerts.
    () => (notifData?.data || []).map((row: ClientNotification) =>
      row.type === 'support' && !row.is_read ? { ...row, is_read: true } : row),
    [notifData]
  )
  const notifError = notificationsLoadError ? 'Notifications unavailable' : null

  // 2c. Independent Meetings section
  const {
    data: meetingsData,
    isLoading: meetingsLoading,
    mutate: mutateMeetings,
  } = useSWR(
    session?.clientId ? ['client_meetings', session.clientId] : null,
    () => fetchPortalSection('/api/client/meetings'),
    { revalidateOnFocus: true, dedupingInterval: 30000 }
  )

  const workspaceMeetings: any[] = useMemo(
    () => (meetingsData && Array.isArray(meetingsData.data) ? meetingsData.data : []),
    [meetingsData]
  )
  const meetingsError = meetingsData && (meetingsData.error || !Array.isArray(meetingsData.data))
    ? (meetingsData.error || 'Meetings unavailable')
    : null

  // 2d. Independent Ads Reports Showcase section (never blocks Billing/Support/Documents)
  const {
    data: adsData,
    isLoading: adsLoading,
    mutate: mutateAdsReports,
  } = useSWR(
    session?.clientId ? ['client_ads_reports', session.clientId] : null,
    () => fetchPortalSection('/api/ads/client/reports', {
      headers: session?.token ? { Authorization: `Bearer ${session.token}` } : {},
      credentials: 'include',
    }),
    { revalidateOnFocus: true, dedupingInterval: 30000 }
  )

  const adsReports: any[] = useMemo(
    () => (adsData && Array.isArray(adsData.reports) ? adsData.reports : []),
    [adsData]
  )
  const activeAdsReport = useMemo(
    () => (selectedAdsReport && adsReports.some(r => r.id === selectedAdsReport.id) ? selectedAdsReport : null),
    [selectedAdsReport, adsReports]
  )
  const adsError = adsData && (adsData.error || !Array.isArray(adsData.reports))
    ? (adsData.error || 'Performance reports unavailable')
    : null

  // 2e. Independent Project Workspace section (gated on having projects)
  const {
    data: workspaceData,
    isLoading: workspaceLoading,
    mutate: mutateWorkspace,
  } = useSWR(
    session?.clientId && projects.length > 0 ? ['client_workspace', session.clientId] : null,
    () => fetchPortalSection('/api/client/workspace', { credentials: 'include' }),
    { revalidateOnFocus: true, dedupingInterval: 30000 }
  )

  const workspaceRequirements: any[] = useMemo(() => (workspaceData && !workspaceData.error ? workspaceData.project_requirements?.data || [] : []), [workspaceData])
  const workspaceSubmissions: any[] = useMemo(() => (workspaceData && !workspaceData.error ? workspaceData.project_requirement_submissions?.data || [] : []), [workspaceData])
  const workspaceFiles: any[] = useMemo(() => (workspaceData && !workspaceData.error ? workspaceData.project_files?.data || [] : []), [workspaceData])
  const workspaceLinks: any[] = useMemo(() => (workspaceData && !workspaceData.error ? workspaceData.project_links?.data || [] : []), [workspaceData])
  const workspaceReports: any[] = useMemo(() => (workspaceData && !workspaceData.error ? workspaceData.project_reports?.data || [] : []), [workspaceData])
  const workspaceTimeline: any[] = useMemo(
    () => (workspaceData && !workspaceData.error ? workspaceData.project_activity_timeline?.data || [] : []).filter((item: any) => {
      const act = (item.action || '').toLowerCase()
      const notes = (item.notes || '').toLowerCase()
      if (act.includes('internal note') || act.includes('risk') || act.includes('dependency') || act.includes('work log')) return false
      if (notes.includes('cost ₹') || notes.includes('internal only')) return false
      return true
    }),
    [workspaceData]
  )
  const workspaceApprovals: any[] = useMemo(() => (workspaceData && !workspaceData.error ? workspaceData.project_approvals?.data || [] : []), [workspaceData])
  const workspaceMilestones: any[] = useMemo(() => (workspaceData && !workspaceData.error ? workspaceData.project_milestones?.data || [] : []), [workspaceData])
  const workspaceTasks: any[] = useMemo(() => (workspaceData && !workspaceData.error ? workspaceData.project_tasks?.data || [] : []), [workspaceData])
  const workspaceAnnouncements: any[] = useMemo(() => (workspaceData && !workspaceData.error ? workspaceData.project_announcements?.data || [] : []), [workspaceData])

  const workspaceHasError = Boolean(
    projects.length > 0 &&
    workspaceData &&
    (workspaceData.error ||
      ['project_requirements', 'project_files', 'project_links', 'project_reports',
        'project_activity_timeline', 'project_approvals', 'project_milestones', 'project_tasks',
        'project_announcements', 'project_requirement_submissions'].some(
          t => !Array.isArray(workspaceData[t]?.data) || workspaceData[t]?.error
        ))
  )
  const workspaceError = workspaceHasError ? (workspaceData?.error || 'Workspace details could not be loaded.') : null

  const refreshAllSections = useCallback(async (isRefresh = false, silent = false) => {
    if (isRefresh && !silent) setRefreshing(true)
    await Promise.all([
      mutateCore(),
      isRefresh && !silent ? mutateSettings() : Promise.resolve(),
      mutateNotifications(),
      mutateMeetings(),
      mutateAdsReports(),
      projects.length > 0 ? mutateWorkspace() : Promise.resolve(),
    ])
    if (isRefresh && !silent) setRefreshing(false)
  }, [mutateCore, mutateNotifications, mutateMeetings, mutateAdsReports, mutateWorkspace, projects.length])

  // Periodic background refresh
  useEffect(() => {
    if (!session) return
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') void refreshAllSections(true, true)
    }, 30000)
    return () => window.clearInterval(timer)
  }, [session, refreshAllSections])

  // ── 3. Document navigation & approval deep-link restoration ────────────
  const openDoc = useCallback((doc: ClientDoc) => {
    setActiveTab(doc.type === 'Invoice' ? 'invoices' : 'documents', { doc: doc.id, type: doc.type })
  }, [])

  const openedDocument = useRef('')
  useEffect(() => {
    const id = searchParams.get('doc')
    const type = searchParams.get('type')
    const target = id && ['documents', 'invoices'].includes(searchParams.get('tab') || '')
      ? docs.find(doc => doc.id === id && doc.type === type) : undefined
    if (!target) {
      openedDocument.current = ''
      // eslint-disable-next-line react-hooks/set-state-in-effect -- Preserves synchronous URL restoration verified by scripts/check-client-navigation.cjs
      setSelectedDoc(null)
      return
    }
    const key = JSON.stringify([session?.clientId, target.type, target.id])
    if (openedDocument.current === key) return
    openedDocument.current = key
    setSelectedDoc(target)
    setDocumentLoading(true)
    setDocumentError('')
    setDocumentRetryKey(0)
  }, [searchParams, docs, session?.clientId])

  const selectedProjectId = useMemo(() => {
    const projectParam = searchParams.get('project')
    if (projectParam && projects.some(p => p.id === projectParam)) return projectParam
    // The reports filter offers All Projects. Other views need one current project.
    if (activeTab === 'workspace-reports') return null
    const approvalParam = searchParams.get('approval')
    if (approvalParam) {
      const targetApproval = workspaceApprovals.find(a => a.id === approvalParam && projects.some(p => p.id === a.project_id))
      if (targetApproval) return targetApproval.project_id
    }
    return projects[0]?.id || null
  }, [searchParams, projects, workspaceApprovals, activeTab])

  // ── 4. Document & Payment Workflow Actions ───────────────────────────────
  useEffect(() => () => clearDocumentSession(), [sessionId])
  const handleDownloadPdf = useCallback(async (doc: ClientDoc) => {
    try {
      const result = await fetchDocumentPdf(clientPdfUrl(doc) + '&download=1')
      if (!result.ok) throw new Error()
      const link = document.createElement('a')
      link.href = URL.createObjectURL(await result.blob())
      link.download = (doc.docId || doc.type) + '.pdf'
      link.click()
      setTimeout(() => URL.revokeObjectURL(link.href), 1000)
    } catch {
      toast({title:'Could not download this document',variant:'destructive'})
    }
  }, [toast])

  const printDocument = () => {
    const iframe = document.getElementById('doc-viewer-iframe') as HTMLIFrameElement
    if (iframe?.contentWindow) {
      try {
        iframe.contentWindow.focus()
        iframe.contentWindow.print()
      } catch {
        window.print()
      }
    } else {
      window.print()
    }
  }

  const patchCachedDoc = useCallback((matcher: (d: ClientDoc) => boolean, updater: (d: ClientDoc) => ClientDoc) => {
    void mutateCore(prev => prev ? { ...prev, docs: prev.docs.map(d => (matcher(d) ? updater(d) : d)) } : prev, false)
  }, [mutateCore])

  const handleApproveDoc = async () => {
    if (!selectedDoc) return
    const docSnap = selectedDoc
    setSubmittingAction(true)
    patchCachedDoc(
      d => d.id === docSnap.id && d.type === docSnap.type,
      d => ({ ...d, status: 'approved', raw: { ...d.raw, status: 'approved' } })
    )
    setSelectedDoc(prev => prev ? { ...prev, status: 'approved', raw: { ...prev.raw, status: 'approved' } } : null)
    setPdfRevision(r => r + 1)
    try {
      const response = await fetch('/api/document-actions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'approve', id: docSnap.id, type: docSnap.type }),
      })
      const result = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error(result.error || 'Unable to approve quotation')
      toast({ title: 'Document Approved', description: 'Thank you for your approval.' })
      await mutateCore()
    } catch (err: any) {
      patchCachedDoc(d => d.id === docSnap.id && d.type === docSnap.type, () => docSnap)
      setSelectedDoc(docSnap)
      toast({ title: 'Approval Failed', description: err.message || 'An error occurred during approval.', variant: 'destructive' })
    } finally {
      setSubmittingAction(false)
    }
  }

  const handleDeclineDoc = async () => {
    if (!selectedDoc) return
    const docSnap = selectedDoc
    const confirmed = await confirmDialog({
      title: 'Decline Document',
      description: `Are you sure you want to decline "${docSnap.title}"?`,
      confirmText: 'Decline Document',
      variant: 'destructive',
    })
    if (!confirmed) return
    setSubmittingAction(true)
    patchCachedDoc(d => d.id === docSnap.id && d.type === docSnap.type, d => ({ ...d, status: 'rejected' }))
    setSelectedDoc(prev => prev ? { ...prev, status: 'rejected' } : null)
    setPdfRevision(r => r + 1)
    try {
      const response = await fetch('/api/document-actions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'reject', id: docSnap.id, type: docSnap.type }),
      })
      if (!response.ok) throw new Error((await response.json()).error || 'Unable to decline document')
      toast({ title: 'Document Declined' })
      await mutateCore()
    } catch (e: any) {
      patchCachedDoc(d => d.id === docSnap.id && d.type === docSnap.type, () => docSnap)
      setSelectedDoc(docSnap)
      toast({ title: 'Action Failed', description: e.message, variant: 'destructive' })
    } finally {
      setSubmittingAction(false)
    }
  }

  const handleRequestRevision = async (noteText: string): Promise<boolean> => {
    if (!selectedDoc || !noteText.trim()) return false
    const docSnap = selectedDoc
    setSubmittingAction(true)
    const updatedHistory = [
      ...(docSnap.raw.history || []),
      { date: new Date().toISOString().split('T')[0], action: `Client requested changes: "${noteText}"` },
    ]
    const updatedDoc: ClientDoc = {
      ...docSnap,
      status: 'needs revision',
      raw: { ...docSnap.raw, status: 'needs revision', history: updatedHistory },
    }
    patchCachedDoc(d => d.id === docSnap.id && d.type === docSnap.type, () => updatedDoc)
    setSelectedDoc(updatedDoc)
    setPdfRevision(r => r + 1)

    try {
      const response = await fetch('/api/document-actions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'request_revision', id: docSnap.id, type: docSnap.type, notes: noteText }),
      })
      if (!response.ok) throw new Error((await response.json()).error || 'Unable to request revision')
      toast({ title: 'Revision Requested', description: 'Your request has been sent to our team.' })
      await mutateCore()
      return true
    } catch (err: any) {
      patchCachedDoc(d => d.id === docSnap.id && d.type === docSnap.type, () => docSnap)
      setSelectedDoc(docSnap)
      toast({ title: 'Error', description: err.message, variant: 'destructive' })
      return false
    } finally {
      setSubmittingAction(false)
    }
  }

  const handleSubmitSignature = async ({
    signerName,
    sigType,
    savedDrawData,
    selectedFont,
    signingAgreed,
  }: {
    signerName: string
    sigType: 'draw' | 'type'
    savedDrawData: string | null
    selectedFont: string
    signingAgreed: boolean
  }): Promise<boolean> => {
    if (!selectedDoc) return false
    const docSnap = selectedDoc
    setSubmittingAction(true)
    try {
      const response = await fetch('/api/sign-document', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: docSnap.id,
          type: docSnap.type,
          clientName: signerName,
          company: session?.company,
          email: session?.email,
          phone: session?.phone,
          signatureType: sigType === 'draw' ? 'drawn' : 'typed',
          signatureImage: sigType === 'draw' ? savedDrawData : null,
          signatureText: sigType === 'type' ? signerName : null,
          signatureFont: selectedFont,
          agreementAccepted: signingAgreed,
        }),
      })
      const result = await response.json()
      if (!response.ok) throw new Error(result.error || 'Unable to sign document')
      const { signedAt, verificationId } = result
      const finalDocRecord = { ...docSnap.raw, status: 'signed', signed_at: signedAt, is_locked: true, signed_by: signerName }
      const signedDocState: ClientDoc = {
        ...docSnap,
        status: 'signed',
        signed_at: signedAt,
        raw: finalDocRecord,
      }
      patchCachedDoc(d => d.id === docSnap.id && d.type === docSnap.type, () => signedDocState)
      setSelectedDoc(signedDocState)
      setPdfRevision(r => r + 1)
      toast({ title: 'Document Signed & Approved!', description: `Verification ID: ${verificationId}` })
      void mutateCore()
      return true
    } catch (err: any) {
      toast({ title: 'Signing Failed', description: err.message, variant: 'destructive' })
      return false
    } finally {
      setSubmittingAction(false)
    }
  }

  const handleRazorpayPayment = async (doc: ClientDoc) => {
    try {
      const loaded = await new Promise<boolean>((resolve) => {
        if ((window as any).Razorpay) return resolve(true)
        const script = document.createElement('script')
        script.src = 'https://checkout.razorpay.com/v1/checkout.js'
        script.onload = () => resolve(true)
        script.onerror = () => resolve(false)
        document.body.appendChild(script)
      })
      if (!loaded) {
        toast({ title: 'Payment Failed', description: 'Razorpay SDK failed to load. Are you online?', variant: 'destructive' })
        return
      }
      toast({ title: 'Initializing Payment...' })
      const orderRes = await fetch('/api/razorpay/create-order', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          invoiceId: doc.docId,
          amount: doc.amount,
          currency: companySettings?.payment?.currency || 'INR',
        }),
      })
      const orderData = await orderRes.json().catch(() => ({}))
      if (!orderRes.ok) throw new Error(orderData.error || 'Failed to create order')

      const razorpayKey = String(orderData.keyId || companySettings?.payment?.razorpayKeyId || '').trim()
      if (!razorpayKey) throw new Error('Razorpay Key ID is not configured in settings')

      const paymentObject = new (window as any).Razorpay({
        key: razorpayKey,
        amount: orderData.amount,
        currency: orderData.currency,
        name: companySettings?.company?.name || 'Netgain Studio',
        description: `Payment for Invoice ${doc.docId}`,
        order_id: orderData.orderId,
        handler: async (response: any) => {
          toast({ title: 'Processing Payment...' })
          try {
            const verifyRes = await fetch('/api/razorpay/verify', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                razorpay_payment_id: response.razorpay_payment_id,
                razorpay_order_id: response.razorpay_order_id,
                razorpay_signature: response.razorpay_signature,
                invoiceId: doc.docId,
              }),
            })
            if (verifyRes.ok) {
              const paidAtIso = new Date().toISOString()
              toast({ title: '✅ Payment Successful!', description: 'Your invoice has been marked as paid.' })
              patchCachedDoc(d => d.id === doc.id && d.type === doc.type, d => ({ ...d, status: 'paid', raw: { ...d.raw, status: 'paid', paid_at: paidAtIso } }))
              if (selectedDoc?.id === doc.id) {
                setSelectedDoc({ ...doc, status: 'paid', raw: { ...doc.raw, status: 'paid', paid_at: paidAtIso } })
              }
              setPdfRevision(r => r + 1)
              void refreshAllSections(true, true)
            } else {
              const verifyData = await verifyRes.json().catch(() => ({}))
              toast({ title: 'Payment Verification Failed', description: verifyData.error || 'Verification failed', variant: 'destructive' })
            }
          } catch {
            toast({ title: 'Payment Error', description: 'Could not verify payment', variant: 'destructive' })
          }
        },
        prefill: { name: session?.name || '', email: session?.email || '', contact: session?.phone || '' },
        theme: { color: '#D4AF37' },
      })
      paymentObject.on('payment.failed', (resp: any) => {
        toast({ title: 'Payment Failed', description: resp.error.description, variant: 'destructive' })
      })
      paymentObject.open()
    } catch (err: any) {
      toast({ title: 'Payment Error', description: err.message, variant: 'destructive' })
    }
  }

  const handleViewAdsReport = async (reportId: string) => {
    setLoadingAdsReport(true)
    try {
      const res = await fetch(`/api/ads/client/reports/${reportId}`, {
        headers: session?.token ? { Authorization: `Bearer ${session.token}` } : {},
        credentials: 'include',
        cache: 'no-store',
      })
      const data = await res.json()
      if (res.ok && data.report) {
        setSelectedAdsReport(data.report)
      } else {
        if (res.status === 404) {
          void mutateAdsReports(prev => prev && Array.isArray(prev.reports) ? { ...prev, reports: prev.reports.filter((r: any) => r.id !== reportId) } : prev, false)
        }
        toast({ title: 'Unable to Load Report', description: data.error || 'Could not load report dashboard.', variant: 'destructive' })
      }
    } catch (err: any) {
      toast({ title: 'Error', description: err.message, variant: 'destructive' })
    } finally {
      setLoadingAdsReport(false)
    }
  }

  const updateReadNotifications = async (ids: string[]) => {
    try {
      await saveNotificationReads(ids, confirmed => {
        const readIds = new Set(confirmed)
        void mutateNotifications(prev => prev && Array.isArray(prev.data)
          ? { ...prev, data: prev.data.map((note: ClientNotification) => readIds.has(note.id) ? { ...note, is_read: true } : note) }
          : prev, false)
      })
    } catch {
      void mutateNotifications()
      toast({ title: 'Could not mark notifications read', description: 'Please try again.', variant: 'destructive' })
    }
  }

  const markClientNotificationRead = (notifId: string) => updateReadNotifications([notifId])
  const markAllClientNotificationsRead = () => updateReadNotifications(notifications.filter(note => !note.is_read).map(note => note.id))

  const handleLogout = async () => {
    if (logoutPending.current) return
    logoutPending.current = true
    setSigningOut(true)
    try {
      void unsubscribePush()
      const response = await fetch('/api/client/login', {
        method: 'DELETE', credentials: 'same-origin', cache: 'no-store',
      })
      if (!response.ok) throw new Error('Sign-out failed')
      setClientPortalHint(null)
      clearPortalState()
      window.location.replace('/client/login')
    } catch {
      logoutPending.current = false
      setSigningOut(false)
      toast({ title: 'Could not sign out', description: 'Your session is still open. Please try again.', variant: 'destructive' })
    }
  }

  const navigationItems = [
    { id: 'dashboard', label: 'Home', icon: 'home' as const },
    { id: 'projects', label: 'Projects', icon: 'folder' as const, badge: projects.length },
    { id: 'documents', label: 'Documents', icon: 'document' as const, badge: docs.filter(d => d.type !== 'Invoice').length },
    { id: 'invoices', label: 'Billing', icon: 'wallet' as const, badge: docs.filter(d => d.type === 'Invoice').length },
    { id: 'support', label: 'Support', icon: 'support' as const, badge: notifications.filter(n => n.type === 'support' && n.status === 'waiting_for_client').length },
    { id: 'workspace-reqs', label: 'Requirements', icon: 'tasks' as const },
    { id: 'workspace-approvals', label: 'Client approvals', icon: 'approve' as const },
    { id: 'workspace-files', label: 'Project files', icon: 'files' as const },
    ...((adsReports.length || workspaceReports.some(r => r.visibility === 'Published to Client') || adsLoading || Boolean(adsError))
      ? [{ id: 'workspace-reports', label: 'Reports', icon: 'chart' as const }]
      : []),
    { id: 'meetings', label: 'Meetings', icon: 'calendar' as const },
    { id: 'notifications', label: 'Notifications', icon: 'bell' as const, badge: notifications.filter(n => !n.is_read).length },
    { id: 'profile', label: 'Company profile', icon: 'business' as const },
  ]

  const destinations = navigationItems.map(item => ({
    ...item,
    active: activeTab === item.id || (item.id === 'documents' && ['sow', 'agreements', 'quotations'].includes(activeTab)),
    onSelect: () => {
      setActiveTab(item.id)
      setSelectedDoc(null)
      setSelectedAdsReport(null)
    },
  }))

  const tabDocs = useMemo(() => {
    return docs.filter(d => {
      if (activeTab === 'quotations') return d.type === 'Quotation'
      if (activeTab === 'sow') return d.type === 'SOW'
      if (activeTab === 'agreements') return d.type === 'Agreement'
      if (activeTab === 'invoices') return d.type === 'Invoice'
      if (activeTab === 'marketing') return d.type === 'Marketing'
      if (activeTab === 'documents') return d.type !== 'Invoice'
      return false
    })
  }, [docs, activeTab])

  const clientSupportTickets = useMemo(() => notifications.filter(n => n.type === 'support'), [notifications])

  const homeSectionHasErrors = Boolean(
    loadFailed ||
    coreData?.sectionErrors?.length ||
    notifError ||
    meetingsError ||
    adsError ||
    workspaceError
  )

  const coreDocsTabError = loadFailed || Boolean(coreData?.sectionErrors?.includes(activeTab))
    ? 'This section could not be loaded.'
    : null

  const statsSummary = {
    pendingQuotations: docs.filter(d => d.type === 'Quotation' && !['completed', 'signed', 'rejected'].includes(d.status.toLowerCase())).length,
    pendingAgreements: docs.filter(d => d.type === 'Agreement' && !['completed', 'signed', 'rejected'].includes(d.status.toLowerCase())).length,
    pendingSignatures: docs.filter(d =>
      ['Quotation', 'Agreement', 'SOW'].includes(d.type)
      && !d.signed_at
      && ['sent', 'published', 'viewed', 'pending'].includes(d.status.toLowerCase())
    ).length,
    unpaidInvoices: docs.filter(d => d.type === 'Invoice' && clientInvoicePaymentState({ ...d.raw, status: d.status, signed_at: d.signed_at }) === 'unpaid').length,
    activeProjects: projects.filter(p => p.status?.toLowerCase() === 'active').length,
    latestNotifications: notifications.filter(n => !n.is_read).length,
  }

  if (sessionCheckFailed && !sessionReady) {
    return (
      <div role="alert" className="min-h-screen bg-background text-foreground flex flex-col justify-center items-center gap-4">
        <p>We couldn’t check your session. Please try again.</p>
        <Button onClick={() => {
          setSessionCheckFailed(false)
          setSessionCheckAttempt(attempt => attempt + 1)
        }}>Retry</Button>
      </div>
    )
  }

  if (!sessionReady || !session) {
    return (
      <div role="status" className="min-h-screen bg-background text-foreground flex flex-col justify-center items-center gap-4">
        <Loader2 className="h-10 w-10 animate-spin text-primary" />
        <span className="sr-only">Opening your client portal</span>
      </div>
    )
  }

  const currentDoc = selectedDoc ? (docs.find(d => d.id === selectedDoc.id && d.type === selectedDoc.type) || selectedDoc) : null
  const isDocListTab = ['quotations', 'sow', 'agreements', 'invoices', 'marketing', 'documents'].includes(activeTab)
  const isProjectWorkspaceTab = ['projects', 'workspace-reqs', 'workspace-tasks', 'workspace-files', 'workspace-reports', 'workspace-approvals'].includes(activeTab)
  const showCoreLoading = loading && (activeTab === 'dashboard' || isDocListTab || isProjectWorkspaceTab)

  return (
    <>
      {showPushBanner && (
        <div className="fixed bottom-24 md:bottom-4 left-1/2 -translate-x-1/2 z-50 animate-in slide-in-from-bottom-4 duration-300 w-[calc(100vw-32px)] max-w-sm">
          <div className="flex items-center gap-3 bg-card border border-border/80 shadow-xl rounded-2xl px-4 py-3">
            <div className="flex-shrink-0 h-9 w-9 rounded-full bg-primary/10 flex items-center justify-center">
              <BellRing className="h-4 w-4 text-primary animate-pulse" />
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-[13px] font-semibold text-foreground leading-tight">Enable notifications</p>
              <p className="text-[11px] text-muted-foreground leading-snug mt-0.5">Get instant alerts when documents are shared with you</p>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              <Button onClick={handleEnableClientPush} disabled={pushRegistering}>
                {pushRegistering ? 'Enabling...' : 'Enable'}
              </Button>
              <Button type="button" variant="ghost" size="icon" aria-label="Dismiss notification prompt" className="text-muted-foreground hover:text-foreground hover:bg-accent/50" onClick={() => setShowPushBanner(false)}>
                <X className="h-3.5 w-3.5" />
              </Button>
            </div>
          </div>
        </div>
      )}

      <div className="flex h-[100dvh] w-full overflow-hidden bg-background font-sans">
        <div className="flex flex-1 flex-col md:flex-row min-w-0 overflow-hidden relative">
          <WorkspaceNav
            name={session?.company || 'Netgain Studio'}
            logo="/logo.png"
            subtitle="Client workspace"
            storageKey="nbos-client-sidebar-collapsed"
            open={mobileMenuOpen}
            onOpenChange={setMobileMenuOpen}
            groups={[
              { label: 'Workspace', items: destinations.slice(0, 5) },
              { label: 'Operations', items: destinations.slice(5, -2) },
              { label: 'Account', items: destinations.slice(-2) },
            ]}
            shortcuts={destinations.slice(0, 4)}
            extra={projects.length > 0 && (
              <div className="space-y-1 border-t pt-3">
                <p className="px-2 py-1 text-xs font-medium text-muted-foreground">Recent projects</p>
                {projects.slice(0, 3).map(project => (
                  <button key={project.id} type="button" className="sidebar-item"
                    onClick={() => { setActiveTab('projects', { project: project.id }); setMobileMenuOpen(false) }}>
                    <span className="truncate">{project.title}</span>
                    <span className="ml-auto text-xs">{project.progress || 0}%</span>
                  </button>
                ))}
              </div>
            )}
            footer={
              <div className="flex items-center justify-center gap-2">
                <span className="nav-copy"><ProfilePicture small src={photo.src} name={session?.name || 'Client'} /></span>
                <div className="nav-copy min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold">{session?.name}</p>
                  <p className="flex items-center gap-1 text-[11px] text-muted-foreground">
                    <span className={cn('size-1.5 rounded-full', realtimeConnected ? 'bg-emerald-500' : 'bg-muted-foreground')} />
                    {realtimeConnected ? 'Connected' : 'Connection unavailable'}
                  </p>
                </div>
                <Button type="button" variant="ghost" size="icon" aria-label="Log out" title="Log out" onClick={handleLogout} disabled={signingOut}>
                  <LogOut />
                </Button>
              </div>
            }
          />
          <main ref={mainRef} className="flex-1 min-w-0 flex flex-col overflow-y-auto min-h-0 relative">
            <header className="portal-toolbar sticky top-0 z-30 bg-background">
              <button type="button" aria-label="Open navigation menu" onClick={() => setMobileMenuOpen(true)} className="flex min-w-0 items-center gap-2 md:hidden">
                <img src="/logo.png" alt="" className="size-8 rounded-full bg-neutral-950 p-1" />
                <span className="truncate text-left text-sm font-semibold">{session?.company || 'Netgain Studio'}
                  <span className="hidden min-[360px]:block text-[10px] font-normal text-muted-foreground">Client workspace</span>
                </span>
              </button>
              <div className="portal-crumb">Workspace <span>/</span><strong>{destinations.find(item => item.active)?.label || 'Projects'}</strong></div>
              <div className="flex items-center gap-2 shrink-0">
                <WorkspaceSearch docs={docs} projects={projects} loading={loading}
                  onDocument={openDoc} onProject={project => setActiveTab('projects', { project })} />
                <Button aria-label="Sync workspace" onClick={() => { if (session) void refreshAllSections(true) }} disabled={refreshing} variant="outline" className="px-3 max-sm:size-9 max-sm:p-0">
                  <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />
                  <span className="hidden sm:inline">Sync</span>
                </Button>

                <Button variant="outline" size="icon" className="relative shrink-0" onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')} title="Toggle theme">
                  <Sun className="h-4 w-4 rotate-0 scale-100 transition-all dark:-rotate-90 dark:scale-0" />
                  <Moon className="absolute h-4 w-4 rotate-90 scale-0 transition-all dark:rotate-0 dark:scale-100" />
                  <span className="sr-only">Toggle theme</span>
                </Button>

                {activeTab !== 'support' && <Button type="button" onClick={() => { setActiveTab('support'); setIsSubmitModalOpen(true) }} className="max-md:size-9 max-md:p-0">
                  <Plus className="h-3.5 w-3.5" />
                  <span className="sr-only md:not-sr-only">New request</span>
                </Button>}
              </div>
            </header>

            <div className="client-view mx-auto flex w-full min-w-0 max-w-[1440px] flex-1 flex-col px-4 pb-8 pt-4 sm:px-6 lg:px-8">
            {showCoreLoading && <SectionLoading />}

            {!showCoreLoading && activeTab === 'dashboard' && !currentDoc && (
              <HomeSection
                session={session}
                docs={docs}
                projects={projects}
                hasSectionErrors={homeSectionHasErrors}
                onRetrySections={() => void refreshAllSections(true)}
                statsSummary={statsSummary}
                adsReports={adsReports}
                workspaceApprovals={workspaceApprovals}
                workspaceRequirements={workspaceRequirements}
                workspaceMilestones={workspaceMilestones}
                workspaceTasks={workspaceTasks}
                workspaceReports={workspaceReports}
                workspaceTimeline={workspaceTimeline}
                workspaceMeetings={workspaceMeetings}
                notifications={notifications}
                clientSupportTickets={clientSupportTickets}
                onNavigate={setActiveTab}
                onOpenDoc={openDoc}
                onViewAdsReport={handleViewAdsReport}
                onOpenAuditReports={() => { setClientReportsTab('audits'); setActiveTab('workspace-reports') }}
              />
            )}

            {!showCoreLoading && isDocListTab && !currentDoc && (
              <DocumentsBillingSection
                activeTab={activeTab}
                docs={docs}
                tabDocs={tabDocs}
                hasUnavailableDocParam={searchParams.has('doc') && !docs.some(doc => doc.id === searchParams.get('doc') && doc.type === searchParams.get('type'))}
                error={coreDocsTabError}
                onRetry={() => void mutateCore()}
                onSelectTab={(tab) => setActiveTab(tab)}
                onOpenDoc={openDoc}
                onDownloadPdf={handleDownloadPdf}
              />
            )}

            {!showCoreLoading && isProjectWorkspaceTab && !currentDoc && (
              <ProjectsWorkspaceSection
                key={activeTab === 'projects' ? `projects:${selectedProjectId}` : activeTab}
                activeTab={activeTab}
                session={session}
                companySettings={companySettings}
                projects={projects}
                selectedProjectId={selectedProjectId}
                linkedProjectParam={searchParams.get('project')}
                linkedApprovalParam={searchParams.get('approval')}
                onNavigate={setActiveTab}
                coreError={coreDocsTabError}
                onRetryCore={() => void mutateCore()}
                workspaceState={{ loading: workspaceLoading, error: workspaceError, onRetry: () => void mutateWorkspace() }}
                reportsState={{ loading: adsLoading, error: adsError, onRetry: () => void mutateAdsReports() }}
                workspaceRequirements={workspaceRequirements}
                workspaceSubmissions={workspaceSubmissions}
                workspaceFiles={workspaceFiles}
                workspaceLinks={workspaceLinks}
                workspaceReports={workspaceReports}
                workspaceTimeline={workspaceTimeline}
                workspaceApprovals={workspaceApprovals}
                workspaceMilestones={workspaceMilestones}
                workspaceTasks={workspaceTasks}
                workspaceAnnouncements={workspaceAnnouncements}
                adsReports={adsReports}
                selectedAdsReport={activeAdsReport}
                loadingAdsReport={loadingAdsReport}
                clientReportsTab={clientReportsTab}
                setClientReportsTab={setClientReportsTab}
                onSelectAdsReport={setSelectedAdsReport}
                onViewAdsReport={handleViewAdsReport}
                onRefreshWorkspace={async () => { await mutateWorkspace() }}
              />
            )}

            {activeTab === 'meetings' && !currentDoc && (
              <MeetingsSection
                meetings={workspaceMeetings}
                bookingUrl={companySettings?.company?.calBookingUrl}
                session={session}
                loading={meetingsLoading}
                error={meetingsError}
                onRetry={() => void mutateMeetings()}
              />
            )}

            {activeTab === 'notifications' && !currentDoc && (
              <NotificationsSection
                notifications={notifications}
                docs={docs}
                onMarkRead={markClientNotificationRead}
                onMarkAllRead={markAllClientNotificationsRead}
                onOpenDocument={openDoc}
                onOpenRequest={ticket => { setActiveTab('support'); setSelectedTicket(ticket) }}
                loading={notifLoading}
                error={notifError}
                onRetry={() => void mutateNotifications()}
              />
            )}

            {activeTab === 'support' && !currentDoc && <SupportSection
              visible
              session={session}
              projects={projects}
              tickets={clientSupportTickets}
              notificationsState={{ loading: notifLoading, error: notifError, onRetry: () => void mutateNotifications() }}
              selectedTicket={selectedTicket}
              setSelectedTicket={setSelectedTicket}
              isSubmitModalOpen={isSubmitModalOpen}
              setIsSubmitModalOpen={setIsSubmitModalOpen}
              onRefreshNotifications={patch => {
                if (!patch) { void mutateNotifications(); return }
                void mutateNotifications(prev => prev && Array.isArray(prev.data)
                  ? { ...prev, data: prev.data.map((row: ClientNotification) => row.id === patch.id ? { ...row, ...patch } : row) }
                  : prev, { revalidate: true })
              }}
            />}

            {activeTab === 'profile' && !currentDoc && (
              <div className="min-w-0 space-y-5">
                <div>
                  <h1 className="workspace-title">Company Profile</h1>
                  <p className="text-sm text-muted-foreground mt-1">Review your company and contact details.</p>
                </div>
                <PhotoEditor photo={photo} name={session?.name || 'Client'} />
                <Card className="bg-card border-border/80 text-xs">
                  <CardHeader className="border-b border-border/40">
                    <CardTitle className="text-sm font-bold text-primary uppercase tracking-wider">Netgain Business Profile</CardTitle>
                  </CardHeader>
                  <CardContent className="p-4 sm:p-6 grid grid-cols-1 sm:grid-cols-2 gap-4 sm:gap-5 leading-relaxed">
                    <div>
                      <p className="text-muted-foreground font-medium">Business / Company Name</p>
                      <p className="text-foreground font-bold text-sm mt-0.5">{session?.company}</p>
                    </div>
                    <div>
                      <p className="text-muted-foreground font-medium">Primary Contact Representative</p>
                      <p className="text-foreground font-bold text-sm mt-0.5">{session?.name}</p>
                    </div>
                    <div>
                      <p className="text-muted-foreground font-medium">Authorized Account Email</p>
                      <p className="text-foreground font-bold text-sm mt-0.5 break-all">{session?.email}</p>
                    </div>
                    <div>
                      <p className="text-muted-foreground font-medium">Authorized Phone</p>
                      <p className="text-foreground font-bold text-sm mt-0.5">{session?.phone || 'Not Configured'}</p>
                    </div>
                    <div>
                      <p className="text-muted-foreground font-medium">Authorized Domain / Website</p>
                      <p className="text-foreground font-bold text-sm mt-0.5 break-all">{session?.website || ''}</p>
                    </div>
                    <div>
                      <p className="text-muted-foreground font-medium">GST registration</p>
                      <p className="text-foreground font-bold text-sm mt-0.5">{session?.gst || 'GST not provided'}</p>
                    </div>
                    <div className="sm:col-span-2">
                      <p className="text-muted-foreground font-medium">Billing Address</p>
                      <p className="text-foreground font-bold text-sm mt-0.5">{session?.address || '—'}</p>
                    </div>
                  </CardContent>
                </Card>

                <Card className="bg-card border-border/80 text-xs mt-6">
                  <CardHeader className="border-b border-border/40">
                    <CardTitle className="text-sm font-bold text-primary uppercase tracking-wider">Cloud Storage Connections</CardTitle>
                  </CardHeader>
                  <CardContent className="p-4 sm:p-6 lg:px-8 space-y-6">
                    <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
                      <div className="flex items-start gap-3 sm:gap-4 min-w-0">
                        <div className="h-12 w-12 rounded-xl bg-orchid-soft border border-orchid/25 flex items-center justify-center shrink-0">
                          <Cloud className="h-6 w-6 text-primary dark:text-orchid" />
                        </div>
                        <div className="space-y-1 min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <h3 className="font-semibold text-base">Google Drive</h3>
                            {googleConn ? (
                              googleConn.status === 'connected' ? (
                                <Badge className="bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-500/25 text-xs font-semibold">Connected</Badge>
                              ) : (
                                <Badge className="bg-red-500/10 text-red-700 dark:text-red-400 border-red-500/25 text-xs font-semibold">Error</Badge>
                              )
                            ) : (
                              <Badge variant="outline" className="text-muted-foreground border-border text-xs font-semibold">Not Connected</Badge>
                            )}
                          </div>
                          <p className="text-xs text-muted-foreground max-w-md">
                            Link your Google account (Personal or Workspace) to share project workspace deliverables and assets.
                          </p>
                          {googleConn && (
                            <div className="space-y-2 mt-4">
                              <div className="flex flex-wrap items-center gap-1.5 text-xs">
                                <span className="text-muted-foreground">Connected Email:</span>
                                <span className="font-medium text-foreground break-all">{googleConn.email}</span>
                              </div>
                              {googleConn.storageTotal > 0 && (
                                <div className="space-y-1">
                                  <div className="flex justify-between text-[11px] text-muted-foreground tabular-nums-lining">
                                    <span className="flex items-center gap-1"><HardDrive className="h-3 w-3" /> {(googleConn.storageUsed / (1024 * 1024 * 1024)).toFixed(2)} GB used</span>
                                    <span>{(googleConn.storageTotal / (1024 * 1024 * 1024)).toFixed(0)} GB total</span>
                                  </div>
                                  <div className="w-full bg-muted border border-border h-1.5 rounded-full overflow-hidden">
                                    <div className="bg-primary dark:bg-orchid h-full rounded-full transition-all duration-500" style={{ width: `${Math.min(100, (googleConn.storageUsed / googleConn.storageTotal) * 100)}%` }} />
                                  </div>
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      </div>

                      <div className="flex flex-col sm:flex-row md:flex-col gap-2 shrink-0 w-full sm:w-auto md:w-44">
                        {googleConn ? (
                          <>
                            <Button variant="outline" onClick={handleRefreshGoogle} disabled={actioningConn} className="w-full">
                              <RefreshCw className={`h-3.5 w-3.5 ${actioningConn ? 'animate-spin' : ''}`} />
                              Refresh Connection
                            </Button>
                            <Button variant="outline" onClick={handleConnectGoogle} disabled={actioningConn} className="w-full text-primary dark:text-orchid border-primary/25 hover:bg-primary/10">
                              <RefreshCw className="h-3.5 w-3.5" />
                              Reconnect Account
                            </Button>
                            <Button variant="outline" onClick={handleDisconnectGoogle} disabled={actioningConn} className="w-full text-red-700 dark:text-red-400 border-red-500/25 hover:bg-red-500/10">
                              <Unlink className="h-3.5 w-3.5" />
                              Disconnect Account
                            </Button>
                          </>
                        ) : (
                          <Button variant="default" onClick={handleConnectGoogle} disabled={actioningConn} className="w-full">
                            {actioningConn ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Cloud className="h-3.5 w-3.5" />}
                            Connect Account
                          </Button>
                        )}
                      </div>
                    </div>
                  </CardContent>
                </Card>
              </div>
            )}

            {currentDoc && (
              <DocumentViewerSection
                currentDoc={currentDoc}
                activeTab={activeTab}
                session={session}
                companySettings={companySettings}
                pdfRevision={pdfRevision}
                documentLoading={documentLoading}
                documentError={documentError}
                documentRetryKey={documentRetryKey}
                submittingAction={submittingAction}
                onBack={() => setActiveTab(activeTab)}
                onDownloadPdf={handleDownloadPdf}
                onPrintDocument={printDocument}
                onApproveQuotation={handleApproveDoc}
                onDeclineDocument={handleDeclineDoc}
                onPayInvoice={handleRazorpayPayment}
                onRequestRevision={handleRequestRevision}
                onSubmitSignature={handleSubmitSignature}
                setDocumentLoading={setDocumentLoading}
                setDocumentError={setDocumentError}
                setDocumentRetryKey={setDocumentRetryKey}
              />
            )}
            </div>
          </main>
        </div>
      </div>

      <ConfirmDialog />
    </>
  )
}

export default function ClientDashboardPage() {
  return (
    <Suspense fallback={<div className="flex items-center justify-center min-h-[50vh]"><Loader2 className="h-6 w-6 animate-spin text-primary" /></div>}>
      <ClientDashboardContent />
    </Suspense>
  )
}
