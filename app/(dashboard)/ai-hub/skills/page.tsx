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
import { Badge } from '@/components/ui/badge'
import { FileUpload } from '@/components/ui/file-upload'
import { VersionTimeline } from '@/components/ui/version-timeline'
import {
  Sparkles, Search, Plus, Download, Eye, Edit, Trash2, Archive,
  Tag, Clock, Cpu, BarChart3, Upload, History, ChevronDown, Filter
} from '@/components/ui/icons'
import { formatDate, generateDocId } from '@/lib/utils'
import { formatFileSize, SKILL_CATEGORIES } from '@/lib/ai-utils'
import { useToast } from '@/hooks/use-toast'
import { supabase, isSupabaseConfigured } from '@/lib/supabase'
import { useUser } from '@/components/user-provider'
import { EmptyState } from '@/components/ui/empty-state'
import type { Skill, SkillVersion } from '@/lib/ai-types'
import { setCachedData, invalidateCache } from '@/lib/data-cache'
import { PageHeader } from '@/components/ui/page-header'
import { PageLoadState } from '@/components/ui/page-load-state'
import { withPortalLoadDeadline } from '@/lib/portal-load'
import { usePermissions } from '@/hooks/use-permissions'

export default function SkillsLibraryPage() {
  const [skills, setSkills] = useState<Skill[]>([])
  const [loading, setLoading] = useState(true)
  const [loadFailed, setLoadFailed] = useState(false)
  const [loadAttempt, setLoadAttempt] = useState(0)
  const [savingOrganization, setSavingOrganization] = useState(false)
  const organizationWrite = useRef(false)
  const [deleting, setDeleting] = useState(false)
  const [search, setSearch] = useState('')
  const [categoryFilter, setCategoryFilter] = useState('all')
  const [showCreate, setShowCreate] = useState(false)
  const [editSkill, setEditSkill] = useState<Skill | null>(null)
  const [deleteId, setDeleteId] = useState<string | null>(null)
  const [historySkill, setHistorySkill] = useState<Skill | null>(null)
  const [versions, setVersions] = useState<SkillVersion[]>([])
  const [versionLoading, setVersionLoading] = useState(false)
  const [versionFailed, setVersionFailed] = useState(false)
  const versionRequest = useRef(0)
  const [uploadedFiles, setUploadedFiles] = useState<File[]>([])
  const [newVersion, setNewVersion] = useState('')
  const [editReleaseNotes, setEditReleaseNotes] = useState('')
  const [categories, setCategories] = useState<string[]>(['Marketing', 'PRD', 'SEO', 'Proposal', 'Sales', 'Website Audit', 'AI Automation', 'Custom'])
  const [showManageCategories, setShowManageCategories] = useState(false)
  const [newCategoryName, setNewCategoryName] = useState('')
  const { toast } = useToast()
  const { user } = useUser()
  const { hasPermission } = usePermissions()
  const isFounder = hasPermission('ai_skills', 'manage')

  const [form, setForm] = useState({
    name: '', description: '', category: 'Custom' as string,
    compatible_ai: 'Claude', compatible_version: 'Claude 3.5+', release_notes: ''
  })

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
        const values = data?.docs?.skillCategories
        if (active && !error && Array.isArray(values)) {
          setCategories(values.filter((value: unknown): value is string => typeof value === 'string' && Boolean(value.trim())))
        }
      }).catch(() => { /* File library remains available with built-in categories. */ })
      try {
        const { data, error } = await withPortalLoadDeadline(signal => supabase.from('ai_skills').select('*').order('created_at', { ascending: false }).abortSignal(signal))
        if (error || !data) throw new Error('Library read failed.')
        if (active) {
          setSkills(data as Skill[])
          setCachedData('ai_skills', data)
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

  const saveCategories = async (updated: string[]) => {
    if (!isFounder || !isSupabaseConfigured() || organizationWrite.current) return false
    organizationWrite.current = true
    setSavingOrganization(true)
    try {
      const { data: settings, error: readError } = await supabase.from('company_settings').select('id, docs')
        .order('updated_at', { ascending: false }).limit(1).maybeSingle()
      if (readError || !settings) throw new Error('Workspace settings are unavailable.')
      const { data: row, error } = await supabase.from('company_settings')
        .update({ docs: { ...settings.docs, skillCategories: updated } }).eq('id', settings.id).select('id').maybeSingle()
      if (error || !row) throw new Error('Workspace settings update was not confirmed.')
      setCategories(updated)
      invalidateCache('admin_settings_bundle')
      invalidateCache('company_settings_shared')
      return true
    } catch {
      toast({ title: 'Could not save categories', description: 'Your changes were not confirmed. Check your settings access and try again.', variant: 'destructive' })
      return false
    } finally {
      organizationWrite.current = false
      setSavingOrganization(false)
    }
  }

  const handleAddCategory = async () => {
    const name = newCategoryName.trim()
    if (!name) return
    if (categories.some(value => value.toLowerCase() === name.toLowerCase())) {
      toast({ title: 'Category already exists', variant: 'destructive' })
      return
    }
    if (await saveCategories([...categories, name])) {
      setNewCategoryName('')
      toast({ title: 'Category added' })
    }
  }

  const handleDeleteCategory = async (name: string) => {
    if (name === 'Custom') return
    if (skills.some(item => item.category === name)) {
      toast({ title: 'Move existing items first', description: 'This category still contains items.', variant: 'destructive' })
      return
    }
    if (await saveCategories(categories.filter(value => value !== name))) {
      if (categoryFilter === name) setCategoryFilter('all')
      toast({ title: 'Category removed' })
    }
  }

  const filtered = skills.filter(s => {
    const matchesSearch = s.name.toLowerCase().includes(search.toLowerCase()) || s.description?.toLowerCase().includes(search.toLowerCase())
    const matchesCategory = categoryFilter === 'all' || s.category === categoryFilter
    return matchesSearch && matchesCategory
  })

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

  const getNextVersion = (current: string) => {
    if (!current) return '1.1.0'
    const parts = current.split('.')
    if (parts.length === 3) {
      const major = parseInt(parts[0], 10)
      const minor = parseInt(parts[1], 10)
      const patch = parseInt(parts[2], 10)
      if (!isNaN(minor)) {
        return `${major}.${minor + 1}.0`
      }
    }
    return current + '.1'
  }

  const handleCreate = async () => {
    if (loading || !isFounder || !isSupabaseConfigured() || (!form.name.trim() && !uploadedFiles.length)) return
    setLoading(true)
    try {
      const files = uploadedFiles.length ? uploadedFiles : [undefined]
      const newSkills: Skill[] = await Promise.all(files.map(async (file, index) => ({
        id: `skill-${Date.now()}-${index}`,
        name: files.length === 1 ? form.name.trim() || file?.name.replace(/\.skill$/i, '') || '' : `${form.name.trim() || 'Skill'} - ${file?.name.replace(/\.skill$/i, '')}`,
        description: form.description,
        category: form.category as Skill['category'],
        current_version: '1.0.0',
        compatible_ai: form.compatible_ai,
        compatible_version: form.compatible_version,
        file_name: file?.name ?? '',
        file_size: file?.size ?? 0,
        file_url: file ? await readFileAsDataURL(file) : '',
        downloads: 0,
        status: 'active',
        created_by: user?.name || '',
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      })))
      const { error } = await supabase.from('ai_skills').insert(newSkills)
      if (error) throw new Error('Skill creation was not confirmed.')
      let historySaved = false
      try {
        const result = await supabase.from('ai_skill_versions').insert(newSkills.map(skill => ({
          id: `sv-${skill.id}`, skill_id: skill.id, version: '1.0.0',
          release_notes: form.release_notes || 'Initial release',
          file_name: skill.file_name, file_size: skill.file_size, file_url: skill.file_url,
          status: 'active', created_by: user?.name || '',
        })))
        historySaved = !result.error
      } catch { /* The skills were confirmed even if history could not be written. */ }
      const updated = [...newSkills, ...skills]
      setSkills(updated)
      setCachedData('ai_skills', updated)
      setShowCreate(false)
      setUploadedFiles([])
      setForm({ name: '', description: '', category: 'Custom', compatible_ai: 'Claude', compatible_version: 'Claude 3.5+', release_notes: '' })
      if (historySaved) toast({ title: `${newSkills.length} skill(s) published` })
      else toast({ title: 'Skills published; version history not confirmed', description: 'The skills are in the library. Do not publish them again to recover history.', variant: 'destructive' })
    } catch (error) {
      toast({ title: 'Could not publish skills', description: error instanceof Error ? error.message : 'Please try again.', variant: 'destructive' })
    } finally {
      setLoading(false)
    }
  }

  const handleDelete = async () => {
    if (!deleteId || deleting || !isFounder || !isSupabaseConfigured()) return
    setDeleting(true)
    try {
      const { data, error } = await supabase.from('ai_skills').delete().eq('id', deleteId).select('id').maybeSingle()
      if (error || !data) throw new Error('Deletion was not confirmed.')
      const updated = skills.filter(item => item.id !== deleteId)
      setSkills(updated)
      setCachedData('ai_skills', updated)
      setDeleteId(null)
      toast({ title: 'Skill removed' })
    } catch {
      toast({ title: 'Could not remove skill', description: 'Nothing was removed from this view. Try again or reload to verify.', variant: 'destructive' })
    } finally {
      setDeleting(false)
    }
  }

  const handleDownload = async (skill: Pick<Skill, 'id' | 'name' | 'file_url' | 'file_name' | 'downloads'>) => {
    if (!skill.file_url || !/^(?:https?:\/\/|data:[^,]*;base64,)/i.test(skill.file_url)) {
      toast({ title: 'Download unavailable', description: 'No downloadable file is attached to this skill version.', variant: 'destructive' })
      return
    }
    const link = document.createElement('a')
    link.href = skill.file_url
    link.target = '_blank'
    link.rel = 'noopener noreferrer'
    link.download = skill.file_name || `${skill.name}.skill`
    document.body.appendChild(link)
    link.click()
    link.remove()
    toast({ title: 'Download requested', description: skill.file_name || `${skill.name}.skill` })
    if (!skill.id || !isSupabaseConfigured()) return
    const downloads = (skill.downloads || 0) + 1
    try {
      const { data, error } = await supabase.from('ai_skills').update({ downloads }).eq('id', skill.id)
        .eq('downloads', skill.downloads || 0).select('id').maybeSingle()
      if (!error && data) {
        const updated = skills.map(item => item.id === skill.id ? { ...item, downloads } : item)
        setSkills(updated)
        setCachedData('ai_skills', updated)
      }
    } catch { /* Counting is optional; don't interrupt the download. */ }
  }

  const loadVersions = async (skill: Skill) => {
    const request = ++versionRequest.current
    setHistorySkill(skill)
    setVersions([])
    setVersionFailed(false)
    setVersionLoading(true)
    try {
      if (!isSupabaseConfigured()) throw new Error('Version history is unavailable.')
      const { data, error } = await withPortalLoadDeadline(signal =>
        supabase.from('ai_skill_versions').select('*').eq('skill_id', skill.id).order('created_at', { ascending: false }).abortSignal(signal))
      if (error || !data) throw new Error('Version history could not be loaded.')
      if (request === versionRequest.current) setVersions(data as SkillVersion[])
    } catch {
      if (request === versionRequest.current) setVersionFailed(true)
    } finally {
      if (request === versionRequest.current) setVersionLoading(false)
    }
  }

  const getCategoryColor = (cat: string) => {
    const colors: Record<string, string> = {
      Marketing: 'bg-pink-500/10 text-pink-400', PRD: 'bg-violet-500/10 text-violet-400',
      SEO: 'bg-green-500/10 text-green-400', Proposal: 'bg-blue-500/10 text-blue-400',
      Sales: 'bg-amber-500/10 text-amber-400', 'Website Audit': 'bg-cyan-500/10 text-cyan-400',
      'AI Automation': 'bg-indigo-500/10 text-indigo-400', Custom: 'bg-gray-500/10 text-gray-400',
    }
    return colors[cat] || colors.Custom
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Skills Library"
        description="Official Claude Skills for AI-powered document generation."
        breadcrumbs={[
          { label: 'AI Studio', href: '/ai-hub' },
          { label: 'Skills Library' }
        ]}
        primaryAction={isFounder && !loading && !loadFailed ? {
          label: 'Upload Skill',
          onClick: () => setShowCreate(true),
          icon: Plus,
          variant: 'gold'
        } : undefined}
        secondaryActions={isFounder && !loading && !loadFailed ? (
          <Button variant="outline" size="sm" onClick={() => setShowManageCategories(true)} className="h-9 gap-1.5">
            Manage Categories
          </Button>
        ) : undefined}
      />

      {/* Filters */}
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input className="pl-9" placeholder="Search skills..." value={search} onChange={e => setSearch(e.target.value)} />
        </div>
        <Select value={categoryFilter} onValueChange={setCategoryFilter}>
          <SelectTrigger className="w-full sm:w-[180px]">
            <Filter className="h-3.5 w-3.5 mr-2 text-muted-foreground" />
            <SelectValue placeholder="All Categories" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Categories</SelectItem>
            {categories.map(cat => <SelectItem key={cat} value={cat}>{cat}</SelectItem>)}
          </SelectContent>
        </Select>
      </div>

      {/* Skills Grid */}
      {loadFailed ? <PageLoadState label="skills" failed onRetry={() => setLoadAttempt(n => n + 1)} /> : loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {[1,2,3].map(i => (
            <Card key={i} className="ai-card"><CardContent className="p-5 space-y-3">
              <div className="h-5 w-32 bg-muted rounded animate-pulse" />
              <div className="h-3 w-full bg-muted rounded animate-pulse" />
              <div className="h-3 w-2/3 bg-muted rounded animate-pulse" />
            </CardContent></Card>
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={Sparkles}
          title="No AI Skills Found"
          description={isFounder ? 'Upload your first Claude Skill to configure AI capabilities.' : 'No custom AI skills have been published yet.'}
          action={isFounder ? {
            label: "Create Skill",
            onClick: () => { setForm({ name: '', description: '', category: 'Custom', compatible_ai: 'Claude 3.5 Sonnet', compatible_version: '1.0', release_notes: '' }); setUploadedFiles([]); setShowCreate(true) },
            icon: Plus
          } : undefined}
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filtered.map(skill => (
            <Card key={skill.id} className="ai-card ai-card-glow group">
              <CardContent className="p-5">
                {/* Header */}
                <div className="flex items-start justify-between gap-2 mb-3">
                  <div className="flex items-center gap-2.5">
                    <div className="h-9 w-9 rounded-lg bg-gold/10 flex items-center justify-center shrink-0">
                      <Sparkles className="h-4.5 w-4.5 text-gold" />
                    </div>
                    <div>
                      <h3 className="text-sm font-semibold leading-tight">{skill.name}</h3>
                      <span className={`text-[10px] font-medium px-1.5 py-0.5 rounded-full mt-0.5 inline-block ${getCategoryColor(skill.category)}`}>
                        {skill.category}
                      </span>
                    </div>
                  </div>
                  <Badge variant="outline" className="text-[10px] shrink-0">v{skill.current_version}</Badge>
                </div>

                {/* Description */}
                <p className="text-xs text-muted-foreground leading-relaxed mb-3 line-clamp-2">
                  {skill.description || 'No description provided.'}
                </p>

                {/* Meta */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2 text-[10px] text-muted-foreground mb-4">
                  <div className="flex items-center gap-1"><Cpu className="h-3 w-3" />{skill.compatible_ai}</div>
                  <div className="flex items-center gap-1"><Tag className="h-3 w-3" />{skill.compatible_version}</div>
                  <div className="flex items-center gap-1"><Download className="h-3 w-3" />{skill.downloads} downloads</div>
                  <div className="flex items-center gap-1"><Clock className="h-3 w-3" />{formatDate(skill.created_at)}</div>
                </div>

                {/* Actions */}
                <div className="flex items-center gap-2 pt-3 border-t border-border">
                  <Button variant="gold" size="sm" className="flex-1 h-8 text-xs gap-1.5" onClick={() => handleDownload(skill)} disabled={!skill.file_url} title={skill.file_url ? "Download skill" : "No file attached"}>
                    <Download className="h-3 w-3" />Download
                  </Button>
                  <Button variant="ghost" size="icon" aria-label="Version History" className="h-8 w-8 text-muted-foreground hover:text-foreground" onClick={() => loadVersions(skill)} title="Version History">
                    <History className="h-3.5 w-3.5" />
                  </Button>
                  {isFounder && (
                    <>
                      <Button variant="ghost" size="icon" aria-label="Edit" className="h-8 w-8 text-muted-foreground hover:text-foreground" onClick={() => {
                        setForm({ 
                          name: skill.name, 
                          description: skill.description || '', 
                          category: skill.category, 
                          compatible_ai: skill.compatible_ai || '', 
                          compatible_version: skill.compatible_version || '', 
                          release_notes: '' 
                        }); 
                        setUploadedFiles([]);
                        setNewVersion(getNextVersion(skill.current_version));
                        setEditReleaseNotes('');
                        setEditSkill(skill); 
                      }} title="Edit">
                        <Edit className="h-3.5 w-3.5" />
                      </Button>
                      <Button variant="ghost" size="icon" aria-label="Delete" className="h-8 w-8 text-red-400 hover:text-red-400" onClick={() => setDeleteId(skill.id)} title="Delete">
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </>
                  )}
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {/* Create/Upload Dialog */}
      <Dialog open={showCreate} onOpenChange={setShowCreate}>
        <DialogContent className="max-w-xl max-h-[85vh] overflow-y-auto">
          <DialogHeader><DialogTitle>Upload New Skill</DialogTitle></DialogHeader>
          <div className="space-y-4 py-2">
            <div className="space-y-1"><Label>Skill Name *</Label><Input placeholder="e.g. Marketing Strategy Generator" value={form.name} onChange={e => setForm({...form, name: e.target.value})} /></div>
            <div className="space-y-1"><Label>Description</Label><Textarea className="h-16 resize-none" placeholder="What does this skill do?" value={form.description} onChange={e => setForm({...form, description: e.target.value})} /></div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-1"><Label>Category</Label><Select value={form.category} onValueChange={v => setForm({...form, category: v})}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>{categories.map(c => <SelectItem key={c} value={c}>{c}</SelectItem>)}</SelectContent></Select></div>
              <div className="space-y-1"><Label>Compatible AI</Label><Input value={form.compatible_ai} onChange={e => setForm({...form, compatible_ai: e.target.value})} /></div>
            </div>
            <div className="space-y-1"><Label>Compatible Version</Label><Input value={form.compatible_version} onChange={e => setForm({...form, compatible_version: e.target.value})} /></div>
            <div className="space-y-1"><Label>Release Notes</Label><Textarea className="h-16 resize-none" placeholder="What's included in this version..." value={form.release_notes} onChange={e => setForm({...form, release_notes: e.target.value})} /></div>
            <FileUpload
              busy={loading} selectedFiles={uploadedFiles}
                accept=".skill"
              label="Upload .skill File(s)"
              description="Drag & drop your Claude Skill file(s) here"
              multiple={true}
              onFilesSelected={files => setUploadedFiles(files)}
            />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowCreate(false)}>Cancel</Button>
            <Button variant="gold" onClick={handleCreate} disabled={loading || (!form.name && uploadedFiles.length === 0)}>Publish Skill</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Edit Dialog */}
      <Dialog open={!!editSkill} onOpenChange={open => { if(!open) { setEditSkill(null); setUploadedFiles([]); } }}>
        <DialogContent className="max-w-xl max-h-[85vh] overflow-y-auto">
          <DialogHeader><DialogTitle>Edit Skill Details</DialogTitle></DialogHeader>
          <div className="space-y-4 py-2">
            <div className="space-y-1"><Label>Skill Name *</Label><Input value={form.name} onChange={e => setForm({...form, name: e.target.value})} /></div>
            <div className="space-y-1"><Label>Description</Label><Textarea className="h-16 resize-none" value={form.description} onChange={e => setForm({...form, description: e.target.value})} /></div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-1"><Label>Category</Label><Select value={form.category} onValueChange={v => setForm({...form, category: v})}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>{categories.map(c => <SelectItem key={c} value={c}>{c}</SelectItem>)}</SelectContent></Select></div>
              <div className="space-y-1"><Label>Compatible AI</Label><Input value={form.compatible_ai} onChange={e => setForm({...form, compatible_ai: e.target.value})} /></div>
            </div>
            <div className="space-y-1"><Label>Compatible Version</Label><Input value={form.compatible_version} onChange={e => setForm({...form, compatible_version: e.target.value})} /></div>
            
            <div className="border-t border-border pt-3 mt-3">
              <p className="text-xs font-semibold text-gold mb-2 uppercase tracking-wide">Skill Document File</p>
              {editSkill?.file_name ? (
                <p className="text-xs text-muted-foreground mb-3">
                  Current document: <span className="font-medium text-foreground">{editSkill.file_name}</span> ({formatFileSize(editSkill.file_size)})
                </p>
              ) : (
                <p className="text-xs text-muted-foreground mb-3">No document attached.</p>
              )}
              
              <FileUpload
                busy={loading} selectedFiles={uploadedFiles}
                accept=".skill"
                label="Upload Newer Version Document (.skill)"
                description="Optional - drag & drop a newer file to update the skill document"
                onFilesSelected={files => {
                  setUploadedFiles(files)
                  if (files[0] && editSkill) {
                    setNewVersion(getNextVersion(editSkill.current_version))
                  }
                }}
              />
            </div>

            {uploadedFiles.length > 0 && (
              <div className="border-t border-border pt-3 space-y-3">
                <p className="text-xs font-semibold text-gold uppercase tracking-wide">New Version Details</p>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="space-y-1">
                    <Label>New Version *</Label>
                    <Input value={newVersion} onChange={e => setNewVersion(e.target.value)} />
                  </div>
                  <div className="space-y-1">
                    <Label>Release Notes</Label>
                    <Input placeholder="e.g. Added custom tools" value={editReleaseNotes} onChange={e => setEditReleaseNotes(e.target.value)} />
                  </div>
                </div>
              </div>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => { setEditSkill(null); setUploadedFiles([]); }}>Cancel</Button>
            <Button variant="gold" disabled={loading} onClick={async () => {
              if (!editSkill || loading || !form.name.trim() || !isFounder || !isSupabaseConfigured()) return
              setLoading(true)
              try {

                let fileUrl = editSkill.file_url
                let fileName = editSkill.file_name
                let fileSize = editSkill.file_size
                let currentVersion = editSkill.current_version
                const isNewFile = uploadedFiles.length > 0

                if (isNewFile) {
                  fileUrl = await readFileAsDataURL(uploadedFiles[0])
                  fileName = uploadedFiles[0].name
                  fileSize = uploadedFiles[0].size
                  currentVersion = newVersion.trim() || getNextVersion(editSkill.current_version)
                  if (currentVersion === editSkill.current_version) throw new Error('Choose a different version number for the new file.')
                }

                const updated: Skill = {
                  ...editSkill,
                  name: form.name.trim(),
                  description: form.description,
                  category: form.category as any,
                  compatible_ai: form.compatible_ai,
                  compatible_version: form.compatible_version,
                  current_version: currentVersion,
                  file_name: fileName,
                  file_size: fileSize,
                  file_url: fileUrl,
                  updated_at: new Date().toISOString()
                }

                const { data, error } = await supabase.from('ai_skills').update({
                  name: updated.name,
                  description: updated.description,
                  category: updated.category,
                  compatible_ai: updated.compatible_ai,
                  compatible_version: updated.compatible_version,
                  current_version: currentVersion,
                  file_name: fileName,
                  file_size: fileSize,
                  file_url: fileUrl,
                  updated_at: updated.updated_at,
                }).eq('id', editSkill.id).select('id').maybeSingle()
                if (error || !data) throw new Error('The edit was not confirmed.')
                let historySaved = !isNewFile
                if (isNewFile) {
                  try {
                    const result = await supabase.from('ai_skill_versions').insert([{
                      id: `sv-${Date.now()}`, skill_id: editSkill.id, version: currentVersion,
                      release_notes: editReleaseNotes || 'Updated version', file_name: fileName,
                      file_size: fileSize, file_url: fileUrl, status: 'active', created_by: user?.name || '',
                    }])
                    historySaved = !result.error
                  } catch { /* The current skill edit was confirmed. */ }
                }

                const updatedList = skills.map(s => s.id === editSkill.id ? updated : s)
                setSkills(updatedList)
                setCachedData('ai_skills', updatedList)
                setEditSkill(null)
                setUploadedFiles([])
                setNewVersion('')
                setEditReleaseNotes('')
                if (historySaved) toast({ title: 'Skill updated' })
                else toast({ title: 'Skill updated; version history not confirmed', variant: 'destructive' })
              } catch (error) {
                toast({ title: 'Could not update skill', description: error instanceof Error ? error.message : 'Please try again.', variant: 'destructive' })
              } finally {
                setLoading(false)
              }
            }}>Save Changes</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Version History Dialog */}
      <Dialog open={!!historySkill} onOpenChange={open => { if (!open) { versionRequest.current++; setHistorySkill(null) } }}>
        <DialogContent className="max-w-lg">
          <DialogHeader className="border-b border-white/10 pb-3">
            <DialogTitle>Version History — {historySkill?.name}</DialogTitle>
            <p className="text-xs text-muted-foreground mt-1">Current version: v{historySkill?.current_version}</p>
          </DialogHeader>
          <div className="py-4 max-h-[50vh] overflow-y-auto">
            {versionLoading || versionFailed ? <PageLoadState label="version history" failed={versionFailed} onRetry={() => { if (historySkill) void loadVersions(historySkill) }} /> : <VersionTimeline
              versions={versions.map(v => ({ 
                version: v.version, 
                date: v.created_at, 
                action: v.release_notes || 'Version released', 
                by: v.created_by, 
                canDownload: Boolean(v.file_url)
              }))}
              onDownload={version => {
                const meta = versions.find(item => item.version === version.version)
                const skill = skills.find(item => item.id === historySkill?.id)
                if (meta?.file_url && skill) void handleDownload({ ...skill, file_name: meta.file_name, file_url: meta.file_url })
              }}
            />}
            {!versionLoading && !versionFailed && versions.length === 0 && (
              <p className="text-sm text-muted-foreground text-center py-4">No version history available</p>
            )}
          </div>
        </DialogContent>
      </Dialog>

      {/* Delete Confirmation */}
      <AlertDialog open={!!deleteId} onOpenChange={open => !open && setDeleteId(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete Skill?</AlertDialogTitle>
            <AlertDialogDescription>This will permanently delete the skill and all its versions. This action cannot be undone.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction className="bg-destructive hover:bg-destructive/90 text-destructive-foreground" disabled={deleting} onClick={event => { event.preventDefault(); void handleDelete() }}>Delete Skill</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      {/* Manage Categories Dialog */}
      <Dialog open={showManageCategories} onOpenChange={setShowManageCategories}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Manage Skill Categories</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div className="flex gap-2">
              <Input
                placeholder="New Category Name"
                value={newCategoryName}
                onChange={e => setNewCategoryName(e.target.value)}
              />
              <Button variant="gold" size="sm" disabled={savingOrganization} onClick={handleAddCategory}>
                Add
              </Button>
            </div>
            <div className="border rounded-lg border-border p-3 max-h-[300px] overflow-y-auto space-y-2">
              <p className="text-[10px] font-semibold text-muted-foreground uppercase">Existing Categories</p>
              {categories.map(cat => (
                <div key={cat} className="flex items-center justify-between py-1 border-b border-border last:border-0">
                  <span className="text-sm">{cat}</span>
                  {cat !== 'Custom' && (
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-7 w-7 text-red-400 hover:text-red-400"
                      disabled={savingOrganization} onClick={() => handleDeleteCategory(cat)}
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
