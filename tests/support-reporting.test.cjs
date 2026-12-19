const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const vm = require('node:vm')
const ts = require('typescript')

const load = file => fs.readFileSync(file, 'utf8')
const exportsObject = {}
vm.runInNewContext(ts.transpileModule(load('lib/support.ts'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText, { exports: exportsObject })
const { finished, clientFor, supportKeysForClient } = exportsObject

test('closed and resolved requests stay done even if unread', () => {
  const tickets = [
    { client_id: 'admin', status: 'open' },
    { client_id: 'One Test Company', status: ' RESOLVED ', is_read: false },
    { client_id: 'Other Test Company', status: 'closed', is_read: false },
  ]
  const canonical = tickets.filter(ticket => ticket.client_id !== 'admin')
  assert.equal(canonical.filter(ticket => !finished(ticket)).length, 0)
  assert.equal(canonical.filter(finished).length, 2)
  assert.equal(finished({ status: 'waiting_for_client', is_read: true }), false)
})

test('legacy CRM names resolve only when unambiguous; canonical ID wins', () => {
  const directory = { clients: [
    { id: 'one', name: 'Same Name', business: 'One Test Company', email: 'one@example.invalid' },
    { id: 'two', name: 'Same Name', business: 'one', email: 'two@example.invalid' },
  ] }
  assert.equal(clientFor({ client_id: 'ONE Test Company' }, directory)?.id, 'one')
  assert.equal(clientFor({ client_id: 'one' }, directory)?.id, 'one')
  assert.equal(clientFor({ client_id: 'Same Name' }, directory), undefined)
  assert.equal(clientFor({ client_id: 'admin' }, directory), undefined)
  assert.deepEqual(Array.from(supportKeysForClient('one', directory)), ['one', 'One Test Company', 'one@example.invalid'])
  assert.deepEqual(Array.from(supportKeysForClient('two', directory)), ['two', 'two@example.invalid'])
})

test('overview and reports source client tickets, not notification mirrors', () => {
  const overview = load('app/(dashboard)/dashboard/page.tsx')
  const reports = load('app/(dashboard)/reports/page.tsx')
  for (const source of [overview, reports]) {
    assert.match(source, /\.eq\('type', 'support'\)\.neq\('client_id', 'admin'\)/)
    assert.match(source, /=> !finished\(t\)/)
  }
  assert.match(overview, /const supportTickets = openSupportList\.length\n/)
  assert.match(overview, /from\('system_activities'\)\.select\('id, user_name,/)
  assert.match(overview, /computedActivities = systemLogs\.map/)
  assert.match(load('components/ui/activity-feed.tsx'), /Latest 50 recorded system events/)
})
