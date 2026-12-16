'use client'
import { fetchStaffPdf } from '@/lib/staff-pdf-fetch'
import React, { useEffect, useRef, useState } from 'react'
import { Loader2, FileText, ZoomIn, ZoomOut, RotateCcw } from '@/components/ui/icons'
import { Button } from '@/components/ui/button'
import type { PdfPayload } from '@/lib/pdf-template'
import { renderUploadedTemplate } from '@/lib/document-templates/client-render'

import { DocumentLayout } from '@/lib/document-templates/layout'

interface LivePreviewPanelProps {
  brand?: Pick<PdfPayload,'companySettings'|'bankSettings'|'founderSettings'>
  payload: Partial<PdfPayload> | null
  /** Delay between edits. The first preview starts immediately. */
  debounceMs?: number
  /** Whether the panel is visible (used for mobile toggle) */
  visible?: boolean
}

export function LivePreviewPanel({ payload, brand, debounceMs = 300, visible = true }: LivePreviewPanelProps) {
  const [result, setResult] = useState<{
    body: string; identity: string; url?: string; error?: string
  } | null>(null)
  const [zoom, setZoom] = useState(100)
  // Forms construct new objects on every render. Only changes to the request
  // body should schedule another preview.
  const local = payload?.templateId?.startsWith('ng4-') || payload?.templateId === 'default'
  const body = !local && visible && payload?.docType && payload.clientName ? JSON.stringify(payload) : ''
  const identity = JSON.stringify([payload?.docType, payload?.docNumber, payload?.companyName, payload?.clientName])
  const started = useRef(false)
  const loading = Boolean(body && body !== result?.body)
  const error = result?.body === body ? result.error : undefined
  const blobUrl = body && result?.identity === identity ? result.url : undefined

  useEffect(() => {
    if (!body) {
      started.current = false
      return
    }

    const controller = new AbortController()
    const { signal } = controller
    async function update() {
      started.current = true
      try {
        const draft = JSON.parse(body)
        let url = await renderUploadedTemplate(draft.docType, draft, false, signal)
        if (!url) {
          const response = await fetchStaffPdf('/api/generate-pdf', {
            method: 'POST', signal, body, headers: { 'Content-Type': 'application/json' },
          })
          if (!response.ok) {
            const result = await response.json().catch(() => ({}))
            throw new Error(result.error || 'Preview generation failed')
          }
          url = URL.createObjectURL(await response.blob())
        }
        if (signal.aborted) URL.revokeObjectURL(url)
        else setResult({ body, identity, url })
      } catch (error) {
        if (!signal.aborted) setResult({ body, identity, error: error instanceof Error ? error.message : 'Preview failed' })
      }
    }
    const timer = setTimeout(update, started.current ? debounceMs : 0)
    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [body, identity, debounceMs])

  useEffect(() => () => {
    if (result?.url) URL.revokeObjectURL(result.url)
  }, [result])

  if (!visible) return null

  return (
    <div className="flex flex-col h-full border border-border rounded-xl overflow-hidden bg-card">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-1 px-3 py-2 border-b border-border bg-card flex-shrink-0">
        <div className="flex items-center gap-2">
          <div className="w-1.5 h-1.5 rounded-full bg-lime-brand" />
          <span className="text-[11px] font-semibold text-foreground tracking-wide uppercase">Live Preview</span>
          {loading && <Loader2 className="h-3 w-3 animate-spin text-muted-foreground" />}
        </div>
        <div className="flex items-center gap-1">
          <Button
            variant="ghost"
            size="icon"
            type="button" aria-label="Zoom out"
            className="h-6 w-6 text-muted-foreground hover:text-foreground"
            onClick={() => setZoom(z => Math.max(60, z - 25))}
            title="Zoom out"
          >
            <ZoomOut className="h-3 w-3" />
          </Button>
          <span className="text-[10px] text-muted-foreground w-9 text-center font-mono">{zoom}%</span>
          <Button
            variant="ghost"
            size="icon"
            type="button" aria-label="Zoom in"
            className="h-6 w-6 text-muted-foreground hover:text-foreground"
            onClick={() => setZoom(z => Math.min(200, z + 25))}
            title="Zoom in"
          >
            <ZoomIn className="h-3 w-3" />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            type="button" aria-label="Reset zoom"
            className="h-6 w-6 text-muted-foreground hover:text-foreground"
            onClick={() => setZoom(100)}
            title="Reset zoom"
          >
            <RotateCcw className="h-3 w-3" />
          </Button>
        </div>
      </div>

      {/* Preview Area */}
      <div className="flex-1 bg-muted/40 overflow-auto relative">
        {!payload?.clientName ? (
          /* Empty state — waiting for form data */
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 text-center p-6">
            <div className="w-12 h-12 rounded-xl bg-gold/10 flex items-center justify-center border border-gold/20">
              <FileText className="h-6 w-6 text-gold" />
            </div>
            <p className="text-xs font-semibold text-foreground">Live Preview</p>
            <p className="text-[11px] text-muted-foreground max-w-[180px]">
              Enter client name and select services to see a real-time document preview
            </p>
          </div>
        ) : local ? (
          <div style={{containerType:'inline-size'}}>
            <div className="mx-auto bg-white text-left shadow-sm" style={{
              width:595,minHeight:842,padding:'32px 36px 52px',fontFamily:'NotoSans, Arial, sans-serif',
              zoom:'calc(100cqw / 595px * '+zoom/100+')',colorScheme:'light',
            }}>
              <DocumentLayout payload={{...brand,...payload}} logo="/icon-192.png" />
            </div>
          </div>
        ) : loading && !blobUrl ? (
          /* First-load spinner */
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3">
            <Loader2 className="h-6 w-6 animate-spin text-gold" />
            <p className="text-xs text-muted-foreground">Generating preview…</p>
          </div>
        ) : error ? (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 p-6 text-center">
            <p className="text-xs font-semibold text-destructive">Preview failed</p>
            <p className="text-[11px] text-muted-foreground">{error}</p>
          </div>
        ) : blobUrl ? (
          <iframe
            src={`${blobUrl}#toolbar=0&view=FitH`}
            className="block mx-auto h-full border-0 bg-white"
            style={{ width: `${zoom}%`, colorScheme: 'light' }}
            title="Document Preview"
          />
        ) : null}
      </div>

      {/* Footer hint */}
      <div className="px-3 py-1.5 border-t border-border bg-card flex-shrink-0">
        <p className="text-[11px] text-muted-foreground text-center">
          Preview updates automatically as you edit
        </p>
      </div>
    </div>
  )
}
