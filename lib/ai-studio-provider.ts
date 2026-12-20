export const studioProviders = ['claude', 'openai', 'gemini'] as const
export type StudioProvider = typeof studioProviders[number]
export const studioKeyFields = { claude: 'claudeKey', openai: 'openaiKey', gemini: 'geminiKey' } as const
export const isStudioProvider = (value: unknown): value is StudioProvider =>
  typeof value === 'string' && studioProviders.some(provider => provider === value)

export function studioDraftModel(provider: StudioProvider) {
  switch (provider) {
    case 'claude': return process.env.CLAUDE_DRAFT_MODEL || 'claude-haiku-4-5'
    case 'openai': return process.env.OPENAI_DRAFT_MODEL || 'gpt-4.1-mini'
    case 'gemini': return process.env.GEMINI_DRAFT_MODEL || 'gemini-3.5-flash'
  }
}

export async function checkStudioModel(provider: StudioProvider, key: string, transport: typeof fetch = fetch) {
  const model = studioDraftModel(provider)
  if (!/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,159}$/.test(model) || !key || /[^\x21-\x7e]/.test(key)) return 'invalid_config' as const
  const base = {
    claude: 'https://api.anthropic.com/v1/models/',
    openai: 'https://api.openai.com/v1/models/',
    gemini: 'https://generativelanguage.googleapis.com/v1beta/models/',
  }[provider]
  const headers: HeadersInit = provider === 'claude' ? { 'x-api-key':key, 'anthropic-version':'2023-06-01' }
    : provider === 'openai' ? { Authorization:'Bearer ' + key } : { 'x-goog-api-key':key }
  try {
    const result = await transport(base + encodeURIComponent(model), {
      method:'GET', headers, redirect:'error', cache:'no-store', signal:AbortSignal.timeout(6000),
    })
    if (result.ok) {
      // Metadata permits checking Gemini drafting capability without sending a generation request.
      if (provider === 'gemini') {
        const info: unknown = await result.json().catch(() => null)
        if (!info || typeof info !== 'object' || !('supportedGenerationMethods' in info)
          || !Array.isArray(info.supportedGenerationMethods) || !info.supportedGenerationMethods.includes('generateContent')) return 'unavailable' as const
      } else await result.body?.cancel().catch(() => {})
      return 'available' as const
    }
    await result.body?.cancel().catch(() => {})
    if (result.status === 401 || result.status === 403) return 'unauthorized' as const
    if (result.status === 404) return 'model_missing' as const
    if (result.status === 429) return 'rate_limit' as const
    return 'unavailable' as const
  } catch { return 'unavailable' as const }
}
