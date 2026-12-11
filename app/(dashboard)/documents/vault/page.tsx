'use client'
import { fetchStaffPdf } from '@/lib/staff-pdf-fetch'
import Link from 'next/link'
import { adminDocumentPreviewHref } from '@/lib/admin-document-preview'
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
import { Search, Plus, Download, Copy, Archive, ArchiveRestore, MoreHorizontal, Folder, File, Eye, ClipboardList, HandshakeIcon, FolderKanban, Trash2, Tag, Database, Expand, HardDrive, FileText, Receipt, FolderOpen } from 'lucide-react'
import { formatCurrency, formatDate } from '@/lib/utils'
import { useToast } from '@/hooks/use-toast'
import { buildPdfPayload } from '@/lib/pdf-payload-builder'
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
  
  const [loading, setLoading] = useState(true)
  const [downloadingVersionId, setDownloadingVersionId] = useState<string | null>(null)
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
              <DropdownMenuItem asChild className="cursor-pointer gap-2">
                <Link href={adminDocumentPreviewHref(doc.type, doc.id)} prefetch={false}>
                  <Eye className="h-4 w-4" /> {doc.type === 'PRD' || doc.type === 'Marketing' ? 'Open saved files' : 'Open PDF'}
                </Link>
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
  ], [toast])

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
    const cached = getCachedData<{ docs: VaultDoc[] }>('vault_docs')
    if (cached) {
      setDocs(cached.docs)
      setLoading(false)
    }
    try {
      const [
        quosRes,
        invsRes,
        sowsRes,
        agrsRes,
        prdsRes,
        mrktsRes
      ] = await Promise.all([
        supabase.from('quotations').select('*'),
        supabase.from('invoices').select('*'),
        supabase.from('sows').select('*'),
        supabase.from('agreements').select('*'),
        supabase.from('prds').select('*'),
        supabase.from('marketing_reports').select('*')
      ])

      const combined = [
        ...(quosRes.data || []).map(mapQuotation),
        ...(invsRes.data || []).map(mapInvoice),
        ...(sowsRes.data || []).map(mapSow),
        ...(agrsRes.data || []).map(mapAgreement),
        ...(prdsRes.data || []).map(mapPrd),
        ...(mrktsRes.data || []).map(mapMarketing)
      ].sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())

      setDocs(combined)
      setCachedData('vault_docs', { docs: combined })
    } catch (err: any) {
      console.error('Error fetching vault documents:', err)
      toast({ title: 'Error loading documents', description: err.message, variant: 'destructive' })
    } finally {
      setLoading(false)
    }
  }

  const handleRealtimeChange = (table: string, eventType: string, newRecord: any, oldRecord: any) => {
    if (table === 'document_signatures') {
      fetchDocuments()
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
      const tables = ['quotations', 'invoices', 'sows', 'agreements', 'prds', 'marketing_reports', 'document_signatures']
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

  const generateAndSavePdf = async (payload: any, filenamePrefix: string) => {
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
    const a = document.createElement('a')
    a.href = url
    a.download = `${filenamePrefix.replace(/\s+/g, '_')}.pdf`
    document.body.appendChild(a)
    a.click()
    document.body.removeChild(a)
    setTimeout(() => URL.revokeObjectURL(url), 1000)
    return url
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
                    asChild
                  >
                    <Link href={adminDocumentPreviewHref(selectedDoc.type, selectedDoc.id)} prefetch={false}>
                      <Expand className="h-3.5 w-3.5" />
                      {selectedDoc.type === 'PRD' || selectedDoc.type === 'Marketing' ? 'Open Saved Files' : 'Open Full Preview'}
                    </Link>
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
                                setDownloadingVersionId(`v_${v.id}`)
                                try {
                                  // Re-route to standard download with version override details
                                  toast({ title: 'Download Started', description: `Compiling Version ${v.version}...` })
                                  const payload = await buildPdfPayload(v.document_type, v.document_data, supabase)
                                  await generateAndSavePdf(payload, `${v.document_type}_v${v.version}_${v.document_data.client}`)
                                  toast({ title: '✅ Completed', description: `Version PDF downloaded.` })
                                } catch (err: any) {
                                  toast({ title: 'Failed', description: err.message, variant: 'destructive' })
                                } finally {
                                  setDownloadingVersionId(null)
                                }
                              }}
                              disabled={downloadingVersionId === `v_${v.id}`}
                              className="h-6 text-[9px] border-border text-muted-foreground hover:text-foreground bg-transparent"
                            >
                              {downloadingVersionId === `v_${v.id}` ? '...' : <Download className="h-3 w-3" />}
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
