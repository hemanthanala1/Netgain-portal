'use client'
import { saveProjectNotification } from '@/lib/project-notifications'
import { requireSavedRow } from '@/lib/confirmed-write'
import { useState, useEffect, useRef, Suspense, useMemo } from 'react'
import { useSearchParams } from 'next/navigation'
import { Card, CardContent } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog'
import { PageHeader } from '@/components/ui/page-header'
import { Drawer } from '@/components/ui/drawer'
import { FormInput, FormTextarea, FormSelect } from '@/components/ui/form-inputs'
import { DeleteDialog } from '@/components/ui/dialog-variants'
import { EmptyState } from '@/components/ui/empty-state'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem,
  DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Progress } from '@/components/ui/progress'
import { Checkbox } from '@/components/ui/checkbox'
import { Slider } from '@/components/ui/slider'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from '@/components/ui/table'
import { useConfirmDialog } from '@/components/ui/confirm-dialog'
import { PromptViewer } from '@/components/ui/prompt-viewer'
import { ApprovalBadge } from '@/components/ui/approval-badge'
import { FileUpload } from '@/components/ui/file-upload'
import { VersionTimeline, UniversalTimeline } from '@/components/ui/version-timeline'
import { ProjectManagerAutocomplete } from '@/components/ui/project-manager-autocomplete'
import { GoogleDriveExplorer } from '@/components/ui/google-drive-explorer'
import {
  Search, Plus, Zap, Calendar, DollarSign, Users, Download, Edit, Trash2,
  History, Loader2, Sparkles, Copy, ExternalLink, Upload, Eye, EyeOff, Lock,
  TrendingUp, Target, Globe, Phone, Mail, MapPin, Building2, FileText, X, Link2, Briefcase, Settings,
  BarChart3, CheckCircle2, XCircle, FileSpreadsheet, ArrowLeft, RefreshCw, AlertCircle, ChevronDown
} from 'lucide-react'
import { usePermissions } from '@/hooks/use-permissions'
import { useCRMClients } from '@/hooks/use-crm-clients'
import { UploadReportModal } from '@/components/ads/upload-report-modal'
import { AdsDashboard } from '@/components/ads/ads-dashboard'
import { generateSampleAdsData, ingestAdsReport } from '@/lib/ads/parser'
import { formatters } from '@/lib/ads/aggregator'
import type { AdsReportRecord, ParsedAdsReportData } from '@/lib/ads/types'
import { formatCurrency, formatDate, generateDocId } from '@/lib/utils'
import { generateCampaignPrompt, copyToClipboard, downloadAsTextFile } from '@/lib/ai-utils'
import type { CampaignStrategyForm } from '@/lib/ai-types'
import { useToast } from '@/hooks/use-toast'
import { supabase, isSupabaseConfigured } from '@/lib/supabase'
import { downloadAuthorizedFile, resolvePortalAuth } from '@/lib/download-helper'
import { ClientAutocomplete } from '@/components/ui/client-autocomplete'
import { getCachedData, setCachedData, invalidateCache } from '@/lib/data-cache'
import { DataTable } from '@/components/ui/data-table'
import { TableSkeleton } from '@/components/ui/skeletons'
import { logSystemActivity } from '@/lib/activity-helper'
import { useUser } from '@/components/user-provider'
import {
  EmployeeDashboardView,
  WorkLogSubmissionDrawer,
  ManagerApprovalsQueue,
  MilestonesTaskTree,
  ProjectAnalyticsDashboard,
  EmployeeProductivityCard,
  ProjectActivityTimeline,
  ClientPortalView,
  FutureIntegrationsPanel
} from '@/components/projects/ProjectExecutionSystem'
import {
  Milestone, TaskItem, WorkLog, ActivityTimelineItem, ProjectAnnouncement,
  calculateProjectAnalytics, calculateProjectProgress, TaskStatus, parseAssignees
} from '@/lib/project-execution-types'
import {
  BudgetMode,
  MonthlyBudgetEntry,
  formatMonthKeyLabel,
  getProjectBudgetSummary,
  hydrateProjectBudgetFields,
  isRecurringBudgetProjectType,
} from '@/lib/project-budget'
import {
  MonthlyBudgetEditor,
  MonthlyBudgetLedgerCard,
  MonthlyBudgetDraft,
  createDefaultMonthlyDraft,
  mergeMonthlyDraftIfPresent,
} from '@/components/projects/MonthlyBudgetManager'

type Project = {
  id: string; title: string; client: string; type: string; budget: number; spent: number;
  budgetMode?: BudgetMode; monthlyBudgets?: MonthlyBudgetEntry[];
  timeline: string; status: string; progress: number; milestones: string[]; startDate: string; pm: string; history: { date: string; action: string; canDownload?: boolean }[];
  prompt?: string; approvalStatus?: string; businessDetails?: CampaignStrategyForm; currentStage?: string; sprintGoal?: string
}

function mapDbProjectRow(p: any): Project {
  let extra: any = {
    type: 'Web Development', budget: 0, spent: 0, timeline: '', progress: 0,
    milestones: [] as string[], startDate: p.created, pm: 'Devon S.',
    currentStage: '', sprintGoal: '', prompt: '', approvalStatus: 'draft', businessDetails: undefined,
  }
  if (p.stack) {
    try { extra = { ...extra, ...JSON.parse(p.stack) } } catch { extra.pm = p.stack }
  }
  const budgetInfo = hydrateProjectBudgetFields(extra, Number(extra.budget) || 0, Number(extra.spent) || 0)
  return {
    id: p.id,
    title: p.title,
    client: p.client,
    type: extra.type,
    budget: budgetInfo.budget,
    spent: budgetInfo.spent,
    budgetMode: budgetInfo.budgetMode,
    monthlyBudgets: budgetInfo.monthlyBudgets,
    timeline: extra.timeline,
    status: p.status,
    progress: Number(extra.progress) || 0,
    milestones: Array.isArray(extra.milestones) ? extra.milestones : [],
    startDate: extra.startDate || p.created,
    pm: extra.pm,
    currentStage: extra.currentStage || '',
    sprintGoal: extra.sprintGoal || '',
    history: Array.isArray(p.history) ? p.history : [],
    prompt: extra.prompt || '',
    approvalStatus: extra.approvalStatus || 'draft',
    businessDetails: extra.businessDetails || undefined,
  }
}

const statusColors: Record<string, string> = {
  active: 'text-emerald-400 bg-emerald-500/10', planned: 'text-blue-400 bg-blue-500/10',
  completed: 'text-muted-foreground bg-muted', paused: 'text-yellow-400 bg-yellow-500/10'
}

function CampaignStrategyPageContent() {
  const [projects, setProjects] = useState<Project[]>([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [showCreate, setShowCreate] = useState(false)
  const [editId, setEditId] = useState<string | null>(null)
  const [deleteId, setDeleteId] = useState<string | null>(null)
  const [detailProject, setDetailProject] = useState<Project | null>(null)
  const [generatedPrompt, setGeneratedPrompt] = useState('')
  const [activeTab, setActiveTab] = useState('overview')
  const [currentStep, setCurrentStep] = useState(0)
  const [newVersion, setNewVersion] = useState('')
  const [categories, setCategories] = useState<string[]>(['Digital Marketing', 'E-Commerce', 'SaaS', 'Real Estate', 'Healthcare', 'Education', 'F&B', 'Fashion', 'Technology', 'Professional Services', 'Other'])
  const [showManageCategories, setShowManageCategories] = useState(false)
  const [newCategoryName, setNewCategoryName] = useState('')
  const { toast } = useToast()
  const { confirm: confirmDialog, ConfirmDialog } = useConfirmDialog()
  const [generating, setGenerating] = useState(false)
  const { user } = useUser()
  const [adminStorageSettings, setAdminStorageSettings] = useState<any>(null)
  
  // ── PROJECT EXECUTION & PRODUCTIVITY TRACKING SYSTEM STATES ──
  const [viewRoleMode, setViewRoleMode] = useState<'admin' | 'employee' | 'client'>('admin')
  const [currentEmployee, setCurrentEmployee] = useState<string>(user?.name || '')
  const [executionMilestones, setExecutionMilestones] = useState<Milestone[]>([])
  const [executionTasks, setExecutionTasks] = useState<TaskItem[]>([])
  const [executionWorkLogs, setExecutionWorkLogs] = useState<WorkLog[]>([])
  const [executionTimeline, setExecutionTimeline] = useState<ActivityTimelineItem[]>([])
  const [executionAnnouncements, setExecutionAnnouncements] = useState<ProjectAnnouncement[]>([])
  const [workLogTaskToSubmit, setWorkLogTaskToSubmit] = useState<TaskItem | null>(null)
  const [teamMembersList, setTeamMembersList] = useState<any[]>([])

  // Sync currentEmployee with the logged-in user's name (or first team member fallback) once auth/team loads
  useEffect(() => {
    if (user?.name && !currentEmployee) {
      let active = true
      queueMicrotask(() => {
        if (active) setCurrentEmployee(user.name)
      })
      return () => { active = false }
    } else if (!currentEmployee && teamMembersList.length > 0) {
      let active = true
      queueMicrotask(() => {
        if (active) setCurrentEmployee(teamMembersList[0].name)
      })
      return () => { active = false }
    }
  }, [user?.name, teamMembersList, currentEmployee])

  const buildProjectStackJson = (proj: Project, overrides: Partial<Project> = {}) => {
    const merged = { ...proj, ...overrides }
    const budgetSummary = getProjectBudgetSummary(merged)
    return JSON.stringify({
      type: merged.type,
      budget: budgetSummary.totalBudget,
      spent: merged.spent,
      budgetMode: budgetSummary.mode,
      monthlyBudgets: budgetSummary.entries,
      timeline: merged.timeline,
      progress: merged.progress,
      milestones: merged.milestones,
      startDate: merged.startDate,
      pm: merged.pm,
      currentStage: merged.currentStage || '',
      sprintGoal: merged.sprintGoal || '',
      prompt: merged.prompt,
      approvalStatus: merged.approvalStatus,
      businessDetails: merged.businessDetails
    })
  }

  const persistProjectProgressAndSpent = async (proj: Project, newProgress: number, newSpent?: number) => {
    const updatedProj: Project = {
      ...proj,
      progress: newProgress,
      ...(newSpent !== undefined ? { spent: newSpent } : {})
    }
    setDetailProject(prev => (prev && prev.id === proj.id ? updatedProj : prev))
    setProjects(prev => {
      const next = prev.map(p => (p.id === proj.id ? updatedProj : p))
      setCachedData('projects', next)
      return next
    })

    if (isSupabaseConfigured()) {
      const { error } = await supabase
        .from('projects')
        .update({ stack: buildProjectStackJson(updatedProj) })
        .eq('id', proj.id)
      if (error) console.error('Error persisting project stack:', error)
    }
    return updatedProj
  }

  /** Keep parent milestone status synced when tasks inside it are added, edited, deleted, or updated */
  const syncParentMilestonesWithTasks = async (
    tasksList: TaskItem[],
    milestonesList: Milestone[],
    targetMilestoneIds?: Array<string | undefined | null>
  ): Promise<Milestone[]> => {
    const idFilter = targetMilestoneIds
      ? new Set(targetMilestoneIds.filter((id): id is string => Boolean(id)))
      : null
    if (idFilter && idFilter.size === 0) return milestonesList

    const updatesToPersist: Array<{ id: string; status: Milestone['status'] }> = []
    const nextMilestones = milestonesList.map(m => {
      if (idFilter && !idFilter.has(m.id)) return m
      if (m.status === 'Blocked' || m.status === 'Paused') return m

      const activeTasks = tasksList.filter(t => t.milestone_id === m.id && t.status !== 'Cancelled')
      if (activeTasks.length === 0) return m

      const allDone = activeTasks.every(t => t.status === 'Completed' || (Number(t.progress) || 0) >= 100)
      const anyStarted = activeTasks.some(
        t => (Number(t.progress) || 0) > 0 || ['In Progress', 'Review', 'Completed'].includes(t.status)
      )
      const derivedStatus: Milestone['status'] = allDone ? 'Completed' : anyStarted ? 'In Progress' : 'Pending'

      if (m.status !== derivedStatus) {
        updatesToPersist.push({ id: m.id, status: derivedStatus })
        return { ...m, status: derivedStatus }
      }
      return m
    })

    if (updatesToPersist.length > 0) {
      setExecutionMilestones(nextMilestones)
      if (isSupabaseConfigured()) {
        await Promise.all(
          updatesToPersist.map(u => supabase.from('project_milestones').update({ status: u.status }).eq('id', u.id))
        )
      }
    }
    return nextMilestones
  }

  // Handlers for Work Log Approvals & Progress recalculation
  const handleApproveWorkLog = async (logId: string) => {
    const log = executionWorkLogs.find(w => w.id === logId)
    if (!log || log.status === 'Approved') return

    const now = new Date()
    const reviewerName = user?.name || 'Admin Manager'

    if (isSupabaseConfigured()) {
      try {
        const { error: logErr } = await supabase.from('project_work_logs').update({
          status: 'Approved',
          reviewed_by: reviewerName,
          reviewed_at: now.toISOString()
        }).eq('id', logId)
        if (logErr) throw logErr

        const taskObj = executionTasks.find(t => t.id === log.task_id)
        const nextProgress = Math.max(taskObj?.progress || 0, log.progress_after || 0)
        const nextHours = Math.round(((taskObj?.logged_hours || 0) + (log.hours_spent || 0)) * 100) / 100
        const nextStatus: TaskStatus = nextProgress >= 100 ? 'Completed' : 'In Progress'

        if (taskObj) {
          const { error: taskErr } = await supabase.from('project_tasks').update({
            progress: nextProgress,
            logged_hours: nextHours,
            status: nextStatus,
            updated_at: now.toISOString()
          }).eq('id', log.task_id)
          if (taskErr) throw taskErr
        }

        const updatedTasks = executionTasks.map(t =>
          t.id === log.task_id
            ? { ...t, progress: nextProgress, logged_hours: nextHours, status: nextStatus, updated_at: now.toISOString() }
            : t
        )
        const updatedLogs = executionWorkLogs.map(w =>
          w.id === logId ? { ...w, status: 'Approved' as const, reviewed_by: reviewerName, reviewed_at: now.toISOString() } : w
        )
        setExecutionWorkLogs(updatedLogs)
        setExecutionTasks(updatedTasks)

        const syncedMilestones = await syncParentMilestonesWithTasks(updatedTasks, executionMilestones, [taskObj?.milestone_id || log.milestone_id])
        const newProjectProgress = calculateProjectProgress(updatedTasks, syncedMilestones)
        const logCost = log.calculated_cost || ((log.hours_spent || 0) * (log.hourly_rate || 500))
        const totalApprovedSpent = Math.round(
          updatedLogs
            .filter(w => w.status === 'Approved')
            .reduce((sum, w) => sum + (Number(w.calculated_cost) || ((Number(w.hours_spent) || 0) * (Number(w.hourly_rate) || 500))), 0) * 100
        ) / 100

        if (detailProject) {
          await persistProjectProgressAndSpent(detailProject, newProjectProgress, totalApprovedSpent)
        }

        const noteText = `Approved ${log.employee_name}'s work log (${log.hours_spent} hrs, progress ${log.progress_before}% → ${log.progress_after}%). Cost ${formatCurrency(logCost)} added.`
        await supabase.from('project_activity_timeline').insert({
          project_id: detailProject?.id || log.project_id,
          user_name: reviewerName,
          action: 'Admin Approved Work Log',
          notes: noteText
        })
        toast({ title: '✅ Work Log Approved!', description: `Task progress updated to ${nextProgress}%. Internal cost added.` })
      } catch (e: any) {
        console.error('Error persisting approval to DB:', e)
        toast({ title: 'Approval Failed', description: e.message || 'Could not persist approval.', variant: 'destructive' })
      }
    }
  }

  const handleRequestChangesWorkLog = async (logId: string, feedback: string) => {
    const log = executionWorkLogs.find(w => w.id === logId)
    const reviewerName = user?.name || 'Admin Manager'
    setExecutionWorkLogs(prev => prev.map(w => w.id === logId ? {
      ...w,
      status: 'Changes Requested' as const,
      reviewer_feedback: feedback,
      reviewed_by: reviewerName,
      reviewed_at: new Date().toISOString()
    } : w))

    if (isSupabaseConfigured()) {
      try {
        const { error } = await supabase.from('project_work_logs').update({
          status: 'Changes Requested',
          reviewer_feedback: feedback,
          reviewed_by: reviewerName,
          reviewed_at: new Date().toISOString()
        }).eq('id', logId)
        if (error) throw error

        if (detailProject?.id) {
          await supabase.from('project_activity_timeline').insert({
            project_id: detailProject.id,
            user_name: reviewerName,
            action: 'Work Log Changes Requested',
            notes: `Requested changes for ${log?.employee_name || 'employee'}: "${feedback}"`
          })
        }
      } catch (e: any) {
        console.error(e)
        toast({ title: 'Error updating work log', description: e.message, variant: 'destructive' })
      }
    }
  }

  const handleRejectWorkLog = async (logId: string) => {
    const log = executionWorkLogs.find(w => w.id === logId)
    const reviewerName = user?.name || 'Admin Manager'
    setExecutionWorkLogs(prev => prev.map(w => w.id === logId ? {
      ...w,
      status: 'Rejected' as const,
      reviewed_by: reviewerName,
      reviewed_at: new Date().toISOString()
    } : w))

    if (isSupabaseConfigured()) {
      try {
        const { error } = await supabase.from('project_work_logs').update({
          status: 'Rejected',
          reviewed_by: reviewerName,
          reviewed_at: new Date().toISOString()
        }).eq('id', logId)
        if (error) throw error

        if (detailProject?.id) {
          await supabase.from('project_activity_timeline').insert({
            project_id: detailProject.id,
            user_name: reviewerName,
            action: 'Work Log Rejected',
            notes: `Rejected ${log?.employee_name || 'employee'}'s work log (${log?.hours_spent || 0} hrs)`
          })
        }
        toast({ title: 'Work log rejected' })
      } catch (e: any) {
        console.error(e)
        toast({ title: 'Error rejecting work log', description: e.message, variant: 'destructive' })
      }
    }
  }

  const handleSubmitWorkLog = async (logData: Partial<WorkLog>) => {
    if (!detailProject?.id || !isSupabaseConfigured()) return
    const actorName = logData.employee_name || currentEmployee || user?.name || 'Team Member'
    const matchedMemberForLog = teamMembersList.find(
      m => m.team_member_id === logData.employee_id || m.id === logData.employee_id || m.name?.toLowerCase() === actorName.toLowerCase()
    )
    try {
      const { data: inserted, error } = await supabase.from('project_work_logs').insert({
        project_id: detailProject.id,
        task_id: logData.task_id,
        milestone_id: logData.milestone_id || null,
        employee_id: matchedMemberForLog?.team_member_id || null,
        employee_name: actorName,
        work_completed: logData.work_completed,
        progress_before: logData.progress_before || 0,
        progress_after: logData.progress_after || 0,
        hours_spent: logData.hours_spent || 0,
        hourly_rate: logData.hourly_rate || 500,
        calculated_cost: logData.calculated_cost || (logData.hours_spent || 0) * (logData.hourly_rate || 500),
        files_modified: logData.files_modified || [],
        blockers: logData.blockers || null,
        attachments: logData.attachments || [],
        status: 'Pending'
      }).select().single()

      if (error) throw error

      const hydratedLog: WorkLog = {
        ...(inserted as WorkLog),
        task_title: logData.task_title,
        milestone_title: logData.milestone_title
      }
      setExecutionWorkLogs(prev => [hydratedLog, ...prev])

      const noteText = `Submitted work log for ${logData.task_title} (${logData.hours_spent} hrs logged, progress ${logData.progress_before}% → ${logData.progress_after}%)`
      await supabase.from('project_activity_timeline').insert({
        project_id: detailProject.id,
        user_name: actorName,
        action: 'Work Log Submitted',
        notes: noteText
      })
      toast({ title: 'Work log submitted!', description: 'Awaiting manager approval.' })
    } catch (e: any) {
      console.error(e)
      toast({ title: 'Error submitting work log', description: e.message, variant: 'destructive' })
    }
  }

  const handleAddExecutionMilestone = async (milestoneData: Partial<Milestone>) => {
    if (!detailProject?.id || !isSupabaseConfigured()) return
    const actorName = user?.name || 'Admin Manager'
    try {
      const { data: inserted, error } = await supabase.from('project_milestones').insert({
        project_id: detailProject.id,
        title: milestoneData.title,
        description: milestoneData.description || null,
        status: milestoneData.status || 'Pending',
        order_index: milestoneData.order_index || (executionMilestones.length + 1)
      }).select().single()
      if (error) throw error

      const nextMilestones = [...executionMilestones, inserted as Milestone]
      setExecutionMilestones(nextMilestones)
      const newProgress = calculateProjectProgress(executionTasks, nextMilestones)
      await persistProjectProgressAndSpent(detailProject, newProgress)

      await supabase.from('project_activity_timeline').insert({
        project_id: detailProject.id,
        user_name: actorName,
        action: 'Milestone Created',
        notes: `Created milestone "${inserted.title}"`
      })
      toast({ title: 'Milestone Created', description: inserted.title })
    } catch (e: any) {
      toast({ title: 'Error creating milestone', description: e.message, variant: 'destructive' })
    }
  }

  const handleUpdateMilestoneStatus = async (milestoneId: string, status: Milestone['status']) => {
    if (!detailProject?.id || !isSupabaseConfigured()) return
    const actorName = user?.name || 'Admin Manager'
    try {
      const { error } = await supabase.from('project_milestones').update({ status }).eq('id', milestoneId)
      if (error) throw error

      const nextMilestones = executionMilestones.map(m => m.id === milestoneId ? { ...m, status } : m)
      setExecutionMilestones(nextMilestones)
      const newProgress = calculateProjectProgress(executionTasks, nextMilestones)
      await persistProjectProgressAndSpent(detailProject, newProgress)

      const mObj = executionMilestones.find(m => m.id === milestoneId)
      await supabase.from('project_activity_timeline').insert({
        project_id: detailProject.id,
        user_name: actorName,
        action: 'Milestone Updated',
        notes: `Milestone "${mObj?.title || ''}" marked as ${status}`
      })
      toast({ title: 'Milestone Updated', description: `${mObj?.title} → ${status}` })
    } catch (e: any) {
      toast({ title: 'Error updating milestone', description: e.message, variant: 'destructive' })
    }
  }

  const handleDeleteExecutionMilestone = async (milestoneId: string) => {
    if (!detailProject?.id || !isSupabaseConfigured()) return
    const confirmed = await confirmDialog({
      title: 'Delete Milestone',
      description: 'Delete this milestone? Tasks inside will become General Tasks.',
      confirmText: 'Delete',
      variant: 'destructive',
    })
    if (!confirmed) return
    const actorName = user?.name || 'Admin Manager'
    try {
      const mObj = executionMilestones.find(m => m.id === milestoneId)
      const { error } = await supabase.from('project_milestones').delete().eq('id', milestoneId)
      if (error) throw error

      const nextMilestones = executionMilestones.filter(m => m.id !== milestoneId)
      const nextTasks = executionTasks.map(t => t.milestone_id === milestoneId ? { ...t, milestone_id: undefined, milestone_title: 'General' } : t)
      setExecutionMilestones(nextMilestones)
      setExecutionTasks(nextTasks)

      const newProgress = calculateProjectProgress(nextTasks, nextMilestones)
      await persistProjectProgressAndSpent(detailProject, newProgress)

      await supabase.from('project_activity_timeline').insert({
        project_id: detailProject.id,
        user_name: actorName,
        action: 'Milestone Deleted',
        notes: `Deleted milestone "${mObj?.title || milestoneId}"`
      })
      toast({ title: 'Milestone Deleted' })
    } catch (e: any) {
      toast({ title: 'Error deleting milestone', description: e.message, variant: 'destructive' })
    }
  }

  const handleAddTask = async (newTask: Partial<TaskItem>) => {
    if (!detailProject?.id || !isSupabaseConfigured()) return
    const actorName = user?.name || 'Admin Manager'
    const assigneesList = parseAssignees(newTask.assigned_to || '')
    const matchedSingleMember = assigneesList.length === 1
      ? teamMembersList.find(m => m.name?.toLowerCase() === assigneesList[0].toLowerCase())
      : null

    try {
      const { data: inserted, error } = await supabase.from('project_tasks').insert({
        project_id: detailProject.id,
        milestone_id: newTask.milestone_id || null,
        title: newTask.title || 'New Task',
        description: newTask.description || '',
        assigned_to: newTask.assigned_to || (teamMembersList[0]?.name || 'Unassigned'),
        assigned_employee_id: matchedSingleMember?.team_member_id || null,
        due_date: newTask.due_date || null,
        priority: newTask.priority || 'Medium',
        estimated_hours: newTask.estimated_hours || 0,
        status: 'Pending',
        progress: 0
      }).select().single()

      if (error) throw error

      const milestoneTitle = executionMilestones.find(m => m.id === inserted.milestone_id)?.title || newTask.milestone_title || 'General'
      const createdTask: TaskItem = { ...(inserted as TaskItem), milestone_title: milestoneTitle }
      const nextTasks = [createdTask, ...executionTasks]
      setExecutionTasks(nextTasks)

      const syncedMilestones = await syncParentMilestonesWithTasks(nextTasks, executionMilestones, [inserted.milestone_id])
      const newProgress = calculateProjectProgress(nextTasks, syncedMilestones)
      await persistProjectProgressAndSpent(detailProject, newProgress)

      const noteText = `Assigned task "${createdTask.title}" to ${createdTask.assigned_to} with ${createdTask.priority} Priority (${createdTask.estimated_hours} hrs est.)`
      await supabase.from('project_activity_timeline').insert({
        project_id: detailProject.id,
        user_name: actorName,
        action: 'Task Assigned',
        notes: noteText
      })
      toast({ title: 'Task Created & Assigned', description: `Assigned to ${createdTask.assigned_to}` })
    } catch (e: any) {
      console.error(e)
      toast({ title: 'Error creating task', description: e.message, variant: 'destructive' })
    }
  }

  const handleEditTask = async (taskId: string, updates: Partial<TaskItem>) => {
    if (!detailProject?.id || !isSupabaseConfigured()) return
    const actorName = user?.name || 'Admin Manager'
    const existingTask = executionTasks.find(t => t.id === taskId)
    const assigneesList = parseAssignees(updates.assigned_to || '')
    const matchedSingleMember = assigneesList.length === 1
      ? teamMembersList.find(m => m.name?.toLowerCase() === assigneesList[0].toLowerCase())
      : null

    try {
      const { data: updatedRow, error } = await supabase.from('project_tasks').update({
        title: updates.title,
        description: updates.description || '',
        assigned_to: updates.assigned_to,
        assigned_employee_id: matchedSingleMember?.team_member_id || null,
        milestone_id: updates.milestone_id || null,
        due_date: updates.due_date || null,
        priority: updates.priority,
        estimated_hours: updates.estimated_hours,
        updated_at: new Date().toISOString()
      }).eq('id', taskId).select().single()

      if (error) throw error

      const milestoneTitle = executionMilestones.find(m => m.id === updatedRow.milestone_id)?.title || 'General'
      const nextTasks = executionTasks.map(t => t.id === taskId ? { ...(updatedRow as TaskItem), milestone_title: milestoneTitle } : t)
      setExecutionTasks(nextTasks)

      const syncedMilestones = await syncParentMilestonesWithTasks(nextTasks, executionMilestones, [existingTask?.milestone_id, updatedRow.milestone_id])
      const newProgress = calculateProjectProgress(nextTasks, syncedMilestones)
      await persistProjectProgressAndSpent(detailProject, newProgress)

      await supabase.from('project_activity_timeline').insert({
        project_id: detailProject.id,
        user_name: actorName,
        action: 'Task Updated',
        notes: `Updated task "${updatedRow.title}"`
      })
      toast({ title: 'Task Updated' })
    } catch (e: any) {
      toast({ title: 'Error updating task', description: e.message, variant: 'destructive' })
    }
  }

  const handleDeleteTask = async (taskId: string) => {
    if (!detailProject?.id || !isSupabaseConfigured()) return
    const confirmed = await confirmDialog({
      title: 'Delete Task',
      description: 'Delete this task and its associated work logs?',
      confirmText: 'Delete',
      variant: 'destructive',
    })
    if (!confirmed) return
    const actorName = user?.name || 'Admin Manager'
    try {
      const taskObj = executionTasks.find(t => t.id === taskId)
      const { error } = await supabase.from('project_tasks').delete().eq('id', taskId)
      if (error) throw error

      const nextTasks = executionTasks.filter(t => t.id !== taskId)
      const nextLogs = executionWorkLogs.filter(w => w.task_id !== taskId)
      setExecutionTasks(nextTasks)
      setExecutionWorkLogs(nextLogs)

      const syncedMilestones = await syncParentMilestonesWithTasks(nextTasks, executionMilestones, [taskObj?.milestone_id])
      const newProgress = calculateProjectProgress(nextTasks, syncedMilestones)
      const recalculatedSpent = Math.round(
        nextLogs
          .filter(w => w.status === 'Approved')
          .reduce((sum, w) => sum + (Number(w.calculated_cost) || ((Number(w.hours_spent) || 0) * (Number(w.hourly_rate) || 500))), 0) * 100
      ) / 100
      await persistProjectProgressAndSpent(detailProject, newProgress, recalculatedSpent)

      await supabase.from('project_activity_timeline').insert({
        project_id: detailProject.id,
        user_name: actorName,
        action: 'Task Deleted',
        notes: `Deleted task "${taskObj?.title || taskId}"`
      })
      toast({ title: 'Task Deleted' })
    } catch (e: any) {
      toast({ title: 'Error deleting task', description: e.message, variant: 'destructive' })
    }
  }

  const handleUpdateTaskStatus = async (taskId: string, newStatus: TaskStatus, newProgress: number) => {
    if (!detailProject?.id || !isSupabaseConfigured()) return
    const now = new Date()
    const actorName = user?.name || 'Admin Manager'

    const updatedTasks = executionTasks.map(t => t.id === taskId ? {
      ...t,
      status: newStatus,
      progress: newProgress,
      updated_at: now.toISOString()
    } : t)
    setExecutionTasks(updatedTasks)

    const taskObj = executionTasks.find(t => t.id === taskId)

    try {
      const { error: tErr } = await supabase.from('project_tasks').update({
        status: newStatus,
        progress: newProgress,
        updated_at: now.toISOString()
      }).eq('id', taskId)
      if (tErr) throw tErr

      const syncedMilestones = await syncParentMilestonesWithTasks(updatedTasks, executionMilestones, [taskObj?.milestone_id])
      const updatedProgress = calculateProjectProgress(updatedTasks, syncedMilestones)
      await persistProjectProgressAndSpent(detailProject, updatedProgress)

      await supabase.from('project_activity_timeline').insert({
        project_id: detailProject.id,
        user_name: actorName,
        action: 'Status Updated',
        notes: `Updated task "${taskObj?.title}" status to ${newStatus} (${newProgress}%)`
      })
      toast({ title: 'Task Status Updated', description: `Set to ${newStatus} (${newProgress}%)` })
    } catch (e: any) {
      console.error(e)
      toast({ title: 'Error updating task status', description: e.message, variant: 'destructive' })
    }
  }

  const handleAddAnnouncement = async (data: { title: string; content: string; visibility: 'Published to Client' | 'Internal Only' }) => {
    if (!detailProject?.id || !isSupabaseConfigured()) return
    const actorName = user?.name || 'Admin Team'
    try {
      const { data: inserted, error } = await supabase.from('project_announcements').insert({
        project_id: detailProject.id,
        title: data.title,
        content: data.content,
        created_by: actorName,
        visibility: data.visibility
      }).select().single()
      if (error) throw error

      setExecutionAnnouncements(prev => [inserted as ProjectAnnouncement, ...prev])
      await supabase.from('project_activity_timeline').insert({
        project_id: detailProject.id,
        user_name: actorName,
        action: 'Announcement Posted',
        notes: `Posted "${data.title}" (${data.visibility})`
      })
      if (data.visibility === 'Published to Client') {
        await notifyClient(detailProject.id, `Project Announcement: ${data.title}`, data.content)
      }
      toast({ title: 'Announcement Posted' })
    } catch (e: any) {
      toast({ title: 'Error posting announcement', description: e.message, variant: 'destructive' })
    }
  }

  const handleToggleAnnouncementVisibility = async (id: string, nextVisibility: 'Published to Client' | 'Internal Only') => {
    if (!isSupabaseConfigured()) return
    try {
      const { error } = await supabase.from('project_announcements').update({ visibility: nextVisibility }).eq('id', id)
      if (error) throw error
      setExecutionAnnouncements(prev => prev.map(a => a.id === id ? { ...a, visibility: nextVisibility } : a))
      toast({ title: `Announcement set to ${nextVisibility}` })
    } catch (e: any) {
      toast({ title: 'Error updating announcement', description: e.message, variant: 'destructive' })
    }
  }

  const handleDeleteAnnouncement = async (id: string) => {
    if (!isSupabaseConfigured()) return
    try {
      const { error } = await supabase.from('project_announcements').delete().eq('id', id)
      if (error) throw error
      setExecutionAnnouncements(prev => prev.filter(a => a.id !== id))
      toast({ title: 'Announcement Deleted' })
    } catch (e: any) {
      toast({ title: 'Error deleting announcement', description: e.message, variant: 'destructive' })
    }
  }

  const projectAnalytics = useMemo(() => {
    const budget = detailProject?.budget ?? 0
    const approvedLogs = executionWorkLogs.filter(w => w.status === 'Approved')
    return calculateProjectAnalytics(budget, executionTasks, executionMilestones, approvedLogs)
  }, [detailProject, executionTasks, executionMilestones, executionWorkLogs])

  const [newRiskAssignee, setNewRiskAssignee] = useState('')
  const [newDepAssignee, setNewDepAssignee] = useState('')
  const [newNoteAssignee, setNewNoteAssignee] = useState('')
  const [quickAssigneeId, setQuickAssigneeId] = useState('')

  const canSelfAssign = user?.permissions?.includes('all') || user?.permissions?.includes('self_assign')

  const columns = useMemo(() => [
    {
      header: 'Project',
      accessor: 'title',
      sortable: true,
      sticky: true,
      cell: (project: Project) => (
        <div>
          <p className="font-semibold text-sm text-foreground">{project.title}</p>
          <p className="text-xs text-muted-foreground">{project.client} · {project.type}</p>
        </div>
      )
    },
    {
      header: 'PM Assignee',
      accessor: 'pm',
      sortable: true,
      cell: (project: Project) => (
        <span className="text-xs text-muted-foreground">{project.pm || 'Netgain Team'}</span>
      )
    },
    {
      header: 'Budget',
      accessor: 'budget',
      sortable: true,
      className: 'text-right',
      cell: (project: Project) => {
        const bSummary = getProjectBudgetSummary(project)
        return (
          <div className="text-right">
            <span className="font-semibold text-primary dark:text-orchid tabular-nums-lining">
              {formatCurrency(bSummary.totalBudget)}
            </span>
            {bSummary.mode === 'recurring_monthly' && (
              <p className="text-[10px] text-muted-foreground tabular-nums-lining">
                {bSummary.activeMonthEntry
                  ? `${formatMonthKeyLabel(bSummary.activeMonthEntry.month)}: ${formatCurrency(bSummary.activeMonthEntry.budget)}/mo`
                  : 'Recurring monthly'}
                {bSummary.monthCount > 1 ? ` · ${bSummary.monthCount} mos` : ''}
              </p>
            )}
          </div>
        )
      }
    },
    {
      header: 'Progress',
      accessor: 'progress',
      sortable: true,
      cell: (project: Project) => (
        <div className="w-32 space-y-1">
          <div className="flex justify-between text-[10px] text-muted-foreground tabular-nums-lining">
            <span>Progress</span>
            <span>{project.progress}%</span>
          </div>
          <Progress value={project.progress} className="h-1.5" />
        </div>
      )
    },
    {
      header: 'Status',
      accessor: 'status',
      sortable: true,
      cell: (project: Project) => (
        <span className={`text-[10px] font-semibold px-2 py-0.5 rounded-full capitalize ${statusColors[project.status] || 'text-muted-foreground bg-muted/60'}`}>
          {project.status}
        </span>
      )
    },
    {
      header: 'Timeline',
      accessor: 'timeline',
      cell: (project: Project) => (
        <span className="text-xs text-muted-foreground">{project.timeline || 'Not set'}</span>
      )
    },
    {
      header: 'Actions',
      accessor: 'actions',
      className: 'text-right',
      cell: (project: Project) => (
        <div className="flex items-center justify-end gap-1" onClick={e => e.stopPropagation()}>
          <Button
            variant="ghost"
            size="icon"
            aria-label="Project Reports"
            className="h-7 w-7 text-sky-700 dark:text-sky-400 hover:bg-sky-500/10"
            onClick={() => {
              openDetail(project)
              setActiveTab('workspace-reports')
            }}
            title="Reports (Performance Showcase & Audit Reports)"
          >
            <BarChart3 className="h-3.5 w-3.5" />
          </Button>
          <Button variant="ghost" size="icon" aria-label="View Details" className="h-7 w-7 text-muted-foreground hover:text-primary dark:hover:text-orchid" onClick={() => openDetail(project)} title="View Details">
            <Eye className="h-3.5 w-3.5" />
          </Button>
          <Button variant="ghost" size="icon" aria-label="Action" className="h-7 w-7 text-muted-foreground hover:text-primary dark:hover:text-orchid" onClick={() => {
            const bSummary = getProjectBudgetSummary(project)
            setQuickTitle(project.title)
            setQuickClient(project.client)
            setQuickClientId(null)
            setQuickType(project.type)
            setQuickStatus(project.status)
            setQuickBudget(String(bSummary.totalBudget))
            setQuickBudgetMode(bSummary.mode)
            setQuickMonthlyBudgets(bSummary.entries)
            setQuickMonthlyDraft(createDefaultMonthlyDraft())
            setQuickTimeline(project.timeline)
            setQuickPm(project.pm)
            setQuickCurrentStage(project.currentStage || '')
            setQuickSprintGoal(project.sprintGoal || '')
            setEditId(project.id)
          }} title="Edit">
            <Edit className="h-3.5 w-3.5" />
          </Button>
          <Button variant="ghost" size="icon" aria-label="Delete" className="h-7 w-7 text-red-400 hover:text-red-400" onClick={() => setDeleteId(project.id)} title="Delete">
            <Trash2 className="h-3.5 w-3.5" />
          </Button>
        </div>
      )
    }
  ], [viewRoleMode])
  const [downloadingId, setDownloadingId] = useState<string | null>(null)
  const [realtimeConnected, setRealtimeConnected] = useState(false)

  const [projectTypes, setProjectTypes] = useState<string[]>([
    'Web Development', 'Mobile App', 'Digital Marketing', 'Brand Identity', 
    'E-Commerce', 'SEO & Content', 'UI/UX Design', 'Custom Software', 'Other'
  ])
  const [showManageTypes, setShowManageTypes] = useState(false)
  const [newTypeName, setNewTypeName] = useState('')
  const [editingTypeIndex, setEditingTypeIndex] = useState<number | null>(null)
  const [editingTypeName, setEditingTypeName] = useState('')

  const saveProjectTypes = async (updatedTypes: string[]) => {
    setProjectTypes(updatedTypes)
    if (isSupabaseConfigured()) {
      try {
        const { data: exist } = await supabase.from('company_settings').select('id, docs').limit(1).maybeSingle()
        if (exist) {
          const updatedDocs = { ...exist.docs, projectTypes: updatedTypes }
          await supabase.from('company_settings').update({ docs: updatedDocs }).eq('id', exist.id)
        } else {
          await supabase.from('company_settings').insert([{ docs: { projectTypes: updatedTypes } }])
        }
      } catch (err) {
        console.error('Failed to save project types to db:', err)
      }
    }
  }

  const handleAddProjectType = () => {
    if (!newTypeName.trim()) return
    if (projectTypes.includes(newTypeName.trim())) {
      toast({ title: 'Project type already exists', variant: 'destructive' })
      return
    }
    const updated = [...projectTypes, newTypeName.trim()]
    saveProjectTypes(updated)
    setNewTypeName('')
    toast({ title: 'Project Type Added' })
  }

  const handleEditProjectType = (index: number) => {
    if (!editingTypeName.trim()) return
    if (projectTypes.includes(editingTypeName.trim()) && projectTypes[index] !== editingTypeName.trim()) {
      toast({ title: 'Project type already exists', variant: 'destructive' })
      return
    }
    const updated = [...projectTypes]
    updated[index] = editingTypeName.trim()
    saveProjectTypes(updated)
    setEditingTypeIndex(null)
    setEditingTypeName('')
    toast({ title: 'Project Type Updated' })
  }

  const handleDeleteProjectType = (typeToDelete: string) => {
    const updated = projectTypes.filter(t => t !== typeToDelete)
    saveProjectTypes(updated)
    toast({ title: 'Project Type Deleted' })
  }

  // Quick Project Create States
  const [showQuickCreate, setShowQuickCreate] = useState(false)
  const [quickTitle, setQuickTitle] = useState('')
  const [quickClient, setQuickClient] = useState('')
  const [quickClientId, setQuickClientId] = useState<string | null>(null)
  const [quickType, setQuickType] = useState('Web Development')
  const [quickStatus, setQuickStatus] = useState('planned')
  const [quickBudget, setQuickBudget] = useState('')
  const [quickBudgetMode, setQuickBudgetMode] = useState<BudgetMode>('fixed')
  const [quickMonthlyBudgets, setQuickMonthlyBudgets] = useState<MonthlyBudgetEntry[]>([])
  const [quickMonthlyDraft, setQuickMonthlyDraft] = useState<MonthlyBudgetDraft>(() => createDefaultMonthlyDraft())
  const [quickTimeline, setQuickTimeline] = useState('')
  const [quickPm, setQuickPm] = useState('')
  const [quickCurrentStage, setQuickCurrentStage] = useState('')
  const [quickSprintGoal, setQuickSprintGoal] = useState('')
  const [quickTasks, setQuickTasks] = useState('')
  const [savingQuick, setSavingQuick] = useState(false)

  const searchParams = useSearchParams()

  useEffect(() => {
    const clientId = searchParams.get('clientId') || searchParams.get('prefill_client_id')
    const autoOpen = searchParams.get('autoOpen') || searchParams.get('prefill')

    if (clientId) {
      const fetchClient = async () => {
        if (isSupabaseConfigured()) {
          const { data: client } = await supabase
            .from('crm_clients')
            .select('*')
            .eq('id', clientId)
            .maybeSingle()
          if (client) {
            setQuickClient(client.business || client.name)
            setQuickClientId(String(client.id))
            if (autoOpen === 'true') {
              setShowQuickCreate(true)
            }
            const newUrl = window.location.pathname
            window.history.replaceState({}, '', newUrl)
          }
        }
      }
      fetchClient()
    }
  }, [searchParams])

  // ─── PROJECT WORKSPACE STATES ───
  const [workspaceRequirements, setWorkspaceRequirements] = useState<any[]>([])
  const [workspaceSubmissions, setWorkspaceSubmissions] = useState<any[]>([])
  const [workspaceFiles, setWorkspaceFiles] = useState<any[]>([])
  const [workspaceLinks, setWorkspaceLinks] = useState<any[]>([])
  const [workspaceReports, setWorkspaceReports] = useState<any[]>([])
  const [workspaceTimeline, setWorkspaceTimeline] = useState<any[]>([])
  const [workspaceApprovals, setWorkspaceApprovals] = useState<any[]>([])
  const [workspaceRisks, setWorkspaceRisks] = useState<any[]>([])
  const [workspaceDependencies, setWorkspaceDependencies] = useState<any[]>([])
  const [workspaceNotes, setWorkspaceNotes] = useState<any[]>([])
  const [loadingWorkspace, setLoadingWorkspace] = useState(false)

  // Risks, Dependencies & Notes Form States
  const [riskTitle, setRiskTitle] = useState('')
  const [riskImpact, setRiskImpact] = useState('Medium')
  const [riskProbability, setRiskProbability] = useState('Medium')
  const [riskMitigation, setRiskMitigation] = useState('')
  const [riskVisibility, setRiskVisibility] = useState('Internal Only')

  const [depDependentOn, setDepDependentOn] = useState('')
  const [depDescription, setDepDescription] = useState('')
  const [depStatus, setDepStatus] = useState('Pending')
  const [depVisibility, setDepVisibility] = useState('Internal Only')

  const [noteContent, setNoteContent] = useState('')
  const [noteVisibility, setNoteVisibility] = useState('Internal Only')

  const detailProjectIdRef = useRef<string | null>(null)
  useEffect(() => {
    detailProjectIdRef.current = detailProject?.id || null
  }, [detailProject?.id])
  const workspaceRefreshTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  // Requirements Request Form States
  const [reqTitle, setReqTitle] = useState('')
  const [reqDesc, setReqDesc] = useState('')
  const [reqCategory, setReqCategory] = useState('Logo')
  const [reqPriority, setReqPriority] = useState('medium')
  const [reqDueDate, setReqDueDate] = useState('')
  const [reqAllowFile, setReqAllowFile] = useState(true)
  const [reqAllowLink, setReqAllowLink] = useState(false)
  const [reqAllowText, setReqAllowText] = useState(true)
  const [reqAllowMultiple, setReqAllowMultiple] = useState(false)
  const [reqIsRequired, setReqIsRequired] = useState(true)
  const [showReqForm, setShowReqForm] = useState(false)

  // Review Form States
  const [reviewComment, setReviewComment] = useState('')
  const [reviewingSub, setReviewingSub] = useState<any | null>(null)

  // Files Upload Form States
  const [uploadFile, setUploadFile] = useState<File | null>(null)
  const [fileCategory, setFileCategory] = useState('Other Documents')
  const [fileVersion, setFileVersion] = useState('1')
  const [fileVisibility, setFileVisibility] = useState('Published to Client')
  const [uploadingFileState, setUploadingFileState] = useState(false)

  // Reports Form States
  const [uploadReportFile, setUploadReportFile] = useState<File | null>(null)
  const [reportTitle, setReportTitle] = useState('')
  const [reportType, setReportType] = useState('Marketing Report')
  const [reportVersion, setReportVersion] = useState('1')
  const [reportVisibility, setReportVisibility] = useState('Published to Client')
  const [uploadingReportState, setUploadingReportState] = useState(false)
  const [reportDestination, setReportDestination] = useState<'internal' | 'google-drive'>('internal')

  // Permissions & CRM Clients
  const { clients: crmClients } = useCRMClients()
  const { hasPermission } = usePermissions()
  const canReadPerformance = hasPermission('ads', 'read')
  const canCreatePerformance = hasPermission('ads', 'create')

  // Reports Tab Mode State ('performance' | 'manual')
  const [projectReportsTab, setProjectReportsTab] = useState<'performance' | 'manual'>('performance')

  // Performance Reports in Project Workspace
  const [perfReports, setPerfReports] = useState<AdsReportRecord[]>([])
  const [loadingPerfReports, setLoadingPerfReports] = useState(false)
  const [perfReportsError, setPerfReportsError] = useState<string | null>(null)
  const [loadingPerfShowcaseId, setLoadingPerfShowcaseId] = useState<string | null>(null)
  const [selectedPerfReport, setSelectedPerfReport] = useState<AdsReportRecord | null>(null)
  const deletedPerfIdsRef = useRef<Set<string>>(new Set())
  const [showUploadPerfModal, setShowUploadPerfModal] = useState(false)
  const [replacePerfTarget, setReplacePerfTarget] = useState<{ id: string; name: string; clientId: string } | null>(null)
  const [deletePerfTarget, setDeletePerfTarget] = useState<AdsReportRecord | null>(null)
  const [deletingPerfReport, setDeletingPerfReport] = useState(false)
  const [perfReportScope, setPerfReportScope] = useState<'all' | 'client'>('client')

  // Demo sample mode
  const [showSampleMode, setShowSampleMode] = useState(false)
  const [sampleReportData, setSampleReportData] = useState<ParsedAdsReportData | null>(null)

  // Delete manual report state
  const [deleteManualReportTarget, setDeleteManualReportTarget] = useState<any | null>(null)
  const [deletingManualReport, setDeletingManualReport] = useState(false)

  // Import from Drive Dialog States
  const [importDriveOpen, setImportDriveOpen] = useState(false)
  const [driveFilesForImport, setDriveFilesForImport] = useState<any[]>([])
  const [loadingDriveFilesForImport, setLoadingDriveFilesForImport] = useState(false)
  const [selectedDriveFile, setSelectedDriveFile] = useState<any | null>(null)

  // Approvals Form States
  const [approvalTitle, setApprovalTitle] = useState('')
  const [approvalDescription, setApprovalDescription] = useState('')
  const [showApprovalForm, setShowApprovalForm] = useState(false)
  const [creatingApproval, setCreatingApproval] = useState(false)

  // Links Form States
  const [linkTitle, setLinkTitle] = useState('')
  const [linkCategory, setLinkCategory] = useState('Live Website')
  const [linkUrl, setLinkUrl] = useState('')
  const [linkDesc, setLinkDesc] = useState('')
  const [linkVisibility, setLinkVisibility] = useState('Published to Client')

  // Overview Editing States
  const [editingOverview, setEditingOverview] = useState(false)
  const [editedPm, setEditedPm] = useState('')
  const [editedBudget, setEditedBudget] = useState(0)
  const [editedSpent, setEditedSpent] = useState(0)
  const [editedBudgetMode, setEditedBudgetMode] = useState<BudgetMode>('fixed')
  const [editedMonthlyBudgets, setEditedMonthlyBudgets] = useState<MonthlyBudgetEntry[]>([])
  const [editedMonthlyDraft, setEditedMonthlyDraft] = useState<MonthlyBudgetDraft>(() => createDefaultMonthlyDraft())
  const [savingMonthlyBudget, setSavingMonthlyBudget] = useState(false)
  const [editedTimeline, setEditedTimeline] = useState('')
  const [editedProgress, setEditedProgress] = useState(0)
  const [editedStatus, setEditedStatus] = useState('')
  const [editedCurrentStage, setEditedCurrentStage] = useState('')
  const [editedSprintGoal, setEditedSprintGoal] = useState('')
  const [newMilestoneText, setNewMilestoneText] = useState('')

  // Keep Overview editor fields synchronized when detailProject updates externally (e.g. approvals, task changes, realtime)
  useEffect(() => {
    if (!detailProject || editingOverview) return
    let active = true
    queueMicrotask(() => {
      if (!active) return
      const bSummary = getProjectBudgetSummary(detailProject)
      setEditedPm(detailProject.pm || '')
      setEditedBudget(bSummary.totalBudget)
      setEditedSpent(detailProject.spent || 0)
      setEditedBudgetMode(bSummary.mode)
      setEditedMonthlyBudgets(bSummary.entries)
      setEditedMonthlyDraft(createDefaultMonthlyDraft())
      setEditedTimeline(detailProject.timeline || '')
      setEditedCurrentStage(detailProject.currentStage || '')
      setEditedSprintGoal(detailProject.sprintGoal || '')
      setEditedProgress(detailProject.progress || 0)
      setEditedStatus(detailProject.status || 'planned')
    })
    return () => { active = false }
  }, [detailProject, editingOverview])

  // ─── PROJECT WORKSPACE HANDLERS ───
  const fetchPerfReportsRef = useRef<(opts?: { showErrorToast?: boolean; keepReport?: AdsReportRecord | null }) => Promise<void> | void>(() => {})

  const fetchProjectWorkspaceData = async (projectId: string, options: { silent?: boolean } = {}) => {
    if (!isSupabaseConfigured()) return
    if (!options.silent) setLoadingWorkspace(true)
    try {
      const [
        reqs, files, links, reps, timeline, approvalsRes,
        milestonesRes, tasksRes, workLogsRes, announcementsRes,
        risksRes, depsRes, notesRes
      ] = await Promise.all([
        supabase.from('project_requirements').select('*').eq('project_id', projectId).order('created_at', { ascending: false }),
        supabase.from('project_files').select('*').eq('project_id', projectId).order('uploaded_at', { ascending: false }),
        supabase.from('project_links').select('*').eq('project_id', projectId).order('published_at', { ascending: false }),
        supabase.from('project_reports').select('*').eq('project_id', projectId).order('uploaded_at', { ascending: false }),
        supabase.from('project_activity_timeline').select('*').eq('project_id', projectId).order('created_at', { ascending: false }),
        supabase.from('project_approvals').select('*').eq('project_id', projectId).order('requested_at', { ascending: false }),
        supabase.from('project_milestones').select('*').eq('project_id', projectId).order('order_index', { ascending: true }),
        supabase.from('project_tasks').select('*').eq('project_id', projectId).order('created_at', { ascending: false }),
        supabase.from('project_work_logs').select('*').eq('project_id', projectId).order('created_at', { ascending: false }),
        supabase.from('project_announcements').select('*').eq('project_id', projectId).order('created_at', { ascending: false }),
        supabase.from('project_risks').select('*').eq('project_id', projectId).order('created_at', { ascending: false }),
        supabase.from('project_dependencies').select('*').eq('project_id', projectId).order('created_at', { ascending: false }),
        supabase.from('project_notes').select('*').eq('project_id', projectId).order('created_at', { ascending: false })
      ])

      const reqList = reqs.data || []
      const milestonesList = (milestonesRes.data || []) as Milestone[]
      const milestoneMap = new Map(milestonesList.map(m => [m.id, m.title]))
      const hydratedTasks = ((tasksRes.data || []) as TaskItem[]).map(t => ({
        ...t,
        milestone_title: t.milestone_id ? (milestoneMap.get(t.milestone_id) || 'General') : 'General'
      }))
      const taskMap = new Map(hydratedTasks.map(t => [t.id, t.title]))
      const hydratedLogs = ((workLogsRes.data || []) as WorkLog[]).map(w => ({
        ...w,
        task_title: taskMap.get(w.task_id) || w.task_title || 'Task',
        milestone_title: w.milestone_id ? (milestoneMap.get(w.milestone_id) || 'General') : (w.milestone_title || 'General')
      }))

      setWorkspaceRequirements(reqList)
      setWorkspaceFiles(files.data || [])
      setWorkspaceLinks(links.data || [])
      const liveReports = reps.data || []
      setWorkspaceReports(liveReports)
      setWorkspaceTimeline(timeline.data || [])
      setWorkspaceApprovals(approvalsRes.data || [])
      setWorkspaceRisks(risksRes.data || [])
      setWorkspaceDependencies(depsRes.data || [])
      setWorkspaceNotes(notesRes.data || [])

      if (!options.silent) {
        void fetchPerfReportsRef.current()
      }

      if (reqList.length > 0) {
        const reqIds = reqList.map((r: any) => r.id)
        const { data: subs } = await supabase
          .from('project_requirement_submissions')
          .select('*')
          .in('requirement_id', reqIds)
          .order('submitted_at', { ascending: false })
        setWorkspaceSubmissions(subs || [])
      } else {
        setWorkspaceSubmissions([])
      }

      // Populate Realtime Execution Data from Database
      setExecutionMilestones(milestonesList)
      setExecutionTasks(hydratedTasks)
      setExecutionWorkLogs(hydratedLogs)
      setExecutionTimeline(timeline.data || [])
      setExecutionAnnouncements((announcementsRes.data || []) as ProjectAnnouncement[])

      setCachedData(`workspace_${projectId}`, {
        workspaceRequirements: reqList,
        workspaceFiles: files.data || [],
        workspaceLinks: links.data || [],
        workspaceReports: liveReports,
        workspaceTimeline: timeline.data || [],
        workspaceApprovals: approvalsRes.data || [],
        workspaceRisks: risksRes.data || [],
        workspaceDependencies: depsRes.data || [],
        workspaceNotes: notesRes.data || [],
        executionMilestones: milestonesList,
        executionTasks: hydratedTasks,
        executionWorkLogs: hydratedLogs,
        executionTimeline: timeline.data || [],
        executionAnnouncements: (announcementsRes.data || []) as ProjectAnnouncement[],
      })

    } catch (e) {
      console.error('Error fetching workspace data:', e)
    } finally {
      if (!options.silent) setLoadingWorkspace(false)
    }
  }

  const scheduleWorkspaceRefresh = (projectId: string) => {
    if (workspaceRefreshTimerRef.current) {
      clearTimeout(workspaceRefreshTimerRef.current)
    }
    workspaceRefreshTimerRef.current = setTimeout(() => {
      fetchProjectWorkspaceData(projectId, { silent: true })
    }, 150)
  }

  // ─── PERFORMANCE SHOWCASE REPORTS SYNC ───
  useEffect(() => {
    let active = true
    queueMicrotask(() => {
      if (active) void fetchPerfReportsRef.current()
    })
    if (!isSupabaseConfigured()) return () => { active = false }
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      if (session?.access_token) {
        void fetchPerfReportsRef.current()
      }
    })
    return () => {
      active = false
      subscription?.unsubscribe()
    }
  }, [])

  useEffect(() => {
    if (activeTab === 'workspace-reports') {
      let active = true
      queueMicrotask(() => {
        if (active) void fetchPerfReportsRef.current()
      })
      return () => { active = false }
    }
  }, [activeTab])

  // ─── REALTIME SUPABASE WORKSPACE SUBSCRIPTION ───
  useEffect(() => {
    if (!detailProject?.id || !isSupabaseConfigured()) return
    const pid = detailProject.id

    const channel = supabase
      .channel(`project-realtime-${pid}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'project_tasks', filter: `project_id=eq.${pid}` }, () => scheduleWorkspaceRefresh(pid))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'project_work_logs', filter: `project_id=eq.${pid}` }, () => scheduleWorkspaceRefresh(pid))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'project_activity_timeline', filter: `project_id=eq.${pid}` }, () => scheduleWorkspaceRefresh(pid))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'project_milestones', filter: `project_id=eq.${pid}` }, () => scheduleWorkspaceRefresh(pid))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'project_announcements', filter: `project_id=eq.${pid}` }, () => scheduleWorkspaceRefresh(pid))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'project_requirements', filter: `project_id=eq.${pid}` }, () => scheduleWorkspaceRefresh(pid))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'project_requirement_submissions' }, () => scheduleWorkspaceRefresh(pid))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'project_files', filter: `project_id=eq.${pid}` }, () => scheduleWorkspaceRefresh(pid))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'project_links', filter: `project_id=eq.${pid}` }, () => scheduleWorkspaceRefresh(pid))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'project_reports', filter: `project_id=eq.${pid}` }, () => scheduleWorkspaceRefresh(pid))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'project_risks', filter: `project_id=eq.${pid}` }, () => scheduleWorkspaceRefresh(pid))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'project_dependencies', filter: `project_id=eq.${pid}` }, () => scheduleWorkspaceRefresh(pid))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'project_notes', filter: `project_id=eq.${pid}` }, () => scheduleWorkspaceRefresh(pid))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'project_approvals', filter: `project_id=eq.${pid}` }, () => scheduleWorkspaceRefresh(pid))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'ads_reports' }, () => {
        void fetchPerfReportsRef.current()
      })
      .subscribe()

    return () => {
      if (workspaceRefreshTimerRef.current) {
        clearTimeout(workspaceRefreshTimerRef.current)
      }
      supabase.removeChannel(channel)
    }
  }, [detailProject?.id])

  const logWorkspaceActivity = async (projectId: string, action: string, notes: string = '') => {
    if (!isSupabaseConfigured()) return
    try {
      await supabase.from('project_activity_timeline').insert({
        project_id: projectId,
        user_name: user?.name || 'Admin Team',
        action,
        notes
      })
      const { data } = await supabase.from('project_activity_timeline').select('*').eq('project_id', projectId).order('created_at', { ascending: false })
      setWorkspaceTimeline(data || [])
      setExecutionTimeline(data || [])
    } catch (e) {
      console.error(e)
    }
  }

  const notifyClient = async (projectId: string, title: string, message: string) => {
    if (!isSupabaseConfigured()) return
    try {
      const clientId = await saveProjectNotification(supabase, projectId, title, message)
      try {
        const { headers } = await resolvePortalAuth()
        await fetch('/api/push/send', {
          method: 'POST',
          headers: { ...headers, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            targetType: 'client_id', targetId: clientId, skipInApp: true,
            payload: { title, body: message, url: '/client/dashboard', type: 'info' },
          }),
        })
      } catch (error) {
        console.warn('Device push unavailable:', error)
      }
    } catch (error) {
      toast({ title: 'Client notification not saved', description: error instanceof Error ? error.message : 'Check the project’s client link and permissions.', variant: 'destructive' })
    }
  }

  const saveProjectDetails = async (updated: Project) => {
    const budgetSummary = getProjectBudgetSummary(updated)
    const normalized: Project = {
      ...updated,
      budgetMode: budgetSummary.mode,
      monthlyBudgets: budgetSummary.entries,
      budget: budgetSummary.totalBudget,
    }
    if (isSupabaseConfigured()) {
      try {
        const extraJson = buildProjectStackJson(normalized)
        const { error } = await supabase.from('projects').update({
          status: normalized.status,
          stack: extraJson,
          ...(normalized.history ? { history: normalized.history } : {}),
        }).eq('id', normalized.id)

        if (error) throw error

        setProjects(prev => {
          const next = prev.map(p => p.id === normalized.id ? normalized : p)
          setCachedData('projects', next)
          return next
        })
        invalidateCache('dashboard')
        setDetailProject(normalized)
        toast({ title: 'Project details updated' })
        await logWorkspaceActivity(normalized.id, 'Project Details Updated', `Status: ${normalized.status}, Progress: ${normalized.progress}%`)
      } catch (e: any) {
        toast({ title: 'Error updating project', description: e.message, variant: 'destructive' })
      }
    }
  }

  const handleSaveMonthlyLedger = async (nextEntries: MonthlyBudgetEntry[], actionSummary: string) => {
    if (!detailProject) return
    setSavingMonthlyBudget(true)
    try {
      const budgetSummary = getProjectBudgetSummary({
        budgetMode: 'recurring_monthly',
        monthlyBudgets: nextEntries,
      })
      const newHistory = [
        ...(detailProject.history || []),
        { date: new Date().toISOString().slice(0, 10), action: actionSummary, canDownload: false },
      ]
      const updated: Project = {
        ...detailProject,
        budgetMode: 'recurring_monthly',
        monthlyBudgets: budgetSummary.entries,
        budget: budgetSummary.totalBudget,
        spent: budgetSummary.totalRecordedSpent > 0 ? budgetSummary.totalRecordedSpent : detailProject.spent,
        history: newHistory,
      }
      if (isSupabaseConfigured()) {
        const { error } = await supabase.from('projects').update({
          stack: buildProjectStackJson(updated),
          history: newHistory,
        }).eq('id', updated.id)
        if (error) throw error
      }
      setProjects(prev => {
        const next = prev.map(p => p.id === updated.id ? updated : p)
        setCachedData('projects', next)
        return next
      })
      invalidateCache('dashboard')
      setDetailProject(updated)
      setEditedBudgetMode('recurring_monthly')
      setEditedMonthlyBudgets(budgetSummary.entries)
      setEditedBudget(budgetSummary.totalBudget)
      await logWorkspaceActivity(updated.id, 'Monthly Budget Updated', actionSummary)
      toast({ title: '✅ Monthly Budget Saved', description: actionSummary })
    } catch (e: any) {
      toast({ title: 'Error saving monthly budget', description: e.message, variant: 'destructive' })
    } finally {
      setSavingMonthlyBudget(false)
    }
  }

  const handleToggleMilestone = async (project: Project, index: number) => {
    const updatedMilestones = [...project.milestones]
    const m = updatedMilestones[index]
    if (m.endsWith(' ✅')) {
      updatedMilestones[index] = m.replace(' ✅', ' ⏳')
    } else if (m.endsWith(' ⏳')) {
      updatedMilestones[index] = m.replace(' ⏳', ' ✅')
    } else {
      updatedMilestones[index] = m + ' ✅'
    }

    const completedCount = updatedMilestones.filter(m => m.endsWith(' ✅')).length
    const progress = updatedMilestones.length > 0 ? Math.round((completedCount / updatedMilestones.length) * 100) : 0

    const updated = { ...project, milestones: updatedMilestones, progress }
    await saveProjectDetails(updated)
  }

  const handleAddMilestone = async (project: Project) => {
    if (!newMilestoneText.trim()) return
    const updatedMilestones = [...project.milestones, `${newMilestoneText.trim()} ⏳`]
    const completedCount = updatedMilestones.filter(m => m.endsWith(' ✅')).length
    const progress = updatedMilestones.length > 0 ? Math.round((completedCount / updatedMilestones.length) * 100) : 0

    const updated = { ...project, milestones: updatedMilestones, progress }
    await saveProjectDetails(updated)
    setNewMilestoneText('')
  }

  const handleDeleteMilestone = async (project: Project, index: number) => {
    const updatedMilestones = project.milestones.filter((_, i) => i !== index)
    const completedCount = updatedMilestones.filter(m => m.endsWith(' ✅')).length
    const progress = updatedMilestones.length > 0 ? Math.round((completedCount / updatedMilestones.length) * 100) : 0

    const updated = { ...project, milestones: updatedMilestones, progress }
    await saveProjectDetails(updated)
  }

  const handleCreateRequirement = async (projectId: string, clientName: string) => {
    if (!reqTitle.trim()) return
    try {
      const { error } = await supabase.from('project_requirements').insert({
        project_id: projectId,
        title: reqTitle.trim(),
        description: reqDesc.trim(),
        category: reqCategory,
        priority: reqPriority,
        due_date: reqDueDate || null,
        allow_file: reqAllowFile,
        allow_link: reqAllowLink,
        allow_text: reqAllowText,
        allow_multiple: reqAllowMultiple,
        is_required: reqIsRequired,
        status: 'pending'
      })

      if (error) throw error

      toast({ title: 'Requirement Request Created' })
      setReqTitle('')
      setReqDesc('')
      setReqDueDate('')
      setShowReqForm(false)

      fetchProjectWorkspaceData(projectId, { silent: true })
      await logWorkspaceActivity(projectId, 'Requirement Requested', `Requested: ${reqTitle.trim()} (${reqCategory})`)
      await notifyClient(projectId, `New Requirement Requested: ${reqTitle.trim()}`, `Please provide the requested ${reqCategory} details for your project.`)
    } catch (e: any) {
      toast({ title: 'Error', description: e.message, variant: 'destructive' })
    }
  }

  const handleDeleteRequirement = async (projectId: string, reqId: string, title: string) => {
    const confirmed = await confirmDialog({
      title: 'Delete Requirement',
      description: `Delete requirement "${title}"?`,
      confirmText: 'Delete',
      variant: 'destructive',
    })
    if (!confirmed) return
    try {
      const { error } = await supabase.from('project_requirements').delete().eq('id', reqId)
      if (error) throw error
      setWorkspaceRequirements(prev => prev.filter(r => r.id !== reqId))
      toast({ title: 'Requirement Deleted' })
      await logWorkspaceActivity(projectId, 'Requirement Deleted', `Deleted requirement: ${title}`)
    } catch (e: any) {
      toast({ title: 'Error deleting requirement', description: e.message, variant: 'destructive' })
    }
  }

  const handleReviewSubmission = async (projectId: string, clientName: string, subId: string, reqId: string, action: 'Approve' | 'Decline') => {
    try {
      const status = action === 'Approve' ? 'completed' : 'needs revision'
      const reviewer = user?.name || 'Admin Team'

      requireSavedRow(await supabase.from('project_requirements').update({ status }).eq('id', reqId).eq('project_id', projectId).select('id').maybeSingle())
      requireSavedRow(await supabase.from('project_requirement_submissions').update({
        feedback: reviewComment,
        feedback_by: reviewer,
        feedback_at: new Date().toISOString()
      }).eq('id', subId).select('id').maybeSingle())

      toast({ title: `Submission ${action}d` })
      setReviewComment('')
      setReviewingSub(null)

      fetchProjectWorkspaceData(projectId, { silent: true })
      await logWorkspaceActivity(projectId, `Requirement ${action}d`, `Requirement status set to ${status}. Feedback: "${reviewComment}"`)
      await notifyClient(projectId, `Requirement ${action}d`, `Your submission has been ${action.toLowerCase()}d by our team. Feedback: "${reviewComment}"`)
    } catch (e: any) {
      toast({ title: 'Error reviewing submission', description: e.message, variant: 'destructive' })
    }
  }

  const handleUploadFile = async (projectId: string, clientName: string) => {
    if (!uploadFile) return
    setUploadingFileState(true)
    try {
      const formData = new FormData()
      formData.append('file', uploadFile)
      formData.append('projectId', projectId)
      formData.append('category', fileCategory)
      formData.append('uploadedBy', 'Admin Team')

      const res = await fetch('/api/project-files/upload', {
        method: 'POST',
        body: formData
      })
      const data = await res.json()
      if (!res.ok || data.error) throw new Error(data.error || 'Upload failed')

      requireSavedRow(await supabase.from('project_files').insert({
        project_id: projectId,
        name: data.fileName || uploadFile.name,
        file_path: data.url,
        category: fileCategory,
        version: parseInt(fileVersion) || 1,
        visibility: fileVisibility,
        uploaded_by: 'Admin Team'
      }).select('id').maybeSingle())

      toast({ title: 'File uploaded successfully', description: uploadFile.name })
      setUploadFile(null)

      fetchProjectWorkspaceData(projectId)
      await logWorkspaceActivity(projectId, 'File Uploaded', `Uploaded ${uploadFile.name} (${fileCategory}) - Visibility: ${fileVisibility}`)

      if (fileVisibility === 'Published to Client') {
        await notifyClient(projectId, 'New Project File Published', `We have uploaded a new file to your workspace: ${uploadFile.name}`)
      }
    } catch (e: any) {
      toast({ title: 'Upload Failed', description: e.message, variant: 'destructive' })
    } finally {
      setUploadingFileState(false)
    }
  }

  const handleUploadReport = async (projectId: string, clientName: string) => {
    if (!uploadReportFile || !reportTitle.trim()) return
    setUploadingReportState(true)
    try {
      let finalFilePath = ''

      if (reportDestination === 'google-drive') {
        // Upload directly to project's Google Drive workspace
        const formData = new FormData()
        formData.append('file', uploadReportFile)
        formData.append('projectId', projectId)
        formData.append('category', 'Reports')
        formData.append('uploadedBy', 'Admin Team')

        const { headers } = await resolvePortalAuth()
        const res = await fetch('/api/storage/google/drive', {
          method: 'POST',
          headers,
          credentials: 'include',
          body: formData
        })
        const data = await res.json()
        if (!res.ok || data.error) throw new Error(data.error || 'Google Drive upload failed')

        finalFilePath = data.file?.webViewLink || data.file?.webContentLink || data.url
      } else {
        // Netgain Storage upload
        const formData = new FormData()
        formData.append('file', uploadReportFile)
        formData.append('projectId', projectId)
        formData.append('category', 'Reports')
        formData.append('uploadedBy', 'Admin Team')

        const res = await fetch('/api/project-files/upload', {
          method: 'POST',
          body: formData
        })
        const data = await res.json()
        if (!res.ok || data.error) throw new Error(data.error || 'Upload failed')

        finalFilePath = data.url
      }

      if (!finalFilePath) throw new Error('The storage provider did not return a usable file link.')
      requireSavedRow(await supabase.from('project_reports').insert({
        project_id: projectId,
        title: reportTitle,
        report_type: reportType,
        file_path: finalFilePath,
        version: parseInt(reportVersion) || 1,
        visibility: reportVisibility,
        uploaded_by: 'Admin Team'
      }).select('id').maybeSingle())

      toast({
        title: reportDestination === 'google-drive' ? '✅ Report uploaded to Google Drive!' : 'Report uploaded successfully',
        description: `${reportTitle} (${reportType})`
      })
      setUploadReportFile(null)
      setReportTitle('')

      fetchProjectWorkspaceData(projectId)
      await logWorkspaceActivity(projectId, 'Report Published', `Published report: ${reportTitle} (${reportType}) to ${reportDestination === 'google-drive' ? 'Google Drive' : 'Netgain Storage'}`)

      if (reportVisibility === 'Published to Client') {
        await notifyClient(projectId, 'New Project Report Available', `A new report has been published to your workspace: ${reportTitle}`)
      }
    } catch (e: any) {
      toast({ title: 'Upload Failed', description: e.message, variant: 'destructive' })
    } finally {
      setUploadingReportState(false)
    }
  }

  const handleOpenImportDriveDialog = async (projectId: string) => {
    setImportDriveOpen(true)
    setLoadingDriveFilesForImport(true)
    setSelectedDriveFile(null)
    try {
      const { headers, token } = await resolvePortalAuth()
      const wsRes = await fetch(`/api/storage/google/drive?action=workspace-status&projectId=${projectId}&token=${encodeURIComponent(token)}`, {
        headers,
        credentials: 'include'
      })
      const wsData = await wsRes.json().catch(() => ({}))
      if (!wsRes.ok || !wsData.linked) {
        setDriveFilesForImport([])
        toast({ title: 'Google Drive Not Linked', description: 'Link a Google Drive folder in Project Files first.', variant: 'destructive' })
        return
      }

      const folderIds: string[] = Array.isArray(wsData.folders) && wsData.folders.length > 0
        ? wsData.folders.map((f: any) => f.folderId || f.folder_id).filter(Boolean)
        : wsData.folderId
          ? [wsData.folderId]
          : []

      if (folderIds.length === 0) {
        setDriveFilesForImport([])
        return
      }

      const listResponses = await Promise.all(
        folderIds.map((fid) =>
          fetch(`/api/storage/google/drive?action=list&folderId=${encodeURIComponent(fid)}&projectId=${projectId}&token=${encodeURIComponent(token)}`, {
            headers,
            credentials: 'include'
          }).then(r => r.ok ? r.json() : { files: [] }).catch(() => ({ files: [] }))
        )
      )

      const collected: any[] = []
      const seen = new Set<string>()
      listResponses.forEach((data) => {
        ;(data.files || []).forEach((f: any) => {
          if (!f.isFolder && !seen.has(f.id)) {
            seen.add(f.id)
            collected.push(f)
          }
        })
      })
      setDriveFilesForImport(collected)
    } catch (e) {
      console.error('Error fetching drive files for report import:', e)
    } finally {
      setLoadingDriveFilesForImport(false)
    }
  }

  const handleImportDriveReport = async (projectId: string, clientName: string) => {
    if (!selectedDriveFile || !reportTitle.trim()) return
    setUploadingReportState(true)
    try {
      const finalFilePath = selectedDriveFile.webViewLink || selectedDriveFile.webContentLink

      if (!finalFilePath) throw new Error('The storage provider did not return a usable file link.')
      requireSavedRow(await supabase.from('project_reports').insert({
        project_id: projectId,
        title: reportTitle,
        report_type: reportType,
        file_path: finalFilePath,
        version: parseInt(reportVersion) || 1,
        visibility: reportVisibility,
        uploaded_by: 'Admin Team'
      }).select('id').maybeSingle())

      toast({ title: '✅ Google Drive file published as Report!', description: reportTitle })
      setImportDriveOpen(false)
      setSelectedDriveFile(null)
      setReportTitle('')

      fetchProjectWorkspaceData(projectId)
      await logWorkspaceActivity(projectId, 'Drive Report Imported', `Imported report from Google Drive: ${reportTitle}`)
    } catch (e: any) {
      toast({ title: 'Import Failed', description: e.message, variant: 'destructive' })
    } finally {
      setUploadingReportState(false)
    }
  }

  // Matched CRM Client for Performance Reports in Project Workspace
  const detailProjectClient = detailProject?.client
  const matchedClient = useMemo(() => {
    if (!detailProjectClient) return null
    const cName = detailProjectClient.trim().toLowerCase()
    return crmClients.find(c =>
      c.id === detailProjectClient ||
      (c.name && c.name.trim().toLowerCase() === cName) ||
      (c.business && c.business.trim().toLowerCase() === cName)
    ) || null
  }, [detailProjectClient, crmClients])

  // Filtered performance reports for the current workspace project's CRM client
  const clientMatchedReports = useMemo(() => {
    if (!perfReports || perfReports.length === 0) return []
    if (!detailProject) return []
    const clientId = matchedClient?.id
    const clientName = (detailProject.client || '').trim().toLowerCase()
    return perfReports.filter(r => {
      if (viewRoleMode === 'client' && !r.published_to_client) return false
      if (clientId && r.client_id === clientId) return true
      if (r.client_id === detailProject.client) return true
      if (r.client?.name && r.client.name.trim().toLowerCase() === clientName) return true
      if (r.client?.business && r.client.business.trim().toLowerCase() === clientName) return true
      return false
    })
  }, [perfReports, detailProject, matchedClient, viewRoleMode])

  // Active performance reports list displayed in Project Workspace based on selected scope
  const projectPerfReports = useMemo(() => {
    if (perfReportScope === 'client') {
      return clientMatchedReports
    }
    return perfReports
  }, [perfReports, clientMatchedReports, perfReportScope])

  const fetchPerfReports = async (opts?: { showErrorToast?: boolean; keepReport?: AdsReportRecord | null }) => {
    setLoadingPerfReports(true)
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
      const data = await res.json().catch(() => ({}))
      if (res.ok) {
        const fetched: AdsReportRecord[] = Array.isArray(data.reports)
          ? Array.from(new Map((data.reports as AdsReportRecord[]).map(report => [report.id, report])).values())
          : []
        const keep = opts?.keepReport
        const filteredFetched = fetched.filter((r) => !deletedPerfIdsRef.current.has(r.id))
        const merged = keep && !deletedPerfIdsRef.current.has(keep.id) && !filteredFetched.some((r) => r.id === keep.id)
          ? [keep, ...filteredFetched]
          : filteredFetched
        setPerfReports(merged)
        setPerfReportsError(null)
      } else {
        const msg = data?.error || `Unable to sync reports (HTTP ${res.status})`
        setPerfReportsError(msg)
        console.error('Failed to fetch performance reports:', res.status, data)
        if (opts?.showErrorToast) {
          toast({ title: 'Sync Failed', description: msg, variant: 'destructive' })
        }
      }
    } catch (e: any) {
      const msg = e?.message || 'Network error while fetching performance reports'
      setPerfReportsError(msg)
      console.error('Failed to fetch performance reports:', e)
      if (opts?.showErrorToast) {
        toast({ title: 'Sync Failed', description: msg, variant: 'destructive' })
      }
    } finally {
      setLoadingPerfReports(false)
    }
  }
  useEffect(() => {
    fetchPerfReportsRef.current = fetchPerfReports
  })

  const handleOpenPerfShowcase = async (report: AdsReportRecord) => {
    if (report?.parsed_data && Array.isArray((report.parsed_data as any).rows)) {
      setSelectedPerfReport(report)
      return
    }
    setLoadingPerfShowcaseId(report.id)
    try {
      const session = (await supabase.auth.getSession()).data.session
      const headers: Record<string, string> = {}
      if (session?.access_token) {
        headers['Authorization'] = `Bearer ${session.access_token}`
      }
      const res = await fetch(`/api/ads/reports/${report.id}`, {
        headers,
        credentials: 'include',
        cache: 'no-store'
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok || !data.report) {
        throw new Error(data?.error || 'Unable to load report showcase')
      }
      setPerfReports(prev => prev.map(item => (item.id === report.id ? data.report : item)))
      setSelectedPerfReport(data.report)
    } catch (err: any) {
      toast({
        title: 'Unable to Open Showcase',
        description: err?.message || 'Failed to load full report analytics.',
        variant: 'destructive'
      })
    } finally {
      setLoadingPerfShowcaseId(null)
    }
  }

  const handleTogglePublishPerf = async (reportId: string, currentPublished: boolean, reportName: string) => {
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
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Failed to update publication status')

      toast({
        title: nextPublished ? '🚀 Published to Client' : '🔒 Unpublished from Client',
        description: `"${reportName}" visibility updated.`
      })

      setPerfReports(prev => prev.map(r => r.id === reportId ? { ...r, published_to_client: nextPublished } : r))
      invalidateCache('reports_perf')
      if (selectedPerfReport && selectedPerfReport.id === reportId) {
        setSelectedPerfReport(prev => prev ? { ...prev, published_to_client: nextPublished } : null)
      }
    } catch (err: any) {
      toast({
        title: 'Update Failed',
        description: err.message,
        variant: 'destructive'
      })
    }
  }

  const handleDeletePerfConfirm = async () => {
    if (!deletePerfTarget) return
    const targetId = deletePerfTarget.id
    const targetName = deletePerfTarget.report_name
    setDeletingPerfReport(true)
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
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        throw new Error(data.error || 'Failed to delete report')
      }

      deletedPerfIdsRef.current.add(targetId)
      toast({
        title: '🗑️ Report Deleted',
        description: `Successfully deleted ${targetName}`
      })

      setPerfReports(prev => prev.filter(r => r.id !== targetId))
      invalidateCache('reports_perf')
      if (selectedPerfReport?.id === targetId) {
        setSelectedPerfReport(null)
      }
      setDeletePerfTarget(null)
    } catch (err: any) {
      toast({
        title: 'Delete Failed',
        description: err.message,
        variant: 'destructive'
      })
    } finally {
      setDeletingPerfReport(false)
    }
  }

  const handleDeleteManualReport = async (reportId: string, title: string) => {
    if (!detailProject) return
    setDeletingManualReport(true)
    try {
      if (isSupabaseConfigured()) {
        const { error } = await supabase.from('project_reports').delete().eq('id', reportId).eq('project_id', detailProject.id)
        if (error) throw error
      }
      setWorkspaceReports(prev => prev.filter(r => r.id !== reportId))
      if (detailProject) {
        const cached = getCachedData<any>(`workspace_${detailProject.id}`)
        if (cached) setCachedData(`workspace_${detailProject.id}`, { ...cached, workspaceReports: (cached.workspaceReports || []).filter((r: any) => r.id !== reportId) })
        else invalidateCache(`workspace_${detailProject.id}`)
      }
      toast({
        title: '🗑️ Report Deleted',
        description: `Successfully removed "${title}"`
      })
      setDeleteManualReportTarget(null)
    } catch (err: any) {
      toast({
        title: 'Delete Failed',
        description: err.message,
        variant: 'destructive'
      })
    } finally {
      setDeletingManualReport(false)
    }
  }

  const handleOpenSampleMode = () => {
    const sample = generateSampleAdsData()
    const parsed = ingestAdsReport(sample.header, sample.rows, {
      source: 'sample',
      name: 'Sample Campaign Performance Export'
    })
    if (parsed.data) {
      setSampleReportData(parsed.data)
      setShowSampleMode(true)
      setSelectedPerfReport(null)
    }
  }

  const handleAddApproval = async (projectId: string, clientName: string) => {
    if (!approvalTitle.trim()) return
    setCreatingApproval(true)
    if (isSupabaseConfigured()) {
      try {
        const { data, error } = await supabase.from('project_approvals').insert([{
          project_id: projectId,
          title: approvalTitle.trim(),
          description: approvalDescription.trim(),
          status: 'Pending',
          requested_at: new Date().toISOString()
        }]).select()
        
        if (!error && data) {
          setWorkspaceApprovals(prev => [data[0], ...prev])
          await logWorkspaceActivity(projectId, 'Approval Requested', `Requested: ${approvalTitle.trim()}`)
          await notifyClient(projectId, 'Action Required: Approval Needed', `A new approval has been requested for your project: ${approvalTitle.trim()}`)
          toast({ title: 'Approval Requested', description: 'The approval has been added to the queue.' })
          setShowApprovalForm(false)
          setApprovalTitle('')
          setApprovalDescription('')
        } else if (error) {
          toast({ title: 'Error', description: error.message, variant: 'destructive' })
        }
      } catch (err: any) {
        toast({ title: 'Error', description: err.message, variant: 'destructive' })
      }
    }
    setCreatingApproval(false)
  }

  const handleDeleteApproval = async (approvalId: string) => {
    const confirmed = await confirmDialog({
      title: 'Delete Approval Request',
      description: 'Are you sure you want to delete this approval request?',
      confirmText: 'Delete',
      variant: 'destructive',
    })
    if (!confirmed) return
    if (isSupabaseConfigured()) {
      const { error } = await supabase.from('project_approvals').delete().eq('id', approvalId)
      if (!error) {
        setWorkspaceApprovals(prev => prev.filter(a => a.id !== approvalId))
        toast({ title: 'Deleted', description: 'Approval request removed.' })
      } else {
        toast({ title: 'Error', description: error.message, variant: 'destructive' })
      }
    }
  }

  const normalizeExternalUrl = (rawUrl: string) => {
    const trimmed = rawUrl.trim()
    if (!trimmed) return ''
    if (/^https?:\/\//i.test(trimmed)) return trimmed
    return `https://${trimmed}`
  }

  const handleAddLink = async (projectId: string, clientName: string) => {
    if (!linkTitle.trim() || !linkUrl.trim()) return
    const normalizedUrl = normalizeExternalUrl(linkUrl)
    try {
      const { error } = await supabase.from('project_links').insert({
        project_id: projectId,
        title: linkTitle.trim(),
        category: linkCategory,
        description: linkDesc.trim(),
        url: normalizedUrl,
        visibility: linkVisibility
      })
      if (error) throw error

      toast({ title: 'Resource Link Published' })
      setLinkTitle('')
      setLinkUrl('')
      setLinkDesc('')

      fetchProjectWorkspaceData(projectId, { silent: true })
      await logWorkspaceActivity(projectId, 'Link Added', `Added resource link: ${linkTitle.trim()} (${linkCategory}) - Visibility: ${linkVisibility}`)

      if (linkVisibility === 'Published to Client') {
        await notifyClient(projectId, 'New Resource Link Added', `A new link has been shared with you: ${linkTitle.trim()}`)
      }
    } catch (e: any) {
      toast({ title: 'Error adding link', description: e.message, variant: 'destructive' })
    }
  }

  const handleDeleteLink = async (projectId: string, linkId: string, title: string) => {
    const confirmed = await confirmDialog({
      title: 'Delete Link',
      description: `Delete link "${title}"?`,
      confirmText: 'Delete',
      variant: 'destructive',
    })
    if (!confirmed) return
    try {
      const { error } = await supabase.from('project_links').delete().eq('id', linkId)
      if (error) throw error
      setWorkspaceLinks(prev => prev.filter(l => l.id !== linkId))
      toast({ title: 'Resource Link Deleted' })
      await logWorkspaceActivity(projectId, 'Link Deleted', `Deleted resource link: ${title}`)
    } catch (e: any) {
      toast({ title: 'Error deleting link', description: e.message, variant: 'destructive' })
    }
  }

  const handleUpdateFileVisibility = async (projectId: string, fileId: string, fileName: string, visibility: string) => {
    try {
      requireSavedRow(await supabase.from('project_files').update({ visibility }).eq('id', fileId).eq('project_id', projectId).select('id').maybeSingle())
      toast({ title: 'File visibility updated' })
      fetchProjectWorkspaceData(projectId, { silent: true })
      await logWorkspaceActivity(projectId, 'File Visibility Updated', `Set visibility of ${fileName} to ${visibility}`)
    } catch (e: any) {
      toast({ title: 'Error', description: e.message, variant: 'destructive' })
    }
  }

  const handleUpdateReportVisibility = async (projectId: string, reportId: string, reportTitle: string, visibility: string) => {
    try {
      await supabase.from('project_reports').update({ visibility }).eq('id', reportId)
      toast({ title: 'Report visibility updated' })
      fetchProjectWorkspaceData(projectId, { silent: true })
      await logWorkspaceActivity(projectId, 'Report Visibility Updated', `Set visibility of report "${reportTitle}" to ${visibility}`)
    } catch (e: any) {
      toast({ title: 'Error', description: e.message, variant: 'destructive' })
    }
  }

  const handleUpdateLinkVisibility = async (projectId: string, linkId: string, linkTitle: string, visibility: string) => {
    try {
      await supabase.from('project_links').update({ visibility }).eq('id', linkId)
      toast({ title: 'Link visibility updated' })
      fetchProjectWorkspaceData(projectId, { silent: true })
      await logWorkspaceActivity(projectId, 'Link Visibility Updated', `Set visibility of link "${linkTitle}" to ${visibility}`)
    } catch (e: any) {
      toast({ title: 'Error', description: e.message, variant: 'destructive' })
    }
  }

  const emptyForm: CampaignStrategyForm = {
    businessName: '', businessCategory: 'Digital Marketing', website: '', phone: '', email: '',
    location: '', businessDescription: '', products: '', services: '', offers: '',
    competitors: '', currentMarketing: '', monthlyBudget: '', platformBudget: '',
    targetAudience: '', businessGoals: '', timeline: '', notes: ''
  }
  const [form, setForm] = useState<CampaignStrategyForm>(emptyForm)

  useEffect(() => {
    let active = true
    const cached = getCachedData<Project[]>('projects')
    const cachedMeta = getCachedData<{
      categories?: string[]
      projectTypes?: string[]
      adminStorageSettings?: any
      teamMembersList?: any[]
    }>('projects_meta')
    queueMicrotask(() => {
      if (!active) return
      if (cached) { setProjects(cached); setLoading(false) }
      if (cachedMeta) {
        if (cachedMeta.categories) setCategories(cachedMeta.categories)
        if (cachedMeta.projectTypes) setProjectTypes(cachedMeta.projectTypes)
        if (cachedMeta.adminStorageSettings) setAdminStorageSettings(cachedMeta.adminStorageSettings)
        if (cachedMeta.teamMembersList) setTeamMembersList(cachedMeta.teamMembersList)
      }
    })

    async function loadProjects() {
      if (!cached) setLoading(true)
      if (isSupabaseConfigured()) {
        try {
          const [
            { data, error },
            { data: settings },
            { data: profilesForTeam },
            { data: teamMembersData }
          ] = await Promise.all([
            supabase.from('projects').select('*').order('created_at', { ascending: false }),
            supabase.from('company_settings').select('docs, storage').limit(1).maybeSingle(),
            supabase.from('profiles').select('id, full_name, email, role, settings').order('full_name'),
            supabase.from('team_members').select('id, name, email, role, hourly_rate, phone').order('name')
          ])

          if (!error && data) {
            const mapped = data.map(mapDbProjectRow)
            setProjects(mapped); setCachedData('projects', mapped)
          }

          if (settings?.docs?.campaignCategories) {
            setCategories(settings.docs.campaignCategories)
          }
          if (settings?.docs?.projectTypes) {
            setProjectTypes(settings.docs.projectTypes)
          }
          if (settings?.storage) {
            setAdminStorageSettings(settings.storage)
          }

          // Fetch team members globally — mirror team page merge logic exactly (profiles first, then team_members not in profiles)
          const seenIds = new Set<string>()
          const combined: any[] = []
          // Add profiles first (auth-linked users with hourly_rate & valid team_member_id from team_members)
          if (profilesForTeam) {
            profilesForTeam.forEach((p: any) => {
              seenIds.add(p.id)
              const matchingMember = teamMembersData
                ? teamMembersData.find((m: any) =>
                    m.id === p.id ||
                    (m.email && p.email && m.email.toLowerCase() === p.email.toLowerCase()) ||
                    (m.name && p.full_name && m.name.toLowerCase() === p.full_name.toLowerCase())
                  )
                : null
              combined.push({
                id: p.id,
                team_member_id: matchingMember?.id || null,
                name: p.full_name || p.email?.split('@')[0] || 'Unknown',
                email: p.email || '',
                role: p.role || 'Team Member',
                hourly_rate: Number(matchingMember?.hourly_rate || p.settings?.hourly_rate) || 0,
                phone: matchingMember?.phone || '',
              })
            })
          }
          // Add team_members not already in profiles
          if (teamMembersData) {
            teamMembersData.forEach((m: any) => {
              const alreadyMatched = combined.some(c => c.team_member_id === m.id)
              if (!seenIds.has(m.id) && !alreadyMatched) {
                combined.push({
                  id: m.id,
                  team_member_id: m.id,
                  name: m.name,
                  email: m.email || '',
                  role: m.role || 'Team Member',
                  hourly_rate: Number(m.hourly_rate) || 0,
                  phone: m.phone || '',
                })
              }
            })
          }
          const sortedTeam = combined.sort((a, b) => a.name.localeCompare(b.name))
          setTeamMembersList(sortedTeam)
          setCachedData('projects_meta', {
            categories: settings?.docs?.campaignCategories || undefined,
            projectTypes: settings?.docs?.projectTypes || undefined,
            adminStorageSettings: settings?.storage || undefined,
            teamMembersList: sortedTeam
          })

        } catch (err: any) { toast({ title: 'Database Error', description: err.message, variant: 'destructive' }) }
      }
      setLoading(false)
    }
    loadProjects()
  }, [])

  // ─── REAL-TIME SUBSCRIPTIONS ───
  useEffect(() => {
    if (!isSupabaseConfigured()) return

    const reloadProjects = async () => {
      const { data, error } = await supabase.from('projects').select('*').order('created_at', { ascending: false })
      if (!error && data) {
        const mapped = data.map(mapDbProjectRow)
        setProjects(mapped)
        setCachedData('projects', mapped)
        if (detailProjectIdRef.current) {
          const updatedDetail = mapped.find((p: Project) => p.id === detailProjectIdRef.current)
          if (updatedDetail) {
            setDetailProject(updatedDetail)
          }
        }
      }
    }

    const channel = supabase
      .channel('admin-projects-realtime')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'projects' }, () => reloadProjects())
      .subscribe((status) => {
        setRealtimeConnected(status === 'SUBSCRIBED')
      })

    return () => {
      supabase.removeChannel(channel)
    }
  }, [])

  const saveCategories = async (updatedCats: string[]) => {
    setCategories(updatedCats)
    if (isSupabaseConfigured()) {
      try {
        const { data: exist } = await supabase.from('company_settings').select('id, docs').limit(1).maybeSingle()
        if (exist) {
          const updatedDocs = { ...exist.docs, campaignCategories: updatedCats }
          await supabase.from('company_settings').update({ docs: updatedDocs }).eq('id', exist.id)
        } else {
          await supabase.from('company_settings').insert([{ docs: { campaignCategories: updatedCats } }])
        }
      } catch (err) {
        console.error('Failed to save categories to db:', err)
      }
    }
  }

  const handleAddCategory = () => {
    if (!newCategoryName.trim()) return
    if (categories.includes(newCategoryName.trim())) {
      toast({ title: 'Category already exists', variant: 'destructive' })
      return
    }
    const updated = [...categories, newCategoryName.trim()]
    saveCategories(updated)
    setNewCategoryName('')
    toast({ title: 'Category Added' })
  }

  const handleDeleteCategory = (catToDelete: string) => {
    if (catToDelete === 'Other') {
      toast({ title: 'Cannot delete "Other" category', variant: 'destructive' })
      return
    }
    const updated = categories.filter(c => c !== catToDelete)
    saveCategories(updated)
    toast({ title: 'Category Deleted' })
  }

  const filtered = projects.filter(p => p.title.toLowerCase().includes(search.toLowerCase()) || p.client.toLowerCase().includes(search.toLowerCase()))

  const handleGeneratePrompt = () => {
    const prompt = generateCampaignPrompt(form)
    setGeneratedPrompt(prompt)
    setCurrentStep(2)
    toast({ title: 'Prompt Generated!', description: 'Copy it or download to use with Claude.' })
  }

  const handleCreateProject = async () => {
    if (!form.businessName) return
    setGenerating(true)
    try {
      const docId = generateDocId('NG-CSE')
      const targetId = String(Date.now())
      const targetCreated = new Date().toISOString().slice(0, 10)
      const targetHistory = [{ date: targetCreated, action: 'Campaign strategy created', canDownload: true }]
      const prompt = generatedPrompt || generateCampaignPrompt(form)

      const newProj: Project = {
        id: targetId, title: form.businessName, client: form.businessName, type: form.businessCategory,
        budget: Number(form.monthlyBudget) || 0, spent: 0, timeline: form.timeline, status: 'planned',
        progress: 0, milestones: ['Research ⏳', 'Strategy ⏳', 'Execution ⏳'],
        startDate: targetCreated, pm: 'Strategy Team', history: targetHistory,
        prompt, approvalStatus: 'draft', businessDetails: form
      }

      if (isSupabaseConfigured()) {
        const extraJson = JSON.stringify({
          type: form.businessCategory, budget: Number(form.monthlyBudget) || 0, spent: 0,
          timeline: form.timeline, progress: 0, milestones: ['Research ⏳', 'Strategy ⏳', 'Execution ⏳'],
          startDate: targetCreated, pm: 'Strategy Team', prompt, approvalStatus: 'draft', businessDetails: form
        })
        const { error } = await supabase.from('projects').insert([{
          id: targetId, doc_id: docId, title: form.businessName, client: form.businessName,
          stack: extraJson, status: 'planned', created: targetCreated, history: targetHistory
        }])
        if (error) { toast({ title: 'Error', description: error.message, variant: 'destructive' }); return }
      }

      const updatedList = [newProj, ...projects]
      setProjects(updatedList); setCachedData('projects', updatedList); invalidateCache('dashboard')
      setShowCreate(false); setGeneratedPrompt(''); setForm(emptyForm); setCurrentStep(0)
      toast({ title: 'Campaign Strategy Created!', description: 'View it to generate the AI prompt.' })
    } catch (e: any) { toast({ title: 'Error', description: e.message, variant: 'destructive' }) }
    finally { setGenerating(false) }
  }

  const handleSaveQuickProject = async () => {
    if (!quickTitle.trim() || !quickClient.trim()) {
      toast({ title: 'Project Title and Client are required', variant: 'destructive' })
      return
    }
    setSavingQuick(true)
    try {
      const docId = generateDocId('NG-PRJ')
      const now = new Date().toISOString().slice(0, 10)
      const taskList = quickTasks.trim()
        ? quickTasks.split('\n').filter(t => t.trim()).map(t => `${t.trim()} ⏳`)
        : ['Kickoff ⏳', 'Development ⏳', 'Review ⏳', 'Delivery ⏳']

      const finalMonthly = quickBudgetMode === 'recurring_monthly'
        ? mergeMonthlyDraftIfPresent(quickMonthlyBudgets, quickMonthlyDraft)
        : quickMonthlyBudgets
      const budgetSummary = getProjectBudgetSummary({
        budgetMode: quickBudgetMode,
        monthlyBudgets: finalMonthly,
        budget: Number(quickBudget) || 0,
        spent: 0,
      })

      const stackJson = JSON.stringify({
        type: quickType,
        budget: budgetSummary.totalBudget,
        spent: budgetSummary.totalRecordedSpent,
        budgetMode: budgetSummary.mode,
        monthlyBudgets: budgetSummary.entries,
        timeline: quickTimeline,
        progress: 0,
        milestones: taskList,
        pm: quickPm || 'Netgain Team',
        currentStage: quickCurrentStage,
        sprintGoal: quickSprintGoal,
        startDate: now,
        approvalStatus: 'draft'
      })

      const targetId = String(Date.now())

      const { data, error } = await supabase.from('projects').insert({
        id: targetId,
        doc_id: docId,
        title: quickTitle.trim(),
        client: quickClient.trim(),
        ...(quickClientId ? { client_id: quickClientId } : {}),
        status: quickStatus,
        stack: stackJson,
        created: now,
        history: [{ date: now, action: 'Project created', canDownload: false }]
      }).select().single()

      if (error) throw error

      // Seed structured milestones in project_milestones table for the Project Workspace
      const cleanMilestones = taskList.map((t, idx) => ({
        project_id: targetId,
        title: t.replace(/\s*[⏳✅]$/, '').trim(),
        status: 'Pending',
        order_index: idx + 1
      }))
      if (cleanMilestones.length > 0) {
        await supabase.from('project_milestones').insert(cleanMilestones)
      }

      await logSystemActivity(
        'Staff',
        `Created new project: ${quickTitle.trim()}`,
        'projects',
        targetId,
        `/projects?projectId=${targetId}`
      )

      if (data) {
        const createdProj: Project = {
          id: data.id,
          title: data.title,
          client: data.client,
          type: quickType,
          budget: budgetSummary.totalBudget,
          spent: budgetSummary.totalRecordedSpent,
          budgetMode: budgetSummary.mode,
          monthlyBudgets: budgetSummary.entries,
          timeline: quickTimeline,
          status: quickStatus,
          progress: 0,
          milestones: taskList,
          startDate: now,
          pm: quickPm || 'Netgain Team',
          currentStage: quickCurrentStage,
          sprintGoal: quickSprintGoal,
          history: data.history || [],
          approvalStatus: 'draft'
        }
        setProjects(prev => {
          const next = [createdProj, ...prev.filter(p => p.id !== createdProj.id)]
          setCachedData('projects', next)
          return next
        })
      }

      toast({ title: '✅ Project Created!', description: `${quickTitle} — ${docId}` })
      setShowQuickCreate(false)
      setQuickTitle(''); setQuickClient(''); setQuickClientId(null); setQuickBudget(''); setQuickTimeline(''); setQuickPm(''); setQuickCurrentStage(''); setQuickSprintGoal(''); setQuickTasks('')
      setQuickType('Web Development'); setQuickStatus('planned')
      setQuickBudgetMode('fixed'); setQuickMonthlyBudgets([]); setQuickMonthlyDraft(createDefaultMonthlyDraft())
      invalidateCache('dashboard')
    } catch (e: any) {
      toast({ title: 'Error creating project', description: e.message, variant: 'destructive' })
    } finally {
      setSavingQuick(false)
    }
  }

  const handleBulkAction = async (action: string, selectedRows: Project[]) => {
    if (action === 'delete') {
      const confirmed = await confirmDialog({
        title: 'Delete Projects',
        description: `Are you sure you want to delete ${selectedRows.length} projects?`,
        confirmText: 'Delete Projects',
        variant: 'destructive',
      })
      if (!confirmed) return
      setLoading(true)
      if (isSupabaseConfigured()) {
        try {
          const ids = selectedRows.map(r => r.id)
          const { error } = await supabase.from('projects').delete().in('id', ids)
          if (error) {
            toast({ title: 'Error deleting projects', description: error.message, variant: 'destructive' })
            setLoading(false)
            return
          }
        } catch (err: any) {
          toast({ title: 'Database Error', description: err.message, variant: 'destructive' })
          setLoading(false)
          return
        }
      }
      const idsSet = new Set(selectedRows.map(r => r.id))
      const updatedList = projects.filter(p => !idsSet.has(p.id))
      setProjects(updatedList); setCachedData('projects', updatedList); invalidateCache('dashboard')
      toast({ title: 'Projects Deleted', description: `${selectedRows.length} projects removed.` })
      setLoading(false)
    } else if (action.startsWith('status_')) {
      const newStatus = action.replace('status_', '')
      setLoading(true)
      if (isSupabaseConfigured()) {
        try {
          const ids = selectedRows.map(r => r.id)
          const { error } = await supabase.from('projects').update({ status: newStatus }).in('id', ids)
          if (error) {
            toast({ title: 'Error updating project status', description: error.message, variant: 'destructive' })
            setLoading(false)
            return
          }
        } catch (err: any) {
          toast({ title: 'Database Error', description: err.message, variant: 'destructive' })
          setLoading(false)
          return
        }
      }
      const idsSet = new Set(selectedRows.map(r => r.id))
      const updatedList = projects.map(p => idsSet.has(p.id) ? { ...p, status: newStatus } : p)
      setProjects(updatedList); setCachedData('projects', updatedList); invalidateCache('dashboard')
      toast({ title: 'Project Status Updated', description: `${selectedRows.length} projects marked as ${newStatus}.` })
      setLoading(false)
    }
  }


  const handleDelete = async () => {
    if (!deleteId) return
    if (isSupabaseConfigured()) { await supabase.from('projects').delete().eq('id', deleteId) }
    const updatedList = projects.filter(p => p.id !== deleteId)
    setProjects(updatedList); setCachedData('projects', updatedList); invalidateCache('dashboard')
    setDeleteId(null); toast({ title: 'Strategy Deleted' })
  }


  const openDetail = (p: Project) => {
    setDetailProject(p)
    if (p.businessDetails) setForm(p.businessDetails)
    setGeneratedPrompt(p.prompt || '')
    
    if (viewRoleMode === 'client') {
      setActiveTab('workspace-client-portal')
    } else if (viewRoleMode === 'employee') {
      setActiveTab('workspace-employee')
    } else {
      setActiveTab('overview')
    }

    const cachedWorkspace = getCachedData<any>(`workspace_${p.id}`)
    if (cachedWorkspace) {
      setWorkspaceRequirements(cachedWorkspace.workspaceRequirements || [])
      setWorkspaceFiles(cachedWorkspace.workspaceFiles || [])
      setWorkspaceLinks(cachedWorkspace.workspaceLinks || [])
      setWorkspaceReports(cachedWorkspace.workspaceReports || [])
      setWorkspaceTimeline(cachedWorkspace.workspaceTimeline || [])
      setWorkspaceApprovals(cachedWorkspace.workspaceApprovals || [])
      setWorkspaceRisks(cachedWorkspace.workspaceRisks || [])
      setWorkspaceDependencies(cachedWorkspace.workspaceDependencies || [])
      setWorkspaceNotes(cachedWorkspace.workspaceNotes || [])
      setExecutionMilestones(cachedWorkspace.executionMilestones || [])
      setExecutionTasks(cachedWorkspace.executionTasks || [])
      setExecutionWorkLogs(cachedWorkspace.executionWorkLogs || [])
      setExecutionTimeline(cachedWorkspace.executionTimeline || [])
      setExecutionAnnouncements(cachedWorkspace.executionAnnouncements || [])
      setLoadingWorkspace(false)
    } else {
      // Clear prior project execution states
      setExecutionMilestones([])
      setExecutionTasks([])
      setExecutionWorkLogs([])
      setExecutionTimeline([])
      setExecutionAnnouncements([])
      setWorkspaceRisks([])
      setWorkspaceDependencies([])
      setWorkspaceNotes([])
    }
    setPerfReportScope('client')
    setSelectedPerfReport(null)
    setShowSampleMode(false)

    // Initialize workspace editing states
    const bSummary = getProjectBudgetSummary(p)
    setEditedPm(p.pm || '')
    setEditedBudget(bSummary.totalBudget)
    setEditedSpent(p.spent || 0)
    setEditedBudgetMode(bSummary.mode)
    setEditedMonthlyBudgets(bSummary.entries)
    setEditedMonthlyDraft(createDefaultMonthlyDraft())
    setEditedTimeline(p.timeline || '')
    setEditedCurrentStage(p.currentStage || '')
    setEditedSprintGoal(p.sprintGoal || '')
    setEditedProgress(p.progress || 0)
    setEditedStatus(p.status || 'planned')

    fetchProjectWorkspaceData(p.id, { silent: Boolean(cachedWorkspace) })
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Project Workspace Manager"
        description="Manage project execution, tasks, requirements, files, and links in real-time"
        breadcrumbs={[
          { label: 'Dashboard', href: '/dashboard' },
          { label: 'Projects' }
        ]}
        primaryAction={{
          label: 'New Project',
          onClick: () => {
            setQuickCurrentStage('')
            setQuickBudget('')
            setQuickBudgetMode('fixed')
            setQuickMonthlyBudgets([])
            setQuickMonthlyDraft(createDefaultMonthlyDraft())
            setShowQuickCreate(true)
          },
          icon: Plus,
          variant: 'gold'
        }}
        secondaryActions={
          <div className="flex items-center gap-2">
            <span className={`inline-flex items-center gap-1 text-[9px] px-2 py-0.5 rounded-full font-semibold border ${realtimeConnected ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-500/25' : 'bg-muted/60 text-muted-foreground border-border'}`}>
              <span className={`h-1.5 w-1.5 rounded-full ${realtimeConnected ? 'bg-emerald-500 animate-pulse' : 'bg-muted-foreground'}`} />
              {realtimeConnected ? 'Live' : 'Connecting...'}
            </span>
            <Button variant="outline" size="sm" onClick={() => setShowManageTypes(true)} className="gap-1.5 border-border hover:bg-muted hover:text-foreground text-muted-foreground">
              <Settings className="h-4 w-4 text-primary dark:text-orchid" /> Project Types
            </Button>
          </div>
        }
      />

      {/* Stats */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          { label: 'Total Projects', value: projects.length },
          { label: 'Active', value: projects.filter(p => p.status === 'active').length },
          { label: 'Total Budget', value: formatCurrency(projects.reduce((s, p) => s + p.budget, 0)) },
          { label: 'Planned', value: projects.filter(p => p.status === 'planned').length },
        ].map(s => (
          <Card key={s.label} className="min-w-0">
            <CardContent className="p-4">
              <p className="text-xs text-muted-foreground">{s.label}</p>
              <p className="text-xl font-bold mt-1 truncate">{s.value}</p>
            </CardContent>
          </Card>
        ))}
      </div>

      {/* Project Workspace List */}
      {loading ? (
        <TableSkeleton rows={8} cols={5} />
      ) : projects.length === 0 ? (
        <EmptyState
          icon={Briefcase}
          title="No projects found"
          description="Get started by creating your first project workspace to track milestones, tasks, and file deliverables."
          action={{
            label: "New Project",
            onClick: () => { setQuickCurrentStage(''); setShowQuickCreate(true) },
            icon: Plus
          }}
        />
      ) : (
        <DataTable
          compact={row => ({ title: row.title, subtitle: row.client, value: formatCurrency(getProjectBudgetSummary(row).totalBudget), status: row.status })}
          tabletColumns={['title', 'budget', 'status', 'actions']}
          data={projects}
          columns={columns}
          searchPlaceholder="Search projects by title, client, type..."
          searchKeys={['title', 'client', 'type']}
          exportFileName="projects"
          onRowClick={openDetail}
          initialSearch={searchParams.get('search') || searchParams.get('client') || ''}
          savedFiltersKey="projects"
          enableBulkSelect={true}
          bulkActions={[
            { label: 'Delete Selected', action: 'delete', variant: 'destructive', icon: Trash2 },
            { label: 'Mark Active', action: 'status_active', icon: TrendingUp },
            { label: 'Mark Completed', action: 'status_completed', icon: TrendingUp }
          ]}
          onBulkAction={handleBulkAction}
          filterDefs={[
            {
              key: 'status',
              label: 'Project Status',
              options: [
                { label: 'Planned', value: 'planned' },
                { label: 'Active', value: 'active' },
                { label: 'Paused', value: 'paused' },
                { label: 'Completed', value: 'completed' }
              ]
            },
            {
              key: 'type',
              label: 'Project Type',
              options: projectTypes.map(t => ({ label: t, value: t }))
            }
          ]}
        />
      )}

      {/* ── CREATE DRAWER ──────────────────────────────────────────────── */}
      <Drawer
        isOpen={showQuickCreate}
        onClose={() => setShowQuickCreate(false)}
        title="Create New Project"
        description="Fill out the project details and default milestones."
        footer={
          <>
            <Button variant="outline" size="sm" onClick={() => setShowQuickCreate(false)}>Cancel</Button>
            <Button variant="gold" size="sm" onClick={handleSaveQuickProject} disabled={savingQuick || !quickTitle.trim() || !quickClient.trim()}>
              {savingQuick ? <><Loader2 className="h-4 w-4 animate-spin mr-1.5" />Creating...</> : 'Create Project'}
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <FormInput label="Project Title" required placeholder="e.g. Netgain Website Redesign" value={quickTitle} onChange={e => setQuickTitle(e.target.value)} />
          
          <div className="space-y-1.5">
            <Label className="text-xs font-semibold">Client / Company *</Label>
            <ClientAutocomplete value={quickClient} onChange={text => { setQuickClient(text); setQuickClientId(null) }} onSelect={client => { setQuickClient(client.business || client.name); setQuickClientId(String(client.id)) }} placeholder="Select a CRM client or type an internal label" />
            {!quickClientId && <p className="text-xs text-muted-foreground">Select a CRM client to show this project in their portal. A typed name alone stays internal.</p>}
          </div>

          <FormSelect
            label="Project Type"
            value={quickType}
            onChange={e => {
              const nextType = e.target.value
              setQuickType(nextType)
              if (isRecurringBudgetProjectType(nextType)) {
                setQuickBudgetMode('recurring_monthly')
              } else if (quickMonthlyBudgets.length === 0) {
                setQuickBudgetMode('fixed')
              }
            }}
            options={projectTypes.map(t => ({ label: t, value: t }))}
          />
          <FormSelect label="Status" value={quickStatus} onChange={e => setQuickStatus(e.target.value)} options={[
            { label: 'Planned', value: 'planned' },
            { label: 'Active', value: 'active' },
            { label: 'Paused', value: 'paused' },
            { label: 'Completed', value: 'completed' }
          ]} />
          
          <MonthlyBudgetEditor
            budgetMode={quickBudgetMode}
            onBudgetModeChange={setQuickBudgetMode}
            fixedBudget={quickBudget}
            onFixedBudgetChange={setQuickBudget}
            monthlyBudgets={quickMonthlyBudgets}
            onMonthlyBudgetsChange={setQuickMonthlyBudgets}
            draft={quickMonthlyDraft}
            onDraftChange={setQuickMonthlyDraft}
          />
          <FormInput label="Timeline" placeholder="e.g. 3 months, Q3 2025, Ongoing Monthly" value={quickTimeline} onChange={e => setQuickTimeline(e.target.value)} />
          
          <div className="space-y-1.5">
            <Label className="text-xs font-semibold">Project Manager</Label>
            <ProjectManagerAutocomplete
              value={quickPm}
              onChange={setQuickPm}
              onSelect={(manager) => setQuickPm(manager.name)}
              placeholder="Search project managers..."
            />
          </div>

          <FormTextarea
            label="Initial Tasks / Milestones"
            placeholder={`Enter one task per line:\nKickoff Call\nWireframes\nDesign Review\nDevelopment\nLaunch`}
            value={quickTasks}
            onChange={e => setQuickTasks(e.target.value)}
            className="h-28 text-xs resize-none"
            helperText="Leave blank to use default milestones"
          />
        </div>
      </Drawer>
      {/* Detail Dialog */}

      {/* ── DETAIL DIALOG ──────────────────────────────────────────────── */}
      <Dialog open={!!detailProject} onOpenChange={open => { if (!open) { setDetailProject(null); setGeneratedPrompt('') } }}>
        <DialogContent className="w-[calc(100%-2rem)] max-w-6xl max-h-[92vh] overflow-y-auto overflow-x-hidden p-4 sm:p-6">
          <DialogHeader className="min-w-0">
            <DialogTitle className="flex items-center gap-2 min-w-0 pr-6 font-semibold tracking-tight">
              <TrendingUp className="h-5 w-5 text-primary dark:text-orchid shrink-0" />
              <span className="truncate">{detailProject?.title}</span>
            </DialogTitle>
            {detailProject?.approvalStatus && detailProject.approvalStatus !== 'draft' && (
              <div className="flex items-center gap-2 mt-1">
                <ApprovalBadge status={detailProject.approvalStatus} />
              </div>
            )}
            <div className="flex flex-wrap items-center justify-between gap-2 mt-2 pt-2.5 border-t border-border">
              <div className="flex flex-wrap items-center gap-1.5 bg-muted/60 p-1 rounded-xl border border-border">
                <span className="text-[11px] font-sans font-semibold text-muted-foreground tracking-wide px-2">Role View</span>
                <ToggleGroup
                  type="single"
                  value={viewRoleMode}
                  onValueChange={(val) => {
                    if (val === 'admin') { setViewRoleMode('admin'); setActiveTab('overview') }
                    else if (val === 'employee') { setViewRoleMode('employee'); setActiveTab('workspace-employee') }
                    else if (val === 'client') { setViewRoleMode('client'); setActiveTab('workspace-client-portal') }
                  }}
                  className="gap-1"
                >
                  <ToggleGroupItem value="admin" size="sm" className="h-7 text-xs px-3 rounded-lg font-medium whitespace-nowrap text-muted-foreground hover:text-foreground hover:bg-transparent data-[state=on]:bg-primary data-[state=on]:text-primary-foreground data-[state=on]:font-semibold">
                    Admin / PM
                  </ToggleGroupItem>
                  <ToggleGroupItem value="employee" size="sm" className="h-7 text-xs px-3 rounded-lg font-medium whitespace-nowrap text-muted-foreground hover:text-foreground hover:bg-transparent data-[state=on]:bg-primary data-[state=on]:text-primary-foreground data-[state=on]:font-semibold">
                    Employee View
                  </ToggleGroupItem>
                  <ToggleGroupItem value="client" size="sm" className="h-7 text-xs px-3 rounded-lg font-medium whitespace-nowrap text-muted-foreground hover:text-foreground hover:bg-transparent data-[state=on]:bg-primary data-[state=on]:text-primary-foreground data-[state=on]:font-semibold">
                    Client Portal
                  </ToggleGroupItem>
                </ToggleGroup>
              </div>

              <span className={`text-[11px] font-semibold px-2.5 py-0.5 rounded-full capitalize ${statusColors[detailProject?.status || 'planned']}`}>{detailProject?.status}</span>
            </div>
          </DialogHeader>

          <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full min-w-0">
            <TabsList className="w-full flex flex-wrap justify-start h-auto gap-1 bg-muted/60 border border-border p-1.5 rounded-xl">
              {viewRoleMode === 'client' ? (
                <>
                  <TabsTrigger value="workspace-client-portal" className="text-xs px-3 py-1.5 rounded-lg text-muted-foreground data-[state=active]:bg-card data-[state=active]:text-foreground data-[state=active]:font-semibold data-[state=active]:border data-[state=active]:border-border data-[state=active]:shadow-xs">Client Portal Summary</TabsTrigger>
                  <TabsTrigger value="workspace-reqs" className="text-xs px-3 py-1.5 rounded-lg text-muted-foreground data-[state=active]:bg-card data-[state=active]:text-foreground data-[state=active]:font-semibold data-[state=active]:border data-[state=active]:border-border data-[state=active]:shadow-xs">Requirements</TabsTrigger>
                  <TabsTrigger value="workspace-files" className="text-xs px-3 py-1.5 rounded-lg text-muted-foreground data-[state=active]:bg-card data-[state=active]:text-foreground data-[state=active]:font-semibold data-[state=active]:border data-[state=active]:border-border data-[state=active]:shadow-xs">Files & Docs</TabsTrigger>
                  <TabsTrigger value="workspace-reports" className="text-xs px-3 py-1.5 rounded-lg text-muted-foreground data-[state=active]:bg-card data-[state=active]:text-foreground data-[state=active]:font-semibold data-[state=active]:border data-[state=active]:border-border data-[state=active]:shadow-xs">Reports</TabsTrigger>
                  <TabsTrigger value="workspace-links" className="text-xs px-3 py-1.5 rounded-lg text-muted-foreground data-[state=active]:bg-card data-[state=active]:text-foreground data-[state=active]:font-semibold data-[state=active]:border data-[state=active]:border-border data-[state=active]:shadow-xs">Links</TabsTrigger>
                  <TabsTrigger value="workspace-client-approvals" className="text-xs px-3 py-1.5 rounded-lg text-muted-foreground data-[state=active]:bg-card data-[state=active]:text-foreground data-[state=active]:font-semibold data-[state=active]:border data-[state=active]:border-border data-[state=active]:shadow-xs">Approvals</TabsTrigger>
                </>
              ) : viewRoleMode === 'employee' ? (
                <>
                  <TabsTrigger value="workspace-employee" className="text-xs px-3 py-1.5 rounded-lg text-muted-foreground data-[state=active]:bg-card data-[state=active]:text-foreground data-[state=active]:font-semibold data-[state=active]:border data-[state=active]:border-border data-[state=active]:shadow-xs">My Workspace & Daily Log</TabsTrigger>
                  <TabsTrigger value="workspace-tasks" className="text-xs px-3 py-1.5 rounded-lg text-muted-foreground data-[state=active]:bg-card data-[state=active]:text-foreground data-[state=active]:font-semibold data-[state=active]:border data-[state=active]:border-border data-[state=active]:shadow-xs">All Tasks</TabsTrigger>
                  <TabsTrigger value="workspace-files" className="text-xs px-3 py-1.5 rounded-lg text-muted-foreground data-[state=active]:bg-card data-[state=active]:text-foreground data-[state=active]:font-semibold data-[state=active]:border data-[state=active]:border-border data-[state=active]:shadow-xs">Files</TabsTrigger>
                  <TabsTrigger value="workspace-timeline" className="text-xs px-3 py-1.5 rounded-lg text-muted-foreground data-[state=active]:bg-card data-[state=active]:text-foreground data-[state=active]:font-semibold data-[state=active]:border data-[state=active]:border-border data-[state=active]:shadow-xs">Timeline</TabsTrigger>
                  <TabsTrigger value="workspace-risks" className="text-xs px-3 py-1.5 rounded-lg text-muted-foreground data-[state=active]:bg-card data-[state=active]:text-foreground data-[state=active]:font-semibold data-[state=active]:border data-[state=active]:border-border data-[state=active]:shadow-xs">Risks</TabsTrigger>
                  <TabsTrigger value="workspace-dependencies" className="text-xs px-3 py-1.5 rounded-lg text-muted-foreground data-[state=active]:bg-card data-[state=active]:text-foreground data-[state=active]:font-semibold data-[state=active]:border data-[state=active]:border-border data-[state=active]:shadow-xs">Dependencies</TabsTrigger>
                  <TabsTrigger value="workspace-notes" className="text-xs px-3 py-1.5 rounded-lg text-muted-foreground data-[state=active]:bg-card data-[state=active]:text-foreground data-[state=active]:font-semibold data-[state=active]:border data-[state=active]:border-border data-[state=active]:shadow-xs">Internal Notes</TabsTrigger>
                </>
              ) : (
                <>
                  <TabsTrigger value="overview" className="text-xs px-3 py-1.5 rounded-lg text-muted-foreground data-[state=active]:bg-card data-[state=active]:text-foreground data-[state=active]:font-semibold data-[state=active]:border data-[state=active]:border-border data-[state=active]:shadow-xs">Overview</TabsTrigger>
                  <TabsTrigger value="workspace-tasks" className="text-xs px-3 py-1.5 rounded-lg text-muted-foreground data-[state=active]:bg-card data-[state=active]:text-foreground data-[state=active]:font-semibold data-[state=active]:border data-[state=active]:border-border data-[state=active]:shadow-xs">Delivery</TabsTrigger>
                  <TabsTrigger value="workspace-files" className="text-xs px-3 py-1.5 rounded-lg text-muted-foreground data-[state=active]:bg-card data-[state=active]:text-foreground data-[state=active]:font-semibold data-[state=active]:border data-[state=active]:border-border data-[state=active]:shadow-xs">Files</TabsTrigger>
                  <TabsTrigger value="workspace-client-approvals" className="text-xs px-3 py-1.5 rounded-lg text-muted-foreground data-[state=active]:bg-card data-[state=active]:text-foreground data-[state=active]:font-semibold data-[state=active]:border data-[state=active]:border-border data-[state=active]:shadow-xs relative">
                    Client Approvals
                    {workspaceApprovals.filter(a => a.status === 'Pending').length > 0 && (
                      <span className="ml-1.5 px-1.5 py-0.2 rounded-full bg-primary text-primary-foreground font-bold text-[9px]">
                        {workspaceApprovals.filter(a => a.status === 'Pending').length}
                      </span>
                    )}
                  </TabsTrigger>
                  {(() => {
                    const secondaryStaffTabs = [
                      { value: 'workspace-reqs', label: 'Requirements' },
                      { value: 'workspace-reports', label: 'Reports' },
                      { value: 'workspace-links', label: 'Links' },
                      { value: 'workspace-timeline', label: 'Activity Timeline' },
                      { value: 'workspace-approvals', label: 'Work Log Queue' },
                      { value: 'workspace-analytics', label: 'Detailed Budgets & Costing' },
                      { value: 'workspace-productivity', label: 'Employee Productivity' },
                      { value: 'workspace-client-portal', label: 'Client View Preview' },
                      { value: 'workspace-risks', label: 'Risks' },
                      { value: 'workspace-dependencies', label: 'Dependencies' },
                      { value: 'workspace-notes', label: 'Internal Notes' },
                      { value: 'workspace-future', label: 'Future Integrations' },
                    ]
                    const activeSecondary = secondaryStaffTabs.find(t => t.value === activeTab)
                    return (
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            className={`h-8 text-xs px-3 rounded-lg gap-1.5 ${activeSecondary ? 'bg-card text-foreground font-semibold border border-border shadow-xs' : 'text-muted-foreground hover:text-foreground'}`}
                          >
                            <span>{activeSecondary ? activeSecondary.label : 'Staff & Internal Views'}</span>
                            {executionWorkLogs.filter(w => w.status === 'Pending').length > 0 && (
                              <span className="px-1.5 py-0.2 rounded-full bg-orchid text-white dark:text-black font-bold text-[9px]">
                                {executionWorkLogs.filter(w => w.status === 'Pending').length}
                              </span>
                            )}
                            <ChevronDown className="h-3.5 w-3.5 opacity-70" />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="start" className="w-56">
                          <DropdownMenuLabel className="text-[10px] uppercase tracking-wider text-muted-foreground">Workspace & Execution</DropdownMenuLabel>
                          {secondaryStaffTabs.slice(0, 4).map(t => (
                            <DropdownMenuItem key={t.value} className="text-xs cursor-pointer" onClick={() => setActiveTab(t.value)}>{t.label}</DropdownMenuItem>
                          ))}
                          <DropdownMenuSeparator />
                          <DropdownMenuLabel className="text-[10px] uppercase tracking-wider text-muted-foreground">Internal Staff Views</DropdownMenuLabel>
                          {secondaryStaffTabs.slice(4).map(t => (
                            <DropdownMenuItem key={t.value} className="text-xs cursor-pointer" onClick={() => setActiveTab(t.value)}>
                              {t.label}
                              {t.value === 'workspace-approvals' && executionWorkLogs.filter(w => w.status === 'Pending').length > 0 && (
                                <span className="ml-auto px-1.5 rounded-full bg-orchid text-white dark:text-black font-bold text-[9px]">
                                  {executionWorkLogs.filter(w => w.status === 'Pending').length}
                                </span>
                              )}
                            </DropdownMenuItem>
                          ))}
                        </DropdownMenuContent>
                      </DropdownMenu>
                    )
                  })()}
                </>
              )}
            </TabsList>

            {/* ── OVERVIEW TAB ── */}
            <TabsContent value="overview" className="mt-4 space-y-4">
              {detailProject && (() => {
                const budgetSummary = getProjectBudgetSummary(detailProject)
                const approvedLogs = executionWorkLogs.filter(w => w.status === 'Approved')
                const totalLoggedHrs = Math.round(approvedLogs.reduce((sum, l) => sum + (Number(l.hours_spent) || 0), 0) * 100) / 100
                const totalEstHrs = Math.round(executionTasks.reduce((sum, t) => sum + (Number(t.estimated_hours) || 0), 0) * 100) / 100
                const totalBillableCost = projectAnalytics.internal_cost
                const liveProgress = (executionTasks.length > 0 || executionMilestones.length > 0)
                  ? projectAnalytics.overall_completion_pct
                  : (detailProject.progress || 0)
                const recordedMonthlySpent = budgetSummary.mode === 'recurring_monthly' ? budgetSummary.totalRecordedSpent : 0
                const liveSpent = recordedMonthlySpent > 0 && approvedLogs.length > 0
                  ? totalBillableCost + recordedMonthlySpent
                  : recordedMonthlySpent > 0
                    ? recordedMonthlySpent
                    : approvedLogs.length > 0
                      ? totalBillableCost
                      : (detailProject.spent || 0)
                const projBudget = budgetSummary.totalBudget
                const burnRatePct = projBudget > 0
                  ? Math.round((liveSpent / projBudget) * 100)
                  : (totalEstHrs > 0 ? Math.round((totalLoggedHrs / totalEstHrs) * 100) : 0)

                return (
                  <>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                      <Card className="bg-card border-border min-w-0">
                        <CardContent className="p-3.5">
                          <p className="text-[10px] text-muted-foreground uppercase">
                            {budgetSummary.mode === 'recurring_monthly' ? 'Cumulative Budget' : 'Budget'}
                          </p>
                          <p className="text-base font-bold text-primary dark:text-orchid mt-0.5 truncate tabular-nums-lining">{formatCurrency(projBudget)}</p>
                          {budgetSummary.mode === 'recurring_monthly' && (
                            <p className="text-[10px] text-muted-foreground mt-0.5 truncate tabular-nums-lining">
                              {budgetSummary.activeMonthEntry
                                ? `${formatMonthKeyLabel(budgetSummary.activeMonthEntry.month)}: ${formatCurrency(budgetSummary.activeMonthEntry.budget)}/mo`
                                : 'Recurring monthly'}
                              {budgetSummary.monthCount > 0 ? ` · ${budgetSummary.monthCount} ${budgetSummary.monthCount === 1 ? 'mo' : 'mos'}` : ''}
                            </p>
                          )}
                        </CardContent>
                      </Card>
                      <Card className="bg-card border-border min-w-0">
                        <CardContent className="p-3.5">
                          <p className="text-[10px] text-muted-foreground uppercase">Spent</p>
                          <p className={`text-base font-bold mt-0.5 truncate tabular-nums-lining ${projBudget > 0 && liveSpent > projBudget ? 'text-destructive' : 'text-foreground'}`}>
                            {formatCurrency(liveSpent)}
                          </p>
                          {recordedMonthlySpent > 0 && approvedLogs.length > 0 && (
                            <p className="text-[10px] text-muted-foreground mt-0.5 truncate tabular-nums-lining">
                              Worklogs: {formatCurrency(totalBillableCost)} · Monthly: {formatCurrency(recordedMonthlySpent)}
                            </p>
                          )}
                        </CardContent>
                      </Card>
                      <Card className="bg-card border-border min-w-0">
                        <CardContent className="p-3.5">
                          <p className="text-[10px] text-muted-foreground uppercase">Progress</p>
                          <p className="text-base font-bold text-emerald-700 dark:text-emerald-400 mt-0.5 tabular-nums-lining">{liveProgress}%</p>
                        </CardContent>
                      </Card>
                      <Card className="bg-card border-border min-w-0">
                        <CardContent className="p-3.5">
                          <p className="text-[10px] text-muted-foreground uppercase">PM Assignee</p>
                          <p className="text-base font-bold text-foreground mt-0.5 truncate">{detailProject.pm || 'N/A'}</p>
                        </CardContent>
                      </Card>
                    </div>

                    {/* Cross-module quick links */}
                    <div className="flex flex-wrap gap-2 pt-1">
                      <a href={`/documents/invoices?client=${encodeURIComponent(detailProject.client)}`} className="inline-flex items-center gap-1.5 text-[10px] px-2.5 py-1.5 rounded-lg border border-primary/25 bg-primary/5 text-primary dark:text-orchid hover:bg-primary/10 transition-colors font-medium">
                        <ExternalLink className="h-2.5 w-2.5" />View Invoices
                      </a>
                      <a href={`/meetings?client=${encodeURIComponent(detailProject.client)}`} className="inline-flex items-center gap-1.5 text-[10px] px-2.5 py-1.5 rounded-lg border border-sky-500/25 bg-sky-500/5 text-sky-700 dark:text-sky-400 hover:bg-sky-500/15 transition-colors font-medium">
                        <ExternalLink className="h-2.5 w-2.5" />View Meetings
                      </a>
                      <a href={`/documents/vault?client=${encodeURIComponent(detailProject.client)}`} className="inline-flex items-center gap-1.5 text-[10px] px-2.5 py-1.5 rounded-lg border border-purple-500/25 bg-purple-500/5 text-purple-700 dark:text-purple-400 hover:bg-purple-500/15 transition-colors font-medium">
                        <ExternalLink className="h-2.5 w-2.5" />View Documents
                      </a>
                      <a href={`/crm?client=${encodeURIComponent(detailProject.client)}`} className="inline-flex items-center gap-1.5 text-[10px] px-2.5 py-1.5 rounded-lg border border-emerald-500/25 bg-emerald-500/5 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-500/15 transition-colors font-medium">
                        <ExternalLink className="h-2.5 w-2.5" />View in CRM
                      </a>
                    </div>

                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-start">
                      {/* Quick Stats Editor */}
                      <div className="space-y-4 bg-card border border-border rounded-xl p-4 min-w-0">
                        <div className="flex justify-between items-center border-b border-border pb-2">
                          <h4 className="text-xs font-bold uppercase tracking-wider text-foreground">Project Details</h4>
                          <Button variant="ghost" size="sm" onClick={() => setEditingOverview(!editingOverview)} className="text-primary dark:text-orchid h-6 text-[10px]">
                            {editingOverview ? 'Cancel' : 'Edit'}
                          </Button>
                        </div>

                        {editingOverview ? (
                          <div className="space-y-3 text-xs">
                            <div className="space-y-1">
                              <Label className="text-[10px]">Status</Label>
                              <Select value={editedStatus} onValueChange={setEditedStatus}>
                                <SelectTrigger className="h-8 text-xs"><SelectValue /></SelectTrigger>
                                <SelectContent>
                                  <SelectItem value="active" className="text-xs">Active</SelectItem>
                                  <SelectItem value="planned" className="text-xs">Planned</SelectItem>
                                  <SelectItem value="completed" className="text-xs">Completed</SelectItem>
                                  <SelectItem value="paused" className="text-xs">Paused</SelectItem>
                                </SelectContent>
                              </Select>
                            </div>
                            <MonthlyBudgetEditor
                              compact
                              budgetMode={editedBudgetMode}
                              onBudgetModeChange={setEditedBudgetMode}
                              fixedBudget={editedBudget}
                              onFixedBudgetChange={val => setEditedBudget(Number(val) || 0)}
                              fixedSpent={editedSpent}
                              onFixedSpentChange={val => setEditedSpent(Number(val) || 0)}
                              showFixedSpent
                              monthlyBudgets={editedMonthlyBudgets}
                              onMonthlyBudgetsChange={setEditedMonthlyBudgets}
                              draft={editedMonthlyDraft}
                              onDraftChange={setEditedMonthlyDraft}
                            />
                            <div className="space-y-1">
                              <Label className="text-[10px]">Timeline (e.g. 8 Weeks)</Label>
                              <Input value={editedTimeline} onChange={e => setEditedTimeline(e.target.value)} className="h-8 text-xs bg-muted/30" />
                            </div>
                            <div className="space-y-1">
                              <Label className="text-[10px]">Project Manager</Label>
                              <ProjectManagerAutocomplete
                                value={editedPm}
                                onChange={setEditedPm}
                                onSelect={(manager) => setEditedPm(manager.name)}
                                placeholder="Search project managers..."
                                className="text-xs"
                              />
                            </div>
                            <div className="space-y-1.5">
                              <Label className="text-[10px] flex justify-between">Progress <span>{editedProgress}%</span></Label>
                              <Slider
                                min={0}
                                max={100}
                                step={1}
                                value={[editedProgress]}
                                onValueChange={vals => setEditedProgress(vals[0] ?? 0)}
                                className="py-1"
                              />
                            </div>
                            <Button
                              variant="gold"
                              size="sm"
                              className="w-full h-8 text-xs mt-2"
                              onClick={() => {
                                const finalMonthly = editedBudgetMode === 'recurring_monthly'
                                  ? mergeMonthlyDraftIfPresent(editedMonthlyBudgets, editedMonthlyDraft)
                                  : editedMonthlyBudgets
                                const summary = getProjectBudgetSummary({
                                  budgetMode: editedBudgetMode,
                                  monthlyBudgets: finalMonthly,
                                  budget: editedBudget,
                                  spent: editedSpent,
                                })
                                const updated: Project = {
                                  ...detailProject,
                                  pm: editedPm,
                                  budgetMode: summary.mode,
                                  monthlyBudgets: summary.entries,
                                  budget: summary.totalBudget,
                                  spent: editedBudgetMode === 'recurring_monthly'
                                    ? (summary.totalRecordedSpent > 0 ? summary.totalRecordedSpent : editedSpent)
                                    : editedSpent,
                                  timeline: editedTimeline,
                                  progress: editedProgress,
                                  status: editedStatus
                                }
                                saveProjectDetails(updated)
                                setEditedMonthlyDraft(createDefaultMonthlyDraft())
                                setEditingOverview(false)
                              }}
                            >
                              Save Workspace Changes
                            </Button>
                          </div>
                        ) : (
                          <div className="space-y-2.5 text-xs font-sans">
                            <div className="flex justify-between gap-4 border-b border-border pb-1.5"><span className="text-muted-foreground shrink-0">Status</span><span className="capitalize text-emerald-700 dark:text-emerald-400 font-semibold">{detailProject.status}</span></div>
                            <div className="flex justify-between gap-4 border-b border-border pb-1.5">
                              <span className="text-muted-foreground shrink-0">Budget Model</span>
                              <span className="font-semibold text-right text-foreground">
                                {budgetSummary.mode === 'recurring_monthly'
                                  ? `Recurring Monthly (${budgetSummary.monthCount} ${budgetSummary.monthCount === 1 ? 'mo' : 'mos'})`
                                  : 'Fixed (One-Time)'}
                              </span>
                            </div>
                            {budgetSummary.mode === 'recurring_monthly' && budgetSummary.activeMonthEntry && (
                              <div className="flex justify-between gap-4 border-b border-border pb-1.5">
                                <span className="text-muted-foreground shrink-0">{formatMonthKeyLabel(budgetSummary.activeMonthEntry.month)} Budget</span>
                                <span className="font-semibold text-right text-primary dark:text-orchid tabular-nums-lining">
                                  {formatCurrency(budgetSummary.activeMonthEntry.budget)}
                                </span>
                              </div>
                            )}
                            <div className="flex justify-between gap-4 border-b border-border pb-1.5"><span className="text-muted-foreground shrink-0">Timeline</span><span className="font-semibold text-right">{detailProject.timeline || 'Not set'}</span></div>
                            <div className="flex justify-between gap-4 border-b border-border pb-1.5"><span className="text-muted-foreground shrink-0">Type</span><span className="font-semibold text-muted-foreground text-right">{detailProject.type}</span></div>
                            <div className="flex justify-between gap-4 border-b border-border pb-1.5"><span className="text-muted-foreground shrink-0">Date Created</span><span className="font-semibold text-muted-foreground text-right">{formatDate(detailProject.startDate)}</span></div>
                          </div>
                        )}
                      </div>

                      {/* Time Tracking & Execution Snapshot */}
                      <div className="space-y-4 bg-card border border-border rounded-xl p-4 min-w-0">
                        <div className="flex justify-between items-center border-b border-border pb-2">
                          <h4 className="text-xs font-bold uppercase tracking-wider text-foreground">Time Tracking & Timesheets</h4>
                          <span className="text-[11px] text-muted-foreground font-sans tabular-nums-lining">
                            {projectAnalytics.completed_tasks}/{projectAnalytics.total_tasks} Tasks Done
                          </span>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                          <Card className="bg-muted/30 border-border min-w-0">
                            <CardContent className="p-3 space-y-1">
                              <p className="text-[10px] text-muted-foreground uppercase">Logged Hours</p>
                              <p className="text-lg font-bold text-foreground tabular-nums-lining">{totalLoggedHrs} hrs</p>
                              <p className="text-[10px] text-muted-foreground tabular-nums-lining">Est: {totalEstHrs} hrs</p>
                            </CardContent>
                          </Card>
                          <Card className="bg-muted/30 border-border min-w-0">
                            <CardContent className="p-3 space-y-1">
                              <p className="text-[10px] text-muted-foreground uppercase">Burn Rate</p>
                              <p className={`text-lg font-bold tabular-nums-lining ${burnRatePct > 100 ? 'text-destructive' : 'text-amber-700 dark:text-amber-400'}`}>{burnRatePct}%</p>
                              <p className="text-[10px] text-muted-foreground">Budget utilisation</p>
                            </CardContent>
                          </Card>
                          <Card className="bg-muted/30 border-border min-w-0">
                            <CardContent className="p-3 space-y-1">
                              <p className="text-[10px] text-muted-foreground uppercase">Billable Cost</p>
                              <p className="text-lg font-bold text-emerald-700 dark:text-emerald-400 truncate tabular-nums-lining">{formatCurrency(totalBillableCost)}</p>
                              <p className="text-[10px] text-muted-foreground">Approved timesheets</p>
                            </CardContent>
                          </Card>
                        </div>
                        <div className="space-y-1.5 pt-1">
                          <div className="flex justify-between text-[11px]">
                            <span className="text-muted-foreground">Overall Delivery Progress</span>
                            <span className="text-primary dark:text-orchid font-semibold tabular-nums-lining">{liveProgress}%</span>
                          </div>
                          <Progress value={liveProgress} className="h-2 bg-muted" />
                        </div>
                        <div className="grid grid-cols-3 gap-2 pt-1 text-center font-sans tabular-nums-lining text-[10px]">
                          <div className="p-2 rounded-lg bg-muted/30 border border-border">
                            <span className="text-muted-foreground block uppercase">Milestones</span>
                            <span className="text-xs font-bold text-foreground">{projectAnalytics.completed_milestones}/{projectAnalytics.total_milestones}</span>
                          </div>
                          <div className="p-2 rounded-lg bg-muted/30 border border-border">
                            <span className="text-muted-foreground block uppercase">Pending Logs</span>
                            <span className="text-xs font-bold text-amber-700 dark:text-amber-400">{executionWorkLogs.filter(w => w.status === 'Pending').length}</span>
                          </div>
                          <div className="p-2 rounded-lg bg-muted/30 border border-border">
                            <span className="text-muted-foreground block uppercase">Remaining</span>
                            <span className={`text-xs font-bold truncate block ${projBudget > 0 && liveSpent > projBudget ? 'text-destructive' : 'text-emerald-700 dark:text-emerald-400'}`}>
                              {formatCurrency(Math.max(0, projBudget - liveSpent))}
                            </span>
                          </div>
                        </div>
                      </div>
                    </div>

                    <MonthlyBudgetLedgerCard
                      budgetMode={budgetSummary.mode}
                      monthlyBudgets={budgetSummary.entries}
                      fallbackBudget={detailProject.budget}
                      fallbackSpent={detailProject.spent}
                      editable
                      saving={savingMonthlyBudget}
                      onSaveEntries={handleSaveMonthlyLedger}
                    />
                  </>
                )
              })()}
            </TabsContent>

            {/* ── TASKS TAB (Milestones & Deliverables Breakdown) ── */}
            <TabsContent value="workspace-tasks" className="mt-4 space-y-4">
              <MilestonesTaskTree
                milestones={executionMilestones}
                tasks={executionTasks}
                teamMembers={teamMembersList}
                onAddMilestone={handleAddExecutionMilestone}
                onUpdateMilestoneStatus={handleUpdateMilestoneStatus}
                onDeleteMilestone={handleDeleteExecutionMilestone}
                onAddTask={handleAddTask}
                onEditTask={handleEditTask}
                onDeleteTask={handleDeleteTask}
                onUpdateTaskStatus={handleUpdateTaskStatus}
              />
            </TabsContent>

            {/* ── MANAGER APPROVALS QUEUE TAB ── */}
            <TabsContent value="workspace-approvals" className="mt-4 space-y-4">
              <ManagerApprovalsQueue
                workLogs={executionWorkLogs}
                tasks={executionTasks}
                milestones={executionMilestones}
                onApprove={handleApproveWorkLog}
                onRequestChanges={handleRequestChangesWorkLog}
                onReject={handleRejectWorkLog}
              />
            </TabsContent>

            {/* ── EMPLOYEE WORKSPACE TAB ── */}
            <TabsContent value="workspace-employee" className="mt-4 space-y-4">
              <EmployeeDashboardView
                currentEmployee={currentEmployee}
                tasks={executionTasks}
                milestones={executionMilestones}
                workLogs={executionWorkLogs}
                teamMembers={teamMembersList}
                canSwitchEmployee={user?.permissions?.includes('all') || ['Founder', 'Admin', 'Project Manager'].includes(user?.role || '')}
                onChangeEmployee={setCurrentEmployee}
                onSubmitWorkLog={(task) => setWorkLogTaskToSubmit(task)}
                onUpdateTaskStatus={handleUpdateTaskStatus}
              />
            </TabsContent>

            {/* ── PROJECT ANALYTICS & COSTING TAB ── */}
            <TabsContent value="workspace-analytics" className="mt-4 space-y-4">
              {(() => {
                const bSummary = detailProject ? getProjectBudgetSummary(detailProject) : null
                const budgetLabel =
                  bSummary?.mode === 'recurring_monthly'
                    ? `Recurring Monthly (${bSummary.monthCount} ${bSummary.monthCount === 1 ? 'mo' : 'mos'} tracked)`
                    : 'Fixed Client Contract'
                return (
                  <>
                    <ProjectAnalyticsDashboard analytics={projectAnalytics} budgetModeLabel={budgetLabel} />
                    {detailProject && (
                      <MonthlyBudgetLedgerCard
                        budgetMode={bSummary?.mode}
                        monthlyBudgets={bSummary?.entries}
                        fallbackBudget={detailProject.budget}
                        fallbackSpent={detailProject.spent}
                        editable
                        saving={savingMonthlyBudget}
                        onSaveEntries={handleSaveMonthlyLedger}
                      />
                    )}
                  </>
                )
              })()}
            </TabsContent>

            {/* ── EMPLOYEE PRODUCTIVITY TAB ── */}
            <TabsContent value="workspace-productivity" className="mt-4 space-y-4">
              <EmployeeProductivityCard workLogs={executionWorkLogs} tasks={executionTasks} teamMembers={teamMembersList} />
            </TabsContent>

            {/* ── CLIENT PORTAL VIEW TAB ── */}
            <TabsContent value="workspace-client-portal" className="mt-4 space-y-4">
              <ClientPortalView
                projectTitle={detailProject?.title}
                projectProgress={projectAnalytics.overall_completion_pct}
                milestones={executionMilestones}
                tasks={executionTasks}
                announcements={executionAnnouncements}
                canManageAnnouncements={viewRoleMode === 'admin'}
                onAddAnnouncement={handleAddAnnouncement}
                onToggleAnnouncementVisibility={handleToggleAnnouncementVisibility}
                onDeleteAnnouncement={handleDeleteAnnouncement}
              />
            </TabsContent>

            {/* ── FUTURE INTEGRATIONS TAB ── */}
            <TabsContent value="workspace-future" className="mt-4 space-y-4">
              <FutureIntegrationsPanel />
            </TabsContent>

            {/* ── REQUIREMENTS REQUEST TAB ── */}
            <TabsContent value="workspace-reqs" className="mt-4 space-y-4">
              {detailProject && (
                <div className="space-y-4">
                  {/* Top Header and Toggle Request Form */}
                  <div className="flex flex-wrap justify-between items-center gap-3 bg-card border border-border p-3 rounded-xl">
                    <div>
                      <h4 className="text-xs font-bold uppercase tracking-wider text-foreground">Requirements Request System</h4>
                      <p className="text-[10px] text-muted-foreground mt-0.5">Request guidelines, brand details, logos, or hosting details from the client.</p>
                    </div>
                    <Button variant="default" size="sm" onClick={() => setShowReqForm(!showReqForm)} className="h-8 text-xs gap-1 shrink-0">
                      <Plus className="h-3.5 w-3.5" /> {showReqForm ? 'Close Form' : 'Request Info'}
                    </Button>
                  </div>

                  {/* Create Request Form */}
                  {showReqForm && (
                    <Card className="bg-card border-border p-4 space-y-3">
                      <h5 className="text-xs font-bold text-foreground">New Requirement Details</h5>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                        <div className="space-y-1">
                          <Label>Requirement Title *</Label>
                          <Input placeholder="e.g. Brand Guidelines PDF" value={reqTitle} onChange={e => setReqTitle(e.target.value)} className="h-8 text-xs" />
                        </div>
                        <div className="space-y-1">
                          <Label>Category</Label>
                          <Select value={reqCategory} onValueChange={setReqCategory}>
                            <SelectTrigger className="h-8 text-xs"><SelectValue /></SelectTrigger>
                            <SelectContent>
                              {['Logo', 'Brand Guidelines', 'Brand Colors', 'Fonts', 'Business Description', 'Competitor Websites', 'Social Media Links', 'Hosting Details', 'Domain Details', 'Google Analytics Access', 'Meta Business Access', 'Google Ads Access', 'Images', 'Videos', 'PDFs', 'Documents', 'Custom Request'].map(cat => (
                                <SelectItem key={cat} value={cat}>{cat}</SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </div>
                        <div className="space-y-1 sm:col-span-2">
                          <Label>Instructions / Description</Label>
                          <Textarea placeholder="Explain what guidelines or files are needed..." value={reqDesc} onChange={e => setReqDesc(e.target.value)} className="h-16 text-xs" />
                        </div>
                        <div className="space-y-1">
                          <Label>Priority</Label>
                          <Select value={reqPriority} onValueChange={setReqPriority}>
                            <SelectTrigger className="h-8 text-xs"><SelectValue /></SelectTrigger>
                            <SelectContent>
                              <SelectItem value="low">Low</SelectItem>
                              <SelectItem value="medium">Medium</SelectItem>
                              <SelectItem value="high">High</SelectItem>
                            </SelectContent>
                          </Select>
                        </div>
                        <div className="space-y-1">
                          <Label>Due Date</Label>
                          <Input type="date" value={reqDueDate} onChange={e => setReqDueDate(e.target.value)} className="h-8 text-xs" />
                        </div>
                        
                        {/* Checkboxes */}
                        <div className="sm:col-span-2 grid grid-cols-2 sm:grid-cols-5 gap-2 pt-2 border-t border-border">
                          <label className="flex items-center gap-1.5 cursor-pointer">
                            <Checkbox checked={reqAllowFile} onCheckedChange={checked => setReqAllowFile(!!checked)} />
                            <span>Allow File Upload</span>
                          </label>
                          <label className="flex items-center gap-1.5 cursor-pointer">
                            <Checkbox checked={reqAllowLink} onCheckedChange={checked => setReqAllowLink(!!checked)} />
                            <span>Allow Link URL</span>
                          </label>
                          <label className="flex items-center gap-1.5 cursor-pointer">
                            <Checkbox checked={reqAllowText} onCheckedChange={checked => setReqAllowText(!!checked)} />
                            <span>Allow Text Note</span>
                          </label>
                          <label className="flex items-center gap-1.5 cursor-pointer">
                            <Checkbox checked={reqAllowMultiple} onCheckedChange={checked => setReqAllowMultiple(!!checked)} />
                            <span>Allow Multiple Files</span>
                          </label>
                          <label className="flex items-center gap-1.5 cursor-pointer">
                            <Checkbox checked={reqIsRequired} onCheckedChange={checked => setReqIsRequired(!!checked)} />
                            <span>Is Required</span>
                          </label>
                        </div>
                      </div>
                      <div className="flex gap-2 justify-end border-t border-border pt-3">
                        <Button variant="outline" size="sm" onClick={() => setShowReqForm(false)}>Cancel</Button>
                        <Button variant="gold" size="sm" onClick={() => handleCreateRequirement(detailProject.id, detailProject.client)}>Submit Request</Button>
                      </div>
                    </Card>
                  )}

                  {/* Submission Review Modal Overlay */}
                  {reviewingSub && (
                    <Card className="bg-card border-border p-4 space-y-3 relative">
                      <Button type="button" variant="ghost" size="icon" onClick={() => setReviewingSub(null)} aria-label="Close review" className="absolute top-2 right-2 h-7 w-7 text-muted-foreground hover:text-foreground"><X className="h-4 w-4" /></Button>
                      <h5 className="text-xs font-bold text-foreground uppercase">Review Client Submission</h5>
                      <div className="text-xs space-y-1.5 bg-muted/30 p-3 rounded-lg border border-border font-sans">
                        <div><span className="text-muted-foreground">Submitted By:</span> <span className="text-foreground font-medium">{reviewingSub.submitted_by}</span></div>
                        <div><span className="text-muted-foreground">Submitted At:</span> <span className="text-foreground tabular-nums-lining">{new Date(reviewingSub.submitted_at).toLocaleString('en-IN')}</span></div>
                        {reviewingSub.text_response && <div><span className="text-muted-foreground">Text Response:</span> <p className="text-muted-foreground mt-1 italic font-sans">"{reviewingSub.text_response}"</p></div>}
                        {reviewingSub.links && reviewingSub.links.length > 0 && (
                          <div>
                            <span className="text-muted-foreground">Links:</span> 
                            <div className="flex flex-col gap-1 mt-1 font-sans">
                              {reviewingSub.links.map((link: string, i: number) => (
                                <a key={i} href={link} target="_blank" rel="noopener noreferrer" className="text-primary dark:text-orchid hover:underline flex items-center gap-1"><ExternalLink className="h-3 w-3 shrink-0" />{link}</a>
                              ))}
                            </div>
                          </div>
                        )}
                        {reviewingSub.file_paths && reviewingSub.file_paths.length > 0 && (
                          <div>
                            <span className="text-muted-foreground">Uploaded Files:</span> 
                            <div className="flex flex-col gap-1.5 mt-1 font-sans">
                              {reviewingSub.file_paths.map((file: string, i: number) => (
                                <a key={i} href={file} target="_blank" rel="noopener noreferrer" className="text-emerald-700 dark:text-emerald-400 hover:underline flex items-center gap-1.5 border border-border p-1.5 rounded bg-muted/40"><Download className="h-3.5 w-3.5" />{file.split('/').pop()}</a>
                              ))}
                            </div>
                          </div>
                        )}
                        {reviewingSub.notes && <div><span className="text-muted-foreground">Notes:</span> <p className="text-muted-foreground mt-1 italic font-sans">"{reviewingSub.notes}"</p></div>}
                      </div>

                      <div className="space-y-2">
                        <Label className="text-xs">Feedback Comments (Required on revision)</Label>
                        <Textarea 
                          placeholder="Approve with note, or request specific changes..." 
                          value={reviewComment}
                          onChange={e => setReviewComment(e.target.value)}
                          className="h-16 text-xs bg-muted/30 border-border"
                        />
                      </div>
                      <div className="flex gap-2 justify-end pt-2 border-t border-border">
                        <Button variant="outline" size="sm" onClick={() => setReviewingSub(null)} className="h-8 text-xs">Close</Button>
                        <Button variant="outline" size="sm" onClick={() => handleReviewSubmission(detailProject.id, detailProject.client, reviewingSub.id, reviewingSub.requirement_id, 'Decline')} className="h-8 text-xs text-red-700 dark:text-red-400 border-red-500/25 hover:bg-red-500/10">Request Revision</Button>
                        <Button variant="default" size="sm" onClick={() => handleReviewSubmission(detailProject.id, detailProject.client, reviewingSub.id, reviewingSub.requirement_id, 'Approve')} className="h-8 text-xs px-4">Approve submission</Button>
                      </div>
                    </Card>
                  )}

                  {/* List of active requests */}
                  <div className="border border-border rounded-xl overflow-hidden bg-card">
                    <Table className="text-xs min-w-[700px]">
                      <TableHeader>
                        <TableRow className="border-b border-border text-muted-foreground uppercase tracking-wider text-[10px] bg-muted/40 hover:bg-muted/40">
                          <TableHead className="text-left py-2 px-3 font-semibold h-auto text-[10px]">Title</TableHead>
                          <TableHead className="text-left py-2 px-3 font-semibold h-auto text-[10px]">Category</TableHead>
                          <TableHead className="text-left py-2 px-3 font-semibold h-auto text-[10px]">Priority</TableHead>
                          <TableHead className="text-left py-2 px-3 font-semibold h-auto text-[10px]">Due Date</TableHead>
                          <TableHead className="text-left py-2 px-3 font-semibold h-auto text-[10px]">Status</TableHead>
                          <TableHead className="text-right py-2 px-3 font-semibold h-auto text-[10px]">Actions</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {workspaceRequirements.map((req: any) => {
                          const sub = workspaceSubmissions.find(s => s.requirement_id === req.id)
                          return (
                            <TableRow key={req.id} className="border-b border-border hover:bg-muted/30">
                              <TableCell className="py-2.5 px-3">
                                <p className="font-semibold text-foreground">{req.title}</p>
                                {req.description && <p className="text-[10px] text-muted-foreground truncate max-w-[200px]">{req.description}</p>}
                              </TableCell>
                              <TableCell className="py-2.5 px-3"><Badge variant="outline" className="px-1.5 py-0.5 border-border bg-muted/50 text-muted-foreground text-[10px]">{req.category}</Badge></TableCell>
                              <TableCell className="py-2.5 px-3">
                                <span className={`capitalize ${req.priority === 'high' ? 'text-red-700 dark:text-red-400 font-bold' : req.priority === 'medium' ? 'text-amber-700 dark:text-amber-400 font-medium' : 'text-muted-foreground'}`}>{req.priority}</span>
                              </TableCell>
                              <TableCell className="py-2.5 px-3 text-muted-foreground">{req.due_date ? formatDate(req.due_date) : '—'}</TableCell>
                              <TableCell className="py-2.5 px-3">
                                <Badge variant="outline" className={`text-[10px] font-semibold px-2 py-0.5 rounded-full capitalize border-transparent ${req.status === 'completed' || req.status === 'approved' ? 'text-emerald-700 dark:text-emerald-400 bg-emerald-500/10' : req.status === 'needs revision' ? 'text-red-700 dark:text-red-400 bg-red-500/10' : req.status === 'submitted' ? 'text-purple-700 dark:text-purple-400 bg-purple-500/10' : 'text-muted-foreground bg-muted/60'}`}>{req.status}</Badge>
                              </TableCell>
                              <TableCell className="py-2.5 px-3 text-right">
                                <div className="flex items-center justify-end gap-1.5">
                                  {sub ? (
                                    <Button variant="outline" size="sm" onClick={() => setReviewingSub(sub)} className="h-7 text-[10px] border-primary/25 text-primary dark:text-orchid hover:bg-primary/10">Review Submission</Button>
                                  ) : (
                                    <span className="text-[10px] text-muted-foreground italic pr-1">Awaiting response</span>
                                  )}
                                  <Button
                                    variant="ghost"
                                    size="icon"
                                    className="h-7 w-7 text-red-600 dark:text-red-400 hover:bg-red-500/10"
                                    onClick={() => handleDeleteRequirement(detailProject.id, req.id, req.title)}
                                    title="Delete Requirement"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                  </Button>
                                </div>
                              </TableCell>
                            </TableRow>
                          )
                        })}
                        {workspaceRequirements.length === 0 && (
                          <TableRow><TableCell colSpan={6} className="text-center py-8 text-muted-foreground italic">No requirement requests published yet.</TableCell></TableRow>
                        )}
                      </TableBody>
                    </Table>
                  </div>
                </div>
              )}
            </TabsContent>

            {/* ── FILES & DOCUMENTS TAB ── */}
            <TabsContent value="workspace-files" className="mt-4 space-y-4">
              {detailProject && (
                <GoogleDriveExplorer
                  projectId={detailProject.id}
                  projectTitle={detailProject.title}
                  clientName={detailProject.client}
                  adminSettings={adminStorageSettings}
                />
              )}
            </TabsContent>

            {/* ── REPORTS TAB (Dual Mode: Performance Showcase & Audit / Manual Reports) ── */}
            <TabsContent value="workspace-reports" className="mt-4 space-y-4">
              {detailProject && (
                <div className="space-y-4">
                  {/* Top Sub-Navigation Pill Toggle (Aligned & Theme-Consistent) */}
                  <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 border-b border-border pb-3">
                    <ToggleGroup
                      type="single"
                      value={projectReportsTab}
                      onValueChange={(v) => {
                        if (v === 'performance') {
                          setProjectReportsTab('performance')
                          setShowSampleMode(false)
                        } else if (v === 'manual') {
                          setProjectReportsTab('manual')
                          setSelectedPerfReport(null)
                          setShowSampleMode(false)
                        }
                      }}
                      className="inline-flex items-center rounded-xl border border-border bg-muted/60 p-1 gap-1 shrink-0 overflow-x-auto no-scrollbar max-w-full self-start lg:self-auto"
                    >
                      <ToggleGroupItem
                        value="performance"
                        size="sm"
                        className="h-8 px-3.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 inline-flex items-center gap-2 text-muted-foreground hover:text-foreground hover:bg-transparent data-[state=on]:bg-card data-[state=on]:text-foreground data-[state=on]:font-semibold data-[state=on]:border data-[state=on]:border-border data-[state=on]:shadow-xs"
                      >
                        <BarChart3 className="h-3.5 w-3.5 text-orchid shrink-0" />
                        <span>Performance Showcase</span>
                        {projectPerfReports.length > 0 && (
                          <Badge variant="secondary" className="px-1.5 py-0 h-4 min-w-[18px] rounded-md text-[10px] font-semibold bg-orchid-soft text-orchid border-0">
                            {projectPerfReports.length}
                          </Badge>
                        )}
                      </ToggleGroupItem>

                      <ToggleGroupItem
                        value="manual"
                        size="sm"
                        className="h-8 px-3.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 inline-flex items-center gap-2 text-muted-foreground hover:text-foreground hover:bg-transparent data-[state=on]:bg-card data-[state=on]:text-foreground data-[state=on]:font-semibold data-[state=on]:border data-[state=on]:border-border data-[state=on]:shadow-xs"
                      >
                        <TrendingUp className="h-3.5 w-3.5 text-lime-text shrink-0" />
                        <span>Audit & Project Reports</span>
                        {workspaceReports.length > 0 && (
                          <Badge variant="secondary" className="px-1.5 py-0 h-4 min-w-[18px] rounded-md text-[10px] font-semibold bg-lime-brand/15 text-lime-text border-0">
                            {workspaceReports.length}
                          </Badge>
                        )}
                      </ToggleGroupItem>
                    </ToggleGroup>

                    {projectReportsTab === 'performance' && !selectedPerfReport && !showSampleMode && (
                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={handleOpenSampleMode}
                          className="h-8 text-xs border-border text-foreground hover:bg-muted gap-1.5 shadow-none"
                        >
                          <Sparkles className="h-3.5 w-3.5 text-orchid" /> Explore Sample Demo
                        </Button>
                        <Button
                          size="sm"
                          onClick={() => {
                            setReplacePerfTarget(null)
                            setShowUploadPerfModal(true)
                          }}
                          className="h-8 text-xs font-semibold gap-1.5 bg-primary text-primary-foreground hover:bg-primary/90 shadow-none"
                        >
                          <Upload className="h-3.5 w-3.5" /> Upload Performance Report
                        </Button>
                      </div>
                    )}
                  </div>

                  {/* ── SUB-VIEW 1: PERFORMANCE SHOWCASE ── */}
                  {projectReportsTab === 'performance' && (
                    <div className="space-y-4">
                      {selectedPerfReport ? (
                        <div className="space-y-4">
                          {/* Viewer Header */}
                          <div className="p-3 rounded-xl bg-card border border-border flex flex-wrap items-center justify-between gap-3">
                            <div className="flex items-center gap-3">
                              <Button
                                variant="outline"
                                size="sm"
                                onClick={() => setSelectedPerfReport(null)}
                                className="h-8 text-xs gap-1.5 border-border"
                              >
                                <ArrowLeft className="h-3.5 w-3.5" /> Back to Reports
                              </Button>
                              <div>
                                <div className="flex items-center gap-2">
                                  <h3 className="font-bold text-sm text-foreground">{selectedPerfReport.report_name}</h3>
                                  <Badge className="bg-cyan-500/10 text-cyan-400 border-cyan-500/20 text-[10px] font-semibold uppercase">
                                    {selectedPerfReport.platform}
                                  </Badge>
                                </div>
                                <p className="text-[11px] text-muted-foreground">
                                  {selectedPerfReport.period_start && selectedPerfReport.period_end ? (
                                    <span>Period: {selectedPerfReport.period_start} → {selectedPerfReport.period_end}</span>
                                  ) : (
                                    <span>Uploaded on {formatDate(selectedPerfReport.created_at)}</span>
                                  )}
                                  {detailProject.client && (
                                    <span className="ml-2 font-medium text-gold/90">• {detailProject.client}</span>
                                  )}
                                </p>
                              </div>
                            </div>

                            <div className="flex items-center gap-2">
                              {/* Publication toggle */}
                              <Button
                                variant="outline"
                                size="sm"
                                onClick={() => handleTogglePublishPerf(selectedPerfReport.id, selectedPerfReport.published_to_client, selectedPerfReport.report_name)}
                                className={`h-8 text-xs font-semibold gap-1.5 ${
                                  selectedPerfReport.published_to_client
                                    ? 'border-emerald-500/30 text-emerald-400 hover:bg-emerald-500/10'
                                    : 'border-amber-500/30 text-amber-400 hover:bg-amber-500/10'
                                }`}
                              >
                                {selectedPerfReport.published_to_client ? (
                                  <>
                                    <Eye className="h-3.5 w-3.5 text-emerald-400" />
                                    <span>Published to Client</span>
                                  </>
                                ) : (
                                  <>
                                    <EyeOff className="h-3.5 w-3.5 text-amber-400" />
                                    <span>Internal Only</span>
                                  </>
                                )}
                              </Button>

                              {/* Download raw file */}
                              <Button
                                variant="outline"
                                size="sm"
                                className="h-8 text-xs border-border gap-1.5"
                                title="Download raw Excel/CSV"
                                onClick={async () => {
                                  try {
                                    await downloadAuthorizedFile(
                                      `/api/ads/reports/${selectedPerfReport.id}/download`,
                                      selectedPerfReport.file_name || `${selectedPerfReport.report_name}.xlsx`
                                    )
                                  } catch (err: any) {
                                    toast({ title: 'Download Failed', description: err?.message || 'Unable to download report.', variant: 'destructive' })
                                  }
                                }}
                              >
                                <Download className="h-3.5 w-3.5 text-muted-foreground" />
                                <span>Download Raw</span>
                              </Button>

                              {/* Replace file */}
                              <Button
                                variant="outline"
                                size="sm"
                                onClick={() => {
                                  setReplacePerfTarget({
                                    id: selectedPerfReport.id,
                                    name: selectedPerfReport.report_name,
                                    clientId: selectedPerfReport.client_id
                                  })
                                  setShowUploadPerfModal(true)
                                }}
                                className="h-8 text-xs border-border gap-1.5"
                              >
                                <RefreshCw className="h-3.5 w-3.5 text-muted-foreground" />
                                <span>Replace</span>
                              </Button>

                              {/* Delete report */}
                              <Button
                                variant="outline"
                                size="sm"
                                onClick={() => setDeletePerfTarget(selectedPerfReport)}
                                className="h-8 text-xs border-destructive/30 text-destructive hover:bg-destructive/10 gap-1.5"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                                <span>Delete</span>
                              </Button>
                            </div>
                          </div>

                          {/* Full Interactive Ads Dashboard */}
                          <div className="rounded-xl border border-border bg-card p-4">
                            <AdsDashboard
                              reportData={selectedPerfReport.parsed_data}
                              reportTitle={selectedPerfReport.report_name}
                              clientName={detailProject.client}
                              reportId={selectedPerfReport.id}
                              downloadUrl={`/api/ads/reports/${selectedPerfReport.id}/download`}
                            />
                          </div>
                        </div>
                      ) : showSampleMode && sampleReportData ? (
                        <div className="space-y-4">
                          <div className="p-3 rounded-xl bg-card border border-cyan-500/30 flex items-center justify-between gap-3">
                            <div className="flex items-center gap-3">
                              <Button
                                variant="outline"
                                size="sm"
                                onClick={() => setShowSampleMode(false)}
                                className="h-8 text-xs gap-1.5 border-border"
                              >
                                <ArrowLeft className="h-3.5 w-3.5" /> Exit Sample Demo
                              </Button>
                              <div>
                                <h3 className="font-bold text-sm text-foreground flex items-center gap-2">
                                  <span>Sample Meta Campaign Performance Showcase</span>
                                  <Badge className="bg-sky-500/15 text-sky-700 dark:text-sky-400 border-sky-500/25 text-[10px]">Demo Mode</Badge>
                                </h3>
                                <p className="text-[11px] text-muted-foreground">Demonstrating full breakdown, interactive funnels, audience matrix and creative intelligence</p>
                              </div>
                            </div>
                            <Button
                              variant="gold"
                              size="sm"
                              onClick={() => {
                                setShowSampleMode(false)
                                setShowUploadPerfModal(true)
                              }}
                              className="h-8 text-xs font-bold gap-1.5"
                            >
                              <Upload className="h-3.5 w-3.5" /> Upload Real Project Report
                            </Button>
                          </div>

                          <div className="rounded-xl border border-border bg-card p-4">
                            <AdsDashboard
                              reportData={sampleReportData}
                              reportTitle="Sample Campaign Performance Export"
                              isSample={true}
                            />
                          </div>
                        </div>
                      ) : (
                        <div className="space-y-4">
                          {/* Performance Reports Filter & Action Bar */}
                          <div className="flex flex-wrap items-center justify-between gap-3 p-2.5 rounded-xl bg-card border border-border">
                            <div className="flex items-center gap-2">
                              <span className="text-xs font-semibold text-muted-foreground">Scope:</span>
                              <ToggleGroup
                                type="single"
                                value={perfReportScope}
                                onValueChange={(v) => { if (v) setPerfReportScope(v as 'client' | 'all') }}
                                className="inline-flex items-center gap-1 p-0.5 rounded-lg bg-muted/60 border border-border"
                              >
                                <ToggleGroupItem
                                  value="client"
                                  size="sm"
                                  className="h-7 px-3 rounded-md text-xs font-medium whitespace-nowrap shrink-0 text-muted-foreground hover:text-foreground hover:bg-transparent data-[state=on]:bg-card data-[state=on]:text-foreground data-[state=on]:font-semibold data-[state=on]:border data-[state=on]:border-border data-[state=on]:shadow-xs"
                                >
                                  This Client ({clientMatchedReports.length})
                                </ToggleGroupItem>
                                <ToggleGroupItem
                                  value="all"
                                  size="sm"
                                  className="h-7 px-3 rounded-md text-xs font-medium whitespace-nowrap shrink-0 text-muted-foreground hover:text-foreground hover:bg-transparent data-[state=on]:bg-card data-[state=on]:text-foreground data-[state=on]:font-semibold data-[state=on]:border data-[state=on]:border-border data-[state=on]:shadow-xs"
                                >
                                  All System Reports ({perfReports.length})
                                </ToggleGroupItem>
                              </ToggleGroup>
                            </div>

                            <div className="flex items-center gap-2">
                              <Button
                                variant="ghost"
                                size="sm"
                                onClick={() => fetchPerfReports({ showErrorToast: true })}
                                disabled={loadingPerfReports}
                                className="h-8 text-xs gap-1.5 text-muted-foreground hover:text-foreground border border-border/60"
                                title="Sync latest reports from database"
                              >
                                <RefreshCw className={`h-3.5 w-3.5 ${loadingPerfReports ? 'animate-spin text-cyan-400' : ''}`} />
                                <span>Sync Reports</span>
                              </Button>
                            </div>
                          </div>

                          {perfReportsError && (
                            <div className="flex items-center justify-between gap-3 rounded-xl border border-red-500/30 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-600 dark:text-red-400">
                              <span className="flex items-center gap-2">
                                <AlertCircle className="h-4 w-4 shrink-0" />
                                <span>Could not load performance reports: {perfReportsError}</span>
                              </span>
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                onClick={() => fetchPerfReports({ showErrorToast: true })}
                                className="h-7 text-[11px] shrink-0"
                              >
                                Retry
                              </Button>
                            </div>
                          )}

                          {loadingPerfReports ? (
                            <div className="p-12 text-center flex flex-col items-center justify-center gap-3 text-muted-foreground">
                              <Loader2 className="h-6 w-6 animate-spin text-cyan-400" />
                              <p className="text-xs">Loading performance reports...</p>
                            </div>
                          ) : projectPerfReports.length === 0 ? (
                            <Card className="bg-card border-border p-8 text-center space-y-4">
                              <div className="inline-flex p-3 rounded-2xl bg-cyan-500/10 border border-cyan-500/20 text-cyan-400">
                                <BarChart3 className="h-8 w-8" />
                              </div>
                              <div className="max-w-md mx-auto space-y-1">
                                <h4 className="text-base font-bold text-foreground">
                                  {perfReports.length > 0
                                    ? `No Reports Linked to ${detailProject.client || 'This Client'}`
                                    : 'No Performance Showcase Reports Yet'}
                                </h4>
                                <p className="text-xs text-muted-foreground">
                                  {perfReports.length > 0
                                    ? `There are ${perfReports.length} uploaded report(s) in the system for other clients. You can switch scope to "All Reports" or upload a new performance report for ${detailProject.client || 'this client'}.`
                                    : 'Upload Meta or Google Ads CSV / Excel exports to generate real-time KPI cards, interactive recalculating funnels, audience heatmaps, and creative ROI rankings for this project.'}
                                </p>
                              </div>
                              <div className="flex items-center justify-center gap-3 pt-2">
                                {perfReports.length > 0 && (
                                  <Button
                                    variant="outline"
                                    size="sm"
                                    onClick={() => setPerfReportScope('all')}
                                    className="h-8 text-xs border-cyan-500/30 text-cyan-400 hover:bg-cyan-500/10 gap-1.5"
                                  >
                                    <BarChart3 className="h-3.5 w-3.5" /> View All Reports ({perfReports.length})
                                  </Button>
                                )}
                                <Button
                                  variant="outline"
                                  size="sm"
                                  onClick={handleOpenSampleMode}
                                  className="h-8 text-xs border-cyan-500/30 text-cyan-400 hover:bg-cyan-500/10 gap-1.5"
                                >
                                  <Sparkles className="h-3.5 w-3.5" /> Explore Sample Demo
                                </Button>
                                <Button
                                  variant="gold"
                                  size="sm"
                                  onClick={() => {
                                    setReplacePerfTarget(null)
                                    setShowUploadPerfModal(true)
                                  }}
                                  className="h-8 text-xs font-bold gap-1.5"
                                >
                                  <Upload className="h-3.5 w-3.5" /> Upload Performance Report
                                </Button>
                              </div>
                            </Card>
                          ) : (
                            <div className="border border-border rounded-xl overflow-hidden bg-card">
                              <Table className="text-xs min-w-[760px]">
                                <TableHeader>
                                  <TableRow className="border-b border-border text-muted-foreground uppercase tracking-wider text-[10px] bg-muted/40 hover:bg-muted/40">
                                    <TableHead className="text-left py-2.5 px-3 font-semibold h-auto text-[10px]">Report Name</TableHead>
                                    <TableHead className="text-left py-2.5 px-3 font-semibold h-auto text-[10px]">Platform</TableHead>
                                    <TableHead className="text-left py-2.5 px-3 font-semibold h-auto text-[10px]">Period</TableHead>
                                    <TableHead className="text-right py-2.5 px-3 font-semibold h-auto text-[10px]">Spend</TableHead>
                                    <TableHead className="text-right py-2.5 px-3 font-semibold h-auto text-[10px]">Clicks / CTR</TableHead>
                                    <TableHead className="text-right py-2.5 px-3 font-semibold h-auto text-[10px]">Leads / Results</TableHead>
                                    <TableHead className="text-left py-2.5 px-3 font-semibold h-auto text-[10px]">Client Visibility</TableHead>
                                    <TableHead className="text-right py-2.5 px-3 font-semibold h-auto text-[10px]">Actions</TableHead>
                                  </TableRow>
                                </TableHeader>
                                <TableBody>
                                  {projectPerfReports.map((r) => {
                                    const metrics = r.summary_metrics || {}
                                    const spend = metrics.spend || 0
                                    const clicks = metrics.clicks || 0
                                    const ctr = metrics.ctr || 0
                                    const leads = metrics.leads || metrics.results || 0
                                    return (
                                      <TableRow key={r.id} className="border-b border-border hover:bg-muted/30 transition-colors">
                                        <TableCell className="py-2.5 px-3 font-semibold text-foreground max-w-[240px]">
                                          <div className="truncate font-medium text-sm text-foreground" title={r.report_name}>
                                            {r.report_name}
                                          </div>
                                          <div className="text-[10px] text-muted-foreground flex items-center gap-1.5 flex-wrap mt-0.5">
                                            {r.client && (
                                              <span className="font-semibold text-sky-700 dark:text-sky-400">
                                                {r.client.name || r.client.business}
                                              </span>
                                            )}
                                            {r.client && <span>•</span>}
                                            <span>{r.file_name}</span>
                                            <span>•</span>
                                            <span>{formatDate(r.created_at)}</span>
                                          </div>
                                        </TableCell>
                                        <TableCell className="py-2.5 px-3">
                                          <Badge className="bg-cyan-500/10 text-cyan-400 border-cyan-500/20 text-[10px] uppercase font-semibold">
                                            {r.platform}
                                          </Badge>
                                        </TableCell>
                                        <TableCell className="py-2.5 px-3 text-muted-foreground text-[11px]">
                                          {r.period_start && r.period_end ? (
                                            <span>{r.period_start} → {r.period_end}</span>
                                          ) : (
                                            <span>—</span>
                                          )}
                                        </TableCell>
                                        <TableCell className="py-2.5 px-3 text-right font-semibold text-foreground">
                                          {formatters.inr(spend, r.currency || '₹')}
                                        </TableCell>
                                        <TableCell className="py-2.5 px-3 text-right">
                                          <div className="font-medium text-foreground">{formatters.int(clicks)}</div>
                                          <div className="text-[10px] text-muted-foreground">{ctr.toFixed(2)}% CTR</div>
                                        </TableCell>
                                        <TableCell className="py-2.5 px-3 text-right">
                                          <div className="font-semibold text-emerald-400">{formatters.int(leads)}</div>
                                          {metrics.cpl ? (
                                            <div className="text-[10px] text-muted-foreground">{formatters.inr2(metrics.cpl, r.currency || '₹')} CPL</div>
                                          ) : metrics.cpr ? (
                                            <div className="text-[10px] text-muted-foreground">{formatters.inr2(metrics.cpr, r.currency || '₹')} CPR</div>
                                          ) : metrics.cpp ? (
                                            <div className="text-[10px] text-muted-foreground">{formatters.inr2(metrics.cpp, r.currency || '₹')} CPP</div>
                                          ) : null}
                                        </TableCell>
                                        <TableCell className="py-2.5 px-3">
                                          <Button
                                            type="button"
                                            size="sm"
                                            variant="outline"
                                            onClick={() => handleTogglePublishPerf(r.id, r.published_to_client, r.report_name)}
                                            title="Click to toggle publication in Client Portal"
                                            className={`h-6 px-2.5 rounded-full text-[11px] font-semibold gap-1.5 ${
                                              r.published_to_client
                                                ? 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30 hover:bg-emerald-500/25 hover:text-emerald-300'
                                                : 'bg-amber-500/15 text-amber-400 border-amber-500/30 hover:bg-amber-500/25 hover:text-amber-300'
                                            }`}
                                          >
                                            {r.published_to_client ? (
                                              <>
                                                <Eye className="h-3 w-3 text-emerald-400" />
                                                <span>Published</span>
                                              </>
                                            ) : (
                                              <>
                                                <EyeOff className="h-3 w-3 text-amber-400" />
                                                <span>Internal</span>
                                              </>
                                            )}
                                          </Button>
                                        </TableCell>
                                        <TableCell className="py-2.5 px-3 text-right">
                                          <div className="flex items-center justify-end gap-1">
                                            <Button
                                              variant="outline"
                                              size="sm"
                                              onClick={() => handleOpenPerfShowcase(r)}
                                              disabled={loadingPerfShowcaseId === r.id}
                                              className="h-7 text-[11px] border-cyan-500/30 text-cyan-400 hover:bg-cyan-500/10 font-medium gap-1"
                                              title="View Interactive Showcase"
                                            >
                                              {loadingPerfShowcaseId === r.id ? <Loader2 className="h-3 w-3 animate-spin" /> : <Eye className="h-3 w-3" />} View Showcase
                                            </Button>
                                            <Button
                                              variant="ghost"
                                              size="icon"
                                              className="h-7 w-7 text-muted-foreground hover:text-foreground"
                                              title="Download Raw File"
                                              onClick={async () => {
                                                try {
                                                  await downloadAuthorizedFile(`/api/ads/reports/${r.id}/download`, r.file_name || `${r.report_name}.xlsx`)
                                                } catch (err: any) {
                                                  toast({ title: 'Download Failed', description: err?.message || 'Unable to download report.', variant: 'destructive' })
                                                }
                                              }}
                                            >
                                              <Download className="h-3.5 w-3.5" />
                                            </Button>
                                            <Button
                                              variant="ghost"
                                              size="icon"
                                              onClick={() => {
                                                setReplacePerfTarget({
                                                  id: r.id,
                                                  name: r.report_name,
                                                  clientId: r.client_id
                                                })
                                                setShowUploadPerfModal(true)
                                              }}
                                              title="Replace Report"
                                              className="h-7 w-7 text-muted-foreground hover:text-primary dark:hover:text-orchid"
                                            >
                                              <RefreshCw className="h-3.5 w-3.5" />
                                            </Button>
                                            <Button
                                              variant="ghost"
                                              size="icon"
                                              onClick={() => setDeletePerfTarget(r)}
                                              title="Delete Report"
                                              className="h-7 w-7 text-muted-foreground hover:text-destructive"
                                            >
                                              <Trash2 className="h-3.5 w-3.5 text-destructive" />
                                            </Button>
                                          </div>
                                        </TableCell>
                                      </TableRow>
                                    )
                                  })}
                                </TableBody>
                              </Table>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  )}

                  {/* ── SUB-VIEW 2: AUDIT & PROJECT REPORTS (MANUAL EXCEL / PDF / DRIVE) ── */}
                  {projectReportsTab === 'manual' && (
                    <div className="space-y-4">
                      {/* Upload Reports form */}
                      <Card className="bg-card border-border p-4 space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <h4 className="text-xs font-bold text-foreground uppercase tracking-wider">Upload Audit / Manual Excel & PDF Report</h4>
                          <Button
                            variant="outline"
                            size="sm"
                            className="h-7 text-[11px] border-primary/25 text-primary dark:text-orchid hover:bg-primary/10 gap-1.5"
                            onClick={() => handleOpenImportDriveDialog(detailProject.id)}
                          >
                            <ExternalLink className="h-3 w-3" /> Import from Google Drive
                          </Button>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
                          <div className="space-y-1">
                            <Label>Report Title *</Label>
                            <Input placeholder="e.g. SEO Audit Report - June 2026" value={reportTitle} onChange={e => setReportTitle(e.target.value)} className="h-8 text-xs" />
                          </div>
                          <div className="space-y-1">
                            <Label>Report Type</Label>
                            <Select value={reportType} onValueChange={setReportType}>
                              <SelectTrigger className="h-8"><SelectValue /></SelectTrigger>
                              <SelectContent>
                                {['Marketing Report', 'SEO Report', 'Google Ads Report', 'Meta Ads Report', 'Analytics Report', 'Performance Report', 'Custom Report'].map(t => (
                                  <SelectItem key={t} value={t}>{t}</SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          </div>
                          <div className="space-y-1">
                            <Label>Select PDF / Excel File *</Label>
                            <Input 
                              type="file" 
                              onChange={e => setUploadReportFile(e.target.files ? e.target.files[0] : null)} 
                              className="h-8 p-0 flex items-center text-xs text-muted-foreground cursor-pointer bg-transparent border-input file:h-full file:bg-primary file:text-primary-foreground file:border-none file:px-3 file:mr-2 file:text-xs file:font-semibold file:cursor-pointer"
                            />
                          </div>
                          <div className="space-y-1">
                            <Label>Storage Destination</Label>
                            <Select value={reportDestination} onValueChange={(v: any) => setReportDestination(v)}>
                              <SelectTrigger className="h-8"><SelectValue /></SelectTrigger>
                              <SelectContent>
                                <SelectItem value="internal">Netgain Portal Storage</SelectItem>
                                <SelectItem value="google-drive">Google Drive Workspace</SelectItem>
                              </SelectContent>
                            </Select>
                          </div>
                          <div className="space-y-1">
                            <Label>Version</Label>
                            <Input type="number" value={reportVersion} onChange={e => setReportVersion(e.target.value)} className="h-8" />
                          </div>
                          <div className="space-y-1">
                            <Label>Visibility</Label>
                            <Select value={reportVisibility} onValueChange={setReportVisibility}>
                              <SelectTrigger className="h-8"><SelectValue /></SelectTrigger>
                              <SelectContent>
                                <SelectItem value="Internal Only">Internal Only</SelectItem>
                                <SelectItem value="Published to Client">Published to Client</SelectItem>
                                <SelectItem value="Hidden">Hidden</SelectItem>
                              </SelectContent>
                            </Select>
                          </div>
                          <div className="flex items-end sm:col-span-2">
                            <Button 
                              variant="gold" 
                              className="w-full h-8 text-xs font-bold" 
                              onClick={() => handleUploadReport(detailProject.id, detailProject.client)}
                              disabled={uploadingReportState || !uploadReportFile || !reportTitle.trim()}
                            >
                              {uploadingReportState ? 'Uploading...' : 'Publish Report'}
                            </Button>
                          </div>
                        </div>
                      </Card>

                      {/* Reports List */}
                      <div className="border border-border rounded-xl overflow-hidden bg-card">
                        <Table className="text-xs min-w-[700px]">
                          <TableHeader>
                            <TableRow className="border-b border-border text-muted-foreground uppercase tracking-wider text-[10px] bg-muted/40 hover:bg-muted/40">
                              <TableHead className="text-left py-2 px-3 font-semibold h-auto text-[10px]">Report Title</TableHead>
                              <TableHead className="text-left py-2 px-3 font-semibold h-auto text-[10px]">Type</TableHead>
                              <TableHead className="text-left py-2 px-3 font-semibold h-auto text-[10px]">Version</TableHead>
                              <TableHead className="text-left py-2 px-3 font-semibold h-auto text-[10px]">Date Uploaded</TableHead>
                              {viewRoleMode !== 'client' && <TableHead className="text-left py-2 px-3 font-semibold h-auto text-[10px]">Visibility</TableHead>}
                              {viewRoleMode !== 'client' && <TableHead className="text-right py-2 px-3 font-semibold h-auto text-[10px]">Actions</TableHead>}
                            </TableRow>
                          </TableHeader>
                          <TableBody>
                            {workspaceReports.filter((rep: any) => viewRoleMode !== 'client' || rep.visibility === 'Published to Client').map((rep: any) => {
                              const isDrive = rep.file_path?.includes('drive.google.com') || rep.file_path?.includes('googleapis.com')
                              return (
                                <TableRow key={rep.id} className="border-b border-border hover:bg-muted/30">
                                  <TableCell className="py-2 px-3 font-semibold text-foreground truncate max-w-[220px]" title={rep.title}>
                                    <div className="flex items-center gap-1.5">
                                      <span className="truncate">{rep.title}</span>
                                      {isDrive && (
                                        <Badge className="bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-500/25 text-[9px] px-1 py-0 shrink-0 font-medium">Drive</Badge>
                                      )}
                                    </div>
                                  </TableCell>
                                  <TableCell className="py-2 px-3 text-muted-foreground">{rep.report_type}</TableCell>
                                  <TableCell className="py-2 px-3 text-muted-foreground tabular-nums-lining">V{rep.version}</TableCell>
                                  <TableCell className="py-2 px-3 text-muted-foreground">{formatDate(rep.uploaded_at)}</TableCell>
                                  {viewRoleMode !== 'client' && <TableCell className="py-2 px-3">
                                    <Select value={rep.visibility} onValueChange={v => handleUpdateReportVisibility(detailProject.id, rep.id, rep.title, v)}>
                                      <SelectTrigger className="h-6 w-28 text-[10px] bg-background border-input"><SelectValue /></SelectTrigger>
                                      <SelectContent>
                                        <SelectItem value="Internal Only" className="text-[10px]">Internal Only</SelectItem>
                                        <SelectItem value="Published to Client" className="text-[10px]">Published to Client</SelectItem>
                                        <SelectItem value="Hidden" className="text-[10px]">Hidden</SelectItem>
                                      </SelectContent>
                                    </Select>
                                  </TableCell>}
                                  {viewRoleMode !== 'client' && <TableCell className="py-2 px-3 text-right">
                                    <div className="flex items-center justify-end gap-1">
                                      {isDrive && (
                                        <a href={rep.file_path} target="_blank" rel="noopener noreferrer" title="Open in Google Drive">
                                          <Button variant="ghost" size="icon" aria-label="Open in Google Drive" className="h-7 w-7 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-500/15"><ExternalLink className="h-3.5 w-3.5" /></Button>
                                        </a>
                                      )}
                                      <Button
                                        variant="ghost"
                                        size="icon"
                                        aria-label="Download"
                                        title="Download file"
                                        className="h-7 w-7 text-primary dark:text-orchid hover:bg-primary/10"
                                        onClick={async () => {
                                          try {
                                            if (isDrive) {
                                              await downloadAuthorizedFile(rep.file_path, rep.title, detailProject.id)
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
                                        <Download className="h-3.5 w-3.5" />
                                      </Button>
                                      <Button
                                        variant="ghost"
                                        size="icon"
                                        aria-label="Delete Report"
                                        title="Delete Manual Report"
                                        onClick={() => setDeleteManualReportTarget(rep)}
                                        className="h-7 w-7 text-muted-foreground hover:text-destructive"
                                      >
                                        <Trash2 className="h-3.5 w-3.5 text-destructive" />
                                      </Button>
                                    </div>
                                  </TableCell>}
                                </TableRow>
                              )
                            })}
                            {workspaceReports.filter((rep: any) => viewRoleMode !== 'client' || rep.visibility === 'Published to Client').length === 0 && (
                              <TableRow><TableCell colSpan={viewRoleMode === 'client' ? 4 : 6} className="text-center py-8 text-muted-foreground italic">No manual reports uploaded yet.</TableCell></TableRow>
                            )}
                          </TableBody>
                        </Table>
                      </div>

                      {/* Import from Google Drive Dialog */}
                      <Dialog open={importDriveOpen} onOpenChange={setImportDriveOpen}>
                        <DialogContent className="max-w-md">
                          <DialogHeader>
                            <DialogTitle className="text-sm">Import Report from Google Drive</DialogTitle>
                          </DialogHeader>
                          <div className="space-y-3 py-2 text-xs">
                            <div className="space-y-1">
                              <Label>Select File from Google Drive *</Label>
                              {loadingDriveFilesForImport ? (
                                <div className="p-4 flex items-center justify-center gap-2 text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" /> Loading Drive files...</div>
                              ) : driveFilesForImport.length === 0 ? (
                                <div className="p-4 text-center text-muted-foreground border border-dashed border-border rounded-lg">No files found in Google Drive workspace. Make sure Google Drive workspace is linked.</div>
                              ) : (
                                <div className="max-h-48 overflow-y-auto border border-border rounded-lg divide-y divide-border">
                                  {driveFilesForImport.map((f: any) => (
                                    <div
                                      key={f.id}
                                      onClick={() => { setSelectedDriveFile(f); if (!reportTitle) setReportTitle(f.name) }}
                                      className={`p-2.5 flex items-center justify-between cursor-pointer transition-colors ${selectedDriveFile?.id === f.id ? 'bg-primary/10 border-primary/30' : 'hover:bg-muted/20'}`}
                                    >
                                      <div className="truncate pr-2">
                                        <p className="font-medium text-foreground truncate">{f.name}</p>
                                        <p className="text-[10px] text-muted-foreground">{f.mimeType}</p>
                                      </div>
                                      {selectedDriveFile?.id === f.id && <Badge className="bg-primary text-primary-foreground text-[9px]">Selected</Badge>}
                                    </div>
                                  ))}
                                </div>
                              )}
                            </div>
                            <div className="space-y-1">
                              <Label>Report Title *</Label>
                              <Input placeholder="Report Title" value={reportTitle} onChange={e => setReportTitle(e.target.value)} />
                            </div>
                            <div className="grid grid-cols-2 gap-2">
                              <div className="space-y-1">
                                <Label>Type</Label>
                                <Select value={reportType} onValueChange={setReportType}>
                                  <SelectTrigger className="h-8"><SelectValue /></SelectTrigger>
                                  <SelectContent>
                                    {['Marketing Report', 'SEO Report', 'Google Ads Report', 'Meta Ads Report', 'Analytics Report', 'Performance Report', 'Custom Report'].map(t => (
                                      <SelectItem key={t} value={t}>{t}</SelectItem>
                                    ))}
                                  </SelectContent>
                                </Select>
                              </div>
                              <div className="space-y-1">
                                <Label>Visibility</Label>
                                <Select value={reportVisibility} onValueChange={setReportVisibility}>
                                  <SelectTrigger className="h-8"><SelectValue /></SelectTrigger>
                                  <SelectContent>
                                    <SelectItem value="Internal Only">Internal Only</SelectItem>
                                    <SelectItem value="Published to Client">Published to Client</SelectItem>
                                    <SelectItem value="Hidden">Hidden</SelectItem>
                                  </SelectContent>
                                </Select>
                              </div>
                            </div>
                          </div>
                          <DialogFooter className="gap-2">
                            <Button variant="outline" size="sm" onClick={() => setImportDriveOpen(false)}>Cancel</Button>
                            <Button variant="gold" size="sm" onClick={() => handleImportDriveReport(detailProject.id, detailProject.client)} disabled={!selectedDriveFile || !reportTitle.trim() || uploadingReportState}>
                              {uploadingReportState ? 'Publishing...' : 'Publish Selected Drive Report'}
                            </Button>
                          </DialogFooter>
                        </DialogContent>
                      </Dialog>
                    </div>
                  )}
                </div>
              )}
            </TabsContent>

            {/* ── LINKS TAB ── */}
            <TabsContent value="workspace-links" className="mt-4 space-y-4">
              {detailProject && (
                <div className="space-y-4">
                  {/* Add Link form */}
                  <Card className="bg-card border-border p-4 space-y-3">
                    <h4 className="text-xs font-bold text-gold uppercase">Publish Resource / Deliverable Link</h4>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                      <div className="space-y-1">
                        <Label>Link Title *</Label>
                        <Input placeholder="e.g. Figma UI Designs" value={linkTitle} onChange={e => setLinkTitle(e.target.value)} className="h-8 text-xs" />
                      </div>
                      <div className="space-y-1">
                        <Label>Category</Label>
                        <Select value={linkCategory} onValueChange={setLinkCategory}>
                          <SelectTrigger className="h-8 text-xs"><SelectValue /></SelectTrigger>
                          <SelectContent>
                            {['Live Website', 'Staging Website', 'Figma', 'Canva', 'Google Drive', 'GitHub Repository', 'Hosting', 'Analytics', 'Search Console', 'Google Ads', 'Meta Ads', 'Meeting Recordings', 'Training Videos', 'Other'].map(t => (
                              <SelectItem key={t} value={t}>{t}</SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                      <div className="space-y-1">
                        <Label>URL Address *</Label>
                        <Input placeholder="https://..." value={linkUrl} onChange={e => setLinkUrl(e.target.value)} className="h-8 text-xs" />
                      </div>
                      <div className="space-y-1 sm:col-span-2">
                        <Label>Description</Label>
                        <Input placeholder="Optional brief details about the resource link..." value={linkDesc} onChange={e => setLinkDesc(e.target.value)} className="h-8 text-xs" />
                      </div>
                      <div className="space-y-1">
                        <Label>Visibility</Label>
                        <Select value={linkVisibility} onValueChange={setLinkVisibility}>
                          <SelectTrigger className="h-8 text-xs"><SelectValue /></SelectTrigger>
                          <SelectContent>
                            <SelectItem value="Internal Only">Internal Only</SelectItem>
                            <SelectItem value="Published to Client">Published to Client</SelectItem>
                            <SelectItem value="Hidden">Hidden</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                      <div className="sm:col-span-3 flex justify-end pt-2 border-t border-border">
                        <Button 
                          variant="gold" 
                          className="h-8 text-xs font-bold px-6" 
                          onClick={() => handleAddLink(detailProject.id, detailProject.client)}
                          disabled={!linkTitle.trim() || !linkUrl.trim()}
                        >
                          Publish Resource Link
                        </Button>
                      </div>
                    </div>
                  </Card>

                  {/* Links List */}
                  <div className="border border-border rounded-xl overflow-hidden bg-card">
                    <Table className="text-xs min-w-[700px]">
                      <TableHeader>
                        <TableRow className="border-b border-border text-muted-foreground uppercase tracking-wider text-[10px] bg-muted/40 hover:bg-muted/40">
                          <TableHead className="text-left py-2 px-3 font-semibold h-auto text-[10px]">Title</TableHead>
                          <TableHead className="text-left py-2 px-3 font-semibold h-auto text-[10px]">Category</TableHead>
                          <TableHead className="text-left py-2 px-3 font-semibold h-auto text-[10px]">URL</TableHead>
                          <TableHead className="text-left py-2 px-3 font-semibold h-auto text-[10px]">Visibility</TableHead>
                          <TableHead className="text-right py-2 px-3 font-semibold h-auto text-[10px]">Actions</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {workspaceLinks.map((link: any) => (
                          <TableRow key={link.id} className="border-b border-border hover:bg-muted/30">
                            <TableCell className="py-2 px-3">
                              <p className="font-semibold text-foreground">{link.title}</p>
                              {link.description && <p className="text-[10px] text-muted-foreground">{link.description}</p>}
                            </TableCell>
                            <TableCell className="py-2 px-3 text-muted-foreground">{link.category}</TableCell>
                            <TableCell className="py-2 px-3 truncate max-w-[200px]" title={link.url}>
                              <a href={link.url} target="_blank" rel="noopener noreferrer" className="text-primary dark:text-orchid hover:underline flex items-center gap-1 font-sans text-[11px]"><Link2 className="h-3 w-3 shrink-0" /> {link.url}</a>
                            </TableCell>
                            <TableCell className="py-2 px-3">
                              <Select value={link.visibility} onValueChange={v => handleUpdateLinkVisibility(detailProject.id, link.id, link.title, v)}>
                                <SelectTrigger className="h-6 w-28 text-[10px] bg-background border-input"><SelectValue /></SelectTrigger>
                                <SelectContent>
                                  <SelectItem value="Internal Only" className="text-[10px]">Internal Only</SelectItem>
                                  <SelectItem value="Published to Client" className="text-[10px]">Published to Client</SelectItem>
                                  <SelectItem value="Hidden" className="text-[10px]">Hidden</SelectItem>
                                </SelectContent>
                              </Select>
                            </TableCell>
                            <TableCell className="py-2 px-3 text-right">
                              <div className="flex items-center justify-end gap-1">
                                <a href={link.url} target="_blank" rel="noopener noreferrer">
                                  <Button variant="ghost" size="icon" aria-label="External Link" className="h-7 w-7 text-muted-foreground hover:text-foreground"><ExternalLink className="h-3.5 w-3.5" /></Button>
                                </a>
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  aria-label="Delete Link"
                                  className="h-7 w-7 text-red-600 dark:text-red-400 hover:bg-red-500/10"
                                  onClick={() => handleDeleteLink(detailProject.id, link.id, link.title)}
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </Button>
                              </div>
                            </TableCell>
                          </TableRow>
                        ))}
                        {workspaceLinks.length === 0 && (
                          <TableRow><TableCell colSpan={5} className="text-center py-8 text-muted-foreground italic">No workspace links shared yet.</TableCell></TableRow>
                        )}
                      </TableBody>
                    </Table>
                  </div>
                </div>
              )}
            </TabsContent>

            {/* ── TIMELINE TAB ── */}
            <TabsContent value="workspace-timeline" className="mt-4 space-y-3">
              {detailProject && (
                <div className="space-y-4">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-foreground mb-3">Project Audit & Timeline Logs</h4>
                  <UniversalTimeline
                    enableFilters={true}
                    entries={workspaceTimeline.map((item: any) => ({
                      action: item.action,
                      actionType: item.action?.toLowerCase().includes('risk') ? 'note' : item.action?.toLowerCase().includes('note') ? 'note' : item.action?.toLowerCase().includes('dependency') ? 'custom' : 'custom',
                      by: item.user_name,
                      date: item.created_at,
                      comment: item.notes,
                      module: 'Projects'
                    }))}
                  />
                </div>
              )}
            </TabsContent>

            {/* ── RISKS TAB ── */}
            <TabsContent value="workspace-risks" className="mt-4 space-y-4">
              {detailProject && (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h4 className="text-xs font-bold uppercase tracking-wider text-foreground">Risk Register</h4>
                    <p className="text-[10px] text-muted-foreground">Track project risks, blockers and mitigation strategies</p>
                  </div>
                  {/* Risk input form */}
                  <Card className="bg-card border-border">
                    <CardContent className="p-4 space-y-3">
                      <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                        <div className="sm:col-span-2 space-y-1">
                          <label className="text-[10px] text-muted-foreground uppercase font-semibold">Risk Description *</label>
                          <Input
                            placeholder="Describe the risk or blocker..."
                            value={riskTitle}
                            onChange={e => setRiskTitle(e.target.value)}
                            className="h-8 text-xs bg-background border-input"
                          />
                        </div>
                        <div className="space-y-1">
                          <label className="text-[10px] text-muted-foreground uppercase font-semibold">Impact</label>
                          <Select value={riskImpact} onValueChange={setRiskImpact}>
                            <SelectTrigger className="h-8 text-xs bg-background border-input"><SelectValue /></SelectTrigger>
                            <SelectContent>
                              <SelectItem value="Low">Low</SelectItem>
                              <SelectItem value="Medium">Medium</SelectItem>
                              <SelectItem value="High">High</SelectItem>
                            </SelectContent>
                          </Select>
                        </div>
                        <div className="space-y-1">
                          <label className="text-[10px] text-muted-foreground uppercase font-semibold">Probability</label>
                          <Select value={riskProbability} onValueChange={setRiskProbability}>
                            <SelectTrigger className="h-8 text-xs bg-background border-input"><SelectValue /></SelectTrigger>
                            <SelectContent>
                              <SelectItem value="Low">Low</SelectItem>
                              <SelectItem value="Medium">Medium</SelectItem>
                              <SelectItem value="High">High</SelectItem>
                            </SelectContent>
                          </Select>
                        </div>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div className="space-y-1">
                          <label className="text-[10px] text-muted-foreground uppercase font-semibold">Assign To</label>
                          <Select value={newRiskAssignee} onValueChange={setNewRiskAssignee}>
                            <SelectTrigger className="h-8 text-xs bg-background border-input"><SelectValue placeholder="Unassigned" /></SelectTrigger>
                            <SelectContent>
                              <SelectItem value="none">Unassigned</SelectItem>
                              {teamMembersList.map((tm: any) => (
                                (!canSelfAssign && user?.name === tm.name) ? null : <SelectItem key={tm.id} value={tm.id}>{tm.name} ({tm.role})</SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </div>
                        <div className="space-y-1">
                          <label className="text-[10px] text-muted-foreground uppercase font-semibold">Visibility</label>
                          <Select value={riskVisibility} onValueChange={setRiskVisibility}>
                            <SelectTrigger className="h-8 text-xs bg-background border-input"><SelectValue /></SelectTrigger>
                            <SelectContent>
                              <SelectItem value="Internal Only">Internal Only</SelectItem>
                              <SelectItem value="Published to Client">Published to Client</SelectItem>
                            </SelectContent>
                          </Select>
                        </div>
                      </div>
                      <div className="space-y-1">
                        <Label className="text-[10px] text-muted-foreground uppercase font-semibold">Mitigation Plan</Label>
                        <Textarea
                          rows={2}
                          value={riskMitigation}
                          onChange={e => setRiskMitigation(e.target.value)}
                          placeholder="How will this risk be mitigated?"
                          className="min-h-16 h-16 text-xs resize-none"
                        />
                      </div>
                      <div className="flex justify-end">
                        <Button variant="gold" size="sm" className="h-8 text-xs" disabled={!riskTitle.trim()} onClick={async () => {
                          if (!riskTitle.trim()) return
                          try {
                            const { data: inserted, error } = await supabase.from('project_risks').insert({
                              project_id: detailProject.id,
                              title: riskTitle.trim(),
                              impact: riskImpact,
                              probability: riskProbability,
                              status: 'Identified',
                              mitigation: riskMitigation.trim(),
                              assignee_id: newRiskAssignee && newRiskAssignee !== 'none' ? newRiskAssignee : null,
                              visibility: riskVisibility
                            }).select().single()
                            if (error) throw error
                            setWorkspaceRisks(prev => [inserted, ...prev])
                            await logWorkspaceActivity(detailProject.id, 'Risk Logged', `Risk: ${riskTitle.trim()} (${riskImpact} Impact / ${riskProbability} Prob)`)
                            setRiskTitle('')
                            setRiskMitigation('')
                            setNewRiskAssignee('')
                            toast({ title: 'Risk logged successfully' })
                          } catch (e: any) {
                            toast({ title: 'Error logging risk', description: e.message, variant: 'destructive' })
                          }
                        }}>
                          Log Risk
                        </Button>
                      </div>
                    </CardContent>
                  </Card>

                  {/* Real Risks List from project_risks table */}
                  <div className="space-y-2">
                    <p className="text-[10px] text-muted-foreground uppercase font-semibold tracking-wider">Active Project Risks ({workspaceRisks.length})</p>
                    {workspaceRisks.map((r: any) => {
                      const assigneeName = r.assignee_id ? (teamMembersList.find(m => m.id === r.assignee_id)?.name || 'Assigned') : 'Unassigned'
                      return (
                        <Card key={r.id} className="bg-card border-border p-3.5">
                          <div className="flex flex-wrap items-start justify-between gap-3">
                            <div className="space-y-1 flex-1 min-w-[200px]">
                              <div className="flex items-center gap-2 flex-wrap">
                                <span className="text-xs font-bold text-foreground">{r.title}</span>
                                <Badge className={`text-[9px] ${r.impact === 'High' ? 'bg-destructive/10 text-destructive border-destructive/20' : r.impact === 'Medium' ? 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/20' : 'bg-muted text-muted-foreground border-border'}`}>Impact: {r.impact}</Badge>
                                <Badge className="text-[9px] bg-muted border-border text-muted-foreground">Prob: {r.probability || 'Medium'}</Badge>
                                <Badge className="text-[9px] bg-gold/10 border-gold/25 text-gold-dark dark:text-gold">{assigneeName}</Badge>
                              </div>
                              {r.mitigation && <p className="text-[11px] text-muted-foreground">Mitigation: {r.mitigation}</p>}
                            </div>
                            <div className="flex items-center gap-2">
                              <Select value={r.status || 'Identified'} onValueChange={async (val) => {
                                const { error } = await supabase.from('project_risks').update({ status: val }).eq('id', r.id)
                                if (!error) {
                                  setWorkspaceRisks(prev => prev.map(x => x.id === r.id ? { ...x, status: val } : x))
                                  await logWorkspaceActivity(detailProject.id, 'Risk Status Updated', `Risk "${r.title}" marked as ${val}`)
                                  toast({ title: 'Risk status updated' })
                                }
                              }}>
                                <SelectTrigger className="h-7 w-28 text-[10px] bg-background border-input"><SelectValue /></SelectTrigger>
                                <SelectContent>
                                  <SelectItem value="Identified" className="text-[10px]">Identified</SelectItem>
                                  <SelectItem value="Mitigated" className="text-[10px]">Mitigated</SelectItem>
                                  <SelectItem value="Occurred" className="text-[10px]">Occurred</SelectItem>
                                </SelectContent>
                              </Select>
                              <Button variant="ghost" size="icon" className="h-7 w-7 text-red-400 hover:bg-red-500/10" onClick={async () => {
                                const { error } = await supabase.from('project_risks').delete().eq('id', r.id)
                                if (!error) {
                                  setWorkspaceRisks(prev => prev.filter(x => x.id !== r.id))
                                  toast({ title: 'Risk deleted' })
                                }
                              }}>
                                <Trash2 className="h-3.5 w-3.5" />
                              </Button>
                            </div>
                          </div>
                        </Card>
                      )
                    })}
                    {workspaceRisks.length === 0 && (
                      <p className="text-xs text-muted-foreground italic text-center py-4">No risks logged yet. Use the form above to log risks.</p>
                    )}
                  </div>
                </div>
              )}
            </TabsContent>

            {/* ── INTERNAL NOTES TAB ── */}
            <TabsContent value="workspace-notes" className="mt-4 space-y-4">
              {detailProject && (
                <div className="space-y-4">
                  <div className="flex items-center justify-between">
                    <h4 className="text-xs font-bold uppercase tracking-wider text-foreground">Internal Notes</h4>
                    <p className="text-[10px] text-muted-foreground">Private team-facing notes — not visible to client</p>
                  </div>
                  <Card className="bg-card border-border">
                    <CardContent className="p-4 space-y-3">
                      <Textarea
                        rows={4}
                        placeholder="Add an internal note for your team... (e.g. client prefers dark theme, PM confirmed budget extension)"
                        value={noteContent}
                        onChange={e => setNoteContent(e.target.value)}
                        className="text-xs resize-none"
                      />
                      <div className="flex flex-wrap items-end justify-between gap-3">
                        <div className="space-y-1 flex-1 min-w-[180px]">
                          <label className="text-[10px] text-muted-foreground uppercase font-semibold">Assign To</label>
                          <Select value={newNoteAssignee} onValueChange={setNewNoteAssignee}>
                            <SelectTrigger className="h-8 text-xs bg-background border-input"><SelectValue placeholder="Unassigned" /></SelectTrigger>
                            <SelectContent>
                              <SelectItem value="none">Unassigned</SelectItem>
                              {teamMembersList.map((tm: any) => (
                                (!canSelfAssign && user?.name === tm.name) ? null : <SelectItem key={tm.id} value={tm.id}>{tm.name} ({tm.role})</SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </div>
                        <Button variant="default" size="sm" className="h-8 text-xs shrink-0" disabled={!noteContent.trim()} onClick={async () => {
                          if (!noteContent.trim()) return
                          try {
                            const { data: inserted, error } = await supabase.from('project_notes').insert({
                              project_id: detailProject.id,
                              author: user?.name || 'Admin Team',
                              content: noteContent.trim(),
                              visibility: noteVisibility,
                              assignee_id: newNoteAssignee && newNoteAssignee !== 'none' ? newNoteAssignee : null
                            }).select().single()
                            if (error) throw error
                            setWorkspaceNotes(prev => [inserted, ...prev])
                            await logWorkspaceActivity(detailProject.id, 'Internal Note Added', noteContent.trim())
                            setNoteContent('')
                            setNewNoteAssignee('')
                            toast({ title: 'Note saved successfully' })
                          } catch (e: any) {
                            toast({ title: 'Error saving note', description: e.message, variant: 'destructive' })
                          }
                        }}>
                          Save Note
                        </Button>
                      </div>
                    </CardContent>
                  </Card>

                  {/* Saved Notes from project_notes table */}
                  <div className="space-y-2">
                    <p className="text-[10px] text-muted-foreground uppercase font-semibold tracking-wider">Saved Notes ({workspaceNotes.length})</p>
                    {workspaceNotes.map((n: any) => {
                      const assigneeName = n.assignee_id ? (teamMembersList.find(m => m.id === n.assignee_id)?.name || 'Assigned') : null
                      return (
                        <Card key={n.id} className="bg-card border-border p-3.5">
                          <div className="flex items-start justify-between gap-3">
                            <div className="space-y-1 flex-1">
                              <div className="flex items-center gap-2 flex-wrap text-[10px] text-muted-foreground">
                                <span className="font-bold text-primary dark:text-orchid">{n.author}</span>
                                <span>· {new Date(n.created_at).toLocaleString('en-IN')}</span>
                                {assigneeName && <Badge className="text-[9px] bg-muted border-border text-foreground">Assigned: {assigneeName}</Badge>}
                              </div>
                              <p className="text-xs text-foreground whitespace-pre-wrap">{n.content}</p>
                            </div>
                            <Button variant="ghost" size="icon" className="h-7 w-7 text-red-600 dark:text-red-400 hover:bg-red-500/10 shrink-0" onClick={async () => {
                              const { error } = await supabase.from('project_notes').delete().eq('id', n.id)
                              if (!error) {
                                setWorkspaceNotes(prev => prev.filter(x => x.id !== n.id))
                                toast({ title: 'Note deleted' })
                              }
                            }}>
                              <Trash2 className="h-3.5 w-3.5" />
                            </Button>
                          </div>
                        </Card>
                      )
                    })}
                    {workspaceNotes.length === 0 && (
                      <p className="text-xs text-muted-foreground italic text-center py-4">No internal notes yet. Add notes above.</p>
                    )}
                  </div>
                </div>
              )}
            </TabsContent>
 
            {/* ── DEPENDENCIES TAB ── */}
            <TabsContent value="workspace-dependencies" className="mt-4 space-y-4">
              {detailProject && (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h4 className="text-xs font-bold uppercase tracking-wider text-gold">Project Dependencies</h4>
                    <p className="text-[10px] text-muted-foreground">Track blockages, external tasks, or resources required</p>
                  </div>
                  {/* Dependency logging form */}
                  <Card className="bg-card border-border">
                    <CardContent className="p-4 space-y-3">
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <div className="sm:col-span-2 space-y-1">
                          <label className="text-[10px] text-muted-foreground uppercase font-semibold">Dependent On *</label>
                          <Input
                            placeholder="e.g. Payment Gateway Credentials, Domain Delegation..."
                            value={depDependentOn}
                            onChange={e => setDepDependentOn(e.target.value)}
                            className="h-8 text-xs bg-background border-input"
                          />
                        </div>
                        <div className="space-y-1">
                          <label className="text-[10px] text-muted-foreground uppercase font-semibold">Status</label>
                          <Select value={depStatus} onValueChange={setDepStatus}>
                            <SelectTrigger className="h-8 text-xs bg-background border-input"><SelectValue /></SelectTrigger>
                            <SelectContent>
                              <SelectItem value="Pending">Pending</SelectItem>
                              <SelectItem value="Blocked">Blocked</SelectItem>
                              <SelectItem value="Resolved">Resolved</SelectItem>
                            </SelectContent>
                          </Select>
                        </div>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div className="space-y-1">
                          <label className="text-[10px] text-muted-foreground uppercase font-semibold">Assign To</label>
                          <Select value={newDepAssignee} onValueChange={setNewDepAssignee}>
                            <SelectTrigger className="h-8 text-xs bg-background border-input"><SelectValue placeholder="Unassigned" /></SelectTrigger>
                            <SelectContent>
                              <SelectItem value="none">Unassigned</SelectItem>
                              {teamMembersList.map((tm: any) => (
                                (!canSelfAssign && user?.name === tm.name) ? null : <SelectItem key={tm.id} value={tm.id}>{tm.name} ({tm.role})</SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </div>
                        <div className="space-y-1">
                          <label className="text-[10px] text-muted-foreground uppercase font-semibold">Visibility</label>
                          <Select value={depVisibility} onValueChange={setDepVisibility}>
                            <SelectTrigger className="h-8 text-xs bg-background border-input"><SelectValue /></SelectTrigger>
                            <SelectContent>
                              <SelectItem value="Internal Only">Internal Only</SelectItem>
                              <SelectItem value="Published to Client">Published to Client</SelectItem>
                            </SelectContent>
                          </Select>
                        </div>
                      </div>
                      <div className="space-y-1">
                        <Label className="text-[10px] text-muted-foreground uppercase font-semibold">Details & Notes</Label>
                        <Textarea
                          rows={2}
                          value={depDescription}
                          onChange={e => setDepDescription(e.target.value)}
                          placeholder="Specify what is needed and any context..."
                          className="min-h-16 h-16 text-xs resize-none"
                        />
                      </div>
                      <div className="flex justify-end">
                        <Button variant="gold" size="sm" className="h-8 text-xs" disabled={!depDependentOn.trim()} onClick={async () => {
                          if (!depDependentOn.trim()) return
                          try {
                            const { data: inserted, error } = await supabase.from('project_dependencies').insert({
                              project_id: detailProject.id,
                              dependent_on: depDependentOn.trim(),
                              description: depDescription.trim(),
                              status: depStatus,
                              visibility: depVisibility,
                              assignee_id: newDepAssignee && newDepAssignee !== 'none' ? newDepAssignee : null
                            }).select().single()
                            if (error) throw error
                            setWorkspaceDependencies(prev => [inserted, ...prev])
                            await logWorkspaceActivity(detailProject.id, 'Dependency Logged', `Dependency: ${depDependentOn.trim()} (${depStatus})`)
                            setDepDependentOn('')
                            setDepDescription('')
                            setNewDepAssignee('')
                            toast({ title: 'Dependency logged successfully' })
                          } catch (e: any) {
                            toast({ title: 'Error logging dependency', description: e.message, variant: 'destructive' })
                          }
                        }}>
                          Log Dependency
                        </Button>
                      </div>
                    </CardContent>
                  </Card>

                  {/* Active Dependencies from project_dependencies table */}
                  <div className="space-y-2">
                    <p className="text-[10px] text-muted-foreground uppercase font-semibold tracking-wider">Active Dependencies ({workspaceDependencies.length})</p>
                    {workspaceDependencies.map((d: any) => {
                      const assigneeName = d.assignee_id ? (teamMembersList.find(m => m.id === d.assignee_id)?.name || 'Assigned') : 'Unassigned'
                      return (
                        <Card key={d.id} className="bg-card border-border p-3.5">
                          <div className="flex flex-wrap items-start justify-between gap-3">
                            <div className="space-y-1 flex-1 min-w-[200px]">
                              <div className="flex items-center gap-2 flex-wrap">
                                <span className="text-xs font-bold text-foreground">{d.dependent_on}</span>
                                <Badge className="text-[9px] bg-gold/10 border-gold/25 text-gold-dark dark:text-gold">{assigneeName}</Badge>
                              </div>
                              {d.description && <p className="text-[11px] text-muted-foreground">{d.description}</p>}
                            </div>
                            <div className="flex items-center gap-2">
                              <Select value={d.status || 'Pending'} onValueChange={async (val) => {
                                const { error } = await supabase.from('project_dependencies').update({ status: val }).eq('id', d.id)
                                if (!error) {
                                  setWorkspaceDependencies(prev => prev.map(x => x.id === d.id ? { ...x, status: val } : x))
                                  await logWorkspaceActivity(detailProject.id, 'Dependency Updated', `Dependency "${d.dependent_on}" marked as ${val}`)
                                  toast({ title: 'Dependency status updated' })
                                }
                              }}>
                                <SelectTrigger className="h-7 w-28 text-[10px] bg-background border-input"><SelectValue /></SelectTrigger>
                                <SelectContent>
                                  <SelectItem value="Pending" className="text-[10px]">Pending</SelectItem>
                                  <SelectItem value="Blocked" className="text-[10px]">Blocked</SelectItem>
                                  <SelectItem value="Resolved" className="text-[10px]">Resolved</SelectItem>
                                </SelectContent>
                              </Select>
                              <Button variant="ghost" size="icon" className="h-7 w-7 text-red-400 hover:bg-red-500/10" onClick={async () => {
                                const { error } = await supabase.from('project_dependencies').delete().eq('id', d.id)
                                if (!error) {
                                  setWorkspaceDependencies(prev => prev.filter(x => x.id !== d.id))
                                  toast({ title: 'Dependency deleted' })
                                }
                              }}>
                                <Trash2 className="h-3.5 w-3.5" />
                              </Button>
                            </div>
                          </div>
                        </Card>
                      )
                    })}
                    {workspaceDependencies.length === 0 && (
                      <p className="text-xs text-muted-foreground italic text-center py-4">No active dependencies logged yet. Log dependencies above.</p>
                    )}
                  </div>
                </div>
              )}
            </TabsContent>

            {/* ── CLIENT APPROVALS TAB ── */}
            <TabsContent value="workspace-client-approvals" className="mt-4 space-y-4">
              {detailProject && (
                <div className="space-y-4">
                  <div className="flex flex-wrap justify-between items-center gap-2 border-b border-border pb-2">
                    <div>
                      <h4 className="text-xs font-bold uppercase tracking-wider text-foreground">Client Sign-Off & Approvals Queue</h4>
                      <p className="text-[10px] text-muted-foreground mt-0.5">Track sign-offs, SOW approvals, and milestone deliverables with the client</p>
                    </div>
                    <Button variant="default" size="sm" className="h-8 text-[11px] font-semibold shrink-0" onClick={() => setShowApprovalForm(!showApprovalForm)}>
                      {showApprovalForm ? 'Cancel' : 'Request Approval'}
                    </Button>
                  </div>
                  
                  {showApprovalForm && (
                    <Card className="bg-card border-border p-4 space-y-3">
                      <h4 className="text-xs font-bold text-foreground uppercase">New Approval Request</h4>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                        <div className="space-y-1">
                          <Label>Approval Title *</Label>
                          <Input placeholder="e.g. Phase 1 Signoff" value={approvalTitle} onChange={e => setApprovalTitle(e.target.value)} className="h-8" />
                        </div>
                        <div className="space-y-1">
                          <Label>Description / Scope</Label>
                          <Input placeholder="What needs signoff?" value={approvalDescription} onChange={e => setApprovalDescription(e.target.value)} className="h-8" />
                        </div>
                        <div className="sm:col-span-2 flex justify-end">
                          <Button 
                            variant="default" 
                            className="h-8 text-xs font-semibold px-6" 
                            onClick={() => handleAddApproval(detailProject.id, detailProject.client)}
                            disabled={creatingApproval || !approvalTitle.trim()}
                          >
                            {creatingApproval ? 'Submitting...' : 'Submit Request'}
                          </Button>
                        </div>
                      </div>
                    </Card>
                  )}

                  <div className="space-y-3">
                    {workspaceApprovals.length === 0 ? (
                      <div className="text-center py-10 border border-dashed border-border rounded-xl">
                        <p className="text-sm font-semibold text-muted-foreground">No approvals yet</p>
                        <p className="text-xs text-muted-foreground mt-1">Approval requests will appear here once created.</p>
                      </div>
                    ) : workspaceApprovals.map((approval: any) => (
                      <Card key={approval.id} className="bg-card border-border hover:border-gold/15 transition-all relative group">
                        <CardContent className="p-3.5 flex items-center justify-between gap-4">
                          <div>
                            <p className="text-xs font-semibold text-foreground">{approval.title || approval.name}</p>
                            {approval.description && <p className="text-[11px] text-muted-foreground mt-0.5">{approval.description}</p>}
                            <p className="text-[10px] text-muted-foreground mt-1">
                              Requested: {approval.requested_at ? new Date(approval.requested_at).toLocaleDateString('en-IN') : '—'}
                              {approval.approved_by && <span> · Reviewed by: <span className="text-foreground">{approval.approved_by}</span></span>}
                            </p>
                          </div>
                          <div className="flex items-center gap-2">
                            {approval.status === 'Approved' || approval.status === 'approved' ? (
                              <Badge className="text-[9px] bg-emerald-500/10 text-emerald-400 border border-emerald-500/25">Approved</Badge>
                            ) : approval.status === 'Rejected' || approval.status === 'rejected' || approval.status === 'declined' ? (
                              <Badge className="text-[9px] bg-red-500/10 text-red-400 border border-red-500/25">Rejected</Badge>
                            ) : (
                              <>
                                <Button
                                  size="sm"
                                  variant="outline"
                                  className="h-7 text-[10px] border-emerald-500/20 text-emerald-400 hover:bg-emerald-500/10"
                                  onClick={async () => {
                                    if (!isSupabaseConfigured()) return
                                    const { error } = await supabase
                                      .from('project_approvals')
                                      .update({ status: 'Approved', approved_at: new Date().toISOString(), approved_by: user?.name || 'Admin Team' })
                                      .eq('id', approval.id)
                                    if (!error) {
                                      setWorkspaceApprovals(prev => prev.map(a => a.id === approval.id ? { ...a, status: 'Approved', approved_by: user?.name || 'Admin Team' } : a))
                                      logWorkspaceActivity(detailProject.id, 'Approval Granted', `Approved: ${approval.title || approval.name}`)
                                      toast({ title: 'Approval Granted', description: `${approval.title || approval.name} has been approved.` })
                                    } else {
                                      toast({ title: 'Error', description: error.message, variant: 'destructive' })
                                    }
                                  }}
                                >
                                  Approve
                                </Button>
                                <Button
                                  size="sm"
                                  variant="outline"
                                  className="h-7 text-[10px] border-red-500/20 text-red-400 hover:bg-red-500/10"
                                  onClick={async () => {
                                    if (!isSupabaseConfigured()) return
                                    const { error } = await supabase
                                      .from('project_approvals')
                                      .update({ status: 'Rejected', approved_at: new Date().toISOString(), approved_by: user?.name || 'Admin Team' })
                                      .eq('id', approval.id)
                                    if (!error) {
                                      setWorkspaceApprovals(prev => prev.map(a => a.id === approval.id ? { ...a, status: 'Rejected', approved_by: user?.name || 'Admin Team' } : a))
                                      logWorkspaceActivity(detailProject.id, 'Approval Declined', `Declined: ${approval.title || approval.name}`)
                                      toast({ title: 'Approval Declined', description: `${approval.title || approval.name} has been declined.` })
                                    } else {
                                      toast({ title: 'Error', description: error.message, variant: 'destructive' })
                                    }
                                  }}
                                >
                                  Decline
                                </Button>
                              </>
                            )}
                            <Button 
                              variant="ghost" 
                              size="icon" 
                              onClick={() => handleDeleteApproval(approval.id)} 
                              className="h-7 w-7 text-red-400 opacity-0 group-hover:opacity-100 transition-opacity ml-2"
                              aria-label="Delete Approval"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </Button>
                          </div>
                        </CardContent>
                      </Card>
                    ))}
                  </div>
                </div>
              )}
            </TabsContent>
          </Tabs>
        </DialogContent>
      </Dialog>

      {/* Work Log Submission Drawer for Employee Workspace */}
      <WorkLogSubmissionDrawer
        task={workLogTaskToSubmit}
        projectTitle={detailProject?.title}
        currentEmployee={currentEmployee}
        teamMembers={teamMembersList}
        milestones={executionMilestones}
        isOpen={!!workLogTaskToSubmit}
        onClose={() => setWorkLogTaskToSubmit(null)}
        onSubmit={handleSubmitWorkLog}
      />

      {/* Edit Project Drawer */}
      <Drawer
        isOpen={!!editId}
        onClose={() => setEditId(null)}
        title="Edit Project Details"
        description="Modify project details, status, timeline, and PM allocation."
        footer={
          <>
            <Button variant="outline" size="sm" onClick={() => setEditId(null)}>Cancel</Button>
            <Button variant="gold" size="sm" onClick={async () => {
              if (!editId) return
              const target = projects.find(p => p.id === editId)
              if (!target) return
              const newHistory = [...target.history, { date: new Date().toISOString().slice(0, 10), action: 'Project details updated', canDownload: false }]
              const finalMonthly = quickBudgetMode === 'recurring_monthly'
                ? mergeMonthlyDraftIfPresent(quickMonthlyBudgets, quickMonthlyDraft)
                : quickMonthlyBudgets
              const budgetSummary = getProjectBudgetSummary({
                budgetMode: quickBudgetMode,
                monthlyBudgets: finalMonthly,
                budget: Number(quickBudget) || 0,
                spent: target.spent || 0,
              })
              
              const updated: Project = {
                ...target,
                title: quickTitle,
                client: quickClient,
                type: quickType,
                budgetMode: budgetSummary.mode,
                monthlyBudgets: budgetSummary.entries,
                budget: budgetSummary.totalBudget,
                spent: quickBudgetMode === 'recurring_monthly' && budgetSummary.totalRecordedSpent > 0
                  ? budgetSummary.totalRecordedSpent
                  : (target.spent || 0),
                timeline: quickTimeline,
                pm: quickPm || 'Netgain Team',
                currentStage: quickCurrentStage,
                sprintGoal: quickSprintGoal,
                status: quickStatus,
                history: newHistory
              }
              const extraJson = buildProjectStackJson(updated)

              if (isSupabaseConfigured()) {
                await supabase.from('projects').update({
                  title: quickTitle,
                  client: quickClient,
                  status: quickStatus,
                  stack: extraJson,
                  history: newHistory
                }).eq('id', editId)
              }
              const updatedList = projects.map(p => p.id === editId ? updated : p)
              setProjects(updatedList); setCachedData('projects', updatedList); invalidateCache('dashboard')
              if (detailProject?.id === editId) setDetailProject(updated)
              setEditId(null); setQuickMonthlyDraft(createDefaultMonthlyDraft()); toast({ title: '✅ Project Updated' })
            }}>Save Changes</Button>
          </>
        }
      >
        {editId && (
          <div className="space-y-4">
            <FormInput label="Project Title" required value={quickTitle} onChange={e => setQuickTitle(e.target.value)} />
            
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold">Client / Company *</Label>
              <ClientAutocomplete
                value={quickClient}
                onChange={setQuickClient}
                onSelect={(client) => setQuickClient(client.business || client.name)}
                placeholder="Select or type client name"
              />
            </div>

            <FormSelect label="Project Type" value={quickType} onChange={e => setQuickType(e.target.value)} options={projectTypes.map(t => ({ label: t, value: t }))} />
            <FormSelect label="Status" value={quickStatus} onChange={e => setQuickStatus(e.target.value)} options={[
              { label: 'Planned', value: 'planned' },
              { label: 'Active', value: 'active' },
              { label: 'Paused', value: 'paused' },
              { label: 'Completed', value: 'completed' }
            ]} />
            
            <MonthlyBudgetEditor
              budgetMode={quickBudgetMode}
              onBudgetModeChange={setQuickBudgetMode}
              fixedBudget={quickBudget}
              onFixedBudgetChange={setQuickBudget}
              monthlyBudgets={quickMonthlyBudgets}
              onMonthlyBudgetsChange={setQuickMonthlyBudgets}
              draft={quickMonthlyDraft}
              onDraftChange={setQuickMonthlyDraft}
            />
            <FormInput label="Timeline" value={quickTimeline} onChange={e => setQuickTimeline(e.target.value)} />
            
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold">Project Manager</Label>
              <ProjectManagerAutocomplete
                value={quickPm}
                onChange={setQuickPm}
                onSelect={(manager) => setQuickPm(manager.name)}
                placeholder="Search project managers..."
              />
            </div>
          </div>
        )}
      </Drawer>

      {/* Delete Project Dialog */}
      <DeleteDialog
        isOpen={!!deleteId}
        onClose={() => setDeleteId(null)}
        title="Delete Project?"
        description="This action cannot be undone. All workspace tasks, files, links and requirements will remain in database but the project reference will be deleted."
        confirmLabel="Delete Project"
        onConfirm={handleDelete}
      />
      {/* Manage Categories Dialog */}
      <Dialog open={showManageCategories} onOpenChange={setShowManageCategories}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Manage Business Categories</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div className="flex gap-2">
              <Input
                placeholder="New Category Name"
                value={newCategoryName}
                onChange={e => setNewCategoryName(e.target.value)}
              />
              <Button variant="gold" size="sm" onClick={handleAddCategory}>
                Add
              </Button>
            </div>
            <div className="border rounded-lg border-border p-3 max-h-[300px] overflow-y-auto space-y-2">
              <p className="text-[10px] font-semibold text-muted-foreground uppercase">Existing Categories</p>
              {categories.map(cat => (
                <div key={cat} className="flex items-center justify-between py-1 border-b border-border last:border-0">
                  <span className="text-sm">{cat}</span>
                  {cat !== 'Other' && (
                    <Button
                      variant="ghost"
                      size="icon" aria-label="Action"
                      className="h-7 w-7 text-red-400 hover:text-red-400"
                      onClick={() => handleDeleteCategory(cat)}
                      title="Delete Category"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  )}
                </div>
              ))}
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowManageCategories(false)}>Close</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Manage Project Types Dialog */}
      <Dialog open={showManageTypes} onOpenChange={setShowManageTypes}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Manage Project Types</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div className="flex gap-2">
              <Input
                placeholder="New Project Type"
                value={newTypeName}
                onChange={e => setNewTypeName(e.target.value)}
                onKeyDown={e => { if (e.key === 'Enter') handleAddProjectType() }}
              />
              <Button variant="gold" size="sm" onClick={handleAddProjectType}>
                Add
              </Button>
            </div>
            <div className="border rounded-lg border-border p-3 max-h-[300px] overflow-y-auto space-y-2">
              <p className="text-[10px] font-semibold text-muted-foreground uppercase">Existing Project Types</p>
              {projectTypes.map((type, idx) => (
                <div key={idx} className="flex items-center justify-between py-1 border-b border-border last:border-0">
                  {editingTypeIndex === idx ? (
                    <div className="flex items-center gap-2 w-full mr-2">
                      <Input
                        value={editingTypeName}
                        onChange={e => setEditingTypeName(e.target.value)}
                        className="h-8 text-sm"
                        onKeyDown={e => { if (e.key === 'Enter') handleEditProjectType(idx) }}
                      />
                      <Button size="sm" className="h-8 px-2" onClick={() => handleEditProjectType(idx)}>Save</Button>
                      <Button variant="ghost" size="sm" className="h-8 px-2 text-muted-foreground" onClick={() => setEditingTypeIndex(null)}>Cancel</Button>
                    </div>
                  ) : (
                    <>
                      <span className="text-sm">{type}</span>
                      <div className="flex items-center gap-1">
                        <Button
                          variant="ghost"
                          size="icon" aria-label="Action"
                          className="h-7 w-7 text-muted-foreground hover:text-gold"
                          onClick={() => {
                            setEditingTypeIndex(idx)
                            setEditingTypeName(type)
                          }}
                          title="Edit Project Type"
                        >
                          <Edit className="h-3.5 w-3.5" />
                        </Button>
                        {type !== 'Other' && (
                          <Button
                            variant="ghost"
                            size="icon" aria-label="Action"
                            className="h-7 w-7 text-red-400 hover:text-red-400"
                            onClick={() => handleDeleteProjectType(type)}
                            title="Delete Project Type"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        )}
                      </div>
                    </>
                  )}
                </div>
              ))}
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowManageTypes(false)}>Close</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Performance Report Upload & Replace Modal */}
      <UploadReportModal
        open={showUploadPerfModal}
        onOpenChange={setShowUploadPerfModal}
        replaceReport={replacePerfTarget}
        defaultClientId={matchedClient?.id || ''}
        onSuccess={(newReport) => {
          if (newReport) {
            setPerfReportsError(null)
            setPerfReports(prev => [newReport, ...prev.filter(r => r.id !== newReport.id)])
            const assignedToCurrentClient =
              (matchedClient?.id && newReport.client_id === matchedClient.id) ||
              (detailProject?.client && (
                newReport.client_id === detailProject.client ||
                newReport.client?.name?.trim().toLowerCase() === detailProject.client.trim().toLowerCase() ||
                newReport.client?.business?.trim().toLowerCase() === detailProject.client.trim().toLowerCase()
              ))
            if (!assignedToCurrentClient) {
              setPerfReportScope('all')
            }
          }
          fetchPerfReports({ keepReport: newReport })
          if (replacePerfTarget && selectedPerfReport && selectedPerfReport.id === replacePerfTarget.id) {
            setSelectedPerfReport(newReport || null)
          }
        }}
      />

      {/* Delete Performance Report Dialog */}
      <Dialog open={!!deletePerfTarget} onOpenChange={(open) => !open && setDeletePerfTarget(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="text-base font-bold flex items-center gap-2 text-destructive">
              <Trash2 className="h-4 w-4" /> Delete Performance Report
            </DialogTitle>
          </DialogHeader>
          <p className="text-xs text-muted-foreground">
            Are you sure you want to delete <span className="font-semibold text-foreground">{deletePerfTarget?.report_name}</span>? This will permanently remove all parsed metrics and delete the original upload.
          </p>
          <DialogFooter className="gap-2 sm:gap-0 pt-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setDeletePerfTarget(null)}
              disabled={deletingPerfReport}
              className="text-xs"
            >
              Cancel
            </Button>
            <Button
              variant="destructive"
              size="sm"
              onClick={handleDeletePerfConfirm}
              disabled={deletingPerfReport}
              className="text-xs font-bold gap-1.5"
            >
              {deletingPerfReport ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Trash2 className="h-3.5 w-3.5" />}
              Confirm Delete
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete Manual Report Dialog */}
      <Dialog open={!!deleteManualReportTarget} onOpenChange={(open) => !open && setDeleteManualReportTarget(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="text-base font-bold flex items-center gap-2 text-destructive">
              <Trash2 className="h-4 w-4" /> Delete Manual Report
            </DialogTitle>
          </DialogHeader>
          <p className="text-xs text-muted-foreground">
            Are you sure you want to delete <span className="font-semibold text-foreground">{deleteManualReportTarget?.title}</span>? This action cannot be undone.
          </p>
          <DialogFooter className="gap-2 sm:gap-0 pt-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setDeleteManualReportTarget(null)}
              disabled={deletingManualReport}
              className="text-xs"
            >
              Cancel
            </Button>
            <Button
              variant="destructive"
              size="sm"
              onClick={() => handleDeleteManualReport(deleteManualReportTarget.id, deleteManualReportTarget.title)}
              disabled={deletingManualReport}
              className="text-xs font-bold gap-1.5"
            >
              {deletingManualReport ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Trash2 className="h-3.5 w-3.5" />}
              Confirm Delete
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ConfirmDialog />
    </div>
  )
}

export default function CampaignStrategyPage() {
  return (
    <Suspense fallback={null}>
      <CampaignStrategyPageContent />
    </Suspense>
  )
}
