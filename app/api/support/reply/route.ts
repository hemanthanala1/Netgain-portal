import { after, NextRequest, NextResponse } from 'next/server'
import { authenticateStaffRequest, supabaseAdmin } from '@/lib/ads/server-guard'
import { dispatchPendingPushJobs } from '@/lib/push-dispatch'
export async function POST(request: NextRequest) {
  const { user, errorResponse } = await authenticateStaffRequest(request, 'support:update')
  if (!user) return errorResponse!
  try {
    const body = await request.json()
    if (typeof body.ticketId !== 'string' || typeof body.message !== 'string' || !body.message.trim() || body.message.length > 20000 ||
      typeof body.requestId !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(body.requestId)) return NextResponse.json({ error: 'Invalid reply' }, { status: 400 })
    const { data, error } = await supabaseAdmin!.rpc('portal_support_action', {
      p_ticket: body.ticketId, p_keys: [], p_actor_id: user.id, p_actor_name: user.email,
      p_role: 'team', p_message: body.message.trim(), p_attachments: [], p_request: body.requestId,
      p_action: 'reply', p_wait: body.requestClientReply === true
    })
    if (error) return NextResponse.json({ error: error.code === 'P0001' ? error.message : 'Unable to save reply' }, { status: error.code === 'P0001' ? 409 : 503 })
    after(() => { void dispatchPendingPushJobs().catch(err => console.warn('[support/reply] push dispatch failed:', err)) })
    return NextResponse.json({ success: true, ...data }, { headers: { 'Cache-Control': 'private, no-store' } })
  } catch { return NextResponse.json({ error: 'Unable to save reply' }, { status: 503 }) }
}
