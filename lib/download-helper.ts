import { supabase, isSupabaseConfigured } from '@/lib/supabase'

/**
 * Resolves the best available Authorization header for either Admin (Supabase JWT)
 * or Client Portal (signed client session token or fallback client:<id>).
 */
export async function resolvePortalAuth(): Promise<{
  token: string
  isClient: boolean
  headers: Record<string, string>
}> {
  if (isSupabaseConfigured()) {
    try {
      const {
        data: { session }
      } = await supabase.auth.getSession()
      if (session?.access_token) {
        return {
          token: session.access_token,
          isClient: false,
          headers: { Authorization: `Bearer ${session.access_token}` }
        }
      }
    } catch {
      // Ignore and try client session
    }
  }

  if (typeof window !== 'undefined') {
    try {
      const raw = localStorage.getItem('netgain_client_session')
      if (raw) {
        const parsed = JSON.parse(raw)
        const token = parsed?.token || (parsed?.id ? `client:${parsed.id}` : '')
        if (token) {
          return {
            token,
            isClient: true,
            headers: { Authorization: `Bearer ${token}` }
          }
        }
      }
    } catch {
      // Ignore storage parse error
    }
  }

  return { token: '', isClient: false, headers: {} }
}

/**
 * Extracts a Google Drive file ID from a webViewLink / webContentLink URL if it points to a file.
 */
export function extractGoogleDriveFileId(url?: string | null): string | null {
  if (!url) return null
  if (!url.includes('drive.google.com') && !url.includes('docs.google.com')) return null
  if (url.includes('/folders/')) return null

  const fileMatch = url.match(/\/file\/d\/([a-zA-Z0-9_-]+)/)
  if (fileMatch) return fileMatch[1]

  const docMatch = url.match(/\/d\/([a-zA-Z0-9_-]+)/)
  if (docMatch) return docMatch[1]

  const idMatch = url.match(/[?&]id=([a-zA-Z0-9_-]+)/)
  if (idMatch) return idMatch[1]

  return null
}

/**
 * Downloads a protected API endpoint or Google Drive file using the active portal token
 * (so downloads work reliably even when cookies are missing or expired).
 */
export async function downloadAuthorizedFile(
  url: string,
  fallbackFileName?: string,
  projectId?: string
): Promise<void> {
  const { token, isClient, headers } = await resolvePortalAuth()

  // If this is a Google Drive file link, proxy through our authorized download endpoint
  const driveFileId = extractGoogleDriveFileId(url)
  let targetUrl = url
  if (driveFileId) {
    let driveToken = token
    if (isClient && typeof window !== 'undefined') {
      try {
        const raw = localStorage.getItem('netgain_client_session')
        const parsed = raw ? JSON.parse(raw) : null
        if (parsed?.id) driveToken = `client:${parsed.id}`
      } catch {
        // Ignore
      }
    }
    const params = new URLSearchParams({
      action: 'download',
      fileId: driveFileId
    })
    if (projectId) params.set('projectId', projectId)
    if (driveToken) params.set('token', driveToken)
    targetUrl = `/api/storage/google/drive?${params.toString()}`
  }

  const res = await fetch(targetUrl, {
    headers,
    credentials: 'include'
  })

  if (!res.ok) {
    const errJson = await res.json().catch(() => ({}))
    throw new Error(errJson.error || `Download failed (${res.status})`)
  }

  let filename = fallbackFileName || 'download'
  const disposition = res.headers.get('content-disposition')
  if (disposition) {
    const utfMatch = disposition.match(/filename\*=UTF-8''([^;]+)/i)
    const plainMatch = disposition.match(/filename="?([^";]+)"?/i)
    if (utfMatch?.[1]) {
      try {
        filename = decodeURIComponent(utfMatch[1])
      } catch {
        filename = utfMatch[1]
      }
    } else if (plainMatch?.[1]) {
      filename = decodeURIComponent(plainMatch[1])
    }
  }

  const blob = await res.blob()
  const objectUrl = window.URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = objectUrl
  anchor.download = filename
  document.body.appendChild(anchor)
  anchor.click()
  document.body.removeChild(anchor)
  setTimeout(() => window.URL.revokeObjectURL(objectUrl), 1500)
}

// ── Shared in-flight & short-TTL cache for /api/settings ────────────────────
let cachedSettingsData: any = null
let cachedSettingsTimestamp = 0
let inFlightSettingsPromise: Promise<any> | null = null
const SETTINGS_TTL_MS = 60_000

export function invalidateSharedSettingsCache() {
  cachedSettingsData = null
  cachedSettingsTimestamp = 0
  inFlightSettingsPromise = null
}

/**
 * Deduplicated, cached /api/settings fetcher shared across Sidebar, TopBar, and pages.
 */
export async function fetchSharedSettings(forceRefresh = false): Promise<any> {
  const now = Date.now()
  if (!forceRefresh && cachedSettingsData && now - cachedSettingsTimestamp < SETTINGS_TTL_MS) {
    return cachedSettingsData
  }
  if (!forceRefresh && inFlightSettingsPromise) {
    return inFlightSettingsPromise
  }

  inFlightSettingsPromise = (async () => {
    try {
      const { isClient, headers } = await resolvePortalAuth()
      const res = await fetch('/api/settings', {
        headers: isClient ? {} : headers,
        cache: 'no-store'
      })
      if (!res.ok) return cachedSettingsData
      const data = await res.json()
      cachedSettingsData = data
      cachedSettingsTimestamp = Date.now()
      return data
    } catch {
      return cachedSettingsData
    } finally {
      inFlightSettingsPromise = null
    }
  })()

  return inFlightSettingsPromise
}
