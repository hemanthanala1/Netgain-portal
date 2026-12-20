const assert = require('node:assert/strict')
const { test } = require('node:test')
const fs = require('node:fs')
const vm = require('node:vm')
const ts = require('typescript')

function load(path, globals = {}) {
  const exports = {}
  const code = ts.transpileModule(fs.readFileSync(path, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText
  vm.runInNewContext(code, { exports, ...globals })
  return exports
}

test('notification updates batch correctly and only confirm successful responses', async () => {
  const requests = []
  const confirmed = []
  const { markClientNotificationsRead } = load('lib/client-notification-mutations.ts', {
    fetch: async (_, init) => {
      assert.equal(init.method, 'PATCH')
      requests.push(JSON.parse(init.body).ids)
      return { ok: requests.length === 1, json: async () => ({ confirmedIds: requests.at(-1) }) }
    },
  })
  const ids = Array.from({ length: 501 }, (_, i) => String(i))
  await assert.rejects(markClientNotificationsRead([...ids, '0'], batch => confirmed.push(...batch)), /could not/)
  assert.deepEqual(requests.map(batch => batch.length), [500, 1])
  assert.equal(confirmed.length, 500)
  assert.equal(confirmed.includes('500'), false)
})

test('Vault confirmations are scoped to both document type and ID', async () => {
  const { confirmVaultMutations, vaultDocKey } = load('lib/vault-mutations.ts')
  const quote = { type: 'Quotation', id: '1' }
  const invoice = { type: 'Invoice', id: '1' }
  const agreement = { type: 'Agreement', id: '1' }
  const applied = await confirmVaultMutations([quote, invoice, agreement], async type => {
    if (type === 'Agreement') throw new Error('database unavailable')
    return type === 'Invoice' ? [] : [{ id: 1 }, { id: 'not-selected' }]
  })
  assert.deepEqual(Array.from(applied), [vaultDocKey(quote)])
  assert.equal(applied.has(vaultDocKey(invoice)), false)
  assert.equal(applied.has(vaultDocKey(agreement)), false)
})

test('a temporary CRM profile error is not translated into signed-out status', async () => {
  let result = { error: new Error('temporary database error'), data: null }
  const query = { select: () => query, eq: () => query, maybeSingle: () => Promise.resolve(result) }
  const { GET } = load('app/api/client/session/route.ts', { require: name => name === 'next/server'
    ? { NextResponse: { json: (body, opts) => ({ body, status: opts?.status ?? 200 }) } }
    : { authenticateClientRequest: async () => ({ session: { clientId: 'dummy' } }), supabaseAdmin: { from: () => query } }
  })
  assert.equal((await GET({})).status, 503)
  result = { data: null, error: null }
  assert.equal((await GET({})).status, 403)
})

test('manifest lists real icon dimensions and only static push/PWA assets are public', () => {
  const manifest = JSON.parse(fs.readFileSync('public/manifest.json', 'utf8'))
  const proxy = fs.readFileSync('proxy.ts', 'utf8')
  const sw = fs.readFileSync('public/sw.js', 'utf8')
  assert.equal(manifest.display, 'standalone')
  assert.match(sw, /addEventListener\('fetch'/)
  for (const icon of manifest.icons) {
    const bytes = fs.readFileSync('public' + icon.src)
    assert.equal(bytes.readUInt32BE(16) + 'x' + bytes.readUInt32BE(20), icon.sizes)
    assert.ok(proxy.includes(`'${icon.src}'`), `missing public icon allowlist in proxy.ts: ${icon.src}`)
  }
})

test('logout waits for the server response before leaving', () => {
  const code = fs.readFileSync('app/client/dashboard/page.tsx', 'utf8')
  const handler = code.slice(code.indexOf('const handleLogout'), code.indexOf('const navigationItems'))
  assert.match(handler, /await fetch\('\/api\/client\/login'/)
  assert.ok(handler.indexOf('if (!response.ok)') < handler.indexOf("window.location.replace('/client/login')"))
  assert.match(handler, /Could not sign out/)
})
