const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const vm = require('node:vm')
const ts = require('typescript')
const sharp = require('sharp')

function setup() {
  const store = new Map()
  const session = { clientAccountId: 'first' }
  const bucket = { public: false }
  const guard = {
    authenticateClientRequest: async () => session.clientAccountId ? { session } : { errorResponse: new Response(null, { status: 401 }) },
    supabaseAdmin: { storage: {
      getBucket: async () => ({ data: bucket }),
      from: () => ({
        upload: async (key, bytes) => { store.set(key, bytes); return {} },
        download: async key => store.has(key) ? { data: store.get(key) } : { error: { statusCode: '404' } },
        remove: async keys => { keys.forEach(key => store.delete(key)); return {} },
      }),
    } },
  }
  const imports = { 'next/server': { NextResponse: Response }, sharp: { default: sharp }, '@/lib/ads/server-guard': guard }
  const mod = {}
  const code = ts.transpileModule(fs.readFileSync('app/api/client/avatar/route.ts', 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText
  vm.runInNewContext(code, { exports: mod, Buffer, Response, Uint8Array, require: name => imports[name] })
  const call = (method, body) => mod[method](new Request('https://test.local/api/client/avatar?clientAccountId=first', {
    method, body, headers: body ? { 'content-length': String(body.length) } : {},
  }))
  return { session, store, bucket, call }
}

test('photo is re-encoded, scoped to the session and removable only by its owner', async () => {
  const { call, session, store } = setup()
  const png = await sharp({ create: { width: 35, height: 20, channels: 3, background: '#117733' } }).png().toBuffer()
  assert.equal((await call('POST', png)).status, 200)
  session.clientAccountId = 'second'
  assert.equal((await call('GET')).status, 204)
  await call('DELETE')
  assert.equal(store.size, 1)
  session.clientAccountId = 'first'
  const res = await call('GET')
  assert.match(res.headers.get('cache-control'), /no-store/)
  const meta = await sharp(Buffer.from(await res.arrayBuffer())).metadata()
  assert.deepEqual([meta.width, meta.height, meta.format], [320, 320, 'webp'])
  await call('DELETE')
  assert.equal(store.size, 0)
})

test('photo endpoint rejects invalid files, public storage and missing sessions', async () => {
  const { call, session, store, bucket } = setup()
  assert.equal((await call('POST', Buffer.from('invalid'))).status, 400)
  assert.equal((await call('POST', Buffer.alloc(3145729))).status, 413)
  bucket.public = true
  assert.equal((await call('GET')).status, 503)
  session.clientAccountId = null
  for (const method of ['GET', 'DELETE', 'POST']) assert.equal((await call(method)).status, 401)
  assert.equal(store.size, 0)
})
