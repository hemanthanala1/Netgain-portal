import type { NextRequest } from 'next/server'
import { supabaseEndpoint } from '@/lib/ads/server-guard'
import { serverHasPermission } from '@/lib/server-permissions'
import { aiEnabled, aiError, requireAiStaff, userScopedDb } from './server'

export function prospectPreviewEnabled() {
  const configured = process.env.NETGAIN_AI_PROSPECT_STAGING_URL?.trim().replace(/\/+$/, '')
  const actual = supabaseEndpoint.replace(/\/+$/, '')
  return process.env.VERCEL_ENV !== 'production'
    && aiEnabled() && process.env.NETGAIN_AI_PROSPECT_PREVIEW === 'true'
    && !!configured && configured === actual
}

export async function requireProspectStaff(request: NextRequest) {
  const auth = await requireAiStaff(request)
  if (auth.error) return { error: auth.error } as const
  if (!prospectPreviewEnabled()) return { error: aiError('Prospect approvals are available only in isolated staging.', 503) } as const
  if (!serverHasPermission(auth.actor.permissions, 'crm', 'read') || !serverHasPermission(auth.actor.permissions, 'crm', 'create')) {
    return { error: aiError('CRM read and create access is required for private prospect review.', 403) } as const
  }
  return auth
}

export async function prospectEmailExists(accessToken: string, email: string) {
  // Use the current actor's own CRM access and reveal only presence, never customer details.
  const pattern = email.replace(/[\\%_*]/g, '\\$&')
  const { data, error } = await userScopedDb(accessToken).from('crm_clients')
    .select('id').ilike('email', pattern).limit(1)
  if (error) throw new Error('Could not revalidate prospect.')
  return Boolean(data?.length)
}
