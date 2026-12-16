'use client'

import { FormActions } from '@/components/ui/form-actions'
import { DOCUMENT_STATUS_LABELS as STATUS_LABELS, documentStatus, documentStatusLabel } from '@/lib/document-status'
import { requireSavedRow } from '@/lib/confirmed-write'
import { fetchStaffPdf } from '@/lib/staff-pdf-fetch'
import { downloadDocumentEdition, publishDocumentEdition } from '@/lib/document-edition-client'
import { useState, useEffect, useMemo, useRef, Suspense } from 'react'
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
import { Switch } from '@/components/ui/switch'
import { Slider } from '@/components/ui/slider'
import { useConfirmDialog } from '@/components/ui/confirm-dialog'
import { Wallet, Search, Plus, Download, Send, Trash2, Pencil, Loader2, FileText, History, Globe, MoreHorizontal, Receipt, Eye } from '@/components/ui/icons'
import { formatCurrency, formatDate, getDocStatusColor, generateDocId, roundToTwo } from '@/lib/utils'
import { useToast } from '@/hooks/use-toast'
import { ShareDialog } from '@/components/ui/share-dialog'
import { PublishDialog } from '@/components/ui/publish-dialog'
import { UniversalTimeline } from '@/components/ui/version-timeline'
import { DocumentPreviewModal, useDocumentPreview } from '@/components/ui/document-preview-modal'
import { useUser } from '@/components/user-provider'
import { supabase, isSupabaseConfigured } from '@/lib/supabase'
import { quoteMatchesInvoice, quotationFromHistory, type QuotationHistory, type QuotationSource } from '@/lib/quotation-invoice-source'

function offsetInvoiceDateIso(days: number) {
  return new Date(Date.now() + days * 864e5).toISOString().slice(0, 10)
}

function offsetInvoiceDateFormatted(days: number) {
  return new Date(Date.now() + days * 864e5).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })
}

function buildInvoiceCacheBuster(status?: string, signedAt?: string | null) {
  return `${status || ''}-${signedAt ? new Date(signedAt).getTime() : Date.now()}`
}

function nextInvoiceId() {
  return String(Date.now())
}
import { ClientAutocomplete } from '@/components/ui/client-autocomplete'
import { formatPaymentTimestamp } from '@/lib/date-format'
import { getCachedData, setCachedData, invalidateCache } from '@/lib/data-cache'
import { LineItemsTable } from '@/components/ui/line-items-table'
import { DocumentDetails } from '@/components/documents/document-details'
import { writeDetails } from '@/lib/document-templates/details'
import { TemplateSelector, type TemplateId } from '@/components/ui/template-selector'
import type { PdfPayload } from '@/lib/pdf-template'
import { allocateMilestones, draftTemplate, withNetgainProjectPlan } from '@/lib/document-templates/defaults'
import { LivePreviewPanel } from '@/components/ui/live-preview-panel'
import { resolveConfiguredGstRate, resolveGstRate } from '@/lib/gst-utils'
import { ProjectAssociationField } from '@/components/documents/project-association-field'
import { renderUploadedTemplate } from '@/lib/document-templates/client-render'

const EDITABLE_STATUS = ['draft', 'paid']

type Invoice = {
  id: string; docId: string; client: string; contact: string; email: string; phone: string; clientAddress?: string
  businessType: string; gst: string; serviceIds: string[]; discountType: 'percentage' | 'fixed'; discountValue: number; gstPct: number
  notes: string; amount: number; status: string; created: string; due: string
  projectId?: string
  template_id?: string
  history: QuotationHistory[]
  paymentScheduleId?: string;
  paymentScheduleEntry?: string;
  invoiceTerms?: string;
  invoicePaymentInstructions?: string;
  invoiceFooter?: string;
  invoiceAdditionalText?: string;
  customTerms?: string;
  adBudget?: number;
  adBudgetPct?: number;
  adBudgetFixed?: number;
  adBudgetOverride?: boolean;
  adBudgetBillThrough?: boolean;
  published?: boolean
  published_by?: string
  published_at?: string
  viewed_at?: string
  downloaded_at?: string
  signed_at?: string
  paid_at?: string | null
  payment_date?: string | null
  payment_gateway?: string | null
  published_version?: number
  visibility_status?: string
  ip_address?: string;
  browser?: string;
  client_id?: string;
  customSubtotal?: number | null;
  items?: any[];
}

const INITIAL: Invoice[] = []

function getInvoiceHistoryForDisplay(invoice: Invoice | null): Invoice['history'] {
  if (!invoice) return []
  const paymentAt = invoice.payment_date || invoice.paid_at
  if (invoice.status.toLowerCase() !== 'paid' || !paymentAt) return invoice.history || []
  const paidLabel = formatPaymentTimestamp(paymentAt)
  const providerLabel = invoice.payment_gateway?.toLowerCase() === 'razorpay' ? ' via Razorpay' : ''
  return [
    ...(invoice.history || []).filter(entry => !/payment received|invoice marked paid/i.test(entry.action)),
    {
      date: paymentAt,
      action: `Payment received${providerLabel} — Invoice marked Paid on ${paidLabel}`,
      canDownload: true,
    },
  ]
}

function compileDefaultInvoiceTerms(invoiceTerms: string, ptOneTime: string, ptMonthly: string, gstPct: number, extraTerms: string) {
  if (invoiceTerms && invoiceTerms.trim()) {
    return invoiceTerms.trim()
  }
  const lines = [
    `One-time services: ${ptOneTime}.`,
    `Monthly recurring services: ${ptMonthly}.`,
    'Hosting, domain, ad spend & third-party API fees billed at actuals.',
    gstPct > 0
      ? `All prices are in Indian Rupees (INR). GST @ ${gstPct}% extra as applicable.`
      : 'All prices are in Indian Rupees (INR).'
  ]
  if (extraTerms) {
    extraTerms.split('\n').map(t => t.trim()).filter(Boolean).forEach(t => lines.push(t))
  }
  return lines.join('\n')
}

function getInvoiceTerms(inv: Invoice | any, companyDocs?: any) {
  if (inv.customTerms) return inv.customTerms
  if (inv.custom_terms) return inv.custom_terms
  
  const invoiceTerms = inv.invoiceTerms !== undefined && inv.invoiceTerms !== null ? inv.invoiceTerms : (companyDocs?.invoiceTerms || '')
  const paymentTermsOneTime = companyDocs?.paymentTermsOneTime || '30% at kickoff, 20% midway and 50% at handover'
  const paymentTermsMonthly = companyDocs?.paymentTermsMonthly || 'Full monthly fee payable in advance each cycle'
  const extraTerms = companyDocs?.extraTerms || ''
  const gstPct = inv.gstPct !== undefined && inv.gstPct !== null
    ? resolveGstRate(inv.gstPct, 0)
    : resolveConfiguredGstRate(companyDocs, 0)

  return compileDefaultInvoiceTerms(invoiceTerms, paymentTermsOneTime, paymentTermsMonthly, gstPct, extraTerms)
}

function blankForm(initialDocs?: any) {
  const invoiceTerms = initialDocs?.invoiceTerms || ''
  const paymentTermsOneTime = initialDocs?.paymentTermsOneTime || '30% at kickoff, 20% midway and 50% at handover'
  const paymentTermsMonthly = initialDocs?.paymentTermsMonthly || 'Full monthly fee payable in advance each cycle'
  const extraTerms = initialDocs?.extraTerms || ''
  const gstPct = initialDocs ? resolveConfiguredGstRate(initialDocs, 0) : 0

  return { 
    projectId: '',
    quotationSource: undefined as QuotationSource | undefined,
    client: '', 
    contact: '', 
    email: '', 
    phone: '', 
    clientAddress: '',
    businessType: 'E-Commerce', 
    gst: '', 
    selectedIds: [] as string[], 
    discountType: 'percentage' as 'percentage'|'fixed', 
    discountValue: 0, 
    gstPct, 
    notes: initialDocs?.invoiceNotes ?? 'Thank you for your business!',
    paymentScheduleId: '',
    paymentSchedulePointIndex: 'none',
    issueDate: new Date().toISOString().slice(0, 10),
    due: new Date(Date.now() + 10 * 864e5).toISOString().slice(0, 10),
    invoiceTerms,
    invoicePaymentInstructions: initialDocs?.invoicePaymentInstructions || '',
    invoiceFooter: initialDocs?.invoiceFooter || '',
    invoiceAdditionalText: initialDocs?.invoiceAdditionalText || '',
    customTerms: compileDefaultInvoiceTerms(invoiceTerms, paymentTermsOneTime, paymentTermsMonthly, gstPct, extraTerms),
    adBudget: 0,
    adBudgetPct: 15,
    adBudgetFixed: 0,
    adBudgetOverride: false,
    adBudgetBillThrough: false,
    customSubtotal: null as number | null,
    items: [] as any[],
  }
}

function InvoicesPageContent() {
  const { user } = useUser()
  const [invoices, setInvoices] = useState<Invoice[]>([])
  const [servicesData, setServicesData] = useState<any[]>([])
  const [paymentSchedules, setPaymentSchedules] = useState<any[]>(()=>withNetgainProjectPlan([]))
  const [loading, setLoading] = useState(true)
  const [previewSourceState, setPreviewSourceState] = useState<'loading' | 'ready' | 'error'>('loading')
  const [search, setSearch] = useState('')
  const [showCreate, setShowCreate] = useState(false)
  const [editInvoice, setEditInvoice] = useState<Invoice | null>(null)
  const [deleteId, setDeleteId] = useState<string | null>(null)
  const [statusFilter, setStatusFilter] = useState('all')
  const [downloadingId, setDownloadingId] = useState<string | null>(null)
  const [templateId, setTemplateId] = useState<TemplateId>(() => draftTemplate('Invoice'))
  const { previewDoc, setPreviewDoc, previewBlobUrl, previewLoading, openPreview, closePreview } = useDocumentPreview<Invoice>()
  const [showPreviewPanel, setShowPreviewPanel] = useState(false)
  const { toast } = useToast()
  const { confirm: confirmDialog, ConfirmDialog } = useConfirmDialog()

  const columns = useMemo(() => [
    {
      header: 'Invoice ID',
      accessor: 'docId',
      sortable: true,
      sticky: true,
      cell: (inv: Invoice) => (
        <div>
          <span className="font-sans tabular-nums-lining text-xs text-primary dark:text-orchid font-semibold">{inv.docId}</span>
          {inv.published ? (
            <div className="mt-1 flex max-w-56 flex-wrap items-center gap-1 text-[10px] [&>span]:whitespace-nowrap">
              <span className={`inline-flex items-center gap-0.5 px-1 py-0.5 rounded border ${inv.visibility_status === 'hidden' ? 'bg-amber-500/10 text-amber-400 border-amber-500/20' : 'bg-purple-500/10 text-purple-400 border-purple-500/20'}`} title={inv.visibility_status === 'hidden' ? 'Hidden from Client Portal' : 'Published to Client Portal'}>
                <Globe className="h-2.5 w-2.5" />
                {inv.visibility_status === 'hidden' ? 'Hidden' : `Published · V${inv.published_version || 1}`}
              </span>
              {inv.viewed_at && <span className="text-blue-400 font-medium border border-blue-500/20 bg-blue-500/5 px-1 py-0.5 rounded" title={`PDF opened at ${formatDate(inv.viewed_at)}`} >Opened</span>}
              {inv.downloaded_at && <span className="text-green-400 font-medium border border-green-500/20 bg-green-500/5 px-1 py-0.5 rounded" title={`Downloaded at ${formatDate(inv.downloaded_at)}`}>Download served</span>}
            </div>
          ) : (
            <div className="text-[10px] text-muted-foreground mt-1">Not Published</div>
          )}
        </div>
      )
    },
    {
      header: 'Client',
      accessor: 'client',
      sortable: true,
      cell: (inv: Invoice) => (
        <div>
          <a href={`/crm?search=${encodeURIComponent(inv.client)}`} className="font-medium text-xs text-foreground hover:text-gold transition-colors hover:underline decoration-dotted">
            {inv.client}
          </a>
          <p className="text-[10px] text-muted-foreground">{inv.contact}</p>
        </div>
      )
    },
    {
      header: 'Services',
      accessor: 'serviceIds',
      cell: (inv: Invoice) => (
        <div className="flex gap-1 flex-wrap max-w-[180px]">
          {servicesData.filter(s => inv.serviceIds?.includes(s.id)).slice(0,2).map(s => (
            <Badge key={s.id} variant="outline" className="text-[9px]">
              {s.name.slice(0,18)}
            </Badge>
          ))}
          {inv.serviceIds?.length > 2 && (
            <Badge variant="outline" className="text-[9px]">
              +{inv.serviceIds.length-2}
            </Badge>
          )}
        </div>
      )
    },
    {
      header: 'Amount',
      accessor: 'amount',
      sortable: true,
      className: 'text-right whitespace-nowrap tabular-nums',
      cell: (inv: Invoice) => <span className="font-semibold text-gold text-xs whitespace-nowrap">{formatCurrency(inv.amount)}</span>
    },
    {
      header: 'Status',
      accessor: 'displayStatus',
      sortable: true,
      cell: (inv: Invoice) => (
        <div onClick={e => e.stopPropagation()}>
          <Select value={documentStatus('Invoice', inv)} disabled={['signed', 'paid', 'approved', 'completed', 'converted', 'archived'].includes(documentStatus('Invoice', inv))} onValueChange={v => updateStatus(inv.id, v)}>
            <SelectTrigger aria-label="Document status" className={`h-7 w-36 text-xs border ${getDocStatusColor(documentStatus('Invoice', inv))}`}>
              <SelectValue>{documentStatusLabel(documentStatus('Invoice', inv))}</SelectValue>
            </SelectTrigger>
            <SelectContent>
              {EDITABLE_STATUS.filter(v => v !== 'draft' || !inv.published).map(v => <SelectItem key={v} value={v}>{documentStatusLabel(v)}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
      )
    },
    {
      header: 'Due Date',
      accessor: 'due',
      sortable: true,
      cell: (inv: Invoice) => <span className="text-xs text-muted-foreground whitespace-nowrap">{formatDate(inv.due)}</span>
    },
    {
      header: 'Actions',
      accessor: 'actions',
      className: 'text-right',
      cell: (inv: Invoice) => (
        <div className="flex justify-end" onClick={e => e.stopPropagation()}>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="icon" className="h-8 w-8 text-muted-foreground hover:text-foreground">
                <MoreHorizontal className="h-4 w-4" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-48 rounded-xl shadow-lg border-border">
              <DropdownMenuItem onClick={() => setHistoryDoc(inv)} className="cursor-pointer gap-2">
                <History className="h-4 w-4" /> History
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => handlePreview(inv)} className="cursor-pointer gap-2 text-blue-400 focus:text-blue-400">
                <Eye className="h-4 w-4" /> Preview
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => handleDownload(inv)} disabled={downloadingId === inv.id} className="cursor-pointer gap-2">
                {downloadingId === inv.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />} Download PDF
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => openEdit(inv)} className="cursor-pointer gap-2 text-blue-400 focus:text-blue-400">
                <Pencil className="h-4 w-4" /> Edit
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => setPublishDoc(inv)} className={`cursor-pointer gap-2 ${inv.published ? 'text-purple-400 focus:text-purple-400' : ''}`}>
                <Globe className="h-4 w-4" /> Publish to Client Portal
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => setShareDoc({ id: inv.id, title: `${inv.docId} - ${inv.client}` })} className="cursor-pointer gap-2 text-emerald-400 focus:text-emerald-400">
                <Send className="h-4 w-4" /> Send to client
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => setDeleteId(inv.id)} className="cursor-pointer gap-2 text-red-400 focus:text-red-400 focus:bg-red-400/10">
                <Trash2 className="h-4 w-4" /> Delete
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      )
    }
  ], [servicesData, downloadingId])

  const handleBulkAction = async (action: string, selectedRows: Invoice[]) => {
    if (action === 'delete') {
      const confirmed = await confirmDialog({
        title: 'Delete Invoices',
        description: `Are you sure you want to delete ${selectedRows.length} invoices?`,
        confirmText: 'Delete Invoices',
        variant: 'destructive',
      })
      if (!confirmed) return
      setLoading(true)
      if (isSupabaseConfigured()) {
        try {
          const ids = selectedRows.map(r => r.id)
          const { error } = await supabase.from('invoices').delete().in('id', ids)
          if (error) {
            toast({ title: 'Error deleting invoices', description: error.message, variant: 'destructive' })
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
      const updatedList = invoices.filter(i => !idsSet.has(i.id))
      setInvoices(updatedList)
      setCachedData('invoices', { invoices: updatedList, servicesData, paymentSchedules, companyDocs })
      invalidateCache('dashboard')
      toast({ title: 'Invoices Deleted', description: `${selectedRows.length} invoices have been deleted.` })
      setLoading(false)
    } else if (action.startsWith('status_')) {
      const newStatus = action.replace('status_', '')
      setLoading(true)
      if (isSupabaseConfigured()) {
        try {
          const ids = selectedRows.map(r => r.id)
          const { error } = await supabase.from('invoices').update({ status: newStatus }).in('id', ids)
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
      const idsSet = new Set(selectedRows.map(r => r.id))
      const updatedList = invoices.map(i => idsSet.has(i.id) ? { ...i, status: newStatus } : i)
      setInvoices(updatedList)
      setCachedData('invoices', { invoices: updatedList, servicesData, paymentSchedules, companyDocs })
      invalidateCache('dashboard')
      toast({ title: 'Status Updated', description: `${selectedRows.length} invoices marked as ${STATUS_LABELS[newStatus] || newStatus}.` })
      setLoading(false)
    }
  }
  const [generating, setGenerating] = useState(false)
  const [shareDoc, setShareDoc] = useState<{ id: string, title: string } | null>(null)
  const [historyDoc, setHistoryDoc] = useState<Invoice | null>(null)
  const [publishDoc, setPublishDoc] = useState<Invoice | null>(null)
  const [previewBrand, setPreviewBrand] = useState({})
  const [companyDocs, setCompanyDocs] = useState<any>(null)

  const [businessTypes, setBusinessTypes] = useState<string[]>([
    'E-Commerce', 'D2C Brand', 'B2B Company', 'SaaS / Software', 'Service Business', 'Other'
  ])
  const [showManageBusinessTypes, setShowManageBusinessTypes] = useState(false)
  const [newBusinessTypeName, setNewBusinessTypeName] = useState('')
  const [editingBusinessTypeIndex, setEditingBusinessTypeIndex] = useState<number | null>(null)
  const [editingBusinessTypeName, setEditingBusinessTypeName] = useState('')

  const saveBusinessTypes = async (updatedTypes: string[]) => {
    setBusinessTypes(updatedTypes)
    if (isSupabaseConfigured()) {
      try {
        const { data: exist } = await supabase.from('company_settings').select('id, docs').limit(1).maybeSingle()
        if (exist) {
          const updatedDocs = { ...exist.docs, businessTypes: updatedTypes }
          await supabase.from('company_settings').update({ docs: updatedDocs }).eq('id', exist.id)
        } else {
          await supabase.from('company_settings').insert([{ docs: { businessTypes: updatedTypes } }])
        }
      } catch (err) {
        console.error('Failed to save business types to db:', err)
      }
    }
  }

  const handleAddBusinessType = () => {
    if (!newBusinessTypeName.trim()) return
    if (businessTypes.includes(newBusinessTypeName.trim())) {
      toast({ title: 'Business type already exists', variant: 'destructive' })
      return
    }
    const updated = [...businessTypes, newBusinessTypeName.trim()]
    saveBusinessTypes(updated)
    setNewBusinessTypeName('')
    toast({ title: 'Business Type Added' })
  }

  const handleEditBusinessType = (index: number) => {
    if (!editingBusinessTypeName.trim()) return
    if (businessTypes.includes(editingBusinessTypeName.trim()) && businessTypes[index] !== editingBusinessTypeName.trim()) {
      toast({ title: 'Business type already exists', variant: 'destructive' })
      return
    }
    const updated = [...businessTypes]
    updated[index] = editingBusinessTypeName.trim()
    saveBusinessTypes(updated)
    setEditingBusinessTypeIndex(null)
    setEditingBusinessTypeName('')
    toast({ title: 'Business Type Updated' })
  }

  const handleDeleteBusinessType = (typeToDelete: string) => {
    const updated = businessTypes.filter(t => t !== typeToDelete)
    saveBusinessTypes(updated)
    toast({ title: 'Business Type Deleted' })
  }

  const [serviceSearch, setServiceSearch] = useState('')

  const [form, setForm] = useState(() => blankForm())

  const searchParams = useSearchParams()

  const agreementId = searchParams.get('fromAgreement')
  const quotationId = searchParams.get('fromQuotation')
  const prefilledQuote = useRef<string | null>(null)

  useEffect(() => {
    const sourceKey = agreementId ? 'agreement:'+agreementId : quotationId
    if (!sourceKey || prefilledQuote.current === sourceKey || !isSupabaseConfigured() || previewSourceState!=='ready') return
    let active = true
    void (async () => {
      try {
        if (agreementId) {
          const {data:a,error} = await supabase.from('agreements').select('*,agreement_items(*)').eq('id',agreementId).maybeSingle()
          if (!active) return
          if (!a || error) throw new Error('The agreement could not be read.')
          const {data:q} = a.quotation_ref ? await supabase.from('quotations')
            .select('id,doc_id,project_id,client,payment_schedule_id').eq('doc_id',a.quotation_ref).maybeSingle() : {data:null}
          if (!active) return
          const linked = q && quoteMatchesInvoice({id:q.id,ref:q.doc_id,client:q.client,projectId:q.project_id||''},
            {client:a.client,projectId:a.project_id||''}) ? q : null
          const base = blankForm(companyDocs)
          const price = Number(a.value)||0
          prefilledQuote.current = sourceKey
          setEditInvoice(null)
          setTemplateId(draftTemplate('Invoice',companyDocs?.defaultTemplateIds?.Invoice))
          setForm({...base,client:a.client,contact:a.contact||'',email:a.email||'',phone:a.phone||'',
            clientAddress:a.client_address||'',projectId:a.project_id||'',gstPct:0,
            customTerms:writeDetails('Invoice',{Terms:base.customTerms,'Agreement reference':a.doc_id}),
            paymentScheduleId:linked?.payment_schedule_id||'',
            quotationSource:linked?{id:linked.id,ref:linked.doc_id,client:linked.client,projectId:linked.project_id||''}:undefined,
            items:[{service_name:'Services under '+a.doc_id,description:a.services||'',quantity:1,unit_price:price,discount:0,tax:0,total:price,sort_order:0}],
          })
          setShowCreate(true)
          setShowPreviewPanel(true)
          window.history.replaceState({},'',window.location.pathname)
          toast({title:'Review agreed fees before billing',description:'The agreement total is prefilled as one line. Review taxes and select the milestone to bill.'})
          return
        }
        const [source, lines] = await Promise.all([
          supabase.from('quotations').select('id,doc_id,client,contact,email,phone,client_address,business_type,gst,project_id,service_ids,discount_pct,gst_pct,payment_schedule_id,custom_subtotal,ad_budget,ad_budget_bill_through').eq('id',quotationId).maybeSingle(),
          supabase.from('quotation_items').select('service_id,service_name,description,quantity,unit_price,discount,tax,total').eq('quotation_id',quotationId).order('sort_order'),
        ])
        if (!active) return
        if (!source.data || source.error || lines.error) throw new Error('The quotation or its line items could not be read.')
        const q = source.data
        prefilledQuote.current = quotationId
        setEditInvoice(null)
        setTemplateId(draftTemplate('Invoice', companyDocs?.defaultTemplateIds?.Invoice || companyDocs?.defaultTemplateId))
        setForm(prev => ({
          ...prev,
          quotationSource: {id:q.id,ref:q.doc_id,client:q.client,projectId:q.project_id||''},
          client:q.client,contact:q.contact||'',email:q.email||'',phone:q.phone||'',clientAddress:q.client_address||'',
          businessType:q.business_type||prev.businessType,gst:q.gst||'',projectId:q.project_id||'',
          adBudget:Number(q.ad_budget)||0,adBudgetBillThrough:!!q.ad_budget_bill_through,
          selectedIds:Array.isArray(q.service_ids)?q.service_ids:[],items:lines.data||[],
          discountType:'percentage',discountValue:Number(q.discount_pct)||0,gstPct:Number(q.gst_pct)||0,
          customSubtotal:q.custom_subtotal==null?null:Number(q.custom_subtotal),
          paymentScheduleId:q.payment_schedule_id||'',paymentSchedulePointIndex:'none',
        }))
        setShowCreate(true)
        setShowPreviewPanel(true)
        window.history.replaceState({},'',window.location.pathname)
      } catch (e) {
        if(active) toast({title:'Could not prefill invoice',description:e instanceof Error?e.message:'Try opening the quotation again.',variant:'destructive'})
      }
    })()
    return () => { active=false }
  }, [agreementId, quotationId, toast, companyDocs,previewSourceState])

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
              businessType: client.type || prev.businessType,
              gst: client.gst || prev.gst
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
    let active = true
    const cached = getCachedData<{ invoices: Invoice[], servicesData: any[], paymentSchedules?: any[], companyDocs?: any }>('invoices')
    queueMicrotask(() => {
      if (!active || !cached) return
      setInvoices(cached.invoices)
      setServicesData(cached.servicesData)
      if (cached.paymentSchedules) setPaymentSchedules(withNetgainProjectPlan(cached.paymentSchedules))
      if (cached.companyDocs) {
        setCompanyDocs(cached.companyDocs)
        setForm(blankForm(cached.companyDocs))
        if (cached.companyDocs.businessTypes && Array.isArray(cached.companyDocs.businessTypes)) {
          setBusinessTypes(cached.companyDocs.businessTypes)
        }
      }
      setLoading(false)
    })

    async function loadData() {
      if (!cached) setLoading(true)
      if (isSupabaseConfigured()) {
        try {
          const [invRes, sRes, cRes] = await Promise.all([
            supabase.from('invoices').select('*, invoice_items(*)').order('created', { ascending: false }),
            supabase.from('services').select('*').eq('status', 'active').order('created_at', { ascending: false }),
            supabase.from('company_settings').select('*').limit(1).maybeSingle()
          ])

          if (invRes.error) throw invRes.error
          if (sRes.error) throw sRes.error

          let schedules = withNetgainProjectPlan<any>([])
          let docsSettings: any = null
          if (cRes.data && cRes.data.docs) {
            docsSettings = cRes.data.docs
            setPreviewBrand({companySettings:cRes.data.company,founderSettings:cRes.data.founder,bankSettings:cRes.data.bank})
            setCompanyDocs(docsSettings)
            setForm(prev => (prev.client || (prev.items && prev.items.length > 0) ? prev : blankForm(docsSettings)))
            if (docsSettings.paymentSchedules) {
              schedules = withNetgainProjectPlan(docsSettings.paymentSchedules)
              setPaymentSchedules(schedules)
            }
            if (docsSettings.businessTypes && Array.isArray(docsSettings.businessTypes)) {
              setBusinessTypes(docsSettings.businessTypes)
            }
          }

          let mappedSvcs: any[] = []
          if (sRes.data) {
            mappedSvcs = sRes.data.map((s: any) => ({
              id: s.id,
              name: s.name,
              price: Number(s.quotation_price || s.price_max || s.base_price || 0),
              priceMin: s.price_min ? Number(s.price_min) : undefined,
              priceMax: s.price_max ? Number(s.price_max) : undefined,
              timeline: s.timeline || 'TBD',
              category: 'Service',
              catId: s.cat_id,
              model: s.pricing || 'fixed',
              deliverables: s.deliverables || []
            }))
            setServicesData(mappedSvcs)
          }

          let mappedInvoices: Invoice[] = []
          if (invRes.data) {
            mappedInvoices = invRes.data.map((i: any) => ({
              id: i.id,
              docId: i.doc_id,
              client: i.client,
              contact: i.contact || '',
              email: i.email || '',
              phone: i.phone || '',
              clientAddress: i.client_address || '',
              businessType: i.business_type || '',
              gst: i.gst || '',
              projectId: i.project_id || '',
              serviceIds: i.service_ids || [],
              discountType: i.discount_type || 'percentage',
              discountValue: Number(i.discount_value) || 0,
              gstPct: Number(i.gst_pct) || 0,
              notes: i.notes || '',
              amount: Number(i.amount) || 0,
              status: i.status || 'draft',
              template_id: i.template_id || '',
              created: i.created,
              due: i.due,
              history: Array.isArray(i.history) ? i.history : [],
              paymentScheduleId: i.payment_schedule_id || '',
              paymentScheduleEntry: i.payment_schedule_entry || '',
              invoiceTerms: i.invoice_terms,
              invoicePaymentInstructions: i.invoice_payment_instructions,
              invoiceFooter: i.invoice_footer,
              invoiceAdditionalText: i.invoice_additional_text,
              customTerms: i.custom_terms || '',
              adBudget: i.ad_budget ? Number(i.ad_budget) : 0,
              adBudgetPct: i.ad_budget_pct ? Number(i.ad_budget_pct) : 15,
              adBudgetFixed: i.ad_budget_fixed ? Number(i.ad_budget_fixed) : 0,
              adBudgetOverride: i.ad_budget_override || false,
              adBudgetBillThrough: i.ad_budget_bill_through || false,
              published: i.published || false,
              published_by: i.published_by || '',
              published_at: i.published_at || '',
              viewed_at: i.viewed_at || '',
              downloaded_at: i.downloaded_at || '',
              signed_at: i.signed_at || '',
              paid_at: i.paid_at || null,
              payment_date: i.payment_date || null,
              payment_gateway: i.payment_gateway || null,
              published_version: i.published_version || 1,
              visibility_status: i.visibility_status || 'visible',
              ip_address: i.ip_address || '',
              browser: i.browser || '',
              device: i.device || '',
              client_id: i.client_id || '',
              customSubtotal: i.custom_subtotal ? Number(i.custom_subtotal) : null,
              items: i.invoice_items || []
            }))
            setInvoices(mappedInvoices)
            setPreviewDoc(curr => curr ? (mappedInvoices.find(item => item.id === curr.id) || curr) : curr)
          }

          setCachedData('invoices', { invoices: mappedInvoices, servicesData: mappedSvcs, paymentSchedules: schedules, companyDocs: docsSettings })
          setPreviewSourceState('ready')
        } catch (err: any) {
          setPreviewSourceState('error')
          toast({ title: 'Database Error', description: err.message, variant: 'destructive' })
        }
      } else {
        setInvoices(INITIAL)
        setCachedData('invoices', { invoices: INITIAL, servicesData: [], paymentSchedules: [], companyDocs: null })
        setPreviewSourceState('ready')
      }
      setLoading(false)
    }
    loadData()

    let rtTimer: ReturnType<typeof setTimeout> | null = null
    let rtChannel: any = null
    if (isSupabaseConfigured()) {
      const scheduleRt = () => {
        if (rtTimer) clearTimeout(rtTimer)
        rtTimer = setTimeout(() => { loadData() }, 100)
      }
      rtChannel = supabase
        .channel('invoices-page-realtime')
        .on('postgres_changes', { event: '*', schema: 'public', table: 'invoices' }, scheduleRt)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'document_signatures' }, scheduleRt)
        .subscribe()
    }
    return () => {
      if (rtTimer) clearTimeout(rtTimer)
      if (rtChannel) supabase.removeChannel(rtChannel)
    }
  }, [])


  const selSvcs = servicesData.filter(s => form.selectedIds.includes(s.id))
  
  // Calculate dynamic price for Paid Advertising services (catId === '3')
  const adBudgetFee = form.adBudgetOverride 
    ? (form.adBudgetFixed || 0) 
    : roundToTwo((form.adBudget || 0) * ((form.adBudgetPct || 15) / 100))

  const totalMinPrice = selSvcs.reduce((sum, s) => {
    const base = s.priceMin !== undefined ? s.priceMin : s.price
    if (s.catId === '3') return sum + base + adBudgetFee
    return sum + base
  }, 0)
  const totalMaxPrice = selSvcs.reduce((sum, s) => {
    const base = s.priceMax !== undefined ? s.priceMax : s.price
    if (s.catId === '3') return sum + base + adBudgetFee
    return sum + base
  }, 0)
  const hasRange = totalMaxPrice > totalMinPrice

  const computedSubStandard = selSvcs.reduce((sum, s) => {
    if (s.catId === '3') {
      return sum + s.price + adBudgetFee
    }
    return sum + s.price
  }, 0)

  const computedSub = form.customSubtotal !== undefined && form.customSubtotal !== null
    ? form.customSubtotal
    : computedSubStandard

  const handleCustomSubtotalChange = (val: number) => {
    let newItems = form.items || []
    if (newItems.length > 0 && hasRange && totalMaxPrice > totalMinPrice) {
      const ratio = (val - totalMinPrice) / (totalMaxPrice - totalMinPrice)
      newItems = newItems.map((item: any) => {
        const svc = servicesData.find(s => s.id === item.service_id)
        if (svc) {
          const minP = svc.priceMin !== undefined ? svc.priceMin : svc.price
          const maxP = svc.priceMax !== undefined ? svc.priceMax : svc.price
          const range = maxP - minP
          const scaledPrice = roundToTwo(minP + ratio * range)
          return { ...item, unit_price: scaledPrice, total: roundToTwo(scaledPrice * (item.quantity || 1)) }
        }
        return item
      })
    }
    setForm({ ...form, customSubtotal: val, items: newItems })
  }

  const lineItemsSubtotal = form.items ? form.items.reduce((sum, item) => sum + (item.unit_price * (item.quantity || 1)), 0) : 0
  const lineItemsDiscount = form.items ? form.items.reduce((sum, item) => sum + item.discount, 0) : 0

  const subtotal = form.items && form.items.length > 0
    ? (form.customSubtotal !== null && form.customSubtotal !== undefined ? form.customSubtotal : lineItemsSubtotal) + (form.adBudgetBillThrough ? (form.adBudget || 0) : 0)
    : (computedSub + (form.adBudgetBillThrough ? (form.adBudget || 0) : 0))

  const discAmt = form.items && form.items.length > 0
    ? lineItemsDiscount + (form.discountType === 'percentage'
        ? roundToTwo((lineItemsSubtotal - lineItemsDiscount) * form.discountValue / 100)
        : form.discountValue)
    : (form.discountType === 'percentage'
        ? roundToTwo(subtotal * form.discountValue / 100)
        : form.discountValue)

  const afterDisc = Math.max(0, subtotal - discAmt)
  const gstAmt = roundToTwo(afterDisc * form.gstPct / 100)

  const grandTotal = roundToTwo(afterDisc + gstAmt)

  const selectedSchedule = form.paymentScheduleId ? paymentSchedules.find(p => p.id === form.paymentScheduleId) : null
  const selectedMilestoneIndex = form.paymentSchedulePointIndex !== 'none' ? Number(form.paymentSchedulePointIndex) : -1
  const selectedMilestone = (selectedSchedule && selectedMilestoneIndex >= 0) ? selectedSchedule.points[selectedMilestoneIndex] : null
  const allocations = allocateMilestones(grandTotal,selectedSchedule?.points)
  const invoiceAmount = selectedMilestone ? allocations[selectedMilestoneIndex]?.amount ?? roundToTwo(grandTotal * (selectedMilestone.pct / 100)) : grandTotal

  const filtered = invoices.filter(inv => {
    const matchSearch = inv.client.toLowerCase().includes(search.toLowerCase()) || inv.docId.toLowerCase().includes(search.toLowerCase())
    const matchStatus = statusFilter === 'all' || documentStatus('Invoice', inv) === statusFilter
    return matchSearch && matchStatus
  })

  function openEdit(inv: Invoice) {
    setEditInvoice(inv)
    const schedule = paymentSchedules.find(p => p.id === inv.paymentScheduleId)
    let pointIdx = 'none'
    if (schedule && inv.paymentScheduleEntry) {
      const idx = schedule.points.findIndex((pt: any) => `${pt.label} (${pt.pct}%)` === inv.paymentScheduleEntry)
      if (idx !== -1) {
        pointIdx = String(idx)
      }
    }

    const legacyItems = inv.serviceIds ? inv.serviceIds.map((sid, idx) => {
      const svc = servicesData.find(s => s.id === sid)
      return {
        id: Math.random().toString(36).substring(2, 9),
        service_id: sid,
        service_name: svc ? svc.name : 'Unknown Service',
        description: '',
        quantity: 1,
        unit_price: svc ? svc.price : 0,
        discount: 0,
        tax: 0,
        total: svc ? svc.price : 0,
        sort_order: idx
      }
    }) : []

    setForm({ 
      client: inv.client, 
      contact: inv.contact, 
      email: inv.email, 
      phone: inv.phone, 
      clientAddress: inv.clientAddress || '',
      businessType: inv.businessType, 
      gst: inv.gst, 
      projectId: inv.projectId || '',
      quotationSource: quotationFromHistory(inv.history),
      selectedIds: inv.serviceIds, 
      discountType: inv.discountType, 
      discountValue: inv.discountValue, 
      gstPct: inv.gstPct, 
      notes: inv.notes, 
      paymentScheduleId: inv.paymentScheduleId || '',
      paymentSchedulePointIndex: pointIdx,
      issueDate: inv.created || new Date().toISOString().slice(0, 10),
      due: inv.due ? inv.due.slice(0, 10) : offsetInvoiceDateIso(10),
      invoiceTerms: inv.invoiceTerms !== undefined && inv.invoiceTerms !== null ? inv.invoiceTerms : (companyDocs?.invoiceTerms || ''),
      invoicePaymentInstructions: inv.invoicePaymentInstructions !== undefined && inv.invoicePaymentInstructions !== null ? inv.invoicePaymentInstructions : (companyDocs?.invoicePaymentInstructions || ''),
      invoiceFooter: inv.invoiceFooter !== undefined && inv.invoiceFooter !== null ? inv.invoiceFooter : (companyDocs?.invoiceFooter || ''),
      invoiceAdditionalText: inv.invoiceAdditionalText !== undefined && inv.invoiceAdditionalText !== null ? inv.invoiceAdditionalText : (companyDocs?.invoiceAdditionalText || ''),
      customTerms: getInvoiceTerms(inv, companyDocs),
      adBudget: inv.adBudget || 0,
      adBudgetPct: inv.adBudgetPct || 15,
      adBudgetFixed: inv.adBudgetFixed || 0,
      adBudgetOverride: inv.adBudgetOverride || false,
      adBudgetBillThrough: inv.adBudgetBillThrough || false,
      customSubtotal: inv.customSubtotal || null,
      items: (inv.items && inv.items.length > 0) ? inv.items : legacyItems,
    })
    setTemplateId((inv as any).template_id || (inv as any).templateId || companyDocs?.defaultTemplateIds?.Invoice || companyDocs?.defaultTemplateId || 'modern')
  }

  function toggleSvc(id: string) {
    setForm(f => ({ 
      ...f, 
      selectedIds: f.selectedIds.includes(id) ? f.selectedIds.filter(x => x !== id) : [...f.selectedIds, id],
      customSubtotal: null
    }))
  }

  function buildInvoicePdfPayload(
    inv: Invoice,
    svcIds: string[],
    discType: 'percentage'|'fixed',
    discVal: number,
    gst: number,
    docId: string,
    paymentScheduleId?: string,
    paymentScheduleEntry?: string,
    dueDate?: string
  ) {
    const svcs = servicesData.filter(s => svcIds.includes(s.id))

    let baseSub = 0
    let dAmt = 0
    let tot = 0
    const scaledItems: any[] = []

    let pct = 100
    if (paymentScheduleEntry) {
      const match = paymentScheduleEntry.match(/\((\d+(?:\.\d+)?)%\)/)
      if (match) {
        pct = Number(match[1])
      }
    }
    const scaleFactor = pct / 100

    if (inv.items && inv.items.length > 0) {
      const lineItemsSubtotal = inv.items.reduce((sum: number, item: any) => sum + (Number(item.unit_price) * Number(item.quantity || 1)), 0)
      const lineItemsDiscount = inv.items.reduce((sum: number, item: any) => sum + Number(item.discount || 0), 0)

      baseSub = (inv.customSubtotal ?? lineItemsSubtotal) + (inv.adBudgetBillThrough ? inv.adBudget || 0 : 0)
      dAmt = lineItemsDiscount + (discType === 'percentage' ? roundToTwo((lineItemsSubtotal - lineItemsDiscount) * discVal / 100) : discVal)
      const aft = Math.max(0, baseSub - dAmt)
      const gAmt = roundToTwo(aft * gst / 100)
      tot = aft + gAmt

      inv.items.forEach((item: any) => {
        const qty = Number(item.quantity) || 1
        const scaledUnitPrice = roundToTwo(Number(item.unit_price) * scaleFactor)
        scaledItems.push({
          serviceName: paymentScheduleEntry ? `${item.service_name} - ${paymentScheduleEntry}` : item.service_name,
          finalPrice: scaledUnitPrice,
          discount:roundToTwo(Number(item.discount || 0)*scaleFactor),
          price: scaledUnitPrice,
          quantity: qty,
          category: 'Service',
          pricing_model: 'fixed',
          deliverables: item.description ? item.description.split('\n').filter((d: string) => d.trim().length > 0) : [],
          tax: roundToTwo(Number(item.tax || 0) * scaleFactor)
        })
      })
    } else {
      const adBudgetFee = inv.adBudgetOverride
        ? (inv.adBudgetFixed || 0)
        : roundToTwo((inv.adBudget || 0) * ((inv.adBudgetPct || 15) / 100))

      const totalMinPrice = svcs.reduce((sum, s) => {
        const base = s.priceMin !== undefined ? s.priceMin : s.price
        if (s.catId === '3') return sum + base + adBudgetFee
        return sum + base
      }, 0)
      const totalMaxPrice = svcs.reduce((sum, s) => {
        const base = s.priceMax !== undefined ? s.priceMax : s.price
        if (s.catId === '3') return sum + base + adBudgetFee
        return sum + base
      }, 0)
      const hasRange = totalMaxPrice > totalMinPrice

      const adjustedSvcs = svcs.map(s => {
        let adjPrice = s.price
        if (hasRange && inv.customSubtotal !== undefined && inv.customSubtotal !== null) {
          const minP = s.priceMin !== undefined ? s.priceMin : s.price
          const maxP = s.priceMax !== undefined ? s.priceMax : s.price
          const range = maxP - minP
          if (totalMaxPrice > totalMinPrice) {
            const ratio = (inv.customSubtotal - totalMinPrice) / (totalMaxPrice - totalMinPrice)
            adjPrice = roundToTwo(minP + ratio * range)
          }
        }
        return { ...s, price: adjPrice }
      })

      const computedSub = inv.customSubtotal !== undefined && inv.customSubtotal !== null
        ? inv.customSubtotal
        : adjustedSvcs.reduce((sum, s) => {
            if (s.catId === '3') {
              return sum + s.price + adBudgetFee
            }
            return sum + s.price
          }, 0)

      baseSub = computedSub + (inv.adBudgetBillThrough ? (inv.adBudget || 0) : 0)
      dAmt = discType === 'percentage' ? roundToTwo(baseSub * discVal / 100) : discVal
      const aft = Math.max(0, baseSub - dAmt)
      const gAmt = roundToTwo(aft * gst / 100)
      tot = aft + gAmt

      adjustedSvcs.forEach(s => {
        if (s.catId === '3') {
          const scaledSetup = roundToTwo(s.price * scaleFactor)
          scaledItems.push({
            serviceName: paymentScheduleEntry ? `${s.name} - Setup Cost - ${paymentScheduleEntry}` : `${s.name} - Setup Cost`,
            finalPrice: scaledSetup,
            price: scaledSetup,
            quantity: 1,
            category: s.category,
            pricing_model: 'fixed',
            deliverables: [`Campaign structure setup and onboarding for ${s.name}`],
            tax: roundToTwo(scaledSetup * gst / 100)
          })
          const scaledFee = roundToTwo(adBudgetFee * scaleFactor)
          scaledItems.push({
            serviceName: paymentScheduleEntry ? `${s.name} - Monthly Service Fee - ${paymentScheduleEntry}` : `${s.name} - Monthly Service Fee`,
            finalPrice: scaledFee,
            price: scaledFee,
            quantity: 1,
            category: s.category,
            pricing_model: 'monthly',
            deliverables: s.deliverables,
            tax: roundToTwo(scaledFee * gst / 100)
          })
        } else {
          const scaledPrice = roundToTwo(s.price * scaleFactor)
          let customName = s.name
          if (paymentScheduleEntry) {
            customName = `${s.name} - ${paymentScheduleEntry}`
          }
          scaledItems.push({
            serviceName: customName,
            finalPrice: scaledPrice,
            price: scaledPrice,
            quantity: 1,
            category: s.category,
            pricing_model: s.model,
            deliverables: s.deliverables,
            tax: roundToTwo(scaledPrice * gst / 100)
          })
        }
      })

      if (inv.adBudgetBillThrough && inv.adBudget && inv.adBudget > 0) {
        const scaledBudget = roundToTwo(inv.adBudget * scaleFactor)
        scaledItems.push({
          serviceName: paymentScheduleEntry ? `Ad Budget (Paid Ads Spend) - ${paymentScheduleEntry}` : "Ad Budget (Paid Ads Spend)",
          finalPrice: scaledBudget,
          price: scaledBudget,
          quantity: 1,
          category: "Ad Spend",
          pricing_model: "monthly",
          deliverables: ["Advertising spend budget on Google/Meta networks"]
        })
      }
    }

    if (inv.items?.length && inv.adBudgetBillThrough && inv.adBudget) {
      scaledItems.push({serviceName:'Advertising budget',quantity:1,finalPrice:roundToTwo(inv.adBudget*scaleFactor)})
    }
    const scaledSub = roundToTwo(baseSub * scaleFactor)
    const scaledDAmt = roundToTwo(dAmt * scaleFactor)
    const scaledAft = Math.max(0, scaledSub - scaledDAmt)
    const scaledGAmt = roundToTwo(scaledAft * gst / 100)
    const scaledTot = scaledAft + scaledGAmt

    const today = inv.created
      ? new Date(`${inv.created.slice(0, 10)}T00:00:00`).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })
      : new Date().toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })
    const dueFormatted = dueDate
      ? new Date(dueDate).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })
      : offsetInvoiceDateFormatted(10)

    return {
      docType: 'Invoice',
      docNumber: docId,
      date: inv.created || new Date().toISOString().slice(0, 10),
      validUntil: dueDate || offsetInvoiceDateIso(10),
      status: inv.status,
      templateId: inv.template_id || templateId,
      clientName: inv.contact || inv.client,
      projectTitle: `Invoice - ${docId}`,
      companyName: inv.client,
      clientInfo: { business: inv.businessType, mobile: inv.phone, gst: inv.gst, email: inv.email, address: inv.clientAddress },
      templateFields: {
        issueDate: inv.created || '', dueDate: dueDate || inv.due || '', invoiceRef: docId,
        notes: inv.notes || '', invoiceNotes: inv.notes || '', invoicePaymentInstructions: inv.invoicePaymentInstructions || '',
        invoiceAdditionalText: inv.invoiceAdditionalText || '', paymentScheduleEntry: paymentScheduleEntry || '', sourceQuotationRef: quotationFromHistory(inv.history)?.ref || '',
        paymentStatus: inv.status || '', paidAt: inv.paid_at || '', isPublished: inv.published===true,
      },
      content: [
        `## Invoice Details`,
        `**Invoice Date:** ${today}  |  **Due Date:** ${dueFormatted}`,
        `**Invoice Ref:** ${docId}`,
        `${inv.gst ? `**Client GST:** ${inv.gst}` : ''}`,
        '',
        '## Services',
        ...scaledItems.flatMap((s: any, i: number) => [
          `### ${i + 1}. ${s.serviceName}`,
          `Category: ${s.category}  |  ${s.pricing_model === 'monthly' ? 'Monthly Recurring' : 'One-Time'}`,
          ...(s.deliverables?.map((d: any) => `- ${d}`) || []),
          '',
        ]),
        '## Payment Details',
        '__BANK_DETAILS__',
        ...(inv.invoicePaymentInstructions ? ['', inv.invoicePaymentInstructions] : (companyDocs?.invoicePaymentInstructions ? ['', companyDocs.invoicePaymentInstructions] : [])),
        ...(inv.invoiceAdditionalText ? ['', '## Additional Details', inv.invoiceAdditionalText] : (companyDocs?.invoiceAdditionalText ? ['', '## Additional Details', companyDocs.invoiceAdditionalText] : [])),
        ...(inv.notes ? ['', '## Notes', inv.notes] : []),
      ].join('\n'),
      items: scaledItems,
      subtotal: scaledSub,
      discountTotal: scaledDAmt,
      grandTotal: inv.amount ?? scaledTot,
      fullProjectTotal: tot,
      fullSubtotal: baseSub,
      paymentScheduleId,
      paymentScheduleObj: paymentScheduleId ? paymentSchedules.find(p => p.id === paymentScheduleId) : null,
      adBudget: inv.adBudget,
      adBudgetPct: inv.adBudgetPct,
      adBudgetFixed: inv.adBudgetFixed,
      adBudgetOverride: inv.adBudgetOverride,
      adBudgetBillThrough: inv.adBudgetBillThrough,
      paidAt: formatPaymentTimestamp(inv.paid_at || inv.payment_date),
      docsSettings: {
        gstRate: String(gst),
        invoicePaymentInstructions:inv.invoicePaymentInstructions,
        invoiceAdditionalText:inv.invoiceAdditionalText,
        invoiceTerms: inv.invoiceTerms !== undefined && inv.invoiceTerms !== null ? inv.invoiceTerms : (companyDocs?.invoiceTerms || ''),
        invoiceFooter: inv.invoiceFooter !== undefined && inv.invoiceFooter !== null ? inv.invoiceFooter : (companyDocs?.invoiceFooter || ''),
        customTerms: inv.customTerms || getInvoiceTerms(inv, companyDocs),
      },
    }
  }

  function buildInvoiceDraftPreview(id = templateId) {
    const draft: Invoice = {
      ...form, id:'draft-preview',docId:'DRAFT-INV',created:form.issueDate,status:'draft',
      serviceIds:form.selectedIds,amount:invoiceAmount,template_id:id,
      history:form.quotationSource?[{date:'',action:'',sourceQuotation:form.quotationSource}]:[],
    }
    const entry = selectedMilestone ? `${selectedMilestone.label} (${selectedMilestone.pct}%)` : ''
    return buildInvoicePdfPayload(draft,draft.serviceIds,draft.discountType,draft.discountValue,draft.gstPct,draft.docId,form.paymentScheduleId,entry,form.due)
  }

  async function buildAndDownloadPdf(
    inv: Invoice,
    svcIds: string[],
    discType: 'percentage'|'fixed',
    discVal: number,
    gst: number,
    docId: string,
    paymentScheduleId?: string,
    paymentScheduleEntry?: string,
    dueDate?: string,
    isPreview: boolean = false,
    forceClientSide: boolean = false
  ) {
    const payload = buildInvoicePdfPayload(inv, svcIds, discType, discVal, gst, docId, paymentScheduleId, paymentScheduleEntry, dueDate)
    if (forceClientSide) {
      const customResult = await renderUploadedTemplate('Invoice', payload, !isPreview)
      if (customResult) return customResult
    }
    if (!forceClientSide) {
      const cacheBuster = buildInvoiceCacheBuster(inv.status, inv.signed_at)
      const res = await fetchStaffPdf(`/api/document-pdf?id=${inv.id}&type=Invoice&v=${cacheBuster}`, { cache: 'no-store' })
      if (!res.ok) { const e = await res.json().catch(() => ({})); throw new Error(e.error || 'PDF failed') }
      const blob = await res.blob()
      const url = URL.createObjectURL(blob)
      if (isPreview) return url
      const a = document.createElement('a'); a.href = url
      a.download = `Invoice_${docId}_${inv.client.replace(/\s+/g, '_')}.pdf`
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
    a.download = `Invoice_${docId}_${inv.client.replace(/\s+/g, '_')}.pdf`
    document.body.appendChild(a); a.click(); document.body.removeChild(a)
    setTimeout(() => URL.revokeObjectURL(url), 1000)
    return url
  }

  useAdminDocumentPreview(invoices, previewSourceState, handlePreview)

  async function handlePreview(inv: Invoice) {
    try {
      await openPreview(inv, () => buildAndDownloadPdf(inv, inv.serviceIds, inv.discountType, inv.discountValue, inv.gstPct, inv.docId, inv.paymentScheduleId, inv.paymentScheduleEntry, inv.due, true))
    } catch (e: any) {
      toast({ title: 'Preview failed', description: e.message, variant: 'destructive' })
    }
  }

  async function handleDownload(inv: Invoice) {
    setDownloadingId(inv.id)
    try {
      const result = await buildAndDownloadPdf(inv, inv.serviceIds, inv.discountType, inv.discountValue, inv.gstPct, inv.docId, inv.paymentScheduleId, inv.paymentScheduleEntry, inv.due)
      toast({ title: result === 'print' ? 'Print dialog opened' : `✅ ${inv.docId} downloaded`, description: result === 'print' ? 'Choose “Save as PDF” in the print dialog to keep this uploaded design.' : undefined })
    } catch (e: any) { toast({ title: 'Download failed', description: e.message, variant: 'destructive' }) }
    finally { setDownloadingId(null) }
  }

  async function handleGenerate() {
    if (!form.client) { toast({ title: 'Company name required', variant: 'destructive' }); return }
    if (!form.items?.length && form.selectedIds.length === 0) { toast({ title: 'Add at least one billable line', variant: 'destructive' }); return }
    if (form.quotationSource && !quoteMatchesInvoice(form.quotationSource, form)) {
      toast({ title: 'Client or project no longer matches the linked quote', description: 'Restore the original details or remove the quotation link to save a standalone draft.', variant: 'destructive' }); return
    }
    setGenerating(true)
    try {
      const docId = generateDocId(String(companyDocs?.invoicePrefix || 'NG-INV').trim().replace(/-+$/, ''))
      const targetId = nextInvoiceId()
      const targetCreated = form.issueDate || new Date().toISOString().slice(0,10)
      const targetDue = form.due || offsetInvoiceDateIso(10)
      const targetHistory: QuotationHistory[] = [{ date: new Date().toISOString(), action: form.quotationSource ? `Draft prepared from ${form.quotationSource.ref}` : 'Document generated', canDownload: true, ...(form.quotationSource ? {sourceQuotation:form.quotationSource} : {}) }]

      const selectedSchedule = form.paymentScheduleId ? paymentSchedules.find(p => p.id === form.paymentScheduleId) : null
      const selectedMilestoneIndex = form.paymentSchedulePointIndex !== 'none' ? Number(form.paymentSchedulePointIndex) : -1
      const selectedMilestone = (selectedSchedule && selectedMilestoneIndex >= 0) ? selectedSchedule.points[selectedMilestoneIndex] : null
      const finalAmount = invoiceAmount
      const milestoneText = selectedMilestone ? `${selectedMilestone.label} (${selectedMilestone.pct}%)` : ''
      if (form.quotationSource && milestoneText && invoices.some(item => quotationFromHistory(item.history)?.id === form.quotationSource?.id && item.paymentScheduleEntry === milestoneText && !['void','cancelled','archived'].includes(item.status.toLowerCase()))) {
        toast({ title:'Invoice already exists for this quotation milestone', description:'Open the existing invoice rather than creating another.',variant:'destructive' })
        return
      }

      const newInv: Invoice = { 
        id: targetId, 
        docId, 
        client: form.client, 
        contact: form.contact, 
        email: form.email, 
        phone: form.phone, 
        clientAddress: form.clientAddress,
        businessType: form.businessType, 
        gst: form.gst, 
        projectId: form.projectId,
        serviceIds: form.selectedIds, 
        discountType: form.discountType, 
        discountValue: form.discountValue, 
        gstPct: form.gstPct, 
        notes: form.notes, 
        amount: finalAmount, 
        status: 'draft', 
        template_id: templateId,
        created: targetCreated, 
        due: targetDue, 
        history: targetHistory,
        paymentScheduleId: form.paymentScheduleId,
        paymentScheduleEntry: milestoneText,
        invoiceTerms: form.invoiceTerms,
        invoicePaymentInstructions: form.invoicePaymentInstructions,
        invoiceFooter: form.invoiceFooter,
        invoiceAdditionalText: form.invoiceAdditionalText,
        customTerms: form.customTerms,
        adBudget: form.adBudget,
        adBudgetPct: form.adBudgetPct,
        adBudgetFixed: form.adBudgetFixed,
        adBudgetOverride: form.adBudgetOverride,
        adBudgetBillThrough: form.adBudgetBillThrough,
        customSubtotal: form.customSubtotal,
        items: form.items || [],
      }

      if (isSupabaseConfigured()) {
        const { error } = await supabase.from('invoices').insert([{
          id: targetId,
          doc_id: docId,
          client: form.client,
          contact: form.contact,
          email: form.email,
          phone: form.phone,
          client_address: form.clientAddress,
          business_type: form.businessType,
          gst: form.gst,
          project_id: form.projectId || null,
          service_ids: form.selectedIds,
          discount_type: form.discountType,
          discount_value: form.discountValue,
          gst_pct: form.gstPct,
          notes: form.notes,
          amount: finalAmount,
          status: 'draft',
          created: targetCreated,
          due: targetDue,
          history: targetHistory,
          payment_schedule_id: form.paymentScheduleId,
          payment_schedule_entry: milestoneText,
          invoice_terms: form.invoiceTerms,
          invoice_payment_instructions: form.invoicePaymentInstructions,
          invoice_footer: form.invoiceFooter,
          invoice_additional_text: form.invoiceAdditionalText,
          custom_terms: form.customTerms,
          ad_budget: form.adBudget,
          ad_budget_pct: form.adBudgetPct,
          ad_budget_fixed: form.adBudgetFixed,
          ad_budget_override: form.adBudgetOverride,
          ad_budget_bill_through: form.adBudgetBillThrough,
          custom_subtotal: form.customSubtotal,
          template_id: templateId,
        }])
        if (error) {
          toast({ title: 'Error saving to database', description: error.message, variant: 'destructive' })
          setGenerating(false)
          return
        }

        if (form.items && form.items.length > 0) {
          const { error: itemsErr } = await supabase.from('invoice_items').insert(
            form.items.map((item, idx) => ({
              invoice_id: targetId,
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
          if (itemsErr) {
            const cleanup = await supabase.from('invoices').delete().eq('id',targetId).eq('status','draft').select('id').maybeSingle()
            const cleanupError = cleanup.error || !cleanup.data
            toast({title:cleanupError?'Invoice draft needs review':'Draft not saved',description:cleanupError?`${docId} may be missing items. Review it before sharing.`:itemsErr.message,variant:'destructive'})
            return
          }
        }
      }

      const updatedInvoices = [newInv, ...invoices]
      setInvoices(updatedInvoices)
      setCachedData('invoices', { invoices: updatedInvoices, servicesData, paymentSchedules, companyDocs })
      invalidateCache('dashboard')
      setShowCreate(false); setForm(blankForm(companyDocs))
      toast({ title: 'Invoice draft saved', description: docId })
      void handlePreview(newInv)
    } catch (e: any) { toast({ title: 'PDF Error', description: e.message, variant: 'destructive' }) }
    finally { setGenerating(false) }
  }


  async function handleSaveEdit() {
    if (!editInvoice) return
    const originalQuote = quotationFromHistory(editInvoice.history)
    if (originalQuote && !quoteMatchesInvoice(originalQuote, form)) {
      toast({title:'This draft is linked to a different client or project',description:'Keep the original client and project or create a new standalone draft.',variant:'destructive'})
      return
    }
    setGenerating(true)
    const targetHistory = [...editInvoice.history, { date: new Date().toISOString().split('T')[0], action: 'Document updated', canDownload: true }]

    const selectedSchedule = form.paymentScheduleId ? paymentSchedules.find(p => p.id === form.paymentScheduleId) : null
    const selectedMilestoneIndex = form.paymentSchedulePointIndex !== 'none' ? Number(form.paymentSchedulePointIndex) : -1
    const selectedMilestone = (selectedSchedule && selectedMilestoneIndex >= 0) ? selectedSchedule.points[selectedMilestoneIndex] : null
    const finalAmount = invoiceAmount
    const milestoneText = selectedMilestone ? `${selectedMilestone.label} (${selectedMilestone.pct}%)` : ''
    const targetDue = form.due || offsetInvoiceDateIso(10)

    const updated: Invoice = { 
      ...editInvoice,
      template_id:templateId,
      created: form.issueDate,
      client: form.client, 
      contact: form.contact, 
      email: form.email, 
      phone: form.phone, 
      clientAddress: form.clientAddress,
      businessType: form.businessType, 
      gst: form.gst, 
      projectId: form.projectId,
      serviceIds: form.selectedIds, 
      discountType: form.discountType, 
      discountValue: form.discountValue, 
      gstPct: form.gstPct,
      notes: form.notes,
      amount: finalAmount,
      history: targetHistory,
      paymentScheduleId: form.paymentScheduleId,
      paymentScheduleEntry: milestoneText,
      due: targetDue,
      invoiceTerms: form.invoiceTerms,
      invoicePaymentInstructions: form.invoicePaymentInstructions,
      invoiceFooter: form.invoiceFooter,
      invoiceAdditionalText: form.invoiceAdditionalText,
      customTerms: form.customTerms,
      adBudget: form.adBudget,
      adBudgetPct: form.adBudgetPct,
      adBudgetFixed: form.adBudgetFixed,
      adBudgetOverride: form.adBudgetOverride,
      adBudgetBillThrough: form.adBudgetBillThrough,
      customSubtotal: form.customSubtotal,
      items: form.items || [],
    }

    if (isSupabaseConfigured()) {
      try {
        const { error } = await supabase.from('invoices').update({
            client: form.client,
            contact: form.contact,
            email: form.email,
            phone: form.phone,
            client_address: form.clientAddress,
            business_type: form.businessType,
            gst: form.gst,
            project_id: form.projectId || null,
            service_ids: form.selectedIds,
            discount_type: form.discountType,
            discount_value: form.discountValue,
            gst_pct: form.gstPct,
            notes: form.notes,
            amount: finalAmount,
            created: form.issueDate,
            history: targetHistory,
            payment_schedule_id: form.paymentScheduleId,
            payment_schedule_entry: milestoneText,
            due: targetDue,
            invoice_terms: form.invoiceTerms,
            invoice_payment_instructions: form.invoicePaymentInstructions,
            invoice_footer: form.invoiceFooter,
            invoice_additional_text: form.invoiceAdditionalText,
            custom_terms: form.customTerms,
            ad_budget: form.adBudget,
            ad_budget_pct: form.adBudgetPct,
            ad_budget_fixed: form.adBudgetFixed,
            ad_budget_override: form.adBudgetOverride,
            ad_budget_bill_through: form.adBudgetBillThrough,
            custom_subtotal: form.customSubtotal,
            template_id: templateId,
          }).eq('id', editInvoice.id)
        if (error) throw error
        const {error: deleteError} = await supabase.from('invoice_items').delete().eq('invoice_id', editInvoice.id)
        if (deleteError) throw deleteError

        if (form.items && form.items.length > 0) {
          const {error: itemsErr} = await supabase.from('invoice_items').insert(
            form.items.map((item, idx) => ({
              invoice_id: editInvoice.id,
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
        setGenerating(false)
        return
      }
    }

    const updatedInvoices = invoices.map(i => i.id === editInvoice.id ? updated : i)
    setInvoices(updatedInvoices)
    setCachedData('invoices', { invoices: updatedInvoices, servicesData, paymentSchedules, companyDocs })
    invalidateCache('dashboard')
    setEditInvoice(null); setForm(blankForm(companyDocs))
    toast({ title: '✅ Invoice updated' })
    setGenerating(false)
  }


  async function handleDelete() {
    if (!deleteId) return
    if (isSupabaseConfigured()) {
      try {
        const { error } = await supabase.from('invoices').delete().eq('id', deleteId)
        if (error) {
          toast({ title: 'Error deleting invoice', description: error.message, variant: 'destructive' })
          return
        }
      } catch (err: any) {
        toast({ title: 'Database Error', description: err.message, variant: 'destructive' })
        return
      }
    }
    const updatedInvoices = invoices.filter(i => i.id !== deleteId)
    setInvoices(updatedInvoices)
    setCachedData('invoices', { invoices: updatedInvoices, servicesData })
    invalidateCache('dashboard')
    setDeleteId(null)
    toast({ title: 'Invoice deleted' })
  }


  async function updateStatus(id: string, status: string) {
    const targetInv = invoices.find(i => i.id === id)
    if (!targetInv) return
    const nowISO = new Date().toISOString()
    const nowDate = nowISO.split('T')[0]
    const paidAt = status === 'paid' ? nowISO : null
    const historyAction = status === 'paid'
      ? `Payment received — Invoice marked Paid on ${formatPaymentTimestamp(nowISO)}`
      : `Status changed to ${STATUS_LABELS[status]}`
    const targetHistory = [
      ...targetInv.history,
      { date: nowDate, action: historyAction, canDownload: true }
    ]

    const prevInvoices = invoices
    const updatedInvoices = invoices.map(i => i.id === id
      ? { ...i, status, history: targetHistory, paid_at: paidAt }
      : i
    )
    setInvoices(updatedInvoices)
    setCachedData('invoices', { invoices: updatedInvoices, servicesData, paymentSchedules, companyDocs })
    invalidateCache('dashboard')

    if (isSupabaseConfigured()) {
      try {
        const updatePayload: any = { status, history: targetHistory, paid_at: paidAt }
        const { error, data } = await supabase.from('invoices').update(updatePayload).eq('id', id).select('id').maybeSingle()
        if (error || !data) {
          setInvoices(prevInvoices)
          setCachedData('invoices', { invoices: prevInvoices, servicesData, paymentSchedules, companyDocs })
          toast({ title: 'Error updating status', description: error?.message || 'No change was saved.', variant: 'destructive' })
          return
        }
      } catch (err: any) {
        setInvoices(prevInvoices)
        setCachedData('invoices', { invoices: prevInvoices, servicesData, paymentSchedules, companyDocs })
        toast({ title: 'Database Error', description: err.message, variant: 'destructive' })
        return
      }
    }
    if (status === 'paid') toast({ title: '✅ Invoice Marked Paid', description: 'The PAID stamp will appear on the PDF.' })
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
        updates = await publishDocumentEdition('Invoice', id)
      } else {
        requireSavedRow(await supabase
          .from('invoices')
          .update(updates)
          .eq('id', id).select('id').maybeSingle())
      }
    }

    const updatedInvoices = invoices.map(i => i.id === id ? { ...i, ...updates } : i)
    setInvoices(updatedInvoices)
    setCachedData('invoices', { invoices: updatedInvoices, servicesData, paymentSchedules, companyDocs })
    invalidateCache('dashboard')

    // 🔔 Push notification to client when invoice is published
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
              title: '💳 New Invoice Shared',
              body: `Invoice ${publishDoc.docId || ''} has been shared in your portal. Tap to view and pay.`,
              url: '/client/dashboard',
              type: 'payment',
              tag: `invoice-${id}`,
            }
          })
        }).catch(console.warn)
      }
    }
  }




  const totals = { total: invoices.reduce((a, i) => a + i.amount, 0), paid: invoices.filter(i => i.status === 'paid').reduce((a, i) => a + i.amount, 0), pending: invoices.filter(i => i.status !== 'paid').reduce((a, i) => a + i.amount, 0), overdue: invoices.filter(i => i.status === 'overdue').reduce((a, i) => a + i.amount, 0) }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Invoices"
        description="Create and manage tax invoices for clients."
        breadcrumbs={[
          { label: 'Dashboard', href: '/dashboard' },
          { label: 'Documents', href: '/documents' },
          { label: 'Invoices' }
        ]}
        primaryAction={{
          label: 'New Invoice',
          onClick: () => { setForm(blankForm(companyDocs)); setTemplateId(draftTemplate('Invoice', companyDocs?.defaultTemplateIds?.Invoice || companyDocs?.defaultTemplateId)); setShowCreate(true); setShowPreviewPanel(true) },
          icon: Plus,
          variant: 'gold'
        }}
      />

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2 sm:gap-4">
        {[{ l: 'Total Billed', v: formatCurrency(totals.total) }, { l: 'Paid', v: formatCurrency(totals.paid), c: 'text-emerald-400' }, { l: 'Pending', v: formatCurrency(totals.pending) }, { l: 'Overdue', v: formatCurrency(totals.overdue), c: 'text-red-400' }].map(s => (
          <Card key={s.l}><CardContent className="p-4"><p className="text-xs text-muted-foreground">{s.l}</p><p className={`text-lg font-bold mt-1 ${s.c || ''}`}>{s.v}</p></CardContent></Card>
        ))}
      </div>

      <DataTable
        compact={row => ({ title: row.docId, subtitle: row.client, value: row.amount > 0 ? formatCurrency(row.amount) : '–', status: documentStatusLabel(row.displayStatus) })}
        tabletColumns={['docId', 'client', 'amount', 'displayStatus', 'actions']}
        data={invoices.map(row => ({ ...row, displayStatus: documentStatus('Invoice', row) }))}
        columns={columns}
        searchPlaceholder="Search invoices by client or ID..."
        searchKeys={['client', 'docId']}
        exportFileName="invoices"
        initialSearch={searchParams.get('search') || searchParams.get('client') || ''}
        savedFiltersKey="invoices"
        enableBulkSelect={true}
        bulkActions={[
          { label: 'Delete Selected', action: 'delete', variant: 'destructive', icon: Trash2 },

          { label: 'Mark Overdue', action: 'status_overdue', icon: Receipt }
        ]}
        onBulkAction={handleBulkAction}
        filterDefs={[
          {
            key: 'displayStatus',
            label: 'Status',
            options: Array.from(new Set(invoices.map(row => documentStatus('Invoice', row)))).sort().map(s => ({ label: documentStatusLabel(s), value: s }))
          }
        ]}
        emptyTitle="No invoices found"
        emptyDescription="Create your first invoice or adjust your filters."
        emptyIcon={Receipt}
        emptyAction={{ label: 'New Invoice', onClick: () => { setForm(blankForm(companyDocs)); setTemplateId(draftTemplate('Invoice', companyDocs?.defaultTemplateIds?.Invoice || companyDocs?.defaultTemplateId)); setShowCreate(true); setShowPreviewPanel(true) }, icon: Plus }}
      />

      <Drawer
        isOpen={showCreate}
        onClose={() => { setShowCreate(false); setServiceSearch(''); setForm(blankForm(companyDocs)); setShowPreviewPanel(false) }}
        title="Create New Invoice"
        description="Choose a template, configure billing details, items, discounts, GST, and payment schedule."
        widthClass="max-w-7xl"
        footer={
          <>
            <Button variant="outline" size="sm" onClick={() => setShowPreviewPanel(v => !v)} className="gap-1.5 sm:mr-auto">
              <Eye className="h-3.5 w-3.5" />
              {showPreviewPanel ? 'Hide Preview' : 'Show Preview'}
            </Button>
            <Button variant="outline" size="sm" onClick={() => { setShowCreate(false); setForm(blankForm(companyDocs)) }}>Cancel</Button>
            <Button variant="gold" size="sm" onClick={handleGenerate} disabled={generating || (!form.items?.length && form.selectedIds.length === 0)}>
              {generating ? <><Loader2 className="h-3.5 w-3.5 animate-spin mr-1.5" />Generating...</> : `Save invoice draft${invoiceAmount > 0 ? ` (${formatCurrency(invoiceAmount)})` : ''}`}
            </Button>
          </>
        }
      >
        <div className={showPreviewPanel ? 'grid grid-cols-1 items-start gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(360px,36%)]' : ''}>
          {/* Left: Form */}
          <div className="min-w-0 overflow-auto">
            {form.quotationSource && (
              <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-muted/30 p-3 text-sm">
                <span>From quotation <a className="font-semibold underline" href={`/documents/quotations?previewDocument=${encodeURIComponent(form.quotationSource.id)}`}>{form.quotationSource.ref}</a>. Review the amounts and choose the milestone to bill.</span>
                <Button type="button" variant="ghost" size="sm" onClick={() => setForm(previous => ({...previous,quotationSource:undefined}))}>Remove link</Button>
              </div>
            )}
            {/* Template Selector */}
            <div className="mb-5 pb-5 border-b border-border">
              <p className="text-xs font-bold uppercase tracking-wider text-gold mb-3">Document Template</p>
              <TemplateSelector
                category="Invoice"
                value={templateId}
                onChange={setTemplateId}
                onPreview={async (id) => {
                  const previewPayload=buildInvoiceDraftPreview(id)
                  try {
                    await openPreview({ ...form, docId: 'PREVIEW-INV', id: 'preview' } as any, async () => {
                      const customUrl = await renderUploadedTemplate('Invoice', previewPayload, false)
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
          <div className="space-y-6 py-2">
            <div>
              <p className="text-xs font-semibold text-gold mb-3 uppercase tracking-wide">Client Information</p>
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
                      email: client.email || '',
                      phone: client.phone || '',
                      clientAddress: client.address || '',
                      businessType: client.type || form.businessType,
                      gst: client.gst || form.gst
                    })}
                  />
                </div>
                <div className="space-y-1"><Label>Contact Person</Label><Input placeholder="Representative" value={form.contact} onChange={e => setForm({ ...form, contact: e.target.value })} /></div>
                <div className="space-y-1"><Label>Email</Label><Input type="email" value={form.email} onChange={e => setForm({ ...form, email: e.target.value })} /></div>
                <div className="space-y-1"><Label>Phone</Label><Input value={form.phone} onChange={e => setForm({ ...form, phone: e.target.value })} /></div>
                <div className="space-y-1">
                  <Label>Business Type</Label>
                  <Input 
                    value={form.businessType || ''} 
                    readOnly 
                    className="bg-muted/50 cursor-not-allowed opacity-80" 
                    placeholder="Auto-populated from CRM"
                  />
                </div>
                <div className="space-y-1"><Label>GST Number</Label><Input placeholder="Optional" value={form.gst} onChange={e => setForm({ ...form, gst: e.target.value })} /></div>
                <div className="col-span-1 sm:col-span-2 space-y-1"><Label>Client Billing Address</Label><Textarea rows={2} placeholder="Billing or registered address" value={form.clientAddress} onChange={e => setForm({ ...form, clientAddress: e.target.value })} /></div>
                <div className="space-y-1"><Label>Issue Date *</Label><Input type="date" value={form.issueDate} onChange={e => setForm({ ...form, issueDate: e.target.value })} /></div>
                <div className="space-y-1">
                  <Label>Due Date *</Label>
                  <Input type="date" value={form.due} onChange={e => setForm({ ...form, due: e.target.value })} />
                </div>
              </div>
            </div>
            <ProjectAssociationField clientName={form.client} value={form.projectId} onChange={projectId => setForm({ ...form, projectId })} />
            <div>
              <LineItemsTable variant="commercial"
                items={form.items || []}
                onChange={(items) => {
                  setForm({
                    ...form,
                    items, customSubtotal: null,
                    selectedIds: items.map(i => i.service_id).filter(Boolean) as string[]
                  })
                }}
              />
            </div>

            {selSvcs.some(s => s.catId === '3') && (
              <div className="border border-gold/30 rounded-lg p-4 bg-gold/5 space-y-4">
                <p className="text-xs font-semibold text-gold uppercase tracking-wide flex items-center gap-1.5">
                  <Wallet className="inline-block size-4 shrink-0 align-text-bottom" /> Paid Advertising Settings
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <Label>Monthly Ad Budget (₹) *</Label>
                    <Input 
                      type="number" 
                      placeholder="e.g. 100000" 
                      value={form.adBudget || ''} 
                      onChange={e => {
                        const val = Number(e.target.value);
                        setForm({ ...form, adBudget: val });
                      }} 
                    />
                  </div>
                  <div className="space-y-1">
                    <Label>Service Fee Model</Label>
                    <div className="flex gap-1 bg-muted/40 p-1 rounded-md border border-border">
                      {[10, 15, 20].map(pct => (
                        <Button 
                          key={pct} 
                          type="button" 
                          variant="ghost" 
                          size="sm" 
                          onClick={() => setForm({ ...form, adBudgetOverride: false, adBudgetPct: pct })} 
                          className={`flex-1 h-7 text-xs ${(!form.adBudgetOverride && form.adBudgetPct === pct) ? 'bg-background shadow-sm text-gold' : 'text-muted-foreground'}`}
                        >
                          {pct}%
                        </Button>
                      ))}
                      <Button 
                        type="button" 
                        variant="ghost" 
                        size="sm" 
                        onClick={() => setForm({ ...form, adBudgetOverride: true })} 
                        className={`flex-1 h-7 text-xs ${form.adBudgetOverride ? 'bg-background shadow-sm text-gold' : 'text-muted-foreground'}`}
                      >
                        Custom Fee
                      </Button>
                    </div>
                  </div>
                </div>

                {form.adBudgetOverride ? (
                  <div className="space-y-1 max-w-sm">
                    <Label>Custom Service Fee (₹)</Label>
                    <Input 
                      type="number" 
                      placeholder="e.g. 15000" 
                      value={form.adBudgetFixed || ''} 
                      onChange={e => setForm({ ...form, adBudgetFixed: Number(e.target.value) })} 
                    />
                  </div>
                ) : (
                  <div className="text-xs text-muted-foreground">
                    Calculated Service Fee: <span className="font-semibold text-gold">{formatCurrency(Math.round(((form.adBudget || 0) * ((form.adBudgetPct || 15) / 100)) * 100) / 100)}</span> ({form.adBudgetPct}% of {formatCurrency(form.adBudget || 0)})
                  </div>
                )}

                <div className="flex items-center justify-between border-t border-border/50 pt-3">
                  <div>
                    <Label className="text-sm font-medium">Bill Ad Budget through Netgain</Label>
                    <p className="text-xs text-muted-foreground">Include the ad spend itself in the total payable invoice amount.</p>
                  </div>
                  <Switch
                    checked={!!form.adBudgetBillThrough}
                    onCheckedChange={(checked) => setForm({ ...form, adBudgetBillThrough: checked })}
                  />
                </div>
              </div>
            )}
            {(form.items?.length ?? 0) > 0 && (
              <div>
                <p className="text-xs font-semibold text-gold mb-3 uppercase tracking-wide">Pricing</p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-3">
                  <div className="col-span-1 sm:col-span-2 space-y-1">
                    <Label>Discount Type</Label>
                    <div className="flex bg-muted/30 p-1 rounded-md border border-border">
                      <Button type="button" variant="ghost" size="sm" onClick={() => setForm({ ...form, discountType: 'percentage' })} className={`flex-1 h-7 text-xs ${form.discountType === 'percentage' ? 'bg-background shadow-sm text-gold' : 'text-muted-foreground'}`}>Percentage (%)</Button>
                      <Button type="button" variant="ghost" size="sm" onClick={() => setForm({ ...form, discountType: 'fixed' })} className={`flex-1 h-7 text-xs ${form.discountType === 'fixed' ? 'bg-background shadow-sm text-gold' : 'text-muted-foreground'}`}>Fixed (₹)</Button>
                    </div>
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-3">
                  <div className="space-y-1"><Label>{form.discountType === 'percentage' ? 'Discount (%)' : 'Discount Amount'}</Label><Input type="number" min="0" max={form.discountType === 'percentage' ? "100" : undefined} value={form.discountValue || ''} placeholder="0" onChange={e => setForm({ ...form, discountValue: Number(e.target.value) })} /></div>
                  <div className="space-y-1"><Label>GST (%)</Label><Input type="number" min="0" max="28" value={form.gstPct || ''} placeholder="0" onChange={e => setForm({ ...form, gstPct: Number(e.target.value) })} /></div>
                </div>
                <div className="rounded-lg border border-border bg-muted/30 p-4 space-y-2 text-sm">
                  <div className="flex flex-col gap-2">
                    <div className="flex justify-between items-center">
                      <span className="text-muted-foreground">Base Subtotal</span>
                      {hasRange ? (
                        <div className="flex items-center gap-2">
                          <Input 
                            type="number" 
                            className="w-28 h-7 text-right text-xs bg-muted/30 text-gold font-bold border-gold/30" 
                            min={totalMinPrice} 
                            max={totalMaxPrice} 
                            value={form.customSubtotal ?? computedSubStandard} 
                            onChange={e => {
                              const val = Number(e.target.value)
                              handleCustomSubtotalChange(val)
                            }}
                          />
                          <span className="text-xs text-muted-foreground">
                            (Range: {formatCurrency(totalMinPrice)} - {formatCurrency(totalMaxPrice)})
                          </span>
                        </div>
                      ) : (
                        <div className="flex items-center gap-2">
                          <Input 
                            type="number" 
                            className="w-28 h-7 text-right text-xs bg-muted/30 text-gold font-bold border-gold/30" 
                            value={form.customSubtotal ?? computedSubStandard} 
                            onChange={e => {
                              const val = Number(e.target.value)
                              handleCustomSubtotalChange(val)
                            }}
                          />
                        </div>
                      )}
                    </div>
                    {hasRange && (
                      <div className="pt-2">
                        <Slider
                          min={totalMinPrice}
                          max={totalMaxPrice}
                          step={1}
                          value={[form.customSubtotal ?? computedSubStandard]}
                          onValueChange={vals => handleCustomSubtotalChange(vals[0] ?? computedSubStandard)}
                        />
                      </div>
                    )}
                    {form.adBudgetBillThrough && (form.adBudget || 0) > 0 && (
                      <div className="flex justify-between text-muted-foreground">
                        <span>Ad Spend (Bill-through)</span>
                        <span>{formatCurrency(form.adBudget)}</span>
                      </div>
                    )}
                    {form.adBudgetBillThrough && (form.adBudget || 0) > 0 && (
                      <div className="flex justify-between font-semibold border-t border-border/50 pt-1">
                        <span>Subtotal</span>
                        <span>{formatCurrency(subtotal)}</span>
                      </div>
                    )}
                  </div>
                  {discAmt > 0 && <div className="flex justify-between text-emerald-400"><span>Discount</span><span>−{formatCurrency(discAmt)}</span></div>}
                  {form.gstPct > 0 && <div className="flex justify-between text-muted-foreground"><span>GST ({form.gstPct}%)</span><span>+{formatCurrency(gstAmt)}</span></div>}
                  <div className="flex justify-between font-bold text-gold border-t border-border pt-2 text-base">
                    <span>Total Payable</span>
                    <div className="text-right">
                      <span>{formatCurrency(invoiceAmount)}</span>
                      {Number(companyDocs?.taxRateTDS)>0 && <p className="text-[10px] font-normal text-muted-foreground">
                        Estimated TDS if applicable ({companyDocs.taxRateTDS}% of fees before GST) {formatCurrency(roundToTwo(afterDisc*(selectedMilestone?.pct ?? 100)/100*Number(companyDocs.taxRateTDS)/100))}
                      </p>}
                      {selectedMilestone && (
                        <p className="text-[10px] text-muted-foreground font-normal">
                          ({selectedMilestone.label} - {selectedMilestone.pct}% of {formatCurrency(grandTotal)} project total)
                        </p>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            )}
            {paymentSchedules && paymentSchedules.length > 0 && (
              <div>
                <p className="text-xs font-semibold text-gold mb-3 uppercase tracking-wide">Payment Schedule</p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <Label className="text-xs">Schedule Type</Label>
                    <Select value={form.paymentScheduleId} onValueChange={v => setForm({ ...form, paymentScheduleId: v, paymentSchedulePointIndex: 'none' })}>
                      <SelectTrigger><SelectValue placeholder="Select a payment schedule..." /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="none">None (Full Payment)</SelectItem>
                        {paymentSchedules.map(ps => (
                          <SelectItem key={ps.id} value={ps.id}>{ps.name}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  {form.paymentScheduleId && form.paymentScheduleId !== 'none' && paymentSchedules.find(p => p.id === form.paymentScheduleId) && (
                    <div className="space-y-1">
                      <Label className="text-xs">Milestone / Installment *</Label>
                      <Select value={form.paymentSchedulePointIndex} onValueChange={v => setForm({ ...form, paymentSchedulePointIndex: v })}>
                        <SelectTrigger><SelectValue placeholder="Select milestone..." /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="none">Full Amount (100%)</SelectItem>
                          {paymentSchedules.find(p => p.id === form.paymentScheduleId).points.map((pt: any, i: number) => (
                            <SelectItem key={i} value={String(i)}>{pt.label} ({pt.pct}%)</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  )}
                </div>

                {form.paymentScheduleId && form.paymentScheduleId !== 'none' && paymentSchedules.find(p => p.id === form.paymentScheduleId) && (
                  <div className="mt-3 space-y-2 border border-border/50 rounded-lg p-3 bg-muted/10">
                    {paymentSchedules.find(p => p.id === form.paymentScheduleId).points.map((pt: any, i: number) => {
                      const isSelected = form.paymentSchedulePointIndex === String(i)
                      return (
                        <div key={i} className={`flex justify-between text-sm py-0.5 px-1.5 rounded transition-colors ${isSelected ? 'bg-gold/10 text-gold font-medium' : 'text-muted-foreground'}`}>
                          <span>{pt.label} ({pt.pct}%)</span>
                          <span>{formatCurrency(Math.round((grandTotal * (pt.pct / 100)) * 100) / 100)}</span>
                        </div>
                      )
                    })}
                  </div>
                )}
              </div>
            )}
            <div>
              <p className="text-xs font-semibold text-gold mb-3 uppercase tracking-wide">Terms & Conditions Overrides</p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-muted/10 p-3 rounded-lg border border-border/50">
                <div className="col-span-1 sm:col-span-2 space-y-1">
                  <Label>Payment Instructions</Label>
                  <Textarea className="resize-none h-16" placeholder="Account Name, Bank, IFSC, UPI ID..." value={form.invoicePaymentInstructions} onChange={e => setForm({ ...form, invoicePaymentInstructions: e.target.value })} />
                </div>
                <div className="col-span-1 sm:col-span-2 space-y-1">
                  <DocumentDetails category="Invoice" value={form.customTerms} onChange={customTerms => setForm({ ...form, customTerms })} />
                </div>
                <div className="col-span-1 sm:col-span-2 space-y-1">
                  <Label>Footer Text</Label>
                  <Textarea className="resize-none h-16" placeholder="Company contact details, GST, Address..." value={form.invoiceFooter} onChange={e => setForm({ ...form, invoiceFooter: e.target.value })} />
                </div>
                <div className="col-span-1 sm:col-span-2 space-y-1">
                  <Label>Additional Text</Label>
                  <Textarea className="resize-none h-16" placeholder="Any extra information..." value={form.invoiceAdditionalText} onChange={e => setForm({ ...form, invoiceAdditionalText: e.target.value })} />
                </div>
              </div>
            </div>

            <div className="space-y-1"><Label>Notes</Label><Textarea className="resize-none h-16" placeholder="Payment instructions, custom notes..." value={form.notes} onChange={e => setForm({ ...form, notes: e.target.value })} /></div>
          </div>
          </div>
          {/* Right: Live Preview */}
          {showPreviewPanel && (
            <div className="order-first h-[62dvh] min-w-0 lg:sticky lg:top-4 lg:order-last lg:h-[calc(100dvh-13rem)]">
              <LivePreviewPanel brand={previewBrand}
                payload={form.client ? buildInvoiceDraftPreview() as PdfPayload : null}
                visible
              />
            </div>
          )}
        </div>
      </Drawer>

      <Drawer
        isOpen={!!editInvoice}
        onClose={() => { setEditInvoice(null); setServiceSearch(''); setForm(blankForm(companyDocs)) }}
        title={`Edit Invoice - ${editInvoice?.docId}`}
        description="Modify billing details, items, discounts, GST, and payment schedule."
        widthClass="max-w-3xl"
        footer={
          <>
            <Button variant="outline" size="sm" onClick={() => { setEditInvoice(null); setForm(blankForm(companyDocs)) }} disabled={generating}>Cancel</Button>
            <Button variant="gold" size="sm" onClick={handleSaveEdit} disabled={generating} className="gap-2">
              {generating ? <><Loader2 className="h-4 w-4 animate-spin" />Saving...</> : 'Save Changes'}
            </Button>
          </>
        }
      >
        <TemplateSelector category="Invoice" value={templateId} onChange={setTemplateId} />
          <div className="space-y-6 py-2">
            <div>
              <p className="text-xs font-semibold text-gold mb-3 uppercase tracking-wide">Client Information</p>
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
                      email: client.email || '',
                      phone: client.phone || '',
                      clientAddress: client.address || '',
                      businessType: client.type || form.businessType,
                      gst: client.gst || form.gst
                    })}
                  />
                </div>
                <div className="space-y-1"><Label>Contact Person</Label><Input placeholder="Representative" value={form.contact} onChange={e => setForm({ ...form, contact: e.target.value })} /></div>
                <div className="space-y-1"><Label>Email</Label><Input type="email" value={form.email} onChange={e => setForm({ ...form, email: e.target.value })} /></div>
                <div className="space-y-1"><Label>Phone</Label><Input value={form.phone} onChange={e => setForm({ ...form, phone: e.target.value })} /></div>
                <div className="space-y-1">
                  <Label>Business Type</Label>
                  <Input 
                    value={form.businessType || ''} 
                    readOnly 
                    className="bg-muted/50 cursor-not-allowed opacity-80" 
                    placeholder="Auto-populated from CRM"
                  />
                </div>
                <div className="space-y-1"><Label>GST Number</Label><Input placeholder="Optional" value={form.gst} onChange={e => setForm({ ...form, gst: e.target.value })} /></div>
                <div className="col-span-1 sm:col-span-2 space-y-1"><Label>Client Billing Address</Label><Textarea rows={2} placeholder="Billing or registered address" value={form.clientAddress} onChange={e => setForm({ ...form, clientAddress: e.target.value })} /></div>
                <div className="space-y-1"><Label>Issue Date *</Label><Input type="date" value={form.issueDate} onChange={e => setForm({ ...form, issueDate: e.target.value })} /></div>
                <div className="space-y-1">
                  <Label>Due Date *</Label>
                  <Input type="date" value={form.due} onChange={e => setForm({ ...form, due: e.target.value })} />
                </div>
              </div>
            </div>
            <ProjectAssociationField clientName={form.client} value={form.projectId} onChange={projectId => setForm({ ...form, projectId })} />
            <div>
              <LineItemsTable variant="commercial"
                items={form.items || []}
                onChange={(items) => {
                  setForm({
                    ...form,
                    items, customSubtotal: null,
                    selectedIds: items.map(i => i.service_id).filter(Boolean) as string[]
                  })
                }}
              />
            </div>

            {selSvcs.some(s => s.catId === '3') && (
              <div className="border border-gold/30 rounded-lg p-4 bg-gold/5 space-y-4">
                <p className="text-xs font-semibold text-gold uppercase tracking-wide flex items-center gap-1.5">
                  <Wallet className="inline-block size-4 shrink-0 align-text-bottom" /> Paid Advertising Settings
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <Label>Monthly Ad Budget (₹) *</Label>
                    <Input 
                      type="number" 
                      placeholder="e.g. 100000" 
                      value={form.adBudget || ''} 
                      onChange={e => {
                        const val = Number(e.target.value);
                        setForm({ ...form, adBudget: val });
                      }} 
                    />
                  </div>
                  <div className="space-y-1">
                    <Label>Service Fee Model</Label>
                    <div className="flex gap-1 bg-muted/40 p-1 rounded-md border border-border">
                      {[10, 15, 20].map(pct => (
                        <Button 
                          key={pct} 
                          type="button" 
                          variant="ghost" 
                          size="sm" 
                          onClick={() => setForm({ ...form, adBudgetOverride: false, adBudgetPct: pct })} 
                          className={`flex-1 h-7 text-xs ${(!form.adBudgetOverride && form.adBudgetPct === pct) ? 'bg-background shadow-sm text-gold' : 'text-muted-foreground'}`}
                        >
                          {pct}%
                        </Button>
                      ))}
                      <Button 
                        type="button" 
                        variant="ghost" 
                        size="sm" 
                        onClick={() => setForm({ ...form, adBudgetOverride: true })} 
                        className={`flex-1 h-7 text-xs ${form.adBudgetOverride ? 'bg-background shadow-sm text-gold' : 'text-muted-foreground'}`}
                      >
                        Custom Fee
                      </Button>
                    </div>
                  </div>
                </div>

                {form.adBudgetOverride ? (
                  <div className="space-y-1 max-w-sm">
                    <Label>Custom Service Fee (₹)</Label>
                    <Input 
                      type="number" 
                      placeholder="e.g. 15000" 
                      value={form.adBudgetFixed || ''} 
                      onChange={e => setForm({ ...form, adBudgetFixed: Number(e.target.value) })} 
                    />
                  </div>
                ) : (
                  <div className="text-xs text-muted-foreground">
                    Calculated Service Fee: <span className="font-semibold text-gold">{formatCurrency(Math.round(((form.adBudget || 0) * ((form.adBudgetPct || 15) / 100)) * 100) / 100)}</span> ({form.adBudgetPct}% of {formatCurrency(form.adBudget || 0)})
                  </div>
                )}

                <div className="flex items-center justify-between border-t border-border/50 pt-3">
                  <div>
                    <Label className="text-sm font-medium">Bill Ad Budget through Netgain</Label>
                    <p className="text-xs text-muted-foreground">Include the ad spend itself in the total payable invoice amount.</p>
                  </div>
                  <Switch
                    checked={!!form.adBudgetBillThrough}
                    onCheckedChange={(checked) => setForm({ ...form, adBudgetBillThrough: checked })}
                  />
                </div>
              </div>
            )}
            {(form.items?.length ?? 0) > 0 && (
              <div>
                <p className="text-xs font-semibold text-gold mb-3 uppercase tracking-wide">Pricing</p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-3">
                  <div className="col-span-1 sm:col-span-2 space-y-1">
                    <Label>Discount Type</Label>
                    <div className="flex bg-muted/30 p-1 rounded-md border border-border">
                      <Button type="button" variant="ghost" size="sm" onClick={() => setForm({ ...form, discountType: 'percentage' })} className={`flex-1 h-7 text-xs ${form.discountType === 'percentage' ? 'bg-background shadow-sm text-gold' : 'text-muted-foreground'}`}>Percentage (%)</Button>
                      <Button type="button" variant="ghost" size="sm" onClick={() => setForm({ ...form, discountType: 'fixed' })} className={`flex-1 h-7 text-xs ${form.discountType === 'fixed' ? 'bg-background shadow-sm text-gold' : 'text-muted-foreground'}`}>Fixed (₹)</Button>
                    </div>
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-3">
                  <div className="space-y-1"><Label>{form.discountType === 'percentage' ? 'Discount (%)' : 'Discount Amount'}</Label><Input type="number" min="0" max={form.discountType === 'percentage' ? "100" : undefined} value={form.discountValue || ''} placeholder="0" onChange={e => setForm({ ...form, discountValue: Number(e.target.value) })} /></div>
                  <div className="space-y-1"><Label>GST (%)</Label><Input type="number" min="0" max="28" value={form.gstPct || ''} placeholder="0" onChange={e => setForm({ ...form, gstPct: Number(e.target.value) })} /></div>
                </div>
                <div className="rounded-lg border border-border bg-muted/30 p-4 space-y-2 text-sm">
                  <div className="flex flex-col gap-2">
                    <div className="flex justify-between items-center">
                      <span className="text-muted-foreground">Base Subtotal</span>
                      {hasRange ? (
                        <div className="flex items-center gap-2">
                          <Input 
                            type="number" 
                            className="w-28 h-7 text-right text-xs bg-muted/30 text-gold font-bold border-gold/30" 
                            min={totalMinPrice} 
                            max={totalMaxPrice} 
                            value={form.customSubtotal ?? computedSubStandard} 
                            onChange={e => {
                              const val = Number(e.target.value)
                              handleCustomSubtotalChange(val)
                            }}
                          />
                          <span className="text-xs text-muted-foreground">
                            (Range: {formatCurrency(totalMinPrice)} - {formatCurrency(totalMaxPrice)})
                          </span>
                        </div>
                      ) : (
                        <div className="flex items-center gap-2">
                          <Input 
                            type="number" 
                            className="w-28 h-7 text-right text-xs bg-muted/30 text-gold font-bold border-gold/30" 
                            value={form.customSubtotal ?? computedSubStandard} 
                            onChange={e => {
                              const val = Number(e.target.value)
                              handleCustomSubtotalChange(val)
                            }}
                          />
                        </div>
                      )}
                    </div>
                    {hasRange && (
                      <div className="pt-2">
                        <Slider
                          min={totalMinPrice}
                          max={totalMaxPrice}
                          step={1}
                          value={[form.customSubtotal ?? computedSubStandard]}
                          onValueChange={vals => handleCustomSubtotalChange(vals[0] ?? computedSubStandard)}
                        />
                      </div>
                    )}
                    {form.adBudgetBillThrough && (form.adBudget || 0) > 0 && (
                      <div className="flex justify-between text-muted-foreground">
                        <span>Ad Spend (Bill-through)</span>
                        <span>{formatCurrency(form.adBudget)}</span>
                      </div>
                    )}
                    {form.adBudgetBillThrough && (form.adBudget || 0) > 0 && (
                      <div className="flex justify-between font-semibold border-t border-border/50 pt-1">
                        <span>Subtotal</span>
                        <span>{formatCurrency(subtotal)}</span>
                      </div>
                    )}
                  </div>
                  {discAmt > 0 && <div className="flex justify-between text-emerald-400"><span>Discount</span><span>−{formatCurrency(discAmt)}</span></div>}
                  {form.gstPct > 0 && <div className="flex justify-between text-muted-foreground"><span>GST ({form.gstPct}%)</span><span>+{formatCurrency(gstAmt)}</span></div>}
                  <div className="flex justify-between font-bold text-gold border-t border-border pt-2 text-base">
                    <span>Total Payable</span>
                    <div className="text-right">
                      <span>{formatCurrency(invoiceAmount)}</span>
                      {Number(companyDocs?.taxRateTDS)>0 && <p className="text-[10px] font-normal text-muted-foreground">
                        Estimated TDS if applicable ({companyDocs.taxRateTDS}% of fees before GST) {formatCurrency(roundToTwo(afterDisc*(selectedMilestone?.pct ?? 100)/100*Number(companyDocs.taxRateTDS)/100))}
                      </p>}
                      {selectedMilestone && (
                        <p className="text-[10px] text-muted-foreground font-normal">
                          ({selectedMilestone.label} - {selectedMilestone.pct}% of {formatCurrency(grandTotal)} project total)
                        </p>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            )}
            {paymentSchedules && paymentSchedules.length > 0 && (
              <div>
                <p className="text-xs font-semibold text-gold mb-3 uppercase tracking-wide">Payment Schedule</p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <Label className="text-xs">Schedule Type</Label>
                    <Select value={form.paymentScheduleId} onValueChange={v => setForm({ ...form, paymentScheduleId: v, paymentSchedulePointIndex: 'none' })}>
                      <SelectTrigger><SelectValue placeholder="Select a payment schedule..." /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="none">None (Full Payment)</SelectItem>
                        {paymentSchedules.map(ps => (
                          <SelectItem key={ps.id} value={ps.id}>{ps.name}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  {form.paymentScheduleId && form.paymentScheduleId !== 'none' && paymentSchedules.find(p => p.id === form.paymentScheduleId) && (
                    <div className="space-y-1">
                      <Label className="text-xs">Milestone / Installment *</Label>
                      <Select value={form.paymentSchedulePointIndex} onValueChange={v => setForm({ ...form, paymentSchedulePointIndex: v })}>
                        <SelectTrigger><SelectValue placeholder="Select milestone..." /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="none">Full Amount (100%)</SelectItem>
                          {paymentSchedules.find(p => p.id === form.paymentScheduleId).points.map((pt: any, i: number) => (
                            <SelectItem key={i} value={String(i)}>{pt.label} ({pt.pct}%)</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  )}
                </div>

                {form.paymentScheduleId && form.paymentScheduleId !== 'none' && paymentSchedules.find(p => p.id === form.paymentScheduleId) && (
                  <div className="mt-3 space-y-2 border border-border/50 rounded-lg p-3 bg-muted/10">
                    {paymentSchedules.find(p => p.id === form.paymentScheduleId).points.map((pt: any, i: number) => {
                      const isSelected = form.paymentSchedulePointIndex === String(i)
                      return (
                        <div key={i} className={`flex justify-between text-sm py-0.5 px-1.5 rounded transition-colors ${isSelected ? 'bg-gold/10 text-gold font-medium' : 'text-muted-foreground'}`}>
                          <span>{pt.label} ({pt.pct}%)</span>
                          <span>{formatCurrency(Math.round((grandTotal * (pt.pct / 100)) * 100) / 100)}</span>
                        </div>
                      )
                    })}
                  </div>
                )}
              </div>
            )}
            <div>
              <p className="text-xs font-semibold text-gold mb-3 uppercase tracking-wide">Terms & Conditions Overrides</p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-muted/10 p-3 rounded-lg border border-border/50">
                <div className="col-span-1 sm:col-span-2 space-y-1">
                  <Label>Payment Instructions</Label>
                  <Textarea className="resize-none h-16" placeholder="Account Name, Bank, IFSC, UPI ID..." value={form.invoicePaymentInstructions} onChange={e => setForm({ ...form, invoicePaymentInstructions: e.target.value })} />
                </div>
                <div className="col-span-1 sm:col-span-2 space-y-1">
                  <DocumentDetails category="Invoice" value={form.customTerms} onChange={customTerms => setForm({ ...form, customTerms })} />
                </div>
                <div className="col-span-1 sm:col-span-2 space-y-1">
                  <Label>Footer Text</Label>
                  <Textarea className="resize-none h-16" placeholder="Company contact details, GST, Address..." value={form.invoiceFooter} onChange={e => setForm({ ...form, invoiceFooter: e.target.value })} />
                </div>
                <div className="col-span-1 sm:col-span-2 space-y-1">
                  <Label>Additional Text</Label>
                  <Textarea className="resize-none h-16" placeholder="Any extra information..." value={form.invoiceAdditionalText} onChange={e => setForm({ ...form, invoiceAdditionalText: e.target.value })} />
                </div>
              </div>
            </div>

            <div className="space-y-1"><Label>Notes</Label><Textarea className="resize-none h-16" placeholder="Payment instructions, custom notes..." value={form.notes} onChange={e => setForm({ ...form, notes: e.target.value })} /></div>
          </div>
      </Drawer>

      {/* Delete Confirmation */}
      <DeleteDialog
        isOpen={!!deleteId}
        onClose={() => setDeleteId(null)}
        title="Delete Invoice?"
        description="This action cannot be undone. This will permanently delete the invoice reference."
        confirmLabel="Delete Invoice"
        onConfirm={handleDelete}
      />

      {/* Manage Business Types Dialog */}
      <Dialog open={showManageBusinessTypes} onOpenChange={setShowManageBusinessTypes}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Manage Business Types</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div className="flex gap-2">
              <Input 
                placeholder="New Business Type (e.g. Agency)" 
                value={newBusinessTypeName} 
                onChange={e => setNewBusinessTypeName(e.target.value)} 
                onKeyDown={e => e.key === 'Enter' && handleAddBusinessType()}
              />
              <Button variant="gold" onClick={handleAddBusinessType} className="gap-1">
                <Plus className="h-4 w-4" /> Add
              </Button>
            </div>
            <div className="border border-border rounded-lg max-h-[250px] overflow-y-auto divide-y divide-border">
              {businessTypes.map((type, idx) => (
                <div key={idx} className="flex items-center justify-between p-2.5 hover:bg-muted/10">
                  {editingBusinessTypeIndex === idx ? (
                    <FormActions className="w-full">
                      <Input 
                        value={editingBusinessTypeName} 
                        onChange={e => setEditingBusinessTypeName(e.target.value)}
                        className="h-8 py-1"
                        onKeyDown={e => e.key === 'Enter' && handleEditBusinessType(idx)}
                      />
                      <Button size="sm" className="h-8 px-2" onClick={() => handleEditBusinessType(idx)}>Save</Button>
                      <Button size="sm" variant="ghost" className="h-8 px-2" onClick={() => setEditingBusinessTypeIndex(null)}>Cancel</Button>
                    </FormActions>
                  ) : (
                    <>
                      <span className="text-sm font-medium">{type}</span>
                      <div className="flex items-center gap-1">
                        <Button 
                          variant="ghost" 
                          size="icon" 
                          className="h-7 w-7 text-muted-foreground hover:text-foreground"
                          onClick={() => {
                            setEditingBusinessTypeIndex(idx)
                            setEditingBusinessTypeName(type)
                          }}
                        >
                          <Pencil className="h-3 w-3" />
                        </Button>
                        <Button 
                          variant="ghost" 
                          size="icon" 
                          className="h-7 w-7 text-red-400 hover:text-red-400"
                          onClick={() => handleDeleteBusinessType(type)}
                        >
                          <Trash2 className="h-3 w-3" />
                        </Button>
                      </div>
                    </>
                  )}
                </div>
              ))}
            </div>
          </div>
          <DialogFooter>
            <Button onClick={() => setShowManageBusinessTypes(false)}>Close</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!historyDoc} onOpenChange={(open) => !open && setHistoryDoc(null)}>
        <DialogContent className="max-w-lg">
          <DialogHeader className="border-b border-border pb-3">
            <DialogTitle>Document History - {historyDoc?.docId}</DialogTitle>
            <p className="text-xs text-muted-foreground mt-1">{historyDoc?.client} · Saved PDF editions appear alongside activity</p>
          </DialogHeader>
          <div className="space-y-2 py-4 max-h-[50vh] overflow-y-auto">
            {getInvoiceHistoryForDisplay(historyDoc).slice().reverse().map((h, i) => (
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
                    void downloadDocumentEdition('Invoice',historyDoc.id,historyDoc.docId,h.edition!).catch(error=>toast({title:'Could not download this PDF edition',description:error.message,variant:'destructive'}))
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
        initialEmail={shareDoc ? invoices.find(i => i.id === shareDoc.id)?.email || '' : ''}
        initialSubject={shareDoc ? (() => {
          const inv = invoices.find(i => i.id === shareDoc.id)
          if (!inv) return ''
          return inv.status === 'paid'
            ? `Payment Receipt: ${inv.docId} - ${inv.client}`
            : `Invoice: ${inv.docId} - ${inv.client}`
        })() : ''}
        initialMessage={shareDoc ? (() => {
          const inv = invoices.find(i => i.id === shareDoc.id)
          if (!inv) return ''
          if (inv.status === 'paid') {
            return `Dear ${inv.client},\n\nThank you! Your invoice ${inv.docId} for the amount of ${formatCurrency(inv.amount)} has been paid successfully.\n\nPlease find your paid invoice receipt attached for your records.\n\nBest regards,\nNetgain Team`
          }
          return `Dear ${inv.client},\n\nPlease find your invoice ${inv.docId} for the amount of ${formatCurrency(inv.amount)}.\n\nDue Date: ${formatDate(inv.due)}\n\nKindly process payment at your earliest convenience.\n\nBest regards,\nNetgain Team`
        })() : ''}
        initialPhone={shareDoc ? invoices.find(i => i.id === shareDoc.id)?.phone || '' : ''}
        initialWhatsappMessage={shareDoc ? (() => {
          const inv = invoices.find(i => i.id === shareDoc.id)
          if (!inv) return ''
          if (inv.status === 'paid') {
            return `Dear ${inv.client}, thank you! Your invoice ${inv.docId} for ${formatCurrency(inv.amount)} has been paid successfully. Please find the paid invoice receipt PDF attached for your records. - Netgain Team`
          }
          return `Dear ${inv.client}, please find attached your invoice ${inv.docId} for ${formatCurrency(inv.amount)} (Due: ${formatDate(inv.due)}). Kindly process payment at your earliest convenience. - Netgain Team`
        })() : ''}
        onSend={async (methods, emailDetails, whatsappDetails) => {
          if (!shareDoc) return

          const inv = invoices.find(i => i.id === shareDoc.id)
          if (!inv) throw new Error('Invoice not found')

          const isPaid = inv.status === 'paid'
          const { data: { session } } = await supabase.auth.getSession()
          const token = session?.access_token
          const headers: Record<string, string> = { 'Content-Type': 'application/json' }
          if (token) headers['Authorization'] = `Bearer ${token}`

          const sharedPdfFilename = `Invoice_${inv.docId}_${inv.client.replace(/\s+/g, '_')}.pdf`
          const sharedPdfPayload = (methods.includes('email') || methods.includes('whatsapp'))
            ? buildInvoicePdfPayload(
                inv,
                inv.serviceIds,
                inv.discountType,
                inv.discountValue,
                inv.gstPct,
                inv.docId,
                inv.paymentScheduleId,
                inv.paymentScheduleEntry,
                inv.due
              )
            : undefined

          let sentHistory = [...(inv.history || [])]
          for (const method of methods) {
            let recipient = ''
            let message = ''
            let subject = ''
            const pdfPayload = (method === 'email' || method === 'whatsapp') ? sharedPdfPayload : undefined

            if (method === 'email') {
              recipient = emailDetails?.recipient || inv.email
              subject = emailDetails?.subject || (isPaid ? `Payment Receipt: ${inv.docId} - ${inv.client}` : `Invoice: ${inv.docId} - ${inv.client}`)
              message = emailDetails?.message || (isPaid
                ? `Dear ${inv.client},\n\nThank you! Your invoice ${inv.docId} for the amount of ${formatCurrency(inv.amount)} has been paid successfully.\n\nPlease find your paid invoice receipt attached for your records.\n\nBest regards,\nNetgain Team`
                : `Dear ${inv.client},\n\nPlease find your invoice ${inv.docId} for the amount of ${formatCurrency(inv.amount)}.\n\nDue Date: ${formatDate(inv.due)}\n\nKindly process payment at your earliest convenience.\n\nBest regards,\nNetgain Team`)
            } else if (method === 'whatsapp') {
              recipient = whatsappDetails?.recipient || inv.phone
              message = whatsappDetails?.message || (isPaid
                ? `Dear ${inv.client}, thank you! Your invoice ${inv.docId} for ${formatCurrency(inv.amount)} has been paid successfully. Please find the paid invoice receipt PDF attached for your records. - Netgain Team`
                : `Dear ${inv.client}, please find attached your invoice ${inv.docId} for ${formatCurrency(inv.amount)} (Due: ${formatDate(inv.due)}). Kindly process payment at your earliest convenience. - Netgain Team`)
            } else if (method === 'sms') {
              recipient = inv.phone
              message = isPaid
                ? `Dear ${inv.client}, thank you! Your invoice ${inv.docId} for ${formatCurrency(inv.amount)} has been paid successfully. - Netgain Team`
                : `Dear ${inv.client}, your invoice ${inv.docId} for ${formatCurrency(inv.amount)} is due on ${formatDate(inv.due)}. Please process payment at your earliest convenience. - Netgain Team`
            }

            if (!recipient) {
              throw new Error(`No ${method === 'email' ? 'email address' : 'phone number'} found for this client. Please edit the invoice to add contact details.`)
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
              const saved = await supabase.from('invoices').update({ history: sentHistory }).eq('id', shareDoc.id).select('id').maybeSingle()
              if (saved.error || !saved.data) toast({ title: 'Sent, but document history could not be saved', variant: 'destructive' })
            }
          }

        }}
      />

      <PublishDialog
        open={!!publishDoc}
        onOpenChange={(open) => !open && setPublishDoc(null)}
        docTitle={publishDoc?.docId || ''}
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
        filename={['Invoice', previewDoc?.docId, previewDoc?.client].filter(Boolean).join('_').replace(/\s+/g, '_') + '.pdf'}
        onDownload={() => { if (previewDoc && previewDoc.id !== 'preview') handleDownload(previewDoc) }}
        title={`Invoice - ${previewDoc?.client || ''}`}
        subTitle={previewDoc?.docId || ''}
        blobUrl={previewBlobUrl}
        loading={previewLoading}
      />

      <ConfirmDialog />
    </div>
  )
}

export default function InvoicesPage() {
  return (
    <Suspense fallback={null}>
      <InvoicesPageContent />
    </Suspense>
  )
}


