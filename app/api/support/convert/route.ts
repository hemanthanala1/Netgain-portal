import { NextRequest, NextResponse } from 'next/server'
import { authenticateStaffRequest, supabaseAdmin } from '@/lib/ads/server-guard'
export async function POST(request: NextRequest) {
  const { user, errorResponse } = await authenticateStaffRequest(request, 'support:update')
  if (!user) return errorResponse!
  const permissions = user.permissions
  if (!permissions.some(p => ['all', 'projects', 'projects:update'].includes(p)))
    return NextResponse.json({ error: 'Project update permission required' }, { status: 403 })
  try {
    const body = await request.json()
    if (!body || typeof body.ticketId !== 'string' || !/^[0-9a-f-]{36}$/i.test(body.ticketId) ||
      typeof body.projectId !== 'string' || !body.projectId || body.projectId.length > 200 ||
      !['task', 'requirement'].includes(body.kind) || typeof body.title !== 'string' ||
      !body.title.trim() || body.title.length > 300 || typeof body.category !== 'string' || body.category.length > 100)
      return NextResponse.json({ error: 'Invalid conversion' }, { status: 400 })
    const { data, error } = await supabaseAdmin!.rpc('portal_convert_support', {
      p_ticket: body.ticketId, p_project: body.projectId, p_kind: body.kind,
      p_title: body.title.trim(), p_category: body.category, p_actor: user.email
    })
    if (error) return NextResponse.json({ error: error.code === 'P0001' ? error.message : 'Unable to convert ticket' }, { status: error.code === 'P0001' ? 409 : 503 })
    return NextResponse.json(data, { headers: { 'Cache-Control': 'private, no-store' } })
  } catch { return NextResponse.json({ error: 'Unable to convert ticket' }, { status: 503 }) }
}
