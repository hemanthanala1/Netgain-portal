import type { SupabaseClient } from '@supabase/supabase-js'
import { formatPaymentTimestamp } from './date-format'
import { paymentMatchesOrderAmount } from './payment-validation'

type Payment = { id: string; order_id: string | null; amount: number | string; currency: string; status: string; created_at: number; method?: string }
type Order = { id: string; amount: number | string; currency: string; notes?: unknown }

export async function settleCapture(db: SupabaseClient, payment: Payment, order: Order, invoiceRef: string,
  currency: string, source: 'callback' | 'webhook', signature?: string) {
  const notes = order.notes as { invoice_id?: unknown } | null
  if (payment.status !== 'captured' || !payment.id || payment.order_id !== order.id ||
      !invoiceRef || notes?.invoice_id !== invoiceRef) return 'unmatched'
  const amount = Number(payment.amount)
  if (!Number.isSafeInteger(amount)) throw new Error('Invalid provider amount')
  const timestamp = new Date(Number(payment.created_at) * 1000).toISOString()
  const { data, error } = await db.rpc('settle_razorpay_capture', {
    invoice_ref: invoiceRef, payment_ref: payment.id, order_ref: order.id, amount_minor: amount,
    payment_currency: payment.currency, provider_matches: paymentMatchesOrderAmount(payment, order, currency),
    captured_at: timestamp, method: payment.method || 'Razorpay Online', signature: signature || null,
    history_action: `Payment received via Razorpay — Invoice marked Paid on ${formatPaymentTimestamp(timestamp)}`,
    actor: source === 'callback' ? 'Client / Razorpay' : 'Webhook / Razorpay',
  })
  if (error) throw error
  if (!['paid', 'already_paid', 'review'].includes(data)) throw new Error('Unexpected settlement result')
  return data as 'paid' | 'already_paid' | 'review'
}
