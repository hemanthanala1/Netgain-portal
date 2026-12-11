type PortalRole = 'staff' | 'client'

export function setClientPortalHint(session: unknown | null) {
  try {
    if (session === null) window.localStorage.removeItem('netgain_client_session')
    else window.localStorage.setItem('netgain_client_session', JSON.stringify(session))
  } catch {
    // The signed HttpOnly cookie, not local storage, authenticates the client.
  }
}

export async function clearClientPortalSession() {
  // Staff sign-in from / does not pass through the /login cookie cleanup.
  // Only clear the previous client's cookie in this browser, after staff auth.
  const response = await fetch('/api/client/login', {
    method: 'DELETE',
    credentials: 'same-origin',
    cache: 'no-store',
  })
  if (!response.ok) throw new Error('Could not switch to the staff portal. Please try again.')
  setClientPortalHint(null)
}

export function openPortalDashboard(role: PortalRole) {
  // The first request after login must use fresh cookies, not a signed-out
  // response that Next could have prefetched or cached before authentication.
  window.location.replace(role === 'staff' ? '/dashboard' : '/client/dashboard')
}

export async function readClientPortalSession<T>(signal: AbortSignal): Promise<
  { status: 'verified'; session: T } | { status: 'signed-out' | 'unavailable' }
> {
  for (let attempt = 0; attempt < 2 && !signal.aborted; attempt++) {
    try {
      const response = await fetch('/api/client/session', { credentials: 'same-origin', cache: 'no-store', signal })
      if (response.status === 401 || response.status === 403) return { status: 'signed-out' }
      if (!response.ok) {
        if (response.status !== 429 && response.status < 500) break
        continue
      }
      const { session } = await response.json()
      if (session?.id && session?.clientId) return { status: 'verified', session }
    } catch {
      // Retry one interrupted request. Never treat a network error as logout.
    }
  }
  return { status: 'unavailable' }
}
