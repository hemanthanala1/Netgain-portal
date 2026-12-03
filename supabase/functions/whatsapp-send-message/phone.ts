export type PhoneParseResult =
  | { ok: true; digits: string }
  | { ok: false; error: string }

/**
 * Formats a phone number into Meta Cloud API international digits format
 * (e.g. `919876543210` without `+`, spaces, or hyphens).
 */
export function normalizeWhatsAppRecipient(
  rawPhone: string,
  defaultCountryCode = '91'
): PhoneParseResult {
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
