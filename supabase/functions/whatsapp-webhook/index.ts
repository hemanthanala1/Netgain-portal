import { createClient } from 'npm:@supabase/supabase-js@2'
import { constantTimeEqualStrings, verifyMetaWebhookSignature } from './security.ts'
import { parseMetaWebhookPayload } from './parser.ts'
import { persistWhatsAppWebhookEvents } from './db.ts'

function jsonResponse(body: Record<string, unknown>, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

Deno.serve(async (req: Request): Promise<Response> => {
  // ── 1. GET: Meta Webhook Subscription Verification ──────────────────────────
  if (req.method === 'GET') {
    const url = new URL(req.url)
    const mode = url.searchParams.get('hub.mode')
    const verifyToken = url.searchParams.get('hub.verify_token')
    const challenge = url.searchParams.get('hub.challenge')

    const expectedVerifyToken = Deno.env.get('WHATSAPP_VERIFY_TOKEN') || ''
    if (!expectedVerifyToken) {
      console.error('[whatsapp-webhook] WHATSAPP_VERIFY_TOKEN secret is not configured')
      return new Response('Webhook verify token not configured', { status: 500 })
    }

    if (
      mode === 'subscribe' &&
      verifyToken !== null &&
      challenge !== null &&
      constantTimeEqualStrings(verifyToken, expectedVerifyToken)
    ) {
      return new Response(challenge, {
        status: 200,
        headers: { 'Content-Type': 'text/plain; charset=utf-8' },
      })
    }

    return new Response('Forbidden', {
      status: 403,
      headers: { 'Content-Type': 'text/plain; charset=utf-8' },
    })
  }

  // ── 2. POST: Incoming WhatsApp Messages & Status Events ───────────────────
  if (req.method === 'POST') {
    const appSecret = Deno.env.get('META_APP_SECRET') || ''
    if (!appSecret) {
      console.error('[whatsapp-webhook] META_APP_SECRET secret is not configured')
      return jsonResponse({ error: 'Webhook app secret not configured' }, 500)
    }

    const rawBytes = new Uint8Array(await req.arrayBuffer())
    const signatureHeader = req.headers.get('x-hub-signature-256')
    const verification = await verifyMetaWebhookSignature(rawBytes, signatureHeader, appSecret)

    if (!verification.valid) {
      console.warn('[whatsapp-webhook] Signature check failed:', verification.reason)
      return jsonResponse({ error: 'Invalid webhook signature' }, 401)
    }

    let payload: unknown
    try {
      const rawText = new TextDecoder().decode(rawBytes)
      payload = JSON.parse(rawText)
    } catch {
      return jsonResponse({ error: 'Invalid JSON payload' }, 400)
    }

    const parsed = parseMetaWebhookPayload(payload)
    if (!parsed.isWhatsAppObject) {
      // Acknowledge non-WhatsApp Meta webhook objects gracefully without persisting
      return jsonResponse({ ok: true, ignored: true }, 200)
    }

    if (parsed.messages.length === 0 && parsed.statuses.length === 0) {
      return jsonResponse({
        ok: true,
        processedMessages: 0,
        duplicateMessages: 0,
        processedStatuses: 0,
        duplicateStatuses: 0,
      })
    }

    const supabaseUrl = Deno.env.get('SUPABASE_URL') || ''
    const supabaseServiceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || ''
    if (!supabaseUrl || !supabaseServiceKey) {
      console.error('[whatsapp-webhook] Supabase runtime environment variables missing')
      return jsonResponse({ error: 'Supabase runtime not configured' }, 500)
    }

    const supabase = createClient(supabaseUrl, supabaseServiceKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    })

    try {
      const summary = await persistWhatsAppWebhookEvents(supabase, parsed)
      return jsonResponse({ ok: true, ...summary }, 200)
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Internal webhook persistence error'
      console.error('[whatsapp-webhook] Persistence error:', msg)
      return jsonResponse({ error: 'Failed to process webhook event' }, 500)
    }
  }

  return jsonResponse({ error: 'Method Not Allowed' }, 405)
})
