import type { DocumentCategory } from './types'
import { fetchStaffPdf } from '@/lib/staff-pdf-fetch'

export type DocumentPayload = {
  docType: string
  docNumber: string
  templateId?: string
  [key: string]: any
}

export async function renderUploadedTemplate(
  category: DocumentCategory,
  document: DocumentPayload,
  print = false,
  signal?: AbortSignal
): Promise<string | null> {
  const templateId = String(document.templateId || '')
  if (!templateId.startsWith('tpl_')) return null

  // Open the print tab before awaiting fetch, so the browser recognizes it as a user action.
  const printWindow = print ? window.open('', '_blank') : null
  if (print && !printWindow) throw new Error('Allow pop-ups for this site to print the uploaded HTML template.')

  try {
    const response = await fetchStaffPdf('/api/document-templates/render-document', {
      method: 'POST',
      signal,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ category, templateId, document }),
    })
    const result = await response.json()
    if (!response.ok) throw new Error(result.error || 'Could not render the uploaded HTML template.')

    if (printWindow) {
      printWindow.document.open()
      printWindow.document.write(result.html)
      printWindow.document.close()
      window.setTimeout(() => {
        if (!printWindow.closed) printWindow.print()
      }, 700)
      return 'print'
    }

    return URL.createObjectURL(new Blob([result.html], { type: 'text/html;charset=utf-8' }))
  } catch (error) {
    printWindow?.close()
    throw error
  }
}
