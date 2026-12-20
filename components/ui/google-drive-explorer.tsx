'use client'

import { useState, useEffect, useMemo, useRef } from 'react'
import { UploadPicker } from './upload-picker'
import { FileUpload } from './file-upload'
import NextLink from 'next/link'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Badge } from '@/components/ui/badge'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Separator } from '@/components/ui/separator'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger, DropdownMenuSeparator } from '@/components/ui/dropdown-menu'
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from '@/components/ui/table'
import { useConfirmDialog } from '@/components/ui/confirm-dialog'
import { useToast } from '@/hooks/use-toast'
import { supabase, isSupabaseConfigured } from '@/lib/supabase'
import { FileItem, mapGoogleFileToItem, mapInternalFileToItem } from '@/lib/storage-provider'
import { 
  Folder, File, Search, Grid, List, ArrowUpDown, Trash2, Edit2, 
  Share2, Copy, Move, Download, Star, Eye, ExternalLink, 
  HardDrive, Plus, Loader2, RefreshCw, ChevronRight, Unlink, Link2, 
  ShieldAlert, Settings, Info, Cloud, Upload
} from '@/components/ui/icons'
import { formatDate } from '@/lib/utils'
import { requestProjectFiles } from '@/lib/project-file-request'

interface GoogleDriveExplorerProps {
  projectId: string
  projectTitle: string
  clientName: string
  adminSettings: any
  isClientPortal?: boolean
  clientSessionId?: string
}

export function GoogleDriveExplorer({ projectId, projectTitle, clientName, adminSettings, isClientPortal, clientSessionId }: GoogleDriveExplorerProps) {
  return <ProjectFileExplorer key={JSON.stringify([projectId, isClientPortal, clientSessionId])}
    {...{ projectId, projectTitle, clientName, adminSettings, isClientPortal, clientSessionId }} />
}

function ProjectFileExplorer({ projectId, projectTitle, clientName, adminSettings, isClientPortal, clientSessionId }: GoogleDriveExplorerProps) {
  const { toast } = useToast()
  const { confirm: confirmDialog, ConfirmDialog } = useConfirmDialog()
  const [viewMode, setViewMode] = useState<'list' | 'grid'>('list')
  const [portalState, setPortalState] = useState<'loading' | 'ready' | 'error'>('loading')
  const [driveState, setDriveState] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle')
  const [checkingDrive, setCheckingDrive] = useState(true)
  const [actioning, setActioning] = useState(false)
  
  // Storage & Navigation State
  const [workspace, setWorkspace] = useState<{
    linked: boolean
    folders?: { folderId: string; folderName: string; verified: boolean }[]
    folderId?: string
    folderName?: string
    verified?: boolean
    error?: string
    driveAccessible?: boolean
    disabled?: boolean
    googleConnected?: boolean
    googleConnectionState?: 'connected' | 'reconnect' | 'disconnected' | 'unavailable'
    googleEmail?: string | null
    connectionOwnedByUser?: boolean
  } | null>(null)
  const [currentFolderId, setCurrentFolderId] = useState<string>('root')
  const [breadcrumbs, setBreadcrumbs] = useState<Array<{ id: string; name: string }>>([])
  
  // Files Lists
  const [internalFiles, setInternalFiles] = useState<FileItem[]>([])
  const [driveFiles, setDriveFiles] = useState<FileItem[]>([])
  
  // Filters & Search
  const [searchQuery, setSearchQuery] = useState('')
  const [providerFilter, setProviderFilter] = useState<'all' | 'internal' | 'google-drive'>('all')
  const [fileTypeFilter, setFileTypeFilter] = useState<string>('all')
  const [sortBy, setSortBy] = useState<'name' | 'date' | 'size'>('date')
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('desc')
  
  // Modals / Actions State
  const [createFolderOpen, setCreateFolderOpen] = useState(false)
  const [newFolderName, setNewFolderName] = useState('')
  const [createWorkspaceOpen, setCreateWorkspaceOpen] = useState(false)
  const [workspaceFolderName, setWorkspaceFolderName] = useState('')
  const [includeTemplateSubfolders, setIncludeTemplateSubfolders] = useState(false)
  
  const [renameOpen, setRenameOpen] = useState(false)
  const [activeItem, setActiveItem] = useState<FileItem | null>(null)
  const [renameName, setRenameName] = useState('')
  
  const [shareOpen, setShareOpen] = useState(false)
  const [shareEmail, setShareEmail] = useState('')
  const [shareRole, setShareRole] = useState<'Owner' | 'Editor' | 'Commenter' | 'Viewer'>('Viewer')
  const [sharePermissions, setSharePermissions] = useState<Array<{ id: string; role: string; type: string; emailAddress?: string; displayName?: string }>>([])
  const [loadingPermissions, setLoadingPermissions] = useState(false)
  
  const [moveOpen, setMoveOpen] = useState(false)
  const [moveDestinations, setMoveDestinations] = useState<FileItem[]>([])
  const [selectedMoveDest, setSelectedMoveDest] = useState<string>('root')

  const [linkOpen, setLinkOpen] = useState(false)
  const [linkFolderUrlInput, setLinkFolderUrlInput] = useState('')
  const [linkFolderNameInput, setLinkFolderNameInput] = useState('')
  const [relinkOpen, setRelinkOpen] = useState(false)

  // Parse a Google Drive folder URL or raw ID into just the folder ID
  const parseFolderIdFromInput = (input: string): string => {
    const trimmed = input.trim()
    // Try drive.google.com/drive/folders/FOLDER_ID
    const foldersMatch = trimmed.match(/drive\.google\.com\/drive\/folders\/([a-zA-Z0-9_-]+)/)
    if (foldersMatch) return foldersMatch[1]
    // Try ?id=FOLDER_ID or &id=FOLDER_ID
    const idMatch = trimmed.match(/[?&]id=([a-zA-Z0-9_-]+)/)
    if (idMatch) return idMatch[1]
    // Try /open?id=FOLDER_ID
    const openMatch = trimmed.match(/\/open\?id=([a-zA-Z0-9_-]+)/)
    if (openMatch) return openMatch[1]
    // Assume raw ID if it looks like one (no slashes/spaces)
    if (/^[a-zA-Z0-9_-]+$/.test(trimmed) && trimmed.length > 10) return trimmed
    return trimmed
  }

  const extractedFolderId = parseFolderIdFromInput(linkFolderUrlInput)
  const extractedRelinkId = parseFolderIdFromInput(linkFolderUrlInput)

  const isInClientPortal = Boolean(isClientPortal) || (typeof window !== 'undefined' && window.location.pathname.startsWith('/client'))

  const [uploadDestination, setUploadDestination] = useState<'internal' | 'google-drive'>('internal')
  const [uploadCategory, setUploadCategory] = useState<string>('Other Documents')
  const [uploadVisibility, setUploadVisibility] = useState<'Internal Only' | 'Published to Client' | 'Hidden'>('Published to Client')
  const [isClientSession, setIsClientSession] = useState(isInClientPortal)
  const [syncing, setSyncing] = useState(false)
  const [uploadModalOpen, setUploadModalOpen] = useState(false)
  const [driveBatch,setDriveBatch]=useState<File[]>([])
  const [previewId,setPreviewId]=useState('')
  const [selectedUploadFile, setSelectedUploadFile] = useState<File | null>(null)
  const [uploadTargetFolderId, setUploadTargetFolderId] = useState<string>('root')

  // Dashboard calculations
  const [dashboardInfo, setDashboardInfo] = useState<any>(null)
  const [loadingDashboard, setLoadingDashboard] = useState(false)

  // Session/token resolver for Admin (auth.users) vs Client Portal (nbos_client_token cookie / client session)
  const resolveSessionAndToken = async () => {
    let token = ''
    let isClient = isInClientPortal
    let userName = isClient ? 'Client' : 'Team Member'

    if (isInClientPortal) {
      let cachedSess: any = null
      const cached = typeof window !== 'undefined' ? localStorage.getItem('netgain_client_session') : null
      if (cached) {
        try {
          cachedSess = JSON.parse(cached)
        } catch {}
      }
      const effectiveClientId = clientSessionId || cachedSess?.id || 'portal'
      token = `client:${effectiveClientId}`
      userName = cachedSess?.name || cachedSess?.email || 'Client'
      return { token, isClient: true, userName }
    }

    if (isSupabaseConfigured()) {
      const { data: { session } } = await supabase.auth.getSession()
      if (session?.access_token) {
        token = session.access_token
        userName = session.user?.email || 'Team Member'
        return { token, isClient: false, userName }
      }
    }

    // Fallback to client session
    const cached = typeof window !== 'undefined' ? localStorage.getItem('netgain_client_session') : null
    if (cached) {
      try {
        const clientSess = JSON.parse(cached)
        token = `client:${clientSess.id}`
        isClient = true
        userName = clientSess.name || clientSess.email || 'Client'
      } catch {}
    }

    return { token, isClient, userName }
  }

  const internalRequest = useRef(0)
  const workspaceRequest = useRef(0)
  const driveGeneration = useRef(0)
  const fileRequest = useRef(0)
  const dashboardRequest = useRef(0)
  const currentFolder = useRef('root')

  // Loading/error for portal files is independent of Drive.
  const fetchInternalFiles = async (foreground = false) => {
    const requestId = ++internalRequest.current
    if (foreground) setPortalState('loading')
    try {
      const { isClient, data } = await requestProjectFiles(async signal => {
        const { isClient } = await resolveSessionAndToken()
        signal.throwIfAborted()
        if (isClient) {
          const response = await fetch('/api/client/workspace', { credentials: 'include', cache: 'no-store', signal })
          const result = await response.json()
          if (!response.ok || result.project_files?.error || !Array.isArray(result.project_files?.data)) {
            throw new Error('Could not load portal files.')
          }
          return { isClient, data: result.project_files.data.filter((file: { project_id?: string }) => file.project_id === projectId) }
        }
        const { data, error } = await supabase.from('project_files').select('*')
          .eq('project_id', projectId).order('uploaded_at', { ascending: false }).abortSignal(signal)
        if (error) throw error
        return { isClient, data }
      })
      if (requestId !== internalRequest.current) return
      setIsClientSession(isClient)
      setInternalFiles((data ?? []).map(mapInternalFileToItem))
      setPortalState('ready')
    } catch {
      if (requestId === internalRequest.current) setPortalState('error')
    }
  }

  // Reverification is read-only; do not let polling supersede another status check.
  const checkingWorkspace = useRef(false)
  const workspaceIdentity = useRef('')
  const fetchWorkspaceStatus = async (checkOnly = false, foreground = false) => {
    if (checkingWorkspace.current && checkOnly && !foreground) return null
    const requestId = ++workspaceRequest.current
    checkingWorkspace.current = true
    if (foreground) setCheckingDrive(true)
    const apply = (next: NonNullable<typeof workspace>) => {
      if (requestId !== workspaceRequest.current) return null
      const identity = JSON.stringify([Boolean(next.linked && next.verified), next.folderId, next.googleEmail, next.connectionOwnedByUser])
      if (identity !== workspaceIdentity.current || !next.verified) {
        workspaceIdentity.current = identity
        driveGeneration.current++
        fileRequest.current++
        currentFolder.current = 'root'
        setDashboardInfo(null)
        setLoadingDashboard(false)
        setDriveFiles([])
        setMoveDestinations([])
        setBreadcrumbs([])
        setCurrentFolderId('root')
        setDriveState(next.linked && next.verified ? 'loading' : 'idle')
      }
      if (!next.verified) {
        setUploadDestination('internal')
        setProviderFilter(previous => previous === 'google-drive' ? 'all' : previous)
      }
      setWorkspace(previous => JSON.stringify(previous) === JSON.stringify(next) ? previous : next)
      return next
    }

    try {
      const { isClient, data } = await requestProjectFiles(async signal => {
        const { token, isClient } = await resolveSessionAndToken()
        signal.throwIfAborted()
        const res = await fetch(`/api/storage/google/drive?action=workspace-status&projectId=${projectId}${checkOnly ? '&checkOnly=1' : ''}`, {
          credentials: 'include',
          cache: 'no-store',
          headers: { Authorization: `Bearer ${token}` },
          signal,
        })
        if (!res.ok) throw new Error('Could not verify Google Drive')
        return { isClient, data: await res.json() }
      })
      if (requestId !== workspaceRequest.current) return null
      setIsClientSession(isClient)
      return apply(data)
    } catch {
      return apply({ linked: false, verified: false, googleConnectionState: 'unavailable' })
    } finally {
      if (requestId === workspaceRequest.current) {
        checkingWorkspace.current = false
        setCheckingDrive(false)
      }
    }
  }

  const fetchFiles = async (includeInternalFiles = false) => {
    if (includeInternalFiles) void fetchInternalFiles()
    if (!workspace?.linked || !workspace.verified || currentFolderId !== currentFolder.current) return false
    const generation = driveGeneration.current
    const requestId = ++fileRequest.current
    const isCurrent = () => requestId === fileRequest.current && generation === driveGeneration.current
    setDriveState('loading')
    try {
      const data = await requestProjectFiles(async signal => {
        const { token } = await resolveSessionAndToken()
        signal.throwIfAborted()
        const res = await fetch(`/api/storage/google/drive?action=list&folderId=${currentFolderId}&projectId=${projectId}`, {
          credentials: 'include',
          headers: { Authorization: `Bearer ${token}` },
          signal,
        })
        if (!res.ok) throw new Error('Could not list Google Drive files')
        return await res.json()
      })
      if (!Array.isArray(data.files)) throw new Error('Invalid Google Drive file list')
      if (!isCurrent()) return false
      setDriveFiles(data.files)
      setMoveDestinations(data.files.filter((f: FileItem) => f.isFolder))
      setDriveState('ready')
      return true
    } catch {
      if (isCurrent()) {
        setDriveFiles([])
        setMoveDestinations([])
        setDriveState('error')
        void fetchWorkspaceStatus(true)
      }
      return false
    }
  }

  // Fetch Dashboard details
  const fetchDashboardInfo = async (targetWorkspace = workspace) => {
    if (!targetWorkspace?.linked || !targetWorkspace.verified || !targetWorkspace.folderId) return
    const generation = driveGeneration.current
    const requestId = ++dashboardRequest.current
    const isCurrent = () => requestId === dashboardRequest.current && generation === driveGeneration.current
    setLoadingDashboard(true)
    try {
      const { res, data } = await requestProjectFiles(async signal => {
        const { token } = await resolveSessionAndToken()
        signal.throwIfAborted()
        const res = await fetch(`/api/storage/google/drive?action=dashboard&projectId=${projectId}&folderId=${targetWorkspace.folderId}`, {
          credentials: 'include',
          headers: { Authorization: `Bearer ${token}` },
          signal,
        })
        return { res, data: await res.json() }
      })
      if (!isCurrent()) return
      if (res.ok) {
        if (data.folderDeleted) {
          void fetchWorkspaceStatus()
          return
        }
        setDashboardInfo(data)
      } else {
        void fetchWorkspaceStatus(true)
      }
    } catch (e) {
      console.error('Dashboard info fetch error:', e)
    } finally {
      if (isCurrent()) setLoadingDashboard(false)
    }
  }

  useEffect(() => {
    let active = true
    const refresh = () => {
      if (active && document.visibilityState === 'visible') void fetchWorkspaceStatus(true)
    }
    queueMicrotask(() => {
      if (!active) return
      setBreadcrumbs([])
      setCurrentFolderId('root')
      setWorkspace(null)
      setDriveFiles([])
      setInternalFiles([])
      setDashboardInfo(null)
      void fetchInternalFiles()
      void fetchWorkspaceStatus()
    })
    const connectionChanged = (event: StorageEvent) => {
      if (event.key === 'netgain-drive-connection-changed') refresh()
    }
    window.addEventListener('focus', refresh)
    window.addEventListener('storage', connectionChanged)
    document.addEventListener('visibilitychange', refresh)
    const timer = window.setInterval(refresh, 30_000)
    return () => {
      active = false
      internalRequest.current++
      workspaceRequest.current++
      internalRequest.current++
      fileRequest.current++
      driveGeneration.current++
      checkingWorkspace.current = false
      window.clearInterval(timer)
      window.removeEventListener('focus', refresh)
      window.removeEventListener('storage', connectionChanged)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [projectId, clientSessionId])

  const linkedFolderVersion = JSON.stringify(workspace?.folders?.map(({ folderId, folderName, verified }) => [folderId, folderName, verified]))
  useEffect(() => {
    if (workspace) {
      let active = true
      queueMicrotask(() => {
        if (!active) return
        void fetchFiles()
      })
      return () => {
        active = false
      }
    }
  }, [workspace?.linked, workspace?.folderId, workspace?.verified, workspace?.googleEmail, workspace?.connectionOwnedByUser, linkedFolderVersion, currentFolderId])

  useEffect(() => {
    if (!workspace) return
    let active = true
    queueMicrotask(() => {
      if (active) void fetchDashboardInfo()
    })
    return () => {
      active = false
    }
  }, [workspace])

  // Real-time subscription for internal project files & Drive mappings
  useEffect(() => {
    if (!projectId || !isSupabaseConfigured()) return
    const channel = supabase
      .channel(`drive-explorer-realtime-${projectId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'project_files', filter: `project_id=eq.${projectId}` }, () => {
        fetchInternalFiles()
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'project_drive_mapping', filter: `project_id=eq.${projectId}` }, () => {
        void fetchWorkspaceStatus(true)
      })
      .subscribe()

    return () => {
      supabase.removeChannel(channel)
    }
  }, [projectId])

  const canUploadDrive=adminSettings?.enableGoogleDrive!==false && (!isClientSession || adminSettings?.enableClientUpload===true)
  // Setup Default Upload Destination from Admin Settings & Workspace Connection
  useEffect(() => {
    const canAutoProvisionDrive = Boolean(adminSettings?.autoCreateFolder && workspace?.driveAccessible && (!isClientSession || workspace?.connectionOwnedByUser))
    const canUseDrive = canUploadDrive && Boolean((workspace?.linked && workspace.verified) || canAutoProvisionDrive)
    const desired = adminSettings?.defaultLocation === 'google-drive' && canUseDrive ? 'google-drive' : null
    if (desired || !canUseDrive || adminSettings?.defaultLocation === 'internal') {
      let active = true
      queueMicrotask(() => {
        if (!active) return
        if (desired) setUploadDestination('google-drive')
        else setUploadDestination('internal')
      })
      return () => {
        active = false
      }
    }
  }, [canUploadDrive, adminSettings, workspace?.linked, workspace?.verified, workspace?.driveAccessible, workspace?.connectionOwnedByUser, isClientSession])

  // Handle Workspace Folder Creation (and Structure Template)
  const handleCreateWorkspace = async () => {
    if (!workspaceFolderName.trim()) return
    setActioning(true)
    try {
      const { token } = await resolveSessionAndToken()
      
      const res = await fetch('/api/storage/google/drive', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({
          action: 'create-workspace-folder',
          projectId,
          folderName: workspaceFolderName.trim(),
          includeTemplateSubfolders
        })
      })

      const data = await res.json()
      if (res.ok && data.success) {
        toast({ title: 'Workspace created!', description: `Created Google Drive workspace folder for project: ${projectTitle}` })
        await fetchWorkspaceStatus()
        setCreateWorkspaceOpen(false)
      } else {
        toast({ title: 'Workspace Creation Failed', description: data.error || 'OAuth connection may be invalid.', variant: 'destructive' })
      }
    } catch (e: any) {
      toast({ title: 'Workspace Creation Failed', description: e.message, variant: 'destructive' })
    } finally {
      setActioning(false)
    }
  }

  // Handle Link Existing Folder (supports full URL or raw folder ID)
  const handleLinkFolder = async (isRelink: boolean = false) => {
    const resolvedId = parseFolderIdFromInput(linkFolderUrlInput)
    if (!resolvedId) return
    setActioning(true)
    try {
      const { token } = await resolveSessionAndToken()
      
      const res = await fetch('/api/storage/google/drive', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({
          action: 'link-workspace',
          projectId,
          folderId: resolvedId,
          folderName: linkFolderNameInput || 'Google Drive Workspace'
        })
      })

      const data = await res.json()
      if (res.ok && data.success) {
        toast({ title: 'Workspace linked!', description: 'Linked project to Google Drive folder successfully.' })
        setLinkOpen(false)
        setRelinkOpen(false)
        setLinkFolderUrlInput('')
        setLinkFolderNameInput('')
        await fetchWorkspaceStatus()
      } else {
        toast({ title: 'Linking Failed', description: data.error || 'Connection error. Make sure the folder is shared with your connected Google account.', variant: 'destructive' })
      }
    } catch (e: any) {
      toast({ title: 'Linking Failed', description: e.message, variant: 'destructive' })
    } finally {
      setActioning(false)
    }
  }

  // Handle Unlink Google Drive Workspace Folder
  const handleUnlinkFolder = async (folderIdToUnlink?: string) => {
    const confirmed = await confirmDialog({
      title: 'Unlink Google Drive Folder',
      description: 'Are you sure you want to unlink this Google Drive folder from the project workspace?',
      confirmText: 'Unlink Folder',
      variant: 'destructive',
    })
    if (!confirmed) return
    setActioning(true)
    try {
      const { token } = await resolveSessionAndToken()
      
      const res = await fetch('/api/storage/google/drive', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({
          action: 'unlink-workspace',
          projectId,
          folderId: folderIdToUnlink
        })
      })

      const data = await res.json()
      if (res.ok && data.success) {
        toast({ title: 'Workspace Unlinked', description: 'Removed Google Drive folder link.' })
        await fetchWorkspaceStatus()
      } else {
        toast({ title: 'Unlink Failed', description: data.error || 'Connection error', variant: 'destructive' })
      }
    } catch (e: any) {
      toast({ title: 'Unlink Failed', description: e.message, variant: 'destructive' })
    } finally {
      setActioning(false)
    }
  }

  // Handle Google Drive operations (Create Folder, Rename, Delete, Move, Share)
  const handleCreateFolder = async () => {
    if (!newFolderName.trim()) return
    setActioning(true)
    try {
      const { token } = await resolveSessionAndToken()
      const parentId = currentFolderId === 'root' ? workspace?.folderId : currentFolderId
      
      const res = await fetch('/api/storage/google/drive', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({
          action: 'create-folder',
          name: newFolderName,
          parentId,
          projectId
        })
      })

      const data = await res.json()
      if (res.ok && data.success) {
        toast({ title: 'Folder created!', description: `Created folder: ${newFolderName}` })
        setCreateFolderOpen(false)
        setNewFolderName('')
        await fetchFiles()
      } else {
        toast({ title: 'Folder Creation Failed', description: data.error || 'Connection error', variant: 'destructive' })
      }
    } catch (e: any) {
      toast({ title: 'Folder Creation Failed', description: e.message, variant: 'destructive' })
    } finally {
      setActioning(false)
    }
  }

  const handleRename = async () => {
    if (!renameName.trim() || !activeItem) return
    setActioning(true)
    try {
      const { token } = await resolveSessionAndToken()
      
      const res = await fetch('/api/storage/google/drive', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({
          action: 'rename',
          fileId: activeItem.id,
          name: renameName,
          projectId
        })
      })

      const data = await res.json()
      if (res.ok && data.success) {
        toast({ title: 'Renamed successfully', description: `Renamed item to: ${renameName}` })
        setRenameOpen(false)
        setActiveItem(null)
        setRenameName('')
        setBreadcrumbs(items => items.map(item => item.id === activeItem.id ? { ...item, name: renameName.trim() } : item))
        await fetchWorkspaceStatus(true)
        await fetchFiles()
      } else {
        toast({ title: 'Rename Failed', description: data.error || 'Connection error', variant: 'destructive' })
      }
    } catch (e: any) {
      toast({ title: 'Rename Failed', description: e.message, variant: 'destructive' })
    } finally {
      setActioning(false)
    }
  }

  const handleDelete = async (item: FileItem) => {
    const confirmed = await confirmDialog({
      title: 'Delete Google Drive Item',
      description: `Are you sure you want to delete "${item.name}"? Google Drive files will be moved to the Google Drive Trash.`,
      confirmText: 'Delete',
      variant: 'destructive',
    })
    if (!confirmed) return
    setActioning(true)
    try {
      const { token } = await resolveSessionAndToken()
      
      const res = await fetch('/api/storage/google/drive', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({
          action: 'delete',
          fileId: item.id,
          projectId
        })
      })

      if (res.ok) {
        toast({ title: 'Deleted successfully', description: `Moved ${item.name} to Google Drive Trash.` })
        await fetchFiles()
        fetchDashboardInfo()
      } else {
        const data = await res.json()
        toast({ title: 'Deletion Failed', description: data.error || 'Connection error', variant: 'destructive' })
      }
    } catch (e: any) {
      toast({ title: 'Deletion Failed', description: e.message, variant: 'destructive' })
    } finally {
      setActioning(false)
    }
  }

  const handleMove = async () => {
    if (!activeItem) return
    setActioning(true)
    try {
      const { token } = await resolveSessionAndToken()
      const sourceParentId = activeItem.parentId || workspace?.folderId || 'root'
      const targetParentId = selectedMoveDest === 'root' ? (workspace?.folderId || 'root') : selectedMoveDest

      const res = await fetch('/api/storage/google/drive', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({
          action: 'move',
          fileId: activeItem.id,
          sourceParentId,
          targetParentId,
          projectId
        })
      })

      const data = await res.json()
      if (res.ok && data.success) {
        toast({ title: 'Moved successfully', description: `Moved ${activeItem.name}` })
        setMoveOpen(false)
        setActiveItem(null)
        await fetchFiles()
      } else {
        toast({ title: 'Move Failed', description: data.error || 'Connection error', variant: 'destructive' })
      }
    } catch (e: any) {
      toast({ title: 'Move Failed', description: e.message, variant: 'destructive' })
    } finally {
      setActioning(false)
    }
  }

  const fetchItemPermissions = async (fileId: string) => {
    setLoadingPermissions(true)
    try {
      const { token } = await resolveSessionAndToken()
      const res = await fetch(`/api/storage/google/drive?action=permissions&fileId=${encodeURIComponent(fileId)}&projectId=${projectId}`, {
        credentials: 'include',
        headers: { Authorization: `Bearer ${token}` },
      })
      const data = await res.json().catch(() => ({}))
      if (res.ok && Array.isArray(data.permissions)) {
        setSharePermissions(data.permissions)
      } else {
        setSharePermissions([])
      }
    } catch {
      setSharePermissions([])
    } finally {
      setLoadingPermissions(false)
    }
  }

  const openShareModal = (item: Pick<FileItem, 'id' | 'name'>) => {
    setActiveItem({
      id: item.id,
      name: item.name,
      mimeType: 'application/vnd.google-apps.folder',
      size: 0,
      createdAt: '',
      modifiedAt: '',
      provider: 'google-drive',
      isFolder: true,
      owner: '',
    })
    setShareEmail('')
    setShareRole('Viewer')
    setSharePermissions([])
    setShareOpen(true)
    void fetchItemPermissions(item.id)
  }

  const handleShare = async () => {
    if (!shareEmail.trim() || !activeItem) return
    setActioning(true)
    try {
      const { token } = await resolveSessionAndToken()
      
      const res = await fetch('/api/storage/google/drive', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({
          action: 'share',
          fileId: activeItem.id,
          email: shareEmail.trim(),
          role: shareRole,
          projectId
        })
      })

      const data = await res.json()
      if (res.ok && data.success) {
        toast({ title: 'Access assigned!', description: `Shared "${activeItem.name}" with ${shareEmail.trim()} as ${shareRole}` })
        setShareEmail('')
        await fetchItemPermissions(activeItem.id)
      } else {
        toast({ title: 'Sharing Failed', description: data.error || 'Connection error', variant: 'destructive' })
      }
    } catch (e: any) {
      toast({ title: 'Sharing Failed', description: e.message, variant: 'destructive' })
    } finally {
      setActioning(false)
    }
  }

  const handleRemovePermission = async (permissionId: string) => {
    if (!activeItem) return
    setActioning(true)
    try {
      const { token } = await resolveSessionAndToken()
      const res = await fetch('/api/storage/google/drive', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          action: 'remove-permission',
          fileId: activeItem.id,
          permissionId,
          projectId,
        }),
      })
      const data = await res.json().catch(() => ({}))
      if (res.ok && data.success) {
        toast({ title: 'Access removed', description: 'Removed collaborator permission.' })
        await fetchItemPermissions(activeItem.id)
      } else {
        toast({ title: 'Failed to remove access', description: data.error || 'Connection error', variant: 'destructive' })
      }
    } catch (e: any) {
      toast({ title: 'Failed to remove access', description: e.message, variant: 'destructive' })
    } finally {
      setActioning(false)
    }
  }

  // Sync live files & quota from Drive
  const handleSyncFromDrive = async () => {
    setSyncing(true)
    try {
      const latest = await fetchWorkspaceStatus(true, true)
      if (!latest?.verified) {
        toast({ title: 'Google Drive could not be synced', description: 'Check the workspace connection or folder access and try again.', variant: 'destructive' })
        return
      }
      if (!await fetchFiles()) {
        toast({ title: 'Google Drive could not be synced', description: 'Retry from the Files list.', variant: 'destructive' })
        return
      }
      void fetchDashboardInfo(latest)
      toast({ title: 'Synced with Google Drive', description: 'Updated the workspace file list.' })
    } catch (e: any) {
      toast({ title: 'Sync Failed', description: e.message, variant: 'destructive' })
    } finally {
      setSyncing(false)
    }
  }

  // Execute Upload (Combined Internal/Drive support with target folder)
  const handleExecuteUpload = async () => {
    if (!selectedUploadFile) return
    setActioning(true)

    try {
      const { token, userName } = await resolveSessionAndToken()

      if (uploadDestination === 'google-drive') {
        if (!workspace?.driveAccessible) {
          toast({ title: 'Google Drive is not connected', description: 'Reconnect Drive or select Portal Storage.', variant: 'destructive' })
          return
        }
        let parentId = uploadTargetFolderId === 'root' ? workspace?.folderId : uploadTargetFolderId
        if (!parentId || parentId === 'root') parentId = workspace?.folderId || 'root'

        if(!canUploadDrive) throw Error('Drive uploads are disabled.')
        const files=driveBatch.length?driveBatch:[selectedUploadFile]
        if(!adminSettings?.allowLargeFiles && files.some(file=>file.size>100*1024*1024)) throw Error('Files over 100 MB are disabled.')
        for(const file of files) {
          const formData=new FormData()
          formData.set('folderId',parentId)
          formData.set('projectId',projectId)
          formData.set('category','Other Documents')
          if(file.webkitRelativePath) formData.set('directory',file.webkitRelativePath.split('/').slice(0,-1).join('/'))
          if(file.size>3*1024*1024) {
            formData.set('direct','1')
            formData.set('type',file.type||'application/octet-stream')
            formData.set('size',String(file.size))
            formData.set('name',file.name)
          } else formData.set('file',file)
          const res=await fetch('/api/storage/google/drive',{method:'POST',headers:{Authorization:'Bearer '+token},body:formData})
          const data=await res.json()
          if(!res.ok) throw Error(data.error||'Upload failed.')
          if(data.location) {
            const sent=await fetch(data.location,{method:'PUT',body:file,headers:{'Content-Type':file.type||'application/octet-stream'},credentials:'omit'})
            if(!sent.ok) throw Error('Direct upload failed for '+file.name)
          }
          if(driveBatch.length) {
            setDriveBatch(list=>list.slice(1))
            setSelectedUploadFile(files[files.indexOf(file)+1]||null)
          }
        }
        toast({title:'Uploaded to Google Drive',description:files.length+' file(s)'})
        setUploadModalOpen(false)
        setSelectedUploadFile(null)
        if(!workspace?.linked) await fetchWorkspaceStatus()
        await fetchFiles()
        void fetchDashboardInfo()
      } else {
        // Upload to Netgain Internal Storage
        const formData = new FormData()
        formData.append('file', selectedUploadFile)
        formData.append('projectId', projectId)
        formData.append('uploadedBy', userName)
        formData.append('category', uploadCategory)
        formData.append('version', '1')

        const res = await fetch('/api/project-files/upload', {
          method: 'POST',
          body: formData
        })

        const data = await res.json()
        if (!res.ok || data.error) throw new Error(data.error || 'Upload failed')

        // Register internal file in DB
        const { error: registerError } = await supabase.from('project_files').insert({
          project_id: projectId,
          name: data.fileName || selectedUploadFile.name,
          file_path: data.url,
          category: uploadCategory,
          version: 1,
          visibility: isClientSession ? 'Published to Client' : uploadVisibility,
          uploaded_by: userName
        })

        if (registerError) throw new Error(registerError.message)

        // Log activity
        await supabase.from('project_activity_timeline').insert({
          project_id: projectId,
          user_name: userName,
          action: 'File Uploaded',
          notes: `Uploaded ${selectedUploadFile.name} (${uploadCategory}) to Netgain Storage`
        })

        toast({ title: 'Uploaded to Netgain Storage!', description: selectedUploadFile.name })
        setUploadModalOpen(false)
        setSelectedUploadFile(null)
        await fetchFiles(true)
      }
    } catch (err: any) {
      toast({ title: 'Upload Failed', description: err.message, variant: 'destructive' })
    } finally {
      setActioning(false)
    }
  }

  // Update internal file visibility
  const handleUpdateInternalVisibility = async (file: FileItem, visibility: 'Internal Only' | 'Published to Client' | 'Hidden') => {
    try {
      const { userName } = await resolveSessionAndToken()
      const { error } = await supabase.from('project_files').update({ visibility }).eq('id', file.id)
      if (error) throw error
      setInternalFiles(prev => prev.map(f => f.id === file.id ? { ...f, visibility } : f))
      await supabase.from('project_activity_timeline').insert({
        project_id: projectId,
        user_name: userName,
        action: 'File Visibility Updated',
        notes: `Set visibility of ${file.name} to ${visibility}`
      })
      toast({ title: 'Visibility Updated', description: `${file.name} → ${visibility}` })
    } catch (err: any) {
      toast({ title: 'Update Failed', description: err.message, variant: 'destructive' })
    }
  }

  // Delete internal file
  const handleDeleteInternalFile = async (file: FileItem) => {
    const confirmed = await confirmDialog({
      title: 'Delete File',
      description: `Delete "${file.name}" from Netgain Storage?`,
      confirmText: 'Delete',
      variant: 'destructive',
    })
    if (!confirmed) return
    setActioning(true)
    try {
      const { userName } = await resolveSessionAndToken()
      const { error } = await supabase.from('project_files').delete().eq('id', file.id)
      if (error) throw error
      setInternalFiles(prev => prev.filter(f => f.id !== file.id))
      await supabase.from('project_activity_timeline').insert({
        project_id: projectId,
        user_name: userName,
        action: 'File Deleted',
        notes: `Deleted ${file.name} from Netgain Storage`
      })
      toast({ title: 'File Deleted', description: file.name })
    } catch (err: any) {
      toast({ title: 'Delete Failed', description: err.message, variant: 'destructive' })
    } finally {
      setActioning(false)
    }
  }

  // Handle File Download (Both Google Drive & Internal Storage)
  const handleDownloadFile = async (file: FileItem) => {
    if (file.isFolder) return

    if (file.provider === 'google-drive') {
      try {
        toast({ title: 'Downloading file...', description: `Fetching ${file.name} from Google Drive.` })
        const { token } = await resolveSessionAndToken()
        const downloadUrl = `/api/storage/google/drive?action=download&fileId=${file.id}&projectId=${projectId}`
        
        const response = await fetch(downloadUrl,{headers:{Authorization:"Bearer "+token}})
        if (!response.ok) {
          const errJson = await response.json().catch(() => ({}))
          throw new Error(errJson.error || 'Failed to download file from Google Drive')
        }

        const blob = await response.blob()
        const url = window.URL.createObjectURL(blob)
        const a = document.createElement('a')
        a.href = url
        a.download = file.name
        document.body.appendChild(a)
        a.click()
        window.URL.revokeObjectURL(url)
        document.body.removeChild(a)
        toast({ title: 'Download Complete', description: file.name })
      } catch (err: any) {
        toast({ title: 'Download Failed', description: err.message || 'Could not download file.', variant: 'destructive' })
      }
    } else {
      // Internal file
      if (file.webContentLink) {
        window.open(file.webContentLink, '_blank')
      } else {
        toast({ title: 'File Link Missing', description: 'Internal file has no download URL.', variant: 'destructive' })
      }
    }
  }

  // Get user role display name
  const userRoleName = (user: any) => {
    return user?.email?.includes('admin') ? 'Admin Team' : 'Team Member'
  }

  // Navigate folder helper
  const navigateToFolder = (folderId: string, folderName: string) => {
    if (currentFolder.current === folderId) return
    currentFolder.current = folderId
    fileRequest.current++
    setDriveFiles([])
    setMoveDestinations([])
    setDriveState('loading')
    if (folderId === 'root') {
      setCurrentFolderId('root')
      setBreadcrumbs([])
    } else {
      setCurrentFolderId(folderId)
      // Check if folder is already in breadcrumbs to avoid duplicate loops
      const index = breadcrumbs.findIndex(b => b.id === folderId)
      if (index !== -1) {
        setBreadcrumbs(breadcrumbs.slice(0, index + 1))
      } else {
        setBreadcrumbs([...breadcrumbs, { id: folderId, name: folderName }])
      }
    }
  }

  const canManageSharing = !isClientSession || Boolean(workspace?.connectionOwnedByUser)

  // Filter & Merge Files list
  const mergedFiles = useMemo(() => {
    let list: FileItem[] = []
    const isTopLevel =
      currentFolderId === 'root' ||
      (Boolean(workspace?.linked && workspace?.folderId) && currentFolderId === workspace?.folderId && breadcrumbs.length === 0)

    const availableDriveFiles = workspace?.verified && driveState === 'ready' ? driveFiles : []
    const availablePortalFiles = portalState === 'ready' ? internalFiles : []
    if (providerFilter === 'internal') {
      list = [...availablePortalFiles]
    } else if (providerFilter === 'google-drive') {
      list = [...availableDriveFiles]
    } else if (isTopLevel || !workspace?.verified) {
      list = [...availablePortalFiles, ...availableDriveFiles]
    } else {
      list = [...availableDriveFiles]
    }

    // Apply Search
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase()
      list = list.filter(f => f.name.toLowerCase().includes(q))
    }

    // Apply File Type Filter
    if (fileTypeFilter !== 'all') {
      list = list.filter(f => {
        const type = f.mimeType.toLowerCase()
        if (fileTypeFilter === 'folders') return f.isFolder
        if (fileTypeFilter === 'images') return type.startsWith('image/')
        if (fileTypeFilter === 'pdf') return type === 'application/pdf'
        if (fileTypeFilter === 'docs') return type.includes('word') || type.includes('document') || type.includes('spreadsheet') || type.includes('presentation') || type.includes('excel') || type.includes('powerpoint')
        return !f.isFolder && !type.startsWith('image/') && type !== 'application/pdf'
      })
    }

    // Apply Sorting
    list.sort((a, b) => {
      let valA: any = 0
      let valB: any = 0

      if (sortBy === 'name') {
        valA = a.name.toLowerCase()
        valB = b.name.toLowerCase()
      } else if (sortBy === 'date') {
        valA = new Date(a.createdAt).getTime()
        valB = new Date(b.createdAt).getTime()
      } else if (sortBy === 'size') {
        valA = a.size
        valB = b.size
      }

      if (valA < valB) return sortOrder === 'asc' ? -1 : 1
      if (valA > valB) return sortOrder === 'asc' ? 1 : -1
      return 0
    })

    return list
  }, [internalFiles, portalState, driveFiles, driveState, currentFolderId, breadcrumbs.length, providerFilter, fileTypeFilter, searchQuery, sortBy, sortOrder, workspace])

  return (
    <div className="space-y-6">
      
      {workspace?.driveAccessible && !workspace.connectionOwnedByUser && (
        <Card className="border-border bg-card p-4">
          <p className="text-sm font-semibold">Shared project Drive</p>
          <p className="mt-1 text-sm text-muted-foreground">These folders are linked to this project through the folder owner’s Google account. This does not connect your own Google account.</p>
        </Card>
      )}

      {/* ── CONNECTION HEADER BANNER (Admin only) ── */}
      {workspace && !workspace.driveAccessible && (
        <Card className="border-border p-4">
          <p className="text-sm font-semibold text-foreground">
            {workspace.disabled ? 'Google Drive is disabled in workspace settings' : workspace.googleConnectionState === 'unavailable' ? 'Couldn’t verify Google Drive'
              : workspace.googleConnectionState === 'reconnect' ? 'Google Drive needs to be reconnected'
                : 'Google Drive is disconnected'}
          </p>
          <p className="mt-1 text-xs text-muted-foreground">
            {workspace.linked ? 'The saved folder link is kept. ' : ''}
            {isClientSession
              ? 'This does not affect portal storage. Ask your project team if this workspace uses a team Drive.'
              : 'Check the workspace’s Google account in Settings → Storage Providers. This does not affect portal storage.'}
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button variant="outline" size="sm" disabled={checkingDrive} onClick={() => void fetchWorkspaceStatus(true, true)}>
              {checkingDrive ? 'Checking Drive…' : 'Recheck Google Drive'}
            </Button>
            {!isClientSession && (
              <Button variant="outline" size="sm" asChild>
                <NextLink href="/settings?tab=storage">Open Storage Settings</NextLink>
              </Button>
            )}
          </div>
        </Card>
      )}

      {isClientSession && workspace?.googleConnected && workspace.linked && !workspace.verified && (
        <Card className="border-border p-4">
          <p className="text-sm font-semibold text-foreground">Google Drive folder inaccessible</p>
          <p className="mt-1 text-xs text-muted-foreground">Ask your project team to check the linked folder. This does not affect portal storage.</p>
          <Button className="mt-3" variant="outline" size="sm" disabled={checkingDrive} onClick={() => void fetchWorkspaceStatus(true, true)}>
            {checkingDrive ? 'Checking Drive…' : 'Recheck Google Drive'}
          </Button>
        </Card>
      )}

      {!isClientSession && workspace?.driveAccessible && !workspace.linked ? (
        <Card className="flex min-w-0 flex-wrap items-start justify-between gap-3 border-gold/25 bg-gold/5 p-3.5 sm:p-5">
          <div className="flex items-start gap-4">
            <div className="h-10 w-10 rounded-lg bg-gold/15 flex items-center justify-center text-gold shrink-0 mt-0.5"><Cloud className="h-5 w-5 animate-pulse" /></div>
            <div className="space-y-1">
              <h3 className="font-semibold text-foreground text-sm flex items-center gap-1.5">
                {workspace?.driveAccessible ? 'Google Drive Workspace Ready' : 'Connect Google Drive in Settings'}
              </h3>
              <p className="text-xs text-muted-foreground max-w-xl">
                {workspace?.driveAccessible
                  ? `Connected as ${workspace.googleEmail || 'Google Drive'}. Choose an existing folder or create a new one. Opening this page does not create folders.`
                  : 'Connect your Google Drive account once in Settings → Storage Providers and then choose whether to create or link a project folder.'}
              </p>
            </div>
          </div>
          <div className="flex w-full min-w-0 flex-wrap gap-2 sm:w-auto [&>button]:h-auto [&>button]:min-h-10 [&>button]:min-w-0 [&>button]:flex-1 [&>button]:whitespace-normal">
            {!workspace?.driveAccessible ? (
              <Button variant="gold" size="sm" asChild className="text-xs w-full sm:w-auto font-bold gap-1">
                <NextLink href="/settings?tab=storage">
                  <Settings className="h-3.5 w-3.5" />
                  Connect in Settings
                </NextLink>
              </Button>
            ) : (
              <>
                <Button variant="outline" size="sm" onClick={() => setLinkOpen(true)} className="text-xs w-full sm:w-auto border-gold/30 hover:bg-gold/10">Link Existing Folder</Button>
                <Button variant="gold" size="sm" onClick={() => { setWorkspaceFolderName(`${projectTitle} Workspace`); setCreateWorkspaceOpen(true) }} disabled={actioning} className="text-xs w-full sm:w-auto font-bold gap-1">
                  {actioning ? <Loader2 className="h-3 w-3 animate-spin" /> : <Plus className="h-3.5 w-3.5" />}
                  Create Workspace
                </Button>
              </>
            )}
          </div>
        </Card>
      ) : !isClientSession && workspace?.driveAccessible && workspace.linked && !workspace.verified ? (
        <Card className="border-red-500/25 bg-red-500/5 p-4">
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <ShieldAlert className="h-5 w-5 text-destructive shrink-0" />
              <div>
                <p className="text-xs font-semibold text-destructive">Google Drive folder inaccessible</p>
                <p className="text-[11px] text-muted-foreground mt-0.5">{workspace.error || 'The linked folder cannot be read. Make sure it is shared with your connected Google account and try relinking.'}</p>
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" size="sm" disabled={checkingDrive} onClick={() => void fetchWorkspaceStatus(true, true)}>
                {checkingDrive ? 'Checking Drive…' : 'Recheck Google Drive'}
              </Button>
              <Button variant="outline" size="sm" onClick={() => setRelinkOpen(true)} className="border-gold/30 text-gold text-xs hover:bg-gold/10 gap-1">
                <Link2 className="h-3.5 w-3.5" /> Relink Folder
              </Button>
              <Button variant="outline" size="sm" onClick={() => handleUnlinkFolder()} disabled={actioning} className="border-red-500/20 text-destructive text-xs hover:bg-red-500/10">Unlink</Button>
            </div>
          </div>
        </Card>
      ) : null}

      {/* ── GOOGLE DRIVE DASHBOARD WIDGET ── */}
      {(() => {
        const activeLinkedFolders = (workspace?.folders || []).filter((f: any) => f.verified)
        if (!workspace?.linked || !workspace.verified || activeLinkedFolders.length === 0) return null
        return (
          <div className={`grid grid-cols-1 sm:grid-cols-2 ${workspace.connectionOwnedByUser ? 'lg:grid-cols-4' : 'lg:grid-cols-3'} gap-4`}>
            <Card className="bg-card/40 border-border p-4 space-y-1 flex flex-col justify-between">
              <div>
                <p className="text-[10px] text-muted-foreground uppercase font-bold tracking-wider">Workspace Files</p>
                <p className="text-2xl font-bold text-gold mt-0.5">{dashboardInfo?.fileCount ?? driveFiles.length}</p>
              </div>
              <p className="text-[10px] text-muted-foreground">{dashboardInfo?.folderCount ?? activeLinkedFolders.length} directories</p>
            </Card>
            <Card className="bg-card/40 border-border p-4 space-y-1 flex flex-col justify-between">
              <div>
                <p className="text-[10px] text-muted-foreground uppercase font-bold tracking-wider">Drive Workspace Size</p>
                <p className="text-2xl font-bold text-foreground mt-0.5">
                  {dashboardInfo?.totalSize != null ? `${(dashboardInfo.totalSize / (1024 * 1024)).toFixed(2)} MB` : '—'}
                </p>
              </div>
              <p className="text-[10px] text-muted-foreground">Files directly inside the primary linked folder</p>
            </Card>
            {workspace.connectionOwnedByUser && (
            <Card className="bg-card/40 border-border p-4 space-y-1 flex flex-col justify-between">
              <div>
                <p className="text-[10px] text-muted-foreground uppercase font-bold tracking-wider">Storage Usage</p>
                <p className="text-2xl font-bold text-foreground mt-0.5">
                  {dashboardInfo?.storageQuotaUsed != null ? `${(dashboardInfo.storageQuotaUsed / (1024 * 1024 * 1024)).toFixed(2)} GB` : '—'}
                </p>
              </div>
              <p className="text-[10px] text-muted-foreground">
                {dashboardInfo?.storageQuotaTotal ? `Of ${(dashboardInfo.storageQuotaTotal / (1024 * 1024 * 1024)).toFixed(0)} GB Google limit` : 'Your connected Google account'}
              </p>
            </Card>
            )}
            <Card className="bg-card/40 border-border p-4 space-y-1 flex flex-col justify-between">
              <div>
                <p className="text-[10px] text-muted-foreground uppercase font-bold tracking-wider">Linked Drive Folders</p>
                <p className="text-2xl font-bold text-emerald-700 dark:text-emerald-400 mt-0.5">{activeLinkedFolders.length} Active</p>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                {canManageSharing && activeLinkedFolders[0] && (
                  <Button
                    variant="link"
                    size="sm"
                    onClick={() => openShareModal({ id: activeLinkedFolders[0].folderId, name: activeLinkedFolders[0].folderName })}
                    className="text-[10px] text-primary dark:text-orchid hover:underline p-0 h-auto font-semibold gap-1"
                  >
                    <Share2 className="h-3 w-3" /> Share Access
                  </Button>
                )}
                {!isClientSession && (
                  <>
                    <Button variant="link" size="sm" onClick={() => setLinkOpen(true)} className="text-[10px] text-gold hover:underline p-0 h-auto font-semibold">
                      + Link Folder
                    </Button>
                    <Button variant="link" size="sm" onClick={() => handleUnlinkFolder()} className="text-[10px] text-destructive hover:underline p-0 h-auto">
                      Unlink All
                    </Button>
                  </>
                )}
              </div>
            </Card>
          </div>
        )
      })()}

      {/* ── FILE EXPLORER SHELL ── */}
      <Card className="border-border bg-card">
        
        {/* Explorer Toolbar controls */}
        <div className="p-4 border-b border-border space-y-3">
          <div className="flex flex-col lg:flex-row gap-3 items-stretch lg:items-center justify-between">
            {/* Search */}
            <div className="relative min-w-0 flex-1 lg:basis-52">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input 
                placeholder="Search project files..." 
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
                className="pl-9 bg-background h-9 text-xs"
              />
            </div>

            {/* Filter buttons row */}
            <div className="grid min-w-0 grid-cols-2 gap-2 text-xs lg:flex lg:flex-wrap lg:justify-end">
              
              {/* Provider Filter */}
              {workspace?.linked && workspace.verified && (
                <Select value={providerFilter} onValueChange={(v: any) => setProviderFilter(v)}>
                  <SelectTrigger aria-label="Storage source" className="min-h-11 lg:min-h-9 w-full min-w-0 lg:w-36"><SelectValue placeholder="Storage Source" /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All Storage</SelectItem>
                    <SelectItem value="internal">Netgain Internal</SelectItem>
                    <SelectItem value="google-drive">Google Drive</SelectItem>
                  </SelectContent>
                </Select>
              )}

              {/* Type Filter */}
              <Select value={fileTypeFilter} onValueChange={setFileTypeFilter}>
                <SelectTrigger aria-label="File type" className="min-h-11 lg:min-h-9 w-full min-w-0 lg:w-32"><SelectValue placeholder="File Type" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Files</SelectItem>
                  <SelectItem value="folders">Folders Only</SelectItem>
                  <SelectItem value="images">Images Only</SelectItem>
                  <SelectItem value="pdf">PDF Docs</SelectItem>
                  <SelectItem value="docs">Office Documents</SelectItem>
                </SelectContent>
              </Select>

              {/* Sort By */}
              <Select value={sortBy} onValueChange={(v: any) => setSortBy(v)}>
                <SelectTrigger aria-label="Sort files" className="min-h-11 lg:min-h-9 w-full min-w-0 lg:w-32"><SelectValue placeholder="Sort By" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="name">Name</SelectItem>
                  <SelectItem value="date">Date</SelectItem>
                  <SelectItem value="size">Size</SelectItem>
                </SelectContent>
              </Select>

              {/* Grid/List switch */}
              <div className="flex min-w-0 overflow-hidden rounded-lg border border-border lg:shrink-0">
                <Button 
                  variant={viewMode === 'list' ? 'secondary' : 'ghost'} 
                  size="icon" 
                  onClick={() => setViewMode('list')}
                  className="min-h-11 min-w-0 flex-1 rounded-none lg:size-9 lg:min-h-9 lg:flex-none"
                  aria-label="List view"
                >
                  <List className="h-4 w-4" />
                </Button>
                <Button 
                  variant={viewMode === 'grid' ? 'secondary' : 'ghost'} 
                  size="icon" 
                  onClick={() => setViewMode('grid')}
                  className="min-h-11 min-w-0 flex-1 rounded-none lg:size-9 lg:min-h-9 lg:flex-none"
                  aria-label="Grid view"
                >
                  <Grid className="h-4 w-4" />
                </Button>
              </div>

              {/* Sync from Drive Button */}
              {workspace?.linked && workspace.verified && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={handleSyncFromDrive}
                  disabled={driveState === 'loading' || syncing || checkingDrive}
                  className="col-span-2 min-h-11 min-w-0 whitespace-normal border-border text-xs hover:bg-orchid-soft hover:text-orchid lg:min-h-9"
                  title="Sync live files & folders from Google Drive"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${syncing ? 'animate-spin' : ''}`} />
                  {syncing ? 'Syncing...' : 'Sync from Drive'}
                </Button>
              )}

              {/* Upload File Modal Trigger */}
              <Button
                variant="gold"
                size="sm"
                onClick={() => setUploadModalOpen(true)}
                disabled={actioning}
                className="col-span-2 min-h-11 min-w-0 whitespace-normal text-xs font-semibold lg:min-h-9"
              >
                <Plus className="h-3.5 w-3.5" />
                Upload File
              </Button>

              {/* Create Folder button for Google Drive (Admin only) */}
              {!isClientSession && workspace?.linked && workspace.verified && (
                <Button 
                  variant="outline" 
                  size="sm" 
                  onClick={() => setCreateFolderOpen(true)}
                  className="col-span-2 min-h-11 min-w-0 whitespace-normal border-orchid/40 text-xs font-semibold text-orchid hover:bg-orchid-soft hover:text-orchid lg:min-h-9"
                >
                  <Folder className="h-3.5 w-3.5" />
                  New Folder
                </Button>
              )}
            </div>
          </div>

          {/* Breadcrumbs Navigation */}
          {workspace?.linked && workspace.verified && (
            <div className="flex items-center gap-1 text-[11px] text-muted-foreground overflow-x-auto py-1 border-t border-border/40 mt-1">
              <Button 
                variant="link" 
                size="sm" 
                onClick={() => navigateToFolder('root', 'Root')}
                className="h-auto p-0 text-[11px] text-muted-foreground hover:text-gold"
              >
                Project Files
              </Button>
              {breadcrumbs.map((crumb, idx) => (
                <div key={crumb.id} className="flex items-center gap-1">
                  <ChevronRight className="h-3 w-3 shrink-0" />
                  <Button 
                    variant="link" 
                    size="sm" 
                    onClick={() => navigateToFolder(crumb.id, crumb.name)}
                    className={`h-auto p-0 text-[11px] hover:text-gold ${idx === breadcrumbs.length - 1 ? 'text-foreground font-semibold' : 'text-muted-foreground'}`}
                  >
                    {crumb.name}
                  </Button>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* ── EXPLORER FILE CANVAS ── */}
        <CardContent className="p-0">
          <div aria-live="polite">
            {portalState === 'loading' && providerFilter !== 'google-drive' && (
              <p className="flex items-center gap-2 border-b border-border px-4 py-3 text-xs text-muted-foreground">
                <Loader2 aria-hidden="true" className="size-4 animate-spin" /> Loading portal files…
              </p>
            )}
            {portalState === 'error' && providerFilter !== 'google-drive' && (
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-2 text-xs">
                <span>Couldn’t load portal files.</span>
                <Button variant="outline" size="sm" onClick={() => void fetchInternalFiles(true)}>Retry portal files</Button>
              </div>
            )}
            {providerFilter !== 'internal' && (checkingDrive || driveState === 'loading') && (
              <p className="flex items-center gap-2 border-b border-border px-4 py-3 text-xs text-muted-foreground">
                <Loader2 aria-hidden="true" className="size-4 animate-spin" /> {checkingDrive ? 'Checking Google Drive…' : 'Loading Google Drive files…'}
              </p>
            )}
            {providerFilter !== 'internal' && workspace?.verified && driveState === 'error' && (
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-2 text-xs">
                <span>Couldn’t load this Google Drive folder. Your portal files are unaffected.</span>
                <Button variant="outline" size="sm" onClick={() => void fetchFiles()}>Retry Drive files</Button>
              </div>
            )}
          </div>
          {mergedFiles.length === 0 ? (
            ((providerFilter !== 'google-drive' && portalState !== 'ready')
              || (providerFilter !== 'internal' && (checkingDrive || driveState === 'loading' || driveState === 'error'))) ? null : (
            <div className="text-center py-20 space-y-2">
              <Folder className="h-12 w-12 text-muted-foreground/30 mx-auto" />
              <p className="text-xs text-muted-foreground italic font-semibold">
                {searchQuery.trim() || fileTypeFilter !== 'all'
                  ? 'No available files match your filters.'
                  : providerFilter === 'internal' || !workspace?.verified
                    ? 'No portal files yet.'
                    : 'No files in this view yet.'}
              </p>
              {workspace?.linked && workspace.verified && currentFolderId !== 'root' && (
                <Button variant="link" size="sm" onClick={() => navigateToFolder('root', 'Root')} className="text-xs text-gold">Go to top level</Button>
              )}
            </div>
            )
          ) : viewMode === 'list' ? (
            
            /* A. LIST VIEW TABLE */
            <Table scrollLabel="Workspace file list" className="text-xs min-w-[700px]">
              <TableHeader>
                <TableRow className="border-b border-border text-muted-foreground uppercase tracking-wider text-[10px] bg-muted/40 hover:bg-muted/40">
                  <TableHead className="text-left py-2.5 px-4 font-semibold h-auto text-[10px]">Name</TableHead>
                  <TableHead className="text-left py-2.5 px-3 font-semibold h-auto text-[10px]">Storage Provider</TableHead>
                  <TableHead className="text-left py-2.5 px-3 font-semibold h-auto text-[10px]">Type</TableHead>
                  <TableHead className="text-left py-2.5 px-3 font-semibold h-auto text-[10px]">Size</TableHead>
                  <TableHead className="text-left py-2.5 px-3 font-semibold h-auto text-[10px]">Modified</TableHead>
                  <TableHead className="text-left py-2.5 px-3 font-semibold h-auto text-[10px]">Owner</TableHead>
                  <TableHead className="text-right py-2.5 px-4 font-semibold h-auto text-[10px]">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {mergedFiles.map((file) => (
                  <TableRow key={file.id} className="border-b border-border hover:bg-muted/30 transition-colors">
                    <TableCell className="py-2.5 px-4 font-semibold text-foreground">
                      {file.isFolder ? (
                        <div 
                          className="flex items-center gap-2 cursor-pointer text-primary dark:text-orchid hover:underline"
                          onClick={() => navigateToFolder(file.id, file.name)}
                        >
                          <Folder className="h-4 w-4 shrink-0 fill-primary/15 dark:fill-orchid/20" />
                          <span className="truncate max-w-[200px]" title={file.name}>{file.name}</span>
                        </div>
                      ) : (
                        <div className="flex items-center gap-2">
                          <File className="h-4 w-4 shrink-0 text-muted-foreground" />
                          <span className="truncate max-w-[200px] text-foreground/90" title={file.name}>{file.name}</span>
                        </div>
                      )}
                    </TableCell>
                    <TableCell className="py-2.5 px-3">
                      {file.provider === 'google-drive' ? (
                        <Badge className="bg-sky-500/10 text-sky-700 dark:text-sky-400 border-sky-500/25 text-[10px] font-semibold gap-1">
                          <Cloud className="h-2.5 w-2.5" /> Google Drive
                        </Badge>
                      ) : (
                        <Badge className="bg-orchid-soft text-primary dark:text-orchid border-orchid/25 text-[10px] font-semibold gap-1">
                          <HardDrive className="h-2.5 w-2.5" /> Netgain Storage
                        </Badge>
                      )}
                    </TableCell>
                    <TableCell className="py-2.5 px-3 text-muted-foreground capitalize">
                      {file.isFolder ? 'Folder' : file.name.split('.').pop()?.toUpperCase() || 'File'}
                    </TableCell>
                    <TableCell className="py-2.5 px-3 text-muted-foreground tabular-nums-lining">
                      {file.isFolder ? '-' : `${(file.size / 1024).toFixed(0)} KB`}
                    </TableCell>
                    <TableCell className="py-2.5 px-3 text-muted-foreground">{formatDate(file.modifiedAt)}</TableCell>
                    <TableCell className="py-2.5 px-3 text-muted-foreground truncate max-w-[120px]">{file.owner}</TableCell>
                    
                    {/* Actions */}
                    <TableCell className="py-2.5 px-4 text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          {file.provider === 'google-drive' ? (
                            <>
                              {!isClientSession && file.isFolder && <Button variant="ghost" size="sm" onClick={() => { setActiveItem(file); setRenameName(file.name); setRenameOpen(true) }}><Edit2 className="h-3.5 w-3.5" />Rename</Button>}
                              {canManageSharing && (
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  aria-label="Share / Assign Access"
                                  className="h-7 w-7 text-primary dark:text-orchid hover:bg-primary/10"
                                  title="Share / Assign Access"
                                  onClick={() => openShareModal(file)}
                                >
                                  <Share2 className="h-3.5 w-3.5" />
                                </Button>
                              )}
                              {adminSettings?.enablePreview && !file.isFolder && <Button variant="ghost" size="sm" onClick={()=>setPreviewId(file.id)}>Preview</Button>}
                              {file.webViewLink && (
                                <a href={file.webViewLink} target="_blank" rel="noopener noreferrer">
                                  <Button variant="ghost" size="icon" aria-label="Open in Google Drive" className="h-7 w-7 text-muted-foreground hover:bg-muted" title="Open in Google Drive">
                                    <ExternalLink className="h-3.5 w-3.5" />
                                  </Button>
                                </a>
                              )}
                              {!file.isFolder && (
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  aria-label="Download"
                                  className="h-7 w-7 text-primary dark:text-orchid hover:bg-primary/10"
                                  title="Download"
                                  onClick={() => handleDownloadFile(file)}
                                >
                                  <Download className="h-3.5 w-3.5" />
                                </Button>
                              )}

                              {/* Drive contextual menu (Admin only) */}
                              {!isClientSession && (
                                <DropdownMenu>
                                  <DropdownMenuTrigger asChild>
                                    <Button variant="ghost" size="icon" className="h-7 w-7"><Settings className="h-3.5 w-3.5 text-muted-foreground" /></Button>
                                  </DropdownMenuTrigger>
                                  <DropdownMenuContent align="end" className="text-xs">
                                    {!file.isFolder && (
                                      <DropdownMenuItem onClick={() => handleDownloadFile(file)} className="gap-1.5"><Download className="h-3.5 w-3.5 text-primary dark:text-orchid" /> Download</DropdownMenuItem>
                                    )}
                                    <DropdownMenuItem onClick={() => { setActiveItem(file); setRenameName(file.name); setRenameOpen(true); }} className="gap-1.5"><Edit2 className="h-3.5 w-3.5" /> Rename</DropdownMenuItem>
                                    <DropdownMenuItem onClick={() => { setActiveItem(file); setSelectedMoveDest('root'); setMoveOpen(true); }} className="gap-1.5"><Move className="h-3.5 w-3.5" /> Move</DropdownMenuItem>
                                    <DropdownMenuItem onClick={() => openShareModal(file)} className="gap-1.5"><Share2 className="h-3.5 w-3.5" /> Share/Permissions</DropdownMenuItem>
                                    <DropdownMenuSeparator />
                                    <DropdownMenuItem onClick={() => handleDelete(file)} className="text-red-600 dark:text-red-400 focus:text-red-600 dark:focus:text-destructive gap-1.5"><Trash2 className="h-3.5 w-3.5" /> Delete</DropdownMenuItem>
                                  </DropdownMenuContent>
                                </DropdownMenu>
                              )}
                            </>
                          ) : (
                            /* Internal File actions */
                            <div className="flex items-center justify-end gap-1.5">
                              {!isClientSession && (
                                <Select
                                  value={file.visibility || 'Internal Only'}
                                  onValueChange={(v: any) => handleUpdateInternalVisibility(file, v)}
                                >
                                  <SelectTrigger className="h-7 w-32 text-[10px] bg-background border-input">
                                    <SelectValue />
                                  </SelectTrigger>
                                  <SelectContent>
                                    <SelectItem value="Published to Client" className="text-[10px]">Published to Client</SelectItem>
                                    <SelectItem value="Internal Only" className="text-[10px]">Internal Only</SelectItem>
                                    <SelectItem value="Hidden" className="text-[10px]">Hidden</SelectItem>
                                  </SelectContent>
                                </Select>
                              )}
                              <Button 
                                variant="ghost" 
                                size="icon" 
                                aria-label="Download" 
                                className="h-7 w-7 text-primary dark:text-orchid hover:bg-primary/10" 
                                title="Download"
                                onClick={() => handleDownloadFile(file)}
                              >
                                <Download className="h-3.5 w-3.5" />
                              </Button>
                              {!isClientSession && (
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  aria-label="Delete"
                                  className="h-7 w-7 text-red-600 dark:text-red-400 hover:bg-red-500/10"
                                  title="Delete File"
                                  onClick={() => handleDeleteInternalFile(file)}
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </Button>
                              )}
                            </div>
                          )}
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
          ) : (
            
            /* B. GRID VIEW */
            <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-6 gap-4 p-4">
              {mergedFiles.map((file) => (
                <div 
                  key={file.id} 
                  className="group relative flex flex-col p-4 rounded-xl border border-border bg-muted/20 hover:bg-muted/40 hover:border-primary/25 transition-all text-center justify-between min-h-[140px]"
                >
                  <div className="absolute top-2 right-2">
                    {!isClientSession && file.provider === 'google-drive' ? (
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button variant="ghost" size="icon" className="h-6 w-6 opacity-0 group-hover:opacity-100 transition-opacity"><Settings className="h-3.5 w-3.5" /></Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end" className="text-xs">
                          {!file.isFolder && (
                            <DropdownMenuItem onClick={() => handleDownloadFile(file)} className="gap-1.5"><Download className="h-3.5 w-3.5 text-primary dark:text-orchid" /> Download</DropdownMenuItem>
                          )}
                          <DropdownMenuItem onClick={() => { setActiveItem(file); setRenameName(file.name); setRenameOpen(true); }} className="gap-1.5"><Edit2 className="h-3.5 w-3.5" /> Rename</DropdownMenuItem>
                          <DropdownMenuItem onClick={() => { setActiveItem(file); setSelectedMoveDest('root'); setMoveOpen(true); }} className="gap-1.5"><Move className="h-3.5 w-3.5" /> Move</DropdownMenuItem>
                          <DropdownMenuItem onClick={() => openShareModal(file)} className="gap-1.5"><Share2 className="h-3.5 w-3.5" /> Share</DropdownMenuItem>
                          <DropdownMenuSeparator />
                          <DropdownMenuItem onClick={() => handleDelete(file)} className="text-red-600 dark:text-red-400 focus:text-red-600 dark:focus:text-destructive gap-1.5"><Trash2 className="h-3.5 w-3.5" /> Delete</DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    ) : canManageSharing && file.provider === 'google-drive' ? (
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-6 w-6 opacity-0 group-hover:opacity-100 transition-opacity text-primary dark:text-orchid"
                        title="Share / Assign Access"
                        onClick={() => openShareModal(file)}
                      >
                        <Share2 className="h-3.5 w-3.5" />
                      </Button>
                    ) : !file.isFolder ? (
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-6 w-6 opacity-0 group-hover:opacity-100 transition-opacity text-gold"
                        title="Download"
                        onClick={() => handleDownloadFile(file)}
                      >
                        <Download className="h-3.5 w-3.5" />
                      </Button>
                    ) : null}
                  </div>

                  {file.isFolder ? (
                    <div 
                      className="cursor-pointer flex flex-col items-center gap-2 py-4"
                      onClick={() => navigateToFolder(file.id, file.name)}
                    >
                      <Folder className="h-10 w-10 text-gold fill-gold/20 group-hover:scale-105 transition-transform" />
                      <span className="text-xs font-semibold text-foreground truncate w-full px-1" title={file.name}>{file.name}</span>
                    </div>
                  ) : (
                    <div className="flex flex-col items-center gap-2 py-4">
                      <File className="h-10 w-10 text-muted-foreground group-hover:scale-105 transition-transform" />
                      <span className="text-xs text-muted-foreground truncate w-full px-1" title={file.name}>{file.name}</span>
                    </div>
                  )}

                  <div className="flex items-center justify-between mt-2 pt-2 border-t border-border/40 text-[9px] text-muted-foreground">
                    <span className="flex items-center gap-0.5">
                      {file.provider === 'google-drive' ? <Cloud className="h-2.5 w-2.5 text-blue-400" /> : <HardDrive className="h-2.5 w-2.5 text-gold" />}
                    </span>
                    <span>{file.isFolder ? 'Folder' : `${(file.size / 1024).toFixed(0)} KB`}</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* ── MODALS (CREATE FOLDER, RENAME, MOVE, SHARE) ── */}
      
      {/* Create Folder Modal */}
      <Dialog open={Boolean(previewId)} onOpenChange={open=>{if(!open)setPreviewId('')}}>
        <DialogContent className="max-w-4xl">
          <DialogTitle>Drive preview</DialogTitle>
          <DialogDescription>Google Drive permissions apply. Sign in to the linked Google account if prompted.</DialogDescription>
          {previewId && <iframe title="Drive preview" className="h-[70vh] w-full" src={'https://drive.google.com/file/d/'+encodeURIComponent(previewId)+'/preview'}/>}
        </DialogContent>
      </Dialog>
      <Dialog open={createFolderOpen} onOpenChange={setCreateFolderOpen}>
        <DialogContent className="max-w-xs">
          <DialogHeader>
            <DialogTitle className="text-sm">Create New Folder</DialogTitle>
          </DialogHeader>
          <div className="space-y-1 py-2 text-xs">
            <Label>Folder Name</Label>
            <Input placeholder="Branding Assets" value={newFolderName} onChange={e => setNewFolderName(e.target.value)} />
          </div>
          <DialogFooter className="gap-2">
            <Button variant="outline" size="sm" onClick={() => setCreateFolderOpen(false)}>Cancel</Button>
            <Button variant="gold" size="sm" onClick={handleCreateFolder} disabled={actioning || !newFolderName.trim()}>Create</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Rename Modal */}
      <Dialog open={createWorkspaceOpen} onOpenChange={setCreateWorkspaceOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle>Create workspace folder</DialogTitle><DialogDescription>Create a folder in the connected Google Drive and link it to this project.</DialogDescription></DialogHeader>
          <div className="space-y-4 py-3">
            <div className="space-y-2"><Label htmlFor="workspace-folder-name">Folder name</Label><Input id="workspace-folder-name" maxLength={255} value={workspaceFolderName} onChange={event => setWorkspaceFolderName(event.target.value)} /></div>
            <label className="flex items-start gap-2 text-sm"><input type="checkbox" className="mt-1" checked={includeTemplateSubfolders} onChange={event => setIncludeTemplateSubfolders(event.target.checked)} />Add the standard project subfolders</label>
            <p className="text-xs text-muted-foreground">You can rename the folder later. Choose Cancel to keep this project without a Drive folder.</p>
          </div>
          <DialogFooter><Button variant="outline" onClick={() => setCreateWorkspaceOpen(false)}>Cancel</Button><Button onClick={handleCreateWorkspace} disabled={actioning || !workspaceFolderName.trim()}>{actioning ? 'Creating…' : 'Create folder'}</Button></DialogFooter>
        </DialogContent>
      </Dialog>
      <Dialog open={renameOpen} onOpenChange={setRenameOpen}>
        <DialogContent className="max-w-xs">
          <DialogHeader>
            <DialogTitle className="text-sm">Rename Item</DialogTitle>
          </DialogHeader>
          <div className="space-y-1 py-2 text-xs">
            <Label>New Name</Label>
            <Input placeholder={activeItem?.name} value={renameName} onChange={e => setRenameName(e.target.value)} />
          </div>
          <DialogFooter className="gap-2">
            <Button variant="outline" size="sm" onClick={() => { setRenameOpen(false); setActiveItem(null); }}>Cancel</Button>
            <Button variant="gold" size="sm" onClick={handleRename} disabled={actioning || !renameName.trim()}>Rename</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Move Modal */}
      <Dialog open={moveOpen} onOpenChange={setMoveOpen}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle className="text-sm">Move File / Folder</DialogTitle>
            <DialogDescription className="text-xs">Choose the destination folder inside this project workspace.</DialogDescription>
          </DialogHeader>
          <div className="space-y-2 py-2 text-xs">
            <Label>Select Destination</Label>
            <Select value={selectedMoveDest} onValueChange={setSelectedMoveDest}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="root">Root Project Folder</SelectItem>
                {moveDestinations
                  .filter(f => f.id !== activeItem?.id) // cannot move into itself
                  .map(dest => (
                    <SelectItem key={dest.id} value={dest.id}>{dest.name}</SelectItem>
                  ))}
              </SelectContent>
            </Select>
          </div>
          <DialogFooter className="gap-2">
            <Button variant="outline" size="sm" onClick={() => { setMoveOpen(false); setActiveItem(null); }}>Cancel</Button>
            <Button variant="gold" size="sm" onClick={handleMove} disabled={actioning}>Move Item</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Share Modal */}
      <Dialog open={shareOpen} onOpenChange={(o) => { setShareOpen(o); if (!o) { setActiveItem(null); setShareEmail(''); setSharePermissions([]) } }}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="text-sm flex items-center gap-2">
              <Share2 className="h-4 w-4 text-primary dark:text-orchid" />
              Share &amp; Assign Access{activeItem?.name ? `: ${activeItem.name}` : ''}
            </DialogTitle>
            <DialogDescription className="text-xs">Invite collaborators by email or manage existing Google Drive access permissions.</DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-2 text-xs">
            <div className="space-y-2 rounded-lg border border-border bg-muted/20 p-3">
              <div className="space-y-1">
                <Label>Collaborator Email Address *</Label>
                <Input placeholder="collaborator@company.com" value={shareEmail} onChange={e => setShareEmail(e.target.value)} type="email" />
              </div>
              <div className="space-y-1">
                <Label>Access Role</Label>
                <Select value={shareRole} onValueChange={(v: any) => setShareRole(v)}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Viewer">Viewer (Read-only)</SelectItem>
                    <SelectItem value="Commenter">Commenter</SelectItem>
                    <SelectItem value="Editor">Editor (Write access)</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <Button variant="gold" size="sm" onClick={handleShare} disabled={actioning || !shareEmail.trim()} className="w-full font-semibold">
                {actioning ? <Loader2 className="h-3.5 w-3.5 animate-spin mr-1.5" /> : null}
                Assign Access
              </Button>
            </div>

            <div className="space-y-1.5">
              <Label className="text-[11px] uppercase tracking-wider text-muted-foreground">People With Access</Label>
              {loadingPermissions ? (
                <div className="flex items-center gap-2 py-3 text-muted-foreground">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" /> Loading permissions...
                </div>
              ) : sharePermissions.length === 0 ? (
                <p className="text-[11px] text-muted-foreground italic py-1">No collaborator permissions found yet.</p>
              ) : (
                <div className="max-h-40 overflow-y-auto space-y-1.5 pr-1">
                  {sharePermissions.map((perm) => (
                    <div key={perm.id} className="flex items-center justify-between gap-2 rounded-md border border-border/70 bg-background px-2.5 py-1.5">
                      <div className="min-w-0">
                        <p className="font-medium text-foreground truncate">{perm.displayName || perm.emailAddress || perm.type}</p>
                        {perm.emailAddress && (
                          <p className="text-[10px] text-muted-foreground truncate">{perm.emailAddress}</p>
                        )}
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <Badge variant="outline" className="text-[10px] capitalize">{perm.role}</Badge>
                        {perm.role !== 'owner' && (
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            className="h-6 w-6 text-red-500 hover:bg-red-500/10"
                            title="Remove access"
                            disabled={actioning}
                            onClick={() => handleRemovePermission(perm.id)}
                          >
                            <Trash2 className="h-3 w-3" />
                          </Button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
          <DialogFooter className="gap-2">
            <Button variant="outline" size="sm" onClick={() => { setShareOpen(false); setActiveItem(null); setSharePermissions([]) }}>Done</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Upload File Modal */}
      <Dialog open={uploadModalOpen} onOpenChange={setUploadModalOpen}>
        <DialogContent className="max-h-[calc(100dvh-2rem)] max-w-md grid-cols-[minmax(0,1fr)] grid-rows-[auto_minmax(0,1fr)_auto] gap-0 overflow-hidden border-border bg-card p-0 shadow-2xl sm:max-h-[85dvh]">
          <DialogHeader className="border-b border-border/50 px-4 py-3 pr-12 text-left sm:px-6 sm:pr-12">
            <DialogTitle className="text-sm font-bold text-foreground flex items-start gap-2 leading-snug">
              <Upload className="h-4 w-4 text-gold" /> Upload File to Workspace
            </DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground mt-1">
              Select a file and pick the target folder to organize your workspace files.
            </DialogDescription>
          </DialogHeader>

          <div data-upload-scroll className="min-h-0 min-w-0 space-y-4 overflow-y-auto overscroll-contain px-4 py-3 text-xs sm:px-6 sm:py-4">
            {!driveBatch.length && <FileUpload
              busy={actioning}
              label="Choose a file"
              maxSizeMB={uploadDestination === 'internal' ? 20 : null}
              selectedFiles={selectedUploadFile ? [selectedUploadFile] : []}
              onFilesSelected={files => setSelectedUploadFile(files[0] || null)}
            />}

            {uploadDestination === 'google-drive' && canUploadDrive && adminSettings?.allowFolderUpload && (
              <div className="flex min-w-0 flex-col items-start gap-2">
                <UploadPicker fullWidth directory compact={!driveBatch.length}
                  label={driveBatch.length ? driveBatch.length + ' files selected. Change folder' : 'Choose a folder'}
                  count={driveBatch.length} disabled={actioning} busy={actioning && driveBatch.length > 0}
                  busyLabel={'Uploading folder. ' + driveBatch.length + ' remaining'}
                  onPick={files => { setDriveBatch(files); setSelectedUploadFile(files[0] || null) }}
                />
                {!!driveBatch.length && !actioning && <Button variant="ghost" size="sm"
                  onClick={() => { setDriveBatch([]); setSelectedUploadFile(null) }}>Clear folder</Button>}
              </div>
            )}
            {/* Storage Location */}
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-foreground">Storage Location</Label>
              <Select value={uploadDestination} onValueChange={(v: any) => {if(driveBatch.length){setDriveBatch([]);setSelectedUploadFile(null)} setUploadDestination(v)}}>
                <SelectTrigger className="h-11 min-w-0 text-xs bg-background border-input [&>span]:truncate sm:h-9"><SelectValue /></SelectTrigger>
                <SelectContent className="bg-popover border-border text-xs">
                  <SelectItem value="internal">Netgain Internal Storage</SelectItem>
                  <SelectItem
                    value="google-drive"
                    disabled={!canUploadDrive || !(workspace?.linked && workspace.verified) && !(adminSettings?.autoCreateFolder && workspace?.driveAccessible && (!isClientSession || workspace?.connectionOwnedByUser))}
                  >
                    Google Drive Workspace
                    {workspace?.linked && workspace.verified
                      ? ''
                      : workspace?.driveAccessible && (!isClientSession || workspace?.connectionOwnedByUser)
                        ? ' (Auto-creates folder)'
                        : ' (Not connected)'}
                  </SelectItem>
                </SelectContent>
              </Select>
            </div>

            {workspace && !workspace.linked && !workspace.driveAccessible && (
              <div className="rounded-lg border border-border bg-muted/30 p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <p className="text-[11px] text-muted-foreground">
                  {isClientSession
                    ? 'Google Drive is not connected yet. Connect your Google Drive account in Company Profile to enable Drive uploads.'
                    : 'No Google Drive account is connected yet. Connect Google Drive in Settings → Storage Providers to upload directly to Drive.'}
                </p>
                {!isClientSession ? (
                  <Button type="button" variant="outline" size="sm" asChild className="shrink-0 text-[11px]">
                    <NextLink href="/settings?tab=storage">
                      <Settings className="h-3 w-3 mr-1" />
                      Open Storage Settings
                    </NextLink>
                  </Button>
                ) : (
                  <Button type="button" variant="outline" size="sm" asChild className="shrink-0 text-[11px]">
                    <NextLink href="/client/dashboard?tab=profile">
                      <Cloud className="h-3 w-3 mr-1" />
                      Open Company Profile
                    </NextLink>
                  </Button>
                )}
              </div>
            )}

            {workspace && !workspace.linked && workspace.driveAccessible && isClientSession && !workspace.connectionOwnedByUser && (
              <div className="rounded-lg border border-border bg-muted/30 p-3">
                <p className="text-[11px] text-muted-foreground">
                  This project&apos;s Google Drive folder has not been provisioned yet. Ask your project team to open the Files tab or create the workspace folder.
                </p>
              </div>
            )}

            {uploadDestination === 'internal' && (
              <div className={isClientSession ? "min-w-0" : "grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2"}>
                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold text-foreground">Category</Label>
                  <Select value={uploadCategory} onValueChange={setUploadCategory}>
                    <SelectTrigger className="h-11 min-w-0 text-xs bg-background border-input [&>span]:truncate sm:h-9"><SelectValue /></SelectTrigger>
                    <SelectContent className="bg-popover border-border text-xs">
                      {['Proposal', 'Quotation', 'SOW', 'Agreement', 'Invoice', 'Reports', 'Design', 'Code', 'Manuals', 'Other Documents'].map(c => (
                        <SelectItem key={c} value={c}>{c}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                {!isClientSession && (
                  <div className="space-y-1.5">
                    <Label className="text-xs font-semibold text-foreground">Visibility</Label>
                    <Select value={uploadVisibility} onValueChange={(v: any) => setUploadVisibility(v)}>
                      <SelectTrigger className="h-11 min-w-0 text-xs bg-background border-input [&>span]:truncate sm:h-9"><SelectValue /></SelectTrigger>
                      <SelectContent className="bg-popover border-border text-xs">
                        <SelectItem value="Published to Client">Published to Client</SelectItem>
                        <SelectItem value="Internal Only">Internal Only</SelectItem>
                        <SelectItem value="Hidden">Hidden</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                )}
              </div>
            )}

            {/* Target Folder in Google Drive */}
            {uploadDestination === 'google-drive' && workspace?.linked && workspace.verified && (
              <div className="space-y-1.5 pt-1">
                <div className="flex items-center justify-between">
                  <Label className="text-xs font-semibold text-foreground">Target Folder in Google Drive</Label>
                  {!isClientSession && (
                    <Button
                      type="button"
                      variant="link"
                      size="sm"
                      onClick={() => { setUploadModalOpen(false); setCreateFolderOpen(true); }}
                      className="h-auto p-0 text-[11px] font-semibold text-gold"
                    >
                      + Create New Folder
                    </Button>
                  )}
                </div>
                <Select value={uploadTargetFolderId} onValueChange={setUploadTargetFolderId}>
                  <SelectTrigger className="h-11 min-w-0 text-xs bg-background border-input [&>span]:truncate sm:h-9"><SelectValue placeholder="Select target folder" /></SelectTrigger>
                  <SelectContent className="bg-card border-border text-xs">
                    <SelectItem value="root"><Folder className="inline-block size-4 shrink-0 align-text-bottom" /> Root Workspace Folder ({workspace.folderName || 'Root'})</SelectItem>
                    {moveDestinations.map((f: FileItem) => (
                      <SelectItem key={f.id} value={f.id}><Folder className="inline-block size-4 shrink-0 align-text-bottom" /> {f.name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}
          </div>

          <DialogFooter className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)] gap-2 border-t border-border/50 bg-card px-4 py-3 sm:grid-cols-[auto_auto] sm:justify-end sm:space-x-0 sm:px-6">
            <Button variant="outline" size="sm" className="h-11 w-full text-xs sm:h-9 sm:w-auto" onClick={() => { setUploadModalOpen(false); setSelectedUploadFile(null); setDriveBatch([]); }}>
              Cancel
            </Button>
            <Button variant="gold" size="sm" className="h-11 w-full px-4 text-xs font-bold sm:h-9 sm:w-auto" onClick={handleExecuteUpload} disabled={actioning || !selectedUploadFile}>
              {actioning ? <Loader2 className="h-3.5 w-3.5 animate-spin mr-1.5" /> : null} Upload File
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Link Existing Folder Modal */}
      <Dialog open={linkOpen} onOpenChange={(o) => { setLinkOpen(o); if (!o) { setLinkFolderUrlInput(''); setLinkFolderNameInput('') } }}>
        <DialogContent className="max-w-md bg-card border-border shadow-2xl">
          <DialogHeader className="pb-2 border-b border-border/50">
            <DialogTitle className="text-sm font-bold text-foreground flex items-center gap-2">
              <Link2 className="h-4 w-4 text-gold" /> Link Existing Google Drive Folder
            </DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground mt-1">
              Paste the Google Drive folder URL or raw Folder ID to link or switch workspace folder.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-3 text-xs">
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-foreground">Folder URL or Raw ID *</Label>
              <Input
                placeholder="https://drive.google.com/drive/folders/1aBcD... or folder ID"
                value={linkFolderUrlInput}
                onChange={e => setLinkFolderUrlInput(e.target.value)}
                className="h-9 text-xs bg-background border-input"
              />
              {linkFolderUrlInput && (
                <div className="flex items-center gap-1.5 mt-1.5 p-2 rounded bg-muted/50 border border-border">
                  <span className="text-[11px] text-muted-foreground shrink-0 font-medium">Extracted ID:</span>
                  <span className={`text-[11px] font-mono truncate ${extractedFolderId.length > 10 ? 'text-emerald-600 dark:text-emerald-400' : 'text-destructive'}`}>
                    {extractedFolderId || 'Could not extract — check URL'}
                  </span>
                </div>
              )}
              <span className="text-[10px] text-muted-foreground block mt-1">
                Make sure the folder is shared with your connected Google account before linking.
              </span>
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-foreground">Folder Workspace Name (Optional)</Label>
              <Input
                placeholder={`${projectTitle} Workspace`}
                value={linkFolderNameInput}
                onChange={e => setLinkFolderNameInput(e.target.value)}
                className="h-9 text-xs bg-background border-input"
              />
            </div>
          </div>
          <DialogFooter className="gap-2 pt-2 border-t border-border/50">
            <Button variant="outline" size="sm" className="h-8 text-xs" onClick={() => setLinkOpen(false)}>Cancel</Button>
            <Button variant="gold" size="sm" className="h-8 text-xs font-bold px-4" onClick={() => handleLinkFolder(false)} disabled={actioning || !extractedFolderId || extractedFolderId.length <= 10}>
              {actioning ? <Loader2 className="h-3.5 w-3.5 animate-spin mr-1.5" /> : null} Link Folder
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Relink Folder Modal */}
      <Dialog open={relinkOpen} onOpenChange={(o) => { setRelinkOpen(o); if (!o) { setLinkFolderUrlInput(''); setLinkFolderNameInput('') } }}>
        <DialogContent className="max-w-md bg-card border-border shadow-2xl">
          <DialogHeader className="pb-2 border-b border-border/50">
            <DialogTitle className="text-sm font-bold text-foreground flex items-center gap-2">
              <RefreshCw className="h-4 w-4 text-gold" /> Relink Google Drive Folder
            </DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground mt-1">
              Reconnect or replace the target folder for this project workspace.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-3 text-xs">
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-foreground">Folder URL or Raw ID *</Label>
              <Input
                placeholder="https://drive.google.com/drive/folders/... or folder ID"
                value={linkFolderUrlInput}
                onChange={e => setLinkFolderUrlInput(e.target.value)}
                className="h-9 text-xs bg-background border-input"
              />
              {linkFolderUrlInput && (
                <div className="flex items-center gap-1.5 mt-1.5 p-2 rounded bg-muted/50 border border-border">
                  <span className="text-[11px] text-muted-foreground shrink-0 font-medium">Extracted ID:</span>
                  <span className={`text-[11px] font-mono truncate ${extractedRelinkId.length > 10 ? 'text-emerald-600 dark:text-emerald-400' : 'text-destructive'}`}>
                    {extractedRelinkId || 'Could not extract — check URL'}
                  </span>
                </div>
              )}
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-foreground">Folder Name (Optional)</Label>
              <Input
                placeholder="Google Drive Workspace"
                value={linkFolderNameInput}
                onChange={e => setLinkFolderNameInput(e.target.value)}
                className="h-9 text-xs bg-background border-input"
              />
            </div>
          </div>
          <DialogFooter className="gap-2 pt-2 border-t border-border/50">
            <Button variant="outline" size="sm" className="h-8 text-xs" onClick={() => setRelinkOpen(false)}>Cancel</Button>
            <Button variant="gold" size="sm" className="h-8 text-xs font-bold px-4" onClick={() => handleLinkFolder(true)} disabled={actioning || !extractedRelinkId || extractedRelinkId.length <= 10}>
              {actioning ? <Loader2 className="h-3.5 w-3.5 animate-spin mr-1.5" /> : null} Relink Folder
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ConfirmDialog />
    </div>
  )
}
