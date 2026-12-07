import { createHmac, timingSafeEqual } from 'crypto'

export function validCalSignature(rawBody: string, signature: string | null, secret: string | undefined): boolean {
  const digest = signature?.replace(/^sha256=/, '') || ''
  if (!secret || !/^[a-fA-F0-9]{64}$/.test(digest)) return false
  const expected = createHmac('sha256', secret).update(rawBody).digest()
  return timingSafeEqual(expected, Buffer.from(digest, 'hex'))
}
export function validCronAuthorization(header: string | null, secret: string | undefined): boolean {
  if (!secret || !header) return false
  const expected = Buffer.from(`Bearer ${secret}`)
  const actual = Buffer.from(header)
  return actual.length === expected.length && timingSafeEqual(actual, expected)
}
