const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const vm = require('node:vm')
const ts = require('typescript')

const exportsForLoad = {}
const code = ts.transpileModule(fs.readFileSync('lib/portal-load.ts', 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText
vm.runInNewContext(code, { exports: exportsForLoad, AbortController, setTimeout, clearTimeout })
const { withPortalLoadDeadline } = exportsForLoad

test('a failed response cannot complete after the timeout and a fresh retry can succeed', async () => {
  let firstSignal
  let completeFirst
  const first = withPortalLoadDeadline(signal => {
    firstSignal = signal
    return new Promise(resolve => { completeFirst = resolve })
  }, 5)
  await assert.rejects(first, /taking longer/)
  assert.equal(firstSignal.aborted, true)
  completeFirst('old rows')
  assert.equal(await withPortalLoadDeadline(signal => Promise.resolve(signal.aborted ? 'aborted' : 'fresh rows')), 'fresh rows')
})

test('a true empty result is successful and transport rejections stay errors', async () => {
  const rows = []
  assert.equal(await withPortalLoadDeadline(() => Promise.resolve(rows)), rows)
  await assert.rejects(withPortalLoadDeadline(() => Promise.reject(new Error('Disconnected'))), /Disconnected/)
})

test('document pages wait for fresh lists rather than exposing cached rows with actions', () => {
  for (const kind of ['quotations', 'invoices', 'sow', 'agreements']) {
    const source = fs.readFileSync(`app/(dashboard)/documents/${kind}/page.tsx`, 'utf8')
    assert.doesNotMatch(source, /getCachedData/)
    assert.match(source, /if \(previewSourceState !== 'ready'\) return/)
    assert.match(source, /if \(!active \|\| request !== requestId\) return/)
    assert.ok(source.indexOf("if (previewSourceState !== 'ready') return") < source.indexOf('<DataTable'))
  }
})

test('AI Hub count and Prompt Library use the same active prompt scope', () => {
  for (const page of ['app/(dashboard)/ai-hub/page.tsx', 'app/(dashboard)/ai-hub/prompts/page.tsx']) {
    const source = fs.readFileSync(page, 'utf8')
    assert.match(source, /from\('ai_prompts'\).*\.eq\('status', AI_PROMPT_LIBRARY_STATUS\)/)
  }
})
