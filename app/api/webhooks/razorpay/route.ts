import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import crypto from 'crypto'
import Razorpay from 'razorpay'
import { settleCapture } from '@/lib/settle-capture'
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
    const rawBody = await request.text()
    const signature = request.headers.get('x-razorpay-signature')

    if (!signature) {
      return NextResponse.json({ error: 'Missing signature' }, { status: 400 })
    }

    if (!supabase) {
      return NextResponse.json({ error: 'Supabase not configured' }, { status: 500 })
    }

    // Fetch latest company settings for Razorpay Webhook Secret
    const { data: settings, error: settingsError } = await loadLatestCompanySettings(supabase)

    if (settingsError || !settings || !settings.payment) {
      return NextResponse.json({ error: 'Payment gateway not configured' }, { status: 400 })
    }

    const { razorpayWebhookSecret } = settings.payment
    const decryptedWebhookSecret = razorpayWebhookSecret && !isMaskedValue(razorpayWebhookSecret)
      ? String(decrypt(String(razorpayWebhookSecret)) || '').trim()
      : ''

    if (!decryptedWebhookSecret) {
      return NextResponse.json({ error: 'Razorpay webhook secret not found' }, { status: 400 })
    }

    const expectedSignature = crypto
      .createHmac('sha256', decryptedWebhookSecret)
      .update(rawBody)
      .digest('hex')

    if (!timingSafeHexEqual(expectedSignature, signature.trim())) {
      return NextResponse.json({ error: 'Invalid webhook signature' }, { status: 400 })
    }

    const event = JSON.parse(rawBody)

    // Handle payment.captured
    if (event.event === 'payment.captured') {
      const payment = event.payload.payment.entity
      const secret = settings.payment.razorpaySecretKey
      if (!secret || isMaskedValue(secret)) throw new Error('Payment verification credentials unavailable')
      const gateway = new Razorpay({ key_id: settings.payment.razorpayKeyId, key_secret: decrypt(secret) })
      const order = await gateway.orders.fetch(payment.order_id)
      const invoiceId = order.notes?.invoice_id

      if (invoiceId) {
        const result = await settleCapture(supabase, payment, order, String(invoiceId),
          String(settings.payment.currency || 'INR').trim().toUpperCase(), 'webhook')
        if (result === 'unmatched') return NextResponse.json({ error: 'Payment does not match order' }, { status: 409 })
        // A captured mismatch has been durably recorded for finance review.
      }
    }

    return NextResponse.json({ success: true })

  } catch (error: any) {
    console.error('Error handling Razorpay webhook:', error)
    return NextResponse.json({ error: error.message || 'Internal Server Error' }, { status: 500 })
  }
}
