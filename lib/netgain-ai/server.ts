import { NextRequest, NextResponse } from 'next/server'
import { authenticateStaffRequest, supabaseAdmin, supabaseEndpoint } from '@/lib/ads/server-guard'
import { serverHasPermission } from '@/lib/server-permissions'
import { createClient } from '@supabase/supabase-js'
import { decrypt } from '@/lib/crypto-helper'
import type { GatewayConfig, GatewayProvider } from './gateway'

export const privateHeaders = { 'Cache-Control': 'private, no-store' }
export const aiError = (error: string, status: number) => NextResponse.json({ error }, { status, headers: privateHeaders })
export const aiEnabled = () => process.env.NETGAIN_AI_ENABLED === 'true'

export async function requireAiStaff(request: NextRequest) {
  const verified = await authenticateStaffRequest(request, null).catch(() => null)
  if (!verified?.user || !verified.accessToken || !supabaseAdmin) {
    return { error: aiError('Staff sign-in required.', verified?.errorResponse?.status || 401) } as const
  }
  const { user, accessToken } = verified
  if (!serverHasPermission(user.permissions, 'ai_hub', 'read')) {
    return { error: aiError('Netgain AI is not available to this role.', 403) } as const
  }
  const [membership, linkedClient] = await Promise.all([
    supabaseAdmin.from('team_members').select('status').eq('email', user.email).maybeSingle(),
    supabaseAdmin.from('client_accounts').select('id').eq('auth_user_id', user.id).limit(1),
  ])
  if (membership.error || linkedClient.error) return { error: aiError('Could not verify AI access.', 503) } as const
  if (linkedClient.data?.length || (user.role === 'Founder' ? membership.data && membership.data.status !== 'active' : membership.data?.status !== 'active')) {
    return { error: aiError('Netgain AI requires an active staff account.', 403) } as const
  }
  return { actor: user, accessToken, db: supabaseAdmin } as const
}
export type AiStaffContext = Exclude<Awaited<ReturnType<typeof requireAiStaff>>, { error: NextResponse }>

export function userScopedDb(accessToken: string) {
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  if (!key || !supabaseEndpoint) throw new Error('User-scoped portal database unavailable')
  return createClient(supabaseEndpoint, key, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: 'Bearer ' + accessToken } },
  })
}

function integer(value: unknown, fallback: number, min: number, max: number) {
  const number = Number(value)
  return Number.isSafeInteger(number) && number >= min && number <= max ? number : fallback
}

const credentials = { openrouter: 'openrouterKey', openai: 'openaiKey', gemini: 'geminiKey', claude: 'claudeKey', custom: 'customProviderKey' } as const

export async function getAiConfig(db: AiStaffContext['db']) {
  const { data, error } = await db.from('company_settings').select('ai').order('updated_at', { ascending: false }).limit(1).maybeSingle()
  if (error) throw new Error('AI settings unavailable')
  const settings: Record<string, unknown> = data?.ai || {}
  const providerName = typeof settings.assistantProvider === 'string' ? settings.assistantProvider : 'openrouter'
  if (!Object.hasOwn(credentials, providerName)) return null
  const provider = providerName as keyof typeof credentials
  const model = typeof settings.assistantModel === 'string' ? settings.assistantModel.trim() : provider === 'openrouter' ? 'openrouter/free' : ''
  if (!/^[A-Za-z0-9._:/-]{1,160}$/.test(model)) return null
  const freeOnly = settings.assistantFreeOnly !== false
  if (freeOnly && (provider !== 'openrouter' || (model !== 'openrouter/free' && !model.endsWith(':free')))) return null
  const stored = settings[credentials[provider]]
  // Use the existing encrypted AI Engine config, not browser settings or a second store.
  // Refuse legacy plaintext and a deployment without an explicit encryption key.
  if (!process.env.ENCRYPTION_KEY || typeof stored !== 'string' || !/^[a-f0-9]{32}:[a-f0-9]{32,}$/i.test(stored)) return null
  const apiKey = decrypt(stored)
  if (!apiKey || apiKey === stored) return null
  const gateway: GatewayConfig = {
    provider: provider as GatewayProvider, model, apiKey, freeOnly,
    ...(provider === 'custom' && typeof settings.assistantCustomBaseUrl === 'string' ? { baseUrl: settings.assistantCustomBaseUrl } : {}),
    maxOutputTokens: integer(settings.assistantMaxOutputTokens, 800, 128, 4096),
    timeoutMs: integer(settings.assistantTimeoutMs, 25000, 5000, 60000),
  }
  return {
    gateway,
    daily: integer(settings.assistantDailyRequests, 20, 1, 500),
    monthly: integer(settings.assistantMonthlyRequests, 300, 1, 10000),
  }
}

export async function smallJson(request: Request): Promise<Record<string, unknown> | null> {
  if (!request.body || !request.headers.get('content-type')?.toLowerCase().startsWith('application/json')) return null
  try {
    const reader = request.body.getReader(), decoder = new TextDecoder('utf-8', { fatal: true })
    let bytes = 0, data = ''
    for (;;) {
      const chunk = await reader.read()
      if (chunk.done) break
      bytes += chunk.value.byteLength
      if (bytes > 20_000) { void reader.cancel().catch(() => {}); return null }
      data += decoder.decode(chunk.value, { stream: true })
    }
    data += decoder.decode()
    const parsed = JSON.parse(data)
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : null
  } catch { return null }
}
