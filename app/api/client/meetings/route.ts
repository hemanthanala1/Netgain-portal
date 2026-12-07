import { NextRequest, NextResponse } from 'next/server'
import { authenticateClientRequest, supabaseAdmin } from '@/lib/ads/server-guard'
import { clientNotificationKeys } from '@/lib/client-notification-access'

export async function GET(request: NextRequest) {
  const { session, errorResponse } = await authenticateClientRequest(request)
  if (!session) return errorResponse!
  const headers = { 'Cache-Control': 'private, no-store' }
  try {
    const keys = await clientNotificationKeys(session.clientId)
    // Legacy meetings have no client_id. Only an unambiguous CRM email may match.
    if (!keys.some(key => key.trim().toLowerCase() === session.email.trim().toLowerCase())) return NextResponse.json({ data: [] }, { headers })
    const { data, error } = await supabaseAdmin!.from('meetings')
      .select('id,event_type,meeting_date,meeting_time,meeting_duration,status,meet_link,timezone')
      .eq('client_email', session.email).order('meeting_date', { ascending: false })
    if (error) throw error
    return NextResponse.json({ data: data || [] }, { headers })
  } catch { return NextResponse.json({ data: [], error: 'Meetings temporarily unavailable' }, { status: 503, headers }) }
}
