import fs from 'fs'
import path from 'path'
import type { SupabaseClient } from '@supabase/supabase-js'

export const SETTINGS_PATH = path.join(process.cwd(), '.nbos-settings.json')

export const SENSITIVE_FIELDS = {
  comm: [
    'smtpPass',
    'waToken',
    'resendApiKey',
    'sendgridApiKey',
    'twilioAuthToken',
    'msg91Authkey',
    'textlocalApiKey',
    'twilioWaToken',
    'googleAccessToken',
    'googleRefreshToken',
    'supabaseAnonKey',
    'supabaseServiceKey'
  ],
  ai: ['claudeKey', 'openaiKey', 'geminiKey', 'openrouterKey'],
  payment: ['razorpaySecretKey', 'razorpayWebhookSecret']
} as const

export type SensitiveSection = keyof typeof SENSITIVE_FIELDS

export function isMaskedValue(val: unknown): boolean {
  if (typeof val !== 'string' || !val) return false
  return /^[•*]+$/.test(val.trim())
}

export function maskSensitiveData(comm: any, ai: any, payment: any) {
  const safeComm = { ...(comm || {}) }
  SENSITIVE_FIELDS.comm.forEach((field) => {
    if (safeComm[field]) safeComm[field] = '••••••••'
  })

  const safeAi = { ...(ai || {}) }
  SENSITIVE_FIELDS.ai.forEach((field) => {
    if (safeAi[field]) safeAi[field] = '••••••••'
  })

  const safePayment = { ...(payment || {}) }
  SENSITIVE_FIELDS.payment.forEach((field) => {
    if (safePayment[field]) safePayment[field] = '••••••••'
  })

  return { comm: safeComm, ai: safeAi, payment: safePayment }
}

export function normalizeCommObject(comm: Record<string, any> | undefined): Record<string, any> {
  const out = { ...(comm || {}) }
  if (typeof out.waPhoneId === 'string') out.waPhoneId = out.waPhoneId.trim()
  if (typeof out.twilioWaSid === 'string') out.twilioWaSid = out.twilioWaSid.trim()
  if (typeof out.twilioWaPhoneNumber === 'string') out.twilioWaPhoneNumber = out.twilioWaPhoneNumber.trim()
  if (typeof out.fromEmail === 'string') out.fromEmail = out.fromEmail.trim()
  return out
}

export function normalizePaymentObject(payment: Record<string, any> | undefined): Record<string, any> {
  const out = { ...(payment || {}) }
  out.razorpayEnabled = Boolean(out.razorpayEnabled)
  if (typeof out.razorpayMode === 'string') out.razorpayMode = out.razorpayMode.trim() || 'test'
  if (typeof out.razorpayKeyId === 'string') out.razorpayKeyId = out.razorpayKeyId.trim()
  if (typeof out.currency === 'string') out.currency = out.currency.trim().toUpperCase() || 'INR'
  return out
}

export function readLocalSettingsJson(): Record<string, any> | null {
  if (process.env.NODE_ENV === 'production') return null
  try {
    if (fs.existsSync(SETTINGS_PATH)) {
      return JSON.parse(fs.readFileSync(SETTINGS_PATH, 'utf-8'))
    }
  } catch {
    // Ignore malformed local mirror
  }
  return null
}

/**
 * Loads the most recently updated company_settings row (optionally preferring a specific user_id),
 * falling back to `.nbos-settings.json` when no row is found.
 */
export async function loadLatestCompanySettings(
  supabase: SupabaseClient | null,
  userId?: string
): Promise<{ data: Record<string, any> | null; error: any }> {
  if (supabase) {
    if (userId) {
      const userRes = await supabase
        .from('company_settings')
        .select('*')
        .eq('user_id', userId)
        .maybeSingle()

      if (userRes.error && userRes.error.code !== 'PGRST116') {
        return { data: null, error: userRes.error }
      }
      if (userRes.data) {
        return { data: userRes.data, error: null }
      }
    }

    const latestRes = await supabase
      .from('company_settings')
      .select('*')
      .order('updated_at', { ascending: false })
      .limit(1)
      .maybeSingle()

    if (latestRes.error && latestRes.error.code !== 'PGRST116') {
      return { data: null, error: latestRes.error }
    }
    if (latestRes.data) {
      return { data: latestRes.data, error: null }
    }
  }

  return { data: readLocalSettingsJson(), error: null }
}
