const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const test = require('node:test')
const ts = require('typescript')

const source = fs.readFileSync(path.resolve(__dirname, '../lib/netgain-ai/gateway.ts'), 'utf8')
const compiled = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText
const load = (fetch, env = {}) => {
  const exports = {}
  new Function('require', 'exports', 'fetch', 'process', compiled)(id => {
    assert.equal(id, 'server-only')
    return {}
  }, exports, fetch, { env })
  return exports
}

const message = [{ role: 'system', content: 'Text only' }, { role: 'user', content: 'Hello' }]
const fixtureKey = 'fixture-not-a-real-key'
const sse = (...events) => events.map(x => 'data: ' + (typeof x === 'string' ? x : JSON.stringify(x)) + '\r\n\r\n').join('')
const response = text => {
  const data = Buffer.from(text)
  return new Response(new ReadableStream({
    start(controller) {
      // These splits fall inside SSE headers, CRLF, and multibyte text.
      for (let i = 0; i < data.length; i += 11) controller.enqueue(data.subarray(i, i + 11))
      controller.close()
    },
  }), { headers: { 'content-type': 'text/event-stream; charset=utf-8' } })
}
async function collect(sequence) {
  let out = ''
  for await (const text of sequence) out += text
  return out
}
function capture(body) {
  const calls = []
  return {
    calls,
    fetch: async (url, init) => {
      calls.push({ url, init, body: JSON.parse(init.body) })
      return response(body)
    },
  }
}

const compatible = sse({ choices: [{ delta: { content: '₹ ' } }] },
  { choices: [{ delta: { content: 'ready', reasoning_content: 'hidden' }, finish_reason: 'stop' }] },
  { choices: [], usage: { prompt_tokens: 12, completion_tokens: 2, total_tokens: 14 } }, '[DONE]')

test('OpenAI sends fixed text-only streaming requests and uses actual provider counters', async () => {
  const { calls, fetch } = capture(': keepalive\r\n\r\n' + compatible)
  const g = load(fetch)
  let usage
  assert.equal(await collect(g.streamGateway({ provider: 'openai', model: 'gpt-text-fixture', apiKey: fixtureKey,
    baseUrl: 'https://invalid.example', onUsage: x => { usage = x } }, message)), '₹ ready')
  assert.deepEqual(usage, { inputTokens: 12, outputTokens: 2, totalTokens: 14 })
  assert.equal(calls[0].url, 'https://api.openai.com/v1/chat/completions')
  assert.equal(calls[0].init.redirect, 'error')
  assert.equal(calls[0].init.headers.authorization, 'Bearer ' + fixtureKey)
  assert.equal(calls[0].body.max_completion_tokens, 2048)
  assert.equal(calls[0].body.store, false)
  assert.equal(calls[0].body.tools, undefined)
  assert.equal(calls[0].body.stream_options.include_usage, true)
  assert.ok(!JSON.stringify(calls[0].body).includes(fixtureKey))
})

test('OpenRouter free-only rejects uncertain paid IDs before fetch and never falls back to paid', async () => {
  const { calls, fetch } = capture(compatible)
  const g = load(fetch)
  for (const model of ['openrouter/auto', 'vendor/model', 'vendor/model:FREE', 'other/unreviewed_free']) {
    await assert.rejects(collect(g.streamGateway({ provider: 'openrouter', model, apiKey: fixtureKey, freeOnly: true }, message)),
      { code: 'free_only' })
  }
  await assert.rejects(collect(g.streamGateway({ provider: 'openai', model: 'model', apiKey: fixtureKey, freeOnly: true }, message)),
    { code: 'free_only' })
  assert.equal(calls.length, 0)
  for (const model of ['openrouter/free', 'vendor/model:free']) {
    assert.equal(await collect(g.streamGateway({ provider: 'openrouter', model, apiKey: fixtureKey, freeOnly: true }, message)), '₹ ready')
    const selected = calls.at(-1)
    assert.equal(selected.url, 'https://openrouter.ai/api/v1/chat/completions')
    assert.equal(selected.body.model, model)
    assert.equal(selected.body.models, undefined)
    assert.deepEqual(selected.body.provider.max_price, { prompt: 0, completion: 0, request: 0 })
  }
  let attempts = 0
  const unavailable = load(async () => { ++attempts; return new Response('vendor body ' + fixtureKey, { status: 429 }) })
  await assert.rejects(collect(unavailable.streamGateway({ provider: 'openrouter', model: 'openrouter/free', apiKey: fixtureKey, freeOnly: true },
    message)), error => error.code === 'quota' && !error.message.includes(fixtureKey))
  assert.equal(attempts, 1)
})

test('Claude and Gemini render visible text only, and preserve their native protocol mappings', async () => {
  const claude = capture(sse({ type: 'message_start', message: { usage: { input_tokens: 4 } } },
    { type: 'content_block_delta', delta: { type: 'thinking_delta', thinking: 'not visible' } },
    { type: 'content_block_delta', delta: { type: 'text_delta', text: 'Claude' } },
    { type: 'message_delta', usage: { output_tokens: 8 }, delta: { stop_reason: 'end_turn' } }, { type: 'message_stop' }))
  let usage
  assert.equal(await collect(load(claude.fetch).streamGateway({ provider: 'claude', model: 'claude-fixture', apiKey: fixtureKey,
    onUsage: x => { usage = x } }, message)), 'Claude')
  assert.equal(claude.calls[0].url, 'https://api.anthropic.com/v1/messages')
  assert.equal(claude.calls[0].init.headers['x-api-key'], fixtureKey)
  assert.equal(claude.calls[0].body.system, 'Text only')
  assert.deepEqual(claude.calls[0].body.messages, [message[1]])
  assert.deepEqual(usage, { inputTokens: 4, outputTokens: 8 })

  const gemini = capture(sse({ candidates: [{ content: { parts: [{ text: 'hidden', thought: true }, { text: 'Gemini' }] }, finishReason: 'STOP' }],
    usageMetadata: { promptTokenCount: 5, candidatesTokenCount: 9, totalTokenCount: 16 } }))
  assert.equal(await collect(load(gemini.fetch).streamGateway({ provider: 'gemini', model: 'gemini-fixture', apiKey: fixtureKey,
    onUsage: x => { usage = x } }, message)), 'Gemini')
  assert.equal(gemini.calls[0].url, 'https://generativelanguage.googleapis.com/v1beta/models/gemini-fixture:streamGenerateContent?alt=sse')
  assert.equal(gemini.calls[0].init.headers['x-goog-api-key'], fixtureKey)
  assert.deepEqual(gemini.calls[0].body.systemInstruction.parts, [{ text: 'Text only' }])
  assert.deepEqual(gemini.calls[0].body.contents, [{ role: 'user', parts: [{ text: 'Hello' }] }])
  assert.deepEqual(usage, { inputTokens: 5, outputTokens: 9, totalTokens: 16 })
})

test('custom OpenAI-compatible providers require reviewed base and deployment opt-in', async () => {
  const { calls, fetch } = capture(compatible)
  const baseUrl = 'https://api.groq.com/openai/v1'
  const g = load(fetch, { NETGAIN_AI_CUSTOM_BASE_URLS: baseUrl + ',https://127.0.0.1/v1,https://arbitrary.example/v1' })
  const config = { provider: 'custom', model: 'fixture', apiKey: fixtureKey }
  for (const rejected of ['https://127.0.0.1/v1', 'https://arbitrary.example/v1', 'https://api.groq.com@arbitrary.example/openai/v1',
    'https://api.groq.com:443/openai/v1', 'https://api.groq.com/openai/v1?redirect=x', 'https://api.together.ai/v1']) {
    await assert.rejects(collect(g.streamGateway({ ...config, baseUrl: rejected }, message)), { code: 'configuration' })
  }
  assert.equal(calls.length, 0)
  assert.equal(await collect(g.streamGateway({ ...config, baseUrl }, message)), '₹ ready')
  assert.equal(calls[0].url, baseUrl + '/chat/completions')
  assert.equal(calls[0].init.redirect, 'error')
})

test('stream errors and truncated output never impersonate a completed response', async () => {
  const config = { provider: 'openai', model: 'fixture', apiKey: fixtureKey }
  const prefix = { choices: [{ delta: { content: 'partial' } }] }
  for (const [wire, code] of [
    [sse(prefix), 'invalid_stream'], [sse(prefix, '[DONE]'), 'invalid_stream'],
    [sse(prefix, { error: { code: 429, message: fixtureKey } }), 'quota'],
    [sse(prefix, { choices: [{ finish_reason: 'length' }] }), 'output_limit'],
    [sse(prefix, { choices: [{ finish_reason: 'tool_calls' }] }), 'rejected'],
  ]) {
    const sequence = load(async () => response(wire)).streamGateway(config, message)
    assert.deepEqual(await sequence.next(), { value: 'partial', done: false })
    await assert.rejects(sequence.next(), e => e.code === code && !e.message.includes(fixtureKey))
  }
})

test('timeout and caller stop abort the provider request without exposing internals', async () => {
  let attempts = 0
  const g = load(async (_, init) => {
    attempts++
    return new Promise((resolve, reject) => init.signal.addEventListener('abort', () => reject(new Error(fixtureKey)), { once: true }))
  })
  const config = { provider: 'openai', model: 'fixture', apiKey: fixtureKey, timeoutMs: 100 }
  await assert.rejects(collect(g.streamGateway(config, message)), e => e.code === 'timeout' && !e.message.includes(fixtureKey))
  const controller = new AbortController()
  const pending = collect(g.streamGateway(config, message, controller.signal))
  controller.abort()
  await assert.rejects(pending, { code: 'cancelled' })
  await assert.rejects(collect(g.streamGateway(config, message, controller.signal)), { code: 'cancelled' })
  assert.equal(attempts, 2)
})
