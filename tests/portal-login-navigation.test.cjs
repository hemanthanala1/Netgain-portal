const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const vm = require('node:vm')
const ts = require('typescript')

function load(request) {
  const visited = []
  const storage = new Map([['netgain_client_session', 'previous-client']])
  const exports = {}
  const window = {
    location: { replace: path => visited.push(path) },
    localStorage: {
      removeItem: key => storage.delete(key),
      setItem: (key, value) => storage.set(key, value),
    },
  }
  const code = ts.transpileModule(fs.readFileSync('lib/portal-login-navigation.ts', 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText
  vm.runInNewContext(code, { exports, window, fetch: request })
  return { api: exports, visited, storage, window }
}

const signal = () => new AbortController().signal

test('login uses a new document even if storage is disabled', () => {
  const { api, window, visited } = load(() => { throw new Error('unexpected request') })
  window.localStorage.setItem = () => { throw new Error('storage disabled') }
  api.setClientPortalHint({ id: 'client-account' })
  api.openPortalDashboard('client')
  api.openPortalDashboard('staff')
  assert.deepEqual(visited, ['/client/dashboard', '/dashboard'])
})

test('staff transition clears the previous client cookie before discarding the hint', async () => {
  let done
  const { api, storage } = load((path, init) => {
    assert.equal(path, '/api/client/login')
    assert.equal(init.method, 'DELETE')
    return new Promise(resolve => { done = resolve })
  })
  const pending = api.clearClientPortalSession()
  assert.equal(storage.has('netgain_client_session'), true)
  done({ ok: true })
  await pending
  assert.equal(storage.has('netgain_client_session'), false)
  await assert.rejects(load(async () => ({ ok: false })).api.clearClientPortalSession(), /Could not switch/)
})

test('a temporary profile failure retries without signing out the client', async () => {
  let calls = 0
  const { api } = load(async () => {
    if (++calls === 1) return { status: 503, ok: false }
    return { status: 200, ok: true, json: async () => ({ session: { id: 'a', clientId: 'b' } }) }
  })
  const result = await api.readClientPortalSession(signal())
  assert.equal(result.status, 'verified')
  assert.equal(result.session.clientId, 'b')
  assert.equal(calls, 2)
})

test('401/403 are definitive; network failure and cancellation never masquerade as logout', async () => {
  for (const status of [401, 403]) {
    let calls = 0
    const { api } = load(async () => { calls++; return { status, ok: false } })
    assert.equal((await api.readClientPortalSession(signal())).status, 'signed-out')
    assert.equal(calls, 1)
  }
  let calls = 0
  const { api } = load(async () => { calls++; throw new Error('offline') })
  assert.equal((await api.readClientPortalSession(signal())).status, 'unavailable')
  assert.equal(calls, 2)
  const controller = new AbortController()
  controller.abort()
  assert.equal((await api.readClientPortalSession(controller.signal)).status, 'unavailable')
  assert.equal(calls, 2)
})

test('both sign-in pages use the fresh cookie-aware navigation, with no dashboard prefetch', () => {
  for (const path of ['app/(auth)/login/page.tsx', 'app/client/login/page.tsx']) {
    const code = fs.readFileSync(path, 'utf8')
    assert.doesNotMatch(code, /router\.(?:prefetch|replace)\(/)
    assert.match(code, /openPortalDashboard\(/)
  }
})

test('public landing page links only to client sign-in without staff login or credential handling', () => {
  const code = fs.readFileSync('app/page.tsx', 'utf8')
  assert.ok(code.includes('href="/client/login" prefetch={false}'), 'missing client sign-in link: /client/login')
  assert.doesNotMatch(code, /href=["']\/login["']/)
  assert.doesNotMatch(code, /staff sign-in|staff login|team sign-in|team members/i)
  assert.doesNotMatch(code, /signInWithPassword|openPortalDashboard|\/api\/client\/login|<form\b/)
})
