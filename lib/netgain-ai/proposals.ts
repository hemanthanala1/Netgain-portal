import type { SupabaseClient } from '@supabase/supabase-js'
import { isConversationId, StorageError } from './storage'

export const isProposalId = isConversationId
export type ProspectPayload = { name: string; email: string; business?: string; note?: string }
export type ProspectProposal = {
  id: string
  revision: string
  payload: ProspectPayload
  status: 'pending' | 'approved' | 'rejected' | 'expired'
  created_at: string
  expires_at: string
  resolved_at: string | null
}
export type ProspectDecision = 'approve' | 'reject'
type ProspectReceipt = { proposal: ProspectProposal; replayed: boolean }

const forbidden = /[\u0000-\u001f\u007f]/u
const permitted = new Set(['name', 'email', 'business', 'note'])
const statuses = new Set(['pending', 'approved', 'rejected', 'expired'])
const emailPattern = /^[A-Za-z0-9.!#$%&'*+/=?^_\x60{|}~-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+$/

function checkedId(value: string) {
  if (!isProposalId(value)) throw new StorageError('invalid_input')
  return value.toLowerCase()
}

export function normalizeProspectPayload(value: unknown): ProspectPayload | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  const payload = value as Record<string, unknown>
  if (Object.keys(payload).some(key => !permitted.has(key))
    || typeof payload.name !== 'string' || typeof payload.email !== 'string'
    || ('business' in payload && typeof payload.business !== 'string')
    || ('note' in payload && typeof payload.note !== 'string')) return null

  const name = payload.name.trim()
  const email = payload.email.trim().toLowerCase()
  const business = typeof payload.business === 'string' ? payload.business.trim() : ''
  const note = typeof payload.note === 'string' ? payload.note.replace(/\r\n/g, '\n').trim() : ''
  if (!name || name.length > 120 || forbidden.test(name)
    || !email || email.length > 254 || !emailPattern.test(email)
    || email.slice(0, email.indexOf('@')).length > 64
    || business.length > 160 || forbidden.test(business)
    || note.length > 1000 || forbidden.test(note.replace(/[\n\t]/g, ''))) return null
  return { name, email, ...(business ? { business } : {}), ...(note ? { note } : {}) }
}

function projectProposal(row: unknown): ProspectProposal {
  if (!row || typeof row !== 'object' || Array.isArray(row)) throw new StorageError('unavailable')
  const p = row as Record<string, unknown>
  const payload = normalizeProspectPayload(p.payload)
  if (!payload || !isProposalId(p.id) || !isProposalId(p.revision)
    || typeof p.status !== 'string' || !statuses.has(p.status)
    || typeof p.created_at !== 'string' || !Number.isFinite(Date.parse(p.created_at))
    || typeof p.expires_at !== 'string' || !Number.isFinite(Date.parse(p.expires_at))
    || (p.resolved_at !== null && (typeof p.resolved_at !== 'string' || !Number.isFinite(Date.parse(p.resolved_at))))
    || ((p.status === 'pending') !== (p.resolved_at === null))) throw new StorageError('unavailable')
  return {
    id: p.id, revision: p.revision, payload,
    status: p.status as ProspectProposal['status'],
    created_at: p.created_at, expires_at: p.expires_at, resolved_at: p.resolved_at,
  }
}

function projectReceipt(row: unknown): ProspectReceipt | null {
  if (row === null) return null
  if (!row || typeof row !== 'object' || Array.isArray(row)) throw new StorageError('unavailable')
  const r = row as Record<string, unknown>
  if (typeof r.replayed !== 'boolean') throw new StorageError('unavailable')
  return { proposal: projectProposal(r.proposal), replayed: r.replayed }
}

// Always supply the authenticated staff ID; never take p_owner from a body.
export async function createProspectProposal(
  db: SupabaseClient, actorId: string, requestId: string, payload: ProspectPayload
): Promise<ProspectReceipt | null> {
  const owner = checkedId(actorId)
  const request = checkedId(requestId)
  const normalized = normalizeProspectPayload(payload)
  if (!normalized) throw new StorageError('invalid_input')
  const { data, error } = await db.rpc('netgain_ai_create_prospect_proposal', {
    p_owner: owner, p_request: request, p_payload: normalized,
  })
  if (error) throw new StorageError('unavailable')
  return projectReceipt(data)
}

export async function readProspectProposal(db: SupabaseClient, actorId: string, id: string): Promise<ProspectProposal | null> {
  const { data, error } = await db.rpc('netgain_ai_get_prospect_proposal', {
    p_owner: checkedId(actorId), p_id: checkedId(id),
  })
  if (error) throw new StorageError('unavailable')
  return data === null ? null : projectProposal(data)
}

export async function listProspectProposals(db: SupabaseClient, actorId: string): Promise<ProspectProposal[]> {
  const { data, error } = await db.rpc('netgain_ai_list_prospect_proposals', { p_owner: checkedId(actorId) })
  if (error || !Array.isArray(data)) throw new StorageError('unavailable')
  return data.map(projectProposal)
}

export async function resolveProspectProposal(
  db: SupabaseClient, actorId: string, id: string, revision: string, decision: ProspectDecision
): Promise<ProspectReceipt | null> {
  if (decision !== 'approve' && decision !== 'reject') throw new StorageError('invalid_input')
  const { data, error } = await db.rpc('netgain_ai_resolve_prospect_proposal', {
    p_owner: checkedId(actorId), p_id: checkedId(id), p_revision: checkedId(revision), p_decision: decision,
  })
  if (error) throw new StorageError('unavailable')
  return projectReceipt(data)
}
