'use client'
import { saveProjectNotification } from '@/lib/project-notifications'
import { requireSavedRow } from '@/lib/confirmed-write'
import { useState, useEffect, useRef } from 'react'
import { Card, CardContent } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog'
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Progress } from '@/components/ui/progress'
import { Slider } from '@/components/ui/slider'
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from '@/components/ui/table'
import { PromptViewer } from '@/components/ui/prompt-viewer'
import { ApprovalBadge } from '@/components/ui/approval-badge'
import { WorkflowSteps } from '@/components/ui/workflow-steps'
import { FileUpload } from '@/components/ui/file-upload'
import { VersionTimeline } from '@/components/ui/version-timeline'
import {
  Search, Plus, Zap, Calendar, DollarSign, Users, Download, Edit, Trash2,
  History, Loader2, Sparkles, Copy, ExternalLink, Upload, Eye,
  TrendingUp, Target, Globe, Phone, Mail, MapPin, Building2, FileText, X, Link2
} from 'lucide-react'
import { formatCurrency, formatDate, generateDocId } from '@/lib/utils'
import { generateCampaignPrompt, copyToClipboard, downloadAsTextFile, WORKFLOW_STEPS } from '@/lib/ai-utils'
import type { CampaignStrategyForm } from '@/lib/ai-types'
import { useToast } from '@/hooks/use-toast'
import { supabase, isSupabaseConfigured } from '@/lib/supabase'
import { ClientAutocomplete } from '@/components/ui/client-autocomplete'
import { getCachedData, setCachedData, invalidateCache } from '@/lib/data-cache'
import { PageHeader } from '@/components/ui/page-header'
import { KPICard } from '@/components/ui/kpi-card'
import {
  BudgetMode,
  MonthlyBudgetEntry,
  getCurrentMonthKey,
  getProjectBudgetSummary,
  hydrateProjectBudgetFields,
  upsertMonthlyBudgetEntry,
} from '@/lib/project-budget'

type Project = {
  id: string; title: string; client: string; type: string; budget: number; spent: number;
  budgetMode?: BudgetMode; monthlyBudgets?: MonthlyBudgetEntry[];
  timeline: string; status: string; progress: number; milestones: string[]; startDate: string; pm: string; history: { date: string; action: string; canDownload?: boolean; downloadUrl?: string; file_path?: string; fileName?: string; by?: string }[];
  prompt?: string; approvalStatus?: string; businessDetails?: CampaignStrategyForm
}

const statusColors: Record<string, string> = {
  active: 'text-emerald-400 bg-emerald-500/10', planned: 'text-blue-400 bg-blue-500/10',
  completed: 'text-muted-foreground bg-muted', paused: 'text-yellow-400 bg-yellow-500/10'
}

export default function CampaignStrategyPage() {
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
  const [generating, setGenerating] = useState(false)
  const [downloadingId, setDownloadingId] = useState<string | null>(null)
  const [realtimeConnected, setRealtimeConnected] = useState(false)

  // Quick Project Create States
  const [showQuickCreate, setShowQuickCreate] = useState(false)
  const [quickTitle, setQuickTitle] = useState('')
  const [quickClient, setQuickClient] = useState('')
  const [quickType, setQuickType] = useState('Web Development')
  const [quickStatus, setQuickStatus] = useState('planned')
  const [quickBudget, setQuickBudget] = useState('')
  const [quickTimeline, setQuickTimeline] = useState('')
  const [quickPm, setQuickPm] = useState('')
  const [quickTasks, setQuickTasks] = useState('')
  const [savingQuick, setSavingQuick] = useState(false)

  // ─── PROJECT WORKSPACE STATES ───
  const [workspaceRequirements, setWorkspaceRequirements] = useState<any[]>([])
  const [workspaceSubmissions, setWorkspaceSubmissions] = useState<any[]>([])
  const [workspaceFiles, setWorkspaceFiles] = useState<any[]>([])
  const [workspaceLinks, setWorkspaceLinks] = useState<any[]>([])
  const [workspaceReports, setWorkspaceReports] = useState<any[]>([])
  const [workspaceTimeline, setWorkspaceTimeline] = useState<any[]>([])
  const [loadingWorkspace, setLoadingWorkspace] = useState(false)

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

  // Import from Drive Dialog States
  const [importDriveOpen, setImportDriveOpen] = useState(false)
  const [driveFilesForImport, setDriveFilesForImport] = useState<any[]>([])
  const [loadingDriveFilesForImport, setLoadingDriveFilesForImport] = useState(false)
  const [selectedDriveFile, setSelectedDriveFile] = useState<any | null>(null)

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
  const [editedTimeline, setEditedTimeline] = useState('')
  const [editedProgress, setEditedProgress] = useState(0)
  const [editedStatus, setEditedStatus] = useState('')
  const [newMilestoneText, setNewMilestoneText] = useState('')

  // ─── PROJECT WORKSPACE HANDLERS ───
  const fetchProjectWorkspaceData = async (projectId: string) => {
    if (!isSupabaseConfigured()) return
    setLoadingWorkspace(true)
    try {
      const [reqs, files, links, reps, timeline] = await Promise.all([
        supabase.from('project_requirements').select('*').eq('project_id', projectId).order('created_at', { ascending: false }),
        supabase.from('project_files').select('*').eq('project_id', projectId).order('uploaded_at', { ascending: false }),
        supabase.from('project_links').select('*').eq('project_id', projectId).order('published_at', { ascending: false }),
        supabase.from('project_reports').select('*').eq('project_id', projectId).order('uploaded_at', { ascending: false }),
        supabase.from('project_activity_timeline').select('*').eq('project_id', projectId).order('created_at', { ascending: false })
      ])

      const reqList = reqs.data || []
      setWorkspaceRequirements(reqList)
      setWorkspaceFiles(files.data || [])
      setWorkspaceLinks(links.data || [])
      setWorkspaceReports(reps.data || [])
      setWorkspaceTimeline(timeline.data || [])

      if (reqList.length > 0) {
        const reqIds = reqList.map((r: any) => r.id)
        const { data: subs } = await supabase.from('project_requirement_submissions').select('*').in('requirement_id', reqIds)
        setWorkspaceSubmissions(subs || [])
      } else {
        setWorkspaceSubmissions([])
      }
    } catch (e) {
      console.error('Error fetching workspace data:', e)
    } finally {
      setLoadingWorkspace(false)
    }
  }

  const logWorkspaceActivity = async (projectId: string, action: string, notes: string = '') => {
    if (!isSupabaseConfigured()) return
    try {
      await supabase.from('project_activity_timeline').insert({
        project_id: projectId,
        user_name: 'Admin Team',
        action,
        notes
      })
      // Refresh timeline locally
      const { data } = await supabase.from('project_activity_timeline').select('*').eq('project_id', projectId).order('created_at', { ascending: false })
      setWorkspaceTimeline(data || [])
    } catch (e) {
      console.error(e)
    }
  }

  const notifyClient = async (projectId: string, title: string, message: string) => {
    if (!isSupabaseConfigured()) return
    try {
      await saveProjectNotification(supabase, projectId, title, message)
    } catch (error) {
      toast({ title: 'Client notification not saved', description: error instanceof Error ? error.message : 'Check the project’s client link and permissions.', variant: 'destructive' })
    }
  }

  const saveProjectDetails = async (updated: Project) => {
    if (isSupabaseConfigured()) {
      try {
        const budgetSummary = getProjectBudgetSummary(updated)
        const extraJson = JSON.stringify({ 
          type: updated.type, 
          budget: budgetSummary.totalBudget, 
          spent: updated.spent, 
          budgetMode: budgetSummary.mode,
          monthlyBudgets: budgetSummary.entries,
          timeline: updated.timeline, 
          progress: updated.progress, 
          milestones: updated.milestones, 
          startDate: updated.startDate, 
          pm: updated.pm, 
          prompt: updated.prompt, 
          approvalStatus: updated.approvalStatus, 
          businessDetails: updated.businessDetails 
        })
        const { error } = await supabase.from('projects').update({ 
          status: updated.status, 
          stack: extraJson 
        }).eq('id', updated.id)

        if (!error) {
          setProjects(prev => prev.map(p => p.id === updated.id ? updated : p))
          setDetailProject(updated)
          toast({ title: 'Project details updated' })
          await logWorkspaceActivity(updated.id, 'Project Details Updated', `Status: ${updated.status}, Progress: ${updated.progress}%`)
        }
      } catch (e: any) {
        toast({ title: 'Error updating project', description: e.message, variant: 'destructive' })
      }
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
    const progress = Math.round((completedCount / updatedMilestones.length) * 100) || 0

    const updated = { ...project, milestones: updatedMilestones, progress }
    await saveProjectDetails(updated)
  }

  const handleAddMilestone = async (project: Project) => {
    if (!newMilestoneText.trim()) return
    const updatedMilestones = [...project.milestones, `${newMilestoneText.trim()} ⏳`]
    const completedCount = updatedMilestones.filter(m => m.endsWith(' ✅')).length
    const progress = Math.round((completedCount / updatedMilestones.length) * 100) || 0

    const updated = { ...project, milestones: updatedMilestones, progress }
    await saveProjectDetails(updated)
    setNewMilestoneText('')
  }

  const handleDeleteMilestone = async (project: Project, index: number) => {
    const updatedMilestones = project.milestones.filter((_, i) => i !== index)
    const completedCount = updatedMilestones.filter(m => m.endsWith(' ✅')).length
    const progress = Math.round((completedCount / updatedMilestones.length) * 100) || 0

    const updated = { ...project, milestones: updatedMilestones, progress }
    await saveProjectDetails(updated)
  }

  const handleCreateRequirement = async (projectId: string, clientName: string) => {
    if (!reqTitle.trim()) return
    try {
      const { error } = await supabase.from('project_requirements').insert({
        project_id: projectId,
        title: reqTitle,
        description: reqDesc,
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
      
      fetchProjectWorkspaceData(projectId)
      await logWorkspaceActivity(projectId, 'Requirement Requested', `Requested: ${reqTitle} (${reqCategory})`)
      await notifyClient(projectId, `New Requirement Requested: ${reqTitle}`, `Please provide the requested ${reqCategory} details for your project.`)
    } catch (e: any) {
      toast({ title: 'Error', description: e.message, variant: 'destructive' })
    }
  }

  const handleReviewSubmission = async (projectId: string, clientName: string, subId: string, reqId: string, action: 'Approve' | 'Decline') => {
    try {
      const status = action === 'Approve' ? 'completed' : 'needs revision'
      
      requireSavedRow(await supabase.from('project_requirements').update({ status }).eq('id', reqId).eq('project_id', projectId).select('id').maybeSingle())
      requireSavedRow(await supabase.from('project_requirement_submissions').update({
        feedback: reviewComment,
        feedback_by: 'Admin Team',
        feedback_at: new Date().toISOString()
      }).eq('id', subId).select('id').maybeSingle())

      toast({ title: `Submission ${action}d` })
      setReviewComment('')
      setReviewingSub(null)

      fetchProjectWorkspaceData(projectId)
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
        const formData = new FormData()
        formData.append('file', uploadReportFile)
        formData.append('projectId', projectId)
        formData.append('category', 'Reports')
        formData.append('uploadedBy', 'Admin Team')

        const res = await fetch('/api/storage/google/drive', {
          method: 'POST',
          body: formData
        })
        const data = await res.json()
        if (!res.ok || data.error) throw new Error(data.error || 'Google Drive upload failed')

        finalFilePath = data.file?.webViewLink || data.file?.webContentLink || data.url
      } else {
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
        description: reportTitle
      })
      setUploadReportFile(null)
      setReportTitle('')

      fetchProjectWorkspaceData(projectId)
      await logWorkspaceActivity(projectId, 'Report Published', `Published report: ${reportTitle} (${reportType}) to ${reportDestination === 'google-drive' ? 'Google Drive' : 'Netgain Storage'}`)

      if (reportVisibility === 'Published to Client') {
        await notifyClient(projectId, 'New Performance Report Uploaded', `A new ${reportType} report has been published to your workspace: ${reportTitle}`)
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
      const res = await fetch(`/api/storage/google/drive?action=list&projectId=${projectId}`)
      if (res.ok) {
        const data = await res.json()
        setDriveFilesForImport((data.files || []).filter((f: any) => !f.isFolder))
      }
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

  const handleAddLink = async (projectId: string, clientName: string) => {
    if (!linkTitle.trim() || !linkUrl.trim()) return
    try {
      await supabase.from('project_links').insert({
        project_id: projectId,
        title: linkTitle,
        category: linkCategory,
        description: linkDesc,
        url: linkUrl,
        visibility: linkVisibility
      })

      toast({ title: 'Resource Link Published' })
      setLinkTitle('')
      setLinkUrl('')
      setLinkDesc('')

      fetchProjectWorkspaceData(projectId)
      await logWorkspaceActivity(projectId, 'Link Added', `Added resource link: ${linkTitle} (${linkCategory}) - Visibility: ${linkVisibility}`)

      if (linkVisibility === 'Published to Client') {
        await notifyClient(projectId, 'New Resource Link Added', `A new link has been shared with you: ${linkTitle}`)
      }
    } catch (e: any) {
      toast({ title: 'Error adding link', description: e.message, variant: 'destructive' })
    }
  }

  const handleUpdateFileVisibility = async (projectId: string, fileId: string, fileName: string, visibility: string) => {
    try {
      requireSavedRow(await supabase.from('project_files').update({ visibility }).eq('id', fileId).eq('project_id', projectId).select('id').maybeSingle())
      toast({ title: 'File visibility updated' })
      fetchProjectWorkspaceData(projectId)
      await logWorkspaceActivity(projectId, 'File Visibility Updated', `Set visibility of ${fileName} to ${visibility}`)
    } catch (e: any) {
      toast({ title: 'Error', description: e.message, variant: 'destructive' })
    }
  }

  const handleUpdateReportVisibility = async (projectId: string, reportId: string, reportTitle: string, visibility: string) => {
    try {
      await supabase.from('project_reports').update({ visibility }).eq('id', reportId)
      toast({ title: 'Report visibility updated' })
      fetchProjectWorkspaceData(projectId)
      await logWorkspaceActivity(projectId, 'Report Visibility Updated', `Set visibility of report "${reportTitle}" to ${visibility}`)
    } catch (e: any) {
      toast({ title: 'Error', description: e.message, variant: 'destructive' })
    }
  }

  const handleUpdateLinkVisibility = async (projectId: string, linkId: string, linkTitle: string, visibility: string) => {
    try {
      await supabase.from('project_links').update({ visibility }).eq('id', linkId)
      toast({ title: 'Link visibility updated' })
      fetchProjectWorkspaceData(projectId)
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
  const [newStrategyClientId, setNewStrategyClientId] = useState<string | null>(null)

  useEffect(() => {
    let active = true
    const cached = getCachedData<Project[]>('projects')
    async function loadProjects() {
      if (!cached && active) setLoading(true)
      if (isSupabaseConfigured()) {
        try {
          const { data, error } = await supabase.from('projects').select('*').order('created_at', { ascending: false })
          if (!error && data) {
            const mapped = data.map((p: any) => {
              let extra: any = { type: 'Web Development', budget: 0, spent: 0, timeline: '', progress: 0, milestones: [] as string[], startDate: p.created, pm: 'Devon S.', prompt: '', approvalStatus: 'draft', businessDetails: undefined }
              if (p.stack) { try { extra = { ...extra, ...JSON.parse(p.stack) } } catch { extra.pm = p.stack } }
              const budgetInfo = hydrateProjectBudgetFields(extra, Number(extra.budget) || 0, Number(extra.spent) || 0)
              return { id: p.id, title: p.title, client: p.client, type: extra.type, budget: budgetInfo.budget, spent: budgetInfo.spent, budgetMode: budgetInfo.budgetMode, monthlyBudgets: budgetInfo.monthlyBudgets, timeline: extra.timeline, status: p.status, progress: Number(extra.progress) || 0, milestones: Array.isArray(extra.milestones) ? extra.milestones : [], startDate: extra.startDate || p.created, pm: extra.pm, history: Array.isArray(p.history) ? p.history : [], prompt: extra.prompt || '', approvalStatus: extra.approvalStatus || 'draft', businessDetails: extra.businessDetails || undefined }
            })
            setProjects(mapped); setCachedData('projects', mapped)
          }

          // Fetch custom campaign categories
          const { data: settings } = await supabase.from('company_settings').select('docs').limit(1).maybeSingle()
          if (settings?.docs?.campaignCategories) {
            setCategories(settings.docs.campaignCategories)
          }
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
        const mapped = data.map((p: any) => {
          let extra: any = { type: 'Web Development', budget: 0, spent: 0, timeline: '', progress: 0, milestones: [] as string[], startDate: p.created, pm: 'Devon S.', prompt: '', approvalStatus: 'draft', businessDetails: undefined }
          if (p.stack) { try { extra = { ...extra, ...JSON.parse(p.stack) } } catch { extra.pm = p.stack } }
          const budgetInfo = hydrateProjectBudgetFields(extra, Number(extra.budget) || 0, Number(extra.spent) || 0)
          return { id: p.id, title: p.title, client: p.client, type: extra.type, budget: budgetInfo.budget, spent: budgetInfo.spent, budgetMode: budgetInfo.budgetMode, monthlyBudgets: budgetInfo.monthlyBudgets, timeline: extra.timeline, status: p.status, progress: Number(extra.progress) || 0, milestones: Array.isArray(extra.milestones) ? extra.milestones : [], startDate: extra.startDate || p.created, pm: extra.pm, history: Array.isArray(p.history) ? p.history : [], prompt: extra.prompt || '', approvalStatus: extra.approvalStatus || 'draft', businessDetails: extra.businessDetails || undefined }
        })
        setProjects(mapped)
        setCachedData('projects', mapped)
      }
    }

    const channel = supabase
      .channel('admin-projects-realtime')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'projects' }, () => reloadProjects())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'project_requirements' }, () => {
        if (detailProject) fetchProjectWorkspaceData(detailProject.id)
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'project_files' }, () => {
        if (detailProject) fetchProjectWorkspaceData(detailProject.id)
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'project_activity_timeline' }, () => {
        if (detailProject) fetchProjectWorkspaceData(detailProject.id)
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'project_requirement_submissions' }, () => {
        if (detailProject) fetchProjectWorkspaceData(detailProject.id)
      })
      .subscribe((status) => {
        setRealtimeConnected(status === 'SUBSCRIBED')
      })

    return () => {
      supabase.removeChannel(channel)
    }
  }, [detailProject])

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

  const campaignStrategies = projects.filter(p => Boolean(p.prompt || p.businessDetails))
  const filtered = campaignStrategies.filter(p => p.title.toLowerCase().includes(search.toLowerCase()) || p.client.toLowerCase().includes(search.toLowerCase()))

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
        const monthlyAmt = Number(form.monthlyBudget) || 0
        const seedEntries = monthlyAmt > 0
          ? [{ month: getCurrentMonthKey(), budget: monthlyAmt, spent: 0, notes: 'Initial strategy monthly budget' }]
          : []
        const extraJson = JSON.stringify({
          type: form.businessCategory, budget: monthlyAmt, spent: 0,
          budgetMode: 'recurring_monthly', monthlyBudgets: seedEntries,
          timeline: form.timeline, progress: 0, milestones: ['Research ⏳', 'Strategy ⏳', 'Execution ⏳'],
          startDate: targetCreated, pm: 'Strategy Team', prompt, approvalStatus: 'draft', businessDetails: form
        })
        const { error } = await supabase.from('projects').insert([{
          id: targetId, doc_id: docId, title: form.businessName, client: form.businessName,
          ...(newStrategyClientId ? { client_id: newStrategyClientId } : {}),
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

      const stackJson = JSON.stringify({
        type: quickType,
        budget: Number(quickBudget) || 0,
        spent: 0,
        timeline: quickTimeline,
        progress: 0,
        milestones: taskList,
        pm: quickPm || 'Netgain Team',
        startDate: now,
        approvalStatus: 'draft'
      })

      const targetId = String(Date.now())

      const { data, error } = await supabase.from('projects').insert({
        id: targetId,
        doc_id: docId,
        title: quickTitle.trim(),
        client: quickClient.trim(),
        status: quickStatus,
        stack: stackJson,
        created: now,
        history: [{ date: now, action: 'Project created', canDownload: false }]
      }).select().single()

      if (error) throw error

      toast({ title: '✅ Project Created!', description: `${quickTitle} — ${docId}` })
      setShowQuickCreate(false)
      setQuickTitle(''); setQuickClient(''); setQuickBudget(''); setQuickTimeline(''); setQuickPm(''); setQuickTasks('')
      setQuickType('Web Development'); setQuickStatus('planned')
      invalidateCache('dashboard')
    } catch (e: any) {
      toast({ title: 'Error creating project', description: e.message, variant: 'destructive' })
    } finally {
      setSavingQuick(false)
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
    setActiveTab('overview')

    // Initialize workspace editing states
    setEditedPm(p.pm || '')
    setEditedBudget(p.budget || 0)
    setEditedSpent(p.spent || 0)
    setEditedTimeline(p.timeline || '')
    setEditedProgress(p.progress || 0)
    setEditedStatus(p.status || 'planned')

    fetchProjectWorkspaceData(p.id)
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Campaign Strategy Engine"
        description="Create complete marketing strategies with AI-powered prompt generation."
        breadcrumbs={[
          { label: 'AI Studio' },
          { label: 'Campaign Strategy' }
        ]}
        primaryAction={{
          label: 'New Strategy',
          onClick: () => { setForm(emptyForm); setNewStrategyClientId(null); setGeneratedPrompt(''); setCurrentStep(1); setShowCreate(true) },
          icon: Plus,
          variant: 'gold'
        }}
        secondaryActions={
          <Button variant="outline" size="sm" onClick={() => setShowManageCategories(true)} className="h-9 gap-1.5">
            Manage Categories
          </Button>
        }
      />

      {/* Stats */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <KPICard title="Total Strategies" value={campaignStrategies.length} trend="neutral" />
        <KPICard title="Active" value={campaignStrategies.filter(p => p.status === 'active').length} trend="up" />
        <KPICard title="Total Budget" value={formatCurrency(campaignStrategies.reduce((s, p) => s + p.budget, 0))} trend="neutral" />
        <KPICard title="Planned" value={campaignStrategies.filter(p => p.status === 'planned').length} trend="neutral" />
      </div>

      {/* Search */}
      <div className="relative"><Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" /><Input className="pl-9" placeholder="Search strategies..." value={search} onChange={e => setSearch(e.target.value)} /></div>

      {/* Project Cards */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {filtered.map(p => (
          <Card key={p.id} className="ai-card ai-card-glow relative hover:shadow-md transition-all">
            <Button type="button" variant="ghost" aria-label={`Open campaign strategy ${p.title}`} onClick={() => openDetail(p)} className="absolute inset-0 z-10 h-full w-full rounded-xl p-0 opacity-0 focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-ring">
              <span className="sr-only">Open campaign strategy {p.title}</span>
            </Button>
            <CardContent className="p-5">
              <div className="flex items-start justify-between gap-3 mb-3">
                <div>
                  <h3 className="font-semibold text-sm">{p.title}</h3>
                  <p className="text-xs text-muted-foreground mt-0.5">{p.client} · {p.type}</p>
                </div>
                <div className="flex items-center gap-2">
                  <ApprovalBadge status={p.approvalStatus || 'draft'} />
                  <span className={`text-[10px] font-semibold px-2 py-0.5 rounded-full ${statusColors[p.status]}`}>{p.status}</span>
                </div>
              </div>
              <div className="space-y-1 mb-3">
                <div className="flex justify-between text-xs"><span className="text-muted-foreground">Progress</span><span className="font-semibold">{p.progress}%</span></div>
                <Progress value={p.progress} className="h-1.5" />
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2 text-xs mb-3">
                <div className="flex items-center gap-1 text-muted-foreground"><DollarSign className="h-3 w-3 text-gold" /><span className="font-semibold text-foreground">{formatCurrency(p.budget)}</span></div>
                <div className="flex items-center gap-1 text-muted-foreground"><Calendar className="h-3 w-3" />{p.timeline || 'Not set'}</div>
              </div>
              <div className="relative z-20 flex gap-2 justify-end border-t border-border pt-3">
                <Button variant="ghost" size="icon" aria-label="View Details" className="h-7 w-7 text-muted-foreground hover:text-foreground" onClick={() => openDetail(p)} title="View Details"><Eye className="h-3.5 w-3.5" /></Button>
                <Button variant="ghost" size="icon" aria-label="Edit" className="h-7 w-7 text-muted-foreground hover:text-foreground" onClick={() => { setForm(p.businessDetails || emptyForm); setEditId(p.id) }} title="Edit"><Edit className="h-3.5 w-3.5" /></Button>
                <Button variant="ghost" size="icon" aria-label="Delete" className="h-7 w-7 text-red-400 hover:text-red-400" onClick={() => setDeleteId(p.id)} title="Delete"><Trash2 className="h-3.5 w-3.5" /></Button>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      {/* ── CREATE DIALOG ──────────────────────────────────────────────── */}
      {/* ── CREATE CAMPAIGN DIALOG ── */}
      <Dialog open={showCreate} onOpenChange={setShowCreate}>
        <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>New Campaign Strategy</DialogTitle>
            <div className="mt-3"><WorkflowSteps steps={WORKFLOW_STEPS} currentStep={currentStep} /></div>
          </DialogHeader>

          <Tabs defaultValue="details" className="mt-2">
            <TabsList className="w-full">
              <TabsTrigger value="details" className="flex-1">Business Details</TabsTrigger>
              <TabsTrigger value="prompt" className="flex-1">AI Prompt</TabsTrigger>
            </TabsList>

            <TabsContent value="details" className="mt-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="col-span-1 sm:col-span-2 space-y-1">
                  <Label>Business Name *</Label>
                  <ClientAutocomplete 
                    placeholder="e.g. FashionHub India" 
                    value={form.businessName} 
                    onChange={v => { setNewStrategyClientId(null); setForm({...form, businessName: v}) }}
                    onSelect={client => { setNewStrategyClientId(String(client.id)); setForm({
                      ...form, 
                      businessName: client.business || client.name, 
                      website: client.website || form.website, 
                      phone: client.phone || form.phone, 
                      email: client.email || form.email, 
                      location: client.address || form.location
                    }) }}
                  />
                </div>
                <div className="space-y-1"><Label>Business Category</Label><Select value={form.businessCategory} onValueChange={v => setForm({...form, businessCategory: v})}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>{categories.map(t => <SelectItem key={t} value={t}>{t}</SelectItem>)}</SelectContent></Select></div>
                <div className="space-y-1"><Label>Website</Label><Input placeholder="https://example.com" value={form.website} onChange={e => setForm({...form, website: e.target.value})} /></div>
                <div className="space-y-1"><Label>Phone</Label><Input placeholder="+91 ..." value={form.phone} onChange={e => setForm({...form, phone: e.target.value})} /></div>
                <div className="space-y-1"><Label>Email</Label><Input placeholder="contact@business.com" value={form.email} onChange={e => setForm({...form, email: e.target.value})} /></div>
                <div className="col-span-1 sm:col-span-2 space-y-1"><Label>Location</Label><Input placeholder="City, State" value={form.location} onChange={e => setForm({...form, location: e.target.value})} /></div>
                <div className="col-span-1 sm:col-span-2 space-y-1"><Label>Business Description</Label><Textarea className="h-20 resize-none" placeholder="What does the business do? What's the value proposition?" value={form.businessDescription} onChange={e => setForm({...form, businessDescription: e.target.value})} /></div>
                <div className="space-y-1"><Label>Products</Label><Textarea className="h-16 resize-none" placeholder="Key products..." value={form.products} onChange={e => setForm({...form, products: e.target.value})} /></div>
                <div className="space-y-1"><Label>Services</Label><Textarea className="h-16 resize-none" placeholder="Key services..." value={form.services} onChange={e => setForm({...form, services: e.target.value})} /></div>
                <div className="col-span-1 sm:col-span-2 space-y-1"><Label>Current Offers / Promotions</Label><Input placeholder="Any active offers..." value={form.offers} onChange={e => setForm({...form, offers: e.target.value})} /></div>
                <div className="col-span-1 sm:col-span-2 space-y-1"><Label>Competitors</Label><Textarea className="h-16 resize-none" placeholder="List key competitors..." value={form.competitors} onChange={e => setForm({...form, competitors: e.target.value})} /></div>
                <div className="col-span-1 sm:col-span-2 space-y-1"><Label>Current Marketing Activities</Label><Textarea className="h-16 resize-none" placeholder="What marketing is currently being done?" value={form.currentMarketing} onChange={e => setForm({...form, currentMarketing: e.target.value})} /></div>
                <div className="space-y-1"><Label>Monthly Budget (₹)</Label><Input type="number" value={form.monthlyBudget} onChange={e => setForm({...form, monthlyBudget: e.target.value})} /></div>
                <div className="space-y-1"><Label>Platform Budget Allocation</Label><Input placeholder="e.g. Meta: 50%, Google: 30%, SEO: 20%" value={form.platformBudget} onChange={e => setForm({...form, platformBudget: e.target.value})} /></div>
                <div className="col-span-1 sm:col-span-2 space-y-1"><Label>Target Audience</Label><Textarea className="h-16 resize-none" placeholder="Demographics, interests, behaviors..." value={form.targetAudience} onChange={e => setForm({...form, targetAudience: e.target.value})} /></div>
                <div className="col-span-1 sm:col-span-2 space-y-1"><Label>Business Goals</Label><Textarea className="h-16 resize-none" placeholder="What are the key business goals?" value={form.businessGoals} onChange={e => setForm({...form, businessGoals: e.target.value})} /></div>
                <div className="space-y-1"><Label>Timeline</Label><Input placeholder="e.g. 3 months, 6 months" value={form.timeline} onChange={e => setForm({...form, timeline: e.target.value})} /></div>
                <div className="space-y-1"><Label>Additional Notes</Label><Textarea className="h-12 resize-none" placeholder="Anything else..." value={form.notes} onChange={e => setForm({...form, notes: e.target.value})} /></div>
              </div>

              <div className="flex items-center gap-3 mt-6 pt-4 border-t border-border">
                <Button variant="gold" className="gap-1.5" onClick={handleGeneratePrompt} disabled={!form.businessName}>
                  <Sparkles className="h-4 w-4" />Generate Prompt
                </Button>
                <Button variant="outline" size="sm" className="gap-1.5" asChild>
                  <a href="/ai-hub/skills" target="_blank"><Download className="h-3.5 w-3.5" />Download Skill</a>
                </Button>
              </div>
            </TabsContent>

            <TabsContent value="prompt" className="mt-4">
              <PromptViewer
                prompt={generatedPrompt}
                title="Campaign Strategy Prompt"
                downloadFilename={`Campaign_Prompt_${form.businessName.replace(/\s+/g, '_')}.txt`}
              />
              {generatedPrompt && (
                <div className="mt-4 flex items-center gap-3">
                  <Button variant="outline" size="sm" className="gap-1.5" asChild>
                    <a href="/ai-hub/skills" target="_blank"><Download className="h-3.5 w-3.5" />Download Marketing Strategy.skill</a>
                  </Button>
                  <Button variant="outline" size="sm" className="gap-1.5" asChild>
                    <a href="https://claude.ai" target="_blank" rel="noopener"><ExternalLink className="h-3.5 w-3.5" />Open Claude</a>
                  </Button>
                </div>
              )}
            </TabsContent>
          </Tabs>

          <DialogFooter>
            <Button variant="outline" onClick={() => setShowCreate(false)}>Cancel</Button>
            <Button variant="gold" onClick={handleCreateProject} disabled={generating || !form.businessName}>
              {generating ? <><Loader2 className="h-4 w-4 animate-spin mr-1.5" />Creating...</> : 'Save Strategy'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ── DETAIL DIALOG ──────────────────────────────────────────────── */}
      <Dialog open={!!detailProject} onOpenChange={open => { if (!open) { setDetailProject(null); setGeneratedPrompt('') } }}>
        <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <TrendingUp className="h-5 w-5 text-primary dark:text-orchid" />
              {detailProject?.title}
            </DialogTitle>
            <div className="flex items-center gap-2 mt-1">
              <ApprovalBadge status={detailProject?.approvalStatus || 'draft'} />
              <span className={`text-[10px] font-semibold px-2 py-0.5 rounded-full ${statusColors[detailProject?.status || 'planned']}`}>{detailProject?.status}</span>
            </div>
          </DialogHeader>

          <Tabs value={activeTab} onValueChange={setActiveTab}>
            <TabsList className="w-full flex flex-wrap gap-1 bg-muted/60 border border-border p-1 rounded-xl">
              <TabsTrigger value="overview" className="text-xs px-3 py-1.5 rounded-lg text-muted-foreground data-[state=active]:bg-primary data-[state=active]:text-primary-foreground">Business Info</TabsTrigger>
              <TabsTrigger value="prompt" className="text-xs px-3 py-1.5 rounded-lg text-muted-foreground data-[state=active]:bg-primary data-[state=active]:text-primary-foreground">AI Prompt Builder</TabsTrigger>
              <TabsTrigger value="versions" className="text-xs px-3 py-1.5 rounded-lg text-muted-foreground data-[state=active]:bg-primary data-[state=active]:text-primary-foreground">Campaign History</TabsTrigger>
            </TabsList>

            {/* ── OVERVIEW TAB ── */}
            <TabsContent value="overview" className="mt-4 space-y-4">
              {detailProject && (
                <>
                  <div className="grid grid-cols-1 md:grid-cols-2 sm:grid-cols-4 gap-3">
                    <Card className="bg-card border-border"><CardContent className="p-3"><p className="text-[10px] text-muted-foreground uppercase">Budget</p><p className="text-sm font-bold text-primary dark:text-orchid tabular-nums-lining">{formatCurrency(detailProject.budget || 0)}</p></CardContent></Card>
                    <Card className="bg-card border-border"><CardContent className="p-3"><p className="text-[10px] text-muted-foreground uppercase">Spent</p><p className="text-sm font-bold text-foreground tabular-nums-lining">{formatCurrency(detailProject.spent || 0)}</p></CardContent></Card>
                    <Card className="bg-card border-border"><CardContent className="p-3"><p className="text-[10px] text-muted-foreground uppercase">Progress</p><p className="text-sm font-bold text-emerald-700 dark:text-emerald-400 tabular-nums-lining">{detailProject.progress}%</p></CardContent></Card>
                    <Card className="bg-card border-border"><CardContent className="p-3"><p className="text-[10px] text-muted-foreground uppercase">PM Assignee</p><p className="text-sm font-bold text-foreground">{detailProject.pm || 'N/A'}</p></CardContent></Card>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {/* Left Column: Placeholder for Overview or Additional Details */}
                    <div className="space-y-4">
                      {/* You can add any extra overview details here if needed */}
                    </div>

                    {/* Right Column: Quick Stats Editor */}
                    <div className="space-y-4 bg-card border border-border rounded-xl p-4 md:col-span-2 max-w-2xl">
                      <div className="flex justify-between items-center border-b border-border pb-2">
                        <h4 className="text-xs font-bold uppercase tracking-wider text-gold">Edit Details</h4>
                        <Button variant="ghost" size="sm" onClick={() => setEditingOverview(!editingOverview)} className="text-gold h-6 text-[10px]">
                          {editingOverview ? 'Cancel' : 'Edit'}
                        </Button>
                      </div>

                      {editingOverview ? (
                        <div className="space-y-3 text-xs">
                          <div className="space-y-1">
                            <Label className="text-[10px]">Status</Label>
                            <Select value={editedStatus} onValueChange={setEditedStatus}>
                              <SelectTrigger className="h-7 text-xs"><SelectValue /></SelectTrigger>
                              <SelectContent>
                                <SelectItem value="active" className="text-xs">Active</SelectItem>
                                <SelectItem value="planned" className="text-xs">Planned</SelectItem>
                                <SelectItem value="completed" className="text-xs">Completed</SelectItem>
                                <SelectItem value="paused" className="text-xs">Paused</SelectItem>
                              </SelectContent>
                            </Select>
                          </div>
                          <div className="space-y-1">
                            <Label className="text-[10px]">Budget (₹)</Label>
                            <Input type="number" value={editedBudget || ''} placeholder="0" onChange={e => setEditedBudget(Number(e.target.value))} className="h-7 text-xs bg-muted/30" />
                          </div>
                          <div className="space-y-1">
                            <Label className="text-[10px]">Spent (₹)</Label>
                            <Input type="number" value={editedSpent || ''} placeholder="0" onChange={e => setEditedSpent(Number(e.target.value))} className="h-7 text-xs bg-muted/30" />
                          </div>
                          <div className="space-y-1">
                            <Label className="text-[10px]">Timeline (e.g. 8 Weeks)</Label>
                            <Input value={editedTimeline} onChange={e => setEditedTimeline(e.target.value)} className="h-7 text-xs bg-muted/30" />
                          </div>
                          <div className="space-y-1">
                            <Label className="text-[10px]">Project Manager</Label>
                            <Input value={editedPm} onChange={e => setEditedPm(e.target.value)} className="h-7 text-xs bg-muted/30" />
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
                              const updated = { 
                                ...detailProject, 
                                pm: editedPm, 
                                budget: editedBudget, 
                                spent: editedSpent, 
                                timeline: editedTimeline, 
                                progress: editedProgress,
                                status: editedStatus
                              }
                              saveProjectDetails(updated)
                              setEditingOverview(false)
                            }}
                          >
                            Save Workspace Changes
                          </Button>
                        </div>
                      ) : (
                        <div className="space-y-2.5 text-xs font-sans">
                          <div className="flex justify-between border-b border-border pb-1"><span className="text-muted-foreground">Status</span><span className="capitalize text-emerald-400 font-semibold">{detailProject.status}</span></div>
                          <div className="flex justify-between border-b border-border pb-1"><span className="text-muted-foreground">Timeline</span><span className="font-semibold">{detailProject.timeline || 'Not set'}</span></div>
                          <div className="flex justify-between border-b border-border pb-1"><span className="text-muted-foreground">Type</span><span className="font-semibold text-muted-foreground">{detailProject.type}</span></div>
                          <div className="flex justify-between border-b border-border pb-1"><span className="text-muted-foreground">Date Created</span><span className="font-semibold text-muted-foreground">{formatDate(detailProject.startDate)}</span></div>
                        </div>
                      )}
                    </div>
                  </div>

                  <WorkflowSteps steps={WORKFLOW_STEPS} currentStep={detailProject?.prompt ? 3 : 1} />
                </>
              )}
            </TabsContent>
            <TabsContent value="workspace-requirements" className="mt-4 space-y-4">
              <div className="rounded-xl border border-border bg-card p-4">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <h4 className="text-xs font-bold uppercase tracking-wider text-gold">Workspace Requirements</h4>
                    <p className="mt-1 text-xs text-muted-foreground">Manage the brief items, files, and approvals that need follow-up.</p>
                  </div>
                  <Badge variant="secondary" className="bg-muted text-muted-foreground border border-border">
                    {workspaceRequirements.length} items
                  </Badge>
                </div>
                <div className="mt-4 rounded-lg border border-dashed border-border bg-muted/30 px-4 py-8 text-center text-xs text-muted-foreground">
                  {workspaceRequirements.length === 0
                    ? 'No requirement requests published yet.'
                    : 'Requirements are loaded, but the detailed table is not currently rendered.'}
                </div>
              </div>
            </TabsContent>

            {/* ── FILES & DOCUMENTS TAB ── */}
            <TabsContent value="workspace-files" className="mt-4 space-y-4">
              {detailProject && (
                <div className="space-y-4">
                  {/* File Uploader Card */}
                  <Card className="bg-card border-border p-4 space-y-3">
                    <h4 className="text-xs font-bold text-gold uppercase">Upload Project Document / Resource File</h4>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                      <div className="space-y-1">
                        <Label>Select File *</Label>
                        <Input 
                          type="file" 
                          onChange={e => setUploadFile(e.target.files ? e.target.files[0] : null)} 
                          className="h-8 bg-transparent border-input file:bg-primary file:text-primary-foreground file:border-none file:rounded file:px-3 file:py-1 file:text-xs file:font-semibold"
                        />
                      </div>
                      <div className="space-y-1">
                        <Label>Category</Label>
                        <Select value={fileCategory} onValueChange={setFileCategory}>
                          <SelectTrigger className="h-8"><SelectValue /></SelectTrigger>
                          <SelectContent>
                            {['Proposal', 'Quotation', 'Scope of Work', 'Agreement', 'Invoice', 'Reports', 'Design Files', 'Development Files', 'Source Code', 'Testing Reports', 'Training Documents', 'Manuals', 'Other Documents'].map(cat => (
                              <SelectItem key={cat} value={cat}>{cat}</SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                      <div className="space-y-1">
                        <Label>Version</Label>
                        <Input type="number" value={fileVersion} onChange={e => setFileVersion(e.target.value)} className="h-8" />
                      </div>
                      <div className="space-y-1 sm:col-span-2">
                        <Label>Visibility</Label>
                        <Select value={fileVisibility} onValueChange={setFileVisibility}>
                          <SelectTrigger className="h-8"><SelectValue /></SelectTrigger>
                          <SelectContent>
                            <SelectItem value="Internal Only">Internal Only</SelectItem>
                            <SelectItem value="Published to Client">Published to Client</SelectItem>
                            <SelectItem value="Hidden">Hidden</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                      <div className="flex items-end">
                        <Button 
                          variant="gold" 
                          className="w-full h-8 text-xs font-bold" 
                          onClick={() => handleUploadFile(detailProject.id, detailProject.client)}
                          disabled={uploadingFileState || !uploadFile}
                        >
                          {uploadingFileState ? 'Uploading...' : 'Upload & Register File'}
                        </Button>
                      </div>
                    </div>
                  </Card>

                  {/* Registered Files List */}
                  <div className="border border-border rounded-xl overflow-hidden bg-card">
                    <Table className="text-xs min-w-[700px]">
                      <TableHeader>
                        <TableRow className="border-b border-border text-muted-foreground uppercase tracking-wider text-[10px] bg-muted/30 hover:bg-muted/30">
                          <TableHead className="text-left py-2 px-3 font-semibold h-auto text-[10px]">File Name</TableHead>
                          <TableHead className="text-left py-2 px-3 font-semibold h-auto text-[10px]">Category</TableHead>
                          <TableHead className="text-left py-2 px-3 font-semibold h-auto text-[10px]">Version</TableHead>
                          <TableHead className="text-left py-2 px-3 font-semibold h-auto text-[10px]">Upload Date</TableHead>
                          <TableHead className="text-left py-2 px-3 font-semibold h-auto text-[10px]">Visibility</TableHead>
                          <TableHead className="text-right py-2 px-3 font-semibold h-auto text-[10px]">Actions</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {workspaceFiles.map((file: any) => (
                          <TableRow key={file.id} className="border-b border-border hover:bg-muted/30">
                            <TableCell className="py-2 px-3 font-semibold text-foreground truncate max-w-[180px]" title={file.name}>{file.name}</TableCell>
                            <TableCell className="py-2 px-3 text-muted-foreground">{file.category}</TableCell>
                            <TableCell className="py-2 px-3 text-muted-foreground">V{file.version}</TableCell>
                            <TableCell className="py-2 px-3 text-muted-foreground">{formatDate(file.uploaded_at)}</TableCell>
                            <TableCell className="py-2 px-3">
                              <Select value={file.visibility} onValueChange={v => handleUpdateFileVisibility(detailProject.id, file.id, file.name, v)}>
                                <SelectTrigger className="h-6 w-28 text-[10px] bg-background border-input"><SelectValue /></SelectTrigger>
                                <SelectContent>
                                  <SelectItem value="Internal Only" className="text-[10px]">Internal Only</SelectItem>
                                  <SelectItem value="Published to Client" className="text-[10px]">Published to Client</SelectItem>
                                  <SelectItem value="Hidden" className="text-[10px]">Hidden</SelectItem>
                                </SelectContent>
                              </Select>
                            </TableCell>
                            <TableCell className="py-2 px-3 text-right">
                              <a href={file.file_path} target="_blank" rel="noopener noreferrer" download>
                                <Button variant="ghost" size="icon" aria-label="Download" className="h-7 w-7 text-gold hover:bg-gold/15"><Download className="h-3.5 w-3.5" /></Button>
                              </a>
                            </TableCell>
                          </TableRow>
                        ))}
                        {workspaceFiles.length === 0 && (
                          <TableRow><TableCell colSpan={6} className="text-center py-8 text-muted-foreground italic">No workspace files uploaded yet.</TableCell></TableRow>
                        )}
                      </TableBody>
                    </Table>
                  </div>
                </div>
              )}
            </TabsContent>

            {/* ── REPORTS TAB ── */}
            <TabsContent value="workspace-reports" className="mt-4 space-y-4">
              {detailProject && (
                <div className="space-y-4">
                  {/* Upload Reports form */}
                  <Card className="bg-card border-border p-4 space-y-3">
                    <div className="flex items-center justify-between">
                      <h4 className="text-xs font-bold text-gold uppercase">Upload Analytics / Performance Report</h4>
                      <Button
                        variant="outline"
                        size="sm"
                        className="h-7 text-[11px] border-gold/30 text-gold hover:bg-gold/10 gap-1.5"
                        onClick={() => setImportDriveOpen(true)}
                      >
                        <ExternalLink className="h-3 w-3" /> Import from Google Drive
                      </Button>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 text-xs">
                      <div className="space-y-1">
                        <Label>Report Title *</Label>
                        <Input placeholder="e.g. SEO Report - June 2026" value={reportTitle} onChange={e => setReportTitle(e.target.value)} />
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
                        <TableRow className="border-b border-border text-muted-foreground uppercase tracking-wider text-[10px] bg-muted/30 hover:bg-muted/30">
                          <TableHead className="text-left py-2 px-3 font-semibold h-auto text-[10px]">Report Title</TableHead>
                          <TableHead className="text-left py-2 px-3 font-semibold h-auto text-[10px]">Type</TableHead>
                          <TableHead className="text-left py-2 px-3 font-semibold h-auto text-[10px]">Version</TableHead>
                          <TableHead className="text-left py-2 px-3 font-semibold h-auto text-[10px]">Date Uploaded</TableHead>
                          <TableHead className="text-left py-2 px-3 font-semibold h-auto text-[10px]">Visibility</TableHead>
                          <TableHead className="text-right py-2 px-3 font-semibold h-auto text-[10px]">Actions</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {workspaceReports.map((rep: any) => {
                          const isDrive = rep.file_path?.includes('drive.google.com') || rep.file_path?.includes('googleapis.com')
                          return (
                            <TableRow key={rep.id} className="border-b border-border hover:bg-muted/30">
                              <TableCell className="py-2 px-3 font-semibold text-foreground truncate max-w-[220px]" title={rep.title}>
                                <div className="flex items-center gap-1.5">
                                  <span className="truncate">{rep.title}</span>
                                  {isDrive && (
                                    <Badge className="bg-emerald-500/10 text-emerald-400 border-emerald-500/20 text-[9px] px-1 py-0 shrink-0 font-medium">Drive</Badge>
                                  )}
                                </div>
                              </TableCell>
                              <TableCell className="py-2 px-3 text-muted-foreground">{rep.report_type}</TableCell>
                              <TableCell className="py-2 px-3 text-muted-foreground">V{rep.version}</TableCell>
                              <TableCell className="py-2 px-3 text-muted-foreground">{formatDate(rep.uploaded_at)}</TableCell>
                              <TableCell className="py-2 px-3">
                                <Select value={rep.visibility} onValueChange={v => handleUpdateReportVisibility(detailProject.id, rep.id, rep.title, v)}>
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
                                  {isDrive && (
                                    <a href={rep.file_path} target="_blank" rel="noopener noreferrer" title="Open in Google Drive">
                                      <Button variant="ghost" size="icon" aria-label="Open in Google Drive" className="h-7 w-7 text-emerald-400 hover:bg-emerald-500/15"><ExternalLink className="h-3.5 w-3.5" /></Button>
                                    </a>
                                  )}
                                  <a href={rep.file_path} target="_blank" rel="noopener noreferrer" download title="Download file">
                                    <Button variant="ghost" size="icon" aria-label="Download" className="h-7 w-7 text-gold hover:bg-gold/15"><Download className="h-3.5 w-3.5" /></Button>
                                  </a>
                                </div>
                              </TableCell>
                            </TableRow>
                          )
                        })}
                        {workspaceReports.length === 0 && (
                          <TableRow><TableCell colSpan={6} className="text-center py-8 text-muted-foreground italic">No reports generated yet.</TableCell></TableRow>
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
                        <Input placeholder="e.g. Figma UI Designs" value={linkTitle} onChange={e => setLinkTitle(e.target.value)} />
                      </div>
                      <div className="space-y-1">
                        <Label>Category</Label>
                        <Select value={linkCategory} onValueChange={setLinkCategory}>
                          <SelectTrigger className="h-8"><SelectValue /></SelectTrigger>
                          <SelectContent>
                            {['Live Website', 'Staging Website', 'Figma', 'Canva', 'Google Drive', 'GitHub Repository', 'Hosting', 'Analytics', 'Search Console', 'Google Ads', 'Meta Ads', 'Meeting Recordings', 'Training Videos', 'Other'].map(t => (
                              <SelectItem key={t} value={t}>{t}</SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                      <div className="space-y-1">
                        <Label>URL Address *</Label>
                        <Input placeholder="https://..." value={linkUrl} onChange={e => setLinkUrl(e.target.value)} />
                      </div>
                      <div className="space-y-1 sm:col-span-2">
                        <Label>Description</Label>
                        <Input placeholder="Optional brief details about the resource link..." value={linkDesc} onChange={e => setLinkDesc(e.target.value)} />
                      </div>
                      <div className="space-y-1">
                        <Label>Visibility</Label>
                        <Select value={linkVisibility} onValueChange={setLinkVisibility}>
                          <SelectTrigger className="h-8"><SelectValue /></SelectTrigger>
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
                        <TableRow className="border-b border-border text-muted-foreground uppercase tracking-wider text-[10px] bg-muted/30 hover:bg-muted/30">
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
                              <a href={link.url} target="_blank" rel="noopener noreferrer" className="text-gold hover:underline flex items-center gap-1 font-mono text-[10px]"><Link2 className="h-3 w-3 shrink-0" /> {link.url}</a>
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
                              <a href={link.url} target="_blank" rel="noopener noreferrer">
                                <Button variant="ghost" size="icon" aria-label="External Link" className="h-7 w-7 text-muted-foreground hover:text-foreground"><ExternalLink className="h-3.5 w-3.5" /></Button>
                              </a>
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
                  <h4 className="text-xs font-bold uppercase tracking-wider text-foreground">Project Audit & Timeline Logs</h4>
                  
                  <div className="relative pl-4 border-l border-border space-y-4 max-h-[300px] overflow-y-auto">
                    {workspaceTimeline.map((item, idx) => (
                      <div key={item.id || idx} className="relative text-xs">
                        <div className="absolute -left-[20px] top-1 h-2 w-2 rounded-full bg-primary dark:bg-orchid border border-background" />
                        <div className="flex justify-between font-bold text-foreground">
                          <span className="text-xs font-semibold">{item.action}</span>
                          <span className="text-[10px] text-muted-foreground font-normal tabular-nums-lining">{new Date(item.created_at).toLocaleString('en-IN')}</span>
                        </div>
                        <p className="text-[10px] text-muted-foreground">By {item.user_name}</p>
                        {item.notes && <p className="text-[11px] text-muted-foreground mt-1 italic font-sans bg-muted/30 p-1.5 rounded border border-border">"{item.notes}"</p>}
                      </div>
                    ))}
                    {workspaceTimeline.length === 0 && (
                      <p className="text-xs text-muted-foreground italic py-4 text-center">No timeline activity logs recorded.</p>
                    )}
                  </div>
                </div>
              )}
            </TabsContent>

            {/* ── ORIGINAL AI PROMPT TAB ── */}
            <TabsContent value="prompt" className="mt-4">
              <PromptViewer
                prompt={detailProject?.prompt || generatedPrompt}
                title="Campaign Strategy Prompt"
                downloadFilename={`Campaign_Prompt_${detailProject?.title?.replace(/\s+/g, '_')}.txt`}
              />
              {!detailProject?.prompt && !generatedPrompt && detailProject?.businessDetails && (
                <Button variant="gold" className="gap-1.5 mt-4" onClick={() => {
                  const prompt = generateCampaignPrompt(detailProject.businessDetails!)
                  setGeneratedPrompt(prompt)
                }}>
                  <Sparkles className="h-4 w-4" />Generate Prompt from Details
                </Button>
              )}
            </TabsContent>

            <TabsContent value="versions" className="mt-4">
              <VersionTimeline
                versions={(detailProject?.history || []).filter(h => h.canDownload).map((h, i) => ({ 
                  version: i + 1, 
                  date: h.date, 
                  action: h.action, 
                  canDownload: true, 
                  canRestore: false,
                  downloadUrl: h.downloadUrl || h.file_path
                }))}
                onDownload={(v: any) => {
                  if (v.downloadUrl) {
                    window.open(v.downloadUrl, '_blank')
                  } else {
                    toast({ title: 'No download URL available' })
                  }
                }}
              />
            </TabsContent>
          </Tabs>
        </DialogContent>
      </Dialog>

      {/* Edit Dialog */}
      <Dialog open={!!editId} onOpenChange={open => !open && setEditId(null)}>
        <DialogContent className="max-w-2xl max-h-[85vh] overflow-y-auto">
          <DialogHeader><DialogTitle>Edit Strategy Details</DialogTitle></DialogHeader>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 py-2">
            <div className="col-span-1 sm:col-span-2 space-y-1">
              <Label>Business Name *</Label>
              <ClientAutocomplete 
                placeholder="Business Name" 
                value={form.businessName} 
                onChange={v => setForm({...form, businessName: v})} 
                onSelect={client => setForm({
                  ...form, 
                  businessName: client.business || client.name, 
                  website: client.website || form.website, 
                  phone: client.phone || form.phone, 
                  email: client.email || form.email, 
                  location: client.address || form.location
                })} 
              />
            </div>
            <div className="space-y-1"><Label>Category</Label><Select value={form.businessCategory} onValueChange={v => setForm({...form, businessCategory: v})}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>{categories.map(t => <SelectItem key={t} value={t}>{t}</SelectItem>)}</SelectContent></Select></div>
            <div className="space-y-1"><Label>Monthly Budget (₹)</Label><Input type="number" value={form.monthlyBudget} onChange={e => setForm({...form, monthlyBudget: e.target.value})} /></div>
            <div className="space-y-1"><Label>Timeline</Label><Input value={form.timeline} onChange={e => setForm({...form, timeline: e.target.value})} /></div>
            <div className="space-y-1"><Label>Website</Label><Input value={form.website} onChange={e => setForm({...form, website: e.target.value})} /></div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditId(null)}>Cancel</Button>
            <Button variant="gold" onClick={async () => {
              if (!editId) return
              const target = projects.find(p => p.id === editId)
              if (!target) return
              const newHistory = [...target.history, { date: new Date().toISOString().slice(0, 10), action: 'Strategy details updated', canDownload: true }]
              const nextMonthlyBudget = Number(form.monthlyBudget) || 0
              const existingEntries = target.monthlyBudgets || []
              const nextEntries = target.budgetMode === 'recurring_monthly' || existingEntries.length > 0
                ? (nextMonthlyBudget > 0
                    ? upsertMonthlyBudgetEntry(existingEntries, {
                        month: getCurrentMonthKey(),
                        budget: nextMonthlyBudget,
                        spent: existingEntries.find(e => e.month === getCurrentMonthKey())?.spent || 0,
                        notes: existingEntries.find(e => e.month === getCurrentMonthKey())?.notes || 'Strategy monthly budget',
                      })
                    : existingEntries)
                : existingEntries
              const nextMode: BudgetMode = (target.budgetMode === 'recurring_monthly' || nextEntries.length > 0) ? 'recurring_monthly' : 'fixed'
              const budgetSummary = getProjectBudgetSummary({ budgetMode: nextMode, monthlyBudgets: nextEntries, budget: nextMonthlyBudget, spent: target.spent })
              const updated = { ...target, title: form.businessName, client: form.businessName, type: form.businessCategory, budget: budgetSummary.totalBudget, budgetMode: budgetSummary.mode, monthlyBudgets: budgetSummary.entries, timeline: form.timeline, history: newHistory, businessDetails: form }
              if (isSupabaseConfigured()) {
                const extraJson = JSON.stringify({ type: form.businessCategory, budget: budgetSummary.totalBudget, spent: target.spent, budgetMode: budgetSummary.mode, monthlyBudgets: budgetSummary.entries, timeline: form.timeline, progress: target.progress, milestones: target.milestones, startDate: target.startDate, pm: target.pm, prompt: target.prompt, approvalStatus: target.approvalStatus, businessDetails: form })
                await supabase.from('projects').update({ title: form.businessName, client: form.businessName, stack: extraJson, history: newHistory }).eq('id', editId)
              }
              const updatedList = projects.map(p => p.id === editId ? updated : p)
              setProjects(updatedList); setCachedData('projects', updatedList); invalidateCache('dashboard')
              setEditId(null); toast({ title: 'Strategy Updated' })
            }}>Save Changes</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete */}
      <AlertDialog open={!!deleteId} onOpenChange={open => !open && setDeleteId(null)}>
        <AlertDialogContent><AlertDialogHeader><AlertDialogTitle>Delete Strategy?</AlertDialogTitle><AlertDialogDescription>This action cannot be undone.</AlertDialogDescription></AlertDialogHeader><AlertDialogFooter><AlertDialogCancel>Cancel</AlertDialogCancel><AlertDialogAction className="bg-destructive hover:bg-destructive/90 text-destructive-foreground" onClick={handleDelete}>Delete</AlertDialogAction></AlertDialogFooter></AlertDialogContent>
      </AlertDialog>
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
    </div>
  )
}
