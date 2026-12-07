export function paymentMatchesInvoice(payment: any, order: any, invoice: any, currency: string): boolean {
  const amount = Math.round(Number(invoice?.amount) * 100)
  return Number.isSafeInteger(amount) && amount > 0
    && payment?.status === 'captured'
    && typeof payment.id === 'string' && payment.id.length > 0
    && typeof order?.id === 'string' && payment.order_id === order.id
    && order.notes?.invoice_id === invoice.doc_id
    && Number(payment.amount) === amount && Number(order.amount) === amount
    && payment.currency === currency && order.currency === currency
}
