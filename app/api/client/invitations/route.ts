import { NextRequest, NextResponse } from 'next/server'
import { authenticateStaffRequest, supabaseAdmin } from '@/lib/ads/server-guard'
import { randomUUID } from 'crypto'

// Generates a reviewable link. Delivery is a separate, explicit staff action.
export async function POST(request: NextRequest) {
  const { user, errorResponse } = await authenticateStaffRequest(request, 'crm:update')
  if (!user) return errorResponse!
  let { accountId, clientId } = await request.json()
  if (!accountId && typeof clientId === 'string') {
    const { data: existing } = await supabaseAdmin!.from('client_accounts').select('id').eq('client_id', clientId).maybeSingle()
    accountId = existing?.id
    if (!accountId) {
      const { data: client } = await supabaseAdmin!.from('crm_clients').select('id,email').eq('id', clientId).maybeSingle()
      if (!client?.email) return NextResponse.json({ error: 'Add a valid client email in CRM first' }, { status: 400 })
      accountId = `pa_${randomUUID()}`
      const { error } = await supabaseAdmin!.from('client_accounts').insert({ id: accountId, client_id: client.id, email: client.email.trim().toLowerCase(), password: '', status: 'active' })
      if (error) return NextResponse.json({ error: 'Unable to create account. Check whether this email already has an account.' }, { status: 409 })
    }
  }
  if (typeof accountId !== 'string') return NextResponse.json({ error: 'Client account required' }, { status: 400 })
  const { data: account } = await supabaseAdmin!.from('client_accounts').select('id,email,auth_user_id,status').eq('id', accountId).maybeSingle()
  if (!account || account.status !== 'active') return NextResponse.json({ error: 'Active client account required' }, { status: 404 })
  const { data, error } = await supabaseAdmin!.auth.admin.generateLink({ type: account.auth_user_id ? 'recovery' : 'invite', email: account.email, options: { redirectTo: `${process.env.NODE_ENV === 'production' ? (process.env.NEXT_PUBLIC_APP_URL || request.nextUrl.origin).replace(/\/$/, '') : request.nextUrl.origin}/client/reset-password` } })
  if (error || !data.user || !data.properties) return NextResponse.json({ error: 'Unable to generate invitation' }, { status: 400 })
  if (account.auth_user_id && account.auth_user_id !== data.user.id) return NextResponse.json({ error: 'Account identity mismatch' }, { status: 409 })
  const { error: saveError } = await supabaseAdmin!.from('client_accounts').update({ auth_user_id: data.user.id, password: '' }).eq('id', account.id)
  if (saveError) return NextResponse.json({ error: 'Unable to link account' }, { status: 500 })
  return NextResponse.json({ link: data.properties.action_link }, { headers: { 'Cache-Control': 'no-store' } })
}
