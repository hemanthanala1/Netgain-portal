'use client'

import { useMemo, useState } from 'react'
import dynamic from 'next/dynamic'
import {
  ArrowLeft, BarChart3, Briefcase, Check, CheckCircle2, Clock, Download,
  ExternalLink, Eye, FileCheck2, FileText, FolderOpen, Loader2, TrendingUp, X,
} from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { DataTable } from '@/components/ui/data-table'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Progress } from '@/components/ui/progress'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Textarea } from '@/components/ui/textarea'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { MonthlyBudgetLedgerCard } from '@/components/projects/MonthlyBudgetManager'
import { useToast } from '@/hooks/use-toast'
import { downloadAuthorizedFile, extractGoogleDriveFileId } from '@/lib/download-helper'
import { formatMonthKeyLabel, getProjectBudgetSummary } from '@/lib/project-budget'
import { calculateProjectProgress, getMilestoneProgressPct } from '@/lib/project-execution-types'
import { cn, formatCurrency, formatDate } from '@/lib/utils'
import type { ClientNavigationTarget, ClientPortalSession, ClientProject, SectionFetchState } from './types'
import { SectionErrorBanner, SectionLoadingState } from './section-feedback'

const AdsDashboard = dynamic(() => import('@/components/ads/ads-dashboard').then(m => m.AdsDashboard), {
  ssr: false,
  loading: () => (
    <div className="py-12 flex items-center justify-center text-xs text-muted-foreground gap-2">
      <Loader2 className="h-4 w-4 animate-spin text-primary" /> Loading Analytics Dashboard...
    </div>
  ),
})

const GoogleDriveExplorer = dynamic(() => import('@/components/ui/google-drive-explorer').then(m => m.GoogleDriveExplorer), {
  ssr: false,
  loading: () => (
    <div className="py-12 flex items-center justify-center text-xs text-muted-foreground gap-2">
      <Loader2 className="h-4 w-4 animate-spin text-primary" /> Loading File Explorer...
    </div>
  ),
})

interface ProjectsWorkspaceSectionProps {
  activeTab: string
  session: ClientPortalSession | null
  companySettings: any
  projects: ClientProject[]
  selectedProjectId: string | null
  linkedProjectParam: string | null
  linkedApprovalParam: string | null
  setSelectedProjectId: (id: string | null) => void
  onNavigate: (tab: string, target?: ClientNavigationTarget) => void
  coreError?: string | null
  onRetryCore: () => void
  workspaceState: SectionFetchState
  reportsState: SectionFetchState
  workspaceRequirements: any[]
  workspaceSubmissions: any[]
  workspaceFiles: any[]
  workspaceLinks: any[]
  workspaceReports: any[]
  workspaceTimeline: any[]
  workspaceApprovals: any[]
  workspaceMilestones: any[]
  workspaceTasks: any[]
  workspaceAnnouncements: any[]
  adsReports: any[]
  selectedAdsReport: any | null
  loadingAdsReport: boolean
  clientReportsTab: 'performance' | 'audits'
  setClientReportsTab: (v: 'performance' | 'audits') => void
  onSelectAdsReport: (report: any | null) => void
  onViewAdsReport: (reportId: string) => Promise<void>
  onRefreshWorkspace: () => Promise<void>
}

export function ProjectsWorkspaceSection({
  activeTab,
  session,
  companySettings,
  projects,
  selectedProjectId,
  linkedProjectParam,
  linkedApprovalParam,
  setSelectedProjectId,
  onNavigate,
  coreError,
  onRetryCore,
  workspaceState,
  reportsState,
  workspaceRequirements,
  workspaceSubmissions,
  workspaceFiles,
  workspaceLinks,
  workspaceReports,
  workspaceTimeline,
  workspaceApprovals,
  workspaceMilestones,
  workspaceTasks,
  workspaceAnnouncements,
  adsReports,
  selectedAdsReport,
  loadingAdsReport,
  clientReportsTab,
  setClientReportsTab,
  onSelectAdsReport,
  onViewAdsReport,
  onRefreshWorkspace,
}: ProjectsWorkspaceSectionProps) {
  const { toast } = useToast()
  const [clientProjectTab, setClientProjectTab] = useState<'overview' | 'milestones' | 'tasks' | 'files' | 'timeline'>('overview')
  const [activeSubmittingReq, setActiveSubmittingReq] = useState<any | null>(null)
  const [clientTextResponse, setClientTextResponse] = useState('')
  const [clientLinksInput, setClientLinksInput] = useState('')
  const [clientUploadFiles, setClientUploadFiles] = useState<File[]>([])
  const [clientSubmissionNotes, setClientSubmissionNotes] = useState('')
  const [submittingRequirementState, setSubmittingRequirementState] = useState(false)

  const reportsColumns = useMemo(() => [
    {
      header: 'Report Title',
      accessor: 'title',
      sortable: true,
      cell: (rep: any) => <span className="font-semibold text-foreground">{rep.title}</span>,
    },
    {
      header: 'Report Type',
      accessor: 'report_type',
      sortable: true,
      cell: (rep: any) => (
        <Badge className="bg-primary/10 text-primary border border-gold/20 text-[9px] capitalize">{rep.report_type}</Badge>
      ),
    },
    {
      header: 'Version',
      accessor: 'version',
      sortable: true,
      cell: (rep: any) => <span className="text-muted-foreground">V{rep.version}</span>,
    },
    {
      header: 'Publication Date',
      accessor: 'uploaded_at',
      sortable: true,
      cell: (rep: any) => <span className="text-muted-foreground">{formatDate(rep.uploaded_at)}</span>,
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
      ),
    },
  ], [toast])

  const handleWorkspaceApproval = async (id: string, action: 'approve' | 'reject') => {
    try {
      const response = await fetch('/api/client/workspace/actions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id, action }),
      })
      const result = await response.json()
      if (!response.ok) throw new Error(result.error || 'Unable to save decision')
      toast({ title: action === 'approve' ? 'Approval Granted' : 'Approval Declined' })
      await onRefreshWorkspace()
    } catch (error: any) {
      toast({ title: 'Action failed', description: error.message, variant: 'destructive' })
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
          formData.append('projectId', activeSubmittingReq.project_id)
          formData.append('category', 'Requirements')
          formData.append('uploadedBy', session?.name || 'Client')
          const res = await fetch('/api/project-files/upload', { method: 'POST', body: formData })
          const data = await res.json()
          if (!res.ok || data.error) throw new Error(data.error || 'File upload failed')
          uploadedUrls.push(data.url)
        }
      }

      const parsedLinks = clientLinksInput.split('\n').map(l => l.trim()).filter(l => l.length > 0)
      const response = await fetch('/api/client/workspace/actions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'submit',
          id: activeSubmittingReq.id,
          text: clientTextResponse,
          notes: clientSubmissionNotes,
          links: parsedLinks,
          files: uploadedUrls,
        }),
      })
      const result = await response.json()
      if (!response.ok) throw new Error(result.error || 'Submission failed')

      toast({ title: 'Requirement Submitted Successfully', description: activeSubmittingReq.title })
      setActiveSubmittingReq(null)
      setClientTextResponse('')
      setClientLinksInput('')
      setClientUploadFiles([])
      setClientSubmissionNotes('')
      await onRefreshWorkspace()
    } catch (e: any) {
      toast({ title: 'Submission Failed', description: e.message, variant: 'destructive' })
    } finally {
      setSubmittingRequirementState(false)
    }
  }

  // Only show full-tab error for workspace/project core failures; reports tab isolates Performance vs Audit failures.
  if (coreError && activeTab !== 'workspace-reports') {
    return <SectionErrorBanner message={coreError} onRetry={onRetryCore} />
  }

  if (activeTab === 'projects') {
    return (
      <div className="p-4 sm:p-6 lg:px-8 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h1 className="workspace-title">Project Workspaces</h1>
            <p className="text-xs text-muted-foreground mt-1">Track sprint milestones, progress, and managers assigned to your executions.</p>
          </div>
          {projects.length > 1 && (
            <Select value={selectedProjectId || ''} onValueChange={id => { onNavigate('projects', { project: id }); setClientProjectTab('overview') }}>
              <SelectTrigger className="h-8 w-full sm:w-48 bg-card border-border text-xs"><SelectValue placeholder="Select Project" /></SelectTrigger>
              <SelectContent>{projects.map(p => <SelectItem key={p.id} value={p.id}>{p.title}</SelectItem>)}</SelectContent>
            </Select>
          )}
        </div>

        {workspaceState.error && <SectionErrorBanner message={workspaceState.error} onRetry={workspaceState.onRetry} />}

        {projects.length === 0 ? (
          <div className="text-center py-20 border border-dashed border-border bg-card/10 rounded-2xl">
            <Briefcase className="h-8 w-8 mx-auto text-muted-foreground mb-2" />
            <p className="text-sm font-semibold text-muted-foreground">No active projects linked</p>
            <p className="text-xs text-muted-foreground mt-1">Once project kick-off commences, checklists and sprints will display here.</p>
          </div>
        ) : (() => {
          const proj = linkedProjectParam ? projects.find(p => p.id === linkedProjectParam) : projects.find(p => p.id === selectedProjectId) || projects[0]
          if (!proj) return <p role="status">This project is unavailable in your portal.</p>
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
              <div className="bg-card border border-border rounded-xl p-4 sm:p-5 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
                <div className="space-y-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <Badge className="bg-accent text-foreground border-border text-[9px] uppercase tracking-wider">{proj.type || 'Project'}</Badge>
                    <Badge className={`text-[10px] capitalize ${proj.status === 'active' || proj.status === 'Active' ? 'bg-[#10B981]/15 text-foreground border-[#10B981]/30' : proj.status === 'completed' || proj.status === 'Completed' ? 'bg-sky-500/20 text-sky-700 dark:text-sky-300 border-sky-400/30' : 'bg-muted text-foreground border-border'}`}>{proj.status}</Badge>
                  </div>
                  <h2 className="text-base sm:text-lg font-bold text-foreground break-words">{proj.title}</h2>
                  <p className="text-[10px] text-muted-foreground font-sans tabular-nums-lining">Project ID: {proj.docId}</p>
                </div>
                <div className="flex items-center justify-between sm:justify-end gap-6 w-full sm:w-auto sm:text-right border-t sm:border-t-0 border-border pt-3 sm:pt-0 shrink-0">
                  <div>
                    <p className="text-[9px] uppercase text-muted-foreground tracking-wider">Account Executive</p>
                    <p className="text-sm font-bold text-foreground mt-0.5">{proj.pm || 'Netgain Team'}</p>
                  </div>
                  <div className="text-right sm:text-center">
                    <p className="text-[9px] uppercase text-muted-foreground tracking-wider mb-0.5">Overall Progress</p>
                    <span className="text-2xl sm:text-3xl font-semibold text-foreground tabular-nums-lining">{overallProgress}%</span>
                  </div>
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="flex justify-between text-xs text-muted-foreground">
                  <span>Delivery Checklist Progress</span>
                  <span className="text-primary dark:text-orchid font-bold tabular-nums-lining">{overallProgress}%</span>
                </div>
                <Progress value={overallProgress} className="h-2 bg-muted" />
              </div>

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

              {workspaceState.loading && projMilestones.length === 0 && projTasks.length === 0 ? (
                <SectionLoadingState label="Loading workspace details..." />
              ) : (
                <>
                  {clientProjectTab === 'overview' && (
                    <div className="space-y-4">
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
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
                </>
              )}
            </div>
          )
        })()}
      </div>
    )
  }

  if (activeTab === 'workspace-reqs') {
    return (
      <div className="p-4 sm:p-6 lg:px-8 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h1 className="workspace-title">Project Requirements</h1>
            <p className="text-xs text-muted-foreground mt-1">Provide information, logo assets, brand guidelines, and access credentials requested by Netgain Studio.</p>
          </div>
          {projects.length > 1 && (
            <Select value={selectedProjectId || ''} onValueChange={id => onNavigate(activeTab, { project: id })}>
              <SelectTrigger className="h-8 w-full sm:w-48 bg-card border-border text-xs text-foreground"><SelectValue placeholder="Select Project" /></SelectTrigger>
              <SelectContent>
                {projects.map(p => <SelectItem key={p.id} value={p.id}>{p.title}</SelectItem>)}
              </SelectContent>
            </Select>
          )}
        </div>

        {workspaceState.error && <SectionErrorBanner message={workspaceState.error} onRetry={workspaceState.onRetry} />}
        {workspaceState.loading && workspaceRequirements.length === 0 ? (
          <SectionLoadingState label="Loading project requirements..." />
        ) : (
          <>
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
                            <div className="p-2.5 bg-red-500/10 border border-red-900/20 rounded-lg text-foreground/90">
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
          </>
        )}
      </div>
    )
  }

  if (activeTab === 'workspace-tasks') {
    const currentProj = projects.find(p => p.id === selectedProjectId) || projects[0]
    const projMilestones = currentProj ? workspaceMilestones.filter(m => m.project_id === currentProj.id) : []
    const projTasks = currentProj ? workspaceTasks.filter(t => t.project_id === currentProj.id) : []
    const calculatedProgress = currentProj
      ? ((projTasks.length > 0 || projMilestones.length > 0) ? calculateProjectProgress(projTasks, projMilestones) : (currentProj.progress || 0))
      : 0

    return (
      <div className="p-4 sm:p-6 lg:px-8 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h1 className="workspace-title">Tasks & Sprints</h1>
            <p className="text-xs text-muted-foreground mt-1">Monitor the active milestones, checklists, and execution stages of your projects.</p>
            <p className="text-[10px] text-muted-foreground mt-1">Read-only in the client portal. Admin updates sync here in real time.</p>
          </div>
          {projects.length > 1 && (
            <Select value={selectedProjectId || ''} onValueChange={id => onNavigate(activeTab, { project: id })}>
              <SelectTrigger className="h-8 w-full sm:w-48 bg-card border-border text-xs text-foreground"><SelectValue placeholder="Select Project" /></SelectTrigger>
              <SelectContent>
                {projects.map(p => <SelectItem key={p.id} value={p.id}>{p.title}</SelectItem>)}
              </SelectContent>
            </Select>
          )}
        </div>

        {workspaceState.error && <SectionErrorBanner message={workspaceState.error} onRetry={workspaceState.onRetry} />}
        {!currentProj ? (
          <div className="text-center py-8 text-muted-foreground text-xs">No active project workspace selected.</div>
        ) : workspaceState.loading && projMilestones.length === 0 && projTasks.length === 0 ? (
          <SectionLoadingState label="Loading project tasks and milestones..." />
        ) : (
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

            <div className="space-y-3">
              <h3 className="text-sm font-bold text-foreground tracking-wide uppercase">Project Milestones</h3>
              <div className="grid grid-cols-1 gap-3">
                {projMilestones.length > 0 ? projMilestones.map((m: any) => {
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
                }) : (
                  <div className="text-center py-8 text-muted-foreground italic border border-dashed border-border rounded-xl">No milestones defined for this project yet.</div>
                )}
              </div>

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
        )}
      </div>
    )
  }

  if (activeTab === 'workspace-files') {
    return (
      <div className="p-4 sm:p-6 lg:px-8 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h1 className="workspace-title">Files & Document Workspace</h1>
            <p className="text-xs text-muted-foreground mt-1">Review shared project documents, or upload brand guidelines, logos, and assets directly.</p>
          </div>
          {projects.length > 1 && (
            <Select value={selectedProjectId || ''} onValueChange={id => onNavigate(activeTab, { project: id })}>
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
            isClientPortal
            clientSessionId={session?.id}
          />
        ) : (
          <div className="text-center py-8 text-muted-foreground">No active project workspace selected.</div>
        )}
      </div>
    )
  }

  if (activeTab === 'workspace-reports') {
    return (
      <div className="p-4 sm:p-6 lg:px-8 space-y-6">
        {selectedAdsReport ? (
          <div className="space-y-4">
            <Button variant="outline" size="sm" onClick={() => onSelectAdsReport(null)} className="text-xs h-8 gap-1.5">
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
                {reportsState.error ? (
                  <SectionErrorBanner message={reportsState.error} onRetry={reportsState.onRetry} />
                ) : reportsState.loading && adsReports.length === 0 ? (
                  <SectionLoadingState label="Loading published performance reports..." />
                ) : adsReports.length === 0 ? (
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
                                onClick={() => onViewAdsReport(r.id)}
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
                {workspaceState.error ? (
                  <SectionErrorBanner message={workspaceState.error} onRetry={workspaceState.onRetry} />
                ) : (
                  <>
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
                      compact={row => ({ title: row.title, subtitle: row.report_type, value: formatDate(row.uploaded_at) })}
                      tabletColumns={['title', 'report_type', 'uploaded_at', 'actions']}
                      data={workspaceReports.filter((rep) => (!selectedProjectId || rep.project_id === selectedProjectId) && rep.visibility === 'Published to Client')}
                      columns={reportsColumns}
                      searchPlaceholder="Search reports by title..."
                      searchKeys={['title', 'report_type']}
                      exportFileName="project_reports"
                    />
                  </>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    )
  }

  // Workspace: Approvals Tab (with authorized deep link resolution)
  const authorizedProjectIds = new Set(projects.map(p => p.id))
  const resolvedDeepLinkApproval = linkedApprovalParam
    ? workspaceApprovals.find(a => a.id === linkedApprovalParam && authorizedProjectIds.has(a.project_id)) || null
    : null
  const activeApprovalProjectId = resolvedDeepLinkApproval?.project_id || selectedProjectId
  const visibleApprovals = workspaceApprovals.filter(a => a.project_id === activeApprovalProjectId && authorizedProjectIds.has(a.project_id))

  return (
    <div className="p-4 sm:p-6 lg:px-8 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="workspace-title">Approvals Queue</h1>
          <p className="text-xs text-muted-foreground mt-1">Review and sign-off on deliverables, requirements, and milestones.</p>
        </div>
        {projects.length > 1 && (
          <Select value={activeApprovalProjectId || ''} onValueChange={id => onNavigate(activeTab, { project: id })}>
            <SelectTrigger className="h-8 w-full sm:w-48 bg-card border-border text-xs text-foreground"><SelectValue placeholder="Select Project" /></SelectTrigger>
            <SelectContent>
              {projects.map(p => <SelectItem key={p.id} value={p.id}>{p.title}</SelectItem>)}
            </SelectContent>
          </Select>
        )}
      </div>

      {workspaceState.error && <SectionErrorBanner message={workspaceState.error} onRetry={workspaceState.onRetry} />}

      {linkedApprovalParam && !workspaceState.loading && !workspaceState.error && !resolvedDeepLinkApproval && (
        <p role="status" className="text-sm text-muted-foreground">This approval request is unavailable in your portal.</p>
      )}

      {workspaceState.loading && workspaceApprovals.length === 0 ? (
        <SectionLoadingState label="Loading project approvals..." />
      ) : activeApprovalProjectId ? (
        <div className="space-y-3">
          {visibleApprovals.map((approval: any) => {
            const isHighlighted = resolvedDeepLinkApproval?.id === approval.id
            return (
              <Card
                key={approval.id}
                data-approval-id={approval.id}
                className={cn(
                  'bg-card border-border transition-colors',
                  isHighlighted && 'border-primary ring-1 ring-primary/40 bg-primary/5'
                )}
              >
                <CardContent className="p-4 flex flex-col sm:flex-row justify-between gap-4">
                  <div className="flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <h4 className="text-sm font-semibold text-foreground">{approval.title}</h4>
                      {isHighlighted && (
                        <Badge className="bg-primary/15 text-primary border border-primary/25 text-[10px]">Focused Request</Badge>
                      )}
                    </div>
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
                          onClick={() => handleWorkspaceApproval(approval.id, 'approve')}
                        >
                          Approve
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-8 text-xs border-red-500/20 text-red-400 hover:bg-red-500/10"
                          onClick={() => handleWorkspaceApproval(approval.id, 'reject')}
                        >
                          Decline
                        </Button>
                      </>
                    )}
                  </div>
                </CardContent>
              </Card>
            )
          })}
          {visibleApprovals.length === 0 && (
            <div className="text-center py-8 text-muted-foreground text-xs border border-dashed border-border rounded-xl">No pending approvals.</div>
          )}
        </div>
      ) : (
        <div className="text-center py-8 text-muted-foreground">No active project workspace selected.</div>
      )}
    </div>
  )
}
