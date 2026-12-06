'use client'
import { useEffect, useState, useCallback, useRef, useMemo, Suspense } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Progress } from '@/components/ui/progress'
import { Checkbox } from '@/components/ui/checkbox'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from '@/components/ui/table'
import { ScrollArea } from '@/components/ui/scroll-area'
import { useConfirmDialog } from '@/components/ui/confirm-dialog'
import { useToast } from '@/hooks/use-toast'
import { supabase, isSupabaseConfigured } from '@/lib/supabase'
import { formatCurrency, formatDate, cn, getInitials } from '@/lib/utils'
import { DataTable } from '@/components/ui/data-table'
import { TableSkeleton } from '@/components/ui/skeletons'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import { useTheme } from 'next-themes'
import {
  Search, FileText, Download, Clock, CheckCircle2, AlertTriangle, FileCheck2,
  FolderOpen, Building2, User, Loader2, RefreshCw, LogOut, FileSignature,
  LayoutDashboard, Briefcase, Bell, HelpCircle, Send, Printer, ArrowLeft,
  Shield, History, Globe, UserCheck, Eye, X, Check, ChevronRight, ChevronLeft, Scale,
  Coins, TrendingUp, Menu, PenTool, Type, Calendar, Link2, ExternalLink,
  Sun, Moon, BellRing, Cloud, HardDrive, Unlink, Bug, Palette, Laptop, Inbox, Archive,
  BarChart3, Plus, Settings, Home, Activity, Target
} from 'lucide-react'
import { HeroKpiStrip } from '@/components/ui/hero-kpi-strip'
import { ReferencePageHeader, UnderlineTabs, FilterRibbon } from '@/components/ui/reference-header'
import { StackedBarCard, DonutDistributionCard } from '@/components/ui/reference-charts'
import { BreakdownTableCard } from '@/components/ui/breakdown-table-card'
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip'
import dynamic from 'next/dynamic'
import useSWR from 'swr'
import { calculateProjectProgress, getMilestoneProgressPct } from '@/lib/project-execution-types'
import {
  BudgetMode,
  MonthlyBudgetEntry,
  formatMonthKeyLabel,
  getProjectBudgetSummary,
  hydrateProjectBudgetFields,
} from '@/lib/project-budget'
import { MonthlyBudgetLedgerCard } from '@/components/projects/MonthlyBudgetManager'

import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { GlobalSearch } from '@/components/ui/global-search'
import { UniversalTimeline } from '@/components/ui/version-timeline'
import { downloadAuthorizedFile, extractGoogleDriveFileId, fetchSharedSettings } from '@/lib/download-helper'
import { formatters } from '@/lib/ads/aggregator'
import { getCachedData, setCachedData } from '@/lib/data-cache'
import { usePushNotifications } from '@/hooks/use-push-notifications'
import {
  ERP_TIMEZONE,
  buildDocumentTimeline,
  extractMeetingNotes,
  formatMeetingDate,
  formatMeetingTime,
  formatTimelineTimestamp,
} from '@/lib/date-format'

const AdsDashboard = dynamic(() => import('@/components/ads/ads-dashboard').then(m => m.AdsDashboard), {
  ssr: false,
  loading: () => (
    <div className="py-12 flex items-center justify-center text-xs text-muted-foreground gap-2">
      <Loader2 className="h-4 w-4 animate-spin text-primary" /> Loading Analytics Dashboard...
    </div>
  )
})

const GoogleDriveExplorer = dynamic(() => import('@/components/ui/google-drive-explorer').then(m => m.GoogleDriveExplorer), {
  ssr: false,
  loading: () => (
    <div className="py-12 flex items-center justify-center text-xs text-muted-foreground gap-2">
      <Loader2 className="h-4 w-4 animate-spin text-primary" /> Loading File Explorer...
    </div>
  )
})

// Simple Dialog mock/adapter in case custom Dialog components are missing
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog"

function buildCalBookingUrl(baseUrl: string, session: any): string {
  if (!baseUrl) return ''
  try {
    const url = new URL(baseUrl)
    if (session?.name) url.searchParams.set('name', String(session.name).trim())
    if (session?.email) url.searchParams.set('email', String(session.email).trim())
    if (session?.phone) url.searchParams.set('attendeePhoneNumber', String(session.phone).trim())
    if (session?.company) url.searchParams.set('metadata[company]', String(session.company).trim())
    return url.toString()
  } catch {
    return baseUrl
  }
}

interface ClientDoc {
  id: string
  docId: string
  type: 'Quotation' | 'Invoice' | 'SOW' | 'Agreement' | 'Marketing'
  title: string
  amount: number
  status: string
  date: string
  token: string | null
  raw: any
  published_version: number
  published_at: string
  viewed_at: string | null
  downloaded_at: string | null
  signed_at: string | null
  visibility_status: string
}

const GENERIC_PROJECT_NAMES = new Set(['service quotation', 'service agreement', 'scope of work', 'tax invoice'])

function getSharedDocumentValueSummary(docs: ClientDoc[]) {
  const groups = new Map<string, ClientDoc[]>()
  for (const doc of docs) {
    const raw = doc.raw || {}
    const clientKey = String(raw.client_id || raw.client_email || raw.email || raw.client || '').trim().toLowerCase()
    const projectId = raw.project_id || raw.projectId || raw.workspace_id
    const serviceIds = Array.isArray(raw.service_ids)
      ? raw.service_ids.map((id: unknown) => String(id)).filter(Boolean).sort()
      : Array.isArray(raw.serviceIds)
        ? raw.serviceIds.map((id: unknown) => String(id)).filter(Boolean).sort()
        : []
    const projectName = String(
      raw.project_title
      || raw.project_name
      || (typeof raw.project === 'string' ? raw.project : raw.project?.title || raw.project?.name)
      || ''
    ).trim().toLowerCase()
    const scopeKey = projectId
      ? `project:${clientKey}:${projectId}`
      : serviceIds.length
        ? `services:${clientKey}:${serviceIds.join('|')}`
        : projectName && !GENERIC_PROJECT_NAMES.has(projectName)
          ? `name:${clientKey}:${projectName}`
          : `document:${doc.type}:${doc.id}`
    groups.set(scopeKey, [...(groups.get(scopeKey) || []), doc])
  }

  const contributionByDocument = new Map<string, number>()
  let totalValue = 0
  Array.from(groups.values()).forEach(group => {
    const invoices = group.filter(doc => doc.type === 'Invoice')
    const billedDocuments = invoices.length > 0 ? invoices : group
    const groupValue = invoices.length > 0
      ? invoices.reduce((sum, doc) => sum + Math.max(0, Number(doc.amount) || 0), 0)
      : Math.max(0, ...group.map(doc => Number(doc.amount) || 0))
    totalValue += groupValue
    const rawTotal = billedDocuments.reduce((sum, doc) => sum + Math.max(0, Number(doc.amount) || 0), 0)
    if (rawTotal > 0) {
      for (const doc of billedDocuments) {
        const key = `${doc.type}:${doc.id}`
        contributionByDocument.set(key, groupValue * Math.max(0, Number(doc.amount) || 0) / rawTotal)
      }
    } else if (billedDocuments.length > 0) {
      contributionByDocument.set(`${billedDocuments[0].type}:${billedDocuments[0].id}`, groupValue)
    }
  })

  return { totalValue, projectCount: groups.size, contributionByDocument }
}

interface Project {
  id: string
  docId: string
  title: string
  client: string
  stack: string
  status: string
  created: string
  history: { date: string; action: string }[]
  type?: string
  progress?: number
  milestones?: string[]
  budget?: number
  spent?: number
  budgetMode?: BudgetMode
  monthlyBudgets?: MonthlyBudgetEntry[]
  timeline?: string
  pm?: string
  currentStage?: string
  sprintGoal?: string
}

interface ClientNotification {
  id: string
  client_id?: string
  title: string
  message: string
  is_read: boolean
  created_at: string
  type?: string
  status?: string
  priority?: string
  assigned_to?: string
  reply?: string
  updated_at?: string
  project_id?: string
  request_type?: string
  attachments?: any[]
  timeline?: any[]
}

function ClientDashboardContent() {
  const { theme, setTheme } = useTheme()
  const { confirm: confirmDialog, ConfirmDialog } = useConfirmDialog()
  const [session, setSession] = useState<any>(null)
  const [sessionReady, setSessionReady] = useState(false)
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [realtimeConnected, setRealtimeConnected] = useState(false)
  const [activeTab, setActiveTab] = useState<string>('dashboard')
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false)

  // Data States
  const [docs, setDocs] = useState<ClientDoc[]>([])
  const [projects, setProjects] = useState<Project[]>([])
  const [pdfRevision, setPdfRevision] = useState(0)

  // ─── PROJECT WORKSPACE CLIENT STATES ───
  const [workspaceRequirements, setWorkspaceRequirements] = useState<any[]>([])
  const [workspaceSubmissions, setWorkspaceSubmissions] = useState<any[]>([])
  const [workspaceFiles, setWorkspaceFiles] = useState<any[]>([])
  const [workspaceLinks, setWorkspaceLinks] = useState<any[]>([])
  const [workspaceReports, setWorkspaceReports] = useState<any[]>([])
  const [workspaceTimeline, setWorkspaceTimeline] = useState<any[]>([])
  const [workspaceApprovals, setWorkspaceApprovals] = useState<any[]>([])
  const [workspaceMeetings, setWorkspaceMeetings] = useState<any[]>([])
  const [workspaceMilestones, setWorkspaceMilestones] = useState<any[]>([])
  const [workspaceTasks, setWorkspaceTasks] = useState<any[]>([])
  const [workspaceAnnouncements, setWorkspaceAnnouncements] = useState<any[]>([])
  const [selectedProjectId, setSelectedProjectId] = useState<string | null>(null)
  const [clientProjectTab, setClientProjectTab] = useState<'overview' | 'milestones' | 'tasks' | 'files' | 'timeline'>('overview')

  // ─── PERFORMANCE REPORT SHOWCASE STATES ───
  const [adsReports, setAdsReports] = useState<any[]>([])
  const [selectedAdsReport, setSelectedAdsReport] = useState<any | null>(null)
  const [loadingAdsReport, setLoadingAdsReport] = useState<boolean>(false)
  const [clientReportsTab, setClientReportsTab] = useState<'performance' | 'audits'>('performance')
  const [overviewSubTab, setOverviewSubTab] = useState<string>('summary')
  const [compareBillingOverlay, setCompareBillingOverlay] = useState<boolean>(true)
  const [biChartMode, setBiChartMode] = useState<'pipeline' | 'campaigns'>('pipeline')
  const [auditFilterModule, setAuditFilterModule] = useState<'All' | 'Documents' | 'Projects' | 'Meetings' | 'Support'>('All')

  // Client Submissions Form States
  const [activeSubmittingReq, setActiveSubmittingReq] = useState<any | null>(null)
  const [clientTextResponse, setClientTextResponse] = useState('')
  const [clientLinksInput, setClientLinksInput] = useState('')
  const [clientUploadFiles, setClientUploadFiles] = useState<File[]>([])
  const [clientSubmissionNotes, setClientSubmissionNotes] = useState('')
  const [submittingRequirementState, setSubmittingRequirementState] = useState(false)

  // Client General File Upload Form States
  const [clientGeneralFile, setClientGeneralFile] = useState<File | null>(null)
  const [clientFileCategory, setClientFileCategory] = useState('Brand Logo')
  const [clientFileNotes, setClientFileNotes] = useState('')
  const [uploadingClientFile, setUploadingClientFile] = useState(false)
  const [notifications, setNotifications] = useState<ClientNotification[]>([])
  const [companySettings, setCompanySettings] = useState<any>(null)
  const [clientDetails, setClientDetails] = useState<any>(null)
  const [showPushBanner, setShowPushBanner] = useState(false)

  // ─── Support Center State Variables ───
  const [teamMembers, setTeamMembers] = useState<any[]>([])
  const [selectedTicket, setSelectedTicket] = useState<any | null>(null)
  const [chatMessages, setChatMessages] = useState<any[]>([])
  const [loadingMessages, setLoadingMessages] = useState(false)
  const [chatInput, setChatInput] = useState('')
  const [chatFiles, setChatFiles] = useState<File[]>([])
  const [sendingMessage, setSendingMessage] = useState(false)
  const [activeTicketTab, setActiveTicketTab] = useState<string>('open')

  // guided ticket form states
  const [isSubmitModalOpen, setIsSubmitModalOpen] = useState(false)
  const [newTicketType, setNewTicketType] = useState('general')
  const [newTicketProjectId, setNewTicketProjectId] = useState('none')
  const [newTicketPriority, setNewTicketPriority] = useState('medium')
  const [newTicketSubject, setNewTicketSubject] = useState('')
  const [newTicketDescription, setNewTicketDescription] = useState('')
  const [newTicketFiles, setNewTicketFiles] = useState<File[]>([])

  const getAssignedManagerName = (assignedToId: string) => {
    if (!assignedToId) return 'Unassigned'
    const member = teamMembers.find(m => m.profile_id === assignedToId || m.id === assignedToId || m.email?.toLowerCase() === assignedToId.toLowerCase())
    return member ? member.name : 'Netgain Support Manager'
  }

  const fetchTicketMessages = async (ticketId: string) => {
    setLoadingMessages(true)
    try {
      const { data, error } = await supabase
        .from('support_messages')
        .select('*')
        .eq('ticket_id', ticketId)
        .order('created_at', { ascending: true })
      if (!error && data) {
        setChatMessages(data)
      }
    } catch (err) {
      console.error('Error fetching ticket messages:', err)
    } finally {
      setLoadingMessages(false)
    }
  }

  useEffect(() => {
    if (selectedTicket?.id) {
      fetchTicketMessages(selectedTicket.id)

      const channel = supabase
        .channel(`ticket-messages-${selectedTicket.id}`)
        .on(
          'postgres_changes',
          { event: 'INSERT', schema: 'public', table: 'support_messages', filter: `ticket_id=eq.${selectedTicket.id}` },
          (payload: any) => {
            setChatMessages(prev => {
              if (prev.some(m => m.id === payload.new.id)) return prev
              return [...prev, payload.new]
            })
            if (payload.new?.sender_role !== 'client') {
              toast({ title: '💬 New Support Reply', description: payload.new?.message?.slice(0, 80) })
            }
          }
        )
        .subscribe()

      return () => {
        supabase.removeChannel(channel)
      }
    }
  }, [selectedTicket?.id])

  // Cloud Connections State
  const [googleConn, setGoogleConn] = useState<any>(null)
  const [loadingConn, setLoadingConn] = useState(true)
  const [actioningConn, setActioningConn] = useState(false)
  const searchParams = useSearchParams()

  const fetchConnection = async () => {
    if (!session?.id) return
    try {
      const res = await fetch('/api/storage/google/connection', {
        headers: {
          Authorization: `Bearer client:${session.id}`
        }
      })
      const data = await res.json()
      if (res.ok && data.connected) {
        setGoogleConn(data)
      } else {
        setGoogleConn(null)
      }
    } catch (e) {
      console.error('Error fetching Google connection:', e)
    } finally {
      setLoadingConn(false)
    }
  }

  const handleConnectGoogle = async () => {
    if (!session?.id) return
    setActioningConn(true)
    try {
      const res = await fetch(`/api/storage/google/auth-url?clientUserId=${session.id}`)
      const data = await res.json()
      if (res.ok && data.url) {
        window.location.href = data.url
      } else {
        toast({ title: 'Connection Failed', description: data.error || 'Failed to get auth URL', variant: 'destructive' })
      }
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
    if (!confirmed) return
    setActioningConn(true)
    try {
      const res = await fetch('/api/storage/google/connection', {
        method: 'DELETE',
        headers: {
          Authorization: `Bearer client:${session.id}`
        }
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
        headers: {
          Authorization: `Bearer client:${session.id}`
        }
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

  // Load connection and check redirects
  useEffect(() => {
    if (session?.id) {
      fetchConnection()
    }
  }, [session])

  useEffect(() => {
    const connected = searchParams.get('connected')
    const error = searchParams.get('error')

    if (connected === 'true') {
      toast({ title: '✅ Google Drive Connected!', description: 'Your Google account has been successfully linked.' })
      window.history.replaceState({}, '', '/client/dashboard?tab=profile')
    }

    if (error === 'google_oauth_not_configured') {
      toast({
        title: '⚠️ Google OAuth Not Configured',
        description: 'Please contact support to configure Google Client Credentials.',
        variant: 'destructive'
      })
      window.history.replaceState({}, '', '/client/dashboard?tab=profile')
    } else if (error) {
      toast({
        title: '⚠️ Connection Error',
        description: decodeURIComponent(error),
        variant: 'destructive'
      })
      window.history.replaceState({}, '', '/client/dashboard?tab=profile')
    }
  }, [searchParams])

  // ── Web Push Notifications (Client Portal) ────────────────────────────
  const { permission: pushPermission, isSupported: pushSupported, isRegistering: pushRegistering, requestPermission: requestPushPermission, unsubscribe: unsubscribePush } = usePushNotifications({
    userType: 'client',
    userId: session?.email || '',
    clientCompany: session?.company || '',
    enabled: !!session?.email,
  })

  const pendingActions = useMemo(() => {
    const actions: { label: string; actionText: string; type: string; onClick: () => void }[] = []

    // 1. Documents awaiting signature
    docs.filter(d => ['Quotation', 'Agreement', 'SOW'].includes(d.type) && ['sent', 'published', 'viewed', 'needs revision'].includes(d.status)).forEach(d => {
      actions.push({
        label: `Action Required: E-Sign ${d.type}`,
        actionText: `${d.title} (${d.docId}) needs your signature/approval.`,
        type: 'esign',
        onClick: () => openDoc(d)
      })
    })

    // 2. Unpaid invoices
    docs.filter(d => d.type === 'Invoice' && d.status !== 'paid').forEach(d => {
      actions.push({
        label: `Payment Pending: Tax Invoice`,
        actionText: `Invoice ${d.docId} for ${formatCurrency(d.amount)} is awaiting payment.`,
        type: 'payment',
        onClick: () => openDoc(d)
      })
    })

    // 3. Pending requirements
    workspaceRequirements.filter(r => r.status === 'pending' || r.status === 'open' || r.status === 'needs revision').forEach(r => {
      actions.push({
        label: `Information Needed: Project Requirement`,
        actionText: `Please submit details/files for: "${r.title}".`,
        type: 'requirement',
        onClick: () => {
          setActiveTab('workspace-reqs')
          setSelectedProjectId(r.project_id)
        }
      })
    })

    return actions
  }, [docs, workspaceRequirements])

  // UI Interaction States
  const [search, setSearch] = useState('')
  const [selectedDoc, setSelectedDoc] = useState<ClientDoc | null>(null)
  const [documentLoading, setDocumentLoading] = useState(false)
  const [documentError, setDocumentError] = useState('')
  const [documentRetryKey, setDocumentRetryKey] = useState(0)
  const [showSignModal, setShowSignModal] = useState(false)
  const [signerName, setSignerName] = useState('')
  const [signingAgreed, setSigningAgreed] = useState(false)
  const [showRevisionModal, setShowRevisionModal] = useState(false)
  const [revisionNotes, setRevisionNotes] = useState('')
  const [submittingAction, setSubmittingAction] = useState(false)

  // E-Signature Pad states
  const [sigType, setSigType] = useState<'draw' | 'type'>('draw')
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [isDrawing, setIsDrawing] = useState(false)
  const [drawHistory, setDrawHistory] = useState<string[]>([])
  const [drawSaved, setDrawSaved] = useState(false)
  const [savedDrawData, setSavedDrawData] = useState<string | null>(null)
  const [selectedFont, setSelectedFont] = useState('DancingScript')
  const [typeSaved, setTypeSaved] = useState(false)

  const documentColumns = useMemo(() => [
    {
      header: 'Document Number',
      accessor: 'docId',
      sortable: true,
      cell: (doc: ClientDoc) => (
        <span className="font-sans tabular-nums-lining text-primary font-semibold">{doc.docId}</span>
      )
    },
    {
      header: 'Title',
      accessor: 'title',
      sortable: true,
      cell: (doc: ClientDoc) => (
        <span className="font-semibold text-foreground">{doc.title}</span>
      )
    },
    {
      header: 'Version',
      accessor: 'published_version',
      sortable: true,
      cell: (doc: ClientDoc) => (
        <span className="text-muted-foreground">V{doc.published_version}</span>
      )
    },
    {
      header: 'Date Shared',
      accessor: 'date',
      sortable: true,
      cell: (doc: ClientDoc) => (
        <span className="text-muted-foreground">{formatDate(doc.date)}</span>
      )
    },
    {
      header: 'Status',
      accessor: 'status',
      sortable: true,
      cell: (doc: ClientDoc) => getStatusBadgeStyled(doc.status)
    },
    {
      header: 'Value / Amount',
      accessor: 'amount',
      sortable: true,
      className: 'text-right',
      cell: (doc: ClientDoc) => (
        <span className="font-bold text-primary">
          {doc.type === 'Marketing' ? '—' : (doc.amount > 0 ? formatCurrency(doc.amount) : '—')}
        </span>
      )
    },
    {
      header: 'Actions',
      accessor: 'actions',
      className: 'text-right',
      cell: (doc: ClientDoc) => (
        <div className="flex justify-end gap-1.5" onClick={e => e.stopPropagation()}>
          <Button onClick={() => openDoc(doc)} variant="outline" size="sm" className="h-7 text-[10px] border-border bg-transparent text-foreground/90">
            View
          </Button>
          <Button onClick={() => handleDownloadPdf(doc)} variant="ghost" size="icon" className="h-7 w-7 text-primary hover:bg-primary/10">
            <Download className="h-3.5 w-3.5" />
          </Button>
        </div>
      )
    }
  ], [])

  const combinedFilesAndLinks = useMemo(() => {
    if (!selectedProjectId) return []
    const f = workspaceFiles
      .filter(file => file.project_id === selectedProjectId && file.visibility === 'Published to Client')
      .map(file => ({ ...file, id: `file-${file.id}` }))
    const l = workspaceLinks
      .filter(link => link.project_id === selectedProjectId && link.visibility === 'Published to Client')
      .map(link => ({
        ...link,
        id: `link-${link.id}`,
        name: link.title,
        uploaded_by: 'Admin Team',
        uploaded_at: link.published_at
      }))
    return [...f, ...l]
  }, [workspaceFiles, workspaceLinks, selectedProjectId])

  const filesColumns = useMemo(() => [
    {
      header: 'Name',
      accessor: 'name',
      sortable: true,
      cell: (row: any) => (
        <span className="font-semibold text-foreground truncate max-w-[180px] block">
          {row.name}
        </span>
      )
    },
    {
      header: 'Category',
      accessor: 'category',
      sortable: true,
      cell: (row: any) => (
        <span className={row.url ? 'text-primary font-bold' : ''}>
          {row.url ? `${row.category} Link` : row.category}
        </span>
      )
    },
    {
      header: 'Uploaded By',
      accessor: 'uploaded_by',
      sortable: true,
      cell: (row: any) => (
        <span className="text-muted-foreground">{row.uploaded_by || 'Admin Team'}</span>
      )
    },
    {
      header: 'Upload Date',
      accessor: 'uploaded_at',
      sortable: true,
      cell: (row: any) => (
        <span className="text-muted-foreground">{formatDate(row.uploaded_at)}</span>
      )
    },
    {
      header: 'Actions',
      accessor: 'actions',
      className: 'text-right',
      cell: (row: any) => {
        if (row.url) {
          return (
            <a href={row.url} target="_blank" rel="noopener noreferrer" className="inline-block" onClick={e => e.stopPropagation()}>
              <Button variant="ghost" size="icon" className="h-7 w-7 text-primary hover:bg-primary/10">
                <ExternalLink className="h-3.5 w-3.5" />
              </Button>
            </a>
          )
        }
        return (
          <Button
            variant="ghost"
            size="icon"
            className="h-7 w-7 text-primary hover:bg-primary/10"
            title="Download file"
            onClick={async (e) => {
              e.stopPropagation()
              try {
                if (extractGoogleDriveFileId(row.file_path)) {
                  await downloadAuthorizedFile(row.file_path, row.name, row.project_id)
                } else {
                  const a = document.createElement('a')
                  a.href = row.file_path
                  a.target = '_blank'
                  a.rel = 'noopener noreferrer'
                  a.download = row.name || 'file'
                  document.body.appendChild(a)
                  a.click()
                  document.body.removeChild(a)
                }
              } catch (err: any) {
                toast({ title: 'Download Failed', description: err?.message || 'Unable to download file.', variant: 'destructive' })
              }
            }}
          >
            <Download className="h-3.5 w-3.5" />
          </Button>
        )
      }
    }
  ], [])

  const reportsColumns = useMemo(() => [
    {
      header: 'Report Title',
      accessor: 'title',
      sortable: true,
      cell: (rep: any) => (
        <span className="font-semibold text-foreground">{rep.title}</span>
      )
    },
    {
      header: 'Report Type',
      accessor: 'report_type',
      sortable: true,
      cell: (rep: any) => (
        <Badge className="bg-primary/10 text-primary border border-gold/20 text-[9px] capitalize">
          {rep.report_type}
        </Badge>
      )
    },
    {
      header: 'Version',
      accessor: 'version',
      sortable: true,
      cell: (rep: any) => (
        <span className="text-muted-foreground">V{rep.version}</span>
      )
    },
    {
      header: 'Publication Date',
      accessor: 'uploaded_at',
      sortable: true,
      cell: (rep: any) => (
        <span className="text-muted-foreground">{formatDate(rep.uploaded_at)}</span>
      )
    },
    {
      header: 'Actions',
      accessor: 'actions',
      className: 'text-right',
      cell: (rep: any) => (
        <Button
          variant="outline"
          size="sm"
          className="h-7 text-[10px] border-border bg-transparent text-foreground/90"
          onClick={async (e) => {
            e.stopPropagation()
            try {
              if (extractGoogleDriveFileId(rep.file_path)) {
                await downloadAuthorizedFile(rep.file_path, rep.title || 'report', rep.project_id)
              } else {
                const a = document.createElement('a')
                a.href = rep.file_path
                a.target = '_blank'
                a.rel = 'noopener noreferrer'
                a.download = rep.title || 'report'
                document.body.appendChild(a)
                a.click()
                document.body.removeChild(a)
              }
            } catch (err: any) {
              toast({ title: 'Download Failed', description: err?.message || 'Unable to download report.', variant: 'destructive' })
            }
          }}
        >
          Download PDF
        </Button>
      )
    }
  ], [])

  const fonts = [
    { name: 'Dancing Script', value: 'DancingScript', family: 'Dancing Script, cursive' },
    { name: 'Alex Brush', value: 'AlexBrush', family: 'Alex Brush, cursive' },
    { name: 'Sacramento', value: 'Sacramento', family: 'Sacramento, cursive' }
  ]

  const router = useRouter()
  const { toast } = useToast()

  // Support Form State
  const [supportSubject, setSupportSubject] = useState('')
  const [supportMessage, setSupportMessage] = useState('')

  // ─── 1. Read session from localStorage (client-side only) ───
  useEffect(() => {
    const cached = localStorage.getItem('netgain_client_session')
    if (!cached) {
      router.push('/client/login')
      return
    }
    try {
      const sess = JSON.parse(cached)
      setSession(sess)
    } catch {
      localStorage.removeItem('netgain_client_session')
      router.push('/client/login')
    }
    setSessionReady(true)
  }, [])

  // Show push permission banner 2 seconds after login if not yet granted
  useEffect(() => {
    if (pushSupported && pushPermission === 'default' && session?.email) {
      const timer = setTimeout(() => setShowPushBanner(true), 2500)
      return () => clearTimeout(timer)
    }
    if (pushPermission === 'granted' || pushPermission === 'denied') {
      setShowPushBanner(false)
    }
  }, [pushSupported, pushPermission, session?.email])

  const handleEnableClientPush = async () => {
    const granted = await requestPushPermission()
    setShowPushBanner(false)
    if (granted) {
      toast({ title: '🔔 Notifications enabled', description: 'You’ll get alerts when documents are shared or requirements are added.' })
    }
  }

  // ─── 2. Fetch Client Data ───
  // ─── 2. If no session, redirect to login ───
  useEffect(() => {
    if (sessionReady && !session) {
      router.push('/client/login')
    }
  }, [session, sessionReady, router])

  // ─── 3. Global document/project fetcher logic ───
  const fetchClientDataSWR = async () => {
    if (!session) return null
    try {
      const clientEmail = (session.email || '').toLowerCase().trim()
      const clientCompany = (session.company || '').toLowerCase().trim()

      const matchDoc = (doc: any) => {
        const dClient = (doc.client || '').toLowerCase().trim()
        const dEmail = (doc.email || doc.client_email || '').toLowerCase().trim()
        return dClient === clientCompany || dClient === (session.name || '').toLowerCase().trim() || dEmail === clientEmail
      }

      // Batch 1: Core client data, notifications, settings, meetings, team members, and published ads reports in parallel
      const [
        quosRes, sowsRes, agrsRes, invsRes, mrRes, projRes,
        notifRes, tokensRes, compSettings, clientRes, meetsRes, teamRes, adsJson
      ] = await Promise.all([
        supabase.from('quotations').select('*'),
        supabase.from('sows').select('*'),
        supabase.from('agreements').select('*'),
        supabase.from('invoices').select('*'),
        supabase.from('marketing_reports').select('*'),
        supabase.from('projects').select('id, doc_id, title, client, status, stack, created_at, history'),
        supabase.from('client_notifications').select('*').or(`client_id.eq."${session.company}",client_id.eq."${session.email}"`).order('created_at', { ascending: false }),
        supabase.from('document_tokens').select('document_type, document_id, token').eq('status', 'active'),
        fetchSharedSettings(true),
        session.clientId ? supabase.from('crm_clients').select('website, address, gst').eq('id', session.clientId).maybeSingle() : Promise.resolve({ data: null }),
        supabase.from('meetings').select('*').or(`client_email.eq."${clientEmail}",client_name.eq."${session.company}"`).order('meeting_date', { ascending: false }),
        supabase.from('team_members').select('id, name, email, profile_id'),
        fetch('/api/ads/client/reports', {
          headers: session.token ? { Authorization: `Bearer ${session.token}` } : {},
          credentials: 'include',
          cache: 'no-store'
        }).then(r => (r.ok ? r.json() : { reports: [] })).catch(() => ({ reports: [] }))
      ])

      const clDetails = clientRes && clientRes.data ? clientRes.data : null

      // Build token lookup map
      const tokenMap = new Map<string, string>()
      if (tokensRes.data) {
        tokensRes.data.forEach((t: any) => {
          tokenMap.set(`${t.document_type}_${t.document_id}`, t.token)
        })
      }

      const combined: ClientDoc[] = []
        ; (quosRes.data || []).filter(matchDoc).filter(q => q.published && q.visibility_status !== 'hidden').forEach(q => combined.push({
          id: q.id, docId: q.doc_id, type: 'Quotation', title: q.project_title || 'Service Quotation', amount: Number(q.amount) || 0, status: q.status || 'published', date: q.created || q.created_at?.slice(0, 10), token: tokenMap.get(`Quotation_${q.id}`) || null, raw: q, published_version: q.published_version || 1, published_at: q.published_at || q.created_at, viewed_at: q.viewed_at, downloaded_at: q.downloaded_at, signed_at: q.signed_at, visibility_status: q.visibility_status || 'visible'
        }))
        ; (sowsRes.data || []).filter(matchDoc).filter(s => s.published && s.visibility_status !== 'hidden').forEach(s => combined.push({
          id: s.id, docId: s.doc_id, type: 'SOW', title: s.project || 'Scope of Work', amount: Number(s.value) || 0, status: s.status || 'published', date: s.created || s.created_at?.slice(0, 10), token: tokenMap.get(`SOW_${s.id}`) || null, raw: s, published_version: s.published_version || 1, published_at: s.published_at || s.created_at, viewed_at: s.viewed_at, downloaded_at: s.downloaded_at, signed_at: s.signed_at, visibility_status: s.visibility_status || 'visible'
        }))
        ; (agrsRes.data || []).filter(matchDoc).filter(a => a.published && a.visibility_status !== 'hidden').forEach(a => combined.push({
          id: a.id, docId: a.doc_id, type: 'Agreement', title: a.type || 'Service Agreement', amount: Number(a.value) || 0, status: a.status || 'published', date: a.created || a.created_at?.slice(0, 10), token: tokenMap.get(`Agreement_${a.id}`) || null, raw: a, published_version: a.published_version || 1, published_at: a.published_at || a.created_at, viewed_at: a.viewed_at, downloaded_at: a.downloaded_at, signed_at: a.signed_at, visibility_status: a.visibility_status || 'visible'
        }))
        ; (invsRes.data || []).filter(matchDoc).filter(i => i.published && i.visibility_status !== 'hidden').forEach(i => combined.push({
          id: i.id, docId: i.doc_id, type: 'Invoice', title: `Tax Invoice — ${i.doc_id}`, amount: Number(i.amount) || 0, status: i.status || 'published', date: i.created || i.created_at?.slice(0, 10), token: tokenMap.get(`Invoice_${i.id}`) || null, raw: i, published_version: i.published_version || 1, published_at: i.published_at || i.created_at, viewed_at: i.viewed_at, downloaded_at: i.downloaded_at, signed_at: i.signed_at, visibility_status: i.visibility_status || 'visible'
        }))
        ; (mrRes.data || []).filter(matchDoc).filter(r => r.published && r.visibility_status !== 'hidden').forEach(r => {
          let titleVal = 'Marketing Performance Report'
          try { const parsed = JSON.parse(r.title); if (parsed && parsed.period) titleVal = `Marketing Report — ${parsed.period}` } catch { }
          combined.push({
            id: r.id, docId: r.doc_id, type: 'Marketing', title: titleVal, amount: 0, status: r.status || 'published', date: r.created || r.created_at?.slice(0, 10), token: null, raw: r, published_version: r.published_version || 1, published_at: r.published_at || r.created_at, viewed_at: r.viewed_at, downloaded_at: r.downloaded_at, signed_at: r.signed_at, visibility_status: r.visibility_status || 'visible'
          })
        })

      if (combined.length > 0) {
        const { data: timelineRows, error: timelineError } = await supabase
          .from('document_timeline')
          .select('document_id, document_type, event, user_name, created_at, notes')
          .in('document_id', combined.map(doc => doc.id))
          .order('created_at', { ascending: true })
        if (timelineError) {
          console.warn('[CLIENT DOCUMENT TIMELINE] Could not load timeline events:', timelineError.message)
        } else {
          for (const doc of combined) {
            doc.raw.documentTimeline = (timelineRows || []).filter((entry: any) =>
              entry.document_id === doc.id && entry.document_type?.toLowerCase() === doc.type.toLowerCase()
            )
          }
        }
      }

      const matchedProjects: Project[] = (projRes.data || []).filter(matchDoc).map((p: any) => {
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
          sprintGoal: extra.sprintGoal || ''
        }
      })

      let reqList: any[] = []
      let pFilesList: any[] = []
      let pLinksList: any[] = []
      let pRepsList: any[] = []
      let pTimeList: any[] = []
      let pRisksList: any[] = []
      let pDepsList: any[] = []
      let pNotesList: any[] = []
      let pApprovalsList: any[] = []
      let subsList: any[] = []

      let milestonesList: any[] = []
      let tasksList: any[] = []
      let announcementsList: any[] = []

      if (matchedProjects.length > 0) {
        const projIds = matchedProjects.map(p => p.id)
        const [reqs, pFiles, pLinks, pReps, pTime, pApprovals, milRes, taskRes, annRes] = await Promise.all([
          supabase.from('project_requirements').select('*').in('project_id', projIds).order('created_at', { ascending: false }),
          supabase.from('project_files').select('*').in('project_id', projIds).eq('visibility', 'Published to Client').order('uploaded_at', { ascending: false }),
          supabase.from('project_links').select('*').in('project_id', projIds).eq('visibility', 'Published to Client').order('published_at', { ascending: false }),
          supabase.from('project_reports').select('*').in('project_id', projIds).eq('visibility', 'Published to Client').order('uploaded_at', { ascending: false }),
          supabase.from('project_activity_timeline').select('*').in('project_id', projIds).order('created_at', { ascending: false }),
          supabase.from('project_approvals').select('*').in('project_id', projIds).order('requested_at', { ascending: false }),
          supabase.from('project_milestones').select('*').in('project_id', projIds).order('order_index'),
          supabase.from('project_tasks').select('*').in('project_id', projIds).order('created_at'),
          supabase.from('project_announcements').select('*').in('project_id', projIds).eq('visibility', 'Published to Client').order('created_at', { ascending: false })
        ])

        reqList = reqs.data || []
        pFilesList = pFiles.data || []
        pLinksList = pLinks.data || []
        pRepsList = pReps.data || []
        // Redact internal-only notes, risks, dependencies, and internal labor cost entries from client timeline
        pTimeList = (pTime.data || []).filter((item: any) => {
          const act = (item.action || '').toLowerCase()
          const notes = (item.notes || '').toLowerCase()
          if (act.includes('internal note') || act.includes('risk') || act.includes('dependency') || act.includes('work log')) return false
          if (notes.includes('cost ₹') || notes.includes('internal only')) return false
          return true
        })
        pApprovalsList = pApprovals.data || []
        milestonesList = milRes.data || []
        tasksList = taskRes.data || []
        announcementsList = annRes.data || []

        if (reqList.length > 0) {
          const reqIds = reqList.map((r: any) => r.id)
          const { data: subs } = await supabase
            .from('project_requirement_submissions')
            .select('*')
            .in('requirement_id', reqIds)
            .order('submitted_at', { ascending: false })
          subsList = subs || []
        }
      }

      const returnData = {
        compSettings,
        clDetails,
        docs: combined,
        projects: matchedProjects,
        reqList,
        pFilesList,
        pLinksList,
        pRepsList,
        pTimeList,
        pApprovalsList,
        subsList,
        meetsList: meetsRes?.data || [],
        milestonesList,
        tasksList,
        announcementsList,
        notifications: notifRes.data || [],
        teamMembersList: teamRes?.data || [],
        adsReportsList: adsJson?.reports || []
      }

      // Publication can change independently of the portal cache. Never restore
      // previously published performance report cards from local storage.
      setCachedData(`client_portal_${session.email}`, { ...returnData, adsReportsList: [] })
      return returnData
    } catch (err) {
      console.error(err)
      return null
    }
  }

  const { data: swrData, mutate: refreshClientData } = useSWR(session ? ['client_data', session.email] : null, fetchClientDataSWR, {
    fallbackData: session ? getCachedData<any>(`client_portal_${session.email}`) ?? undefined : undefined,
    revalidateOnFocus: false,
    dedupingInterval: 30000,
  })

  useEffect(() => {
    if (swrData) {
      if (swrData.compSettings) setCompanySettings(swrData.compSettings)
      if (swrData.clDetails) setClientDetails(swrData.clDetails)
      setDocs(swrData.docs)
      setProjects(swrData.projects)
      setWorkspaceRequirements(swrData.reqList)
      setWorkspaceFiles(swrData.pFilesList)
      setWorkspaceLinks(swrData.pLinksList)
      setWorkspaceReports(swrData.pRepsList)
      setWorkspaceTimeline(swrData.pTimeList)
      setWorkspaceApprovals(swrData.pApprovalsList)
      setWorkspaceSubmissions(swrData.subsList)
      setWorkspaceMeetings(swrData.meetsList)
      setWorkspaceMilestones(swrData.milestonesList || [])
      setWorkspaceTasks(swrData.tasksList || [])
      setWorkspaceAnnouncements(swrData.announcementsList || [])
      setNotifications(swrData.notifications)
      if (swrData.teamMembersList) setTeamMembers(swrData.teamMembersList)
      const latestAdsReports = Array.isArray(swrData.adsReportsList) ? swrData.adsReportsList : []
      setAdsReports(latestAdsReports)
      setSelectedAdsReport((curr: any) => {
        if (!curr) return curr
        return latestAdsReports.some((r: any) => r.id === curr.id) ? curr : null
      })

      if (swrData.projects.length > 0 && !selectedProjectId) {
        setSelectedProjectId(swrData.projects[0].id)
      }
      setLoading(false)
    }
  }, [swrData])

  const handleViewAdsReport = async (reportId: string) => {
    setLoadingAdsReport(true)
    try {
      const res = await fetch(`/api/ads/client/reports/${reportId}`, {
        headers: session?.token ? { Authorization: `Bearer ${session.token}` } : {},
        credentials: 'include',
        cache: 'no-store'
      })
      const data = await res.json()
      if (res.ok && data.report) {
        setSelectedAdsReport(data.report)
      } else {
        if (res.status === 404) {
          setAdsReports((current: any[]) => current.filter((report) => report.id !== reportId))
          if (session?.email) {
            const cached = getCachedData<any>(`client_portal_${session.email}`)
            if (cached) setCachedData(`client_portal_${session.email}`, {
              ...cached,
              adsReportsList: (cached.adsReportsList || []).filter((report: any) => report.id !== reportId)
            })
          }
        }
        toast({ title: 'Unable to Load Report', description: data.error || 'Could not load report dashboard.', variant: 'destructive' })
      }
    } catch (err: any) {
      toast({ title: 'Error', description: err.message, variant: 'destructive' })
    } finally {
      setLoadingAdsReport(false)
    }
  }

  const fetchClientData = async (isRefresh = false, silent = false) => {
    if (isRefresh && !silent) setRefreshing(true)
    await refreshClientData()
    if (isRefresh && !silent) setRefreshing(false)
  }

  // Keep selectedDoc in sync with the latest data from docs (fixes status updates not showing immediately)
  useEffect(() => {
    if (selectedDoc) {
      const updated = docs.find(d => d.id === selectedDoc.id && d.type === selectedDoc.type)
      if (updated && JSON.stringify(updated) !== JSON.stringify(selectedDoc)) {
        setSelectedDoc(updated)
      }
    }
  }, [docs, selectedDoc])

  // ─── REAL-TIME SUBSCRIPTIONS ───
  useEffect(() => {
    if (!session || !isSupabaseConfigured()) return

    const clientCompany = (session.company || '').toLowerCase().trim()
    const clientEmail = (session.email || '').toLowerCase().trim()
    const clientName = (session.name || '').toLowerCase().trim()
    const matchesClient = (rawClientId?: string | null) => {
      const normalized = (rawClientId || '').toLowerCase().trim()
      if (!normalized || normalized === 'admin') return false
      return (
        (!!clientCompany && normalized === clientCompany) ||
        (!!clientEmail && normalized === clientEmail) ||
        (!!clientName && normalized === clientName)
      )
    }

    let refreshTimer: ReturnType<typeof setTimeout> | null = null
    const scheduleRefresh = (bumpPdf = false) => {
      if (bumpPdf) setPdfRevision(r => r + 1)
      if (refreshTimer) clearTimeout(refreshTimer)
      refreshTimer = setTimeout(() => {
        fetchClientData(true, true)
      }, 60)
    }

    const channelId = `client-portal-realtime-${(clientEmail || clientCompany || 'guest').replace(/[^a-z0-9_-]/g, '_')}`
    const projectChannel = supabase
      .channel(channelId)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'projects' }, () => {
        scheduleRefresh()
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'project_milestones' }, () => {
        scheduleRefresh()
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'project_tasks' }, () => {
        scheduleRefresh()
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'project_announcements' }, () => {
        scheduleRefresh()
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'project_requirements' }, () => {
        scheduleRefresh()
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'project_requirement_submissions' }, () => {
        scheduleRefresh()
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'project_files' }, () => {
        scheduleRefresh()
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'project_links' }, () => {
        scheduleRefresh()
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'project_reports' }, () => {
        scheduleRefresh()
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'project_activity_timeline' }, () => {
        scheduleRefresh()
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'project_approvals' }, () => {
        scheduleRefresh()
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'ads_reports' }, () => {
        scheduleRefresh()
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'meetings' }, () => {
        scheduleRefresh()
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'quotations' }, () => {
        scheduleRefresh(true)
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'sows' }, () => {
        scheduleRefresh(true)
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'agreements' }, () => {
        scheduleRefresh(true)
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'invoices' }, () => {
        scheduleRefresh(true)
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'document_signatures' }, () => {
        scheduleRefresh(true)
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'marketing_reports' }, () => {
        scheduleRefresh(true)
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'company_settings' }, () => {
        scheduleRefresh(true)
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'client_notifications' }, (payload) => {
        if (payload.eventType === 'INSERT') {
          const n = payload.new as ClientNotification
          if (matchesClient(n.client_id)) {
            setNotifications(prev => {
              if (prev.some(item => item.id === n.id)) return prev
              return [n, ...prev]
            })
            toast({ title: n.title, description: n.message?.slice(0, 80) })
          }
        } else if (payload.eventType === 'UPDATE') {
          const n = payload.new as any
          if (matchesClient(n.client_id)) {
            setNotifications(prev => prev.map(item => (item.id === n.id ? { ...item, ...n } : item)))
            setSelectedTicket((curr: any) => (curr && curr.id === n.id ? { ...curr, ...n } : curr))
            const oldRec = payload.old as any
            if (n.reply && oldRec?.reply !== n.reply) {
              toast({ title: `💬 Team Replied: ${n.title}`, description: n.reply.slice(0, 80) })
            }
          }
        } else if (payload.eventType === 'DELETE') {
          const oldId = (payload.old as any)?.id
          if (oldId) {
            setNotifications(prev => prev.filter(item => item.id !== oldId))
          }
        }
      })
      .subscribe((status) => {
        setRealtimeConnected(status === 'SUBSCRIBED')
      })

    return () => {
      if (refreshTimer) clearTimeout(refreshTimer)
      supabase.removeChannel(projectChannel)
    }
  }, [session])

  const trackActivity = async (doc: ClientDoc, action: 'view' | 'download' | 'sign' | 'approve') => {
    let ip = typeof window !== 'undefined' ? (sessionStorage.getItem('nbos_client_ip') || '') : ''
    if (!ip) {
      try {
        const controller = new AbortController()
        const timer = setTimeout(() => controller.abort(), 1200)
        const res = await fetch('https://api.ipify.org?format=json', { signal: controller.signal })
        clearTimeout(timer)
        const data = await res.json()
        ip = data.ip || 'Unknown IP'
        if (ip !== 'Unknown IP' && typeof window !== 'undefined') {
          sessionStorage.setItem('nbos_client_ip', ip)
        }
      } catch {
        ip = 'Unknown IP'
      }
    }
    const tableMap: Record<string, string> = { Quotation: 'quotations', Invoice: 'invoices', SOW: 'sows', Agreement: 'agreements', Marketing: 'marketing_reports' }
    const tableName = tableMap[doc.type]
    if (!tableName) return
    const nowStr = new Date().toISOString()
    const updates: any = { ip_address: ip, browser: navigator.userAgent.slice(0, 150), device: window.innerWidth < 768 ? 'Mobile' : 'Desktop' }
    if (action === 'view') { updates.viewed_at = nowStr; if (doc.status === 'published') updates.status = 'viewed' }
    else if (action === 'download') updates.downloaded_at = nowStr
    else if (action === 'sign') { updates.signed_at = nowStr; updates.status = 'signed' }
    else if (action === 'approve') { updates.signed_at = nowStr; updates.status = 'approved' }
    try {
      await Promise.all([
        supabase.from(tableName).update(updates).eq('id', doc.id),
        supabase.from('document_timeline').insert({
          document_type: doc.type,
          document_id: doc.id,
          event: action === 'view' ? 'viewed' : action === 'download' ? 'downloaded' : action === 'sign' ? 'signed' : 'approved',
          user_name: session?.name || 'Client',
          notes: `${doc.type} ${doc.docId} was ${action === 'view' ? 'viewed' : action === 'download' ? 'downloaded' : action === 'sign' ? 'signed' : 'approved'} by client (${updates.device}, IP: ${ip})`
        })
      ])

      refreshClientData()
    } catch (err) { console.error(err) }
  }

  const loadRazorpayScript = () => {
    return new Promise((resolve) => {
      if ((window as any).Razorpay) return resolve(true)
      const script = document.createElement('script')
      script.src = 'https://checkout.razorpay.com/v1/checkout.js'
      script.onload = () => resolve(true)
      script.onerror = () => resolve(false)
      document.body.appendChild(script)
    })
  }

  const handleRazorpayPayment = async (doc: ClientDoc) => {
    try {
      const res = await loadRazorpayScript()
      if (!res) {
        return toast({ title: 'Payment Failed', description: 'Razorpay SDK failed to load. Are you online?', variant: 'destructive' })
      }

      toast({ title: 'Initializing Payment...' })

      const orderRes = await fetch('/api/razorpay/create-order', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          invoiceId: doc.docId,
          amount: doc.amount,
          currency: companySettings?.payment?.currency || 'INR'
        })
      })

      const orderData = await orderRes.json().catch(() => ({}))

      if (!orderRes.ok) {
        throw new Error(orderData.error || 'Failed to create order')
      }

      const razorpayKey = String(orderData.keyId || companySettings?.payment?.razorpayKeyId || '').trim()
      if (!razorpayKey) {
        throw new Error('Razorpay Key ID is not configured in settings')
      }

      const options = {
        key: razorpayKey,
        amount: orderData.amount,
        currency: orderData.currency,
        name: companySettings?.company?.name || 'Netgain Studio',
        description: `Payment for Invoice ${doc.docId}`,
        order_id: orderData.orderId,
        handler: async function (response: any) {
          toast({ title: 'Processing Payment...' })

          try {
            const verifyRes = await fetch('/api/razorpay/verify', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                razorpay_payment_id: response.razorpay_payment_id,
                razorpay_order_id: response.razorpay_order_id,
                razorpay_signature: response.razorpay_signature,
                invoiceId: doc.docId
              })
            })

            if (verifyRes.ok) {
              const paidAtIso = new Date().toISOString()
              toast({ title: '✅ Payment Successful!', description: 'Your invoice has been marked as paid.' })
              setDocs(prev => prev.map(d => d.id === doc.id && d.type === doc.type ? { ...d, status: 'paid', raw: { ...d.raw, status: 'paid', paid_at: paidAtIso } } : d))
              if (selectedDoc?.id === doc.id) {
                setSelectedDoc({ ...doc, status: 'paid', raw: { ...doc.raw, status: 'paid', paid_at: paidAtIso } } as any)
              }
              setPdfRevision(r => r + 1)
              fetchClientData(true, true) // Refresh data silently
            } else {
              const verifyData = await verifyRes.json().catch(() => ({}))
              toast({ title: 'Payment Verification Failed', description: verifyData.error || 'Verification failed', variant: 'destructive' })
            }
          } catch (err) {
            toast({ title: 'Payment Error', description: 'Could not verify payment', variant: 'destructive' })
          }
        },
        prefill: {
          name: session?.name || '',
          email: session?.email || '',
          contact: (session as any)?.phone || '',
        },
        theme: {
          color: '#D4AF37'
        }
      }

      const paymentObject = new (window as any).Razorpay(options)
      paymentObject.on('payment.failed', function (response: any) {
        toast({ title: 'Payment Failed', description: response.error.description, variant: 'destructive' })
      })
      paymentObject.open()
    } catch (err: any) {
      toast({ title: 'Payment Error', description: err.message, variant: 'destructive' })
    }
  }

  const openDoc = (doc: ClientDoc) => {
    if (selectedDoc?.id === doc.id && selectedDoc?.type === doc.type && documentLoading) return
    setSelectedDoc(doc)
    setDocumentLoading(true)
    setDocumentError('')
    setDocumentRetryKey(0)
    trackActivity(doc, 'view')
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
    const prevDocs = docs
    setDocs(prev => prev.map(d => d.id === docSnap.id && d.type === docSnap.type ? { ...d, status: 'rejected' } : d))
    setSelectedDoc(prev => prev ? { ...prev, status: 'rejected' } : null)
    setPdfRevision(r => r + 1)
    const tableMap: Record<string, string> = { Quotation: 'quotations', Invoice: 'invoices', SOW: 'sows', Agreement: 'agreements', Marketing: 'marketing_reports' }
    const tableName = tableMap[docSnap.type]
    try {
      const { error } = await supabase.from(tableName).update({ status: 'rejected' }).eq('id', docSnap.id)
      if (error) throw error
      toast({ title: 'Document Declined' })
      notifyAdmin('', `❌ ${docSnap.type} Declined`, `${session?.name || session?.company || 'Client'} declined ${docSnap.title} (${docSnap.docId}).`, 'warning')
      fetchClientData(true, true)
    } catch (e: any) {
      setDocs(prevDocs)
      setSelectedDoc(docSnap)
      toast({ title: 'Action Failed', description: e.message, variant: 'destructive' })
    } finally {
      setSubmittingAction(false)
    }
  }

  const handleClientSubmitTicket = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!newTicketSubject.trim() || !newTicketDescription.trim()) return
    setSubmittingAction(true)
    try {
      const targetProjId = newTicketProjectId === 'none' ? null : newTicketProjectId
      const uploadedAttachments: any[] = []
      if (newTicketFiles.length > 0) {
        for (const file of newTicketFiles) {
          const formData = new FormData()
          formData.append('file', file)
          formData.append('projectId', targetProjId || '')
          formData.append('category', 'Support')
          formData.append('uploadedBy', session?.name || 'Client')

          const res = await fetch('/api/project-files/upload', { method: 'POST', body: formData })
          const data = await res.json()
          if (res.ok && data.url) {
            uploadedAttachments.push({ name: file.name, url: data.url, provider: 'internal' })

            if (targetProjId) {
              await supabase.from('project_files').insert({
                project_id: targetProjId,
                name: data.fileName || file.name,
                file_path: data.url,
                category: 'Other Documents',
                version: 1,
                visibility: 'Published to Client',
                uploaded_by: session?.name || 'Client'
              })
            }
          }
        }
      }

      const { data: newTicket, error } = await supabase
        .from('client_notifications')
        .insert({
          client_id: session?.company || session?.email,
          title: newTicketSubject.trim(),
          message: newTicketDescription.trim(),
          type: 'support',
          is_read: false,
          status: 'open',
          priority: newTicketPriority,
          project_id: targetProjId,
          request_type: newTicketType,
          attachments: uploadedAttachments,
          timeline: [
            { event: 'Ticket created', date: new Date().toISOString(), by: session?.name || 'You', notes: `Created under project: ${projects.find(p => p.id === targetProjId)?.title || 'General'}` }
          ]
        })
        .select()
        .single()

      if (error) throw error

      toast({ title: 'Support Ticket Raised', description: 'Our support team has been notified.' })

      fetch('/api/push/send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          targetType: 'all_admins',
          payload: {
            title: `🎫 New ${newTicketType} Request`,
            body: `${session?.name || 'A client'} raised support ticket: "${newTicketSubject}"`,
            url: '/support',
            type: 'support',
            tag: 'support-ticket'
          }
        })
      }).catch(console.warn)

      setIsSubmitModalOpen(false)
      setNewTicketSubject('')
      setNewTicketDescription('')
      setNewTicketFiles([])
      setNewTicketProjectId('none')
      await fetchClientData(true)
    } catch (err: any) {
      toast({ title: 'Error raising ticket', description: err.message, variant: 'destructive' })
    } finally {
      setSubmittingAction(false)
    }
  }

  const handleClientSendReply = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!chatInput.trim() && chatFiles.length === 0) return
    setSendingMessage(true)
    try {
      const uploadedAttachments: any[] = []
      if (chatFiles.length > 0) {
        for (const file of chatFiles) {
          const formData = new FormData()
          formData.append('file', file)
          formData.append('projectId', selectedTicket?.project_id || '')
          formData.append('category', 'Support')
          formData.append('uploadedBy', session?.name || 'Client')

          const res = await fetch('/api/project-files/upload', { method: 'POST', body: formData })
          const data = await res.json()
          if (res.ok && data.url) {
            uploadedAttachments.push({ name: file.name, url: data.url, provider: 'internal' })
          }
        }
      }

      const { error: msgErr } = await supabase
        .from('support_messages')
        .insert({
          ticket_id: selectedTicket.id,
          sender_id: session?.id || session?.email,
          sender_name: session?.name || 'Client',
          sender_role: 'client',
          message: chatInput.trim(),
          attachments: uploadedAttachments
        })

      if (msgErr) throw msgErr

      const updatedTimeline = [
        ...(selectedTicket.timeline || []),
        { event: 'Your reply', date: new Date().toISOString(), by: session?.name || 'You', notes: chatInput.slice(0, 50) }
      ]

      await supabase
        .from('client_notifications')
        .update({
          reply: chatInput.trim(),
          status: 'waiting_for_team',
          updated_at: new Date().toISOString(),
          is_read: false,
          timeline: updatedTimeline
        })
        .eq('id', selectedTicket.id)

      setChatInput('')
      setChatFiles([])

      setSelectedTicket((prev: any) => {
        if (!prev) return null;
        return {
          ...prev,
          reply: chatInput.trim(),
          status: 'waiting_for_team',
          timeline: updatedTimeline
        };
      })

      fetch('/api/push/send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          targetType: 'all_admins',
          payload: {
            title: `💬 Reply on: ${selectedTicket.title}`,
            body: `${session?.name || 'Client'}: ${chatInput.slice(0, 80)}`,
            url: '/support',
            type: 'support',
            tag: `ticket-reply-${selectedTicket.id}`
          }
        })
      }).catch(console.warn)

      await fetchClientData(true)
    } catch (err: any) {
      toast({ title: 'Reply Failed', description: err.message, variant: 'destructive' })
    } finally {
      setSendingMessage(false)
    }
  }

  const handleClientCloseTicket = async () => {
    const confirmed = await confirmDialog({
      title: 'Close Support Request',
      description: 'Are you sure you want to close this support request?',
      confirmText: 'Close Request',
      variant: 'destructive',
    })
    if (!confirmed) return
    try {
      const updatedTimeline = [
        ...(selectedTicket.timeline || []),
        { event: 'Request closed', date: new Date().toISOString(), by: session?.name || 'You', notes: 'Closed by you' }
      ]

      await supabase
        .from('client_notifications')
        .update({
          status: 'closed',
          updated_at: new Date().toISOString(),
          timeline: updatedTimeline
        })
        .eq('id', selectedTicket.id)

      setSelectedTicket((prev: any) => prev ? { ...prev, status: 'closed', timeline: updatedTimeline } : null)
      toast({ title: 'Request Closed', description: 'Your request has been successfully closed.' })
      await fetchClientData(true)
    } catch (err: any) {
      toast({ title: 'Action Failed', description: err.message, variant: 'destructive' })
    }
  }

  const handleLogout = () => {
    // Unsubscribe from push notifications & clear auth cookie on logout
    unsubscribePush().catch(console.warn)
    fetch('/api/client/login', { method: 'DELETE' }).catch(() => { })
    localStorage.removeItem('netgain_client_session')
    toast({ title: 'Logged Out', description: 'Safe travels!' })
    router.push('/client/login')
  }

  const handleDownloadPdf = (doc: ClientDoc) => {
    const cacheBuster = `${doc.status || ''}-${doc.signed_at ? new Date(doc.signed_at).getTime() : Date.now()}-${pdfRevision}`
    const url = doc.token
      ? `/api/document-pdf?token=${doc.token}&v=${cacheBuster}&download=1`
      : `/api/document-pdf?id=${doc.id}&type=${doc.type}&v=${cacheBuster}&download=1`
    window.open(url, '_blank')
    trackActivity(doc, 'download')
  }

  const printDocument = () => {
    const iframe = document.getElementById('doc-viewer-iframe') as HTMLIFrameElement
    if (iframe && iframe.contentWindow) {
      try {
        iframe.contentWindow.focus()
        iframe.contentWindow.print()
      } catch (err) {
        console.error('Error printing from iframe', err)
        window.print()
      }
    } else {
      window.print()
    }
  }

  const handleApproveDoc = async () => {
    if (selectedDoc) {
      const docSnap = selectedDoc
      const approvedAt = new Date().toISOString()
      const prevDocs = docs
      setSubmittingAction(true)
      setDocs(prev => prev.map(d => d.id === docSnap.id && d.type === docSnap.type ? { ...d, status: 'approved', signed_at: approvedAt, raw: { ...d.raw, status: 'approved', signed_at: approvedAt } } : d))
      setSelectedDoc(prev => prev ? { ...prev, status: 'approved', signed_at: approvedAt, raw: { ...prev.raw, status: 'approved', signed_at: approvedAt } } : null)
      setPdfRevision(r => r + 1)
      try {
        await trackActivity(docSnap, 'approve')
        toast({ title: 'Document Approved', description: 'Thank you for your approval.' })
        notifyAdmin('', `✅ ${docSnap.type} Approved`, `${session?.name || session?.company || 'Client'} approved ${docSnap.title} (${docSnap.docId}).`, 'success')
      } catch (err: any) {
        console.error(err)
        setDocs(prevDocs)
        setSelectedDoc(docSnap)
        toast({ title: 'Approval Failed', description: err.message || 'An error occurred during approval.', variant: 'destructive' })
      } finally {
        setSubmittingAction(false)
      }
    }
  }

  // Canvas drawing mouse/touch coordinates
  const getCoordinates = (e: any, canvas: HTMLCanvasElement) => {
    const rect = canvas.getBoundingClientRect()
    const clientX = e.touches ? e.touches[0].clientX : e.clientX
    const clientY = e.touches ? e.touches[0].clientY : e.clientY

    // Scale coordinates based on canvas internal resolution
    const x = (clientX - rect.left) * (canvas.width / rect.width)
    const y = (clientY - rect.top) * (canvas.height / rect.height)

    return { x, y }
  }

  // Draw event listeners
  const startDrawing = (e: any) => {
    e.preventDefault()
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    ctx.strokeStyle = '#1C1524'
    ctx.lineWidth = 3
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'

    const { x, y } = getCoordinates(e, canvas)
    ctx.beginPath()
    ctx.moveTo(x, y)
    setIsDrawing(true)
  }

  const draw = (e: any) => {
    if (!isDrawing) return
    e.preventDefault()
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    const { x, y } = getCoordinates(e, canvas)
    ctx.lineTo(x, y)
    ctx.stroke()
  }

  const stopDrawing = () => {
    if (!isDrawing) return
    setIsDrawing(false)
    const canvas = canvasRef.current
    if (canvas) {
      setDrawHistory(prev => [...prev, canvas.toDataURL()])
    }
  }

  const clearCanvas = () => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    ctx.clearRect(0, 0, canvas.width, canvas.height)
    setDrawHistory([])
    setDrawSaved(false)
    setSavedDrawData(null)
  }

  const undoCanvas = () => {
    const canvas = canvasRef.current
    if (!canvas || drawHistory.length === 0) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    ctx.clearRect(0, 0, canvas.width, canvas.height)
    const newHistory = drawHistory.slice(0, -1)
    setDrawHistory(newHistory)
    setDrawSaved(false)
    setSavedDrawData(null)

    if (newHistory.length > 0) {
      const img = new Image()
      img.src = newHistory[newHistory.length - 1]
      img.onload = () => {
        ctx.drawImage(img, 0, 0)
      }
    }
  }

  const saveDrawnSignature = () => {
    const canvas = canvasRef.current
    if (!canvas || drawHistory.length === 0) {
      toast({ title: 'No signature found', description: 'Please draw your signature first.', variant: 'destructive' })
      return
    }
    setSavedDrawData(canvas.toDataURL('image/png'))
    setDrawSaved(true)
    toast({ title: 'Signature Saved', description: 'Draw signature saved successfully.' })
  }

  const saveTypedSignature = () => {
    if (!signerName.trim()) {
      toast({ title: 'Text empty', description: 'Please type your name for the signature.', variant: 'destructive' })
      return
    }
    setTypeSaved(true)
    toast({ title: 'Signature Saved', description: 'Typed signature font details saved.' })
  }

  const submitSignature = async () => {
    if (!selectedDoc) return
    const docSnap = selectedDoc

    if (sigType === 'draw' && !drawSaved) {
      toast({ title: 'Signature Required', description: 'Please draw and click "Save Signature".', variant: 'destructive' })
      return
    }

    if (sigType === 'type' && !typeSaved) {
      toast({ title: 'Signature Required', description: 'Please type and click "Save Signature".', variant: 'destructive' })
      return
    }

    setSubmittingAction(true)
    try {
      // 1. Reuse cached IP or fetch with tight 800ms timeout so signing never stalls
      let ip = typeof window !== 'undefined' ? (sessionStorage.getItem('nbos_client_ip') || '') : ''
      if (!ip) {
        try {
          const controller = new AbortController()
          const timer = setTimeout(() => controller.abort(), 800)
          const ipRes = await fetch('https://api.ipify.org?format=json', { signal: controller.signal })
          clearTimeout(timer)
          const ipData = await ipRes.json()
          ip = ipData.ip || '127.0.0.1'
          if (ip !== '127.0.0.1' && typeof window !== 'undefined') {
            sessionStorage.setItem('nbos_client_ip', ip)
          }
        } catch {
          ip = '127.0.0.1'
        }
      }

      // 2. Browser/OS fingerprinting
      const ua = navigator.userAgent
      let browser = 'Unknown Browser'
      let os = 'Unknown OS'
      if (ua.includes('Firefox')) browser = 'Firefox'
      else if (ua.includes('Chrome') && !ua.includes('Chromium')) browser = 'Chrome'
      else if (ua.includes('Safari') && !ua.includes('Chrome')) browser = 'Safari'
      else if (ua.includes('Edge')) browser = 'Edge'

      if (ua.includes('Windows')) os = 'Windows'
      else if (ua.includes('iPhone') || ua.includes('iPad')) os = 'iOS'
      else if (ua.includes('Macintosh') || ua.includes('Mac OS')) os = 'macOS'
      else if (ua.includes('Linux')) os = 'Linux'
      else if (ua.includes('Android')) os = 'Android'

      const device = window.innerWidth < 768 ? 'Mobile' : 'Desktop'

      // 3. Generate verification ID & document hash
      const randomBytes = Math.random().toString(36).substring(2, 10).toUpperCase()
      const verificationId = `CERT-${randomBytes.slice(0, 4)}-${randomBytes.slice(4, 8)}`

      let documentHash = ''
      try {
        const docString = JSON.stringify(docSnap.raw)
        const msgBuffer = new TextEncoder().encode(docString)
        const hashBuffer = await window.crypto.subtle.digest('SHA-256', msgBuffer)
        const hashArray = Array.from(new Uint8Array(hashBuffer))
        documentHash = hashArray.map(b => b.toString(16).padStart(2, '0')).join('')
      } catch {
        documentHash = 'hash-fallback-' + Math.random().toString(36).substring(2, 12)
      }

      const docType = docSnap.type
      const currentVersion = docSnap.published_version || 1
      const tableMap: Record<string, string> = { Quotation: 'quotations', Invoice: 'invoices', SOW: 'sows', Agreement: 'agreements', Marketing: 'marketing_reports' }
      const tableName = tableMap[docSnap.type]
      const updatedHistory = [
        ...(docSnap.raw.history || []),
        { date: new Date().toISOString().split('T')[0], action: `Client signed via Netgain E-Sign (${verificationId})` },
        { date: new Date().toISOString().split('T')[0], action: 'Status changed to signed' }
      ]

      const signedAt = new Date().toISOString()
      const updateData: any = {
        status: 'signed',
        is_locked: true,
        signed_at: signedAt,
        ip_address: ip,
        browser: browser,
        device: device,
        history: updatedHistory
      }

      let finalDocRecord = { ...docSnap.raw, ...updateData, signed_by: signerName }

      // 4. Insert signature FIRST so Realtime PDF refresh immediately sees the signature record
      const sigResult = await supabase
        .from('document_signatures')
        .insert({
          document_type: docType,
          document_id: String(docSnap.id),
          client_name: signerName,
          company: session?.company || null,
          email: session?.email || 'client@netgainstudio.com',
          phone: session?.phone || null,
          signature_type: sigType === 'draw' ? 'drawn' : 'typed',
          signature_image: sigType === 'draw' ? savedDrawData : null,
          signature_text: sigType === 'type' ? signerName : null,
          signature_font: sigType === 'type' ? selectedFont : 'DancingScript',
          browser,
          operating_system: os,
          device_type: device,
          ip_address: ip,
          document_version: currentVersion,
          created_by: docSnap.raw.published_by || 'Founder',
          document_hash: documentHash,
          agreement_accepted: signingAgreed,
          verification_id: verificationId
        })

      if (sigResult.error) throw sigResult.error

      const docResult = await supabase
        .from(tableName)
        .update({
          ...updateData,
          signed_by: signerName
        })
        .eq('id', docSnap.id)

      if (docResult.error) {
        const { error: fallbackErr } = await supabase
          .from(tableName)
          .update(updateData)
          .eq('id', docSnap.id)
        if (fallbackErr) throw fallbackErr
        finalDocRecord = { ...docSnap.raw, ...updateData }
      }

      // 5. Immediately update UI & refresh signed PDF in viewer (keep selectedDoc open!)
      const signedDocState: ClientDoc = {
        ...docSnap,
        status: 'signed',
        signed_at: signedAt,
        raw: finalDocRecord
      }
      setDocs(prev => prev.map(d => d.id === docSnap.id && d.type === docSnap.type ? signedDocState : d))
      setSelectedDoc(signedDocState)
      setPdfRevision(r => r + 1)

      toast({ title: 'Document Signed & Approved!', description: `Verification ID: ${verificationId}` })
      setShowSignModal(false)
      setSignerName('')
      setSigningAgreed(false)
      setDrawHistory([])
      setDrawSaved(false)
      setSavedDrawData(null)
      setTypeSaved(false)

      // 6. Non-blocking audit logs, version snapshot, token invalidation, notifications, and background SWR sync
      void Promise.allSettled([
        supabase
          .from('document_versions')
          .upsert({
            document_type: docType,
            document_id: docSnap.id,
            version: currentVersion,
            document_data: finalDocRecord,
            created_by: signerName || 'Client'
          }, { onConflict: 'document_type,document_id,version' }),
        supabase.from('document_timeline').insert([
          {
            document_type: docType,
            document_id: docSnap.id,
            event: 'viewed',
            user_name: signerName,
            notes: `Client viewed the document from IP: ${ip} (${browser} on ${os})`
          },
          {
            document_type: docType,
            document_id: docSnap.id,
            event: 'signed',
            user_name: signerName,
            notes: `Client e-signed using ${sigType === 'draw' ? 'Drawn Signature' : 'Typed Signature'} (${browser} on ${os})`
          },
          {
            document_type: docType,
            document_id: docSnap.id,
            event: 'completed',
            user_name: 'System',
            notes: `Document workflow completed. Verification ID: ${verificationId}`
          }
        ]),
        ...(docSnap.token ? [supabase.from('document_tokens').update({ status: 'used' }).eq('token', docSnap.token)] : []),
      ]).then(() => {
        notifyAdmin('', `✍️ ${docSnap.type} Signed`, `${signerName} signed ${docSnap.title} (${docSnap.docId}). Verification: ${verificationId}`, 'success')
        fetchClientData(true, true)
      })
    } catch (err: any) {
      console.error(err)
      toast({ title: 'Signing Failed', description: err.message, variant: 'destructive' })
    } finally {
      setSubmittingAction(false)
    }
  }

  const submitRevisionRequest = async () => {
    if (selectedDoc && revisionNotes.trim()) {
      const docSnap = selectedDoc
      const noteText = revisionNotes.trim()
      setSubmittingAction(true)
      const tableMap: Record<string, string> = { Quotation: 'quotations', Invoice: 'invoices', SOW: 'sows', Agreement: 'agreements', Marketing: 'marketing_reports' }
      const tableName = tableMap[docSnap.type]

      const updatedHistory = [
        ...(docSnap.raw.history || []),
        {
          date: new Date().toISOString().split('T')[0],
          action: `Client requested changes: "${noteText}"`
        }
      ]
      const updatedDoc: ClientDoc = {
        ...docSnap,
        status: 'needs revision',
        raw: { ...docSnap.raw, status: 'needs revision', history: updatedHistory }
      }

      const prevDocs = docs
      setDocs(prev => prev.map(d => d.id === docSnap.id && d.type === docSnap.type ? updatedDoc : d))
      setSelectedDoc(updatedDoc)
      setPdfRevision(r => r + 1)

      try {
        const docType = docSnap.type === 'SOW' ? 'SOW' : docSnap.type === 'Agreement' ? 'Agreement' : 'Quotation'
        await Promise.all([
          supabase.from(tableName).update({
            status: 'needs revision',
            history: updatedHistory
          }).eq('id', docSnap.id),
          supabase.from('client_notifications').insert({
            client_id: session?.company || session?.email,
            title: `Revision Requested for ${docSnap.title}`,
            message: noteText,
            type: 'support',
            is_read: false
          }),
          supabase.from('document_timeline').insert({
            document_type: docType,
            document_id: docSnap.id,
            event: 'needs_revision',
            user_name: session?.name || 'Client',
            notes: noteText
          })
        ])

        toast({ title: 'Revision Requested', description: 'Your request has been sent to our team.' })
        notifyAdmin('', `✏️ Revision Requested: ${docSnap.title}`, `${session?.name || session?.company || 'Client'} requested changes: "${noteText}"`, 'warning')
        setShowRevisionModal(false)
        setRevisionNotes('')
        fetchClientData(true, true)
      } catch (err: any) {
        setDocs(prevDocs)
        setSelectedDoc(docSnap)
        toast({ title: 'Error', description: err.message, variant: 'destructive' })
      } finally {
        setSubmittingAction(false)
      }
    }
  }

  const logWorkspaceActivityClient = async (projectId: string, action: string, notes: string = '') => {
    if (!isSupabaseConfigured()) return
    try {
      await supabase.from('project_activity_timeline').insert({
        project_id: projectId,
        user_name: session?.name || 'Client',
        action,
        notes
      })
    } catch (e) {
      console.error(e)
    }
  }

  const notifyAdmin = async (_projectId: string, title: string, message: string, type: 'info' | 'success' | 'warning' = 'info', url: string = '/projects') => {
    try {
      await fetch('/api/push/send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          targetType: 'all_admins',
          payload: {
            title,
            body: message,
            url,
            type
          }
        })
      })
    } catch (e) {
      console.error(e)
    }
  }

  const markClientNotificationRead = async (notifId: string) => {
    setNotifications(prev => prev.map(n => n.id === notifId ? { ...n, is_read: true } : n))
    if (isSupabaseConfigured()) {
      await supabase.from('client_notifications').update({ is_read: true }).eq('id', notifId)
    }
  }

  const markAllClientNotificationsRead = async () => {
    const unreadIds = notifications.filter(n => !n.is_read).map(n => n.id)
    if (unreadIds.length === 0) return
    setNotifications(prev => prev.map(n => ({ ...n, is_read: true })))
    if (isSupabaseConfigured()) {
      await supabase.from('client_notifications').update({ is_read: true }).in('id', unreadIds)
    }
  }

  const handleSubmitRequirement = async () => {
    if (!activeSubmittingReq) return
    setSubmittingRequirementState(true)
    try {
      const uploadedUrls: string[] = []

      if (clientUploadFiles.length > 0) {
        for (const file of clientUploadFiles) {
          const formData = new FormData()
          formData.append('file', file)
          formData.append('projectId', selectedProjectId || '')
          formData.append('category', 'Requirements')
          formData.append('uploadedBy', session?.name || 'Client')

          const res = await fetch('/api/project-files/upload', {
            method: 'POST',
            body: formData
          })
          const data = await res.json()
          if (!res.ok || data.error) throw new Error(data.error || 'File upload failed')
          uploadedUrls.push(data.url)

          await supabase.from('project_files').insert({
            project_id: selectedProjectId || '',
            name: data.fileName || file.name,
            file_path: data.url,
            category: 'Other Documents',
            version: 1,
            visibility: 'Published to Client',
            uploaded_by: session?.name || 'Client'
          })
        }
      }

      const parsedLinks = clientLinksInput.split('\n').map(l => l.trim()).filter(l => l.length > 0)

      const { error: subError } = await supabase.from('project_requirement_submissions').insert({
        requirement_id: activeSubmittingReq.id,
        text_response: clientTextResponse,
        links: parsedLinks,
        file_paths: uploadedUrls,
        notes: clientSubmissionNotes,
        submitted_by: session?.name || 'Client'
      })

      if (subError) throw subError

      await supabase.from('project_requirements').update({
        status: 'submitted'
      }).eq('id', activeSubmittingReq.id)

      toast({ title: 'Requirement Submitted Successfully', description: activeSubmittingReq.title })

      setActiveSubmittingReq(null)
      setClientTextResponse('')
      setClientLinksInput('')
      setClientUploadFiles([])
      setClientSubmissionNotes('')

      fetchClientData(true)

      if (selectedProjectId) {
        const proj = projects.find(p => p.id === selectedProjectId)
        await logWorkspaceActivityClient(selectedProjectId, 'Requirement Submitted', `Submitted: ${activeSubmittingReq.title}`)

        // 🔔 In-app realtime + Push notification to all admins
        fetch('/api/push/send', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            targetType: 'all_admins',
            payload: {
              title: `📋 Requirement Submitted`,
              body: `${session?.name || session?.company || 'Client'} submitted "${activeSubmittingReq.title}" for ${proj?.title || 'a project'}`,
              url: '/projects',
              type: 'requirement',
              tag: `req-${activeSubmittingReq.id}`,
            }
          })
        }).catch(console.warn)
      }
    } catch (e: any) {
      toast({ title: 'Submission Failed', description: e.message, variant: 'destructive' })
    } finally {
      setSubmittingRequirementState(false)
    }
  }

  const handleClientUploadFile = async () => {
    if (!clientGeneralFile || !selectedProjectId) return
    setUploadingClientFile(true)
    try {
      const formData = new FormData()
      formData.append('file', clientGeneralFile)
      formData.append('projectId', selectedProjectId)
      formData.append('category', clientFileCategory)
      formData.append('uploadedBy', session?.name || 'Client')

      const res = await fetch('/api/project-files/upload', {
        method: 'POST',
        body: formData
      })
      const data = await res.json()
      if (!res.ok || data.error) throw new Error(data.error || 'Upload failed')

      const { error: fileInsertErr } = await supabase.from('project_files').insert({
        project_id: selectedProjectId,
        name: data.fileName || clientGeneralFile.name,
        file_path: data.url,
        category: clientFileCategory,
        version: 1,
        visibility: 'Published to Client',
        uploaded_by: session?.name || 'Client'
      })
      if (fileInsertErr) throw fileInsertErr

      toast({ title: 'Asset uploaded successfully', description: clientGeneralFile.name })
      setClientGeneralFile(null)
      setClientFileNotes('')

      fetchClientData(true)

      const proj = projects.find(p => p.id === selectedProjectId)
      await logWorkspaceActivityClient(selectedProjectId, 'Client File Uploaded', `Uploaded asset: ${clientGeneralFile.name} (${clientFileCategory})`)

      // 🔔 In-app realtime + Push notification to all admins
      fetch('/api/push/send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          targetType: 'all_admins',
          payload: {
            title: `📁 File Uploaded by Client`,
            body: `${session?.name || session?.company || 'Client'} uploaded "${clientGeneralFile.name}" (${clientFileCategory}) to ${proj?.title || 'a project'}`,
            url: '/projects',
            type: 'file',
            tag: `file-upload-${Date.now()}`,
          }
        })
      }).catch(console.warn)
    } catch (e: any) {
      toast({ title: 'Upload Failed', description: e.message, variant: 'destructive' })
    } finally {
      setUploadingClientFile(false)
    }
  }

  const handleRefresh = () => {
    if (session) fetchClientData(true)
  }

  // Sidebar link details
  const navigationItems = [
    { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { id: 'projects', label: 'Projects', icon: Briefcase, badge: projects.length },
    { id: 'workspace-reqs', label: 'Requirements', icon: FileSignature, badge: workspaceRequirements.filter(r => r.status === 'pending' || r.status === 'needs revision').length },
    { id: 'workspace-tasks', label: 'Tasks & Progress', icon: CheckCircle2 },
    { id: 'workspace-files', label: 'Files & Documents', icon: FolderOpen },
    {
      id: 'workspace-reports',
      label: 'Reports',
      icon: TrendingUp,
      badge: ((workspaceReports?.filter(rep => rep.visibility === 'Published to Client')?.length || 0) + (adsReports?.length || 0)) || undefined
    },
    { id: 'workspace-approvals', label: 'Approvals', icon: UserCheck, badge: workspaceApprovals.filter(a => a.status === 'Pending').length > 0 ? workspaceApprovals.filter(a => a.status === 'Pending').length : undefined },
    { id: 'quotations', label: 'Quotations', icon: FileText, badge: docs.filter(d => d.type === 'Quotation').length },
    { id: 'sow', label: 'Scope of Work', icon: Briefcase, badge: docs.filter(d => d.type === 'SOW').length },
    { id: 'agreements', label: 'Agreements', icon: UserCheck, badge: docs.filter(d => d.type === 'Agreement').length },
    { id: 'invoices', label: 'Invoices', icon: Coins, badge: docs.filter(d => d.type === 'Invoice').length },
    { id: 'meetings', label: 'Meetings', icon: Calendar },
    { id: 'notifications', label: 'Notifications', icon: Bell, badge: notifications.filter(n => !n.is_read).length },
    { id: 'support', label: 'Support Center', icon: HelpCircle },
    { id: 'profile', label: 'Company Profile', icon: User }
  ]

  const tabDocs = useMemo(() => {
    return docs.filter(d => {
      if (activeTab === 'quotations') return d.type === 'Quotation'
      if (activeTab === 'sow') return d.type === 'SOW'
      if (activeTab === 'agreements') return d.type === 'Agreement'
      if (activeTab === 'invoices') return d.type === 'Invoice'
      if (activeTab === 'marketing') return d.type === 'Marketing'
      if (activeTab === 'documents') return true
      return false
    })
  }, [docs, activeTab])

  const clientSupportTickets = notifications.filter(n => n.type === 'support')

  // Calculating portal summaries for the cards
  const statsSummary = {
    pendingQuotations: docs.filter(d => d.type === 'Quotation' && !['completed', 'signed', 'rejected'].includes(d.status.toLowerCase())).length,
    pendingAgreements: docs.filter(d => d.type === 'Agreement' && !['completed', 'signed', 'rejected'].includes(d.status.toLowerCase())).length,
    pendingSignatures: docs.filter(d => ['Quotation', 'Agreement', 'SOW'].includes(d.type) && !d.signed_at && d.status.toLowerCase() !== 'rejected').length,
    unpaidInvoices: docs.filter(d => d.type === 'Invoice' && d.status.toLowerCase() !== 'paid').length,
    recentReports: docs.filter(d => d.type === 'Marketing').length,
    activeProjects: projects.filter(p => p.status === 'active').length,
    latestNotifications: notifications.filter(n => !n.is_read).length,
  }

  const getStatusBadgeStyled = (status: string) => {
    const s = status.toLowerCase()
    if (s === 'completed' || s === 'signed' || s === 'paid') return <Badge className="bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20 text-[10px] capitalize"><Check className="h-2.5 w-2.5 mr-1" />{status}</Badge>
    if (s === 'needs revision') return <Badge className="bg-red-500/10 text-red-600 dark:text-red-400 border border-red-500/20 text-[10px] capitalize"><AlertTriangle className="h-2.5 w-2.5 mr-1" />Changes Requested</Badge>
    if (s === 'rejected' || s === 'declined') return <Badge className="bg-rose-500/10 text-rose-600 dark:text-rose-400 border border-rose-500/20 text-[10px] capitalize"><X className="h-2.5 w-2.5 mr-1" />Declined</Badge>
    if (s === 'viewed') return <Badge className="bg-blue-500/10 text-blue-600 dark:text-blue-400 border border-blue-500/20 text-[10px] capitalize"><Eye className="h-2.5 w-2.5 mr-1" />Viewed</Badge>
    if (s === 'published') return <Badge className="bg-purple-500/10 text-purple-600 dark:text-purple-400 border border-purple-500/20 text-[10px] capitalize"><Globe className="h-2.5 w-2.5 mr-1" />New</Badge>
    return <Badge className="bg-slate-500/10 text-muted-foreground border border-slate-500/20 text-[10px] capitalize">{status}</Badge>
  }

  if (!sessionReady || loading) {
    return (
      <div className="min-h-screen bg-background text-foreground flex flex-col justify-center items-center gap-4">
        <Loader2 className="h-10 w-10 animate-spin text-primary" />
      </div>
    )
  }
  return (
    <>
      {/* ── Push Notification Permission Banner (Client Portal) ── */}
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
              <Button
                size="sm"
                className="h-7 text-[11px] rounded-lg px-3 bg-primary text-primary-foreground hover:bg-primary/90"
                onClick={handleEnableClientPush}
                disabled={pushRegistering}
              >
                {pushRegistering ? 'Enabling...' : 'Enable'}
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label="Dismiss notification prompt"
                className="h-7 w-7 text-muted-foreground hover:text-foreground hover:bg-accent/50"
                onClick={() => setShowPushBanner(false)}
              >
                <X className="h-3.5 w-3.5" />
              </Button>
            </div>
          </div>
        </div>
      )}

      <div className="flex h-[100dvh] w-full overflow-hidden bg-background font-sans">
        <div className="flex flex-1 min-w-0 overflow-hidden bg-background relative">
          {/* Mobile Sidebar overlay */}
          {mobileMenuOpen && (
            <div
              className="fixed inset-0 bg-black/45 backdrop-blur-[1px] z-40 md:hidden transition-opacity duration-300"
              onClick={() => setMobileMenuOpen(false)}
            />
          )}

          {/* Rail 1: Narrow Primary Utility Bar (Desktop & Tablet md+) */}
          <TooltipProvider delayDuration={150}>
            <div className="hidden md:flex w-[52px] h-full flex-col items-center justify-between py-3 bg-[hsl(var(--sidebar-rail))] border-r border-[hsl(var(--sidebar-border))] shrink-0 select-none">
              <div className="flex flex-col items-center gap-2.5">
                <Tooltip>
                  <TooltipTrigger asChild>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      aria-label="Client Portal Home"
                      onClick={() => { setActiveTab('dashboard'); setSelectedDoc(null); setSelectedAdsReport(null) }}
                      className="h-9 w-9 rounded-xl bg-[#2C1338] text-white hover:bg-[#3D1B4D] p-1.5"
                    >
                      <img src="/logo.png" className="h-full w-full object-contain brightness-110" alt="Netgain" />
                    </Button>
                  </TooltipTrigger>
                  <TooltipContent side="right">Netgain Client Portal</TooltipContent>
                </Tooltip>

                <Tooltip>
                  <TooltipTrigger asChild>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      aria-label="Company Profile"
                      onClick={() => { setActiveTab('profile'); setSelectedDoc(null) }}
                      className="h-8 w-8 rounded-full p-0 relative"
                    >
                      <Avatar className="h-8 w-8 ring-1 ring-border">
                        <AvatarFallback className="bg-orchid-soft text-primary text-[11px] font-semibold">
                          {session ? getInitials(session.name) : 'C'}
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
                  const active =
                    activeTab === railItem.id ||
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
                            active
                              ? 'bg-orchid-soft text-primary dark:bg-orchid/20 dark:text-foreground'
                              : 'text-muted-foreground hover:text-foreground hover:bg-muted'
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
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      aria-label="Notifications"
                      onClick={() => { setActiveTab('notifications'); setSelectedDoc(null) }}
                      className="h-8 w-8 rounded-lg text-muted-foreground hover:text-foreground hover:bg-muted relative"
                    >
                      <Bell className="h-4 w-4" />
                      {statsSummary.latestNotifications > 0 && (
                        <span className="absolute top-1.5 right-1.5 h-2 w-2 rounded-full bg-destructive" />
                      )}
                    </Button>
                  </TooltipTrigger>
                  <TooltipContent side="right">Notifications</TooltipContent>
                </Tooltip>

                <Tooltip>
                  <TooltipTrigger asChild>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      aria-label={sidebarCollapsed ? 'Show sidebar menu' : 'Hide sidebar menu'}
                      onClick={() => setSidebarCollapsed(!sidebarCollapsed)}
                      className="h-8 w-8 rounded-lg text-muted-foreground hover:text-foreground hover:bg-muted"
                    >
                      {sidebarCollapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
                    </Button>
                  </TooltipTrigger>
                  <TooltipContent side="right">{sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}</TooltipContent>
                </Tooltip>

                <Tooltip>
                  <TooltipTrigger asChild>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      aria-label="Company Profile & Settings"
                      onClick={() => { setActiveTab('profile'); setSelectedDoc(null) }}
                      className="mt-1 h-9 w-9 rounded-xl bg-[#2C1338] text-white hover:bg-[#3D1B4D]"
                    >
                      <Settings className="h-4 w-4" />
                    </Button>
                  </TooltipTrigger>
                  <TooltipContent side="right">Profile & Cloud Settings</TooltipContent>
                </Tooltip>
              </div>
            </div>
          </TooltipProvider>

          {/* Rail 2: Secondary Context Sidebar / Mobile Drawer */}
          <aside className={cn(
            "fixed inset-y-0 left-0 z-50 border-r border-[hsl(var(--sidebar-border))] bg-[hsl(var(--sidebar-bg))] flex flex-col shrink-0 transform transition-all duration-300 ease-in-out md:relative md:translate-x-0 overflow-hidden select-none",
            mobileMenuOpen ? 'translate-x-0 w-[252px]' : '-translate-x-full md:translate-x-0',
            (!mobileMenuOpen && sidebarCollapsed) ? 'md:w-0 md:border-r-0' : 'w-[244px] md:w-[232px]'
          )}>
            {/* Workspace Header */}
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
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label="Close navigation menu"
                onClick={() => setMobileMenuOpen(false)}
                className="md:hidden h-8 w-8 text-muted-foreground hover:text-foreground hover:bg-muted shrink-0"
              >
                <X className="h-4 w-4" />
              </Button>
            </div>

            {/* Outlined Primary CTA matching Reference ("+ Request support [N]") */}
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
                <kbd className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-muted text-muted-foreground border border-border/80 leading-none shrink-0">
                  N
                </kbd>
              </Button>
            </div>

            <ScrollArea className="flex-1">
              <nav className="py-2 px-2.5 space-y-3">
                <div className="space-y-0.5">
                  {navigationItems.slice(0, 4).map(item => {
                    const Icon = item.icon
                    const active = activeTab === item.id
                    return (
                      <Button
                        key={item.id}
                        type="button"
                        variant="ghost"
                        onClick={() => { setActiveTab(item.id); setSearch(''); setSelectedDoc(null); setSelectedAdsReport(null); setMobileMenuOpen(false) }}
                        className={cn(
                          'sidebar-item w-full h-auto justify-between font-normal',
                          active ? 'active' : 'text-muted-foreground hover:text-foreground'
                        )}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <Icon className="h-[15px] w-[15px] shrink-0" />
                          <span className="whitespace-nowrap truncate">{item.label}</span>
                        </div>
                        {item.badge !== undefined && item.badge > 0 && (
                          <span className="text-[11px] font-medium text-muted-foreground tabular-nums-lining shrink-0">
                            {item.badge}
                          </span>
                        )}
                      </Button>
                    )
                  })}
                </div>

                <div className="pt-2 border-t border-border/60 space-y-0.5">
                  <p className="px-2.5 pb-1 text-[10px] font-semibold uppercase tracking-[0.07em] text-muted-foreground/80">
                    Workspace
                  </p>
                  {navigationItems.slice(4, 11).map(item => {
                    const Icon = item.icon
                    const active = activeTab === item.id
                    return (
                      <Button
                        key={item.id}
                        type="button"
                        variant="ghost"
                        onClick={() => { setActiveTab(item.id); setSearch(''); setSelectedDoc(null); setSelectedAdsReport(null); setMobileMenuOpen(false) }}
                        className={cn(
                          'sidebar-item w-full h-auto justify-between font-normal',
                          active ? 'active' : 'text-muted-foreground hover:text-foreground'
                        )}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <Icon className="h-[15px] w-[15px] shrink-0" />
                          <span className="whitespace-nowrap truncate">{item.label}</span>
                        </div>
                        {item.badge !== undefined && item.badge > 0 && (
                          <span className="text-[11px] font-medium text-muted-foreground tabular-nums-lining shrink-0">
                            {item.badge}
                          </span>
                        )}
                      </Button>
                    )
                  })}
                </div>

                <div className="pt-2 border-t border-border/60 space-y-0.5">
                  <p className="px-2.5 pb-1 text-[10px] font-semibold uppercase tracking-[0.07em] text-muted-foreground/80">
                    Account
                  </p>
                  {navigationItems.slice(11).map(item => {
                    const Icon = item.icon
                    const active = activeTab === item.id
                    return (
                      <Button
                        key={item.id}
                        type="button"
                        variant="ghost"
                        onClick={() => { setActiveTab(item.id); setSearch(''); setSelectedDoc(null); setSelectedAdsReport(null); setMobileMenuOpen(false) }}
                        className={cn(
                          'sidebar-item w-full h-auto justify-between font-normal',
                          active ? 'active' : 'text-muted-foreground hover:text-foreground'
                        )}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <Icon className="h-[15px] w-[15px] shrink-0" />
                          <span className="whitespace-nowrap truncate">{item.label}</span>
                        </div>
                        {item.badge !== undefined && item.badge > 0 && (
                          <span className="text-[11px] font-medium text-muted-foreground tabular-nums-lining shrink-0">
                            {item.badge}
                          </span>
                        )}
                      </Button>
                    )
                  })}
                </div>

                {projects.length > 0 && (
                  <div className="pt-2 border-t border-border/60 space-y-1">
                    <div className="px-2.5 pb-0.5 flex items-center justify-between">
                      <span className="text-[10px] font-semibold uppercase tracking-[0.07em] text-muted-foreground/80">
                        Projects
                      </span>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        aria-label="View all projects"
                        onClick={() => { setActiveTab('projects'); setMobileMenuOpen(false) }}
                        className="h-4 w-4 text-muted-foreground hover:text-foreground"
                      >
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
                            setSelectedProjectId(proj.id)
                            setActiveTab('projects')
                            setMobileMenuOpen(false)
                          }}
                          className="sidebar-item w-full h-auto justify-between font-normal"
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <span
                              className="h-3 w-3 rounded-[3px] shrink-0"
                              style={{ backgroundColor: dotColors[idx % dotColors.length] }}
                            />
                            <span className="truncate text-xs">{proj.title}</span>
                          </div>
                          <span className="text-[10.5px] text-muted-foreground tabular-nums-lining shrink-0">
                            {proj.progress || 0}%
                          </span>
                        </Button>
                      )
                    })}
                  </div>
                )}
              </nav>
            </ScrollArea>

            {/* Bottom Pinned Status Card + Logout */}
            <div className="p-3 border-t border-[hsl(var(--sidebar-border))] space-y-2 shrink-0">
              <div className="rounded-xl border border-border bg-muted/45 p-2.5 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span className={cn('h-2 w-2 rounded-full shrink-0', realtimeConnected ? 'bg-[#9FE000]' : 'bg-muted-foreground')} />
                    <span className="text-[11px] font-semibold text-foreground truncate">
                      {realtimeConnected ? 'Portal Live' : 'Offline Mode'}
                    </span>
                  </div>
                  <Badge variant="secondary" className="h-4 px-1.5 text-[9.5px] font-semibold bg-background border border-border text-muted-foreground">
                    Client
                  </Badge>
                </div>
                <div className="flex items-center justify-between text-[10.5px]">
                  <span className="text-muted-foreground truncate">{session?.name}</span>
                  <Button
                    type="button"
                    variant="link"
                    onClick={handleLogout}
                    className="h-auto p-0 text-[10.5px] font-semibold text-orchid hover:text-destructive"
                  >
                    Log out
                  </Button>
                </div>
              </div>
            </div>
          </aside>

          {/* Main Content Area */}
          <main className="flex-1 min-w-0 flex flex-col overflow-y-auto min-h-0 bg-background relative">
            <header className="sticky top-0 z-30 flex h-14 shrink-0 items-center justify-between gap-2 border-b border-[hsl(var(--sidebar-border))] bg-card/95 backdrop-blur-sm px-3 sm:px-6">
              <div className="flex items-center gap-2 sm:gap-3 flex-1 min-w-0">
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label="Open navigation menu"
                  onClick={() => setMobileMenuOpen(true)}
                  className="h-8 w-8 -ml-1 text-muted-foreground hover:text-foreground md:hidden shrink-0"
                >
                  <Menu className="h-5 w-5 text-primary" />
                </Button>

                {/* Left-Aligned Search (Matches Reference) */}
                <div className="w-full max-w-sm hidden md:block">
                  <GlobalSearch />
                </div>

                <span className="md:hidden text-xs text-foreground font-semibold truncate">
                  {session?.company} Portal
                </span>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <div className="hidden lg:inline-flex items-center gap-2 h-8 px-2.5 rounded-lg border border-border bg-card text-xs">
                  <span className={`h-2 w-2 rounded-full ${realtimeConnected ? 'bg-destructive' : 'bg-muted-foreground'}`} />
                  <span className="font-medium text-foreground truncate max-w-[120px]">{session?.company}</span>
                  <span className="h-1.5 w-1.5 rounded-full bg-[#9FE000]" />
                  <span className="text-muted-foreground capitalize">{activeTab.replace('workspace-', '')}</span>
                </div>

                <Button
                  onClick={handleRefresh}
                  disabled={refreshing}
                  variant="outline"
                  size="sm"
                  className="border-border text-foreground bg-card hover:bg-muted h-8 px-2.5 text-xs gap-1.5 shadow-none"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />
                  <span className="hidden sm:inline">Sync</span>
                </Button>

                <Button
                  variant="outline"
                  size="icon"
                  className="h-8 w-8 border-border bg-card text-foreground hover:bg-muted shrink-0 shadow-none"
                  onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
                  title="Toggle theme"
                >
                  <Sun className="h-4 w-4 rotate-0 scale-100 transition-all dark:-rotate-90 dark:scale-0" />
                  <Moon className="absolute h-4 w-4 rotate-90 scale-0 transition-all dark:rotate-0 dark:scale-100" />
                  <span className="sr-only">Toggle theme</span>
                </Button>

                <Button
                  type="button"
                  size="sm"
                  onClick={() => { setActiveTab('support'); setIsSubmitModalOpen(true) }}
                  className="h-8 px-3 text-xs gap-1.5 bg-primary text-primary-foreground hover:bg-primary/90 shadow-none hidden sm:inline-flex rounded-lg"
                >
                  <HelpCircle className="h-3.5 w-3.5" />
                  <span>Support</span>
                </Button>
              </div>
            </header>

            {/* Mobile & Portrait Tablet Search Bar */}
            <div className="px-3 py-2 border-b border-[hsl(var(--sidebar-border))] bg-background md:hidden">
              <GlobalSearch />
            </div>

            {/* Dashboard View (Reference Layout + Real Client Data) */}
            {activeTab === 'dashboard' && !selectedDoc && (() => {
              const paidInvoices = docs.filter((d) => d.type === 'Invoice' && d.status.toLowerCase() === 'paid')
              const unpaidInvoicesList = docs.filter((d) => d.type === 'Invoice' && d.status.toLowerCase() !== 'paid')
              const sharedDocumentValueSummary = getSharedDocumentValueSummary(docs)
              const documentContribution = (doc: ClientDoc) => sharedDocumentValueSummary.contributionByDocument.get(`${doc.type}:${doc.id}`) || 0
              const totalPaidAmount = paidInvoices.reduce((sum, d) => sum + documentContribution(d), 0)
              const totalPendingAmount = unpaidInvoicesList.reduce((sum, d) => sum + documentContribution(d), 0)

              // Last 6 months billing & deliverables points from real docs
              const monthBuckets = Array.from({ length: 6 }, (_, idx) => {
                const dt = new Date()
                dt.setMonth(dt.getMonth() - (5 - idx))
                return {
                  label: dt.toLocaleString('default', { month: 'short' }),
                  monthIdx: dt.getMonth(),
                  year: dt.getFullYear(),
                }
              })
              const clientBarData = monthBuckets.map((b) => {
                const monthDocs = docs.filter((d) => {
                  const dt = new Date(d.date || d.published_at || '')
                  return !Number.isNaN(dt.getTime()) && dt.getMonth() === b.monthIdx && dt.getFullYear() === b.year
                })
                const settled = monthDocs
                  .filter((d) => ['paid', 'signed', 'completed', 'approved'].includes(d.status.toLowerCase()))
                  .reduce((s, d) => s + documentContribution(d), 0)
                const pending = monthDocs
                  .filter((d) => !['paid', 'signed', 'completed', 'approved'].includes(d.status.toLowerCase()))
                  .reduce((s, d) => s + documentContribution(d), 0)
                return {
                  label: b.label,
                  primary: settled,
                  secondary: compareBillingOverlay ? pending : 0,
                  displayValue: settled > 0 ? formatCurrency(settled) : `${monthDocs.length} docs`,
                  tooltipDetail: `${monthDocs.length} shared document(s)`,
                }
              })

              const completedDocsCount = docs.filter((d) => ['completed', 'signed', 'paid', 'approved'].includes(d.status.toLowerCase())).length
              const pendingDocsCount = docs.filter((d) => ['published', 'viewed', 'pending', 'sent', 'draft'].includes(d.status.toLowerCase())).length
              const revisionDocsCount = docs.filter((d) => ['needs revision', 'rejected', 'declined', 'overdue'].includes(d.status.toLowerCase())).length
              const otherDocsCount = Math.max(0, docs.length - completedDocsCount - pendingDocsCount - revisionDocsCount)

              const totalDocValue = sharedDocumentValueSummary.totalValue
              const breakdownDocRows = docs.slice(0, 8).map((doc) => {
                const amt = documentContribution(doc)
                const sharePct = totalDocValue > 0 ? (amt / totalDocValue) * 100 : docs.length > 0 ? 100 / Math.min(docs.length, 8) : 0
                const badgeColor =
                  ['paid', 'signed', 'completed', 'approved'].includes(doc.status.toLowerCase())
                    ? '#9FE000'
                    : ['needs revision', 'rejected', 'overdue'].includes(doc.status.toLowerCase())
                    ? '#E03E36'
                    : '#C843B8'
                return {
                  id: doc.id,
                  name: doc.title,
                  subtitle: `${doc.docId} · ${doc.type}`,
                  badgeColor,
                  countBadge: `V${doc.published_version || 1}`,
                  primaryMetric: formatDate(doc.date),
                  sharePct,
                  secondaryMetric: amt > 0
                    ? formatCurrency(amt)
                    : Number(doc.amount) > 0
                      ? 'Included in project value'
                      : doc.status,
                  onClick: () => openDoc(doc),
                  actions: [{ label: 'Open Document', onClick: () => openDoc(doc) }],
                }
              })

              return (
                <div className="p-4 sm:p-6 space-y-4 max-w-[1440px] w-full mx-auto">
                  <ReferencePageHeader
                    title={`Welcome, ${session?.name}`}
                    icon={<LayoutDashboard className="h-5 w-5" />}
                    actions={
                      <div className="flex flex-wrap items-center gap-2">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => setActiveTab('documents')}
                          className="h-8 text-xs gap-1.5 shadow-none"
                        >
                          <FolderOpen className="h-3.5 w-3.5" />
                          Document Vault
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          onClick={() => setActiveTab('invoices')}
                          className="h-8 text-xs gap-1.5 bg-primary text-primary-foreground hover:bg-primary/90 shadow-none"
                        >
                          <Coins className="h-3.5 w-3.5" />
                          View Invoices
                        </Button>
                      </div>
                    }
                  />

                  <UnderlineTabs
                    activeTab={overviewSubTab}
                    onChange={setOverviewSubTab}
                    tabs={[
                      { id: 'summary', label: 'Summary', icon: <LayoutDashboard className="h-3.5 w-3.5" /> },
                      {
                        id: 'analytics',
                        label: 'Analytics & BI',
                        icon: <BarChart3 className="h-3.5 w-3.5" />,
                        count: adsReports.length + projects.length > 0 ? adsReports.length + projects.length : undefined,
                      },
                    ]}
                  />

                  <FilterRibbon
                    dateLabel={new Date().toLocaleDateString('en-US', { month: 'short', year: 'numeric' })}
                    periodTag={`${docs.length} Docs`}
                    filters={
                      <div className="hidden sm:flex flex-wrap items-center gap-2">
                        <span className="inline-flex items-center gap-1.5 h-8 px-2.5 rounded-lg border border-border bg-card text-xs">
                          <span className="text-muted-foreground">Pending Quotes:</span>
                          <span className="font-semibold text-foreground tabular-nums-lining">{statsSummary.pendingQuotations}</span>
                        </span>
                        <span className="inline-flex items-center gap-1.5 h-8 px-2.5 rounded-lg border border-border bg-card text-xs">
                          <span className="text-muted-foreground">Pending Agreements:</span>
                          <span className="font-semibold text-foreground tabular-nums-lining">{statsSummary.pendingAgreements}</span>
                        </span>
                      </div>
                    }
                    compareLabel="Include pending overlay"
                    compareChecked={compareBillingOverlay}
                    onCompareChange={setCompareBillingOverlay}
                  />

                  {/* Signature 4-Cell Dark Plum Hero KPI Strip */}
                  <HeroKpiStrip
                    items={[
                      {
                        id: 'client-paid',
                        label: 'Total Settled',
                        value: formatCurrency(totalPaidAmount),
                        delta: `${paidInvoices.length} paid invoice(s)`,
                        deltaTone: 'positive',
                        icon: <Coins className="h-3.5 w-3.5" />,
                        onClick: () => setActiveTab('invoices'),
                      },
                      {
                        id: 'client-pending-pay',
                        label: 'Pending Payments',
                        value: formatCurrency(totalPendingAmount),
                        delta: statsSummary.unpaidInvoices > 0 ? `${statsSummary.unpaidInvoices} unpaid` : 'All settled',
                        deltaTone: statsSummary.unpaidInvoices > 0 ? 'negative' : 'positive',
                        icon: <Clock className="h-3.5 w-3.5" />,
                        onClick: () => setActiveTab('invoices'),
                      },
                      {
                        id: 'client-projects',
                        label: 'Active Projects',
                        value: statsSummary.activeProjects,
                        subtext: `${projects.length} total workspace(s)`,
                        icon: <Briefcase className="h-3.5 w-3.5" />,
                        onClick: () => setActiveTab('projects'),
                      },
                      {
                        id: 'client-signatures',
                        label: 'Pending Signatures',
                        value: statsSummary.pendingSignatures,
                        delta: statsSummary.pendingSignatures > 0 ? 'Action requested' : 'All signed',
                        deltaTone: statsSummary.pendingSignatures > 0 ? 'neutral' : 'positive',
                        icon: <FileSignature className="h-3.5 w-3.5" />,
                        onClick: () => setActiveTab('quotations'),
                      },
                    ]}
                  />

                  {overviewSubTab === 'summary' && (
                    <div className="space-y-4">
                      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
                        <StackedBarCard
                          className="lg:col-span-8"
                          title="Billing & deliverables by month"
                          subtitle={`${formatCurrency(totalPaidAmount)} settled · ${docs.length} shared documents`}
                          primaryLabel="Settled / Signed"
                          secondaryLabel="Pending"
                          data={clientBarData}
                          valueFormatter={(v) => formatCurrency(v)}
                        />
                        <DonutDistributionCard
                          className="lg:col-span-4"
                          title="Document distribution"
                          centerValue={String(docs.length)}
                          centerLabel="Shared Docs"
                          slices={[
                            { name: 'Completed & Paid', value: completedDocsCount, displayValue: `${completedDocsCount} docs`, color: '#9FE000' },
                            { name: 'Pending Review', value: pendingDocsCount, displayValue: `${pendingDocsCount} docs`, color: '#C843B8' },
                            { name: 'Revision / Alert', value: revisionDocsCount, displayValue: `${revisionDocsCount} docs`, color: '#E03E36' },
                            ...(otherDocsCount > 0 ? [{ name: 'Other', value: otherDocsCount, displayValue: `${otherDocsCount} docs`, color: '#4A4352' }] : []),
                          ]}
                        />
                      </div>

                      <BreakdownTableCard
                        title="Shared documents & billing breakdown"
                        colHeaders={['Document', 'Shared Date', 'Value Share', 'Amount / Status']}
                        rows={breakdownDocRows}
                        totalRow={
                          totalDocValue > 0
                            ? {
                                label: 'Total Shared Value',
                                primaryMetric: `${docs.length} docs`,
                                sharePct: '100%',
                                secondaryMetric: formatCurrency(totalDocValue),
                              }
                            : undefined
                        }
                        rightSlot={
                          <Button variant="outline" size="sm" onClick={() => setActiveTab('documents')} className="h-7 text-xs shadow-none">
                            Open Vault
                          </Button>
                        }
                      />
                    </div>
                  )}

                  {overviewSubTab === 'analytics' && (() => {
                    // Real Analytics & BI Computations
                    const docTypesOrder: Array<'Quotation' | 'SOW' | 'Agreement' | 'Invoice'> = ['Quotation', 'SOW', 'Agreement', 'Invoice']
                    const pipelineByType = docTypesOrder.map((t) => {
                      const items = docs.filter((d) => d.type === t)
                      const settled = items
                        .filter((d) => ['paid', 'signed', 'completed', 'approved'].includes(d.status.toLowerCase()))
                        .reduce((s, d) => s + (Number(d.amount) || 0), 0)
                      const open = items
                        .filter((d) => !['paid', 'signed', 'completed', 'approved'].includes(d.status.toLowerCase()))
                        .reduce((s, d) => s + (Number(d.amount) || 0), 0)
                      return {
                        label: t === 'SOW' ? 'SOW' : `${t}s`,
                        primary: settled,
                        secondary: open,
                        displayValue: settled > 0 ? formatCurrency(settled) : `${items.length} doc(s)`,
                        tooltipDetail: `${items.length} total ${t.toLowerCase()}(s)`,
                      }
                    })

                    const adsTotals = adsReports.reduce(
                      (acc, r) => {
                        const sm = r.summary_metrics || {}
                        acc.spend += Number(sm.spend || 0)
                        acc.impressions += Number(sm.impressions || 0)
                        acc.clicks += Number(sm.clicks || 0)
                        acc.results += Number(sm.results || sm.leads || sm.purchases || 0)
                        return acc
                      },
                      { spend: 0, impressions: 0, clicks: 0, results: 0 }
                    )
                    const avgCtr = adsTotals.impressions > 0 ? (adsTotals.clicks / adsTotals.impressions) * 100 : 0
                    const avgCpr = adsTotals.results > 0 ? adsTotals.spend / adsTotals.results : 0

                    const campaignBarPoints = adsReports.slice(0, 6).map((r) => {
                      const sm = r.summary_metrics || {}
                      const spend = Number(sm.spend || 0)
                      const clicks = Number(sm.clicks || 0)
                      return {
                        label: (r.report_name || 'Campaign').slice(0, 12),
                        primary: spend,
                        secondary: 0,
                        displayValue: formatCurrency(spend),
                        tooltipDetail: `${clicks.toLocaleString()} clicks · ${Number(sm.results || sm.leads || 0).toLocaleString()} results`,
                      }
                    })

                    const activeBiMode = biChartMode === 'campaigns' && adsReports.length > 0 ? 'campaigns' : 'pipeline'

                    // Donut Distribution: Investment by Document Category
                    const docCategoryColors = ['#9FE000', '#C843B8', '#3A1A48', '#E03E36']
                    const docCategorySlices = docTypesOrder
                      .map((t, idx) => {
                        const typeDocs = docs.filter((d) => d.type === t)
                        const val = typeDocs.reduce((s, d) => s + (Number(d.amount) || 0), 0)
                        return {
                          name: t === 'SOW' ? 'Scope of Work' : `${t}s`,
                          value: val > 0 ? val : typeDocs.length,
                          displayValue: val > 0 ? formatCurrency(val) : `${typeDocs.length} doc(s)`,
                          color: docCategoryColors[idx % docCategoryColors.length],
                        }
                      })
                      .filter((s) => s.value > 0)

                    // Project Delivery Velocity Metrics
                    const totalMilestonesCount = workspaceMilestones.length
                    const completedMilestonesCount = workspaceMilestones.filter((m) => m.status === 'Completed').length
                    const totalTasksCount = workspaceTasks.length
                    const completedTasksCount = workspaceTasks.filter((t) => t.status === 'Completed' || (t.progress || 0) >= 100).length
                    const taskCompletionRate = totalTasksCount > 0 ? Math.round((completedTasksCount / totalTasksCount) * 100) : 0
                    const totalProjBudget = projects.reduce((s, p) => s + (Number(p.budget) || 0), 0)
                    const totalProjSpent = projects.reduce((s, p) => s + (Number(p.spent) || 0), 0)

                    const projectDeliveryRows = projects.map((proj, idx) => {
                      const pMils = workspaceMilestones.filter((m) => m.project_id === proj.id)
                      const pTs = workspaceTasks.filter((t) => t.project_id === proj.id)
                      const pct = pTs.length > 0 || pMils.length > 0 ? calculateProjectProgress(pTs, pMils) : (proj.progress || 0)
                      const doneMils = pMils.filter((m) => m.status === 'Completed').length
                      const colors = ['#9FE000', '#C843B8', '#3A1A48', '#E03E36']
                      return {
                        id: proj.id,
                        name: proj.title,
                        subtitle: `${proj.pm || 'Netgain Team'} · ${proj.status}`,
                        badgeColor: colors[idx % colors.length],
                        countBadge: pMils.length > 0 ? `${doneMils}/${pMils.length} M` : undefined,
                        primaryMetric: `${pTs.length} task(s)`,
                        sharePct: pct,
                        secondaryMetric: Number(proj.budget) > 0 ? formatCurrency(Number(proj.budget)) : `${pct}% done`,
                        onClick: () => { setSelectedProjectId(proj.id); setActiveTab('projects') },
                        actions: [{ label: 'Open Project Workspace', onClick: () => { setSelectedProjectId(proj.id); setActiveTab('projects') } }],
                      }
                    })

                    return (
                      <div className="space-y-4">
                        {/* Top 8/4 BI Charts */}
                        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
                          <StackedBarCard
                            className="lg:col-span-8"
                            title={activeBiMode === 'campaigns' ? 'Ad spend by published campaign' : 'Document value by stage'}
                            subtitle={
                              activeBiMode === 'campaigns'
                                ? `${formatCurrency(adsTotals.spend)} total ad spend across ${adsReports.length} report(s)`
                                : `${formatCurrency(totalPaidAmount + totalPendingAmount)} total invoiced · ${docs.length} documents`
                            }
                            primaryLabel={activeBiMode === 'campaigns' ? 'Ad Spend' : 'Settled / Signed'}
                            secondaryLabel="Pending"
                            data={activeBiMode === 'campaigns' ? campaignBarPoints : pipelineByType}
                            valueFormatter={(v) => formatCurrency(v)}
                            rightSlot={
                              adsReports.length > 0 ? (
                                <Select value={biChartMode} onValueChange={(v) => setBiChartMode(v as 'pipeline' | 'campaigns')}>
                                  <SelectTrigger className="h-7 w-36 text-[11px] border-border bg-card shadow-none">
                                    <SelectValue />
                                  </SelectTrigger>
                                  <SelectContent>
                                    <SelectItem value="pipeline">By Document Type</SelectItem>
                                    <SelectItem value="campaigns">By Ad Campaign</SelectItem>
                                  </SelectContent>
                                </Select>
                              ) : undefined
                            }
                          />

                          <DonutDistributionCard
                            className="lg:col-span-4"
                            title="Investment breakdown"
                            centerValue={formatCurrency(totalDocValue)}
                            centerLabel="Total Scope"
                            slices={docCategorySlices}
                          />
                        </div>

                        {/* Middle 2-Col BI Scorecards: Marketing Performance + Project Delivery Velocity */}
                        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-stretch">
                          <Card className="border-border bg-card shadow-none rounded-xl h-full flex flex-col justify-between">
                            <CardHeader className="px-5 pt-4 pb-2 flex flex-row items-center justify-between gap-2">
                              <div>
                                <CardTitle className="text-[14px] font-semibold text-foreground flex items-center gap-2">
                                  <Target className="h-4 w-4 text-orchid" />
                                  Campaign & Marketing BI
                                </CardTitle>
                                <CardDescription className="text-[11px]">
                                  Live metrics aggregated from published performance reports
                                </CardDescription>
                              </div>
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                onClick={() => setActiveTab('workspace-reports')}
                                className="h-7 text-[11px] shadow-none shrink-0"
                              >
                                Full Showcase
                              </Button>
                            </CardHeader>
                            <CardContent className="px-5 pb-5 pt-2 flex-1 flex flex-col justify-center">
                              {adsReports.length === 0 ? (
                                <div className="py-8 text-center border border-dashed border-border rounded-xl space-y-1.5">
                                  <BarChart3 className="h-6 w-6 text-muted-foreground/50 mx-auto" />
                                  <p className="text-xs font-medium text-foreground">No campaign reports published yet</p>
                                  <p className="text-[11px] text-muted-foreground">
                                    Published Meta & Google Ads reports will appear here automatically.
                                  </p>
                                </div>
                              ) : (
                                <div className="space-y-3">
                                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                                    <div className="p-2.5 rounded-lg bg-muted/60 border border-border/70">
                                      <p className="text-[10px] uppercase tracking-wider text-muted-foreground font-semibold">Ad Spend</p>
                                      <p className="text-sm font-semibold text-foreground tabular-nums-lining mt-1">{formatCurrency(adsTotals.spend)}</p>
                                    </div>
                                    <div className="p-2.5 rounded-lg bg-muted/60 border border-border/70">
                                      <p className="text-[10px] uppercase tracking-wider text-muted-foreground font-semibold">Impressions</p>
                                      <p className="text-sm font-semibold text-foreground tabular-nums-lining mt-1">{adsTotals.impressions.toLocaleString()}</p>
                                    </div>
                                    <div className="p-2.5 rounded-lg bg-muted/60 border border-border/70">
                                      <p className="text-[10px] uppercase tracking-wider text-muted-foreground font-semibold">Results</p>
                                      <p className="text-sm font-semibold text-lime-text tabular-nums-lining mt-1">{adsTotals.results.toLocaleString()}</p>
                                    </div>
                                    <div className="p-2.5 rounded-lg bg-muted/60 border border-border/70">
                                      <p className="text-[10px] uppercase tracking-wider text-muted-foreground font-semibold">Avg CTR / CPR</p>
                                      <p className="text-sm font-semibold text-foreground tabular-nums-lining mt-1">
                                        {avgCtr.toFixed(2)}%{avgCpr > 0 ? ` · ${formatters.inr2(avgCpr)}` : ''}
                                      </p>
                                    </div>
                                  </div>
                                  <div className="divide-y divide-border/70 border border-border/70 rounded-lg">
                                    {adsReports.slice(0, 3).map((rep) => {
                                      const sm = rep.summary_metrics || {}
                                      return (
                                        <div
                                          key={rep.id}
                                          onClick={() => { setActiveTab('workspace-reports'); handleViewAdsReport(rep.id) }}
                                          className="px-3 py-2 flex items-center justify-between gap-2 hover:bg-muted/50 cursor-pointer text-xs"
                                        >
                                          <div className="min-w-0">
                                            <p className="font-medium text-foreground truncate">{rep.report_name}</p>
                                            <p className="text-[10.5px] text-muted-foreground">
                                              {rep.platform || 'Ads'} · {Number(sm.clicks || 0).toLocaleString()} clicks
                                            </p>
                                          </div>
                                          <span className="font-semibold tabular-nums-lining text-foreground shrink-0">
                                            {formatCurrency(Number(sm.spend || 0))}
                                          </span>
                                        </div>
                                      )
                                    })}
                                  </div>
                                </div>
                              )}
                            </CardContent>
                          </Card>

                          <Card className="border-border bg-card shadow-none rounded-xl h-full flex flex-col justify-between">
                            <CardHeader className="px-5 pt-4 pb-2 flex flex-row items-center justify-between gap-2">
                              <div>
                                <CardTitle className="text-[14px] font-semibold text-foreground flex items-center gap-2">
                                  <TrendingUp className="h-4 w-4 text-lime-text" />
                                  Delivery & Milestone Velocity
                                </CardTitle>
                                <CardDescription className="text-[11px]">
                                  Execution progress across your active projects and tasks
                                </CardDescription>
                              </div>
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                onClick={() => setActiveTab('workspace-tasks')}
                                className="h-7 text-[11px] shadow-none shrink-0"
                              >
                                Task Board
                              </Button>
                            </CardHeader>
                            <CardContent className="px-5 pb-5 pt-2 flex-1 flex flex-col justify-between gap-4">
                              <div className="grid grid-cols-3 gap-2.5">
                                <div className="p-2.5 rounded-lg bg-muted/60 border border-border/70">
                                  <p className="text-[10px] uppercase tracking-wider text-muted-foreground font-semibold">Milestones</p>
                                  <p className="text-sm font-semibold text-foreground tabular-nums-lining mt-1">
                                    {completedMilestonesCount}/{totalMilestonesCount}
                                  </p>
                                </div>
                                <div className="p-2.5 rounded-lg bg-muted/60 border border-border/70">
                                  <p className="text-[10px] uppercase tracking-wider text-muted-foreground font-semibold">Tasks Done</p>
                                  <p className="text-sm font-semibold text-foreground tabular-nums-lining mt-1">
                                    {completedTasksCount}/{totalTasksCount} ({taskCompletionRate}%)
                                  </p>
                                </div>
                                <div className="p-2.5 rounded-lg bg-muted/60 border border-border/70">
                                  <p className="text-[10px] uppercase tracking-wider text-muted-foreground font-semibold">Reports</p>
                                  <p className="text-sm font-semibold text-foreground tabular-nums-lining mt-1">
                                    {workspaceReports.filter((r) => r.visibility === 'Published to Client').length}
                                  </p>
                                </div>
                              </div>

                              <div className="space-y-2.5">
                                <div className="flex items-center justify-between text-xs">
                                  <span className="text-muted-foreground font-medium">Overall Task Completion</span>
                                  <span className="font-semibold text-foreground tabular-nums-lining">{taskCompletionRate}%</span>
                                </div>
                                <Progress value={taskCompletionRate} className="h-2" />
                                {totalProjBudget > 0 && (
                                  <div className="pt-1 flex items-center justify-between text-[11px] text-muted-foreground tabular-nums-lining">
                                    <span>Tracked Project Budget: <strong className="text-foreground">{formatCurrency(totalProjBudget)}</strong></span>
                                    <span>Utilized: <strong className="text-foreground">{formatCurrency(totalProjSpent)}</strong></span>
                                  </div>
                                )}
                              </div>
                            </CardContent>
                          </Card>
                        </div>

                        {/* Project Delivery Breakdown Table */}
                        <BreakdownTableCard
                          title="Project delivery & budget breakdown"
                          colHeaders={['Project · Stage', 'Tasks', 'Completion', 'Budget / Status']}
                          rows={projectDeliveryRows}
                          emptyMessage="No projects assigned to this workspace yet."
                          rightSlot={
                            <Button variant="outline" size="sm" onClick={() => setActiveTab('projects')} className="h-7 text-xs shadow-none">
                              Open Workspaces
                            </Button>
                          }
                        />
                      </div>
                    )
                  })()}

                  {overviewSubTab === 'operations' && (() => {
                    const pendingProjectApprovals = workspaceApprovals.filter((a) => a.status === 'Pending')
                    const pendingRequirements = workspaceRequirements.filter((r) => r.status === 'pending' || r.status === 'needs revision')
                    const openTicketsList = clientSupportTickets.filter((t) => !['resolved', 'closed'].includes((t.status || 'open').toLowerCase()))
                    const publishedAuditReports = workspaceReports.filter((rep) => rep.visibility === 'Published to Client')

                    const combinedAuditEntries = [
                      ...docs.flatMap((d) =>
                        (d.raw.history || []).map((h: any) => {
                          let actionType: any = 'note'
                          const act = (h.action || '').toLowerCase()
                          if (act.includes('sign')) actionType = 'signed'
                          else if (act.includes('pay') || act.includes('paid')) actionType = 'paid'
                          else if (act.includes('creat')) actionType = 'created'
                          else if (act.includes('approv')) actionType = 'approved'
                          return {
                            action: `${d.type}: ${h.action}`,
                            actionType,
                            by: d.raw.client_name || session?.name || 'Client',
                            date: h.date,
                            comment: `${d.docId} · ${d.title}`,
                            module: 'Documents',
                          }
                        })
                      ),
                      ...workspaceTimeline.map((t) => ({
                        action: t.action,
                        actionType: 'updated' as const,
                        by: t.user_name || 'Netgain Team',
                        date: t.created_at,
                        comment: t.notes,
                        module: 'Projects',
                      })),
                      ...workspaceMeetings.map((m) => ({
                        action: `Meeting: ${m.event_type}`,
                        actionType: 'status_changed' as const,
                        by: m.client_name || 'Client',
                        date: m.meeting_date,
                        comment: `Status: ${m.status}`,
                        module: 'Meetings',
                      })),
                      ...notifications.map((n) => ({
                        action: n.title,
                        actionType: 'note' as const,
                        by: n.type === 'support' ? 'Support Desk' : 'Netgain Team',
                        date: n.created_at,
                        comment: n.message,
                        module: 'Support',
                      })),
                    ]
                      .filter((entry) => auditFilterModule === 'All' || entry.module === auditFilterModule)
                      .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())

                    return (
                      <div className="space-y-4">
                        {/* Operational Health Row */}
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                          <Card className="border-border bg-card shadow-none rounded-xl">
                            <CardContent className="p-4 space-y-2">
                              <div className="flex items-center justify-between">
                                <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Approvals & Reqs</span>
                                <Badge variant="secondary" className="text-[10px] bg-orchid-soft text-orchid border-0">
                                  {pendingProjectApprovals.length + pendingRequirements.length} Open
                                </Badge>
                              </div>
                              <p className="text-xl font-semibold text-foreground tabular-nums-lining">
                                {pendingProjectApprovals.length} Approvals · {pendingRequirements.length} Reqs
                              </p>
                              <div className="flex items-center gap-2 pt-1">
                                <Button type="button" variant="outline" size="sm" onClick={() => setActiveTab('workspace-approvals')} className="h-7 text-[11px] shadow-none">
                                  Review Approvals
                                </Button>
                                <Button type="button" variant="ghost" size="sm" onClick={() => setActiveTab('workspace-reqs')} className="h-7 text-[11px]">
                                  Requirements
                                </Button>
                              </div>
                            </CardContent>
                          </Card>

                          <Card className="border-border bg-card shadow-none rounded-xl">
                            <CardContent className="p-4 space-y-2">
                              <div className="flex items-center justify-between">
                                <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Meetings & Syncs</span>
                                <Calendar className="h-4 w-4 text-muted-foreground" />
                              </div>
                              <p className="text-xl font-semibold text-foreground tabular-nums-lining">
                                {workspaceMeetings.length} Scheduled
                              </p>
                              <div className="flex items-center justify-between pt-1">
                                <span className="text-[11px] text-muted-foreground truncate">
                                  {workspaceMeetings[0] ? `Next: ${workspaceMeetings[0].event_type}` : 'No meetings scheduled'}
                                </span>
                                <Button type="button" variant="outline" size="sm" onClick={() => setActiveTab('meetings')} className="h-7 text-[11px] shadow-none shrink-0">
                                  Meetings
                                </Button>
                              </div>
                            </CardContent>
                          </Card>

                          <Card className="border-border bg-card shadow-none rounded-xl">
                            <CardContent className="p-4 space-y-2">
                              <div className="flex items-center justify-between">
                                <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Support & Alerts</span>
                                <Badge variant="secondary" className={cn('text-[10px] border-0', openTicketsList.length > 0 ? 'bg-destructive/10 text-destructive' : 'bg-lime-brand/15 text-lime-text')}>
                                  {openTicketsList.length > 0 ? `${openTicketsList.length} Active` : 'Clear'}
                                </Badge>
                              </div>
                              <p className="text-xl font-semibold text-foreground tabular-nums-lining">
                                {openTicketsList.length} Tickets · {statsSummary.latestNotifications} Unread
                              </p>
                              <div className="flex items-center gap-2 pt-1">
                                <Button type="button" variant="outline" size="sm" onClick={() => setActiveTab('support')} className="h-7 text-[11px] shadow-none">
                                  Support Center
                                </Button>
                                <Button type="button" variant="ghost" size="sm" onClick={() => setActiveTab('notifications')} className="h-7 text-[11px]">
                                  Notifications
                                </Button>
                              </div>
                            </CardContent>
                          </Card>
                        </div>

                        {/* Project Health & Sprint Status */}
                        {projects.length > 0 && (
                          <div className="space-y-2.5">
                            <div className="flex justify-between items-center">
                              <h3 className="text-sm font-semibold text-foreground">Project Operations & Sprint Health</h3>
                              <Button type="button" variant="link" size="sm" onClick={() => setActiveTab('projects')} className="h-auto p-0 text-xs text-primary flex items-center gap-1">
                                View All <ChevronRight className="h-3 w-3" />
                              </Button>
                            </div>
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                              {projects.slice(0, 4).map(proj => {
                                const pMils = workspaceMilestones.filter(m => m.project_id === proj.id)
                                const pTs = workspaceTasks.filter(t => t.project_id === proj.id)
                                const pct = (pTs.length > 0 || pMils.length > 0)
                                  ? calculateProjectProgress(pTs, pMils)
                                  : (proj.progress || 0)
                                const completed = pMils.length > 0
                                  ? pMils.filter(m => m.status === 'Completed').length
                                  : (proj.milestones || []).filter(m => m.endsWith(' ✅')).length
                                const total = pMils.length > 0 ? pMils.length : (proj.milestones || []).length
                                const healthColor = pct >= 80 ? 'text-lime-text border-lime-brand/30 bg-lime-brand/10' : pct >= 50 ? 'text-orchid border-orchid/30 bg-orchid-soft' : 'text-destructive border-destructive/25 bg-destructive/10'
                                const healthLabel = pct >= 80 ? 'On Track' : pct >= 50 ? 'In Progress' : 'Needs Attention'

                                return (
                                  <Card key={proj.id} className="bg-card border-border hover:border-primary/30 transition-all cursor-pointer shadow-none" onClick={() => { setSelectedProjectId(proj.id); setActiveTab('projects') }}>
                                    <CardContent className="p-4 space-y-2">
                                      <div className="flex items-center justify-between gap-2">
                                        <p className="text-xs font-semibold text-foreground truncate">{proj.title}</p>
                                        <span className={cn('text-[10px] px-2 py-0.5 rounded-md border font-medium shrink-0', healthColor)}>{healthLabel}</span>
                                      </div>
                                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-muted-foreground">
                                        <span>PM: {proj.pm || 'Netgain Team'}</span>
                                        <span className="capitalize">{proj.status}</span>
                                      </div>
                                      <div className="flex items-center gap-2.5 pt-1">
                                        <Progress value={pct} className="h-1.5 flex-1" />
                                        <span className="text-[11px] font-semibold tabular-nums-lining text-foreground">{pct}%</span>
                                      </div>
                                      {total > 0 && (
                                        <p className="text-[10.5px] text-muted-foreground">{completed} of {total} milestones completed</p>
                                      )}
                                    </CardContent>
                                  </Card>
                                )
                              })}
                            </div>
                          </div>
                        )}

                        {/* Pending Actions Queue + Filterable Audit Trail */}
                        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
                          <div className="lg:col-span-5 flex flex-col gap-4">
                            <Card className="bg-card border-border shadow-none rounded-xl flex-1 flex flex-col">
                              <CardHeader className="px-5 py-3.5 border-b border-border/70 flex flex-row items-center justify-between">
                                <CardTitle className="text-[14px] font-semibold text-foreground flex items-center gap-2">
                                  <Clock className="h-4 w-4 text-orchid" />
                                  Pending Action Queue
                                </CardTitle>
                                <Badge variant="secondary" className="text-[10px]">{pendingActions.length}</Badge>
                              </CardHeader>
                              <CardContent className="p-0">
                                <div className="divide-y divide-border">
                                  {pendingActions.map((act, i) => (
                                    <div key={i} onClick={act.onClick} className="p-3.5 flex items-center justify-between hover:bg-muted/60 cursor-pointer transition-colors group">
                                      <div className="flex items-center gap-3 min-w-0">
                                        <div className="p-2 rounded-lg bg-orchid-soft text-primary border border-border shrink-0">
                                          {act.type === 'esign' ? <FileSignature className="h-4 w-4" /> : act.type === 'payment' ? <Coins className="h-4 w-4" /> : <HelpCircle className="h-4 w-4" />}
                                        </div>
                                        <div className="min-w-0">
                                          <p className="text-xs font-semibold text-foreground truncate">{act.label}</p>
                                          <p className="text-[11px] text-muted-foreground mt-0.5 leading-snug truncate">{act.actionText}</p>
                                        </div>
                                      </div>
                                      <Button size="sm" variant="outline" className="h-7 text-[11px] shrink-0 ml-2 shadow-none">Resolve</Button>
                                    </div>
                                  ))}
                                  {pendingActions.length === 0 && (
                                    <div className="p-6 text-center text-muted-foreground text-xs flex items-center justify-center gap-2">
                                      <CheckCircle2 className="h-4 w-4 text-lime-text" />
                                      All caught up! No pending actions right now.
                                    </div>
                                  )}
                                </div>
                              </CardContent>
                            </Card>

                            {publishedAuditReports.length > 0 && (
                              <Card className="bg-card border-border shadow-none rounded-xl">
                                <CardHeader className="px-5 py-3.5 border-b border-border/70 flex flex-row items-center justify-between">
                                  <CardTitle className="text-[14px] font-semibold text-foreground">Published Audit Reports</CardTitle>
                                  <Button type="button" variant="link" size="sm" onClick={() => setActiveTab('workspace-reports')} className="h-auto p-0 text-xs text-primary">
                                    View All
                                  </Button>
                                </CardHeader>
                                <CardContent className="p-0 divide-y divide-border">
                                  {publishedAuditReports.slice(0, 4).map((rep: any) => (
                                    <div key={rep.id} className="px-4 py-3 flex items-center justify-between gap-2 text-xs">
                                      <div className="min-w-0">
                                        <p className="font-semibold text-foreground truncate">{rep.title}</p>
                                        <p className="text-[10.5px] text-muted-foreground mt-0.5">{formatDate(rep.created_at)}</p>
                                      </div>
                                      <Button
                                        type="button"
                                        variant="outline"
                                        size="sm"
                                        onClick={() => { setClientReportsTab('audits'); setActiveTab('workspace-reports') }}
                                        className="h-7 text-[11px] shadow-none shrink-0"
                                      >
                                        Inspect
                                      </Button>
                                    </div>
                                  ))}
                                </CardContent>
                              </Card>
                            )}
                          </div>

                          {/* Unified Client Audit Trail */}
                          <Card className="lg:col-span-7 bg-card border-border shadow-none rounded-xl flex flex-col h-full">
                            <CardHeader className="px-5 py-3.5 border-b border-border/70 space-y-2.5">
                              <div className="flex items-center justify-between gap-2">
                                <CardTitle className="text-[14px] font-semibold text-foreground flex items-center gap-2">
                                  <History className="h-4 w-4 text-primary" />
                                  Audit & Activity Trail
                                </CardTitle>
                                <span className="text-[11px] text-muted-foreground tabular-nums-lining">
                                  {combinedAuditEntries.length} events
                                </span>
                              </div>
                              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                                {(['All', 'Documents', 'Projects', 'Meetings', 'Support'] as const).map((mod) => (
                                  <Button
                                    key={mod}
                                    type="button"
                                    size="sm"
                                    variant={auditFilterModule === mod ? 'default' : 'outline'}
                                    onClick={() => setAuditFilterModule(mod)}
                                    className={cn(
                                      'h-6 px-2.5 text-[11px] rounded-md shrink-0 shadow-none',
                                      auditFilterModule === mod
                                        ? 'bg-primary text-primary-foreground'
                                        : 'bg-card text-muted-foreground border-border hover:text-foreground'
                                    )}
                                  >
                                    {mod}
                                  </Button>
                                ))}
                              </div>
                            </CardHeader>
                            <CardContent className="p-4 max-h-[420px] overflow-y-auto">
                              {combinedAuditEntries.length === 0 ? (
                                <div className="text-center text-muted-foreground text-xs py-10">
                                  No audit activity recorded for {auditFilterModule}.
                                </div>
                              ) : (
                                <UniversalTimeline entries={combinedAuditEntries.slice(0, 15)} compact />
                              )}
                            </CardContent>
                          </Card>
                        </div>
                      </div>
                    )
                  })()}
                </div>
              )
            })()}

            {/* Tab Specific Document List Pages */}
            {['quotations', 'sow', 'agreements', 'invoices', 'marketing', 'documents'].includes(activeTab) && !selectedDoc && (
              <div className="p-4 sm:p-6 space-y-4">
                <div>
                  <h1 className="text-xl font-bold capitalize text-foreground">{activeTab === 'documents' ? 'Document Vault' : activeTab}</h1>
                  <p className="text-xs text-muted-foreground mt-1">Search and manage all shared {activeTab} files.</p>
                </div>

                <DataTable
                  data={tabDocs}
                  columns={documentColumns}
                  searchPlaceholder="Search documents by ID or Title..."
                  searchKeys={['docId', 'title']}
                  exportFileName={`client_${activeTab}`}
                  onRowClick={openDoc}
                />
              </div>
            )}

            {/* Projects View */}
            {activeTab === 'projects' && !selectedDoc && (
              <div className="p-4 sm:p-6 space-y-6">
                {/* Header */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <h1 className="text-xl font-bold text-foreground">Project Workspaces</h1>
                    <p className="text-xs text-muted-foreground mt-1">Track sprint milestones, progress, and managers assigned to your executions.</p>
                  </div>
                  {projects.length > 1 && (
                    <Select value={selectedProjectId || ''} onValueChange={id => { setSelectedProjectId(id); setClientProjectTab('overview') }}>
                      <SelectTrigger className="h-8 w-full sm:w-48 bg-card border-border text-xs"><SelectValue placeholder="Select Project" /></SelectTrigger>
                      <SelectContent>{projects.map(p => <SelectItem key={p.id} value={p.id}>{p.title}</SelectItem>)}</SelectContent>
                    </Select>
                  )}
                </div>

                {projects.length === 0 ? (
                  <div className="text-center py-20 border border-dashed border-border bg-card/10 rounded-2xl">
                    <Briefcase className="h-8 w-8 mx-auto text-muted-foreground mb-2" />
                    <p className="text-sm font-semibold text-muted-foreground">No active projects linked</p>
                    <p className="text-xs text-muted-foreground mt-1">Once project kick-off commences, checklists and sprints will display here.</p>
                  </div>
                ) : (() => {
                  const proj = projects.find(p => p.id === selectedProjectId) || projects[0]
                  if (!proj) return null
                  const projMilestones = workspaceMilestones.filter(m => m.project_id === proj.id)
                  const projTasks = workspaceTasks.filter(t => t.project_id === proj.id)
                  const projTimeline = workspaceTimeline.filter(t => t.project_id === proj.id)
                  const projFiles = [...workspaceFiles.filter(f => f.project_id === proj.id), ...workspaceLinks.filter(l => l.project_id === proj.id)]
                  const projAnnouncements = workspaceAnnouncements.filter(a => a.project_id === proj.id)
                  const overallProgress = (projTasks.length > 0 || projMilestones.length > 0)
                    ? calculateProjectProgress(projTasks, projMilestones)
                    : (proj.progress || 0)

                  return (
                    <div className="space-y-5">
                      {/* Project Header Card */}
                      <div className="hero-kpi-strip rounded-xl p-4 sm:p-5 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 shadow-sm">
                        <div className="space-y-1 min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <Badge className="bg-white/15 text-[#A8EB12] border-white/20 text-[9px] uppercase tracking-wider">{proj.type || 'Project'}</Badge>
                            <Badge className={`text-[10px] capitalize ${proj.status === 'active' || proj.status === 'Active' ? 'bg-[#9FE000]/15 text-[#A8EB12] border-[#9FE000]/30' : proj.status === 'completed' || proj.status === 'Completed' ? 'bg-sky-500/20 text-sky-200 border-sky-400/30' : 'bg-white/10 text-white/80 border-white/20'}`}>{proj.status}</Badge>
                          </div>
                          <h2 className="text-base sm:text-lg font-bold text-white break-words">{proj.title}</h2>
                          <p className="text-[10px] text-[#C5BBD1] font-sans tabular-nums-lining">Project ID: {proj.docId}</p>
                        </div>
                        <div className="flex items-center justify-between sm:justify-end gap-6 w-full sm:w-auto sm:text-right border-t sm:border-t-0 border-white/15 pt-3 sm:pt-0 shrink-0">
                          <div>
                            <p className="text-[9px] uppercase text-[#C5BBD1] tracking-wider">Account Executive</p>
                            <p className="text-sm font-bold text-white mt-0.5">{proj.pm || 'Netgain Team'}</p>
                          </div>
                          <div className="text-right sm:text-center">
                            <p className="text-[9px] uppercase text-[#C5BBD1] tracking-wider mb-0.5">Overall Progress</p>
                            <span className="text-2xl sm:text-3xl font-black text-[#A8EB12] tabular-nums-lining">{overallProgress}%</span>
                          </div>
                        </div>
                      </div>

                      {/* Progress Bar */}
                      <div className="space-y-1.5">
                        <div className="flex justify-between text-xs text-muted-foreground">
                          <span>Delivery Checklist Progress</span>
                          <span className="text-primary dark:text-orchid font-bold tabular-nums-lining">{overallProgress}%</span>
                        </div>
                        <Progress value={overallProgress} className="h-2 bg-muted" />
                      </div>

                      {/* Schedule & Budget Summary */}
                      {(proj.created || proj.timeline || (proj.budget && proj.budget > 0)) && (() => {
                        const bSummary = getProjectBudgetSummary(proj)
                        return (
                          <div className="bg-card border border-border rounded-xl p-4 grid grid-cols-2 sm:grid-cols-3 gap-4 text-xs">
                            <div>
                              <p className="text-[9px] uppercase text-muted-foreground tracking-wider">Date Initiated</p>
                              <p className="font-bold text-foreground mt-0.5">{formatDate(proj.created)}</p>
                            </div>
                            <div>
                              <p className="text-[9px] uppercase text-muted-foreground tracking-wider">Timeline</p>
                              <p className="font-bold text-foreground mt-0.5">{proj.timeline || '—'}</p>
                            </div>
                            {bSummary.totalBudget > 0 && (
                              <div className="col-span-2 sm:col-span-1">
                                <p className="text-[9px] uppercase text-muted-foreground tracking-wider">
                                  {bSummary.mode === 'recurring_monthly' ? 'Cumulative Budget' : 'Project Budget'}
                                </p>
                                <p className="font-bold text-primary dark:text-orchid mt-0.5 tabular-nums-lining">
                                  {formatCurrency(bSummary.totalBudget)}
                                </p>
                                {bSummary.mode === 'recurring_monthly' && bSummary.activeMonthEntry && (
                                  <p className="text-[10px] text-muted-foreground tabular-nums-lining">
                                    {formatMonthKeyLabel(bSummary.activeMonthEntry.month)}: {formatCurrency(bSummary.activeMonthEntry.budget)}/mo
                                  </p>
                                )}
                              </div>
                            )}
                          </div>
                        )
                      })()}

                      {/* Inner Tabs */}
                      <div className="flex overflow-x-auto no-scrollbar gap-1.5 bg-muted/60 p-1 rounded-xl border border-border w-fit max-w-full">
                        {(['overview', 'milestones', 'tasks', 'files', 'timeline'] as const).map(tab => (
                          <Button
                            key={tab}
                            type="button"
                            size="sm"
                            variant="ghost"
                            onClick={() => setClientProjectTab(tab)}
                            className={`h-7 px-3 text-xs font-medium capitalize rounded-lg transition-all ${
                              clientProjectTab === tab
                                ? 'bg-primary text-primary-foreground shadow-xs hover:bg-primary/90 hover:text-primary-foreground'
                                : 'text-muted-foreground hover:text-foreground hover:bg-muted/70'
                            }`}
                          >
                            {tab === 'overview' ? 'Overview' : tab === 'milestones' ? `Milestones (${projMilestones.length})` : tab === 'tasks' ? `Tasks (${projTasks.length})` : tab === 'files' ? `Files (${projFiles.length})` : 'Timeline'}
                          </Button>
                        ))}
                      </div>

                      {/* Overview Tab */}
                      {clientProjectTab === 'overview' && (
                        <div className="space-y-4">
                          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                          {/* Milestones Quick View */}
                          <div className="space-y-3">
                            <h4 className="text-xs font-bold uppercase tracking-wider text-foreground">Milestones Status</h4>
                            {projMilestones.length === 0 ? (
                              <p className="text-xs text-muted-foreground italic">No milestones added yet.</p>
                            ) : (
                              <div className="space-y-2">
                                {projMilestones.map((m: any) => {
                                  const pct = getMilestoneProgressPct(m, projTasks)
                                  return (
                                    <div key={m.id} className="bg-card border border-border rounded-xl p-3.5 space-y-2">
                                      <div className="flex items-center justify-between">
                                        <div className="flex items-center gap-2">
                                          <CheckCircle2 className={`h-4 w-4 ${m.status === 'Completed' ? 'text-emerald-700 dark:text-emerald-400' : 'text-muted-foreground'}`} />
                                          <span className={`text-xs font-bold ${m.status === 'Completed' ? 'text-muted-foreground line-through' : 'text-foreground'}`}>{m.title}</span>
                                        </div>
                                        <span className="text-xs font-sans tabular-nums-lining font-bold text-primary dark:text-orchid">{pct}%</span>
                                      </div>
                                      <Progress value={pct} className="h-1.5 bg-muted" />
                                      {m.description && <p className="text-[10px] text-muted-foreground">{m.description}</p>}
                                    </div>
                                  )
                                })}
                              </div>
                            )}
                          </div>

                          {/* Announcements + Latest Timeline */}
                          <div className="space-y-3">
                            {projAnnouncements.length > 0 && (
                              <div className="space-y-2">
                                <h4 className="text-xs font-bold uppercase tracking-wider text-foreground">Announcements</h4>
                                {projAnnouncements.slice(0, 3).map((a: any) => (
                                  <Card key={a.id} className="bg-card border-border p-3.5 space-y-1">
                                    <div className="flex justify-between items-center">
                                      <h5 className="text-xs font-bold text-foreground">{a.title}</h5>
                                      <span className="text-[10px] text-muted-foreground">{new Date(a.created_at).toLocaleDateString('en-IN')}</span>
                                    </div>
                                    <p className="text-xs text-muted-foreground">{a.content || a.message}</p>
                                  </Card>
                                ))}
                              </div>
                            )}
                            {projTimeline.length > 0 && (
                              <div className="space-y-2">
                                <h4 className="text-xs font-bold uppercase tracking-wider text-foreground">Latest Check-ins</h4>
                                <div className="bg-card border border-border rounded-xl p-4 space-y-3">
                                  {projTimeline.slice(0, 4).map((item: any, i: number) => (
                                    <div key={i} className="flex gap-3 items-start text-xs">
                                      <span className="text-primary dark:text-orchid font-bold shrink-0 mt-0.5">▪</span>
                                      <div>
                                        <p className="text-foreground/90 leading-snug">{item.action || item.event_type}</p>
                                        {item.notes && <p className="text-[10px] text-muted-foreground mt-0.5">"{item.notes}"</p>}
                                      </div>
                                    </div>
                                  ))}
                                </div>
                              </div>
                            )}
                          </div>
                          </div>

                          <MonthlyBudgetLedgerCard
                            budgetMode={proj.budgetMode}
                            monthlyBudgets={proj.monthlyBudgets}
                            fallbackBudget={proj.budget}
                            fallbackSpent={proj.spent}
                            editable={false}
                          />
                        </div>
                      )}

                      {/* Milestones Tab */}
                      {clientProjectTab === 'milestones' && (
                        <div className="space-y-3">
                          {projMilestones.length === 0 ? (
                            <div className="text-center py-10 border border-dashed border-border rounded-xl">
                              <CheckCircle2 className="h-7 w-7 mx-auto text-muted-foreground mb-2" />
                              <p className="text-sm text-muted-foreground">No milestones defined yet.</p>
                            </div>
                          ) : projMilestones.map((m: any) => {
                            const mTasks = projTasks.filter(t => t.milestone_id === m.id)
                            const done = mTasks.filter(t => t.status === 'Completed' || t.progress >= 100).length
                            const pct = getMilestoneProgressPct(m, projTasks)
                            const statusColor = m.status === 'Completed' ? 'text-emerald-700 dark:text-emerald-400 bg-emerald-500/10 border-emerald-500/25' : m.status === 'In Progress' ? 'text-sky-700 dark:text-sky-400 bg-sky-500/10 border-sky-500/25' : m.status === 'Blocked' ? 'text-red-700 dark:text-red-400 bg-red-500/10 border-red-500/25' : 'text-muted-foreground bg-muted/60 border-border'
                            return (
                              <div key={m.id} className="bg-card border border-border rounded-xl p-4 space-y-3">
                                <div className="flex flex-wrap justify-between items-start gap-2">
                                  <div className="flex items-center gap-2">
                                    <CheckCircle2 className={`h-4 w-4 ${m.status === 'Completed' ? 'text-emerald-700 dark:text-emerald-400' : 'text-muted-foreground'}`} />
                                    <span className="text-sm font-bold text-foreground">{m.title}</span>
                                  </div>
                                  <div className="flex items-center gap-2">
                                    <span className={`text-[10px] font-semibold px-2 py-0.5 rounded-full border ${statusColor}`}>{m.status}</span>
                                    <span className="text-sm font-bold text-primary dark:text-orchid font-sans tabular-nums-lining">{pct}%</span>
                                  </div>
                                </div>
                                {m.description && <p className="text-xs text-muted-foreground">{m.description}</p>}
                                <Progress value={pct} className="h-2 bg-muted" />
                                <div className="flex gap-4 text-[10px] text-muted-foreground tabular-nums-lining">
                                  <span>{mTasks.length} tasks</span>
                                  <span>{done} completed</span>
                                  <span>{mTasks.length - done} remaining</span>
                                </div>
                              </div>
                            )
                          })}
                        </div>
                      )}

                      {/* Tasks Tab */}
                      {clientProjectTab === 'tasks' && (
                        <div className="space-y-3">
                          <div className="bg-card border border-border rounded-xl overflow-hidden">
                            <Table className="text-xs">
                              <TableHeader>
                                <TableRow className="border-b border-border text-muted-foreground uppercase text-[10px] bg-muted/40 hover:bg-muted/40">
                                  <TableHead className="text-left py-2.5 px-3 h-auto text-[10px]">Deliverable</TableHead>
                                  <TableHead className="text-left py-2.5 px-3 h-auto text-[10px]">Milestone</TableHead>
                                  <TableHead className="text-left py-2.5 px-3 h-auto text-[10px]">Status</TableHead>
                                  <TableHead className="text-left py-2.5 px-3 h-auto text-[10px]">Progress</TableHead>
                                  <TableHead className="text-left py-2.5 px-3 h-auto text-[10px]">Due Date</TableHead>
                                </TableRow>
                              </TableHeader>
                              <TableBody>
                                {projTasks.length === 0 ? (
                                  <TableRow><TableCell colSpan={5} className="py-8 text-center text-muted-foreground italic">No tasks defined yet.</TableCell></TableRow>
                                ) : projTasks.map((t: any) => {
                                  const statusColor = t.status === 'Completed' ? 'text-emerald-700 dark:text-emerald-400 bg-emerald-500/10' : t.status === 'In Progress' ? 'text-sky-700 dark:text-sky-400 bg-sky-500/10' : t.status === 'Review' ? 'text-purple-700 dark:text-purple-400 bg-purple-500/10' : t.status === 'Blocked' ? 'text-red-700 dark:text-red-400 bg-red-500/10' : 'text-muted-foreground bg-muted/60'
                                  return (
                                    <TableRow key={t.id} className="border-b border-border hover:bg-muted/20 transition-colors">
                                      <TableCell className="py-2.5 px-3 font-semibold text-foreground">{t.title}</TableCell>
                                      <TableCell className="py-2.5 px-3 text-muted-foreground">{t.milestone_title || projMilestones.find((m: any) => m.id === t.milestone_id)?.title || '—'}</TableCell>
                                      <TableCell className="py-2.5 px-3">
                                        <Badge variant="outline" className={`text-[10px] px-2 py-0.5 rounded-full font-semibold border-transparent ${statusColor}`}>{t.status}</Badge>
                                      </TableCell>
                                      <TableCell className="py-2.5 px-3">
                                        <div className="flex items-center gap-2">
                                          <Progress value={t.progress || 0} className="h-1.5 w-20 bg-muted" />
                                          <span className="font-sans tabular-nums-lining text-primary dark:text-orchid font-bold">{t.progress || 0}%</span>
                                        </div>
                                      </TableCell>
                                      <TableCell className="py-2.5 px-3 text-muted-foreground">{t.due_date ? formatDate(t.due_date) : '—'}</TableCell>
                                    </TableRow>
                                  )
                                })}
                              </TableBody>
                            </Table>
                          </div>
                        </div>
                      )}

                      {/* Files Tab */}
                      {clientProjectTab === 'files' && (
                        <div className="space-y-3">
                          {projFiles.length === 0 ? (
                            <div className="text-center py-10 border border-dashed border-border rounded-xl">
                              <FolderOpen className="h-7 w-7 mx-auto text-muted-foreground mb-2" />
                              <p className="text-sm text-muted-foreground">No files published yet.</p>
                            </div>
                          ) : (
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                              {projFiles.map((f: any, i: number) => (
                                <a key={i} href={f.file_path || f.file_url || f.url} target="_blank" rel="noopener noreferrer" className="bg-card border border-border rounded-xl p-3.5 flex items-center gap-3 hover:border-primary/30 transition-colors group">
                                  <div className="h-9 w-9 bg-orchid-soft border border-orchid/25 rounded-lg flex items-center justify-center shrink-0">
                                    {f.url ? <ExternalLink className="h-4 w-4 text-primary dark:text-orchid" /> : <FileText className="h-4 w-4 text-primary dark:text-orchid" />}
                                  </div>
                                  <div className="min-w-0">
                                    <p className="text-xs font-semibold text-foreground truncate group-hover:text-primary dark:group-hover:text-orchid transition-colors">{f.name || f.title || 'File'}</p>
                                    <p className="text-[10px] text-muted-foreground">{f.category || f.label || (f.url ? 'Link' : 'File')}</p>
                                  </div>
                                </a>
                              ))}
                            </div>
                          )}
                        </div>
                      )}

                      {/* Timeline Tab */}
                      {clientProjectTab === 'timeline' && (
                        <div className="space-y-3">
                          {projTimeline.length === 0 ? (
                            <div className="text-center py-10 border border-dashed border-border rounded-xl">
                              <Clock className="h-7 w-7 mx-auto text-muted-foreground mb-2" />
                              <p className="text-sm text-muted-foreground">No activity logged yet.</p>
                            </div>
                          ) : (
                            <div className="bg-card border border-border rounded-xl divide-y divide-border overflow-hidden">
                              {projTimeline.map((item: any, i: number) => (
                                <div key={i} className="flex gap-4 items-start p-4 text-xs">
                                  <div className="h-7 w-7 rounded-full bg-orchid-soft border border-orchid/25 flex items-center justify-center shrink-0 mt-0.5">
                                    <TrendingUp className="h-3.5 w-3.5 text-primary dark:text-orchid" />
                                  </div>
                                  <div className="min-w-0">
                                    <p className="font-semibold text-foreground">{item.action || item.event_type}</p>
                                    {item.notes && <p className="text-muted-foreground mt-0.5 text-[11px]">"{item.notes}"</p>}
                                    <p className="text-[10px] text-muted-foreground mt-1">{item.created_at ? new Date(item.created_at).toLocaleString('en-IN') : ''}</p>
                                  </div>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  )
                })()}
              </div>
            )}


            {/* Workspace: Requirements Tab */}
            {activeTab === 'workspace-reqs' && !selectedDoc && (
              <div className="p-4 sm:p-6 space-y-6">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <h1 className="text-xl font-bold text-foreground">Project Requirements</h1>
                    <p className="text-xs text-muted-foreground mt-1">Provide information, logo assets, brand guidelines, and access credentials requested by Netgain Studio.</p>
                  </div>
                  {projects.length > 1 && (
                    <Select value={selectedProjectId || ''} onValueChange={setSelectedProjectId}>
                      <SelectTrigger className="h-8 w-full sm:w-48 bg-card border-border text-xs text-foreground"><SelectValue placeholder="Select Project" /></SelectTrigger>
                      <SelectContent>
                        {projects.map(p => <SelectItem key={p.id} value={p.id}>{p.title}</SelectItem>)}
                      </SelectContent>
                    </Select>
                  )}
                </div>

                {/* Submission Form Overlay */}
                {activeSubmittingReq && (
                  <Card className="bg-card border-border p-5 space-y-4">
                    <div className="flex justify-between items-center border-b border-border pb-2">
                      <h3 className="text-xs font-bold text-primary uppercase">Submit Requirement: {activeSubmittingReq.title}</h3>
                      <Button type="button" variant="ghost" size="icon" aria-label="Close submission form" onClick={() => setActiveSubmittingReq(null)} className="h-7 w-7 text-muted-foreground hover:text-foreground"><X className="h-4 w-4" /></Button>
                    </div>
                    {activeSubmittingReq.description && <p className="text-xs text-foreground/90 italic">Instructions: {activeSubmittingReq.description}</p>}

                    <div className="space-y-4 text-xs">
                      {activeSubmittingReq.allow_text && (
                        <div className="space-y-1">
                          <Label>Text Response / Details</Label>
                          <Textarea placeholder="Type requested information here..." value={clientTextResponse} onChange={e => setClientTextResponse(e.target.value)} className="bg-muted/10 border-border text-foreground" />
                        </div>
                      )}

                      {activeSubmittingReq.allow_link && (
                        <div className="space-y-1">
                          <Label>Submit Resource Links (one URL per line)</Label>
                          <Textarea placeholder="https://figma.com/...&#10;https://drive.google.com/..." value={clientLinksInput} onChange={e => setClientLinksInput(e.target.value)} className="h-16 bg-muted/10 border-border text-foreground" />
                        </div>
                      )}

                      {activeSubmittingReq.allow_file && (
                        <div className="space-y-1 border border-dashed border-border rounded-xl p-4 bg-muted/10">
                          <Label className="text-primary font-bold mb-1.5 block">Drag & Drop or Select Files</Label>
                          <Input
                            type="file"
                            multiple={!!activeSubmittingReq.allow_multiple}
                            onChange={e => setClientUploadFiles(e.target.files ? Array.from(e.target.files) : [])}
                            className="bg-transparent border-none file:bg-primary file:text-primary-foreground file:text-xs file:font-bold file:px-3 file:py-1 file:rounded file:border-none file:cursor-pointer"
                          />
                          {clientUploadFiles.length > 0 && (
                            <div className="mt-2 space-y-1 text-[11px] text-muted-foreground">
                              <p className="font-semibold text-foreground/90">Selected files:</p>
                              {clientUploadFiles.map((f, i) => <p key={i}>• {f.name} ({(f.size / 1024 / 1024).toFixed(2)} MB)</p>)}
                            </div>
                          )}
                        </div>
                      )}

                      <div className="space-y-1">
                        <Label>Additional Notes for Netgain Team</Label>
                        <Input placeholder="Any extra comments..." value={clientSubmissionNotes} onChange={e => setClientSubmissionNotes(e.target.value)} className="bg-muted/10 border-border text-foreground" />
                      </div>

                      <div className="flex gap-2 justify-end border-t border-border pt-3">
                        <Button variant="outline" size="sm" onClick={() => setActiveSubmittingReq(null)}>Cancel</Button>
                        <Button size="sm" onClick={handleSubmitRequirement} disabled={submittingRequirementState}>
                          {submittingRequirementState ? 'Submitting...' : 'Submit Information'}
                        </Button>
                      </div>
                    </div>
                  </Card>
                )}

                {/* List of Requirement Requests */}
                <div className="grid grid-cols-1 gap-4">
                  {workspaceRequirements
                    .filter(r => selectedProjectId ? r.project_id === selectedProjectId : true)
                    .map((req: any) => {
                      const sub = workspaceSubmissions.find(s => s.requirement_id === req.id)
                      return (
                        <Card key={req.id} className="bg-card border-border/80 p-5 text-xs text-foreground/90 relative overflow-hidden">
                          <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3">
                            <div className="space-y-1">
                              <div className="flex items-center gap-2">
                                <span className="text-sm font-bold text-foreground">{req.title}</span>
                                {req.is_required && <Badge className="bg-rose-500/10 text-rose-600 dark:text-rose-400 border border-rose-500/20 text-[9px]">Required</Badge>}
                                <span className={`px-2 py-0.5 rounded-full text-[9px] uppercase font-sans font-medium ${req.priority === 'high' ? 'text-red-700 dark:text-red-400 bg-red-500/10' : 'text-muted-foreground bg-muted/60'}`}>{req.priority} Priority</span>
                              </div>
                              {req.description && <p className="text-muted-foreground text-xs mt-1">{req.description}</p>}
                              {req.due_date && <p className="text-[11px] text-muted-foreground font-sans mt-1"><Clock className="h-3 w-3 inline mr-1" />Due Date: {formatDate(req.due_date)}</p>}
                            </div>

                            <div className="flex items-center gap-3 shrink-0">
                              <span className={`text-[10px] font-semibold px-2.5 py-1 rounded-full capitalize ${req.status === 'completed' || req.status === 'approved' ? 'text-emerald-600 dark:text-emerald-400 bg-emerald-500/10 border border-emerald-500/20' : req.status === 'needs revision' ? 'text-red-600 dark:text-red-400 bg-red-500/10 border border-red-500/20' : req.status === 'submitted' ? 'text-purple-600 dark:text-purple-400 bg-purple-500/10 border border-purple-500/20' : 'text-muted-foreground bg-slate-500/10 border border-slate-500/20'}`}>{req.status === 'needs revision' ? 'revision needed' : req.status}</span>

                              {['pending', 'needs revision'].includes(req.status) && (
                                <Button size="sm" onClick={() => setActiveSubmittingReq(req)} className="h-8 text-xs font-semibold px-4">Provide Details</Button>
                              )}
                            </div>
                          </div>

                          {sub && (sub.feedback || sub.notes) && (
                            <div className="mt-3.5 pt-3 border-t border-border/50 space-y-2 text-[11px] leading-relaxed">
                              {sub.notes && <p className="text-muted-foreground">Your Submission Notes: "{sub.notes}"</p>}
                              {sub.feedback && (
                                <div className="p-2.5 bg-red-950/15 border border-red-900/20 rounded-lg text-foreground/90">
                                  <span className="font-bold text-red-600 dark:text-red-400 uppercase text-[9px] block mb-0.5">Admin Review Comment:</span>
                                  "{sub.feedback}"
                                </div>
                              )}
                            </div>
                          )}
                        </Card>
                      )
                    })}

                  {workspaceRequirements.filter(r => selectedProjectId ? r.project_id === selectedProjectId : true).length === 0 && (
                    <div className="text-center py-12 border border-dashed border-border bg-card/10 rounded-2xl">
                      <FileCheck2 className="h-8 w-8 mx-auto text-muted-foreground mb-2" />
                      <p className="text-sm font-semibold text-muted-foreground">No requirements requested</p>
                      <p className="text-xs text-muted-foreground mt-1">Excellent! Netgain Studio has not requested any outstanding assets or files at this stage.</p>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Workspace: Tasks & Progress Tab */}
            {activeTab === 'workspace-tasks' && !selectedDoc && (
              <div className="p-4 sm:p-6 space-y-6">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <h1 className="text-xl font-bold text-foreground">Tasks & Sprints</h1>
                    <p className="text-xs text-muted-foreground mt-1">Monitor the active milestones, checklists, and execution stages of your projects.</p>
                    <p className="text-[10px] text-muted-foreground mt-1">Read-only in the client portal. Admin updates sync here in real time.</p>
                  </div>
                  {projects.length > 1 && (
                    <Select value={selectedProjectId || ''} onValueChange={setSelectedProjectId}>
                      <SelectTrigger className="h-8 w-full sm:w-48 bg-card border-border text-xs text-foreground"><SelectValue placeholder="Select Project" /></SelectTrigger>
                      <SelectContent>
                        {projects.map(p => <SelectItem key={p.id} value={p.id}>{p.title}</SelectItem>)}
                      </SelectContent>
                    </Select>
                  )}
                </div>

                {(() => {
                  const currentProj = projects.find(p => p.id === selectedProjectId) || projects[0]
                  if (!currentProj) {
                    return <div className="text-center py-8 text-muted-foreground text-xs">No active project workspace selected.</div>
                  }
                  const projMilestones = workspaceMilestones.filter(m => m.project_id === currentProj.id)
                  const projTasks = workspaceTasks.filter(t => t.project_id === currentProj.id)
                  const calculatedProgress = (projTasks.length > 0 || projMilestones.length > 0)
                    ? calculateProjectProgress(projTasks, projMilestones)
                    : (currentProj.progress || 0)

                  return (
                    <div className="space-y-6 max-w-4xl">
                      <Card className="bg-card border-border/80 p-5 space-y-4">
                        <div className="flex justify-between items-center text-xs">
                          <div>
                            <span className="text-[10px] text-muted-foreground font-bold uppercase tracking-wider">Project Progress</span>
                            <h3 className="text-sm font-bold text-foreground mt-0.5">{currentProj.title}</h3>
                          </div>
                          <Badge className="bg-primary/10 text-primary border border-primary/20 text-[10px] capitalize px-2 py-0.5">{currentProj.status}</Badge>
                        </div>

                        <div className="space-y-2">
                          <div className="flex justify-between text-xs text-muted-foreground">
                            <span>Workspace Checklist Progress</span>
                            <span className="font-bold text-primary dark:text-orchid tabular-nums-lining">{calculatedProgress}%</span>
                          </div>
                          <Progress value={calculatedProgress} className="h-2 bg-muted" />
                        </div>
                      </Card>

                      {/* Real-time Project Milestones */}
                      <div className="space-y-3">
                        <h3 className="text-sm font-bold text-foreground tracking-wide uppercase">Project Milestones</h3>
                        <div className="grid grid-cols-1 gap-3">
                          {projMilestones.length > 0 ? (
                            projMilestones.map((m: any) => {
                              const mTasks = projTasks.filter(t => t.milestone_id === m.id)
                              const mDone = mTasks.filter(t => t.status === 'Completed' || t.progress >= 100).length
                              const mPct = getMilestoneProgressPct(m, projTasks)
                              const isCompleted = m.status === 'Completed' || mPct === 100

                              return (
                                <Card key={m.id} className="bg-card border-border/60 p-4 space-y-3 hover:border-primary/30 transition-colors">
                                  <div className="flex items-center justify-between text-xs">
                                    <div className="flex items-center gap-3">
                                      <span className={`flex h-5 w-5 items-center justify-center rounded-full border ${isCompleted ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400' : 'border-border bg-muted/60 text-muted-foreground'}`}>
                                        <Check className="h-3 w-3" />
                                      </span>
                                      <div>
                                        <p className={`font-bold ${isCompleted ? 'line-through text-muted-foreground' : 'text-foreground'}`}>{m.title}</p>
                                        {m.description && <p className="text-[10px] text-muted-foreground mt-0.5">{m.description}</p>}
                                      </div>
                                    </div>
                                    <div className="flex items-center gap-3">
                                      <span className="font-sans tabular-nums-lining text-xs font-bold text-primary dark:text-orchid">{mPct}%</span>
                                      <Badge className={`text-[9px] ${isCompleted ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border border-emerald-500/25' : m.status === 'In Progress' ? 'bg-sky-500/10 text-sky-700 dark:text-sky-400 border border-sky-500/25' : 'bg-muted/60 text-muted-foreground border border-border'}`}>{m.status || (isCompleted ? 'Completed' : 'Awaiting')}</Badge>
                                    </div>
                                  </div>
                                  <Progress value={mPct} className="h-1.5 bg-muted" />
                                  {mTasks.length > 0 && (
                                    <div className="text-[11px] text-muted-foreground font-sans tabular-nums-lining pt-1 flex gap-4">
                                      <span>{mTasks.length} total tasks</span>
                                      <span className="text-emerald-700 dark:text-emerald-400">{mDone} completed</span>
                                      <span>{mTasks.length - mDone} remaining</span>
                                    </div>
                                  )}
                                </Card>
                              )
                            })
                          ) : (
                            <div className="text-center py-8 text-muted-foreground italic border border-dashed border-border rounded-xl">No milestones defined for this project yet.</div>
                          )}
                        </div>

                        {/* Tasks & Deliverables Breakdown Table */}
                        {projTasks.length > 0 && (
                          <div className="space-y-3 pt-2">
                            <h3 className="text-sm font-bold text-foreground tracking-wide uppercase">Tasks & Deliverables Breakdown</h3>
                            <div className="bg-card border border-border rounded-xl overflow-hidden">
                              <Table className="text-xs">
                                <TableHeader>
                                  <TableRow className="border-b border-border text-muted-foreground uppercase text-[10px] bg-muted/40 hover:bg-muted/40">
                                    <TableHead className="text-left py-2.5 px-3 h-auto text-[10px]">Deliverable</TableHead>
                                    <TableHead className="text-left py-2.5 px-3 h-auto text-[10px]">Milestone</TableHead>
                                    <TableHead className="text-left py-2.5 px-3 h-auto text-[10px]">Status</TableHead>
                                    <TableHead className="text-left py-2.5 px-3 h-auto text-[10px]">Progress</TableHead>
                                    <TableHead className="text-left py-2.5 px-3 h-auto text-[10px]">Due Date</TableHead>
                                  </TableRow>
                                </TableHeader>
                                <TableBody>
                                  {projTasks.map((t: any) => {
                                    const statusColor = t.status === 'Completed' ? 'text-emerald-700 dark:text-emerald-400 bg-emerald-500/10' : t.status === 'In Progress' ? 'text-sky-700 dark:text-sky-400 bg-sky-500/10' : t.status === 'Review' ? 'text-purple-700 dark:text-purple-400 bg-purple-500/10' : t.status === 'Blocked' ? 'text-red-700 dark:text-red-400 bg-red-500/10' : 'text-muted-foreground bg-muted/60'
                                    return (
                                      <TableRow key={t.id} className="border-b border-border hover:bg-muted/20 transition-colors">
                                        <TableCell className="py-2.5 px-3 font-semibold text-foreground">{t.title}</TableCell>
                                        <TableCell className="py-2.5 px-3 text-muted-foreground">{t.milestone_title || projMilestones.find((m: any) => m.id === t.milestone_id)?.title || '—'}</TableCell>
                                        <TableCell className="py-2.5 px-3">
                                          <Badge variant="outline" className={`text-[10px] px-2 py-0.5 rounded-full font-semibold border-transparent ${statusColor}`}>{t.status}</Badge>
                                        </TableCell>
                                        <TableCell className="py-2.5 px-3">
                                          <div className="flex items-center gap-2">
                                            <Progress value={t.progress || 0} className="h-1.5 w-20 bg-muted" />
                                            <span className="font-sans tabular-nums-lining text-primary dark:text-orchid font-bold">{t.progress || 0}%</span>
                                          </div>
                                        </TableCell>
                                        <TableCell className="py-2.5 px-3 text-muted-foreground">{t.due_date ? formatDate(t.due_date) : '—'}</TableCell>
                                      </TableRow>
                                    )
                                  })}
                                </TableBody>
                              </Table>
                            </div>
                          </div>
                        )}
                      </div>
                    </div>
                  )
                })()}
              </div>
            )}

            {/* Workspace: Files & Documents Tab */}
            {activeTab === 'workspace-files' && !selectedDoc && (
              <div className="p-4 sm:p-6 space-y-6">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <h1 className="text-xl font-bold text-foreground">Files & Document Workspace</h1>
                    <p className="text-xs text-muted-foreground mt-1">Review shared project documents, or upload brand guidelines, logos, and assets directly.</p>
                  </div>
                  {projects.length > 1 && (
                    <Select value={selectedProjectId || ''} onValueChange={setSelectedProjectId}>
                      <SelectTrigger className="h-8 w-full sm:w-48 bg-card border-border text-xs text-foreground"><SelectValue placeholder="Select Project" /></SelectTrigger>
                      <SelectContent>
                        {projects.map(p => <SelectItem key={p.id} value={p.id}>{p.title}</SelectItem>)}
                      </SelectContent>
                    </Select>
                  )}
                </div>

                {selectedProjectId ? (
                  <GoogleDriveExplorer
                    projectId={selectedProjectId}
                    projectTitle={projects.find(p => p.id === selectedProjectId)?.title || 'Project'}
                    clientName={session?.company || 'Client'}
                    adminSettings={companySettings?.storage}
                  />
                ) : (
                  <div className="text-center py-8 text-muted-foreground">No active project workspace selected.</div>
                )}
              </div>
            )}

            {/* Workspace: Reports & Performance Showcase Tab */}
            {activeTab === 'workspace-reports' && !selectedDoc && (
              <div className="p-4 sm:p-6 space-y-6">
                {selectedAdsReport ? (
                  <div className="space-y-4">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setSelectedAdsReport(null)}
                      className="text-xs h-8 gap-1.5"
                    >
                      <ArrowLeft className="h-3.5 w-3.5" /> Back to Reports
                    </Button>
                    <AdsDashboard
                      reportData={selectedAdsReport.parsed_data}
                      reportTitle={selectedAdsReport.report_name}
                      clientName={session?.name}
                      downloadUrl={`/api/ads/reports/${selectedAdsReport.id}/download`}
                    />
                  </div>
                ) : (
                  <div className="space-y-4">
                    <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 border-b border-border pb-4">
                      <div className="min-w-0">
                        <h1 className="text-[20px] sm:text-[22px] font-semibold tracking-[-0.02em] text-foreground flex items-center gap-2.5">
                          <TrendingUp className="h-5 w-5 text-primary dark:text-orchid shrink-0" />
                          <span className="truncate">Reports & Performance Showcase</span>
                        </h1>
                        <p className="text-xs text-muted-foreground mt-0.5">
                          Interactive campaign performance analytics, conversion funnels, and audit documentation.
                        </p>
                      </div>

                      {/* Properly Aligned Single-Line Segmented Toggle */}
                      <ToggleGroup
                        type="single"
                        value={clientReportsTab}
                        onValueChange={(v) => { if (v) setClientReportsTab(v as 'performance' | 'audits') }}
                        className="inline-flex items-center rounded-xl border border-border bg-muted/60 p-1 gap-1 shrink-0 overflow-x-auto no-scrollbar max-w-full self-start lg:self-auto"
                      >
                        <ToggleGroupItem
                          value="performance"
                          size="sm"
                          className="h-8 px-3.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 inline-flex items-center gap-2 text-muted-foreground hover:text-foreground hover:bg-transparent data-[state=on]:bg-card data-[state=on]:text-foreground data-[state=on]:font-semibold data-[state=on]:border data-[state=on]:border-border data-[state=on]:shadow-xs"
                        >
                          <BarChart3 className="h-3.5 w-3.5 text-orchid shrink-0" />
                          <span>Performance Showcase</span>
                          {adsReports.length > 0 && (
                            <Badge variant="secondary" className="text-[10px] h-4 min-w-[18px] px-1.5 rounded-md bg-orchid-soft text-orchid border-0 font-semibold">
                              {adsReports.length}
                            </Badge>
                          )}
                        </ToggleGroupItem>
                        <ToggleGroupItem
                          value="audits"
                          size="sm"
                          className="h-8 px-3.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 inline-flex items-center gap-2 text-muted-foreground hover:text-foreground hover:bg-transparent data-[state=on]:bg-card data-[state=on]:text-foreground data-[state=on]:font-semibold data-[state=on]:border data-[state=on]:border-border data-[state=on]:shadow-xs"
                        >
                          <TrendingUp className="h-3.5 w-3.5 text-lime-text shrink-0" />
                          <span>Audit & Project Reports</span>
                          {workspaceReports.filter((rep) => rep.visibility === 'Published to Client').length > 0 && (
                            <Badge variant="secondary" className="text-[10px] h-4 min-w-[18px] px-1.5 rounded-md bg-lime-brand/15 text-lime-text border-0 font-semibold">
                              {workspaceReports.filter((rep) => rep.visibility === 'Published to Client').length}
                            </Badge>
                          )}
                        </ToggleGroupItem>
                      </ToggleGroup>
                    </div>

                    {clientReportsTab === 'performance' ? (
                      <div className="space-y-6">
                        {adsReports.length === 0 ? (
                          <Card className="border-border bg-card p-12 text-center">
                            <BarChart3 className="h-10 w-10 text-muted-foreground mx-auto mb-3 opacity-50" />
                            <h3 className="text-base font-bold text-foreground">No Published Reports Yet</h3>
                            <p className="text-xs text-muted-foreground max-w-sm mx-auto mt-1">
                              When your account manager publishes a campaign performance report, it will appear here with full interactive analytics.
                            </p>
                          </Card>
                        ) : (
                          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                            {adsReports.map((r) => {
                              const m = r.summary_metrics || {}
                              return (
                                <Card key={r.id} className="border-border bg-card hover:border-primary/40 transition-all shadow-sm">
                                  <CardHeader className="pb-2">
                                    <div className="flex items-center justify-between gap-2">
                                      <Badge variant="outline" className="text-[10px] bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-500/25 font-semibold">
                                        Performance Report
                                      </Badge>
                                      <span className="text-[11px] text-muted-foreground font-sans tabular-nums-lining">
                                        {r.period_start && r.period_end ? `${r.period_start} to ${r.period_end}` : 'Recent'}
                                      </span>
                                    </div>
                                    <CardTitle className="text-base font-bold text-foreground mt-1 truncate">
                                      {r.report_name}
                                    </CardTitle>
                                  </CardHeader>
                                  <CardContent className="space-y-4">
                                    <div className="grid grid-cols-3 gap-2 p-2.5 rounded-lg bg-muted/40 font-sans tabular-nums-lining text-xs">
                                      <div>
                                        <span className="text-[10px] text-muted-foreground block font-sans">Spend</span>
                                        <span className="font-bold text-foreground">{r.currency || '₹'}{Math.round(m.spend || 0).toLocaleString()}</span>
                                      </div>
                                      <div>
                                        <span className="text-[10px] text-muted-foreground block font-sans">Clicks</span>
                                        <span className="font-bold text-foreground">{(m.clicks || 0).toLocaleString()}</span>
                                      </div>
                                      <div>
                                        <span className="text-[10px] text-muted-foreground block font-sans">{m.leads ? 'Leads' : 'Results'}</span>
                                        <span className="font-bold text-foreground">{(m.leads || m.results || 0).toLocaleString()}</span>
                                      </div>
                                    </div>
                                    <div className="flex items-center gap-2">
                                      <Button
                                        size="sm"
                                        onClick={() => handleViewAdsReport(r.id)}
                                        disabled={loadingAdsReport}
                                        className="text-xs font-semibold gap-1.5 flex-1"
                                      >
                                        {loadingAdsReport ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Eye className="h-3.5 w-3.5" />}
                                        Open Performance Showcase
                                      </Button>
                                      <Button
                                        variant="outline"
                                        size="sm"
                                        onClick={async () => {
                                          try {
                                            await downloadAuthorizedFile(`/api/ads/reports/${r.id}/download`, r.file_name || `${r.report_name}.xlsx`)
                                          } catch (err: any) {
                                            toast({ title: 'Download Failed', description: err?.message || 'Unable to download report.', variant: 'destructive' })
                                          }
                                        }}
                                        className="text-xs h-9 px-3 text-muted-foreground hover:text-foreground"
                                        title="Download Raw File"
                                      >
                                        <Download className="h-3.5 w-3.5" />
                                      </Button>
                                    </div>
                                  </CardContent>
                                </Card>
                              )
                            })}
                          </div>
                        )}
                      </div>
                    ) : (
                      <div className="space-y-6">
                        {projects.length > 1 && (
                          <div className="flex items-center justify-end">
                            <Select value={selectedProjectId || 'all'} onValueChange={(v) => setSelectedProjectId(v === 'all' ? null : v)}>
                              <SelectTrigger className="h-8 w-44 bg-card border-border text-xs text-foreground"><SelectValue placeholder="All Projects" /></SelectTrigger>
                              <SelectContent>
                                <SelectItem value="all">All Projects</SelectItem>
                                {projects.map((p) => <SelectItem key={p.id} value={p.id}>{p.title}</SelectItem>)}
                              </SelectContent>
                            </Select>
                          </div>
                        )}

                        <DataTable
                          data={workspaceReports.filter((rep) => (!selectedProjectId || rep.project_id === selectedProjectId) && rep.visibility === 'Published to Client')}
                          columns={reportsColumns}
                          searchPlaceholder="Search reports by title..."
                          searchKeys={['title', 'report_type']}
                          exportFileName="project_reports"
                        />
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* Workspace: Approvals Tab */}
            {activeTab === 'workspace-approvals' && !selectedDoc && (
              <div className="p-4 sm:p-6 space-y-6">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <h1 className="text-xl font-bold text-foreground">Approvals Queue</h1>
                    <p className="text-xs text-muted-foreground mt-1">Review and sign-off on deliverables, requirements, and milestones.</p>
                  </div>
                  {projects.length > 1 && (
                    <Select value={selectedProjectId || ''} onValueChange={setSelectedProjectId}>
                      <SelectTrigger className="h-8 w-full sm:w-48 bg-card border-border text-xs text-foreground"><SelectValue placeholder="Select Project" /></SelectTrigger>
                      <SelectContent>
                        {projects.map(p => <SelectItem key={p.id} value={p.id}>{p.title}</SelectItem>)}
                      </SelectContent>
                    </Select>
                  )}
                </div>

                {selectedProjectId ? (
                  <div className="space-y-3">
                    {workspaceApprovals.filter(a => a.project_id === selectedProjectId).map((approval: any) => (
                      <Card key={approval.id} className="bg-card border-border">
                        <CardContent className="p-4 flex flex-col sm:flex-row justify-between gap-4">
                          <div className="flex-1">
                            <h4 className="text-sm font-semibold text-foreground">{approval.title}</h4>
                            {approval.description && <p className="text-xs text-muted-foreground mt-1">{approval.description}</p>}
                            <p className="text-[10px] text-muted-foreground mt-2">Requested: {new Date(approval.requested_at).toLocaleDateString()}</p>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            {approval.status === 'Approved' ? (
                              <Badge className="bg-emerald-500/10 text-emerald-400 border border-emerald-500/25">Approved</Badge>
                            ) : approval.status === 'Rejected' ? (
                              <Badge className="bg-red-500/10 text-red-400 border border-red-500/25">Rejected</Badge>
                            ) : (
                              <>
                                <Button
                                  size="sm"
                                  variant="outline"
                                  className="h-8 text-xs border-emerald-500/20 text-emerald-400 hover:bg-emerald-500/10"
                                  onClick={async () => {
                                    await supabase.from('project_approvals').update({ status: 'Approved', approved_at: new Date().toISOString(), approved_by: session?.name || 'Client' }).eq('id', approval.id)
                                    await logWorkspaceActivityClient(selectedProjectId, 'Client Approval Granted', `Client approved: ${approval.title}`)
                                    await notifyAdmin(selectedProjectId, 'Approval Granted by Client', `${session?.name || session?.company || 'Client'} approved "${approval.title}"`)
                                    toast({ title: 'Approval Granted' })
                                    fetchClientData(true)
                                  }}
                                >
                                  Approve
                                </Button>
                                <Button
                                  size="sm"
                                  variant="outline"
                                  className="h-8 text-xs border-red-500/20 text-red-400 hover:bg-red-500/10"
                                  onClick={async () => {
                                    await supabase.from('project_approvals').update({ status: 'Rejected', approved_at: new Date().toISOString(), approved_by: session?.name || 'Client' }).eq('id', approval.id)
                                    await logWorkspaceActivityClient(selectedProjectId, 'Client Approval Declined', `Client declined: ${approval.title}`)
                                    await notifyAdmin(selectedProjectId, 'Approval Declined by Client', `${session?.name || session?.company || 'Client'} declined "${approval.title}"`)
                                    toast({ title: 'Approval Declined' })
                                    fetchClientData(true)
                                  }}
                                >
                                  Decline
                                </Button>
                              </>
                            )}
                          </div>
                        </CardContent>
                      </Card>
                    ))}
                    {workspaceApprovals.filter(a => a.project_id === selectedProjectId).length === 0 && (
                      <div className="text-center py-8 text-muted-foreground text-xs border border-dashed border-border rounded-xl">No pending approvals.</div>
                    )}
                  </div>
                ) : (
                  <div className="text-center py-8 text-muted-foreground">No active project workspace selected.</div>
                )}
              </div>
            )}

            {/* Workspace: Meetings Tab */}
            {activeTab === 'meetings' && !selectedDoc && (
              <div className="p-4 sm:p-6 space-y-6">
                <div>
                  <h1 className="text-xl font-bold text-foreground">Consultations & Meetings</h1>
                  <p className="text-xs text-muted-foreground mt-1">Review upcoming bookings, review recordings, or check details of completed milestones meetings.</p>
                </div>

                <Card className="bg-card border-border/80">
                  <CardContent className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div>
                      <p className="text-xs font-semibold text-primary uppercase tracking-wider">Book a Meeting</p>
                      <p className="text-xs text-muted-foreground mt-1 max-w-xl">
                        Schedule a call with the Netgain team through Cal.com. Any booking will sync back into both the client portal and the admin meetings board.
                      </p>
                    </div>
                    {((companySettings?.company?.calBookingUrl || process.env.NEXT_PUBLIC_CAL_BOOKING_URL || '').trim()) ? (
                      <a
                        href={buildCalBookingUrl(
                          companySettings?.company?.calBookingUrl || process.env.NEXT_PUBLIC_CAL_BOOKING_URL || '',
                          session
                        )}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="shrink-0"
                      >
                        <Button size="sm" className="h-9 font-semibold px-4 gap-1.5">
                          Book via Cal.com <ExternalLink className="h-3.5 w-3.5" />
                        </Button>
                      </a>
                    ) : (
                      <Badge className="bg-slate-500/10 text-muted-foreground border border-slate-500/20 px-3 py-1.5">
                        Cal.com booking link not configured
                      </Badge>
                    )}
                  </CardContent>
                </Card>

                <div className="grid grid-cols-1 gap-4">
                  {workspaceMeetings.map((meet: any) => {
                    const dateStr = formatMeetingDate(meet.meeting_date)
                    const timeStr = formatMeetingTime(meet.meeting_time)
                    const agendaNotes = extractMeetingNotes(meet.notes)
                    const isUpcoming = meet.status === 'upcoming'
                    return (
                      <Card key={meet.id} className="bg-card border-border/80 p-5 text-xs text-foreground/90 relative overflow-hidden">
                        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3">
                          <div className="space-y-1">
                            <div className="flex items-center gap-2">
                              <span className="text-sm font-bold text-foreground">{meet.event_type || 'Consultation Meeting'}</span>
                              <span className={`text-[9px] font-bold px-2 py-0.5 rounded-full uppercase ${isUpcoming ? 'text-primary bg-primary/10' : 'text-muted-foreground bg-slate-500/10'}`}>{meet.status}</span>
                            </div>
                            <p className="text-muted-foreground font-medium">{dateStr}{timeStr ? ` at ${timeStr}` : ''} · {meet.meeting_duration || 30} mins</p>
                            <p className="text-[10px] text-muted-foreground">Timezone: {meet.timezone || ERP_TIMEZONE}</p>
                            {agendaNotes && <p className="text-muted-foreground mt-1.5 font-sans"><span className="font-semibold text-foreground/80">Agenda Notes:</span> {agendaNotes}</p>}
                          </div>

                          {isUpcoming && meet.meet_link && (
                            <a href={meet.meet_link} target="_blank" rel="noopener noreferrer" className="shrink-0">
                              <Button size="sm" className="h-8 font-semibold px-4 gap-1.5">Join Call <ExternalLink className="h-3.5 w-3.5" /></Button>
                            </a>
                          )}
                        </div>
                      </Card>
                    )
                  })}
                  {workspaceMeetings.length === 0 && (
                    <div className="text-center py-12 border border-dashed border-border bg-card/10 rounded-2xl">
                      <Calendar className="h-8 w-8 mx-auto text-muted-foreground mb-2" />
                      <p className="text-sm font-semibold text-muted-foreground">No scheduled meetings</p>
                      <p className="text-xs text-muted-foreground mt-1">Need to schedule a sync? Contact your Netgain account executive to schedule a call.</p>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Notifications View */}
            {activeTab === 'notifications' && !selectedDoc && (
              <div className="p-4 sm:p-6 space-y-6 max-w-3xl">
                <div className="flex items-center justify-between gap-4">
                  <div>
                    <h1 className="text-xl font-bold text-foreground">Client Notifications</h1>
                    <p className="text-xs text-muted-foreground mt-1">Receive live system logs, publication schedules, and signature confirmations.</p>
                  </div>
                  {notifications.some(n => !n.is_read) && (
                    <Button variant="outline" size="sm" onClick={markAllClientNotificationsRead} className="text-xs h-8 shrink-0">
                      Mark all read
                    </Button>
                  )}
                </div>

                <Card className="bg-card border-border/80">
                  <CardContent className="p-0 divide-y divide-border">
                    {notifications.map(notif => (
                      <div
                        key={notif.id}
                        onClick={() => { if (!notif.is_read) markClientNotificationRead(notif.id) }}
                        className={`p-4 flex gap-4 items-start hover:bg-accent/20 transition-colors cursor-pointer ${!notif.is_read ? 'bg-primary/5' : ''}`}
                      >
                        <div className={`p-2 rounded-lg mt-0.5 shrink-0 border ${notif.is_read ? 'bg-muted/50 border-border text-muted-foreground' : 'bg-primary/10 border-primary/20 text-primary dark:text-orchid'}`}>
                          <Bell className="h-4 w-4" />
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center justify-between gap-2">
                            <p className={`text-xs font-semibold ${notif.is_read ? 'text-foreground/90' : 'text-foreground'}`}>{notif.title}</p>
                            {!notif.is_read && <span className="h-2 w-2 rounded-full bg-primary shrink-0" />}
                          </div>
                          <p className="text-xs text-muted-foreground mt-1 leading-relaxed whitespace-pre-line">{notif.message}</p>
                          <p className="text-[10px] text-muted-foreground mt-2 font-sans tabular-nums-lining">{formatDate(notif.created_at)}</p>
                        </div>
                      </div>
                    ))}
                    {notifications.length === 0 && (
                      <div className="p-12 text-center text-muted-foreground text-xs">
                        No notifications received.
                      </div>
                    )}
                  </CardContent>
                </Card>
              </div>
            )}

            {/* Support View */}
            {activeTab === 'support' && !selectedDoc && (
              <div className="p-4 sm:p-6 space-y-6 sm:space-y-8 max-w-5xl">
                {/* Header */}
                <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
                  <div>
                    <h1 className="text-xl font-bold text-foreground">Support Center</h1>
                    <p className="text-xs text-muted-foreground mt-1">Raise bug reports, request design revisions, or check status of existing requests.</p>
                  </div>
                  <Button
                    variant="gold"
                    size="sm"
                    onClick={() => {
                      setNewTicketType('general');
                      setIsSubmitModalOpen(true);
                    }}
                    className="font-bold text-xs gap-1.5 w-full sm:w-auto"
                  >
                    <HelpCircle className="h-4 w-4" /> Raise General Ticket
                  </Button>
                </div>

                {/* Guided Help Request Cards */}
                <div className="space-y-3">
                  <h2 className="text-xs font-bold text-primary uppercase tracking-wider">Quick Request Categories</h2>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                    {[
                      { type: 'bug', label: 'Report Bug', emoji: '🐞', color: 'border-red-500/20 hover:border-red-500/50 bg-red-500/5' },
                      { type: 'design', label: 'Design Revision', emoji: '🎨', color: 'border-purple-500/20 hover:border-purple-500/50 bg-purple-500/5' },
                      { type: 'dev_issue', label: 'Development Issue', emoji: '💻', color: 'border-blue-500/20 hover:border-blue-500/50 bg-blue-500/5' },
                      { type: 'feature_req', label: 'Feature Request', emoji: '⚡', color: 'border-amber-500/20 hover:border-amber-500/50 bg-amber-500/5' },
                      { type: 'change_req', label: 'Change Request', emoji: '🔄', color: 'border-emerald-500/20 hover:border-emerald-500/50 bg-emerald-500/5' },
                      { type: 'billing', label: 'Billing Support', emoji: '💰', color: 'border-primary/20 hover:border-primary/40 bg-primary/5' },
                      { type: 'document', label: 'Document Support', emoji: '📄', color: 'border-sky-500/20 hover:border-sky-500/50 bg-sky-500/5' },
                      { type: 'meeting', label: 'Meeting Request', emoji: '📅', color: 'border-indigo-500/20 hover:border-indigo-500/50 bg-indigo-500/5' },
                      { type: 'general', label: 'General Question', emoji: '❓', color: 'border-slate-500/20 hover:border-slate-500/50 bg-slate-500/5' }
                    ].map(card => (
                      <Card
                        key={card.type}
                        onClick={() => {
                          setNewTicketType(card.type);
                          if (projects.length > 0) setNewTicketProjectId(projects[0].id);
                          setIsSubmitModalOpen(true);
                        }}
                        className={cn(
                          'border p-4 flex flex-col justify-between items-start gap-4 cursor-pointer hover:-translate-y-0.5 transition-all duration-200 select-none group',
                          card.color
                        )}
                      >
                        <div className="text-2xl">{card.emoji}</div>
                        <div className="w-full">
                          <div className="flex items-center justify-between">
                            <span className="font-semibold text-xs text-foreground group-hover:text-primary dark:group-hover:text-orchid transition-colors">{card.label}</span>
                            <ChevronRight className="h-3.5 w-3.5 text-muted-foreground/60 group-hover:translate-x-0.5 transition-transform" />
                          </div>
                        </div>
                      </Card>
                    ))}
                  </div>
                </div>

                {/* Filter Tabs */}
                <div className="space-y-4">
                  <div className="flex overflow-x-auto no-scrollbar border-b border-border/60">
                    {[
                      { key: 'open', label: 'Open Requests' },
                      { key: 'waiting_for_team', label: 'Waiting for Netgain' },
                      { key: 'waiting_for_client', label: 'Waiting for You' },
                      { key: 'resolved', label: 'Resolved & Closed' }
                    ].map(tab => (
                      <Button
                        key={tab.key}
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => setActiveTicketTab(tab.key)}
                        className={cn(
                          'h-auto px-3 sm:px-4 py-2.5 text-xs font-semibold rounded-none border-b-2 transition-all -mb-px whitespace-nowrap shrink-0',
                          activeTicketTab === tab.key
                            ? 'border-gold text-primary font-bold hover:bg-transparent'
                            : 'border-transparent text-muted-foreground hover:text-foreground'
                        )}
                      >
                        {tab.label}
                      </Button>
                    ))}
                  </div>

                  {/* Tickets List */}
                  <div className="space-y-3">
                    {(() => {
                      const filtered = clientSupportTickets.filter(ticket => {
                        const status = (ticket.status || 'open').toLowerCase();
                        if (activeTicketTab === 'open') {
                          return ['open', 'assigned', 'in_progress', 'testing'].includes(status);
                        }
                        if (activeTicketTab === 'waiting_for_team') {
                          return status === 'waiting_for_team';
                        }
                        if (activeTicketTab === 'waiting_for_client') {
                          return status === 'waiting_for_client';
                        }
                        if (activeTicketTab === 'resolved') {
                          return ['resolved', 'closed'].includes(status);
                        }
                        return true;
                      });

                      if (filtered.length === 0) {
                        return (
                          <div className="text-center py-12 border border-dashed border-border/80 bg-card rounded-2xl">
                            <Inbox className="h-8 w-8 mx-auto text-muted-foreground/60 mb-2" />
                            <p className="text-sm font-semibold text-muted-foreground">No requests found</p>
                            <p className="text-xs text-muted-foreground mt-1">If you need help, click one of the quick categories above to open a ticket.</p>
                          </div>
                        );
                      }

                      return filtered.map(ticket => {
                        const project = projects.find(p => p.id === ticket.project_id);
                        const managerName = getAssignedManagerName(ticket.assigned_to || '');
                        const lastUpdated = formatDate(ticket.updated_at || ticket.created_at);

                        return (
                          <Card
                            key={ticket.id}
                            onClick={() => setSelectedTicket(ticket)}
                            className={cn(
                              'bg-card border-border/50 hover:border-border/80 transition-all cursor-pointer p-5 relative overflow-hidden select-none hover:shadow-md group',
                              !ticket.is_read && 'border-gold/30 shadow-[0_0_15px_rgba(212,175,55,0.05)]'
                            )}
                          >
                            <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
                              <div className="space-y-1.5 flex-1 min-w-0">
                                <div className="flex items-center gap-2 flex-wrap">
                                  <span className="text-[10px] font-bold uppercase tracking-wider text-primary px-1.5 py-0.5 rounded bg-primary/10 border border-gold/10">
                                    {ticket.request_type || 'general'}
                                  </span>
                                  <h3 className="font-semibold text-sm text-foreground truncate min-w-0">{ticket.title}</h3>
                                  {!ticket.is_read && (
                                    <span className="text-[9px] px-1.5 py-0.5 rounded bg-gold/20 text-gold font-bold animate-pulse">NEW</span>
                                  )}
                                </div>
                                <div className="flex items-center gap-3 text-xs text-muted-foreground flex-wrap">
                                  <span>Project: <strong className="text-foreground/90 font-medium">{project ? project.title : 'General Support'}</strong></span>
                                  <span>•</span>
                                  <span>Assigned Manager: <strong className="text-foreground/90 font-medium">{managerName}</strong></span>
                                  <span>•</span>
                                  <span>Updated {lastUpdated}</span>
                                </div>
                                {ticket.reply && (
                                  <p className="text-xs text-muted-foreground/80 line-clamp-1 italic mt-1 bg-muted/5 p-2 rounded border border-border/20">
                                    Last response: "{ticket.reply}"
                                  </p>
                                )}
                              </div>

                              <div className="flex sm:flex-col items-center sm:items-end gap-2 shrink-0 w-full sm:w-auto justify-between border-t sm:border-t-0 pt-3 sm:pt-0 border-border/30">
                                <Badge className={cn('capitalize text-[10px] px-2.5 py-1 border', {
                                  'text-blue-400 bg-blue-500/10 border-blue-500/20': ticket.status === 'open' || ticket.status === 'assigned',
                                  'text-amber-400 bg-amber-500/10 border-amber-500/20': ticket.status === 'in_progress' || ticket.status === 'waiting_for_team',
                                  'text-purple-400 bg-purple-500/10 border-purple-500/20': ticket.status === 'testing' || ticket.status === 'waiting_for_client',
                                  'text-emerald-400 bg-emerald-500/10 border-emerald-500/20': ticket.status === 'resolved',
                                  'text-muted-foreground bg-slate-500/10 border-slate-500/20': ticket.status === 'closed'
                                })}>
                                  {ticket.status === 'waiting_for_team' ? 'Waiting for Netgain' : ticket.status === 'waiting_for_client' ? 'Waiting for You' : ticket.status || 'open'}
                                </Badge>
                                <Badge variant="outline" className={cn('text-[9px] border px-2 py-0.5', {
                                  'text-slate-400 border-slate-500/20 bg-slate-500/5': ticket.priority === 'low',
                                  'text-blue-400 border-blue-500/20 bg-blue-500/5': ticket.priority === 'medium',
                                  'text-amber-400 border-amber-500/20 bg-amber-500/5': ticket.priority === 'high',
                                  'text-red-400 border-red-500/20 bg-red-500/5': ticket.priority === 'urgent' || ticket.priority === 'critical'
                                })}>
                                  {ticket.priority || 'medium'}
                                </Badge>
                              </div>
                            </div>
                          </Card>
                        );
                      });
                    })()}
                  </div>
                </div>
              </div>
            )}

            {/* Guided Request Submission Modal */}
            <Dialog open={isSubmitModalOpen} onOpenChange={setIsSubmitModalOpen}>
              <DialogContent className="w-[calc(100%-2rem)] sm:max-w-lg max-h-[90dvh] overflow-y-auto bg-card border-border/80 text-foreground text-xs p-0">
                <DialogHeader className="p-4 sm:p-6 border-b border-border/40 bg-muted/10">
                  <DialogTitle className="text-base font-bold text-primary uppercase tracking-wider flex items-center gap-2">
                    Create Support Request
                  </DialogTitle>
                  <DialogDescription className="text-xs text-muted-foreground">
                    Raise a guided support request. Pre-selected category: <strong className="text-primary capitalize">{newTicketType}</strong>
                  </DialogDescription>
                </DialogHeader>

                <form onSubmit={handleClientSubmitTicket} className="p-4 sm:p-6 space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="space-y-1">
                      <Label>Request Category</Label>
                      <Select value={newTicketType} onValueChange={setNewTicketType}>
                        <SelectTrigger className="h-9 text-xs"><SelectValue /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="bug">🐞 Report Bug</SelectItem>
                          <SelectItem value="design">🎨 Design Revision</SelectItem>
                          <SelectItem value="dev_issue">💻 Development Issue</SelectItem>
                          <SelectItem value="feature_req">⚡ Feature Request</SelectItem>
                          <SelectItem value="change_req">🔄 Change Request</SelectItem>
                          <SelectItem value="billing">💰 Billing Support</SelectItem>
                          <SelectItem value="document">📄 Document Support</SelectItem>
                          <SelectItem value="meeting">📅 Meeting Request</SelectItem>
                          <SelectItem value="general">❓ General Question</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>

                    <div className="space-y-1">
                      <Label>Priority Level</Label>
                      <Select value={newTicketPriority} onValueChange={setNewTicketPriority}>
                        <SelectTrigger className="h-9 text-xs"><SelectValue /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="low">Low Priority</SelectItem>
                          <SelectItem value="medium">Medium Priority</SelectItem>
                          <SelectItem value="high">High Priority</SelectItem>
                          <SelectItem value="urgent">Urgent Priority</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                  </div>

                  <div className="space-y-1">
                    <Label>Related Project Workspace</Label>
                    <Select value={newTicketProjectId} onValueChange={setNewTicketProjectId}>
                      <SelectTrigger className="h-9 text-xs"><SelectValue placeholder="Select project" /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="none">General / No Specific Project</SelectItem>
                        {projects.map(p => (
                          <SelectItem key={p.id} value={p.id}>{p.title}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-1">
                    <Label htmlFor="t-subj">Subject</Label>
                    <Input
                      id="t-subj"
                      placeholder="Summarize your request in one sentence..."
                      value={newTicketSubject}
                      onChange={e => setNewTicketSubject(e.target.value)}
                      className="h-9 bg-muted/10 border-border focus-visible:ring-gold"
                      required
                    />
                  </div>

                  <div className="space-y-1">
                    <Label htmlFor="t-desc">Detailed Description</Label>
                    <Textarea
                      id="t-desc"
                      placeholder="Provide logs, screenshots, references, or instructions so our team can resolve it..."
                      value={newTicketDescription}
                      onChange={e => setNewTicketDescription(e.target.value)}
                      className="bg-muted/10 border-border focus-visible:ring-gold min-h-[120px] resize-y"
                      required
                    />
                  </div>

                  {/* Attachments Section */}
                  <div className="space-y-1">
                    <Label>Attachments</Label>
                    <div className="border border-dashed border-border p-4 rounded-xl bg-muted/5 hover:bg-muted/10 transition-colors relative flex flex-col items-center justify-center text-center cursor-pointer">
                      <Input
                        type="file"
                        multiple
                        onChange={e => {
                          if (e.target.files) {
                            setNewTicketFiles(Array.from(e.target.files));
                          }
                        }}
                        className="absolute inset-0 opacity-0 cursor-pointer w-full h-full"
                      />
                      <Cloud className="h-6 w-6 text-muted-foreground mb-1.5" />
                      <p className="font-semibold text-muted-foreground">Select files to upload</p>
                      <p className="text-[10px] text-muted-foreground/60 mt-0.5">Upload screenshots, logs, or references (max 20MB)</p>
                    </div>
                    {newTicketFiles.length > 0 && (
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {newTicketFiles.map((f, i) => (
                          <Badge key={i} variant="outline" className="text-[10px] pl-2 pr-1 py-0.5 flex items-center gap-1.5">
                            <span className="truncate max-w-[120px]">{f.name}</span>
                            <Button type="button" variant="ghost" size="icon" aria-label={`Remove ${f.name}`} onClick={() => setNewTicketFiles(prev => prev.filter((_, idx) => idx !== i))} className="h-4 w-4 p-0 hover:bg-transparent hover:text-destructive font-bold">×</Button>
                          </Badge>
                        ))}
                      </div>
                    )}
                  </div>

                  <DialogFooter className="pt-4 border-t border-border/40 gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => setIsSubmitModalOpen(false)}
                      className="h-9 text-xs"
                    >
                      Cancel
                    </Button>
                    <Button
                      type="submit"
                      variant="gold"
                      disabled={submittingAction}
                      className="h-9 text-xs font-bold"
                    >
                      {submittingAction ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Submit Request'}
                    </Button>
                  </DialogFooter>
                </form>
              </DialogContent>
            </Dialog>

            {/* Conversational Ticket Thread Modal */}
            <Dialog open={!!selectedTicket} onOpenChange={(open) => { if (!open) setSelectedTicket(null); }}>
              <DialogContent className="w-[calc(100%-1.5rem)] sm:max-w-2xl bg-card border-border/80 text-foreground text-xs p-0 overflow-hidden flex flex-col h-[88dvh]">
                <DialogHeader className="p-4 sm:p-5 border-b border-border/40 bg-muted/10 flex flex-col sm:flex-row sm:items-center justify-between gap-2 shrink-0 pr-10">
                  <div className="space-y-1.5 flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <Badge className="bg-primary/10 text-primary border border-gold/10 text-[9px] uppercase tracking-wider font-bold">
                        {selectedTicket?.request_type || 'general'}
                      </Badge>
                      <DialogTitle className="text-sm font-bold text-foreground truncate min-w-0">
                        {selectedTicket?.title}
                      </DialogTitle>
                    </div>
                    <p className="text-xs text-muted-foreground flex items-center gap-2 sm:gap-3 flex-wrap">
                      <span>Manager: <strong className="text-foreground/80">{getAssignedManagerName(selectedTicket?.assigned_to)}</strong></span>
                      <span>•</span>
                      <span>Project: <strong className="text-foreground/80">{projects.find(p => p.id === selectedTicket?.project_id)?.title || 'General'}</strong></span>
                    </p>
                  </div>

                  <div className="flex items-center gap-2 shrink-0 self-start pt-1">
                    <Badge className={cn('capitalize text-[9px] border', {
                      'text-blue-400 bg-blue-500/10 border-blue-500/20': selectedTicket?.status === 'open' || selectedTicket?.status === 'assigned',
                      'text-amber-400 bg-amber-500/10 border-amber-500/20': selectedTicket?.status === 'in_progress' || selectedTicket?.status === 'waiting_for_team',
                      'text-purple-400 bg-purple-500/10 border-purple-500/20': selectedTicket?.status === 'testing' || selectedTicket?.status === 'waiting_for_client',
                      'text-emerald-400 bg-emerald-500/10 border-emerald-500/20': selectedTicket?.status === 'resolved',
                      'text-muted-foreground bg-slate-500/10 border-slate-500/20': selectedTicket?.status === 'closed'
                    })}>
                      {selectedTicket?.status === 'waiting_for_team' ? 'Waiting for Netgain' : selectedTicket?.status === 'waiting_for_client' ? 'Waiting for You' : selectedTicket?.status}
                    </Badge>
                    {selectedTicket?.status !== 'closed' && selectedTicket?.status !== 'resolved' && (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={handleClientCloseTicket}
                        className="h-7 text-[10px] border-red-500/20 text-red-400 hover:bg-red-500/10"
                      >
                        Close Request
                      </Button>
                    )}
                  </div>
                </DialogHeader>

                {/* Conversation Area */}
                <div className="flex-1 overflow-y-auto p-5 space-y-4 bg-muted/5 min-h-0">
                  {/* Primary Ticket message */}
                  <div className="flex items-start gap-3">
                    <Avatar className="h-8 w-8 border border-border shrink-0">
                      <AvatarFallback className="bg-primary/20 text-primary font-bold text-xs">CL</AvatarFallback>
                    </Avatar>
                    <div className="space-y-1 max-w-[80%]">
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-foreground">{session?.name || 'You'}</span>
                        <span className="text-[10px] text-muted-foreground/60">{selectedTicket && formatDate(selectedTicket.created_at)}</span>
                      </div>
                      <div className="p-3 bg-primary/10 border border-gold/10 text-foreground text-xs rounded-xl rounded-tl-none whitespace-pre-wrap leading-relaxed">
                        {selectedTicket?.message}
                      </div>
                      {/* Primary attachments */}
                      {selectedTicket?.attachments && selectedTicket.attachments.length > 0 && (
                        <div className="flex flex-wrap gap-1.5 mt-2">
                          {selectedTicket.attachments.map((att: any, idx: number) => (
                            <a key={idx} href={att.url} target="_blank" rel="noopener noreferrer" className="flex items-center gap-1.5 px-2.5 py-1.5 border border-border/80 bg-card rounded-lg hover:border-gold/30 hover:bg-muted/10 transition-colors text-[10px]">
                              <FileText className="h-3.5 w-3.5 text-primary" />
                              <span className="truncate max-w-[120px] font-medium text-foreground">{att.name}</span>
                              <Download className="h-3 w-3 text-muted-foreground" />
                            </a>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Chat Thread messages */}
                  {loadingMessages ? (
                    <div className="flex items-center justify-center py-8">
                      <Loader2 className="h-6 w-6 animate-spin text-primary" />
                    </div>
                  ) : (
                    chatMessages.map(msg => {
                      const isMe = msg.sender_role === 'client';
                      return (
                        <div key={msg.id} className={cn('flex items-start gap-3', isMe ? 'justify-end' : '')}>
                          {!isMe && (
                            <Avatar className="h-8 w-8 border border-border shrink-0">
                              <AvatarFallback className="bg-orchid-soft text-primary dark:text-orchid font-bold text-xs">NG</AvatarFallback>
                            </Avatar>
                          )}
                          <div className={cn('space-y-1 max-w-[80%]', isMe ? 'text-right' : '')}>
                            <div className="flex items-center gap-2 flex-row-reverse justify-end">
                              <span className="font-semibold text-foreground">{isMe ? 'You' : msg.sender_name}</span>
                              <span className="text-[10px] text-muted-foreground/60">{formatDate(msg.created_at)}</span>
                            </div>
                            <div className={cn(
                              'p-3 text-left text-xs rounded-xl whitespace-pre-wrap leading-relaxed',
                              isMe
                                ? 'bg-primary/15 border border-primary/25 text-foreground rounded-tr-none'
                                : 'bg-muted/30 border border-border text-foreground rounded-tl-none'
                            )}>
                              {msg.message}
                            </div>
                            {/* Message attachments */}
                            {msg.attachments && msg.attachments.length > 0 && (
                              <div className={cn('flex flex-wrap gap-1.5 mt-2', isMe ? 'justify-end' : '')}>
                                {msg.attachments.map((att: any, idx: number) => (
                                  <a key={idx} href={att.url} target="_blank" rel="noopener noreferrer" className="flex items-center gap-1.5 px-2.5 py-1.5 border border-border/80 bg-card rounded-lg hover:border-primary/30 hover:bg-muted/20 transition-colors text-[10px]">
                                    <FileText className="h-3.5 w-3.5 text-primary dark:text-orchid" />
                                    <span className="truncate max-w-[120px] font-medium text-foreground">{att.name}</span>
                                    <Download className="h-3 w-3 text-muted-foreground" />
                                  </a>
                                ))}
                              </div>
                            )}
                          </div>
                          {isMe && (
                            <Avatar className="h-8 w-8 border border-border shrink-0">
                              <AvatarFallback className="bg-primary/20 text-primary dark:text-orchid font-bold text-xs">CL</AvatarFallback>
                            </Avatar>
                          )}
                        </div>
                      );
                    })
                  )}

                  {/* Status & Actions timeline */}
                  {selectedTicket?.timeline && selectedTicket.timeline.length > 0 && (
                    <div className="pt-4 border-t border-border/30 space-y-2">
                      <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                        <History className="h-3.5 w-3.5" /> Ticket Timeline Log
                      </p>
                      <div className="space-y-1.5 pl-2 border-l border-border/50">
                        {selectedTicket.timeline.map((evt: any, idx: number) => (
                          <div key={idx} className="text-[11px] text-muted-foreground flex justify-between gap-4">
                            <span>• <strong className="text-foreground/80 font-medium">{evt.event}</strong> ({evt.notes || '—'})</span>
                            <span className="font-sans tabular-nums-lining text-[10px] text-muted-foreground/70 shrink-0">{new Date(evt.date).toLocaleString('en-IN', { hour: '2-digit', minute: '2-digit', day: 'numeric', month: 'short' })}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                {/* Chat Input Area */}
                {selectedTicket?.status !== 'closed' && selectedTicket?.status !== 'resolved' ? (
                  <form onSubmit={handleClientSendReply} className="p-4 border-t border-border/40 bg-card shrink-0 space-y-3">
                    <div className="flex gap-2">
                      <Textarea
                        placeholder="Type your response here..."
                        value={chatInput}
                        onChange={e => setChatInput(e.target.value)}
                        className="flex-1 min-h-[44px] max-h-[120px] bg-muted/10 border-border text-foreground text-xs"
                      />
                      <Button
                        type="submit"
                        variant="default"
                        disabled={sendingMessage || (!chatInput.trim() && chatFiles.length === 0)}
                        className="h-11 px-4 font-semibold text-xs gap-1.5 shrink-0"
                      >
                        {sendingMessage ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
                        Reply
                      </Button>
                    </div>

                    {/* File attachment upload trigger */}
                    <div className="flex items-center gap-3">
                      <div className="relative">
                        <Button type="button" variant="outline" size="sm" className="h-7 text-[10px] gap-1 px-2.5">
                          <Cloud className="h-3.5 w-3.5" /> Attach Files
                        </Button>
                        <Input
                          type="file"
                          multiple
                          onChange={e => {
                            if (e.target.files) {
                              setChatFiles(prev => [...prev, ...Array.from(e.target.files!)]);
                            }
                          }}
                          className="absolute inset-0 opacity-0 cursor-pointer w-full h-full"
                        />
                      </div>
                      {chatFiles.length > 0 && (
                        <div className="flex flex-wrap gap-1">
                          {chatFiles.map((f, i) => (
                            <Badge key={i} variant="outline" className="text-[9px] pl-2 pr-1 py-0 flex items-center gap-1">
                              <span className="truncate max-w-[80px]">{f.name}</span>
                              <Button type="button" variant="ghost" size="icon" aria-label={`Remove ${f.name}`} onClick={() => setChatFiles(prev => prev.filter((_, idx) => idx !== i))} className="h-3.5 w-3.5 p-0 hover:bg-transparent hover:text-destructive font-bold">×</Button>
                            </Badge>
                          ))}
                        </div>
                      )}
                    </div>
                  </form>
                ) : (
                  <div className="p-4 border-t border-border/40 bg-muted/5 text-center text-xs text-muted-foreground shrink-0 font-medium">
                    This support request has been {selectedTicket?.status} and is closed for further replies.
                  </div>
                )}
              </DialogContent>
            </Dialog>

            {/* Profile View */}
            {activeTab === 'profile' && !selectedDoc && (
              <div className="p-4 sm:p-6 space-y-6 max-w-3xl">
                <div>
                  <h1 className="text-xl font-bold text-foreground">Company Profile</h1>
                  <p className="text-xs text-muted-foreground mt-1">Review your business profiles, and authorized client contact configurations.</p>
                </div>

                <Card className="bg-card border-border/80 text-xs">
                  <CardHeader className="border-b border-border/40"><CardTitle className="text-sm font-bold text-primary uppercase tracking-wider">Netgain Business Profile</CardTitle></CardHeader>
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
                                    <div
                                      className="bg-primary dark:bg-orchid h-full rounded-full transition-all duration-500"
                                      style={{ width: `${Math.min(100, (googleConn.storageUsed / googleConn.storageTotal) * 100)}%` }}
                                    />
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
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={handleRefreshGoogle}
                              disabled={actioningConn}
                              className="gap-1.5 text-xs w-full justify-center"
                            >
                              <RefreshCw className={`h-3.5 w-3.5 ${actioningConn ? 'animate-spin' : ''}`} />
                              Refresh Connection
                            </Button>
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={handleConnectGoogle}
                              disabled={actioningConn}
                              className="gap-1.5 text-xs w-full justify-center text-primary dark:text-orchid border-primary/25 hover:bg-primary/10"
                            >
                              <RefreshCw className="h-3.5 w-3.5" />
                              Reconnect Account
                            </Button>
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={handleDisconnectGoogle}
                              disabled={actioningConn}
                              className="gap-1.5 text-xs w-full justify-center text-red-700 dark:text-red-400 border-red-500/25 hover:bg-red-500/10"
                            >
                              <Unlink className="h-3.5 w-3.5" />
                              Disconnect Account
                            </Button>
                          </>
                        ) : (
                          <Button
                            variant="default"
                            size="sm"
                            onClick={handleConnectGoogle}
                            disabled={actioningConn}
                            className="gap-1.5 text-xs w-full justify-center font-semibold"
                          >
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

            {/* Detailed Document Viewer tab/layout */}
            {selectedDoc && (() => {
              const currentDoc = docs.find(d => d.id === selectedDoc.id && d.type === selectedDoc.type) || selectedDoc
              return (
                <div className="p-4 sm:p-6 space-y-5 sm:space-y-6 max-w-6xl">
                  {/* Viewer Header */}
                  <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 sm:gap-4 pb-4 border-b border-border">
                    <div className="flex items-start sm:items-center gap-3 min-w-0">
                      <Button onClick={() => setSelectedDoc(null)} variant="outline" size="sm" className="h-8 border-border bg-transparent text-foreground/90 gap-1.5 shrink-0">
                        <ArrowLeft className="h-3.5 w-3.5" /> Back
                      </Button>
                      <div className="min-w-0">
                        <h1 className="text-base sm:text-lg font-bold text-foreground flex items-center gap-2 flex-wrap">
                          <span className="break-words">{currentDoc.title}</span>
                          <Badge className="bg-primary/10 text-primary dark:text-orchid border border-primary/20 font-sans tabular-nums-lining text-[10px]">V{currentDoc.published_version}</Badge>
                        </h1>
                        <p className="text-[11px] text-muted-foreground font-sans mt-0.5">Issued: {formatDate(currentDoc.date)} · Ref: <span className="font-sans tabular-nums-lining font-medium">{currentDoc.docId}</span></p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
                      <Button onClick={() => handleDownloadPdf(currentDoc)} variant="outline" size="sm" className="h-8 text-xs border-border bg-transparent text-foreground/90 gap-1.5 flex-1 sm:flex-initial">
                        <Download className="h-3.5 w-3.5" /> Download
                      </Button>
                      <Button onClick={printDocument} variant="outline" size="sm" className="h-8 text-xs border-border bg-transparent text-foreground/90 gap-1.5 flex-1 sm:flex-initial">
                        <Printer className="h-3.5 w-3.5" /> Print
                      </Button>
                    </div>
                  </div>

                  {/* Mobile helper banner */}
                  <div className="lg:hidden bg-primary/10 border border-primary/20 rounded-xl p-3 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-foreground/90">
                    <span className="flex items-center gap-1.5 font-medium">
                      <AlertTriangle className="h-4 w-4 text-primary shrink-0" />
                      Mobile View: If you can only see the first page, open the full document in a new tab.
                    </span>
                    <Button
                      onClick={() => {
                        const vKey = `${currentDoc.status || ''}-${currentDoc.signed_at ? new Date(currentDoc.signed_at).getTime() : 0}-${pdfRevision}`
                        window.open(currentDoc.token ? `/api/document-pdf?token=${currentDoc.token}&v=${vKey}` : `/api/document-pdf?id=${currentDoc.id}&type=${currentDoc.type}&v=${vKey}`, '_blank')
                      }}
                      size="sm"
                      className="h-8 text-xs font-semibold shrink-0"
                    >
                      Open Full Document
                    </Button>
                  </div>

                  {/* Document body preview with iframe */}
                  <div className="flex flex-col lg:grid lg:grid-cols-4 gap-6">
                    <div className="lg:col-span-3 bg-muted/30 border border-border rounded-2xl overflow-hidden shadow-lg relative h-[60dvh] sm:h-[68dvh] lg:h-[calc(100dvh-200px)] min-h-[340px]" style={{ colorScheme: 'light' }}>
                      {(() => {
                        const getCacheBuster = (doc: any) => {
                          const times = [
                            doc.signed_at ? new Date(doc.signed_at).getTime() : 0,
                            doc.raw?.paid_at ? new Date(doc.raw.paid_at).getTime() : 0,
                            doc.raw?.published_at ? new Date(doc.raw.published_at).getTime() : 0,
                            doc.raw?.created_at ? new Date(doc.raw.created_at).getTime() : 0,
                            doc.raw?.created ? new Date(doc.raw.created).getTime() : 0,
                            companySettings?.updatedAt ? new Date(companySettings.updatedAt).getTime() : 0
                          ]
                          return `${Math.max(...times)}-${doc.status || 'v'}-${pdfRevision}`
                        }
                        const vParam = getCacheBuster(currentDoc)
                        return (
                          <>
                          {documentLoading && (
                            <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-3 bg-background/95" role="status" aria-live="polite">
                              <Loader2 className="h-8 w-8 animate-spin text-primary" />
                              <p className="text-sm font-semibold text-foreground">Loading document...</p>
                              <p className="text-xs text-muted-foreground">Preparing a secure preview</p>
                            </div>
                          )}
                          {documentError && (
                            <div className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-3 bg-background/95 px-6 text-center">
                              <AlertTriangle className="h-8 w-8 text-destructive" />
                              <p className="text-sm font-semibold text-foreground">Document could not be loaded</p>
                              <p className="text-xs text-muted-foreground max-w-sm">{documentError}</p>
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => {
                                  setDocumentError('')
                                  setDocumentLoading(true)
                                  setDocumentRetryKey(key => key + 1)
                                }}
                              >
                                <RefreshCw className="h-3.5 w-3.5 mr-1.5" /> Retry
                              </Button>
                            </div>
                          )}
                          <iframe
                            key={`${currentDoc.type}-${currentDoc.id}-${vParam}-${documentRetryKey}`}
                            id="doc-viewer-iframe"
                            src={currentDoc.token
                              ? `/api/document-pdf?token=${currentDoc.token}&v=${vParam}#toolbar=0`
                              : `/api/document-pdf?id=${currentDoc.id}&type=${currentDoc.type}&v=${vParam}#toolbar=0`}
                            className="w-full h-full border-0 bg-white"
                            style={{ minHeight: '400px', colorScheme: 'light' }}
                            title={currentDoc.title}
                            scrolling="yes"
                            onLoad={() => {
                              setDocumentLoading(false)
                              setDocumentError('')
                            }}
                            onError={() => {
                              setDocumentLoading(false)
                              setDocumentError('The document service returned an error. Please try again.')
                            }}
                          />
                          </>
                        )
                      })()}
                    </div>

                    {/* Sidebar Action Panel */}
                    <div className="lg:col-span-1 space-y-6">
                      <Card className="bg-card border-border shadow-xl">
                        <CardContent className="p-5 space-y-5">

                          {/* Status & Version */}
                          <div className="flex flex-col gap-2 pb-4 border-b border-border">
                            <div className="flex justify-between items-center">
                              <span className="text-xs text-muted-foreground font-medium">Status</span>
                              {getStatusBadgeStyled(currentDoc.status)}
                            </div>
                            <div className="flex justify-between items-center">
                              <span className="text-xs text-muted-foreground font-medium">Version</span>
                              <span className="font-sans tabular-nums-lining font-bold text-foreground/90">V{currentDoc.published_version}</span>
                            </div>
                            <div className="flex justify-between items-center">
                              <span className="text-xs text-muted-foreground font-medium">Published</span>
                              <span className="font-semibold text-foreground/90 text-xs">{formatDate(currentDoc.published_at)}</span>
                            </div>
                          </div>

                          {/* Interactive signing controls if applicable and NOT signed */}
                          {!currentDoc.signed_at &&
                            !['completed', 'signed', 'approved', 'needs revision', 'rejected'].includes(currentDoc.status?.toLowerCase() || '') &&
                            ['Quotation', 'Agreement', 'SOW'].includes(currentDoc.type) && (
                              <div className="space-y-2 pt-2">
                                {currentDoc.type === 'Quotation' ? (
                                  <Button onClick={handleApproveDoc} className="w-full text-xs font-semibold gap-2 h-9" disabled={submittingAction}>
                                    {submittingAction ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <CheckCircle2 className="h-3.5 w-3.5" />}
                                    Approve Quotation
                                  </Button>
                                ) : (
                                  <Button onClick={() => setShowSignModal(true)} className="w-full text-xs font-semibold gap-2 h-9">
                                    <FileSignature className="h-3.5 w-3.5" />
                                    Accept & Sign
                                  </Button>
                                )}

                                <Button onClick={() => setShowRevisionModal(true)} variant="outline" className="w-full text-xs border-border bg-transparent text-foreground/90 hover:bg-accent h-9">
                                  Request Changes
                                </Button>
                                <Button onClick={handleDeclineDoc} variant="outline" className="w-full text-xs border-rose-500/20 text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 bg-transparent h-9">
                                  Decline / Reject
                                </Button>
                              </div>
                            )}

                          {/* Needs revision state */}
                          {currentDoc.status?.toLowerCase() === 'needs revision' && (
                            <div className="bg-amber-500/10 border border-amber-500/20 rounded-xl p-4 text-center space-y-2 mt-2">
                              <AlertTriangle className="h-7 w-7 text-amber-600 dark:text-amber-400 mx-auto" />
                              <p className="text-xs font-bold text-amber-600 dark:text-amber-400">Revision Requested</p>
                              <p className="text-[10px] text-muted-foreground leading-normal">
                                Your change request has been sent to the Netgain team. We will update this document shortly.
                              </p>
                            </div>
                          )}

                          {/* Approved & Signed state message */}
                          {(currentDoc.signed_at ||
                            ['completed', 'signed', 'approved'].includes(currentDoc.status?.toLowerCase() || '')) && (
                              <div className="bg-emerald-500/10 border border-emerald-500/20 rounded-xl p-4 text-center space-y-2 mt-2">
                                <CheckCircle2 className="h-7 w-7 text-emerald-600 dark:text-emerald-400 mx-auto" />
                                <p className="text-xs font-bold text-emerald-600 dark:text-emerald-400">✅ Approved & Signed</p>
                                <p className="text-[10px] text-muted-foreground leading-normal">
                                  This document has been digitally signed and is legally binding.
                                </p>
                                {currentDoc.signed_at && (
                                  <p className="text-[9px] text-muted-foreground">Signed on {formatDate(currentDoc.signed_at)}</p>
                                )}
                              </div>
                            )}

                          {/* Invoices specific pay action if unpaid */}
                          {currentDoc.type === 'Invoice' && currentDoc.status !== 'paid' && (
                            <div className="pt-2">
                              {companySettings?.payment?.razorpayEnabled ? (
                                <Button onClick={() => handleRazorpayPayment(currentDoc)} variant="default" className="w-full text-xs font-semibold gap-2 h-9">
                                  Pay with Razorpay
                                </Button>
                              ) : (
                                <Button variant="outline" className="w-full text-xs font-semibold gap-2 h-9" disabled>
                                  Online Payment Disabled
                                </Button>
                              )}
                            </div>
                          )}
                        </CardContent>
                      </Card>

                      {/* History Log */}
                      <Card className="bg-card border-border text-foreground">
                        <CardHeader className="pb-3 border-b border-border/50">
                          <CardTitle className="text-xs font-bold text-primary uppercase tracking-wider">Document Timeline</CardTitle>
                        </CardHeader>
                        <CardContent className="p-4 space-y-4 max-h-[220px] overflow-y-auto">
                          {(() => {
                            const timeline = buildDocumentTimeline(currentDoc)
                            return timeline.length > 0
                              ? timeline.map((h, i) => (
                                <div key={i} className="flex gap-2.5 text-[11px]">
                                  <div className="w-1.5 h-1.5 rounded-full bg-primary/50 mt-1.5 shrink-0" />
                                  <div>
                                    <p className="text-foreground/90 leading-snug">{h.action}</p>
                                    <p className="text-[9px] text-muted-foreground mt-0.5">{formatTimelineTimestamp(h.date)}</p>
                                  </div>
                                </div>
                              ))
                              : <p className="text-[10px] text-muted-foreground">No timeline events are available yet.</p>
                          })()}
                        </CardContent>
                      </Card>
                    </div>

                  </div>
                </div>
              )
            })()}

          </main>

          {/* SIGNATURE MODAL */}
          <Dialog open={showSignModal} onOpenChange={setShowSignModal}>
            <DialogContent className="w-[calc(100%-2rem)] sm:max-w-md max-h-[90dvh] overflow-y-auto bg-card border-border">
              {/* Cursive Google Fonts */}
              <link href="https://fonts.googleapis.com/css2?family=Alex+Brush&family=Dancing+Script&family=Sacramento&display=swap" rel="stylesheet" />

              <DialogHeader>
                <DialogTitle className="flex items-center gap-2 text-primary">
                  <FileSignature className="h-5 w-5 text-primary" />
                  Digitally Sign Document
                </DialogTitle>
                <DialogDescription className="text-xs text-muted-foreground">
                  Sign document {selectedDoc?.docId} for proposed services value.
                </DialogDescription>
              </DialogHeader>

              <div className="space-y-4 py-4 text-xs">
                <div className="space-y-1.5">
                  <Label htmlFor="sign-name" className="text-muted-foreground">Full Signature Name</Label>
                  <Input
                    id="sign-name"
                    placeholder="Type your name to sign"
                    value={signerName}
                    onChange={e => setSignerName(e.target.value)}
                    className="bg-muted/10 border-border text-foreground focus-visible:ring-gold"
                  />
                </div>

                {/* Signature Pad Section */}
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <Label className="text-muted-foreground">Signature Input</Label>
                    <ToggleGroup
                      type="single"
                      value={sigType}
                      onValueChange={(v) => { if (v) setSigType(v as 'draw' | 'type') }}
                      className="flex bg-muted/60 border border-border rounded-lg p-0.5 gap-0.5"
                    >
                      <ToggleGroupItem
                        value="draw"
                        size="sm"
                        className="flex items-center gap-1 h-6 text-[10px] px-2 py-1 rounded-md font-medium text-muted-foreground data-[state=on]:bg-primary data-[state=on]:text-primary-foreground data-[state=on]:font-semibold"
                      >
                        <PenTool className="h-3 w-3" /> Draw
                      </ToggleGroupItem>
                      <ToggleGroupItem
                        value="type"
                        size="sm"
                        className="flex items-center gap-1 h-6 text-[10px] px-2 py-1 rounded-md font-medium text-muted-foreground data-[state=on]:bg-primary data-[state=on]:text-primary-foreground data-[state=on]:font-semibold"
                      >
                        <Type className="h-3 w-3" /> Type
                      </ToggleGroupItem>
                    </ToggleGroup>
                  </div>

                  {sigType === 'draw' ? (
                    /* Canvas draw pad */
                    <div className="space-y-2">
                      <div className="border border-border rounded-lg bg-white overflow-hidden relative group">
                        <canvas
                          ref={canvasRef}
                          width={360}
                          height={140}
                          className="w-full h-[140px] cursor-crosshair block bg-white"
                          onMouseDown={startDrawing}
                          onMouseMove={draw}
                          onMouseUp={stopDrawing}
                          onMouseLeave={stopDrawing}
                          onTouchStart={startDrawing}
                          onTouchMove={draw}
                          onTouchEnd={stopDrawing}
                        />
                        {!drawSaved && drawHistory.length === 0 && (
                          <div className="absolute inset-0 flex items-center justify-center pointer-events-none text-slate-400 text-xs font-sans">
                            Draw signature using Mouse / Touch here
                          </div>
                        )}
                        {drawSaved && (
                          <div className="absolute inset-0 bg-white/90 flex flex-col items-center justify-center text-emerald-700 text-xs font-bold pointer-events-none">
                            <CheckCircle2 className="h-5 w-5 mb-1" /> Signature Locked & Saved
                          </div>
                        )}
                      </div>
                      <div className="flex justify-between items-center">
                        <div className="flex gap-1">
                          <Button
                            type="button"
                            onClick={clearCanvas}
                            variant="outline"
                            className="h-7 px-2 text-[10px] border-border text-muted-foreground hover:text-foreground bg-transparent"
                          >
                            Clear
                          </Button>
                          <Button
                            type="button"
                            onClick={undoCanvas}
                            variant="outline"
                            className="h-7 px-2 text-[10px] border-border text-muted-foreground hover:text-foreground bg-transparent"
                            disabled={drawHistory.length === 0}
                          >
                            Undo
                          </Button>
                        </div>
                        <Button
                          type="button"
                          onClick={saveDrawnSignature}
                          variant="outline"
                          className={`h-7 px-2.5 text-[10px] gap-1 font-bold ${drawSaved ? 'border-emerald-500/25 text-emerald-700 dark:text-emerald-400 bg-emerald-500/10' : 'border-primary/30 text-primary dark:text-orchid hover:bg-primary/10'}`}
                        >
                          {drawSaved ? 'Saved ✔' : 'Save Signature'}
                        </Button>
                      </div>
                    </div>
                  ) : (
                    /* Cursive text input preview */
                    <div className="space-y-3">
                      <div className="grid grid-cols-3 gap-1">
                        {fonts.map(font => (
                          <Button
                            key={font.value}
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => { setSelectedFont(font.value); setTypeSaved(false); }}
                            className={`h-7 py-1 px-1.5 text-[10px] font-medium ${selectedFont === font.value ? 'border-primary bg-primary/10 text-primary dark:text-orchid hover:bg-primary/15' : 'border-border text-muted-foreground hover:text-foreground/90'}`}
                          >
                            {font.name}
                          </Button>
                        ))}
                      </div>
                      <div className="border border-border rounded-lg p-4 bg-white h-20 flex items-center justify-center relative overflow-hidden">
                        <p
                          className="text-2xl text-center text-[#1C1524] px-4 truncate"
                          style={{
                            fontFamily: fonts.find(f => f.value === selectedFont)?.family || 'serif'
                          }}
                        >
                          {signerName || 'Signature Preview'}
                        </p>
                        {typeSaved && (
                          <div className="absolute inset-0 bg-white/90 flex flex-col items-center justify-center text-emerald-700 text-xs font-bold pointer-events-none">
                            <CheckCircle2 className="h-5 w-5 mb-0.5" /> Signature Saved
                          </div>
                        )}
                      </div>
                      <div className="flex justify-end">
                        <Button
                          type="button"
                          onClick={saveTypedSignature}
                          variant="outline"
                          className={`h-7 px-2.5 text-[10px] gap-1 font-bold ${typeSaved ? 'border-emerald-500/25 text-emerald-700 dark:text-emerald-400 bg-emerald-500/10' : 'border-primary/30 text-primary dark:text-orchid hover:bg-primary/10'}`}
                        >
                          {typeSaved ? 'Saved ✔' : 'Save Signature'}
                        </Button>
                      </div>
                    </div>
                  )}
                </div>

                <label className="flex items-start gap-2.5 cursor-pointer leading-normal text-muted-foreground">
                  <Checkbox
                    checked={signingAgreed}
                    onCheckedChange={checked => setSigningAgreed(!!checked)}
                    className="mt-0.5"
                  />
                  <span>I confirm that I am authorized to sign on behalf of {session?.company} and accept the terms of this document.</span>
                </label>
              </div>

              <DialogFooter>
                <Button variant="outline" onClick={() => { setShowSignModal(false); setSignerName(''); setSigningAgreed(false); setDrawHistory([]); setDrawSaved(false); setSavedDrawData(null); setTypeSaved(false); }}>Cancel</Button>
                <Button
                  variant="default"
                  disabled={submittingAction || !signerName.trim() || !signingAgreed || (sigType === 'draw' ? !drawSaved : !typeSaved)}
                  onClick={submitSignature}
                  className="gap-2 font-semibold"
                >
                  {submittingAction && <Loader2 className="h-4 w-4 animate-spin" />}
                  Confirm Signature
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>

          {/* REVISION NOTES MODAL */}
          <Dialog open={showRevisionModal} onOpenChange={setShowRevisionModal}>
            <DialogContent className="max-w-md bg-card border-border">
              <DialogHeader>
                <DialogTitle className="flex items-center gap-2 text-primary">
                  <AlertTriangle className="h-5 w-5 text-primary" />
                  Request Document Revision
                </DialogTitle>
                <DialogDescription className="text-xs text-muted-foreground">
                  Detail the updates or changes required before you sign.
                </DialogDescription>
              </DialogHeader>

              <div className="space-y-3 py-3 text-xs">
                <Label htmlFor="rev-notes" className="text-muted-foreground">Change Request Details</Label>
                <Textarea
                  id="rev-notes"
                  placeholder="e.g. Please update scope milestones to week 4, modify setup fee from ₹15k to ₹12k..."
                  value={revisionNotes}
                  onChange={e => setRevisionNotes(e.target.value)}
                  className="bg-muted/10 border-border text-foreground min-h-[120px] resize-y focus-visible:ring-gold"
                />
              </div>

              <DialogFooter>
                <Button variant="outline" onClick={() => { setShowRevisionModal(false); setRevisionNotes('') }}>Cancel</Button>
                <Button
                  variant="default"
                  disabled={submittingAction || !revisionNotes.trim()}
                  onClick={submitRevisionRequest}
                  className="gap-2"
                >
                  {submittingAction && <Loader2 className="h-4 w-4 animate-spin" />}
                  Submit Request
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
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
