const assert = require('node:assert/strict')
const test = require('node:test')
const fs = require('node:fs')
const vm = require('node:vm')
const ts = require('typescript')

function load(file, globals = {}) {
  const exports = {}
  const code = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText
  vm.runInNewContext(code, { exports, ...globals })
  return exports
}

const support = load('lib/support.ts')

test('both sides see active conversations, with the correct person prompted to reply', () => {
  for (const status of [undefined, 'open', 'assigned', 'in_progress', 'testing', 'waiting_for_team', 'waiting_for_client']) {
    const ticket = { status }
    assert.equal(support.finished(ticket), false)
    assert.equal(support.needsReply(ticket, false), status === 'waiting_for_client')
    assert.equal(support.needsReply(ticket, true), [undefined, 'open', 'waiting_for_team'].includes(status))
    assert.ok(!support.statusLabel(ticket, false).includes('_'))
  }
  for (const status of ['Closed', 'resolved']) {
    assert.ok(support.finished({ status }))
    for (const admin of [false, true]) assert.ok(!support.needsReply({ status }, admin))
  }
})

test('assignment changes do not reopen requests or erase a pending reply', () => {
  assert.equal(support.assignmentStatus({ status: 'open' }, true), 'assigned')
  assert.equal(support.assignmentStatus({ status: 'assigned' }, false), 'open')
  for (const status of ['closed', 'resolved', 'waiting_for_client', 'waiting_for_team', 'testing', 'in_progress']) {
    for (const assigned of [false, true]) assert.equal(support.assignmentStatus({ status }, assigned), status)
  }
})

test('recent activity comes first without mutating the notification list', () => {
  const rows = [{ id: 'newer', created_at: '2026-02-01' }, { id: 'older', created_at: '2026-01-01', updated_at: '2026-03-01' }]
  assert.equal(support.sortedTickets(rows)[0].id, 'older')
  assert.equal(rows[0].id, 'newer')
})

test('CRM aliases are only resolved for a unique owner', () => {
  const directory = { clients: [{ id: 'a', business: 'North Bakery', name: 'Sam' }, { id: 'b', name: 'Sam' }] }
  assert.equal(support.clientLabel({ client_id: 'a' }, directory), 'North Bakery')
  assert.equal(support.clientFor({ client_id: ' NORTH bakery ' }, directory).id, 'a')
  assert.equal(support.clientFor({ client_id: 'Sam' }, directory), undefined)
})

test('support file links allow internal downloads and older HTTPS links only', () => {
  assert.ok(support.validFileLink('/api/project-files/download?path=p%2Ftest.pdf'))
  assert.ok(support.validFileLink('https://example.test/a.pdf'))
  for (const invalid of [null, 'javascript:alert(1)', '/other', '//example.test/file']) {
    assert.ok(!support.validFileLink(invalid))
  }
})

test('a lost response can be retried once without duplicates, cross-client matches or exposing internal activity', async () => {
  const rows = new Map()
  let clientId = 'a'
  const supabaseAdmin = {
    from(table) {
      assert.equal(table, 'client_notifications')
      const filters = {}
      return {
        async insert(row) {
          if (rows.has(row.id)) return { error: { code: '23505' } }
          rows.set(row.id, row)
          return { error: null }
        },
        select() { return this },
        eq(field, value) { filters[field] = value; return this },
        in(field, values) { filters[field] = values[0]; return this },
        async maybeSingle() {
          const data = [...rows.values()].find(row => Object.entries(filters).every(([k, v]) => row[k] === v))
          return { data, error: null }
        },
      }
    },
    async rpc() { return { data: { status: 'waiting_for_team', timeline: [{ notes: 'Staff only' }] } } },
  }
  const route = load('app/api/client/support/route.ts', {
    require: name => name === 'next/server' ?
      { NextResponse: { json: (body, options) => ({ body, status: options?.status || 200 }) } } : {
        authenticateClientRequest: async () => ({ session: { clientId, clientAccountId: 'account', name: 'A' } }),
        clientNotificationKeys: async id => [id], supabaseAdmin,
      },
  })
  const request = { action: 'create', requestId: '4e635652-dfb0-4da0-a8e2-53bb9da13965', title: 'Help', message: 'Details', requestType: 'general', priority: 'medium' }
  const send = (changes = {}) => route.POST({ json: async () => ({ ...request, ...changes }) })
  assert.equal((await send({ requestId: 'bad' })).status, 400)
  assert.equal((await send()).status, 200)
  assert.equal((await send()).body.replayed, true)
  assert.equal((await send({ message: 'Different details' })).status, 409)
  const result = await send({ action: 'reply', ticketId: request.requestId })
  assert.equal(result.body.status, 'waiting_for_team')
  assert.ok(!('timeline' in result.body))
  clientId = 'b'
  assert.equal((await send()).status, 409)
  assert.equal(rows.size, 1)
  assert.equal(rows.get(request.requestId).client_id, 'a')
})
