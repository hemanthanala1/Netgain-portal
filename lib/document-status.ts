export type DocumentStatusRecord = {
  status?: string | null
  published?: boolean | null
  visibility_status?: string | null
  paid_at?: string | null
  payment_date?: string | null
  signed_at?: string | null
  due?: string | null
  due_date?: string | null
}

export const DOCUMENT_STATUS_LABELS: Record<string, string> = {
  draft: 'Draft', published: 'Published', hidden: 'Hidden', 'internal review': 'In Review',
  'needs revision': 'Changes Requested', approved: 'Approved', rejected: 'Declined',
  signed: 'Signed', paid: 'Paid', 'payment due': 'Payment Due', overdue: 'Overdue',
  archived: 'Archived', cancelled: 'Cancelled', void: 'Void', refunded: 'Refunded', completed: 'Completed', expired: 'Expired', converted: 'Converted',
}

export function normalizeDocumentStatus(value: unknown): string {
  const status = String(value || '').trim().toLowerCase().replace(/[_-]+/g, ' ').replace(/\s+/g, ' ')
  if (status === 'accepted') return 'approved'
  if (status === 'declined') return 'rejected'
  if (status === 'revision requested' || status === 'changes requested') return 'needs revision'
  return status
}

export function portalVisibility(doc: DocumentStatusRecord) {
  return doc.published !== true ? 'private' : doc.visibility_status === 'hidden' ? 'hidden' : 'published'
}

export function documentStatus(type: string, doc: DocumentStatusRecord, client = false, today?: string) {
  const status = normalizeDocumentStatus(doc.status)
  const visibility = portalVisibility(doc)
  if (!client && status === 'archived') return 'archived'
  if (client && type === 'Invoice') {
    if (status === 'cancelled' || status === 'canceled') return 'cancelled'
    if (status === 'void' || status === 'voided') return 'void'
    if (status === 'refunded' || status === 'archived') return status
  }
  if (type === 'Invoice' && (status === 'paid' || doc.paid_at || doc.payment_date)) return 'paid'
  if (status === 'signed' || doc.signed_at) return 'signed'
  if (['completed', 'expired', 'rejected', 'needs revision', 'converted'].includes(status)) return status
  if (status === 'approved' || (!client && status === 'internal review')) return status
  if (visibility === 'hidden' && !client) return 'hidden'
  if (type === 'Invoice' && (client || visibility === 'published')) {
    const due = (doc.due_date || doc.due || '').slice(0, 10)
    const date = today || new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date())
    return status === 'overdue' || (/^\d{4}-\d{2}-\d{2}$/.test(due) && due < date) ? 'overdue' : 'payment due'
  }
  return client || visibility === 'published' ? 'published' : 'draft'
}

export const documentStatusLabel = (status: string) => DOCUMENT_STATUS_LABELS[status] ?? 'Draft'

export function clientInvoicePaymentState(doc: DocumentStatusRecord): 'paid' | 'unpaid' | 'other' {
  const status = documentStatus('Invoice', doc, true)
  return status === 'paid' ? 'paid' : status === 'payment due' || status === 'overdue' ? 'unpaid' : 'other'
}
