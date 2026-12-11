import { NextResponse } from 'next/server'
import type { NextRequest } from 'next/server'

const PUBLIC_EXACT = ['/', '/logo.png', '/favicon.ico', '/privacy', '/terms', '/sw.js', '/manifest.json', '/icon-192.png', '/icon-72.png']
const PUBLIC_PREFIXES = ['/login', '/client', '/sign']

export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl

  // 1. Allow public static assets and public landing pages
  if (PUBLIC_EXACT.includes(pathname) || PUBLIC_PREFIXES.some(p => pathname.startsWith(p))) {
    // Explicitly opening staff login switches out of the client portal.
    // The HttpOnly client cookie must be cleared server-side so it cannot
    // redirect the newly authenticated staff user back to the client portal.
    if (pathname === '/login') {
      const response = NextResponse.next()
      response.cookies.set('nbos_client_token', '', { path: '/', maxAge: 0, httpOnly: true, sameSite: 'lax', secure: request.nextUrl.protocol === 'https:' })
      return response
    }
    return NextResponse.next()
  }

  // 2. Client account isolation: client tokens must NEVER access staff ERP routes
  const clientToken = request.cookies.get('nbos_client_token')?.value
  if (clientToken && !pathname.startsWith('/client')) {
    return NextResponse.redirect(new URL('/client/dashboard', request.url))
  }

  // 3. Staff session validation for ERP routes
  const nbosSession = request.cookies.get('nbos-session')?.value
  const sbAccessToken = request.cookies.get('sb-access-token')?.value
  const sbRefreshToken = request.cookies.get('sb-refresh-token')?.value

  // Check for chunked Supabase cookies (e.g., sb-<ref>-auth-token)
  const hasSbChunkedToken = request.cookies.getAll().some(
    c => c.name.startsWith('sb-') && c.name.includes('-auth-token')
  )

  const hasStaffToken = Boolean(sbAccessToken || sbRefreshToken || hasSbChunkedToken)
  const isSupabaseConfigured = Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL &&
    process.env.NEXT_PUBLIC_SUPABASE_URL !== 'your_supabase_project_url'
  )

  if (isSupabaseConfigured) {
    // In production with Supabase: must have a valid auth token or active staff session
    const isStaffAuthorized = hasStaffToken || nbosSession === 'active'

    if (!isStaffAuthorized) {
      const loginUrl = new URL('/login', request.url)
      // Clear any legacy demo or invalid cookies on redirect
      const response = NextResponse.redirect(loginUrl)
      if (nbosSession && nbosSession !== 'active') {
        response.cookies.delete('nbos-session')
      }
      return response
    }
  } else {
    // Offline/local demo mode only if Supabase is completely unconfigured
    if (!nbosSession && !hasStaffToken) {
      return NextResponse.redirect(new URL('/login', request.url))
    }
  }

  return NextResponse.next()
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico|logo.png|api).*)'],
}
