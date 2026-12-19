const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const vm = require('node:vm')
const ts = require('typescript')

function load(path, deps = {}) {
  const exports = {}
  const code = ts.transpileModule(fs.readFileSync(path, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText
  vm.runInNewContext(code, { exports, URLSearchParams, require: name => {
    assert.ok(Object.hasOwn(deps, name), 'unexpected dependency ' + name)
    return deps[name]
  } })
  return exports
}

const routes = load('lib/admin-document-preview.ts')
const paths = {
  Quotation: '/documents/quotations',
  Invoice: '/documents/invoices',
  SOW: '/documents/sow',
  Agreement: '/documents/agreements',
  PRD: '/prd',
  Marketing: '/marketing',
}

test('every Vault type links to the canonical page with its exact encoded row ID', () => {
  const id = 'invoice & / same?mode=edit#demo'
  for (const [type, path] of Object.entries(paths)) {
    const link = new URL(routes.adminDocumentPreviewHref(type, id), 'https://example.test')
    assert.equal(link.pathname, path)
    assert.equal(link.searchParams.get(routes.ADMIN_DOCUMENT_PREVIEW_PARAM), id)
    assert.equal([...link.searchParams].length, 1)
  }
  assert.equal(routes.findAdminPreviewDocument([{ id: '001' }], '1'), undefined)
})

test('deep links wait for fresh rows, use the native handler once, and fail closed', () => {
  let id = 'a'
  const ref = { current: null }
  const opened = []
  const errors = []
  const { useAdminDocumentPreview } = load('hooks/use-admin-document-preview.ts', {
    'react': { useRef: () => ref, useEffectEvent: fn => fn, useEffect: fn => fn() },
    'next/navigation': { useSearchParams: () => ({ get: () => id }) },
    '@/hooks/use-toast': { useToast: () => ({ toast: err => errors.push(err.title) }) },
    '@/lib/admin-document-preview': routes,
  })
  const stale = { id: 'a', total: 10, template: 'old' }
  const actual = { id: 'a', total: 12000, template: 'tpl_saved' }
  const open = item => opened.push(item)
  useAdminDocumentPreview([stale], 'loading', open)
  assert.deepEqual(opened, [])
  useAdminDocumentPreview([actual], 'ready', open)
  useAdminDocumentPreview([actual], 'ready', open)
  assert.deepEqual(opened, [actual])
  id = 'b'
  useAdminDocumentPreview([{ id }], 'error', open)
  const retried = { id, template: 'retry' }
  useAdminDocumentPreview([retried], 'loading', open)
  useAdminDocumentPreview([retried], 'ready', open)
  id = 'missing'
  useAdminDocumentPreview([actual], 'ready', open)
  assert.deepEqual(errors, ['Could not load the document', 'Document not found'])
  assert.deepEqual(opened, [actual, retried])
})

test('Vault has no alternate current PDF generator and uses the same handlers as the category pages', () => {
  const vault = fs.readFileSync('app/(dashboard)/documents/vault/page.tsx', 'utf8')
  assert.match(vault, /adminDocumentPreviewHref\(doc.type, doc.id\)/)
  assert.match(vault, /adminDocumentPreviewHref\(selectedDoc.type, selectedDoc.id\)/)
  assert.doesNotMatch(vault, /downloadQuotation|downloadInvoice|downloadSow|downloadAgreement|downloadPrd|downloadMarketing/)
  assert.match(vault, /buildPdfPayload\(v.document_type, v.document_data/)
  for (const path of Object.values(paths).slice(0, 4)) {
    const page = fs.readFileSync(`app/(dashboard)${path}/page.tsx`, 'utf8')
    assert.match(page, /useAdminDocumentPreview\(\w+, previewSourceState, handlePreview\)/)
    assert.match(page, /renderUploadedTemplate\(/)
  }
  for (const path of Object.values(paths).slice(4)) {
    const page = fs.readFileSync(`app/(dashboard)${path}/page.tsx`, 'utf8')
    assert.match(page, /useAdminDocumentPreview\(/)
    assert.match(page, /setActiveTab\('documents'\)/)
    assert.match(page, /h.canDownload && \(h.downloadUrl \|\| h.file_path\)/)
  }
})
