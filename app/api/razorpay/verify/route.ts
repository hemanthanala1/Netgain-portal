import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import crypto from 'crypto'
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

    const { razorpaySecretKey } = settings.payment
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
      .select('status, payment_id, history, client, email, amount')
      .eq('doc_id', invoiceId)
      .maybeSingle()

    if (invoiceRow?.status === 'paid' && invoiceRow?.payment_id === razorpay_payment_id) {
      return NextResponse.json({ success: true })
    }

    const nowISO = new Date().toISOString()
    const paidLabel = new Date(nowISO).toLocaleString('en-IN', {
      day: '2-digit', month: 'short', year: 'numeric',
      hour: '2-digit', minute: '2-digit', hour12: true
    })
    const existingHistory = Array.isArray(invoiceRow?.history) ? invoiceRow.history : []
    const newHistory = [
      ...existingHistory,
      {
        date: nowISO.split('T')[0],
        action: `Payment received via Razorpay — Invoice marked Paid on ${paidLabel}`,
        canDownload: true
      }
    ]

    // Update the invoice in Supabase
    const { error: updateError } = await supabase
      .from('invoices')
      .update({
        status: 'paid',
        paid_at: nowISO,
        history: newHistory,
        payment_gateway: 'razorpay',
        payment_id: razorpay_payment_id,
        payment_order_id: razorpay_order_id,
        payment_signature: razorpay_signature,
        payment_method: 'Razorpay Online',
        payment_date: nowISO
      })
      .eq('doc_id', invoiceId)

    if (updateError) {
      console.error('Error updating invoice:', updateError)
      return NextResponse.json({ error: 'Failed to update invoice status' }, { status: 500 })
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
