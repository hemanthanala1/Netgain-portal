'use client'

import { type ReactNode, useEffect, useRef, useState } from 'react'
import { FileText, Download, Loader2 } from '@/components/ui/icons'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'

export function useDocumentPreview<T>() {
  const [previewDoc, setPreviewDoc] = useState<T | null>(null)
  const [previewBlobUrl, setUrl] = useState<string | null>(null)
  const [previewLoading, setLoading] = useState(false)
  const sequence = useRef(0)

  useEffect(() => () => { sequence.current++ }, [])
  useEffect(() => () => {
    if (previewBlobUrl) URL.revokeObjectURL(previewBlobUrl)
  }, [previewBlobUrl])

  function closePreview() {
    sequence.current++
    setPreviewDoc(null)
    setUrl(null)
    setLoading(false)
  }

  async function openPreview(doc: T, render: () => Promise<string | undefined | null>) {
    const request = ++sequence.current
    setPreviewDoc(doc)
    setLoading(true)
    setUrl(null)
    try {
      const url = await render()
      if (!url) throw new Error('Preview unavailable')
      if (request !== sequence.current) return URL.revokeObjectURL(url)
      setUrl(url)
    } catch (error) {
      if (request !== sequence.current) return
      closePreview()
      throw error
    } finally {
      if (request === sequence.current) setLoading(false)
    }
  }

  return { previewDoc, setPreviewDoc, previewBlobUrl, previewLoading, openPreview, closePreview }
}

export function DocumentPreviewModal({
  isOpen, onClose, onDownload, title, subTitle, blobUrl, loading, filename, actions,
}: {
  isOpen: boolean
  onClose: () => void
  onDownload: () => void
  title: string
  subTitle: string
  blobUrl: string | null
  loading: boolean
  filename: string
  actions?: ReactNode
}) {
  const frame = useRef<HTMLIFrameElement>(null)
  const [readyUrl, setReadyUrl] = useState<string | null>(null)

  // Inspect only the local Blob. Uploaded designs are printable HTML, while
  // generated PDFs can be saved directly without a second server render.
  async function download() {
    if (!blobUrl) return
    try {
      const response = await fetch(blobUrl)
      if (frame.current?.src.split('#')[0] !== blobUrl) return
      if (response.headers.get('content-type')?.startsWith('application/pdf')) {
        const link = document.createElement('a')
        link.href = blobUrl
        link.download = filename
        link.click()
        return
      }
      if (frame.current.contentWindow) return frame.current.contentWindow.print()
    } catch {
      // Fall back to the original download handler if the browser denied access.
    }
    onDownload()
  }

  return (
    <Dialog open={isOpen} onOpenChange={open => { if (!open) onClose() }}>
      <DialogContent className="z-[60] flex h-[90dvh] max-w-5xl flex-col gap-0 overflow-hidden bg-card p-0 text-foreground">
        <div className="flex shrink-0 items-center justify-between gap-3 border-b py-3 pl-4 pr-12">
          <div className="flex min-w-0 items-center gap-3">
            <FileText className="hidden h-5 w-5 shrink-0 text-muted-foreground sm:block" />
            <div className="min-w-0">
              <DialogTitle className="truncate text-sm font-semibold" title={title}>{title}</DialogTitle>
              <DialogDescription className="truncate text-xs tabular-nums">{subTitle}</DialogDescription>
            </div>
          </div>
          <div className="flex shrink-0 flex-wrap items-center justify-end gap-2">
          {actions}
          <Button variant="outline" size="sm" className="shrink-0 gap-2" aria-label="Download PDF"
            disabled={loading || !blobUrl || readyUrl !== blobUrl} onClick={download}>
            <Download className="h-4 w-4" /><span className="hidden sm:inline">Download PDF</span>
          </Button>
          </div>
        </div>
        <div className="flex min-h-0 flex-1 items-center justify-center bg-muted">
          {loading ? (
            <div role="status" className="flex items-center gap-2 text-sm text-muted-foreground">
              <Loader2 className="h-5 w-5 animate-spin" /> Preparing preview...
            </div>
          ) : blobUrl ? (
            <iframe title={title} src={blobUrl + '#view=FitH'} onLoad={() => setReadyUrl(blobUrl)}
              className="h-full w-full border-0 bg-white" style={{ colorScheme: 'light' }} />
          ) : <p className="text-sm text-muted-foreground">Preview unavailable</p>}
        </div>
      </DialogContent>
    </Dialog>
  )
}
