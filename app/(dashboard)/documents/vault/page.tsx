'use client'
import { fetchStaffPdf } from '@/lib/staff-pdf-fetch'
import { useState, useEffect, useMemo, Suspense } from 'react'
import { useSearchParams } from 'next/navigation'
import { DataTable } from '@/components/ui/data-table'
import { TableSkeleton } from '@/components/ui/skeletons'
import { PageHeader } from '@/components/ui/page-header'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog'
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from '@/components/ui/table'
import { useConfirmDialog } from '@/components/ui/confirm-dialog'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { Search, Plus, Download, Copy, Archive, ArchiveRestore, MoreHorizontal, Loader2, Folder, File, Eye, ClipboardList, HandshakeIcon, FolderKanban, Trash2, Tag, Database, Expand, HardDrive, FileText, Receipt, FolderOpen } from 'lucide-react'
import { formatCurrency, formatDate } from '@/lib/utils'
import { useToast } from '@/hooks/use-toast'
import { buildPdfPayload } from '@/lib/pdf-payload-builder'
import { resolveGstRate } from '@/lib/gst-utils'
import { supabase, isSupabaseConfigured } from '@/lib/supabase'
import { getCachedData, setCachedData } from '@/lib/data-cache'
import { useUser } from '@/components/user-provider'
import { usePermissions } from '@/hooks/use-permissions'
import { motion, AnimatePresence } from 'framer-motion'
import { CheckCircle2, Clock, AlertTriangle, ShieldCheck, User, Building2, Globe, Send, X, CopyCheck, RefreshCw, Layers } from 'lucide-react'

interface VaultDoc {
  id: string
  docId: string
  type: 'Quotation' | 'Invoice' | 'SOW' | 'Agreement' | 'PRD' | 'Marketing'
  client: string
  title: string
  amount: number
  status: string
  date: string
  tags: string[]
  raw: any
}

const typeIcon: Record<string, any> = {
  Quotation: FileText, Invoice: Receipt, SOW: ClipboardList, Agreement: HandshakeIcon, PRD: FolderKanban, Marketing: FileText
}

const typeColors: Record<string, string> = {
  Quotation: 'text-blue-400 bg-blue-500/10', Invoice: 'text-gold bg-gold/10',
  SOW: 'text-purple-400 bg-purple-500/10', Agreement: 'text-emerald-400 bg-emerald-500/10', PRD: 'text-pink-400 bg-pink-500/10',
  Marketing: 'text-amber-400 bg-amber-500/10'
}

const mapQuotation = (q: any): VaultDoc => ({
  id: q.id,
  docId: q.doc_id,
  type: 'Quotation',
  client: q.client,
  title: q.project_title || 'Quotation',
  amount: Number(q.amount) || 0,
  status: q.status || 'draft',
  date: q.created || q.created_at?.slice(0, 10) || new Date().toISOString().slice(0, 10),
  tags: ['quotation'],
  raw: q
})

const mapInvoice = (i: any): VaultDoc => ({
  id: i.id,
  docId: i.doc_id,
  type: 'Invoice',
  client: i.client,
  title: 'Invoice',
  amount: Number(i.amount) || 0,
  status: i.status || 'draft',
  date: i.created || i.created_at?.slice(0, 10) || new Date().toISOString().slice(0, 10),
  tags: ['invoice', i.status || 'draft'],
  raw: i
})

const mapSow = (s: any): VaultDoc => ({
  id: s.id,
  docId: s.doc_id,
  type: 'SOW',
  client: s.client,
  title: s.project || 'Scope of Work',
  amount: Number(s.value) || 0,
  status: s.status || 'draft',
  date: s.created || s.created_at?.slice(0, 10) || new Date().toISOString().slice(0, 10),
  tags: ['sow'],
  raw: s
})

const mapAgreement = (a: any): VaultDoc => ({
  id: a.id,
  docId: a.doc_id,
  type: 'Agreement',
  client: a.client,
  title: a.type || 'Agreement',
  amount: Number(a.value) || 0,
  status: a.status || 'draft',
  date: a.created || a.created_at?.slice(0, 10) || new Date().toISOString().slice(0, 10),
  tags: ['agreement'],
  raw: a
})

const mapPrd = (p: any): VaultDoc => ({
  id: p.id,
  docId: p.doc_id,
  type: 'PRD',
  client: p.client,
  title: p.title || 'Product Requirement Document',
  amount: 0,
  status: p.status || 'draft',
  date: p.created || p.created_at?.slice(0, 10) || new Date().toISOString().slice(0, 10),
  tags: ['prd', p.stack || ''].filter(Boolean),
  raw: p
})

const mapMarketing = (m: any): VaultDoc => {
  let extra = { period: 'Monthly', channels: [] as string[] }
  try {
    extra = JSON.parse(m.title)
  } catch (e) {
    extra.period = m.title || 'Report'
  }
  return {
    id: m.id,
    docId: m.doc_id,
    type: 'Marketing',
    client: m.client,
    title: `Marketing Report — ${extra.period}`,
    amount: 0,
    status: m.status || 'draft',
    date: m.created || m.created_at?.slice(0, 10) || new Date().toISOString().slice(0, 10),
    tags: ['marketing', ...extra.channels],
    raw: m
  }
}

function VaultListContent() {
  const { toast } = useToast()
  const { confirm: confirmDialog, ConfirmDialog } = useConfirmDialog()
  const { user } = useUser()
  const searchParams = useSearchParams()
  const [docs, setDocs] = useState<VaultDoc[]>([])
  const [services, setServices] = useState<any[]>([])
  const [paymentSchedules, setPaymentSchedules] = useState<any[]>([])
  const [companyDocs, setCompanyDocs] = useState<any>(null)
  
  const [loading, setLoading] = useState(true)
  const [downloadingId, setDownloadingId] = useState<string | null>(null)
  const [search, setSearch] = useState('')
  const [filterType, setFilterType] = useState('all')
  const [filterStatus, setFilterStatus] = useState('all')

  const columns = useMemo(() => [
    {
      header: 'Document ID & Title',
      accessor: 'title',
      sortable: true,
      sticky: true,
      cell: (doc: VaultDoc) => {
        const Icon = typeIcon[doc.type] || FileText
        const colors = typeColors[doc.type] || 'text-muted-foreground bg-muted'
        return (
          <div className="flex items-center gap-3">
            <div className={`rounded-lg p-2 shrink-0 ${colors}`}><Icon className="h-4 w-4" /></div>
            <div>
              <p className="font-semibold text-sm text-foreground leading-tight">{doc.title}</p>
              <p className="text-[10px] text-muted-foreground font-sans tabular-nums-lining mt-0.5">{doc.docId}</p>
            </div>
          </div>
        )
      }
    },
    {
      header: 'Client',
      accessor: 'client',
      sortable: true,
      cell: (doc: VaultDoc) => (
        <span className="text-xs font-medium text-muted-foreground">{doc.client}</span>
      )
    },
    {
      header: 'Type',
      accessor: 'type',
      sortable: true,
      cell: (doc: VaultDoc) => (
        <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded border border-border bg-muted/30">
          {doc.type}
        </span>
      )
    },
    {
      header: 'Amount',
      accessor: 'amount',
      sortable: true,
      className: 'text-right',
      cell: (doc: VaultDoc) => (
        <span className="font-semibold text-gold">
          {doc.amount > 0 ? formatCurrency(doc.amount) : '—'}
        </span>
      )
    },
    {
      header: 'Status',
      accessor: 'status',
      sortable: true,
      cell: (doc: VaultDoc) => (
        <Badge variant="outline" className="text-[10px] shrink-0 capitalize">
          {doc.status}
        </Badge>
      )
    },
    {
      header: 'Date',
      accessor: 'date',
      sortable: true,
      cell: (doc: VaultDoc) => (
        <span className="text-xs text-muted-foreground">{formatDate(doc.date)}</span>
      )
    },
    {
      header: 'Actions',
      accessor: 'actions',
      className: 'text-right',
      cell: (doc: VaultDoc) => (
        <div className="flex items-center justify-end" onClick={e => e.stopPropagation()}>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="icon" className="h-8 w-8 text-muted-foreground hover:text-foreground">
                <MoreHorizontal className="h-4 w-4" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-48 rounded-xl shadow-lg border-border">
              <DropdownMenuItem onClick={() => handleDownload(doc)} disabled={downloadingId === doc.id} className="cursor-pointer gap-2">
                {downloadingId === doc.id ? <Loader2 className="h-4 w-4 animate-spin text-gold" /> : <Download className="h-4 w-4" />} Download
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => { navigator.clipboard.writeText(doc.docId); toast({ title: 'Copied ID', description: doc.docId }) }} className="cursor-pointer gap-2">
                <Copy className="h-4 w-4" /> Copy ID
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => doc.status === 'archived' ? handleUnarchive(doc) : handleArchive(doc)} className="cursor-pointer gap-2">
                {doc.status === 'archived' ? <ArchiveRestore className="h-4 w-4" /> : <Archive className="h-4 w-4" />} {doc.status === 'archived' ? 'Unarchive' : 'Archive'}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      )
    }
  ], [downloadingId])

  // Custom approvals/e-sign state
  const { hasPermission } = usePermissions()
  const isFounder = hasPermission('documents', 'manage')

  const [selectedDoc, setSelectedDoc] = useState<VaultDoc | null>(null)
  const [showDetails, setShowDetails] = useState(false)
  const [timeline, setTimeline] = useState<any[]>([])
  const [versions, setVersions] = useState<any[]>([])
  const [signatureInfo, setSignatureInfo] = useState<any>(null)
  const [actionLoading, setActionLoading] = useState(false)

  // Version Comparison states
  const [showCompare, setShowCompare] = useState(false)
  const [compVer1, setCompVer1] = useState('')
  const [compVer2, setCompVer2] = useState('')
  const [comparisonResult, setComparisonResult] = useState<any[] | null>(null)

  // Revision notes state
  const [showRevisionModal, setShowRevisionModal] = useState(false)
  const [revisionNotes, setRevisionNotes] = useState('')

  const [copiedLink, setCopiedLink] = useState(false)

  // File Vault Enhancements
  const [selectedFolder, setSelectedFolder] = useState('all')
  const [showPreview, setShowPreview] = useState(false)
  const [previewBlobUrl, setPreviewBlobUrl] = useState<string | null>(null)
  const [settingsVersion, setSettingsVersion] = useState(0)
  const [previewLoading, setPreviewLoading] = useState(false)
  const [customTags, setCustomTags] = useState<Record<string, string[]>>({})
  const [newTag, setNewTag] = useState('')

  const handleAddTag = (docId: string) => {
    if (!newTag.trim()) return
    setCustomTags(prev => {
      const current = prev[docId] || []
      const tagStr = newTag.trim().toLowerCase()
      if (current.includes(tagStr)) return prev
      return { ...prev, [docId]: [...current, tagStr] }
    })
    setNewTag('')
  }
  const handleRemoveTag = (docId: string, tag: string) => {
    setCustomTags(prev => {
      const current = prev[docId] || []
      return { ...prev, [docId]: current.filter(t => t !== tag) }
    })
  }

  const fetchDocDetails = async (doc: VaultDoc) => {
    if (!isSupabaseConfigured()) return
    try {
      const [tlRes, verRes, sigRes] = await Promise.all([
        fetch('/api/document-actions', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'get_timeline', id: doc.id, type: doc.type })
        }).then(r => r.json()).catch(() => ({ success: false })),
        fetch('/api/document-actions', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'get_versions', id: doc.id, type: doc.type })
        }).then(r => r.json()).catch(() => ({ success: false })),
        supabase
          .from('document_signatures')
          .select('*')
          .eq('document_type', doc.type)
          .eq('document_id', doc.id)
          .maybeSingle()
      ])

      if (tlRes.success) setTimeline(tlRes.timeline)
      if (verRes.success) setVersions(verRes.versions)
      setSignatureInfo(sigRes.data || null)
    } catch (e: any) {
      console.error('Failed to load doc details:', e)
    }
  }

  const handleOpenDetails = (doc: VaultDoc) => {
    setSelectedDoc(doc)
    setShowDetails(true)
    fetchDocDetails(doc)

    if (isSupabaseConfigured()) {
      fetch('/api/document-actions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'log_timeline',
          id: doc.id,
          type: doc.type,
          event: 'viewed',
          notes: `Document viewed in vault by staff member ${user?.name || user?.email || 'Staff Member'}`,
          approver: user?.name || user?.email || 'Staff Member'
        })
      }).catch(err => console.error('Error logging view event:', err))
    }
  }

  const handleDocAction = async (action: string, notesText?: string) => {
    if (!selectedDoc || !isSupabaseConfigured()) return
    setActionLoading(true)
    try {
      const body: any = {
        action,
        id: selectedDoc.id,
        type: selectedDoc.type,
        approver: user?.name || user?.email || 'Founder'
      }
      if (notesText) body.notes = notesText

      const res = await fetch('/api/document-actions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
      })
      const data = await res.json()
      if (!res.ok) {
        throw new Error(data.error || 'Action failed')
      }

      toast({ title: 'Success', description: `Action ${action} completed successfully.` })
      
      // Refresh list
      fetchDocuments()
      
      // Update local state
      let nextStatus = selectedDoc.status
      if (action === 'request_approval') nextStatus = 'Internal Review'
      if (action === 'approve') nextStatus = 'Approved'
      if (action === 'reject' || action === 'request_revision') nextStatus = 'Needs Revision'
      if (action === 'send_for_signature') nextStatus = 'Sent to Client'
      if (action === 'cancel_signing') nextStatus = 'Approved'
      if (action === 'create_version') nextStatus = 'Draft'
      
      const updatedDoc = { ...selectedDoc, status: nextStatus }
      setSelectedDoc(updatedDoc)
      fetchDocDetails(updatedDoc)
    } catch (e: any) {
      toast({ title: 'Action Failed', description: e.message, variant: 'destructive' })
    } finally {
      setActionLoading(false)
    }
  }

  const handleCompareVersions = () => {
    if (!compVer1 || !compVer2 || versions.length === 0) return
    const v1Data = versions.find(v => String(v.version) === compVer1)?.document_data
    const v2Data = versions.find(v => String(v.version) === compVer2)?.document_data
    if (!v1Data || !v2Data) return

    const keys = [
      { label: 'Client / Business', key: 'client' },
      { label: 'Contact Attention', key: 'contact' },
      { label: 'Mobile Phone', key: 'phone' },
      { label: 'Project Title', key: 'project_title' },
      { label: 'Project Name', key: 'project' },
      { label: 'Contract Value / Fee', key: 'value' },
      { label: 'Quotation Amount', key: 'amount' },
      { label: 'Project Timeline', key: 'timeline' },
      { label: 'Document Status', key: 'status' },
      { label: 'Legal Jurisdiction', key: 'jurisdiction' },
      { label: 'Scope of Services', key: 'services' },
      { label: 'Key Deliverables', key: 'deliverables' },
      { label: 'Project Milestones', key: 'milestones' }
    ]

    const comparison = keys.map(item => {
      const val1 = v1Data[item.key] !== undefined ? String(v1Data[item.key]) : '—'
      const val2 = v2Data[item.key] !== undefined ? String(v2Data[item.key]) : '—'
      const changed = val1.trim() !== val2.trim()
      return { label: item.label, val1, val2, changed }
    }).filter(item => item.val1 !== '—' || item.val2 !== '—')

    setComparisonResult(comparison)
    setShowCompare(true)
  }

  const handleRestoreVersion = async (targetVer: number) => {
    if (!selectedDoc || !isSupabaseConfigured()) return
    setActionLoading(true)
    try {
      const res = await fetch('/api/document-actions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'restore_version',
          id: selectedDoc.id,
          type: selectedDoc.type,
          targetVersion: targetVer,
          approver: user?.name || user?.email || 'Founder'
        })
      })
      const data = await res.json()
      if (!res.ok) {
        throw new Error(data.error || 'Restore failed')
      }

      toast({ title: 'Version Restored', description: `Successfully restored back to Version ${targetVer}` })
      fetchDocuments()
      setShowDetails(false)
      setSelectedDoc(null)
    } catch (e: any) {
      toast({ title: 'Restore Failed', description: e.message, variant: 'destructive' })
    } finally {
      setActionLoading(false)
    }
  }

  const copySigningLink = async () => {
    if (!selectedDoc || !isSupabaseConfigured()) return
    try {
      const { data: tokenData } = await supabase
        .from('document_tokens')
        .select('token')
        .eq('document_type', selectedDoc.type)
        .eq('document_id', selectedDoc.id)
        .eq('status', 'active')
        .maybeSingle()

      if (tokenData) {
        const link = `${window.location.origin}/sign/${tokenData.token}`
        await navigator.clipboard.writeText(link)
        setCopiedLink(true)
        setTimeout(() => setCopiedLink(false), 2000)
        toast({ title: 'Signing Link Copied', description: 'Secure client URL copied to clipboard.' })
      } else {
        toast({ title: 'No Link Found', description: 'Click "Send for Signature" to generate a secure signing link first.', variant: 'destructive' })
      }
    } catch (e: any) {
      toast({ title: 'Copy Failed', description: e.message, variant: 'destructive' })
    }
  }

  const getTableNameForDocType = (type: string) => {
    switch (type) {
      case 'Quotation': return 'quotations'
      case 'Invoice': return 'invoices'
      case 'SOW': return 'sows'
      case 'Agreement': return 'agreements'
      case 'PRD': return 'prds'
      case 'Marketing': return 'marketing_reports'
      default: return ''
    }
  }

  const fetchDocuments = async () => {
    if (!isSupabaseConfigured()) {
      setDocs([])
      setLoading(false)
      return
    }
    const cached = getCachedData<{ docs: VaultDoc[]; services: any[]; paymentSchedules: any[]; companyDocs: any }>('vault_docs')
    if (cached) {
      setDocs(cached.docs)
      setServices(cached.services)
      setPaymentSchedules(cached.paymentSchedules)
      setCompanyDocs(cached.companyDocs)
      setLoading(false)
    }
    try {
      const [
        quosRes,
        invsRes,
        sowsRes,
        agrsRes,
        prdsRes,
        mrktsRes,
        svRes,
        cRes
      ] = await Promise.all([
        supabase.from('quotations').select('*'),
        supabase.from('invoices').select('*'),
        supabase.from('sows').select('*'),
        supabase.from('agreements').select('*'),
        supabase.from('prds').select('*'),
        supabase.from('marketing_reports').select('*'),
        supabase.from('services').select('*').eq('status', 'active').order('created_at', { ascending: false }),
        supabase.from('company_settings').select('*').limit(1).maybeSingle()
      ])

      // Store configuration values
      if (svRes.data) {
        setServices(svRes.data.map((s: any) => ({
          id: s.id,
          name: s.name,
          price: Number(s.quotation_price || s.price_max || s.base_price || 0),
          priceMin: s.price_min ? Number(s.price_min) : undefined,
          priceMax: s.price_max ? Number(s.price_max) : undefined,
          timeline: s.timeline || 'TBD',
          category: 'Service',
          model: s.pricing || 'fixed',
          deliverables: s.deliverables || []
        })))
      }
      if (cRes.data && cRes.data.docs) {
        setCompanyDocs(cRes.data.docs)
        if (cRes.data.docs.paymentSchedules) {
          setPaymentSchedules(cRes.data.docs.paymentSchedules)
        }
      }

      const combined = [
        ...(quosRes.data || []).map(mapQuotation),
        ...(invsRes.data || []).map(mapInvoice),
        ...(sowsRes.data || []).map(mapSow),
        ...(agrsRes.data || []).map(mapAgreement),
        ...(prdsRes.data || []).map(mapPrd),
        ...(mrktsRes.data || []).map(mapMarketing)
      ].sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())

      setDocs(combined)
      const mappedServices = (svRes.data || []).map((s: any) => ({
        id: s.id,
        name: s.name,
        price: Number(s.quotation_price || s.price_max || s.base_price || 0),
        priceMin: s.price_min ? Number(s.price_min) : undefined,
        priceMax: s.price_max ? Number(s.price_max) : undefined,
        timeline: s.timeline || 'TBD',
        category: 'Service',
        model: s.pricing || 'fixed',
        deliverables: s.deliverables || []
      }))
      const docsSettings = cRes.data?.docs || null
      setCachedData('vault_docs', {
        docs: combined,
        services: mappedServices,
        paymentSchedules: docsSettings?.paymentSchedules || [],
        companyDocs: docsSettings
      })
    } catch (err: any) {
      console.error('Error fetching vault documents:', err)
      toast({ title: 'Error loading documents', description: err.message, variant: 'destructive' })
    } finally {
      setLoading(false)
    }
  }

  const handleRealtimeChange = (table: string, eventType: string, newRecord: any, oldRecord: any) => {
    if (table === 'company_settings') {
      fetchDocuments()
      setSettingsVersion(v => v + 1)
      return
    }
    if (table === 'document_signatures') {
      fetchDocuments()
      setSettingsVersion(v => v + 1)
      if (selectedDoc) fetchDocDetails(selectedDoc)
      return
    }
    const mapRecord = (tbl: string, rec: any): VaultDoc | null => {
      if (!rec) return null
      switch (tbl) {
        case 'quotations': return mapQuotation(rec)
        case 'invoices': return mapInvoice(rec)
        case 'sows': return mapSow(rec)
        case 'agreements': return mapAgreement(rec)
        case 'prds': return mapPrd(rec)
        case 'marketing_reports': return mapMarketing(rec)
        default: return null
      }
    }

    if (eventType === 'INSERT') {
      const mapped = mapRecord(table, newRecord)
      if (mapped) {
        setDocs(prev => {
          if (prev.some(d => d.id === mapped.id && d.type === mapped.type)) return prev
          return [mapped, ...prev].sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())
        })
      }
    } else if (eventType === 'UPDATE') {
      const mapped = mapRecord(table, newRecord)
      if (mapped) {
        setDocs(prev => prev.map(d => d.id === mapped.id && d.type === mapped.type ? mapped : d))
        // If the updated document is currently selected in the details panel, update it in realtime
        setSelectedDoc(curr => {
          if (curr && curr.id === mapped.id && curr.type === mapped.type) {
            fetchDocDetails(mapped)
            return mapped
          }
          return curr
        })
      }
    } else if (eventType === 'DELETE') {
      setDocs(prev => prev.filter(d => !(d.id === oldRecord.id && getTableNameForDocType(d.type) === table)))
    }
  }

  useEffect(() => {
    fetchDocuments()

    let activeChannels: any[] = []
    if (isSupabaseConfigured()) {
      const tables = ['quotations', 'invoices', 'sows', 'agreements', 'prds', 'marketing_reports', 'company_settings', 'document_signatures']
      activeChannels = tables.map(table => {
        return supabase
          .channel(`vault_${table}_realtime`)
          .on(
            'postgres_changes',
            { event: '*', schema: 'public', table },
            (payload: any) => {
              const { eventType, new: newRec, old: oldRec } = payload
              handleRealtimeChange(table, eventType, newRec, oldRec)
            }
          )
          .subscribe()
      })
    }

    return () => {
      if (isSupabaseConfigured()) {
        activeChannels.forEach(ch => supabase.removeChannel(ch))
      }
    }
  }, [])

  const generateAndSavePdf = async (payload: any, filenamePrefix: string, isPreview: boolean = false) => {
    const res = await fetchStaffPdf('/api/generate-pdf', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    })
    if (!res.ok) {
      const e = await res.json().catch(() => ({}))
      throw new Error(e.error || 'PDF generation failed')
    }
    const blob = await res.blob()
    const url = URL.createObjectURL(blob)
    if (isPreview) return url
    const a = document.createElement('a')
    a.href = url
    a.download = `${filenamePrefix.replace(/\s+/g, '_')}.pdf`
    document.body.appendChild(a)
    a.click()
    document.body.removeChild(a)
    setTimeout(() => URL.revokeObjectURL(url), 1000)
    return url
  }

  const downloadQuotation = async (doc: VaultDoc, isPreview: boolean = false) => {
    const raw = doc.raw || {
      client: doc.client,
      project_title: doc.title,
      amount: doc.amount,
      status: doc.status,
      created: doc.date,
      doc_id: doc.docId
    }

    if (doc.status === 'signed' || doc.status === 'approved' || doc.status === 'completed' || raw.signed_at) {
      const cacheBuster = `${doc.status || ''}-${raw.signed_at ? new Date(raw.signed_at).getTime() : Date.now()}`
      const res = await fetch(`/api/document-pdf?id=${doc.id}&type=Quotation&v=${cacheBuster}`, { cache: 'no-store' })
      if (!res.ok) { const e = await res.json().catch(() => ({})); throw new Error(e.error || 'PDF failed') }
      const blob = await res.blob()
      const url = URL.createObjectURL(blob)
      if (isPreview) return url
      const a = document.createElement('a'); a.href = url
      a.download = `Quotation_${doc.docId || doc.id}_${doc.client.replace(/\s+/g, '_')}.pdf`
      document.body.appendChild(a); a.click(); document.body.removeChild(a)
      setTimeout(() => URL.revokeObjectURL(url), 1000)
      return url
    }
    
    const svcs = services.filter(s => (raw.service_ids || []).includes(s.id))
    const sub = svcs.reduce((a, s) => a + s.price, 0)
    const dAmt = Math.round((sub * (raw.discount_pct || 0) / 100) * 100) / 100
    const aft = sub - dAmt
    const qGstPct = resolveGstRate(raw.gst_pct, 0)
    const gAmt = Math.round((aft * qGstPct / 100) * 100) / 100
    const tot = aft + gAmt

    const buildQuoteContent = (q: any, svList: any[]) => {
      const lines = [
        '## Why Netgain?',
        'We are a full-service digital growth agency specializing in high-converting digital experiences, data-driven marketing, and automation for modern businesses.',
        '',
        '## Service Breakdown',
        ...svList.flatMap((s: any, i: number) => [
          `### ${i+1}. ${s.name}`,
          `**Category:** ${s.category}  |  **Timeline:** ${s.timeline}  |  **Model:** ${s.model === 'monthly' ? 'Monthly Recurring' : 'One-Time Fixed'}`,
          '',
          ...(s.deliverables?.map((d: any) => `- ${d}`) || []),
          '',
        ]),
        '## Payment Terms',
        `- One-time services: ${q.payment_terms_one_time || '50% advance to begin, 50% balance on final delivery'}`,
        `- Monthly retainers: ${q.payment_terms_monthly || 'Full monthly fee payable in advance each cycle'}`,
        '- Accepted: NEFT / IMPS / UPI / Cheque',
        '',
        q.notes ? `## Additional Notes\n${q.notes}` : '',
        '',
        '## Validity',
        `This quotation is valid for **${q.validity_days !== undefined && q.validity_days !== null ? q.validity_days : 14} days** from the date of issue.`,
      ]
      return lines.join('\n')
    }

    const payload = {
      docType: 'Quotation' as const,
      templateId: raw.template_id || 'modern',
      clientName: raw.contact || raw.client,
      projectTitle: raw.project_title || `Quotation — ${raw.client}`,
      companyName: raw.client,
      clientInfo: { business: raw.business_type, industry: raw.industry, mobile: raw.phone, gst: raw.gst },
      content: buildQuoteContent(raw, svcs),
      items: svcs.map(s => ({
        serviceName: s.name,
        finalPrice: s.price,
        price: s.price,
        quantity: 1,
        category: s.category,
        timeline: s.timeline,
        pricing_model: s.model,
        deliverables: s.deliverables
      })),
      subtotal: sub,
      discountTotal: dAmt,
      grandTotal: tot,
      fullProjectTotal: tot,
      fullSubtotal: sub,
      paymentScheduleObj: raw.payment_schedule_id ? paymentSchedules.find(p => p.id === raw.payment_schedule_id) : null,
      docsSettings: {
        gstRate: String(qGstPct),
        quotationValidity: String(raw.validity_days !== undefined && raw.validity_days !== null ? raw.validity_days : (companyDocs?.quotationValidity || '14')),
        paymentTermsOneTime: raw.payment_terms_one_time || companyDocs?.paymentTermsOneTime || '50% advance to begin, 50% balance on final delivery',
        paymentTermsMonthly: raw.payment_terms_monthly || companyDocs?.paymentTermsMonthly || 'Full monthly fee payable in advance each cycle',
        extraTerms: raw.extra_terms || companyDocs?.extraTerms || '',
        customTerms: raw.custom_terms || '',
      },
    }
    return await generateAndSavePdf(payload, `Quotation_${raw.doc_id || doc.docId}_${raw.client}`, isPreview)
  }

  const downloadInvoice = async (doc: VaultDoc, isPreview: boolean = false) => {
    const raw = doc.raw || {
      client: doc.client,
      amount: doc.amount,
      status: doc.status,
      created: doc.date,
      doc_id: doc.docId
    }

    if (doc.status === 'signed' || doc.status === 'completed' || raw.signed_at) {
      const cacheBuster = `${doc.status || ''}-${raw.signed_at ? new Date(raw.signed_at).getTime() : Date.now()}`
      const res = await fetch(`/api/document-pdf?id=${doc.id}&type=Invoice&v=${cacheBuster}`, { cache: 'no-store' })
      if (!res.ok) { const e = await res.json().catch(() => ({})); throw new Error(e.error || 'PDF failed') }
      const blob = await res.blob()
      const url = URL.createObjectURL(blob)
      if (isPreview) return url
      const a = document.createElement('a'); a.href = url
      a.download = `Invoice_${doc.docId || doc.id}_${doc.client.replace(/\s+/g, '_')}.pdf`
      document.body.appendChild(a); a.click(); document.body.removeChild(a)
      setTimeout(() => URL.revokeObjectURL(url), 1000)
      return url
    }

    const svcIds = raw.service_ids || []
    const svcs = services.filter(s => svcIds.includes(s.id))
    const sub = svcs.reduce((a, s) => a + s.price, 0)
    
    const discVal = Number(raw.discount_value) || 0
    const discType = raw.discount_type || 'percentage'
    const dAmt = discType === 'percentage' ? Math.round((sub * discVal / 100) * 100) / 100 : discVal
    const aft = Math.max(0, sub - dAmt)
    const gstPct = Number(raw.gst_pct) || 0
    const gAmt = Math.round((aft * gstPct / 100) * 100) / 100
    const tot = aft + gAmt

    let pct = 100
    const paymentScheduleEntry = raw.payment_schedule_entry || ''
    if (paymentScheduleEntry) {
      const match = paymentScheduleEntry.match(/\((\d+)%\)/)
      if (match) {
        pct = Number(match[1])
      }
    }
    const scaleFactor = pct / 100
    const scaledSub = Math.round((sub * scaleFactor) * 100) / 100
    const scaledDAmt = Math.round((dAmt * scaleFactor) * 100) / 100
    const scaledAft = Math.max(0, scaledSub - scaledDAmt)
    const scaledGAmt = Math.round((scaledAft * gstPct / 100) * 100) / 100
    const scaledTot = scaledAft + scaledGAmt

    const scaledItems = svcs.map(s => {
      const scaledPrice = Math.round((s.price * scaleFactor) * 100) / 100
      let customName = s.name
      if (paymentScheduleEntry) {
        customName = `${s.name} - ${paymentScheduleEntry}`
      }
      return { 
        serviceName: customName, 
        finalPrice: scaledPrice, 
        price: scaledPrice, 
        quantity: 1, 
        category: s.category, 
        pricing_model: s.model, 
        deliverables: s.deliverables 
      }
    })

    const today = new Date(raw.created || Date.now()).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })
    const dueFormatted = raw.due
      ? new Date(raw.due).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })
      : new Date(Date.now() + 10 * 864e5).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })

    const payload = {
      docType: 'Invoice' as const,
      templateId: raw.template_id || 'modern',
      clientName: raw.contact || raw.client,
      projectTitle: `Invoice — ${raw.doc_id || doc.docId}`,
      companyName: raw.client,
      clientInfo: { business: raw.business_type, mobile: raw.phone, gst: raw.gst },
      content: [
        `## Invoice Details`,
        `**Invoice Date:** ${today}  |  **Due Date:** ${dueFormatted}`,
        `**Invoice Ref:** ${raw.doc_id || doc.docId}`,
        `${raw.gst ? `**Client GST:** ${raw.gst}` : ''}`,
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
        ...(raw.invoice_payment_instructions ? ['', raw.invoice_payment_instructions] : (companyDocs?.invoicePaymentInstructions ? ['', companyDocs.invoicePaymentInstructions] : [])),
        ...(raw.invoice_additional_text ? ['', '## Additional Details', raw.invoice_additional_text] : (companyDocs?.invoiceAdditionalText ? ['', '## Additional Details', companyDocs.invoiceAdditionalText] : [])),
        ...(raw.notes ? ['', '## Notes', raw.notes] : []),
      ].join('\n'),
      items: scaledItems,
      subtotal: scaledSub,
      discountTotal: scaledDAmt,
      grandTotal: scaledTot,
      fullProjectTotal: tot,
      fullSubtotal: sub,
      paymentScheduleObj: raw.payment_schedule_id ? paymentSchedules.find(p => p.id === raw.payment_schedule_id) : null,
      docsSettings: {
        gstRate: String(gstPct),
        invoiceTerms: raw.invoice_terms !== undefined && raw.invoice_terms !== null ? raw.invoice_terms : (companyDocs?.invoiceTerms || ''),
        invoiceFooter: raw.invoice_footer !== undefined && raw.invoice_footer !== null ? raw.invoice_footer : (companyDocs?.invoiceFooter || ''),
        customTerms: raw.custom_terms || '',
      },
    }

    return await generateAndSavePdf(payload, `Invoice_${raw.doc_id || doc.docId}_${raw.client}`, isPreview)
  }

  const downloadSow = async (doc: VaultDoc, isPreview: boolean = false) => {
    const raw = doc.raw || {
      client: doc.client,
      project: doc.title,
      value: doc.amount,
      status: doc.status,
      created: doc.date,
      doc_id: doc.docId
    }

    if (doc.status === 'signed' || doc.status === 'completed' || raw.signed_at) {
      const cacheBuster = `${doc.status || ''}-${raw.signed_at ? new Date(raw.signed_at).getTime() : Date.now()}`
      const res = await fetch(`/api/document-pdf?id=${doc.id}&type=SOW&v=${cacheBuster}`, { cache: 'no-store' })
      if (!res.ok) { const e = await res.json().catch(() => ({})); throw new Error(e.error || 'PDF failed') }
      const blob = await res.blob()
      const url = URL.createObjectURL(blob)
      if (isPreview) return url
      const a = document.createElement('a'); a.href = url
      a.download = `SOW_${doc.docId || doc.id}_${doc.client.replace(/\s+/g, '_')}.pdf`
      document.body.appendChild(a); a.click(); document.body.removeChild(a)
      setTimeout(() => URL.revokeObjectURL(url), 1000)
      return url
    }

    const clientName = raw.client
    const project = raw.project

    const content = [
      '## Project Overview',
      `**Project:** ${project}`,
      `**Client:** ${clientName}${raw.contact ? ` (Attn: ${raw.contact})` : ''}`,
      `**Timeline:** ${raw.timeline || 'To be defined in kickoff'}`,
      `**Contract Value:** ${raw.value ? formatCurrency(Number(raw.value)) : 'As per quotation'}`,
      '',
      '## Objectives',
      raw.objectives || "To deliver a high-quality solution that meets the client's business goals.",
      '',
      '## Deliverables',
      ...(raw.deliverables || '').split('\n').filter(Boolean).map((d: string) => `- ${d}`),
      '',
      raw.milestones ? `## Project Milestones\n${raw.milestones.split('\n').filter(Boolean).map((m: string, i: number) => `**Milestone ${i + 1}:** ${m}`).join('\n')}` : '',
      '',
      '## Payment Terms',
      raw.payment,
      '',
      '## Revision Policy',
      raw.revisions,
      '',
      '## Exclusions',
      ...(raw.exclusions || '').split(',').map((e: string) => `- ${e.trim()}`),
      '',
      '## Jurisdiction',
      `This agreement shall be governed by the laws of **${raw.jurisdiction}**.`,
      '',
      '---',
      `| __COMPANY_NAME__ | ${clientName} |`,
      `|---|---|`,
      '| Signature: _________________ | Signature: _________________ |',
      '| Date: _________________ | Date: _________________ |',
    ].filter(l => l !== null).join('\n')

    const payload = {
      docType: 'SOW' as const,
      templateId: raw.template_id || 'modern',
      clientName: raw.contact || clientName,
      projectTitle: project || `SOW — ${clientName}`,
      companyName: clientName,
      clientInfo: { mobile: raw.phone },
      content,
      items: [],
      subtotal: Number(raw.value) || 0,
      discountTotal: 0,
      grandTotal: Number(raw.value) || 0,
      docsSettings: {
        customTerms: raw.custom_terms || '',
      },
    }

    return await generateAndSavePdf(payload, `SOW_${raw.doc_id || doc.docId}_${raw.client}`, isPreview)
  }

  const downloadAgreement = async (doc: VaultDoc, isPreview: boolean = false) => {
    const raw = doc.raw || {
      client: doc.client,
      type: doc.title,
      value: doc.amount,
      status: doc.status,
      created: doc.date,
      doc_id: doc.docId
    }

    if (doc.status === 'signed' || doc.status === 'completed' || raw.signed_at) {
      const cacheBuster = `${doc.status || ''}-${raw.signed_at ? new Date(raw.signed_at).getTime() : Date.now()}`
      const res = await fetch(`/api/document-pdf?id=${doc.id}&type=Agreement&v=${cacheBuster}`, { cache: 'no-store' })
      if (!res.ok) { const e = await res.json().catch(() => ({})); throw new Error(e.error || 'PDF failed') }
      const blob = await res.blob()
      const url = URL.createObjectURL(blob)
      if (isPreview) return url
      const a = document.createElement('a'); a.href = url
      a.download = `Agreement_${doc.docId || doc.id}_${doc.client.replace(/\s+/g, '_')}.pdf`
      document.body.appendChild(a); a.click(); document.body.removeChild(a)
      setTimeout(() => URL.revokeObjectURL(url), 1000)
      return url
    }

    const content = [
      `## Agreement Details`,
      `**Agreement Type:** ${raw.type}`,
      `**Client:** ${raw.client}${raw.contact ? ` (Attn: ${raw.contact})` : ''}`,
      `**Duration:** ${raw.duration || 'As agreed'}`,
      `**Contract Value:** ${raw.value > 0 ? formatCurrency(raw.value) : 'As per schedule'}`,
      '',
      '## Scope of Services',
      ...(raw.services || '').split('\n').filter(Boolean).map((s: string) => `- ${s.trim()}`),
      '',
      '## Intellectual Property',
      raw.ip,
      '',
      '## Payment Schedule',
      '__PAYMENT_SCHEDULE__',
      '',
      '## Confidentiality',
      'Both parties agree to maintain strict confidentiality of all proprietary information, business processes, and client data shared during this engagement.',
      '',
      '## Cancellation Policy',
      raw.cancellation,
      '',
      '## Governing Law',
      `This agreement is governed by the laws of **${raw.jurisdiction}**. Any disputes shall be resolved through arbitration in ${raw.jurisdiction}.`,
      '',
      '---',
      '',
      '**SIGNATURES**',
      '',
      `| __COMPANY_NAME__ | ${raw.client} |`,
      `|---|---|`,
      '| Signature: _________________ | Signature: _________________ |',
      '| Name: __FOUNDER_NAME__ | Name: _________________ |',
      '| Date: _________________ | Date: _________________ |',
    ].join('\n')

    const payload = {
      docType: 'Agreement' as const,
      templateId: raw.template_id || 'modern',
      clientName: raw.contact || raw.client,
      projectTitle: `${raw.type} — ${raw.client}`,
      companyName: raw.client,
      clientInfo: { business: raw.type, mobile: raw.phone },
      content,
      items: [],
      subtotal: raw.value,
      discountTotal: 0,
      grandTotal: raw.value,
      docsSettings: {
        customTerms: raw.custom_terms || '',
      },
    }

    return await generateAndSavePdf(payload, `Agreement_${raw.doc_id || doc.docId}_${raw.client}`, isPreview)
  }

  const downloadPrd = async (doc: VaultDoc, isPreview: boolean = false) => {
    const raw = doc.raw || {
      title: doc.title,
      client: doc.client,
      stack: doc.tags.join(' + '),
      doc_id: doc.docId
    }

    const formForPrd = {
      title: raw.title,
      client: raw.client,
      productType: 'Web App',
      techStack: raw.stack || '',
      timeline: '3 months',
      objectives: 'As defined in original document generation objectives.',
      targetUsers: 'Primary target audience.',
      userPersonas: 'Core personas.',
      coreFeatures: 'Standard product modules and capabilities.',
      database: '',
      apiEndpoints: '',
      uiFramework: ''
    }
    
    const buildPrdContent = (f: any) => {
      return `# Product Requirements Document (PRD)\n\n## Executive Summary\n**Product:** ${f.title}\n**Client:** ${f.client}\n**Type:** ${f.productType}\n**Tech Stack:** ${f.techStack}\n**Timeline:** ${f.timeline}\n\n## Problem Statement\n${f.objectives}\n\n## Target Users\n${f.targetUsers}\n\n## User Personas\n${f.userPersonas}\n\n## Core Features\n${f.coreFeatures}\n\n## Database Design\n${f.database || 'To be defined in technical specification phase.'}\n\n## API Endpoints\n${f.apiEndpoints || 'RESTful API architecture. Detailed endpoint mapping in technical spec.'}\n\n## UI Architecture\n**Framework:** ${f.uiFramework || f.techStack.split('+')[0] || 'To be determined'}\n\nKey screens: Dashboard, Login/Auth, Main CRUD views, Settings, Reports\n\n## Development Roadmap\n### Phase 1 — Foundation (Weeks 1-4)\n- Project setup and architecture\n- Auth system\n- Core database schema\n- Base UI components\n\n### Phase 2 — Core Features (Weeks 5-10)\n- Main feature modules\n- API integration\n- User flows\n\n### Phase 3 — Polish & Deploy (Weeks 11-12)\n- QA & testing\n- Performance optimization\n- Production deployment\n- Documentation\n\n## Success Metrics\n- Load time < 2 seconds\n- 99.9% uptime\n- Core user flows ≤ 3 clicks\n- User satisfaction score ≥ 4.5/5`
    }
    
    const content = buildPrdContent(formForPrd)
    const payload = { docType: 'PRD' as const, clientName: raw.client, projectTitle: raw.title, content, items: [], subtotal: 0, discountTotal: 0, grandTotal: 0 }
    
    return await generateAndSavePdf(payload, `PRD_${raw.title}`, isPreview)
  }

  const downloadMarketing = async (doc: VaultDoc, isPreview: boolean = false) => {
    const raw = doc.raw || {
      client: doc.client,
      title: doc.title,
      doc_id: doc.docId
    }

    let extra = { period: 'Monthly', channels: [] as string[] }
    try {
      extra = JSON.parse(raw.title)
    } catch (e) {
      extra.period = raw.title || ''
    }

    const formForReport = {
      client: raw.client,
      period: extra.period,
      channels: extra.channels || [],
      metaSpend: '', metaRevenue: '', metaLeads: '', metaImpressions: '', metaROAS: '',
      googleSpend: '', googleRevenue: '', googleClicks: '', googleConversions: '',
      seoRanking: '', seoTraffic: '', seoKeywords: '',
      summary: 'Marketing performance report summary.',
      insights: 'Key campaign insights.',
      recommendations: 'Actionable recommendations.',
      nextPlan: 'Next month execution plan.'
    }

    const buildReportContent = (f: any) => {
      const hasMetaData = f.metaSpend || f.metaRevenue
      const hasGoogleData = f.googleSpend || f.googleRevenue
      const hasSEOData = f.seoTraffic || f.seoRanking

      return `# Marketing Performance Report\n\n**Client:** ${f.client}\n**Period:** ${f.period}\n**Channels:** ${f.channels.join(', ')}\n\n## Executive Summary\n${f.summary || `Performance analysis for ${f.period}. Overall digital marketing performance shows strong ROI across selected channels.`}\n\n${hasMetaData ? `## Meta Ads (Facebook/Instagram)\n| Metric | Value |\n|--------|-------|\n| Ad Spend | ₹${Number(f.metaSpend).toLocaleString('en-IN')} |\n| Revenue Generated | ₹${Number(f.metaRevenue).toLocaleString('en-IN')} |\n| ROAS | ${f.metaROAS || ((Number(f.metaRevenue) / Number(f.metaSpend)).toFixed(2))}x |\n| Leads Generated | ${f.metaLeads} |\n| Total Impressions | ${f.metaImpressions} |\n\n` : ''}${hasGoogleData ? `## Google Ads\n| Metric | Value |\n|--------|-------|\n| Ad Spend | ₹${Number(f.googleSpend).toLocaleString('en-IN')} |\n| Revenue | ₹${Number(f.googleRevenue).toLocaleString('en-IN')} |\n| Clicks | ${f.googleClicks} |\n| Conversions | ${f.googleConversions} |\n\n` : ''}${hasSEOData ? `## SEO Performance\n| Metric | Value |\n|--------|-------|\n| Organic Traffic | ${f.seoTraffic} visitors |\n| Avg. Keyword Ranking | #${f.seoRanking} |\n| Keywords in Top 10 | ${f.seoKeywords} |\n\n` : ''}## Key Insights\n${f.insights || '1. ROAS above industry benchmark\n2. Mobile traffic driving 65% of conversions\n3. Retargeting campaigns outperforming prospecting'}\n\n## Recommendations for Next Month\n${f.recommendations || '1. Increase budget on best-performing ad sets by 20%\n2. Launch new retargeting sequence for cart abandoners\n3. Focus SEO on long-tail commercial keywords'}\n\n## Next Month Plan\n${f.nextPlan || 'Scale winning campaigns, introduce new creative variants, target lookalike audiences.'}`
    }

    const content = buildReportContent(formForReport)
    const payload = { docType: 'MarketingReport' as const, clientName: raw.client, projectTitle: `Marketing Report — ${extra.period}`, content, items: [], subtotal: 0, discountTotal: 0, grandTotal: 0 }
    
    return await generateAndSavePdf(payload, `MarketingReport_${raw.client}_${extra.period}`, isPreview)
  }

  const handlePreviewLoad = async (doc: VaultDoc) => {
    setPreviewLoading(true)
    setPreviewBlobUrl(null)
    try {
      let url = null
      if (doc.type === 'Quotation') url = await downloadQuotation(doc, true)
      else if (doc.type === 'Invoice') url = await downloadInvoice(doc, true)
      else if (doc.type === 'SOW') url = await downloadSow(doc, true)
      else if (doc.type === 'Agreement') url = await downloadAgreement(doc, true)
      else if (doc.type === 'PRD') url = await downloadPrd(doc, true)
      else if (doc.type === 'Marketing') url = await downloadMarketing(doc, true)
      
      if (url) setPreviewBlobUrl(url as string)
    } catch (err) {
      console.error('Preview error', err)
      toast({ title: 'Preview Failed', description: 'Could not load document preview', variant: 'destructive' })
    } finally {
      setPreviewLoading(false)
    }
  }

  useEffect(() => {
    let active = true
    queueMicrotask(() => {
      if (!active) return
      if (showPreview && selectedDoc) {
        void handlePreviewLoad(selectedDoc)
      } else {
        setPreviewBlobUrl(null)
      }
    })
    return () => { active = false }
  }, [showPreview, selectedDoc, settingsVersion])

  const handleDownload = async (doc: VaultDoc) => {
    setDownloadingId(doc.id)
    try {
      toast({ title: 'Download Started', description: `Generating PDF for ${doc.docId}...` })

      if (isSupabaseConfigured()) {
        try {
          await fetch('/api/document-actions', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              action: 'log_timeline',
              id: doc.id,
              type: doc.type,
              event: 'downloaded',
              notes: `Document downloaded by staff member ${user?.name || user?.email || 'Staff Member'}`,
              approver: user?.name || user?.email || 'Staff Member'
            })
          })
        } catch (err) {
          console.error('Error logging download event:', err)
        }
      }

      if (doc.type === 'Quotation') {
        await downloadQuotation(doc)
      } else if (doc.type === 'Invoice') {
        await downloadInvoice(doc)
      } else if (doc.type === 'SOW') {
        await downloadSow(doc)
      } else if (doc.type === 'Agreement') {
        await downloadAgreement(doc)
      } else if (doc.type === 'PRD') {
        await downloadPrd(doc)
      } else if (doc.type === 'Marketing') {
        await downloadMarketing(doc)
      } else {
        throw new Error('Unsupported document type')
      }
      toast({ title: '✅ Download Completed', description: `${doc.docId}.pdf downloaded.` })
    } catch (e: any) {
      console.error(e)
      toast({ title: 'Download Failed', description: e.message || 'Failed to download PDF', variant: 'destructive' })
    } finally {
      setDownloadingId(null)
    }
  }

  const handleArchive = async (doc: VaultDoc) => {
    const newStatus = 'archived'
    if (isSupabaseConfigured()) {
      try {
        const table = getTableNameForDocType(doc.type)
        const { error } = await supabase.from(table).update({ status: newStatus }).eq('id', doc.id)
        if (error) throw error
      } catch (err: any) {
        toast({ title: 'Error archiving document', description: err.message, variant: 'destructive' })
        return
      }
    }
    setDocs(docs.map(d => d.id === doc.id ? { ...d, status: newStatus } : d))
    toast({ title: 'Document Archived', description: 'Moved to archive.' })
  }

  const handleUnarchive = async (doc: VaultDoc) => {
    const newStatus = 'draft'
    if (isSupabaseConfigured()) {
      try {
        const table = getTableNameForDocType(doc.type)
        const { error } = await supabase.from(table).update({ status: newStatus }).eq('id', doc.id)
        if (error) throw error
      } catch (err: any) {
        toast({ title: 'Error restoring document', description: err.message, variant: 'destructive' })
        return
      }
    }
    setDocs(docs.map(d => d.id === doc.id ? { ...d, status: newStatus } : d))
    toast({ title: 'Document Restored', description: 'Moved from archive to draft.' })
  }

  const handleBulkAction = async (action: string, selectedRows: VaultDoc[]) => {
    if (action === 'archive') {
      const newStatus = 'archived'
      if (isSupabaseConfigured()) {
        try {
          // Group by type so we can update each table
          const byType = selectedRows.reduce((acc: Record<string, string[]>, d) => {
            const tbl = getTableNameForDocType(d.type)
            if (tbl) { acc[tbl] = acc[tbl] || []; acc[tbl].push(d.id) }
            return acc
          }, {})
          for (const [tbl, ids] of Object.entries(byType)) {
            const { error } = await supabase.from(tbl).update({ status: newStatus }).in('id', ids)
            if (error) toast({ title: `Error archiving ${tbl}`, description: error.message, variant: 'destructive' })
          }
        } catch (e: any) {
          toast({ title: 'Error', description: e.message, variant: 'destructive' })
          return
        }
      }
      const idSet = new Set(selectedRows.map(d => d.id))
      setDocs(prev => prev.map(d => idSet.has(d.id) ? { ...d, status: 'archived' } : d))
      toast({ title: 'Documents Archived', description: `${selectedRows.length} documents have been archived.` })
    } else if (action === 'delete') {
      const confirmed = await confirmDialog({
        title: 'Delete Documents',
        description: `Are you sure you want to permanently delete ${selectedRows.length} documents? This cannot be undone.`,
        confirmText: 'Delete Permanently',
        variant: 'destructive',
      })
      if (!confirmed) return
      if (isSupabaseConfigured()) {
        try {
          const byType = selectedRows.reduce((acc: Record<string, string[]>, d) => {
            const tbl = getTableNameForDocType(d.type)
            if (tbl) { acc[tbl] = acc[tbl] || []; acc[tbl].push(d.id) }
            return acc
          }, {})
          for (const [tbl, ids] of Object.entries(byType)) {
            const { error } = await supabase.from(tbl).delete().in('id', ids)
            if (error) toast({ title: `Error deleting from ${tbl}`, description: error.message, variant: 'destructive' })
          }
        } catch (e: any) {
          toast({ title: 'Error', description: e.message, variant: 'destructive' })
          return
        }
      }
      const idSet = new Set(selectedRows.map(d => d.id))
      setDocs(prev => prev.filter(d => !idSet.has(d.id)))
      toast({ title: 'Documents Deleted', description: `${selectedRows.length} documents permanently deleted.` })
    }
  }

  const activeDocs = docs.filter(d => selectedFolder === 'all' || d.type === selectedFolder)
  const folders = [
    { id: 'all', label: 'All Files', icon: FolderOpen },
    { id: 'Quotation', label: 'Quotations', icon: FileText },
    { id: 'Invoice', label: 'Invoices', icon: Receipt },
    { id: 'SOW', label: 'SOWs', icon: ClipboardList },
    { id: 'Agreement', label: 'Agreements', icon: HandshakeIcon },
    { id: 'PRD', label: 'PRDs', icon: FolderKanban },
    { id: 'Marketing', label: 'Marketing', icon: FileText },
  ]

  return (
    <div className="space-y-6">
      <PageHeader
        title="Documents Vault"
        description="Centralized repository for all Netgain business documents, approvals, and signatures."
        breadcrumbs={[
          { label: 'Business' },
          { label: 'Documents Vault' }
        ]}
      />

      {loading ? (
        <TableSkeleton rows={8} cols={6} />
      ) : (
        <>
          {/* Folder Grouping Tabs */}
          <div className="flex flex-wrap items-center gap-2">
            {folders.map(folder => {
              const Icon = folder.icon
              const isActive = selectedFolder === folder.id
              const count = folder.id === 'all' ? docs.length : docs.filter(d => d.type === folder.id).length
              return (
                <Button
                  key={folder.id}
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => setSelectedFolder(folder.id)}
                  className={`flex items-center gap-2 h-8 px-3.5 rounded-lg text-xs font-medium whitespace-nowrap ${
                    isActive 
                      ? 'bg-primary/10 border-primary/40 text-primary font-semibold hover:bg-primary/15 hover:text-primary' 
                      : 'bg-card border-border text-muted-foreground hover:text-foreground hover:bg-accent'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  {folder.label}
                  <Badge variant="secondary" className={`ml-0.5 text-[10px] px-1.5 py-0 border-0 ${isActive ? 'bg-primary/15 text-primary' : 'bg-muted text-muted-foreground'}`}>
                    {count}
                  </Badge>
                </Button>
              )
            })}
          </div>

          <DataTable
            data={activeDocs}
            columns={columns}
            searchPlaceholder="Search documents by ID, client, title..."
            searchKeys={['docId', 'client', 'title']}
            exportFileName="documents_vault"
            onRowClick={handleOpenDetails}
            initialSearch={searchParams.get('search') || searchParams.get('client') || ''}
            savedFiltersKey="vault"
            enableBulkSelect={true}
            bulkActions={[
              { label: 'Archive Selected', action: 'archive', icon: Archive },
              { label: 'Delete Selected', action: 'delete', variant: 'destructive', icon: Trash2 }
            ]}
            onBulkAction={handleBulkAction}
            filterDefs={[
              {
                key: 'type',
                label: 'Doc Type',
                options: ['Quotation', 'Invoice', 'SOW', 'Agreement', 'PRD', 'Marketing'].map(t => ({ label: t, value: t }))
              },
              {
                key: 'status',
                label: 'Doc Status',
                options: ['draft', 'sent', 'paid', 'approved', 'signed', 'archived'].map(s => ({ label: s.toUpperCase(), value: s }))
              }
            ]}
            emptyTitle="No documents found"
            emptyDescription="Create documents in their respective modules to see them here."
            emptyIcon={Archive}
          />
        </>
      )}

      {/* Sliding Details Drawer */}
      <AnimatePresence>
        {selectedDoc && showDetails && (
          <div className="fixed inset-0 z-40 bg-black/60 backdrop-blur-xs flex justify-end">
            <motion.div
              initial={{ x: '100%' }}
              animate={{ x: 0 }}
              exit={{ x: '100%' }}
              transition={{ type: 'tween', duration: 0.25 }}
              className="w-full max-w-xl bg-background border-l border-border h-full flex flex-col justify-between shadow-2xl overflow-y-auto text-foreground z-50"
            >
              {/* Drawer Header */}
              <div className="border-b border-border p-5 flex justify-between items-center bg-card">
                <div className="flex items-center gap-3">
                  <div className="rounded-lg p-2 bg-[#D4AF37]/5 border border-[#D4AF37]/20 text-[#D4AF37]">
                    <FileText className="h-5 w-5" />
                  </div>
                  <div>
                    <h2 className="font-bold text-sm tracking-wide leading-tight truncate max-w-[280px]">
                      {selectedDoc.title}
                    </h2>
                    <p className="text-[10px] text-muted-foreground font-sans tabular-nums-lining mt-0.5">{selectedDoc.docId}</p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <Badge variant="outline" className="text-[10px] border-[#D4AF37]/30 text-[#D4AF37] capitalize">
                    {selectedDoc.status}
                  </Badge>
                  <Button variant="outline" size="icon" aria-label="Action" className="h-7 w-7 text-muted-foreground hover:text-foreground border-border bg-transparent" onClick={() => setShowDetails(false)}>
                    <X className="h-4 w-4" />
                  </Button>
                </div>
              </div>

              {/* Drawer Body */}
              <div className="flex-1 p-6 space-y-6 overflow-y-auto">
                
                {/* 0. Tags & Quick Actions */}
                <div className="flex flex-col gap-3">
                  <div className="flex items-center justify-between">
                    <div className="flex flex-wrap gap-1.5 items-center">
                      <Tag className="h-3.5 w-3.5 text-muted-foreground mr-1" />
                      {Array.from(new Set([...(selectedDoc.tags || []), ...(customTags[selectedDoc.id] || [])])).map(tag => (
                        <Badge key={tag} variant="secondary" className="bg-card text-emerald-400 hover:bg-card border border-emerald-900/30 text-[9px] capitalize pr-1 flex items-center gap-1">
                          {tag}
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            aria-label={`Remove ${tag} tag`}
                            onClick={() => handleRemoveTag(selectedDoc.id, tag)}
                            className="-mr-1 h-4 w-4 rounded-full p-0 text-muted-foreground hover:bg-transparent hover:text-foreground"
                          >
                            <X className="h-3 w-3" />
                          </Button>
                        </Badge>
                      ))}
                      <div className="ml-1 flex items-center gap-1 rounded-full border border-border bg-card px-2 py-0.5 transition-colors focus-within:border-[#D4AF37]/50">
                        <Input
                          type="text"
                          placeholder="Add tag..."
                          aria-label="New document tag"
                          value={newTag}
                          onChange={e => setNewTag(e.target.value)}
                          onKeyDown={e => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              handleAddTag(selectedDoc.id);
                            }
                          }}
                          className="h-6 w-20 border-0 bg-transparent px-0 text-[10px] shadow-none focus-visible:ring-0"
                        />
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          aria-label="Add tag"
                          onClick={() => handleAddTag(selectedDoc.id)}
                          className="h-5 w-5 rounded-full p-0 text-muted-foreground hover:bg-transparent hover:text-[#D4AF37]"
                        >
                          <Plus className="h-3 w-3" />
                        </Button>
                      </div>
                    </div>
                  </div>
                  
                  <Button 
                    variant="outline" 
                    className="w-full h-8 text-xs border-border text-muted-foreground hover:text-foreground hover:bg-card gap-2"
                    onClick={() => setShowPreview(true)}
                  >
                    <Expand className="h-3.5 w-3.5" /> Open Full Preview
                  </Button>
                </div>

                {/* 1. Document Lifecycle Progress Tracker */}
                <div className="space-y-3">
                  <h3 className="text-[10px] font-bold uppercase tracking-wider text-primary dark:text-orchid">Workflow Status</h3>
                  <div className={`grid ${selectedDoc.type === 'Invoice' ? 'grid-cols-1 md:grid-cols-4' : 'grid-cols-1 md:grid-cols-5'} gap-1.5 text-center text-[10px] font-medium font-sans text-muted-foreground`}>
                    {(selectedDoc.type === 'Invoice' ? [
                      { l: 'Draft', active: ['draft', 'sent', 'sent to client', 'viewed', 'paid', 'completed'].includes(selectedDoc.status.toLowerCase()) },
                      { l: 'Sent', active: ['sent', 'sent to client', 'viewed', 'paid', 'completed'].includes(selectedDoc.status.toLowerCase()) },
                      { l: 'Viewed', active: ['viewed', 'paid', 'completed'].includes(selectedDoc.status.toLowerCase()) },
                      { l: 'Paid', active: ['paid', 'completed'].includes(selectedDoc.status.toLowerCase()) }
                    ] : selectedDoc.type === 'PRD' || selectedDoc.type === 'Marketing' ? [
                      { l: 'Draft', active: ['draft', 'internal review', 'approved', 'sent to client', 'viewed', 'completed'].includes(selectedDoc.status.toLowerCase()) },
                      { l: 'Reviewed', active: ['internal review', 'approved', 'sent to client', 'viewed', 'completed'].includes(selectedDoc.status.toLowerCase()) },
                      { l: 'Approved', active: ['approved', 'sent to client', 'viewed', 'completed'].includes(selectedDoc.status.toLowerCase()) },
                      { l: 'Sent', active: ['sent to client', 'viewed', 'completed'].includes(selectedDoc.status.toLowerCase()) },
                      { l: 'Completed', active: ['completed'].includes(selectedDoc.status.toLowerCase()) }
                    ] : [
                      { l: 'Draft', active: ['draft', 'internal review', 'approved', 'sent to client', 'viewed', 'signed', 'completed'].includes(selectedDoc.status.toLowerCase()) },
                      { l: 'Reviewed', active: ['internal review', 'approved', 'sent to client', 'viewed', 'signed', 'completed'].includes(selectedDoc.status.toLowerCase()) },
                      { l: 'Approved', active: ['approved', 'sent to client', 'viewed', 'signed', 'completed'].includes(selectedDoc.status.toLowerCase()) },
                      { l: 'Sent', active: ['sent to client', 'viewed', 'signed', 'completed'].includes(selectedDoc.status.toLowerCase()) },
                      { l: 'Signed', active: ['signed', 'completed'].includes(selectedDoc.status.toLowerCase()) }
                    ]).map((step, idx) => (
                      <div key={idx} className="space-y-1.5">
                        <div className={`h-1.5 rounded-full transition-all duration-300 ${step.active ? 'gold-gradient' : 'bg-muted'}`} />
                        <p className={step.active ? 'text-[#D4AF37] font-semibold' : ''}>{step.l}</p>
                      </div>
                    ))}
                  </div>
                </div>

                {/* 2. Operations / Workflow Actions */}
                <div className="bg-card border border-border rounded-xl p-4 space-y-4">
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-[#D4AF37]">Approvals & Operations</h3>
                    <Badge variant="outline" className="text-[9px] border-border text-muted-foreground capitalize">
                      Role: {user?.role || 'Guest'}
                    </Badge>
                  </div>

                  <div className="flex flex-wrap gap-2 pt-1">
                    {/* Employee: Send for Approval */}
                    {selectedDoc.status.toLowerCase() === 'draft' && (
                      <Button
                        size="sm"
                        disabled={actionLoading}
                        onClick={() => handleDocAction('request_approval')}
                        className="h-8 text-xs font-bold gold-gradient text-black flex-1"
                      >
                        {actionLoading ? <RefreshCw className="h-3 w-3 animate-spin mr-1" /> : <Send className="h-3 w-3 mr-1" />}
                        Send for Approval
                      </Button>
                    )}

                    {/* Founder/Admin: Approve / Reject / Request Revision */}
                    {selectedDoc.status.toLowerCase() === 'internal review' && (
                      <>
                        <Button
                          size="sm"
                          disabled={actionLoading || !isFounder}
                          onClick={() => handleDocAction('approve')}
                          className="h-8 text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white flex-1 border-none"
                        >
                          {actionLoading ? <RefreshCw className="h-3 w-3 animate-spin mr-1" /> : 'Approve'}
                        </Button>
                        <Button
                          size="sm"
                          disabled={actionLoading || !isFounder}
                          onClick={() => { setShowRevisionModal(true); setRevisionNotes(''); }}
                          className="h-8 text-xs font-bold bg-amber-600 hover:bg-amber-700 text-white flex-1 border-none"
                        >
                          Revision Needed
                        </Button>
                      </>
                    )}

                    {/* Send for Signature */}
                    {selectedDoc.status.toLowerCase() === 'approved' && (
                      <Button
                        size="sm"
                        disabled={actionLoading}
                        onClick={() => handleDocAction('send_for_signature')}
                        className="h-8 text-xs font-bold gold-gradient text-black flex-1"
                      >
                        {actionLoading ? <RefreshCw className="h-3 w-3 animate-spin mr-1" /> : <Send className="h-3 w-3 mr-1" />}
                        Send for Signature
                      </Button>
                    )}

                    {/* Resend / Cancel Signing */}
                    {['sent to client', 'viewed'].includes(selectedDoc.status.toLowerCase()) && (
                      <>
                        <Button
                          size="sm"
                          disabled={actionLoading}
                          onClick={copySigningLink}
                          className="h-8 text-xs font-bold border-[#D4AF37]/30 text-[#D4AF37] hover:bg-[#D4AF37]/10 flex-1 bg-transparent"
                        >
                          {copiedLink ? <CopyCheck className="h-3 w-3 mr-1" /> : <Copy className="h-3 w-3 mr-1" />}
                          {copiedLink ? 'Copied' : 'Copy Signing Link'}
                        </Button>
                        {isFounder && (
                          <Button
                            size="sm"
                            disabled={actionLoading}
                            onClick={() => handleDocAction('cancel_signing')}
                            className="h-8 text-xs font-bold bg-red-500 hover:bg-red-600 text-white flex-1 border-none"
                          >
                            Cancel Signing
                          </Button>
                        )}
                      </>
                    )}

                    {/* Needs Revision: New Version creation */}
                    {selectedDoc.status.toLowerCase() === 'needs revision' && (
                      <Button
                        size="sm"
                        disabled={actionLoading}
                        onClick={() => handleDocAction('create_version')}
                        className="h-8 text-xs font-bold gold-gradient text-black flex-1"
                      >
                        {actionLoading ? <RefreshCw className="h-3 w-3 animate-spin mr-1" /> : <Layers className="h-3 w-3 mr-1" />}
                        Create Version {selectedDoc.raw?.version ? selectedDoc.raw.version + 1 : 2}
                      </Button>
                    )}

                    {/* Completed / Locked State */}
                    {['signed', 'completed'].includes(selectedDoc.status.toLowerCase()) && (
                      <div className="w-full text-center py-2 px-3 bg-emerald-500/10 border border-emerald-500/20 rounded-lg text-emerald-700 dark:text-emerald-400 text-xs font-medium flex items-center justify-center gap-1.5">
                        <CheckCircle2 className="h-4 w-4" /> This document is complete and locked.
                      </div>
                    )}
                  </div>
                </div>

                {/* 3. Secure E-Signature Certificate (if signed) */}
                {signatureInfo && (
                  <div className="bg-card border border-border rounded-xl p-4 space-y-3 font-sans">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-primary dark:text-orchid flex items-center gap-1.5">
                      <ShieldCheck className="h-4 w-4 text-primary dark:text-orchid" /> Signature Audit Certificate
                    </h3>
                    <div className="border-t border-border pt-2 space-y-2 text-xs text-muted-foreground font-sans">
                      <div className="flex justify-between"><span className="text-muted-foreground">Signee Name</span><span className="text-foreground font-medium">{signatureInfo.client_name}</span></div>
                      {signatureInfo.company && <div className="flex justify-between"><span className="text-muted-foreground">Company</span><span className="text-foreground">{signatureInfo.company}</span></div>}
                      <div className="flex justify-between"><span className="text-muted-foreground">Email</span><span>{signatureInfo.email}</span></div>
                      <div className="flex justify-between"><span className="text-muted-foreground">Signature Type</span><span className="capitalize">{signatureInfo.signature_type}</span></div>
                      <div className="flex justify-between"><span className="text-muted-foreground">Date/Time</span><span className="tabular-nums-lining">{new Date(signatureInfo.created_at).toLocaleString('en-IN')}</span></div>
                      <div className="flex justify-between"><span className="text-muted-foreground">Browser / OS</span><span className="truncate max-w-[200px]">{signatureInfo.browser} on {signatureInfo.operating_system}</span></div>
                      <div className="flex justify-between"><span className="text-muted-foreground">Client IP Address</span><span className="font-mono">{signatureInfo.ip_address}</span></div>
                      <div className="flex justify-between"><span className="text-muted-foreground">Doc SHA-256 Hash</span><span className="font-mono truncate max-w-[160px] text-muted-foreground hover:text-foreground" title={signatureInfo.document_hash}>{signatureInfo.document_hash}</span></div>
                      <div className="flex justify-between font-bold border-t border-border pt-2 text-primary dark:text-orchid"><span className="text-muted-foreground">Verification ID</span><span className="font-mono">{signatureInfo.verification_id}</span></div>
                    </div>
                  </div>
                )}

                {/* 4. Versions Management Section */}
                <div className="space-y-4">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-[#D4AF37]">Version History</h3>
                  {versions.length === 0 ? (
                    <p className="text-xs text-muted-foreground font-sans">No previous versions archived.</p>
                  ) : (
                    <div className="space-y-2.5">
                      <div className="flex gap-2 items-center bg-card border border-border rounded-xl p-3">
                        <div className="flex-1 grid grid-cols-1 md:grid-cols-2 gap-2 text-xs">
                          <div>
                            <Label className="text-[10px] text-muted-foreground block mb-1">Version A</Label>
                            <Select value={compVer1 || '__none__'} onValueChange={v => setCompVer1(v === '__none__' ? '' : v)}>
                              <SelectTrigger className="h-8 text-xs bg-card border-border"><SelectValue placeholder="Select version" /></SelectTrigger>
                              <SelectContent>
                                <SelectItem value="__none__">Select version</SelectItem>
                                {versions.map(v => <SelectItem key={v.id} value={String(v.version)}>v{v.version}</SelectItem>)}
                              </SelectContent>
                            </Select>
                          </div>
                          <div>
                            <Label className="text-[10px] text-muted-foreground block mb-1">Version B</Label>
                            <Select value={compVer2 || '__none__'} onValueChange={v => setCompVer2(v === '__none__' ? '' : v)}>
                              <SelectTrigger className="h-8 text-xs bg-card border-border"><SelectValue placeholder="Select version" /></SelectTrigger>
                              <SelectContent>
                                <SelectItem value="__none__">Select version</SelectItem>
                                {versions.map(v => <SelectItem key={v.id} value={String(v.version)}>v{v.version}</SelectItem>)}
                              </SelectContent>
                            </Select>
                          </div>
                        </div>
                        <Button
                          disabled={!compVer1 || !compVer2}
                          onClick={handleCompareVersions}
                          className="h-8 text-[10px] font-bold border-border bg-card text-muted-foreground hover:bg-[#D4AF37]/10"
                          variant="outline"
                        >
                          Compare
                        </Button>
                      </div>

                      {versions.map(v => (
                        <div key={v.id} className="flex justify-between items-center border border-border p-3 rounded-lg text-xs bg-muted/30">
                          <div>
                            <p className="font-semibold text-gold-dark dark:text-gold">Version {v.version}</p>
                            <p className="text-[10px] text-muted-foreground mt-0.5">
                              Created by {v.created_by || 'System'} on {new Date(v.created_at).toLocaleDateString('en-IN')}
                            </p>
                          </div>
                          <div className="flex gap-1.5">
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => handleRestoreVersion(v.version)}
                              disabled={actionLoading}
                              className="h-6 text-[9px] border-border text-muted-foreground hover:text-foreground bg-transparent"
                            >
                              Restore
                            </Button>
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={async () => {
                                setDownloadingId(`v_${v.id}`)
                                try {
                                  // Re-route to standard download with version override details
                                  toast({ title: 'Download Started', description: `Compiling Version ${v.version}...` })
                                  const payload = await buildPdfPayload(v.document_type, v.document_data, supabase)
                                  await generateAndSavePdf(payload, `${v.document_type}_v${v.version}_${v.document_data.client}`)
                                  toast({ title: '✅ Completed', description: `Version PDF downloaded.` })
                                } catch (err: any) {
                                  toast({ title: 'Failed', description: err.message, variant: 'destructive' })
                                } finally {
                                  setDownloadingId(null)
                                }
                              }}
                              disabled={downloadingId === `v_${v.id}`}
                              className="h-6 text-[9px] border-border text-muted-foreground hover:text-foreground bg-transparent"
                            >
                              {downloadingId === `v_${v.id}` ? '...' : <Download className="h-3 w-3" />}
                            </Button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* 5. Document Activity Logs (Timeline) */}
                <div className="space-y-4">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-[#D4AF37]">Activity History</h3>
                  {timeline.length === 0 ? (
                    <p className="text-xs text-muted-foreground font-sans">No logs recorded.</p>
                  ) : (
                    <div className="relative pl-4 border-l border-border space-y-4 text-xs font-sans">
                      {timeline.map((entry, idx) => {
                        const dateStr = new Date(entry.created_at).toLocaleString('en-IN', {
                          day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit'
                        })
                        return (
                          <div key={entry.id || idx} className="relative space-y-0.5">
                            {/* Dot overlay */}
                            <div className="absolute -left-[20px] top-1.5 h-2 w-2 rounded-full bg-primary dark:bg-orchid border-4 border-background" />
                            <div className="flex justify-between font-bold text-muted-foreground">
                              <span className="capitalize">{entry.event.replace('_', ' ')}</span>
                              <span className="text-[10px] text-muted-foreground font-normal">{dateStr}</span>
                            </div>
                            <p className="text-[10px] text-muted-foreground">By {entry.user_name}</p>
                            {entry.notes && (
                              <p className="text-[11px] text-muted-foreground bg-muted/30 p-2 rounded border border-border mt-1 font-sans italic">
                                "{entry.notes}"
                              </p>
                            )}
                          </div>
                        )
                      })}
                    </div>
                  )}
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Version Comparison Modal */}
      <Dialog open={!!(showCompare && comparisonResult)} onOpenChange={open => { if (!open) setShowCompare(false) }}>
        <DialogContent className="max-w-2xl bg-card border-border text-foreground max-h-[85vh] overflow-y-auto">
          <DialogHeader className="border-b border-border pb-4">
            <DialogTitle className="text-base font-bold text-foreground flex items-center gap-2">
              <Layers className="h-5 w-5 text-primary dark:text-orchid" /> Version Comparison
            </DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              Comparing Version {compVer1} vs. Version {compVer2}
            </DialogDescription>
          </DialogHeader>
          <div className="pt-2 text-xs">
            <Table className="min-w-[600px]">
              <TableHeader>
                <TableRow className="border-b border-border text-muted-foreground text-[10px] uppercase font-bold font-sans hover:bg-transparent">
                  <TableHead className="py-2 h-auto">Property</TableHead>
                  <TableHead className="py-2 h-auto">v{compVer1}</TableHead>
                  <TableHead className="py-2 h-auto">v{compVer2}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {(comparisonResult || []).map((res, idx) => (
                  <TableRow
                    key={idx}
                    className={`border-b border-border hover:bg-accent transition-colors ${res.changed ? 'bg-amber-500/10 text-amber-800 dark:text-amber-300' : 'text-muted-foreground'}`}
                  >
                    <TableCell className="py-2.5 font-bold">{res.label}</TableCell>
                    <TableCell className="py-2.5 font-sans truncate max-w-[200px]" title={res.val1}>{res.val1}</TableCell>
                    <TableCell className="py-2.5 font-sans truncate max-w-[200px]" title={res.val2}>{res.val2}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </DialogContent>
      </Dialog>

      {/* Revision Request Dialog Modal */}
      <Dialog open={showRevisionModal} onOpenChange={setShowRevisionModal}>
        <DialogContent className="max-w-md bg-card border-border text-foreground">
          <DialogHeader className="border-b border-border pb-4">
            <DialogTitle className="text-base font-bold text-foreground flex items-center gap-2">
              <AlertTriangle className="h-5 w-5 text-amber-500" /> Request Revision
            </DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              Log the revision request and details for the drafting employee.
            </DialogDescription>
          </DialogHeader>
          <div className="pt-2 space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="revisionNotes" className="text-xs text-muted-foreground">Revision Notes</Label>
              <Textarea
                id="revisionNotes"
                rows={4}
                value={revisionNotes}
                onChange={e => setRevisionNotes(e.target.value)}
                placeholder="Details of corrections, modifications, or budget adjustments required..."
                className="text-sm resize-none"
              />
            </div>
            <div className="flex gap-2 justify-end pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setShowRevisionModal(false)}
                className="h-9 text-xs border-border text-muted-foreground hover:text-foreground bg-transparent"
              >
                Cancel
              </Button>
              <Button
                type="button"
                onClick={() => {
                  setShowRevisionModal(false)
                  handleDocAction('request_revision', revisionNotes)
                }}
                className="h-9 text-xs bg-amber-600 hover:bg-amber-700 text-white border-none font-bold"
              >
                Submit Notes
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* File Preview Modal Overlay */}
      {showPreview && selectedDoc && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/90 backdrop-blur-md">
          <div className="w-full max-w-5xl h-[85vh] flex flex-col bg-background border border-border rounded-xl overflow-hidden shadow-2xl">
            {/* Modal Header */}
            <div className="flex justify-between items-center p-4 border-b border-border bg-card">
              <div className="flex items-center gap-3">
                <div className="rounded p-2 bg-emerald-500/10 text-emerald-400">
                  <FileText className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="font-bold text-foreground text-sm">{selectedDoc.title}</h3>
                  <p className="text-xs text-muted-foreground font-sans tabular-nums-lining mt-0.5">{selectedDoc.docId}</p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <Button variant="outline" size="sm" className="h-8 gap-2 bg-card text-muted-foreground border-border hover:text-foreground" onClick={() => handleDownload(selectedDoc)}>
                  <Download className="h-4 w-4" /> Download PDF
                </Button>
                <Button variant="ghost" size="icon" aria-label="Action" className="h-8 w-8 text-muted-foreground hover:text-foreground" onClick={() => setShowPreview(false)}>
                  <X className="h-5 w-5" />
                </Button>
              </div>
            </div>
            {/* Modal Body / iframe Placeholder */}
            <div className="flex-1 bg-muted/40 flex flex-col items-center justify-center text-center relative overflow-hidden" style={{ colorScheme: 'light' }}>
              {previewLoading ? (
                <div className="flex flex-col items-center justify-center gap-4">
                  <RefreshCw className="h-8 w-8 animate-spin text-gold" />
                  <p className="text-sm font-medium text-muted-foreground tracking-wide">Generating Document Preview...</p>
                </div>
              ) : previewBlobUrl ? (
                <iframe src={`${previewBlobUrl}#view=FitH`} className="w-full h-full border-0 bg-white" style={{ colorScheme: 'light' }} />
              ) : (
                <div className="flex flex-col items-center justify-center gap-3">
                  <p className="text-sm font-semibold text-muted-foreground">Failed to load document preview</p>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      <ConfirmDialog />
    </div>
  )
}

export default function VaultPage() {
  return (
    <Suspense fallback={<div className="flex items-center justify-center min-h-[50vh]"><div className="h-6 w-6 rounded-full border-2 border-gold/30 border-t-gold animate-spin" /></div>}>
      <VaultListContent />
    </Suspense>
  )
}
