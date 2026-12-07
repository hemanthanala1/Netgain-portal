import { NextRequest, NextResponse } from 'next/server'
import { authenticateClientRequest, supabaseAdmin } from '@/lib/ads/server-guard'
export async function GET(request: NextRequest) {
  const { session, errorResponse } = await authenticateClientRequest(request)
  if (!session) return errorResponse!
  const { data, error } = await supabaseAdmin!.from('crm_clients').select('name,business,phone,website,address,gst').eq('id', session.clientId).maybeSingle()
  if (error || !data) return NextResponse.json({ error: 'Client profile unavailable' }, { status: 403 })
  return NextResponse.json({ session: { ...data, id: session.clientAccountId, clientId: session.clientId, email: session.email, company: data.business || data.name } }, { headers: { 'Cache-Control': 'private, no-store' } })
}
