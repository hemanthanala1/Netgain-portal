export const dynamic = 'force-dynamic'
import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import { authenticateClientRequest } from '@/lib/ads/server-guard'

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || ''
const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY || ''
const supabase = supabaseUrl && supabaseServiceKey 
  ? createClient(supabaseUrl.startsWith('http') ? supabaseUrl : `https://${supabaseUrl}.supabase.co`, supabaseServiceKey) 
  : null

export async function GET(request: NextRequest) {
  try {
    const token = request.headers.get('Authorization')?.replace(/^Bearer\s+/i, '') || ''
    const returnTo = request.nextUrl.searchParams.get('returnTo') === 'settings' ? 'settings' : 'profile'

    let stateVal = ''
    if (token && !token.startsWith('client:')) {
      if (!supabase) {
        return NextResponse.json({ error: 'Authentication is unavailable.' }, { status: 503 })
      }
      const { data: { user }, error } = await supabase.auth.getUser(token)
      if (error || !user) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
      }
      stateVal = returnTo === 'settings' ? `settings:${user.id}` : user.id
    } else {
      const { session, errorResponse } = await authenticateClientRequest(request)
      if (!session) return errorResponse || NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
      stateVal = `client:${session.clientAccountId}`
    }

    const clientId = process.env.GOOGLE_CLIENT_ID
    const appUrl = process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000'
    const redirectUri = `${appUrl}/api/storage/google/callback`

    if (!clientId) {
      console.error('[Google Drive Auth] Client ID not configured')
      return NextResponse.json({ error: 'Google Client Credentials not configured in ERP.' }, { status: 500 })
    }

    // Google Drive scopes: full drive access, user profile, and user email
    const scope = [
      'https://www.googleapis.com/auth/drive',
      'https://www.googleapis.com/auth/userinfo.email',
      'https://www.googleapis.com/auth/userinfo.profile'
    ].join(' ')

    // Force prompt=consent and access_type=offline to guarantee we get a refresh_token
    const authUrl = `https://accounts.google.com/o/oauth2/v2/auth?` + new URLSearchParams({
      response_type: 'code',
      client_id: clientId,
      redirect_uri: redirectUri,
      scope: scope,
      access_type: 'offline',
      prompt: 'select_account consent',
      state: stateVal
    }).toString()

    return NextResponse.json({ url: authUrl })
  } catch (err: any) {
    console.error('[Google Drive Auth init error]:', err)
    return NextResponse.json({ error: err.message }, { status: 500 })
  }
}
