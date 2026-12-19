'use client'
import { invoiceAmount, invoiceFinancialState, isIssuedInvoice } from '@/lib/invoice-financials'
import { DEFAULT_SERVICE_CATEGORIES, servicePriceAverage, servicePricingLabel } from '@/lib/service-report-pricing'
import { finished } from '@/lib/support'
import { useState, useEffect, useMemo, useRef, Suspense } from 'react'
import Link from 'next/link'
import { useSearchParams, useRouter } from 'next/navigation'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Tabs, TabsContent } from '@/components/ui/tabs'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { DataTable, StatusPill } from '@/components/ui/data-table'
import { HeroKpiStrip } from '@/components/ui/hero-kpi-strip'
import { ReferencePageHeader, UnderlineTabs, FilterRibbon } from '@/components/ui/reference-header'
import { StackedBarCard, DonutDistributionCard } from '@/components/ui/reference-charts'
import { BreakdownTableCard } from '@/components/ui/breakdown-table-card'
import { TableSkeleton } from '@/components/ui/skeletons'
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from '@/components/ui/table'
import { Progress } from '@/components/ui/progress'
import { supabase, isSupabaseConfigured } from '@/lib/supabase'
import { getCachedData, setCachedData } from '@/lib/data-cache'
import {
  TIMEFRAME_OPTIONS,
  isWithinTimeframe,
  buildTimeframeBuckets,
  getFirstValidDate,
  getTimeframeOption,
} from '@/lib/date-range-filter'
import { hydrateProjectBudgetFields, getProjectBudgetForTimeframe } from '@/lib/project-budget'
import { formatCurrency, formatDate } from '@/lib/utils'
import { useToast } from '@/hooks/use-toast'
import { usePermissions } from '@/hooks/use-permissions'
import { useCRMClients } from '@/hooks/use-crm-clients'
import { UploadReportModal } from '@/components/ads/upload-report-modal'
import type { AdsReportRecord } from '@/lib/ads/types'
import { networks } from '@/lib/ads/unified/fields.mjs'
import { formatters } from '@/lib/ads/aggregator'

import {
  BarChart, Bar, LineChart, Line,
  AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer
} from 'recharts'
import {
  Download, TrendingUp, DollarSign, Briefcase, Users, LifeBuoy,
  FileText, BarChart2, RefreshCw, Calendar, ArrowUpRight, ArrowDownRight, Target,
  Upload, Sparkles, Eye, CheckCircle2, XCircle, FileSpreadsheet, Loader2, Trash2, ArrowLeft, ExternalLink, BarChart3, Search, Filter
} from '@/components/ui/icons'

const CHART_COLORS = ['#10B981', '#E03E36', '#27272A', '#FA6528', '#71717A', '#A1A1AA', '#D9A817']

// CSV export helper
function exportCSV(filename: string, headers: string[], rows: any[][]) {
  const content = [headers.join(','), ...rows.map(r => r.map(v => `"${String(v).replace(/"/g, '""')}"`).join(','))].join('\n')
  const blob = new Blob([content], { type: 'text/csv;charset=utf-8;' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url; a.download = `${filename}.csv`; a.click()
  URL.revokeObjectURL(url)
}

function ReportHeader({ title, description, onExport }: { title: string; description?: string; onExport?: () => void }) {
  return (
    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
      <div>
        <h2 className="text-[15px] font-semibold text-foreground tracking-tight">{title}</h2>
        {description && <p className="text-xs text-muted-foreground mt-0.5">{description}</p>}
      </div>
      <div className="flex items-center gap-2 shrink-0">
        {onExport && (
          <Button size="sm" className="h-8 text-xs gap-1.5 bg-primary text-primary-foreground hover:bg-primary/90 shadow-none" onClick={onExport} aria-label="Export as CSV">
            <Download className="h-3.5 w-3.5" />
            Export CSV
          </Button>
        )}
      </div>
    </div>
  )
}

function ReportsPageContent() {
  const searchParams = useSearchParams()
  const router = useRouter()
  const urlTabParam = searchParams.get('tab')
  const [tabOverride, setTabOverride] = useState<{ param: string | null; value: string } | null>(null)
  const activeTab = tabOverride && tabOverride.param === urlTabParam ? tabOverride.value : (urlTabParam || 'revenue')
  const setActiveTab = (value: string) => setTabOverride({ param: urlTabParam, value })
  const [dateRange, setDateRange] = useState('365')
  const [loading, setLoading] = useState(true)
  const [data, setData] = useState<any>({
    clients: [], projects: [], invoices: [], expenses: [], salaries: [], meetings: [], tickets: [], team: [], services: [], serviceCategories: []
  })
  const { toast } = useToast()

  useEffect(() => { loadAll() }, [])

  async function loadAll() {
    const cached = getCachedData<any>('enterprise_reports_all')
    if (cached) {
      setData(cached)
      setLoading(false)
    } else {
      setLoading(true)
    }
    if (!isSupabaseConfigured()) { setLoading(false); return }
    try {
      const [clients, projects, invoices, expenses, salaries, meetings, tickets, team, services, companySettings] = await Promise.all([
        supabase.from('crm_clients').select('*'),
        supabase.from('projects').select('*'),
        supabase.from('invoices').select('*'),
        supabase.from('expenses').select('*').order('date', { ascending: false }),
        supabase.from('salaries').select('*'),
        supabase.from('meetings').select('*'),
        supabase.from('client_notifications').select('*').eq('type', 'support').neq('client_id', 'admin'),
        supabase.from('team_members').select('*'),
        supabase.from('services').select('*'),
        supabase.from('company_settings').select('docs').limit(1).maybeSingle(),
      ])
      const hydratedProjects = (projects.data || []).map((p: any) => {
        let progress = Number(p.progress) || 0
        if (p.stack && typeof p.stack === 'string') {
          try {
            const extra = JSON.parse(p.stack)
            if (extra.progress !== undefined) progress = Number(extra.progress) || 0
          } catch {}
        }
        const budgetInfo = hydrateProjectBudgetFields(p.stack, Number(p.budget) || 0, Number(p.spent) || 0)
        return { ...p, ...budgetInfo, progress }
      })
      const nextData = {
        clients: clients.data || [],
        projects: hydratedProjects,
        invoices: invoices.data || [],
        expenses: expenses.data || [],
        salaries: salaries.data || [],
        meetings: meetings.data || [],
        tickets: tickets.data || [],
        team: team.data || [],
        services: services.data || [],
        serviceCategories: !companySettings.error && Array.isArray(companySettings.data?.docs?.serviceCategories)
          ? companySettings.data.docs.serviceCategories : DEFAULT_SERVICE_CATEGORIES,
      }
      setData(nextData)
      setCachedData('enterprise_reports_all', nextData)
    } catch (e: any) {
      toast({ title: 'Error loading reports', description: e.message, variant: 'destructive' })
    }
    setLoading(false)
  }

  // ── CRM Clients & Permissions ──
  const { clients: crmClients, loading: loadingCrmClients } = useCRMClients()
  const { hasPermission } = usePermissions()
  const canManageAds = hasPermission('ads', 'create')

  // ── Performance & Ads Reports States ──
  const [perfReports, setPerfReports] = useState<AdsReportRecord[]>([])
  const [loadingPerf, setLoadingPerf] = useState(false)
  const [reportFilters, setReportFilters] = useState<Record<string, string>>(() => ({
    client_id: searchParams.get('clientId') || 'all',
  }))
  const perfClientFilter = reportFilters.client_id || 'all'
  const [showUploadModal, setShowUploadModal] = useState(false)
  const [deleteTarget, setDeleteTarget] = useState<AdsReportRecord | null>(null)
  const [deletingReport, setDeletingReport] = useState(false)
  const [togglingReportId, setTogglingReportId] = useState<string | null>(null)
  const deletedPerfIdsRef = useRef<Set<string>>(new Set())

  async function loadPerformanceReports(opts?: { showErrorToast?: boolean; keepReport?: AdsReportRecord | null }) {
    const { getCachedData, setCachedData } = await import('@/lib/data-cache')
    const cached = getCachedData<AdsReportRecord[]>('reports_perf')
    if (cached && !opts?.keepReport) {
      setPerfReports(cached.filter((r) => !deletedPerfIdsRef.current.has(r.id)))
      setLoadingPerf(false)
    } else {
      setLoadingPerf(true)
    }
    try {
      const session = (await supabase.auth.getSession()).data.session
      const headers: Record<string, string> = {}
      if (session?.access_token) {
        headers['Authorization'] = `Bearer ${session.access_token}`
      }
      const res = await fetch('/api/ads/reports', {
        headers,
        credentials: 'include',
        cache: 'no-store'
      })
      const json = await res.json().catch(() => ({}))
      if (res.ok) {
        const fetched: AdsReportRecord[] = Array.isArray(json.reports) ? json.reports : []
        const keep = opts?.keepReport
        const filtered = fetched.filter((r) => !deletedPerfIdsRef.current.has(r.id))
        const list = keep && !deletedPerfIdsRef.current.has(keep.id) && !filtered.some((r) => r.id === keep.id)
          ? [keep, ...filtered]
          : filtered
        setPerfReports(list)
        setCachedData('reports_perf', list)
      } else {
        console.error('Failed to load performance reports:', res.status, json)
        if (opts?.showErrorToast) {
          toast({ title: 'Sync Failed', description: json?.error || `HTTP ${res.status}`, variant: 'destructive' })
        }
      }
    } catch (e: any) {
      console.error('Error fetching performance reports:', e)
      if (opts?.showErrorToast) {
        toast({ title: 'Sync Failed', description: e?.message || 'Unable to load reports', variant: 'destructive' })
      }
    } finally {
      setLoadingPerf(false)
    }
  }

  useEffect(() => {
    loadPerformanceReports()
  }, [])

  const handleTogglePublish = async (reportId: string, currentPublished: boolean, reportName: string) => {
    setTogglingReportId(reportId)
    try {
      const nextPublished = !currentPublished
      const session = (await supabase.auth.getSession()).data.session
      const headers: Record<string, string> = { 'Content-Type': 'application/json' }
      if (session?.access_token) {
        headers['Authorization'] = `Bearer ${session.access_token}`
      }
      const res = await fetch(`/api/ads/reports/${reportId}`, {
        method: 'PATCH',
        headers,
        credentials: 'include',
        body: JSON.stringify({ published: nextPublished })
      })
      const json = await res.json()
      if (!res.ok) throw new Error(json.error || 'Failed to update publication status')

      toast({
        title: nextPublished ? '🚀 Published to Client' : '🔒 Unpublished from Client',
        description: `"${reportName}" publication status updated.`
      })
      setPerfReports(prev => prev.map(r => r.id === reportId ? { ...r, published_to_client: nextPublished } : r))
      const { invalidateCache } = await import('@/lib/data-cache')
      invalidateCache('reports_perf')
    } catch (err: any) {
      toast({
        title: 'Action Failed',
        description: err.message,
        variant: 'destructive'
      })
    } finally {
      setTogglingReportId(null)
    }
  }

  const handleDeleteReport = async () => {
    if (!deleteTarget) return
    const targetId = deleteTarget.id
    const targetName = deleteTarget.report_name
    setDeletingReport(true)
    try {
      const session = (await supabase.auth.getSession()).data.session
      const headers: Record<string, string> = {}
      if (session?.access_token) {
        headers['Authorization'] = `Bearer ${session.access_token}`
      }
      const res = await fetch(`/api/ads/reports/${targetId}`, {
        method: 'DELETE',
        headers,
        credentials: 'include'
      })
      const json = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(json.error || 'Failed to delete report')

      deletedPerfIdsRef.current.add(targetId)
      toast({
        title: 'Report archived',
        description: `Archived ${targetName}`
      })
      setPerfReports(prev => prev.filter(r => r.id !== targetId))
      const { invalidateCache } = await import('@/lib/data-cache')
      invalidateCache('reports_perf')
      setDeleteTarget(null)
    } catch (err: any) {
      toast({
        title: 'Archive failed',
        description: err.message,
        variant: 'destructive'
      })
    } finally {
      setDeletingReport(false)
    }
  }

  const scopedPerfReports = useMemo(() => {
    return perfReports.filter(r =>
      isWithinTimeframe([r.period_end, r.period_start, r.created_at], dateRange)
    )
  }, [perfReports, dateRange])

  const reportRows = useMemo(() => scopedPerfReports.map(report => ({
    ...report,
    clientName: report.client?.name || 'Unassigned',
    business: report.client?.business,
    visibility: report.published_to_client ? 'Published' : 'Draft',
    spend: report.summary_metrics?.spend ?? null,
    impressions: report.summary_metrics?.impressions ?? null,
    clicks: report.summary_metrics?.clicks ?? null,
    clickRate: report.summary_metrics?.ctr ?? report.summary_metrics?.linkCtr ?? null,
    roas: report.summary_metrics?.roas ?? report.summary_metrics?.purchaseRoas ?? null,
  })), [scopedPerfReports])

  const byClient = useMemo(() => Array.from(new Map(scopedPerfReports.map(r => [r.client_id, r])).values()), [scopedPerfReports])
  const [replaceSource, setReplaceSource] = useState<{id:string; name:string; clientId:string} | null>(null)

  // ── Derived metrics (scoped to selected timeframe) ───────────────────────────
  const derived = useMemo(() => {
    const { clients, projects, invoices, expenses, salaries, meetings, tickets, team, services } = data

    const scopedInvoices = (invoices || []).filter((i: any) =>
      isIssuedInvoice(i) && isWithinTimeframe([i.created, i.created_at], dateRange)
    )
    const scopedExpenses = (expenses || []).filter((e: any) =>
      isWithinTimeframe([e.date, e.created_at], dateRange)
    )
    const scopedSalaries = (salaries || []).filter((s: any) =>
      isWithinTimeframe([s.date, s.created_at], dateRange)
    )
    const scopedProjects = (projects || [])
      .filter((p: any) => {
        if (isWithinTimeframe([p.created_at, p.created, p.start_date], dateRange)) return true
        if (p.budgetMode === 'recurring_monthly' && p.monthlyBudgets?.length > 0) {
          return getProjectBudgetForTimeframe(p, dateRange).matchedMonths > 0
        }
        return false
      })
      .map((p: any) => {
        const tfBudget = getProjectBudgetForTimeframe(p, dateRange)
        return {
          ...p,
          budget: tfBudget.budget,
          spent: tfBudget.spent,
        }
      })
    const scopedClients = (clients || []).filter((c: any) =>
      isWithinTimeframe([c.created_at, c.last_contact], dateRange)
    )
    const scopedMeetings = (meetings || []).filter((m: any) =>
      isWithinTimeframe([m.meeting_date, m.created_at], dateRange)
    )
    const scopedTickets = (tickets || []).filter((t: any) =>
      isWithinTimeframe([t.created_at], dateRange)
    )
    const scopedTeam = (team || []).filter((t: any) =>
      isWithinTimeframe([t.joined, t.created_at], dateRange)
    )
    const scopedServices = (services || []).filter((s: any) =>
      isWithinTimeframe([s.created_at], dateRange)
    )

    const paidInv = scopedInvoices.filter((i: any) => invoiceFinancialState(i) === 'paid')
    const paidInPeriod = (invoices || []).filter((i: any) =>
      invoiceFinancialState(i) === 'paid' && isWithinTimeframe([i.payment_date, i.paid_at], dateRange) &&
      getFirstValidDate([i.payment_date, i.paid_at])
    )
    const totalRevenue = paidInPeriod.reduce((sum: number, i: any) => sum + invoiceAmount(i), 0)
    const outstandingInvoices = scopedInvoices.filter((i: any) => ['pending', 'overdue'].includes(invoiceFinancialState(i)))
    const outstandingRev = outstandingInvoices.reduce((sum: number, i: any) => sum + invoiceAmount(i), 0)

    const invoiceBuckets = buildTimeframeBuckets(
      paidInPeriod,
      dateRange,
      (i: any) => getFirstValidDate([i.payment_date, i.paid_at])
    )
    const monthlyRevenue = invoiceBuckets.map(b => ({
      month: b.label,
      revenue: b.items.reduce((sum: number, i: any) => sum + invoiceAmount(i), 0),
      invoices: b.items.length,
    }))

    // Age the balances from their invoice issue date, not their payment date.
    const now = Date.now()
    const agingBuckets = { 'Current': 0, '1-30 days': 0, '31-60 days': 0, '60+ days': 0 }
    outstandingInvoices.forEach((i: any) => {
      const invDate = getFirstValidDate([i.created, i.created_at])
      const age = invDate ? Math.floor((now - invDate.getTime()) / (1000 * 60 * 60 * 24)) : 0
      if (age <= 0) agingBuckets['Current'] += invoiceAmount(i)
      else if (age <= 30) agingBuckets['1-30 days'] += invoiceAmount(i)
      else if (age <= 60) agingBuckets['31-60 days'] += invoiceAmount(i)
      else agingBuckets['60+ days'] += invoiceAmount(i)
    })

    // Expenses
    const totalExpenses = scopedExpenses.reduce((s: number, e: any) => s + (Number(e.amount) || 0), 0)
    const totalSalaries = scopedSalaries.reduce((s: number, e: any) => s + (Number(e.base_salary) || 0) + (Number(e.bonus) || 0), 0)
    const netProfit = totalRevenue - totalExpenses - totalSalaries

    const expenseByCategory: Record<string, number> = {}
    scopedExpenses.forEach((e: any) => {
      const cat = e.category || 'Other'
      expenseByCategory[cat] = (expenseByCategory[cat] || 0) + (Number(e.amount) || 0)
    })

    // Projects
    const activeProjects = scopedProjects.filter((p: any) => p.status === 'active').length
    const completedProjects = scopedProjects.filter((p: any) => p.status === 'completed').length
    const delayedProjects = scopedProjects.filter((p: any) => p.status === 'paused').length
    const totalBudget = scopedProjects.reduce((s: number, p: any) => s + (Number(p.budget) || 0), 0)
    const totalSpent = scopedProjects.reduce((s: number, p: any) => s + (Number(p.spent) || 0), 0)

    const projectsByStatus = [
      { name: 'Active', value: activeProjects },
      { name: 'Completed', value: completedProjects },
      { name: 'Paused', value: delayedProjects },
      { name: 'Planned', value: scopedProjects.filter((p: any) => p.status === 'planned').length },
    ].filter(p => p.value > 0)

    // Client breakdown by status
    const clientsByStatus: Record<string, number> = {}
    scopedClients.forEach((c: any) => {
      const s = c.status || 'unknown'
      clientsByStatus[s] = (clientsByStatus[s] || 0) + 1
    })

    // Support
    const openTickets = scopedTickets.filter((t: any) => !finished(t)).length
    const resolvedTickets = scopedTickets.filter(finished).length

    return {
      scopedInvoices, scopedExpenses, scopedSalaries, scopedProjects,
      scopedClients, scopedMeetings, scopedTickets, scopedTeam, scopedServices,
      paidInv, paidInPeriod,
      totalRevenue, outstandingRev, monthlyRevenue, agingBuckets,
      totalExpenses, totalSalaries, netProfit, expenseByCategory,
      activeProjects, completedProjects, delayedProjects, totalBudget, totalSpent, projectsByStatus,
      clientsByStatus,
      openTickets, resolvedTickets,
    }
  }, [data, dateRange])

  const agingChartData = Object.entries(derived.agingBuckets).map(([name, value]) => ({ name, value }))
  const expenseChartData = Object.entries(derived.expenseByCategory).map(([name, value]) => ({ name, value }))
  const clientStatusData = Object.entries(derived.clientsByStatus)
    .map(([name, value]) => ({ name, value }))
    .sort((a, b) => {
      const unkA = a.name.toLowerCase() === 'unknown'
      const unkB = b.name.toLowerCase() === 'unknown'
      if (unkA !== unkB) return unkA ? 1 : -1
      return b.value - a.value
    })

  const collectionRate = derived.scopedInvoices.length > 0
    ? Math.round((derived.paidInv.length / derived.scopedInvoices.length) * 100)
    : 0

  const servicesCategoryName = (categoryId: unknown) => {
    const categories: { id: unknown; name?: string }[] = data.serviceCategories?.length === undefined
      ? DEFAULT_SERVICE_CATEGORIES : data.serviceCategories
    return categories.find(category => String(category.id) === String(categoryId))?.name ||
      (categoryId == null || categoryId === '' ? 'Uncategorized' : 'Unknown category')
  }
  const fixedPriceAverage = servicePriceAverage(derived.scopedServices, 'fixed')
  const monthlyPriceAverage = servicePriceAverage(derived.scopedServices, 'monthly')

  const monthlyRevBarPoints = derived.monthlyRevenue.map((m: any) => ({
    label: m.month,
    primary: Number(m.revenue) || 0,
    secondary: 0,
    displayValue: formatCurrency(Number(m.revenue) || 0),
    tooltipDetail: `${m.invoices} invoice(s)`,
  }))

  const agingDonutSlices = agingChartData.map((item, idx) => ({
    name: item.name,
    value: Number(item.value) || 0,
    displayValue: formatCurrency(Number(item.value) || 0),
    color: CHART_COLORS[idx % CHART_COLORS.length],
  }))

  const totalInvoicedAmount = derived.scopedInvoices.reduce((sum: number, inv: any) => sum + (Number(inv.amount) || 0), 0)
  const invoiceBreakdownRows = derived.scopedInvoices.slice(0, 10).map((inv: any, idx: number) => {
    const amt = Number(inv.amount) || 0
    const sharePct = totalInvoicedAmount > 0 ? (amt / totalInvoicedAmount) * 100 : 0
    return {
      id: inv.id || `inv-${idx}`,
      name: inv.client || 'Client',
      subtitle: `${inv.doc_id || 'Invoice'} · ${inv.status || 'draft'}`,
      badgeColor: inv.status === 'paid' ? '#10B981' : inv.status === 'overdue' ? '#E03E36' : '#FA6528',
      primaryMetric: formatDate(inv.created || inv.created_at),
      sharePct,
      secondaryMetric: formatCurrency(amt),
    }
  })

  return (
    <div className="space-y-4">
      <ReferencePageHeader
        title="Reports"
        subtitle={activeTab === 'performance'
          ? [reportRows.length + ' reports', getTimeframeOption(dateRange).label].join(' · ')
          : getTimeframeOption(dateRange).label}
        icon={<BarChart3 className="h-5 w-5" />}
        actions={activeTab === 'performance' ? (
          <div className="flex items-center gap-2">
            <Button variant="outline" size="icon" aria-label="Sync reports" disabled={loadingPerf}
              onClick={() => loadPerformanceReports({ showErrorToast: true })}>
              <RefreshCw className={loadingPerf ? 'animate-spin' : ''} />
            </Button>
            {canManageAds && <Button variant="outline" size="sm" onClick={() => setShowUploadModal(true)}><Upload />Analyze ad report</Button>}
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="outline"
              size="icon"
              className="h-8 w-8 shadow-none"
              onClick={() => loadAll()}
              aria-label="Refresh reports"
            >
              <RefreshCw className="h-3.5 w-3.5" />
            </Button>
            <Button
              size="sm"
              className="h-8 text-xs gap-1.5 bg-primary text-primary-foreground hover:bg-primary/90 shadow-none"
              onClick={() =>
                exportCSV(
                  'enterprise_revenue_report',
                  ['Month', 'Revenue', 'Invoices'],
                  derived.monthlyRevenue.map((m: any) => [m.month, m.revenue, m.invoices])
                )
              }
            >
              <Download className="h-3.5 w-3.5" />
              Export CSV
            </Button>
          </div>
        )}
      />

      {loading ? (
        <div className="space-y-4">
          <TableSkeleton rows={3} cols={4} />
          <TableSkeleton rows={5} cols={4} />
        </div>
      ) : (
        <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-4">
          <UnderlineTabs
            activeTab={activeTab}
            onChange={setActiveTab}
            tabs={[
              { id: 'revenue', label: 'Summary', icon: <DollarSign className="h-3.5 w-3.5" /> },
              { id: 'sales', label: 'Sales', icon: <TrendingUp className="h-3.5 w-3.5" /> },
              { id: 'projects', label: 'Projects', icon: <Briefcase className="h-3.5 w-3.5" /> },
              { id: 'finance', label: 'Finance', icon: <BarChart2 className="h-3.5 w-3.5" /> },
              { id: 'clients', label: 'Clients', icon: <Users className="h-3.5 w-3.5" /> },
              { id: 'support', label: 'Support', icon: <LifeBuoy className="h-3.5 w-3.5" /> },
              { id: 'team', label: 'Team', icon: <Users className="h-3.5 w-3.5" /> },
              { id: 'services', label: 'Services', icon: <FileText className="h-3.5 w-3.5" /> },
              { id: 'marketing', label: 'Marketing', icon: <TrendingUp className="h-3.5 w-3.5" /> },
              { id: 'performance', label: 'Performance', icon: <BarChart3 className="h-3.5 w-3.5" />, count: perfReports.length > 0 ? perfReports.length : undefined },
            ]}
          />

          <FilterRibbon
            filters={
              <Select value={dateRange} onValueChange={setDateRange}>
                <SelectTrigger className="h-8 w-40 text-xs border-border bg-card shadow-none">
                  <Calendar className="h-3.5 w-3.5 mr-1.5 text-muted-foreground" />
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {TIMEFRAME_OPTIONS.map(r => (
                    <SelectItem key={r.value} value={r.value}>{r.label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            }
          />

          {/* ── REVENUE (REFERENCE SUMMARY) ── */}
          <TabsContent value="revenue" className="space-y-4 mt-0">
            <HeroKpiStrip
              items={[
                { id: 'rev-total', label: 'Payments Received', value: formatCurrency(derived.totalRevenue), subtext: 'Excludes payments without a date', icon: <DollarSign className="h-3.5 w-3.5" /> },
                { id: 'rev-out', label: 'Outstanding', value: formatCurrency(derived.outstandingRev), delta: derived.outstandingRev > 0 ? 'Unpaid balance' : 'Zero balance', deltaTone: derived.outstandingRev > 0 ? 'negative' : 'positive', icon: <Calendar className="h-3.5 w-3.5" /> },
                { id: 'rev-inv', label: 'Invoices Issued', value: derived.scopedInvoices.length, subtext: `${derived.paidInv.length} paid invoices`, icon: <FileText className="h-3.5 w-3.5" /> },
                { id: 'rev-rate', label: 'Invoices Paid by Count', value: derived.scopedInvoices.length ? `${collectionRate}%` : '—', subtext: `${derived.paidInv.length} of ${derived.scopedInvoices.length} issued invoices`, icon: <TrendingUp className="h-3.5 w-3.5" /> },
              ]}
            />

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
              <StackedBarCard
                className="lg:col-span-8"
                title={dateRange === '7' || dateRange === 'mtd' || dateRange === '30' ? 'Revenue by period' : 'Revenue by month'}
                subtitle={`${formatCurrency(derived.totalRevenue)} collected across ${derived.paidInPeriod.length} paid invoices (${getTimeframeOption(dateRange).label})`}
                primaryLabel="Paid Revenue"
                data={monthlyRevBarPoints}
                valueFormatter={(v) => formatCurrency(v)}
              />
              <DonutDistributionCard
                className="lg:col-span-4"
                title="Receivables aging"
                centerValue={formatCurrency(derived.outstandingRev)}
                centerLabel="Outstanding"
                slices={agingDonutSlices}
              />
            </div>

            <BreakdownTableCard
              title="Invoice & client breakdown"
              colHeaders={['Client · Invoice', 'Issued Date', 'Share of Total', 'Amount']}
              rows={invoiceBreakdownRows}
              totalRow={{
                label: 'Total',
                primaryMetric: `${derived.scopedInvoices.slice(0, 10).length} recent`,
                sharePct: '100%',
                secondaryMetric: formatCurrency(totalInvoicedAmount),
              }}
              rightSlot={
                <Button
                  variant="outline"
                  size="sm"
                  className="h-7 text-xs gap-1.5 shadow-none"
                  onClick={() =>
                    exportCSV(
                      'revenue_report',
                      ['Period', 'Revenue (₹)', 'Invoice Count'],
                      derived.monthlyRevenue.map(m => [m.month, m.revenue, m.invoices])
                    )
                  }
                >
                  <Download className="h-3.5 w-3.5" />
                  Export
                </Button>
              }
            />
          </TabsContent>

          {/* ── SALES ── */}
          <TabsContent value="sales" className="space-y-6">
            <ReportHeader
              title="Sales Pipeline Report"
              description={`CRM records by status and business type (${getTimeframeOption(dateRange).label}).`}
              onExport={() => exportCSV('sales_report',
                ['Client', 'Business', 'Status', 'City'],
                derived.scopedClients.map((c: any) => [c.name, c.business, c.status, c.city || ''])
              )}
            />
            <HeroKpiStrip
              items={[
                { id: 'sales-total', label: 'CRM Records', value: derived.scopedClients.length, icon: <Users className="h-3.5 w-3.5" /> },
                { id: 'sales-active', label: 'Active Clients', value: derived.scopedClients.filter((c: any) => c.status === 'active').length, delta: 'Active roster', deltaTone: 'positive', icon: <CheckCircle2 className="h-3.5 w-3.5" /> },
                { id: 'sales-won', label: 'Won Deals', value: derived.scopedClients.filter((c: any) => c.status === 'won').length, deltaTone: 'positive', icon: <TrendingUp className="h-3.5 w-3.5" /> },
                { id: 'sales-lost', label: 'Lost Deals', value: derived.scopedClients.filter((c: any) => c.status === 'lost').length, deltaTone: 'neutral', icon: <XCircle className="h-3.5 w-3.5" /> },
              ]}
            />
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <DonutDistributionCard
                title="CRM Records by Status"
                centerValue={String(derived.scopedClients.length)}
                centerLabel="Total records"
                slices={clientStatusData.map((entry: { name: string; value: number }, index: number) => ({
                  name: entry.name,
                  value: entry.value,
                  displayValue: String(entry.value),
                  color: CHART_COLORS[index % CHART_COLORS.length],
                }))}
              />
              <Card className="bg-card border-border/50">
                <CardHeader className="pb-2">
                  <CardTitle className="text-sm font-semibold text-gold">CRM Records by Business Type</CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="space-y-2.5 mt-2">
                    {Object.entries(
                      derived.scopedClients.reduce((acc: any, c: any) => {
                        const type = c.type || 'Other'
                        acc[type] = (acc[type] || 0) + 1
                        return acc
                      }, {})
                    ).sort(([, a]: any, [, b]: any) => b - a).slice(0, 7).map(([type, count]: any) => (
                      <div key={type} className="flex items-center gap-2">
                        <span className="text-xs w-36 truncate text-muted-foreground">{type}</span>
                        <div className="flex-1 bg-muted/30 rounded-full h-1.5 overflow-hidden">
                          <div className="h-full bg-gold rounded-full" style={{ width: `${derived.scopedClients.length > 0 ? Math.min((count / derived.scopedClients.length) * 100, 100) : 0}%` }} />
                        </div>
                        <span className="text-xs font-semibold w-6 text-right">{count}</span>
                      </div>
                    ))}
                  </div>
                </CardContent>
              </Card>
            </div>
          </TabsContent>

          {/* ── PROJECTS ── */}
          <TabsContent value="projects" className="space-y-6">
            <ReportHeader
              title="Projects Performance Report"
              description={`Delivery tracking, budget analysis, and project health overview (${getTimeframeOption(dateRange).label}).`}
              onExport={() => exportCSV('projects_report',
                ['Title', 'Client', 'Status', 'Progress %', 'Budget (₹)', 'Spent (₹)'],
                derived.scopedProjects.map((p: any) => [p.title, p.client, p.status, p.progress, p.budget, p.spent])
              )}
            />
            <HeroKpiStrip
              items={[
                { id: 'proj-active', label: 'Active Projects', value: derived.activeProjects, deltaTone: 'positive', icon: <Briefcase className="h-3.5 w-3.5" /> },
                { id: 'proj-comp', label: 'Completed', value: derived.completedProjects, icon: <CheckCircle2 className="h-3.5 w-3.5" /> },
                { id: 'proj-budg', label: 'Total Budget', value: formatCurrency(derived.totalBudget), icon: <DollarSign className="h-3.5 w-3.5" /> },
                { id: 'proj-spent', label: 'Total Spent', value: formatCurrency(derived.totalSpent), icon: <TrendingUp className="h-3.5 w-3.5" /> },
              ]}
            />
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <DonutDistributionCard
                title="Projects by Status"
                centerValue={String(derived.projectsByStatus.reduce((sum: number, entry: { value: number }) => sum + entry.value, 0))}
                centerLabel="Total projects"
                slices={derived.projectsByStatus.map((entry: { name: string; value: number }, index: number) => ({
                  name: entry.name,
                  value: entry.value,
                  displayValue: String(entry.value),
                  color: CHART_COLORS[index % CHART_COLORS.length],
                }))}
              />
              <Card className="bg-card border-border/50">
                <CardHeader className="pb-2">
                  <CardTitle className="text-sm font-semibold text-gold">Budget vs Spent — Top Projects</CardTitle>
                </CardHeader>
                <CardContent>
                  <ResponsiveContainer width="100%" height={220}>
                    <BarChart data={derived.scopedProjects.slice(0, 6).map((p: any) => ({ name: p.title?.slice(0, 12) || 'Project', budget: p.budget || 0, spent: p.spent || 0 }))}>
                      <CartesianGrid strokeDasharray="3 3" className="stroke-border/40" />
                      <XAxis dataKey="name" tick={{ fontSize: 9, fill: 'hsl(var(--muted-foreground))' }} />
                      <YAxis tick={{ fontSize: 9, fill: 'hsl(var(--muted-foreground))' }} tickFormatter={v => `₹${(v / 1000).toFixed(0)}k`} />
                      <Tooltip formatter={(v) => formatCurrency(Number(v ?? 0))} contentStyle={{ background: 'hsl(var(--card))', border: '1px solid hsl(var(--border))', borderRadius: 8, fontSize: 11 }} />
                      <Bar dataKey="budget" name="Budget" fill="#D4AF37" radius={[4, 4, 0, 0]} />
                      <Bar dataKey="spent" name="Spent" fill="#34d399" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </CardContent>
              </Card>
            </div>
            {/* Project table */}
            <Card className="bg-card border-border/50">
              <CardHeader className="pb-2">
                <CardTitle className="text-sm font-semibold text-gold">Project Register</CardTitle>
              </CardHeader>
              <CardContent>
                <Table className="text-xs min-w-[700px]">
                  <TableHeader>
                    <TableRow className="border-b border-border/60 text-muted-foreground hover:bg-transparent">
                      <TableHead className="py-2 px-3 h-auto text-left font-semibold text-xs">Project</TableHead>
                      <TableHead className="py-2 px-3 h-auto text-left font-semibold text-xs">Client</TableHead>
                      <TableHead className="py-2 px-3 h-auto text-center font-semibold text-xs">Status</TableHead>
                      <TableHead className="py-2 px-3 h-auto text-right font-semibold text-xs">Progress</TableHead>
                      <TableHead className="py-2 px-3 h-auto text-right font-semibold text-xs">Budget</TableHead>
                      <TableHead className="py-2 px-3 h-auto text-right font-semibold text-xs">Spent</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody className="divide-y divide-border/30">
                    {derived.scopedProjects.slice(0, 10).map((p: any) => (
                      <TableRow key={p.id} className="hover:bg-muted/10">
                        <TableCell className="py-2.5 px-3 font-medium text-foreground">{p.title}</TableCell>
                        <TableCell className="py-2.5 px-3 text-muted-foreground">{p.client}</TableCell>
                        <TableCell className="py-2.5 px-3 text-center">
                          <Badge className={`text-[9px] capitalize ${p.status === 'active' ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20' : p.status === 'completed' ? 'bg-blue-500/10 text-blue-400 border-blue-500/20' : 'bg-amber-500/10 text-amber-400 border-amber-500/20'}`}>
                            {p.status}
                          </Badge>
                        </TableCell>
                        <TableCell className="py-2.5 px-3 text-right">
                          <div className="flex items-center justify-end gap-2">
                            <Progress value={p.progress || 0} className="w-16 h-1.5 bg-muted/40" />
                            <span className="font-semibold">{p.progress || 0}%</span>
                          </div>
                        </TableCell>
                        <TableCell className="py-2.5 px-3 text-right text-gold font-semibold">{formatCurrency(Number(p.budget) || 0)}</TableCell>
                        <TableCell className="py-2.5 px-3 text-right text-muted-foreground">{formatCurrency(Number(p.spent) || 0)}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </CardContent>
            </Card>
          </TabsContent>

          {/* ── FINANCE ── */}
          <TabsContent value="finance" className="space-y-6">
            <ReportHeader
              title="Financial Report"
              description={`Profit & loss summary, expense breakdown, and salary cost analysis (${getTimeframeOption(dateRange).label}).`}
              onExport={() => exportCSV('finance_report',
                ['Category', 'Revenue (₹)', 'Expenses (₹)', 'Salaries (₹)', 'Net Profit (₹)'],
                [['Total', derived.totalRevenue, derived.totalExpenses, derived.totalSalaries, derived.netProfit]]
              )}
            />
            <HeroKpiStrip
              items={[
                { id: 'fin-rev', label: 'Total Revenue', value: formatCurrency(derived.totalRevenue), deltaTone: 'positive', icon: <DollarSign className="h-3.5 w-3.5" /> },
                { id: 'fin-exp', label: 'Total Expenses', value: formatCurrency(derived.totalExpenses), icon: <BarChart2 className="h-3.5 w-3.5" /> },
                { id: 'fin-sal', label: 'Salary Cost', value: formatCurrency(derived.totalSalaries), icon: <Users className="h-3.5 w-3.5" /> },
                { id: 'fin-net', label: 'Net Profit', value: formatCurrency(derived.netProfit), delta: derived.netProfit >= 0 ? 'Positive margin' : 'Deficit', deltaTone: derived.netProfit >= 0 ? 'positive' : 'negative', icon: <TrendingUp className="h-3.5 w-3.5" /> },
              ]}
            />
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <Card className="bg-card border-border/50">
                <CardHeader className="pb-2">
                  <CardTitle className="text-sm font-semibold text-gold">P&L Summary</CardTitle>
                </CardHeader>
                <CardContent>
                  <ResponsiveContainer width="100%" height={220}>
                    <BarChart data={[
                      { name: 'Revenue', value: derived.totalRevenue, fill: '#34d399' },
                      { name: 'Expenses', value: derived.totalExpenses, fill: '#f87171' },
                      { name: 'Salaries', value: derived.totalSalaries, fill: '#60a5fa' },
                      { name: 'Net Profit', value: Math.max(0, derived.netProfit), fill: '#D4AF37' },
                    ]}>
                      <CartesianGrid strokeDasharray="3 3" className="stroke-border/40" />
                      <XAxis dataKey="name" tick={{ fontSize: 10, fill: 'hsl(var(--muted-foreground))' }} />
                      <YAxis tick={{ fontSize: 10, fill: 'hsl(var(--muted-foreground))' }} tickFormatter={v => `₹${(v / 1000).toFixed(0)}k`} />
                      <Tooltip formatter={(v) => formatCurrency(Number(v ?? 0))} contentStyle={{ background: 'hsl(var(--card))', border: '1px solid hsl(var(--border))', borderRadius: 8, fontSize: 11 }} />
                      <Bar dataKey="value" name="Amount" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </CardContent>
              </Card>
              <DonutDistributionCard
                title="Expense by Category"
                centerValue={formatCurrency(expenseChartData.reduce((sum, entry) => sum + entry.value, 0))}
                centerLabel="Total expenses"
                slices={expenseChartData.map((entry: { name: string; value: number }, index: number) => ({
                  name: entry.name,
                  value: entry.value,
                  displayValue: formatCurrency(entry.value),
                  color: CHART_COLORS[index % CHART_COLORS.length],
                }))}
              />
            </div>
          </TabsContent>

          {/* ── CLIENTS ── */}
          <TabsContent value="clients" className="space-y-6">
            <ReportHeader
              title="Client Report"
              description={`Client acquisition, retention, and account health analysis (${getTimeframeOption(dateRange).label}).`}
              onExport={() => exportCSV('client_report',
                ['Name', 'Business', 'Type', 'Status', 'City', 'GST'],
                derived.scopedClients.map((c: any) => [c.name, c.business, c.type, c.status, c.city || '', c.gst || ''])
              )}
            />
            <HeroKpiStrip
              items={[
                { id: 'cli-total', label: 'Total Clients', value: derived.scopedClients.length, icon: <Users className="h-3.5 w-3.5" /> },
                { id: 'cli-active', label: 'Active', value: derived.scopedClients.filter((c: any) => c.status === 'active').length, deltaTone: 'positive', icon: <CheckCircle2 className="h-3.5 w-3.5" /> },
                { id: 'cli-won', label: 'Won', value: derived.scopedClients.filter((c: any) => c.status === 'won').length, icon: <TrendingUp className="h-3.5 w-3.5" /> },
                { id: 'cli-lost', label: 'Lost', value: derived.scopedClients.filter((c: any) => c.status === 'lost').length, icon: <XCircle className="h-3.5 w-3.5" /> },
              ]}
            />
            <Card className="bg-card border-border/50">
              <CardHeader className="pb-2">
                <CardTitle className="text-sm font-semibold text-gold">Client Directory</CardTitle>
              </CardHeader>
              <CardContent>
                <Table className="text-xs min-w-[700px]">
                  <TableHeader>
                    <TableRow className="border-b border-border/60 text-muted-foreground hover:bg-transparent">
                      <TableHead className="py-2 px-3 h-auto text-left font-semibold text-xs">Client</TableHead>
                      <TableHead className="py-2 px-3 h-auto text-left font-semibold text-xs">Business</TableHead>
                      <TableHead className="py-2 px-3 h-auto text-left font-semibold text-xs">Type</TableHead>
                      <TableHead className="py-2 px-3 h-auto text-center font-semibold text-xs">Status</TableHead>
                      <TableHead className="py-2 px-3 h-auto text-left font-semibold text-xs">City</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody className="divide-y divide-border/30">
                    {derived.scopedClients.map((c: any) => (
                      <TableRow key={c.id} className="hover:bg-muted/10">
                        <TableCell className="py-2.5 px-3 font-medium text-foreground">{c.name}</TableCell>
                        <TableCell className="py-2.5 px-3 text-muted-foreground">{c.business}</TableCell>
                        <TableCell className="py-2.5 px-3 text-muted-foreground">{c.type}</TableCell>
                        <TableCell className="py-2.5 px-3 text-center">
                          <Badge variant="outline" className={`text-[9px] capitalize ${c.status === 'active' ? 'text-emerald-400 border-emerald-500/20' : c.status === 'won' ? 'text-gold border-gold/20' : c.status === 'lost' ? 'text-red-400 border-red-500/20' : 'text-blue-400 border-blue-500/20'}`}>
                            {c.status}
                          </Badge>
                        </TableCell>
                        <TableCell className="py-2.5 px-3 text-muted-foreground">{c.city || '—'}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </CardContent>
            </Card>
          </TabsContent>

          {/* ── SUPPORT ── */}
          <TabsContent value="support" className="space-y-6">
            <ReportHeader
              title="Support Report"
              description={`Client support tickets grouped by the date opened (${getTimeframeOption(dateRange).label}).`}
              onExport={() => exportCSV('support_report',
                ['Title', 'Client', 'Status', 'Priority', 'Date'],
                derived.scopedTickets.map((t: any) => [t.title, t.client_id, t.status || 'open', t.priority || 'medium', formatDate(t.created_at)])
              )}
            />
            <HeroKpiStrip
              items={[
                { id: 'sup-total', label: 'Total Tickets', value: derived.scopedTickets.length, icon: <LifeBuoy className="h-3.5 w-3.5" /> },
                { id: 'sup-open', label: 'Open', value: derived.openTickets, deltaTone: derived.openTickets > 0 ? 'negative' : 'positive', icon: <Calendar className="h-3.5 w-3.5" /> },
                { id: 'sup-res', label: 'Done', value: derived.resolvedTickets, deltaTone: 'positive', icon: <CheckCircle2 className="h-3.5 w-3.5" /> },
                { id: 'sup-rate', label: 'Done Rate', value: `${derived.scopedTickets.length > 0 ? Math.round((derived.resolvedTickets / derived.scopedTickets.length) * 100) : 0}%`, icon: <TrendingUp className="h-3.5 w-3.5" /> },
              ]}
            />
            <Card className="bg-card border-border/50">
              <CardHeader className="pb-2">
                <CardTitle className="text-sm font-semibold text-gold">Recent Support Tickets</CardTitle>
              </CardHeader>
              <CardContent>
                <Table className="text-xs min-w-[700px]">
                  <TableHeader>
                    <TableRow className="border-b border-border/60 text-muted-foreground hover:bg-transparent">
                      <TableHead className="py-2 px-3 h-auto text-left font-semibold text-xs">Title</TableHead>
                      <TableHead className="py-2 px-3 h-auto text-left font-semibold text-xs">Client</TableHead>
                      <TableHead className="py-2 px-3 h-auto text-center font-semibold text-xs">Status</TableHead>
                      <TableHead className="py-2 px-3 h-auto text-center font-semibold text-xs">Priority</TableHead>
                      <TableHead className="py-2 px-3 h-auto text-left font-semibold text-xs">Date</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody className="divide-y divide-border/30">
                    {derived.scopedTickets.slice(0, 15).map((t: any) => (
                      <TableRow key={t.id} className="hover:bg-muted/10">
                        <TableCell className="py-2.5 px-3 font-medium text-foreground max-w-48 truncate">{t.title}</TableCell>
                        <TableCell className="py-2.5 px-3 text-muted-foreground">{t.client_id}</TableCell>
                        <TableCell className="py-2.5 px-3 text-center">
                          <Badge variant="outline" className={`text-[9px] capitalize ${finished(t) ? 'text-emerald-400 border-emerald-500/20' : 'text-amber-400 border-amber-500/20'}`}>
                            {t.status || 'open'}
                          </Badge>
                        </TableCell>
                        <TableCell className="py-2.5 px-3 text-center">
                          <Badge variant="outline" className={`text-[9px] capitalize ${t.priority === 'urgent' ? 'text-red-400 border-red-500/20' : t.priority === 'high' ? 'text-amber-400 border-amber-500/20' : 'text-muted-foreground border-slate-500/20'}`}>
                            {t.priority || 'medium'}
                          </Badge>
                        </TableCell>
                        <TableCell className="py-2.5 px-3 text-muted-foreground">{formatDate(t.created_at)}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </CardContent>
            </Card>
          </TabsContent>

          {/* ── TEAM ── */}
          <TabsContent value="team" className="space-y-6">
            <ReportHeader
              title="Team Report"
              description={`Staff directory, roles, and project allocation overview (${getTimeframeOption(dateRange).label}).`}
              onExport={() => exportCSV('team_report',
                ['Name', 'Email', 'Role', 'Status', 'Joined Date'],
                derived.scopedTeam.map((t: any) => [t.name, t.email, t.role, t.status, t.joined])
              )}
            />
            <HeroKpiStrip
              items={[
                { id: 'team-total', label: 'Total Members', value: derived.scopedTeam.length, icon: <Users className="h-3.5 w-3.5" /> },
                { id: 'team-active', label: 'Active Status', value: derived.scopedTeam.filter((t: any) => t.status === 'active').length, deltaTone: 'positive', icon: <CheckCircle2 className="h-3.5 w-3.5" /> },
                { id: 'team-avg', label: 'Average Base Salary', value: formatCurrency(derived.scopedSalaries.reduce((acc: number, curr: any) => acc + (Number(curr.base_salary) || 0), 0) / (derived.scopedSalaries.length || 1)), icon: <DollarSign className="h-3.5 w-3.5" /> },
                { id: 'team-payroll', label: 'Total Payroll', value: formatCurrency(derived.totalSalaries), icon: <BarChart2 className="h-3.5 w-3.5" /> },
              ]}
            />
            <Card className="bg-card border-border/50">
              <CardHeader className="pb-2">
                <CardTitle className="text-sm font-semibold text-gold">Staff Members Directory</CardTitle>
              </CardHeader>
              <CardContent>
                <Table className="text-xs min-w-[700px]">
                  <TableHeader>
                    <TableRow className="border-b border-border/60 text-muted-foreground hover:bg-transparent">
                      <TableHead className="py-2 px-3 h-auto text-left font-semibold text-xs">Name</TableHead>
                      <TableHead className="py-2 px-3 h-auto text-left font-semibold text-xs">Email</TableHead>
                      <TableHead className="py-2 px-3 h-auto text-left font-semibold text-xs">Role / Position</TableHead>
                      <TableHead className="py-2 px-3 h-auto text-center font-semibold text-xs">Status</TableHead>
                      <TableHead className="py-2 px-3 h-auto text-left font-semibold text-xs">Joined Date</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody className="divide-y divide-border/30">
                    {derived.scopedTeam.map((t: any) => (
                      <TableRow key={t.id} className="hover:bg-muted/10">
                        <TableCell className="py-2.5 px-3 font-medium text-foreground">{t.name}</TableCell>
                        <TableCell className="py-2.5 px-3 text-muted-foreground">{t.email}</TableCell>
                        <TableCell className="py-2.5 px-3 text-muted-foreground">
                          <Badge variant="outline" className="text-[10px] border-gold/25 text-gold bg-gold/5">{t.role || 'Staff'}</Badge>
                        </TableCell>
                        <TableCell className="py-2.5 px-3 text-center">
                          <Badge variant="outline" className={`text-[9px] capitalize ${t.status === 'active' ? 'text-emerald-400 border-emerald-500/20' : 'text-muted-foreground border-slate-500/20'}`}>
                            {t.status || 'active'}
                          </Badge>
                        </TableCell>
                        <TableCell className="py-2.5 px-3 text-muted-foreground">{formatDate(t.joined)}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </CardContent>
            </Card>
          </TabsContent>

          {/* ── SERVICES ── */}
          <TabsContent value="services" className="space-y-6">
            <ReportHeader
              title="Services Catalog Report"
              description={`Review of service listings, base pricing, and categories (${getTimeframeOption(dateRange).label}).`}
              onExport={() => exportCSV('services_report',
                ['Service Name', 'Category', 'Pricing model', 'Base Price (₹)', 'Status'],
                derived.scopedServices.map((s: any) => [s.name, servicesCategoryName(s.cat_id), servicePricingLabel(s.pricing), s.base_price, s.status])
              )}
            />
            <HeroKpiStrip
              items={[
                { id: 'srv-total', label: 'Listed Services', value: derived.scopedServices.length, icon: <FileText className="h-3.5 w-3.5" /> },
                { id: 'srv-active', label: 'Active Services', value: derived.scopedServices.filter((s: any) => s.status === 'active').length, deltaTone: 'positive', icon: <CheckCircle2 className="h-3.5 w-3.5" /> },
                { id: 'srv-avg-fixed', label: 'Avg. One-time Base Price', value: fixedPriceAverage === null ? '—' : formatCurrency(fixedPriceAverage), icon: <DollarSign className="h-3.5 w-3.5" /> },
                { id: 'srv-avg-monthly', label: 'Avg. Monthly Base Price', value: monthlyPriceAverage === null ? '—' : formatCurrency(monthlyPriceAverage), icon: <DollarSign className="h-3.5 w-3.5" /> },
              ]}
            />
            <Card className="bg-card border-border/50">
              <CardHeader className="pb-2">
                <CardTitle className="text-sm font-semibold text-gold">Listed Services Directory</CardTitle>
              </CardHeader>
              <CardContent>
                <Table className="text-xs min-w-[700px]">
                  <TableHeader>
                    <TableRow className="border-b border-border/60 text-muted-foreground hover:bg-transparent">
                      <TableHead className="py-2 px-3 h-auto text-left font-semibold text-xs">Service Name</TableHead>
                      <TableHead className="py-2 px-3 h-auto text-left font-semibold text-xs">Category</TableHead>
                      <TableHead className="py-2 px-3 h-auto text-left font-semibold text-xs">Pricing Model</TableHead>
                      <TableHead className="py-2 px-3 h-auto text-right font-semibold text-xs">Base Price</TableHead>
                      <TableHead className="py-2 px-3 h-auto text-center font-semibold text-xs">Status</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody className="divide-y divide-border/30">
                    {derived.scopedServices.map((s: any) => (
                      <TableRow key={s.id} className="hover:bg-muted/10">
                        <TableCell className="py-2.5 px-3 font-medium text-foreground">{s.name}</TableCell>
                        <TableCell className="py-2.5 px-3 text-muted-foreground">{servicesCategoryName(s.cat_id)}</TableCell>
                        <TableCell className="py-2.5 px-3 text-muted-foreground capitalize">{servicePricingLabel(s.pricing)}</TableCell>
                        <TableCell className="py-2.5 px-3 text-right font-semibold text-gold">{s.base_price == null || s.base_price === '' ? '—' : `${formatCurrency(s.base_price)}${s.pricing === 'monthly' ? ' / mo' : ''}`}</TableCell>
                        <TableCell className="py-2.5 px-3 text-center">
                          <Badge variant="outline" className={`text-[9px] capitalize ${s.status === 'active' ? 'text-emerald-400 border-emerald-500/20' : 'text-muted-foreground border-slate-500/20'}`}>
                            {s.status || 'active'}
                          </Badge>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </CardContent>
            </Card>
          </TabsContent>

          {/* ── MARKETING ── */}
          <TabsContent value="marketing" className="space-y-6">
            <ReportHeader title="Marketing & Campaigns"
              description="Open a client to view all reconciled performance. The CSV lists individual sources, which may overlap."
              onExport={() => exportCSV('marketing_sources',
                ['Report','Client','Platform','Currency','Spend','Results','Leads','Cost per result','Status'],
                scopedPerfReports.map(r => [r.report_name.replace(/^[=+@-]/,"'$&"),(r.client?.name||'Unassigned').replace(/^[=+@-]/,"'$&"),r.platform,r.currency,
                  r.summary_metrics?.spend ?? '',r.summary_metrics?.results ?? '',r.summary_metrics?.leads ?? '',
                  r.summary_metrics?.cpr ?? '',r.published_to_client ? 'Published' : 'Draft']))} />
            <Card className="divide-y">
              {!byClient.length && <p className="p-5 text-sm">No campaign reports in this period.</p>}
              {byClient.map(r => <Link href={'/reports/'+encodeURIComponent(r.id)+'?from=marketing'} key={r.client_id} className="flex items-center justify-between gap-3 p-4 hover:bg-muted">
                <strong>{r.client?.business || r.client?.name || r.report_name}</strong>
                <span className="text-sm text-muted-foreground">View Showcase →</span>
              </Link>)}
            </Card>
          </TabsContent>

          {/* ── PERFORMANCE & ADS REPORTS ── */}
          <TabsContent value="performance" className="space-y-4">
            {loadingPerf && !reportRows.length ? <TableSkeleton rows={6} cols={5} /> : (
              <DataTable
                data={reportRows}
                filters={reportFilters}
                onFiltersChange={setReportFilters}
                exportFileName="campaign_reports"
                searchKeys={['report_name', 'clientName', 'business']}
                searchPlaceholder="Search reports by name or client…"
                emptyTitle="No campaign reports found"
                emptyDescription="Check the date range and filters or upload a campaign report."
                tabletColumns={['report_name', 'clientName', 'visibility', 'spend', 'actions']}
                compact={row => ({
                  title: row.report_name,
                  subtitle: [row.clientName, formatDate(row.period_end || row.created_at)].join(' · '),
                  value: row.spend == null ? '—' : formatters.inr2(row.spend,row.currency),
                  status: row.visibility,
                })}
                filterDefs={[
                  { key: 'visibility', label: 'Status', options: [
                    { label: 'Published', value: 'Published' }, { label: 'Draft', value: 'Draft' },
                  ] },
                  { key: 'client_id', label: 'Client', options: crmClients.map(c => ({
                    value: c.id, label: c.business ? c.name + ' (' + c.business + ')' : c.name,
                  })) },
                  { key: 'platform', label: 'Platform', options: [
                    ...Object.entries(networks).map(([value, network]) => ({ value, label: network.name })),
                    { label: 'Mixed', value: 'mixed' },
                  ] },
                ]}
                columns={[
                  { header: 'Report', accessor: 'report_name', sortable: true, cell: r => (
                    <div className="max-w-[240px]">
                      <Link className="block truncate font-semibold hover:underline" title={r.report_name} href={`/reports/${r.id}`}>{r.report_name}</Link>
                      <p title={r.file_name} className="truncate text-[11px] text-muted-foreground">
                        {r.period_start && r.period_end ? r.period_start + ' – ' + r.period_end : formatDate(r.created_at)}
                        {r.file_name && ' · ' + r.file_name}
                      </p>
                    </div>
                  ) },
                  { header: 'Client', accessor: 'clientName', sortable: true, cell: r => (
                    <div className="flex items-center gap-2">
                      <span className="grid size-6 shrink-0 place-items-center rounded-full bg-accent text-[11px] font-semibold">{r.clientName[0]}</span>
                      <div>{r.clientName}<p className="text-[11px] text-muted-foreground">{r.business}</p></div>
                    </div>
                  ) },
                  { header: 'Platform', accessor: 'platform', cell: r => <Badge variant="secondary" className="capitalize">{r.platform}</Badge> },
                  { header: 'Impressions', accessor: 'impressions', sortable: true, className: 'text-right', cell: r => r.impressions == null ? '—' : formatters.int(r.impressions) },
                  { header: 'Clicks / CTR', accessor: 'clicks', className: 'text-right', cell: r => (
                    <div>{r.clicks == null ? '—' : formatters.int(r.clicks)}<p className="text-[11px] text-muted-foreground">{r.clickRate == null ? '' : Number(r.clickRate).toFixed(2)+'%'}</p></div>
                  ) },
                  { header: 'ROAS', accessor: 'roas', className: 'text-right', cell: r => r.roas != null ? r.roas.toFixed(2) + 'x' : '–' },
                  { header: 'Status', accessor: 'visibility', sortable: true, cell: r => (
                    <button type="button" disabled={!canManageAds || togglingReportId === r.id}
                      onClick={() => handleTogglePublish(r.id, r.published_to_client, r.report_name)}
                      title="Toggle publication in the client portal">
                      {togglingReportId === r.id ? <Loader2 className="size-4 animate-spin" /> : <StatusPill status={r.visibility} />}
                    </button>
                  ) },
                  { header: 'Spend', accessor: 'spend', sortable: true, className: 'text-right', cell: r => <strong>{r.spend == null ? '—' : formatters.inr2(r.spend,r.currency)}</strong> },
                  { header: 'Actions', accessor: 'actions', className: 'text-right', cell: r => (
                      <div className="flex items-center justify-end gap-1">
                        {canManageAds && <Button variant="ghost" size="sm" onClick={()=>{setReplaceSource({id:r.id,name:r.report_name,clientId:r.client_id});setShowUploadModal(true)}}>Replace</Button>}
                        <Button
                          variant="ghost"
                          size="sm"
                          asChild
                          className="h-7 text-xs px-2 gap-1 text-foreground hover:bg-muted"
                          title="View summary"
                        >
                          <Link href={`/reports/${r.id}`}>
                            <Eye className="h-3.5 w-3.5" />
                            <span className="sr-only">View summary for {r.clientName}</span>
                          </Link>
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-7 w-7 text-muted-foreground hover:text-foreground"
                          title="Download raw file"
                          onClick={async () => {
                            try {
                              const { downloadAuthorizedFile } = await import('@/lib/download-helper')
                              await downloadAuthorizedFile(`/api/ads/reports/${r.id}/download`, r.file_name || `${r.report_name}.xlsx`)
                            } catch (err: any) {
                              toast({ title: 'Download Failed', description: err?.message || 'Unable to download report.', variant: 'destructive' })
                            }
                          }}
                        >
                          <Download className="h-3.5 w-3.5" />
                        </Button>
                        {canManageAds && (
                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={() => setDeleteTarget(r)}
                            className="h-7 w-7 text-destructive/80 hover:text-destructive hover:bg-destructive/10"
                            title="Archive report"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        )}
                      </div>
                  ) },
                ]}
              />
            )}
            <p className="text-sm text-muted-foreground">{reportRows.length} sources · {reportRows.filter(r=>r.published_to_client).length} published. Open Showcase for reconciled totals.</p>
          </TabsContent>
        </Tabs>
      )}

      {/* Performance Report Upload Modal */}
      <UploadReportModal
        replaceReport={replaceSource}
        open={showUploadModal}
        onOpenChange={value=>{setShowUploadModal(value); if(!value)setReplaceSource(null)}}
        defaultClientId={perfClientFilter !== 'all' ? perfClientFilter : ''}
        onSuccess={async (newReport, single) => {
          if (newReport) {
            setPerfReports(prev => [newReport, ...prev.filter(r => r.id !== newReport.id && r.id !== replaceSource?.id)])
          }
          const { invalidateCache } = await import('@/lib/data-cache')
          invalidateCache('reports_perf')
          if (single && newReport?.id) router.push('/reports/' + encodeURIComponent(newReport.id))
          else loadPerformanceReports({ keepReport: newReport })
        }}
      />

      {/* Delete Report Confirmation Dialog */}
      <Dialog open={!!deleteTarget} onOpenChange={(open) => !open && setDeleteTarget(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="text-base font-bold flex items-center gap-2 text-destructive">
              <Trash2 className="h-4 w-4" /> Archive Performance Report
            </DialogTitle>
            <DialogDescription className="text-xs">
              Archive <span className="font-semibold text-foreground">{deleteTarget?.report_name}</span>? It will leave active analytics and the client portal. Versioned originals stay private.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="pt-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setDeleteTarget(null)}
              disabled={deletingReport}
              className="text-xs"
            >
              Cancel
            </Button>
            <Button
              variant="destructive"
              size="sm"
              onClick={handleDeleteReport}
              disabled={deletingReport}
              className="text-xs font-bold gap-1.5"
            >
              {deletingReport ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Trash2 className="h-3.5 w-3.5" />}
              Confirm Archive
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

    </div>
  )
}

export default function ReportsPage() {
  return (
    <Suspense fallback={<div className="p-8 space-y-4"><TableSkeleton rows={3} cols={4} /><TableSkeleton rows={5} cols={4} /></div>}>
      <ReportsPageContent />
    </Suspense>
  )
}
