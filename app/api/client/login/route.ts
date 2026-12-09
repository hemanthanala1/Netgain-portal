import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'


let supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY
if (supabaseUrl && !supabaseUrl.startsWith('http://') && !supabaseUrl.startsWith('https://')) {
  supabaseUrl = `https://${supabaseUrl}.supabase.co`
}
const supabase = supabaseUrl && supabaseServiceKey ? createClient(supabaseUrl, supabaseServiceKey) : null

export async function POST(request: NextRequest) {
  try {
    const { email, password } = await request.json()

    if (!supabase) {
      return NextResponse.json({ error: 'Supabase is not configured' }, { status: 500 })
    }

    if (!email || !password) {
      return NextResponse.json({ error: 'Email and password are required' }, { status: 400 })
    }

    // 1. Fetch client account
    const normalizedEmail = String(email).trim().toLowerCase()
    const [accountResult, authResult] = await Promise.all([
      supabase
        .from('client_accounts')
        .select('id, client_id, email, auth_user_id, status')
        .eq('email', normalizedEmail)
        .maybeSingle(),
      createClient(supabaseUrl!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
        auth: { persistSession: false, autoRefreshToken: false }
      }).auth.signInWithPassword({ email: normalizedEmail, password })
    ])
    const { data: account, error: accError } = accountResult
    const { data: authData, error: authError } = authResult

    if (accError || !account) {
      return NextResponse.json({ error: 'Invalid email or password' }, { status: 401 })
    }

    if (account.status !== 'active') {
      return NextResponse.json({ error: 'This client account has been deactivated' }, { status: 403 })
    }

    // Managed Auth owns password verification, throttling, and reset flows.
    if (authError || !authData.user || !account.auth_user_id || account.auth_user_id !== authData.user.id) {
      return NextResponse.json({ error: 'Invalid credentials or account invitation required. Contact your project team.' }, { status: 401 })
    }

    // 3. Fetch CRM client information to get client name and business
    const { data: client, error: clientErr } = await supabase
      .from('crm_clients')
      .select('id, name, business, phone, website, address, gst')
      .eq('id', account.client_id)
      .maybeSingle()

    if (clientErr || !client) {
      return NextResponse.json({ error: 'Associated client profile not found' }, { status: 404 })
    }

    // 4. Generate cryptographically signed client session token
    let sessionToken = ''
    try {
      const { signClientSession } = await import('@/lib/ads/session-token')
      sessionToken = signClientSession({
        authUserId: account.auth_user_id,
        clientAccountId: account.id,
        clientId: account.client_id,
        email: account.email,
        name: client.name,
        company: client.business || client.name
      })
    } catch (tokenErr) {
      console.error('[CLIENT LOGIN] Session configuration unavailable')
      return NextResponse.json({ error: 'Client login is temporarily unavailable' }, { status: 503 })
    }

    const response = NextResponse.json({
      success: true,
      session: {
        id: account.id,
        clientId: account.client_id,
        email: account.email,
        name: client.name,
        company: client.business || client.name,
        phone: client.phone || '',
        website: client.website || '',
        address: client.address || '',
        gst: client.gst || '',
        token: undefined
      }
    })

    if (sessionToken) {
      response.cookies.set('nbos_client_token', sessionToken, {
        httpOnly: true,
        secure: process.env.NODE_ENV === 'production',
        sameSite: 'lax',
        path: '/',
        maxAge: 7 * 24 * 3600
      })
    }

    return response
  } catch (err: any) {
    console.error('[CLIENT LOGIN API]', err)
    return NextResponse.json(
      { error: err?.message || 'Authentication failed' },
      { status: 500 }
    )
  }
}

export async function DELETE() {
  const response = NextResponse.json({ success: true })
  response.cookies.set('nbos_client_token', '', {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: 0
  })
  return response
}
