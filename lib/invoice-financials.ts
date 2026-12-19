import { documentStatus, normalizeDocumentStatus, type DocumentStatusRecord } from './document-status'

export type FinancialInvoice = DocumentStatusRecord & { id?: string | null; amount?: number | string | null }

export function invoiceAmount(invoice: FinancialInvoice) {
  const amount = Number(invoice.amount)
  return Number.isFinite(amount) ? amount : 0
}

export function invoiceFinancialState(invoice: FinancialInvoice, today?: string) {
  const displayStatus = documentStatus('Invoice', invoice, false, today)
  return displayStatus === 'paid' ? 'paid' : displayStatus === 'overdue' ? 'overdue'
    : displayStatus === 'payment due' ? 'pending' : 'other'
}

export function isIssuedInvoice(invoice: FinancialInvoice) {
  const status = normalizeDocumentStatus(invoice.status)
  if (['archived', 'cancelled', 'canceled', 'void', 'voided', 'refunded'].includes(status)) return false
  return invoice.published === true || !!invoice.paid_at || !!invoice.payment_date ||
    ['paid', 'overdue', 'sent', 'viewed', 'published', 'payment due'].includes(status)
}

export function invoiceFinancialTotals(invoices: FinancialInvoice[], today?: string) {
  const seen = new Set<string>()
  return invoices.reduce((totals, invoice) => {
    if (invoice.id && seen.has(invoice.id)) return totals
    if (invoice.id) seen.add(invoice.id)
    if (!isIssuedInvoice(invoice)) return totals
    totals.total += invoiceAmount(invoice)
    const state = invoiceFinancialState(invoice, today)
    if (state === 'paid') totals.paid += invoiceAmount(invoice)
    if (state === 'overdue' || state === 'pending') totals.pending += invoiceAmount(invoice)
    if (state === 'overdue') {
      totals.overdue += invoiceAmount(invoice)
      totals.overdueCount++
    }
    return totals
  }, { total: 0, paid: 0, pending: 0, overdue: 0, overdueCount: 0 })
}
