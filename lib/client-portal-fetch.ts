// Keep failed requests distinguishable from successful empty collections.
export async function fetchPortalSection(url: string, init?: RequestInit): Promise<Record<string, any>> {
  try {
    const response = await fetch(url, { ...init, cache: 'no-store' })
    if (!response.ok) return { error: 'Section unavailable' }
    const data = await response.json()
    if (!data || typeof data !== 'object' || Array.isArray(data)) return { error: 'Invalid section response' }
    return data
  } catch {
    return { error: 'Section unavailable' }
  }
}
