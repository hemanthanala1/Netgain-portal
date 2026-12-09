'use client'

import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { useTheme } from 'next-themes'
import useSWR from 'swr'
import {
  BarChart3, Bell, BellRing, Briefcase, Calendar, ChevronLeft, ChevronRight,
  Cloud, Coins, FileSignature, FileText, FolderOpen, HardDrive, HelpCircle,
  Home, LayoutDashboard, Loader2, Menu, Moon, Plus, RefreshCw, Settings,
  Sun, TrendingUp, Unlink, User, UserCheck, X,
} from 'lucide-react'
import { Avatar, AvatarFallback } from '@/components/ui/avatar'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { useConfirmDialog } from '@/components/ui/confirm-dialog'
import { GlobalSearch } from '@/components/ui/global-search'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip'
import { DocumentsBillingSection, DocumentViewerSection } from '@/components/client-portal/documents-billing-section'
import { HomeSection } from '@/components/client-portal/home-section'
import { MeetingsSection } from '@/components/client-portal/meetings-section'
import { NotificationsSection } from '@/components/client-portal/notifications-section'
import { ProjectsWorkspaceSection } from '@/components/client-portal/projects-section'
import { SupportSection } from '@/components/client-portal/support-section'
import type {
  ClientDoc, ClientNavigationTarget, ClientNotification, ClientPendingAction,
  ClientPortalSession, ClientProject,
} from '@/components/client-portal/types'
import { usePushNotifications } from '@/hooks/use-push-notifications'
import { useToast } from '@/hooks/use-toast'
import { fetchPortalSection } from '@/lib/client-portal-fetch'
import { invalidateCacheByPrefix } from '@/lib/data-cache'
import { fetchSharedSettings } from '@/lib/download-helper'
import { hydrateProjectBudgetFields } from '@/lib/project-budget'
import { cn, formatCurrency, getInitials } from '@/lib/utils'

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
  const [sessionReady, setSessionReady] = useState(false)
  const [activeTabState, setActiveTabState] = useState<string>('dashboard')
  const urlTab = searchParams.get('tab')
  const activeTab = urlTab && ALLOWED_TABS.includes(urlTab) ? urlTab : activeTabState
  function setActiveTab(tab: string, target?: ClientNavigationTarget) {
    setActiveTabState(tab)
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
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false)
  const [refreshing, setRefreshing] = useState(false)
  const [manualProjectId, setManualProjectId] = useState<string | null>(null)

  // Document viewer orchestration
  const [selectedDoc, setSelectedDoc] = useState<ClientDoc | null>(null)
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

  // Cloud connections state (Profile tab)
  const [googleConn, setGoogleConn] = useState<any>(null)
  const [actioningConn, setActioningConn] = useState(false)

  const clearPortalState = useCallback(() => {
    setSelectedDoc(null)
    setSelectedTicket(null)
    setManualProjectId(null)
    setSelectedAdsReport(null)
    setGoogleConn(null)
  }, [])

  // ── 1. Session validation ──────────────────────────────────────────────
  useEffect(() => {
    let active = true
    fetch('/api/client/session', { credentials: 'include', cache: 'no-store' })
      .then(async response => {
        if (!response.ok) throw new Error('Session expired')
        return response.json()
      })
      .then(({ session: loadedSession }) => {
        if (active) {
          setSession(loadedSession)
          setSessionReady(true)
        }
      })
      .catch(() => {
        localStorage.removeItem('netgain_client_session')
        if (active) {
          clearPortalState()
          router.replace('/client/login')
        }
      })
    return () => { active = false }
  }, [clearPortalState, router])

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
        if (tag === 'input' || tag === 'textarea' || tag === 'select' || target?.isContentEditable) return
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
        headers: { Authorization: `Bearer client:${sessionId}` },
      })
      const data = await res.json()
      setGoogleConn(res.ok && data.connected ? data : null)
    } catch (e) {
      console.error('Error fetching Google connection:', e)
    }
  }, [sessionId])

  useEffect(() => {
    if (!sessionId) return
    let active = true
    fetch('/api/storage/google/connection', {
      headers: { Authorization: `Bearer client:${sessionId}` },
    })
      .then(async res => ({ ok: res.ok, data: await res.json() }))
      .then(({ ok, data }) => {
        if (active) setGoogleConn(ok && data.connected ? data : null)
      })
      .catch(e => console.error('Error fetching Google connection:', e))
    return () => { active = false }
  }, [sessionId])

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
      toast({ title: '⚠️ Connection Error', description: decodeURIComponent(error), variant: 'destructive' })
      window.history.replaceState({}, '', '/client/dashboard?tab=profile')
    }
  }, [searchParams, toast])

  const handleConnectGoogle = async () => {
    if (!session?.id) return
    setActioningConn(true)
    try {
      const res = await fetch(`/api/storage/google/auth-url?clientUserId=${session.id}`)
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

  // 2a. Core Documents, Projects, Session & Company Settings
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

    const [compSettings, clDetails] = await Promise.all([
      fetchSharedSettings(true),
      fetch('/api/client/session', { credentials: 'include', cache: 'no-store' })
        .then(async res => {
          if (res.status === 401 || res.status === 403) {
            handleUnauthorizedResponse()
            return null
          }
          const json = await res.json().catch(() => ({}))
          return res.ok ? json.session : null
        })
        .catch(() => null),
    ])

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
    ;(core.quotations?.data || []).filter(matchDoc).filter(q => q.published && q.visibility_status !== 'hidden').forEach(q => combined.push({
      id: q.id, docId: q.doc_id, type: 'Quotation', title: q.project_title || 'Service Quotation', amount: Number(q.amount) || 0, status: q.status || 'published', date: q.created || q.created_at?.slice(0, 10), token: tokenMap.get(`Quotation_${q.id}`) || null, raw: q, published_version: q.published_version || 1, published_at: q.published_at || q.created_at, viewed_at: q.viewed_at, downloaded_at: q.downloaded_at, signed_at: q.signed_at, visibility_status: q.visibility_status || 'visible',
    }))
    ;(core.sows?.data || []).filter(matchDoc).filter(s => s.published && s.visibility_status !== 'hidden').forEach(s => combined.push({
      id: s.id, docId: s.doc_id, type: 'SOW', title: s.project || 'Scope of Work', amount: Number(s.value) || 0, status: s.status || 'published', date: s.created || s.created_at?.slice(0, 10), token: tokenMap.get(`SOW_${s.id}`) || null, raw: s, published_version: s.published_version || 1, published_at: s.published_at || s.created_at, viewed_at: s.viewed_at, downloaded_at: s.downloaded_at, signed_at: s.signed_at, visibility_status: s.visibility_status || 'visible',
    }))
    ;(core.agreements?.data || []).filter(matchDoc).filter(a => a.published && a.visibility_status !== 'hidden').forEach(a => combined.push({
      id: a.id, docId: a.doc_id, type: 'Agreement', title: a.type || 'Service Agreement', amount: Number(a.value) || 0, status: a.status || 'published', date: a.created || a.created_at?.slice(0, 10), token: tokenMap.get(`Agreement_${a.id}`) || null, raw: a, published_version: a.published_version || 1, published_at: a.published_at || a.created_at, viewed_at: a.viewed_at, downloaded_at: a.downloaded_at, signed_at: a.signed_at, visibility_status: a.visibility_status || 'visible',
    }))
    ;(core.invoices?.data || []).filter(matchDoc).filter(i => i.published && i.visibility_status !== 'hidden').forEach(i => combined.push({
      id: i.id, docId: i.doc_id, type: 'Invoice', title: `Tax Invoice — ${i.doc_id}`, amount: Number(i.amount) || 0, status: i.status || 'published', date: i.created || i.created_at?.slice(0, 10), token: tokenMap.get(`Invoice_${i.id}`) || null, raw: i, published_version: i.published_version || 1, published_at: i.published_at || i.created_at, viewed_at: i.viewed_at, downloaded_at: i.downloaded_at, signed_at: i.signed_at, visibility_status: i.visibility_status || 'visible',
    }))
    ;(core.marketing_reports?.data || []).filter(matchDoc).filter(r => r.published && r.visibility_status !== 'hidden').forEach(r => {
      let titleVal = 'Marketing Performance Report'
      try { const parsed = JSON.parse(r.title); if (parsed?.period) titleVal = `Marketing Report — ${parsed.period}` } catch {}
      combined.push({
        id: r.id, docId: r.doc_id, type: 'Marketing', title: titleVal, amount: 0, status: r.status || 'published', date: r.created || r.created_at?.slice(0, 10), token: null, raw: r, published_version: r.published_version || 1, published_at: r.published_at || r.created_at, viewed_at: r.viewed_at, downloaded_at: r.downloaded_at, signed_at: r.signed_at, visibility_status: r.visibility_status || 'visible',
      })
    })

    for (const doc of combined) {
      doc.raw.documentTimeline = (core.timeline?.data || []).filter((entry: any) =>
        entry.document_id === doc.id && entry.document_type === doc.type)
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

    return { compSettings, clDetails, docs: combined, projects: matchedProjects, sectionErrors, coreDocsIncomplete }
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
  const companySettings = coreData?.compSettings ?? null
  const clientDetails = coreData?.clDetails ?? null
  const loading = Boolean(sessionReady && session && coreLoading && !coreData && !coreSwrError)
  const loadFailed = Boolean(coreSwrError)
  const realtimeConnected = Boolean(coreData && !coreSwrError)

  // 2b. Independent Notifications & Support section
  const {
    data: notifData,
    isLoading: notifLoading,
    mutate: mutateNotifications,
  } = useSWR(
    session?.clientId ? ['client_notifications', session.clientId] : null,
    () => fetchPortalSection('/api/client/notifications'),
    { revalidateOnFocus: true, dedupingInterval: 30000 }
  )

  const notifications: ClientNotification[] = useMemo(
    () => (notifData && Array.isArray(notifData.data) ? notifData.data : []),
    [notifData]
  )
  const notifError = notifData && (notifData.error || !Array.isArray(notifData.data))
    ? (notifData.error || 'Notifications unavailable')
    : null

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
  const trackActivity = async (doc: ClientDoc, action: 'view' | 'download' | 'sign' | 'approve') => {
    if (action !== 'view' && action !== 'download') return
    try {
      await fetch('/api/document-actions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'log_timeline', id: doc.id, type: doc.type, event: action === 'view' ? 'viewed' : 'downloaded' }),
      })
    } catch (err) {
      console.error(err)
    }
  }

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
    void trackActivity(target, 'view')
  }, [searchParams, docs, session?.clientId])

  const selectedProjectId = useMemo(() => {
    const projectParam = searchParams.get('project')
    if (projectParam && projects.some(p => p.id === projectParam)) return projectParam
    const approvalParam = searchParams.get('approval')
    if (approvalParam) {
      const targetApproval = workspaceApprovals.find(a => a.id === approvalParam && projects.some(p => p.id === a.project_id))
      if (targetApproval) return targetApproval.project_id
    }
    if (manualProjectId && projects.some(p => p.id === manualProjectId)) return manualProjectId
    return projects[0]?.id || null
  }, [searchParams, projects, workspaceApprovals, manualProjectId])
  const setSelectedProjectId = setManualProjectId

  // ── 4. Document & Payment Workflow Actions ───────────────────────────────
  const handleDownloadPdf = useCallback((doc: ClientDoc) => {
    const cacheBuster = `${doc.status || ''}-${doc.signed_at ? new Date(doc.signed_at).getTime() : Date.now()}-${pdfRevision}`
    const url = doc.token
      ? `/api/document-pdf?token=${doc.token}&v=${cacheBuster}&download=1`
      : `/api/document-pdf?id=${doc.id}&type=${doc.type}&v=${cacheBuster}&download=1`
    window.open(url, '_blank')
    void trackActivity(doc, 'download')
  }, [pdfRevision])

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
    const approvedAt = new Date().toISOString()
    setSubmittingAction(true)
    patchCachedDoc(
      d => d.id === docSnap.id && d.type === docSnap.type,
      d => ({ ...d, status: 'approved', signed_at: approvedAt, raw: { ...d.raw, status: 'approved', signed_at: approvedAt } })
    )
    setSelectedDoc(prev => prev ? { ...prev, status: 'approved', signed_at: approvedAt, raw: { ...prev.raw, status: 'approved', signed_at: approvedAt } } : null)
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

  const markClientNotificationRead = async (notifId: string) => {
    void mutateNotifications(prev => prev && Array.isArray(prev.data) ? { ...prev, data: prev.data.map((n: ClientNotification) => n.id === notifId ? { ...n, is_read: true } : n) } : prev, false)
    await fetch('/api/client/notifications', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ids: [notifId] }),
    })
  }

  const markAllClientNotificationsRead = async () => {
    const unreadIds = notifications.filter(n => !n.is_read).map(n => n.id)
    if (unreadIds.length === 0) return
    void mutateNotifications(prev => prev && Array.isArray(prev.data) ? { ...prev, data: prev.data.map((n: ClientNotification) => ({ ...n, is_read: true })) } : prev, false)
    await fetch('/api/client/notifications', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ids: unreadIds }),
    })
  }

  const handleLogout = () => {
    unsubscribePush().catch(console.warn)
    fetch('/api/client/login', { method: 'DELETE' }).catch(() => {})
    localStorage.removeItem('netgain_client_session')
    setSession(null)
    clearPortalState()
    toast({ title: 'Logged Out', description: 'Safe travels!' })
    router.push('/client/login')
  }

  // ── 5. Derived Dashboard Metrics & Action Queue ─────────────────────────
  const pendingActions: ClientPendingAction[] = useMemo(() => {
    const actions: ClientPendingAction[] = []

    docs.filter(d => ['Quotation', 'Agreement', 'SOW'].includes(d.type) && !d.signed_at && ['sent', 'published', 'viewed', 'pending'].includes(d.status.toLowerCase())).forEach(d => {
      actions.push({
        label: d.type === 'Quotation' ? 'Review quotation' : `Sign ${d.type}`,
        actionText: `${d.title} · ${d.docId}`,
        type: 'esign',
        onClick: () => openDoc(d),
      })
    })

    docs.filter(d => d.type === 'Invoice' && d.amount > 0 && ['sent', 'published', 'viewed', 'pending', 'unpaid', 'overdue'].includes(d.status.toLowerCase())).forEach(d => {
      actions.push({
        label: 'Payment Pending: Tax Invoice',
        actionText: `Invoice ${d.docId} for ${formatCurrency(d.amount)} is awaiting payment.`,
        type: 'payment',
        onClick: () => openDoc(d),
      })
    })

    workspaceApprovals
      .filter(a => a.status === 'Pending' && projects.some(p => p.id === a.project_id))
      .forEach(a => {
        actions.push({
          label: 'Approval Requested',
          actionText: a.title,
          type: 'approval',
          onClick: () => {
            setSelectedProjectId(a.project_id)
            setActiveTab('workspace-approvals', { project: a.project_id, approval: a.id })
          },
        })
      })

    workspaceRequirements.filter(r => r.status === 'pending' || r.status === 'open' || r.status === 'needs revision').forEach(r => {
      actions.push({
        label: 'Information Needed: Project Requirement',
        actionText: `Please submit details/files for: "${r.title}".`,
        type: 'requirement',
        onClick: () => {
          setSelectedProjectId(r.project_id)
          setActiveTab('workspace-reqs', { project: r.project_id })
        },
      })
    })

    return actions
  }, [docs, workspaceApprovals, workspaceRequirements, projects, openDoc])

  const navigationItems = [
    { id: 'dashboard', label: 'Home', icon: LayoutDashboard },
    { id: 'projects', label: 'Projects', icon: Briefcase, badge: projects.length },
    { id: 'documents', label: 'Documents', icon: FileText, badge: docs.filter(d => d.type !== 'Invoice').length },
    { id: 'invoices', label: 'Billing', icon: Coins, badge: docs.filter(d => d.type === 'Invoice').length },
    { id: 'support', label: 'Support', icon: HelpCircle },
    { id: 'workspace-reqs', label: 'Requirements', icon: FileSignature },
    { id: 'workspace-approvals', label: 'Client approvals', icon: UserCheck },
    { id: 'workspace-files', label: 'Project files', icon: FolderOpen },
    ...((adsReports.length || workspaceReports.some(r => r.visibility === 'Published to Client') || adsLoading || Boolean(adsError))
      ? [{ id: 'workspace-reports', label: 'Reports', icon: TrendingUp }]
      : []),
    { id: 'meetings', label: 'Meetings', icon: Calendar },
    { id: 'notifications', label: 'Notifications', icon: Bell, badge: notifications.filter(n => !n.is_read).length },
    { id: 'profile', label: 'Company profile', icon: User },
  ]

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

  const actionsIncomplete = Boolean(
    loadFailed ||
    coreLoading ||
    coreData?.coreDocsIncomplete ||
    (projects.length > 0 && (workspaceLoading || workspaceError))
  )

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
    pendingSignatures: pendingActions.filter(action => action.type === 'esign').length,
    unpaidInvoices: docs.filter(d => d.type === 'Invoice' && d.status.toLowerCase() !== 'paid').length,
    activeProjects: projects.filter(p => p.status === 'active').length,
    latestNotifications: notifications.filter(n => !n.is_read).length,
  }

  if (!sessionReady || loading) {
    return (
      <div className="min-h-screen bg-background text-foreground flex flex-col justify-center items-center gap-4">
        {sessionReady && session && loadFailed ? (
          <>
            <p>Your portal could not be loaded.</p>
            <Button onClick={() => { void refreshAllSections(true) }}>Retry</Button>
          </>
        ) : (
          <Loader2 className="h-10 w-10 animate-spin text-primary" />
        )}
      </div>
    )
  }

  const currentDoc = selectedDoc ? (docs.find(d => d.id === selectedDoc.id && d.type === selectedDoc.type) || selectedDoc) : null
  const isDocListTab = ['quotations', 'sow', 'agreements', 'invoices', 'marketing', 'documents'].includes(activeTab)
  const isProjectWorkspaceTab = ['projects', 'workspace-reqs', 'workspace-tasks', 'workspace-files', 'workspace-reports', 'workspace-approvals'].includes(activeTab)

  return (
    <>
      {showPushBanner && (
        <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-50 animate-in slide-in-from-bottom-4 duration-300 w-[calc(100vw-32px)] max-w-sm">
          <div className="flex items-center gap-3 bg-card border border-border/80 shadow-xl rounded-2xl px-4 py-3">
            <div className="flex-shrink-0 h-9 w-9 rounded-full bg-primary/10 flex items-center justify-center">
              <BellRing className="h-4 w-4 text-primary animate-pulse" />
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-[13px] font-semibold text-foreground leading-tight">Enable notifications</p>
              <p className="text-[11px] text-muted-foreground leading-snug mt-0.5">Get instant alerts when documents are shared with you</p>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              <Button size="sm" className="h-7 text-[11px] rounded-lg px-3 bg-primary text-primary-foreground hover:bg-primary/90" onClick={handleEnableClientPush} disabled={pushRegistering}>
                {pushRegistering ? 'Enabling...' : 'Enable'}
              </Button>
              <Button type="button" variant="ghost" size="icon" aria-label="Dismiss notification prompt" className="h-7 w-7 text-muted-foreground hover:text-foreground hover:bg-accent/50" onClick={() => setShowPushBanner(false)}>
                <X className="h-3.5 w-3.5" />
              </Button>
            </div>
          </div>
        </div>
      )}

      <div className="flex h-[100dvh] w-full overflow-hidden bg-background font-sans">
        <div className="flex flex-1 min-w-0 overflow-hidden bg-background relative">
          {mobileMenuOpen && (
            <div className="fixed inset-0 bg-black/45 backdrop-blur-[1px] z-40 md:hidden transition-opacity duration-300" onClick={() => setMobileMenuOpen(false)} />
          )}

          {/* Rail 1 */}
          <TooltipProvider delayDuration={150}>
            <div className="hidden w-[52px] h-full flex-col items-center justify-between py-3 bg-[hsl(var(--sidebar-rail))] border-r border-[hsl(var(--sidebar-border))] shrink-0 select-none">
              <div className="flex flex-col items-center gap-2.5">
                <Tooltip>
                  <TooltipTrigger asChild>
                    <Button type="button" variant="ghost" size="icon" aria-label="Client Portal Home" onClick={() => { setActiveTab('dashboard'); setSelectedDoc(null); setSelectedAdsReport(null) }} className="h-9 w-9 rounded-xl bg-[#2C1338] text-white hover:bg-[#3D1B4D] p-1.5">
                      <img src="/logo.png" className="h-full w-full object-contain brightness-110" alt="Netgain" />
                    </Button>
                  </TooltipTrigger>
                  <TooltipContent side="right">Netgain Client Portal</TooltipContent>
                </Tooltip>

                <Tooltip>
                  <TooltipTrigger asChild>
                    <Button type="button" variant="ghost" size="icon" aria-label="Company Profile" onClick={() => { setActiveTab('profile'); setSelectedDoc(null) }} className="h-8 w-8 rounded-full p-0 relative">
                      <Avatar className="h-8 w-8 ring-1 ring-border">
                        <AvatarFallback className="bg-orchid-soft text-primary text-[11px] font-semibold">
                          {session ? getInitials(session.name || 'Client') : 'C'}
                        </AvatarFallback>
                      </Avatar>
                      <span className="absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full bg-[#9FE000] ring-2 ring-[hsl(var(--sidebar-rail))]" />
                    </Button>
                  </TooltipTrigger>
                  <TooltipContent side="right">{session?.name || 'Client Profile'}</TooltipContent>
                </Tooltip>

                <div className="w-5 h-px bg-border/80 my-0.5" />

                {[
                  { id: 'dashboard', label: 'Overview', icon: Home },
                  { id: 'projects', label: 'Projects', icon: Briefcase },
                  { id: 'quotations', label: 'Documents', icon: FileText },
                  { id: 'invoices', label: 'Invoices & Billing', icon: Coins },
                  { id: 'workspace-reports', label: 'Reports', icon: BarChart3 },
                  { id: 'support', label: 'Support Center', icon: HelpCircle },
                ].map((railItem) => {
                  const RailIcon = railItem.icon
                  const active = activeTab === railItem.id ||
                    (railItem.id === 'quotations' && ['sow', 'agreements', 'documents'].includes(activeTab)) ||
                    (railItem.id === 'projects' && activeTab.startsWith('workspace-') && activeTab !== 'workspace-reports')
                  return (
                    <Tooltip key={railItem.id}>
                      <TooltipTrigger asChild>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          aria-label={railItem.label}
                          onClick={() => { setActiveTab(railItem.id); setSelectedDoc(null); setSelectedAdsReport(null) }}
                          className={cn(
                            'h-9 w-9 rounded-xl transition-colors',
                            active ? 'bg-orchid-soft text-primary dark:bg-orchid/20 dark:text-foreground' : 'text-muted-foreground hover:text-foreground hover:bg-muted'
                          )}
                        >
                          <RailIcon className="h-[18px] w-[18px]" />
                        </Button>
                      </TooltipTrigger>
                      <TooltipContent side="right">{railItem.label}</TooltipContent>
                    </Tooltip>
                  )
                })}
              </div>

              <div className="flex flex-col items-center gap-1.5">
                <Tooltip>
                  <TooltipTrigger asChild>
                    <Button type="button" variant="ghost" size="icon" aria-label="Notifications" onClick={() => { setActiveTab('notifications'); setSelectedDoc(null) }} className="h-8 w-8 rounded-lg text-muted-foreground hover:text-foreground hover:bg-muted relative">
                      <Bell className="h-4 w-4" />
                      {statsSummary.latestNotifications > 0 && <span className="absolute top-1.5 right-1.5 h-2 w-2 rounded-full bg-destructive" />}
                    </Button>
                  </TooltipTrigger>
                  <TooltipContent side="right">Notifications</TooltipContent>
                </Tooltip>
                <Tooltip>
                  <TooltipTrigger asChild>
                    <Button type="button" variant="ghost" size="icon" aria-label={sidebarCollapsed ? 'Show sidebar menu' : 'Hide sidebar menu'} onClick={() => setSidebarCollapsed(!sidebarCollapsed)} className="h-8 w-8 rounded-lg text-muted-foreground hover:text-foreground hover:bg-muted">
                      {sidebarCollapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
                    </Button>
                  </TooltipTrigger>
                  <TooltipContent side="right">{sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}</TooltipContent>
                </Tooltip>
                <Tooltip>
                  <TooltipTrigger asChild>
                    <Button type="button" variant="ghost" size="icon" aria-label="Company Profile & Settings" onClick={() => { setActiveTab('profile'); setSelectedDoc(null) }} className="mt-1 h-9 w-9 rounded-xl bg-[#2C1338] text-white hover:bg-[#3D1B4D]">
                      <Settings className="h-4 w-4" />
                    </Button>
                  </TooltipTrigger>
                  <TooltipContent side="right">Profile & Cloud Settings</TooltipContent>
                </Tooltip>
              </div>
            </div>
          </TooltipProvider>

          {/* Rail 2: Navigation Sidebar / Mobile Drawer */}
          <aside className={cn(
            'fixed inset-y-0 left-0 z-50 border-r border-[hsl(var(--sidebar-border))] bg-[hsl(var(--sidebar-bg))] flex flex-col shrink-0 transform transition-all duration-300 ease-in-out md:relative md:translate-x-0 overflow-hidden select-none',
            mobileMenuOpen ? 'translate-x-0 w-[252px]' : '-translate-x-full md:translate-x-0',
            (!mobileMenuOpen && sidebarCollapsed) ? 'md:w-0 md:border-r-0' : 'w-[244px] md:w-[232px]'
          )}>
            <div className="flex h-14 items-center justify-between px-3.5 shrink-0 border-b border-[hsl(var(--sidebar-border))]">
              <div className="flex items-center gap-2.5 overflow-hidden min-w-0">
                <div className="h-7 w-7 rounded-lg bg-[#2C1338] text-white flex items-center justify-center shrink-0 p-1">
                  <img src="/logo.png" className="h-full w-full object-contain brightness-110" alt="Netgain Logo" />
                </div>
                <div className="overflow-hidden min-w-0">
                  <p className="text-[13px] font-semibold text-foreground whitespace-nowrap tracking-tight truncate leading-tight">
                    {session?.company || 'Client Workspace'}
                  </p>
                  <p className="text-[10.5px] text-muted-foreground whitespace-nowrap truncate leading-tight mt-0.5">
                    Client Suite · {projects.length} projects
                  </p>
                </div>
              </div>
              <Button type="button" variant="ghost" size="icon" aria-label="Close navigation menu" onClick={() => setMobileMenuOpen(false)} className="md:hidden h-8 w-8 text-muted-foreground hover:text-foreground hover:bg-muted shrink-0">
                <X className="h-4 w-4" />
              </Button>
            </div>

            <div className="px-3 pt-3 pb-1.5 shrink-0">
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setActiveTab('support')
                  setIsSubmitModalOpen(true)
                  setMobileMenuOpen(false)
                }}
                className="w-full h-8 justify-between px-2.5 rounded-lg border-border bg-card hover:bg-muted/70 text-xs font-medium text-foreground shadow-none"
              >
                <span className="flex items-center gap-1.5 truncate">
                  <Plus className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                  <span className="truncate">New request</span>
                </span>
                <kbd className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-muted text-muted-foreground border border-border/80 leading-none shrink-0">N</kbd>
              </Button>
            </div>

            <ScrollArea className="flex-1">
              <nav aria-label="Client portal navigation" className="py-2 px-2.5 space-y-3">
                <div className="space-y-0.5">
                  {navigationItems.slice(0, 5).map(item => {
                    const Icon = item.icon
                    const active = activeTab === item.id
                    return (
                      <Button
                        key={item.id}
                        type="button"
                        variant="ghost"
                        onClick={() => { setActiveTab(item.id); setSelectedDoc(null); setSelectedAdsReport(null); setMobileMenuOpen(false) }}
                        className={cn('sidebar-item w-full h-auto justify-between font-normal', active ? 'active' : 'text-muted-foreground hover:text-foreground')}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <Icon className="h-[15px] w-[15px] shrink-0" />
                          <span className="whitespace-nowrap truncate">{item.label}</span>
                        </div>
                        {item.badge !== undefined && item.badge > 0 && (
                          <span className="text-[11px] font-medium text-muted-foreground tabular-nums-lining shrink-0">{item.badge}</span>
                        )}
                      </Button>
                    )
                  })}
                </div>

                <div className="pt-2 border-t border-border/60 space-y-0.5">
                  <p className="px-2.5 pb-1 text-[10px] font-semibold uppercase tracking-[0.07em] text-muted-foreground/80">Workspace</p>
                  {navigationItems.slice(5, 10).map(item => {
                    const Icon = item.icon
                    const active = activeTab === item.id
                    return (
                      <Button
                        key={item.id}
                        type="button"
                        variant="ghost"
                        onClick={() => { setActiveTab(item.id); setSelectedDoc(null); setSelectedAdsReport(null); setMobileMenuOpen(false) }}
                        className={cn('sidebar-item w-full h-auto justify-between font-normal', active ? 'active' : 'text-muted-foreground hover:text-foreground')}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <Icon className="h-[15px] w-[15px] shrink-0" />
                          <span className="whitespace-nowrap truncate">{item.label}</span>
                        </div>
                        {item.badge !== undefined && item.badge > 0 && (
                          <span className="text-[11px] font-medium text-muted-foreground tabular-nums-lining shrink-0">{item.badge}</span>
                        )}
                      </Button>
                    )
                  })}
                </div>

                <div className="pt-2 border-t border-border/60 space-y-0.5">
                  <p className="px-2.5 pb-1 text-[10px] font-semibold uppercase tracking-[0.07em] text-muted-foreground/80">Account</p>
                  {navigationItems.slice(10).map(item => {
                    const Icon = item.icon
                    const active = activeTab === item.id
                    return (
                      <Button
                        key={item.id}
                        type="button"
                        variant="ghost"
                        onClick={() => { setActiveTab(item.id); setSelectedDoc(null); setSelectedAdsReport(null); setMobileMenuOpen(false) }}
                        className={cn('sidebar-item w-full h-auto justify-between font-normal', active ? 'active' : 'text-muted-foreground hover:text-foreground')}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <Icon className="h-[15px] w-[15px] shrink-0" />
                          <span className="whitespace-nowrap truncate">{item.label}</span>
                        </div>
                        {item.badge !== undefined && item.badge > 0 && (
                          <span className="text-[11px] font-medium text-muted-foreground tabular-nums-lining shrink-0">{item.badge}</span>
                        )}
                      </Button>
                    )
                  })}
                </div>

                {projects.length > 0 && (
                  <div className="pt-2 border-t border-border/60 space-y-1">
                    <div className="px-2.5 pb-0.5 flex items-center justify-between">
                      <span className="text-[10px] font-semibold uppercase tracking-[0.07em] text-muted-foreground/80">Projects</span>
                      <Button type="button" variant="ghost" size="icon" aria-label="View all projects" onClick={() => { setActiveTab('projects'); setMobileMenuOpen(false) }} className="h-4 w-4 text-muted-foreground hover:text-foreground">
                        <Plus className="h-3 w-3" />
                      </Button>
                    </div>
                    {projects.slice(0, 3).map((proj, idx) => {
                      const dotColors = ['#9FE000', '#E03E36', '#4A4352']
                      return (
                        <Button
                          key={proj.id}
                          type="button"
                          variant="ghost"
                          onClick={() => {
                            setActiveTab('projects', { project: proj.id })
                            setMobileMenuOpen(false)
                          }}
                          className="sidebar-item w-full h-auto justify-between font-normal"
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="h-3 w-3 rounded-[3px] shrink-0" style={{ backgroundColor: dotColors[idx % dotColors.length] }} />
                            <span className="truncate text-xs">{proj.title}</span>
                          </div>
                          <span className="text-[10.5px] text-muted-foreground tabular-nums-lining shrink-0">{proj.progress || 0}%</span>
                        </Button>
                      )
                    })}
                  </div>
                )}
              </nav>
            </ScrollArea>

            <div className="p-3 border-t border-[hsl(var(--sidebar-border))] space-y-2 shrink-0">
              <div className="rounded-xl border border-border bg-muted/45 p-2.5 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span className={cn('h-2 w-2 rounded-full shrink-0', realtimeConnected ? 'bg-[#9FE000]' : 'bg-muted-foreground')} />
                    <span className="text-[11px] font-semibold text-foreground truncate">
                      {realtimeConnected ? 'Portal Connected' : 'Connection unavailable'}
                    </span>
                  </div>
                  <Badge variant="secondary" className="h-4 px-1.5 text-[9.5px] font-semibold bg-background border border-border text-muted-foreground">Client</Badge>
                </div>
                <div className="flex items-center justify-between text-[10.5px]">
                  <span className="text-muted-foreground truncate">{session?.name}</span>
                  <Button type="button" variant="link" onClick={handleLogout} className="h-auto p-0 text-[10.5px] font-semibold text-orchid hover:text-destructive">
                    Log out
                  </Button>
                </div>
              </div>
            </div>
          </aside>

          {/* Main Content */}
          <main className="flex-1 min-w-0 flex flex-col overflow-y-auto min-h-0 bg-background relative">
            <header className="sticky top-0 z-30 flex h-14 shrink-0 items-center justify-between gap-2 border-b border-[hsl(var(--sidebar-border))] bg-card/95 backdrop-blur-sm px-3 sm:px-6">
              <div className="flex items-center gap-2 sm:gap-3 flex-1 min-w-0">
                <Button type="button" variant="ghost" size="icon" aria-label="Open navigation menu" onClick={() => setMobileMenuOpen(true)} className="h-8 w-8 -ml-1 text-muted-foreground hover:text-foreground md:hidden shrink-0">
                  <Menu className="h-5 w-5 text-primary" />
                </Button>
                <div className="w-full max-w-sm hidden md:block">
                  <GlobalSearch />
                </div>
                <span className="md:hidden text-xs text-foreground font-semibold truncate">{session?.company} Portal</span>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <div className="hidden lg:inline-flex items-center gap-2 h-8 px-2.5 rounded-lg border border-border bg-card text-xs">
                  <span className={`h-2 w-2 rounded-full ${realtimeConnected ? 'bg-destructive' : 'bg-muted-foreground'}`} />
                  <span className="font-medium text-foreground truncate max-w-[120px]">{session?.company}</span>
                  <span className="h-1.5 w-1.5 rounded-full bg-[#9FE000]" />
                  <span className="text-muted-foreground capitalize">{activeTab.replace('workspace-', '')}</span>
                </div>

                <Button onClick={() => { if (session) void refreshAllSections(true) }} disabled={refreshing} variant="outline" size="sm" className="border-border text-foreground bg-card hover:bg-muted h-8 px-2.5 text-xs gap-1.5 shadow-none">
                  <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />
                  <span className="hidden sm:inline">Sync</span>
                </Button>

                <Button variant="outline" size="icon" className="h-8 w-8 border-border bg-card text-foreground hover:bg-muted shrink-0 shadow-none" onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')} title="Toggle theme">
                  <Sun className="h-4 w-4 rotate-0 scale-100 transition-all dark:-rotate-90 dark:scale-0" />
                  <Moon className="absolute h-4 w-4 rotate-90 scale-0 transition-all dark:rotate-0 dark:scale-100" />
                  <span className="sr-only">Toggle theme</span>
                </Button>

                <Button type="button" size="sm" onClick={() => { setActiveTab('support'); setIsSubmitModalOpen(true) }} className="h-8 px-3 text-xs gap-1.5 bg-primary text-primary-foreground hover:bg-primary/90 shadow-none hidden sm:inline-flex rounded-lg">
                  <HelpCircle className="h-3.5 w-3.5" />
                  <span>Support</span>
                </Button>
              </div>
            </header>

            <div className="px-3 py-2 border-b border-[hsl(var(--sidebar-border))] bg-background md:hidden">
              <GlobalSearch />
            </div>

            {activeTab === 'dashboard' && !currentDoc && (
              <HomeSection
                session={session}
                docs={docs}
                projects={projects}
                pendingActions={pendingActions}
                actionsIncomplete={actionsIncomplete}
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

            {isDocListTab && !currentDoc && (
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

            {isProjectWorkspaceTab && !currentDoc && (
              <ProjectsWorkspaceSection
                activeTab={activeTab}
                session={session}
                companySettings={companySettings}
                projects={projects}
                selectedProjectId={selectedProjectId}
                linkedProjectParam={searchParams.get('project')}
                linkedApprovalParam={searchParams.get('approval')}
                setSelectedProjectId={setSelectedProjectId}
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
                loading={notifLoading}
                error={notifError}
                onRetry={() => void mutateNotifications()}
              />
            )}

            <SupportSection
              visible={activeTab === 'support' && !currentDoc}
              session={session}
              projects={projects}
              tickets={clientSupportTickets}
              notificationsState={{ loading: notifLoading, error: notifError, onRetry: () => void mutateNotifications() }}
              selectedTicket={selectedTicket}
              setSelectedTicket={setSelectedTicket}
              isSubmitModalOpen={isSubmitModalOpen}
              setIsSubmitModalOpen={setIsSubmitModalOpen}
              onRefreshNotifications={async () => { await mutateNotifications() }}
            />

            {activeTab === 'profile' && !currentDoc && (
              <div className="p-4 sm:p-6 space-y-6 max-w-3xl">
                <div>
                  <h1 className="text-xl font-bold text-foreground">Company Profile</h1>
                  <p className="text-xs text-muted-foreground mt-1">Review your business profiles, and authorized client contact configurations.</p>
                </div>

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
                      <p className="text-foreground font-bold text-sm mt-0.5 break-all">{clientDetails?.website || session?.website || ''}</p>
                    </div>
                    <div>
                      <p className="text-muted-foreground font-medium">GST registration</p>
                      <p className="text-foreground font-bold text-sm mt-0.5">{clientDetails?.gst || session?.gst || 'GST not provided'}</p>
                    </div>
                    <div className="sm:col-span-2">
                      <p className="text-muted-foreground font-medium">Billing Address</p>
                      <p className="text-foreground font-bold text-sm mt-0.5">{clientDetails?.address || session?.address || '—'}</p>
                    </div>
                  </CardContent>
                </Card>

                <Card className="bg-card border-border/80 text-xs mt-6">
                  <CardHeader className="border-b border-border/40">
                    <CardTitle className="text-sm font-bold text-primary uppercase tracking-wider">Cloud Storage Connections</CardTitle>
                  </CardHeader>
                  <CardContent className="p-4 sm:p-6 space-y-6">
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
                            <Button variant="outline" size="sm" onClick={handleRefreshGoogle} disabled={actioningConn} className="gap-1.5 text-xs w-full justify-center">
                              <RefreshCw className={`h-3.5 w-3.5 ${actioningConn ? 'animate-spin' : ''}`} />
                              Refresh Connection
                            </Button>
                            <Button variant="outline" size="sm" onClick={handleConnectGoogle} disabled={actioningConn} className="gap-1.5 text-xs w-full justify-center text-primary dark:text-orchid border-primary/25 hover:bg-primary/10">
                              <RefreshCw className="h-3.5 w-3.5" />
                              Reconnect Account
                            </Button>
                            <Button variant="outline" size="sm" onClick={handleDisconnectGoogle} disabled={actioningConn} className="gap-1.5 text-xs w-full justify-center text-red-700 dark:text-red-400 border-red-500/25 hover:bg-red-500/10">
                              <Unlink className="h-3.5 w-3.5" />
                              Disconnect Account
                            </Button>
                          </>
                        ) : (
                          <Button variant="default" size="sm" onClick={handleConnectGoogle} disabled={actioningConn} className="gap-1.5 text-xs w-full justify-center font-semibold">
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
