'use client'
import { useState, useEffect, useMemo, Suspense } from 'react'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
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
import { HeroKpiStrip } from '@/components/ui/hero-kpi-strip'
import { ReferencePageHeader, UnderlineTabs, FilterRibbon } from '@/components/ui/reference-header'
import { StackedBarCard, DonutDistributionCard } from '@/components/ui/reference-charts'
import { BreakdownTableCard } from '@/components/ui/breakdown-table-card'
import { TableSkeleton } from '@/components/ui/skeletons'
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from '@/components/ui/table'
import { Progress } from '@/components/ui/progress'
import { supabase, isSupabaseConfigured } from '@/lib/supabase'
import { formatCurrency, formatDate } from '@/lib/utils'
import { useToast } from '@/hooks/use-toast'
import { usePermissions } from '@/hooks/use-permissions'
import { useCRMClients } from '@/hooks/use-crm-clients'
import { UploadReportModal } from '@/components/ads/upload-report-modal'
import type { AdsReportRecord } from '@/lib/ads/types'
import { formatters } from '@/lib/ads/aggregator'

import {
  BarChart, Bar, LineChart, Line, PieChart, Pie, Cell,
  AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer
} from 'recharts'
import {
  Download, TrendingUp, DollarSign, Briefcase, Users, LifeBuoy,
  FileText, BarChart2, Printer, RefreshCw, Calendar, ArrowUpRight, ArrowDownRight, Target,
  Upload, Sparkles, Eye, CheckCircle2, XCircle, FileSpreadsheet, Loader2, Trash2, ArrowLeft, ExternalLink, BarChart3, Search, Filter
} from 'lucide-react'

const CHART_COLORS = ['#9FE000', '#E03E36', '#3A1A48', '#C843B8', '#4A4352', '#7A4499', '#D9A817']

const DATE_RANGES = [
  { label: 'Last 30 Days', value: '30' },
  { label: 'Last 90 Days', value: '90' },
  { label: 'This Year',    value: '365' },
  { label: 'All Time',     value: 'all' },
]

// CSV export helper
function exportCSV(filename: string, headers: string[], rows: any[][]) {
  const content = [headers.join(','), ...rows.map(r => r.map(v => `"${String(v).replace(/"/g, '""')}"`).join(','))].join('\n')
  const blob = new Blob([content], { type: 'text/csv;charset=utf-8;' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url; a.download = `${filename}.csv`; a.click()
  URL.revokeObjectURL(url)
}

// Print current section
function handlePrint() { window.print() }

function ReportsPageContent() {
  const searchParams = useSearchParams()
  const [activeTab, setActiveTab] = useState(() => searchParams.get('tab') || 'revenue')
  const [dateRange, setDateRange] = useState('90')
  const [loading, setLoading] = useState(true)
  const [data, setData] = useState<any>({
    clients: [], projects: [], invoices: [], expenses: [], salaries: [], meetings: [], tickets: [], team: [], services: []
  })
  const { toast } = useToast()

  useEffect(() => {
    const tabParam = searchParams.get('tab')
    if (tabParam) {
      setActiveTab(tabParam)
    }
  }, [searchParams])

  useEffect(() => { loadAll() }, [])

  async function loadAll() {
    setLoading(true)
    if (!isSupabaseConfigured()) { setLoading(false); return }
    try {
      const [clients, projects, invoices, expenses, salaries, meetings, tickets, team, services] = await Promise.all([
        supabase.from('crm_clients').select('*'),
        supabase.from('projects').select('*'),
        supabase.from('invoices').select('*'),
        supabase.from('expenses').select('*').order('date', { ascending: false }),
        supabase.from('salaries').select('*'),
        supabase.from('meetings').select('*'),
        supabase.from('client_notifications').select('*').eq('type', 'support').neq('client_id', 'admin'),
        supabase.from('team_members').select('*'),
        supabase.from('services').select('*'),
      ])
      setData({
        clients: clients.data || [],
        projects: projects.data || [],
        invoices: invoices.data || [],
        expenses: expenses.data || [],
        salaries: salaries.data || [],
        meetings: meetings.data || [],
        tickets: tickets.data || [],
        team: team.data || [],
        services: services.data || [],
      })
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
  const [perfSearch, setPerfSearch] = useState('')
  const [perfClientFilter, setPerfClientFilter] = useState('all')
  const [perfPlatformFilter, setPerfPlatformFilter] = useState('all')
  const [perfStatusFilter, setPerfStatusFilter] = useState('all')
  const [showUploadModal, setShowUploadModal] = useState(false)
  const [deleteTarget, setDeleteTarget] = useState<AdsReportRecord | null>(null)
  const [deletingReport, setDeletingReport] = useState(false)
  const [togglingReportId, setTogglingReportId] = useState<string | null>(null)

  async function loadPerformanceReports() {
    const { getCachedData, setCachedData } = await import('@/lib/data-cache')
    const cached = getCachedData<AdsReportRecord[]>('reports_perf')
    if (cached) {
      setPerfReports(cached)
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
        credentials: 'include'
      })
      if (res.ok) {
        const json = await res.json()
        const list = json.reports || []
        setPerfReports(list)
        setCachedData('reports_perf', list)
      } else {
        const errJson = await res.json().catch(() => ({}))
        console.error('Failed to load performance reports:', res.status, errJson)
      }
    } catch (e: any) {
      console.error('Error fetching performance reports:', e)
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
    setDeletingReport(true)
    try {
      const session = (await supabase.auth.getSession()).data.session
      const headers: Record<string, string> = {}
      if (session?.access_token) {
        headers['Authorization'] = `Bearer ${session.access_token}`
      }
      const res = await fetch(`/api/ads/reports/${deleteTarget.id}`, {
        method: 'DELETE',
        headers,
        credentials: 'include'
      })
      const json = await res.json()
      if (!res.ok) throw new Error(json.error || 'Failed to delete report')

      toast({
        title: '🗑️ Report Deleted',
        description: `Successfully removed ${deleteTarget.report_name}`
      })
      setPerfReports(prev => prev.filter(r => r.id !== deleteTarget.id))
      const { invalidateCache } = await import('@/lib/data-cache')
      invalidateCache('reports_perf')
      setDeleteTarget(null)
    } catch (err: any) {
      toast({
        title: 'Delete Failed',
        description: err.message,
        variant: 'destructive'
      })
    } finally {
      setDeletingReport(false)
    }
  }

  const filteredPerfReports = useMemo(() => {
    return perfReports.filter(r => {
      if (perfSearch.trim()) {
        const q = perfSearch.trim().toLowerCase()
        const matchesName = r.report_name?.toLowerCase().includes(q)
        const matchesClient = r.client?.name?.toLowerCase().includes(q) || r.client?.business?.toLowerCase().includes(q)
        if (!matchesName && !matchesClient) return false
      }
      if (perfClientFilter !== 'all' && r.client_id !== perfClientFilter) {
        return false
      }
      if (perfPlatformFilter !== 'all' && r.platform !== perfPlatformFilter) {
        return false
      }
      if (perfStatusFilter === 'published' && !r.published_to_client) return false
      if (perfStatusFilter === 'draft' && r.published_to_client) return false

      return true
    })
  }, [perfReports, perfSearch, perfClientFilter, perfPlatformFilter, perfStatusFilter])

  const perfTotals = useMemo(() => {
    let totalSpend = 0
    let totalImpr = 0
    let totalClicks = 0
    let totalResults = 0
    let publishedCount = 0

    perfReports.forEach(r => {
      const sm = r.summary_metrics || {}
      totalSpend += Number(sm.spend || 0)
      totalImpr += Number(sm.impressions || 0)
      totalClicks += Number(sm.clicks || 0)
      totalResults += Number(sm.results || sm.leads || sm.purchases || 0)
      if (r.published_to_client) publishedCount++
    })

    const overallCtr = totalImpr > 0 ? (totalClicks / totalImpr) * 100 : 0

    return {
      totalReports: perfReports.length,
      totalSpend,
      totalImpr,
      totalClicks,
      totalResults,
      publishedCount,
      overallCtr
    }
  }, [perfReports])

  // ── Derived metrics ──────────────────────────────────────────────────────────
  const derived = useMemo(() => {
    const { clients, projects, invoices, expenses, salaries, meetings, tickets, team } = data

    // Revenue
    const paidInv = invoices.filter((i: any) => i.status === 'paid')
    const totalRevenue = paidInv.reduce((s: number, i: any) => s + (Number(i.amount) || 0), 0)
    const outstandingRev = invoices.filter((i: any) => i.status !== 'paid').reduce((s: number, i: any) => s + (Number(i.amount) || 0), 0)

    // Monthly revenue for chart (last 6 months)
    const months = Array.from({ length: 6 }, (_, k) => {
      const d = new Date(); d.setMonth(d.getMonth() - (5 - k))
      return { month: d.toLocaleString('default', { month: 'short' }), year: d.getFullYear(), monthIdx: d.getMonth() }
    })
    const monthlyRevenue = months.map(m => ({
      month: m.month,
      revenue: paidInv.filter((i: any) => {
        const d = new Date(i.created || i.created_at || '')
        return d.getMonth() === m.monthIdx && d.getFullYear() === m.year
      }).reduce((s: number, i: any) => s + (Number(i.amount) || 0), 0),
      invoices: invoices.filter((i: any) => {
        const d = new Date(i.created || i.created_at || '')
        return d.getMonth() === m.monthIdx && d.getFullYear() === m.year
      }).length,
    }))

    // Invoice aging
    const now = Date.now()
    const agingBuckets = { 'Current': 0, '1-30 days': 0, '31-60 days': 0, '60+ days': 0 }
    invoices.filter((i: any) => i.status !== 'paid').forEach((i: any) => {
      const age = Math.floor((now - new Date(i.created || i.created_at || now).getTime()) / (1000 * 60 * 60 * 24))
      if (age <= 0) agingBuckets['Current'] += Number(i.amount) || 0
      else if (age <= 30) agingBuckets['1-30 days'] += Number(i.amount) || 0
      else if (age <= 60) agingBuckets['31-60 days'] += Number(i.amount) || 0
      else agingBuckets['60+ days'] += Number(i.amount) || 0
    })

    // Expenses
    const totalExpenses = expenses.reduce((s: number, e: any) => s + (Number(e.amount) || 0), 0)
    const totalSalaries = salaries.reduce((s: number, e: any) => s + (Number(e.base_salary) || 0) + (Number(e.bonus) || 0), 0)
    const netProfit = totalRevenue - totalExpenses - totalSalaries

    const expenseByCategory: Record<string, number> = {}
    expenses.forEach((e: any) => {
      const cat = e.category || 'Other'
      expenseByCategory[cat] = (expenseByCategory[cat] || 0) + (Number(e.amount) || 0)
    })

    // Projects
    const activeProjects = projects.filter((p: any) => p.status === 'active').length
    const completedProjects = projects.filter((p: any) => p.status === 'completed').length
    const delayedProjects = projects.filter((p: any) => p.status === 'paused').length
    const totalBudget = projects.reduce((s: number, p: any) => s + (Number(p.budget) || 0), 0)
    const totalSpent = projects.reduce((s: number, p: any) => s + (Number(p.spent) || 0), 0)

    const projectsByStatus = [
      { name: 'Active', value: activeProjects },
      { name: 'Completed', value: completedProjects },
      { name: 'Paused', value: delayedProjects },
      { name: 'Planned', value: projects.filter((p: any) => p.status === 'planned').length },
    ].filter(p => p.value > 0)

    // Client breakdown by status
    const clientsByStatus: Record<string, number> = {}
    clients.forEach((c: any) => {
      const s = c.status || 'unknown'
      clientsByStatus[s] = (clientsByStatus[s] || 0) + 1
    })

    // Support
    const openTickets = tickets.filter((t: any) => !t.is_read || (t.status !== 'resolved' && t.status !== 'closed')).length
    const resolvedTickets = tickets.filter((t: any) => t.status === 'resolved' || t.status === 'closed').length

    return {
      totalRevenue, outstandingRev, monthlyRevenue, agingBuckets,
      totalExpenses, totalSalaries, netProfit, expenseByCategory,
      activeProjects, completedProjects, delayedProjects, totalBudget, totalSpent, projectsByStatus,
      clientsByStatus,
      openTickets, resolvedTickets,
    }
  }, [data])

  const agingChartData = Object.entries(derived.agingBuckets).map(([name, value]) => ({ name, value }))
  const expenseChartData = Object.entries(derived.expenseByCategory).map(([name, value]) => ({ name, value }))
  const clientStatusData = Object.entries(derived.clientsByStatus).map(([name, value]) => ({ name, value }))

  const ReportHeader = ({ title, description, onExport }: { title: string; description?: string; onExport?: () => void }) => (
    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
      <div>
        <h2 className="text-[15px] font-semibold text-foreground tracking-tight">{title}</h2>
        {description && <p className="text-xs text-muted-foreground mt-0.5">{description}</p>}
      </div>
      <div className="flex items-center gap-2 shrink-0">
        <Button variant="outline" size="sm" className="h-8 text-xs gap-1.5 shadow-none" onClick={handlePrint} aria-label="Print report">
          <Printer className="h-3.5 w-3.5" />
          Print
        </Button>
        {onExport && (
          <Button size="sm" className="h-8 text-xs gap-1.5 bg-primary text-primary-foreground hover:bg-primary/90 shadow-none" onClick={onExport} aria-label="Export as CSV">
            <Download className="h-3.5 w-3.5" />
            Export CSV
          </Button>
        )}
      </div>
    </div>
  )

  const collectionRate = data.invoices.length > 0
    ? Math.round((data.invoices.filter((i: any) => i.status === 'paid').length / data.invoices.length) * 100)
    : 0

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

  const totalInvoicedAmount = data.invoices.reduce((sum: number, inv: any) => sum + (Number(inv.amount) || 0), 0)
  const invoiceBreakdownRows = data.invoices.slice(0, 10).map((inv: any, idx: number) => {
    const amt = Number(inv.amount) || 0
    const sharePct = totalInvoicedAmount > 0 ? (amt / totalInvoicedAmount) * 100 : 0
    return {
      id: inv.id || `inv-${idx}`,
      name: inv.client || 'Client',
      subtitle: `${inv.doc_id || 'Invoice'} · ${inv.status || 'draft'}`,
      badgeColor: inv.status === 'paid' ? '#9FE000' : inv.status === 'overdue' ? '#E03E36' : '#C843B8',
      primaryMetric: formatDate(inv.created || inv.created_at),
      sharePct,
      secondaryMetric: formatCurrency(amt),
    }
  })

  return (
    <div className="space-y-4 print:space-y-4">
      <ReferencePageHeader
        title="Reports"
        icon={<BarChart3 className="h-5 w-5" />}
        actions={
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              className="h-8 text-xs gap-1.5 shadow-none"
              onClick={handlePrint}
            >
              <Printer className="h-3.5 w-3.5" />
              Print
            </Button>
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
        }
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
            dateLabel={DATE_RANGES.find((r) => r.value === dateRange)?.label || 'Last 90 Days'}
            periodTag={activeTab.toUpperCase()}
            filters={
              <Select value={dateRange} onValueChange={setDateRange}>
                <SelectTrigger className="h-8 w-36 text-xs border-border bg-card shadow-none">
                  <Calendar className="h-3.5 w-3.5 mr-1.5 text-muted-foreground" />
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {DATE_RANGES.map(r => (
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
                { id: 'rev-total', label: 'Total Revenue', value: formatCurrency(derived.totalRevenue), delta: `${collectionRate}% collected`, deltaTone: 'positive', icon: <DollarSign className="h-3.5 w-3.5" /> },
                { id: 'rev-out', label: 'Outstanding', value: formatCurrency(derived.outstandingRev), delta: derived.outstandingRev > 0 ? 'Unpaid balance' : 'Zero balance', deltaTone: derived.outstandingRev > 0 ? 'negative' : 'positive', icon: <Calendar className="h-3.5 w-3.5" /> },
                { id: 'rev-inv', label: 'Total Invoices', value: data.invoices.length, subtext: `${data.invoices.filter((i: any) => i.status === 'paid').length} paid invoices`, icon: <FileText className="h-3.5 w-3.5" /> },
                { id: 'rev-rate', label: 'Collection Rate', value: `${collectionRate}%`, subtext: 'Across all issued bills', icon: <TrendingUp className="h-3.5 w-3.5" /> },
              ]}
            />

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
              <StackedBarCard
                className="lg:col-span-8"
                title="Revenue by month"
                subtitle={`${formatCurrency(derived.totalRevenue)} collected across ${data.invoices.length} invoices`}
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
                primaryMetric: `${data.invoices.slice(0, 10).length} recent`,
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
                      ['Month', 'Revenue (₹)', 'Invoice Count'],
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
              description="Lead conversion, pipeline value, and client acquisition performance."
              onExport={() => exportCSV('sales_report',
                ['Client', 'Business', 'Status', 'City'],
                data.clients.map((c: any) => [c.name, c.business, c.status, c.city || ''])
              )}
            />
            <HeroKpiStrip
              items={[
                { id: 'sales-total', label: 'Total Leads', value: data.clients.length, icon: <Users className="h-3.5 w-3.5" /> },
                { id: 'sales-active', label: 'Active Clients', value: data.clients.filter((c: any) => c.status === 'active').length, delta: 'Active roster', deltaTone: 'positive', icon: <CheckCircle2 className="h-3.5 w-3.5" /> },
                { id: 'sales-won', label: 'Won Deals', value: data.clients.filter((c: any) => c.status === 'won').length, deltaTone: 'positive', icon: <TrendingUp className="h-3.5 w-3.5" /> },
                { id: 'sales-lost', label: 'Lost Deals', value: data.clients.filter((c: any) => c.status === 'lost').length, deltaTone: 'neutral', icon: <XCircle className="h-3.5 w-3.5" /> },
              ]}
            />
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <Card className="bg-card border-border/50">
                <CardHeader className="pb-2">
                  <CardTitle className="text-sm font-semibold text-gold">Pipeline by Status</CardTitle>
                </CardHeader>
                <CardContent>
                  <ResponsiveContainer width="100%" height={220}>
                    <PieChart>
                      <Pie data={clientStatusData} cx="50%" cy="50%" outerRadius={80} dataKey="value" label={({ name, percent }) => `${name} ${(percent * 100).toFixed(0)}%`} labelLine={false}>
                        {clientStatusData.map((_, i) => <Cell key={i} fill={CHART_COLORS[i % CHART_COLORS.length]} />)}
                      </Pie>
                      <Tooltip contentStyle={{ background: 'hsl(var(--card))', border: '1px solid hsl(var(--border))', borderRadius: 8, fontSize: 11 }} />
                    </PieChart>
                  </ResponsiveContainer>
                </CardContent>
              </Card>
              <Card className="bg-card border-border/50">
                <CardHeader className="pb-2">
                  <CardTitle className="text-sm font-semibold text-gold">Lead Sources by Business Type</CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="space-y-2.5 mt-2">
                    {Object.entries(
                      data.clients.reduce((acc: any, c: any) => {
                        const type = c.type || 'Other'
                        acc[type] = (acc[type] || 0) + 1
                        return acc
                      }, {})
                    ).sort(([, a]: any, [, b]: any) => b - a).slice(0, 7).map(([type, count]: any) => (
                      <div key={type} className="flex items-center gap-2">
                        <span className="text-xs w-36 truncate text-muted-foreground">{type}</span>
                        <div className="flex-1 bg-muted/30 rounded-full h-1.5 overflow-hidden">
                          <div className="h-full bg-gold rounded-full" style={{ width: `${Math.min((count / data.clients.length) * 100, 100)}%` }} />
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
              description="Delivery tracking, budget analysis, and project health overview."
              onExport={() => exportCSV('projects_report',
                ['Title', 'Client', 'Status', 'Progress %', 'Budget (₹)', 'Spent (₹)'],
                data.projects.map((p: any) => [p.title, p.client, p.status, p.progress, p.budget, p.spent])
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
              <Card className="bg-card border-border/50">
                <CardHeader className="pb-2">
                  <CardTitle className="text-sm font-semibold text-gold">Projects by Status</CardTitle>
                </CardHeader>
                <CardContent>
                  <ResponsiveContainer width="100%" height={220}>
                    <PieChart>
                      <Pie data={derived.projectsByStatus} cx="50%" cy="50%" outerRadius={80} dataKey="value" label={({ name, percent }) => `${name} ${(percent * 100).toFixed(0)}%`} labelLine={false}>
                        {derived.projectsByStatus.map((_: any, i: number) => <Cell key={i} fill={CHART_COLORS[i % CHART_COLORS.length]} />)}
                      </Pie>
                      <Tooltip contentStyle={{ background: 'hsl(var(--card))', border: '1px solid hsl(var(--border))', borderRadius: 8, fontSize: 11 }} />
                    </PieChart>
                  </ResponsiveContainer>
                </CardContent>
              </Card>
              <Card className="bg-card border-border/50">
                <CardHeader className="pb-2">
                  <CardTitle className="text-sm font-semibold text-gold">Budget vs Spent — Top Projects</CardTitle>
                </CardHeader>
                <CardContent>
                  <ResponsiveContainer width="100%" height={220}>
                    <BarChart data={data.projects.slice(0, 6).map((p: any) => ({ name: p.title?.slice(0, 12) || 'Project', budget: p.budget || 0, spent: p.spent || 0 }))}>
                      <CartesianGrid strokeDasharray="3 3" className="stroke-border/40" />
                      <XAxis dataKey="name" tick={{ fontSize: 9, fill: 'hsl(var(--muted-foreground))' }} />
                      <YAxis tick={{ fontSize: 9, fill: 'hsl(var(--muted-foreground))' }} tickFormatter={v => `₹${(v / 1000).toFixed(0)}k`} />
                      <Tooltip formatter={(v: number) => formatCurrency(v)} contentStyle={{ background: 'hsl(var(--card))', border: '1px solid hsl(var(--border))', borderRadius: 8, fontSize: 11 }} />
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
                    {data.projects.slice(0, 10).map((p: any) => (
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
              description="Profit & loss summary, expense breakdown, and salary cost analysis."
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
                      <Tooltip formatter={(v: number) => formatCurrency(v)} contentStyle={{ background: 'hsl(var(--card))', border: '1px solid hsl(var(--border))', borderRadius: 8, fontSize: 11 }} />
                      <Bar dataKey="value" name="Amount" radius={[4, 4, 0, 0]}>
                        {[{ fill: '#34d399' }, { fill: '#f87171' }, { fill: '#60a5fa' }, { fill: '#D4AF37' }].map((e, i) => <Cell key={i} fill={e.fill} />)}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </CardContent>
              </Card>
              <Card className="bg-card border-border/50">
                <CardHeader className="pb-2">
                  <CardTitle className="text-sm font-semibold text-gold">Expense by Category</CardTitle>
                </CardHeader>
                <CardContent>
                  <ResponsiveContainer width="100%" height={220}>
                    <PieChart>
                      <Pie data={expenseChartData} cx="50%" cy="50%" outerRadius={80} dataKey="value" label={({ name, percent }) => `${name} ${(percent * 100).toFixed(0)}%`} labelLine={false}>
                        {expenseChartData.map((_, i) => <Cell key={i} fill={CHART_COLORS[i % CHART_COLORS.length]} />)}
                      </Pie>
                      <Tooltip formatter={(v: number) => formatCurrency(v)} contentStyle={{ background: 'hsl(var(--card))', border: '1px solid hsl(var(--border))', borderRadius: 8, fontSize: 11 }} />
                    </PieChart>
                  </ResponsiveContainer>
                </CardContent>
              </Card>
            </div>
          </TabsContent>

          {/* ── CLIENTS ── */}
          <TabsContent value="clients" className="space-y-6">
            <ReportHeader
              title="Client Report"
              description="Client acquisition, retention, and account health analysis."
              onExport={() => exportCSV('client_report',
                ['Name', 'Business', 'Type', 'Status', 'City', 'GST'],
                data.clients.map((c: any) => [c.name, c.business, c.type, c.status, c.city || '', c.gst || ''])
              )}
            />
            <HeroKpiStrip
              items={[
                { id: 'cli-total', label: 'Total Clients', value: data.clients.length, icon: <Users className="h-3.5 w-3.5" /> },
                { id: 'cli-active', label: 'Active', value: data.clients.filter((c: any) => c.status === 'active').length, deltaTone: 'positive', icon: <CheckCircle2 className="h-3.5 w-3.5" /> },
                { id: 'cli-won', label: 'Won', value: data.clients.filter((c: any) => c.status === 'won').length, icon: <TrendingUp className="h-3.5 w-3.5" /> },
                { id: 'cli-lost', label: 'Lost', value: data.clients.filter((c: any) => c.status === 'lost').length, icon: <XCircle className="h-3.5 w-3.5" /> },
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
                    {data.clients.map((c: any) => (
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
              description="Ticket volume, resolution performance, and client satisfaction summary."
              onExport={() => exportCSV('support_report',
                ['Title', 'Client', 'Status', 'Priority', 'Date'],
                data.tickets.map((t: any) => [t.title, t.client_id, t.status || 'open', t.priority || 'medium', formatDate(t.created_at)])
              )}
            />
            <HeroKpiStrip
              items={[
                { id: 'sup-total', label: 'Total Tickets', value: data.tickets.length, icon: <LifeBuoy className="h-3.5 w-3.5" /> },
                { id: 'sup-open', label: 'Open', value: derived.openTickets, deltaTone: derived.openTickets > 0 ? 'negative' : 'positive', icon: <Calendar className="h-3.5 w-3.5" /> },
                { id: 'sup-res', label: 'Resolved', value: derived.resolvedTickets, deltaTone: 'positive', icon: <CheckCircle2 className="h-3.5 w-3.5" /> },
                { id: 'sup-rate', label: 'Resolution Rate', value: `${data.tickets.length > 0 ? Math.round((derived.resolvedTickets / data.tickets.length) * 100) : 0}%`, icon: <TrendingUp className="h-3.5 w-3.5" /> },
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
                    {data.tickets.slice(0, 15).map((t: any) => (
                      <TableRow key={t.id} className="hover:bg-muted/10">
                        <TableCell className="py-2.5 px-3 font-medium text-foreground max-w-48 truncate">{t.title}</TableCell>
                        <TableCell className="py-2.5 px-3 text-muted-foreground">{t.client_id}</TableCell>
                        <TableCell className="py-2.5 px-3 text-center">
                          <Badge variant="outline" className={`text-[9px] capitalize ${t.status === 'resolved' || t.status === 'closed' ? 'text-emerald-400 border-emerald-500/20' : 'text-amber-400 border-amber-500/20'}`}>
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
              description="Staff directory, roles, and project allocation overview."
              onExport={() => exportCSV('team_report',
                ['Name', 'Email', 'Role', 'Status', 'Joined Date'],
                data.team.map((t: any) => [t.name, t.email, t.role, t.status, t.joined])
              )}
            />
            <HeroKpiStrip
              items={[
                { id: 'team-total', label: 'Total Members', value: data.team.length, icon: <Users className="h-3.5 w-3.5" /> },
                { id: 'team-active', label: 'Active Status', value: data.team.filter((t: any) => t.status === 'active').length, deltaTone: 'positive', icon: <CheckCircle2 className="h-3.5 w-3.5" /> },
                { id: 'team-avg', label: 'Average Base Salary', value: formatCurrency(data.salaries.reduce((acc: number, curr: any) => acc + (Number(curr.base_salary) || 0), 0) / (data.salaries.length || 1)), icon: <DollarSign className="h-3.5 w-3.5" /> },
                { id: 'team-payroll', label: 'Total Monthly Payroll', value: formatCurrency(data.salaries.reduce((acc: number, curr: any) => acc + (Number(curr.base_salary) || 0) + (Number(curr.bonus) || 0), 0)), icon: <BarChart2 className="h-3.5 w-3.5" /> },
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
                    {data.team.map((t: any) => (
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
              description="Review of service listings, base pricing, and categories."
              onExport={() => exportCSV('services_report',
                ['Service Name', 'Category ID', 'Pricing model', 'Base Price (₹)', 'Status'],
                (data.services || []).map((s: any) => [s.name, s.cat_id, s.pricing, s.base_price, s.status])
              )}
            />
            <HeroKpiStrip
              items={[
                { id: 'srv-total', label: 'Listed Services', value: (data.services || []).length, icon: <FileText className="h-3.5 w-3.5" /> },
                { id: 'srv-active', label: 'Active Services', value: (data.services || []).filter((s: any) => s.status === 'active').length, deltaTone: 'positive', icon: <CheckCircle2 className="h-3.5 w-3.5" /> },
                { id: 'srv-avg', label: 'Average Base Price', value: formatCurrency((data.services || []).reduce((acc: number, curr: any) => acc + (Number(curr.base_price) || 0), 0) / ((data.services || []).length || 1)), icon: <DollarSign className="h-3.5 w-3.5" /> },
                { id: 'srv-custom', label: 'Custom Models', value: (data.services || []).filter((s: any) => s.pricing === 'custom').length, icon: <Sparkles className="h-3.5 w-3.5" /> },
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
                      <TableHead className="py-2 px-3 h-auto text-left font-semibold text-xs">Category ID</TableHead>
                      <TableHead className="py-2 px-3 h-auto text-left font-semibold text-xs">Pricing Model</TableHead>
                      <TableHead className="py-2 px-3 h-auto text-right font-semibold text-xs">Base Price</TableHead>
                      <TableHead className="py-2 px-3 h-auto text-center font-semibold text-xs">Status</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody className="divide-y divide-border/30">
                    {(data.services || []).map((s: any) => (
                      <TableRow key={s.id} className="hover:bg-muted/10">
                        <TableCell className="py-2.5 px-3 font-medium text-foreground">{s.name}</TableCell>
                        <TableCell className="py-2.5 px-3 text-muted-foreground">{s.cat_id}</TableCell>
                        <TableCell className="py-2.5 px-3 text-muted-foreground capitalize">{s.pricing}</TableCell>
                        <TableCell className="py-2.5 px-3 text-right font-semibold text-gold">{formatCurrency(s.base_price)}</TableCell>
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
            <ReportHeader
              title="Marketing & Campaigns (Overview)"
              description="Live analytics aggregated from uploaded campaign performance reports."
              onExport={() => exportCSV('marketing_campaigns_report',
                ['Report Name', 'Client', 'Platform', 'Spend (₹)', 'Results / Leads', 'Cost Per Result (₹)', 'Status'],
                perfReports.map((r) => {
                  const sm = r.summary_metrics || {}
                  const spend = Number(sm.spend || 0)
                  const results = Number(sm.results || sm.leads || sm.purchases || 0)
                  const cpr = results > 0 ? (spend / results).toFixed(2) : '0.00'
                  return [r.report_name, r.client?.name || 'Unassigned', r.platform || 'meta', spend, results, cpr, r.published_to_client ? 'published' : 'draft']
                })
              )}
            />
            <HeroKpiStrip
              items={[
                { id: 'mkt-total', label: 'Campaign Reports', value: perfTotals.totalReports, icon: <BarChart3 className="h-3.5 w-3.5" /> },
                { id: 'mkt-spend', label: 'Total Ad Spend', value: formatCurrency(perfTotals.totalSpend), icon: <DollarSign className="h-3.5 w-3.5" /> },
                { id: 'mkt-cpr', label: 'Avg Cost / Result', value: perfTotals.totalResults > 0 ? formatCurrency(perfTotals.totalSpend / perfTotals.totalResults) : '—', icon: <Target className="h-3.5 w-3.5" /> },
                { id: 'mkt-res', label: 'Total Results', value: formatters.int(perfTotals.totalResults), deltaTone: 'positive', icon: <TrendingUp className="h-3.5 w-3.5" /> },
              ]}
            />
            
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <Card className="bg-card border-border/50">
                <CardHeader>
                  <CardTitle className="text-sm font-semibold text-gold">Campaign Performance</CardTitle>
                  <CardDescription className="text-[11px] text-muted-foreground">Results generated vs ad spend by report</CardDescription>
                </CardHeader>
                <CardContent className="h-[250px]">
                  {perfReports.length === 0 ? (
                    <div className="h-full flex items-center justify-center text-xs text-muted-foreground italic">
                      No campaign performance reports uploaded yet.
                    </div>
                  ) : (
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart
                        data={perfReports.slice(0, 8).map((r) => {
                          const sm = r.summary_metrics || {}
                          return {
                            name: (r.report_name || 'Report').slice(0, 14),
                            Spend: Math.round(Number(sm.spend || 0)),
                            Results: Math.round(Number(sm.results || sm.leads || sm.purchases || 0))
                          }
                        })}
                        margin={{ top: 20, right: 30, left: 20, bottom: 5 }}
                      >
                        <CartesianGrid strokeDasharray="3 3" className="stroke-border/40" />
                        <XAxis dataKey="name" tick={{ fontSize: 10, fill: 'hsl(var(--muted-foreground))' }} />
                        <YAxis tick={{ fontSize: 10, fill: 'hsl(var(--muted-foreground))' }} />
                        <Tooltip contentStyle={{ background: 'hsl(var(--card))', border: '1px solid hsl(var(--border))', borderRadius: 8, fontSize: 11 }} />
                        <Legend wrapperStyle={{ fontSize: 10 }} />
                        <Bar dataKey="Spend" name="Spend (₹)" fill="#60a5fa" radius={[4, 4, 0, 0]} />
                        <Bar dataKey="Results" name="Results" fill="#D4AF37" radius={[4, 4, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  )}
                </CardContent>
              </Card>

              <Card className="bg-card border-border/50">
                <CardHeader className="pb-2">
                  <CardTitle className="text-sm font-semibold text-gold">Campaign Reports Listing</CardTitle>
                </CardHeader>
                <CardContent>
                  {perfReports.length === 0 ? (
                    <div className="py-10 text-center text-xs text-muted-foreground italic">
                      Upload a campaign report in Performance Reports to populate live metrics.
                    </div>
                  ) : (
                    <div className="space-y-3 text-xs">
                      {perfReports.slice(0, 6).map((r) => {
                        const sm = r.summary_metrics || {}
                        const spend = Number(sm.spend || 0)
                        const results = Number(sm.results || sm.leads || sm.purchases || 0)
                        const cpr = results > 0 ? spend / results : 0
                        return (
                          <div key={r.id} className="flex justify-between items-center p-2.5 rounded-lg border border-border/40 bg-muted/10">
                            <div className="min-w-0 pr-2">
                              <Link href={`/reports/${r.id}`} className="font-semibold text-foreground hover:text-gold truncate block">
                                {r.report_name}
                              </Link>
                              <p className="text-[10px] text-muted-foreground mt-0.5">
                                Spend: {formatCurrency(spend)} · Results: {formatters.int(results)}{cpr > 0 ? ` · Cost/Result: ${formatCurrency(cpr)}` : ''}
                              </p>
                            </div>
                            <Badge variant="outline" className={`text-[9px] capitalize shrink-0 ${r.published_to_client ? 'text-emerald-400 border-emerald-500/20' : 'text-amber-400 border-amber-500/20'}`}>
                              {r.published_to_client ? 'published' : 'draft'}
                            </Badge>
                          </div>
                        )
                      })}
                    </div>
                  )}
                </CardContent>
              </Card>
            </div>
          </TabsContent>

          {/* ── PERFORMANCE & ADS REPORTS ── */}
          <TabsContent value="performance" className="space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="text-lg font-bold text-foreground flex items-center gap-2">
                  <BarChart3 className="h-5 w-5 text-cyan-400" />
                  Performance & Ads Reports
                </h2>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Meta Ads & Google Ads campaign reports, KPI summaries, client publication, and interactive showcases.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => loadPerformanceReports()}
                  disabled={loadingPerf}
                  className="h-8 text-xs gap-1.5 border-border"
                  title="Sync reports"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${loadingPerf ? 'animate-spin text-cyan-400' : ''}`} />
                  Sync
                </Button>
                {canManageAds && (
                  <Button
                    size="sm"
                    onClick={() => setShowUploadModal(true)}
                    className="h-8 text-xs font-semibold gap-1.5 bg-primary text-primary-foreground hover:bg-primary/90 shadow-none"
                  >
                    <Upload className="h-3.5 w-3.5" /> Upload Performance Report
                  </Button>
                )}
              </div>
            </div>

            {/* Performance Hero KPI Strip */}
            <HeroKpiStrip
              items={[
                { id: 'perf-total', label: 'Total Reports', value: perfTotals.totalReports, delta: `${perfTotals.publishedCount} published to clients`, deltaTone: 'positive', icon: <BarChart3 className="h-3.5 w-3.5" /> },
                { id: 'perf-spend', label: 'Total Ad Spend', value: formatCurrency(perfTotals.totalSpend), subtext: 'Tracked campaign spend', icon: <DollarSign className="h-3.5 w-3.5" /> },
                { id: 'perf-reach', label: 'Impressions & Clicks', value: formatters.compact(perfTotals.totalImpr), subtext: `${formatters.int(perfTotals.totalClicks)} total clicks`, icon: <Eye className="h-3.5 w-3.5" /> },
                { id: 'perf-ctr', label: 'Avg Click Rate (CTR)', value: `${perfTotals.overallCtr.toFixed(2)}%`, deltaTone: 'positive', icon: <TrendingUp className="h-3.5 w-3.5" /> },
              ]}
            />

            {/* Filters Bar */}
            <Card className="bg-card border-border/50 p-3">
              <div className="flex flex-wrap items-center gap-3">
                <div className="relative flex-1 min-w-[200px]">
                  <Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-muted-foreground" />
                  <Input
                    placeholder="Search reports by name or client..."
                    value={perfSearch}
                    onChange={(e) => setPerfSearch(e.target.value)}
                    className="pl-8 text-xs h-8 bg-background/50 border-border/60"
                  />
                </div>

                <Select value={perfClientFilter} onValueChange={setPerfClientFilter}>
                  <SelectTrigger className="w-48 text-xs h-8 bg-background/50 border-border/60">
                    <SelectValue placeholder="All Clients" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All Clients</SelectItem>
                    {crmClients.map((c) => (
                      <SelectItem key={c.id} value={c.id}>
                        {c.name} {c.business ? `(${c.business})` : ''}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>

                <Select value={perfPlatformFilter} onValueChange={setPerfPlatformFilter}>
                  <SelectTrigger className="w-36 text-xs h-8 bg-background/50 border-border/60">
                    <SelectValue placeholder="All Platforms" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All Platforms</SelectItem>
                    <SelectItem value="meta">Meta Ads</SelectItem>
                    <SelectItem value="google">Google Ads</SelectItem>
                  </SelectContent>
                </Select>

                <Select value={perfStatusFilter} onValueChange={setPerfStatusFilter}>
                  <SelectTrigger className="w-36 text-xs h-8 bg-background/50 border-border/60">
                    <SelectValue placeholder="All Status" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All Statuses</SelectItem>
                    <SelectItem value="published">Published</SelectItem>
                    <SelectItem value="draft">Draft Only</SelectItem>
                  </SelectContent>
                </Select>

                {(perfSearch || perfClientFilter !== 'all' || perfPlatformFilter !== 'all' || perfStatusFilter !== 'all') && (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      setPerfSearch('')
                      setPerfClientFilter('all')
                      setPerfPlatformFilter('all')
                      setPerfStatusFilter('all')
                    }}
                    className="h-8 text-xs text-muted-foreground hover:text-foreground"
                  >
                    Reset Filters
                  </Button>
                )}
              </div>
            </Card>

            {/* Reports List Table */}
            <Card className="bg-card border-border/50">
              <CardHeader className="pb-3 flex flex-row items-center justify-between">
                <div>
                  <CardTitle className="text-sm font-semibold text-gold">Uploaded Campaign Reports Register</CardTitle>
                  <CardDescription className="text-xs">
                    Showing {filteredPerfReports.length} of {perfReports.length} total reports
                  </CardDescription>
                </div>
              </CardHeader>
              <CardContent className="p-0">
                {loadingPerf ? (
                  <div className="p-12 text-center flex flex-col items-center justify-center gap-2">
                    <Loader2 className="h-6 w-6 animate-spin text-gold" />
                    <p className="text-xs text-muted-foreground">Loading performance reports...</p>
                  </div>
                ) : filteredPerfReports.length === 0 ? (
                  <div className="p-12 text-center space-y-3">
                    <div className="inline-flex p-3 rounded-2xl bg-cyan-500/10 border border-cyan-500/20 text-cyan-400">
                      <BarChart3 className="h-8 w-8" />
                    </div>
                    <div className="max-w-md mx-auto space-y-1">
                      <h4 className="text-sm font-bold text-foreground">No Performance Reports Found</h4>
                      <p className="text-xs text-muted-foreground">
                        {perfReports.length === 0
                          ? 'Upload your first Meta Ads or Google Ads CSV / Excel report to generate rich KPI summaries and interactive recalculating funnels.'
                          : 'No reports match your active search or filter criteria. Try clearing filters.'}
                      </p>
                    </div>
                    {canManageAds && (
                      <Button
                        variant="gold"
                        size="sm"
                        onClick={() => setShowUploadModal(true)}
                        className="text-xs font-bold gap-1.5"
                      >
                        <Upload className="h-3.5 w-3.5" /> Upload Performance Report
                      </Button>
                    )}
                  </div>
                ) : (
                  <Table className="text-xs min-w-[850px]">
                    <TableHeader>
                      <TableRow className="border-b border-border/60 text-muted-foreground bg-muted/10 hover:bg-muted/10">
                        <TableHead className="py-2.5 px-4 h-auto text-left font-semibold text-xs">Report Name</TableHead>
                        <TableHead className="py-2.5 px-4 h-auto text-left font-semibold text-xs">Assigned Client</TableHead>
                        <TableHead className="py-2.5 px-4 h-auto text-right font-semibold text-xs">Spend</TableHead>
                        <TableHead className="py-2.5 px-4 h-auto text-right font-semibold text-xs">Impressions</TableHead>
                        <TableHead className="py-2.5 px-4 h-auto text-right font-semibold text-xs">Clicks / CTR</TableHead>
                        <TableHead className="py-2.5 px-4 h-auto text-right font-semibold text-xs">ROAS</TableHead>
                        <TableHead className="py-2.5 px-4 h-auto text-center font-semibold text-xs">Client Visibility</TableHead>
                        <TableHead className="py-2.5 px-4 h-auto text-right font-semibold text-xs">Actions</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody className="divide-y divide-border/30">
                      {filteredPerfReports.map((r) => {
                        const sm = r.summary_metrics || {}
                        const clientTitle = r.client?.name || 'Unassigned'
                        const clientBiz = r.client?.business
                        return (
                          <TableRow key={r.id} className="hover:bg-muted/10 transition-colors">
                            <TableCell className="py-3 px-4">
                              <div className="space-y-0.5">
                                <div className="flex items-center gap-1.5">
                                  <Badge className="text-[9px] uppercase px-1.5 py-0 bg-cyan-500/10 text-cyan-400 border-cyan-500/20 font-bold">
                                    {r.platform || 'meta'}
                                  </Badge>
                                  <Link
                                    href={`/reports/${r.id}`}
                                    className="font-semibold text-foreground hover:text-gold transition-colors"
                                  >
                                    {r.report_name}
                                  </Link>
                                </div>
                                <p className="text-[10px] text-muted-foreground">
                                  {r.period_start && r.period_end ? (
                                    <span>{r.period_start} → {r.period_end}</span>
                                  ) : (
                                    <span>Uploaded {formatDate(r.created_at)}</span>
                                  )}
                                  {r.file_name && <span className="ml-1 opacity-75">({r.file_name})</span>}
                                </p>
                              </div>
                            </TableCell>
                            <TableCell className="py-3 px-4">
                              <div className="space-y-0.5">
                                <p className="font-medium text-foreground">{clientTitle}</p>
                                {clientBiz && <p className="text-[10px] text-muted-foreground">{clientBiz}</p>}
                              </div>
                            </TableCell>
                            <TableCell className="py-3 px-4 text-right font-semibold text-gold">
                              {formatCurrency(Number(sm.spend) || 0)}
                            </TableCell>
                            <TableCell className="py-3 px-4 text-right text-muted-foreground font-mono text-[11px]">
                              {formatters.int(Number(sm.impressions) || 0)}
                            </TableCell>
                            <TableCell className="py-3 px-4 text-right">
                              <span className="font-semibold text-foreground font-mono text-[11px]">
                                {formatters.int(Number(sm.clicks) || 0)}
                              </span>
                              <span className="text-[10px] text-cyan-400 ml-1">
                                ({Number(sm.ctr || 0).toFixed(2)}%)
                              </span>
                            </TableCell>
                            <TableCell className="py-3 px-4 text-right font-semibold text-foreground font-mono text-[11px]">
                              {sm.roas ? `${Number(sm.roas).toFixed(2)}x` : '—'}
                            </TableCell>
                            <TableCell className="py-3 px-4 text-center">
                              <Button
                                variant="ghost"
                                size="sm"
                                disabled={togglingReportId === r.id}
                                onClick={() => handleTogglePublish(r.id, r.published_to_client, r.report_name)}
                                className="h-6 px-2 text-[10px] gap-1 rounded-full font-semibold"
                                title="Click to toggle publication in Client Portal"
                              >
                                {togglingReportId === r.id ? (
                                  <Loader2 className="h-3 w-3 animate-spin" />
                                ) : r.published_to_client ? (
                                  <Badge className="bg-emerald-500/10 text-emerald-400 border-emerald-500/20 text-[9px] gap-1 cursor-pointer hover:bg-emerald-500/20">
                                    <CheckCircle2 className="h-2.5 w-2.5" /> Published
                                  </Badge>
                                ) : (
                                  <Badge className="bg-muted text-muted-foreground border-border text-[9px] gap-1 cursor-pointer hover:bg-muted/80">
                                    <XCircle className="h-2.5 w-2.5" /> Draft
                                  </Badge>
                                )}
                              </Button>
                            </TableCell>
                            <TableCell className="py-3 px-4 text-right">
                              <div className="flex items-center justify-end gap-1">
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  asChild
                                  className="h-7 text-xs px-2 gap-1 text-cyan-400 hover:text-cyan-300 hover:bg-cyan-500/10"
                                  title="View interactive report dashboard"
                                >
                                  <Link href={`/reports/${r.id}`}>
                                    <Eye className="h-3.5 w-3.5" />
                                    <span>Showcase</span>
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
                                    title="Delete report"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                  </Button>
                                )}
                              </div>
                            </TableCell>
                          </TableRow>
                        )
                      })}
                    </TableBody>
                  </Table>
                )}
              </CardContent>
            </Card>
          </TabsContent>
        </Tabs>
      )}

      {/* Performance Report Upload Modal */}
      <UploadReportModal
        open={showUploadModal}
        onOpenChange={setShowUploadModal}
        onSuccess={(newReport) => {
          if (newReport) {
            setPerfReports(prev => [newReport, ...prev.filter(r => r.id !== newReport.id)])
          }
          loadPerformanceReports()
        }}
      />

      {/* Delete Report Confirmation Dialog */}
      <Dialog open={!!deleteTarget} onOpenChange={(open) => !open && setDeleteTarget(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="text-base font-bold flex items-center gap-2 text-destructive">
              <Trash2 className="h-4 w-4" /> Delete Performance Report
            </DialogTitle>
            <DialogDescription className="text-xs">
              Are you sure you want to delete <span className="font-semibold text-foreground">{deleteTarget?.report_name}</span>? This will permanently remove all parsed metrics and original files.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2 sm:gap-0 pt-2">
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
              Confirm Delete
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
