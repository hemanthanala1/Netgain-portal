/**
 * Netgain Ads — Server-Side Authorization Guard
 * Enforces trusted server-side authentication & multi-tenant isolation.
 * 
 * NEVER trusts browser-provided client IDs, localStorage, or client-side permission state.
 */

import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import { verifyClientSession } from './session-token'
import type { AuthenticatedStaff, VerifiedClientSession } from './types'

let supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || ''
if (supabaseUrl && !supabaseUrl.startsWith('http://') && !supabaseUrl.startsWith('https://')) {
  supabaseUrl = `https://${supabaseUrl}.supabase.co`
}
supabaseUrl = supabaseUrl.replace(/\/rest\/v1\/?$/, '').replace(/\/auth\/v1\/?$/, '').replace(/\/+$/, '')

export const supabaseEndpoint = supabaseUrl

const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY || ''

export const isLiveSupabaseAvailable = Boolean(
  supabaseUrl &&
    supabaseServiceKey &&
    !supabaseUrl.includes('placeholder') &&
    !supabaseServiceKey.includes('placeholder')
)

export const supabaseAdmin = isLiveSupabaseAvailable
  ? createClient(supabaseUrl, supabaseServiceKey, {
      auth: { autoRefreshToken: false, persistSession: false }
    })
  : null

/**
 * Validates that an incoming request is from a trusted client via signed cookie or Bearer token.
 * Returns the immutable, server-verified client session.
 */
export async function authenticateClientRequest(
  request: NextRequest
): Promise<{ session: VerifiedClientSession | null; errorResponse: NextResponse | null }> {
  // 1. Extract token from HTTP-only cookie or Authorization header
  const cookieToken = request.cookies.get('nbos_client_token')?.value
  const headerToken = request.headers.get('authorization')?.replace(/^Bearer\s+/i, '')
  const token = cookieToken || headerToken

  if (!token) {
    return {
      session: null,
      errorResponse: NextResponse.json(
        { error: 'Unauthorized: Missing client authentication token' },
        { status: 401 }
      )
    }
  }

  // 2. Cryptographic signature and expiration verification
  const session = verifyClientSession(token)
  if (!session) {
    return {
      session: null,
      errorResponse: NextResponse.json(
        { error: 'Unauthorized: Invalid or expired client session' },
        { status: 401 }
      )
    }
  }

  if (!supabaseAdmin) return { session: null, errorResponse: NextResponse.json({ error: 'Authentication unavailable' }, { status: 503 }) }
  const { data: account, error } = await supabaseAdmin.from('client_accounts')
    .select('id, client_id, email, status, auth_user_id').eq('id', session.clientAccountId).maybeSingle()
  if (error) return { session: null, errorResponse: NextResponse.json({ error: 'Authentication temporarily unavailable' }, { status: 503 }) }
  if (!account || account.status !== 'active' || !session.authUserId || account.auth_user_id !== session.authUserId || account.client_id !== session.clientId || account.email !== session.email) {
    return { session: null, errorResponse: NextResponse.json({ error: 'Client account is inactive or session is no longer valid' }, { status: 401 }) }
  }
  return { session, errorResponse: null }
}

/**
 * Validates that an incoming request is from authorized ERP staff with the required permission.
 */
export async function authenticateStaffRequest(
  request: NextRequest,
  requiredPermission: string | null = 'ads'
): Promise<{ user: AuthenticatedStaff | null; accessToken?: string; errorResponse: NextResponse | null }> {
  if (!supabaseAdmin) {
    return { user: null, errorResponse: NextResponse.json({ error: 'Authentication unavailable' }, { status: 503 }) }
  }

  // 2. Extract Supabase Auth JWT token
  const allCookies = request.cookies.getAll()
  let cookieToken =
    request.cookies.get('sb-access-token')?.value ||
    request.cookies.get('supabase-auth-token')?.value

  if (!cookieToken) {
    // Support chunked or standard Supabase auth cookies (e.g. sb-<ref>-auth-token or sb-<ref>-auth-token.0)
    const sbCookies = allCookies
      .filter((c) => c.name.startsWith('sb-') && c.name.includes('-auth-token'))
      .sort((a, b) => a.name.localeCompare(b.name))

    if (sbCookies.length > 0) {
      const combined = sbCookies.map((c) => c.value).join('')
      try {
        const parsed = JSON.parse(combined)
        cookieToken = Array.isArray(parsed) ? parsed[0] : parsed?.access_token || combined
      } catch {
        cookieToken = sbCookies[0].value
      }
    }
  }

  const headerToken = request.headers.get('authorization')?.replace(/^Bearer\s+/i, '')
  const token = requiredPermission === null ? headerToken || cookieToken : cookieToken || headerToken

  // 3. If token is present, verify with Supabase Auth
  if (token) {
    try {
      const {
        data: { user: authUser },
        error: authError
      } = await supabaseAdmin.auth.getUser(token)

      if (authUser && !authError) {
        // Fetch role from profiles
        const { data: profile, error: profileError } = await supabaseAdmin
          .from('profiles')
          .select('role')
          .eq('id', authUser.id)
          .maybeSingle()

        let role = profile?.role || 'Employee'

        const { data: teamData, error: teamError } = await supabaseAdmin
          .from('team_members')
          .select('role, permissions, status')
          .eq('email', authUser.email || '')
          .maybeSingle()
        if (profileError || teamError) return { user: null, errorResponse: NextResponse.json({ error: 'Authentication temporarily unavailable' }, { status: 503 }) }
        if ((!profile && !teamData) || (teamData && teamData.status !== 'active')) {
          return { user: null, errorResponse: NextResponse.json({ error: 'Staff access denied' }, { status: 403 }) }
        }
        if (teamData?.role && !profile?.role) {
          role = teamData.role
        }

        // Founder has absolute system-wide access
        if (role === 'Founder') {
          return {
            user: { id: authUser.id, email: authUser.email || '', role, permissions: ['all'] },
            accessToken: token,
            errorResponse: null
          }
        }

        // Fetch permissions from custom_roles
        const { data: roleData, error: roleError } = await supabaseAdmin
          .from('custom_roles')
          .select('permissions')
          .eq('name', role)
          .maybeSingle()

        if (roleError && !Array.isArray(teamData?.permissions)) return { user: null, errorResponse: NextResponse.json({ error: 'Permissions temporarily unavailable' }, { status: 503 }) }
        const permissions: string[] = Array.isArray(teamData?.permissions)
          ? teamData.permissions
          : roleData?.permissions || []

        const requiredModule = requiredPermission?.split(':')[0] ?? ''
        const hasAccess = requiredPermission === null || permissions.includes('all')
          || permissions.includes(requiredPermission)
          || permissions.includes(requiredModule)

        if (hasAccess) {
          return {
            user: { id: authUser.id, email: authUser.email || '', role, permissions },
            accessToken: token,
            errorResponse: null
          }
        }
      }
    } catch (e) {
      console.warn('[Server Guard] Supabase token check exception:', e)
    }
  }

  return {
    user: null,
    errorResponse: NextResponse.json(
      { error: 'Unauthorized: Staff session required' },
      { status: 401 }
    )
  }
}
