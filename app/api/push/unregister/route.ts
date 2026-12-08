import { NextRequest, NextResponse } from 'next/server'
import { supabaseAdmin } from '@/lib/ads/server-guard'
import { pushOwner, validPushEndpoint } from '@/lib/workflow-push'
export async function DELETE(request: NextRequest) {
  const owner = await pushOwner(request)
  if (!owner) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  try {
    const { endpoint } = await request.json()
    if (!validPushEndpoint(endpoint)) return NextResponse.json({ error: 'Invalid endpoint' }, { status: 400 })
    const { error } = await supabaseAdmin!.from('portal_push_subscriptions').delete()
      .eq('user_type', owner.user_type).eq('user_id', owner.user_id).contains('subscription', { endpoint })
    if (error) throw error
    return NextResponse.json({ success: true })
  } catch { return NextResponse.json({ error: 'Unable to unregister notifications' }, { status: 503 }) }
}
