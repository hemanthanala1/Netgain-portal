import { NextRequest } from 'next/server'
import { authenticateClientRequest, authenticateStaffRequest, supabaseAdmin } from './ads/server-guard'

export const DOCUMENT_TABLES: Record<string, string> = {
  Quotation: 'quotations', Invoice: 'invoices', SOW: 'sows', Agreement: 'agreements',
  PRD: 'prds', Marketing: 'marketing_reports', Proposal: 'proposals', Contract: 'contracts'
}

export function isClientVisibleDocument(document: any): boolean {
  return document?.published === true && document.visibility_status !== 'hidden'
}

export async function resolveDocumentToken(token: unknown, activeOnly = false) {
  if (!supabaseAdmin || typeof token !== 'string' || !/^[a-f0-9]{48}$/.test(token)) return null
  const { data, error } = await supabaseAdmin.from('document_tokens')
    .select('document_id,document_type,status,expires_at').eq('token', token).maybeSingle()
  if (error || !data || !(activeOnly ? ['active'] : ['active', 'used']).includes(data.status)) return null
  if (!data.expires_at || !Number.isFinite(Date.parse(data.expires_at)) || Date.parse(data.expires_at) <= Date.now()) return null
  return data
}

// A signing link grants access to its single published document, never the client's other records.
export async function documentReadAudience(request: NextRequest, document: any, type: string, token?: string | null): Promise<'staff' | 'client' | 'link' | null> {
  if (token) {
    const link = await resolveDocumentToken(token)
    if (!link || link.document_id !== document.id || link.document_type !== type || !isClientVisibleDocument(document)) return null
    const staff = await authenticateStaffRequest(request, 'documents:read')
    return staff.user ? 'staff' : 'link'
  }
  const staff = await authenticateStaffRequest(request, 'documents:read')
  if (staff.user) return 'staff'
  const client = await authenticateClientRequest(request)
  return client.session && document.client_id === client.session.clientId && isClientVisibleDocument(document) ? 'client' : null
}

export async function canReadDocument(request: NextRequest, document: any, type: string, token?: string | null) {
  return Boolean(await documentReadAudience(request, document, type, token))
}
