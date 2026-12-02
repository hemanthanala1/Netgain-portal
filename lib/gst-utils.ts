/**
 * Shared GST rate resolution helpers.
 *
 * Explicitly blank (`""`), `"0"`, or `0` values mean 0% GST and must NEVER fall back to 18%.
 * Only `undefined` / `null` fall back when a default is desired.
 */

export function resolveGstRate(rawValue: unknown, defaultIfUnset = 18): number {
  if (rawValue === undefined || rawValue === null) {
    return defaultIfUnset
  }
  if (typeof rawValue === 'string' && rawValue.trim() === '') {
    return 0
  }
  const parsed = Number(rawValue)
  if (!Number.isFinite(parsed)) {
    return defaultIfUnset
  }
  return Math.max(0, parsed)
}

export function resolveConfiguredGstRate(docs: any, defaultIfUnset = 18): number {
  if (!docs || typeof docs !== 'object') {
    return defaultIfUnset
  }
  return resolveGstRate(docs.gstRate, defaultIfUnset)
}
