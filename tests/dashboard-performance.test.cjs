const assert = require('node:assert/strict')
const fs = require('node:fs')
const vm = require('node:vm')
const ts = require('typescript')

const source = fs.readFileSync('app/api/client/documents/route.ts', 'utf8')
const compiled = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText

async function main() {
  let authenticate = true
  const started = new Set()
  const release = {}
  const rows = {
    quotations: [{ id: 'q', client_id: 'client', published: true }],
    document_tokens: [
      { document_id: 'q', document_type: 'Quotation', token: 'valid' },
      { document_id: 'q', document_type: 'Invoice', token: 'wrong-type' },
    ],
    document_timeline: [{ document_id: 'q', document_type: 'Quotation', event: 'viewed' }],
  }
  const admin = {
    from(table) {
      const query = {
        select() { return query },
        eq() { return query },
        or() { return query },
        in() { return query },
        order() { return query },
        then(resolve) {
          started.add(table)
          const result = { data: rows[table] || [], error: null }
          if (table === 'document_tokens' || table === 'document_timeline') {
            return new Promise(done => { release[table] = () => done(result) }).then(resolve)
          }
          return Promise.resolve(result).then(resolve)
        },
      }
      return query
    },
  }
  const exports = {}
  vm.runInNewContext(compiled, {
    exports,
    require(name) {
      if (name === 'next/server') return { NextResponse: { json: (body, options) => ({ body, options }) } }
      return {
        supabaseAdmin: admin,
        authenticateClientRequest: async () => ({
          session: authenticate ? { clientId: 'client' } : null,
          errorResponse: { status: 401 },
        }),
      }
    },
  })
  const pendingResponse = exports.GET({})
  // Wait for promises to start, while deliberately holding both results.
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(started.has('document_tokens'), true)
  assert.equal(started.has('document_timeline'), true, 'history must start before token lookup resolves')
  release.document_tokens()
  release.document_timeline()
  const response = await pendingResponse
  assert.equal(response.body.tokens.data.length, 1)
  assert.equal(response.body.tokens.data[0].token, 'valid')
  assert.equal(response.body.timeline.data.length, 1)
  assert.equal(response.options.headers['Cache-Control'], 'private, no-store')

  authenticate = false
  started.clear()
  assert.equal((await exports.GET({})).status, 401)
  assert.equal(started.size, 0)

  const client = fs.readFileSync('app/client/dashboard/page.tsx', 'utf8')
  assert.equal(client.match(/readClientPortalSession<ClientPortalSession>\(/g)?.length, 1)
  const sessionReader = fs.readFileSync('lib/portal-login-navigation.ts', 'utf8')
  assert.equal(sessionReader.match(/fetch\('\/api\/client\/session'/g)?.length, 1)
  const core = client.slice(client.indexOf('const fetchCoreDocsAndProjects'), client.indexOf('const { data: settingsData'))
  assert.doesNotMatch(core, /fetchSharedSettings|\/api\/settings/)
  assert.match(client, /if \(!sessionReady \|\| !session\)/)
  assert.match(client, /const showCoreLoading = loading &&/)

  const adminPage = fs.readFileSync('app/(dashboard)/dashboard/page.tsx', 'utf8')
  assert.doesNotMatch(adminPage, /from\('project_requirements'\)/)
  assert.match(adminPage, /from\('meetings'\)\.select\('id, status, meeting_date, created_at'\)/)
  console.log('Dashboard checks passed: parallel document enrichment, private sessions, independent client settings, and leaner admin requests.')
}

main().catch(error => { console.error(error); process.exitCode = 1 })
