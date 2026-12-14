const assert = require('node:assert/strict')
const { test } = require('node:test')
const fs = require('node:fs')
const vm = require('node:vm')
const ts = require('typescript')

function cache() {
  const exports = {}
  let now = Date.now()
  class Clock extends Date { static now() { return now } }
  const code = ts.transpileModule(fs.readFileSync('lib/pdf-render-cache.ts', 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText
  vm.runInNewContext(code, { exports, require, Date: Clock })
  return { pdf: exports.cachedPdf, tick: ms => { now += ms } }
}

test('identical requests share work and bytes, while document and design changes re-render', async () => {
  const { pdf, tick } = cache()
  let count = 0
  const render = async () => Buffer.from(String(++count))
  const base = { docNumber: 'INV-01', grandTotal: 123 }
  const first = () => pdf({ ...base }, 'design', render)
  const [a, b] = await Promise.all([first(), first()])
  assert.equal(a, b)
  assert.equal(await first(), a)
  for (const edit of [{ grandTotal: 124 }, { companyName: 'Other' }, { signatureDetails: { verificationId: 'verified' } },
    { paidAt: '2026-12-01' }, { bankSettings: { upiId: 'new' } }]) {
    assert.notEqual(await pdf({ ...base, ...edit }, 'design', render), a)
  }
  assert.notEqual(await pdf(base, 'updated', render), a)
  tick(121000)
  assert.notEqual(await first(), a)
  assert.equal(count, 8)
})

test('failed, empty and oversized renders can be retried', async () => {
  const { pdf } = cache()
  const run = fn => pdf('draft', undefined, fn)
  await assert.rejects(run(async () => { throw Error('temporary') }), /temporary/)
  assert.equal((await run(async () => Buffer.alloc(0))).length, 0)
  await run(async () => Buffer.alloc(17 * 1024 * 1024))
  assert.equal((await run(async () => Buffer.from('ok'))).toString(), 'ok')
})

test('least recently used PDFs are evicted by byte budget', async () => {
  const { pdf } = cache()
  const render = async () => Buffer.alloc(6 * 1024 * 1024)
  const a = await pdf('one', '', render)
  const b = await pdf('two', '', render)
  assert.equal(await pdf('one', '', render), a)
  await pdf('three', '', render)
  assert.notEqual(await pdf('two', '', render), b)
})
