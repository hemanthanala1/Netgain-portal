export const dynamic = 'force-dynamic'
import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import { authenticateClientRequest } from '@/lib/ads/server-guard'
import { getGoogleDriveRedirectUri, getGoogleOAuthAppUrl } from '@/lib/google-oauth-config'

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

    const clientId = process.env.GOOGLE_CLIENT_ID?.trim()
    const clientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim()
    const appUrl = getGoogleOAuthAppUrl(request.nextUrl.origin)
    const redirectUri = getGoogleDriveRedirectUri(appUrl)

    if (!clientId || !clientSecret) {
      console.error('[Google Drive Auth] OAuth client ID or secret is not configured')
      return NextResponse.json({ error: 'Google Drive OAuth is not configured. Add GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET to the production environment.' }, { status: 503 })
    }

    // The Drive workspace browser accesses arbitrary existing Drive folders, so it needs the restricted full-drive scope.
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
