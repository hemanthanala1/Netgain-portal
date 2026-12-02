import fs from 'fs'
import path from 'path'
import type { SupabaseClient } from '@supabase/supabase-js'
import { decrypt } from './crypto-helper'

const SETTINGS_PATH = path.join(process.cwd(), '.nbos-settings.json')

const COMM_CREDENTIAL_KEYS = [
  'waToken',
  'waPhoneId',
  'twilioWaSid',
  'twilioWaToken',
  'resendApiKey',
  'sendgridApiKey',
  'smtpHost',
  'smtpUser',
  'msg91Authkey',
  'twilioAccountSid',
  'textlocalApiKey',
  'googleRefreshToken',
  'googleAccessToken',
]

function hasConfiguredCommKeys(comm: any): boolean {
  if (!comm || typeof comm !== 'object') return false
  return COMM_CREDENTIAL_KEYS.some((k) => Boolean(comm[k]))
}

function readLocalSettingsComm(): any {
  try {
    if (fs.existsSync(SETTINGS_PATH)) {
      const parsed = JSON.parse(fs.readFileSync(SETTINGS_PATH, 'utf-8'))
      return parsed?.comm || {}
    }
  } catch (err) {
    console.warn('[CommSettings] Failed to read local settings fallback:', err)
  }
  return {}
}

/**
 * Loads communication settings for the active user, falling back to the
 * latest workspace company_settings row and local `.nbos-settings.json`.
 */
export async function loadWorkspaceCommSettings(
  supabase: SupabaseClient | null,
  userId?: string
): Promise<Record<string, any>> {
  let comm: Record<string, any> = {}

  if (supabase) {
    if (userId) {
      const { data } = await supabase
        .from('company_settings')
        .select('comm')
        .eq('user_id', userId)
        .maybeSingle()
      if (data?.comm) {
        comm = data.comm
      }
    }

    if (!hasConfiguredCommKeys(comm)) {
      const { data: latest } = await supabase
        .from('company_settings')
        .select('comm')
        .order('updated_at', { ascending: false })
        .limit(1)
        .maybeSingle()
      if (latest?.comm && hasConfiguredCommKeys(latest.comm)) {
        comm = { ...latest.comm, ...comm }
      }
    }
  }

  if (!hasConfiguredCommKeys(comm)) {
    const localComm = readLocalSettingsComm()
    if (hasConfiguredCommKeys(localComm)) {
      comm = { ...localComm, ...comm }
    }
  }

  return comm
}

export function cleanMetaAccessToken(rawToken: string): string {
  return String(rawToken || '').replace(/^Bearer\s+/i, '').trim()
}

export function formatPhoneForWhatsApp(
  rawPhone: string,
  provider: 'meta' | 'twilio',
  defaultCountryCode = '91'
): { ok: true; formatted: string } | { ok: false; error: string } {
  const trimmed = String(rawPhone || '').trim()
  if (!trimmed) {
    return { ok: false, error: 'Recipient phone number is required for WhatsApp.' }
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

  if (digits.length < 10 || digits.length > 15) {
    return {
      ok: false,
      error: `Invalid WhatsApp phone number "${rawPhone}". Use international format (e.g. +91 9876543210) or a 10-digit mobile number.`,
    }
  }

  return {
    ok: true,
    formatted: provider === 'twilio' ? `+${digits}` : digits,
  }
}

export interface WhatsAppDispatchResult {
  ok: boolean
  status: 'sent' | 'failed'
  provider: 'meta' | 'twilio'
  messageId?: string
  mock?: boolean
  error?: string
}

function buildMetaErrorMessage(errPayload: any): string {
  const errObj = errPayload?.error || {}
  const code = errObj.code
  const baseMsg = errObj.error_user_msg || errObj.message || 'Meta WhatsApp Cloud API request failed'

  if (code === 131047) {
    return `Meta Error #131047: Outside the 24-hour customer service window. Free-form text only delivers after the client replies within 24 hours; enable "Send as Meta Template" (e.g. hello_world or an approved utility template) to start a new conversation.`
  }
  if (code === 131030) {
    return `Meta Error #131030: Recipient phone number is not in your Meta WhatsApp test allowed list. Add this number in Meta Developer Console -> WhatsApp -> API Setup, or switch to a live production phone number.`
  }
  if (code === 190) {
    return `Meta Error #190: Access Token is expired or invalid (${baseMsg}). Generate a permanent System User token in Meta Business Manager and re-save it in Settings > Communications.`
  }
  if (code === 131026) {
    return `Meta Error #131026: Recipient phone number could not be reached on WhatsApp (${baseMsg}).`
  }
  return code ? `Meta Error #${code}: ${baseMsg}` : baseMsg
}

export async function dispatchWhatsAppMessage(
  comm: Record<string, any>,
  recipient: string,
  message: string,
  options?: { templateName?: string; templateLanguage?: string }
): Promise<WhatsAppDispatchResult> {
  const provider = String(comm?.waProvider || 'meta').toLowerCase() === 'twilio' ? 'twilio' : 'meta'

  if (provider === 'meta') {
    const waToken = cleanMetaAccessToken(decrypt(comm?.waToken || ''))
    const waPhoneId = String(comm?.waPhoneId || '').trim()

    if (waToken.startsWith('mock_')) {
      console.log('[MOCK WHATSAPP - META] To:', recipient, 'Message:', message)
      return { ok: true, status: 'sent', provider: 'meta', mock: true }
    }

    if (!waToken || !waPhoneId) {
      return {
        ok: false,
        status: 'failed',
        provider: 'meta',
        error: 'Meta WhatsApp Access Token or Phone Number ID is missing or could not be decrypted. Please verify and Save them in Settings > Communications.',
      }
    }

    const formatted = formatPhoneForWhatsApp(recipient, 'meta')
    if (!formatted.ok) {
      return { ok: false, status: 'failed', provider: 'meta', error: formatted.error }
    }

    const templateName = String(options?.templateName || '').trim()
    const payloadBody = templateName
      ? {
          messaging_product: 'whatsapp',
          recipient_type: 'individual',
          to: formatted.formatted,
          type: 'template',
          template: {
            name: templateName,
            language: { code: String(options?.templateLanguage || 'en_US').trim() || 'en_US' },
          },
        }
      : {
          messaging_product: 'whatsapp',
          recipient_type: 'individual',
          to: formatted.formatted,
          type: 'text',
          text: { preview_url: false, body: message },
        }

    const res = await fetch(`https://graph.facebook.com/v21.0/${encodeURIComponent(waPhoneId)}/messages`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${waToken}`,
      },
      body: JSON.stringify(payloadBody),
    })

    const data = await res.json().catch(() => ({}))
    if (!res.ok) {
      return {
        ok: false,
        status: 'failed',
        provider: 'meta',
        error: buildMetaErrorMessage(data),
      }
    }

    return {
      ok: true,
      status: 'sent',
      provider: 'meta',
      messageId: data?.messages?.[0]?.id,
    }
  }

  // Twilio WhatsApp
  const sid = String(comm?.twilioWaSid || '').trim()
  const tokenVal = decrypt(comm?.twilioWaToken || '').trim()

  if (tokenVal.startsWith('mock_')) {
    console.log('[MOCK WHATSAPP - TWILIO] To:', recipient, 'Message:', message)
    return { ok: true, status: 'sent', provider: 'twilio', mock: true }
  }

  if (!sid || !tokenVal) {
    return {
      ok: false,
      status: 'failed',
      provider: 'twilio',
      error: 'Twilio WhatsApp Account SID or Auth Token is missing. Please verify and Save them in Settings > Communications.',
    }
  }

  const formattedTo = formatPhoneForWhatsApp(recipient, 'twilio')
  if (!formattedTo.ok) {
    return { ok: false, status: 'failed', provider: 'twilio', error: formattedTo.error }
  }

  const rawFrom = String(comm?.twilioWaPhoneNumber || '+14155238886').trim()
  const formattedFrom = formatPhoneForWhatsApp(rawFrom, 'twilio')
  if (!formattedFrom.ok) {
    return { ok: false, status: 'failed', provider: 'twilio', error: formattedFrom.error }
  }

  const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(sid)}/Messages.json`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      Authorization: 'Basic ' + Buffer.from(`${sid}:${tokenVal}`).toString('base64'),
    },
    body: new URLSearchParams({
      To: `whatsapp:${formattedTo.formatted}`,
      From: `whatsapp:${formattedFrom.formatted}`,
      Body: message,
    }),
  })

  const data = await res.json().catch(() => ({}))
  if (!res.ok) {
    return {
      ok: false,
      status: 'failed',
      provider: 'twilio',
      error: data?.message || 'Twilio WhatsApp delivery failed',
    }
  }

  return {
    ok: true,
    status: 'sent',
    provider: 'twilio',
    messageId: data?.sid,
  }
}
