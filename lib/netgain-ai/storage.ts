import type { SupabaseClient } from '@supabase/supabase-js'

export type Conversation = { id: string; title: string; created_at: string; updated_at: string }
export type MessageRole = 'user' | 'assistant'
export type Message = { id: string; role: MessageRole; content: string; created_at: string }
export type ConversationDetails = { conversation: Conversation; messages: Message[] }
export type ConversationPatch = { title?: string; archive?: true }

export class StorageError extends Error {
  constructor(readonly code: 'invalid_input' | 'unavailable') {
    super(code === 'invalid_input' ? 'Invalid conversation input.' : 'Conversation storage is temporarily unavailable.')
    this.name = 'StorageError'
  }
}

const conversations = 'netgain_ai_conversations'
const messages = 'netgain_ai_messages'
const conversationFields = 'id,title,created_at,updated_at'
const messageFields = 'id,role,content,created_at'
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

export function isConversationId(value: unknown): value is string {
  return typeof value === 'string' && uuidPattern.test(value)
}

function checkedId(value: string): string {
  if (!isConversationId(value)) throw new StorageError('invalid_input')
  return value.toLowerCase()
}

function checkedTitle(value: string): string {
  if (typeof value !== 'string' || value.includes('\0')) throw new StorageError('invalid_input')
  const title = value.trim()
  if (!title || Array.from(title).length > 120) throw new StorageError('invalid_input')
  return title
}

export function conversationTitle(message: string): string {
  const cleaned = message.replace(/\s+/gu, ' ').trim()
  return Array.from(cleaned).slice(0, 72).join('') || 'New conversation'
}

// Project only fields intended for the authenticated caller even if backend types change.
function projectConversation(row: Conversation): Conversation {
  return { id: row.id, title: row.title, created_at: row.created_at, updated_at: row.updated_at }
}
function projectMessage(row: Message): Message {
  return { id: row.id, role: row.role, content: row.content, created_at: row.created_at }
}

// These helpers live behind server-only routes. The actor is verified by the
// caller and must be taken from the authenticated staff identity, not the body.
export async function listConversations(db: SupabaseClient, actorId: string): Promise<Conversation[]> {
  const owner = checkedId(actorId)
  const { data, error } = await db.from(conversations).select(conversationFields)
    .eq('owner_id', owner).is('archived_at', null)
    .order('updated_at', { ascending: false }).order('id', { ascending: false }).limit(100)
  if (error || !data) throw new StorageError('unavailable')
  return data.map(projectConversation)
}

export async function readConversation(db: SupabaseClient, actorId: string, id: string): Promise<ConversationDetails | null> {
  const owner = checkedId(actorId)
  const target = checkedId(id)
  const found = await db.from(conversations).select(conversationFields)
    .eq('owner_id', owner).eq('id', target).is('archived_at', null).maybeSingle()
  if (found.error) throw new StorageError('unavailable')
  if (!found.data) return null

  const history = await db.from(messages).select(messageFields)
    .eq('owner_id', owner).eq('conversation_id', target)
    .order('ordinal', { ascending: false }).limit(120)
  if (history.error || !history.data) throw new StorageError('unavailable')
  return { conversation: projectConversation(found.data), messages: [...history.data].reverse().map(projectMessage) }
}

export async function createConversation(db: SupabaseClient, actorId: string, title: string): Promise<Conversation> {
  const owner = checkedId(actorId)
  const { data, error } = await db.from(conversations)
    .insert({ owner_id: owner, title: checkedTitle(title) }).select(conversationFields).single()
  if (error || !data) throw new StorageError('unavailable')
  return projectConversation(data)
}

export async function patchConversation(db: SupabaseClient, actorId: string, id: string, patch: ConversationPatch): Promise<Conversation | null> {
  const owner = checkedId(actorId)
  const target = checkedId(id)
  if (!patch || (patch.title === undefined && patch.archive !== true)) throw new StorageError('invalid_input')

  const now = new Date().toISOString()
  const changes: { updated_at: string; title?: string; archived_at?: string } = { updated_at: now }
  if (patch.title !== undefined) changes.title = checkedTitle(patch.title)
  if (patch.archive === true) changes.archived_at = now
  const { data, error } = await db.from(conversations).update(changes)
    .eq('owner_id', owner).eq('id', target).is('archived_at', null)
    .select(conversationFields).maybeSingle()
  if (error) throw new StorageError('unavailable')
  return data ? projectConversation(data) : null
}

export async function appendMessage(
  db: SupabaseClient, actorId: string, id: string, role: MessageRole, content: string
): Promise<Message | null> {
  const owner = checkedId(actorId)
  const target = checkedId(id)
  if ((role !== 'user' && role !== 'assistant') || typeof content !== 'string' || content.includes('\0')
    || !content.trim() || Array.from(content).length > 32_000) throw new StorageError('invalid_input')
  const { data, error } = await db.rpc('netgain_ai_append_message', {
    p_owner: owner, p_conversation: target, p_role: role, p_content: content,
  })
  if (error || !Array.isArray(data) || data.length > 1) throw new StorageError('unavailable')
  const row: Message | undefined = data[0]
  return row ? projectMessage(row) : null
}

export async function reserveQuota(db: SupabaseClient, actorId: string, daily: number, monthly: number): Promise<boolean> {
  const owner = checkedId(actorId)
  if (![daily, monthly].every(x => Number.isInteger(x) && x > 0 && x <= 1_000_000))
    throw new StorageError('invalid_input')
  const { data, error } = await db.rpc('netgain_ai_reserve_request', {
    p_owner: owner, p_daily_limit: daily, p_monthly_limit: monthly,
  })
  if (error || typeof data !== 'boolean') throw new StorageError('unavailable')
  return data
}

export type ExecutionEvent = {
  conversationId: string
  provider: string
  model: string
  status: 'succeeded' | 'failed' | 'cancelled' | 'blocked'
  inputTokens?: number | null
  outputTokens?: number | null
  totalTokens?: number | null
}

export async function recordExecution(db: SupabaseClient, actorId: string, event: ExecutionEvent): Promise<void> {
  const owner = checkedId(actorId)
  const thread = checkedId(event.conversationId)
  if (!['openai','openrouter','gemini','claude','anthropic','custom'].includes(event.provider)
    || typeof event.model !== 'string' || !/^[a-z0-9][a-z0-9._:/@+-]{0,159}$/i.test(event.model)
    || !['succeeded','failed','cancelled','blocked'].includes(event.status)
    || ![event.inputTokens, event.outputTokens, event.totalTokens].every(
      value => value == null || (Number.isInteger(value) && value >= 0 && value <= 10_000_000)
    )) throw new StorageError('invalid_input')

  // The composite FK guarantees that a caller cannot attach an event to another owner's thread.
  // Keep chat text, credentials, provider payloads, and error details out of this table.
  const { error } = await db.from('netgain_ai_execution_events').insert({
    owner_id: owner, conversation_id: thread, provider: event.provider, model: event.model, status: event.status,
    input_tokens: event.inputTokens ?? null, output_tokens: event.outputTokens ?? null, total_tokens: event.totalTokens ?? null,
  })
  if (error) throw new StorageError('unavailable')
}
