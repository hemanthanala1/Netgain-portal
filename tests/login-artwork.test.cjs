const assert = require('node:assert/strict')
const fs = require('node:fs')
const { test } = require('node:test')
const vm = require('node:vm')
const ts = require('typescript')

test('the login background is served signed out without opening staff pages', () => {
  const proxy = fs.readFileSync('proxy.ts', 'utf8')
  const exports = {}
  const response = {
    next: () => ({ kind: 'next' }),
    redirect: url => ({ kind: 'redirect', path: url.pathname }),
  }
  vm.runInNewContext(ts.transpileModule(proxy, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText, {
    exports, URL, process: { env: { NEXT_PUBLIC_SUPABASE_URL: 'https://example.supabase.co' } },
    require: mod => mod === 'next/server' ? { NextResponse: response } : mod === './lib/workspace-throttle'
      ? { createBurstLimit: () => () => true } : require(mod),
  })
  function request(path, clientCookie) {
    const url = new URL(path, 'https://example.test')
    return { nextUrl: url, url: url.href, cookies: { getAll: () => [], get: key => clientCookie && key === 'nbos_client_token' ? { value: 'client-test' } : undefined } }
  }
  for (const clientCookie of [false, true]) {
    assert.equal(exports.proxy(request('/netgain-landscape.webp', clientCookie)).kind, 'next')
    assert.equal(exports.proxy(request('/dashboard', clientCookie)).kind, 'redirect')
    assert.equal(exports.proxy(request('/', clientCookie)).kind, 'next')
  }
  assert.equal(exports.proxy(request('/?source=pwa', false)).kind, 'next')
  assert.deepEqual(exports.proxy(request('/?source=pwa', true)), { kind: 'redirect', path: '/client/dashboard' })
  const asset = fs.readFileSync('public/netgain-landscape.webp')
  assert.equal(asset.toString('ascii', 0, 4), 'RIFF')
  assert.equal(asset.toString('ascii', 8, 12), 'WEBP')
})
