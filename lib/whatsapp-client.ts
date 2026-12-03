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

    if (statusCode === 404 || /not found/i.test(error.message || '')) {
      throw Object.assign(
        new Error('Supabase Edge Function "whatsapp-send-message" is not deployed yet. Deploy it with `supabase functions deploy whatsapp-send-message`.'),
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
    return {
      ok: false,
      edgeDeployed: err?.code !== 'EDGE_NOT_DEPLOYED',
      error: err?.message || 'Unable to load WhatsApp Edge Function status',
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

export function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result || ''))
    reader.onerror = () => reject(new Error(`Failed to read file "${file.name}"`))
    reader.readAsDataURL(file)
  })
}
