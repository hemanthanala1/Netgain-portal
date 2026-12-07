import { NextRequest, NextResponse } from 'next/server'
import { formatPaymentTimestamp } from '@/lib/date-format'
import { createClient } from '@supabase/supabase-js'
import Razorpay from 'razorpay'
import crypto from 'crypto'
import { canReadDocument } from '@/lib/document-access'
import { paymentMatchesInvoice } from '@/lib/payment-validation'
import { decrypt } from '@/lib/crypto-helper'
import { isMaskedValue, loadLatestCompanySettings } from '@/lib/settings-security'

let supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY
if (supabaseUrl && !supabaseUrl.startsWith('http://') && !supabaseUrl.startsWith('https://')) {
  supabaseUrl = `https://${supabaseUrl}.supabase.co`
}
const supabase = supabaseUrl && supabaseServiceKey ? createClient(supabaseUrl, supabaseServiceKey) : null

function timingSafeHexEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8')
  const bufB = Buffer.from(b, 'utf8')
  if (bufA.length !== bufB.length) return false
  return crypto.timingSafeEqual(bufA, bufB)
}

export async function POST(request: NextRequest) {
  try {
    const {
      razorpay_order_id,
      razorpay_payment_id,
      razorpay_signature,
      invoiceId
    } = await request.json()

    if (!razorpay_order_id || !razorpay_payment_id || !razorpay_signature || !invoiceId) {
      return NextResponse.json({ error: 'Missing required payment details' }, { status: 400 })
    }

    if (!supabase) {
      return NextResponse.json({ error: 'Supabase not configured' }, { status: 500 })
    }

    // Fetch latest company settings for Razorpay credentials
    const { data: settings, error: settingsError } = await loadLatestCompanySettings(supabase)

    if (settingsError || !settings || !settings.payment) {
      return NextResponse.json({ error: 'Payment gateway not configured' }, { status: 400 })
    }

    const { razorpayKeyId, razorpaySecretKey } = settings.payment
    const decryptedSecret = razorpaySecretKey && !isMaskedValue(razorpaySecretKey)
      ? String(decrypt(String(razorpaySecretKey)) || '').trim()
      : ''

    if (!decryptedSecret) {
      return NextResponse.json({ error: 'Razorpay secret not found or invalid' }, { status: 400 })
    }

    // Verify signature
    const text = `${razorpay_order_id}|${razorpay_payment_id}`
    const expectedSignature = crypto
      .createHmac('sha256', decryptedSecret)
      .update(text)
      .digest('hex')

    if (!timingSafeHexEqual(expectedSignature, String(razorpay_signature).trim())) {
      return NextResponse.json({ error: 'Invalid payment signature' }, { status: 400 })
    }

    // Fetch the current invoice history first
    const { data: invoiceRow } = await supabase
      .from('invoices')
      .select('id, doc_id, status, payment_id, history, client, email, amount, client_id, published, visibility_status')
      .eq('doc_id', invoiceId)
      .maybeSingle()

    if (!invoiceRow || !await canReadDocument(request, invoiceRow, 'Invoice')) {
      return NextResponse.json({ error: 'Invoice unavailable' }, { status: 403 })
    }
    const razorpay = new Razorpay({ key_id: String(razorpayKeyId || '').trim(), key_secret: decryptedSecret })
    const [payment, order] = await Promise.all([
      razorpay.payments.fetch(razorpay_payment_id), razorpay.orders.fetch(razorpay_order_id)
    ])
    const currency = String(settings.payment.currency || 'INR').trim().toUpperCase()
    if (!paymentMatchesInvoice(payment, order, invoiceRow, currency)) {
      return NextResponse.json({ error: 'Captured payment does not match this invoice' }, { status: 409 })
    }
    if (invoiceRow.status?.toLowerCase() === 'paid') {
      return NextResponse.json(invoiceRow.payment_id === payment.id ? { success: true } : { error: 'Invoice already settled by another payment' }, { status: invoiceRow.payment_id === payment.id ? 200 : 409 })
    }
    const paymentTimestamp = new Date(Number(payment.created_at) * 1000).toISOString()

    const paidLabel = formatPaymentTimestamp(paymentTimestamp)
    const existingHistory = Array.isArray(invoiceRow?.history) ? invoiceRow.history : []
    const newHistory = [
      ...existingHistory.filter((entry: any) => !/payment received|invoice marked paid/i.test(String(entry?.action || ''))),
      {
        date: paymentTimestamp,
        action: `Payment received via Razorpay — Invoice marked Paid on ${paidLabel}`,
        canDownload: true
      }
    ]

    // Update the invoice in Supabase
    const { data: updated, error: updateError } = await supabase
      .from('invoices')
      .update({
        status: 'paid',
        paid_at: paymentTimestamp,
        history: newHistory,
        payment_gateway: 'razorpay',
        payment_id: razorpay_payment_id,
        payment_order_id: razorpay_order_id,
        payment_signature: razorpay_signature,
        payment_method: 'Razorpay Online',
        payment_date: paymentTimestamp
      })
      .eq('doc_id', invoiceId).or('status.is.null,status.neq.paid').select('id')

    if (updateError) {
      console.error('Error updating invoice:', updateError)
      return NextResponse.json({ error: 'Failed to update invoice status' }, { status: 500 })
    }

    if (!updated?.length) {
      const { data: settled, error } = await supabase.from('invoices').select('payment_id').eq('doc_id', invoiceId).maybeSingle()
      if (error || settled?.payment_id !== payment.id) return NextResponse.json({ error: 'Payment reconciliation required' }, { status: 409 })
      return NextResponse.json({ success: true })
    }

    // Log Activity & Realtime Notifications
    const paidTasks: PromiseLike<any>[] = [
      supabase.from('system_activities').insert({
        user_name: 'Client / Razorpay',
        action: `Payment received for Invoice ${invoiceId} via Razorpay`,
        module: 'finance'
      }),
      supabase.from('notifications').insert({
        type: 'success',
        title: `💰 Payment Received: ${invoiceId}`,
        body: `${invoiceRow?.client ? `${invoiceRow.client} paid ` : ''}Invoice ${invoiceId} online via Razorpay (${razorpay_payment_id}).`,
        time: 'Just now',
        read: false
      })
    ]
    const clientTarget = invoiceRow?.client || invoiceRow?.email
    if (clientTarget) {
      paidTasks.push(
        supabase.from('client_notifications').insert({
          client_id: clientTarget,
          title: `✅ Payment Confirmed: ${invoiceId}`,
          message: `We received your online payment (${razorpay_payment_id}) for Invoice ${invoiceId}.`,
          type: 'payment',
          is_read: false
        })
      )
    }
    await Promise.allSettled(paidTasks)

    return NextResponse.json({ success: true })

  } catch (error: any) {
    console.error('Error verifying Razorpay payment:', error)
    return NextResponse.json({ error: error.message || 'Internal Server Error' }, { status: 500 })
  }
}
