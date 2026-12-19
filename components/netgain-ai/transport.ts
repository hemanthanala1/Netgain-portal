import { supabase } from '@/lib/supabase'

export type ChatStatus = { enabled: boolean; configured: boolean; provider?: string; model?: string }
export type Conversation = { id: string; title: string; updated_at: string }
export type ChatMessage = { id: string; role: 'user' | 'assistant'; content: string; created_at: string }
export type ChatDetail = { conversation: Conversation; messages: ChatMessage[] }

export type CRMSearchItem = { id: string; title: string; subtitle?: string; link: string }

function safeCRMItem(value: unknown): value is CRMSearchItem {
  if (!value || typeof value !== 'object') return false
  const item = value as Record<string, unknown>
  return typeof item.id === 'string' && /^[a-z0-9_-]{1,128}$/i.test(item.id)
    && typeof item.title === 'string' && item.title.length <= 300
    && (typeof item.subtitle === 'undefined' || (typeof item.subtitle === 'string' && item.subtitle.length <= 300))
    && typeof item.link === 'string' && item.link === '/crm/' + encodeURIComponent(item.id)
}

type ChatEvent =
  | { type: 'start'; conversationId: string }
  | { type: 'delta'; text: string }
  | { type: 'done' }
  | { type: 'tool-result'; tool: 'crm.search'; items: CRMSearchItem[] }
  | { type: 'error'; message: string }

type RequestOptions = RequestInit & { signal?: AbortSignal }

export async function requestChat(path: string, options: RequestOptions = {}) {
  const { data, error } = await supabase.auth.getSession()
  if (error || !data.session?.access_token) throw new Error('Sign in to the team workspace to use Netgain AI.')
  if (options.signal?.aborted) throw options.signal.reason
  const headers = new Headers(options.headers)
  headers.set('Authorization', 'Bearer ' + data.session.access_token)
  if (options.body) headers.set('Content-Type', 'application/json')
  const timeout = AbortSignal.timeout(path === '/chat' ? 100_000 : 15_000)
  const signal = options.signal ? AbortSignal.any([options.signal, timeout]) : timeout
  const response = await fetch('/api/netgain-ai' + path, { ...options, headers, cache: 'no-store', signal })
  if (!response.ok) {
    const detail: unknown = await response.json().catch(() => null)
    if (detail && typeof detail === 'object' && 'error' in detail && typeof detail.error === 'string') {
      throw new Error(detail.error.slice(0, 360))
    }
    throw new Error(response.status === 403
      ? 'Your account does not have access to Netgain AI.'
      : 'Netgain AI did not respond. Please try again.')
  }
  return response
}

export async function chatJson<T>(path: string, options?: RequestOptions): Promise<T> {
  return (await requestChat(path, options)).json()
}

function eventFromLine(line: string): ChatEvent {
  let event: unknown
  try { event = JSON.parse(line) } catch { throw new Error('The chat returned an unreadable response.') }
  if (event && typeof event === 'object' && 'type' in event) {
    if (event.type === 'start' && 'conversationId' in event && typeof event.conversationId === 'string' && event.conversationId) {
      return { type: 'start', conversationId: event.conversationId }
    }
    if (event.type === 'delta' && 'text' in event && typeof event.text === 'string') return { type: 'delta', text: event.text }
    if (event.type === 'tool-result' && 'tool' in event && event.tool === 'crm.search'
      && 'items' in event && Array.isArray(event.items)) {
      return { type: 'tool-result', tool: 'crm.search', items: event.items.slice(0, 20).filter(safeCRMItem) }
    }
    if (event.type === 'done') return { type: 'done' }
    if (event.type === 'error' && 'message' in event && typeof event.message === 'string') return { type: 'error', message: event.message.slice(0, 360) }
  }
  throw new Error('The chat returned an unreadable response.')
}

export async function* readChatEvents(response: Response): AsyncGenerator<ChatEvent> {
  const reader = response.body?.getReader()
  if (!reader) throw new Error('The chat response was empty.')
  const decoder = new TextDecoder()
  let pending = ''
  let done = false
  try {
    while (!done) {
      const result = await reader.read()
      done = result.done
      pending += decoder.decode(result.value, { stream: !done })
      const lines = pending.split('\n')
      pending = lines.pop() ?? ''
      if (pending.length > 100_000) throw new Error('The chat response was too large to display.')
      for (const line of lines) {
        if (!line.trim()) continue
        if (line.length > 100_000) throw new Error('The chat response was too large to display.')
        const event = eventFromLine(line)
        yield event
        if (event.type === 'done' || event.type === 'error') return
      }
    }
    if (pending.trim()) {
      const event = eventFromLine(pending)
      yield event
      if (event.type === 'done' || event.type === 'error') return
    }
    throw new Error('The response stopped before it finished.')
  } finally {
    if (!done) await reader.cancel().catch(() => {})
    reader.releaseLock()
  }
}
