import { NextResponse } from 'next/server'
import type { NextRequest } from 'next/server'

const PUBLIC_EXACT = ['/', '/logo.png', '/netgain-landscape.webp', '/favicon.ico', '/privacy', '/terms', '/sw.js', '/manifest.json', '/icon-192.png', '/icon-72.png', '/icon-512.png', '/icon-maskable-512.png', '/apple-touch-icon.png']
const PUBLIC_PREFIXES = ['/login', '/client', '/sign']

import {createHash} from 'node:crypto'
import {createBurstLimit} from './lib/workspace-throttle'

const allowed=createBurstLimit()
let cached:Promise<number>|undefined
let validUntil=0
async function readLimit() {
  const endpoint=process.env.NEXT_PUBLIC_SUPABASE_URL
  const key=process.env.SUPABASE_SERVICE_ROLE_KEY
  if(!endpoint||!key) return 10
  try {
    const base=endpoint.startsWith('https://') || endpoint.startsWith('http://') ? endpoint : 'https://'+endpoint+'.supabase.co'
    const res=await fetch(base+'/rest/v1/company_settings?select=rate:company->>rateLimitRps&order=updated_at.desc&limit=1',{
      headers:{apikey:key,...(key.startsWith('eyJ')?{Authorization:'Bearer '+key}:{})},cache:'no-store',signal:AbortSignal.timeout(1800)
    })
    if(res.ok) {
      const value=Number((await res.json())[0]?.rate)
      if(Number.isSafeInteger(value)&&value>0) return value
    }
  } catch { /* retain the default while settings are unavailable */ }
  return 10
}
async function throttle(request:NextRequest,token:string) {
  if(!cached||validUntil<=Date.now()) {
    validUntil=Date.now()+30000
    cached=readLimit()
  }
  const id=createHash('sha256').update(token).digest('hex')
  if(!allowed(id,await cached)) return NextResponse.json({error:'Too many requests. Retry shortly.'},{status:429,headers:{'Retry-After':'1'}})
  return NextResponse.next()
}
export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl

  if(pathname.startsWith('/api/')) {
    if(pathname.startsWith('/api/webhooks/') || pathname.endsWith('/cron') || pathname==='/api/settings/backup') return NextResponse.next()
    const token=request.cookies.get('nbos_client_token')?.value || request.headers.get('authorization')?.replace(/^Bearer\s+/i,'') || request.cookies.get('sb-access-token')?.value
    return token?throttle(request,token):NextResponse.next()
  }
  // 1. Allow public static assets and public landing pages
  if (PUBLIC_EXACT.includes(pathname) || PUBLIC_PREFIXES.some(p => pathname.startsWith(p))) {
    // When launched from a phone's home screen (?source=pwa), take already-signed-in
    // clients straight into their dashboard so the app feels persistently logged in.
    if (pathname === '/' && request.nextUrl.searchParams.get('source') === 'pwa' && request.cookies.get('nbos_client_token')?.value) {
      return NextResponse.redirect(new URL('/client/dashboard', request.url))
    }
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
  matcher: ['/api/:path*', '/((?!_next/static|_next/image|favicon.ico|logo.png|api).*)'],
}
