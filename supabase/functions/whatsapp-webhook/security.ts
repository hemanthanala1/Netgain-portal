const textEncoder = new TextEncoder()

/**
 * Constant-time byte array comparison to prevent timing side-channel attacks.
 */
export function constantTimeEqualBytes(a: Uint8Array, b: Uint8Array): boolean {
  let diff = a.length ^ b.length
  const maxLen = Math.max(a.length, b.length)
  for (let i = 0; i < maxLen; i++) {
    diff |= (a[i] ?? 0) ^ (b[i] ?? 0)
  }
  return diff === 0
}

/**
 * Constant-time UTF-8 string comparison for verify tokens.
 */
export function constantTimeEqualStrings(a: string, b: string): boolean {
  return constantTimeEqualBytes(textEncoder.encode(a), textEncoder.encode(b))
}

function hexToBytes(hex: string): Uint8Array | null {
  if (hex.length % 2 !== 0 || !/^[0-9a-f]+$/i.test(hex)) {
    return null
  }
  const bytes = new Uint8Array(hex.length / 2)
  for (let i = 0; i < hex.length; i += 2) {
    bytes[i / 2] = parseInt(hex.slice(i, i + 2), 16)
  }
  return bytes
}

export interface SignatureVerificationResult {
  valid: boolean
  reason?: string
}

/**
 * Validates Meta's `X-Hub-Signature-256` header (`sha256=<hex>`) against
 * the raw request body bytes using HMAC-SHA-256 and META_APP_SECRET.
 */
export async function verifyMetaWebhookSignature(
  rawBodyBytes: Uint8Array,
  signatureHeader: string | null,
  appSecret: string
): Promise<SignatureVerificationResult> {
  if (!appSecret) {
    return { valid: false, reason: 'META_APP_SECRET is not configured' }
  }
  if (!signatureHeader) {
    return { valid: false, reason: 'Missing X-Hub-Signature-256 header' }
  }

  const trimmed = signatureHeader.trim()
  if (!trimmed.toLowerCase().startsWith('sha256=')) {
    return { valid: false, reason: 'Malformed X-Hub-Signature-256 scheme' }
  }

  const providedHex = trimmed.slice(7).trim()
  const providedBytes = hexToBytes(providedHex)
  if (!providedBytes || providedBytes.length !== 32) {
    return { valid: false, reason: 'Malformed SHA-256 signature digest' }
  }

  const key = await crypto.subtle.importKey(
    'raw',
    textEncoder.encode(appSecret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  )

  const rawCopy = new Uint8Array(rawBodyBytes.byteLength)
  rawCopy.set(rawBodyBytes)
  const expectedBuffer = await crypto.subtle.sign('HMAC', key, rawCopy)
  const expectedBytes = new Uint8Array(expectedBuffer)

  if (!constantTimeEqualBytes(providedBytes, expectedBytes)) {
    return { valid: false, reason: 'Signature mismatch' }
  }

  return { valid: true }
}
