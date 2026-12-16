const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const vm = require('node:vm')
const ts = require('typescript')

function load(path, imports = {}) {
  const exports = {}
  const code = ts.transpileModule(fs.readFileSync(path, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText
  vm.runInNewContext(code, { exports, require: name => imports[name] })
  return exports
}
const directory = load('lib/team-directory.ts')
const { employeeDirectory } = directory

test('client logins with default Employee roles, changed emails and legacy accounts stay out of the roster', () => {
  const profiles = [
    { id: 'owner', role: 'Founder' },
    { id: 'login', email: 'changed@example.test', role: 'Employee' },
    { id: 'old', email: 'Client@example.test', role: 'Employee' },
    { id: 'explicit', role: ' Client ' },
  ]
  const accounts = [
    { id: 'a', auth_user_id: 'login', email: 'previous@example.test', status: 'inactive' },
    { id: 'b', email: ' client@EXAMPLE.test ' },
  ]
  const members = [
    { id: 'imported', profile_id: 'login', name: 'Account' },
    { id: 'other', email: 'client@example.test', name: 'Other' },
    { id: 'new', name: 'Staff', role: 'Developer' },
  ]
  assert.deepEqual(Array.from(employeeDirectory(profiles, members, accounts), m => m.id), ['owner', 'new'])
})

test('real employee records merge once by profile reference or normalized email and preserve member permissions', () => {
  const profiles = [
    { id: 'one', email: 'one@example.test', role: 'Employee', settings: { private: true } },
    { id: 'two', email: 'two@example.test', role: 'Manager' },
  ]
  const members = [
    { id: 'legacy-one', profile_id: 'one', email: 'other@example.test', name: 'One' },
    { id: 'legacy-two', email: ' TWO@example.test ', name: 'Two', permissions: ['projects'] },
  ]
  const staff = employeeDirectory(profiles, members, [])
  assert.deepEqual(Array.from(staff, m => m.team_member_id), ['legacy-one', 'legacy-two'])
  assert.equal(staff[1].permissions[0], 'projects')
  assert.equal('settings' in staff[0], false)
})

test('the team endpoint checks access, handles capped results and never falls back to unfiltered profiles', async () => {
  let permissionNeeded = 'team:read'
  let allowed = false
  let failure = false
  let calls = 0
  const tables = {
    profiles: [{ id: 'owner', role: 'Founder' }, { id: 'client', role: 'Employee' }],
    team_members: [],
    client_accounts: [{ id: 'first' }, { id: 'second', auth_user_id: 'client', email: 'private@example.test' }],
  }
  const { GET } = load('app/api/team/route.ts', {
    '@/lib/team-directory': directory,
    'next/server': { NextResponse: { json: (body, opts) => ({ body, status: opts.status ?? 200, headers: opts.headers }) } },
    '@/lib/ads/server-guard': {
      authenticateStaffRequest: async (_, permission) => {
        assert.equal(permission, permissionNeeded)
        return allowed ? { user: { id: 'owner' } } : { errorResponse: { status: 403 } }
      },
      supabaseAdmin: { from(table) {
        calls++
        const rows = tables[table]
        return {
          select() { return this }, order() { return this },
          async range(start) {
            if (failure && table === 'client_accounts') return { error: new Error('Unavailable') }
            return { data: rows.slice(start, start + 1), count: rows.length }
          },
        }
      } },
    },
  })
  assert.equal((await GET({})).status, 403)
  assert.equal(calls, 0)
  allowed = true
  const result = await GET({})
  assert.equal(result.status, 200)
  assert.match(result.headers['Cache-Control'], /no-store/)
  assert.deepEqual(Array.from(result.body.team, t => t.id), ['owner'])
  assert.doesNotMatch(JSON.stringify(result.body), /private@example/)
  permissionNeeded = 'projects:read'
  const projects = { nextUrl: new URL('https://portal.test/api/team?scope=projects') }
  const roster = await GET(projects)
  assert.deepEqual(Array.from(roster.body.team, t => t.id), ['owner'])
  assert.equal(roster.body.team[0].team_member_id, null)
  assert.equal('email' in roster.body.team[0], false)
  tables.team_members.push({ id: 'real', profile_id: 'owner' }, { id: 'invited', profile_id: 'client' })
  const linked = await GET(projects)
  assert.deepEqual(Array.from(linked.body.team, t => t.team_member_id), ['real'])
  failure = true
  assert.equal((await GET(projects)).status, 503)
  permissionNeeded = 'team:read'
  const failed = await GET({})
  assert.equal(failed.status, 503)
  assert.ok(!failed.body.team)
})
