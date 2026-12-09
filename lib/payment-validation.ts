export function paymentMatchesOrderAmount(payment: { amount: unknown; currency: string }, order: { amount: unknown; currency: string }, currency: string): boolean {
  const amount = Number(payment.amount)
  return Number.isSafeInteger(amount) && amount > 0 && amount === Number(order.amount)
    && payment.currency === currency && order.currency === currency
}

export function paymentMatchesInvoice(payment: any, order: any, invoice: any, currency: string): boolean {
  const amount = Math.round(Number(invoice?.amount) * 100)
  return Number.isSafeInteger(amount) && amount > 0
    && payment?.status === 'captured'
    && typeof payment.id === 'string' && payment.id.length > 0
    && typeof order?.id === 'string' && payment.order_id === order.id
    && order.notes?.invoice_id === invoice.doc_id
    && Number(payment.amount) === amount && paymentMatchesOrderAmount(payment, order, currency)
}
