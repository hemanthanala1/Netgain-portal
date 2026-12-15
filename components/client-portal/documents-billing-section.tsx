'use client'

import { documentStatus, documentStatusLabel } from '@/lib/document-status'
import { clientPdfUrl, fetchDocumentPdf } from '@/lib/document-pdf-session'
import { useEffect, useMemo, useRef, useState } from 'react'
import {
  AlertTriangle, ArrowLeft, Check, CheckCircle2, Download, Eye, FileSignature,
  Globe, Loader2, PenTool, Printer, RefreshCw, Type, X,
} from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Checkbox } from '@/components/ui/checkbox'
import { DataTable } from '@/components/ui/data-table'
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { useToast } from '@/hooks/use-toast'
import { buildDocumentTimeline, formatTimelineTimestamp } from '@/lib/date-format'
import { formatCurrency, formatDate } from '@/lib/utils'
import type { ClientDoc, ClientPortalSession } from './types'
import { SectionErrorBanner } from './section-feedback'

const SIGNATURE_FONTS = [
  { name: 'Dancing Script', value: 'DancingScript', family: 'Dancing Script, cursive' },
  { name: 'Alex Brush', value: 'AlexBrush', family: 'Alex Brush, cursive' },
  { name: 'Sacramento', value: 'Sacramento', family: 'Sacramento, cursive' },
]

function clientDocumentStatus(doc: ClientDoc) {
  return documentStatus(doc.type, { ...doc.raw, status: doc.status, signed_at: doc.signed_at }, true)
}
export function renderClientDocumentStatusBadge(status: string) {
  const color = ['signed', 'paid', 'approved', 'completed'].includes(status)
    ? 'text-emerald-700 dark:text-emerald-400 border-emerald-500/25 bg-emerald-500/10'
    : ['overdue', 'needs revision', 'rejected'].includes(status)
      ? 'text-rose-700 dark:text-rose-400 border-rose-500/25 bg-rose-500/10'
      : 'text-muted-foreground border-border bg-muted'
  return <Badge className={`text-[10px] ${color}`}>{documentStatusLabel(status)}</Badge>
}

interface DocumentsListSectionProps {
  activeTab: string
  docs: ClientDoc[]
  tabDocs: ClientDoc[]
  hasUnavailableDocParam: boolean
  error?: string | null
  onRetry?: () => void
  onSelectTab: (tab: string) => void
  onOpenDoc: (doc: ClientDoc) => void
  onDownloadPdf: (doc: ClientDoc) => void
}

export function DocumentsBillingSection({
  activeTab,
  docs,
  tabDocs,
  hasUnavailableDocParam,
  error,
  onRetry,
  onSelectTab,
  onOpenDoc,
  onDownloadPdf,
}: DocumentsListSectionProps) {
  const documentColumns = useMemo(() => [
    {
      header: 'Document Number',
      accessor: 'docId',
      sortable: true,
      cell: (doc: ClientDoc) => (
        <span className="font-sans tabular-nums-lining text-primary font-semibold">{doc.docId}</span>
      ),
    },
    {
      header: 'Title',
      accessor: 'title',
      sortable: true,
      cell: (doc: ClientDoc) => (
        <span className="font-semibold text-foreground">{doc.title}</span>
      ),
    },
    {
      header: 'Version',
      accessor: 'published_version',
      sortable: true,
      cell: (doc: ClientDoc) => (
        <span className="text-muted-foreground">V{doc.published_version}</span>
      ),
    },
    {
      header: 'Date Shared',
      accessor: 'date',
      sortable: true,
      cell: (doc: ClientDoc) => (
        <span className="text-muted-foreground">{formatDate(doc.date)}</span>
      ),
    },
    {
      header: 'Status',
      accessor: 'displayStatus',
      sortable: true,
      cell: (doc: ClientDoc) => renderClientDocumentStatusBadge(clientDocumentStatus(doc)),
    },
    {
      header: 'Value / Amount',
      accessor: 'amount',
      sortable: true,
      className: 'text-right whitespace-nowrap tabular-nums',
      cell: (doc: ClientDoc) => (
        <span className="font-bold text-primary">
          {doc.type === 'Marketing' ? '—' : (doc.amount > 0 ? formatCurrency(doc.amount) : '—')}
        </span>
      ),
    },
    {
      header: 'Actions',
      accessor: 'actions',
      className: 'text-right',
      cell: (doc: ClientDoc) => (
        <div className="flex justify-end gap-1.5" onClick={e => e.stopPropagation()}>
          <Button onClick={() => onOpenDoc(doc)} variant="outline" size="sm" className="h-7 text-[10px] border-border bg-transparent text-foreground/90">
            View
          </Button>
          <Button onClick={() => onDownloadPdf(doc)} variant="ghost" size="icon" aria-label={`Download ${doc.docId}`} className="h-7 w-7 text-primary hover:bg-primary/10">
            <Download className="h-3.5 w-3.5" />
          </Button>
        </div>
      ),
    },
  ], [onDownloadPdf, onOpenDoc])

  if (error) {
    return <SectionErrorBanner message={error} onRetry={onRetry} />
  }

  return (
    <div className="p-4 sm:p-6 lg:px-8 space-y-4">
      <div>
        <h1 className="workspace-title capitalize ">
          {activeTab === 'documents' ? 'Documents' : activeTab === 'invoices' ? 'Billing' : activeTab === 'sow' ? 'Scope of Work' : activeTab}
        </h1>
        <p className="text-xs text-muted-foreground mt-1">View shared documents by category, search, or status.</p>
      </div>

      {hasUnavailableDocParam && (
        <p role="status" className="text-sm text-muted-foreground">This document is unavailable in your portal.</p>
      )}

      {activeTab !== 'invoices' && (
        <nav aria-label="Document categories" className="segments">
          {([
            ['documents', 'All documents', null],
            ['quotations', 'Quotations', 'Quotation'],
            ['sow', 'Scope of Work', 'SOW'],
            ['agreements', 'Agreements', 'Agreement'],
          ] as const).map(([tab, label, type]) => (
            <button key={tab} className="segment" aria-pressed={activeTab === tab} onClick={() => onSelectTab(tab)}>
              {label}<span className="segment-count">{docs.filter(d => type ? d.type === type : d.type !== 'Invoice').length}</span>
            </button>
          ))}
        </nav>
      )}

      <DataTable
        compact={row => ({ title: row.title || row.docId, subtitle: row.docId, value: row.type !== 'Marketing' && row.amount > 0 ? formatCurrency(row.amount) : '–', status: documentStatusLabel(row.displayStatus) })}
        tabletColumns={['title', 'amount', 'displayStatus', 'actions']}
        key={activeTab}
        filterDefs={[
          ...(activeTab === 'documents' ? [{
            key: 'type',
            label: 'Document type',
            options: [
              { label: 'Quotation', value: 'Quotation' },
              { label: 'Scope of Work', value: 'SOW' },
              { label: 'Agreement', value: 'Agreement' },
              { label: 'Report', value: 'Marketing' },
            ],
          }] : []),
          {
            key: 'displayStatus',
            label: 'Status',
            options: Array.from(new Set(tabDocs.map(clientDocumentStatus))).sort().map(status => ({
              label: documentStatusLabel(status),
              value: status,
            })),
          },
        ]}
        emptyTitle="No documents found"
        emptyDescription="Try another category, status, or search."
        data={tabDocs.map(doc => ({ ...doc, displayStatus: clientDocumentStatus(doc) }))}
        columns={documentColumns}
        searchPlaceholder="Search documents by ID or Title..."
        searchKeys={['docId', 'title']}
        exportFileName={`client_${activeTab}`}
        onRowClick={onOpenDoc}
      />
    </div>
  )
}

interface DocumentViewerSectionProps {
  currentDoc: ClientDoc
  activeTab: string
  session: ClientPortalSession | null
  companySettings: any
  pdfRevision: number
  documentLoading: boolean
  documentError: string
  documentRetryKey: number
  submittingAction: boolean
  onBack: () => void
  onDownloadPdf: (doc: ClientDoc) => void
  onPrintDocument: () => void
  onApproveQuotation: () => Promise<void>
  onDeclineDocument: () => Promise<void>
  onPayInvoice: (doc: ClientDoc) => Promise<void>
  onRequestRevision: (notes: string) => Promise<boolean>
  onSubmitSignature: (payload: {
    signerName: string
    sigType: 'draw' | 'type'
    savedDrawData: string | null
    selectedFont: string
    signingAgreed: boolean
  }) => Promise<boolean>
  setDocumentLoading: (v: boolean) => void
  setDocumentError: (v: string) => void
  setDocumentRetryKey: (fn: (prev: number) => number) => void
}

export function DocumentViewerSection({
  currentDoc,
  session,
  companySettings,
  pdfRevision,
  documentLoading,
  documentError,
  documentRetryKey,
  submittingAction,
  onBack,
  onDownloadPdf,
  onPrintDocument,
  onApproveQuotation,
  onDeclineDocument,
  onPayInvoice,
  onRequestRevision,
  onSubmitSignature,
  setDocumentLoading,
  setDocumentError,
  setDocumentRetryKey,
}: DocumentViewerSectionProps) {
  const { toast } = useToast()

  // Signature & Revision dialog state scoped locally to the viewer workflow
  const [showSignModal, setShowSignModal] = useState(false)
  const [signerName, setSignerName] = useState('')
  const [signingAgreed, setSigningAgreed] = useState(false)
  const [showRevisionModal, setShowRevisionModal] = useState(false)
  const [revisionNotes, setRevisionNotes] = useState('')

  const [sigType, setSigType] = useState<'draw' | 'type'>('draw')
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [isDrawing, setIsDrawing] = useState(false)
  const [drawHistory, setDrawHistory] = useState<string[]>([])
  const [drawSaved, setDrawSaved] = useState(false)
  const [savedDrawData, setSavedDrawData] = useState<string | null>(null)
  const [selectedFont, setSelectedFont] = useState('DancingScript')
  const [typeSaved, setTypeSaved] = useState(false)

  const resetSignModalState = () => {
    setShowSignModal(false)
    setSignerName('')
    setSigningAgreed(false)
    setDrawHistory([])
    setDrawSaved(false)
    setSavedDrawData(null)
    setTypeSaved(false)
  }

  const getCoordinates = (e: any, canvas: HTMLCanvasElement) => {
    const rect = canvas.getBoundingClientRect()
    const clientX = e.touches ? e.touches[0].clientX : e.clientX
    const clientY = e.touches ? e.touches[0].clientY : e.clientY
    return {
      x: (clientX - rect.left) * (canvas.width / rect.width),
      y: (clientY - rect.top) * (canvas.height / rect.height),
    }
  }

  const startDrawing = (e: any) => {
    e.preventDefault()
    const canvas = canvasRef.current
    const ctx = canvas?.getContext('2d')
    if (!canvas || !ctx) return
    ctx.strokeStyle = '#1C1524'
    ctx.lineWidth = 3
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'
    const { x, y } = getCoordinates(e, canvas)
    ctx.beginPath()
    ctx.moveTo(x, y)
    setIsDrawing(true)
  }

  const draw = (e: any) => {
    if (!isDrawing) return
    e.preventDefault()
    const canvas = canvasRef.current
    const ctx = canvas?.getContext('2d')
    if (!canvas || !ctx) return
    const { x, y } = getCoordinates(e, canvas)
    ctx.lineTo(x, y)
    ctx.stroke()
  }

  const stopDrawing = () => {
    if (!isDrawing) return
    setIsDrawing(false)
    const canvas = canvasRef.current
    if (canvas) {
      setDrawHistory(prev => [...prev, canvas.toDataURL()])
    }
  }

  const clearCanvas = () => {
    const canvas = canvasRef.current
    const ctx = canvas?.getContext('2d')
    if (!canvas || !ctx) return
    ctx.clearRect(0, 0, canvas.width, canvas.height)
    setDrawHistory([])
    setDrawSaved(false)
    setSavedDrawData(null)
  }

  const undoCanvas = () => {
    const canvas = canvasRef.current
    const ctx = canvas?.getContext('2d')
    if (!canvas || !ctx || drawHistory.length === 0) return
    ctx.clearRect(0, 0, canvas.width, canvas.height)
    const newHistory = drawHistory.slice(0, -1)
    setDrawHistory(newHistory)
    setDrawSaved(false)
    setSavedDrawData(null)
    if (newHistory.length > 0) {
      const img = new Image()
      img.src = newHistory[newHistory.length - 1]
      img.onload = () => ctx.drawImage(img, 0, 0)
    }
  }

  const saveDrawnSignature = () => {
    const canvas = canvasRef.current
    if (!canvas || drawHistory.length === 0) {
      toast({ title: 'No signature found', description: 'Please draw your signature first.', variant: 'destructive' })
      return
    }
    setSavedDrawData(canvas.toDataURL('image/png'))
    setDrawSaved(true)
    toast({ title: 'Signature Saved', description: 'Draw signature saved successfully.' })
  }

  const saveTypedSignature = () => {
    if (!signerName.trim()) {
      toast({ title: 'Text empty', description: 'Please type your name for the signature.', variant: 'destructive' })
      return
    }
    setTypeSaved(true)
    toast({ title: 'Signature Saved', description: 'Typed signature font details saved.' })
  }

  const times = [
    currentDoc.signed_at ? new Date(currentDoc.signed_at).getTime() : 0,
    currentDoc.raw?.paid_at ? new Date(currentDoc.raw.paid_at).getTime() : 0,
    currentDoc.raw?.published_at ? new Date(currentDoc.raw.published_at).getTime() : 0,
    currentDoc.raw?.created_at ? new Date(currentDoc.raw.created_at).getTime() : 0,
    currentDoc.raw?.created ? new Date(currentDoc.raw.created).getTime() : 0,
    companySettings?.updatedAt ? new Date(companySettings.updatedAt).getTime() : 0,
  ]
  const vParam = `${Math.max(...times)}-${currentDoc.status || 'v'}-${pdfRevision}`
  const timeline = buildDocumentTimeline(currentDoc)
  const pdfUrl = clientPdfUrl(currentDoc)
  const identity = JSON.stringify([pdfUrl,vParam,documentRetryKey])
  const [preview,setPreview] = useState<{identity:string;url:string}>()
  useEffect(() => {
    const controller = new AbortController()
    let url = ''
    fetchDocumentPdf(pdfUrl,{signal:controller.signal}).then(async result => {
      if (!result.ok) throw new Error()
      const blob = await result.blob()
      if (controller.signal.aborted) return
      url = URL.createObjectURL(blob)
      setPreview({identity,url})
    }).catch(() => {
      if (controller.signal.aborted) return
      setDocumentLoading(false)
      setDocumentError('The document is unavailable. Please retry or contact Netgain.')
    })
    return () => {
      controller.abort()
      if (url) URL.revokeObjectURL(url)
    }
  },[identity,pdfUrl,setDocumentError,setDocumentLoading])

  return (
    <div className="p-4 sm:p-6 lg:px-8 space-y-5 sm:space-y-6 max-w-6xl">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 sm:gap-4 pb-4 border-b border-border">
        <div className="flex items-start sm:items-center gap-3 min-w-0">
          <Button onClick={onBack} variant="outline" size="sm" className="h-8 border-border bg-transparent text-foreground/90 gap-1.5 shrink-0">
            <ArrowLeft className="h-3.5 w-3.5" /> Back
          </Button>
          <div className="min-w-0">
            <h1 className="text-base sm:text-lg font-bold text-foreground flex items-center gap-2 flex-wrap">
              <span className="break-words">{currentDoc.title}</span>
              <Badge className="bg-primary/10 text-primary dark:text-orchid border border-primary/20 font-sans tabular-nums-lining text-[10px]">V{currentDoc.published_version}</Badge>
            </h1>
            <p className="text-[11px] text-muted-foreground font-sans mt-0.5">
              Issued: {formatDate(currentDoc.date)} · Ref: <span className="font-sans tabular-nums-lining font-medium">{currentDoc.docId}</span>
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
          <Button onClick={() => onDownloadPdf(currentDoc)} variant="outline" size="sm" className="h-8 text-xs border-border bg-transparent text-foreground/90 gap-1.5 flex-1 sm:flex-initial">
            <Download className="h-3.5 w-3.5" /> Download
          </Button>
          <Button onClick={onPrintDocument} variant="outline" size="sm" className="h-8 text-xs border-border bg-transparent text-foreground/90 gap-1.5 flex-1 sm:flex-initial">
            <Printer className="h-3.5 w-3.5" /> Print
          </Button>
        </div>
      </div>

      <div className="lg:hidden bg-primary/10 border border-primary/20 rounded-xl p-3 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-foreground/90">
        <span className="flex items-center gap-1.5 font-medium">
          <AlertTriangle className="h-4 w-4 text-primary shrink-0" />
          Mobile View: If you can only see the first page, open the full document in a new tab.
        </span>
        <Button
          onClick={() => {
            const vKey = `${currentDoc.status || ''}-${currentDoc.signed_at ? new Date(currentDoc.signed_at).getTime() : 0}-${pdfRevision}`
            window.open(currentDoc.token ? `/api/document-pdf?token=${currentDoc.token}&v=${vKey}` : `/api/document-pdf?id=${currentDoc.id}&type=${currentDoc.type}&v=${vKey}`, '_blank')
          }}
          size="sm"
          className="h-8 text-xs font-semibold shrink-0"
        >
          Open Full Document
        </Button>
      </div>

      <div className="flex flex-col lg:grid lg:grid-cols-4 gap-6">
        <div className="lg:col-span-3 bg-muted/30 border border-border rounded-2xl overflow-hidden shadow-lg relative h-[60dvh] sm:h-[68dvh] lg:h-[calc(100dvh-200px)] min-h-[340px]" style={{ colorScheme: 'light' }}>
          {documentLoading && (
            <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-3 bg-background/95" role="status" aria-live="polite">
              <Loader2 className="h-8 w-8 animate-spin text-primary" />
              <p className="text-sm font-semibold text-foreground">Loading document...</p>
              <p className="text-xs text-muted-foreground">Preparing a secure preview</p>
            </div>
          )}
          {documentError && (
            <div className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-3 bg-background/95 px-6 text-center">
              <AlertTriangle className="h-8 w-8 text-destructive" />
              <p className="text-sm font-semibold text-foreground">Document could not be loaded</p>
              <p className="text-xs text-muted-foreground max-w-sm">{documentError}</p>
              <Button
                size="sm"
                variant="outline"
                onClick={() => {
                  setDocumentError('')
                  setDocumentLoading(true)
                  setDocumentRetryKey(key => key + 1)
                }}
              >
                <RefreshCw className="h-3.5 w-3.5 mr-1.5" /> Retry
              </Button>
            </div>
          )}
          {preview?.identity === identity && <iframe
            key={identity}
            id="doc-viewer-iframe"
            src={preview.url+'#toolbar=0&view=FitH'}
            className="w-full h-full border-0 bg-white"
            style={{ colorScheme: 'light' }}
            title={currentDoc.title}
            scrolling="yes"
            onLoad={() => {
              setDocumentLoading(false)
              setDocumentError('')
            }}
            onError={() => {
              setDocumentLoading(false)
              setDocumentError('The document service returned an error. Please try again.')
            }}
          />}
        </div>

        <div className="lg:col-span-1 space-y-6">
          <Card className="bg-card border-border shadow-xl">
            <CardContent className="p-5 space-y-5">
              <div className="flex flex-col gap-2 pb-4 border-b border-border">
                <div className="flex justify-between items-center">
                  <span className="text-xs text-muted-foreground font-medium">Status</span>
                  {renderClientDocumentStatusBadge(clientDocumentStatus(currentDoc))}
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-xs text-muted-foreground font-medium">Version</span>
                  <span className="font-sans tabular-nums-lining font-bold text-foreground/90">V{currentDoc.published_version}</span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-xs text-muted-foreground font-medium">Published</span>
                  <span className="font-semibold text-foreground/90 text-xs">{formatDate(currentDoc.published_at)}</span>
                </div>
              </div>

              {!currentDoc.signed_at &&
                !['completed', 'signed', 'approved', 'needs revision', 'rejected'].includes(currentDoc.status?.toLowerCase() || '') &&
                ['Quotation', 'Agreement', 'SOW'].includes(currentDoc.type) && (
                  <div className="space-y-2 pt-2">
                    {currentDoc.type === 'Quotation' ? (
                      <Button onClick={onApproveQuotation} className="w-full text-xs font-semibold gap-2 h-9" disabled={submittingAction}>
                        {submittingAction ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <CheckCircle2 className="h-3.5 w-3.5" />}
                        Approve Quotation
                      </Button>
                    ) : (
                      <Button onClick={() => setShowSignModal(true)} className="w-full text-xs font-semibold gap-2 h-9">
                        <FileSignature className="h-3.5 w-3.5" />
                        Accept & Sign
                      </Button>
                    )}

                    <Button onClick={() => setShowRevisionModal(true)} variant="outline" className="w-full text-xs border-border bg-transparent text-foreground/90 hover:bg-accent h-9">
                      Request Changes
                    </Button>
                    <Button onClick={onDeclineDocument} variant="outline" className="w-full text-xs border-rose-500/20 text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 bg-transparent h-9" disabled={submittingAction}>
                      Decline / Reject
                    </Button>
                  </div>
                )}

              {currentDoc.status?.toLowerCase() === 'needs revision' && (
                <div className="bg-amber-500/10 border border-amber-500/20 rounded-xl p-4 text-center space-y-2 mt-2">
                  <AlertTriangle className="h-7 w-7 text-amber-600 dark:text-amber-400 mx-auto" />
                  <p className="text-xs font-bold text-amber-600 dark:text-amber-400">Revision Requested</p>
                  <p className="text-[10px] text-muted-foreground leading-normal">
                    Your change request has been sent to the Netgain team. We will update this document shortly.
                  </p>
                </div>
              )}

              {(currentDoc.signed_at ||
                ['completed', 'signed', 'approved'].includes(currentDoc.status?.toLowerCase() || '')) && (
                <div className="bg-emerald-500/10 border border-emerald-500/20 rounded-xl p-4 text-center space-y-2 mt-2">
                  <CheckCircle2 className="h-7 w-7 text-emerald-600 dark:text-emerald-400 mx-auto" />
                  <p className="text-xs font-bold text-emerald-600 dark:text-emerald-400">Approved & Signed</p>
                  <p className="text-[10px] text-muted-foreground leading-normal">
                    This document has been digitally confirmed and recorded.
                  </p>
                  {currentDoc.signed_at && (
                    <p className="text-[9px] text-muted-foreground">Signed on {formatDate(currentDoc.signed_at)}</p>
                  )}
                </div>
              )}

              {currentDoc.type === 'Invoice' && ['payment due', 'overdue'].includes(clientDocumentStatus(currentDoc)) && (
                <div className="pt-2">
                  {companySettings?.payment?.razorpayEnabled ? (
                    <Button onClick={() => onPayInvoice(currentDoc)} variant="default" className="w-full text-xs font-semibold gap-2 h-9">
                      Pay with Razorpay
                    </Button>
                  ) : (
                    <Button variant="outline" className="w-full text-xs font-semibold gap-2 h-9" disabled>
                      Online Payment Disabled
                    </Button>
                  )}
                </div>
              )}
            </CardContent>
          </Card>

          <Card className="bg-card border-border text-foreground">
            <CardHeader className="pb-3 border-b border-border/50">
              <CardTitle className="text-xs font-bold text-primary uppercase tracking-wider">Document Timeline</CardTitle>
            </CardHeader>
            <CardContent className="p-4 space-y-4 max-h-[220px] overflow-y-auto">
              {timeline.length > 0 ? timeline.map((h, i) => (
                <div key={i} className="flex gap-2.5 text-[11px]">
                  <div className="w-1.5 h-1.5 rounded-full bg-primary/50 mt-1.5 shrink-0" />
                  <div>
                    <p className="text-foreground/90 leading-snug">{h.action}</p>
                    <p className="text-[9px] text-muted-foreground mt-0.5">{formatTimelineTimestamp(h.date)}</p>
                  </div>
                </div>
              )) : <p className="text-[10px] text-muted-foreground">No timeline events are available yet.</p>}
            </CardContent>
          </Card>
        </div>
      </div>

      {/* SIGNATURE MODAL */}
      <Dialog open={showSignModal} onOpenChange={setShowSignModal}>
        <DialogContent className="w-[calc(100%-2rem)] sm:max-w-md max-h-[90dvh] overflow-y-auto bg-card border-border">
          <link href="https://fonts.googleapis.com/css2?family=Alex+Brush&family=Dancing+Script&family=Sacramento&display=swap" rel="stylesheet" />

          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-primary">
              <FileSignature className="h-5 w-5 text-primary" />
              Digitally Sign Document
            </DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              Sign document {currentDoc.docId} for proposed services value.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-4 text-xs">
            <div className="space-y-1.5">
              <Label htmlFor="sign-name" className="text-muted-foreground">Full Signature Name</Label>
              <Input
                id="sign-name"
                placeholder="Type your name to sign"
                value={signerName}
                onChange={e => setSignerName(e.target.value)}
                className="bg-muted/10 border-border text-foreground focus-visible:ring-gold"
              />
            </div>

            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <Label className="text-muted-foreground">Signature Input</Label>
                <ToggleGroup
                  type="single"
                  value={sigType}
                  onValueChange={(v) => { if (v) setSigType(v as 'draw' | 'type') }}
                  className="flex bg-muted/60 border border-border rounded-lg p-0.5 gap-0.5"
                >
                  <ToggleGroupItem
                    value="draw"
                    size="sm"
                    className="flex items-center gap-1 h-6 text-[10px] px-2 py-1 rounded-md font-medium text-muted-foreground data-[state=on]:bg-primary data-[state=on]:text-primary-foreground data-[state=on]:font-semibold"
                  >
                    <PenTool className="h-3 w-3" /> Draw
                  </ToggleGroupItem>
                  <ToggleGroupItem
                    value="type"
                    size="sm"
                    className="flex items-center gap-1 h-6 text-[10px] px-2 py-1 rounded-md font-medium text-muted-foreground data-[state=on]:bg-primary data-[state=on]:text-primary-foreground data-[state=on]:font-semibold"
                  >
                    <Type className="h-3 w-3" /> Type
                  </ToggleGroupItem>
                </ToggleGroup>
              </div>

              {sigType === 'draw' ? (
                <div className="space-y-2">
                  <div className="border border-border rounded-lg bg-white overflow-hidden relative group">
                    <canvas
                      ref={canvasRef}
                      width={360}
                      height={140}
                      className="w-full h-[140px] cursor-crosshair block bg-white"
                      onMouseDown={startDrawing}
                      onMouseMove={draw}
                      onMouseUp={stopDrawing}
                      onMouseLeave={stopDrawing}
                      onTouchStart={startDrawing}
                      onTouchMove={draw}
                      onTouchEnd={stopDrawing}
                    />
                    {!drawSaved && drawHistory.length === 0 && (
                      <div className="absolute inset-0 flex items-center justify-center pointer-events-none text-slate-400 text-xs font-sans">
                        Draw signature using Mouse / Touch here
                      </div>
                    )}
                    {drawSaved && (
                      <div className="absolute inset-0 bg-white/90 flex flex-col items-center justify-center text-emerald-700 text-xs font-bold pointer-events-none">
                        <CheckCircle2 className="h-5 w-5 mb-1" /> Signature Locked & Saved
                      </div>
                    )}
                  </div>
                  <div className="flex justify-between items-center">
                    <div className="flex gap-1">
                      <Button type="button" onClick={clearCanvas} variant="outline" className="h-7 px-2 text-[10px] border-border text-muted-foreground hover:text-foreground bg-transparent">
                        Clear
                      </Button>
                      <Button type="button" onClick={undoCanvas} variant="outline" className="h-7 px-2 text-[10px] border-border text-muted-foreground hover:text-foreground bg-transparent" disabled={drawHistory.length === 0}>
                        Undo
                      </Button>
                    </div>
                    <Button
                      type="button"
                      onClick={saveDrawnSignature}
                      variant="outline"
                      className={`h-7 px-2.5 text-[10px] gap-1 font-bold ${drawSaved ? 'border-emerald-500/25 text-emerald-700 dark:text-emerald-400 bg-emerald-500/10' : 'border-primary/30 text-primary dark:text-orchid hover:bg-primary/10'}`}
                    >
                      {drawSaved ? 'Saved ✔' : 'Save Signature'}
                    </Button>
                  </div>
                </div>
              ) : (
                <div className="space-y-3">
                  <div className="grid grid-cols-3 gap-1">
                    {SIGNATURE_FONTS.map(font => (
                      <Button
                        key={font.value}
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => { setSelectedFont(font.value); setTypeSaved(false) }}
                        className={`h-7 py-1 px-1.5 text-[10px] font-medium ${selectedFont === font.value ? 'border-primary bg-primary/10 text-primary dark:text-orchid hover:bg-primary/15' : 'border-border text-muted-foreground hover:text-foreground/90'}`}
                      >
                        {font.name}
                      </Button>
                    ))}
                  </div>
                  <div className="border border-border rounded-lg p-4 bg-white h-20 flex items-center justify-center relative overflow-hidden">
                    <p
                      className="text-2xl text-center text-[#1C1524] px-4 truncate"
                      style={{ fontFamily: SIGNATURE_FONTS.find(f => f.value === selectedFont)?.family || 'serif' }}
                    >
                      {signerName || 'Signature Preview'}
                    </p>
                    {typeSaved && (
                      <div className="absolute inset-0 bg-white/90 flex flex-col items-center justify-center text-emerald-700 text-xs font-bold pointer-events-none">
                        <CheckCircle2 className="h-5 w-5 mb-0.5" /> Signature Saved
                      </div>
                    )}
                  </div>
                  <div className="flex justify-end">
                    <Button
                      type="button"
                      onClick={saveTypedSignature}
                      variant="outline"
                      className={`h-7 px-2.5 text-[10px] gap-1 font-bold ${typeSaved ? 'border-emerald-500/25 text-emerald-700 dark:text-emerald-400 bg-emerald-500/10' : 'border-primary/30 text-primary dark:text-orchid hover:bg-primary/10'}`}
                    >
                      {typeSaved ? 'Saved ✔' : 'Save Signature'}
                    </Button>
                  </div>
                </div>
              )}
            </div>

            <label className="flex items-start gap-2.5 cursor-pointer leading-normal text-muted-foreground">
              <Checkbox checked={signingAgreed} onCheckedChange={checked => setSigningAgreed(!!checked)} className="mt-0.5" />
              <span>I confirm that I am authorized to sign on behalf of {session?.company} and accept the terms of this document.</span>
            </label>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={resetSignModalState}>Cancel</Button>
            <Button
              variant="default"
              disabled={submittingAction || !signerName.trim() || !signingAgreed || (sigType === 'draw' ? !drawSaved : !typeSaved)}
              onClick={async () => {
                if (sigType === 'draw' && !drawSaved) {
                  toast({ title: 'Signature Required', description: 'Please draw and click "Save Signature".', variant: 'destructive' })
                  return
                }
                if (sigType === 'type' && !typeSaved) {
                  toast({ title: 'Signature Required', description: 'Please type and click "Save Signature".', variant: 'destructive' })
                  return
                }
                const ok = await onSubmitSignature({
                  signerName,
                  sigType,
                  savedDrawData,
                  selectedFont,
                  signingAgreed,
                })
                if (ok) resetSignModalState()
              }}
              className="gap-2 font-semibold"
            >
              {submittingAction && <Loader2 className="h-4 w-4 animate-spin" />}
              Confirm Signature
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* REVISION NOTES MODAL */}
      <Dialog open={showRevisionModal} onOpenChange={setShowRevisionModal}>
        <DialogContent className="max-w-md bg-card border-border">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-primary">
              <AlertTriangle className="h-5 w-5 text-primary" />
              Request Document Revision
            </DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              Detail the updates or changes required before you sign.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3 py-3 text-xs">
            <Label htmlFor="rev-notes" className="text-muted-foreground">Change Request Details</Label>
            <Textarea
              id="rev-notes"
              placeholder="e.g. Please update scope milestones to week 4, modify setup fee from ₹15k to ₹12k..."
              value={revisionNotes}
              onChange={e => setRevisionNotes(e.target.value)}
              className="bg-muted/10 border-border text-foreground min-h-[120px] resize-y focus-visible:ring-gold"
            />
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => { setShowRevisionModal(false); setRevisionNotes('') }}>Cancel</Button>
            <Button
              variant="default"
              disabled={submittingAction || !revisionNotes.trim()}
              onClick={async () => {
                const ok = await onRequestRevision(revisionNotes.trim())
                if (ok) {
                  setShowRevisionModal(false)
                  setRevisionNotes('')
                }
              }}
              className="gap-2"
            >
              {submittingAction && <Loader2 className="h-4 w-4 animate-spin" />}
              Submit Request
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
