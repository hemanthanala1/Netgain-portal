import 'server-only'

export type GatewayProvider = 'openrouter' | 'openai' | 'gemini' | 'claude' | 'anthropic' | 'custom'
export type GatewayMessage = { role: 'system' | 'user' | 'assistant'; content: string }
export type GatewayUsage = { inputTokens?: number; outputTokens?: number; totalTokens?: number }

export type GatewayConfig = {
  provider: GatewayProvider
  model: string
  apiKey: string
  baseUrl?: string
  freeOnly?: boolean
  timeoutMs?: number
  maxOutputTokens?: number
  /** Trusted server callback, not client-supplied. Unavailable counters remain absent. */
  onUsage?: (usage: GatewayUsage) => void
}

const errors = {
  configuration: 'Configure a compatible AI provider and model in AI Engine settings.',
  free_only: 'Free-only mode requires OpenRouter and an explicitly free model.',
  unsupported: 'This model or provider does not support this text request.',
  credentials: 'The AI provider rejected the configured credential.',
  quota: 'The AI provider is out of quota or rate-limited. Try again later.',
  unavailable: 'The AI provider is temporarily unavailable.',
  rejected: 'The AI provider could not complete this request.',
  invalid_input: 'The AI request is empty or exceeds the allowed context size.',
  invalid_stream: 'The AI provider ended the response unexpectedly.',
  output_limit: 'The response reached its output limit before it finished.',
  timeout: 'The AI request timed out.',
  cancelled: 'The AI request was cancelled.',
} as const

export class GatewayError extends Error {
  constructor(readonly code: keyof typeof errors) {
    super(errors[code])
    this.name = 'GatewayError'
  }
}

const providers = new Set<GatewayProvider>(['openrouter', 'openai', 'gemini', 'claude', 'anthropic', 'custom'])
const publicCompatibleBases = new Set([
  'https://api.groq.com/openai/v1',
  'https://api.together.ai/v1',
])
const MAX_EVENT_CHARS = 256_000
const MAX_INPUT_CHARS = 80_000
const MAX_OUTPUT_CHARS = 72_000
const bounded = (value: number | undefined, fallback: number, min: number, max: number) =>
  Number.isFinite(value) ? Math.min(max, Math.max(min, Math.trunc(value!))) : fallback

export function isOpenRouterFreeModel(model: string) {
  return model === 'openrouter/free' ||
    /^[a-z0-9][a-z0-9._-]*\/[a-z0-9][a-z0-9._-]*:free$/.test(model)
}

function approvedCustomEndpoint(input?: string) {
  if (!input || input.length > 256 || !/^https:\/\/[a-z0-9./-]+$/i.test(input)) return null
  const base = input.replace(/\/$/, '')
  const deploymentAllowlist = (process.env.NETGAIN_AI_CUSTOM_BASE_URLS ?? '').split(',').map(x => x.trim().replace(/\/$/, ''))
  if (!publicCompatibleBases.has(base) || !deploymentAllowlist.includes(base)) return null
  return base + '/chat/completions'
}

type RequestConfig = { endpoint: string; headers: Record<string, string>; body: unknown; protocol: 'openai' | 'anthropic' | 'gemini' }
function createRequest(config: GatewayConfig, messages: GatewayMessage[]): RequestConfig {
  const model = typeof config.model === 'string' ? config.model.trim() : ''
  const apiKey = typeof config.apiKey === 'string' ? config.apiKey.trim() : ''
  if (!providers.has(config.provider) || !apiKey || apiKey.length > 6_000 || /[^\x21-\x7e]/.test(apiKey) ||
      !/^[A-Za-z0-9][A-Za-z0-9._:/-]{0,159}$/.test(model)) throw new GatewayError('configuration')
  if (config.freeOnly && (config.provider !== 'openrouter' || !isOpenRouterFreeModel(model))) throw new GatewayError('free_only')

  if (!Array.isArray(messages) || messages.length === 0 || messages.length > 96) throw new GatewayError('invalid_input')
  let length = 0
  for (const message of messages) {
    if (!message || !['system', 'user', 'assistant'].includes(message.role) || typeof message.content !== 'string' || !message.content.trim()) {
      throw new GatewayError('invalid_input')
    }
    length += message.content.length
  }
  if (length > MAX_INPUT_CHARS || !messages.some(m => m.role === 'user')) throw new GatewayError('invalid_input')

  const maxTokens = bounded(config.maxOutputTokens, 2_048, 1, 8_192)
  const system = messages.filter(m => m.role === 'system').map(m => m.content).join('\n\n')
  const turns = messages.filter(m => m.role !== 'system')
  const http = { 'content-type': 'application/json', accept: 'text/event-stream' }
  const bearer = { ...http, authorization: 'Bearer ' + apiKey }
  // OpenAI-compatible endpoints accept only projections of text roles, not caller-chosen fields.
  const chat = messages.map(({ role, content }) => ({ role, content }))

  switch (config.provider) {
    case 'openai':
      return { endpoint: 'https://api.openai.com/v1/chat/completions', headers: bearer, protocol: 'openai',
        body: { model, messages: chat, stream: true, max_completion_tokens: maxTokens, stream_options: { include_usage: true }, store: false } }
    case 'openrouter':
      // Neither the models fallback array nor paid provider fallback is ever appended by Netgain.
      return { endpoint: 'https://openrouter.ai/api/v1/chat/completions', headers: bearer, protocol: 'openai',
        body: { model, messages: chat, stream: true, max_tokens: maxTokens, stream_options: { include_usage: true },
          ...(config.freeOnly ? { provider: { max_price: { prompt: 0, completion: 0, request: 0 } } } : {}) } }
    case 'claude':
    case 'anthropic':
      return { endpoint: 'https://api.anthropic.com/v1/messages', headers: { ...http, 'x-api-key': apiKey, 'anthropic-version': '2023-06-01' },
        protocol: 'anthropic', body: {
          model, ...(system ? { system } : {}), stream: true, max_tokens: maxTokens,
          messages: turns.map(({ role, content }) => ({ role, content })),
        } }
    case 'gemini':
      if (!/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(model)) throw new GatewayError('configuration')
      return {
        endpoint: 'https://generativelanguage.googleapis.com/v1beta/models/' + encodeURIComponent(model) + ':streamGenerateContent?alt=sse',
        headers: { ...http, 'x-goog-api-key': apiKey }, protocol: 'gemini',
        body: {
          ...(system ? { systemInstruction: { parts: [{ text: system }] } } : {}),
          contents: turns.map(({ role, content }) => ({ role: role === 'assistant' ? 'model' : 'user', parts: [{ text: content }] })),
          generationConfig: { maxOutputTokens: maxTokens },
        },
      }
    case 'custom': {
      // The product does not provide unrestricted server egress. Ship only verified public
      // compatible endpoints that the deployment operator has separately enabled.
      const endpoint = approvedCustomEndpoint(config.baseUrl)
      if (!endpoint) throw new GatewayError('configuration')
      return { endpoint, headers: bearer, protocol: 'openai',
        body: { model, messages: chat, stream: true, max_tokens: maxTokens } }
    }
  }
}

function failure(status: unknown): GatewayError {
  if (status === 401 || status === 403) return new GatewayError('credentials')
  if (status === 402 || status === 429 || status === 'rate_limit_error' || status === 'overloaded_error' ||
      status === 'insufficient_quota' || status === 'RESOURCE_EXHAUSTED') return new GatewayError('quota')
  if (status === 400 || status === 404 || status === 422) return new GatewayError('unsupported')
  if (typeof status === 'number' && status >= 500) return new GatewayError('unavailable')
  return new GatewayError('rejected')
}

/** Decode complete SSE data messages, independent of wire/chunk boundaries. */
async function* events(body: ReadableStream<Uint8Array>): AsyncGenerator<string> {
  const reader = body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''
  let parts: string[] = []
  let size = 0
  let seenEof = false
  try {
    for (;;) {
      const { done, value } = await reader.read()
      seenEof = done
      buffer += done ? decoder.decode() + '\n\n' : decoder.decode(value, { stream: true })
      let newline: number
      while ((newline = buffer.indexOf('\n')) >= 0) {
        const line = buffer.slice(0, newline).replace(/\r$/, '')
        buffer = buffer.slice(newline + 1)
        if (!line) {
          if (parts.length) yield parts.join('\n')
          parts = []
          size = 0
          continue
        }
        if (!line.startsWith('data:')) continue
        const chunk = line.slice(5).replace(/^ /, '')
        size += chunk.length + 1
        if (size > MAX_EVENT_CHARS) throw new GatewayError('invalid_stream')
        parts.push(chunk)
      }
      if (buffer.length + size > MAX_EVENT_CHARS) throw new GatewayError('invalid_stream')
      if (done) return
    }
  } finally {
    if (!seenEof) void reader.cancel().catch(() => {})
    reader.releaseLock()
  }
}

type Json = Record<string, unknown>
const object = (x: unknown): Json => x && typeof x === 'object' && !Array.isArray(x) ? x as Json : {}
const list = (x: unknown): unknown[] => Array.isArray(x) ? x : []
const string = (x: unknown): string => typeof x === 'string' ? x : ''
const count = (x: unknown): number | undefined => typeof x === 'number' && Number.isSafeInteger(x) && x >= 0 ? x : undefined
const reportUsage = (actual: GatewayUsage, next: GatewayUsage) => {
  for (const [key, value] of Object.entries(next)) {
    if (value !== undefined) actual[key as keyof GatewayUsage] = value
  }
}

function contentFromEvent(event: Json, protocol: RequestConfig['protocol'], usage: GatewayUsage) {
  if (event.error || event.type === 'error') {
    const err = object(event.error)
    throw failure(err.code ?? err.type ?? err.status)
  }
  if (protocol === 'anthropic') {
    const stats = object(event.type === 'message_start' ? object(event.message).usage : event.usage)
    reportUsage(usage, { inputTokens: count(stats.input_tokens), outputTokens: count(stats.output_tokens) })
    const delta = object(event.delta)
    if (event.type === 'message_delta' && ['refusal', 'tool_use', 'pause_turn'].includes(string(delta.stop_reason))) {
      throw new GatewayError('rejected')
    }
    if (event.type === 'message_delta' && delta.stop_reason === 'max_tokens') throw new GatewayError('output_limit')
    return { text: event.type === 'content_block_delta' && delta.type === 'text_delta' ? string(delta.text) : '',
      terminal: event.type === 'message_stop' }
  }

  if (protocol === 'gemini') {
    const stats = object(event.usageMetadata)
    reportUsage(usage, { inputTokens: count(stats.promptTokenCount), outputTokens: count(stats.candidatesTokenCount), totalTokens: count(stats.totalTokenCount) })
    const candidate = object(list(event.candidates)[0])
    if (object(event.promptFeedback).blockReason) throw new GatewayError('rejected')
    const finish = string(candidate.finishReason)
    if (finish && finish !== 'FINISH_REASON_UNSPECIFIED' && finish !== 'STOP' && finish !== 'MAX_TOKENS') throw new GatewayError('rejected')
    const text = list(object(candidate.content).parts).map(part => object(part)).filter(part => part.thought !== true).map(part => string(part.text)).join('')
    return { text, terminal: finish === 'STOP', capped: finish === 'MAX_TOKENS' }
  }

  const stats = object(event.usage)
  reportUsage(usage, { inputTokens: count(stats.prompt_tokens), outputTokens: count(stats.completion_tokens), totalTokens: count(stats.total_tokens) })
  const choice = object(list(event.choices)[0])
  const finish = string(choice.finish_reason)
  if (choice.error || (finish && finish !== 'stop' && finish !== 'length')) throw new GatewayError('rejected')
  return { text: string(object(choice.delta).content), terminal: finish === 'stop', capped: finish === 'length' }
}

export async function* streamGateway(config: GatewayConfig, messages: GatewayMessage[], signal?: AbortSignal): AsyncGenerator<string> {
  const request = createRequest(config, messages)
  const controller = new AbortController()
  let expired = false
  const cancel = () => controller.abort()
  const usage: GatewayUsage = {}
  if (signal?.aborted) throw new GatewayError('cancelled')
  signal?.addEventListener('abort', cancel, { once: true })
  const timeout = setTimeout(() => { expired = true; controller.abort() }, bounded(config.timeoutMs, 30_000, 100, 90_000))
  let chars = 0
  let terminal = false
  try {
    const response = await fetch(request.endpoint, {
      method: 'POST', headers: request.headers, body: JSON.stringify(request.body),
      signal: controller.signal, redirect: 'error', cache: 'no-store',
    })
    if (!response.ok) {
      void response.body?.cancel().catch(() => {})
      throw failure(response.status)
    }
    if (!response.body || !response.headers.get('content-type')?.toLowerCase().includes('text/event-stream')) {
      void response.body?.cancel().catch(() => {})
      throw new GatewayError('invalid_stream')
    }
    for await (const data of events(response.body)) {
      if (controller.signal.aborted) throw new GatewayError(expired ? 'timeout' : 'cancelled')
      if (data === '[DONE]' && request.protocol === 'openai') break
      let event: Json
      try { event = object(JSON.parse(data)) } catch { throw new GatewayError('invalid_stream') }
      const next = contentFromEvent(event, request.protocol, usage)
      terminal ||= next.terminal
      if (next.text) {
        chars += next.text.length
        if (chars > MAX_OUTPUT_CHARS) throw new GatewayError('invalid_stream')
        yield next.text
      }
      if ('capped' in next && next.capped) throw new GatewayError('output_limit')
    }
    if (controller.signal.aborted) throw new GatewayError(expired ? 'timeout' : 'cancelled')
    if (!terminal) throw new GatewayError('invalid_stream')
    if (chars === 0) throw new GatewayError('rejected')
  } catch (error) {
    if (expired) throw new GatewayError('timeout')
    if (signal?.aborted) throw new GatewayError('cancelled')
    if (error instanceof GatewayError) throw error
    // Provider text and URL/credential details must never reach logs or client.
    throw new GatewayError('unavailable')
  } finally {
    clearTimeout(timeout)
    signal?.removeEventListener('abort', cancel)
    controller.abort()
    if (Object.keys(usage).length) {
      try { config.onUsage?.({ ...usage }) } catch { /* no provider response replay on a telemetry callback failure */ }
    }
  }
}
