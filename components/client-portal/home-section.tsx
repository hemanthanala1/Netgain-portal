'use client'

import { useState } from 'react'
import {
  BarChart3, Briefcase, Calendar, CheckCircle2, ChevronRight, Clock,
  Coins, FileSignature, FolderOpen, HelpCircle, History, LayoutDashboard,
  Target, TrendingUp, UserCheck,
} from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { BreakdownTableCard } from '@/components/ui/breakdown-table-card'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { HeroKpiStrip } from '@/components/ui/hero-kpi-strip'
import { Progress } from '@/components/ui/progress'
import { DonutDistributionCard, StackedBarCard } from '@/components/ui/reference-charts'
import { FilterRibbon, ReferencePageHeader, UnderlineTabs } from '@/components/ui/reference-header'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { UniversalTimeline } from '@/components/ui/version-timeline'
import { formatters } from '@/lib/ads/aggregator'
import { getClientProjectValueSummary } from '@/lib/client-project-value'
import { calculateProjectProgress } from '@/lib/project-execution-types'
import { cn, formatCurrency, formatDate } from '@/lib/utils'
import type {
  ClientDoc, ClientNavigationTarget, ClientNotification, ClientPendingAction, ClientPortalSession, ClientProject,
} from './types'

interface HomeSectionProps {
  session: ClientPortalSession | null
  docs: ClientDoc[]
  projects: ClientProject[]
  pendingActions: ClientPendingAction[]
  actionsIncomplete: boolean
  hasSectionErrors: boolean
  onRetrySections: () => void
  statsSummary: {
    pendingQuotations: number
    pendingAgreements: number
    pendingSignatures: number
    unpaidInvoices: number
    activeProjects: number
    latestNotifications: number
  }
  adsReports: any[]
  workspaceApprovals: any[]
  workspaceRequirements: any[]
  workspaceMilestones: any[]
  workspaceTasks: any[]
  workspaceReports: any[]
  workspaceTimeline: any[]
  workspaceMeetings: any[]
  notifications: ClientNotification[]
  clientSupportTickets: ClientNotification[]
  onNavigate: (tab: string, target?: ClientNavigationTarget) => void
  onOpenDoc: (doc: ClientDoc) => void
  onViewAdsReport: (reportId: string) => Promise<void>
  onOpenAuditReports: () => void
}

export function HomeSection({
  session,
  docs,
  projects,
  pendingActions,
  actionsIncomplete,
  hasSectionErrors,
  onRetrySections,
  statsSummary,
  adsReports,
  workspaceApprovals,
  workspaceRequirements,
  workspaceMilestones,
  workspaceTasks,
  workspaceReports,
  workspaceTimeline,
  workspaceMeetings,
  notifications,
  clientSupportTickets,
  onNavigate,
  onOpenDoc,
  onViewAdsReport,
  onOpenAuditReports,
}: HomeSectionProps) {
  const [overviewSubTab, setOverviewSubTab] = useState<string>('summary')
  const [compareBillingOverlay, setCompareBillingOverlay] = useState<boolean>(true)
  const [biChartMode, setBiChartMode] = useState<'pipeline' | 'campaigns'>('pipeline')
  const [auditFilterModule, setAuditFilterModule] = useState<'All' | 'Documents' | 'Projects' | 'Meetings' | 'Support'>('All')

  const paidInvoices = docs.filter((d) => d.type === 'Invoice' && d.status.toLowerCase() === 'paid')
  const unpaidInvoicesList = docs.filter((d) => d.type === 'Invoice' && d.status.toLowerCase() !== 'paid')
  const sharedDocumentValueSummary = getClientProjectValueSummary(docs, projects)
  const documentContribution = (doc: ClientDoc) => sharedDocumentValueSummary.contributionByDocument.get(`${doc.type}:${doc.id}`) || 0
  const totalPaidAmount = paidInvoices.reduce((sum, d) => sum + Math.max(0, Number(d.amount) || 0), 0)
  const totalPendingAmount = unpaidInvoicesList.reduce((sum, d) => sum + Math.max(0, Number(d.amount) || 0), 0)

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
      if (d.type !== 'Invoice') return false
      const dt = new Date(d.date || d.published_at || '')
      return !Number.isNaN(dt.getTime()) && dt.getMonth() === b.monthIdx && dt.getFullYear() === b.year
    })
    const settled = monthDocs
      .filter((d) => d.status.toLowerCase() === 'paid')
      .reduce((s, d) => s + Math.max(0, Number(d.amount) || 0), 0)
    const pending = monthDocs
      .filter((d) => d.status.toLowerCase() !== 'paid')
      .reduce((s, d) => s + Math.max(0, Number(d.amount) || 0), 0)
    return {
      label: b.label,
      primary: settled,
      secondary: compareBillingOverlay ? pending : 0,
      displayValue: monthDocs.length === 0 ? '—' : settled > 0 ? formatCurrency(settled) : `${monthDocs.length} invoice(s)`,
      tooltipDetail: `${monthDocs.length} invoice(s) · ${formatCurrency(pending)} pending`,
    }
  })

  const completedDocsCount = docs.filter((d) => ['completed', 'signed', 'paid', 'approved'].includes(d.status.toLowerCase())).length
  const pendingDocsCount = docs.filter((d) => ['published', 'viewed', 'pending', 'sent', 'draft'].includes(d.status.toLowerCase())).length
  const revisionDocsCount = docs.filter((d) => ['needs revision', 'rejected', 'declined', 'overdue'].includes(d.status.toLowerCase())).length
  const otherDocsCount = Math.max(0, docs.length - completedDocsCount - pendingDocsCount - revisionDocsCount)

  const totalProjectValue = sharedDocumentValueSummary.totalValue
  const breakdownDocRows = docs.map((doc) => {
    const amt = documentContribution(doc)
    const sharePct = totalProjectValue > 0 ? (amt / totalProjectValue) * 100 : 0
    const badgeColor = ['paid', 'signed', 'completed', 'approved'].includes(doc.status.toLowerCase())
      ? '#9FE000'
      : ['needs revision', 'rejected', 'overdue'].includes(doc.status.toLowerCase())
        ? '#E03E36'
        : '#C843B8'
    return {
      id: doc.id,
      name: doc.title,
      subtitle: `${doc.docId} · ${doc.type} · ${sharedDocumentValueSummary.projectNameByDocument.get(`${doc.type}:${doc.id}`) || 'Project link needed'}`,
      badgeColor,
      countBadge: `V${doc.published_version || 1}`,
      primaryMetric: formatDate(doc.date),
      sharePct,
      secondaryMetric: doc.type === 'Invoice'
        ? `${Number(doc.amount) > 0 ? formatCurrency(Number(doc.amount)) : '—'} · ${doc.status}`
        : amt > 0
          ? formatCurrency(amt)
          : Number(doc.amount) > 0
            ? 'Included in project value'
            : doc.status,
      onClick: () => onOpenDoc(doc),
      actions: [{ label: 'Open Document', onClick: () => onOpenDoc(doc) }],
    }
  })

  return (
    <div className="p-4 sm:p-6 space-y-4 max-w-[1440px] w-full mx-auto">
      {hasSectionErrors && (
        <div role="alert" className="rounded-lg border border-border bg-card p-3.5 flex items-center justify-between gap-3 text-sm">
          <span>Some portal sections could not be refreshed.</span>
          <Button variant="outline" size="sm" onClick={onRetrySections}>Retry</Button>
        </div>
      )}

      <ReferencePageHeader
        title={`Welcome, ${session?.name}`}
        icon={<LayoutDashboard className="h-5 w-5" />}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button type="button" variant="outline" size="sm" onClick={() => onNavigate('documents')} className="h-8 text-xs gap-1.5 shadow-none">
              <FolderOpen className="h-3.5 w-3.5" />
              Document Vault
            </Button>
            <Button type="button" size="sm" onClick={() => onNavigate('invoices')} className="h-8 text-xs gap-1.5 bg-primary text-primary-foreground hover:bg-primary/90 shadow-none">
              <Coins className="h-3.5 w-3.5" />
              View Invoices
            </Button>
          </div>
        }
      />

      <Card className="bg-card border-border shadow-none rounded-xl flex-1 flex flex-col">
        <CardHeader className="px-5 py-3.5 border-b border-border/70 flex flex-row items-center justify-between">
          <CardTitle className="text-[14px] font-semibold text-foreground flex items-center gap-2">
            <Clock className="h-4 w-4 text-orchid" />
            Needs your attention
          </CardTitle>
          <Badge variant="secondary" className="text-[10px]">{pendingActions.length}</Badge>
        </CardHeader>
        <CardContent className="p-0">
          <div className="divide-y divide-border">
            {pendingActions.map((act, i) => (
              <div key={i} className="p-3.5 flex items-center justify-between hover:bg-muted/60 transition-colors group">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="p-2 rounded-lg bg-orchid-soft text-primary border border-border shrink-0">
                    {act.type === 'esign' ? <FileSignature className="h-4 w-4" /> : act.type === 'payment' ? <Coins className="h-4 w-4" /> : act.type === 'approval' ? <UserCheck className="h-4 w-4" /> : <HelpCircle className="h-4 w-4" />}
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-foreground truncate">{act.label}</p>
                    <p className="text-[11px] text-muted-foreground mt-0.5 leading-snug truncate">{act.actionText}</p>
                  </div>
                </div>
                <Button size="sm" variant="outline" onClick={act.onClick} aria-label={`${act.label} · ${act.actionText}`} className="h-7 text-[11px] shrink-0 ml-2 shadow-none">Open</Button>
              </div>
            ))}
            {actionsIncomplete && (
              <div className="p-4 text-sm">
                Some actions could not be refreshed. <Button variant="link" onClick={onRetrySections}>Retry</Button>
              </div>
            )}
            {pendingActions.length === 0 && !actionsIncomplete && (
              <div className="p-6 text-center text-muted-foreground text-xs flex items-center justify-center gap-2">
                <CheckCircle2 className="h-4 w-4 text-lime-text" />
                All caught up! No pending actions right now.
              </div>
            )}
          </div>
        </CardContent>
      </Card>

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
          { id: 'operations', label: 'Operations', icon: <History className="h-3.5 w-3.5" /> },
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

      <HeroKpiStrip
        items={[
          {
            id: 'client-paid',
            label: 'Total Settled',
            value: formatCurrency(totalPaidAmount),
            delta: `${paidInvoices.length} paid invoice(s)`,
            deltaTone: 'positive',
            icon: <Coins className="h-3.5 w-3.5" />,
            onClick: () => onNavigate('invoices'),
          },
          {
            id: 'client-pending-pay',
            label: 'Pending Payments',
            value: formatCurrency(totalPendingAmount),
            delta: statsSummary.unpaidInvoices > 0 ? `${statsSummary.unpaidInvoices} unpaid` : 'All settled',
            deltaTone: statsSummary.unpaidInvoices > 0 ? 'negative' : 'positive',
            icon: <Clock className="h-3.5 w-3.5" />,
            onClick: () => onNavigate('invoices'),
          },
          {
            id: 'client-project-value',
            label: 'Total Project Value',
            value: formatCurrency(totalProjectValue),
            delta: `${sharedDocumentValueSummary.projectCount} project(s) counted once`,
            deltaTone: 'neutral',
            icon: <Target className="h-3.5 w-3.5" />,
            onClick: () => onNavigate('documents'),
          },
          {
            id: 'client-projects',
            label: 'Active Projects',
            value: statsSummary.activeProjects,
            subtext: `${projects.length} total workspace(s)`,
            icon: <Briefcase className="h-3.5 w-3.5" />,
            onClick: () => onNavigate('projects'),
          },
          {
            id: 'client-signatures',
            label: 'Pending Signatures',
            value: statsSummary.pendingSignatures,
            delta: statsSummary.pendingSignatures > 0 ? 'Action requested' : 'All signed',
            deltaTone: statsSummary.pendingSignatures > 0 ? 'neutral' : 'positive',
            icon: <FileSignature className="h-3.5 w-3.5" />,
            onClick: () => onNavigate('quotations'),
          },
        ]}
      />

      {overviewSubTab === 'summary' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <StackedBarCard
              className="lg:col-span-8"
              title="Invoice billing by month"
              subtitle={`${formatCurrency(totalPaidAmount)} collected · ${docs.filter(d => d.type === 'Invoice').length} invoices`}
              primaryLabel="Paid invoices"
              secondaryLabel="Unpaid invoices"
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

          <p className="px-1 text-xs text-muted-foreground">
            Project value is counted once per linked project. Quotes, scope, and agreements describe that value; invoice amounts are shown as billing and do not increase it.
          </p>
          <BreakdownTableCard
            title="Project value & billing breakdown"
            fitViewport
            colHeaders={['Document / Project', 'Shared Date', 'Project Value Share', 'Document Amount / Status']}
            rows={breakdownDocRows}
            totalRow={
              totalProjectValue > 0
                ? {
                    label: 'Total Project Value',
                    primaryMetric: `${sharedDocumentValueSummary.projectCount} project(s) · ${docs.length} docs`,
                    sharePct: '100%',
                    secondaryMetric: formatCurrency(totalProjectValue),
                  }
                : undefined
            }
            rightSlot={
              <Button variant="outline" size="sm" onClick={() => onNavigate('documents')} className="h-7 text-xs shadow-none">
                Open Vault
              </Button>
            }
          />
        </div>
      )}

      {overviewSubTab === 'analytics' && (() => {
        const docTypesOrder: Array<'Quotation' | 'SOW' | 'Agreement' | 'Invoice'> = ['Quotation', 'SOW', 'Agreement', 'Invoice']
        const pipelineByType = docTypesOrder.map((t) => {
          const items = docs.filter((d) => d.type === t)
          const settled = items
            .filter((d) => ['paid', 'signed', 'completed', 'approved'].includes(d.status.toLowerCase()))
            .reduce((s, d) => s + documentContribution(d), 0)
          const open = items
            .filter((d) => !['paid', 'signed', 'completed', 'approved'].includes(d.status.toLowerCase()))
            .reduce((s, d) => s + documentContribution(d), 0)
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
        const docCategoryColors = ['#9FE000', '#C843B8', '#3A1A48', '#E03E36']
        const docCategorySlices = docTypesOrder
          .map((t, idx) => {
            const typeDocs = docs.filter((d) => d.type === t)
            const val = typeDocs.reduce((s, d) => s + documentContribution(d), 0)
            return {
              name: t === 'SOW' ? 'Scope of Work' : `${t}s`,
              value: val,
              displayValue: formatCurrency(val),
              color: docCategoryColors[idx % docCategoryColors.length],
            }
          })
          .filter((s) => s.value > 0)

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
            onClick: () => { onNavigate('projects', { project: proj.id }) },
            actions: [{ label: 'Open Project Workspace', onClick: () => { onNavigate('projects', { project: proj.id }) } }],
          }
        })

        return (
          <div className="space-y-4">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
              <StackedBarCard
                className="lg:col-span-8"
                title={activeBiMode === 'campaigns' ? 'Ad spend by published campaign' : 'Project value by document type'}
                subtitle={
                  activeBiMode === 'campaigns'
                    ? `${formatCurrency(adsTotals.spend)} total ad spend across ${adsReports.length} report(s)`
                    : `${formatCurrency(totalPaidAmount + totalPendingAmount)} invoiced across ${docs.filter(d => d.type === 'Invoice').length} invoices`
                }
                primaryLabel={activeBiMode === 'campaigns' ? 'Ad Spend' : 'Accepted / Settled'}
                secondaryLabel="Under review"
                data={activeBiMode === 'campaigns' ? campaignBarPoints : pipelineByType}
                valueFormatter={(v) => formatCurrency(v)}
                rightSlot={
                  adsReports.length > 0 ? (
                    <Select value={biChartMode} onValueChange={(v) => setBiChartMode(v as 'pipeline' | 'campaigns')}>
                      <SelectTrigger className="h-7 w-36 text-[11px] border-border bg-card shadow-none"><SelectValue /></SelectTrigger>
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
                title="Project value by document type"
                centerValue={formatCurrency(totalProjectValue)}
                centerLabel="Project value"
                slices={docCategorySlices}
              />
            </div>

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
                  <Button type="button" variant="outline" size="sm" onClick={() => onNavigate('workspace-reports')} className="h-7 text-[11px] shadow-none shrink-0">
                    Full Showcase
                  </Button>
                </CardHeader>
                <CardContent className="px-5 pb-5 pt-2 flex-1 flex flex-col justify-center">
                  {adsReports.length === 0 ? (
                    <div className="py-8 text-center border border-dashed border-border rounded-xl space-y-1.5">
                      <BarChart3 className="h-6 w-6 text-muted-foreground/50 mx-auto" />
                      <p className="text-xs font-medium text-foreground">No campaign reports published yet</p>
                      <p className="text-[11px] text-muted-foreground">Published Meta & Google Ads reports will appear here automatically.</p>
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
                              onClick={() => { onNavigate('workspace-reports'); void onViewAdsReport(rep.id) }}
                              className="px-3 py-2 flex items-center justify-between gap-2 hover:bg-muted/50 cursor-pointer text-xs"
                            >
                              <div className="min-w-0">
                                <p className="font-medium text-foreground truncate">{rep.report_name}</p>
                                <p className="text-[10.5px] text-muted-foreground">{rep.platform || 'Ads'} · {Number(sm.clicks || 0).toLocaleString()} clicks</p>
                              </div>
                              <span className="font-semibold tabular-nums-lining text-foreground shrink-0">{formatCurrency(Number(sm.spend || 0))}</span>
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
                    <CardDescription className="text-[11px]">Execution progress across your active projects and tasks</CardDescription>
                  </div>
                  <Button type="button" variant="outline" size="sm" onClick={() => onNavigate('workspace-tasks')} className="h-7 text-[11px] shadow-none shrink-0">
                    Task Board
                  </Button>
                </CardHeader>
                <CardContent className="px-5 pb-5 pt-2 flex-1 flex flex-col justify-between gap-4">
                  <div className="grid grid-cols-3 gap-2.5">
                    <div className="p-2.5 rounded-lg bg-muted/60 border border-border/70">
                      <p className="text-[10px] uppercase tracking-wider text-muted-foreground font-semibold">Milestones</p>
                      <p className="text-sm font-semibold text-foreground tabular-nums-lining mt-1">{completedMilestonesCount}/{totalMilestonesCount}</p>
                    </div>
                    <div className="p-2.5 rounded-lg bg-muted/60 border border-border/70">
                      <p className="text-[10px] uppercase tracking-wider text-muted-foreground font-semibold">Tasks Done</p>
                      <p className="text-sm font-semibold text-foreground tabular-nums-lining mt-1">{completedTasksCount}/{totalTasksCount} ({taskCompletionRate}%)</p>
                    </div>
                    <div className="p-2.5 rounded-lg bg-muted/60 border border-border/70">
                      <p className="text-[10px] uppercase tracking-wider text-muted-foreground font-semibold">Reports</p>
                      <p className="text-sm font-semibold text-foreground tabular-nums-lining mt-1">{workspaceReports.filter((r) => r.visibility === 'Published to Client').length}</p>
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

            <BreakdownTableCard
              title="Project delivery & budget breakdown"
              colHeaders={['Project · Stage', 'Tasks', 'Completion', 'Budget / Status']}
              rows={projectDeliveryRows}
              emptyMessage="No projects assigned to this workspace yet."
              rightSlot={<Button variant="outline" size="sm" onClick={() => onNavigate('projects')} className="h-7 text-xs shadow-none">Open Workspaces</Button>}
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
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <Card className="border-border bg-card shadow-none rounded-xl">
                <CardContent className="p-4 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Approvals & Reqs</span>
                    <Badge variant="secondary" className="text-[10px] bg-orchid-soft text-orchid border-0">{pendingProjectApprovals.length + pendingRequirements.length} Open</Badge>
                  </div>
                  <p className="text-xl font-semibold text-foreground tabular-nums-lining">{pendingProjectApprovals.length} Approvals · {pendingRequirements.length} Reqs</p>
                  <div className="flex items-center gap-2 pt-1">
                    <Button type="button" variant="outline" size="sm" onClick={() => onNavigate('workspace-approvals')} className="h-7 text-[11px] shadow-none">Review Approvals</Button>
                    <Button type="button" variant="ghost" size="sm" onClick={() => onNavigate('workspace-reqs')} className="h-7 text-[11px]">Requirements</Button>
                  </div>
                </CardContent>
              </Card>

              <Card className="border-border bg-card shadow-none rounded-xl">
                <CardContent className="p-4 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Meetings & Syncs</span>
                    <Calendar className="h-4 w-4 text-muted-foreground" />
                  </div>
                  <p className="text-xl font-semibold text-foreground tabular-nums-lining">{workspaceMeetings.length} Scheduled</p>
                  <div className="flex items-center justify-between pt-1">
                    <span className="text-[11px] text-muted-foreground truncate">{workspaceMeetings[0] ? `Next: ${workspaceMeetings[0].event_type}` : 'No meetings scheduled'}</span>
                    <Button type="button" variant="outline" size="sm" onClick={() => onNavigate('meetings')} className="h-7 text-[11px] shadow-none shrink-0">Meetings</Button>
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
                  <p className="text-xl font-semibold text-foreground tabular-nums-lining">{openTicketsList.length} Tickets · {statsSummary.latestNotifications} Unread</p>
                  <div className="flex items-center gap-2 pt-1">
                    <Button type="button" variant="outline" size="sm" onClick={() => onNavigate('support')} className="h-7 text-[11px] shadow-none">Support Center</Button>
                    <Button type="button" variant="ghost" size="sm" onClick={() => onNavigate('notifications')} className="h-7 text-[11px]">Notifications</Button>
                  </div>
                </CardContent>
              </Card>
            </div>

            {projects.length > 0 && (
              <div className="space-y-2.5">
                <div className="flex justify-between items-center">
                  <h3 className="text-sm font-semibold text-foreground">Project Operations & Sprint Health</h3>
                  <Button type="button" variant="link" size="sm" onClick={() => onNavigate('projects')} className="h-auto p-0 text-xs text-primary flex items-center gap-1">
                    View All <ChevronRight className="h-3 w-3" />
                  </Button>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {projects.slice(0, 4).map(proj => {
                    const pMils = workspaceMilestones.filter(m => m.project_id === proj.id)
                    const pTs = workspaceTasks.filter(t => t.project_id === proj.id)
                    const pct = (pTs.length > 0 || pMils.length > 0) ? calculateProjectProgress(pTs, pMils) : (proj.progress || 0)
                    const completed = pMils.length > 0 ? pMils.filter(m => m.status === 'Completed').length : (proj.milestones || []).filter(m => m.endsWith(' ✅')).length
                    const total = pMils.length > 0 ? pMils.length : (proj.milestones || []).length
                    const healthColor = pct >= 80 ? 'text-lime-text border-lime-brand/30 bg-lime-brand/10' : pct >= 50 ? 'text-orchid border-orchid/30 bg-orchid-soft' : 'text-destructive border-destructive/25 bg-destructive/10'
                    const healthLabel = pct >= 80 ? 'On Track' : pct >= 50 ? 'In Progress' : 'Needs Attention'

                    return (
                      <Card key={proj.id} className="bg-card border-border hover:border-primary/30 transition-all cursor-pointer shadow-none" onClick={() => { onNavigate('projects', { project: proj.id }) }}>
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
                          {total > 0 && <p className="text-[10.5px] text-muted-foreground">{completed} of {total} milestones completed</p>}
                        </CardContent>
                      </Card>
                    )
                  })}
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
              {publishedAuditReports.length > 0 && (
                <Card className="lg:col-span-5 bg-card border-border shadow-none rounded-xl">
                  <CardHeader className="px-5 py-3.5 border-b border-border/70 flex flex-row items-center justify-between">
                    <CardTitle className="text-[14px] font-semibold text-foreground">Published Audit Reports</CardTitle>
                    <Button type="button" variant="link" size="sm" onClick={() => onNavigate('workspace-reports')} className="h-auto p-0 text-xs text-primary">View All</Button>
                  </CardHeader>
                  <CardContent className="p-0 divide-y divide-border">
                    {publishedAuditReports.slice(0, 4).map((rep: any) => (
                      <div key={rep.id} className="px-4 py-3 flex items-center justify-between gap-2 text-xs">
                        <div className="min-w-0">
                          <p className="font-semibold text-foreground truncate">{rep.title}</p>
                          <p className="text-[10.5px] text-muted-foreground mt-0.5">{formatDate(rep.created_at)}</p>
                        </div>
                        <Button type="button" variant="outline" size="sm" onClick={onOpenAuditReports} className="h-7 text-[11px] shadow-none shrink-0">Inspect</Button>
                      </div>
                    ))}
                  </CardContent>
                </Card>
              )}

              <Card className={`${publishedAuditReports.length ? 'lg:col-span-7' : 'lg:col-span-12'} bg-card border-border shadow-none rounded-xl flex flex-col h-full`}>
                <CardHeader className="px-5 py-3.5 border-b border-border/70 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <CardTitle className="text-[14px] font-semibold text-foreground flex items-center gap-2">
                      <History className="h-4 w-4 text-primary" />
                      Audit & Activity Trail
                    </CardTitle>
                    <span className="text-[11px] text-muted-foreground tabular-nums-lining">{combinedAuditEntries.length} events</span>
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
                          auditFilterModule === mod ? 'bg-primary text-primary-foreground' : 'bg-card text-muted-foreground border-border hover:text-foreground'
                        )}
                      >
                        {mod}
                      </Button>
                    ))}
                  </div>
                </CardHeader>
                <CardContent className="p-4 max-h-[420px] overflow-y-auto">
                  {combinedAuditEntries.length === 0 ? (
                    <div className="text-center text-muted-foreground text-xs py-10">No audit activity recorded for {auditFilterModule}.</div>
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
}
