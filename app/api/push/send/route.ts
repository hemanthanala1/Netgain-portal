import { authenticateStaffRequest } from '@/lib/ads/server-guard'
import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import webpush from 'web-push'

// Configure web-push with VAPID credentials
const vapidPublicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY || ''
const vapidPrivateKey = process.env.VAPID_PRIVATE_KEY || ''
const vapidEmail = process.env.VAPID_EMAIL || 'mailto:admin@netgainstudio.com'

if (vapidPublicKey && vapidPrivateKey && !vapidPublicKey.includes('your-vapid')) {
  try {
    webpush.setVapidDetails(vapidEmail, vapidPublicKey, vapidPrivateKey)
  } catch (err) {
    console.warn('[push/send] Invalid VAPID details in environment:', err)
  }
}

// Use service role to read all subscriptions
const supabaseAdmin = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
)

export interface PushPayload {
  title: string
  body: string
  url?: string
  type?: 'support' | 'document' | 'file' | 'requirement' | 'meeting' | 'payment' | 'success' | 'warning' | 'info'
  tag?: string
  notifId?: string
  icon?: string
}

/**
 * POST /api/push/send
 *
 * Send a push notification to one or more users.
 *
 * Body:
 *   targetType: 'admin' | 'client' | 'company' | 'client_id'
 *   targetId:   userId for 'admin'/'client', company name for 'company'
 *   client_id targets a specific CRM client ID.
 *   payload:    { title, body, url?, type?, tag? }
 *
 * targetType='admin'   → sends to all admin push subscriptions
 * targetType='client'  → sends to push subscriptions for a specific client user_id (email)
 * targetType='company' → sends to all push subscriptions matching a client_company
 */
export async function POST(req: NextRequest) {
  const access = await authenticateStaffRequest(req, 'communications:create')
  if (!access.user) return access.errorResponse!
  try {
    const body = await req.json()
    const { targetType, payload, skipInApp } = body as {
      targetType: 'admin' | 'client' | 'company' | 'client_id' | 'all_admins'
      targetId?: string
      clientEmailOrCompany?: string
      skipInApp?: boolean
      payload: PushPayload
    }
    const targetId = body.targetId || (body as any).clientEmailOrCompany

    if (!payload?.title || !payload?.body) {
      return NextResponse.json({ error: 'payload.title and payload.body are required' }, { status: 400 })
    }

    let exactClientId: string | undefined
    if (targetType === 'client_id') {
      if (typeof targetId !== 'string' || !targetId) return NextResponse.json({ error: 'Client ID required' }, { status: 400 })
      const { data, error } = await supabaseAdmin.from('crm_clients').select('id').eq('id', targetId).maybeSingle()
      if (error || !data) return NextResponse.json({ error: 'Client target unavailable' }, { status: 400 })
      exactClientId = data.id
    }

    // 1. Always persist in-app real-time notification in Supabase so both portals receive live updates
    let inAppSaved = false
    if (!skipInApp && process.env.NEXT_PUBLIC_SUPABASE_URL) {
      try {
        if (targetType === 'all_admins' || targetType === 'admin') {
          const notifType =
            payload.type === 'warning' || payload.type === 'success' || payload.type === 'info'
              ? payload.type
              : payload.type === 'payment'
                ? 'success'
                : 'info'
          const { error: adminNotifErr } = await supabaseAdmin.from('notifications').insert({
            type: notifType,
            title: payload.title,
            body: payload.body,
            time: 'Just now',
            read: false
          })
          if (!adminNotifErr) inAppSaved = true
        } else if ((targetType === 'client' || targetType === 'company' || targetType === 'client_id') && targetId) {
          const { error: clientNotifErr } = await supabaseAdmin.from('client_notifications').insert({
            client_id: exactClientId ?? targetId,
            title: payload.title,
            message: payload.body,
            type: payload.type || 'info',
            is_read: false
          })
          if (!clientNotifErr) inAppSaved = true
        }
      } catch (dbErr) {
        console.warn('[push/send] In-app notification persistence failed:', dbErr)
      }
    }

    // 2. VAPID validation for browser Web Push
    if (!vapidPublicKey || !vapidPrivateKey) {
      return NextResponse.json({ skipped: true, reason: 'VAPID keys not configured', inAppSaved })
    }

    // Build the query to find matching push subscriptions
    let query = supabaseAdmin.from('portal_push_subscriptions').select('id, subscription, user_type, user_id')

    if (targetType === 'all_admins') {
      query = query.eq('user_type', 'admin')
    } else if (targetType === 'admin' && targetId) {
      query = query.eq('user_type', 'admin').eq('user_id', targetId)
    } else if (exactClientId) {
      query = query.eq('user_type', 'client').eq('client_id', exactClientId)
    } else if ((targetType === 'client' || targetType === 'company') && targetId) {
      const { data: client, error } = await supabaseAdmin.from('crm_clients').select('id')
        .eq(targetType === 'company' ? 'business' : 'email', targetId).maybeSingle()
      if (error || !client) return NextResponse.json({ error: 'Client target is missing or ambiguous' }, { status: 400 })
      query = query.eq('user_type', 'client').eq('client_id', client.id)
    } else {
      return NextResponse.json({ error: 'Invalid targetType or missing targetId' }, { status: 400 })
    }

    const { data: subscriptions, error } = await query

    if (error) {
      console.error('[push/send] DB error:', error)
      return NextResponse.json({ error: error.message }, { status: 500 })
    }

    if (!subscriptions || subscriptions.length === 0) {
      return NextResponse.json({ sent: 0, message: 'No active subscriptions found for this target' })
    }

    // Build the push notification JSON payload
    const pushData = JSON.stringify({
      title: 'Netgain Studio update',
      body: 'Open your portal to view the latest update.',
      url: payload.url || '/',
      type: payload.type || 'info',
      tag: payload.tag || `netgain-${Date.now()}`,
      notifId: payload.notifId || null,
      icon: payload.icon || '/icon-192.png',
    })

    let sent = 0
    let failed = 0
    const staleEndpoints: string[] = []

    // Send push to each subscribed browser
    await Promise.allSettled(
      subscriptions.map(async (row: any) => {
        const sub = row.subscription as webpush.PushSubscription
        if (!sub?.endpoint) return

        try {
          await webpush.sendNotification(sub, pushData, {
            TTL: 60 * 60, // 1 hour time-to-live
            urgency: 'normal',
          })
          sent++
        } catch (err: any) {
          failed++
          // 410 Gone = subscription expired/invalid — remove it
          if (err.statusCode === 410 || err.statusCode === 404) {
            staleEndpoints.push(sub.endpoint)
          } else {
            console.warn('[push/send] Push error for subscription:', err.statusCode, err.message?.slice(0, 100))
          }
        }
      })
    )

    // Clean up stale subscriptions
    if (staleEndpoints.length > 0) {
      for (const endpoint of staleEndpoints) {
        await supabaseAdmin
          .from('portal_push_subscriptions')
          .delete()
          .contains('subscription', { endpoint })
      }
    }

    return NextResponse.json({ sent, failed, total: subscriptions.length })
  } catch (err: any) {
    console.error('[push/send] Error:', err)
    return NextResponse.json({ error: err.message }, { status: 500 })
  }
}
