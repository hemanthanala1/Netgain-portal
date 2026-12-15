'use client'

import React, { useState, useEffect, useMemo, useRef } from 'react'
import {
  FileText,
  Upload,
  CheckCircle2,
  Eye,
  Copy,
  Trash2,
  Power,
  Star,
  Search,
  Loader2,
  X,
  ExternalLink,
  Shield,
  FileCode,
  Layers,
  Sparkles,
  RefreshCw,
  Pencil
} from 'lucide-react'
import { fetchStaffPdf } from '@/lib/staff-pdf-fetch'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Badge } from '@/components/ui/badge'
import { Checkbox } from '@/components/ui/checkbox'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { useToast } from '@/hooks/use-toast'
import type { DocumentCategory, DocumentTemplate } from '@/lib/document-templates/types'
import { invalidateCacheByPrefix } from '@/lib/data-cache'

const CATEGORIES: DocumentCategory[] = ['Quotation', 'Invoice', 'SOW', 'Agreement']

export function DocumentTemplatesTab({onDefaultChange}:{onDefaultChange?:(category:string,id:string)=>void}) {
  const { toast } = useToast()
  const [templates, setTemplates] = useState<DocumentTemplate[]>([])
  const [defaults, setDefaults] = useState<Record<string, string>>({})
  const [loading, setLoading] = useState(true)
  const [searchQuery, setSearchQuery] = useState('')
  const [selectedCategoryFilter, setSelectedCategoryFilter] = useState<string>('all')
  const [selectedStatusFilter, setSelectedStatusFilter] = useState<string>('all')

  // Preview modal state
  const [previewTemplate, setPreviewTemplate] = useState<DocumentTemplate | null>(null)
  const [samplePdf,setSamplePdf] = useState('')
  const previewRequest = useRef(0)
  useEffect(()=>()=>{ if(samplePdf) URL.revokeObjectURL(samplePdf) },[samplePdf])
  const [previewHtml, setPreviewHtml] = useState<string>('')
  const [loadingPreview, setLoadingPreview] = useState(false)

  // Upload modal state
  const [showUploadModal, setShowUploadModal] = useState(false)
  const [uploadName, setUploadName] = useState('')
  const [uploadCategory, setUploadCategory] = useState<DocumentCategory>('Quotation')
  const [uploadDesc, setUploadDesc] = useState('')
  const [uploadHtml, setUploadHtml] = useState('')
  const [uploadIsDefault, setUploadIsDefault] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [editingTemplate, setEditingTemplate] = useState<DocumentTemplate | null>(null)
  const fileInputRef = useRef<HTMLInputElement | null>(null)

  // Delete confirmation modal state
  const [templateToDelete, setTemplateToDelete] = useState<DocumentTemplate | null>(null)
  const [deleting, setDeleting] = useState(false)

  // Fetch templates from API
  const loadTemplates = async () => {
    try {
      setLoading(true)
      invalidateCacheByPrefix('doc_templates_')
      const res = await fetchStaffPdf('/api/document-templates',{cache:'no-store'})
      if (!res.ok) throw new Error('Failed to load templates')
      const data = await res.json()
      setTemplates(data.templates || [])
      setDefaults(data.defaults || {})
    } catch (err: any) {
      toast({
        title: 'Error loading templates',
        description: err.message,
        variant: 'destructive'
      })
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    let active = true
    queueMicrotask(() => {
      if (active) void loadTemplates()
    })
    return () => {
      active = false
    }
  }, [])

  // Filtered templates list
  const filteredTemplates = useMemo(() => {
    return templates.filter((t) => {
      if (selectedCategoryFilter !== 'all' && t.category !== selectedCategoryFilter) return false
      if (selectedStatusFilter === 'active' && !t.isActive) return false
      if (selectedStatusFilter === 'inactive' && t.isActive) return false
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase()
        const nameMatch = t.name.toLowerCase().includes(q)
        const descMatch = (t.description || '').toLowerCase().includes(q)
        const catMatch = t.category.toLowerCase().includes(q)
        if (!nameMatch && !descMatch && !catMatch) return false
      }
      return true
    })
  }, [templates, selectedCategoryFilter, selectedStatusFilter, searchQuery])

  // Open Live Preview
  const handleOpenPreview = async (template: DocumentTemplate) => {
    const request = ++previewRequest.current
    setSamplePdf('')
    setPreviewTemplate(template)
    setLoadingPreview(true)
    setPreviewHtml('')
    try {
      if (template.layout && !template.htmlContent) {
        const res = await fetchStaffPdf('/api/generate-pdf',{
          method:'POST',headers:{'Content-Type':'application/json'},
          body:JSON.stringify({
            docType:template.category,templateId:template.id,docNumber:'SAMPLE-001',
            date:'2026-12-14',validUntil:'2026-12-28',clientName:'Sample client',companyName:'Example Studio',
            projectTitle:'Website design and development',clientInfo:{email:'client@example.com'},
            items:[{serviceName:'Website implementation',quantity:1,finalPrice:30000,deliverables:['Responsive pages','Training and handover']}],
            subtotal:30000,grandTotal:30000,
            paymentScheduleObj:{points:[{label:'Kickoff',pct:30},{label:'Midway',pct:20},{label:'Handover',pct:50}]},
            templateFields:{objectives:'Launch a responsive website.',timeline:'Four weeks',milestones:'Design review, testing and launch',
              paymentTerms:'30% at kickoff, 20% midway and 50% at handover.',revisions:'Two rounds of revisions.'},
          }),
        })
        if (!res.ok) throw new Error('Could not generate sample PDF')
        const blob = await res.blob()
        if (previewRequest.current===request) setSamplePdf(URL.createObjectURL(blob))
        return
      }
      const res = await fetchStaffPdf('/api/document-templates/preview', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          templateId: template.id,
          category: template.category
        })
      })
      if (!res.ok) throw new Error('Failed to generate preview')
      const data = await res.json()
      if (previewRequest.current===request) setPreviewHtml(data.html || '')
    } catch (err: any) {
      toast({
        title: 'Preview Error',
        description: err.message,
        variant: 'destructive'
      })
    } finally {
      if (previewRequest.current===request) setLoadingPreview(false)
    }
  }

  // Set Default Template
  const handleSetDefault = async (template: DocumentTemplate) => {
    try {
      const res = await fetchStaffPdf(`/api/document-templates/${template.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'set-default' })
      })
      if (!res.ok) {
        const d = await res.json()
        throw new Error(d.error || 'Failed to set default template')
      }
      onDefaultChange?.(template.category,template.id)
      toast({
        title: 'Default Template Updated',
        description: `"${template.name}" is now the default template for all ${template.category} documents.`
      })
      loadTemplates()
    } catch (err: any) {
      toast({
        title: 'Action Failed',
        description: err.message,
        variant: 'destructive'
      })
    }
  }

  // Toggle Active/Inactive
  const handleToggleActive = async (template: DocumentTemplate) => {
    try {
      const res = await fetchStaffPdf(`/api/document-templates/${template.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'toggle-active',
          isActive: !template.isActive
        })
      })
      if (!res.ok) {
        const d = await res.json()
        throw new Error(d.error || 'Failed to update template state')
      }
      toast({
        title: template.isActive ? 'Template Deactivated' : 'Template Activated',
        description: `"${template.name}" status changed to ${!template.isActive ? 'Active' : 'Inactive'}.`
      })
      loadTemplates()
    } catch (err: any) {
      toast({
        title: 'Action Failed',
        description: err.message,
        variant: 'destructive'
      })
    }
  }

  // Duplicate Template
  const handleDuplicate = async (template: DocumentTemplate) => {
    try {
      const res = await fetchStaffPdf(`/api/document-templates/${template.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'duplicate' })
      })
      if (!res.ok) {
        const d = await res.json()
        throw new Error(d.error || 'Failed to duplicate template')
      }
      toast({
        title: 'Template Duplicated',
        description: `A clone of "${template.name}" was added to your library.`
      })
      loadTemplates()
    } catch (err: any) {
      toast({
        title: 'Duplicate Failed',
        description: err.message,
        variant: 'destructive'
      })
    }
  }

  // Confirm and Remove Template
  const handleConfirmDelete = async () => {
    if (!templateToDelete) return
    try {
      setDeleting(true)
      const res = await fetchStaffPdf(`/api/document-templates/${templateToDelete.id}`, {
        method: 'DELETE'
      })
      if (!res.ok) {
        const d = await res.json()
        throw new Error(d.error || 'Failed to remove template')
      }
      toast({
        title: 'Template Removed',
        description: `"${templateToDelete.name}" was safely removed.`
      })
      setTemplateToDelete(null)
      loadTemplates()
    } catch (err: any) {
      toast({
        title: 'Removal Blocked',
        description: err.message,
        variant: 'destructive'
      })
    } finally {
      setDeleting(false)
    }
  }

  // Handle File Input in Upload Modal
  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return

    if (!/\.html?$/i.test(file.name)) {
      toast({
        title: 'Invalid File',
        description: 'Please upload a valid .html document template.',
        variant: 'destructive'
      })
      return
    }
    if (file.size > 1_000_000) {
      toast({ title: 'Template is too large', description: 'HTML template files must be smaller than 1 MB.', variant: 'destructive' })
      e.target.value = ''
      return
    }

    const reader = new FileReader()
    reader.onload = () => {
      const content = reader.result as string
      setUploadHtml(content)
      if (!uploadName) {
        // Auto-fill template name from file basename
        const cleanName = file.name.replace(/\.[^/.]+$/, '').replace(/[-_]/g, ' ')
        setUploadName(cleanName.charAt(0).toUpperCase() + cleanName.slice(1))
      }
      toast({
        title: 'File Loaded',
        description: `Loaded ${file.name} (${Math.round(file.size / 1024)} KB)`
      })
    }
    reader.readAsText(file)
  }

  // Save Uploaded Template
  const handleSaveUpload = async () => {
    if (!uploadName.trim()) {
      toast({ title: 'Name Required', description: 'Please enter a template name.', variant: 'destructive' })
      return
    }

    try {
      setUploading(true)
      const res = await fetchStaffPdf(editingTemplate ? `/api/document-templates/${editingTemplate.id}` : '/api/document-templates', {
        method: editingTemplate ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: uploadName.trim(),
          category: uploadCategory,
          description: uploadDesc.trim() || undefined,
          htmlContent: uploadHtml || undefined,
          ...(editingTemplate ? {} : { isDefault: uploadIsDefault, isActive: true })
        })
      })

      if (!res.ok) {
        const d = await res.json()
        throw new Error(d.error || 'Failed to save template')
      }

      if(!editingTemplate && uploadIsDefault) {
        const {template}=await res.json()
        onDefaultChange?.(template.category,template.id)
      }
      toast({ title: editingTemplate ? 'Template Updated' : 'Template Saved', description: `"${uploadName}" is ready to use in ${uploadCategory} documents.` })

      // Reset modal state
      setShowUploadModal(false)
      setUploadName('')
      setUploadDesc('')
      setUploadHtml('')
      setUploadIsDefault(false)
      setEditingTemplate(null)
      loadTemplates()
    } catch (err: any) {
      toast({
        title: 'Save Failed',
        description: err.message,
        variant: 'destructive'
      })
    } finally {
      setUploading(false)
    }
  }

  const handleEditTemplate = (template: DocumentTemplate) => {
    setEditingTemplate(template)
    setUploadName(template.name)
    setUploadCategory(template.category)
    setUploadDesc(template.description || '')
    setUploadHtml(template.htmlContent || '')
    setUploadIsDefault(template.isDefault)
    setShowUploadModal(true)
  }

  const closeUploadModal = () => {
    setShowUploadModal(false)
    setEditingTemplate(null)
    setUploadName('')
    setUploadDesc('')
    setUploadHtml('')
    setUploadIsDefault(false)
  }

  return (
    <div className="space-y-6">
      {/* ── Top Header & Actions ───────────────────────── */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold text-foreground flex items-center gap-2">
            <Layers className="h-5 w-5 text-gold" />
            Document Template System
          </h2>
          <p className="text-xs text-muted-foreground mt-0.5">
            Configure visual presentation, UPI QR payment layouts, and default templates for Quotations, Invoices, SOWs, and Service Agreements.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={loadTemplates}
            disabled={loading}
            className="gap-1.5 text-xs"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </Button>
          <Button
            size="sm"
            onClick={() => setShowUploadModal(true)}
            className="gap-1.5 text-xs bg-gold hover:bg-gold/90 text-gold-foreground font-semibold"
          >
            <Upload className="h-3.5 w-3.5" />
            Upload Template
          </Button>
        </div>
      </div>

      {/* ── Default Templates Per Document Type ─────────── */}
      <Card className="border border-border/70 bg-card/60 backdrop-blur-sm">
        <CardHeader className="pb-3">
          <CardTitle className="text-sm font-semibold flex items-center gap-2">
            <Star className="h-4 w-4 text-gold fill-gold/20" />
            Configured Category Defaults
          </CardTitle>
          <p className="text-[11px] text-muted-foreground">
            The ERP automatically applies these active defaults when generating documents in each business workflow.
          </p>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {CATEGORIES.map((cat) => {
              const defaultTpl = templates.find((t) => t.category === cat && t.isDefault && t.isActive)
                || templates.find((t) => t.category === cat && t.id === defaults[cat])
                || templates.find((t) => t.category === cat && t.isSystem)

              return (
                <div
                  key={cat}
                  className="rounded-xl border border-border/80 bg-background/50 p-3.5 flex flex-col justify-between gap-3 hover:border-gold/40 transition-colors"
                >
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                        {cat}
                      </span>
                      <Badge className="text-[9px] px-1.5 py-0 h-4 bg-emerald-500/10 text-emerald-400 border-emerald-500/20">
                        Active Default
                      </Badge>
                    </div>
                    <p className="text-xs font-semibold text-foreground truncate">
                      {defaultTpl?.name || 'Standard Default'}
                    </p>
                    <p className="text-[10px] text-muted-foreground line-clamp-2 leading-relaxed">
                      {defaultTpl?.description || 'System standard document template.'}
                    </p>
                  </div>

                  <div className="pt-2 border-t border-border/40 flex items-center justify-between">
                    <span className="text-[9px] font-mono text-muted-foreground">
                      v{defaultTpl?.version || 1}.0 · {defaultTpl?.isSystem ? 'System Core' : 'Custom'}
                    </span>
                    {defaultTpl && (
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => handleOpenPreview(defaultTpl)}
                        className="h-6 text-[10px] px-2 gap-1 text-gold hover:text-gold hover:bg-gold/10"
                      >
                        <Eye className="h-3 w-3" />
                        Preview
                      </Button>
                    )}
                  </div>
                </div>
              )
            })}
          </div>
        </CardContent>
      </Card>

      {/* ── Search & Filter Controls ─────────────────────── */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-sm">
          <Search className="h-3.5 w-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search templates by name or description..."
            className="pl-9 h-9 text-xs"
          />
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {/* Category Filter Pills */}
          <div className="flex items-center gap-1 bg-muted/40 p-0.5 rounded-lg border border-border/50 text-xs">
            <Button
              type="button"
              size="sm"
              variant={selectedCategoryFilter === 'all' ? 'secondary' : 'ghost'}
              onClick={() => setSelectedCategoryFilter('all')}
              className={`h-7 px-2.5 text-[11px] font-medium ${
                selectedCategoryFilter === 'all'
                  ? 'bg-background text-foreground shadow-sm font-semibold'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              All Types
            </Button>
            {CATEGORIES.map((cat) => (
              <Button
                key={cat}
                type="button"
                size="sm"
                variant={selectedCategoryFilter === cat ? 'secondary' : 'ghost'}
                onClick={() => setSelectedCategoryFilter(cat)}
                className={`h-7 px-2.5 text-[11px] font-medium ${
                  selectedCategoryFilter === cat
                    ? 'bg-background text-foreground shadow-sm font-semibold'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                {cat}
              </Button>
            ))}
          </div>

          {/* Status Filter Dropdown */}
          <Select value={selectedStatusFilter} onValueChange={setSelectedStatusFilter}>
            <SelectTrigger className="w-28 h-9 text-xs">
              <SelectValue placeholder="Status" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Status</SelectItem>
              <SelectItem value="active">Active Only</SelectItem>
              <SelectItem value="inactive">Inactive Only</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>

      {/* ── Templates Library Grid ───────────────────────── */}
      {loading ? (
        <div className="flex flex-col items-center justify-center p-12 gap-3 border border-dashed rounded-xl">
          <Loader2 className="h-6 w-6 animate-spin text-gold" />
          <p className="text-xs text-muted-foreground">Loading template registry...</p>
        </div>
      ) : filteredTemplates.length === 0 ? (
        <div className="flex flex-col items-center justify-center p-12 gap-3 border border-dashed rounded-xl text-center bg-card/40">
          <FileText className="h-8 w-8 text-muted-foreground" />
          <p className="text-sm font-semibold text-foreground">No templates found</p>
          <p className="text-xs text-muted-foreground max-w-sm">
            Try adjusting your search query or filter, or upload a new HTML document template.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredTemplates.map((template) => {
            const isCategoryDefault = template.isDefault
            const accent = template.accentColor || (template.category === 'Invoice' || template.category === 'Agreement' ? '#15945b' : '#2478ed')

            return (
              <Card
                key={template.id}
                className={`border transition-all duration-200 overflow-hidden flex flex-col justify-between ${
                  isCategoryDefault
                    ? 'border-gold/80 shadow-[0_0_0_1px_rgba(212,175,55,0.2)] bg-card'
                    : 'border-border/70 hover:border-border hover:shadow-md bg-card/80'
                }`}
              >
                <div>
                  {/* Visual Header Strip / Mini Mockup */}
                  <div
                    className="h-16 relative p-3 flex items-center justify-between"
                    style={{
                      background: template.bgBannerColor || (template.category === 'Invoice' ? '#eaf8f0' : '#eaf3ff'),
                      borderBottom: `3px solid ${accent}`
                    }}
                  >
                    <div className="flex items-center gap-2">
                      <div
                        className="w-8 h-8 rounded-lg flex items-center justify-center font-bold text-white text-xs shadow-sm"
                        style={{ backgroundColor: accent }}
                      >
                        {template.category.charAt(0)}
                      </div>
                      <div>
                        <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-700">
                          {template.category}
                        </span>
                        <div className="text-[11px] font-semibold text-slate-900 truncate max-w-[170px]">
                          {template.name}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5">
                      {isCategoryDefault && (
                        <Badge className="text-[9px] px-1.5 py-0 h-4 bg-gold text-gold-foreground font-extrabold border-0">
                          DEFAULT
                        </Badge>
                      )}
                      <Badge
                        variant={template.isActive ? 'default' : 'secondary'}
                        className={`text-[9px] px-1.5 py-0 h-4 ${
                          template.isActive
                            ? 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30'
                            : 'bg-zinc-500/15 text-zinc-400 border border-zinc-500/30'
                        }`}
                      >
                        {template.isActive ? 'Active' : 'Inactive'}
                      </Badge>
                    </div>
                  </div>

                  <CardContent className="p-3.5 space-y-2.5">
                    <p className="text-xs text-muted-foreground leading-relaxed line-clamp-2 min-h-[32px]">
                      {template.description || 'Pre-configured document layout with Netgain branding.'}
                    </p>

                    <div className="flex items-center justify-between text-[10px] text-muted-foreground pt-1 border-t border-border/40">
                      <span className="flex items-center gap-1 font-mono">
                        {template.isSystem ? (
                          <span className="inline-flex items-center gap-1 text-gold font-medium">
                            <Shield className="h-3 w-3" /> Core System
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-cyan-400">
                            <FileCode className="h-3 w-3" /> Custom
                          </span>
                        )}
                      </span>
                      <span>v{template.version || 1}.0</span>
                    </div>
                  </CardContent>
                </div>

                {/* Template Actions Footer */}
                <div className="p-2.5 bg-muted/20 border-t border-border/40 flex items-center justify-between gap-1">
                  <div className="flex items-center gap-1">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => handleOpenPreview(template)}
                      className="h-7 text-[11px] px-2.5 gap-1 text-foreground hover:text-gold"
                      title="Preview rendered document"
                    >
                      <Eye className="h-3 w-3" />
                      Preview
                    </Button>

                    {!isCategoryDefault && template.isActive && (
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => handleSetDefault(template)}
                        className="h-7 text-[11px] px-2 gap-1 text-muted-foreground hover:text-gold"
                        title="Set as default for its category"
                      >
                        <Star className="h-3 w-3" />
                        Default
                      </Button>
                    )}
                    {!template.isSystem && (
                      <Button
                        variant="ghost"
                        size="icon"
                        onClick={() => handleEditTemplate(template)}
                        className="h-7 w-7 text-muted-foreground hover:text-gold"
                        title="Edit uploaded HTML template"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </Button>
                    )}
                  </div>

                  <div className="flex items-center gap-1">
                    {/* Active/Inactive Toggle */}
                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={() => handleToggleActive(template)}
                      disabled={isCategoryDefault}
                      className={`h-7 w-7 ${
                        template.isActive
                          ? 'text-emerald-400 hover:text-emerald-300 hover:bg-emerald-500/10'
                          : 'text-zinc-500 hover:text-zinc-400 hover:bg-zinc-500/10'
                      }`}
                      title={isCategoryDefault ? 'Default template cannot be deactivated' : (template.isActive ? 'Deactivate template' : 'Activate template')}
                    >
                      <Power className="h-3.5 w-3.5" />
                    </Button>

                    {/* Duplicate */}
                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={() => handleDuplicate(template)}
                      className="h-7 w-7 text-muted-foreground hover:text-foreground"
                      title="Duplicate template"
                    >
                      <Copy className="h-3.5 w-3.5" />
                    </Button>

                    {/* Delete Custom (Safe removal) */}
                    {!template.isSystem && (
                      <Button
                        variant="ghost"
                        size="icon"
                        onClick={() => setTemplateToDelete(template)}
                        disabled={isCategoryDefault}
                        className="h-7 w-7 text-red-400 hover:text-red-300 hover:bg-red-500/10"
                        title={isCategoryDefault ? 'Cannot delete active default' : 'Remove template'}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    )}
                  </div>
                </div>
              </Card>
            )
          })}
        </div>
      )}

      {/* ── LIVE PREVIEW MODAL ──────────────────────────── */}
      {previewTemplate && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-black/40 dark:bg-black/75 backdrop-blur-md animate-in fade-in duration-200">
          <div className="w-full max-w-5xl h-[92vh] bg-card border border-border rounded-2xl flex flex-col overflow-hidden shadow-2xl">
            {/* Modal Header */}
            <div className="px-5 py-3 border-b border-border flex items-center justify-between bg-muted/30">
              <div className="flex items-center gap-3">
                <div className="w-2.5 h-2.5 rounded-full bg-gold animate-pulse" />
                <div>
                  <h3 className="text-sm font-bold text-foreground flex items-center gap-2">
                    {previewTemplate.name}
                    <Badge variant="outline" className="text-[10px]">
                      {previewTemplate.category}
                    </Badge>
                  </h3>
                  <p className="text-[10px] text-muted-foreground">
                    Live sandboxed rendering using Netgain design system and live UPI QR configurations.
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    if (samplePdf) { window.open(samplePdf,'_blank','noopener'); return }
                    const win = window.open('', '_blank')
                    if (win) {
                      win.document.write(previewHtml)
                      win.document.close()
                    }
                  }}
                  className="h-8 text-xs gap-1"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  Open in Tab
                </Button>
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={() => setPreviewTemplate(null)}
                  className="h-8 w-8 text-muted-foreground hover:text-foreground"
                >
                  <X className="h-4 w-4" />
                </Button>
              </div>
            </div>

            {/* Modal Body: Sandboxed Iframe */}
            <div className="flex-1 bg-muted relative overflow-hidden flex items-center justify-center p-2 sm:p-4">
              {loadingPreview ? (
                <div className="flex flex-col items-center gap-3 text-muted-foreground">
                  <Loader2 className="h-8 w-8 animate-spin text-gold" />
                  <p className="text-xs">Generating document preview...</p>
                </div>
              ) : samplePdf ? <iframe src={samplePdf} title="Sample PDF" className="h-full w-full bg-white" /> : previewHtml ? (
                <iframe
                  srcDoc={previewHtml}
                  title="Document Preview Sandbox"
                  sandbox="allow-same-origin allow-popups"
                  className="w-full h-full rounded-xl border border-border/80 shadow-inner bg-white"
                />
              ) : (
                <p className="text-xs text-muted-foreground">Failed to render preview.</p>
              )}
            </div>

            {/* Modal Footer */}
            <div className="px-5 py-2.5 border-t border-border flex items-center justify-between bg-muted/20 text-xs">
              <span className="text-[11px] text-muted-foreground">
                Document layout adheres to strict A4 print and responsive screen specifications.
              </span>
              <Button
                size="sm"
                variant="default"
                onClick={() => setPreviewTemplate(null)}
                className="h-7 text-xs px-3"
              >
                Close Preview
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* ── UPLOAD TEMPLATE MODAL ───────────────────────── */}
      {showUploadModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 dark:bg-black/75 backdrop-blur-md animate-in fade-in duration-200">
          <div className="w-full max-w-lg bg-card border border-border rounded-2xl flex flex-col overflow-hidden shadow-2xl">
            <div className="px-5 py-4 border-b border-border flex items-center justify-between bg-muted/20">
              <div className="flex items-center gap-2">
                <Upload className="h-4 w-4 text-gold" />
                <h3 className="text-sm font-bold text-foreground">{editingTemplate ? 'Edit Document Template' : 'Upload Document Template'}</h3>
              </div>
              <Button
                variant="ghost"
                size="icon"
                onClick={closeUploadModal}
                className="h-7 w-7 text-muted-foreground hover:text-foreground"
              >
                <X className="h-4 w-4" />
              </Button>
            </div>

            <div className="p-5 space-y-4 max-h-[75vh] overflow-y-auto">
              {/* File Dropzone */}
              <div>
                <Label className="text-xs font-semibold">{editingTemplate ? 'Replace HTML File (optional)' : 'Template File (.html)'}</Label>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".html,.htm"
                  className="hidden"
                  onChange={handleFileUpload}
                />
                <Button
                  type="button"
                  variant="outline"
                  aria-label={uploadHtml ? 'Replace HTML template file' : 'Choose an HTML template file'}
                  onClick={() => fileInputRef.current?.click()}
                  className="mt-1.5 h-auto w-full flex-col gap-2 whitespace-normal rounded-xl border-2 border-dashed border-border bg-muted/10 p-5 text-center transition-colors hover:border-gold/60 hover:bg-muted/20 [&_svg]:!size-7"
                >
                  <FileCode className="h-7 w-7 text-gold/80" />
                  <span className="block">
                    <span className="block text-xs font-semibold text-foreground">
                      {uploadHtml ? 'Click to replace the HTML file' : 'Click to choose an HTML template file'}
                    </span>
                    <span className="mt-0.5 block text-[10px] text-muted-foreground">
                      Supports templates inspired by Netgain Document Builder
                    </span>
                  </span>
                </Button>
                {uploadHtml && (
                  <Badge variant="success" className="mt-2 w-fit text-[10px]">
                    <CheckCircle2 className="h-3 w-3" /> HTML Content Loaded
                  </Badge>
                )}
              </div>

              <div className="rounded-lg border border-border bg-muted/20 p-3 space-y-1.5">
                <p className="text-[11px] font-semibold text-foreground">Add editable document fields with placeholders</p>
                <p className="text-[10px] leading-relaxed text-muted-foreground">
                  Use {'{{docNumber}}'}, {'{{issueDate}}'}, {'{{dueDate}}'}, {'{{effectiveDate}}'}, {'{{endDate}}'}, {'{{clientName}}'}, {'{{clientCompany}}'}, {'{{clientAddress}}'}, {'{{clientEmail}}'}, {'{{clientPhone}}'}, {'{{projectTitle}}'}, {'{{items}}'}, {'{{subtotal}}'}, {'{{discountAmount}}'}, {'{{gstAmount}}'}, {'{{totalAmount}}'}, {'{{terms}}'}, {'{{paymentTerms}}'}, {'{{scope}}'}, {'{{timeline}}'}, {'{{signatory}}'}, and document-specific fields such as {'{{quotationRef}}'}, {'{{sowRef}}'}, {'{{milestones}}'}, {'{{confidentiality}}'}, or {'{{invoiceNotes}}'}. For a table, wrap a row in {'{{#items}}...{{/items}}'} and use {'{{item.name}}'}, {'{{item.description}}'}, {'{{item.quantity}}'}, {'{{item.unitPrice}}'}, and {'{{item.amount}}'} inside it.
                </p>
                <p className="text-[10px] text-muted-foreground">Existing styles and layout stay as authored. Values are filled from each document when previewed or printed.</p>
              </div>

              {/* Template Name */}
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold">Template Name *</Label>
                <Input
                  value={uploadName}
                  onChange={(e) => setUploadName(e.target.value)}
                  placeholder="e.g., Quotation — Modern Blue"
                  className="h-9 text-xs"
                />
              </div>

              {/* Document Category */}
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold">Document Category *</Label>
                <Select
                  value={uploadCategory}
                  onValueChange={(val) => setUploadCategory(val as DocumentCategory)}
                  disabled={!!editingTemplate}
                >
                  <SelectTrigger className="h-9 text-xs">
                    <SelectValue placeholder="Select document category" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Quotation">Quotation</SelectItem>
                    <SelectItem value="Invoice">Invoice (with UPI QR)</SelectItem>
                    <SelectItem value="SOW">Scope of Work (SOW)</SelectItem>
                    <SelectItem value="Agreement">Service Agreement</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              {/* Description */}
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold">Description (Optional)</Label>
                <Textarea
                  value={uploadDesc}
                  onChange={(e) => setUploadDesc(e.target.value)}
                  placeholder="Brief note about the design layout, typography, or use case..."
                  rows={2}
                  className="text-xs resize-none"
                />
              </div>

              {/* Default checkbox */}
              {!editingTemplate && <div className="flex items-center gap-2 pt-1">
                <Checkbox
                  id="setAsDefaultCheckbox"
                  checked={uploadIsDefault}
                  onCheckedChange={(checked) => setUploadIsDefault(!!checked)}
                />
                <Label htmlFor="setAsDefaultCheckbox" className="text-xs font-normal cursor-pointer">
                  Set as active default template for <b>{uploadCategory}</b> documents
                </Label>
              </div>}
            </div>

            <div className="px-5 py-3 border-t border-border flex items-center justify-end gap-2 bg-muted/20">
              <Button
                variant="ghost"
                size="sm"
                onClick={closeUploadModal}
                disabled={uploading}
                className="h-8 text-xs"
              >
                Cancel
              </Button>
              <Button
                size="sm"
                onClick={handleSaveUpload}
                disabled={uploading || !uploadName.trim()}
                className="h-8 text-xs bg-gold hover:bg-gold/90 text-gold-foreground font-semibold gap-1.5"
              >
                {uploading ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    Saving...
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    {editingTemplate ? 'Save Changes' : 'Save Template'}
                  </>
                )}
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* ── DELETE CONFIRMATION MODAL (Strict Safeguards) ── */}
      {templateToDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 dark:bg-black/75 backdrop-blur-md animate-in fade-in duration-200">
          <div className="w-full max-w-md bg-card border border-destructive/40 rounded-2xl flex flex-col overflow-hidden shadow-2xl">
            <div className="p-5 space-y-3">
              <div className="flex items-center gap-2 text-destructive">
                <Trash2 className="h-5 w-5" />
                <h3 className="text-sm font-bold">Remove Template</h3>
              </div>
              <p className="text-xs text-foreground">
                Are you sure you want to remove <b>"{templateToDelete.name}"</b>?
              </p>
              <div className="text-[11px] text-muted-foreground bg-muted/30 p-3 rounded-lg space-y-1">
                <p>• Previously generated documents referencing this template will remain intact.</p>
                <p>• Historical invoices, quotations, and agreements are never deleted.</p>
                <p>• Soft-delete ensures the system template library remains consistent.</p>
              </div>
            </div>

            <div className="px-5 py-3 border-t border-border flex items-center justify-end gap-2 bg-muted/20">
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setTemplateToDelete(null)}
                disabled={deleting}
                className="h-8 text-xs"
              >
                Cancel
              </Button>
              <Button
                variant="destructive"
                size="sm"
                onClick={handleConfirmDelete}
                disabled={deleting}
                className="h-8 text-xs gap-1.5"
              >
                {deleting ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    Removing...
                  </>
                ) : (
                  'Confirm Removal'
                )}
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
