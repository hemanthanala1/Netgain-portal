import { NextRequest, NextResponse } from 'next/server'
import { authenticateClientRequest, supabaseAdmin } from '@/lib/ads/server-guard'
import { clientNotificationKeys } from '@/lib/client-notification-access'

const headers = { 'Cache-Control': 'private, no-store' }
export async function GET(request: NextRequest) {
  const { session, errorResponse } = await authenticateClientRequest(request)
  if (!session) return errorResponse!
  try {
    const keys = await clientNotificationKeys(session.clientId)
    const ticketId = request.nextUrl.searchParams.get('ticketId')
    if (ticketId) {
      const { data: ticket, error } = await supabaseAdmin!.from('client_notifications').select('id').eq('id', ticketId).eq('type', 'support').in('client_id', keys).maybeSingle()
      if (error || !ticket) return NextResponse.json({ error: 'Ticket unavailable' }, { status: 404, headers })
      const { data, error: messageError } = await supabaseAdmin!.from('support_messages')
        .select('id,ticket_id,sender_name,sender_role,message,attachments,created_at').eq('ticket_id', ticket.id).order('created_at')
      if (messageError) throw messageError
      return NextResponse.json({ data: data || [] }, { headers })
    }
    const { data, error } = await supabaseAdmin!.from('client_notifications')
      .select('id,client_id,title,message,type,is_read,status,priority,project_id,request_type,attachments,reply,assigned_to,created_at,updated_at')
      .in('client_id', keys).order('created_at', { ascending: false })
    if (error) throw error
    const assigned = Array.from(new Set((data || []).map(row => row.assigned_to).filter(Boolean)))
    const managers = new Map<string, string>()
    if (assigned.length) {
      const rows = await Promise.all(['id', 'profile_id', 'email'].map(field =>
        supabaseAdmin!.from('team_members').select(`${field},name`).in(field, field === 'profile_id' ? assigned.filter(value => /^[0-9a-f-]{36}$/i.test(value)) : assigned).eq('status', 'active')))
      rows.forEach((result, index) => {
        const field = ['id', 'profile_id', 'email'][index]
        if (!result.error) for (const member of result.data || []) {
          const row = member as unknown as Record<string, string>
          if (row.name) managers.set(row[field], row.name)
        }
      })
    }
    return NextResponse.json({ data: (data || []).map(({ assigned_to, ...row }) => ({ ...row,
      assigned_name: assigned_to ? managers.get(assigned_to) || 'Netgain Support Manager' : 'Unassigned'
    })) }, { headers })
  } catch {
    return NextResponse.json({ error: 'Notifications temporarily unavailable', data: [] }, { status: 503, headers })
  }
}

export async function PATCH(request: NextRequest) {
  const { session, errorResponse } = await authenticateClientRequest(request)
  if (!session) return errorResponse!
  try {
    const { ids } = await request.json().catch(() => ({})) ?? {}
    if (!Array.isArray(ids) || !ids.length || ids.length > 500 || ids.some(id => typeof id !== 'string')) return NextResponse.json({ error: 'Invalid notification IDs' }, { status: 400 })
    const keys = await clientNotificationKeys(session.clientId)
    const { data, error } = await supabaseAdmin!.from('client_notifications').update({ is_read: true }).in('id', ids).in('client_id', keys).select('id')
    if (error) throw error
    return NextResponse.json({ success: true, confirmedIds: (data ?? []).map(row => String(row.id)) }, { headers })
  } catch { return NextResponse.json({ error: 'Unable to update notifications' }, { status: 503, headers }) }
}
