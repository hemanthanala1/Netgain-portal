import {paymentError} from '@/lib/workspace-settings'
import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import Razorpay from 'razorpay'
import { canReadDocument, isClientVisibleDocument } from '@/lib/document-access'
import { clientInvoicePaymentState } from '@/lib/document-status'
import { decrypt } from '@/lib/crypto-helper'
import { isMaskedValue, loadLatestCompanySettings } from '@/lib/settings-security'

let supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY
if (supabaseUrl && !supabaseUrl.startsWith('http://') && !supabaseUrl.startsWith('https://')) {
  supabaseUrl = `https://${supabaseUrl}.supabase.co`
}
const supabase = supabaseUrl && supabaseServiceKey ? createClient(supabaseUrl, supabaseServiceKey) : null

export async function POST(request: NextRequest) {
  try {
    const { invoiceId, amount, currency } = await request.json()

    if (!invoiceId) {
      return NextResponse.json({ error: 'Missing invoiceId' }, { status: 400 })
    }

    if (!supabase) {
      return NextResponse.json({ error: 'Supabase not configured' }, { status: 500 })
    }

    // Fetch latest company settings for Razorpay credentials
    const { data: settings, error: settingsError } = await loadLatestCompanySettings(supabase)

    if (settingsError || !settings || !settings.payment) {
      return NextResponse.json({ error: 'Payment gateway not configured' }, { status: 400 })
    }

    const { razorpayEnabled, razorpayKeyId, razorpaySecretKey, currency: configuredCurrency } = settings.payment

    if (!razorpayEnabled) {
      return NextResponse.json({ error: 'Razorpay is disabled in Admin Settings' }, { status: 400 })
    }

    const problem=paymentError({...settings.payment,razorpayMode:settings.payment.razorpayMode||'test',currency:configuredCurrency||'INR'})
    if(problem) return NextResponse.json({error:problem},{status:400})
    const cleanKeyId = String(razorpayKeyId || '').trim()
    const decryptedSecret = razorpaySecretKey && !isMaskedValue(razorpaySecretKey)
      ? String(decrypt(String(razorpaySecretKey)) || '').trim()
      : ''

    if (!cleanKeyId || !decryptedSecret) {
      return NextResponse.json({ error: 'Razorpay credentials are missing or invalid' }, { status: 400 })
    }

    // Check authoritative invoice record to prevent paying already-settled invoices or empty amounts
    const { data: invoiceRow, error: invoiceError } = await supabase
      .from('invoices')
      .select('id, doc_id, status, amount, client_id, published, visibility_status, paid_at, payment_date')
      .eq('doc_id', invoiceId)
      .maybeSingle()

    if (invoiceError) return NextResponse.json({ error: 'Could not verify invoice status. Try again.' }, { status: 503 })

    if (!invoiceRow || !await canReadDocument(request, invoiceRow, 'Invoice')) {
      return NextResponse.json({ error: 'Invoice unavailable' }, { status: 403 })
    }

    if (!isClientVisibleDocument(invoiceRow) || clientInvoicePaymentState(invoiceRow) !== 'unpaid') {
      return NextResponse.json({ error: 'This invoice is not available for online payment' }, { status: 409 })
    }

    const numericAmount = Number(invoiceRow.amount)
    const amountPaise = Math.round(numericAmount * 100)
    if (!Number.isFinite(amountPaise) || amountPaise < 100) {
      return NextResponse.json({ error: 'Invalid invoice amount for online payment' }, { status: 400 })
    }

    const activeCurrency = String(configuredCurrency || 'INR').trim().toUpperCase() || 'INR'

    const razorpay = new Razorpay({
      key_id: cleanKeyId,
      key_secret: decryptedSecret
    })

    const options = {
      amount: amountPaise,
      currency: activeCurrency,
      receipt: String(invoiceId).slice(0, 40),
      notes: { invoice_id: String(invoiceId) },
      payment_capture: 1
    }

    const order = await razorpay.orders.create(options)

    return NextResponse.json({
      orderId: order.id,
      amount: order.amount,
      currency: order.currency,
      keyId: cleanKeyId
    })

  } catch (error: any) {
    console.error('Error creating Razorpay order:', error)
    const rzpMsg = error?.error?.description || error?.description || error?.message || 'Failed to initialize Razorpay order'
    const status = Number(error?.statusCode) >= 400 && Number(error?.statusCode) < 600 ? Number(error.statusCode) : 500
    return NextResponse.json({ error: rzpMsg }, { status })
  }
}
