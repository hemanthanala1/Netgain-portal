import { createClient } from 'npm:@supabase/supabase-js@2'

// ── CORS & Response Helpers ──────────────────────────────────────────────────
const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers':
    'authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-version',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

function json(body: Record<string, unknown>, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' },
  })
}

// ── Secure Secrets Configuration ─────────────────────────────────────────────
interface WhatsAppRuntimeConfig {
  accessToken: string
  phoneNumberId: string
  businessAccountId: string
  metaAppId: string
  metaAppSecret: string
  verifyToken: string
  graphApiVersion: string
}

function readEnv(key: string): string | undefined {
  const denoGlobal = (globalThis as { Deno?: { env?: { get(name: string): string | undefined } } }).Deno
  return denoGlobal?.env?.get(key)
}

function normalizeGraphApiVersion(rawVersion: string | undefined): string {
  const cleaned = String(rawVersion || '').trim()
  if (/^v\d+\.\d+$/.test(cleaned)) return cleaned
  if (/^\d+\.\d+$/.test(cleaned)) return `v${cleaned}`
  return 'v21.0'
}

function cleanAccessToken(raw: string | undefined): string {
  return String(raw || '').replace(/^Bearer\s+/i, '').trim()
}

function loadWhatsAppConfigFromEnv(): WhatsAppRuntimeConfig {
  return {
    accessToken: cleanAccessToken(readEnv('WHATSAPP_ACCESS_TOKEN')),
    phoneNumberId: String(readEnv('WHATSAPP_PHONE_NUMBER_ID') || '').trim(),
    businessAccountId: String(readEnv('WHATSAPP_BUSINESS_ACCOUNT_ID') || '').trim(),
    metaAppId: String(readEnv('META_APP_ID') || '').trim(),
    metaAppSecret: String(readEnv('META_APP_SECRET') || '').trim(),
    verifyToken: String(readEnv('WHATSAPP_VERIFY_TOKEN') || '').trim(),
    graphApiVersion: normalizeGraphApiVersion(readEnv('WHATSAPP_GRAPH_API_VERSION')),
  }
}

function maskIdentifier(val: string, visibleEnd = 4): string {
  if (!val) return ''
  if (val.length <= visibleEnd) return '*'.repeat(val.length)
  return `${'*'.repeat(Math.max(4, val.length - visibleEnd))}${val.slice(-visibleEnd)}`
}

function maskPhoneNumber(digits: string): string {
  if (!digits) return ''
  if (digits.length <= 6) return '*'.repeat(digits.length)
  return `${digits.slice(0, 2)}${'*'.repeat(digits.length - 6)}${digits.slice(-4)}`
}

function buildPublicConfigStatus(cfg: WhatsAppRuntimeConfig) {
  return {
    hasAccessToken: Boolean(cfg.accessToken),
    hasPhoneNumberId: Boolean(cfg.phoneNumberId),
    hasBusinessAccountId: Boolean(cfg.businessAccountId),
    hasMetaAppId: Boolean(cfg.metaAppId),
    hasMetaAppSecret: Boolean(cfg.metaAppSecret),
    hasVerifyToken: Boolean(cfg.verifyToken),
    phoneNumberIdMasked: maskIdentifier(cfg.phoneNumberId),
    phoneNumberId: cfg.phoneNumberId,
    businessAccountId: cfg.businessAccountId,
    metaAppId: cfg.metaAppId,
    graphApiVersion: cfg.graphApiVersion,
    isReadyToSend: Boolean(cfg.accessToken && cfg.phoneNumberId),
    isWebhookReady: Boolean(cfg.metaAppSecret && cfg.verifyToken),
  }
}

// ── Phone Normalization ──────────────────────────────────────────────────────
function normalizeWhatsAppRecipient(
  rawPhone: string,
  defaultCountryCode = '91'
): { ok: true; digits: string } | { ok: false; error: string } {
  const trimmed = String(rawPhone || '').trim()
  if (!trimmed) {
    return { ok: false, error: 'Recipient WhatsApp phone number is required.' }
  }

  const hasPlusPrefix = trimmed.startsWith('+')
  let digits = trimmed.replace(/\D/g, '')

  if (!hasPlusPrefix) {
    if (digits.length === 11 && digits.startsWith('0')) {
      digits = digits.slice(1)
    }
    if (digits.length === 10) {
      digits = `${defaultCountryCode}${digits}`
    }
  }

  if (digits.length < 10 || digits.length > 15 || /^0+$/.test(digits)) {
    return {
      ok: false,
      error: `Invalid WhatsApp number "${rawPhone}". Provide international digits with country code (e.g. 919876543210).`,
    }
  }

  return { ok: true, digits }
}

// ── Meta Graph API Helpers ───────────────────────────────────────────────────
interface ClassifiedMetaError {
  httpStatus: number
  code: string
  message: string
  policyRestricted?: boolean
  rawPayload?: any
  endpoint?: string
  failureStage?: string
}

interface TemplateInput {
  name: string
  language?: string
  category?: string
  headerParam?: {
    type: 'text' | 'image' | 'document' | 'video'
    value: string
    mediaId?: string
    filename?: string
  } | null
  bodyParams?: string[]
  buttonParams?: Array<{
    sub_type: 'quick_reply' | 'url'
    index: number
    value: string
  }>
}

interface MediaInput {
  url?: string
  base64?: string
  mimeType?: string
  filename?: string
  caption?: string
}

function classifyMetaApiError(httpStatus: number, rawPayload: any): ClassifiedMetaError {
  const err = rawPayload?.error || {}
  const numCode = err?.code !== undefined ? Number(err.code) : 0
  const code = numCode ? String(numCode) : `HTTP_${httpStatus || 500}`
  const details = err?.error_data?.details || err?.error_user_msg || err?.message || 'Meta WhatsApp Cloud API request failed'

  if (numCode === 190 || httpStatus === 401) {
    return {
      httpStatus: httpStatus || 401,
      code,
      message: `Meta Access Token is invalid or expired (${details}). Generate a permanent System User token and update WHATSAPP_ACCESS_TOKEN in Supabase secrets.`,
    }
  }
  if (numCode === 10 || numCode === 200 || httpStatus === 403) {
    return {
      httpStatus: httpStatus || 403,
      code,
      message: `Missing Meta WhatsApp API permissions (${details}). Ensure whatsapp_business_messaging and whatsapp_business_management are granted.`,
    }
  }
  if (numCode === 100 || numCode === 33) {
    return {
      httpStatus: httpStatus || 400,
      code,
      message: `Invalid WhatsApp Phone Number ID or parameter (${details}). Verify WHATSAPP_PHONE_NUMBER_ID in Supabase secrets.`,
    }
  }
  if (numCode === 131026) {
    return {
      httpStatus: httpStatus || 400,
      code,
      message: `Recipient number cannot receive this WhatsApp message (${details}). Confirm the number is active on WhatsApp.`,
    }
  }
  if (numCode === 131030) {
    return {
      httpStatus: httpStatus || 400,
      code,
      message: `Recipient number is not in your Meta test allowed recipient list (${details}). Add it in Meta Developer Console -> WhatsApp -> API Setup.`,
    }
  }
  if (numCode === 131047) {
    return {
      httpStatus: httpStatus || 400,
      code,
      policyRestricted: true,
      message: `Outside the 24-hour customer service window (Meta #131047). Business-initiated messages outside 24 hours must use an approved WhatsApp Template.`,
    }
  }
  if (numCode === 132000 || numCode === 132001 || numCode === 132012 || numCode === 132005 || numCode === 132015) {
    return {
      httpStatus: httpStatus || 400,
      code,
      message: `Template unavailable or parameter mismatch (Meta #${code}): ${details}. Check template approval status, language code, and dynamic parameters.`,
    }
  }
  if (numCode === 131042) {
    return {
      httpStatus: httpStatus || 402,
      code,
      message: `WhatsApp Business account billing/eligibility restriction (Meta #131042): ${details}.`,
    }
  }
  if (numCode === 130429 || numCode === 80007 || httpStatus === 429) {
    return {
      httpStatus: 429,
      code,
      message: `Meta WhatsApp API rate limit reached (${details}). Please wait briefly and retry.`,
    }
  }
  if (httpStatus >= 500) {
    return {
      httpStatus,
      code,
      message: `Meta WhatsApp Cloud API service error (${httpStatus}): ${details}.`,
    }
  }
  return {
    httpStatus: httpStatus || 400,
    code,
    message: `Meta API Error (${code}): ${details}`,
  }
}

async function fetchWithTimeout(url: string, init: RequestInit, timeoutMs = 15000): Promise<Response> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    return await fetch(url, { ...init, signal: controller.signal })
  } finally {
    clearTimeout(timer)
  }
}

function templateVariableIndexes(text: string): number[] {
  return Array.from(new Set(Array.from(text.matchAll(/\{\{\s*(\d+)\s*\}\}/g), (match) => Number(match[1]))))
    .sort((a, b) => a - b)
}

function getTemplateComponent(components: any[], type: string): any | undefined {
  return components.find((component) => String(component?.type || '').toUpperCase() === type)
}

function validateTemplateParameters(template: TemplateInput, approvedTemplate: any): string | null {
  const approvedComponents = Array.isArray(approvedTemplate?.components) ? approvedTemplate.components : []
  const bodyComponent = getTemplateComponent(approvedComponents, 'BODY')
  const bodyCount = templateVariableIndexes(String(bodyComponent?.text || '')).length
  const bodyParams = template.bodyParams || []
  if (bodyParams.length !== bodyCount || bodyParams.some((value) => !String(value ?? '').trim())) {
    return `This template requires exactly ${bodyCount} non-empty body parameter${bodyCount === 1 ? '' : 's'} in variable order; received ${bodyParams.length}.`
  }

  const header = getTemplateComponent(approvedComponents, 'HEADER')
  const headerFormat = String(header?.format || '').toUpperCase()
  const headerParam = template.headerParam
  if (headerFormat === 'IMAGE' && (!headerParam || headerParam.type !== 'image' || !headerParam.mediaId)) {
    return 'This approved template requires an image header. Select an image and upload it before sending.'
  }
  if (headerFormat === 'TEXT') {
    const headerCount = templateVariableIndexes(String(header?.text || '')).length
    const values = headerParam?.type === 'text' ? String(headerParam.value || '').split(',').map((value) => value.trim()) : []
    if (values.length !== headerCount || values.some((value) => !value)) {
      return `This template requires exactly ${headerCount} non-empty text header parameter${headerCount === 1 ? '' : 's'}; received ${values.filter(Boolean).length}.`
    }
  } else if (headerFormat && ['VIDEO', 'DOCUMENT'].includes(headerFormat)) {
    if (!headerParam || headerParam.type !== headerFormat.toLowerCase() || !String(headerParam.value || '').trim()) {
      return `This approved template requires a ${headerFormat.toLowerCase()} header value.`
    }
  }
  if (!headerFormat && headerParam) {
    return 'The selected template does not have a header component.'
  }
  if (headerFormat === 'IMAGE' && headerParam?.type !== 'image') {
    return 'The selected template requires an IMAGE header.'
  }
  if (headerFormat === 'TEXT' && headerParam && headerParam.type !== 'text') {
    return 'The selected template requires a TEXT header.'
  }

  const buttonComponents = getTemplateComponent(approvedComponents, 'BUTTONS')?.buttons || []
  const expectedButtons = buttonComponents.flatMap((button: any, index: number) => {
    const type = String(button?.type || '').toUpperCase()
    if (type === 'QUICK_REPLY') return [{ index, subType: 'quick_reply' }]
    if (type === 'URL' && templateVariableIndexes(String(button?.url || '')).length > 0) {
      return [{ index, subType: 'url' }]
    }
    return []
  })
  const suppliedButtons = template.buttonParams || []
  if (suppliedButtons.length !== expectedButtons.length) {
    return `This template requires exactly ${expectedButtons.length} dynamic button parameter${expectedButtons.length === 1 ? '' : 's'}; received ${suppliedButtons.length}.`
  }
  for (const [position, expected] of expectedButtons.entries()) {
    const supplied = suppliedButtons[position]
    if (supplied.index !== expected.index || supplied.sub_type !== expected.subType || !String(supplied.value || '').trim()) {
      return `Button parameter ${position + 1} must be a non-empty ${expected.subType === 'url' ? 'URL suffix' : 'quick-reply payload'} for template button ${expected.index + 1}.`
    }
  }

  return null
}

function buildMetaTemplatePayload(template: TemplateInput, approvedTemplate: any) {
  const name = String(template.name || '').trim()
  const languageCode = String(template.language || 'en_US').trim() || 'en_US'
  const components: any[] = []
  const approvedComponents = Array.isArray(approvedTemplate?.components) ? approvedTemplate.components : []
  const header = getTemplateComponent(approvedComponents, 'HEADER')
  const headerFormat = String(header?.format || '').toUpperCase()

  if (headerFormat === 'IMAGE' && template.headerParam?.mediaId) {
    components.push({
      type: 'header',
      parameters: [{ type: 'image', image: { id: template.headerParam.mediaId } }],
    })
  } else if (headerFormat === 'TEXT' && template.headerParam?.type === 'text') {
    const hp = template.headerParam
    const values = String(hp.value || '').split(',').map((value) => value.trim())
    components.push({
      type: 'header',
      parameters: values.map((text) => ({ type: 'text', text })),
    })
  } else if ((headerFormat === 'VIDEO' || headerFormat === 'DOCUMENT') && template.headerParam) {
    const hp = template.headerParam
    const mediaObj: Record<string, string> = { link: String(hp.value).trim() }
    if (headerFormat === 'DOCUMENT' && hp.filename) mediaObj.filename = hp.filename
    components.push({
      type: 'header',
      parameters: [{ type: headerFormat.toLowerCase(), [headerFormat.toLowerCase()]: mediaObj }],
    })
  }

  const cleanBodyParams = (template.bodyParams || []).map((v) => String(v ?? '').trim())
  if (cleanBodyParams.length > 0) {
    components.push({
      type: 'body',
      parameters: cleanBodyParams.map((text) => ({ type: 'text', text })),
    })
  }

  if (Array.isArray(template.buttonParams)) {
    for (const btn of template.buttonParams) {
      const val = String(btn?.value || '').trim()
      if (!val) continue
      components.push({
        type: 'button',
        sub_type: btn.sub_type === 'url' ? 'url' : 'quick_reply',
        index: String(btn.index ?? 0),
        parameters: [
          btn.sub_type === 'url' ? { type: 'text', text: val } : { type: 'payload', payload: val },
        ],
      })
    }
  }

  return {
    name,
    language: { code: languageCode },
    ...(components.length > 0 ? { components } : {}),
  }
}

async function uploadMediaToMeta(
  cfg: WhatsAppRuntimeConfig,
  media: MediaInput
): Promise<{ ok: true; mediaId: string } | { ok: false; error: ClassifiedMetaError }> {
  if (!media.base64 || !media.mimeType) {
    return {
      ok: false,
      error: {
        httpStatus: 400,
        code: 'MISSING_MEDIA_DATA',
        message: 'Base64 file data and MIME type are required for direct media upload.',
      },
    }
  }

  const strippedBase64 = (media.base64.includes(',') ? media.base64.split(',')[1] : media.base64).replace(/\s+/g, '')
  const binaryStr = atob(strippedBase64)
  const bytes = new Uint8Array(binaryStr.length)
  for (let i = 0; i < binaryStr.length; i++) {
    bytes[i] = binaryStr.charCodeAt(i)
  }

  const formData = new FormData()
  formData.append('messaging_product', 'whatsapp')
  formData.append('type', media.mimeType)
  formData.append('file', new Blob([bytes], { type: media.mimeType }), media.filename || 'attachment')

  try {
    const res = await fetchWithTimeout(
      `https://graph.facebook.com/${cfg.graphApiVersion}/${encodeURIComponent(cfg.phoneNumberId)}/media`,
      {
        method: 'POST',
        headers: { Authorization: `Bearer ${cfg.accessToken}` },
        body: formData,
      },
      25000
    )
    const data = await res.json().catch(() => ({}))
    if (!res.ok || !data?.id) {
      return {
        ok: false,
        error: {
          ...classifyMetaApiError(res.status, data),
          rawPayload: data,
          endpoint: `https://graph.facebook.com/${cfg.graphApiVersion}/${encodeURIComponent(cfg.phoneNumberId)}/media`,
          failureStage: 'media_upload',
        },
      }
    }
    return { ok: true, mediaId: String(data.id) }
  } catch (err) {
    const isTimeout = err instanceof DOMException && err.name === 'AbortError'
    return {
      ok: false,
      error: {
        httpStatus: isTimeout ? 504 : 502,
        code: isTimeout ? 'NETWORK_TIMEOUT' : 'NETWORK_ERROR',
        message: isTimeout
          ? 'Timed out while uploading media to Meta WhatsApp Cloud API.'
          : `Network error uploading media to Meta: ${err instanceof Error ? err.message : 'Unknown error'}`,
        endpoint: `https://graph.facebook.com/${cfg.graphApiVersion}/${encodeURIComponent(cfg.phoneNumberId)}/media`,
        failureStage: 'media_upload',
      },
    }
  }
}

async function fetchPhoneProfileFromMeta(cfg: WhatsAppRuntimeConfig) {
  const res = await fetchWithTimeout(
    `https://graph.facebook.com/${cfg.graphApiVersion}/${encodeURIComponent(cfg.phoneNumberId)}?fields=display_phone_number,verified_name,quality_rating,code_verification_status,name_status`,
    { method: 'GET', headers: { Authorization: `Bearer ${cfg.accessToken}` } }
  )
  const data = await res.json().catch(() => ({}))
  return { ok: res.ok, httpStatus: res.status, data }
}

async function fetchWabaWebhookStatusFromMeta(cfg: WhatsAppRuntimeConfig) {
  if (!cfg.businessAccountId) return null
  try {
    const res = await fetchWithTimeout(
      `https://graph.facebook.com/${cfg.graphApiVersion}/${encodeURIComponent(cfg.businessAccountId)}/subscribed_apps`,
      { method: 'GET', headers: { Authorization: `Bearer ${cfg.accessToken}` } }
    )
    const data = await res.json().catch(() => ({}))
    if (!res.ok) return { ok: false, subscribed: false, error: classifyMetaApiError(res.status, data).message }
    const apps = Array.isArray(data?.data) ? data.data : []
    return { ok: true, subscribed: apps.length > 0, appsCount: apps.length }
  } catch {
    return null
  }
}

async function fetchTemplatesFromMeta(cfg: WhatsAppRuntimeConfig) {
  if (!cfg.businessAccountId) {
    return { ok: false, httpStatus: 400, error: 'WHATSAPP_BUSINESS_ACCOUNT_ID is not configured in Supabase secrets.', templates: [] }
  }
  const res = await fetchWithTimeout(
    `https://graph.facebook.com/${cfg.graphApiVersion}/${encodeURIComponent(cfg.businessAccountId)}/message_templates?fields=name,status,category,language,components&limit=100`,
    { method: 'GET', headers: { Authorization: `Bearer ${cfg.accessToken}` } }
  )
  const data = await res.json().catch(() => ({}))
  if (!res.ok) {
    const classified = classifyMetaApiError(res.status, data)
    return { ok: false, httpStatus: classified.httpStatus, error: classified.message, templates: [] }
  }
  return { ok: true, httpStatus: 200, templates: Array.isArray(data?.data) ? data.data : [] }
}

async function findApprovedTemplate(cfg: WhatsAppRuntimeConfig, name: string, language: string) {
  const result = await fetchTemplatesFromMeta(cfg)
  if (!result.ok) return { ok: false as const, error: result.error, httpStatus: result.httpStatus }
  const template = result.templates.find((entry: any) =>
    String(entry?.name || '') === name && String(entry?.language || '') === language
  )
  if (!template || String(template.status || '').toUpperCase() !== 'APPROVED') {
    return {
      ok: false as const,
      error: `Approved template "${name}" (${language}) was not found in the connected WhatsApp Business Account. Sync templates and verify its approval status.`,
      httpStatus: 400,
    }
  }
  return { ok: true as const, template }
}

function getMetaErrorDiagnostics(
  httpStatus: number,
  rawPayload: any,
  endpoint: string,
  failureStage: string,
  fallback?: { code?: string; message?: string }
) {
  const error = rawPayload?.error || {}
  return {
    httpStatus,
    metaErrorCode: error?.code !== undefined ? String(error.code) : fallback?.code || `HTTP_${httpStatus}`,
    metaErrorMessage: String(error?.message || fallback?.message || 'Meta WhatsApp Cloud API request failed'),
    metaErrorSubcode: error?.error_subcode !== undefined ? String(error.error_subcode) : null,
    errorDataDetails: error?.error_data?.details ? String(error.error_data.details) : null,
    fbtraceId: error?.fbtrace_id ? String(error.fbtrace_id) : null,
    endpoint,
    failureStage,
  }
}

// ── Telemetry & Status Helpers ───────────────────────────────────────────────
async function writeApiLog(
  supabase: any,
  entry: {
    requestId: string
    action: string
    maskedRecipient?: string
    messageType?: string
    templateName?: string
    httpStatus: number
    metaErrorCode?: string
    metaErrorMessage?: string
    metaErrorSubcode?: string | null
    metaErrorDetails?: string | null
    fbtraceId?: string | null
    endpoint?: string | null
    failureStage?: string | null
    errorPayload?: any
    waMessageId?: string
    status: 'success' | 'failed'
  }
) {
  console.log(
    JSON.stringify({
      ts: new Date().toISOString(),
      fn: 'whatsapp-send-message',
      requestId: entry.requestId,
      action: entry.action,
      recipient: entry.maskedRecipient || null,
      messageType: entry.messageType || null,
      httpStatus: entry.httpStatus,
      metaErrorCode: entry.metaErrorCode || null,
      waMessageId: entry.waMessageId || null,
      status: entry.status,
    })
  )

  try {
    await supabase.from('whatsapp_api_logs').insert({
      request_id: entry.requestId,
      function_name: 'whatsapp-send-message',
      action: entry.action,
      masked_recipient: entry.maskedRecipient || null,
      message_type: entry.messageType || null,
      template_name: entry.templateName || null,
      http_status: entry.httpStatus,
      meta_error_code: entry.metaErrorCode || null,
      meta_error_message: entry.metaErrorMessage || null,
      meta_error_subcode: entry.metaErrorSubcode || null,
      meta_error_details: entry.metaErrorDetails || null,
      fbtrace_id: entry.fbtraceId || null,
      endpoint: entry.endpoint || null,
      failure_stage: entry.failureStage || null,
      error_payload: entry.errorPayload || null,
      wa_message_id: entry.waMessageId || null,
      status: entry.status,
    })
  } catch (err) {
    console.warn('[whatsapp-send-message] Failed to persist whatsapp_api_logs:', err instanceof Error ? err.message : err)
  }
}

async function buildStatusResponse(supabase: any, cfg: WhatsAppRuntimeConfig, pingMeta: boolean) {
  const secretStatus = buildPublicConfigStatus(cfg)

  let phoneProfile: any = null
  let wabaWebhook: any = null
  let connectionError: string | null = null

  if (pingMeta && cfg.accessToken && cfg.phoneNumberId) {
    try {
      const profileRes = await fetchPhoneProfileFromMeta(cfg)
      if (profileRes.ok) {
        phoneProfile = {
          displayPhoneNumber: profileRes.data?.display_phone_number || null,
          verifiedName: profileRes.data?.verified_name || null,
          qualityRating: profileRes.data?.quality_rating || null,
          nameStatus: profileRes.data?.name_status || null,
        }
      } else {
        connectionError = classifyMetaApiError(profileRes.httpStatus, profileRes.data).message
      }
      wabaWebhook = await fetchWabaWebhookStatusFromMeta(cfg)
    } catch (err) {
      connectionError = err instanceof Error ? err.message : 'Unable to reach Meta Graph API'
    }
  }

  const [lastSuccessRes, lastErrorRes, webhookEventsRes, msgCountsRes] = await Promise.all([
    supabase
      .from('whatsapp_api_logs')
      .select('action, message_type, template_name, http_status, wa_message_id, created_at')
      .eq('status', 'success')
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle(),
    supabase
      .from('whatsapp_api_logs')
      .select('action, message_type, http_status, meta_error_code, meta_error_message, meta_error_subcode, meta_error_details, fbtrace_id, endpoint, failure_stage, created_at')
      .eq('status', 'failed')
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle(),
    supabase
      .from('whatsapp_webhook_events')
      .select('event_type, message_status, processing_status, event_timestamp')
      .order('event_timestamp', { ascending: false })
      .limit(1)
      .maybeSingle(),
    supabase
      .from('whatsapp_messages')
      .select('delivery_status')
      .eq('direction', 'outgoing')
      .order('created_at', { ascending: false })
      .limit(500),
  ])

  const counts = { queued: 0, sent: 0, delivered: 0, read: 0, failed: 0 }
  if (Array.isArray(msgCountsRes?.data)) {
    for (const row of msgCountsRes.data) {
      const st = String(row?.delivery_status || '')
      if (st in counts) {
        counts[st as keyof typeof counts] += 1
      }
    }
  }

  return {
    ok: true,
    secrets: secretStatus,
    phoneProfile,
    wabaWebhook,
    connectionError,
    lastSuccessfulRequest: lastSuccessRes?.data || null,
    lastApiError: lastErrorRes?.data || null,
    lastWebhookEvent: webhookEventsRes?.data || null,
    deliveryOverview: counts,
  }
}

// ── Main Edge Function Handler ───────────────────────────────────────────────
Deno.serve(async (req: Request): Promise<Response> => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: CORS_HEADERS })
  }
  if (req.method !== 'POST') {
    return json({ ok: false, error: 'Method Not Allowed' }, 405)
  }

  const requestId = crypto.randomUUID()
  const supabaseUrl = Deno.env.get('SUPABASE_URL') || ''
  const supabaseServiceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || ''
  if (!supabaseUrl || !supabaseServiceKey) {
    return json({ ok: false, error: 'Supabase runtime credentials are unavailable.' }, 500)
  }

  const supabase = createClient(supabaseUrl, supabaseServiceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  })

  // Authenticate caller JWT
  const authHeader = req.headers.get('authorization') || ''
  const userJwt = authHeader.replace(/^Bearer\s+/i, '').trim()
  if (!userJwt) {
    return json({ ok: false, error: 'Unauthorized: sign in to your Netgain ERP session first.' }, 401)
  }

  const { data: { user }, error: authError } = await supabase.auth.getUser(userJwt)
  if (authError || !user) {
    return json({ ok: false, error: 'Unauthorized: invalid or expired session.' }, 401)
  }

  const { data: profile } = await supabase
    .from('profiles')
    .select('role')
    .eq('id', user.id)
    .maybeSingle()
  const { data: teamProfile } = await supabase
    .from('team_members')
    .select('role, permissions')
    .eq('email', user.email || '')
    .maybeSingle()

  let body: Record<string, any>
  try {
    body = await req.json()
  } catch {
    return json({ ok: false, error: 'Invalid JSON request body.' }, 400)
  }

  const action = String(body.action || 'send').trim().toLowerCase()
  const cfg = loadWhatsAppConfigFromEnv()
  const requesterRole = profile?.role || teamProfile?.role || 'Employee'
  if (requesterRole !== 'Founder') {
    const { data: customRole } = await supabase
      .from('custom_roles')
      .select('permissions')
      .eq('name', requesterRole)
      .maybeSingle()
    const permissions = Array.isArray(teamProfile?.permissions)
      ? teamProfile.permissions
      : customRole?.permissions || []
    if (!permissions.includes('all') && !permissions.includes('communication') && !permissions.includes('communications')) {
      return json({ ok: false, error: 'Forbidden: Admin communication access required.' }, 403)
    }
  }

  if (action === 'status') {
    const pingMeta = Boolean(body.pingMeta ?? true)
    const overview = await buildStatusResponse(supabase, cfg, pingMeta)
    return json(overview, 200)
  }

  if (action === 'test_connection') {
    if (!cfg.accessToken || !cfg.phoneNumberId) {
      const errMsg = 'Missing WHATSAPP_ACCESS_TOKEN or WHATSAPP_PHONE_NUMBER_ID in Supabase Edge Function secrets.'
      await writeApiLog(supabase, {
        requestId,
        action: 'test_connection',
        httpStatus: 400,
        metaErrorCode: 'MISSING_SECRETS',
        metaErrorMessage: errMsg,
        status: 'failed',
      })
      return json({ ok: false, error: errMsg, code: 'MISSING_SECRETS' }, 400)
    }

    try {
      const profileRes = await fetchPhoneProfileFromMeta(cfg)
      if (!profileRes.ok) {
        const classified = classifyMetaApiError(profileRes.httpStatus, profileRes.data)
        await writeApiLog(supabase, {
          requestId,
          action: 'test_connection',
          httpStatus: classified.httpStatus,
          metaErrorCode: classified.code,
          metaErrorMessage: classified.message,
          status: 'failed',
        })
        return json({ ok: false, error: classified.message, code: classified.code }, classified.httpStatus)
      }

      const wabaWebhook = await fetchWabaWebhookStatusFromMeta(cfg)
      await writeApiLog(supabase, { requestId, action: 'test_connection', httpStatus: 200, status: 'success' })

      return json({
        ok: true,
        message: `Connected to Meta WhatsApp (${profileRes.data?.verified_name || 'Business'} • ${profileRes.data?.display_phone_number || cfg.phoneNumberId})`,
        phoneProfile: {
          displayPhoneNumber: profileRes.data?.display_phone_number || null,
          verifiedName: profileRes.data?.verified_name || null,
          qualityRating: profileRes.data?.quality_rating || null,
          nameStatus: profileRes.data?.name_status || null,
        },
        wabaWebhook,
        graphApiVersion: cfg.graphApiVersion,
      })
    } catch (err) {
      const isTimeout = err instanceof DOMException && err.name === 'AbortError'
      const msg = isTimeout ? 'Timed out connecting to Meta Graph API.' : (err instanceof Error ? err.message : 'Network failure')
      await writeApiLog(supabase, {
        requestId,
        action: 'test_connection',
        httpStatus: isTimeout ? 504 : 502,
        metaErrorCode: isTimeout ? 'NETWORK_TIMEOUT' : 'NETWORK_ERROR',
        metaErrorMessage: msg,
        status: 'failed',
      })
      return json({ ok: false, error: msg }, isTimeout ? 504 : 502)
    }
  }

  if (action === 'list_templates') {
    if (!cfg.accessToken) {
      return json({ ok: false, error: 'WHATSAPP_ACCESS_TOKEN is not configured in Supabase secrets.', templates: [] }, 400)
    }
    const tplRes = await fetchTemplatesFromMeta(cfg)
    if (!tplRes.ok) {
      return json({ ok: false, error: tplRes.error, templates: [] }, tplRes.httpStatus)
    }
    return json({ ok: true, templates: tplRes.templates })
  }

  if (action === 'upload_template_header_media') {
    if (!cfg.accessToken || !cfg.phoneNumberId) {
      return json({ ok: false, error: 'WhatsApp API secrets are missing in Supabase Edge Function secrets.', code: 'MISSING_SECRETS' }, 500)
    }
    const tplInput = (body.template || {}) as TemplateInput
    const templateName = String(tplInput.name || '').trim()
    const templateLanguage = String(tplInput.language || 'en_US').trim() || 'en_US'
    if (!templateName) return json({ ok: false, error: 'Approved WhatsApp template name is required.' }, 400)
    const approvedResult = await findApprovedTemplate(cfg, templateName, templateLanguage)
    if (!approvedResult.ok) return json({ ok: false, error: approvedResult.error, code: 'TEMPLATE_NOT_APPROVED' }, approvedResult.httpStatus)
    const header = getTemplateComponent(approvedResult.template.components || [], 'HEADER')
    if (String(header?.format || '').toUpperCase() !== 'IMAGE') {
      return json({ ok: false, error: 'The selected approved template does not require an IMAGE header.' }, 400)
    }

    const media = (body.media || {}) as MediaInput
    const mimeType = String(media.mimeType || '').toLowerCase()
    if (!media.base64 || !['image/jpeg', 'image/png'].includes(mimeType)) {
      return json({ ok: false, error: 'Choose a JPG or PNG image for this template header.' }, 400)
    }
    const encoded = String(media.base64).split(',').pop() || ''
    const estimatedBytes = Math.floor(encoded.replace(/\s+/g, '').length * 3 / 4)
    if (estimatedBytes < 1) {
      return json({ ok: false, error: 'The selected image file is empty.' }, 400)
    }
    if (estimatedBytes > 5 * 1024 * 1024) {
      return json({ ok: false, error: 'WhatsApp template header images must be 5 MB or smaller.' }, 413)
    }

    const uploadResult = await uploadMediaToMeta(cfg, media)
    if (!uploadResult.ok) {
      const diagnostics = getMetaErrorDiagnostics(
        uploadResult.error.httpStatus,
        uploadResult.error.rawPayload,
        uploadResult.error.endpoint || `https://graph.facebook.com/${cfg.graphApiVersion}/${encodeURIComponent(cfg.phoneNumberId)}/media`,
        'media_upload',
        { code: uploadResult.error.code, message: uploadResult.error.message }
      )
      await writeApiLog(supabase, {
        requestId,
        action: 'media_upload',
        messageType: 'template',
        templateName,
        httpStatus: diagnostics.httpStatus,
        metaErrorCode: diagnostics.metaErrorCode,
        metaErrorMessage: diagnostics.metaErrorMessage,
        metaErrorSubcode: diagnostics.metaErrorSubcode,
        metaErrorDetails: diagnostics.errorDataDetails,
        fbtraceId: diagnostics.fbtraceId,
        endpoint: diagnostics.endpoint,
        failureStage: diagnostics.failureStage,
        errorPayload: uploadResult.error.rawPayload || null,
        status: 'failed',
      })
      const uploadRecipient = normalizeWhatsAppRecipient(String(body.to || ''))
      if (uploadRecipient.ok) {
        const clientId = typeof body.clientId === 'string' && body.clientId.trim() ? body.clientId.trim() : null
        await supabase.from('whatsapp_conversations').upsert(
          {
            waba_id: cfg.businessAccountId || null,
            phone_number_id: cfg.phoneNumberId,
            customer_phone: uploadRecipient.digits,
            client_id: clientId,
            status: 'open',
          },
          { onConflict: 'phone_number_id,customer_phone', ignoreDuplicates: true }
        )
        const { data: uploadConversation } = await supabase
          .from('whatsapp_conversations')
          .select('id, client_id')
          .eq('phone_number_id', cfg.phoneNumberId)
          .eq('customer_phone', uploadRecipient.digits)
          .maybeSingle()
        if (uploadConversation?.id) {
          const failedAt = new Date().toISOString()
          await supabase.from('whatsapp_messages').insert({
            conversation_id: uploadConversation.id,
            client_id: uploadConversation.client_id || clientId,
            waba_id: cfg.businessAccountId || null,
            phone_number_id: cfg.phoneNumberId,
            customer_phone: uploadRecipient.digits,
            sender_phone: cfg.phoneNumberId,
            recipient_phone: uploadRecipient.digits,
            direction: 'outgoing',
            message_type: 'template',
            content: `[Template: ${templateName}]`,
            template_name: templateName,
            template_language: templateLanguage,
            media_mime_type: mimeType,
            media_filename: String(media.filename || '') || null,
            delivery_status: 'failed',
            error_code: uploadResult.error.code,
            error_message: uploadResult.error.message,
            failed_at: failedAt,
            status_updated_at: failedAt,
            message_timestamp: failedAt,
            raw_payload: { requestId, diagnostics, metaResponse: uploadResult.error.rawPayload || null },
          })
        }
      }
      return json({ ok: false, error: uploadResult.error.message, code: uploadResult.error.code, diagnostics }, uploadResult.error.httpStatus)
    }
    await writeApiLog(supabase, {
      requestId,
      action: 'media_upload',
      messageType: 'template',
      templateName,
      httpStatus: 200,
      status: 'success',
    })
    return json({ ok: true, mediaId: uploadResult.mediaId })
  }

  // Default action: 'send'
  if (!cfg.accessToken || !cfg.phoneNumberId) {
    const errMsg = 'WhatsApp API secrets (WHATSAPP_ACCESS_TOKEN, WHATSAPP_PHONE_NUMBER_ID) are missing in Supabase Edge Function secrets.'
    await writeApiLog(supabase, {
      requestId,
      action: 'send',
      httpStatus: 500,
      metaErrorCode: 'MISSING_SECRETS',
      metaErrorMessage: errMsg,
      status: 'failed',
    })
    return json({ ok: false, error: errMsg, code: 'MISSING_SECRETS' }, 500)
  }

  const parsedPhone = normalizeWhatsAppRecipient(body.to || body.recipient || '')
  if (!parsedPhone.ok) {
    await writeApiLog(supabase, {
      requestId,
      action: 'send',
      httpStatus: 400,
      metaErrorCode: 'INVALID_RECIPIENT',
      metaErrorMessage: parsedPhone.error,
      status: 'failed',
    })
    return json({ ok: false, error: parsedPhone.error, code: 'INVALID_RECIPIENT' }, 400)
  }

  const recipientDigits = parsedPhone.digits
  const maskedRecipient = maskPhoneNumber(recipientDigits)
  const messageType = String(body.messageType || body.type || 'text').trim().toLowerCase()
  const allowedTypes = new Set(['text', 'template', 'image', 'document', 'video'])
  if (!allowedTypes.has(messageType)) {
    return json({ ok: false, error: `Unsupported WhatsApp message type "${messageType}".` }, 400)
  }

  const idempotencyKey = typeof body.idempotencyKey === 'string' && body.idempotencyKey.trim()
    ? body.idempotencyKey.trim()
    : null

  if (idempotencyKey) {
    const { data: existingSend } = await supabase
      .from('whatsapp_messages')
      .select('id, wa_message_id, delivery_status, conversation_id')
      .eq('idempotency_key', idempotencyKey)
      .maybeSingle()

    if (existingSend) {
      return json({
        ok: existingSend.delivery_status !== 'failed',
        duplicatePrevented: true,
        messageId: existingSend.wa_message_id,
        recordId: existingSend.id,
        conversationId: existingSend.conversation_id,
        status: existingSend.delivery_status,
      })
    }
  }

  let clientId: string | null = typeof body.clientId === 'string' && body.clientId.trim() ? body.clientId.trim() : null
  if (!clientId) {
    const { data: matchedClient } = await supabase.rpc('find_crm_client_by_phone', { raw_phone: recipientDigits })
    if (typeof matchedClient === 'string' && matchedClient) {
      clientId = matchedClient
    }
  }

  await supabase
    .from('whatsapp_conversations')
    .upsert(
      {
        waba_id: cfg.businessAccountId || null,
        phone_number_id: cfg.phoneNumberId,
        customer_phone: recipientDigits,
        client_id: clientId,
        status: 'open',
      },
      { onConflict: 'phone_number_id,customer_phone', ignoreDuplicates: true }
    )

  const { data: convo, error: convoErr } = await supabase
    .from('whatsapp_conversations')
    .select('id, client_id, last_customer_message_at')
    .eq('phone_number_id', cfg.phoneNumberId)
    .eq('customer_phone', recipientDigits)
    .single()

  if (convoErr || !convo) {
    return json({ ok: false, error: 'Failed to initialize WhatsApp conversation record.' }, 500)
  }

  const resolvedClientId = convo.client_id || clientId
  const isTemplate = messageType === 'template'
  const lastCustomerAt = convo.last_customer_message_at ? new Date(convo.last_customer_message_at).getTime() : 0
  const isWithin24hWindow = lastCustomerAt > 0 && (Date.now() - lastCustomerAt) <= 24 * 60 * 60 * 1000
  const allowUnrecordedWindow = Boolean(body.allowUnrecordedWindow)

  if (!isTemplate && !isWithin24hWindow && !allowUnrecordedWindow) {
    const policyErr = lastCustomerAt > 0
      ? 'The 24-hour customer service window for this recipient has expired. WhatsApp requires an approved Template message to initiate contact.'
      : 'No recent incoming WhatsApp message from this recipient was found in the last 24 hours. Meta requires an approved Template message to start business-initiated conversations (or enable "Allow pre-webhook 24h window" if they replied recently).'

    await writeApiLog(supabase, {
      requestId,
      action: 'send',
      maskedRecipient,
      messageType,
      httpStatus: 400,
      metaErrorCode: 'WINDOW_24H_REQUIRED',
      metaErrorMessage: policyErr,
      status: 'failed',
    })
    return json({ ok: false, error: policyErr, code: 'WINDOW_24H_REQUIRED' }, 400)
  }

  const metaPayload: Record<string, any> = {
    messaging_product: 'whatsapp',
    recipient_type: 'individual',
    to: recipientDigits,
  }
  let storedContent = ''
  let templateName: string | null = null
  let templateLanguage: string | null = null
  let mediaId: string | null = null
  let mediaMimeType: string | null = null
  let mediaFilename: string | null = null

  if (messageType === 'text') {
    const textBody = String(body.text || body.message || '').trim()
    if (!textBody) {
      return json({ ok: false, error: 'Message text cannot be empty.' }, 400)
    }
    metaPayload.type = 'text'
    metaPayload.text = { preview_url: Boolean(body.previewUrl), body: textBody }
    storedContent = textBody
  } else if (messageType === 'template') {
    const tplInput = (body.template || {}) as TemplateInput
    const cleanName = String(tplInput.name || body.templateName || '').trim()
    if (!cleanName) {
      return json({ ok: false, error: 'Approved WhatsApp template name is required.' }, 400)
    }
    const cleanLang = String(tplInput.language || body.templateLanguage || 'en_US').trim() || 'en_US'
    const approvedResult = await findApprovedTemplate(cfg, cleanName, cleanLang)
    if (!approvedResult.ok) {
      return json({ ok: false, error: approvedResult.error, code: 'TEMPLATE_NOT_APPROVED' }, approvedResult.httpStatus)
    }
    const cleanBodyParams = (Array.isArray(tplInput.bodyParams) ? tplInput.bodyParams : [])
      .map((value) => String(value ?? '').trim())
    const validationError = validateTemplateParameters({ ...tplInput, bodyParams: cleanBodyParams }, approvedResult.template)
    if (validationError) return json({ ok: false, error: validationError, code: 'TEMPLATE_PARAMETER_MISMATCH' }, 400)

    const approvedHeader = getTemplateComponent(approvedResult.template.components || [], 'HEADER')
    if (String(approvedHeader?.format || '').toUpperCase() === 'IMAGE') {
      mediaId = String(tplInput.headerParam?.mediaId || '')
      mediaMimeType = String(body.headerMediaMimeType || '') || null
      mediaFilename = String(body.headerMediaFilename || '') || null
    }
    metaPayload.type = 'template'
    metaPayload.template = buildMetaTemplatePayload({ ...tplInput, name: cleanName, language: cleanLang }, approvedResult.template)
    templateName = cleanName
    templateLanguage = cleanLang
    const paramsPreview = Array.isArray(tplInput.bodyParams) && tplInput.bodyParams.length > 0
      ? ` (${tplInput.bodyParams.filter(Boolean).join(', ')})`
      : ''
    storedContent = String(body.message || body.previewText || '').trim() || `[Template: ${cleanName}]${paramsPreview}`
  } else {
    const media = (body.media || {}) as MediaInput
    const mediaUrl = String(media.url || '').trim()
    const caption = String(media.caption || body.message || '').trim()
    mediaFilename = media.filename ? String(media.filename).trim() : null
    mediaMimeType = media.mimeType ? String(media.mimeType).trim() : null

    if (media.base64 && media.mimeType) {
      const uploadRes = await uploadMediaToMeta(cfg, media)
      if (!uploadRes.ok) {
        const diagnostics = getMetaErrorDiagnostics(
          uploadRes.error.httpStatus,
          uploadRes.error.rawPayload,
          uploadRes.error.endpoint || `https://graph.facebook.com/${cfg.graphApiVersion}/${encodeURIComponent(cfg.phoneNumberId)}/media`,
          'media_upload',
          { code: uploadRes.error.code, message: uploadRes.error.message }
        )
        await writeApiLog(supabase, {
          requestId,
          action: 'send',
          maskedRecipient,
          messageType,
          httpStatus: uploadRes.error.httpStatus,
          metaErrorCode: diagnostics.metaErrorCode,
          metaErrorMessage: diagnostics.metaErrorMessage,
          metaErrorSubcode: diagnostics.metaErrorSubcode,
          metaErrorDetails: diagnostics.errorDataDetails,
          fbtraceId: diagnostics.fbtraceId,
          endpoint: diagnostics.endpoint,
          failureStage: diagnostics.failureStage,
          errorPayload: uploadRes.error.rawPayload || null,
          status: 'failed',
        })
        return json({ ok: false, error: uploadRes.error.message, code: uploadRes.error.code, diagnostics }, uploadRes.error.httpStatus)
      }
      mediaId = uploadRes.mediaId
    } else if (!mediaUrl) {
      return json({ ok: false, error: `Provide a public HTTPS URL or file upload for ${messageType} messages.` }, 400)
    }

    const mediaObj: Record<string, string> = mediaId ? { id: mediaId } : { link: mediaUrl }
    if (caption) {
      mediaObj.caption = caption.length > 1024 ? `${caption.slice(0, 1021)}...` : caption
    }
    if (messageType === 'document' && mediaFilename) mediaObj.filename = mediaFilename

    metaPayload.type = messageType
    metaPayload[messageType] = mediaObj
    storedContent = caption || (mediaFilename ? `[${messageType}: ${mediaFilename}]` : `[${messageType}]`)
  }

  const nowIso = new Date().toISOString()
  const { data: queuedRow, error: queueErr } = await supabase
    .from('whatsapp_messages')
    .insert({
      conversation_id: convo.id,
      client_id: resolvedClientId,
      wa_message_id: null,
      waba_id: cfg.businessAccountId || null,
      phone_number_id: cfg.phoneNumberId,
      customer_phone: recipientDigits,
      sender_phone: cfg.phoneNumberId,
      recipient_phone: recipientDigits,
      direction: 'outgoing',
      message_type: messageType,
      content: storedContent,
      template_name: templateName,
      template_language: templateLanguage,
      media_id: mediaId,
      media_mime_type: mediaMimeType,
      media_filename: mediaFilename,
      delivery_status: 'queued',
      message_timestamp: nowIso,
      idempotency_key: idempotencyKey,
      raw_payload: { requestId, type: messageType, templateName },
    })
    .select('id')
    .single()

  if (queueErr || !queuedRow) {
    return json({ ok: false, error: `Failed to record outgoing message: ${queueErr?.message || 'database error'}` }, 500)
  }

  let metaRes: Response
  let metaData: any = {}
  try {
    metaRes = await fetchWithTimeout(
      `https://graph.facebook.com/${cfg.graphApiVersion}/${encodeURIComponent(cfg.phoneNumberId)}/messages`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${cfg.accessToken}`,
        },
        body: JSON.stringify(metaPayload),
      },
      15000
    )
    metaData = await metaRes.json().catch(() => ({}))
  } catch (err) {
    const isTimeout = err instanceof DOMException && err.name === 'AbortError'
    const errCode = isTimeout ? 'NETWORK_TIMEOUT' : 'NETWORK_ERROR'
    const errMsg = isTimeout
      ? 'Timed out waiting for Meta WhatsApp Cloud API.'
      : `Failed to reach Meta Cloud API: ${err instanceof Error ? err.message : 'Network error'}`
    const diagnostics = getMetaErrorDiagnostics(
      isTimeout ? 504 : 502,
      {},
      `https://graph.facebook.com/${cfg.graphApiVersion}/${encodeURIComponent(cfg.phoneNumberId)}/messages`,
      messageType === 'template' ? 'template_send' : 'message_send',
      { code: errCode, message: errMsg }
    )

    await supabase
      .from('whatsapp_messages')
      .update({
        delivery_status: 'failed',
        error_code: errCode,
        error_message: errMsg,
        failed_at: new Date().toISOString(),
        status_updated_at: new Date().toISOString(),
        raw_payload: { requestId, diagnostics },
      })
      .eq('id', queuedRow.id)

    await writeApiLog(supabase, {
      requestId,
      action: 'send',
      maskedRecipient,
      messageType,
      templateName: templateName || undefined,
      httpStatus: isTimeout ? 504 : 502,
      metaErrorCode: errCode,
      metaErrorMessage: errMsg,
      endpoint: diagnostics.endpoint,
      failureStage: diagnostics.failureStage,
      status: 'failed',
    })
    return json({ ok: false, error: errMsg, code: errCode, diagnostics, recordId: queuedRow.id }, isTimeout ? 504 : 502)
  }

  if (!metaRes.ok || !metaData?.messages?.[0]?.id) {
    const classified = classifyMetaApiError(metaRes.status, metaData)
    const diagnostics = getMetaErrorDiagnostics(
      metaRes.status,
      metaData,
      `https://graph.facebook.com/${cfg.graphApiVersion}/${encodeURIComponent(cfg.phoneNumberId)}/messages`,
      messageType === 'template' ? 'template_send' : 'message_send'
    )
    const failedAt = new Date().toISOString()

    await Promise.all([
      supabase
        .from('whatsapp_messages')
        .update({
          delivery_status: 'failed',
          error_code: classified.code,
          error_message: classified.message,
          failed_at: failedAt,
          status_updated_at: failedAt,
          raw_payload: { requestId, diagnostics, metaResponse: metaData },
        })
        .eq('id', queuedRow.id),
      supabase.from('communication_logs').insert({
        channel: 'whatsapp',
        recipient: recipientDigits,
        message: storedContent,
        status: 'failed',
        provider: 'meta',
        timestamp: failedAt,
      }),
      writeApiLog(supabase, {
        requestId,
        action: 'send',
        maskedRecipient,
        messageType,
        templateName: templateName || undefined,
        httpStatus: classified.httpStatus,
        metaErrorCode: diagnostics.metaErrorCode,
        metaErrorMessage: diagnostics.metaErrorMessage,
        metaErrorSubcode: diagnostics.metaErrorSubcode,
        metaErrorDetails: diagnostics.errorDataDetails,
        fbtraceId: diagnostics.fbtraceId,
        endpoint: diagnostics.endpoint,
        failureStage: diagnostics.failureStage,
        errorPayload: metaData?.error || metaData,
        status: 'failed',
      }),
    ])

    return json(
      { ok: false, error: classified.message, code: classified.code, diagnostics, recordId: queuedRow.id, conversationId: convo.id },
      classified.httpStatus
    )
  }

  const waMessageId = String(metaData.messages[0].id)
  const sentAt = new Date().toISOString()
  const preview = storedContent.length > 240 ? `${storedContent.slice(0, 237)}...` : storedContent

  await Promise.all([
    supabase
      .from('whatsapp_messages')
      .update({
        wa_message_id: waMessageId,
        delivery_status: 'sent',
        sent_at: sentAt,
        status_updated_at: sentAt,
        raw_payload: { requestId, metaResponse: metaData },
      })
      .eq('id', queuedRow.id),
    supabase
      .from('whatsapp_conversations')
      .update({
        last_message_id: waMessageId,
        last_message_preview: preview,
        last_message_type: messageType,
        last_message_direction: 'outgoing',
        last_message_at: sentAt,
        client_id: resolvedClientId,
      })
      .eq('id', convo.id),
    supabase.from('communication_logs').insert({
      channel: 'whatsapp',
      recipient: recipientDigits,
      message: storedContent,
      status: 'sent',
      provider: 'meta',
      timestamp: sentAt,
    }),
    writeApiLog(supabase, {
      requestId,
      action: 'send',
      maskedRecipient,
      messageType,
      templateName: templateName || undefined,
      httpStatus: metaRes.status,
      waMessageId,
      status: 'success',
    }),
  ])

  return json({
    ok: true,
    message: 'Accepted by Meta WhatsApp Cloud API (awaiting delivery webhook).',
    messageId: waMessageId,
    recordId: queuedRow.id,
    conversationId: convo.id,
    recipient: recipientDigits,
    status: 'sent',
    sentAt,
  })
})
