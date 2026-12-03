export interface WhatsAppRuntimeConfig {
  accessToken: string
  phoneNumberId: string
  businessAccountId: string
  metaAppId: string
  metaAppSecret: string
  verifyToken: string
  graphApiVersion: string
}

export function normalizeGraphApiVersion(rawVersion: string | undefined): string {
  const cleaned = String(rawVersion || '').trim()
  if (/^v\d+\.\d+$/.test(cleaned)) {
    return cleaned
  }
  if (/^\d+\.\d+$/.test(cleaned)) {
    return `v${cleaned}`
  }
  return 'v21.0'
}

export function cleanAccessToken(raw: string | undefined): string {
  return String(raw || '').replace(/^Bearer\s+/i, '').trim()
}

function readEnv(key: string): string | undefined {
  const denoGlobal = (globalThis as { Deno?: { env?: { get(name: string): string | undefined } } }).Deno
  return denoGlobal?.env?.get(key)
}

export function loadWhatsAppConfigFromEnv(): WhatsAppRuntimeConfig {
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

export function maskIdentifier(val: string, visibleEnd = 4): string {
  if (!val) return ''
  if (val.length <= visibleEnd) return '*'.repeat(val.length)
  return `${'*'.repeat(Math.max(4, val.length - visibleEnd))}${val.slice(-visibleEnd)}`
}

export function maskPhoneNumber(digits: string): string {
  if (!digits) return ''
  if (digits.length <= 6) return '*'.repeat(digits.length)
  return `${digits.slice(0, 2)}${'*'.repeat(digits.length - 6)}${digits.slice(-4)}`
}

export function buildPublicConfigStatus(cfg: WhatsAppRuntimeConfig) {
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
