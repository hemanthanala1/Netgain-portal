'use client'

import { documentStatus, documentStatusLabel } from '@/lib/document-status'
import { requireSavedRow } from '@/lib/confirmed-write'
import { fetchStaffPdf } from '@/lib/staff-pdf-fetch'
import { downloadDocumentEdition, publishDocumentEdition } from '@/lib/document-edition-client'
import type { DocumentEdition } from '@/lib/document-edition'
import { isRefreshedClassic } from '@/lib/document-templates/classic-refresh'
import { useState, useEffect, useEffectEvent, useRef, useMemo, Suspense } from 'react'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { useAdminDocumentPreview } from '@/hooks/use-admin-document-preview'
import { DataTable } from '@/components/ui/data-table'
import { Card, CardContent } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog'
import { PageHeader } from '@/components/ui/page-header'
import { Drawer } from '@/components/ui/drawer'
import { DeleteDialog } from '@/components/ui/dialog-variants'
import { useConfirmDialog } from '@/components/ui/confirm-dialog'
import { Search, Plus, Download, Send, Trash2, Pencil, Loader2, FileText, History, Globe, MoreHorizontal, Eye } from 'lucide-react'
import { DocumentPreviewModal, useDocumentPreview } from '@/components/ui/document-preview-modal'
import { formatCurrency, formatDate, generateDocId, getDocStatusColor, roundToTwo } from '@/lib/utils'
import { useToast } from '@/hooks/use-toast'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { ShareDialog } from '@/components/ui/share-dialog'
import { PublishDialog } from '@/components/ui/publish-dialog'
import { useUser } from '@/components/user-provider'
import { supabase, isSupabaseConfigured } from '@/lib/supabase'
import { compatibleDocumentSources } from '@/lib/document-templates/narrative-layout'
import { classicDraftTemplate, withNetgainProjectPlan } from '@/lib/document-templates/classic-refresh'

function buildSowCacheBuster(status?: string, signedAt?: string | null) {
  return `${status || ''}-${signedAt ? new Date(signedAt).getTime() : Date.now()}`
}

function nextSowId() {
  return String(Date.now())
}

function hydrateCachedSows(
  cached: { sows: SOW[]; sourceDocs: any[]; servicesMap: Record<string, any>; companyDocs?: any },
  setSows: (v: SOW[]) => void,
  setSourceDocs: (v: any[]) => void,
  setServicesMap: (v: Record<string, any>) => void,
  setCompanyDocs: (v: any) => void,
  setLoading: (v: boolean) => void,
  onCompanyDocs: (docs: any) => void
) {
  queueMicrotask(() => {
    setSows(cached.sows)
    setSourceDocs(cached.sourceDocs)
    setServicesMap(cached.servicesMap)
    if (cached.companyDocs) {
      setCompanyDocs(cached.companyDocs)
      onCompanyDocs(cached.companyDocs)
    }
    setLoading(false)
  })
}
import { ClientAutocomplete } from '@/components/ui/client-autocomplete'
import { ServiceAutocomplete } from '@/components/ui/service-autocomplete'
import { getCachedData, setCachedData, invalidateCache } from '@/lib/data-cache'
import { LineItemsTable } from '@/components/ui/line-items-table'
import { TemplateSelector, type TemplateId } from '@/components/ui/template-selector'
import { LivePreviewPanel } from '@/components/ui/live-preview-panel'
import { resolveConfiguredGstRate } from '@/lib/gst-utils'
import { ProjectAssociationField } from '@/components/documents/project-association-field'
import { renderUploadedTemplate } from '@/lib/document-templates/client-render'

type SOW = { 
  id: string; docId: string; client: string; contact: string; phone: string; email: string; clientAddress?: string
  project: string; projectId?: string; quotationRef?: string; value: number; timeline: string; objectives: string; deliverables: string
  milestones: string; payment: string; exclusions: string; revisions: string; jurisdiction: string
  confidentiality?: string
  status: string; created: string; startDate?: string; endDate?: string; template_id?: string
  history: { date: string; action: string; canDownload?: boolean; edition?: DocumentEdition }[]
  customTerms?: string
  published?: boolean
  published_by?: string
  published_at?: string
  viewed_at?: string
  downloaded_at?: string
  signed_at?: string
  published_version?: number
  visibility_status?: string
  ip_address?: string;
  browser?: string;
  device?: string;
  client_id?: string;
  items?: any[];
}

const mockSOWs: SOW[] = []
const EDITABLE_STATUS = ['draft', 'needs revision']

function compileDefaultSowTerms(companyDocs?: any) {
  const paymentTermsOneTime = companyDocs?.paymentTermsOneTime || '50% advance to begin, 50% balance on final delivery'
  const paymentTermsMonthly = companyDocs?.paymentTermsMonthly || 'Full monthly fee payable in advance each cycle'
  const extraTerms = companyDocs?.extraTerms || ''
  const gstRate = companyDocs ? resolveConfiguredGstRate(companyDocs, 18) : 18
  const lines = [
    `One-time services: ${paymentTermsOneTime}.`,
    `Monthly recurring services: ${paymentTermsMonthly}.`,
    'Hosting, domain, ad spend & third-party API fees billed at actuals.',
    gstRate > 0
      ? `All prices are in Indian Rupees (INR). GST @ ${gstRate}% extra as applicable.`
      : 'All prices are in Indian Rupees (INR).'
  ]
  if (extraTerms) {
    extraTerms.split('\n').map((t: string) => t.trim()).filter(Boolean).forEach((t: string) => lines.push(t))
  }
  return lines.join('\n')
}

function getSowTerms(sow: SOW | any, companyDocs?: any) {
  if (sow.customTerms) return sow.customTerms
  if (sow.custom_terms) return sow.custom_terms
  return compileDefaultSowTerms(companyDocs)
}

function SOWPageContent() {
  const { user } = useUser()
  const [sows, setSows] = useState<SOW[]>([])
  const [sourceDocs, setSourceDocs] = useState<any[]>([])
  const [quotations, setQuotations] = useState<any[]>([])
  const [servicesMap, setServicesMap] = useState<Record<string, any>>({})
  const [loading, setLoading] = useState(true)
  const [previewSourceState, setPreviewSourceState] = useState<'loading' | 'ready' | 'error'>('loading')
  const [search, setSearch] = useState('')
  const [showCreate, setShowCreate] = useState(false)
  const [editItem, setEditItem] = useState<SOW | null>(null)
  const [deleteId, setDeleteId] = useState<string | null>(null)
  const [downloadingId, setDownloadingId] = useState<string | null>(null)
  const [templateId, setTemplateId] = useState<TemplateId>(()=>classicDraftTemplate('SOW'))
  const { previewDoc, setPreviewDoc, previewBlobUrl, previewLoading, openPreview, closePreview } = useDocumentPreview<SOW>()
  const [showPreviewPanel, setShowPreviewPanel] = useState(false)
  const { toast } = useToast()
  const { confirm: confirmDialog, ConfirmDialog } = useConfirmDialog()
  const [generating, setGenerating] = useState(false)
  const [shareDoc, setShareDoc] = useState<{ id: string, title: string } | null>(null)
  const [historyDoc, setHistoryDoc] = useState<SOW | null>(null)
  const [publishDoc, setPublishDoc] = useState<SOW | null>(null)
  const [companyDocs, setCompanyDocs] = useState<any>(null)



  const columns = useMemo(() => [
    {
      header: 'Doc ID',
      accessor: 'docId',
      sortable: true,
      sticky: true,
      cell: (s: SOW) => (
        <div>
          <span className="font-sans tabular-nums-lining text-xs text-primary dark:text-orchid font-semibold">{s.docId}</span>
          {s.published ? (
            <div className="mt-1 flex max-w-56 flex-wrap items-center gap-1 text-[10px] [&>span]:whitespace-nowrap">
              <span className={`inline-flex items-center gap-0.5 px-1 py-0.5 rounded border ${s.visibility_status === 'hidden' ? 'bg-amber-500/10 text-amber-400 border-amber-500/20' : 'bg-purple-500/10 text-purple-400 border-purple-500/20'}`} title={s.visibility_status === 'hidden' ? 'Hidden from Client Portal' : 'Published to Client Portal'}>
                <Globe className="h-2.5 w-2.5" />
                {s.visibility_status === 'hidden' ? 'Hidden' : `Published · V${s.published_version || 1}`}
              </span>
              {s.viewed_at && <span className="text-blue-400 font-medium border border-blue-500/20 bg-blue-500/5 px-1 py-0.5 rounded" title={`PDF opened at ${formatDate(s.viewed_at)}`} >Opened</span>}
              {s.downloaded_at && <span className="text-green-400 font-medium border border-green-500/20 bg-green-500/5 px-1 py-0.5 rounded" title={`Downloaded at ${formatDate(s.downloaded_at)}`}>Download served</span>}
              {s.signed_at && <span className="text-emerald-400 font-medium border border-emerald-500/20 bg-emerald-500/5 px-1 py-0.5 rounded" title={`Signed at ${formatDate(s.signed_at)}`}>Signed</span>}
            </div>
          ) : (
            <div className="text-[10px] text-muted-foreground mt-1">Not Published</div>
          )}
          {s.status === 'needs revision' && (
            <div className="mt-1.5 text-[10px] bg-amber-500/10 border border-amber-500/20 rounded px-2 py-1 text-amber-400 font-semibold flex items-center gap-1">
              ⚠ Client requested changes
            </div>
          )}
        </div>
      )
    },
    {
      header: 'Client',
      accessor: 'client',
      sortable: true,
      cell: (s: SOW) => (
        <div>
          <a href={`/crm?search=${encodeURIComponent(s.client)}`} className="font-medium text-xs text-foreground hover:text-gold transition-colors hover:underline decoration-dotted">
            {s.client}
          </a>
          <p className="text-[10px] text-muted-foreground">{s.contact}</p>
        </div>
      )
    },
    {
      header: 'Project',
      accessor: 'project',
      sortable: true,
      cell: (s: SOW) => <span className="text-xs text-muted-foreground max-w-[200px] truncate">{s.project}</span>
    },
    {
      header: 'Value',
      accessor: 'value',
      sortable: true,
      className: 'text-right whitespace-nowrap tabular-nums',
      cell: (s: SOW) => <span className="font-semibold text-gold text-xs">{s.value > 0 ? formatCurrency(s.value) : '-'}</span>
    },
    {
      header: 'Status',
      accessor: 'displayStatus',
      sortable: true,
      cell: (s: SOW) => (
        <div onClick={e => e.stopPropagation()}>
          <Select value={documentStatus('SOW', s)} disabled={['signed', 'paid', 'approved', 'completed', 'converted', 'archived'].includes(documentStatus('SOW', s))} onValueChange={v => updateStatus(s.id, v)}>
            <SelectTrigger aria-label="Document status" className={`h-7 w-36 text-xs border ${getDocStatusColor(documentStatus('SOW', s))}`}>
              <SelectValue>{documentStatusLabel(documentStatus('SOW', s))}</SelectValue>
            </SelectTrigger>
            <SelectContent>
              {EDITABLE_STATUS.filter(v => v !== 'draft' || !s.published).map(v => <SelectItem key={v} value={v}>{documentStatusLabel(v)}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
      )
    },
    {
      header: 'Created',
      accessor: 'created',
      sortable: true,
      cell: (s: SOW) => <span className="text-xs text-muted-foreground whitespace-nowrap">{formatDate(s.created)}</span>
    },
    {
      header: 'Actions',
      accessor: 'actions',
      className: 'text-right',
      cell: (s: SOW) => (
        <div className="flex justify-end" onClick={e => e.stopPropagation()}>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="icon" className="h-8 w-8 text-muted-foreground hover:text-foreground">
                <MoreHorizontal className="h-4 w-4" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-48 rounded-xl shadow-lg border-border">
              <DropdownMenuItem onClick={() => setHistoryDoc(s)} className="cursor-pointer gap-2">
                <History className="h-4 w-4" /> History
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => handlePreview(s)} className="cursor-pointer gap-2 text-blue-400 focus:text-blue-400">
                <Eye className="h-4 w-4" /> Preview
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => handleDownload(s)} disabled={downloadingId === s.id} className="cursor-pointer gap-2">
                {downloadingId === s.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />} Download PDF
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => { setEditItem(s); resetForm(s, companyDocs); setShowCreate(true); }} className="cursor-pointer gap-2 text-blue-400 focus:text-blue-400">
                <Pencil className="h-4 w-4" /> Edit
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => setPublishDoc(s)} className={`cursor-pointer gap-2 ${s.published ? 'text-purple-400 focus:text-purple-400' : ''}`}>
                <Globe className="h-4 w-4" /> Publish to Client Portal
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => setShareDoc({ id: s.id, title: `${s.docId} - ${s.client}` })} className="cursor-pointer gap-2 text-emerald-400 focus:text-emerald-400">
                <Send className="h-4 w-4" /> Send to client
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => setDeleteId(s.id)} className="cursor-pointer gap-2 text-red-400 focus:text-red-400 focus:bg-red-400/10">
                <Trash2 className="h-4 w-4" /> Delete
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      )
    }
  ], [downloadingId])

  const handleBulkAction = async (action: string, selectedRows: SOW[]) => {
    if (action === 'delete') {
      const confirmed = await confirmDialog({
        title: 'Delete SOWs',
        description: `Are you sure you want to delete ${selectedRows.length} SOWs?`,
        confirmText: 'Delete SOWs',
        variant: 'destructive',
      })
      if (!confirmed) return
      setLoading(true)
      if (isSupabaseConfigured()) {
        try {
          const ids = selectedRows.map(r => r.id)
          const { error } = await supabase.from('sows').delete().in('id', ids)
          if (error) {
            toast({ title: 'Error deleting SOWs', description: error.message, variant: 'destructive' })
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
      const updatedList = sows.filter(s => !idsSet.has(s.id))
      setSows(updatedList)
      setCachedData('sows', { sows: updatedList, sourceDocs, servicesMap, companyDocs })
      invalidateCache('dashboard')
      toast({ title: 'SOWs Deleted', description: `${selectedRows.length} SOWs have been deleted.` })
      setLoading(false)
    } else if (action.startsWith('status_')) {
      const newStatus = action.replace('status_', '')
      setLoading(true)
      if (isSupabaseConfigured()) {
        try {
          const ids = selectedRows.map(r => r.id)
          const { error } = await supabase.from('sows').update({ status: newStatus }).in('id', ids)
          if (error) {
            toast({ title: 'Error updating status', description: error.message, variant: 'destructive' })
            setLoading(false)
            return
          }
        } catch (err: any) {
          toast({ title: 'Database Error', description: err.message, variant: 'destructive' })
          setLoading(false)
          return
        }
      }
      const idsSet = new Set(selectedRows.map(s => s.id))
      const updatedList = sows.map(s => idsSet.has(s.id) ? { ...s, status: newStatus } : s)
      setSows(updatedList)
      setCachedData('sows', { sows: updatedList, sourceDocs, servicesMap, companyDocs })
      invalidateCache('dashboard')
      toast({ title: 'Status Updated', description: `${selectedRows.length} SOWs marked as ${newStatus}.` })
      setLoading(false)
    }
  }

  const [form, setForm] = useState({
    client: '', contact: '', phone: '', email: '', clientAddress: '', businessType: 'E-Commerce',
    project: '', projectId: '', quotationRef: '', value: '', timeline: '', issueDate: new Date().toISOString().slice(0, 10), startDate: '', endDate: '',
    objectives: '', deliverables: '', milestones: '',
    payment: '50% advance to start, balance on delivery',
    exclusions: 'Domain registration and renewal, Hosting fees, Third-party API/tool subscriptions, Ad spend',
    revisions: '2 rounds of revisions included per deliverable',
    confidentiality: 'Both parties agree to maintain strict confidentiality of all shared information.',
    jurisdiction: 'Hyderabad, Telangana, India',
    customTerms: compileDefaultSowTerms(null),
    items: [] as any[]
  })

  const searchParams = useSearchParams()

  useEffect(() => {
    const clientId = searchParams.get('clientId') || searchParams.get('prefill_client_id')
    const autoOpen = searchParams.get('autoOpen') || searchParams.get('prefill')

    if (clientId && autoOpen === 'true') {
      const fetchClient = async () => {
        if (isSupabaseConfigured()) {
          const { data: client, error } = await supabase
            .from('crm_clients')
            .select('*')
            .eq('id', clientId)
            .maybeSingle()
          if (client) {
            setForm(prev => ({
              ...prev,
              client: client.business || client.name,
              contact: client.name,
              phone: client.phone || '',
              email: client.email || '',
              clientAddress: client.address || '',
              businessType: client.type || prev.businessType
            }))
            setShowCreate(true)
            const newUrl = window.location.pathname
            window.history.replaceState({}, '', newUrl)
          }
        }
      }
      fetchClient()
    }
  }, [searchParams])

  function resetForm(sow?: SOW | null, docs?: any) {
    if (sow) {
      setForm({
        client: sow.client,
        contact: sow.contact,
        phone: sow.phone,
        email: sow.email || '',
        clientAddress: sow.clientAddress || '',
        quotationRef: sow.quotationRef || '',
        businessType: '',
        project: sow.project,
        projectId: sow.projectId || '',
        value: String(sow.value),
        timeline: sow.timeline,
        issueDate: sow.created || new Date().toISOString().slice(0, 10),
        startDate: sow.startDate || '',
        endDate: sow.endDate || '',
        objectives: sow.objectives,
        deliverables: sow.deliverables,
        milestones: sow.milestones,
        payment: sow.payment,
        exclusions: sow.exclusions,
        revisions: sow.revisions,
        confidentiality: sow.confidentiality || '',
        jurisdiction: sow.jurisdiction,
        customTerms: getSowTerms(sow, docs),
        items: sow.items || []
      })
      setTemplateId((sow as any).template_id || (sow as any).templateId || docs?.defaultTemplateIds?.SOW || docs?.defaultTemplateId || 'modern')
    } else {
      setForm({
        client: '',
        contact: '',
        phone: '',
        email: '',
        clientAddress: '',
        quotationRef: '',
        businessType: 'E-Commerce',
        project: '',
        projectId: '',
        value: '',
        timeline: docs?.sowTimeline || '',
        issueDate: new Date().toISOString().slice(0, 10),
        startDate: '',
        endDate: '',
        objectives: docs?.sowObjectives || '',
        deliverables: docs?.sowDeliverables || '',
        milestones: '',
        payment: '50% advance to start, balance on delivery',
        exclusions: docs?.sowExclusions || '',
        revisions: docs?.sowRevisions || '',
        confidentiality: docs?.sowConfidentiality || '',
        jurisdiction: docs?.sowJurisdiction || '',
        customTerms: compileDefaultSowTerms(docs),
        items: [] as any[]
      })
    }
  }

  useEffect(() => {
    const cached = getCachedData<{ sows: SOW[], sourceDocs: any[], servicesMap: Record<string, any>, companyDocs?: any }>('sows')
    if (cached) hydrateCachedSows(cached, setSows, setSourceDocs, setServicesMap, setCompanyDocs, setLoading, (docs) => setForm(prev => ({ ...prev, customTerms: compileDefaultSowTerms(docs) })))

    async function loadSOWs() {
      if (!cached) setLoading(true)
      if (isSupabaseConfigured()) {
        try {
          const [sRes, qRes, svRes, cRes] = await Promise.all([
            supabase.from('sows').select('*, sow_items(*)').order('created_at', { ascending: false }),
            supabase.from('quotations').select('*, quotation_items(*)').order('created_at', { ascending: false }),
            supabase.from('services').select('id, name, deliverables').eq('status', 'active'),
            supabase.from('company_settings').select('*').limit(1).maybeSingle()
          ])

          if (sRes.error) throw sRes.error

          let mappedSvMap: Record<string, any> = {}
          if (svRes.data) {
            mappedSvMap = {}
            svRes.data.forEach((s: any) => mappedSvMap[s.id] = s)
            setServicesMap(mappedSvMap)
          }

          let docsSettings: any = null
          if (cRes.data && cRes.data.docs) {
            docsSettings = cRes.data.docs
            setCompanyDocs(docsSettings)
            setForm(prev => (prev.client || (prev.items && prev.items.length > 0) ? prev : { ...prev, customTerms: compileDefaultSowTerms(docsSettings) }))
          }

          const docs: any[] = []
          const mappedQuos: any[] = []
          if (qRes.data) {
            qRes.data.forEach((q: any) => {
              const quoItem = {
                id: q.id,
                docId: q.doc_id,
                client: q.client,
                contact: q.contact || '',
                phone: q.phone || '',
                email: q.email || '',
                clientAddress: q.client_address || '',
                projectTitle: q.project_title || '',
                projectId: q.project_id || '',
                amount: Number(q.amount) || 0,
                status: q.status || 'draft',
                serviceIds: q.service_ids || [],
                paymentScheduleId:q.payment_schedule_id || '',
                items:Array.isArray(q.quotation_items)?q.quotation_items:[],
                customTerms: q.custom_terms || '',
                paymentTermsOneTime: q.payment_terms_one_time,
                paymentTermsMonthly: q.payment_terms_monthly,
                extraTerms: q.extra_terms,
                adBudget: q.ad_budget,
                adBudgetPct: q.ad_budget_pct,
                adBudgetFixed: q.ad_budget_fixed,
                adBudgetOverride: q.ad_budget_override,
                adBudgetBillThrough: q.ad_budget_bill_through,
              }
              mappedQuos.push(quoItem)
              docs.push({ type: 'Quotation', id: q.id, docId: q.doc_id, client: q.client, contact: q.contact, phone: q.phone, email: q.email, clientAddress: q.client_address || '', project: q.project_title, projectId: q.project_id || '', value: q.amount, status: q.status, serviceIds: q.service_ids || [] })
            })
          }
          setQuotations(mappedQuos)

          setSourceDocs(docs)

          let mappedSows: SOW[] = []
          if (sRes.data) {
            mappedSows = sRes.data.map((s: any) => ({
              id: s.id,
              docId: s.doc_id,
              client: s.client,
              contact: s.contact || '',
              phone: s.phone || '',
              email: s.email || '',
              clientAddress: s.client_address || '',
              quotationRef: s.quotation_ref || '',
              confidentiality: s.confidentiality || '',
              project: s.project,
              projectId: s.project_id || '',
              value: Number(s.value) || 0,
              timeline: s.timeline || '',
              startDate: s.start_date || '',
              endDate: s.end_date || '',
              objectives: s.objectives || '',
              deliverables: s.deliverables || '',
              milestones: s.milestones || '',
              payment: s.payment || '',
              exclusions: s.exclusions || '',
              revisions: s.revisions || '',
              jurisdiction: s.jurisdiction || '',
              status: s.status || 'draft',
              template_id: s.template_id || '',
              created: s.created,
              history: Array.isArray(s.history) ? s.history : [],
              customTerms: s.custom_terms || '',
              published: s.published || false,
              published_by: s.published_by || '',
              published_at: s.published_at || '',
              viewed_at: s.viewed_at || '',
              downloaded_at: s.downloaded_at || '',
              signed_at: s.signed_at || '',
              published_version: s.published_version || 1,
              visibility_status: s.visibility_status || 'visible',
              ip_address: s.ip_address || '',
              browser: s.browser || '',
              device: s.device || '',
              client_id: s.client_id || '',
              items: s.sow_items || []
            }))
            setSows(mappedSows)
            setPreviewDoc(curr => curr ? (mappedSows.find(item => item.id === curr.id) || curr) : curr)
          }

          setCachedData('sows', { sows: mappedSows, sourceDocs: docs, servicesMap: mappedSvMap, companyDocs: docsSettings })
          setPreviewSourceState('ready')
        } catch (err: any) {
          setPreviewSourceState('error')
          toast({ title: 'Database Error', description: err.message, variant: 'destructive' })
        }
      } else {
        setSows(mockSOWs)
        setCachedData('sows', { sows: mockSOWs, sourceDocs: [], servicesMap: {}, companyDocs: null })
        setPreviewSourceState('ready')
      }
      setLoading(false)
    }
    loadSOWs()

    let rtTimer: ReturnType<typeof setTimeout> | null = null
    let rtChannel: any = null
    if (isSupabaseConfigured()) {
      const scheduleRt = () => {
        if (rtTimer) clearTimeout(rtTimer)
        rtTimer = setTimeout(() => { loadSOWs() }, 100)
      }
      rtChannel = supabase
        .channel('sow-page-realtime')
        .on('postgres_changes', { event: '*', schema: 'public', table: 'sows' }, scheduleRt)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'document_signatures' }, scheduleRt)
        .subscribe()
    }
    return () => {
      if (rtTimer) clearTimeout(rtTimer)
      if (rtChannel) supabase.removeChannel(rtChannel)
    }
  }, [])


  function handleQuotationSelect(docId: string) {
    if (docId === 'none') {
      setForm(prev => ({ ...prev, quotationRef: '' }))
      return
    }
    const q = quotations.find(quo => quo.docId === docId)
    if (!q) return

    // 1. Objectives
    const objectivesText = `To successfully implement and deliver the project for ${q.client || 'Client'} in accordance with the services requested.`

    // 2. Deliverables
    let deliverablesStr = ''
    if (q.items?.length) {
      deliverablesStr = [...q.items].sort((a,b)=>(a.sort_order||0)-(b.sort_order||0)).map(item=>
        [item.service_name,item.description].filter(Boolean).join('\n')).join('\n\n')
    } else if (q.serviceIds && q.serviceIds.length > 0) {
      q.serviceIds.forEach((id: string) => {
        const svc = servicesMap[id]
        if (svc) {
          deliverablesStr += `**${svc.name}**\n`
          if (svc.deliverables && Array.isArray(svc.deliverables)) {
            deliverablesStr += svc.deliverables.map((d: string) => `- ${d}`).join('\n') + '\n\n'
          }
        }
      })
    }

    // 3. Milestones & Payment terms
    let milestonesStr = ''
    let paymentStr = q.paymentTermsOneTime || companyDocs?.paymentTermsOneTime || ''
    if (q.paymentScheduleId) {
      const sched = withNetgainProjectPlan<any>(companyDocs?.paymentSchedules).find((p: any) => p.id === q.paymentScheduleId)
      if (sched && sched.points) {
        milestonesStr = sched.points.map((pt: any, i: number) => `Milestone ${i+1}: ${pt.label} (${pt.pct}%)`).join('\n')
        paymentStr = sched.points.map((pt: any) => `${pt.pct}% on ${pt.label}`).join(', ')
      }
    } else {
      milestonesStr = ''
    }

    // 4. Terms and conditions
    const termsStr = q.customTerms || compileDefaultSowTerms(companyDocs)

    setForm(prev => ({
      ...prev,
      client: q.client || '',
      contact: q.contact || '',
      phone: q.phone || '',
      email: q.email || '',
      clientAddress: q.clientAddress || '',
      project: q.projectTitle || '',
      projectId: q.projectId || '',
      quotationRef: q.docId,
      value: q.amount === undefined ? '' : String(q.amount),
      objectives: objectivesText,
      deliverables: deliverablesStr.trim(),
      milestones: milestonesStr,
      payment: paymentStr,
      customTerms: termsStr,
    }))
    toast({ title: 'Extracted Scope from Quotation' })
  }

  const applyQuotationLink = useEffectEvent((id:string)=>{
    const quote=quotations.find(q=>q.id===id)
    if(!quote) { toast({title:'Quotation not available',variant:'destructive'}); return }
    resetForm(null,companyDocs)
    setTemplateId(classicDraftTemplate('SOW',companyDocs?.defaultTemplateIds?.SOW||companyDocs?.defaultTemplateId))
    handleQuotationSelect(quote.docId)
    setEditItem(null)
    setShowCreate(true)
    setShowPreviewPanel(true)
  })
  const sourceQuoteId=searchParams.get('fromQuotation')
  const handledQuote=useRef('')
  useEffect(()=>{
    if(!sourceQuoteId || previewSourceState!=='ready' || handledQuote.current===sourceQuoteId)return
    handledQuote.current=sourceQuoteId
    applyQuotationLink(sourceQuoteId)
    window.history.replaceState({},'',window.location.pathname)
  },[sourceQuoteId,previewSourceState])

  function buildPayload(f: typeof form | any, clientName: string, project: string, docId: string) {
    let sub = Number(f.value) || 0
    let dAmt = 0
    let tot = Number(f.value) || 0
    let pdfItems: any[] = []
    let deliverablesMarkdown = ''

    if (f.items && f.items.length > 0) {
      sub = f.items.reduce((sum: number, item: any) => sum + (Number(item.unit_price) * Number(item.quantity)), 0)
      const lineDisc = f.items.reduce((sum: number, item: any) => sum + Number(item.discount), 0)
      dAmt = lineDisc
      const lineTax = f.items.reduce((sum: number, item: any) => sum + roundToTwo(((Number(item.unit_price) * Number(item.quantity)) - Number(item.discount)) * (Number(item.tax) / 100)), 0)
      tot = (sub - dAmt) + lineTax

      deliverablesMarkdown = f.items.map((item: any) => `**${item.service_name}**\n${item.description || ''}`).join('\n\n')
      pdfItems = f.items.map((item: any) => {
        const qty = Number(item.quantity) || 1
        const unitVal = Number(item.unit_price) || 0
        return {
          serviceName: item.service_name,
          finalPrice: unitVal,
          price: unitVal,
          quantity: qty,
          category: 'Service',
          pricing_model: 'fixed',
          deliverables: item.description ? item.description.split('\n').filter(Boolean) : []
        }
      })
    } else {
      deliverablesMarkdown = f.deliverables ? f.deliverables.split('\n').filter(Boolean).map((d: string) => d.trim().startsWith('-') || d.trim().startsWith('•') ? d : `- ${d}`).join('\n') : ''
    }

    const contentParts = [
      '## Project Overview',
      `**Project:** ${project}`,
      `**Document Date:** ${f.issueDate || ''}`,
      f.quotationRef ? `**Quotation Reference:** ${f.quotationRef}` : '',
      f.startDate ? `**Start Date:** ${f.startDate}` : '',
      f.endDate ? `**Target End Date:** ${f.endDate}` : '',
      f.contact ? `**Client Name:** ${f.contact}` : '',
      `**Business Name:** ${clientName}`,
      f.clientAddress ? `**Client Address:** ${f.clientAddress}` : '',
      f.phone ? `**Phone:** ${f.phone}` : '',
      f.email ? `**Email:** ${f.email}` : '',
      `**Contract Value:** ${formatCurrency(tot)}`,
    ].filter(Boolean)

    if (f.objectives && f.objectives.trim()) {
      contentParts.push('## Objectives', f.objectives)
    }
    // When structured service items exist, their descriptions are already
    // rendered inside the investment table. Avoid printing the same block twice.
    if (deliverablesMarkdown && (!f.items || f.items.length === 0)) {
      contentParts.push('## Deliverables', deliverablesMarkdown)
    }
    if (f.milestones && f.milestones.trim()) {
      contentParts.push('## Project Milestones', f.milestones.split('\n').filter(Boolean).map((m: any, i: number) => `**Milestone ${i + 1}:** ${m}`).join('\n'))
    }
    if (f.payment && f.payment.trim()) {
      contentParts.push('## Payment Terms', f.payment)
    }
    if (f.confidentiality && f.confidentiality.trim()) {
      contentParts.push('## Confidentiality', f.confidentiality)
    }
    if (f.revisions && f.revisions.trim()) {
      contentParts.push('## Revision Policy', f.revisions)
    }
    if (f.exclusions && f.exclusions.trim()) {
      contentParts.push('## Exclusions', f.exclusions.split(',').map((e: any) => e.trim()).filter(Boolean).map((e: any) => `- ${e}`).join('\n'))
    }
    if (f.jurisdiction && f.jurisdiction.trim()) {
      contentParts.push('## Jurisdiction', `This agreement shall be governed by the laws of **${f.jurisdiction}**.`)
    }

    const content = contentParts.join('\n\n')
    return {
      docType: 'SOW' as const,
      status: f.status || 'draft',
      docNumber: docId,
      date: f.issueDate || new Date().toISOString().slice(0, 10),
      timeline: f.timeline || '',
      effectiveDate: f.startDate || '',
      endDate: f.endDate || '',
      templateId: f.template_id || templateId,
      clientName: f.contact || clientName,
      projectTitle: project || `SOW - ${clientName}`,
      companyName: clientName,
      clientInfo: { mobile: f.phone, email: f.email, address: f.clientAddress },
      templateFields: {
        timeline:f.timeline || '',isPublished:f.published===true,
        quotationRef: f.quotationRef || '', objectives: f.objectives || '', deliverables: f.deliverables || '',
        milestones: f.milestones || '', payment: f.payment || '', exclusions: f.exclusions || '',
        revisions: f.revisions || '', confidentiality: f.confidentiality || '', jurisdiction: f.jurisdiction || '',
        startDate: f.startDate || '', endDate: f.endDate || '', issueDate: f.issueDate || '',
      },
      content,
      items: pdfItems,
      subtotal: sub,
      discountTotal: dAmt,
      grandTotal: tot,
      docsSettings: {
        customTerms: f.customTerms || getSowTerms(f, companyDocs)
      }
    }
  }

  async function downloadSowPdf(sow: SOW, forceClientSide = false, isPreview = false) {
    const payload = buildPayload({ ...sow, value: String(sow.value), email: sow.email || '', businessType: '', issueDate: sow.created, customTerms: sow.customTerms || '' }, sow.client, sow.project, sow.docId)
    payload.templateId = sow.template_id || templateId
    if (!(sow.status === 'signed' || sow.status === 'completed' || sow.signed_at) || forceClientSide) {
      const customResult = await renderUploadedTemplate('SOW', payload, !isPreview)
      if (customResult) return customResult
    }
    if ((isRefreshedClassic(sow.template_id) || sow.status === 'signed' || sow.status === 'completed' || sow.signed_at) && !forceClientSide) {
      const cacheBuster = buildSowCacheBuster(sow.status, sow.signed_at)
      const res = await fetchStaffPdf(`/api/document-pdf?id=${sow.id}&type=SOW&v=${cacheBuster}`, { cache: 'no-store' })
      if (!res.ok) { const e = await res.json().catch(() => ({})); throw new Error(e.error || 'PDF failed') }
      const blob = await res.blob()
      const url = URL.createObjectURL(blob)
      if (isPreview) return url
      const a = document.createElement('a'); a.href = url
      a.download = `SOW_${sow.docId}_${sow.client.replace(/\s+/g, '_')}.pdf`
      document.body.appendChild(a); a.click(); document.body.removeChild(a)
      setTimeout(() => URL.revokeObjectURL(url), 1000)
      return url
    }

    const res = await fetchStaffPdf('/api/generate-pdf', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) })
    if (!res.ok) { const e = await res.json().catch(() => ({})); throw new Error(e.error || 'PDF failed') }
    const blob = await res.blob()
    const url = URL.createObjectURL(blob)
    if (isPreview) return url
    const a = document.createElement('a'); a.href = url
    a.download = `SOW_${sow.docId}_${sow.client.replace(/\s+/g, '_')}.pdf`
    document.body.appendChild(a); a.click(); document.body.removeChild(a)
    setTimeout(() => URL.revokeObjectURL(url), 1000)
    return url
  }

  useAdminDocumentPreview(sows, previewSourceState, handlePreview)

  async function handlePreview(sow: SOW) {
    try {
      await openPreview(sow, () => downloadSowPdf(sow, false, true))
    } catch (e: any) {
      toast({ title: 'Preview failed', description: e.message, variant: 'destructive' })
    }
  }

  async function handleDownload(sow: SOW) {
    setDownloadingId(sow.id)
    try {
      const result = await downloadSowPdf(sow)
      toast({ title: result === 'print' ? 'Print dialog opened' : `✅ ${sow.docId} downloaded`, description: result === 'print' ? 'Choose “Save as PDF” in the print dialog to keep this uploaded design.' : undefined })
    }
    catch (e: any) { toast({ title: 'Download failed', description: e.message, variant: 'destructive' }) }
    finally { setDownloadingId(null) }
  }

  async function updateStatus(id: string, status: string) {
    const targetSow = sows.find(s => s.id === id)
    if (!targetSow) return
    const newHistory = [...targetSow.history, { date: new Date().toISOString().split('T')[0], action: `Status changed to ${status}` }]

    const prevSows = sows
    const updatedList = sows.map(s => s.id === id ? { ...s, status, history: newHistory } : s)
    setSows(updatedList)
    setCachedData('sows', { sows: updatedList, sourceDocs, servicesMap, companyDocs })
    invalidateCache('dashboard')

    if (isSupabaseConfigured()) {
      try {
        const { error, data } = await supabase
          .from('sows')
          .update({ status, history: newHistory })
          .eq('id', id).select('id').maybeSingle()
        if (error || !data) {
          setSows(prevSows)
          setCachedData('sows', { sows: prevSows, sourceDocs, servicesMap, companyDocs })
          toast({ title: 'Error updating status', description: error?.message || 'No change was saved.', variant: 'destructive' })
        }
      } catch (err: any) {
        setSows(prevSows)
        setCachedData('sows', { sows: prevSows, sourceDocs, servicesMap, companyDocs })
        toast({ title: 'Database Error', description: err.message, variant: 'destructive' })
      }
    }
  }

  async function handlePublishAction(action: 'publish' | 'unpublish' | 'hide' | 'republish' | 'replace' | 'show') {
    if (!publishDoc) return
    const id = publishDoc.id
    
    if (user?.role === 'Employee') {
      throw new Error("Permission Denied: Employees cannot publish documents. Please request publication from a Founder or Admin.")
    }

    let updates: any = {}
    let logMessage = ''
    const nextVer = (publishDoc.published_version || 1) + 1

    if (action === 'publish') {
      updates = {
        published: true,
        published_by: user?.email || 'Founder/Admin',
        published_at: new Date().toISOString(),
        visibility_status: 'visible',
        viewed_at: null,
        downloaded_at: null,
        published_version: 1
      }
      logMessage = 'Document published to Client Portal'
    } else if (action === 'unpublish') {
      updates = {
        published: false,
        published_by: null,
        published_at: null,
      }
      logMessage = 'Document unpublished from Client Portal'
    } else if (action === 'hide') {
      updates = {
        visibility_status: 'hidden'
      }
      logMessage = 'Document hidden from Client Portal'
    } else if (action === 'show') {
      updates = {
        visibility_status: 'visible'
      }
      logMessage = 'Document made visible in Client Portal'
    } else if (action === 'republish') {
      updates = {
        published: true,
        published_by: user?.email || 'Founder/Admin',
        published_at: new Date().toISOString(),
        visibility_status: 'visible',
        viewed_at: null,
        downloaded_at: null,
        published_version: nextVer,
      }
      logMessage = `Document republished (Version ${nextVer})`
    } else if (action === 'replace') {
      updates = {
        published: true,
        published_by: user?.email || 'Founder/Admin',
        published_at: new Date().toISOString(),
        visibility_status: 'visible',
        viewed_at: null,
        downloaded_at: null,
      }
      logMessage = 'Document replaced with updated version'
    }

    const updatedHistory = [
      ...(publishDoc.history || []),
      ...(['publish', 'republish', 'replace'].includes(action) ? [
        ...(publishDoc.viewed_at ? [{ date: publishDoc.viewed_at, action: 'PDF opened on previous publication' }] : []),
        ...(publishDoc.downloaded_at ? [{ date: publishDoc.downloaded_at, action: 'PDF download served on previous publication' }] : []),
      ] : []),
      { date: new Date().toISOString().split('T')[0], action: logMessage }
    ]
    updates.history = updatedHistory

    if (isSupabaseConfigured()) {
      if (action === 'publish' || action === 'republish' || action === 'replace') {
        updates = await publishDocumentEdition('SOW', id)
      } else {
        requireSavedRow(await supabase
          .from('sows')
          .update(updates)
          .eq('id', id).select('id').maybeSingle())
      }
    }

    const updatedList = sows.map(s => s.id === id ? { ...s, ...updates } : s)
    setSows(updatedList)
    setCachedData('sows', { sows: updatedList, sourceDocs, servicesMap, companyDocs })
    invalidateCache('dashboard')

    // 🔔 Push notification to client when SOW is published
    if (action === 'publish' || action === 'republish' || action === 'replace') {
      const clientId = publishDoc.email || publishDoc.client
      if (clientId) {
        const targetType = publishDoc.email ? 'client' : 'company'
        const targetId = publishDoc.email || publishDoc.client
        fetch('/api/push/send', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            targetType,
            targetId,
            payload: {
              title: '📄 Scope of Work Shared',
              body: `A Scope of Work document has been ${action === 'publish' ? 'shared' : 'updated'} in your portal. Tap to review and sign.`,
              url: '/client/dashboard',
              type: 'document',
              tag: `sow-${id}`,
            }
          })
        }).catch(console.warn)
      }
    }
  }


  async function handleDelete() {
    if (!deleteId) return
    const updatedList = sows.filter(s => s.id !== deleteId)
    setSows(updatedList)
    setCachedData('sows', { sows: updatedList, sourceDocs, servicesMap })
    invalidateCache('dashboard')
    setDeleteId(null)
    toast({ title: 'SOW deleted' })
  }


  const handleGenerate = async () => {
    const selectedQuote = quotations.find(quote=>quote.docId===form.quotationRef)
    if (selectedQuote && !compatibleDocumentSources(selectedQuote, {id:'draft',docId:'draft',client:form.client,projectId:form.projectId,quotationRef:form.quotationRef})) {
      toast({title:'Quotation does not match this client or project',description:'Select the right quotation or remove the link before saving.',variant:'destructive'})
      return
    }
    if (!form.client || !form.project) {
      toast({ title: 'Client and Project name are required', variant: 'destructive' }); return
    }
    setGenerating(true)
    try {
      const docId = editItem ? editItem.docId : generateDocId('NG-SOW')
      const targetId = editItem ? editItem.id : nextSowId()
      const targetCreated = form.issueDate || new Date().toISOString().slice(0, 10)
      const targetHistory = editItem 
        ? [...editItem.history, { date: new Date().toISOString().split('T')[0], action: 'Document updated' }] 
        : [{ date: new Date().toISOString().split('T')[0], action: 'Document generated' }]
      const targetStatus = editItem ? editItem.status : 'draft'

      const lineSubtotal = form.items && form.items.length > 0
        ? form.items.reduce((sum: number, item: any) => sum + (Number(item.unit_price) * Number(item.quantity)), 0)
        : Number(form.value) || 0
      const lineDiscount = form.items && form.items.length > 0
        ? form.items.reduce((sum: number, item: any) => sum + Number(item.discount), 0)
        : 0
      const lineTax = form.items && form.items.length > 0
        ? form.items.reduce((sum: number, item: any) => sum + roundToTwo(((Number(item.unit_price) * Number(item.quantity)) - Number(item.discount)) * (Number(item.tax) / 100)), 0)
        : 0
      const calculatedValue = (lineSubtotal - lineDiscount) + lineTax

      const newSOW: SOW = { 
        id: targetId, 
        docId, 
        client: form.client, 
        contact: form.contact, 
        phone: form.phone,
        email: form.email || '',
        clientAddress: form.clientAddress,
        quotationRef: form.quotationRef,
        project: form.project, 
        projectId: form.projectId,
        value: calculatedValue, 
        timeline: form.timeline, 
        startDate: form.startDate,
        endDate: form.endDate,
        confidentiality: form.confidentiality,
        objectives: form.objectives, 
        deliverables: form.deliverables, 
        milestones: form.milestones, 
        payment: form.payment, 
        exclusions: form.exclusions, 
        revisions: form.revisions, 
        jurisdiction: form.jurisdiction, 
        status: targetStatus, 
        created: targetCreated, 
        template_id: templateId,
        history: targetHistory,
        customTerms: form.customTerms,
        items: form.items || []
      }

      if (isSupabaseConfigured()) {
        const dbPayload = {
          id: targetId,
          doc_id: docId,
          client: form.client,
          contact: form.contact,
          phone: form.phone,
          email: form.email || '',
          client_address: form.clientAddress || null,
          quotation_ref: form.quotationRef || null,
          project: form.project,
          project_id: form.projectId || null,
          value: calculatedValue,
          timeline: form.timeline,
          start_date: form.startDate || null,
          end_date: form.endDate || null,
          confidentiality: form.confidentiality,
          objectives: form.objectives,
          deliverables: form.deliverables,
          milestones: form.milestones,
          payment: form.payment,
          exclusions: form.exclusions,
          revisions: form.revisions,
          jurisdiction: form.jurisdiction,
          status: targetStatus,
          created: targetCreated,
          history: targetHistory,
          custom_terms: form.customTerms,
          template_id: templateId
        }

        const { error } = await supabase.rpc('save_sow_with_items', {
          p_document: dbPayload,
          p_items: form.items || [],
          p_edit: Boolean(editItem),
        })
        if (error) {
          toast({ title: 'Could not save Scope of Work', description: error.message, variant: 'destructive' })
          return
        }
      }

      if (editItem) {
        const updatedList = sows.map(s => s.id === editItem.id ? newSOW : s)
        setSows(updatedList)
        setCachedData('sows', { sows: updatedList, sourceDocs, servicesMap, companyDocs })
        toast({ title: '✅ SOW Updated!', description: `${docId} saved. Use Actions → Download to get the PDF.` })
      } else {
        const updatedList = [newSOW, ...sows]
        setSows(updatedList)
        setCachedData('sows', { sows: updatedList, sourceDocs, servicesMap, companyDocs })
        toast({ title: '✅ SOW Generated!', description: `${docId} saved. Use Actions → Download to get the PDF.` })
      }
      invalidateCache('dashboard')
      
      setShowCreate(false)
      setEditItem(null)
      resetForm(null, companyDocs)

    } catch (e: any) { toast({ title: 'PDF Error', description: e.message, variant: 'destructive' }) }
    finally { setGenerating(false) }
  }



  return (
    <div className="space-y-6">
      <PageHeader
        title="Scope of Work"
        description="Generate detailed scope of work documents."
        breadcrumbs={[
          { label: 'Dashboard', href: '/dashboard' },
          { label: 'Documents', href: '/documents' },
          { label: 'Scope of Work' }
        ]}
        primaryAction={{
          label: 'New SOW',
          onClick: () => { resetForm(null, companyDocs); setTemplateId(classicDraftTemplate('SOW',companyDocs?.defaultTemplateIds?.SOW||companyDocs?.defaultTemplateId)); setShowPreviewPanel(true); setShowCreate(true) },
          icon: Plus,
          variant: 'gold'
        }}
      />
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4" aria-label="Scope of Work summary">
        {[
          { label: 'Total', value: sows.length },
          { label: 'Signed', value: sows.filter(s => s.status.trim().toLowerCase() === 'signed').length },
          { label: 'Draft', value: sows.filter(s => s.status.trim().toLowerCase() === 'draft').length },
          { label: 'Sent', value: sows.filter(s => ['sent', 'sent to client'].includes(s.status.trim().toLowerCase())).length }
        ].map(stat => (
          <Card key={stat.label}><CardContent className="p-4">
            <p className="text-xs text-muted-foreground">{stat.label}</p>
            <p className="text-2xl font-bold mt-1">{loading ? '—' : stat.value}</p>
          </CardContent></Card>
        ))}
      </div>

      <DataTable
        compact={row => ({ title: row.docId, subtitle: row.client, value: row.value > 0 ? formatCurrency(row.value) : '–', status: documentStatusLabel(row.displayStatus) })}
        tabletColumns={['docId', 'client', 'value', 'displayStatus', 'actions']}
        data={sows.map(row => ({ ...row, displayStatus: documentStatus('SOW', row) }))}
        columns={columns}
        searchPlaceholder="Search Scope of Works..."
        searchKeys={['client', 'project', 'docId']}
        exportFileName="sows"
        initialSearch={searchParams.get('search') || searchParams.get('client') || ''}
        savedFiltersKey="sow"
        enableBulkSelect={true}
        bulkActions={[
          { label: 'Delete Selected', action: 'delete', variant: 'destructive', icon: Trash2 },


        ]}
        onBulkAction={handleBulkAction}
        filterDefs={[
          {
            key: 'displayStatus',
            label: 'Status',
            options: Array.from(new Set(sows.map(row => documentStatus('SOW', row)))).sort().map(s => ({ label: documentStatusLabel(s), value: s }))
          }
        ]}
        emptyTitle="No Scope of Works found"
        emptyDescription="Create your first SOW or adjust your filters."
        emptyIcon={FileText}
        emptyAction={{ label: 'New SOW', onClick: () => { resetForm(null, companyDocs); setTemplateId(classicDraftTemplate('SOW',companyDocs?.defaultTemplateIds?.SOW||companyDocs?.defaultTemplateId)); setShowPreviewPanel(true); setShowCreate(true) }, icon: Plus }}
      />

      <Drawer
        isOpen={showCreate}
        onClose={() => { setShowCreate(false); setEditItem(null); resetForm(null, companyDocs); setShowPreviewPanel(false); }}
        title={editItem ? "Edit Scope of Work" : "Generate Scope of Work"}
        description="Choose a template, configure client details, project name, duration, service deliverables, milestones, and exclusions."
        widthClass="max-w-7xl"
        footer={
          <>
            <Button variant="outline" size="sm" onClick={() => setShowPreviewPanel(v => !v)} className="gap-1.5 sm:mr-auto">
              <Eye className="h-3.5 w-3.5" />
              {showPreviewPanel ? 'Hide Preview' : 'Show Preview'}
            </Button>
            <Button variant="outline" size="sm" onClick={() => { setShowCreate(false); setEditItem(null); }}>Cancel</Button>
            <Button variant="gold" size="sm" onClick={handleGenerate} disabled={generating}>
              {generating ? <><Loader2 className="h-4 w-4 animate-spin mr-1.5" />{editItem ? 'Saving...' : 'Generating...'}</> : (editItem ? 'Save Changes' : 'Generate SOW')}
            </Button>
          </>
        }
      >
        <div className={showPreviewPanel ? 'grid grid-cols-1 items-start gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(360px,36%)]' : ''}>
          {/* Left: Form */}
          <div className="min-w-0 overflow-auto">
            {/* Template Selector */}
            <div className="mb-5 pb-5 border-b border-border">
              <p className="text-xs font-bold uppercase tracking-wider text-gold mb-3">Document Template</p>
              <TemplateSelector
                category="SOW"
                value={templateId}
                onChange={setTemplateId}
                onPreview={async (id) => {
                  const previewPayload = buildPayload(
                    {
                      ...form,
                      value: form.value || (form.items && form.items.length > 0 ? form.value : '60000'),
                      timeline: form.timeline || '6 Weeks',
                      objectives: form.objectives || 'Deliver high-converting full-stack web experience and growth architecture.',
                      deliverables: form.deliverables || 'UI/UX Design System\nResponsive Web Application\nAnalytics & Tracking Setup',
                    },
                    form.client || 'Preview Client',
                    form.project || 'SOW Preview',
                    'PREVIEW-SOW'
                  )
                  previewPayload.templateId = id
                  try {
                    await openPreview({ ...form, docId: 'PREVIEW', id: 'preview' } as any, async () => {
                      const customUrl = await renderUploadedTemplate('SOW', previewPayload, false)
                      if (customUrl) return customUrl
                      const res = await fetchStaffPdf('/api/generate-pdf', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(previewPayload) })
                      if (!res.ok) throw new Error('Could not render template')
                      return URL.createObjectURL(await res.blob())
                    })
                  } catch (e: any) {
                    toast({ title: 'Preview failed', description: e.message, variant: 'destructive' })
                  }
                }}
              />
            </div>
          <div className="space-y-5 py-2">
            {quotations.length > 0 && (
              <div className="bg-muted/30 p-4 rounded-lg border border-border space-y-4">
                <p className="text-xs font-semibold text-gold uppercase tracking-wide">Extract Details from Existing Documents</p>
                <div className="grid grid-cols-1 gap-4">
                  {quotations.length > 0 && (
                    <div className="space-y-1">
                      <Label>Prefill from quotation</Label>
                      <Select value={form.quotationRef || 'none'} onValueChange={handleQuotationSelect}>
                        <SelectTrigger><SelectValue placeholder="Select quotation..." /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="none">No quotation linked</SelectItem>
                          {quotations.map(q => (
                            <SelectItem key={q.docId} value={q.docId}>
                              {q.docId} · {q.client} · {q.status||'draft'}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      <p className="text-[10px] text-muted-foreground">Fills Client Info, Project Name, Deliverables, Payment Terms, and SOW Terms.</p>
                    </div>
                  )}
                </div>
              </div>
            )}
            <div>
              <p className="text-xs font-semibold text-gold mb-3 uppercase tracking-wide">Client & Project</p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label>Company Name *</Label>
                  <ClientAutocomplete
                    placeholder="Client company"
                    value={form.client}
                    onChange={v => setForm({ ...form, client: v })}
                    onSelect={client => setForm({
                      ...form,
                      client: client.business || client.name,
                      contact: client.name,
                      phone: client.phone || '',
                      email: client.email || '',
                      clientAddress: client.address || '',
                      businessType: client.type || form.businessType
                    })}
                  />
                </div>
                <div className="space-y-1"><Label>Contact Person</Label><Input placeholder="Representative" value={form.contact} onChange={e => setForm({ ...form, contact: e.target.value })} /></div>
                <div className="space-y-1"><Label>Phone</Label><Input placeholder="Client phone" value={form.phone} onChange={e => setForm({ ...form, phone: e.target.value })} /></div>
                <div className="space-y-1"><Label>Client Email</Label><Input type="email" placeholder="client@company.com" value={form.email || ''} onChange={e => setForm({ ...form, email: e.target.value })} /></div>
                <div className="col-span-1 sm:col-span-2 space-y-1"><Label>Client Address</Label><Textarea rows={2} placeholder="Registered or billing address" value={form.clientAddress} onChange={e => setForm({ ...form, clientAddress: e.target.value })} /></div>
                <div className="space-y-1"><Label>Issue Date *</Label><Input type="date" value={form.issueDate} onChange={e => setForm({ ...form, issueDate: e.target.value })} /></div>
        <div className="col-span-1 sm:col-span-2 space-y-1"><Label>Project Name *</Label><Input placeholder="e.g. E-Commerce Platform Build" value={form.project} onChange={e => setForm({ ...form, project: e.target.value })} /></div>
                <div className="col-span-1 sm:col-span-2"><ProjectAssociationField clientName={form.client} value={form.projectId} onChange={projectId => setForm({ ...form, projectId })} /></div>
                <div className="space-y-1">
                  <Label>Contract Value (₹)</Label>
                  <Input 
                    type="number" 
                    placeholder="149999" 
                    value={form.items && form.items.length > 0
                      ? form.items.reduce((sum, item) => sum + item.total, 0)
                      : form.value} 
                    onChange={e => setForm({ ...form, value: e.target.value })} 
                    readOnly={form.items && form.items.length > 0}
                    className={form.items && form.items.length > 0 ? "bg-muted/50 cursor-not-allowed font-medium text-gold" : ""}
                  />
                </div>
                <div className="space-y-1"><Label>Timeline</Label><Input placeholder="e.g. 8 Weeks from kickoff" value={form.timeline} onChange={e => setForm({ ...form, timeline: e.target.value })} /></div>
                <div className="space-y-1"><Label>Start Date</Label><Input type="date" value={form.startDate} onChange={e => setForm({ ...form, startDate: e.target.value })} /></div>
                <div className="space-y-1"><Label>Target End Date</Label><Input type="date" value={form.endDate} onChange={e => setForm({ ...form, endDate: e.target.value })} /></div>
              </div>
            </div>
            <div>
              <p className="text-xs font-semibold text-gold mb-3 uppercase tracking-wide">Scope Details</p>
              <div className="space-y-3">
                <div className="space-y-1"><Label>Objectives</Label><Textarea className="h-16 resize-none" placeholder="What will be achieved? What problems are solved?" value={form.objectives} onChange={e => setForm({ ...form, objectives: e.target.value })} /></div>
                
                {(!form.items || (form.items.length === 0 && form.deliverables)) ? (
                  <>
                    <div className="space-y-1">
                      <Label>Search & Add Service Deliverables</Label>
                      <ServiceAutocomplete
                        placeholder="Search for a service to append..."
                        onSelect={(svc) => {
                          const bulletPoints = svc.deliverables && Array.isArray(svc.deliverables)
                            ? svc.deliverables.map((d: string) => `- ${d}`).join('\n')
                            : ''
                          const entry = `**${svc.name}**\n${bulletPoints}`
                          setForm(prev => ({
                            ...prev,
                            deliverables: prev.deliverables ? `${prev.deliverables}\n\n${entry}` : entry
                          }))
                          toast({ title: `${svc.name} deliverables added` })
                        }}
                      />
                    </div>
                    <div className="space-y-1"><Label>Deliverables (one per line)</Label><Textarea className="h-24 resize-none" placeholder="Fully functional Shopify store&#10;Mobile responsive design..." value={form.deliverables} onChange={e => setForm({ ...form, deliverables: e.target.value })} /></div>
                  </>
                ) : (
                  <div className="space-y-1">
                    <LineItemsTable
                      items={form.items}
                      onChange={(items) => setForm({ ...form, items })}
                    />
                  </div>
                )}

                <div className="space-y-1"><Label>Milestones (one per line)</Label><Textarea className="h-20 resize-none" placeholder="Discovery & Kickoff (Week 1)&#10;Design Mockups (Week 2-3)&#10;Development (Week 4-7)&#10;Testing & Launch (Week 8)" value={form.milestones} onChange={e => setForm({ ...form, milestones: e.target.value })} /></div>
              </div>
            </div>
            <div>
              <p className="text-xs font-semibold text-gold mb-3 uppercase tracking-wide">Terms & Conditions</p>
              <div className="space-y-3">
                <div className="space-y-1"><Label>Payment Terms</Label><Input value={form.payment} onChange={e => setForm({ ...form, payment: e.target.value })} /></div>
                <div className="space-y-1"><Label>Exclusions (comma-separated)</Label><Textarea className="h-14 resize-none" value={form.exclusions} onChange={e => setForm({ ...form, exclusions: e.target.value })} /></div>
                <div className="space-y-1"><Label>Revision Policy</Label><Input value={form.revisions} onChange={e => setForm({ ...form, revisions: e.target.value })} /></div>
                <div className="space-y-1"><Label>Confidentiality</Label><Textarea className="h-14 resize-none" value={form.confidentiality} onChange={e => setForm({ ...form, confidentiality: e.target.value })} /></div>
                <div className="space-y-1"><Label>Jurisdiction</Label><Input value={form.jurisdiction} onChange={e => setForm({ ...form, jurisdiction: e.target.value })} /></div>
                <div className="space-y-1">
                  <Label>Terms & Conditions Bottom Block (One per line)</Label>
                  <Textarea className="h-32 font-mono text-xs" placeholder="Enter each term on a new line..." value={form.customTerms} onChange={e => setForm({ ...form, customTerms: e.target.value })} />
                </div>
              </div>
            </div>
          </div>
          </div>
          {/* Right: Live Preview */}
          {showPreviewPanel && (
            <div className="order-first h-[62dvh] min-w-0 lg:sticky lg:top-4 lg:order-last lg:h-[calc(100dvh-13rem)]">
              <LivePreviewPanel
                payload={form.client ? buildPayload(form, form.client, form.project, 'PREVIEW') : null}
                visible
              />
            </div>
          )}
        </div>
      </Drawer>

      {/* Delete Confirmation */}
      <DeleteDialog
        isOpen={!!deleteId}
        onClose={() => setDeleteId(null)}
        title="Delete SOW?"
        description="This action cannot be undone. This will permanently delete the SOW reference."
        confirmLabel="Delete SOW"
        onConfirm={handleDelete}
      />

      <Dialog open={!!historyDoc} onOpenChange={(open) => !open && setHistoryDoc(null)}>
        <DialogContent className="max-w-lg">
          <DialogHeader className="border-b border-border pb-3">
            <DialogTitle>Document History - {historyDoc?.docId}</DialogTitle>
            <p className="text-xs text-muted-foreground mt-1">{historyDoc?.client} · Saved PDF editions appear alongside activity</p>
          </DialogHeader>
          <div className="space-y-2 py-4 max-h-[50vh] overflow-y-auto">
            {/* Show revision notes prominently if status is needs revision */}
            {historyDoc?.status === 'needs revision' && (() => {
              const revEntry = historyDoc.history.slice().reverse().find(h => h.action.startsWith('Client requested changes'))
              return revEntry ? (
                <div className="bg-amber-500/10 border border-amber-500/20 rounded-lg p-3 mb-3">
                  <p className="text-xs font-bold text-amber-400 mb-1">⚠ Client Requested Changes</p>
                  <p className="text-sm text-amber-200 leading-snug">{revEntry.action.replace('Client requested changes: ', '').replace(/^"|"$/g, '')}</p>
                  <p className="text-[10px] text-amber-400 mt-1">{revEntry.date}</p>
                </div>
              ) : null
            })()}
            {historyDoc?.history.slice().reverse().map((h, i) => (
              <div key={i} className="flex items-center gap-3 p-3 rounded-lg border border-border transition-colors hover:bg-muted/30">
                <div className="flex-1 flex items-center gap-3">
                  <div className="w-2 h-2 rounded-full bg-gold/50 shrink-0" />
                  <div>
                    <p className="text-sm font-medium">{h.action}</p>
                    <p className="text-xs text-muted-foreground">{h.date}</p>
                  </div>
                </div>
                {h.edition && historyDoc ? (
                  <Button variant="outline" size="sm" className="shrink-0 gap-1.5" onClick={() => {
                    void downloadDocumentEdition('SOW',historyDoc.id,historyDoc.docId,h.edition!).catch(error=>toast({title:'Could not download this PDF edition',description:error.message,variant:'destructive'}))
                  }}><Download className="h-3.5 w-3.5" /> PDF v{h.edition.version}</Button>
                ) : null}
              </div>
            ))}
          </div>
          <DialogFooter className="border-t border-border pt-3">
            <Button variant="outline" size="sm" onClick={() => setHistoryDoc(null)}>Close</Button>
            <Button variant="gold" size="sm" onClick={() => historyDoc && handleDownload(historyDoc)} disabled={downloadingId === historyDoc?.id} className="gap-1.5">
              {downloadingId === historyDoc?.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Download className="h-3.5 w-3.5" />}
              Download Latest
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ShareDialog
        open={!!shareDoc}
        onOpenChange={(open) => !open && setShareDoc(null)}
        title={shareDoc?.title || ''}
        initialEmail={shareDoc ? sows.find(s => s.id === shareDoc.id)?.email || '' : ''}
        initialSubject={shareDoc ? (() => {
          const sow = sows.find(s => s.id === shareDoc.id)
          if (!sow) return ''
          const isDone = sow.status === 'signed' || sow.status === 'completed'
          return isDone
            ? `Final Scope of Work: ${sow.docId} - ${sow.project || sow.client}`
            : `Scope of Work: ${sow.docId} - ${sow.project || sow.client}`
        })() : ''}
        initialMessage={shareDoc ? (() => {
          const sow = sows.find(s => s.id === shareDoc.id)
          if (!sow) return ''
          const isDone = sow.status === 'signed' || sow.status === 'completed'
          return isDone
            ? `Dear ${sow.client},\n\nPlease find attached the signed/final Scope of Work document ${sow.docId} for your project "${sow.project || 'Services'}".\n\nProject Value: ${formatCurrency(sow.value)}\nTimeline: ${sow.timeline || 'As discussed'}\n\nThank you for your business!\n\nBest regards,\nNetgain Team`
            : `Dear ${sow.client},\n\nPlease find attached the Scope of Work document ${sow.docId} for your project "${sow.project || 'Services'}".\n\nProject Value: ${formatCurrency(sow.value)}\nTimeline: ${sow.timeline || 'As discussed'}\n\nKindly review and revert with your confirmation.\n\nBest regards,\nNetgain Team`
        })() : ''}
        initialPhone={shareDoc ? sows.find(s => s.id === shareDoc.id)?.phone || '' : ''}
        initialWhatsappMessage={shareDoc ? (() => {
          const sow = sows.find(s => s.id === shareDoc.id)
          if (!sow) return ''
          const isDone = sow.status === 'signed' || sow.status === 'completed'
          return isDone
            ? `Dear ${sow.client}, please find attached the signed Scope of Work ${sow.docId} for "${sow.project || 'Services'}" (${formatCurrency(sow.value)}). Thank you! - Netgain Team`
            : `Dear ${sow.client}, please find attached your Scope of Work ${sow.docId} for "${sow.project || 'Services'}" (${formatCurrency(sow.value)}). Please review and confirm. - Netgain Team`
        })() : ''}
        onSend={async (methods, emailDetails, whatsappDetails) => {
          if (!shareDoc) return

          const sow = sows.find(s => s.id === shareDoc.id)
          if (!sow) throw new Error('SOW not found')

          const isDone = sow.status === 'signed' || sow.status === 'completed'
          const { data: { session } } = await supabase.auth.getSession()
          const token = session?.access_token
          const headers: Record<string, string> = { 'Content-Type': 'application/json' }
          if (token) headers['Authorization'] = `Bearer ${token}`

          const sharedPdfFilename = `SOW_${sow.docId}_${sow.client.replace(/\s+/g, '_')}.pdf`
          const sharedPdfPayload = (methods.includes('email') || methods.includes('whatsapp'))
            ? buildPayload({
                ...sow,
                value: String(sow.value),
                email: sow.email || '',
                businessType: '',
                issueDate: sow.created,
                startDate: sow.startDate || '',
                endDate: sow.endDate || '',
                confidentiality: sow.confidentiality || '',
                customTerms: sow.customTerms || ''
              } as any, sow.client, sow.project, sow.docId)
            : undefined

          let sentHistory = [...(sow.history || [])]
          for (const method of methods) {
            let recipient = ''
            let message = ''
            let subject = ''
            const pdfPayload = (method === 'email' || method === 'whatsapp') ? sharedPdfPayload : undefined

            if (method === 'email') {
              recipient = emailDetails?.recipient || sow.email || ''
              subject = emailDetails?.subject || (isDone ? `Final Scope of Work: ${sow.docId} - ${sow.project || sow.client}` : `Scope of Work: ${sow.docId} - ${sow.project || sow.client}`)
              message = emailDetails?.message || (isDone
                ? `Dear ${sow.client},\n\nPlease find attached the signed/final Scope of Work document ${sow.docId} for your project "${sow.project || 'Services'}".\n\nProject Value: ${formatCurrency(sow.value)}\nTimeline: ${sow.timeline || 'As discussed'}\n\nThank you for your business!\n\nBest regards,\nNetgain Team`
                : `Dear ${sow.client},\n\nPlease find attached the Scope of Work document ${sow.docId} for your project "${sow.project || 'Services'}".\n\nProject Value: ${formatCurrency(sow.value)}\nTimeline: ${sow.timeline || 'As discussed'}\n\nKindly review and revert with your confirmation.\n\nBest regards,\nNetgain Team`)
            } else if (method === 'whatsapp') {
              recipient = whatsappDetails?.recipient || sow.phone
              message = whatsappDetails?.message || (isDone
                ? `Dear ${sow.client}, please find attached the signed Scope of Work ${sow.docId} for "${sow.project || 'Services'}" (${formatCurrency(sow.value)}). Thank you! - Netgain Team`
                : `Dear ${sow.client}, please find attached your Scope of Work ${sow.docId} for "${sow.project || 'Services'}" (${formatCurrency(sow.value)}). Please review and confirm. - Netgain Team`)
            } else if (method === 'sms') {
              recipient = sow.phone
              message = isDone
                ? `Dear ${sow.client}, your Scope of Work ${sow.docId} for "${sow.project || 'Services'}" (${formatCurrency(sow.value)}) is finalized. Thank you! - Netgain Team`
                : `Dear ${sow.client}, your Scope of Work ${sow.docId} for "${sow.project || 'Services'}" (${formatCurrency(sow.value)}) is ready. Please review and confirm. - Netgain Team`
            }

            if (!recipient) {
              throw new Error(`No ${method === 'email' ? 'email address' : 'phone number'} found for this client. Please edit the SOW to add contact details.`)
            }

            const res = await fetch('/api/meetings/send', {
              method: 'POST',
              headers,
              body: JSON.stringify({
                channel: method,
                recipient,
                message,
                subject: method === 'email' ? subject : undefined,
                pdfPayload,
                pdfFilename: pdfPayload ? sharedPdfFilename : undefined,
              })
            })

            if (!res.ok) {
              const err = await res.json()
              throw new Error(err.error || `Failed to send via ${method}`)
            }
            sentHistory = [...sentHistory, { date: new Date().toISOString(), action: `Sent via ${method}` }]
            if (isSupabaseConfigured()) {
              const saved = await supabase.from('sows').update({ history: sentHistory }).eq('id', shareDoc.id).select('id').maybeSingle()
              if (saved.error || !saved.data) toast({ title: 'Sent, but document history could not be saved', variant: 'destructive' })
            }
          }

        }}
      />

      <PublishDialog
        open={!!publishDoc}
        onOpenChange={(open) => !open && setPublishDoc(null)}
        docTitle={publishDoc?.project || publishDoc?.docId || ''}
        docId={publishDoc?.docId || ''}
        isPublished={!!publishDoc?.published}
        visibilityStatus={publishDoc?.visibility_status || 'visible'}
        currentVersion={publishDoc?.published_version || 1}
        onAction={handlePublishAction}
      />
      {/* Document Preview Modal */}
      <DocumentPreviewModal 
        isOpen={!!previewDoc}
        onClose={closePreview}
        filename={['SOW', previewDoc?.docId, previewDoc?.client].filter(Boolean).join('_').replace(/\s+/g, '_') + '.pdf'}
        onDownload={() => { if (previewDoc) handleDownload(previewDoc) }}
        actions={previewDoc && previewDoc.id !== 'preview' ? (
          <Button size="sm" variant="outline" asChild>
            <Link href={`/documents/agreements?fromSow=${encodeURIComponent(previewDoc.id)}`}>Create agreement draft</Link>
          </Button>
        ) : undefined}

        title={`Scope of Work - ${previewDoc?.client || ''}`}
        subTitle={previewDoc?.docId || ''}
        blobUrl={previewBlobUrl}
        loading={previewLoading}
      />

      <ConfirmDialog />
    </div>
  )
}

export default function SOWPage() {
  return (
    <Suspense fallback={null}>
      <SOWPageContent />
    </Suspense>
  )
}


