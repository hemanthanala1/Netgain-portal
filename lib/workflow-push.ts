import { NextRequest } from 'next/server'
import { authenticateClientRequest, authenticateStaffRequest } from '@/lib/ads/server-guard'

export function validPushEndpoint(endpoint: unknown): endpoint is string {
  if (typeof endpoint !== 'string' || endpoint.length > 4096) return false
  try {
    const url = new URL(endpoint)
    return url.protocol === 'https:' && !url.username && !url.password && !url.port &&
      (['fcm.googleapis.com', 'updates.push.services.mozilla.com', 'web.push.apple.com'].includes(url.hostname) || url.hostname.endsWith('.notify.windows.com'))
  } catch { return false }
}
export async function pushOwner(request: NextRequest) {
  const client = await authenticateClientRequest(request)
  if (client.session) return { user_type: 'client', user_id: client.session.authUserId, client_id: client.session.clientId }
  for (const module of ['communications', 'support', 'documents', 'projects', 'finance']) {
    const staff = await authenticateStaffRequest(request, `${module}:read`)
    if (staff.user) return { user_type: 'admin', user_id: staff.user.id, client_id: null }
  }
  return null
}
