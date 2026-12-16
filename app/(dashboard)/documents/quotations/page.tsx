'use client'

import { DOCUMENT_STATUS_LABELS as STATUS_LABELS, documentStatus, documentStatusLabel } from '@/lib/document-status'
import { requireSavedRow } from '@/lib/confirmed-write'
import { fetchStaffPdf } from '@/lib/staff-pdf-fetch'
import { downloadDocumentEdition, publishDocumentEdition } from '@/lib/document-edition-client'
import type { DocumentEdition } from '@/lib/document-edition'
import { useState, useEffect, useMemo, Suspense } from 'react'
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
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog'
import { PageHeader } from '@/components/ui/page-header'
import { Drawer } from '@/components/ui/drawer'
import { DeleteDialog } from '@/components/ui/dialog-variants'
import { Switch } from '@/components/ui/switch'
import { useConfirmDialog } from '@/components/ui/confirm-dialog'
import { EmptyState } from '@/components/ui/empty-state'
import { Wallet, AlertTriangle, Search, Plus, Download, Send, Trash2, Pencil, Loader2, FileText, History, Globe, MoreHorizontal, Eye } from '@/components/ui/icons'
import { DocumentPreviewModal, useDocumentPreview } from '@/components/ui/document-preview-modal'
import { formatCurrency, formatDate, getDocStatusColor, generateDocId, roundToTwo } from '@/lib/utils'
import { useToast } from '@/hooks/use-toast'
import { ShareDialog } from '@/components/ui/share-dialog'
import { PublishDialog } from '@/components/ui/publish-dialog'
import { UniversalTimeline } from '@/components/ui/version-timeline'
import { useUser } from '@/components/user-provider'
import { supabase, isSupabaseConfigured } from '@/lib/supabase'

function offsetQuoteDateIso(days: number) {
  return new Date(Date.now() + days * 864e5).toISOString().slice(0, 10)
}

function buildQuoteCacheBuster(status?: string, signedAt?: string | null) {
  return `${status || ''}-${signedAt ? new Date(signedAt).getTime() : Date.now()}`
}

function nextQuoteId() {
  return String(Date.now())
}
import { ClientAutocomplete } from '@/components/ui/client-autocomplete'
import { LineItemsTable } from '@/components/ui/line-items-table'
import { getCachedData, setCachedData, invalidateCache } from '@/lib/data-cache'
import { DocumentDetails } from '@/components/documents/document-details'
import { TemplateSelector, type TemplateId } from '@/components/ui/template-selector'
import { draftTemplate, withNetgainProjectPlan } from '@/lib/document-templates/defaults'
import { LivePreviewPanel } from '@/components/ui/live-preview-panel'
import { resolveConfiguredGstRate, resolveGstRate } from '@/lib/gst-utils'
import { ProjectAssociationField } from '@/components/documents/project-association-field'
import { renderUploadedTemplate } from '@/lib/document-templates/client-render'



const EDITABLE_STATUS = ['draft', 'needs revision']

type Quote = {
  id: string; docId: string; client: string; contact: string; email: string; phone: string; clientAddress?: string
  businessType: string; industry: string; gst: string; projectTitle: string
  serviceIds: string[]; discountPct: number; gstPct: number; notes: string
  amount: number; status: string; created: string; valid: string
  projectId?: string
  template_id?: string
  history: { date: string; action: string; canDownload?: boolean; edition?: DocumentEdition }[]
  paymentScheduleId?: string;
  validityDays?: number;
  paymentTermsOneTime?: string;
  paymentTermsMonthly?: string;
  extraTerms?: string;
  customTerms?: string;
  adBudget?: number;
  adBudgetPct?: number;
  adBudgetFixed?: number;
  adBudgetOverride?: boolean;
  adBudgetBillThrough?: boolean;
  published?: boolean;
  published_by?: string;
  published_at?: string;
  viewed_at?: string;
  downloaded_at?: string;
  signed_at?: string;
  published_version?: number;
  visibility_status?: string;
  ip_address?: string;
  browser?: string;
  device?: string;
  client_id?: string;
  customSubtotal?: number | null;
  items?: any[];
}

const INITIAL: Quote[] = []

function compileDefaultQuotationTerms(validityDays: number, ptOneTime: string, ptMonthly: string, gstPct: number, extraTerms: string) {
  const lines = [
    `Quotation valid for ${validityDays} days from issue date.`,
    `One-time services: ${ptOneTime}.`,
    `Monthly recurring services: ${ptMonthly}.`,
    'Hosting, domain, ad spend & third-party API fees billed at actuals.',
    gstPct > 0
      ? `All prices are in Indian Rupees (INR). GST @ ${gstPct}% extra as applicable.`
      : 'All prices are in Indian Rupees (INR).',
    'This quotation contains estimated pricing based on the current project scope. Final pricing will be confirmed after requirement discussions.',
    'The final Scope of Work (SOW) and Service Agreement will be shared and approved before project commencement.'
  ]
  if (extraTerms) {
    extraTerms.split('\n').map(t => t.trim()).filter(Boolean).forEach(t => lines.push(t))
  }
  return lines.join('\n')
}

function getQuotationTerms(q: Quote | any, companyDocs?: any) {
  if (q.customTerms) return q.customTerms
  if (q.custom_terms) return q.custom_terms
  
  const validityDays = q.validityDays !== undefined && q.validityDays !== null ? q.validityDays : (companyDocs?.quotationValidity ? Number(companyDocs.quotationValidity) : 14)
  const paymentTermsOneTime = q.paymentTermsOneTime || companyDocs?.paymentTermsOneTime || '30% at kickoff, 20% midway and 50% at handover'
  const paymentTermsMonthly = q.paymentTermsMonthly || companyDocs?.paymentTermsMonthly || 'Full monthly fee payable in advance each cycle'
  const extraTerms = q.extraTerms || companyDocs?.extraTerms || ''
  const gstPct = q.gstPct !== undefined && q.gstPct !== null
    ? resolveGstRate(q.gstPct, 0)
    : resolveConfiguredGstRate(companyDocs, 0)
  
  return compileDefaultQuotationTerms(validityDays, paymentTermsOneTime, paymentTermsMonthly, gstPct, extraTerms)
}

function blankForm(initialDocs?: any) {
  const validityDays = initialDocs?.quotationValidity ? Number(initialDocs.quotationValidity) : 14
  const issueDate = new Date().toISOString().slice(0, 10)
  const validUntil = new Date(Date.now() + validityDays * 864e5).toISOString().slice(0, 10)
  const paymentTermsOneTime = initialDocs?.paymentTermsOneTime || '30% at kickoff, 20% midway and 50% at handover'
  const paymentTermsMonthly = initialDocs?.paymentTermsMonthly || 'Full monthly fee payable in advance each cycle'
  const extraTerms = initialDocs?.extraTerms || ''
  const gstPct = initialDocs ? resolveConfiguredGstRate(initialDocs, 0) : 0

  return {
    issueDate,
    validUntil,
    projectTitle: '',
    projectId: '',
    client: '',
    contact: '',
    email: '',
    phone: '',
    clientAddress: '',
    businessType: 'E-Commerce',
    industry: '',
    gst: '',
    selectedIds: [] as string[],
    discountPct: 0,
    gstPct,
    notes: '',
    paymentScheduleId: '',
    validityDays,
    paymentTermsOneTime,
    paymentTermsMonthly,
    extraTerms,
    customTerms: compileDefaultQuotationTerms(validityDays, paymentTermsOneTime, paymentTermsMonthly, gstPct, extraTerms),
    adBudget: 0,
    adBudgetPct: 15,
    adBudgetFixed: 0,
    adBudgetOverride: false,
    adBudgetBillThrough: false,
    customSubtotal: null as number | null,
    items: [] as any[],
  }
}

// FormBody component - extracted outside to prevent recreation and preserve input focus
interface FormBodyProps {
  form: ReturnType<typeof blankForm>
  setForm: React.Dispatch<React.SetStateAction<ReturnType<typeof blankForm>>>
  allSvcs: any[]
  selSvcs: any[]
  subtotal: number
  discAmt: number
  gstAmt: number
  grandTotal: number
  toggleSvc: (id: string) => void
  paymentSchedules: any[]
  handleCustomSubtotalChange: (val: number) => void
}

const FormBody = ({ form, setForm, allSvcs, selSvcs, subtotal, discAmt, gstAmt, grandTotal, toggleSvc, paymentSchedules, handleCustomSubtotalChange }: FormBodyProps) => {
  const [serviceSearch, setServiceSearch] = useState('')

  return (
    <div className="space-y-6 py-2">
      <div>
        <p className="text-xs font-semibold text-gold mb-3 uppercase tracking-wide">Project Details</p>
        <Input placeholder="Project / Quotation Title (e.g. Digital Growth Package Q3 2024)" value={form.projectTitle} onChange={e => setForm({ ...form, projectTitle: e.target.value })} />
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div className="space-y-1"><Label>Issue Date *</Label><Input type="date" value={form.issueDate} onChange={e => setForm({ ...form, issueDate: e.target.value })} /></div>
        <div className="space-y-1"><Label>Valid Until *</Label><Input type="date" value={form.validUntil} onChange={e => setForm({ ...form, validUntil: e.target.value })} /></div>
      </div>
      <ProjectAssociationField clientName={form.client} value={form.projectId} onChange={projectId => setForm({ ...form, projectId })} />
      <div>
        <p className="text-xs font-semibold text-gold mb-3 uppercase tracking-wide">Client Information</p>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="space-y-1">
            <Label>Company Name *</Label>
            <ClientAutocomplete
              placeholder="e.g. Urban Edge Co."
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
                industry: client.type || form.industry,
                gst: client.gst || form.gst
              })}
            />
          </div>
          <div className="space-y-1"><Label>Contact Person</Label><Input placeholder="e.g. Aaron Shah" value={form.contact} onChange={e => setForm({ ...form, contact: e.target.value })} /></div>
          <div className="space-y-1"><Label>Email</Label><Input type="email" placeholder="client@company.com" value={form.email} onChange={e => setForm({ ...form, email: e.target.value })} /></div>
          <div className="space-y-1"><Label>Phone</Label><Input placeholder="10-digit number" value={form.phone} onChange={e => setForm({ ...form, phone: e.target.value })} /></div>
          <div className="space-y-1">
            <Label>Business Type</Label>
            <Input 
              value={form.businessType || ''} 
              readOnly 
              className="bg-muted/50 cursor-not-allowed opacity-80" 
              placeholder="Auto-populated from CRM"
            />
          </div>
          <div className="space-y-1"><Label>Industry</Label><Input placeholder="e.g. Fashion, Tech, Food" value={form.industry} onChange={e => setForm({ ...form, industry: e.target.value })} /></div>
          <div className="col-span-1 sm:col-span-2 space-y-1"><Label>GST Number (optional)</Label><Input placeholder="29AABCN1234D1Z1" value={form.gst} onChange={e => setForm({ ...form, gst: e.target.value })} /></div>
          <div className="col-span-1 sm:col-span-2 space-y-1"><Label>Client Address</Label><Textarea rows={2} placeholder="Billing or registered address" value={form.clientAddress} onChange={e => setForm({ ...form, clientAddress: e.target.value })} /></div>
        </div>
      </div>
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
            <p className="text-xs text-muted-foreground">Include the ad spend itself in the total payable quotation amount.</p>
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
        <p className="text-xs font-semibold text-gold mb-3 uppercase tracking-wide">Pricing & Totals</p>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-3">
          <div className="space-y-1"><Label>Discount (%)</Label><Input type="number" min="0" max="100" value={form.discountPct || ''} placeholder="0" onChange={e => setForm({ ...form, discountPct: Number(e.target.value) })} /></div>
          <div className="space-y-1"><Label>GST (%)</Label><Input type="number" min="0" max="28" value={form.gstPct || ''} placeholder="0" onChange={e => setForm({ ...form, gstPct: Number(e.target.value) })} /></div>
        </div>
        <div className="rounded-lg border border-border bg-muted/30 p-4 space-y-2 text-sm">
          <div className="flex justify-between items-center">
            <span className="text-muted-foreground">Subtotal</span>
            <div className="flex items-center gap-2">
              <Input 
                type="number" 
                className="w-28 h-7 text-right text-xs bg-muted/30 text-gold font-bold border-gold/30" 
                value={form.customSubtotal ?? subtotal} 
                onChange={e => {
                  const val = Number(e.target.value)
                  handleCustomSubtotalChange(val)
                }}
              />
            </div>
          </div>
          {discAmt > 0 && <div className="flex justify-between text-emerald-400"><span>Discount ({form.discountPct}%)</span><span>−{formatCurrency(discAmt)}</span></div>}
          {form.gstPct > 0 && <div className="flex justify-between text-muted-foreground"><span>GST ({form.gstPct}%)</span><span>+{formatCurrency(gstAmt)}</span></div>}
          <div className="flex justify-between font-bold text-gold border-t border-border pt-2 text-base"><span>Grand Total</span><span>{formatCurrency(grandTotal)}</span></div>
        </div>
      </div>
    )}
    {paymentSchedules && paymentSchedules.length > 0 && (
      <div>
        <p className="text-xs font-semibold text-gold mb-3 uppercase tracking-wide">Payment Schedule</p>
        <Select value={form.paymentScheduleId} onValueChange={v => setForm({ ...form, paymentScheduleId: v })}>
          <SelectTrigger><SelectValue placeholder="Select a payment schedule..." /></SelectTrigger>
          <SelectContent>
            {paymentSchedules.map(ps => (
              <SelectItem key={ps.id} value={ps.id}>{ps.name}</SelectItem>
            ))}
          </SelectContent>
        </Select>

        {form.paymentScheduleId && paymentSchedules.find(p => p.id === form.paymentScheduleId) && (
          <div className="mt-3 space-y-2 border border-border/50 rounded-lg p-3 bg-muted/10">
            {paymentSchedules.find(p => p.id === form.paymentScheduleId).points.map((pt: any, i: number) => (
              <div key={i} className="flex justify-between text-sm">
                <span className="text-muted-foreground">{pt.label} ({pt.pct}%)</span>
                <span className="font-medium">{formatCurrency(Math.round((grandTotal * (pt.pct / 100)) * 100) / 100)}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    )}

    <div>
      <DocumentDetails category="Quotation" value={form.customTerms} onChange={customTerms => setForm({ ...form, customTerms })} />
    </div>
    <div className="space-y-1">
      <Label>Additional Notes</Label>
      <Textarea className="resize-none h-16" placeholder="Special terms, conditions, custom requirements..." value={form.notes} onChange={e => setForm({ ...form, notes: e.target.value })} />
    </div>
  </div>
  )
}

function QuotationsPageContent() {
  const { user } = useUser()
  const [quotes, setQuotes] = useState<Quote[]>([])
  const [servicesData, setServicesData] = useState<any[]>([])
  const [paymentSchedules, setPaymentSchedules] = useState<any[]>(()=>withNetgainProjectPlan([]))
  const [loading, setLoading] = useState(true)
  const [previewSourceState, setPreviewSourceState] = useState<'loading' | 'ready' | 'error'>('loading')
  const [search, setSearch] = useState('')
  const [showCreate, setShowCreate] = useState(false)
  const [editQuote, setEditQuote] = useState<Quote | null>(null)
  const [deleteId, setDeleteId] = useState<string | null>(null)
  const [statusFilter, setStatusFilter] = useState('all')
  const [downloadingId, setDownloadingId] = useState<string | null>(null)
  const [templateId, setTemplateId] = useState<TemplateId>(() => draftTemplate('Quotation'))
  const { previewDoc, setPreviewDoc, previewBlobUrl, previewLoading, openPreview, closePreview } = useDocumentPreview<Quote>()
  const [showPreviewPanel, setShowPreviewPanel] = useState(false)
  const { toast } = useToast()
  const { confirm: confirmDialog, ConfirmDialog } = useConfirmDialog()
  const columns = useMemo(() => [
    {
      header: 'Quote ID',
      accessor: 'docId',
      sortable: true,
      sticky: true,
      cell: (q: Quote) => (
        <div>
          <span className="font-sans tabular-nums-lining text-xs text-primary dark:text-orchid font-semibold">{q.docId}</span>
          {q.published ? (
            <div className="mt-1 flex max-w-56 flex-wrap items-center gap-1 text-[10px] [&>span]:whitespace-nowrap">
              <span className={`inline-flex items-center gap-0.5 px-1 py-0.5 rounded border ${q.visibility_status === 'hidden' ? 'bg-amber-500/10 text-amber-400 border-amber-500/20' : 'bg-purple-500/10 text-purple-400 border-purple-500/20'}`} title={q.visibility_status === 'hidden' ? 'Hidden from Client Portal' : 'Published to Client Portal'}>
                <Globe className="h-2.5 w-2.5" />
                {q.visibility_status === 'hidden' ? 'Hidden' : `Published · V${q.published_version || 1}`}
              </span>
              {q.viewed_at && <span className="text-blue-400 font-medium border border-blue-500/20 bg-blue-500/5 px-1 py-0.5 rounded" title={`PDF opened at ${formatDate(q.viewed_at)}`} >Opened</span>}
              {q.downloaded_at && <span className="text-green-400 font-medium border border-green-500/20 bg-green-500/5 px-1 py-0.5 rounded" title={`Downloaded at ${formatDate(q.downloaded_at)}`}>Download served</span>}
              {q.signed_at && <span className="text-emerald-400 font-medium border border-emerald-500/20 bg-emerald-500/5 px-1 py-0.5 rounded" title={`Signed at ${formatDate(q.signed_at)}`}>Signed</span>}
            </div>
          ) : (
            <div className="text-[10px] text-muted-foreground mt-1">Not Published</div>
          )}
          {q.status === 'needs revision' && (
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
      cell: (q: Quote) => (
        <div>
          <a href={`/crm?search=${encodeURIComponent(q.client)}`} className="font-medium text-xs text-foreground hover:text-gold transition-colors hover:underline decoration-dotted">
            {q.client}
          </a>
          <p className="text-[10px] text-muted-foreground">{q.contact}</p>
        </div>
      )
    },
    {
      header: 'Services',
      accessor: 'serviceIds',
      cell: (q: Quote) => (
        <div className="flex gap-1 flex-wrap max-w-[220px]">
          {servicesData.filter(s => q.serviceIds?.includes(s.id)).slice(0,2).map(s => (
            <Badge key={s.id} variant="outline" className="text-[9px] whitespace-nowrap">
              {s.name.split('(')[0].trim().slice(0,22)}
            </Badge>
          ))}
          {q.serviceIds?.length > 2 && (
            <Badge variant="outline" className="text-[9px]">
              +{q.serviceIds.length-2}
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
      cell: (q: Quote) => <span className="font-semibold text-gold text-xs whitespace-nowrap">{formatCurrency(q.amount)}</span>
    },
    {
      header: 'Status',
      accessor: 'displayStatus',
      sortable: true,
      cell: (q: Quote) => (
        <div onClick={e => e.stopPropagation()}>
          <Select value={documentStatus('Quotation', q)} disabled={['signed', 'paid', 'approved', 'completed', 'converted', 'archived'].includes(documentStatus('Quotation', q))} onValueChange={v => updateStatus(q.id, v)}>
            <SelectTrigger aria-label="Document status" className={`h-7 w-36 text-xs border ${getDocStatusColor(documentStatus('Quotation', q))}`}>
              <SelectValue>{documentStatusLabel(documentStatus('Quotation', q))}</SelectValue>
            </SelectTrigger>
            <SelectContent>
              {EDITABLE_STATUS.filter(v => v !== 'draft' || !q.published).map(v => <SelectItem key={v} value={v}>{documentStatusLabel(v)}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
      )
    },
    {
      header: 'Valid Until',
      accessor: 'valid',
      sortable: true,
      cell: (q: Quote) => <span className="text-xs text-muted-foreground whitespace-nowrap">{formatDate(q.valid)}</span>
    },
    {
      header: 'Actions',
      accessor: 'actions',
      className: 'text-right',
      cell: (q: Quote) => (
        <div className="flex justify-end" onClick={e => e.stopPropagation()}>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="icon" className="h-8 w-8 text-muted-foreground hover:text-foreground">
                <MoreHorizontal className="h-4 w-4" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-48 rounded-xl shadow-lg border-border">
              <DropdownMenuItem onClick={() => setHistoryDoc(q)} className="cursor-pointer gap-2">
                <History className="h-4 w-4" /> History
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => handlePreview(q)} className="cursor-pointer gap-2 text-blue-400 focus:text-blue-400">
                <Eye className="h-4 w-4" /> Preview
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => handleDownload(q)} disabled={downloadingId === q.id} className="cursor-pointer gap-2">
                {downloadingId === q.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />} Download PDF
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => openEdit(q)} className="cursor-pointer gap-2 text-blue-400 focus:text-blue-400">
                <Pencil className="h-4 w-4" /> Edit
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => setPublishDoc(q)} className={`cursor-pointer gap-2 ${q.published ? 'text-purple-400 focus:text-purple-400' : ''}`}>
                <Globe className="h-4 w-4" /> Publish to Client Portal
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => setShareDoc({ id: q.id, title: `${q.docId} - ${q.client}` })} className="cursor-pointer gap-2 text-emerald-400 focus:text-emerald-400">
                <Send className="h-4 w-4" /> Send to client
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => setDeleteId(q.id)} className="cursor-pointer gap-2 text-red-400 focus:text-red-400 focus:bg-red-400/10">
                <Trash2 className="h-4 w-4" /> Delete
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      )
    }
  ], [servicesData, downloadingId])

  const handleBulkAction = async (action: string, selectedRows: Quote[]) => {
    if (action === 'delete') {
      const confirmed = await confirmDialog({
        title: 'Delete Quotations',
        description: `Are you sure you want to delete ${selectedRows.length} quotations?`,
        confirmText: 'Delete Quotations',
        variant: 'destructive',
      })
      if (!confirmed) return
      setLoading(true)
      if (isSupabaseConfigured()) {
        try {
          const ids = selectedRows.map(r => r.id)
          const { error } = await supabase.from('quotations').delete().in('id', ids)
          if (error) {
            toast({ title: 'Error deleting quotations', description: error.message, variant: 'destructive' })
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
      const updatedList = quotes.filter(q => !idsSet.has(q.id))
      setQuotes(updatedList)
      setCachedData('quotations', { quotes: updatedList, servicesData, paymentSchedules, companyDocs })
      invalidateCache('dashboard')
      toast({ title: 'Quotations Deleted', description: `${selectedRows.length} quotations have been deleted.` })
      setLoading(false)
    } else if (action.startsWith('status_')) {
      const newStatus = action.replace('status_', '')
      setLoading(true)
      if (isSupabaseConfigured()) {
        try {
          const ids = selectedRows.map(r => r.id)
          const { error } = await supabase.from('quotations').update({ status: newStatus }).in('id', ids)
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
      const updatedList = quotes.map(q => idsSet.has(q.id) ? { ...q, status: newStatus } : q)
      setQuotes(updatedList)
      setCachedData('quotations', { quotes: updatedList, servicesData, paymentSchedules, companyDocs })
      invalidateCache('dashboard')
      toast({ title: 'Status Updated', description: `${selectedRows.length} quotations marked as ${STATUS_LABELS[newStatus] || newStatus}.` })
      setLoading(false)
    }
  }
  const [generating, setGenerating] = useState(false)
  const [shareDoc, setShareDoc] = useState<{ id: string, title: string } | null>(null)
  const [historyDoc, setHistoryDoc] = useState<Quote | null>(null)
  const [publishDoc, setPublishDoc] = useState<Quote | null>(null)
  const [previewBrand, setPreviewBrand] = useState({})
  const [companyDocs, setCompanyDocs] = useState<any>(null)



  const [form, setForm] = useState(() => blankForm())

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
    const cached = getCachedData<{ quotes: Quote[], servicesData: any[], paymentSchedules: any[], companyDocs?: any }>('quotations')
    queueMicrotask(() => {
      if (!active || !cached) return
      setQuotes(cached.quotes)
      setServicesData(cached.servicesData)
      if (cached.paymentSchedules) setPaymentSchedules(withNetgainProjectPlan(cached.paymentSchedules))
      if (cached.companyDocs) {
        setCompanyDocs(cached.companyDocs)
        setForm(blankForm(cached.companyDocs))
      }
      setLoading(false)
    })

    async function loadData() {
      if (!cached) setLoading(true)
      if (isSupabaseConfigured()) {
        try {
          const [qRes, sRes, cRes] = await Promise.all([
            supabase.from('quotations').select('*, quotation_items(*)').order('created_at', { ascending: false }),
            supabase.from('services').select('*').eq('status', 'active').order('created_at', { ascending: false }),
            supabase.from('company_settings').select('*').limit(1).maybeSingle()
          ])
          
          if (qRes.error) throw qRes.error
          if (sRes.error) throw sRes.error

          let schedules = withNetgainProjectPlan<any>([])
          let docsSettings: any = null
          if (cRes.data && cRes.data.docs) {
            docsSettings = cRes.data.docs
            setPreviewBrand({companySettings:cRes.data.company,founderSettings:cRes.data.founder,bankSettings:cRes.data.bank})
            setCompanyDocs(docsSettings)
            setForm(prev => (prev.client || (prev.items && prev.items.length > 0) ? prev : blankForm(docsSettings)))
            if (cRes.data.docs.paymentSchedules) {
              schedules = withNetgainProjectPlan(cRes.data.docs.paymentSchedules)
              setPaymentSchedules(schedules)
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

          let mappedQuotes: Quote[] = []
          if (qRes.data) {
            mappedQuotes = qRes.data.map((q: any) => ({
              id: q.id,
              docId: q.doc_id,
              client: q.client,
              contact: q.contact || '',
              email: q.email || '',
              phone: q.phone || '',
              clientAddress: q.client_address || '',
              businessType: q.business_type || '',
              industry: q.industry || '',
              gst: q.gst || '',
              projectTitle: q.project_title || '',
              projectId: q.project_id || '',
              serviceIds: q.service_ids || [],
              discountPct: Number(q.discount_pct) || 0,
              gstPct: Number(q.gst_pct) || 0,
              notes: q.notes || '',
              amount: Number(q.amount) || 0,
              status: q.status || 'draft',
              template_id: q.template_id || '',
              created: q.created,
              valid: q.valid,
              history: Array.isArray(q.history) ? q.history : [],
              paymentScheduleId: q.payment_schedule_id || '',
              validityDays: q.validity_days,
              paymentTermsOneTime: q.payment_terms_one_time,
              paymentTermsMonthly: q.payment_terms_monthly,
              extraTerms: q.extra_terms,
              customTerms: q.custom_terms || '',
              adBudget: q.ad_budget ? Number(q.ad_budget) : 0,
              adBudgetPct: q.ad_budget_pct ? Number(q.ad_budget_pct) : 15,
              adBudgetFixed: q.ad_budget_fixed ? Number(q.ad_budget_fixed) : 0,
              adBudgetOverride: q.ad_budget_override || false,
              adBudgetBillThrough: q.ad_budget_bill_through || false,
              published: q.published || false,
              published_by: q.published_by || '',
              published_at: q.published_at || '',
              viewed_at: q.viewed_at || '',
              downloaded_at: q.downloaded_at || '',
              signed_at: q.signed_at || '',
              published_version: q.published_version || 1,
              visibility_status: q.visibility_status || 'visible',
              ip_address: q.ip_address || '',
              browser: q.browser || '',
              device: q.device || '',
              client_id: q.client_id || '',
              customSubtotal: q.custom_subtotal ? Number(q.custom_subtotal) : null,
              items: q.quotation_items || []
            }))
            setQuotes(mappedQuotes)
            setPreviewDoc(curr => curr ? (mappedQuotes.find(item => item.id === curr.id) || curr) : curr)
          }

          setCachedData('quotations', { quotes: mappedQuotes, servicesData: mappedSvcs, paymentSchedules: schedules, companyDocs: docsSettings })
          setPreviewSourceState('ready')
        } catch (err: any) {
          setPreviewSourceState('error')
          toast({ title: 'Database Error', description: err.message, variant: 'destructive' })
        }
      } else {
        setQuotes(INITIAL)
        setCachedData('quotations', { quotes: INITIAL, servicesData: [], paymentSchedules: [], companyDocs: null })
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
        .channel('quotations-page-realtime')
        .on('postgres_changes', { event: '*', schema: 'public', table: 'quotations' }, scheduleRt)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'document_signatures' }, scheduleRt)
        .subscribe()
    }
    return () => {
      if (rtTimer) clearTimeout(rtTimer)
      if (rtChannel) supabase.removeChannel(rtChannel)
    }
  }, [])


  // Derived
  const selSvcs = servicesData.filter(s => form.selectedIds.includes(s.id))
  
  // Calculate dynamic price for Paid Advertising services (catId === '3')
  const adBudgetFee = form.adBudgetOverride 
    ? (form.adBudgetFixed || 0) 
    : roundToTwo((form.adBudget || 0) * ((form.adBudgetPct || 15) / 100))

  const computedSub = selSvcs.reduce((sum, s) => {
    if (s.catId === '3') {
      return sum + s.price + adBudgetFee
    }
    return sum + s.price
  }, 0)

  const handleCustomSubtotalChange = (val: number) => {
    let newItems = form.items || []
    if (newItems.length > 0) {
      const currentTotal = newItems.reduce((sum: number, item: any) => sum + (item.unit_price * (item.quantity || 1)), 0)
      if (currentTotal > 0) {
        const ratio = val / currentTotal
        newItems = newItems.map((item: any) => ({
          ...item,
          unit_price: roundToTwo(item.unit_price * ratio),
          total: roundToTwo(item.unit_price * ratio) * (item.quantity || 1)
        }))
      }
    }
    setForm({ ...form, customSubtotal: val, items: newItems })
  }

  const lineItemsSubtotal = form.items ? form.items.reduce((sum, item) => sum + (item.unit_price * (item.quantity || 1)), 0) : 0
  const lineItemsDiscount = form.items ? form.items.reduce((sum, item) => sum + item.discount, 0) : 0

  const subtotal = form.items && form.items.length > 0
    ? (form.customSubtotal !== null && form.customSubtotal !== undefined ? form.customSubtotal : lineItemsSubtotal) + (form.adBudgetBillThrough ? (form.adBudget || 0) : 0)
    : (form.customSubtotal !== null && form.customSubtotal !== undefined ? form.customSubtotal : (computedSub + (form.adBudgetBillThrough ? (form.adBudget || 0) : 0)))

  const discAmt = form.items && form.items.length > 0
    ? lineItemsDiscount + roundToTwo((lineItemsSubtotal - lineItemsDiscount) * form.discountPct / 100)
    : roundToTwo(subtotal * form.discountPct / 100)

  const afterDisc = Math.max(0,subtotal - discAmt)
  const gstAmt = roundToTwo(afterDisc * form.gstPct / 100)

  const grandTotal = roundToTwo(afterDisc + gstAmt)

  const filtered = quotes.filter(q => {
    const matchSearch = q.client.toLowerCase().includes(search.toLowerCase()) || q.docId.toLowerCase().includes(search.toLowerCase()) || q.contact.toLowerCase().includes(search.toLowerCase())
    const matchStatus = statusFilter === 'all' || documentStatus('Quotation', q) === statusFilter
    return matchSearch && matchStatus
  })

  function openEdit(q: Quote) {
    setEditQuote(q)

    const legacyItems = q.serviceIds ? q.serviceIds.map((sid, idx) => {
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
      projectTitle: q.projectTitle,
      projectId: q.projectId || '',
      client: q.client,
      contact: q.contact,
      email: q.email,
      phone: q.phone,
      clientAddress: q.clientAddress || '',
      businessType: q.businessType,
      industry: q.industry,
      gst: q.gst,
      selectedIds: q.serviceIds,
      discountPct: q.discountPct,
      gstPct: q.gstPct,
      notes: q.notes,
      paymentScheduleId: (q as any).paymentScheduleId || '',
      issueDate: q.created || new Date().toISOString().slice(0, 10),
      validUntil: q.valid || '',
      validityDays: q.validityDays !== undefined && q.validityDays !== null ? q.validityDays : (companyDocs?.quotationValidity ? Number(companyDocs.quotationValidity) : 14),
      paymentTermsOneTime: q.paymentTermsOneTime || companyDocs?.paymentTermsOneTime || '30% at kickoff, 20% midway and 50% at handover',
      paymentTermsMonthly: q.paymentTermsMonthly || companyDocs?.paymentTermsMonthly || 'Full monthly fee payable in advance each cycle',
      extraTerms: q.extraTerms || companyDocs?.extraTerms || '',
      customTerms: getQuotationTerms(q, companyDocs),
      adBudget: q.adBudget || 0,
      adBudgetPct: q.adBudgetPct || 15,
      adBudgetFixed: q.adBudgetFixed || 0,
      adBudgetOverride: q.adBudgetOverride || false,
      adBudgetBillThrough: q.adBudgetBillThrough || false,
      customSubtotal: q.customSubtotal || null,
      items: (q.items && q.items.length > 0) ? q.items : legacyItems,
    })
    setTemplateId((q as any).template_id || (q as any).templateId || companyDocs?.defaultTemplateIds?.Quotation || companyDocs?.defaultTemplateId || 'modern')
  }

  function toggleSvc(id: string) {
    setForm(f => ({ ...f, selectedIds: f.selectedIds.includes(id) ? f.selectedIds.filter(x => x !== id) : [...f.selectedIds, id] }))
  }

  function buildQuotationPdfPayload(
    data: Quote,
    svcIds: string[],
    disc: number,
    gst: number,
    title: string,
    docId: string,
    paymentScheduleId?: string
  ) {
    const svcs = servicesData.filter(s => svcIds.includes(s.id))

    let sub = 0
    let dAmt = 0
    let tot = 0
    const pdfItems: any[] = []

    if (data.items && data.items.length > 0) {
      const lineItemsSubtotal = data.items.reduce((sum: number, item: any) => sum + (Number(item.unit_price) * Number(item.quantity || 1)), 0)
      const lineItemsDiscount = data.items.reduce((sum: number, item: any) => sum + Number(item.discount || 0), 0)

      sub = lineItemsSubtotal
      dAmt = lineItemsDiscount + roundToTwo((lineItemsSubtotal - lineItemsDiscount) * disc / 100)
      const afterOverallDisc = sub - dAmt
      const gAmt = roundToTwo(afterOverallDisc * gst / 100)
      tot = afterOverallDisc + gAmt

      data.items.forEach((item: any) => {
        const qty = Number(item.quantity) || 1
        const unitVal = Number(item.unit_price) || 0
        pdfItems.push({
          serviceName: item.service_name,
          finalPrice: unitVal,
          discount:Number(item.discount)||0,
          price: unitVal,
          quantity: qty,
          category: 'Service',
          timeline: 'As per SOW',
          pricing_model: servicesData.find(s=>s.id===item.service_id)?.model || 'fixed',
          deliverables: item.description ? item.description.split('\n').filter((d: string) => d.trim().length > 0) : [],
          tax: Number(item.tax) || 0
        })
      })
    } else {
      const adBudgetFee = data.adBudgetOverride
        ? (data.adBudgetFixed || 0)
        : roundToTwo((data.adBudget || 0) * ((data.adBudgetPct || 15) / 100))

      const totalMinPrice = svcs.reduce((sum, s) => {
        const base = s.priceMin !== undefined ? s.priceMin : s.price
        return sum + (s.catId === '3' ? base + adBudgetFee : base)
      }, 0)
      const totalMaxPrice = svcs.reduce((sum, s) => {
        const base = s.priceMax !== undefined ? s.priceMax : s.price
        return sum + (s.catId === '3' ? base + adBudgetFee : base)
      }, 0)
      const hasRange = totalMaxPrice > totalMinPrice

      const adjustedSvcs = svcs.map(s => {
        let adjPrice = s.price
        if (hasRange && data.customSubtotal !== undefined && data.customSubtotal !== null && totalMaxPrice > totalMinPrice) {
          const minP = s.priceMin !== undefined ? s.priceMin : s.price
          const maxP = s.priceMax !== undefined ? s.priceMax : s.price
          const ratio = (data.customSubtotal - totalMinPrice) / (totalMaxPrice - totalMinPrice)
          adjPrice = roundToTwo(minP + ratio * (maxP - minP))
        }
        return { ...s, price: adjPrice }
      })

      const computedSub = (data.customSubtotal !== undefined && data.customSubtotal !== null)
        ? data.customSubtotal
        : adjustedSvcs.reduce((sum, s) => {
            if (s.catId === '3') {
              return sum + s.price + adBudgetFee
            }
            return sum + s.price
          }, 0)

      sub = computedSub + (data.adBudgetBillThrough ? (data.adBudget || 0) : 0)
      dAmt = roundToTwo(sub * disc / 100)
      const aft = sub - dAmt
      const gAmt = roundToTwo(aft * gst / 100)
      tot = aft + gAmt

      adjustedSvcs.forEach(s => {
        if (s.catId === '3') {
          pdfItems.push({
            serviceName: `${s.name} - Setup Cost`,
            finalPrice: s.price,
            price: s.price,
            quantity: 1,
            category: s.category,
            timeline: s.timeline,
            pricing_model: 'fixed',
            deliverables: [`Campaign structure setup and onboarding for ${s.name}`],
            tax: roundToTwo(s.price * gst / 100)
          })
          pdfItems.push({
            serviceName: `${s.name} - Monthly Service Fee`,
            finalPrice: adBudgetFee,
            price: adBudgetFee,
            quantity: 1,
            category: s.category,
            timeline: s.timeline,
            pricing_model: 'monthly',
            deliverables: s.deliverables,
            tax: roundToTwo(adBudgetFee * gst / 100)
          })
        } else {
          pdfItems.push({
            serviceName: s.name,
            finalPrice: s.price,
            price: s.price,
            quantity: 1,
            category: s.category,
            timeline: s.timeline,
            pricing_model: s.model,
            deliverables: s.deliverables,
            tax: roundToTwo(s.price * gst / 100)
          })
        }
      })

      if (data.adBudgetBillThrough && data.adBudget && data.adBudget > 0) {
        pdfItems.push({
          serviceName: "Ad Budget (Paid Ads Spend)",
          finalPrice: data.adBudget,
          price: data.adBudget,
          quantity: 1,
          category: "Ad Spend",
          timeline: "Monthly",
          pricing_model: "monthly",
          deliverables: ["Advertising spend budget on Google/Meta networks"]
        })
      }
    }

    return {
      docType: 'Quotation',
      docNumber: docId,
      date: data.created || new Date().toISOString().slice(0, 10),
      validUntil: data.valid || '',
      status: data.status,
      templateId: data.template_id || templateId,
      clientName: data.contact || data.client,
      projectTitle: title || `Quotation - ${data.client}`,
      companyName: data.client,
      clientInfo: { business: data.businessType, industry: data.industry, mobile: data.phone, gst: data.gst, email: data.email, address: data.clientAddress },
      templateFields: {
        issueDate: data.created || '', validUntil: data.valid || '', validityDays: data.validityDays ?? '',
        industry: data.industry || '', businessType: data.businessType || '', projectId: data.projectId || '',
        paymentTermsOneTime: data.paymentTermsOneTime || '', paymentTermsMonthly: data.paymentTermsMonthly || '',
        notes: data.notes || '',
      },
      content: buildContentBody(data, svcs),
      items: pdfItems,
      subtotal: sub,
      discountTotal: dAmt,
      grandTotal: tot,
      fullProjectTotal: tot,
      fullSubtotal: sub,
      paymentScheduleObj: paymentScheduleId ? paymentSchedules.find(p => p.id === paymentScheduleId) : null,
      adBudget: data.adBudget,
      adBudgetPct: data.adBudgetPct,
      adBudgetFixed: data.adBudgetFixed,
      adBudgetOverride: data.adBudgetOverride,
      adBudgetBillThrough: data.adBudgetBillThrough,
      docsSettings: {
        gstRate: String(gst),
        quotationValidity: String(data.validityDays !== undefined && data.validityDays !== null ? data.validityDays : (companyDocs?.quotationValidity || '14')),
        paymentTermsOneTime: data.paymentTermsOneTime || companyDocs?.paymentTermsOneTime || '30% at kickoff, 20% midway and 50% at handover',
        paymentTermsMonthly: data.paymentTermsMonthly || companyDocs?.paymentTermsMonthly || 'Full monthly fee payable in advance each cycle',
        extraTerms: data.extraTerms || companyDocs?.extraTerms || '',
        customTerms: data.customTerms || getQuotationTerms(data, companyDocs),
      },
    }
  }

  async function buildAndDownloadPdf(data: Quote, svcIds: string[], disc: number, gst: number, title: string, docId: string, paymentScheduleId?: string, isPreview: boolean = false, forceClientSide: boolean = false) {
    const payload = buildQuotationPdfPayload(data, svcIds, disc, gst, title, docId, paymentScheduleId)
    if (forceClientSide) {
      const customResult = await renderUploadedTemplate('Quotation', payload, !isPreview)
      if (customResult) return customResult
    }
    if (!forceClientSide) {
      const signedAt = (data as any).signed_at
      const cacheBuster = buildQuoteCacheBuster(data.status, signedAt)
      const res = await fetchStaffPdf(`/api/document-pdf?id=${data.id}&type=Quotation&v=${cacheBuster}`, { cache: 'no-store' })
      if (!res.ok) { const e = await res.json().catch(() => ({})); throw new Error(e.error || 'PDF failed') }
      const blob = await res.blob()
      const url = URL.createObjectURL(blob)
      if (isPreview) return url
      const a = document.createElement('a'); a.href = url
      a.download = `Quotation_${docId}_${data.client.replace(/\s+/g, '_')}.pdf`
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
    a.download = `Quotation_${docId}_${data.client.replace(/\s+/g, '_')}.pdf`
    document.body.appendChild(a); a.click(); document.body.removeChild(a)
    setTimeout(() => URL.revokeObjectURL(url), 1000)
    return url
  }

  useAdminDocumentPreview(quotes, previewSourceState, handlePreview)

  async function handlePreview(q: Quote) {
    try {
      await openPreview(q, () => buildAndDownloadPdf(q, q.serviceIds, q.discountPct, q.gstPct, q.projectTitle, q.docId, (q as any).paymentScheduleId, true))
    } catch (e: any) {
      toast({ title: 'Preview failed', description: e.message, variant: 'destructive' })
    }
  }

  async function handleDownload(q: Quote) {
    setDownloadingId(q.id)
    try {
      const result = await buildAndDownloadPdf(q, q.serviceIds, q.discountPct, q.gstPct, q.projectTitle, q.docId, (q as any).paymentScheduleId)
      toast({ title: result === 'print' ? 'Print dialog opened' : `✅ ${q.docId} downloaded`, description: result === 'print' ? 'Choose “Save as PDF” in the print dialog to keep this uploaded design.' : undefined })
    } catch (e: any) { toast({ title: 'Download failed', description: e.message, variant: 'destructive' }) }
    finally { setDownloadingId(null) }
  }

  async function handleGenerate() {
    if (!form.client) { toast({ title: 'Company name required', variant: 'destructive' }); return }
    if (!form.items?.length && form.selectedIds.length === 0) { toast({ title: 'Select at least one service', variant: 'destructive' }); return }
    setGenerating(true)
    try {
      const docId = generateDocId(String(companyDocs?.quotationPrefix || 'NG-QUO').trim().replace(/-+$/, ''))
      const createdDate = form.issueDate || new Date().toISOString().slice(0,10)
      const validDate = form.validUntil || offsetQuoteDateIso(Number(form.validityDays || 14))
      const newQ: Quote = {
        id: nextQuoteId(),
        docId, 
        client: form.client, 
        contact: form.contact, 
        email: form.email, 
        phone: form.phone, 
        clientAddress: form.clientAddress,
        businessType: form.businessType, 
        industry: form.industry, 
        gst: form.gst, 
        projectTitle: form.projectTitle, 
        projectId: form.projectId,
        serviceIds: form.selectedIds, 
        discountPct: form.discountPct, 
        gstPct: form.gstPct, 
        notes: form.notes, 
        amount: grandTotal, 
        status: 'draft', 
        template_id: templateId,
        created: createdDate, 
        valid: validDate, 
        history: [{ date: new Date().toISOString().split('T')[0], action: 'Document generated', canDownload: true }], 
        paymentScheduleId: form.paymentScheduleId,
        validityDays: form.validityDays,
        paymentTermsOneTime: form.paymentTermsOneTime,
        paymentTermsMonthly: form.paymentTermsMonthly,
        extraTerms: form.extraTerms,
        customTerms: form.customTerms,
        adBudget: form.adBudget,
        adBudgetPct: form.adBudgetPct,
        adBudgetFixed: form.adBudgetFixed,
        adBudgetOverride: form.adBudgetOverride,
        adBudgetBillThrough: form.adBudgetBillThrough,
        customSubtotal: form.customSubtotal,
        items: form.items || [],
      } as any

      if (isSupabaseConfigured()) {
        try {
          const { error } = await supabase.from('quotations').insert([{
            id: newQ.id,
            doc_id: newQ.docId,
            client: newQ.client,
            contact: newQ.contact,
            email: newQ.email,
            phone: newQ.phone,
            client_address: newQ.clientAddress,
            business_type: newQ.businessType,
            industry: newQ.industry,
            gst: newQ.gst,
            project_title: newQ.projectTitle,
            project_id: newQ.projectId || null,
            service_ids: newQ.serviceIds,
            discount_pct: newQ.discountPct,
            gst_pct: newQ.gstPct,
            notes: newQ.notes,
            amount: newQ.amount,
            status: newQ.status,
            created: newQ.created,
            valid: newQ.valid,
            history: newQ.history,
            payment_schedule_id: form.paymentScheduleId,
            validity_days: form.validityDays,
            payment_terms_one_time: form.paymentTermsOneTime,
            payment_terms_monthly: form.paymentTermsMonthly,
            extra_terms: form.extraTerms,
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
            toast({ title: 'Error generating quotation', description: error.message, variant: 'destructive' })
            setGenerating(false)
            return
          }

          if (form.items && form.items.length > 0) {
            const {error:itemsErr} = await supabase.from('quotation_items').insert(
              form.items.map((item, idx) => ({
                quotation_id: newQ.id,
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
            if(itemsErr){
              const cleanup=await supabase.from('quotations').delete().eq('id',newQ.id).eq('status','draft').select('id').maybeSingle()
              const failedCleanup=cleanup.error||!cleanup.data
              toast({title:failedCleanup?'Quotation draft needs review':'Quotation draft not saved',description:failedCleanup?`${docId} may be missing items. Review it before sharing.`:itemsErr.message,variant:'destructive'})
              return
            }
          }
        } catch (err: any) {
          toast({ title: 'Database Error', description: err.message, variant: 'destructive' })
          setGenerating(false)
          return
        }
      }

      const updatedQuotes = [newQ, ...quotes]
      setQuotes(updatedQuotes)
      setCachedData('quotations', { quotes: updatedQuotes, servicesData, paymentSchedules, companyDocs })
      invalidateCache('dashboard')
      setShowCreate(false)
      setForm(blankForm(companyDocs))
      toast({ title: 'Quotation draft saved', description: docId })
      void handlePreview(newQ)
    } catch (e: any) { toast({ title: 'PDF Error', description: e.message, variant: 'destructive' }) }
    finally { setGenerating(false) }
  }


  async function handleSaveEdit() {
    if (!editQuote) return
    setGenerating(true)
    const updatedHistory = [...editQuote.history, { date: new Date().toISOString().split('T')[0], action: 'Document updated', canDownload: true }]
    const updated = { 
      ...editQuote,
      template_id:templateId,
      created: form.issueDate,
      valid: form.validUntil,
      client: form.client, 
      contact: form.contact, 
      email: form.email, 
      phone: form.phone, 
      clientAddress: form.clientAddress,
      businessType: form.businessType, 
      industry: form.industry, 
      gst: form.gst, 
      projectTitle: form.projectTitle, 
      projectId: form.projectId,
      serviceIds: form.selectedIds, 
      discountPct: form.discountPct, 
      gstPct: form.gstPct, 
      notes: form.notes, 
      amount: grandTotal, 
      history: updatedHistory, 
      paymentScheduleId: form.paymentScheduleId,
      validityDays: form.validityDays,
      paymentTermsOneTime: form.paymentTermsOneTime,
      paymentTermsMonthly: form.paymentTermsMonthly,
      extraTerms: form.extraTerms,
      customTerms: form.customTerms,
      adBudget: form.adBudget,
      adBudgetPct: form.adBudgetPct,
      adBudgetFixed: form.adBudgetFixed,
      adBudgetOverride: form.adBudgetOverride,
      adBudgetBillThrough: form.adBudgetBillThrough,
      customSubtotal: form.customSubtotal,
      items: form.items || [],
    } as any

    if (isSupabaseConfigured()) {
      try {
        const { error } = await supabase.from('quotations').update({
            client: updated.client,
            contact: updated.contact,
            email: updated.email,
            phone: updated.phone,
            client_address: updated.clientAddress,
            business_type: updated.businessType,
            industry: updated.industry,
            gst: updated.gst,
            project_title: updated.projectTitle,
            project_id: updated.projectId || null,
            service_ids: updated.serviceIds,
            discount_pct: updated.discountPct,
            gst_pct: updated.gstPct,
            notes: updated.notes,
            amount: updated.amount,
            created: updated.created,
            valid: updated.valid,
            history: updated.history,
            payment_schedule_id: form.paymentScheduleId,
            validity_days: form.validityDays,
            payment_terms_one_time: form.paymentTermsOneTime,
            payment_terms_monthly: form.paymentTermsMonthly,
            extra_terms: form.extraTerms,
            custom_terms: form.customTerms,
            ad_budget: form.adBudget,
            ad_budget_pct: form.adBudgetPct,
            ad_budget_fixed: form.adBudgetFixed,
            ad_budget_override: form.adBudgetOverride,
            ad_budget_bill_through: form.adBudgetBillThrough,
            custom_subtotal: form.customSubtotal,
            template_id: templateId,
          }).eq('id', editQuote.id)
        if (error) throw error
        const {error: deleteError} = await supabase.from('quotation_items').delete().eq('quotation_id', editQuote.id)
        if (deleteError) throw deleteError

        if (form.items && form.items.length > 0) {
          const {error: itemsErr} = await supabase.from('quotation_items').insert(
            form.items.map((item, idx) => ({
              quotation_id: editQuote.id,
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

    const updatedQuotes = quotes.map(q => q.id === editQuote.id ? updated : q)
    setQuotes(updatedQuotes)
    setCachedData('quotations', { quotes: updatedQuotes, servicesData, paymentSchedules, companyDocs })
    invalidateCache('dashboard')
    setEditQuote(null)
    setForm(blankForm(companyDocs))
    toast({ title: '✅ Quotation updated' })
    setGenerating(false)
  }


  async function handleDelete() {
    if (!deleteId) return
    if (isSupabaseConfigured()) {
      try {
        const { error } = await supabase.from('quotations').delete().eq('id', deleteId)
        if (error) {
          toast({ title: 'Error deleting quotation', description: error.message, variant: 'destructive' })
          return
        }
      } catch (err: any) {
        toast({ title: 'Database Error', description: err.message, variant: 'destructive' })
        return
      }
    }
    const updatedQuotes = quotes.filter(q => q.id !== deleteId)
    setQuotes(updatedQuotes)
    setCachedData('quotations', { quotes: updatedQuotes, servicesData })
    invalidateCache('dashboard')
    setDeleteId(null)
    toast({ title: 'Quotation deleted' })
  }


  async function updateStatus(id: string, status: string) {
    const match = quotes.find(q => q.id === id)
    if (!match) return
    const updatedHistory = [...match.history, { date: new Date().toISOString().split('T')[0], action: `Status changed to ${STATUS_LABELS[status]}` }]

    const prevQuotes = quotes
    const updatedQuotes = quotes.map(q => q.id === id ? { ...q, status, history: updatedHistory } : q)
    setQuotes(updatedQuotes)
    setCachedData('quotations', { quotes: updatedQuotes, servicesData, paymentSchedules, companyDocs })
    invalidateCache('dashboard')

    if (isSupabaseConfigured()) {
      try {
        const { error, data } = await supabase.from('quotations').update({
          status,
          history: updatedHistory
        }).eq('id', id).select('id').maybeSingle()
        if (error || !data) {
          setQuotes(prevQuotes)
          setCachedData('quotations', { quotes: prevQuotes, servicesData, paymentSchedules, companyDocs })
          toast({ title: 'Error updating status', description: error?.message || 'No change was saved.', variant: 'destructive' })
        }
      } catch (err: any) {
        setQuotes(prevQuotes)
        setCachedData('quotations', { quotes: prevQuotes, servicesData, paymentSchedules, companyDocs })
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
        updates = await publishDocumentEdition('Quotation', id)
      } else {
        requireSavedRow(await supabase
          .from('quotations')
          .update(updates)
          .eq('id', id).select('id').maybeSingle())
      }
    }

    const updatedQuotes = quotes.map(q => q.id === id ? { ...q, ...updates } : q)
    setQuotes(updatedQuotes)
    setCachedData('quotations', { quotes: updatedQuotes, servicesData, paymentSchedules, companyDocs })
    invalidateCache('dashboard')

    // 🔔 Push notification to client when document is published/republished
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
              title: action === 'publish' ? '📄 New Quotation Shared' : '📄 Quotation Updated',
              body: `${publishDoc.projectTitle || 'A quotation'} has been ${action === 'publish' ? 'shared' : 'updated'} in your portal. Tap to review.`,
              url: '/client/dashboard',
              type: 'document',
              tag: `quotation-${id}`,
            }
          })
        }).catch(console.warn)
      }
    }
  }


  return (
    <div className="space-y-6">
      <PageHeader
        title="Quotations"
        description="Generate and manage client quotation proposals."
        breadcrumbs={[
          { label: 'Dashboard', href: '/dashboard' },
          { label: 'Documents', href: '/documents' },
          { label: 'Quotations' }
        ]}
        primaryAction={{
          label: 'New Quotation',
          onClick: () => { setForm(blankForm(companyDocs)); setTemplateId(draftTemplate('Quotation', companyDocs?.defaultTemplateIds?.Quotation || companyDocs?.defaultTemplateId)); setShowCreate(true); setShowPreviewPanel(true) },
          icon: Plus,
          variant: 'gold'
        }}
      />

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2 sm:gap-4">
        {[{ l: 'Total', v: quotes.length }, { l: 'Draft', v: quotes.filter(q=>q.status==='draft').length }, { l: 'Sent', v: quotes.filter(q=>q.status==='sent').length }, { l: 'Approved', v: quotes.filter(q=>q.status==='approved').length }].map(s => (
          <Card key={s.l}><CardContent className="p-4"><p className="text-xs text-muted-foreground">{s.l}</p><p className="text-2xl font-bold mt-1">{s.v}</p></CardContent></Card>
        ))}
      </div>

      <DataTable
        compact={row => ({ title: row.docId, subtitle: row.client, value: row.amount > 0 ? formatCurrency(row.amount) : '–', status: documentStatusLabel(row.displayStatus) })}
        tabletColumns={['docId', 'client', 'amount', 'displayStatus', 'actions']}
        data={quotes.map(row => ({ ...row, displayStatus: documentStatus('Quotation', row) }))}
        columns={columns}
        searchPlaceholder="Search quotations by client, contact, or ID..."
        searchKeys={['client', 'contact', 'docId']}
        exportFileName="quotations"
        initialSearch={searchParams.get('search') || searchParams.get('client') || ''}
        savedFiltersKey="quotations"
        enableBulkSelect={true}
        bulkActions={[
          { label: 'Delete Selected', action: 'delete', variant: 'destructive', icon: Trash2 },
          { label: 'Mark Approved', action: 'status_approved', icon: FileText },

        ]}
        onBulkAction={handleBulkAction}
        filterDefs={[
          {
            key: 'displayStatus',
            label: 'Status',
            options: Array.from(new Set(quotes.map(row => documentStatus('Quotation', row)))).sort().map(s => ({ label: documentStatusLabel(s), value: s }))
          }
        ]}
        emptyTitle="No quotations found"
        emptyDescription="Create your first quotation or adjust your filters."
        emptyIcon={FileText}
        emptyAction={{ label: 'New Quotation', onClick: () => { setForm(blankForm(companyDocs)); setTemplateId(draftTemplate('Quotation', companyDocs?.defaultTemplateIds?.Quotation || companyDocs?.defaultTemplateId)); setShowCreate(true); setShowPreviewPanel(true) }, icon: Plus }}
      />

      {/* Create Drawer - split layout with live preview */}
      <Drawer
        isOpen={showCreate}
        onClose={() => { setShowCreate(false); setForm(blankForm(companyDocs)); setShowPreviewPanel(false) }}
        title="Create New Quotation"
        description="Choose a template, fill in client and service details."
        widthClass="max-w-7xl"
        footer={
          <>
            <Button variant="outline" size="sm" onClick={() => setShowPreviewPanel(v => !v)} className="gap-1.5 sm:mr-auto">
              <Eye className="h-3.5 w-3.5" />
              {showPreviewPanel ? 'Hide Preview' : 'Show Preview'}
            </Button>
            <Button variant="outline" size="sm" onClick={() => { setShowCreate(false); setForm(blankForm(companyDocs)) }}>Cancel</Button>
            <Button variant="gold" size="sm" onClick={handleGenerate} disabled={generating}>
              {generating ? <><Loader2 className="h-4 w-4 animate-spin mr-1.5" />Generating...</> : 'Generate PDF'}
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
                category="Quotation"
                value={templateId}
                onChange={setTemplateId}
                onPreview={async (id) => {
                  const hasItems = (form.items && form.items.length > 0) || selSvcs.length > 0
                  const previewItems = (form.items && form.items.length > 0)
                    ? form.items.map((it: any) => ({
                        serviceName: it.service_name,
                        discount: Number(it.discount) || 0,
                        pricing_model: servicesData.find(s=>s.id===it.service_id)?.model,
                        finalPrice: Number(it.unit_price) || 0,
                        quantity: Number(it.quantity) || 1,
                        deliverables: it.description ? it.description.split('\n').filter(Boolean) : [],
                      }))
                    : selSvcs.length > 0
                      ? selSvcs.map((s) => ({ serviceName: s.name, finalPrice: s.price, pricing_model:s.model, quantity: 1, deliverables: s.deliverables || [] }))
                      : [{ serviceName: 'Digital Strategy & Web Platform Development', finalPrice: 45000, quantity: 1, deliverables: ['UI/UX Architecture & Design System', 'Full-Stack Implementation & QA'] }]
                  const pSub = hasItems ? subtotal : 45000
                  const pDisc = hasItems ? discAmt : 0
                  const pGstRate = resolveGstRate(form.gstPct, 0)
                  const pTot = hasItems ? grandTotal : Math.round(45000 * (1 + pGstRate / 100) * 100) / 100
                  const previewPayload = {
                    docType: 'Quotation' as const,
                    docNumber: 'PREVIEW-QUO',
                    date: form.issueDate,
                    validUntil: form.validUntil,
                    templateId: id,
                    clientName: form.contact || form.client || 'Preview Client',
                    projectTitle: form.projectTitle || 'Quotation Preview',
                    companyName: form.client || 'Preview Company',
                    clientInfo: { business: form.businessType || 'Enterprise', industry: form.industry, mobile: form.phone, email: form.email, gst: form.gst, address: form.clientAddress },
                    items: previewItems,
                    templateFields:{notes:form.notes},
                    paymentScheduleObj: paymentSchedules.find(schedule => schedule.id === form.paymentScheduleId) || null,
                    adBudget:form.adBudget,adBudgetBillThrough:form.adBudgetBillThrough,
                    subtotal: pSub,
                    discountTotal: pDisc,
                    grandTotal: pTot,
                    docsSettings: {
                      gstRate: String(pGstRate),
                      quotationValidity: String(form.validityDays || companyDocs?.quotationValidity || '14'),
                      paymentTermsOneTime: form.paymentTermsOneTime || companyDocs?.paymentTermsOneTime,
                      customTerms: form.customTerms || getQuotationTerms(form, companyDocs),
                    },
                  }
                  try {
                    await openPreview({ ...form, docId: 'PREVIEW-QUO', id: 'preview' } as any, async () => {
                      const customUrl = await renderUploadedTemplate('Quotation', previewPayload, false)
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
            <FormBody form={form} setForm={setForm} allSvcs={servicesData} selSvcs={selSvcs} subtotal={subtotal} discAmt={discAmt} gstAmt={gstAmt} grandTotal={grandTotal} toggleSvc={toggleSvc} paymentSchedules={paymentSchedules} handleCustomSubtotalChange={handleCustomSubtotalChange} />
          </div>
          {/* Right: Live Preview */}
          {showPreviewPanel && (
            <div className="order-first h-[62dvh] min-w-0 lg:sticky lg:top-4 lg:order-last lg:h-[calc(100dvh-13rem)]">
              <LivePreviewPanel brand={previewBrand}
                payload={form.client ? {
                  docType: 'Quotation',
                  paymentScheduleObj: paymentSchedules.find(schedule => schedule.id === form.paymentScheduleId) || null,
                  docNumber: 'DRAFT-QUO',
                  adBudget:form.adBudget,adBudgetBillThrough:form.adBudgetBillThrough,
                  date: form.issueDate,
                  validUntil: form.validUntil,
                  templateId,
                  clientName: form.contact || form.client,
                  projectTitle: form.projectTitle || `Quotation - ${form.client}`,
                  companyName: form.client,
                  clientInfo: { business: form.businessType, industry: form.industry, mobile: form.phone, email: form.email, gst: form.gst, address: form.clientAddress },
                  items: (form.items && form.items.length > 0)
                    ? form.items.map((it: any) => ({
                        serviceName: it.service_name,
                        discount: Number(it.discount) || 0,
                        pricing_model: servicesData.find(s=>s.id===it.service_id)?.model,
                        finalPrice: Number(it.unit_price) || 0,
                        quantity: Number(it.quantity) || 1,
                        deliverables: it.description ? it.description.split('\n').filter(Boolean) : [],
                      }))
                    : selSvcs.map((s) => ({ serviceName: s.name, finalPrice: s.price, pricing_model:s.model, quantity: 1, deliverables: s.deliverables || [] })),
                  subtotal,
                  discountTotal: discAmt,
                  grandTotal,
                  templateFields: {
                    issueDate: form.issueDate || '', validUntil: form.validUntil || '', validityDays: form.validityDays ?? '',
                    industry: form.industry || '', businessType: form.businessType || '', projectId: form.projectId || '',
                    paymentTermsOneTime: form.paymentTermsOneTime || '', paymentTermsMonthly: form.paymentTermsMonthly || '',
                    notes: form.notes || '',
                  },
                  docsSettings: {
                    gstRate: String(form.gstPct),
                    quotationValidity: String(form.validityDays || companyDocs?.quotationValidity || '14'),
                    paymentTermsOneTime: form.paymentTermsOneTime,
                    customTerms: form.customTerms || getQuotationTerms(form, companyDocs),
                  },
                } : null}
                visible
              />
            </div>
          )}
        </div>
      </Drawer>

      {/* Edit Drawer */}
      <Drawer
        isOpen={!!editQuote}
        onClose={() => { setEditQuote(null); setForm(blankForm(companyDocs)) }}
        title={`Edit Quotation ${editQuote?.docId}`}
        description="Update service breakdown, pricing details, validity, and notes."
        widthClass="max-w-3xl"
        footer={
          <>
            <Button variant="outline" size="sm" onClick={() => { setEditQuote(null); setForm(blankForm(companyDocs)) }} disabled={generating}>Cancel</Button>
            <Button variant="gold" size="sm" onClick={handleSaveEdit} disabled={generating} className="gap-1.5">
              {generating ? <><Loader2 className="h-4 w-4 animate-spin" />Saving...</> : 'Save Changes'}
            </Button>
          </>
        }
      >
        <TemplateSelector category="Quotation" value={templateId} onChange={setTemplateId} />
        <FormBody form={form} setForm={setForm} allSvcs={servicesData} selSvcs={selSvcs} subtotal={subtotal} discAmt={discAmt} gstAmt={gstAmt} grandTotal={grandTotal} toggleSvc={toggleSvc} paymentSchedules={paymentSchedules} handleCustomSubtotalChange={handleCustomSubtotalChange} />
      </Drawer>

      {/* Delete Confirmation */}
      <DeleteDialog
        isOpen={!!deleteId}
        onClose={() => setDeleteId(null)}
        title="Delete Quotation?"
        description="This action cannot be undone. This will permanently delete the quotation reference."
        confirmLabel="Delete Quotation"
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
              const revEntry = (historyDoc as any).history?.slice().reverse().find((h: any) => h.action.startsWith('Client requested changes'))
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
                    void downloadDocumentEdition('Quotation',historyDoc.id,historyDoc.docId,h.edition!).catch(error=>toast({title:'Could not download this PDF edition',description:error.message,variant:'destructive'}))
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
        initialEmail={shareDoc ? quotes.find(q => q.id === shareDoc.id)?.email || '' : ''}
        initialSubject={shareDoc ? (() => {
          const q = quotes.find(x => x.id === shareDoc.id)
          if (!q) return ''
          const isApproved = q.status === 'accepted' || q.status === 'approved'
          return isApproved
            ? `Approved Quotation: ${q.projectTitle || q.docId}`
            : `Quotation Proposal: ${q.projectTitle || q.docId}`
        })() : ''}
        initialMessage={shareDoc ? (() => {
          const q = quotes.find(x => x.id === shareDoc.id)
          if (!q) return ''
          const isApproved = q.status === 'accepted' || q.status === 'approved'
          return isApproved
            ? `Dear ${q.client},\n\nThank you! Please find attached your approved quotation for "${q.projectTitle || 'Services'}" (${q.docId}).\n\nTotal Approved Amount: ${formatCurrency(q.amount)}\n\nBest regards,\nNetgain Team`
            : `Dear ${q.client},\n\nWe are pleased to share our quotation proposal for the project "${q.projectTitle || 'Services'}" (${q.docId}).\n\nTotal Estimated Amount: ${formatCurrency(q.amount)}\n\nYou can view and download all documents in your client vault.\n\nBest regards,\nNetgain Team`
        })() : ''}
        initialPhone={shareDoc ? quotes.find(q => q.id === shareDoc.id)?.phone || '' : ''}
        initialWhatsappMessage={shareDoc ? (() => {
          const q = quotes.find(x => x.id === shareDoc.id)
          if (!q) return ''
          const isApproved = q.status === 'accepted' || q.status === 'approved'
          return isApproved
            ? `Dear ${q.client}, please find attached your approved quotation ${q.docId} for "${q.projectTitle || 'Services'}" - Total: ${formatCurrency(q.amount)}. - Netgain Team`
            : `Dear ${q.client}, please find attached your quotation ${q.docId} for "${q.projectTitle || 'Services'}" - Total: ${formatCurrency(q.amount)}. - Netgain Team`
        })() : ''}
        onSend={async (methods, emailDetails, whatsappDetails) => {
          if (!shareDoc) return

          const quoteObj = quotes.find(q => q.id === shareDoc.id)
          if (!quoteObj) throw new Error('Quotation not found')

          const isApproved = quoteObj.status === 'accepted' || quoteObj.status === 'approved'
          const { data: { session } } = await supabase.auth.getSession()
          const token = session?.access_token
          const headers: Record<string, string> = { 'Content-Type': 'application/json' }
          if (token) {
            headers['Authorization'] = `Bearer ${token}`
          }

          const sharedPdfFilename = `Quotation_${quoteObj.docId}_${quoteObj.client.replace(/\s+/g, '_')}.pdf`
          const sharedPdfPayload = (methods.includes('email') || methods.includes('whatsapp'))
            ? buildQuotationPdfPayload(
                quoteObj,
                quoteObj.serviceIds,
                quoteObj.discountPct,
                quoteObj.gstPct,
                quoteObj.projectTitle,
                quoteObj.docId,
                (quoteObj as any).paymentScheduleId
              )
            : undefined

          let sentHistory = [...(quoteObj.history || [])]
          for (const method of methods) {
            let recipient = ''
            let message = ''
            let subject = ''
            const pdfPayload = (method === 'email' || method === 'whatsapp') ? sharedPdfPayload : undefined

            if (method === 'email') {
              recipient = emailDetails?.recipient || quoteObj.email
              subject = emailDetails?.subject || (isApproved ? `Approved Quotation: ${quoteObj.projectTitle || quoteObj.docId}` : `Quotation Proposal: ${quoteObj.projectTitle || quoteObj.docId}`)
              message = emailDetails?.message || (isApproved
                ? `Dear ${quoteObj.client},\n\nThank you! Please find attached your approved quotation for "${quoteObj.projectTitle || 'Services'}" (${quoteObj.docId}).\n\nTotal Approved Amount: ${formatCurrency(quoteObj.amount)}\n\nBest regards,\nNetgain Team`
                : `Dear ${quoteObj.client},\n\nWe are pleased to share our quotation proposal for the project "${quoteObj.projectTitle || 'Services'}" (${quoteObj.docId}).\n\nTotal Estimated Amount: ${formatCurrency(quoteObj.amount)}\n\nYou can view and download all documents in your client vault.\n\nBest regards,\nNetgain Team`)
            } else if (method === 'whatsapp') {
              recipient = whatsappDetails?.recipient || quoteObj.phone
              message = whatsappDetails?.message || (isApproved
                ? `Dear ${quoteObj.client}, please find attached your approved quotation ${quoteObj.docId} for "${quoteObj.projectTitle || 'Services'}" - Total: ${formatCurrency(quoteObj.amount)}. - Netgain Team`
                : `Dear ${quoteObj.client}, please find attached your quotation ${quoteObj.docId} for "${quoteObj.projectTitle || 'Services'}" - Total: ${formatCurrency(quoteObj.amount)}. - Netgain Team`)
            } else if (method === 'sms') {
              recipient = quoteObj.phone
              message = `Dear ${quoteObj.client}, here is your quotation ${quoteObj.docId} for "${quoteObj.projectTitle || 'Services'}" - Total: ${formatCurrency(quoteObj.amount)}. Netgain Team`
            }

            if (!recipient) {
              throw new Error(`Recipient contact details not found for ${method}`)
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
              const saved = await supabase.from('quotations').update({ history: sentHistory }).eq('id', shareDoc.id).select('id').maybeSingle()
              if (saved.error || !saved.data) toast({ title: 'Sent, but document history could not be saved', variant: 'destructive' })
            }
          }

        }}
      />

      <PublishDialog
        open={!!publishDoc}
        onOpenChange={(open) => !open && setPublishDoc(null)}
        docTitle={publishDoc?.projectTitle || publishDoc?.docId || ''}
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
        filename={['Quotation', previewDoc?.docId, previewDoc?.client].filter(Boolean).join('_').replace(/\s+/g, '_') + '.pdf'}
        onDownload={() => { if (previewDoc && previewDoc.id !== 'preview') handleDownload(previewDoc) }}
        actions={previewDoc && previewDoc.id !== 'preview' ? (
          <>
            <Button size="sm" variant="outline" asChild>
              <Link href={`/documents/sow?fromQuotation=${encodeURIComponent(previewDoc.id)}`}>Create SOW</Link>
            </Button>
          <Button size="sm" variant="outline" asChild>
            <Link href={`/documents/invoices?fromQuotation=${encodeURIComponent(previewDoc.id)}`}>Create invoice draft</Link>
          </Button>
          </>
        ) : undefined}

        title={`Quotation - ${previewDoc?.client || ''}`}
        subTitle={previewDoc?.docId || ''}
        blobUrl={previewBlobUrl}
        loading={previewLoading}
      />

      <ConfirmDialog />
    </div>
  )
}

function buildContentBody(q: Quote, svcs: any[]) {
  const parts = [
    '## Why Netgain?',
    'We are a full-service digital growth agency specializing in high-converting digital experiences, data-driven marketing, and automation for modern businesses.',
  ]

  if (q.items && q.items.length > 0) {
    const servicesPart = [
      '## Service Breakdown',
      ...q.items.flatMap((item: any, i: number) => [
        `### ${i+1}. ${item.service_name}`,
        item.description ? `${item.description}` : '',
        `**Quantity:** ${item.quantity}  |  **Unit Price:** INR ${item.unit_price.toLocaleString('en-IN')}  |  **Tax:** ${item.tax}%`,
        ''
      ])
    ].join('\n')
    parts.push(servicesPart)
  } else if (svcs && svcs.length > 0) {
    const servicesPart = [
      '## Service Breakdown',
      ...svcs.flatMap((s: any, i: number) => [
        `### ${i+1}. ${s.name}`,
        `**Category:** ${s.category}  |  **Timeline:** ${s.timeline}  |  **Model:** ${s.model === 'monthly' ? 'Monthly Recurring' : 'One-Time Fixed'}`,
        '',
        ...(s.deliverables?.map((d: any) => `- ${d}`) || []),
      ])
    ].join('\n')
    parts.push(servicesPart)
  }

  if (q.paymentTermsOneTime || q.paymentTermsMonthly) {
    const paymentPart = [
      '## Payment Terms',
      ...(q.paymentTermsOneTime ? [`- One-time services: ${q.paymentTermsOneTime}`] : []),
      ...(q.paymentTermsMonthly ? [`- Monthly retainers: ${q.paymentTermsMonthly}`] : []),
      '- Accepted: NEFT / IMPS / UPI / Cheque'
    ].join('\n')
    parts.push(paymentPart)
  }

  if (q.notes && q.notes.trim()) {
    parts.push(`## Additional Notes\n${q.notes}`)
  }

  if (q.validityDays !== undefined && q.validityDays !== null && String(q.validityDays).trim() !== '') {
    parts.push(q.valid
      ? `## Validity\nThis quotation is valid through **${q.valid}**.`
      : `## Validity\nThis quotation is valid for **${q.validityDays} days** from the date of issue.`)
  }

  return parts.join('\n\n')
}

export default function QuotationsPage() {
  return (
    <Suspense fallback={null}>
      <QuotationsPageContent />
    </Suspense>
  )
}


