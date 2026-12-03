import { NextRequest, NextResponse } from 'next/server'

export const dynamic = 'force-dynamic'

function getSupabaseBaseUrl(): string | null {
  let url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim()
  if (!url) return null
  if (!url.startsWith('http://') && !url.startsWith('https://')) {
    url = `https://${url}.supabase.co`
  }
  return url.replace(/\/+$/, '')
}

function getProjectRef(baseUrl: string | null): string {
  if (!baseUrl) return ''
  try {
    return new URL(baseUrl).hostname.split('.')[0] || ''
  } catch {
    return ''
  }
}

/**
 * GET /api/whatsapp/edge-proxy
 * Server-side probe so the browser can distinguish HTTP 404 (not deployed)
 * from CORS/network failures without exposing any secrets.
 */
export async function GET() {
  const baseUrl = getSupabaseBaseUrl()
  if (!baseUrl) {
    return NextResponse.json({ error: 'NEXT_PUBLIC_SUPABASE_URL is not configured' }, { status: 500 })
  }

  const projectRef = getProjectRef(baseUrl)
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || ''

  try {
    const [sendProbe, webhookProbe] = await Promise.all([
      fetch(`${baseUrl}/functions/v1/whatsapp-send-message`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(anonKey ? { apikey: anonKey } : {}),
        },
        body: JSON.stringify({ action: 'status' }),
      }),
      fetch(`${baseUrl}/functions/v1/whatsapp-webhook`),
    ])

    return NextResponse.json({
      projectRef,
      sendFunctionDeployed: sendProbe.status !== 404,
      sendProbeStatus: sendProbe.status,
      webhookFunctionDeployed: webhookProbe.status !== 404,
      webhookProbeStatus: webhookProbe.status,
    })
  } catch (err: any) {
    return NextResponse.json(
      {
        projectRef,
        sendFunctionDeployed: false,
        webhookFunctionDeployed: false,
        error: err?.message || 'Failed to probe Supabase Edge Functions',
      },
      { status: 502 }
    )
  }
}

/**
 * POST /api/whatsapp/edge-proxy
 * Fallback relay when browser CORS/network blocks supabase.functions.invoke,
 * forwarding the signed-in user's JWT to `whatsapp-send-message`.
 */
export async function POST(request: NextRequest) {
  const baseUrl = getSupabaseBaseUrl()
  if (!baseUrl) {
    return NextResponse.json({ ok: false, error: 'NEXT_PUBLIC_SUPABASE_URL is not configured' }, { status: 500 })
  }

  const projectRef = getProjectRef(baseUrl)
  const authHeader = request.headers.get('authorization') || ''
  if (!authHeader.toLowerCase().startsWith('bearer ')) {
    return NextResponse.json({ ok: false, error: 'Unauthorized: missing user session token' }, { status: 401 })
  }

  let bodyText = ''
  try {
    bodyText = await request.text()
  } catch {
    return NextResponse.json({ ok: false, error: 'Invalid request payload' }, { status: 400 })
  }

  try {
    const upstream = await fetch(`${baseUrl}/functions/v1/whatsapp-send-message`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: authHeader,
        ...(process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ? { apikey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY } : {}),
      },
      body: bodyText,
    })

    if (upstream.status === 404) {
      return NextResponse.json(
        {
          ok: false,
          code: 'EDGE_NOT_DEPLOYED',
          projectRef,
          error: `Supabase Edge Function "whatsapp-send-message" is not deployed on project "${projectRef}" yet (HTTP 404). Deploy it via CLI or Supabase Dashboard first.`,
        },
        { status: 404 }
      )
    }

    const parsed = await upstream.json().catch(() => null)
    if (parsed !== null) {
      return NextResponse.json(parsed, { status: upstream.status })
    }
    const text = await upstream.text().catch(() => '')
    return NextResponse.json(
      { ok: upstream.ok, error: text || `Edge Function returned HTTP ${upstream.status}` },
      { status: upstream.status }
    )
  } catch (err: any) {
    return NextResponse.json(
      { ok: false, error: err?.message || 'Failed to reach Supabase Edge Function' },
      { status: 502 }
    )
  }
}
