'use client'

import * as React from 'react'
import { motion } from 'framer-motion'
import {
  Plus, Settings, Loader2, Sparkles, LayoutDashboard, BarChart3,
  Activity, DollarSign, TrendingUp, Briefcase, Clock, Users, CheckCircle2, AlertCircle, Calendar
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { useToast } from '@/hooks/use-toast'
import Link from 'next/link'

import { useUser } from '@/components/user-provider'
import { usePermissions } from '@/hooks/use-permissions'
import { supabase, isSupabaseConfigured } from '@/lib/supabase'
import { getCachedData, setCachedData } from '@/lib/data-cache'
import { formatCurrency } from '@/lib/utils'
import {
  TIMEFRAME_OPTIONS,
  isWithinTimeframe,
  buildTimeframeBuckets,
  getFirstValidDate,
  getTimeframeOption,
} from '@/lib/date-range-filter'
import { hydrateProjectBudgetFields, getProjectBudgetForTimeframe } from '@/lib/project-budget'

// Reference & BI Components
import { HeroKpiStrip, HeroKpiItem } from '@/components/ui/hero-kpi-strip'
import { ReferencePageHeader, UnderlineTabs, FilterRibbon } from '@/components/ui/reference-header'
import { StackedBarCard, DonutDistributionCard } from '@/components/ui/reference-charts'
import { BreakdownTableCard } from '@/components/ui/breakdown-table-card'
import { BusinessHealthPanel } from '@/components/ui/business-health'
import { ActivityFeed } from '@/components/ui/activity-feed'
import { DashboardCustomization, WidgetConfig } from '@/components/dashboard/dashboard-customization'
import {
  RevenueChart,
  LeadConversionChart,
  ProjectProgressChart,
  InvoiceStatusChart,
  MeetingAnalyticsChart,
  TaskCompletionChart,
  SupportTicketAnalytics,
  RevenueForecastChart,
  CashFlowChart,
  SalesFunnelChart,
  TopClientsServices,
  ProjectProfitabilityTable,
  EmployeeUtilizationList
} from '@/components/ui/analytics-widgets'
import { FounderIntelligence } from '@/components/ui/founder-intelligence'

const fadeUp = { hidden: { opacity: 0, y: 12 }, show: { opacity: 1, y: 0 } }
const stagger = { show: { transition: { staggerChildren: 0.05 } } }

// Default layouts by role
const ROLE_DEFAULT_LAYOUTS: Record<string, WidgetConfig[]> = {
  Founder: [
    { id: 'founder-intelligence', label: 'Founder Business Intelligence', visible: true },
    { id: 'health', label: 'Executive Health Summary', visible: true },
    { id: 'revenue-forecast', label: 'Revenue Forecast Chart', visible: true },
    { id: 'cash-flow', label: 'Cash Flow Summary Chart', visible: true },
    { id: 'sales-funnel', label: 'Sales Funnel Stage Distribution Chart', visible: true },
    { id: 'top-clients-services', label: 'Top Clients & Services Chart', visible: true },
    { id: 'project-profitability', label: 'Project Profitability Matrix', visible: true },
    { id: 'employee-utilization', label: 'Team Utilization & Capacity', visible: true },
    { id: 'activity-feed', label: 'System Audit Trail', visible: true }
  ],
  Admin: [
    { id: 'health', label: 'Executive Health Summary', visible: true },
    { id: 'invoices-chart', label: 'Invoice Receivables Chart', visible: true },
    { id: 'support-chart', label: 'Support Backlog Chart', visible: true },
    { id: 'employee-utilization', label: 'Team Utilization & Capacity', visible: true },
    { id: 'activity-feed', label: 'System Audit Trail', visible: true }
  ],
  'Project Manager': [
    { id: 'health', label: 'Executive Health Summary', visible: true },
    { id: 'projects-chart', label: 'Project Budget Allocation Chart', visible: true },
    { id: 'project-profitability', label: 'Project Profitability Matrix', visible: true },
    { id: 'employee-utilization', label: 'Team Utilization & Capacity', visible: true },
    { id: 'activity-feed', label: 'System Audit Trail', visible: true }
  ],
  'Sales Executive': [
    { id: 'sales-funnel', label: 'Sales Funnel Stage Distribution Chart', visible: true },
    { id: 'leads-chart', label: 'Lead Stage Distribution Chart', visible: true },
    { id: 'meetings-chart', label: 'Meeting Frequency Chart', visible: true },
    { id: 'top-clients-services', label: 'Top Clients & Services Chart', visible: true },
    { id: 'activity-feed', label: 'System Audit Trail', visible: true }
  ],
  Employee: [
    { id: 'meetings-chart', label: 'Meeting Frequency Chart', visible: true },
    { id: 'tasks-chart', label: 'Task Velocity Chart', visible: true },
    { id: 'employee-utilization', label: 'Team Utilization & Capacity', visible: true },
    { id: 'activity-feed', label: 'System Audit Trail', visible: true }
  ]
}

export default function DashboardPage() {
  const { user, loading: userLoading } = useUser()
  const { hasPermission, permissions } = usePermissions()
  const { toast } = useToast()
  const permissionKey = permissions.join('|')

  const [loading, setLoading] = React.useState(true)
  const [roleOverride, setRoleOverride] = React.useState<string | null>(null)
  const isFounder = user?.role === 'Founder'
  const currentRole = isFounder && roleOverride ? roleOverride : (user?.role || 'Employee')

  // Personalization Config States
  const [isCustomizing, setIsCustomizing] = React.useState(false)
  const [widgetLayout, setWidgetLayout] = React.useState<WidgetConfig[]>([])
  const [activeOverviewTab, setActiveOverviewTab] = React.useState('summary')
  const [compareLastPeriod, setCompareLastPeriod] = React.useState(false)
  const [chartSliceBy, setChartSliceBy] = React.useState<'clients' | 'leads'>('clients')
  const [dateRange, setDateRange] = React.useState('365')

  // Raw tables state (filtered reactively by dateRange via useMemo)
  const [rawData, setRawData] = React.useState<{
    clients: any[]
    invoices: any[]
    projects: any[]
    quotations: any[]
    sows: any[]
    agreements: any[]
    meetings: any[]
    approvals: any[]
    systemLogs: any[]
    projectReqs: any[]
    teamMembers: any[]
    expenses: any[]
    supportTickets: any[]
  }>({
    clients: [],
    invoices: [],
    projects: [],
    quotations: [],
    sows: [],
    agreements: [],
    meetings: [],
    approvals: [],
    systemLogs: [],
    projectReqs: [],
    teamMembers: [],
    expenses: [],
    supportTickets: [],
  })

  // Load layout from localStorage based on active role
  React.useEffect(() => {
    let active = true
    const layoutKey = `nbos-dashboard-layout-${currentRole}`
    const saved = localStorage.getItem(layoutKey)
    queueMicrotask(() => {
      if (!active) return
      if (saved) {
        try {
          setWidgetLayout(JSON.parse(saved))
        } catch (e) {
          setWidgetLayout(ROLE_DEFAULT_LAYOUTS[currentRole] || ROLE_DEFAULT_LAYOUTS['Founder'])
        }
      } else {
        setWidgetLayout(ROLE_DEFAULT_LAYOUTS[currentRole] || ROLE_DEFAULT_LAYOUTS['Founder'])
      }
    })
    return () => { active = false }
  }, [currentRole])

  const handleSaveLayout = (newConfig: WidgetConfig[]) => {
    const layoutKey = `nbos-dashboard-layout-${currentRole}`
    localStorage.setItem(layoutKey, JSON.stringify(newConfig))
    setWidgetLayout(newConfig)
    toast({ title: 'Dashboard layout saved successfully.' })
  }

  const handleResetLayout = () => {
    const layoutKey = `nbos-dashboard-layout-${currentRole}`
    localStorage.removeItem(layoutKey)
    setWidgetLayout(ROLE_DEFAULT_LAYOUTS[currentRole] || ROLE_DEFAULT_LAYOUTS['Founder'])
    toast({ title: 'Dashboard layout reset to defaults.' })
  }

  const loadData = React.useCallback(async () => {
    if (!user) {
      setRawData({
        clients: [], invoices: [], projects: [], quotations: [], sows: [],
        agreements: [], meetings: [], approvals: [], systemLogs: [],
        projectReqs: [], teamMembers: [], expenses: [], supportTickets: []
      })
      setLoading(false)
      return
    }
    const cacheKey = `dashboard_raw_v4_${user.id}_${permissionKey}`
    const cached = getCachedData<any>(cacheKey)
    if (cached) {
      setRawData(cached)
      setLoading(false)
    } else {
      setRawData({
        clients: [], invoices: [], projects: [], quotations: [], sows: [],
        agreements: [], meetings: [], approvals: [], systemLogs: [],
        projectReqs: [], teamMembers: [], expenses: [], supportTickets: []
      })
      setLoading(true)
    }
    if (isSupabaseConfigured()) {
      try {
        const [
          { data: clients },
          { data: invoices },
          { data: projects },
          { data: quotations },
          { data: sows },
          { data: agreements },
          { data: dbMeetings },
          { data: approvals },
          { data: systemLogs },
          { data: projectReqs },
          { data: teamMembers },
          { data: expenses },
          { data: supportTickets },
        ] = await Promise.all([
          hasPermission('crm', 'read') ? supabase.from('crm_clients').select('*') : Promise.resolve({ data: null }),
          hasPermission('documents', 'read') || hasPermission('finance', 'read') ? supabase.from('invoices').select('*') : Promise.resolve({ data: null }),
          hasPermission('projects', 'read') ? supabase.from('projects').select('*') : Promise.resolve({ data: null }),
          hasPermission('documents', 'read') || hasPermission('crm', 'read') ? supabase.from('quotations').select('*') : Promise.resolve({ data: null }),
          hasPermission('documents', 'read') ? supabase.from('sows').select('*') : Promise.resolve({ data: null }),
          hasPermission('documents', 'read') ? supabase.from('agreements').select('*') : Promise.resolve({ data: null }),
          hasPermission('meetings', 'read') ? supabase.from('meetings').select('*') : Promise.resolve({ data: null }),
          hasPermission('support', 'read') ? supabase.from('document_approvals').select('*') : Promise.resolve({ data: null }),
          hasPermission('team', 'manage') ? supabase.from('system_activities').select('*').order('created_at', { ascending: false }).limit(50) : Promise.resolve({ data: null }),
          hasPermission('projects', 'read') || hasPermission('prd', 'read') ? supabase.from('project_requirements').select('*') : Promise.resolve({ data: null }),
          hasPermission('team', 'read') ? supabase.from('team_members').select('id, name, role, hourly_rate') : Promise.resolve({ data: null }),
          hasPermission('finance', 'read') ? supabase.from('expenses').select('id, amount, date, created_at') : Promise.resolve({ data: null }),
          hasPermission('support', 'read') ? supabase.from('client_notifications').select('id, title, status, created_at, type').eq('type', 'support') : Promise.resolve({ data: null }),
        ])

        const nextRaw = {
          clients: clients || [],
          invoices: invoices || [],
          projects: projects || [],
          quotations: quotations || [],
          sows: sows || [],
          agreements: agreements || [],
          meetings: dbMeetings || [],
          approvals: approvals || [],
          systemLogs: systemLogs || [],
          projectReqs: projectReqs || [],
          teamMembers: teamMembers || [],
          expenses: expenses || [],
          supportTickets: supportTickets || [],
        }
        setRawData(nextRaw)
        setCachedData(cacheKey, nextRaw)
      } catch (err: any) {
        console.error('Error fetching dashboard database details:', err)
        toast({ title: 'Analytics Sync Error', description: err.message, variant: 'destructive' })
      }
    }
    setLoading(false)
  }, [user, toast, permissionKey, hasPermission])

  React.useEffect(() => {
    if (userLoading) return
    let active = true
    queueMicrotask(() => {
      if (!active) return
      if (user) {
        void loadData()
      } else {
        setLoading(false)
      }
    })
    return () => { active = false }
  }, [userLoading, user, loadData])

  React.useEffect(() => {
    if (userLoading || !user || !isSupabaseConfigured()) return
    let refreshTimer: ReturnType<typeof setTimeout> | null = null
    const scheduleReload = () => {
      if (refreshTimer) clearTimeout(refreshTimer)
      refreshTimer = setTimeout(() => { loadData() }, 250)
    }
    let channel = supabase.channel('admin-overview-realtime')
    if (hasPermission('projects', 'read')) {
      channel = channel
        .on('postgres_changes', { event: '*', schema: 'public', table: 'projects' }, scheduleReload)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'project_requirements' }, scheduleReload)
    }
    if (hasPermission('documents', 'read') || hasPermission('finance', 'read')) {
      channel = channel.on('postgres_changes', { event: '*', schema: 'public', table: 'invoices' }, scheduleReload)
    }
    if (hasPermission('crm', 'read')) {
      channel = channel.on('postgres_changes', { event: '*', schema: 'public', table: 'crm_clients' }, scheduleReload)
    }
    if (hasPermission('meetings', 'read')) {
      channel = channel.on('postgres_changes', { event: '*', schema: 'public', table: 'meetings' }, scheduleReload)
    }
    if (hasPermission('support', 'read')) {
      channel = channel.on('postgres_changes', { event: '*', schema: 'public', table: 'document_approvals' }, scheduleReload)
    }
    if (hasPermission('team', 'manage')) {
      channel = channel.on('postgres_changes', { event: '*', schema: 'public', table: 'system_activities' }, scheduleReload)
    }
    if (hasPermission('finance', 'read')) {
      channel = channel.on('postgres_changes', { event: '*', schema: 'public', table: 'expenses' }, scheduleReload)
    }
    channel.subscribe()

    return () => {
      if (refreshTimer) clearTimeout(refreshTimer)
      supabase.removeChannel(channel)
    }
  }, [userLoading, user, loadData])

  const timeframeOpt = getTimeframeOption(dateRange)

  const {
    stats,
    revenueChartData,
    leadsChartData,
    projectsChartData,
    invoicesChartData,
    meetingsChartData,
    tasksChartData,
    supportChartData,
    activities,
    forecastData,
    cashFlowData,
    salesFunnelData,
    topClients,
    topServices,
    projectProfitability,
    employeeUtilization,
    actionSummary,
  } = React.useMemo(() => {
    const today = new Date()
    const todayStr = today.toISOString().slice(0, 10)
    const {
      clients,
      invoices,
      projects,
      quotations,
      sows,
      agreements,
      meetings: dbMeetings,
      approvals,
      systemLogs,
      teamMembers,
      expenses,
      supportTickets: rawSupportTickets,
    } = rawData

    const scopedInvoices = invoices.filter((i: any) =>
      isWithinTimeframe(
        i.status === 'paid' ? [i.paid_at, i.created, i.created_at] : [i.created, i.created_at],
        dateRange,
        today
      )
    )
    const scopedClients = clients.filter((c: any) =>
      isWithinTimeframe([c.created_at, c.last_contact], dateRange, today)
    )
    const hydratedProjects = projects.map((p: any) => ({
      ...p,
      ...hydrateProjectBudgetFields(p.stack, Number(p.budget) || 0, Number(p.spent) || 0),
    }))
    const scopedProjects = hydratedProjects.filter((p: any) => {
      if (isWithinTimeframe([p.created_at, p.created, p.start_date], dateRange, today)) return true
      if (p.budgetMode === 'recurring_monthly' && p.monthlyBudgets?.length > 0) {
        return getProjectBudgetForTimeframe(p, dateRange, today).matchedMonths > 0
      }
      return false
    })
    const scopedQuotations = quotations.filter((q: any) =>
      isWithinTimeframe([q.created_at, q.created], dateRange, today)
    )
    const scopedAgreements = agreements.filter((a: any) =>
      isWithinTimeframe([a.created_at, a.created], dateRange, today)
    )
    const scopedMeetings = dbMeetings.filter((m: any) =>
      isWithinTimeframe([m.meeting_date, m.created_at], dateRange, today)
    )
    const scopedApprovals = approvals.filter((a: any) =>
      isWithinTimeframe([a.created_at], dateRange, today)
    )
    const scopedSystemLogs = systemLogs.filter((l: any) =>
      isWithinTimeframe([l.created_at], dateRange, today)
    )
    const scopedExpenses = expenses.filter((e: any) =>
      isWithinTimeframe([e.date, e.created_at], dateRange, today)
    )

    // Scoped Revenue Computations
    const paidInvoices = scopedInvoices.filter((i: any) => i.status === 'paid')
    const periodRevenue = paidInvoices.reduce((sum: number, i: any) => sum + (Number(i.amount) || 0), 0)
    const totalInvoicedPeriod = scopedInvoices.reduce((sum: number, i: any) => sum + (Number(i.amount) || 0), 0)
    const periodExpenses = scopedExpenses.reduce((sum: number, e: any) => sum + (Number(e.amount) || 0), 0)

    // Unpaid / Overdue Computations (scoped to timeframe)
    const unpaidInvoices = scopedInvoices.filter((i: any) => i.status === 'sent' || i.status === 'overdue')
    const outstandingPayments = unpaidInvoices.reduce((sum: number, i: any) => sum + (Number(i.amount) || 0), 0)
    const invoicesDue = unpaidInvoices
      .filter((i: any) => i.due && new Date(i.due) >= today)
      .reduce((sum: number, i: any) => sum + (Number(i.amount) || 0), 0)
    const invoicesOverdue = unpaidInvoices
      .filter((i: any) => i.status === 'overdue' || (i.due && new Date(i.due) < today))
      .reduce((sum: number, i: any) => sum + (Number(i.amount) || 0), 0)

    // Lead & Pipeline Details (scoped to timeframe)
    const activeClientsCount = scopedClients.filter((c: any) => c.status === 'active').length
    const wonLeadsCount = scopedClients.filter((c: any) => c.status === 'won').length
    const lostLeadsCount = scopedClients.filter((c: any) => c.status === 'lost').length
    const totalLeads = scopedClients.filter((c: any) => c.status && ['new', 'contacted', 'proposal_sent', 'quotation_sent', 'negotiation', 'won', 'lost'].includes(c.status)).length
    const leadConversionRate = totalLeads > 0 ? Math.round((wonLeadsCount / totalLeads) * 100) : 0

    const pipelineVal = scopedQuotations
      .filter((q: any) => ['sent', 'new', 'negotiation', 'proposal_sent'].includes(q.status))
      .reduce((sum: number, q: any) => sum + (Number(q.amount) || 0), 0)

    const newClientsCount = scopedClients.length

    // Projects statuses (scoped to timeframe)
    const projectsInProgress = scopedProjects.filter((p: any) => p.status === 'active' || p.status === 'in_progress').length
    const projectsDelayed = scopedProjects.filter((p: any) => p.status === 'delayed').length
    const projectsCompleted = scopedProjects.filter((p: any) => p.status === 'completed').length

    // Meetings & Approvals
    const meetingsToday = scopedMeetings.filter((m: any) => m.meeting_date === todayStr && m.status !== 'cancelled').length
    const pendingApprovals = scopedApprovals.filter((a: any) => a.status === 'pending' || a.status === 'revision_requested').length
    const pendingSignatures = scopedAgreements.filter((a: any) => a.status === 'sent' || a.status === 'draft').length
    // Deduplicated live actionable overview (always excludes settled/cancelled/signed/closed records)
    const settledDocStates = new Set(['paid', 'signed', 'approved', 'completed', 'cancelled', 'rejected', 'declined'])
    const dedup = <T extends { id?: string }>(arr: T[]) => Array.from(new Map(arr.filter(x => x.id).map(x => [x.id, x])).values())

    const overdueInvoicesList = dedup(
      invoices.filter((i: any) => {
        const s = String(i.status || '').toLowerCase()
        if (settledDocStates.has(s)) return false
        return s === 'overdue' || (Boolean(i.due) && new Date(i.due) < today)
      })
    )
    const pendingSignaturesList = dedup([
      ...agreements.filter((a: any) => !a.signed_at && !settledDocStates.has(String(a.status || '').toLowerCase()) && ['sent', 'sent to client', 'published', 'viewed', 'pending'].includes(String(a.status || '').toLowerCase())).map((a: any) => ({ ...a, id: `Agreement:${a.id}` })),
      ...sows.filter((s: any) => !s.signed_at && !settledDocStates.has(String(s.status || '').toLowerCase()) && ['sent', 'sent to client', 'published', 'viewed', 'pending'].includes(String(s.status || '').toLowerCase())).map((s: any) => ({ ...s, id: `SOW:${s.id}` })),
    ])
    const blockedProjectsList = dedup(
      projects.filter((p: any) => ['delayed', 'blocked'].includes(String(p.status || '').toLowerCase()))
    )
    const upcomingMeetingsList = dedup(
      dbMeetings.filter((m: any) => {
        const s = String(m.status || '').toLowerCase()
        if (s === 'cancelled' || s === 'completed') return false
        return Boolean(m.meeting_date && m.meeting_date >= todayStr)
      })
    )
    const openSupportList = dedup(
      (rawSupportTickets || []).filter((t: any) => !['closed', 'resolved', 'cancelled'].includes(String(t.status || 'open').toLowerCase()))
    )

    const actionSummary = {
      overdueInvoicesCount: overdueInvoicesList.length,
      overdueInvoicesAmount: overdueInvoicesList.reduce((sum: number, i: any) => sum + (Number(i.amount) || 0), 0),
      pendingSignaturesCount: pendingSignaturesList.length,
      blockedProjectsCount: blockedProjectsList.length,
      upcomingMeetingsCount: upcomingMeetingsList.length,
      nextMeetingLabel: upcomingMeetingsList[0]?.meeting_date || '',
      openSupportCount: openSupportList.length,
    }

    const supportTickets = openSupportList.length || scopedSystemLogs.filter((l: any) => l.module === 'support' && l.action?.includes('opened')).length
    const openTasksCount = unpaidInvoices.length + scopedQuotations.filter((q: any) => q.status === 'sent').length
    const upcomingRenewalsCount = scopedAgreements.filter((a: any) => a.status === 'signed').length

    const computedStats = {
      revenueMtd: periodRevenue,
      revenueYtd: totalInvoicedPeriod,
      periodRevenue,
      totalInvoicedPeriod,
      periodExpenses,
      paidInvoicesCount: paidInvoices.length,
      outstandingPayments,
      invoicesDue,
      invoicesOverdue,
      pipelineVal,
      newClientsCount,
      activeClientsCount,
      wonLeadsCount,
      lostLeadsCount,
      projectsInProgress,
      projectsDelayed,
      projectsCompleted,
      meetingsToday,
      pendingApprovals,
      pendingSignatures,
      supportTickets,
      openTasksCount,
      upcomingRenewalsCount,
      leadConversionRate,
    }

    // Chart 1 & Cash Flow: Dynamic Buckets for Selected Timeframe
    const invoiceBuckets = buildTimeframeBuckets(
      scopedInvoices,
      dateRange,
      (inv: any) => getFirstValidDate(inv.status === 'paid' ? [inv.paid_at, inv.created, inv.created_at] : [inv.created, inv.created_at]),
      today
    )
    const expenseBuckets = buildTimeframeBuckets(
      scopedExpenses,
      dateRange,
      (exp: any) => getFirstValidDate([exp.date, exp.created_at]),
      today
    )
    const hasExpenseRows = expenses.length > 0

    const computedRevenueChart = invoiceBuckets.reduce<{ rows: { month: string; revenue: number; target: number }[]; lastTarget: number }>(
      (acc, bucket) => {
        const bucketPaid = bucket.items
          .filter((inv: any) => inv.status === 'paid')
          .reduce((sum: number, inv: any) => sum + (Number(inv.amount) || 0), 0)
        const row = {
          month: bucket.label,
          revenue: bucketPaid,
          target: acc.lastTarget,
        }
        return {
          rows: [...acc.rows, row],
          lastTarget: Math.max(acc.lastTarget, bucketPaid * 1.1),
        }
      },
      { rows: [], lastTarget: 100000 }
    ).rows

    const computedCashFlow = invoiceBuckets.map((bucket, idx) => {
      const inflow = bucket.items
        .filter((inv: any) => inv.status === 'paid')
        .reduce((sum: number, inv: any) => sum + (Number(inv.amount) || 0), 0)
      const bucketExp = expenseBuckets[idx]?.items.reduce((sum: number, e: any) => sum + (Number(e.amount) || 0), 0) || 0
      return {
        month: bucket.label,
        inflow,
        outflow: hasExpenseRows ? bucketExp : inflow * 0.3,
      }
    })

    const computedForecast = computedRevenueChart.map((m) => ({
      month: m.month,
      actual: m.revenue,
      forecast: m.revenue,
    }))

    // Chart 2: Leads Pipeline
    const leadsCountByStatus = [
      { status: 'New', count: scopedClients.filter((c: any) => c.status === 'new').length },
      { status: 'Contacted', count: scopedClients.filter((c: any) => c.status === 'contacted').length },
      { status: 'Negotiation', count: scopedClients.filter((c: any) => c.status === 'negotiation').length },
      { status: 'Won', count: wonLeadsCount },
      { status: 'Lost', count: lostLeadsCount },
    ]

    // Chart 3: Projects Budgets (scoped + monthly-aware)
    const projectsBudgetData = scopedProjects.slice(0, 8).map((p: any) => {
      const tfBudget = getProjectBudgetForTimeframe(p, dateRange, today)
      return {
        name: (p.title || 'Project').slice(0, 18),
        budget: tfBudget.budget,
        spent: tfBudget.spent,
      }
    })

    // Chart 4: Invoices Pie (scoped)
    const invoicesStatusData = [
      { name: 'Paid', value: periodRevenue },
      { name: 'Overdue', value: invoicesOverdue },
      { name: 'Sent / Unpaid', value: invoicesDue },
      { name: 'Draft', value: scopedInvoices.filter((i: any) => i.status === 'draft').reduce((sum: number, i: any) => sum + (Number(i.amount) || 0), 0) },
    ]

    // Chart 5: Meetings & Tasks across timeframe buckets
    const meetingBuckets = buildTimeframeBuckets(
      scopedMeetings,
      dateRange,
      (m: any) => getFirstValidDate([m.meeting_date, m.created_at]),
      today
    )
    const computedMeetingsChart = meetingBuckets.map((b) => ({
      date: b.label,
      count: b.items.length,
    }))

    const logBuckets = buildTimeframeBuckets(
      scopedSystemLogs,
      dateRange,
      (l: any) => getFirstValidDate([l.created_at]),
      today
    )
    const computedTasksChart = logBuckets.map((b) => ({
      date: b.label,
      created: b.items.length,
      completed: Math.floor(b.items.length * 0.8),
    }))

    const computedSupportChart = [
      { category: 'CRM', open: supportTickets, resolved: Math.max(supportTickets - 1, 0) },
      { category: 'Billing', open: unpaidInvoices.length, resolved: paidInvoices.length },
      { category: 'Tech', open: projectsDelayed, resolved: projectsCompleted },
    ]

    const computedActivities = scopedSystemLogs.slice(0, 20).map((l: any) => ({
      id: l.id,
      user_email: l.user_email || 'System',
      action: l.action,
      module: l.module || 'general',
      record_id: l.record_id,
      created_at: l.created_at,
    }))

    const computedSalesFunnel = [
      { stage: 'New Lead', count: leadsCountByStatus.find((l) => l.status === 'New')?.count || 0, value: 0 },
      { stage: 'Contacted', count: leadsCountByStatus.find((l) => l.status === 'Contacted')?.count || 0, value: 0 },
      { stage: 'Negotiation', count: leadsCountByStatus.find((l) => l.status === 'Negotiation')?.count || 0, value: pipelineVal },
      { stage: 'Active / Won', count: wonLeadsCount + activeClientsCount, value: periodRevenue },
    ]

    const clientRev: Record<string, number> = {}
    paidInvoices.forEach((i: any) => {
      const clientName = i.client || 'Client'
      clientRev[clientName] = (clientRev[clientName] || 0) + (Number(i.amount) || 0)
    })
    const computedTopClients = Object.keys(clientRev)
      .map((k) => ({ name: k, revenue: clientRev[k] }))
      .sort((a, b) => b.revenue - a.revenue)
      .slice(0, 5)

    const serviceAgg: Record<string, { salesCount: number; revenue: number }> = {}
    ;[...scopedInvoices, ...scopedQuotations].forEach((doc: any) => {
      let parsedItems: any[] = []
      if (Array.isArray(doc.items)) parsedItems = doc.items
      else if (typeof doc.items === 'string') {
        try { parsedItems = JSON.parse(doc.items) } catch {}
      }
      parsedItems.forEach((it: any) => {
        const label = (it.name || it.service || it.description || '').trim()
        if (!label) return
        const val = Number(it.total ?? ((Number(it.price || it.rate || 0)) * (Number(it.qty || it.quantity || 1)))) || 0
        if (!serviceAgg[label]) serviceAgg[label] = { salesCount: 0, revenue: 0 }
        serviceAgg[label].salesCount += 1
        serviceAgg[label].revenue += val
      })
    })
    const computedTopServices = Object.entries(serviceAgg)
      .map(([name, info]) => ({ name: name.slice(0, 18), salesCount: info.salesCount, revenue: info.revenue }))
      .sort((a, b) => b.revenue - a.revenue)
      .slice(0, 5)

    const computedProjectProfitability = projectsBudgetData.map((p: any) => ({
      name: p.name,
      budget: p.budget,
      spent: p.spent,
      profit: p.budget - p.spent,
    }))

    const computedEmployeeUtil = (teamMembers || []).slice(0, 6).map((t: any) => {
      const fullName =
        t.name ||
        [t.first_name, t.last_name].filter(Boolean).join(' ') ||
        t.email ||
        'Team Member'
      return {
        name: fullName,
        role: t.role || 'Member',
        capacity: 100,
        completedTasks: 0,
        totalTasks: 0,
      }
    })

    return {
      stats: computedStats,
      revenueChartData: computedRevenueChart,
      leadsChartData: leadsCountByStatus,
      projectsChartData: projectsBudgetData.length ? projectsBudgetData.slice(0, 5) : [{ name: 'No Projects', budget: 0, spent: 0 }],
      invoicesChartData: invoicesStatusData.some((d) => d.value > 0) ? invoicesStatusData : [{ name: 'No Data', value: 1 }],
      meetingsChartData: computedMeetingsChart,
      tasksChartData: computedTasksChart,
      supportChartData: computedSupportChart,
      activities: computedActivities,
      forecastData: computedForecast,
      cashFlowData: computedCashFlow,
      salesFunnelData: computedSalesFunnel,
      topClients: computedTopClients.length ? computedTopClients : [{ name: 'No Data', revenue: 0 }],
      topServices: computedTopServices,
      projectProfitability: computedProjectProfitability,
      employeeUtilization: computedEmployeeUtil,
      actionSummary,
    }
  }, [rawData, dateRange])

  if (userLoading || loading) {
    return (
      <div className="flex flex-col justify-center items-center py-48 gap-3">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    )
  }

  // Role-based 4-cell Dark Plum Hero KPI Strip
  const getHeroKpis = (): HeroKpiItem[] => {
    if (currentRole === 'Founder') {
      return [
        {
          id: 'rev-mtd',
          label: `Revenue (${timeframeOpt.shortLabel})`,
          value: formatCurrency(stats.periodRevenue),
          delta: `${stats.paidInvoicesCount} paid · ${stats.activeClientsCount} active`,
          deltaTone: 'positive',
          tooltip: `Total paid invoices within ${timeframeOpt.label}.`,
          icon: <DollarSign className="h-3.5 w-3.5" />,
        },
        {
          id: 'rev-ytd',
          label: `Total Billed (${timeframeOpt.shortLabel})`,
          value: formatCurrency(stats.totalInvoicedPeriod),
          delta: stats.periodExpenses > 0
            ? `Expenses: ${formatCurrency(stats.periodExpenses)}`
            : `${stats.wonLeadsCount} won deals`,
          deltaTone: 'positive',
          tooltip: `Total invoiced amount within ${timeframeOpt.label}.`,
          icon: <TrendingUp className="h-3.5 w-3.5" />,
        },
        {
          id: 'outstanding',
          label: 'Outstanding Payments',
          value: formatCurrency(stats.outstandingPayments),
          delta: stats.invoicesOverdue > 0 ? `${formatCurrency(stats.invoicesOverdue)} overdue` : 'All current',
          deltaTone: stats.invoicesOverdue > 0 ? 'negative' : 'positive',
          tooltip: `Sum of unpaid invoices within ${timeframeOpt.label}.`,
          icon: <Clock className="h-3.5 w-3.5" />,
        },
        {
          id: 'pipeline',
          label: 'Sales Pipeline',
          value: formatCurrency(stats.pipelineVal),
          subtext: `${stats.projectsInProgress} active projects · ${stats.pendingApprovals} pending`,
          tooltip: `Value of open quotations within ${timeframeOpt.label}.`,
          icon: <Briefcase className="h-3.5 w-3.5" />,
        },
      ]
    }
    if (currentRole === 'Admin') {
      return [
        {
          id: 'outstanding',
          label: 'Outstanding Payments',
          value: formatCurrency(stats.outstandingPayments),
          delta: stats.invoicesOverdue > 0 ? `${formatCurrency(stats.invoicesOverdue)} overdue` : 'Healthy',
          deltaTone: stats.invoicesOverdue > 0 ? 'negative' : 'positive',
          icon: <DollarSign className="h-3.5 w-3.5" />,
        },
        {
          id: 'clients',
          label: 'Active Clients',
          value: stats.activeClientsCount,
          delta: `+${stats.newClientsCount} new leads`,
          deltaTone: 'positive',
          icon: <Users className="h-3.5 w-3.5" />,
        },
        {
          id: 'projects',
          label: 'Active Projects',
          value: stats.projectsInProgress,
          delta: `${stats.projectsDelayed} delayed`,
          deltaTone: stats.projectsDelayed > 0 ? 'negative' : 'positive',
          icon: <Briefcase className="h-3.5 w-3.5" />,
        },
        {
          id: 'approvals',
          label: 'Pending Approvals',
          value: stats.pendingApprovals,
          subtext: `${stats.pendingSignatures} signatures awaiting`,
          icon: <AlertCircle className="h-3.5 w-3.5" />,
        },
      ]
    }
    if (currentRole === 'Project Manager') {
      return [
        {
          id: 'proj-ip',
          label: 'In Progress',
          value: stats.projectsInProgress,
          delta: `${stats.projectsCompleted} completed`,
          deltaTone: 'positive',
          icon: <Briefcase className="h-3.5 w-3.5" />,
        },
        {
          id: 'proj-delayed',
          label: 'Delayed Projects',
          value: stats.projectsDelayed,
          delta: stats.projectsDelayed > 0 ? 'Requires PM review' : 'On schedule',
          deltaTone: stats.projectsDelayed > 0 ? 'negative' : 'positive',
          icon: <AlertCircle className="h-3.5 w-3.5" />,
        },
        {
          id: 'proj-done',
          label: 'Completed',
          value: stats.projectsCompleted,
          subtext: 'Closed deliverables',
          icon: <CheckCircle2 className="h-3.5 w-3.5" />,
        },
        {
          id: 'approvals-pm',
          label: 'Pending Approvals',
          value: stats.pendingApprovals,
          subtext: `${stats.openTasksCount} open tasks`,
          icon: <Clock className="h-3.5 w-3.5" />,
        },
      ]
    }
    if (currentRole === 'Sales Executive') {
      return [
        {
          id: 'pipeline-sales',
          label: 'Sales Pipeline',
          value: formatCurrency(stats.pipelineVal),
          delta: `${stats.newClientsCount} new leads`,
          deltaTone: 'positive',
          icon: <TrendingUp className="h-3.5 w-3.5" />,
        },
        {
          id: 'won-leads',
          label: 'Won Deals',
          value: stats.wonLeadsCount,
          delta: `${stats.leadConversionRate}% conversion`,
          deltaTone: 'positive',
          icon: <CheckCircle2 className="h-3.5 w-3.5" />,
        },
        {
          id: 'lost-leads',
          label: 'Lost Deals',
          value: stats.lostLeadsCount,
          deltaTone: 'neutral',
          subtext: 'Closed lost opportunities',
          icon: <AlertCircle className="h-3.5 w-3.5" />,
        },
        {
          id: 'conversion',
          label: 'Win Rate',
          value: `${stats.leadConversionRate}%`,
          subtext: `${stats.activeClientsCount} active accounts`,
          icon: <Users className="h-3.5 w-3.5" />,
        },
      ]
    }
    return [
      {
        id: 'tasks-open',
        label: 'Open Tasks',
        value: stats.openTasksCount,
        subtext: 'Assigned active items',
        icon: <CheckCircle2 className="h-3.5 w-3.5" />,
      },
      {
        id: 'proj-active',
        label: 'Active Projects',
        value: stats.projectsInProgress,
        subtext: 'Workspace allocations',
        icon: <Briefcase className="h-3.5 w-3.5" />,
      },
      {
        id: 'meetings-today',
        label: 'Meetings Today',
        value: stats.meetingsToday,
        subtext: 'Scheduled sessions',
        icon: <Clock className="h-3.5 w-3.5" />,
      },
      {
        id: 'support-emp',
        label: 'Support Tickets',
        value: stats.supportTickets,
        subtext: 'Active requests',
        icon: <AlertCircle className="h-3.5 w-3.5" />,
      },
    ]
  }

  const secondaryKpis = [
    { label: 'Active Clients', value: stats.activeClientsCount },
    { label: 'Projects In Progress', value: stats.projectsInProgress },
    { label: 'Pending Approvals', value: stats.pendingApprovals },
    { label: 'Support Tickets', value: stats.supportTickets },
  ]

  // Reference Bar Data from Real Cash Flow / Revenue
  const stackedChartPoints = (cashFlowData.length > 0 ? cashFlowData : revenueChartData).slice(-12).map((item: any) => ({
    label: item.month || item.name || 'Period',
    primary: Number(item.inflow ?? item.revenue ?? 0),
    secondary: compareLastPeriod ? Number(item.outflow ?? 0) : 0,
    displayValue: formatCurrency(Number(item.inflow ?? item.revenue ?? 0)),
  }))

  // Reference Donut Data from Real Top Clients or Lead Status
  const donutColors = ['#9FE000', '#E03E36', '#4A4352', '#C843B8']
  const donutSlices =
    chartSliceBy === 'clients'
      ? topClients
          .filter((c) => c.name !== 'No Data')
          .slice(0, 4)
          .map((c, idx) => ({
            name: c.name,
            value: Number(c.revenue) || 0,
            displayValue: formatCurrency(Number(c.revenue) || 0),
            color: donutColors[idx % donutColors.length],
          }))
      : [
          { name: 'Active', value: stats.activeClientsCount, displayValue: `${stats.activeClientsCount} active`, color: '#9FE000' },
          { name: 'New / Contacted', value: (leadsChartData.find(l => l.status === 'New')?.count || 0) + (leadsChartData.find(l => l.status === 'Contacted')?.count || 0), displayValue: `${(leadsChartData.find(l => l.status === 'New')?.count || 0) + (leadsChartData.find(l => l.status === 'Contacted')?.count || 0)} leads`, color: '#C843B8' },
          { name: 'Negotiation', value: leadsChartData.find(l => l.status === 'Negotiation')?.count || 0, displayValue: `${leadsChartData.find(l => l.status === 'Negotiation')?.count || 0} deals`, color: '#4A4352' },
          { name: 'Won', value: stats.wonLeadsCount, displayValue: `${stats.wonLeadsCount} won`, color: '#E03E36' },
        ]

  const totalProjectBudget = projectProfitability.reduce((sum, p) => sum + (Number(p.budget) || 0), 0)
  const totalProjectSpent = projectProfitability.reduce((sum, p) => sum + (Number(p.spent) || 0), 0)
  const breakdownRows = projectProfitability.slice(0, 8).map((p, idx) => {
    const budget = Number(p.budget) || 0
    const spent = Number(p.spent) || 0
    const sharePct = totalProjectBudget > 0 ? (budget / totalProjectBudget) * 100 : 0
    return {
      id: `${p.name}-${idx}`,
      name: p.name,
      subtitle: `Spent ${formatCurrency(spent)}`,
      badgeColor: donutColors[idx % donutColors.length],
      primaryMetric: formatCurrency(spent),
      sharePct,
      secondaryMetric: formatCurrency(budget),
    }
  })

  const widgetPermissionRequirements: Record<string, string[][]> = {
    'founder-intelligence': [['finance', 'crm', 'projects', 'documents', 'support']],
    'revenue-forecast': [['finance'], ['documents']],
    'cash-flow': [['finance'], ['documents']],
    'sales-funnel': [['crm']],
    'top-clients-services': [['crm', 'services']],
    'project-profitability': [['projects']],
    'employee-utilization': [['projects', 'team']],
    health: [['finance', 'projects', 'meetings', 'support', 'documents']],
    'revenue-chart': [['finance'], ['documents']],
    'leads-chart': [['crm']],
    'projects-chart': [['projects']],
    'invoices-chart': [['finance'], ['documents']],
    'meetings-chart': [['meetings']],
    'tasks-chart': [['team:manage']],
    'support-chart': [['support', 'finance', 'projects']],
    'activity-feed': [['team:manage']]
  }
  const canViewWidget = (id: string) => (widgetPermissionRequirements[id] || []).some(requirements =>
    requirements.every(requirement => {
      const [module, operation = 'read'] = requirement.split(':')
      return hasPermission(module, operation)
    })
  )
  const accessibleWidgetLayout = widgetLayout.filter(widget => canViewWidget(widget.id))

  // Configured widgets rendering (Symmetric 12-col Grid)
  const renderConfiguredWidgets = () => {
    return accessibleWidgetLayout
      .filter(w => w.visible)
      .map((widget) => {
        switch (widget.id) {
          case 'founder-intelligence':
            return (
              <div key={widget.id} className="lg:col-span-12">
                <FounderIntelligence metrics={{
                  revenueMtd: stats.revenueMtd,
                  revenueYtd: stats.revenueYtd,
                  outstandingPayments: stats.outstandingPayments,
                  pipelineVal: stats.pipelineVal,
                  projectsDelayed: stats.projectsDelayed,
                  pendingApprovals: stats.pendingApprovals,
                  pendingSignatures: stats.pendingSignatures,
                  invoicesOverdue: stats.invoicesOverdue
                }} />
              </div>
            )
          case 'revenue-forecast':
            return (
              <div key={widget.id} className="lg:col-span-8">
                <RevenueForecastChart data={forecastData} />
              </div>
            )
          case 'cash-flow':
            return (
              <div key={widget.id} className="lg:col-span-7">
                <CashFlowChart data={cashFlowData} />
              </div>
            )
          case 'sales-funnel':
            return (
              <div key={widget.id} className="lg:col-span-5">
                <SalesFunnelChart data={salesFunnelData} />
              </div>
            )
          case 'top-clients-services':
            return (
              <div key={widget.id} className="lg:col-span-12">
                <TopClientsServices clients={topClients} services={topServices} />
              </div>
            )
          case 'project-profitability':
            return (
              <div key={widget.id} className="lg:col-span-6">
                <ProjectProfitabilityTable projects={projectProfitability} />
              </div>
            )
          case 'employee-utilization':
            return (
              <div key={widget.id} className="lg:col-span-6">
                <EmployeeUtilizationList utilization={employeeUtilization} />
              </div>
            )
          case 'health':
            return (
              <div key={widget.id} className="lg:col-span-4">
                <BusinessHealthPanel
                  metrics={{
                    revenueMtd: stats.revenueMtd,
                    overdueInvoicesCount: stats.invoicesOverdue > 0 ? 2 : 0,
                    overdueInvoicesVal: stats.invoicesOverdue,
                    delayedProjectsCount: stats.projectsDelayed,
                    meetingsTodayCount: stats.meetingsToday,
                    pendingApprovalsCount: stats.pendingApprovals,
                    pendingSignaturesCount: stats.pendingSignatures
                  }}
                />
              </div>
            )
          case 'revenue-chart':
            return (
              <div key={widget.id} className="lg:col-span-8">
                <RevenueChart data={revenueChartData} />
              </div>
            )
          case 'leads-chart':
            return (
              <div key={widget.id} className="lg:col-span-6">
                <LeadConversionChart data={leadsChartData} />
              </div>
            )
          case 'projects-chart':
            return (
              <div key={widget.id} className="lg:col-span-6">
                <ProjectProgressChart data={projectsChartData} />
              </div>
            )
          case 'invoices-chart':
            return (
              <div key={widget.id} className="lg:col-span-6">
                <InvoiceStatusChart data={invoicesChartData} />
              </div>
            )
          case 'meetings-chart':
            return (
              <div key={widget.id} className="lg:col-span-6">
                <MeetingAnalyticsChart data={meetingsChartData} />
              </div>
            )
          case 'tasks-chart':
            return (
              <div key={widget.id} className="lg:col-span-6">
                <TaskCompletionChart data={tasksChartData} />
              </div>
            )
          case 'support-chart':
            return (
              <div key={widget.id} className="lg:col-span-6">
                <SupportTicketAnalytics data={supportChartData} />
              </div>
            )
          case 'activity-feed':
            return (
              <div key={widget.id} className="lg:col-span-12">
                <ActivityFeed activities={activities} onRefresh={loadData} />
              </div>
            )
          default:
            return null
        }
      })
  }

  const getGreeting = () => {
    const hour = new Date().getHours()
    if (hour < 12) return 'Good morning'
    if (hour < 17) return 'Good afternoon'
    return 'Good evening'
  }
  const firstName = user?.name?.split(' ')[0] || 'there'

  return (
    <motion.div variants={stagger} initial="hidden" animate="show" className="space-y-4">
      {/* Page Header (Reference Style) */}
      <ReferencePageHeader
        title={`${getGreeting()}, ${firstName}`}
        icon={<LayoutDashboard className="h-5 w-5" />}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {isFounder && (
              <Select value={currentRole} onValueChange={(val) => setRoleOverride(val)}>
                <SelectTrigger className="h-8 text-xs w-40 bg-card border-border text-foreground font-medium shadow-none">
                  <Sparkles className="h-3.5 w-3.5 text-orchid mr-1.5 shrink-0" />
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="Founder">Founder Command</SelectItem>
                  <SelectItem value="Admin">Admin Overview</SelectItem>
                  <SelectItem value="Project Manager">Project Manager</SelectItem>
                  <SelectItem value="Sales Executive">Sales Executive</SelectItem>
                  <SelectItem value="Employee">Team Employee</SelectItem>
                </SelectContent>
              </Select>
            )}
            <Button
              variant="outline"
              size="sm"
              className="h-8 gap-1.5 text-xs shadow-none border-border"
              onClick={() => setIsCustomizing(true)}
            >
              <Settings className="h-3.5 w-3.5" />
              Customize
            </Button>
            {hasPermission('documents', 'create') && <Button asChild size="sm" className="h-8 gap-1.5 text-xs bg-primary text-primary-foreground hover:bg-primary/90 shadow-none">
              <Link href="/documents/quotations?autoOpen=true">
                <Plus className="h-3.5 w-3.5" />
                New Quotation
              </Link>
            </Button>}
          </div>
        }
      />

      {/* Underline Tab Bar */}
      <UnderlineTabs
        activeTab={activeOverviewTab}
        onChange={setActiveOverviewTab}
        tabs={[
          { id: 'summary', label: 'Summary', icon: <LayoutDashboard className="h-3.5 w-3.5" /> },
          ...(accessibleWidgetLayout.some(widget => widget.visible) ? [{ id: 'detailed', label: 'Analytics & BI', icon: <BarChart3 className="h-3.5 w-3.5" />, count: accessibleWidgetLayout.filter((w) => w.visible).length }] : []),
          ...(hasPermission('team', 'manage') ? [{ id: 'activity', label: 'Operations & Audit', icon: <Activity className="h-3.5 w-3.5" />, count: activities.length }] : []),
        ]}
      />

      {/* Filter & Comparison Ribbon */}
      <FilterRibbon
        dateLabel={timeframeOpt.label}
        periodTag={currentRole}
        filters={
          <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
            <Select value={dateRange} onValueChange={setDateRange}>
              <SelectTrigger className="h-8 w-40 text-xs border-border bg-card text-foreground shadow-none">
                <Calendar className="h-3.5 w-3.5 mr-1.5 text-muted-foreground" />
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {TIMEFRAME_OPTIONS.map((opt) => (
                  <SelectItem key={opt.value} value={opt.value}>
                    {opt.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <div className="hidden lg:flex items-center gap-2">
              {secondaryKpis.map((item) => (
                <span
                  key={item.label}
                  className="inline-flex items-center gap-1.5 h-8 px-2.5 rounded-lg border border-border bg-card text-xs"
                >
                  <span className="text-muted-foreground">{item.label}:</span>
                  <span className="font-semibold text-foreground tabular-nums-lining">{item.value}</span>
                </span>
              ))}
            </div>
          </div>
        }
        compareLabel="Show outflow overlay"
        compareChecked={compareLastPeriod}
        onCompareChange={setCompareLastPeriod}
      />

      {/* Signature 4-Cell Dark Plum KPI Hero Strip */}
      <motion.div variants={fadeUp}>
        <HeroKpiStrip items={getHeroKpis()} />
      </motion.div>

      {/* Tab 1: Actionable Admin Summary View (Prioritized Action Queues + Charts + Breakdown Table) */}
      {activeOverviewTab === 'summary' && (
        <motion.div variants={fadeUp} className="space-y-4">
          {/* Actionable Operations Queue */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
            {(hasPermission('documents', 'read') || hasPermission('finance', 'read')) && (
              <Link href="/documents/invoices">
                <Card className="bg-card border-border hover:border-primary/40 transition-colors cursor-pointer">
                  <CardContent className="p-3.5 space-y-1">
                    <p className="text-[10.5px] uppercase tracking-wider text-muted-foreground font-semibold">Overdue Invoices</p>
                    <p className={`text-lg font-bold tabular-nums-lining ${actionSummary.overdueInvoicesCount > 0 ? 'text-destructive' : 'text-foreground'}`}>
                      {actionSummary.overdueInvoicesCount}
                    </p>
                    <p className="text-[11px] text-muted-foreground truncate">
                      {actionSummary.overdueInvoicesAmount > 0 ? formatCurrency(actionSummary.overdueInvoicesAmount) : 'None overdue'}
                    </p>
                  </CardContent>
                </Card>
              </Link>
            )}
            {hasPermission('documents', 'read') && (
              <Link href="/documents/agreements">
                <Card className="bg-card border-border hover:border-primary/40 transition-colors cursor-pointer">
                  <CardContent className="p-3.5 space-y-1">
                    <p className="text-[10.5px] uppercase tracking-wider text-muted-foreground font-semibold">Pending Signatures</p>
                    <p className="text-lg font-bold tabular-nums-lining text-foreground">{actionSummary.pendingSignaturesCount}</p>
                    <p className="text-[11px] text-muted-foreground truncate">Agreements & SOWs awaiting client</p>
                  </CardContent>
                </Card>
              </Link>
            )}
            {hasPermission('projects', 'read') && (
              <Link href="/projects">
                <Card className="bg-card border-border hover:border-primary/40 transition-colors cursor-pointer">
                  <CardContent className="p-3.5 space-y-1">
                    <p className="text-[10.5px] uppercase tracking-wider text-muted-foreground font-semibold">Blocked / Delayed</p>
                    <p className={`text-lg font-bold tabular-nums-lining ${actionSummary.blockedProjectsCount > 0 ? 'text-amber-500' : 'text-foreground'}`}>
                      {actionSummary.blockedProjectsCount}
                    </p>
                    <p className="text-[11px] text-muted-foreground truncate">Projects needing PM review</p>
                  </CardContent>
                </Card>
              </Link>
            )}
            {hasPermission('meetings', 'read') && (
              <Link href="/meetings">
                <Card className="bg-card border-border hover:border-primary/40 transition-colors cursor-pointer">
                  <CardContent className="p-3.5 space-y-1">
                    <p className="text-[10.5px] uppercase tracking-wider text-muted-foreground font-semibold">Upcoming Meetings</p>
                    <p className="text-lg font-bold tabular-nums-lining text-foreground">{actionSummary.upcomingMeetingsCount}</p>
                    <p className="text-[11px] text-muted-foreground truncate">
                      {actionSummary.nextMeetingLabel ? `Next: ${actionSummary.nextMeetingLabel}` : 'No upcoming syncs'}
                    </p>
                  </CardContent>
                </Card>
              </Link>
            )}
            {hasPermission('support', 'read') && (
              <Link href="/support">
                <Card className="bg-card border-border hover:border-primary/40 transition-colors cursor-pointer">
                  <CardContent className="p-3.5 space-y-1">
                    <p className="text-[10.5px] uppercase tracking-wider text-muted-foreground font-semibold">Open Support</p>
                    <p className={`text-lg font-bold tabular-nums-lining ${actionSummary.openSupportCount > 0 ? 'text-primary' : 'text-foreground'}`}>
                      {actionSummary.openSupportCount}
                    </p>
                    <p className="text-[11px] text-muted-foreground truncate">Unresolved client requests</p>
                  </CardContent>
                </Card>
              </Link>
            )}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <StackedBarCard
              className="lg:col-span-8"
              title={dateRange === '7' || dateRange === 'mtd' || dateRange === '30' ? 'Revenue by period' : 'Revenue by month'}
              subtitle={`${formatCurrency(stats.periodRevenue)} collected (${timeframeOpt.label}) · ${stats.activeClientsCount} active accounts`}
              primaryLabel="Inflow"
              secondaryLabel={rawData.expenses.length > 0 ? 'Expenses Outflow' : 'Projected Outflow'}
              data={stackedChartPoints}
              valueFormatter={(v) => formatCurrency(v)}
            />
            <DonutDistributionCard
              className="lg:col-span-4"
              title={chartSliceBy === 'clients' ? 'Client distribution' : 'Lead distribution'}
              centerValue={
                chartSliceBy === 'clients'
                  ? formatCurrency(stats.periodRevenue)
                  : String(stats.activeClientsCount + stats.wonLeadsCount + (leadsChartData.find(l => l.status === 'New')?.count || 0) + (leadsChartData.find(l => l.status === 'Contacted')?.count || 0) + (leadsChartData.find(l => l.status === 'Negotiation')?.count || 0))
              }
              centerLabel={chartSliceBy === 'clients' ? `Revenue (${timeframeOpt.shortLabel})` : 'Accounts'}
              slices={donutSlices}
              rightSlot={
                <Select value={chartSliceBy} onValueChange={(v) => setChartSliceBy(v as 'clients' | 'leads')}>
                  <SelectTrigger className="h-7 w-28 text-[11px] border-border bg-card shadow-none">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="clients">Slice: Clients</SelectItem>
                    <SelectItem value="leads">Slice: Leads</SelectItem>
                  </SelectContent>
                </Select>
              }
            />
          </div>

          <BreakdownTableCard
            title="Project & budget breakdown"
            colHeaders={['Project', 'Spent', 'Budget Share', 'Total Budget']}
            rows={breakdownRows}
            totalRow={{
              label: 'Total',
              primaryMetric: formatCurrency(totalProjectSpent),
              sharePct: '100%',
              secondaryMetric: formatCurrency(totalProjectBudget),
            }}
            rightSlot={
              <Button variant="outline" size="sm" asChild className="h-7 text-xs shadow-none">
                <Link href="/projects">View All Projects</Link>
              </Button>
            }
          />
        </motion.div>
      )}

      {/* Tab 2: Detailed Configured BI Widgets (Symmetric 12-Col Grid) */}
      {activeOverviewTab === 'detailed' && (
        <motion.div variants={fadeUp} className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
          {renderConfiguredWidgets()}
        </motion.div>
      )}

      {/* Tab 3: Operations Health & Real-Time Activity Trail */}
      {activeOverviewTab === 'activity' && hasPermission('team', 'manage') && (
        <motion.div variants={fadeUp} className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
          <div className="lg:col-span-4">
            <BusinessHealthPanel
              metrics={{
                revenueMtd: stats.revenueMtd,
                overdueInvoicesCount: stats.invoicesOverdue > 0 ? 2 : 0,
                overdueInvoicesVal: stats.invoicesOverdue,
                delayedProjectsCount: stats.projectsDelayed,
                meetingsTodayCount: stats.meetingsToday,
                pendingApprovalsCount: stats.pendingApprovals,
                pendingSignaturesCount: stats.pendingSignatures,
              }}
            />
          </div>
          <div className="lg:col-span-8">
            <ActivityFeed activities={activities} onRefresh={loadData} />
          </div>
        </motion.div>
      )}

      {/* Layout Personalization Drawer */}
      <DashboardCustomization
        isOpen={isCustomizing}
        onClose={() => setIsCustomizing(false)}
        role={currentRole}
        currentConfig={accessibleWidgetLayout}
        onSave={handleSaveLayout}
        onReset={handleResetLayout}
      />
    </motion.div>
  )
}
