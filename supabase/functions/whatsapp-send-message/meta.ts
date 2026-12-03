import type { WhatsAppRuntimeConfig } from './config.ts'

export interface ClassifiedMetaError {
  httpStatus: number
  code: string
  message: string
  policyRestricted?: boolean
}

export interface TemplateHeaderParam {
  type: 'text' | 'image' | 'document' | 'video'
  value: string
  filename?: string
}

export interface TemplateButtonParam {
  sub_type: 'quick_reply' | 'url'
  index: number
  value: string
}

export interface TemplateInput {
  name: string
  language?: string
  category?: string
  headerParam?: TemplateHeaderParam | null
  bodyParams?: string[]
  buttonParams?: TemplateButtonParam[]
}

export interface MediaInput {
  url?: string
  base64?: string
  mimeType?: string
  filename?: string
  caption?: string
}

export function classifyMetaApiError(httpStatus: number, rawPayload: any): ClassifiedMetaError {
  const err = rawPayload?.error || {}
  const numCode = err?.code !== undefined ? Number(err.code) : 0
  const code = numCode ? String(numCode) : `HTTP_${httpStatus || 500}`
  const details = err?.error_data?.details || err?.error_user_msg || err?.message || 'Meta WhatsApp Cloud API request failed'

  if (numCode === 190 || httpStatus === 401) {
    return {
      httpStatus: httpStatus || 401,
      code,
      message: `Meta Access Token is invalid or expired (${details}). Generate a permanent System User token and update the WHATSAPP_ACCESS_TOKEN Supabase secret.`,
    }
  }
  if (numCode === 10 || numCode === 200 || httpStatus === 403) {
    return {
      httpStatus: httpStatus || 403,
      code,
      message: `Missing Meta WhatsApp API permissions (${details}). Ensure whatsapp_business_messaging and whatsapp_business_management permissions are granted.`,
    }
  }
  if (numCode === 100 || numCode === 33) {
    return {
      httpStatus: httpStatus || 400,
      code,
      message: `Invalid WhatsApp Phone Number ID or request parameter (${details}). Verify WHATSAPP_PHONE_NUMBER_ID in Supabase secrets.`,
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
      message: `Recipient number is not in your Meta Developer test allowed recipient list (${details}). Add it in Meta Developer Console -> WhatsApp -> API Setup or use a live sender.`,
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
      message: `WhatsApp Business account payment/eligibility issue (Meta #131042): ${details}.`,
    }
  }
  if (numCode === 130429 || numCode === 80007 || httpStatus === 429) {
    return {
      httpStatus: 429,
      code,
      message: `Meta WhatsApp API rate limit reached (${details}). Please wait briefly before retrying.`,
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

export async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs = 15000
): Promise<Response> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    return await fetch(url, { ...init, signal: controller.signal })
  } finally {
    clearTimeout(timer)
  }
}

export function buildMetaTemplatePayload(template: TemplateInput) {
  const name = String(template.name || '').trim()
  const languageCode = String(template.language || 'en_US').trim() || 'en_US'
  const components: any[] = []

  if (template.headerParam && String(template.headerParam.value || '').trim()) {
    const hp = template.headerParam
    if (hp.type === 'text') {
      components.push({
        type: 'header',
        parameters: [{ type: 'text', text: String(hp.value).trim() }],
      })
    } else if (hp.type === 'image' || hp.type === 'video' || hp.type === 'document') {
      const mediaObj: Record<string, string> = { link: String(hp.value).trim() }
      if (hp.type === 'document' && hp.filename) {
        mediaObj.filename = hp.filename
      }
      components.push({
        type: 'header',
        parameters: [{ type: hp.type, [hp.type]: mediaObj }],
      })
    }
  }

  const cleanBodyParams = (template.bodyParams || [])
    .map((v) => String(v ?? '').trim())
    .filter((v) => v.length > 0)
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
          btn.sub_type === 'url'
            ? { type: 'text', text: val }
            : { type: 'payload', payload: val },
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

export async function uploadMediaToMeta(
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

  const strippedBase64 = media.base64.includes(',') ? media.base64.split(',')[1] : media.base64
  const binaryStr = atob(strippedBase64)
  const bytes = new Uint8Array(binaryStr.length)
  for (let i = 0; i < binaryStr.length; i++) {
    bytes[i] = binaryStr.charCodeAt(i)
  }

  const formData = new FormData()
  formData.append('messaging_product', 'whatsapp')
  formData.append('type', media.mimeType)
  formData.append(
    'file',
    new Blob([bytes], { type: media.mimeType }),
    media.filename || 'attachment'
  )

  try {
    const res = await fetchWithTimeout(
      `https://graph.facebook.com/${cfg.graphApiVersion}/${encodeURIComponent(cfg.phoneNumberId)}/media`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${cfg.accessToken}`,
        },
        body: formData,
      },
      25000
    )
    const data = await res.json().catch(() => ({}))
    if (!res.ok || !data?.id) {
      return { ok: false, error: classifyMetaApiError(res.status, data) }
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
      },
    }
  }
}

export async function fetchPhoneProfileFromMeta(cfg: WhatsAppRuntimeConfig) {
  const res = await fetchWithTimeout(
    `https://graph.facebook.com/${cfg.graphApiVersion}/${encodeURIComponent(cfg.phoneNumberId)}?fields=display_phone_number,verified_name,quality_rating,code_verification_status,name_status`,
    {
      method: 'GET',
      headers: { Authorization: `Bearer ${cfg.accessToken}` },
    }
  )
  const data = await res.json().catch(() => ({}))
  return { ok: res.ok, httpStatus: res.status, data }
}

export async function fetchWabaWebhookStatusFromMeta(cfg: WhatsAppRuntimeConfig) {
  if (!cfg.businessAccountId) return null
  try {
    const res = await fetchWithTimeout(
      `https://graph.facebook.com/${cfg.graphApiVersion}/${encodeURIComponent(cfg.businessAccountId)}/subscribed_apps`,
      {
        method: 'GET',
        headers: { Authorization: `Bearer ${cfg.accessToken}` },
      }
    )
    const data = await res.json().catch(() => ({}))
    if (!res.ok) return { ok: false, subscribed: false, error: classifyMetaApiError(res.status, data).message }
    const apps = Array.isArray(data?.data) ? data.data : []
    return { ok: true, subscribed: apps.length > 0, appsCount: apps.length }
  } catch {
    return null
  }
}

export async function fetchTemplatesFromMeta(cfg: WhatsAppRuntimeConfig) {
  if (!cfg.businessAccountId) {
    return { ok: false, httpStatus: 400, error: 'WHATSAPP_BUSINESS_ACCOUNT_ID is not configured in Supabase secrets.', templates: [] }
  }
  const res = await fetchWithTimeout(
    `https://graph.facebook.com/${cfg.graphApiVersion}/${encodeURIComponent(cfg.businessAccountId)}/message_templates?fields=name,status,category,language,components&limit=100`,
    {
      method: 'GET',
      headers: { Authorization: `Bearer ${cfg.accessToken}` },
    }
  )
  const data = await res.json().catch(() => ({}))
  if (!res.ok) {
    const classified = classifyMetaApiError(res.status, data)
    return { ok: false, httpStatus: classified.httpStatus, error: classified.message, templates: [] }
  }
  return {
    ok: true,
    httpStatus: 200,
    templates: Array.isArray(data?.data) ? data.data : [],
  }
}
