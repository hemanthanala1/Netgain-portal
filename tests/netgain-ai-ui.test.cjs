const fs = require('node:fs')
const vm = require('node:vm')
const assert = require('node:assert/strict')
const { test } = require('node:test')
const ts = require('typescript')

const transportSource = fs.readFileSync('components/netgain-ai/transport.ts', 'utf8')
const transport = ts.transpileModule(transportSource, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText
const exportsMock = {}
vm.runInNewContext(transport, {
  exports: exportsMock,
  require: () => ({ supabase: {} }),
  TextDecoder, Error, AbortSignal,
})
const { readChatEvents } = exportsMock

async function collect(stream) {
  const items = []
  for await (const item of stream) items.push(item)
  return items
}

function chunkedResponse(events, sizes = [2, 3, 1, 5]) {
  const encoded = new TextEncoder().encode(events.map(event => JSON.stringify(event)).join('\n'))
  let offset = 0
  let index = 0
  return new Response(new ReadableStream({
    pull(controller) {
      if (offset >= encoded.length) {
        controller.close()
        return
      }
      const next = Math.min(offset + sizes[index++ % sizes.length], encoded.length)
      controller.enqueue(encoded.slice(offset, next))
      offset = next
    },
  }))
}

test('chat parses split NDJSON and preserves multibyte text, including a final line without a newline', async () => {
  const events = await collect(readChatEvents(chunkedResponse([
    { type: 'start', conversationId: 'test-chat' },
    { type: 'delta', text: 'Hello ₹ నమస్కారం' },
    { type: 'done' },
  ])))
  assert.equal(events[0].conversationId, 'test-chat')
  assert.equal(events[1].text, 'Hello ₹ నమస్కారం')
  assert.equal(events[2].type, 'done')
})

test('CRM result cards accept only a link matching the exact internal record ID', async () => {
  const safe = { id: 'safe-id', title: 'Safe', link: '/crm/safe-id' }
  const [event] = await collect(readChatEvents(chunkedResponse([
    { type: 'tool-result', tool: 'crm.search', items: [
      safe,
      { id: 'wrong', title: 'Wrong record', link: '/crm/different-id' },
      { id: 'bad', title: 'Traversal', link: '/crm/../bad' },
      { id: 'external', title: 'External', link: 'https://fixture.invalid/' },
    ] },
    { type: 'done' },
  ])))
  assert.equal(JSON.stringify(event.items), JSON.stringify([safe]))
})

test('a truncated or malformed chat stream is not reported as successful', async () => {
  await assert.rejects(() => collect(readChatEvents(chunkedResponse([{ type: 'delta', text: 'partial' }]))), /stopped before/)
  await assert.rejects(() => collect(readChatEvents(new Response('not NDJSON\n'))), /unreadable response/)
})
