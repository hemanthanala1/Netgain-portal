'use client'

import { supabase } from '@/lib/supabase'

export type WhatsAppOutboundType = 'text' | 'template' | 'image' | 'document' | 'video'

export interface WhatsAppTemplateSummary {
  name: string
  status: string
  category?: string
  language: string
  components?: any[]
}

export interface WhatsAppIntegrationStatus {
  ok: boolean
  edgeDeployed: boolean
  secrets?: {
    hasAccessToken: boolean
    hasPhoneNumberId: boolean
    hasBusinessAccountId: boolean
    hasMetaAppId: boolean
    hasMetaAppSecret: boolean
    hasVerifyToken: boolean
    phoneNumberIdMasked: string
    phoneNumberId: string
    businessAccountId: string
    metaAppId: string
    graphApiVersion: string
    isReadyToSend: boolean
    isWebhookReady: boolean
  }
  phoneProfile?: {
    displayPhoneNumber: string | null
    verifiedName: string | null
    qualityRating: string | null
    nameStatus: string | null
  } | null
  wabaWebhook?: {
    ok: boolean
    subscribed: boolean
    appsCount?: number
    error?: string
  } | null
  connectionError?: string | null
  lastSuccessfulRequest?: {
    action: string
    message_type?: string
    template_name?: string
    http_status?: number
    wa_message_id?: string
    created_at: string
  } | null
  lastApiError?: {
    action: string
    message_type?: string
    http_status?: number
    meta_error_code?: string
    meta_error_message?: string
    meta_error_subcode?: string | null
    meta_error_details?: string | null
    fbtrace_id?: string | null
    endpoint?: string | null
    failure_stage?: string | null
    created_at: string
  } | null
  lastWebhookEvent?: {
    event_type: string
    message_status?: string
    processing_status: string
    event_timestamp: string
  } | null
  deliveryOverview?: {
    queued: number
    sent: number
    delivered: number
    read: number
    failed: number
  }
  error?: string
}

export interface SendWhatsAppRequest {
  to: string
  messageType: WhatsAppOutboundType
  text?: string
  previewUrl?: boolean
  template?: {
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
  media?: {
    url?: string
    base64?: string
    mimeType?: string
    filename?: string
    caption?: string
  }
  clientId?: string
  headerMediaMimeType?: string
  headerMediaFilename?: string
  idempotencyKey?: string
  allowUnrecordedWindow?: boolean
}

export interface SendWhatsAppResponse {
  ok: boolean
  message?: string
  messageId?: string
  recordId?: string
  conversationId?: string
  recipient?: string
  status?: string
  sentAt?: string
  duplicatePrevented?: boolean
  code?: string
  error?: string
  diagnostics?: {
    httpStatus?: number
    metaErrorCode?: string
    metaErrorMessage?: string
    metaErrorSubcode?: string | null
    errorDataDetails?: string | null
    fbtraceId?: string | null
    endpoint?: string
    failureStage?: string
  }
}

export function normalizeWhatsAppNumberClient(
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
      error: 'Enter a valid WhatsApp number in international format (e.g. 919876543210 or 10-digit mobile).',
    }
  }

  return { ok: true, digits }
}

async function probeWhatsAppEdgeViaProxy(): Promise<{
  projectRef?: string
  sendFunctionDeployed: boolean
  sendProbeStatus?: number
  webhookFunctionDeployed?: boolean
  webhookProbeStatus?: number
} | null> {
  try {
    const res = await fetch('/api/whatsapp/edge-proxy', { method: 'GET', cache: 'no-store' })
    const data = await res.json().catch(() => null)
    if (!data || typeof data.sendFunctionDeployed !== 'boolean') return null
    return data
  } catch {
    return null
  }
}

async function invokeWhatsAppEdgeFunction<T = any>(payload: Record<string, any>): Promise<T> {
  const { data: { session } } = await supabase.auth.getSession()
  const headers: Record<string, string> = {}
  if (session?.access_token) {
    headers['Authorization'] = `Bearer ${session.access_token}`
  }

  const { data, error } = await supabase.functions.invoke('whatsapp-send-message', {
    body: payload,
    headers,
  })

  if (error) {
    let parsedErr: any = null
    try {
      if (typeof (error as any).context?.json === 'function') {
        parsedErr = await (error as any).context.json()
      }
    } catch { /* ignore */ }

    const statusCode = (error as any)?.context?.status
    if (parsedErr && (parsedErr.error || parsedErr.code)) {
      throw Object.assign(new Error(parsedErr.error || error.message), {
        code: parsedErr.code,
        status: statusCode,
        details: parsedErr,
      })
    }

    // Browser CORS / preflight 404 causes supabase-js to throw FunctionsFetchError
    // ("Failed to send a request to the Edge Function") with no HTTP status.
    // Relay via our server-side route to return the exact upstream error or succeed.
    const isNetworkOrPreflightError =
      !statusCode ||
      statusCode === 404 ||
      (error as any)?.name === 'FunctionsFetchError' ||
      /failed to send a request|not found|fetch/i.test(error.message || '')

    if (isNetworkOrPreflightError && typeof window !== 'undefined') {
      if (session?.access_token) {
        try {
          const proxyRes = await fetch('/api/whatsapp/edge-proxy', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${session.access_token}`,
            },
            body: JSON.stringify(payload),
          })
          const proxyData = await proxyRes.json().catch(() => null)
          if (proxyRes.ok && proxyData && proxyData.ok !== false) {
            return proxyData as T
          }
          const isNotDeployed = proxyRes.status === 404 || proxyData?.code === 'EDGE_NOT_DEPLOYED'
          const msg =
            proxyData?.error ||
            (isNotDeployed
              ? 'Supabase Edge Function "whatsapp-send-message" is not deployed yet (HTTP 404). Deploy it via CLI or Supabase Dashboard.'
              : `Edge Function returned HTTP ${proxyRes.status}`)
          throw Object.assign(new Error(msg), {
            code: isNotDeployed ? 'EDGE_NOT_DEPLOYED' : proxyData?.code,
            status: proxyRes.status,
            details: proxyData,
          })
        } catch (proxyErr: any) {
          if (proxyErr?.code || proxyErr?.status) throw proxyErr
        }
      } else {
        const probe = await probeWhatsAppEdgeViaProxy()
        if (probe && !probe.sendFunctionDeployed) {
          throw Object.assign(
            new Error(
              `Supabase Edge Function "whatsapp-send-message" is not deployed on project "${probe.projectRef || 'Supabase'}" yet (HTTP ${probe.sendProbeStatus || 404}).`
            ),
            { code: 'EDGE_NOT_DEPLOYED', status: probe.sendProbeStatus || 404, details: probe }
          )
        }
      }
    }

    if (statusCode === 404 || /not found/i.test(error.message || '')) {
      throw Object.assign(
        new Error('Supabase Edge Function "whatsapp-send-message" is not deployed yet. Deploy it via CLI or Supabase Dashboard.'),
        { code: 'EDGE_NOT_DEPLOYED', status: 404 }
      )
    }

    throw new Error(error.message || 'Failed to invoke whatsapp-send-message Edge Function')
  }

  return data as T
}

export async function fetchWhatsAppIntegrationStatus(pingMeta = true): Promise<WhatsAppIntegrationStatus> {
  try {
    const res = await invokeWhatsAppEdgeFunction<any>({ action: 'status', pingMeta })
    return { ...res, edgeDeployed: true }
  } catch (err: any) {
    let edgeDeployed = err?.code !== 'EDGE_NOT_DEPLOYED'
    let errorMessage = err?.message || 'Unable to load WhatsApp Edge Function status'

    if (edgeDeployed && typeof window !== 'undefined') {
      const probe = await probeWhatsAppEdgeViaProxy()
      if (probe && !probe.sendFunctionDeployed) {
        edgeDeployed = false
        errorMessage = `Supabase Edge Function "whatsapp-send-message" is not deployed on project "${probe.projectRef || 'Supabase'}" yet (HTTP ${probe.sendProbeStatus || 404}).`
      }
    }

    return {
      ok: false,
      edgeDeployed,
      error: errorMessage,
    }
  }
}

export async function testWhatsAppEdgeConnection() {
  return await invokeWhatsAppEdgeFunction<{
    ok: boolean
    message?: string
    phoneProfile?: any
    wabaWebhook?: any
    graphApiVersion?: string
    error?: string
    code?: string
  }>({ action: 'test_connection' })
}

export async function fetchMetaApprovedTemplates(): Promise<{
  ok: boolean
  templates: WhatsAppTemplateSummary[]
  error?: string
}> {
  return await invokeWhatsAppEdgeFunction({ action: 'list_templates' })
}

export async function sendWhatsAppViaEdge(payload: SendWhatsAppRequest): Promise<SendWhatsAppResponse> {
  return await invokeWhatsAppEdgeFunction<SendWhatsAppResponse>({
    action: 'send',
    ...payload,
  })
}

export async function uploadWhatsAppTemplateHeaderMedia(payload: {
  template: { name: string; language: string }
  to: string
  clientId?: string
  media: { base64: string; mimeType: string; filename: string }
}): Promise<{ ok: boolean; mediaId?: string; error?: string; code?: string; diagnostics?: SendWhatsAppResponse['diagnostics'] }> {
  return await invokeWhatsAppEdgeFunction({
    action: 'upload_template_header_media',
    ...payload,
  })
}

export function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result || ''))
    reader.onerror = () => reject(new Error(`Failed to read file "${file.name}"`))
    reader.readAsDataURL(file)
  })
}
