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
const permissions = load('lib/permissions.ts')
const search = load('lib/global-search.ts', { require: () => permissions })

test('search highlights punctuation literally and checks each module read permission', () => {
  assert.deepEqual(Array.from(search.highlightParts('Website (A+B) launch', '(a+b)')), ['Website ', '(A+B)', ' launch'])
  assert.deepEqual(Array.from(search.highlightParts('News [x', '[x')), ['News ', '[x', ''])
  assert.equal(search.searchPattern('20%_test'), '%20\\%\\_test%')
  assert.deepEqual(Array.from(search.sourcesForPermissions(['support:read', 'crm:update']), s => s.table), ['client_notifications'])
})

test('search refuses signed-out sessions without making any database query', async () => {
  const { GET } = load('app/api/search/route.ts', {
    require: name => name === 'next/server' ? { NextResponse: { json: (body, opts) => ({ body, opts }) } } :
      name === '@supabase/supabase-js' ? { createClient: () => assert.fail('searched database while signed out') } :
      name === '@/lib/ads/server-guard' ? { authenticateStaffRequest: async () => ({ user: null, errorResponse: { status: 401 } }) } : search,
  })
  const response = await GET({})
  assert.equal(response.opts.status, 401)
  assert.equal(response.opts.headers['Cache-Control'], 'private, no-store')
})

test('staff search uses their own access token, and never queries an unauthorized module', async () => {
  const tables = []
  const query = {
    select: () => query, eq: () => query, neq: () => query,
    ilike: () => query,
    limit: async () => ({ data: [{ id: '1', title: 'Ticket', message: 'Issue fixed' }], error: null }),
  }
  const { GET } = load('app/api/search/route.ts', {
    process: { env: { NEXT_PUBLIC_SUPABASE_ANON_KEY: 'anon' } },
    require: name => name === 'next/server' ? { NextResponse: { json: (body, opts) => ({ body, opts }) } } :
      name === '@supabase/supabase-js' ? { createClient: (url, key, opts) => {
        assert.equal(key, 'anon')
        assert.equal(opts.global.headers.Authorization, 'Bearer staff-token')
        return { from: name => { tables.push(name); return query } }
      }} : name === '@/lib/ads/server-guard' ? {
        supabaseEndpoint: 'https://example.supabase.co',
        authenticateStaffRequest: async () => ({ user: { permissions: ['support:read'] }, accessToken: 'staff-token' }),
      } : search,
  })
  const response = await GET({ nextUrl: { searchParams: new URLSearchParams('q=Ticket') } })
  assert.deepEqual([...new Set(tables)], ['client_notifications'])
  assert.deepEqual(Object.keys(response.body.results), ['Support Tickets'])
  assert.equal(response.body.results['Support Tickets'].length, 1)
})

test('confirmed writes reject database errors and writes that affected no visible row', () => {
  const { requireSavedRow } = load('lib/confirmed-write.ts')
  assert.throws(() => requireSavedRow({ data: null, error: null }), /No change was saved/)
  assert.throws(() => requireSavedRow({ data: null, error: { message: 'Permission denied' } }), /Permission denied/)
  assert.equal(requireSavedRow({ data: { id: 'test-id' }, error: null }).id, 'test-id')
})

test('only acknowledged notifications are updated in the browser', async () => {
  const { markClientNotificationsRead } = load('lib/client-notification-mutations.ts', {
    fetch: async () => ({ ok: true, json: async () => ({ confirmedIds: ['a', 'unrequested'] }) }),
  })
  const confirmed = []
  await assert.rejects(markClientNotificationsRead(['a','b'], ids => confirmed.push(...ids)), /Some notifications/)
  assert.deepEqual(confirmed, ['a'])
})

test('project notifications use the linked CRM ID and never fall back to a display name', async () => {
  const { requireSavedRow } = load('lib/confirmed-write.ts')
  const { saveProjectNotification } = load('lib/project-notifications.ts', { require: () => ({ requireSavedRow }) })
  const saved = []
  let clientId = 'owner-a'
  const projects = { select: () => projects, eq: () => projects, maybeSingle: async () => ({ data: { client_id: clientId }, error: null }) }
  const notifications = {
    insert: row => { saved.push(row); return notifications },
    select: () => notifications,
    maybeSingle: async () => ({ data: { id: 'note' }, error: null }),
  }
  const db = { from: table => table === 'projects' ? projects : notifications }
  assert.equal(await saveProjectNotification(db, 'project-a', 'Title', 'Body'), 'owner-a')
  assert.equal(saved[0].project_id, 'project-a')
  assert.equal(saved[0].client_id, 'owner-a')
  clientId = null
  await assert.rejects(saveProjectNotification(db, 'project-b', 'Title', 'Body'), /Link this project/)
  assert.equal(saved.length, 1)
})
