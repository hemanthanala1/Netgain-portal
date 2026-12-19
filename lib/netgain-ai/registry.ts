import type { SupabaseClient } from '@supabase/supabase-js'
import { searchPattern, searchSources, SEARCH_LIMIT, type SearchItem } from '@/lib/global-search'
import { serverHasPermission } from '@/lib/server-permissions'

const crmSource = searchSources.find(source => source.table === 'crm_clients')!

export const toolRegistry = {
  'crm.search': {
    description: 'Search CRM names and businesses visible to the signed-in staff member.',
    permission: { module: 'crm', operation: 'read' },
    risk: 'read-only',
    confirmation: 'not-required',
    input: { query: { kind: 'string', min: 2, max: SEARCH_LIMIT } },
    output: 'Up to five CRM records with portal links. No contact details.',
    audit: 'crm.search',
    idempotency: 'read-only, safe to repeat',
  },
} as const

export function parseToolCommand(message: string) {
  if (!/^\/find-client(?:\s|$)/i.test(message)) return null
  return { key: 'crm.search' as const, query: message.replace(/^\/find-client\s*/i, '').trim() }
}

export async function executeCrmSearch(db: SupabaseClient, permissions: string[], query: string): Promise<SearchItem[]> {
  const { module, operation } = toolRegistry['crm.search'].permission
  if (!serverHasPermission(permissions, module, operation)) throw new ToolInputError('Your role cannot search CRM.', 403)
  if (query.length < 2 || query.length > SEARCH_LIMIT) throw new ToolInputError('Enter 2–80 characters after /find-client.', 400)
  const matches = await Promise.all(['name', 'business'].map(field =>
    db.from('crm_clients').select('id,name,business').ilike(field, searchPattern(query)).limit(5)))
  if (matches.some(match => match.error)) throw new ToolInputError('CRM search is unavailable. Try again.', 503)
  const rows = new Map<string, SearchItem>()
  for (const match of matches) for (const row of match.data ?? []) {
    if (row.id == null || rows.size >= 5) continue
    const id = String(row.id)
    // Restrict generated links to one canonical CRM segment.
    if (!/^[a-zA-Z0-9_-]{1,100}$/.test(id)) continue
    rows.set(id, { id, ...crmSource.format(row) })
  }
  return [...rows.values()]
}

export class ToolInputError extends Error {
  constructor(message: string, readonly status: number) { super(message) }
}

export function obviousSecret(value: string) {
  return /(?:-----BEGIN (?:[A-Z ]+ )?PRIVATE KEY-----|\b(?:sk-(?:ant-|or-v1-)?)[A-Za-z0-9_-]{18,}|\bAIza[A-Za-z0-9_-]{25,}|\beyJ[A-Za-z0-9_-]{12,}\.[A-Za-z0-9_-]{12,}\.[A-Za-z0-9_-]{12,})/.test(value)
}
