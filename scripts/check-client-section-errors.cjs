const fs = require('node:fs')
const vm = require('node:vm')
const assert = require('node:assert/strict')
const ts = require('typescript')

const exportsObject = {}
let response
const code = ts.transpileModule(fs.readFileSync('lib/client-portal-fetch.ts', 'utf8'), {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
}).outputText
vm.runInNewContext(code, { exports: exportsObject, fetch: async () => {
  if (response instanceof Error) throw response
  return response
} })

async function main() {
  for (const status of [401, 403, 500, 503]) {
    response = { ok: false, status, json: async () => ({ data: [] }) }
    assert.ok((await exportsObject.fetchPortalSection('/section')).error)
  }
  response = new Error('Network failure')
  assert.ok((await exportsObject.fetchPortalSection('/section')).error)
  response = { ok: true, json: async () => { throw new Error('Invalid JSON') } }
  assert.ok((await exportsObject.fetchPortalSection('/section')).error)
  response = { ok: true, json: async () => ({ data: [] }) }
  const empty = await exportsObject.fetchPortalSection('/section')
  assert.equal(empty.error, undefined)
  assert.equal(empty.data.length, 0)
  response = { ok: true, json: async () => ({ data: [{ id: 'restored' }] }) }
  assert.equal((await exportsObject.fetchPortalSection('/section')).data[0].id, 'restored')
  console.log('Section failure checks passed: HTTP errors, network failure, invalid JSON, valid empty data and retry recovery.')
}
main().catch(error => { console.error(error); process.exitCode = 1 })
