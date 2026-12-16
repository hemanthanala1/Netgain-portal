'use client'

import { DOCUMENT_STATUS_LABELS as STATUS_LABELS, documentStatus, documentStatusLabel } from '@/lib/document-status'
import { requireSavedRow } from '@/lib/confirmed-write'
import { fetchStaffPdf } from '@/lib/staff-pdf-fetch'
import { downloadDocumentEdition, publishDocumentEdition } from '@/lib/document-edition-client'
import type { DocumentEdition } from '@/lib/document-edition'
import { useState, useEffect, useEffectEvent, useMemo, useRef, Suspense } from 'react'
import { useSearchParams } from 'next/navigation'
import { useAdminDocumentPreview } from '@/hooks/use-admin-document-preview'
import { DataTable } from '@/components/ui/data-table'
import { Card, CardContent } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog'
import { PageHeader } from '@/components/ui/page-header'
import { Drawer } from '@/components/ui/drawer'
import { DeleteDialog } from '@/components/ui/dialog-variants'
import { useConfirmDialog } from '@/components/ui/confirm-dialog'
import { EmptyState } from '@/components/ui/empty-state'
import { AlertTriangle, Search, Plus, Download, Send, Trash2, Pencil, Loader2, FileText, History, Globe, MoreHorizontal, Eye, HandshakeIcon } from '@/components/ui/icons'
import { DocumentPreviewModal, useDocumentPreview } from '@/components/ui/document-preview-modal'
import { formatCurrency, formatDate, getDocStatusColor, generateDocId } from '@/lib/utils'
import { useToast } from '@/hooks/use-toast'
import { ShareDialog } from '@/components/ui/share-dialog'
import { PublishDialog } from '@/components/ui/publish-dialog'
import { UniversalTimeline } from '@/components/ui/version-timeline'
import { useUser } from '@/components/user-provider'
import { supabase, isSupabaseConfigured } from '@/lib/supabase'
import Link from 'next/link'
import { draftTemplate, withNetgainProjectPlan } from '@/lib/document-templates/defaults'
import { agreementNarrativeFields, chooseDocumentPair, compatibleDocumentSources } from '@/lib/document-templates/narrative-layout'

function buildAgreementCacheBuster(status?: string, signedAt?: string | null) {
  return `${status || ''}-${signedAt ? new Date(signedAt).getTime() : Date.now()}`
}

function nextAgreementId() {
  return String(Date.now())
}
import { ClientAutocomplete } from '@/components/ui/client-autocomplete'
import { ServiceAutocomplete } from '@/components/ui/service-autocomplete'
import { getCachedData, setCachedData, invalidateCache } from '@/lib/data-cache'
import { LineItemsTable } from '@/components/ui/line-items-table'
import { DocumentDetails } from '@/components/documents/document-details'
import { readDetails, writeDetails } from '@/lib/document-templates/details'
import { TemplateSelector, type TemplateId } from '@/components/ui/template-selector'
import { LivePreviewPanel } from '@/components/ui/live-preview-panel'
import { resolveConfiguredGstRate } from '@/lib/gst-utils'
import { ProjectAssociationField } from '@/components/documents/project-association-field'
import { renderUploadedTemplate } from '@/lib/document-templates/client-render'

const AGR_TYPES = ['Service Agreement', 'Retainer Agreement', 'NDA', 'Freelance Contract', 'Partnership Agreement']
const EDITABLE_STATUS = ['draft', 'needs revision']

type Agreement = {
  id: string; docId: string; client: string; contact: string; phone: string; email: string; clientAddress?: string
  type: string; value: number; duration: string; services: string
  projectId?: string
  quotationRef?: string; sowRef?: string; effectiveDate?: string; endDate?: string; template_id?: string
  paymentTerms?: string; confidentiality?: string; liability?: string; revisions?: string; disputeResolution?: string
  ip: string; cancellation: string; jurisdiction: string;
  status: string; created: string
  history: { date: string; action: string; canDownload?: boolean; edition?: DocumentEdition }[]
  customTerms?: string;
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

const INITIAL: Agreement[] = []

function compileDefaultAgreementTerms(companyDocs?: any) {
  const paymentTermsOneTime = companyDocs?.paymentTermsOneTime || '30% at kickoff, 20% midway and 50% at handover'
  const paymentTermsMonthly = companyDocs?.paymentTermsMonthly || 'Full monthly fee payable in advance each cycle'
  const extraTerms = companyDocs?.extraTerms || ''
  const gstRate = companyDocs ? resolveConfiguredGstRate(companyDocs, 0) : 0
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

function getAgreementTerms(agr: Agreement | any, companyDocs?: any) {
  if (agr.customTerms) return agr.customTerms
  if (agr.custom_terms) return agr.custom_terms
  return compileDefaultAgreementTerms(companyDocs)
}

function blank(companyDocs?: any): Omit<Agreement, 'id' | 'docId' | 'created' | 'history'> & { issueDate: string; items: any[] } {
  return { client: '', contact: '', phone: '', email: '', clientAddress: '', type: 'Service Agreement', value: 0, duration: companyDocs?.agreementDuration || '', services: '', projectId: '', quotationRef: '', sowRef: '', issueDate: new Date().toISOString().slice(0, 10), effectiveDate: '', endDate: '', paymentTerms: [companyDocs?.agreementPaymentTerms ?? 'Payment will be invoiced against the agreed project milestones in the approved Scope of Work.',companyDocs?.paymentSchedule].filter(Boolean).join('\n'), confidentiality: companyDocs?.agreementConfidentiality || 'Both parties agree to protect confidential information shared for this engagement and use it only to perform this agreement.', liability: companyDocs?.agreementLiability || '', revisions: companyDocs?.agreementRevisions || '', disputeResolution: companyDocs?.agreementDisputeResolution || '', ip: companyDocs?.agreementIp || 'All intellectual property created during this engagement transfers to the Client upon receipt of final payment.', cancellation: companyDocs?.agreementCancellation || '30 days written notice required from either party to terminate this agreement.', jurisdiction: companyDocs?.agreementJurisdiction || 'Hyderabad, Telangana, India', status: 'draft', customTerms: compileDefaultAgreementTerms(companyDocs), items: [] }
}

function AgreementsPageContent() {
  const { user } = useUser()
  const [agreements, setAgreements] = useState<Agreement[]>([])
  const [sourceDocs, setSourceDocs] = useState<any[]>([])
  const [servicesMap, setServicesMap] = useState<Record<string, any>>({})
  const [loading, setLoading] = useState(true)
  const [previewSourceState, setPreviewSourceState] = useState<'loading' | 'ready' | 'error'>('loading')
  const [search, setSearch] = useState('')
  const [showCreate, setShowCreate] = useState(false)
  const [editItem, setEditItem] = useState<Agreement | null>(null)
  const [deleteId, setDeleteId] = useState<string | null>(null)
  const { toast } = useToast()
  const { confirm: confirmDialog, ConfirmDialog } = useConfirmDialog()
  const [generating, setGenerating] = useState(false)
  const [downloadingId, setDownloadingId] = useState<string | null>(null)
  const [templateId, setTemplateId] = useState<TemplateId>(()=>draftTemplate('Agreement'))
  const { previewDoc, setPreviewDoc, previewBlobUrl, previewLoading, openPreview, closePreview } = useDocumentPreview<Agreement>()
  const [showPreviewPanel, setShowPreviewPanel] = useState(false)
  
  const [shareDoc, setShareDoc] = useState<{ id: string, title: string } | null>(null)
  const [historyDoc, setHistoryDoc] = useState<Agreement | null>(null)
  const [publishDoc, setPublishDoc] = useState<Agreement | null>(null)
  const [previewBrand, setPreviewBrand] = useState({})
  const [companyDocs, setCompanyDocs] = useState<any>(null)


  const [form, setForm] = useState<ReturnType<typeof blank>>(blank())

  const searchParams = useSearchParams()

  const columns = useMemo(() => [
    {
      header: 'Doc ID',
      accessor: 'docId',
      sortable: true,
      sticky: true,
      cell: (a: Agreement) => (
        <div>
          <span className="font-sans tabular-nums-lining text-xs text-primary dark:text-orchid font-semibold">{a.docId}</span>
          {a.published ? (
            <div className="mt-1 flex max-w-56 flex-wrap items-center gap-1 text-[10px] [&>span]:whitespace-nowrap">
              <span className={`inline-flex items-center gap-0.5 px-1 py-0.5 rounded border ${a.visibility_status === 'hidden' ? 'bg-amber-500/10 text-amber-400 border-amber-500/20' : 'bg-purple-500/10 text-purple-400 border-purple-500/20'}`} title={a.visibility_status === 'hidden' ? 'Hidden from Client Portal' : 'Published to Client Portal'}>
                <Globe className="h-2.5 w-2.5" />
                {a.visibility_status === 'hidden' ? 'Hidden' : `Published · V${a.published_version || 1}`}
              </span>
              {a.viewed_at && <span className="text-blue-400 font-medium border border-blue-500/20 bg-blue-500/5 px-1 py-0.5 rounded" title={`PDF opened at ${formatDate(a.viewed_at)}`} >Opened</span>}
              {a.downloaded_at && <span className="text-green-400 font-medium border border-green-500/20 bg-green-500/5 px-1 py-0.5 rounded" title={`Downloaded at ${formatDate(a.downloaded_at)}`}>Download served</span>}
              {a.signed_at && <span className="text-emerald-400 font-medium border border-emerald-500/20 bg-emerald-500/5 px-1 py-0.5 rounded" title={`Signed at ${formatDate(a.signed_at)}`}>Signed</span>}
            </div>
          ) : (
            <div className="text-[10px] text-muted-foreground mt-1">Not Published</div>
          )}
          {a.status === 'needs revision' && (
            <div className="mt-1.5 text-[10px] bg-amber-500/10 border border-amber-500/20 rounded px-2 py-1 text-amber-400 font-semibold flex items-center gap-1">
              <AlertTriangle className="inline-block size-4 shrink-0 align-text-bottom" /> Client requested changes
            </div>
          )}
        </div>
      )
    },
    {
      header: 'Client',
      accessor: 'client',
      sortable: true,
      cell: (a: Agreement) => (
        <div>
          <a href={`/crm?search=${encodeURIComponent(a.client)}`} className="font-medium text-xs text-foreground hover:text-gold transition-colors hover:underline decoration-dotted">
            {a.client}
          </a>
          <p className="text-[10px] text-muted-foreground">{a.contact}</p>
        </div>
      )
    },
    {
      header: 'Type',
      accessor: 'type',
      sortable: true,
      cell: (a: Agreement) => <span className="text-xs text-muted-foreground max-w-[200px] truncate">{a.type}</span>
    },
    {
      header: 'Value',
      accessor: 'value',
      sortable: true,
      className: 'text-right whitespace-nowrap tabular-nums',
      cell: (a: Agreement) => <span className="font-semibold text-gold text-xs">{a.value > 0 ? formatCurrency(a.value) : '-'}</span>
    },
    {
      header: 'Status',
      accessor: 'displayStatus',
      sortable: true,
      cell: (a: Agreement) => (
        <div onClick={e => e.stopPropagation()}>
          <Select value={documentStatus('Agreement', a)} disabled={['signed', 'paid', 'approved', 'completed', 'converted', 'archived'].includes(documentStatus('Agreement', a))} onValueChange={v => updateStatus(a.id, v)}>
            <SelectTrigger aria-label="Document status" className={`h-7 w-36 text-xs border ${getDocStatusColor(documentStatus('Agreement', a))}`}>
              <SelectValue>{documentStatusLabel(documentStatus('Agreement', a))}</SelectValue>
            </SelectTrigger>
            <SelectContent>
              {EDITABLE_STATUS.filter(v => v !== 'draft' || !a.published).map(v => <SelectItem key={v} value={v}>{documentStatusLabel(v)}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
      )
    },
    {
      header: 'Created',
      accessor: 'created',
      sortable: true,
      cell: (a: Agreement) => <span className="text-xs text-muted-foreground whitespace-nowrap">{formatDate(a.created)}</span>
    },
    {
      header: 'Actions',
      accessor: 'actions',
      className: 'text-right',
      cell: (a: Agreement) => (
        <div className="flex justify-end" onClick={e => e.stopPropagation()}>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="icon" className="h-8 w-8 text-muted-foreground hover:text-foreground">
                <MoreHorizontal className="h-4 w-4" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-48 rounded-xl shadow-lg border-border">
              <DropdownMenuItem onClick={() => setHistoryDoc(a)} className="cursor-pointer gap-2">
                <History className="h-4 w-4" /> History
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => handlePreview(a)} className="cursor-pointer gap-2 text-blue-400 focus:text-blue-400">
                <Eye className="h-4 w-4" /> Preview
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => handleDownload(a)} disabled={downloadingId === a.id} className="cursor-pointer gap-2">
                {downloadingId === a.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />} Download PDF
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => { setEditItem(a); resetForm(a, companyDocs); }} className="cursor-pointer gap-2 text-blue-400 focus:text-blue-400">
                <Pencil className="h-4 w-4" /> Edit
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => setPublishDoc(a)} className={`cursor-pointer gap-2 ${a.published ? 'text-purple-400 focus:text-purple-400' : ''}`}>
                <Globe className="h-4 w-4" /> Publish to Client Portal
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => setShareDoc({ id: a.id, title: `${a.docId} - ${a.client}` })} className="cursor-pointer gap-2 text-emerald-400 focus:text-emerald-400">
                <Send className="h-4 w-4" /> Send to client
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => setDeleteId(a.id)} className="cursor-pointer gap-2 text-red-400 focus:text-red-400 focus:bg-red-400/10">
                <Trash2 className="h-4 w-4" /> Delete
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      )
    }
  ], [downloadingId, companyDocs])

  const handleBulkAction = async (action: string, selectedRows: Agreement[]) => {
    if (action === 'delete') {
      const confirmed = await confirmDialog({
        title: 'Delete Agreements',
        description: `Are you sure you want to delete ${selectedRows.length} agreements?`,
        confirmText: 'Delete Agreements',
        variant: 'destructive',
      })
      if (!confirmed) return
      setLoading(true)
      if (isSupabaseConfigured()) {
        try {
          const ids = selectedRows.map(r => r.id)
          const { error } = await supabase.from('agreements').delete().in('id', ids)
          if (error) {
            toast({ title: 'Error deleting agreements', description: error.message, variant: 'destructive' })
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
      const updatedList = agreements.filter(a => !idsSet.has(a.id))
      setAgreements(updatedList)
      setCachedData('agreements', { agreements: updatedList, sourceDocs, servicesMap, companyDocs })
      invalidateCache('dashboard')
      toast({ title: 'Agreements Deleted', description: `${selectedRows.length} agreements have been deleted.` })
      setLoading(false)
    } else if (action.startsWith('status_')) {
      const newStatus = action.replace('status_', '')
      setLoading(true)
      if (isSupabaseConfigured()) {
        try {
          const ids = selectedRows.map(r => r.id)
          const { error } = await supabase.from('agreements').update({ status: newStatus }).in('id', ids)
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
      const idsSet = new Set(selectedRows.map(a => a.id))
      const updatedList = agreements.map(a => idsSet.has(a.id) ? { ...a, status: newStatus } : a)
      setAgreements(updatedList)
      setCachedData('agreements', { agreements: updatedList, sourceDocs, servicesMap, companyDocs })
      invalidateCache('dashboard')
      toast({ title: 'Status Updated', description: `${selectedRows.length} agreements marked as ${newStatus}.` })
      setLoading(false)
    }
  }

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
              email: client.email || ''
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

  useEffect(() => {
    const q = searchParams.get('search') || searchParams.get('client')
    if (q) {
      let active = true
      queueMicrotask(() => {
        if (active) setSearch(q)
      })
      return () => { active = false }
    }
  }, [searchParams])

  function resetForm(agr?: Agreement | null, docs?: any) {
    if (agr) {
      setForm({
        client: agr.client,
        contact: agr.contact,
        phone: agr.phone,
        email: agr.email || '',
        clientAddress: agr.clientAddress || '',
        projectId: agr.projectId || '',
        quotationRef: agr.quotationRef || '',
        sowRef: agr.sowRef || '',
        issueDate: agr.created || new Date().toISOString().slice(0, 10),
        effectiveDate: agr.effectiveDate || '',
        endDate: agr.endDate || '',
        type: agr.type,
        value: agr.value,
        duration: agr.duration,
        services: agr.services,
        ip: agr.ip,
        cancellation: agr.cancellation,
        paymentTerms: agr.paymentTerms || '',
        confidentiality: agr.confidentiality || '',
        liability: agr.liability || '',
        revisions: agr.revisions || '',
        disputeResolution: agr.disputeResolution || '',
        jurisdiction: agr.jurisdiction,
        status: agr.status,
        customTerms: getAgreementTerms(agr, docs),
        items: agr.items || []
      } as any)
      setTemplateId((agr as any).template_id || (agr as any).templateId || docs?.defaultTemplateIds?.Agreement || docs?.defaultTemplateId || 'modern')
    } else {
      setForm({
        client: '',
        contact: '',
        phone: '',
        email: '',
        clientAddress: '',
        projectId: '',
        quotationRef: '',
        sowRef: '',
        issueDate: new Date().toISOString().slice(0, 10),
        effectiveDate: '',
        endDate: '',
        type: 'Service Agreement',
        value: 0,
        duration: docs?.agreementDuration || '',
        services: '',
        ip: docs?.agreementIp || 'All intellectual property created during this engagement transfers to the Client upon receipt of final payment.',
        cancellation: docs?.agreementCancellation || '30 days written notice required from either party to terminate this agreement.',
        paymentTerms: [docs?.agreementPaymentTerms ?? 'Payment will be invoiced against the agreed project milestones in the approved Scope of Work.',docs?.paymentSchedule].filter(Boolean).join('\n'),
        confidentiality: docs?.agreementConfidentiality || 'Both parties agree to protect confidential information shared for this engagement and use it only to perform this agreement.',
        liability: docs?.agreementLiability || '',
        revisions: docs?.agreementRevisions || '',
        disputeResolution: docs?.agreementDisputeResolution || '',
        jurisdiction: docs?.agreementJurisdiction || 'Hyderabad, Telangana, India',
        status: 'draft',
        customTerms: compileDefaultAgreementTerms(docs),
        items: [] as any[]
      } as any)
    }
  }

  useEffect(() => {
    let active = true
    const cached = getCachedData<{ agreements: Agreement[], sourceDocs: any[], servicesMap: Record<string, any>, companyDocs?: any }>('agreements')
    queueMicrotask(() => {
      if (!active || !cached) return
      setAgreements(cached.agreements)
      setSourceDocs(cached.sourceDocs)
      setServicesMap(cached.servicesMap)
      if (cached.companyDocs) {
        setCompanyDocs(cached.companyDocs)
        setForm(blank(cached.companyDocs))
      }
      setLoading(false)
    })

    async function loadAgreements() {
      if (!cached) setLoading(true)
      if (isSupabaseConfigured()) {
        try {
          const [aRes, qRes, sRes, svRes, cRes] = await Promise.all([
            supabase.from('agreements').select('*, agreement_items(*)').order('created_at', { ascending: false }),
            supabase.from('quotations').select('id, doc_id, client, contact, phone, email, client_address, project_title, project_id, amount, service_ids, payment_terms_one_time, payment_schedule_id, quotation_items(*), status').order('created_at', { ascending: false }),
            supabase.from('sows').select('id, doc_id, client, contact, phone, email, client_address, quotation_ref, project, project_id, value, deliverables, payment, custom_terms, revisions, exclusions, timeline, status, sow_items(*)').order('created_at', { ascending: false }),
            supabase.from('services').select('id, name, deliverables').eq('status', 'active'),
            supabase.from('company_settings').select('*').limit(1).maybeSingle()
          ])

          if (aRes.error) throw aRes.error

          let mappedSvMap: Record<string, any> = {}
          if (svRes.data) {
            mappedSvMap = {}
            svRes.data.forEach((s: any) => mappedSvMap[s.id] = s)
            setServicesMap(mappedSvMap)
          }

          let docsSettings: any = null
          if (cRes.data && cRes.data.docs) {
            docsSettings = cRes.data.docs
            setPreviewBrand({companySettings:cRes.data.company,founderSettings:cRes.data.founder,bankSettings:cRes.data.bank})
            setCompanyDocs(docsSettings)
            setForm(prev => (prev.client || (prev.items && prev.items.length > 0) ? prev : blank(docsSettings)))
          }

          const docs: any[] = []
          if (qRes.data) qRes.data.forEach((q: any) => docs.push({ type: 'Quotation', id: q.id, docId: q.doc_id, client: q.client, contact: q.contact, phone: q.phone, email: q.email, clientAddress: q.client_address || '', project: q.project_title, projectId: q.project_id || '', value: q.amount, status: q.status, serviceIds: q.service_ids || [], items:q.quotation_items||[], payment:q.payment_terms_one_time,scheduleId:q.payment_schedule_id }))
          if (sRes.data) sRes.data.forEach((s: any) => docs.push({ type: 'SOW', id: s.id, docId: s.doc_id, client: s.client, contact: s.contact, phone: s.phone, email: s.email, clientAddress: s.client_address || '', quotationRef: s.quotation_ref || '', project: s.project, projectId: s.project_id || '', value: s.value, status: s.status, items: s.sow_items || [], services: s.deliverables || '', payment:s.payment||'',customTerms:s.custom_terms||'',revisions:s.revisions,timeline:s.timeline,exclusions:s.exclusions }))
          setSourceDocs(docs)

          let mappedAgreements: Agreement[] = []
          if (aRes.data) {
            mappedAgreements = aRes.data.map((a: any) => ({
              id: a.id,
              docId: a.doc_id,
              client: a.client,
              contact: a.contact || '',
              phone: a.phone || '',
              email: a.email || '',
              clientAddress: a.client_address || '',
              type: a.type || '',
              projectId: a.project_id || '',
              quotationRef: a.quotation_ref || '',
              sowRef: a.sow_ref || '',
              effectiveDate: a.effective_date || '',
              endDate: a.end_date || '',
              paymentTerms: a.payment_terms || '',
              confidentiality: a.confidentiality || '',
              liability: a.liability || '',
              revisions: a.revisions || '',
              disputeResolution: a.dispute_resolution || '',
              value: Number(a.value) || 0,
              duration: a.duration || '',
              services: a.services || '',
              ip: a.ip || '',
              cancellation: a.cancellation || '',
              jurisdiction: a.jurisdiction || '',
              status: a.status || 'draft',
              template_id: a.template_id || '',
              history: Array.isArray(a.history) ? a.history : [],
              customTerms: a.custom_terms || '',
              created: a.created || a.created_at || '',
              published: a.published || false,
              published_by: a.published_by || '',
              published_at: a.published_at || '',
              viewed_at: a.viewed_at || '',
              downloaded_at: a.downloaded_at || '',
              signed_at: a.signed_at || '',
              published_version: a.published_version || 1,
              visibility_status: a.visibility_status || 'visible',
              ip_address: a.ip_address || '',
              browser: a.browser || '',
              device: a.device || '',
              client_id: a.client_id || '',
              items: a.agreement_items || []
            }))
            setAgreements(mappedAgreements)
            setPreviewDoc(curr => curr ? (mappedAgreements.find(item => item.id === curr.id) || curr) : curr)
          }

          setCachedData('agreements', { agreements: mappedAgreements, sourceDocs: docs, servicesMap: mappedSvMap, companyDocs: docsSettings })
          setPreviewSourceState('ready')
        } catch (err: any) {
          setPreviewSourceState('error')
          toast({ title: 'Database Error', description: err.message, variant: 'destructive' })
        }
      } else {
        setAgreements(INITIAL)
        setCachedData('agreements', { agreements: INITIAL, sourceDocs: [], servicesMap: {}, companyDocs: null })
        setPreviewSourceState('ready')
      }
      setLoading(false)
    }
    loadAgreements()

    let rtTimer: ReturnType<typeof setTimeout> | null = null
    let rtChannel: any = null
    if (isSupabaseConfigured()) {
      const scheduleRt = () => {
        if (rtTimer) clearTimeout(rtTimer)
        rtTimer = setTimeout(() => { loadAgreements() }, 100)
      }
      rtChannel = supabase
        .channel('agreements-page-realtime')
        .on('postgres_changes', { event: '*', schema: 'public', table: 'agreements' }, scheduleRt)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'document_signatures' }, scheduleRt)
        .subscribe()
    }
    return () => {
      if (rtTimer) clearTimeout(rtTimer)
      if (rtChannel) supabase.removeChannel(rtChannel)
    }
  }, [])


  function handleSourceDocSelect(docId: string) {
    const doc = sourceDocs.find(d => d.docId === docId)
    if (!doc) return
    
    // Build services list
    setForm(prev => {
      const linkedQuote = sourceDocs.find(d=>d.type==='Quotation' && d.docId===(doc.quotationRef || prev.quotationRef))
      const previousSow = sourceDocs.find(d=>d.type==='SOW' && d.docId===prev.sowRef)
      const selectedSow = doc.type==='SOW' ? doc : (previousSow && compatibleDocumentSources(doc,previousSow) ? previousSow : undefined)
      const selectedQuote = doc.type==='Quotation' ? doc : (linkedQuote && compatibleDocumentSources(linkedQuote,doc) ? linkedQuote : undefined)
      const source=selectedSow||doc
      const scope = readDetails('SOW',selectedSow?.customTerms)
      const plan = withNetgainProjectPlan<any>(companyDocs?.paymentSchedules).find(p=>p.id===selectedQuote?.scheduleId)
      const terms = readDetails('Agreement',prev.customTerms)
      const responsibilities = [scope['Client responsibilities'] && 'Client — '+scope['Client responsibilities'],
        scope['Netgain responsibilities'] && 'Netgain — '+scope['Netgain responsibilities']].filter(Boolean).join('\n')
      const scopedServices = [source.services, ...(source.items||[]).map((item:any)=>[item.service_name||item.name,item.description].filter(Boolean).join('\n'))].filter(Boolean).join('\n\n')
      const catalogSummary=(source.serviceIds||[]).map((id:string)=>servicesMap[id]?.name).filter(Boolean).join('\n')
      const value=selectedQuote?.value ?? selectedSow?.value ?? doc.value
      return {
        ...prev,...chooseDocumentPair(selectedQuote,selectedSow),
        client:source.client||'',contact:source.contact||'',phone:source.phone||'',email:source.email||'',
        clientAddress:source.clientAddress||'',projectId:source.projectId||selectedQuote?.projectId||'',
        value:Number(value)||0,services:scopedServices||catalogSummary,
        items:[],duration:selectedSow?.timeline||prev.duration,
        revisions:[selectedSow?.revisions,scope['Change requests']].filter(Boolean).join('\n') || prev.revisions,
        customTerms:writeDetails('Agreement',{...terms,Project:source.project||'',Responsibilities:responsibilities,
          Handover:scope.Handover||'', 'Third-party expenses':terms['Third-party expenses'] || ''}),
        paymentTerms:plan?.points.map((p:any)=>p.label+' ('+p.pct+'%)').join('\n') || selectedSow?.payment || selectedQuote?.payment || prev.paymentTerms,
      }
    })
  }

  const applySowLink=useEffectEvent((id:string)=>{
    const sow=sourceDocs.find(doc=>doc.type==='SOW'&&doc.id===id)
    if(!sow) { toast({title:'Scope of Work not available',variant:'destructive'}); return }
    resetForm(null,companyDocs)
    setTemplateId(draftTemplate('Agreement',companyDocs?.defaultTemplateIds?.Agreement||companyDocs?.defaultTemplateId))
    handleSourceDocSelect(sow.docId)
    setEditItem(null)
    setShowCreate(true)
    setShowPreviewPanel(true)
  })
  const sowPrefillId=searchParams.get('fromSow')
  const handledSow=useRef('')
  useEffect(()=>{
    if(!sowPrefillId||previewSourceState!=='ready'||handledSow.current===sowPrefillId)return
    handledSow.current=sowPrefillId
    applySowLink(sowPrefillId)
    window.history.replaceState({},'',window.location.pathname)
  },[sowPrefillId,previewSourceState])

  const sourceDocsForProject = (projectId: string) => {
    const projectQuotations = sourceDocs.filter(doc => doc.type === 'Quotation' && doc.projectId === projectId)
    const quotationIds = new Set(projectQuotations.map(doc => doc.docId))
    return sourceDocs.filter(doc =>
      doc.projectId === projectId || (doc.type === 'SOW' && doc.quotationRef && quotationIds.has(doc.quotationRef))
    )
  }

  const linkedProjectDocs = (type: 'Quotation' | 'SOW') => {
    const clientKey = String(form.client || '').trim().toLocaleLowerCase()
    const projectDocs = form.projectId ? sourceDocsForProject(form.projectId) : []
    return sourceDocs
      .filter(doc => {
        if (doc.type !== type) return false
        if (doc.docId === (type === 'Quotation' ? form.quotationRef : form.sowRef)) return true
        if (!form.projectId) return !clientKey || String(doc.client || '').trim().toLocaleLowerCase() === clientKey
        if (projectDocs.includes(doc)) return true
        // Older documents may have a client link but no project_id. Keep those
        // available so they can still be attached to the selected project.
        return !doc.projectId && clientKey && String(doc.client || '').trim().toLocaleLowerCase() === clientKey
      })
      .sort((a, b) => {
        const aLinked = a.projectId === form.projectId ? 1 : 0
        const bLinked = b.projectId === form.projectId ? 1 : 0
        if (aLinked !== bLinked) return bLinked - aLinked
        const approved = ['approved', 'accepted', 'signed', 'completed']
        const aApproved = approved.includes(String(a.status || '').toLowerCase()) ? 1 : 0
        const bApproved = approved.includes(String(b.status || '').toLowerCase()) ? 1 : 0
        return bApproved - aApproved
      })
  }

  const autoLinkedProject = useRef('')
  useEffect(() => {
    const projectId = form.projectId
    if (!projectId || sourceDocs.length === 0 || autoLinkedProject.current === projectId) return
    autoLinkedProject.current = projectId
    const relatedDocs = sourceDocsForProject(projectId)
    const preferred = (type: 'Quotation' | 'SOW') => relatedDocs
      .filter(doc => doc.type === type)
      .sort((a, b) => {
        const approved = ['approved', 'accepted', 'signed', 'completed']
        return Number(approved.includes(String(b.status || '').toLowerCase())) - Number(approved.includes(String(a.status || '').toLowerCase()))
      })[0]
    const sow = preferred('SOW')
    const candidate = sow?.quotationRef ? relatedDocs.find(doc=>doc.type==='Quotation'&&doc.docId===sow.quotationRef) : preferred('Quotation')
    const quotation = candidate && (!sow || compatibleDocumentSources(candidate,sow)) ? candidate : undefined
    if (quotation || sow) {
      let active = true
      queueMicrotask(() => {
        if (!active) return
        setForm(prev => prev.projectId !== projectId ? prev : ({
          ...prev,
          ...((prev.quotationRef || prev.sowRef) ? {quotationRef:prev.quotationRef,sowRef:prev.sowRef} : chooseDocumentPair(quotation,sow)),
        }))
      })
      return () => { active = false }
    }
  }, [form.projectId, sourceDocs])

  function handleProjectChange(projectId: string) {
    autoLinkedProject.current = projectId
    if (!projectId) {
      setForm(prev => ({ ...prev, projectId: '', quotationRef: '', sowRef: '' }))
      return
    }
    const relatedDocs = sourceDocsForProject(projectId)
    const preferred = (type: 'Quotation' | 'SOW') => relatedDocs
      .filter(doc => doc.type === type)
      .sort((a, b) => {
        const approved = ['approved', 'accepted', 'signed', 'completed']
        return Number(approved.includes(String(b.status || '').toLowerCase())) - Number(approved.includes(String(a.status || '').toLowerCase()))
      })[0]
    const sow = preferred('SOW')
    const candidate = sow?.quotationRef ? relatedDocs.find(doc=>doc.type==='Quotation'&&doc.docId===sow.quotationRef) : preferred('Quotation')
    const quotation = candidate && (!sow || compatibleDocumentSources(candidate,sow)) ? candidate : undefined
    setForm(prev => ({
      ...prev,
      projectId,
      ...chooseDocumentPair(quotation,sow),
    }))
  }

  function sourceLinksMatch() {
    const quote=sourceDocs.find(doc=>doc.type==='Quotation'&&doc.docId===form.quotationRef)
    const sow=sourceDocs.find(doc=>doc.type==='SOW'&&doc.docId===form.sowRef)
    const client=form.client.trim().toLowerCase()
    const matches=(doc:any)=>!doc||(String(doc.client||'').trim().toLowerCase()===client
      &&(!doc.projectId||!form.projectId||doc.projectId===form.projectId))
    return matches(quote)&&matches(sow)&&(!quote||!sow||compatibleDocumentSources(quote,sow))
  }

  function buildContent(f: typeof form | any, client: string, calculatedValue: number, servicesStr: string) {
    const parts = [
      `## Agreement Details`,
      `**Agreement Type:** ${f.type}`,
      f.issueDate || f.created ? `**Issue Date:** ${f.issueDate || f.created}` : '',
      f.effectiveDate ? `**Effective Date:** ${f.effectiveDate}` : '',
      f.endDate ? `**End Date:** ${f.endDate}` : '',
      f.quotationRef ? `**Quotation Reference:** ${f.quotationRef}` : '',
      f.sowRef ? `**Scope of Work:** ${f.sowRef}` : '',
      `**Client Name:** ${f.contact || '-'}`,
      `**Business Name:** ${client}`,
      f.clientAddress ? `**Client Address:** ${f.clientAddress}` : '',
      f.phone ? `**Phone:** ${f.phone}` : '',
      f.email ? `**Email:** ${f.email}` : '',
      `**Contract Value:** ${calculatedValue > 0 ? formatCurrency(calculatedValue) : '-'}`,
      f.duration ? `**Duration:** ${f.duration}` : '',
    ].filter(Boolean)

    if (servicesStr && servicesStr.trim()) {
      const cleanSvc = servicesStr.split('\n').filter(Boolean).map(s => s.trim().startsWith('-') || s.trim().startsWith('•') ? s : `- ${s.trim()}`).join('\n')
      parts.push('## Scope of Services', cleanSvc)
    }

    if (f.ip && f.ip.trim()) {
      parts.push('## Intellectual Property', f.ip)
    }

    if (f.paymentTerms && f.paymentTerms.trim()) parts.push('## Payment Obligations', f.paymentTerms)

    if (f.confidentiality && f.confidentiality.trim()) parts.push('## Confidentiality', f.confidentiality)
    if (f.revisions && f.revisions.trim()) parts.push('## Changes and Revisions', f.revisions)
    if (f.liability && f.liability.trim()) parts.push('## Liability', f.liability)

    if (f.cancellation && f.cancellation.trim()) {
      parts.push('## Cancellation Policy', f.cancellation)
    }

    if (f.jurisdiction && f.jurisdiction.trim()) {
      parts.push('## Governing Law', `This agreement is governed by the laws of **${f.jurisdiction}**.`)
    }
    if (f.disputeResolution && f.disputeResolution.trim()) parts.push('## Dispute Resolution', f.disputeResolution)

    return parts.join('\n\n')
  }

  async function downloadPdf(agr: Agreement, forceClientSide = false, isPreview = false) {
    if (!forceClientSide) {
      const cacheBuster = buildAgreementCacheBuster(agr.status, agr.signed_at)
      const res = await fetchStaffPdf(`/api/document-pdf?id=${agr.id}&type=Agreement&v=${cacheBuster}`, { cache: 'no-store' })
      if (!res.ok) { const e = await res.json().catch(() => ({})); throw new Error(e.error || 'PDF failed') }
      const blob = await res.blob()
      const url = URL.createObjectURL(blob)
      if (isPreview) return url
      const a = document.createElement('a'); a.href = url
      a.download = `Agreement_${agr.docId}_${agr.client.replace(/\s+/g, '_')}.pdf`
      document.body.appendChild(a); a.click(); document.body.removeChild(a)
      setTimeout(() => URL.revokeObjectURL(url), 1000)
      return url
    }

    let sub = Number(agr.value) || 0
    let dAmt = 0
    let tot = Number(agr.value) || 0
    let pdfItems: any[] = []
    let servicesStr = agr.services || ''

    if (agr.items && agr.items.length > 0) {
      sub = agr.items.reduce((sum: number, item: any) => sum + (Number(item.unit_price) * Number(item.quantity)), 0)
      const lineDisc = agr.items.reduce((sum: number, item: any) => sum + Number(item.discount), 0)
      dAmt = lineDisc
      const lineTax = agr.items.reduce((sum: number, item: any) => sum + Math.round((((Number(item.unit_price) * Number(item.quantity)) - Number(item.discount)) * (Number(item.tax) / 100)) * 100) / 100, 0)
      tot = (sub - dAmt) + lineTax

      servicesStr = agr.items.map((item: any) => `**${item.service_name}**\n${item.description || ''}`).join('\n\n')
      pdfItems = agr.items.map((item: any) => {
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
    }

    const payload = {
      docType: 'Agreement',
      docNumber: agr.docId,
      date: agr.created || new Date().toISOString().slice(0, 10),
      validUntil: agr.endDate || agr.duration || 'As agreed',
      templateId: agr.template_id || templateId,
      clientName: agr.contact || agr.client,
      projectTitle: `${agr.type} - ${agr.client}`,
      companyName: agr.client,
      clientInfo: { business: agr.type, mobile: agr.phone, email: agr.email, address: agr.clientAddress },
      templateFields: agreementNarrativeFields(agr),
      content: buildContent({ ...agr, value: tot }, agr.client, tot, servicesStr),
      items: pdfItems,
      subtotal: sub,
      discountTotal: dAmt,
      grandTotal: tot,
      docsSettings: {
        customTerms: agr.customTerms || getAgreementTerms(agr, companyDocs)
      }
    }
    const customResult = await renderUploadedTemplate('Agreement', payload, !isPreview)
    if (customResult) return customResult
    const res = await fetchStaffPdf('/api/generate-pdf', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) })
    if (!res.ok) { const e = await res.json().catch(() => ({})); throw new Error(e.error || 'PDF failed') }
    const blob = await res.blob()
    const url = URL.createObjectURL(blob)
    if (isPreview) return url
    const a = document.createElement('a'); a.href = url
    a.download = `Agreement_${agr.docId}_${agr.client.replace(/\s+/g, '_')}.pdf`
    document.body.appendChild(a); a.click(); document.body.removeChild(a)
    setTimeout(() => URL.revokeObjectURL(url), 1000)
    return url
  }

  useAdminDocumentPreview(agreements, previewSourceState, handlePreview)

  async function handlePreview(agr: Agreement) {
    try {
      await openPreview(agr, () => downloadPdf(agr, false, true))
    } catch (e: any) {
      toast({ title: 'Preview failed', description: e.message, variant: 'destructive' })
    }
  }

  async function handleDownload(agr: Agreement) {
    setDownloadingId(agr.id)
    try {
      const result = await downloadPdf(agr)
      toast({ title: result === 'print' ? 'Print dialog opened' : `✅ ${agr.docId} downloaded`, description: result === 'print' ? 'Choose “Save as PDF” in the print dialog to keep this uploaded design.' : undefined })
    }
    catch (e: any) { toast({ title: 'Download failed', description: e.message, variant: 'destructive' }) }
    finally { setDownloadingId(null) }
  }

  async function handleGenerate() {
    if (!sourceLinksMatch()) { toast({title:'The source documents do not match this client, project, or quote',description:'Review the references or remove the mismatched link before saving.',variant:'destructive'}); return }

    if (!form.client) { toast({ title: 'Client name required', variant: 'destructive' }); return }
    setGenerating(true)
    try {
      const docId = generateDocId(String(companyDocs?.agreementPrefix || 'NG-AGR').trim().replace(/-+$/, ''))
      const targetId = nextAgreementId()
      const targetCreated = form.issueDate || new Date().toISOString().slice(0, 10)
      const targetHistory = [{ date: new Date().toISOString().split('T')[0], action: 'Document generated' }]

      const lineSubtotal = form.items && form.items.length > 0
        ? form.items.reduce((sum: number, item: any) => sum + (Number(item.unit_price) * Number(item.quantity)), 0)
        : Number(form.value) || 0
      const lineDiscount = form.items && form.items.length > 0
        ? form.items.reduce((sum: number, item: any) => sum + Number(item.discount), 0)
        : 0
      const lineTax = form.items && form.items.length > 0
        ? form.items.reduce((sum: number, item: any) => sum + Math.round((((Number(item.unit_price) * Number(item.quantity)) - Number(item.discount)) * (Number(item.tax) / 100)) * 100) / 100, 0)
        : 0
      const calculatedValue = (lineSubtotal - lineDiscount) + lineTax

      const newAgr: Agreement = { 
        id: targetId, 
        docId, 
        ...form, 
        value: calculatedValue, 
        created: targetCreated, 
        history: targetHistory,
        template_id: templateId,
        items: form.items || []
      }

      if (isSupabaseConfigured()) {
        const { error } = await supabase.from('agreements').insert([{
          id: targetId,
          doc_id: docId,
          client: form.client,
          contact: form.contact,
          phone: form.phone,
          email: (form as any).email || '',
          client_address: form.clientAddress || null,
          project_id: form.projectId || null,
          quotation_ref: form.quotationRef || null,
          sow_ref: form.sowRef || null,
          effective_date: form.effectiveDate || null,
          end_date: form.endDate || null,
          type: form.type,
          value: calculatedValue,
          duration: form.duration,
          services: form.services,
          ip: form.ip,
          cancellation: form.cancellation,
          payment_terms: form.paymentTerms,
          confidentiality: form.confidentiality,
          liability: form.liability,
          revisions: form.revisions,
          dispute_resolution: form.disputeResolution,
          jurisdiction: form.jurisdiction,
          status: form.status,
          created: targetCreated,
          history: targetHistory,
          custom_terms: form.customTerms,
          template_id: templateId
        }])
        if (error) {
          toast({ title: 'Error saving to database', description: error.message, variant: 'destructive' })
          setGenerating(false)
          return
        }

        if (form.items && form.items.length > 0) {
          const {error: itemsErr} = await supabase.from('agreement_items').insert(
            form.items.map((item, idx) => ({
              agreement_id: targetId,
              service_id: item.service_id || null,
              service_name: item.service_name,
              description: item.description,
              quantity: item.quantity,
              unit_price: item.unit_price,
              discount: item.discount,
              tax: item.tax,
              total: item.total,
              sort_order: idx
            }))
          )
          if (itemsErr) throw new Error('Could not save the document items. Review this draft before publishing. '+itemsErr.message)
        }
      }

      const updatedList = [newAgr, ...agreements]
      setAgreements(updatedList)
      setCachedData('agreements', { agreements: updatedList, sourceDocs, servicesMap, companyDocs })
      invalidateCache('dashboard')
      setShowCreate(false); resetForm(null, companyDocs)
      toast({ title: '✅ Agreement Generated!', description: `${docId} saved. Use Actions → Download to get the PDF.` })
    } catch (e: any) { toast({ title: 'PDF Error', description: e.message, variant: 'destructive' }) }
    finally { setGenerating(false) }
  }


  async function handleSaveEdit() {
    if (!sourceLinksMatch()) { toast({title:'The source documents do not match this client, project, or quote',description:'Review the references or remove the mismatched link before saving.',variant:'destructive'}); return }

    if (!editItem) return
    const targetHistory = [...editItem.history, { date: new Date().toISOString().split('T')[0], action: 'Document updated' }]
    
    const lineSubtotal = form.items && form.items.length > 0
      ? form.items.reduce((sum: number, item: any) => sum + (Number(item.unit_price) * Number(item.quantity)), 0)
      : Number(form.value) || 0
    const lineDiscount = form.items && form.items.length > 0
      ? form.items.reduce((sum: number, item: any) => sum + Number(item.discount), 0)
      : 0
    const lineTax = form.items && form.items.length > 0
      ? form.items.reduce((sum: number, item: any) => sum + Math.round((((Number(item.unit_price) * Number(item.quantity)) - Number(item.discount)) * (Number(item.tax) / 100)) * 100) / 100, 0)
      : 0
    const calculatedValue = (lineSubtotal - lineDiscount) + lineTax

    const updated: Agreement = { 
      ...editItem, 
      ...form, 
      created: form.issueDate,
      template_id: templateId,
      value: calculatedValue, 
      history: targetHistory,
      items: form.items || []
    }

    if (isSupabaseConfigured()) {
      try {
        const { error } = await supabase.from('agreements').update({
            client: form.client,
            contact: form.contact,
            phone: form.phone,
            email: (form as any).email || '',
            client_address: form.clientAddress || null,
            project_id: form.projectId || null,
            quotation_ref: form.quotationRef || null,
            sow_ref: form.sowRef || null,
            created: form.issueDate,
            effective_date: form.effectiveDate || null,
            end_date: form.endDate || null,
            type: form.type,
            value: calculatedValue,
            duration: form.duration,
            services: form.services,
            ip: form.ip,
            cancellation: form.cancellation,
            payment_terms: form.paymentTerms,
            confidentiality: form.confidentiality,
            liability: form.liability,
            revisions: form.revisions,
            dispute_resolution: form.disputeResolution,
            jurisdiction: form.jurisdiction,
            status: form.status,
            history: targetHistory,
            custom_terms: form.customTerms,
            template_id: templateId
          }).eq('id', editItem.id)
        if (error) throw error
        const {error: deleteError} = await supabase.from('agreement_items').delete().eq('agreement_id', editItem.id)
        if (deleteError) throw deleteError

        if (form.items && form.items.length > 0) {
          const {error: itemsErr} = await supabase.from('agreement_items').insert(
            form.items.map((item, idx) => ({
              agreement_id: editItem.id,
              service_id: item.service_id || null,
              service_name: item.service_name,
              description: item.description,
              quantity: item.quantity,
              unit_price: item.unit_price,
              discount: item.discount,
              tax: item.tax,
              total: item.total,
              sort_order: idx
            }))
          )
          if (itemsErr) throw new Error('Could not save the document items. Review this draft before publishing. '+itemsErr.message)
        }
      } catch (err: any) {
        toast({ title: 'Database Error', description: err.message, variant: 'destructive' })
        return
      }
    }

    const updatedList = agreements.map(a => a.id === editItem.id ? updated : a)
    setAgreements(updatedList)
    setCachedData('agreements', { agreements: updatedList, sourceDocs, servicesMap, companyDocs })
    invalidateCache('dashboard')
    setEditItem(null); resetForm(null, companyDocs)
    toast({ title: '✅ Agreement updated' })
  }


  async function handleDelete() {
    if (!deleteId) return
    if (isSupabaseConfigured()) {
      try {
        const { error } = await supabase.from('agreements').delete().eq('id', deleteId)
        if (error) {
          toast({ title: 'Error deleting agreement', description: error.message, variant: 'destructive' })
          return
        }
      } catch (err: any) {
        toast({ title: 'Database Error', description: err.message, variant: 'destructive' })
        return
      }
    }
    const updatedList = agreements.filter(a => a.id !== deleteId)
    setAgreements(updatedList)
    setCachedData('agreements', { agreements: updatedList, sourceDocs, servicesMap })
    invalidateCache('dashboard')
    setDeleteId(null)
    toast({ title: 'Agreement deleted' })
  }


  async function updateStatus(id: string, status: string) {
    const targetAgr = agreements.find(a => a.id === id)
    if (!targetAgr) return
    const targetHistory = [...targetAgr.history, { date: new Date().toISOString().split('T')[0], action: `Status changed to ${status}` }]

    const prevAgreements = agreements
    const updatedList = agreements.map(a => a.id === id ? { ...a, status, history: targetHistory } : a)
    setAgreements(updatedList)
    setCachedData('agreements', { agreements: updatedList, sourceDocs, servicesMap, companyDocs })
    invalidateCache('dashboard')

    if (isSupabaseConfigured()) {
      try {
        const { error, data } = await supabase.from('agreements').update({
          status,
          history: targetHistory
        }).eq('id', id).select('id').maybeSingle()
        if (error || !data) {
          setAgreements(prevAgreements)
          setCachedData('agreements', { agreements: prevAgreements, sourceDocs, servicesMap, companyDocs })
          toast({ title: 'Error updating status', description: error?.message || 'No change was saved.', variant: 'destructive' })
        }
      } catch (err: any) {
        setAgreements(prevAgreements)
        setCachedData('agreements', { agreements: prevAgreements, sourceDocs, servicesMap, companyDocs })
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
        updates = await publishDocumentEdition('Agreement', id)
      } else {
        requireSavedRow(await supabase
          .from('agreements')
          .update(updates)
          .eq('id', id).select('id').maybeSingle())
      }
    }

    const updatedList = agreements.map(a => a.id === id ? { ...a, ...updates } : a)
    setAgreements(updatedList)
    setCachedData('agreements', { agreements: updatedList, sourceDocs, servicesMap, companyDocs })
    invalidateCache('dashboard')

    // 🔔 Push notification to client when agreement is published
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
              title: '📄 Agreement Shared',
              body: `An agreement has been ${action === 'publish' ? 'shared' : 'updated'} in your portal. Tap to review and sign.`,
              url: '/client/dashboard',
              type: 'document',
              tag: `agreement-${id}`,
            }
          })
        }).catch(console.warn)
      }
    }
  }


  
  return (
    <div className="space-y-6">
      <PageHeader
        title="Client Agreements"
        description="Generate legally structured client agreements."
        breadcrumbs={[
          { label: 'Dashboard', href: '/dashboard' },
          { label: 'Documents', href: '/documents' },
          { label: 'Client Agreements' }
        ]}
        primaryAction={{
          label: 'New Agreement',
          onClick: () => { resetForm(null, companyDocs); setTemplateId(draftTemplate('Agreement',companyDocs?.defaultTemplateIds?.Agreement||companyDocs?.defaultTemplateId)); setShowPreviewPanel(true); setShowCreate(true) },
          icon: Plus,
          variant: 'gold'
        }}
      />

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2 sm:gap-4">
        {[{ l: 'Total', v: agreements.length }, { l: 'Signed', v: agreements.filter(a => a.status === 'signed').length }, { l: 'Draft', v: agreements.filter(a => a.status === 'draft').length }, { l: 'Published', v: agreements.filter(a => a.published && a.visibility_status !== 'hidden').length }].map(s => (
          <Card key={s.l}><CardContent className="p-4"><p className="text-xs text-muted-foreground">{s.l}</p><p className="text-2xl font-bold mt-1">{s.v}</p></CardContent></Card>
        ))}
      </div>

      <DataTable
        compact={row => ({ title: row.docId, subtitle: row.client, value: row.value > 0 ? formatCurrency(row.value) : '–', status: documentStatusLabel(row.displayStatus) })}
        tabletColumns={['docId', 'client', 'value', 'displayStatus', 'actions']}
        data={agreements.map(row => ({ ...row, displayStatus: documentStatus('Agreement', row) }))}
        columns={columns}
        searchPlaceholder="Search Client Agreements..."
        searchKeys={['client', 'type', 'docId']}
        exportFileName="agreements"
        initialSearch={searchParams.get('search') || searchParams.get('client') || ''}
        savedFiltersKey="agreement"
        enableBulkSelect={true}
        bulkActions={[
          { label: 'Delete Selected', action: 'delete', variant: 'destructive', icon: Trash2 },


        ]}
        onBulkAction={handleBulkAction}
        filterDefs={[
          {
            key: 'displayStatus',
            label: 'Status',
            options: Array.from(new Set(agreements.map(row => documentStatus('Agreement', row)))).sort().map(s => ({ label: documentStatusLabel(s), value: s }))
          }
        ]}
        emptyTitle="No agreements found"
        emptyDescription="Create your first client agreement or adjust your filters."
        emptyIcon={HandshakeIcon}
        emptyAction={{ label: 'New Agreement', onClick: () => { resetForm(null, companyDocs); setTemplateId(draftTemplate('Agreement',companyDocs?.defaultTemplateIds?.Agreement||companyDocs?.defaultTemplateId)); setShowPreviewPanel(true); setShowCreate(true) }, icon: Plus }}
      />

      <Drawer
        isOpen={showCreate}
        onClose={() => { setShowCreate(false); setForm(blank()); setShowPreviewPanel(false); }}
        title="Generate Client Agreement"
        description="Choose a template, configure client details, agreement type, duration, services covered, and legal clauses."
        widthClass="max-w-7xl"
        footer={
          <>
            <Button variant="outline" size="sm" onClick={() => setShowPreviewPanel(v => !v)} className="gap-1.5 sm:mr-auto">
              <Eye className="h-3.5 w-3.5" />
              {showPreviewPanel ? 'Hide Preview' : 'Show Preview'}
            </Button>
            <Button variant="outline" size="sm" onClick={() => { setShowCreate(false); setForm(blank()) }}>Cancel</Button>
            <Button variant="gold" size="sm" onClick={handleGenerate} disabled={generating}>{generating ? <><Loader2 className="h-3.5 w-3.5 animate-spin mr-1.5" />Generating...</> : 'Generate Agreement PDF'}</Button>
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
                category="Agreement"
                value={templateId}
                onChange={setTemplateId}
                onPreview={async (id) => {
                  const hasCustomOrValue = (form.items && form.items.length > 0) || Number(form.value) > 0
                  let sub = hasCustomOrValue ? (Number(form.value) || 0) : 75000
                  let dAmt = 0
                  let tot = sub
                  let servicesStr = form.services || 'Master Digital Strategy & Retainer Services'
                  let previewItems: any[] = []
                  if (form.items && form.items.length > 0) {
                    sub = form.items.reduce((sum: number, item: any) => sum + (Number(item.unit_price) * Number(item.quantity || 1)), 0)
                    dAmt = form.items.reduce((sum: number, item: any) => sum + Number(item.discount || 0), 0)
                    const lineTax = form.items.reduce((sum: number, item: any) => sum + Math.round((((Number(item.unit_price) * Number(item.quantity || 1)) - Number(item.discount || 0)) * (Number(item.tax || 0) / 100)) * 100) / 100, 0)
                    tot = (sub - dAmt) + lineTax
                    servicesStr = form.items.map((i: any) => i.service_name).join(', ')
                    previewItems = form.items.map((it: any) => ({
                      serviceName: it.service_name,
                      finalPrice: Number(it.unit_price) || 0,
                      quantity: Number(it.quantity) || 1,
                      deliverables: it.description ? it.description.split('\n').filter(Boolean) : [],
                    }))
                  }

                  const previewPayload = {
                    docType: 'Agreement' as const,
                    docNumber: 'PREVIEW-AGR',
                    date: form.issueDate,
                    validUntil: form.endDate || form.duration || 'As agreed',
                    effectiveDate: form.effectiveDate || '',
                    endDate: form.endDate || '',
                    templateId: id,
                    clientName: form.contact || form.client || 'Preview Client',
                    projectTitle: 'Agreement Preview',
                    companyName: form.client || 'Preview Company',
                    clientInfo: { business: form.type, mobile: form.phone, email: form.email, address: form.clientAddress },
                    templateFields: agreementNarrativeFields(form),
                    items: previewItems,
                    subtotal: sub,
                    discountTotal: dAmt,
                    grandTotal: tot,
                    content: buildContent({ ...form, duration: form.duration || '12 Months', value: tot }, form.client || 'Preview Client', tot, servicesStr),
                    docsSettings: {
                      customTerms: form.customTerms || getAgreementTerms(form, companyDocs),
                    },
                  }
                  try {
                    await openPreview({ ...form, docId: 'PREVIEW-AGR', id: 'preview' } as any, async () => {
                      const customUrl = await renderUploadedTemplate('Agreement', previewPayload, false)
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
            <div className="bg-muted/30 p-4 rounded-lg border border-border space-y-3">
              <p className="text-xs font-semibold text-gold uppercase tracking-wide">Project Documents</p>
              <p className="text-xs text-muted-foreground">Documents linked to this project appear first, with their current status. The agreement refers to them; it does not create a second project value.</p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label>Quotation Reference</Label>
                  <Select value={form.quotationRef || 'none'} onValueChange={value => value === 'none' ? setForm(prev => ({ ...prev, quotationRef: '' })) : handleSourceDocSelect(value)}>
                    <SelectTrigger><SelectValue placeholder="Select a project quotation" /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">No quotation linked</SelectItem>
                      {linkedProjectDocs('Quotation').map(d => <SelectItem key={d.docId} value={d.docId}>{d.docId} · {d.client} · {d.status || 'unknown status'}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1">
                  <Label>Scope of Work Reference</Label>
                  <Select value={form.sowRef || 'none'} onValueChange={value => value === 'none' ? setForm(prev => ({ ...prev, sowRef: '' })) : handleSourceDocSelect(value)}>
                    <SelectTrigger><SelectValue placeholder="Select a project SOW" /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">No SOW linked</SelectItem>
                      {linkedProjectDocs('SOW').map(d => <SelectItem key={d.docId} value={d.docId}>{d.docId} · {d.client} · {d.status || 'unknown status'}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>
              </div>
            </div>
            <div>
              <p className="text-xs font-semibold text-gold mb-3 uppercase tracking-wide">Agreement Details</p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label>Client Company *</Label>
                  <ClientAutocomplete
                    placeholder="Company name"
                    value={form.client}
                    onChange={v => setForm({ ...form, client: v })}
                    onSelect={client => setForm({
                      ...form,
                      client: client.business || client.name,
                      contact: client.name,
                      phone: client.phone || '',
                      clientAddress: client.address || ''
                    })}
                  />
                </div>
                <div className="space-y-1"><Label>Contact Person</Label><Input placeholder="Representative name" value={form.contact} onChange={e => setForm({ ...form, contact: e.target.value })} /></div>
                <div className="col-span-1 sm:col-span-2"><ProjectAssociationField clientName={form.client} value={form.projectId || ''} onChange={handleProjectChange} /></div>
                <div className="col-span-1 sm:col-span-2 space-y-1"><Label>Client Address</Label><Textarea rows={2} placeholder="Registered or billing address" value={form.clientAddress || ''} onChange={e => setForm({ ...form, clientAddress: e.target.value })} /></div>
                <div className="space-y-1"><Label>Agreement Type</Label>
                  <Select value={form.type} onValueChange={v => setForm({ ...form, type: v })}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>{AGR_TYPES.map(t => <SelectItem key={t} value={t}>{t}</SelectItem>)}</SelectContent>
                  </Select>
                </div>
                <div className="space-y-1">
                  <Label>Contract Value (₹)</Label>
                  <Input 
                    type="number" 
                    placeholder="149999" 
                    value={form.items && form.items.length > 0
                      ? form.items.reduce((sum, item) => sum + item.total, 0)
                      : form.value || ''} 
                    onChange={e => setForm({ ...form, value: Number(e.target.value) })} 
                    readOnly={form.items && form.items.length > 0}
                    className={form.items && form.items.length > 0 ? "bg-muted/50 cursor-not-allowed font-medium text-gold" : ""}
                  />
                </div>
                <div className="space-y-1"><Label>Duration</Label><Input placeholder="e.g. 6 months, 12 months" value={form.duration} onChange={e => setForm({ ...form, duration: e.target.value })} /></div>
                <div className="space-y-1"><Label>Issue Date *</Label><Input type="date" value={form.issueDate} onChange={e => setForm({ ...form, issueDate: e.target.value })} /></div>
                <div className="space-y-1"><Label>Effective Date</Label><Input type="date" value={form.effectiveDate || ''} onChange={e => setForm({ ...form, effectiveDate: e.target.value })} /></div>
                <div className="space-y-1"><Label>End Date</Label><Input type="date" value={form.endDate || ''} onChange={e => setForm({ ...form, endDate: e.target.value })} /></div>
                <div className="space-y-1"><Label>Phone</Label><Input placeholder="Client phone" value={form.phone} onChange={e => setForm({ ...form, phone: e.target.value })} /></div>
                <div className="space-y-1"><Label>Client Email</Label><Input type="email" placeholder="client@company.com" value={(form as any).email || ''} onChange={e => setForm({ ...form, email: e.target.value } as any)} /></div>
                
                {(!form.items || (form.items.length === 0 && form.services)) ? (
                  <>
                    <div className="col-span-1 sm:col-span-2 space-y-1">
                      <Label>Search & Add Service to Scope</Label>
                      <ServiceAutocomplete
                        placeholder="Search for a service to add to scope..."
                        onSelect={(svc) => {
                          setForm(prev => ({
                            ...prev,
                            services: prev.services ? `${prev.services}\n${svc.name}` : svc.name
                          }))
                          toast({ title: `${svc.name} added to scope` })
                        }}
                      />
                    </div>
                    <div className="col-span-1 sm:col-span-2 space-y-1"><Label>Services Covered (one per line)</Label><Textarea className="h-20 resize-none" placeholder="CRM Setup & Automation&#10;Social Media Management&#10;Meta Ads Management" value={form.services} onChange={e => setForm({ ...form, services: e.target.value })} /></div>
                  </>
                ) : (
                  <div className="col-span-1 sm:col-span-2 space-y-1">
                    <LineItemsTable
                      items={form.items}
                      onChange={(items) => setForm({ ...form, items })}
                    />
                  </div>
                )}
              </div>
            </div>
            <div>
              <p className="text-xs font-semibold text-gold mb-3 uppercase tracking-wide">Legal Clauses</p>
              <div className="space-y-3">
                <div className="space-y-1"><Label>IP Ownership</Label><Textarea className="h-14 resize-none" value={form.ip} onChange={e => setForm({ ...form, ip: e.target.value })} /></div>
                <div className="space-y-1"><Label>Cancellation Policy</Label><Textarea className="h-14 resize-none" value={form.cancellation} onChange={e => setForm({ ...form, cancellation: e.target.value })} /></div>
                <div className="space-y-1"><Label>Jurisdiction</Label><Input value={form.jurisdiction} onChange={e => setForm({ ...form, jurisdiction: e.target.value })} /></div>
                <div className="space-y-1"><Label>Payment Obligations</Label><Textarea className="h-16 resize-none" value={form.paymentTerms || ''} onChange={e => setForm({ ...form, paymentTerms: e.target.value })} /></div>
                <div className="space-y-1"><Label>Confidentiality</Label><Textarea className="h-16 resize-none" value={form.confidentiality || ''} onChange={e => setForm({ ...form, confidentiality: e.target.value })} /></div>
                <div className="space-y-1"><Label>Revisions and Change Requests</Label><Textarea className="h-16 resize-none" value={form.revisions || ''} onChange={e => setForm({ ...form, revisions: e.target.value })} /></div>
                <div className="space-y-1"><Label>Liability</Label><Textarea className="h-16 resize-none" value={form.liability || ''} onChange={e => setForm({ ...form, liability: e.target.value })} /></div>
                <div className="space-y-1"><Label>Dispute Resolution</Label><Textarea className="h-16 resize-none" value={form.disputeResolution || ''} onChange={e => setForm({ ...form, disputeResolution: e.target.value })} /></div>
                <div className="space-y-1">
                  <DocumentDetails category="Agreement" value={form.customTerms} onChange={customTerms => setForm({ ...form, customTerms })} />
                </div>
              </div>
            </div>
          </div>
          </div>
          {/* Right: Live Preview */}
          {showPreviewPanel && (
            <div className="order-first h-[62dvh] min-w-0 lg:sticky lg:top-4 lg:order-last lg:h-[calc(100dvh-13rem)]">
              <LivePreviewPanel brand={previewBrand}
                payload={form.client ? (() => {
                  let sub = Number(form.value) || 0
                  let dAmt = 0
                  let tot = Number(form.value) || 0
                  let servicesStr = form.services || ''
                  let previewItems: any[] = []
                  if (form.items && form.items.length > 0) {
                    sub = form.items.reduce((sum: number, item: any) => sum + (Number(item.unit_price) * Number(item.quantity || 1)), 0)
                    dAmt = form.items.reduce((sum: number, item: any) => sum + Number(item.discount || 0), 0)
                    const lineTax = form.items.reduce((sum: number, item: any) => sum + Math.round((((Number(item.unit_price) * Number(item.quantity || 1)) - Number(item.discount || 0)) * (Number(item.tax || 0) / 100)) * 100) / 100, 0)
                    tot = (sub - dAmt) + lineTax
                    servicesStr = form.items.map((i: any) => i.service_name).join(', ')
                    previewItems = form.items.map((it: any) => ({
                      serviceName: it.service_name,
                      finalPrice: Number(it.unit_price) || 0,
                      quantity: Number(it.quantity) || 1,
                      deliverables: it.description ? it.description.split('\n').filter(Boolean) : [],
                    }))
                  }
                  return {
                    docType: 'Agreement',
                    docNumber: 'DRAFT-AGR',
                    date: form.issueDate,
                    validUntil: form.endDate || form.duration || 'As agreed',
                    effectiveDate: form.effectiveDate || '',
                    endDate: form.endDate || '',
                    templateId,
                    clientName: form.contact || form.client,
                    projectTitle: `${form.type} - ${form.client}`,
                    companyName: form.client,
                    clientInfo: { business: form.type, mobile: form.phone, email: form.email, address: form.clientAddress },
                    items: previewItems,
                    subtotal: sub,
                    discountTotal: dAmt,
                    grandTotal: tot,
                    templateFields: agreementNarrativeFields(form),
                    content: buildContent({ ...form, value: tot }, form.client, tot, servicesStr),
                    docsSettings:{customTerms:form.customTerms||getAgreementTerms(form,companyDocs)},
                  }
                })() : null}
                visible
              />
            </div>
          )}
        </div>
      </Drawer>

      <Drawer
        isOpen={!!editItem}
        onClose={() => { setEditItem(null); setForm(blank()) }}
        title={`Edit Agreement - ${editItem?.docId}`}
        description="Modify client details, agreement type, duration, services covered, and legal clauses."
        widthClass="max-w-2xl"
        footer={
          <>
            <Button variant="outline" size="sm" onClick={() => { setEditItem(null); setForm(blank()) }}>Cancel</Button>
            <Button variant="gold" size="sm" onClick={handleSaveEdit}>Save Changes</Button>
          </>
        }
      >
        <TemplateSelector category="Agreement" value={templateId} onChange={setTemplateId} />
          <div className="space-y-5 py-2">
            <div>
              <p className="text-xs font-semibold text-gold mb-3 uppercase tracking-wide">Agreement Details</p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label>Client Company *</Label>
                  <ClientAutocomplete
                    placeholder="Company name"
                    value={form.client}
                    onChange={v => setForm({ ...form, client: v })}
                    onSelect={client => setForm({
                      ...form,
                      client: client.business || client.name,
                      contact: client.name,
                      phone: client.phone || '',
                      clientAddress: client.address || ''
                    })}
                  />
                </div>
                <div className="space-y-1"><Label>Contact Person</Label><Input placeholder="Representative name" value={form.contact} onChange={e => setForm({ ...form, contact: e.target.value })} /></div>
                <div className="col-span-1 sm:col-span-2"><ProjectAssociationField clientName={form.client} value={form.projectId || ''} onChange={handleProjectChange} /></div>
                <div className="space-y-1"><Label>Agreement Type</Label>
                  <Select value={form.type} onValueChange={v => setForm({ ...form, type: v })}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>{AGR_TYPES.map(t => <SelectItem key={t} value={t}>{t}</SelectItem>)}</SelectContent>
                  </Select>
                </div>
                <div className="space-y-1">
                  <Label>Contract Value (₹)</Label>
                  <Input 
                    type="number" 
                    placeholder="149999" 
                    value={form.items && form.items.length > 0
                      ? form.items.reduce((sum, item) => sum + item.total, 0)
                      : form.value || ''} 
                    onChange={e => setForm({ ...form, value: Number(e.target.value) })} 
                    readOnly={form.items && form.items.length > 0}
                    className={form.items && form.items.length > 0 ? "bg-muted/50 cursor-not-allowed font-medium text-gold" : ""}
                  />
                </div>
                <div className="space-y-1"><Label>Duration</Label><Input placeholder="e.g. 6 months, 12 months" value={form.duration} onChange={e => setForm({ ...form, duration: e.target.value })} /></div>
                <div className="space-y-1"><Label>Issue Date *</Label><Input type="date" value={form.issueDate} onChange={e => setForm({ ...form, issueDate: e.target.value })} /></div>
                <div className="space-y-1"><Label>Effective Date</Label><Input type="date" value={form.effectiveDate || ''} onChange={e => setForm({ ...form, effectiveDate: e.target.value })} /></div>
                <div className="space-y-1"><Label>End Date</Label><Input type="date" value={form.endDate || ''} onChange={e => setForm({ ...form, endDate: e.target.value })} /></div>
                <div className="space-y-1"><Label>Phone</Label><Input placeholder="Client phone" value={form.phone} onChange={e => setForm({ ...form, phone: e.target.value })} /></div>
                <div className="space-y-1"><Label>Client Email</Label><Input type="email" placeholder="client@company.com" value={(form as any).email || ''} onChange={e => setForm({ ...form, email: e.target.value } as any)} /></div>
                <div className="col-span-1 sm:col-span-2 space-y-1"><Label>Client Address</Label><Textarea rows={2} placeholder="Registered or billing address" value={form.clientAddress || ''} onChange={e => setForm({ ...form, clientAddress: e.target.value })} /></div>
                <div className="col-span-1 sm:col-span-2 grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1"><Label>Quotation Reference</Label><Select value={form.quotationRef || 'none'} onValueChange={value => value === 'none' ? setForm(prev => ({ ...prev, quotationRef: '' })) : handleSourceDocSelect(value)}><SelectTrigger><SelectValue placeholder="Select quotation" /></SelectTrigger><SelectContent><SelectItem value="none">No quotation linked</SelectItem>{linkedProjectDocs('Quotation').map(d => <SelectItem key={d.docId} value={d.docId}>{d.docId} · {d.client} · {d.status || 'unknown status'}</SelectItem>)}</SelectContent></Select></div>
                  <div className="space-y-1"><Label>Scope of Work Reference</Label><Select value={form.sowRef || 'none'} onValueChange={value => value === 'none' ? setForm(prev => ({ ...prev, sowRef: '' })) : handleSourceDocSelect(value)}><SelectTrigger><SelectValue placeholder="Select SOW" /></SelectTrigger><SelectContent><SelectItem value="none">No SOW linked</SelectItem>{linkedProjectDocs('SOW').map(d => <SelectItem key={d.docId} value={d.docId}>{d.docId} · {d.client} · {d.status || 'unknown status'}</SelectItem>)}</SelectContent></Select></div>
                </div>
                
                {(!form.items || (form.items.length === 0 && form.services)) ? (
                  <>
                    <div className="col-span-1 sm:col-span-2 space-y-1">
                      <Label>Search & Add Service to Scope</Label>
                      <ServiceAutocomplete
                        placeholder="Search for a service to add to scope..."
                        onSelect={(svc) => {
                          setForm(prev => ({
                            ...prev,
                            services: prev.services ? `${prev.services}\n${svc.name}` : svc.name
                          }))
                          toast({ title: `${svc.name} added to scope` })
                        }}
                      />
                    </div>
                    <div className="col-span-1 sm:col-span-2 space-y-1"><Label>Services Covered (one per line)</Label><Textarea className="h-20 resize-none" placeholder="CRM Setup & Automation&#10;Social Media Management&#10;Meta Ads Management" value={form.services} onChange={e => setForm({ ...form, services: e.target.value })} /></div>
                  </>
                ) : (
                  <div className="col-span-1 sm:col-span-2 space-y-1">
                    <LineItemsTable
                      items={form.items}
                      onChange={(items) => setForm({ ...form, items })}
                    />
                  </div>
                )}
              </div>
            </div>
            <div>
              <p className="text-xs font-semibold text-gold mb-3 uppercase tracking-wide">Legal Clauses</p>
              <div className="space-y-3">
                <div className="space-y-1"><Label>IP Ownership</Label><Textarea className="h-14 resize-none" value={form.ip} onChange={e => setForm({ ...form, ip: e.target.value })} /></div>
                <div className="space-y-1"><Label>Cancellation Policy</Label><Textarea className="h-14 resize-none" value={form.cancellation} onChange={e => setForm({ ...form, cancellation: e.target.value })} /></div>
                <div className="space-y-1"><Label>Jurisdiction</Label><Input value={form.jurisdiction} onChange={e => setForm({ ...form, jurisdiction: e.target.value })} /></div>
                <div className="space-y-1"><Label>Payment Obligations</Label><Textarea className="h-16 resize-none" value={form.paymentTerms || ''} onChange={e => setForm({ ...form, paymentTerms: e.target.value })} /></div>
                <div className="space-y-1"><Label>Confidentiality</Label><Textarea className="h-16 resize-none" value={form.confidentiality || ''} onChange={e => setForm({ ...form, confidentiality: e.target.value })} /></div>
                <div className="space-y-1"><Label>Revisions and Change Requests</Label><Textarea className="h-16 resize-none" value={form.revisions || ''} onChange={e => setForm({ ...form, revisions: e.target.value })} /></div>
                <div className="space-y-1"><Label>Liability</Label><Textarea className="h-16 resize-none" value={form.liability || ''} onChange={e => setForm({ ...form, liability: e.target.value })} /></div>
                <div className="space-y-1"><Label>Dispute Resolution</Label><Textarea className="h-16 resize-none" value={form.disputeResolution || ''} onChange={e => setForm({ ...form, disputeResolution: e.target.value })} /></div>
                <div className="space-y-1">
                  <DocumentDetails category="Agreement" value={form.customTerms} onChange={customTerms => setForm({ ...form, customTerms })} />
                </div>
              </div>
            </div>
          </div>
      </Drawer>

      {/* Delete Confirmation */}
      <DeleteDialog
        isOpen={!!deleteId}
        onClose={() => setDeleteId(null)}
        title="Delete Agreement?"
        description="This action cannot be undone. This will permanently delete the agreement reference."
        confirmLabel="Delete Agreement"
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
                  <p className="text-xs font-bold text-amber-400 mb-1"><AlertTriangle className="inline-block size-4 shrink-0 align-text-bottom" /> Client Requested Changes</p>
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
                    void downloadDocumentEdition('Agreement',historyDoc.id,historyDoc.docId,h.edition!).catch(error=>toast({title:'Could not download this PDF edition',description:error.message,variant:'destructive'}))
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
        initialEmail={shareDoc ? agreements.find(a => a.id === shareDoc.id)?.email || '' : ''}
        initialSubject={shareDoc ? (() => {
          const agr = agreements.find(a => a.id === shareDoc.id)
          if (!agr) return ''
          const isDone = agr.status === 'signed' || agr.status === 'completed'
          return isDone
            ? `Signed ${agr.type}: ${agr.docId} - ${agr.client}`
            : `${agr.type}: ${agr.docId} - ${agr.client}`
        })() : ''}
        initialMessage={shareDoc ? (() => {
          const agr = agreements.find(a => a.id === shareDoc.id)
          if (!agr) return ''
          const isDone = agr.status === 'signed' || agr.status === 'completed'
          return isDone
            ? `Dear ${agr.client},\n\nPlease find attached the signed copy of your ${agr.type} document ${agr.docId}.\n\nContract Value: ${formatCurrency(agr.value)}\nDuration: ${agr.duration || 'As agreed'}\n\nThank you for partnering with us!\n\nBest regards,\nNetgain Team`
            : `Dear ${agr.client},\n\nPlease find attached the ${agr.type} document ${agr.docId}.\n\nContract Value: ${formatCurrency(agr.value)}\nDuration: ${agr.duration || 'As agreed'}\n\nKindly review, sign, and return at your earliest convenience.\n\nBest regards,\nNetgain Team`
        })() : ''}
        initialPhone={shareDoc ? agreements.find(a => a.id === shareDoc.id)?.phone || '' : ''}
        initialWhatsappMessage={shareDoc ? (() => {
          const agr = agreements.find(a => a.id === shareDoc.id)
          if (!agr) return ''
          const isDone = agr.status === 'signed' || agr.status === 'completed'
          return isDone
            ? `Dear ${agr.client}, please find attached the signed copy of your ${agr.type} ${agr.docId} (${formatCurrency(agr.value)}). Thank you! - Netgain Team`
            : `Dear ${agr.client}, please find attached your ${agr.type} ${agr.docId} (${formatCurrency(agr.value)}) for review and signature. - Netgain Team`
        })() : ''}
        onSend={async (methods, emailDetails, whatsappDetails) => {
          if (!shareDoc) return

          const agr = agreements.find(a => a.id === shareDoc.id)
          if (!agr) throw new Error('Agreement not found')

          const isDone = agr.status === 'signed' || agr.status === 'completed'
          const { data: { session } } = await supabase.auth.getSession()
          const token = session?.access_token
          const headers: Record<string, string> = { 'Content-Type': 'application/json' }
          if (token) headers['Authorization'] = `Bearer ${token}`

          let sharedPdfPayload: any = undefined
          const sharedPdfFilename = `Agreement_${agr.docId}_${agr.client.replace(/\s+/g, '_')}.pdf`
          if (methods.includes('email') || methods.includes('whatsapp')) {
            let calculatedValue = Number(agr.value) || 0
            let servicesStr = agr.services || ''
            let pdfItems: any[] = []
            let sub = Number(agr.value) || 0
            let dAmt = 0

            if (agr.items && agr.items.length > 0) {
              sub = agr.items.reduce((sum: number, item: any) => sum + (Number(item.unit_price) * Number(item.quantity)), 0)
              dAmt = agr.items.reduce((sum: number, item: any) => sum + Number(item.discount || 0), 0)
              const lineTax = agr.items.reduce((sum: number, item: any) => sum + Math.round((((Number(item.unit_price) * Number(item.quantity)) - Number(item.discount || 0)) * (Number(item.tax || 0) / 100)) * 100) / 100, 0)
              calculatedValue = (sub - dAmt) + lineTax
              servicesStr = agr.items.map((item: any) => `**${item.service_name}**\n${item.description || ''}`).join('\n\n')
              pdfItems = agr.items.map((item: any) => {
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
            }

            sharedPdfPayload = {
              docType: 'Agreement',
              docNumber: agr.docId,
              date: agr.created || new Date().toISOString().slice(0, 10),
              validUntil: agr.duration || '12 Months',
              status: agr.status,
              templateId:agr.template_id || 'modern',
              templateFields:agreementNarrativeFields(agr),
              clientName: agr.contact || agr.client,
              projectTitle: `${agr.type} - ${agr.client}`,
              companyName: agr.client,
              clientInfo: { business: agr.type, mobile: agr.phone, email: agr.email, address:agr.clientAddress },
              content: buildContent({ ...agr, value: calculatedValue }, agr.client, calculatedValue, servicesStr),
              items: pdfItems,
              subtotal: sub,
              discountTotal: dAmt,
              grandTotal: calculatedValue,
              docsSettings: {
                customTerms: agr.customTerms || getAgreementTerms(agr, companyDocs)
              }
            }
          }

          let sentHistory = [...(agr.history || [])]
          for (const method of methods) {
            let recipient = ''
            let message = ''
            let subject = ''
            const pdfPayload = (method === 'email' || method === 'whatsapp') ? sharedPdfPayload : undefined

            if (method === 'email') {
              recipient = emailDetails?.recipient || agr.email || ''
              subject = emailDetails?.subject || (isDone ? `Signed ${agr.type}: ${agr.docId} - ${agr.client}` : `${agr.type}: ${agr.docId} - ${agr.client}`)
              message = emailDetails?.message || (isDone
                ? `Dear ${agr.client},\n\nPlease find attached the signed copy of your ${agr.type} document ${agr.docId}.\n\nContract Value: ${formatCurrency(agr.value)}\nDuration: ${agr.duration || 'As agreed'}\n\nThank you for partnering with us!\n\nBest regards,\nNetgain Team`
                : `Dear ${agr.client},\n\nPlease find attached the ${agr.type} document ${agr.docId}.\n\nContract Value: ${formatCurrency(agr.value)}\nDuration: ${agr.duration || 'As agreed'}\n\nKindly review, sign, and return at your earliest convenience.\n\nBest regards,\nNetgain Team`)
            } else if (method === 'whatsapp') {
              recipient = whatsappDetails?.recipient || agr.phone
              message = whatsappDetails?.message || (isDone
                ? `Dear ${agr.client}, please find attached the signed copy of your ${agr.type} ${agr.docId} (${formatCurrency(agr.value)}). Thank you! - Netgain Team`
                : `Dear ${agr.client}, please find attached your ${agr.type} ${agr.docId} (${formatCurrency(agr.value)}) for review and signature. - Netgain Team`)
            } else if (method === 'sms') {
              recipient = agr.phone
              message = isDone
                ? `Dear ${agr.client}, your ${agr.type} ${agr.docId} (${formatCurrency(agr.value)}) is signed and finalized. Thank you! - Netgain Team`
                : `Dear ${agr.client}, your ${agr.type} ${agr.docId} (${formatCurrency(agr.value)}) is ready for review and signature. - Netgain Team`
            }

            if (!recipient) {
              throw new Error(`No ${method === 'email' ? 'email address' : 'phone number'} found for this client. Please edit the agreement to add contact details.`)
            }

            const res = await fetch('/api/meetings/send', {
              method: 'POST',
              headers,
              body: JSON.stringify({
                channel: method,
                recipient,
                message,
                subject: method === 'email' ? subject : undefined,
                documentId: pdfPayload ? shareDoc.id : undefined,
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
              const saved = await supabase.from('agreements').update({ history: sentHistory }).eq('id', shareDoc.id).select('id').maybeSingle()
              if (saved.error || !saved.data) toast({ title: 'Sent, but document history could not be saved', variant: 'destructive' })
            }
          }

        }}
      />

      <PublishDialog
        open={!!publishDoc}
        onOpenChange={(open) => !open && setPublishDoc(null)}
        docTitle={publishDoc?.type || publishDoc?.docId || ''}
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
        filename={['Agreement', previewDoc?.docId, previewDoc?.client].filter(Boolean).join('_').replace(/\s+/g, '_') + '.pdf'}
        actions={previewDoc && previewDoc.id!=='preview' ? <Button asChild size="sm" variant="outline">
          <Link href={'/documents/invoices?fromAgreement='+encodeURIComponent(previewDoc.id)}>Create invoice draft</Link>
        </Button> : undefined}
        onDownload={() => { if (previewDoc && previewDoc.id !== 'preview') handleDownload(previewDoc) }}
        title={`Agreement - ${previewDoc?.client || ''}`}
        subTitle={previewDoc?.docId || ''}
        blobUrl={previewBlobUrl}
        loading={previewLoading}
      />

      <ConfirmDialog />
    </div>
  )
}

export default function AgreementsPage() {
  return (
    <Suspense fallback={null}>
      <AgreementsPageContent />
    </Suspense>
  )
}
