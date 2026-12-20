'use client'
import { useState, useEffect, useRef } from 'react'
import { Card, CardContent } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog'
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog'
import { FileUpload } from '@/components/ui/file-upload'
import {
  FolderOpen, Search, Plus, Download, Eye, Edit, Trash2,
  FileText, File, Image, Folder, Filter
} from '@/components/ui/icons'
import { formatDate } from '@/lib/utils'
import { formatFileSize, KB_FOLDERS } from '@/lib/ai-utils'
import { useToast } from '@/hooks/use-toast'
import { supabase, isSupabaseConfigured } from '@/lib/supabase'
import { useUser } from '@/components/user-provider'
import { EmptyState } from '@/components/ui/empty-state'
import type { KnowledgeBaseItem } from '@/lib/ai-types'
import { setCachedData, invalidateCache } from '@/lib/data-cache'
import { PageHeader } from '@/components/ui/page-header'
import { PageLoadState } from '@/components/ui/page-load-state'
import { withPortalLoadDeadline } from '@/lib/portal-load'
import { usePermissions } from '@/hooks/use-permissions'

export default function KnowledgeBasePage() {
  const [items, setItems] = useState<KnowledgeBaseItem[]>([])
  const [loading, setLoading] = useState(true)
  const [loadFailed, setLoadFailed] = useState(false)
  const [loadAttempt, setLoadAttempt] = useState(0)
  const [savingOrganization, setSavingOrganization] = useState(false)
  const organizationWrite = useRef(false)
  const [deleting, setDeleting] = useState(false)
  const [search, setSearch] = useState('')
  const [folderFilter, setFolderFilter] = useState('all')
  const [showUpload, setShowUpload] = useState(false)
  const [deleteId, setDeleteId] = useState<string | null>(null)
  const [uploadedFiles, setUploadedFiles] = useState<File[]>([])
  const [editItem, setEditItem] = useState<KnowledgeBaseItem | null>(null)
  const [folders, setFolders] = useState<string[]>(['Brand Guidelines', 'Development Standards', 'Marketing SOPs', 'Sales SOPs', 'Client Templates', 'Documentation', 'General'])
  const [showManageFolders, setShowManageFolders] = useState(false)
  const [newFolderName, setNewFolderName] = useState('')
  const { toast } = useToast()
  const { user } = useUser()
  const { hasPermission } = usePermissions()
  const isFounder = hasPermission('ai_knowledge', 'manage')

  const [form, setForm] = useState({ title: '', description: '', folder: 'General' as string, tags: '' })

  useEffect(() => {
    let active = true
    async function load() {
      if (!active) return
      setLoading(true)
      setLoadFailed(false)
      if (!isSupabaseConfigured()) {
        setLoadFailed(true)
        setLoading(false)
        return
      }
      void withPortalLoadDeadline(signal =>
        supabase.from('company_settings').select('docs').order('updated_at', { ascending: false }).limit(1).abortSignal(signal).maybeSingle()
      ).then(({ data, error }) => {
        const values = data?.docs?.kbFolders
        if (active && !error && Array.isArray(values)) {
          setFolders(values.filter((value: unknown): value is string => typeof value === 'string' && Boolean(value.trim())))
        }
      }).catch(() => { /* File library remains available with built-in folders. */ })
      try {
        const { data, error } = await withPortalLoadDeadline(signal => supabase.from('ai_knowledge_base').select('*').eq('status', 'active').order('created_at', { ascending: false }).abortSignal(signal))
        if (error || !data) throw new Error('Library read failed.')
        if (active) {
          setItems(data as KnowledgeBaseItem[])
          setCachedData('ai_knowledge_base', data)
        }
      } catch {
        if (active) setLoadFailed(true)
      } finally {
        if (active) setLoading(false)
      }
    }
    queueMicrotask(() => { void load() })
    return () => { active = false }
  }, [loadAttempt])

  const saveFolders = async (updated: string[]) => {
    if (!isFounder || !isSupabaseConfigured() || organizationWrite.current) return false
    organizationWrite.current = true
    setSavingOrganization(true)
    try {
      const { data: settings, error: readError } = await supabase.from('company_settings').select('id, docs')
        .order('updated_at', { ascending: false }).limit(1).maybeSingle()
      if (readError || !settings) throw new Error('Workspace settings are unavailable.')
      const { data: row, error } = await supabase.from('company_settings')
        .update({ docs: { ...settings.docs, kbFolders: updated } }).eq('id', settings.id).select('id').maybeSingle()
      if (error || !row) throw new Error('Workspace settings update was not confirmed.')
      setFolders(updated)
      invalidateCache('admin_settings_bundle')
      invalidateCache('company_settings_shared')
      return true
    } catch {
      toast({ title: 'Could not save folders', description: 'Your changes were not confirmed. Check your settings access and try again.', variant: 'destructive' })
      return false
    } finally {
      organizationWrite.current = false
      setSavingOrganization(false)
    }
  }

  const handleAddFolder = async () => {
    const name = newFolderName.trim()
    if (!name) return
    if (folders.some(value => value.toLowerCase() === name.toLowerCase())) {
      toast({ title: 'Folder already exists', variant: 'destructive' })
      return
    }
    if (await saveFolders([...folders, name])) {
      setNewFolderName('')
      toast({ title: 'Folder added' })
    }
  }

  const handleDeleteFolder = async (name: string) => {
    if (name === 'General') return
    if (items.some(item => item.folder === name)) {
      toast({ title: 'Move existing items first', description: 'This folder still contains items.', variant: 'destructive' })
      return
    }
    if (await saveFolders(folders.filter(value => value !== name))) {
      if (folderFilter === name) setFolderFilter('all')
      toast({ title: 'Folder removed' })
    }
  }

  const filtered = items.filter(item => {
    const matchesSearch = item.title.toLowerCase().includes(search.toLowerCase()) || item.description?.toLowerCase().includes(search.toLowerCase())
    const matchesFolder = folderFilter === 'all' || item.folder === folderFilter
    return matchesSearch && matchesFolder
  })

  const folderCounts = folders.reduce((acc, folder) => {
    acc[folder] = items.filter(i => i.folder === folder).length
    return acc
  }, {} as Record<string, number>)

  const readFileAsDataURL = (file: File): Promise<string> => {
    return new Promise((resolve, reject) => {
      const reader = new FileReader()
      reader.onload = () => typeof reader.result === 'string' && reader.result.startsWith('data:')
        ? resolve(reader.result) : reject(new Error('Could not read the selected file.'))
      reader.onerror = () => reject(new Error('Could not read the selected file.'))
      reader.onabort = () => reject(new Error('Reading the selected file was canceled.'))
      reader.readAsDataURL(file)
    })
  }

  const tagsFromForm = () => form.tags.split(',').map(tag => tag.trim()).filter(Boolean)

  const buildItem = async (file: File | undefined, title: string, index: number): Promise<KnowledgeBaseItem> => ({
    id: `kb-${Date.now()}-${index}`,
    title,
    description: form.description,
    folder: form.folder as KnowledgeBaseItem['folder'],
    file_name: file?.name ?? '',
    file_type: file?.type ?? '',
    file_size: file?.size ?? 0,
    file_url: file ? await readFileAsDataURL(file) : '',
    tags: tagsFromForm(),
    status: 'active',
    created_by: user?.name || '',
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  })

  const handleUpload = async () => {
    if (loading || !isFounder || !isSupabaseConfigured() || (!form.title.trim() && !uploadedFiles.length)) return
    setLoading(true)
    try {
      const newItems = uploadedFiles.length
        ? await Promise.all(uploadedFiles.map((file, index) => buildItem(file, uploadedFiles.length === 1
          ? form.title.trim() || file.name : `${form.title.trim() || 'Document'} - ${file.name}`, index)))
        : [await buildItem(undefined, form.title.trim(), 0)]
      const { error } = await supabase.from('ai_knowledge_base').insert(newItems)
      if (error) throw new Error('Document creation was not confirmed.')
      const updated = [...newItems, ...items]
      setItems(updated)
      setCachedData('ai_knowledge_base', updated)
      setShowUpload(false)
      setUploadedFiles([])
      setForm({ title: '', description: '', folder: 'General', tags: '' })
      toast({ title: `${newItems.length} document(s) added` })
    } catch (error) {
      toast({ title: 'Could not add documents', description: error instanceof Error ? error.message : 'Please try again.', variant: 'destructive' })
    } finally {
      setLoading(false)
    }
  }

  const handleDelete = async () => {
    if (!deleteId || deleting || !isFounder || !isSupabaseConfigured()) return
    setDeleting(true)
    try {
      const { data, error } = await supabase.from('ai_knowledge_base').delete().eq('id', deleteId).select('id').maybeSingle()
      if (error || !data) throw new Error('Deletion was not confirmed.')
      const updated = items.filter(item => item.id !== deleteId)
      setItems(updated)
      setCachedData('ai_knowledge_base', updated)
      setDeleteId(null)
      toast({ title: 'Document removed' })
    } catch {
      toast({ title: 'Could not remove document', description: 'Nothing was removed from this view. Try again or reload to verify.', variant: 'destructive' })
    } finally {
      setDeleting(false)
    }
  }

  const handleDownload = (item: KnowledgeBaseItem) => {
    if (item.file_url && /^(?:https?:\/\/|data:[^,]*;base64,)/i.test(item.file_url)) {
      const link = document.createElement('a')
      link.href = item.file_url
      link.target = '_blank'
      link.rel = 'noopener noreferrer'
      link.download = item.file_name || `${item.title}`
      document.body.appendChild(link)
      link.click()
      document.body.removeChild(link)
      toast({ title: 'Download requested', description: item.file_name || item.title })
    } else {
      toast({ 
        title: 'Download Failed', 
        description: 'No file associated with this document.', 
        variant: 'destructive' 
      })
    }
  }

  const handleSaveEdit = async () => {
    if (loading || !editItem || !form.title.trim() || !isFounder || !isSupabaseConfigured()) return
    setLoading(true)
    try {
      const files = await Promise.all(uploadedFiles.map((file, index) => buildItem(file,
        uploadedFiles.length > 1 ? `${form.title.trim()} - ${file.name}` : form.title.trim(), index)))
      const first = files[0]
      const extraItems = files.slice(1)
      const changes = {
        title: first?.title ?? form.title.trim(),
        description: form.description,
        folder: form.folder as KnowledgeBaseItem['folder'],
        file_name: first?.file_name ?? editItem.file_name,
        file_type: first?.file_type ?? editItem.file_type,
        file_size: first?.file_size ?? editItem.file_size,
        file_url: first?.file_url ?? editItem.file_url,
        tags: tagsFromForm(),
        updated_at: new Date().toISOString(),
      }
      const { data, error } = await supabase.from('ai_knowledge_base').update(changes).eq('id', editItem.id).select('id').maybeSingle()
      if (error || !data) throw new Error('The edit was not confirmed.')
      let nextItems = items.map(item => item.id === editItem.id ? { ...item, ...changes } : item)
      let extraSaved = extraItems.length === 0
      if (extraItems.length) {
        try {
          const result = await supabase.from('ai_knowledge_base').insert(extraItems)
          extraSaved = !result.error
          if (extraSaved) nextItems = [...extraItems, ...nextItems]
        } catch { /* The original edit was confirmed. */ }
      }
      setItems(nextItems)
      setCachedData('ai_knowledge_base', nextItems)
      setEditItem(null)
      setUploadedFiles([])
      if (extraSaved) toast({ title: 'Document updated', description: extraItems.length ? `${extraItems.length} additional document(s) added.` : undefined })
      else toast({ title: 'Original updated; extra files not confirmed', description: 'Refresh the library before uploading those files separately.', variant: 'destructive' })
    } catch (error) {
      toast({ title: 'Could not update document', description: error instanceof Error ? error.message : 'Please try again.', variant: 'destructive' })
    } finally {
      setLoading(false)
    }
  }

  const getFileIcon = (type: string) => {
    if (type?.includes('pdf') || type?.includes('doc')) return FileText
    if (type?.includes('image')) return Image
    return File
  }

  const getFolderColor = (folder: string) => {
    const colors: Record<string, string> = {
      'Brand Guidelines': 'text-pink-400 bg-pink-500/10',
      'Development Standards': 'text-violet-400 bg-violet-500/10',
      'Marketing SOPs': 'text-emerald-400 bg-emerald-500/10',
      'Sales SOPs': 'text-amber-400 bg-amber-500/10',
      'Client Templates': 'text-cyan-400 bg-cyan-500/10',
      'Documentation': 'text-blue-400 bg-blue-500/10',
      'General': 'text-gray-400 bg-gray-500/10',
    }
    return colors[folder] || colors.General
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Knowledge Base"
        description="Company documents, SOPs, templates, and brand guidelines."
        breadcrumbs={[
          { label: 'AI Studio', href: '/ai-hub' },
          { label: 'Knowledge Base' }
        ]}
        primaryAction={isFounder && !loading && !loadFailed ? {
          label: 'Add Document',
          onClick: () => setShowUpload(true),
          icon: Plus,
          variant: 'gold'
        } : undefined}
        secondaryActions={isFounder && !loading && !loadFailed ? (
          <Button variant="outline" size="sm" onClick={() => setShowManageFolders(true)} className="h-9 gap-1.5">
            Manage Folders
          </Button>
        ) : undefined}
      />

      {/* Folder Tabs */}
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={() => setFolderFilter('all')}
          className={`flex items-center gap-1.5 h-8 text-xs px-3 ${folderFilter === 'all' ? 'bg-primary/10 text-primary border-primary/40 font-semibold hover:bg-primary/15 hover:text-primary' : 'bg-card border-border text-muted-foreground hover:text-foreground'}`}
        >
          <Folder className="h-3 w-3" />All ({items.length})
        </Button>
        {folders.map(folder => (
          <Button
            key={folder}
            type="button"
            size="sm"
            variant="outline"
            onClick={() => setFolderFilter(folder)}
            className={`flex items-center gap-1.5 h-8 text-xs px-3 ${folderFilter === folder ? 'bg-primary/10 text-primary border-primary/40 font-semibold hover:bg-primary/15 hover:text-primary' : 'bg-card border-border text-muted-foreground hover:text-foreground'}`}
          >
            <Folder className="h-3 w-3" />{folder}{!loading && !loadFailed && ` (${folderCounts[folder] || 0})`}
          </Button>
        ))}
      </div>

      <div className="relative">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
        <Input className="pl-9" placeholder="Search documents..." value={search} onChange={e => setSearch(e.target.value)} />
      </div>

      {/* Documents List */}
      {loading || loadFailed ? <PageLoadState label="knowledge documents" failed={loadFailed} onRetry={() => setLoadAttempt(n => n + 1)} /> : filtered.length === 0 ? (
        <EmptyState
          icon={FolderOpen}
          title="No AI Knowledge Base Documents"
          description={isFounder ? "There are no reference documents yet. Add company guides, SOPs, or templates." : "No documents are available in the repository yet."}
          action={isFounder ? {
            label: "Add Document",
            onClick: () => { setForm({ title: '', folder: 'General', description: '', tags: '' }); setUploadedFiles([]); setShowUpload(true) },
            icon: Plus
          } : undefined}
        />
      ) : (
        <div className="space-y-2">
          {filtered.map(item => {
            const Icon = getFileIcon(item.file_type)
            return (
              <Card key={item.id} className="ai-card ai-card-glow group">
                <CardContent className="p-4 flex flex-wrap items-center gap-3 sm:flex-nowrap sm:gap-4">
                  <div className={`h-10 w-10 rounded-lg flex items-center justify-center shrink-0 ${getFolderColor(item.folder)}`}>
                    <Icon className="h-5 w-5" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <h3 className="text-sm font-semibold truncate">{item.title}</h3>
                    <div className="flex flex-wrap items-center gap-2 mt-0.5">
                      <span className="text-[10px] text-muted-foreground">{item.folder}</span>
                      {item.file_name && <span className="text-[10px] text-muted-foreground [overflow-wrap:anywhere]">· {item.file_name}</span>}
                      {item.file_size > 0 && <span className="text-[10px] text-muted-foreground">· {formatFileSize(item.file_size)}</span>}
                      <span className="text-[10px] text-muted-foreground">· {formatDate(item.created_at)}</span>
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    <Button 
                      variant="ghost" 
                      size="icon" 
                      className="h-7 w-7 text-muted-foreground hover:text-foreground" 
                      onClick={() => handleDownload(item)}
                      aria-label="Download document"
                      disabled={!item.file_url}
                      title={item.file_url ? "Download" : "No file attached"}
                    >
                      <Download className="h-3.5 w-3.5" />
                    </Button>
                    {isFounder && (
                      <>
                        <Button 
                          variant="ghost" 
                          size="icon" 
                          className="h-7 w-7 text-muted-foreground hover:text-foreground" 
                          onClick={() => {
                            setForm({
                              title: item.title,
                              description: item.description || '',
                              folder: item.folder,
                              tags: item.tags ? item.tags.join(', ') : ''
                            })
                            setUploadedFiles([])
                            setEditItem(item)
                          }} 
                          aria-label="Edit document"
                          title="Edit"
                        >
                          <Edit className="h-3.5 w-3.5" />
                        </Button>
                        <Button variant="ghost" size="icon" aria-label="Delete" className="h-7 w-7 text-red-400 hover:text-red-400" onClick={() => setDeleteId(item.id)} title="Delete">
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </>
                    )}
                  </div>
                </CardContent>
              </Card>
            )
          })}
        </div>
      )}

      {/* Upload Dialog */}
      <Dialog open={showUpload} onOpenChange={setShowUpload}>
        <DialogContent className="max-w-xl">
          <DialogHeader><DialogTitle>Add to Knowledge Base</DialogTitle></DialogHeader>
          <div className="space-y-4 py-2">
            <div className="space-y-1"><Label>Title *</Label><Input placeholder="e.g. Brand Guidelines v3" value={form.title} onChange={e => setForm({...form, title: e.target.value})} /></div>
            <div className="space-y-1"><Label>Description</Label><Textarea className="h-16 resize-none" placeholder="Brief description..." value={form.description} onChange={e => setForm({...form, description: e.target.value})} /></div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-1"><Label>Folder</Label><Select value={form.folder} onValueChange={v => setForm({...form, folder: v})}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>{folders.map(f => <SelectItem key={f} value={f}>{f}</SelectItem>)}</SelectContent></Select></div>
              <div className="space-y-1"><Label>Tags</Label><Input placeholder="sop, brand, v3" value={form.tags} onChange={e => setForm({...form, tags: e.target.value})} /></div>
            </div>
            <FileUpload
              busy={loading} selectedFiles={uploadedFiles}
                accept=".pdf,.doc,.docx,.txt,.md,.xlsx,.pptx,.png,.jpg,.jpeg"
              label="Upload Document(s)"
              description="PDF, DOCX, Excel, Images, and more"
              multiple={true}
              onFilesSelected={files => setUploadedFiles(files)}
            />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowUpload(false)}>Cancel</Button>
            <Button variant="gold" onClick={handleUpload} disabled={loading || (!form.title && uploadedFiles.length === 0)}>Add Document</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Edit Dialog */}
      <Dialog open={!!editItem} onOpenChange={open => { if(!open) { setEditItem(null); setUploadedFiles([]); } }}>
        <DialogContent className="max-w-xl max-h-[85vh] overflow-y-auto">
          <DialogHeader><DialogTitle>Edit Document Details</DialogTitle></DialogHeader>
          <div className="space-y-4 py-2">
            <div className="space-y-1"><Label>Title *</Label><Input value={form.title} onChange={e => setForm({...form, title: e.target.value})} /></div>
            <div className="space-y-1"><Label>Description</Label><Textarea className="h-16 resize-none" value={form.description} onChange={e => setForm({...form, description: e.target.value})} /></div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-1"><Label>Folder</Label><Select value={form.folder} onValueChange={v => setForm({...form, folder: v})}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>{folders.map(f => <SelectItem key={f} value={f}>{f}</SelectItem>)}</SelectContent></Select></div>
              <div className="space-y-1"><Label>Tags (comma-separated)</Label><Input value={form.tags} onChange={e => setForm({...form, tags: e.target.value})} /></div>
            </div>
            
            <div className="border-t border-border pt-3 mt-3">
              <p className="text-xs font-semibold text-gold mb-2 uppercase tracking-wide">Document File</p>
              {editItem?.file_name ? (
                <p className="text-xs text-muted-foreground mb-3">
                  Current file: <span className="font-medium text-foreground">{editItem.file_name}</span> ({formatFileSize(editItem.file_size)})
                </p>
              ) : (
                <p className="text-xs text-muted-foreground mb-3">No file attached.</p>
              )}
              
              <FileUpload
                busy={loading} selectedFiles={uploadedFiles}
                accept=".pdf,.doc,.docx,.txt,.md,.xlsx,.pptx,.png,.jpg,.jpeg"
                label="Upload Replacement Document(s)"
                description="Optional - drag & drop file(s) to replace/add documents"
                multiple={true}
                onFilesSelected={files => setUploadedFiles(files)}
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => { setEditItem(null); setUploadedFiles([]); }}>Cancel</Button>
            <Button variant="gold" disabled={loading} onClick={handleSaveEdit}>Save Changes</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete Confirmation */}
      <AlertDialog open={!!deleteId} onOpenChange={open => !open && setDeleteId(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remove Document?</AlertDialogTitle>
            <AlertDialogDescription>This will permanently remove the document from the knowledge base.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction className="bg-destructive hover:bg-destructive/90 text-destructive-foreground" disabled={deleting} onClick={event => { event.preventDefault(); void handleDelete() }}>Remove</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      {/* Manage Folders Dialog */}
      <Dialog open={showManageFolders} onOpenChange={setShowManageFolders}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Manage Knowledge Base Folders</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div className="flex gap-2">
              <Input
                placeholder="New Folder Name"
                value={newFolderName}
                onChange={e => setNewFolderName(e.target.value)}
              />
              <Button variant="gold" size="sm" disabled={savingOrganization} onClick={handleAddFolder}>
                Add
              </Button>
            </div>
            <div className="border rounded-lg border-border p-3 max-h-[300px] overflow-y-auto space-y-2">
              <p className="text-[10px] font-semibold text-muted-foreground uppercase">Existing Folders</p>
              {folders.map(folder => (
                <div key={folder} className="flex items-center justify-between py-1 border-b border-border last:border-0">
                  <span className="text-sm">{folder}</span>
                  {folder !== 'General' && (
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-7 w-7 text-red-400 hover:text-red-400"
                      disabled={savingOrganization} onClick={() => handleDeleteFolder(folder)}
                      title="Delete Folder"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  )}
                </div>
              ))}
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowManageFolders(false)}>Close</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
