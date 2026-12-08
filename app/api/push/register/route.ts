import { createHash } from 'crypto'
import { NextRequest, NextResponse } from 'next/server'
import { supabaseAdmin } from '@/lib/ads/server-guard'
import { pushOwner, validPushEndpoint } from '@/lib/workflow-push'
export async function POST(request: NextRequest) {
  const owner = await pushOwner(request)
  if (!owner) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  try {
    const { subscription } = await request.json()
    if (!validPushEndpoint(subscription?.endpoint) || !/^[A-Za-z0-9_-]{80,100}$/.test(subscription?.keys?.p256dh || '') || !/^[A-Za-z0-9_-]{20,30}$/.test(subscription?.keys?.auth || '')) return NextResponse.json({ error: 'Invalid push subscription' }, { status: 400 })
    const id = createHash('sha256').update(`${owner.user_type}:${owner.user_id}:${subscription.endpoint}`).digest('hex')
    const { error } = await supabaseAdmin!.from('portal_push_subscriptions').upsert({ id, ...owner,
      subscription: { endpoint: subscription.endpoint, keys: { p256dh: subscription.keys.p256dh, auth: subscription.keys.auth } }, updated_at: new Date().toISOString()
    }, { onConflict: 'id' })
    if (error) throw error
    return NextResponse.json({ success: true })
  } catch { return NextResponse.json({ error: 'Unable to register notifications' }, { status: 503 }) }
}
