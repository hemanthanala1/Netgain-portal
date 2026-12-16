const assert = require('node:assert/strict')
const { test } = require('node:test')
const fs = require('node:fs')
const vm = require('node:vm')
const ts = require('typescript')
function load(path, vars = {}) {
  const exports = {}
  vm.runInNewContext(ts.transpileModule(fs.readFileSync(path, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText, { exports, ...vars })
  return exports
}
const { documentStatus } = load('lib/document-status.ts')
const today = '2026-12-14'
test('publication controls access separately from the workflow label', () => {
  assert.equal(documentStatus('Quotation', { status: 'Sent', published: false }), 'draft')
  assert.equal(documentStatus('Quotation', { status: 'Viewed', published: true }), 'published')
  assert.equal(documentStatus('SOW', { status: 'draft', published: true, visibility_status: 'hidden' }), 'hidden')
  assert.equal(documentStatus('Invoice', { status: 'published', paid_at: '2026-12-10', due: '2026-12-01' }, false, today), 'paid')
  assert.equal(documentStatus('Agreement', { status: 'published', signed_at: '2026-12-10' }), 'signed')
  assert.equal(documentStatus('Quotation', { status: 'accepted', published: true }), 'approved')
  assert.equal(documentStatus('Quotation', { status: 'rejected', published: true }), 'rejected')
  assert.equal(documentStatus('Invoice', { status: 'archived', published: true }), 'archived')
})
test('an overdue label never overrides paid and unpaid drafts do not look due', () => {
  assert.equal(documentStatus('Invoice', { status: 'draft', due_date: today, published: true }, true, today), 'payment due')
  assert.equal(documentStatus('Invoice', { status: 'draft', due_date: '2026-12-13', published: true }, false, today), 'overdue')
  assert.equal(documentStatus('Invoice', { status: 'sent', due_date: '2026-12-13' }, false, today), 'draft')
})
test('staff opens do not count, and an external PDF updates only its first matching publication activity', async () => {
  const { recordServedDocumentPdf } = load('lib/document-pdf-activity.ts')
  const calls = []
  const db = { from(table) {
    calls.push(['from', table])
    return Object.fromEntries(['eq','is','or','update'].map(method => [method, function (...args) {
      calls.push([method, ...args])
      return this
    }]))
  }}
  const record = { id: 'test-doc', published_at: '2026-12-14T00:00:00.000Z' }
  await recordServedDocumentPdf(db, 'quotations', record, 'staff', false)
  await recordServedDocumentPdf(db, 'quotations', { ...record, viewed_at: today }, 'client', false)
  assert.equal(calls.length, 0)
  await recordServedDocumentPdf(db, 'quotations', record, 'client', true)
  assert.deepEqual(Object.keys(calls[1][1]), ['downloaded_at'])
  assert.ok(calls.some(([method, key, value]) => method === 'eq' && key === 'published_at' && value === record.published_at))
  assert.ok(calls.some(([method, key, value]) => method === 'is' && key === 'downloaded_at' && value === null))
})
test('the timeline distinguishes a signing link from a signature and a staff review from a PDF open', () => {
  const { buildDocumentTimeline } = load('lib/date-format.ts')
  const t = buildDocumentTimeline({ documentTimeline: [
    { event: 'signing_link_created', created_at: today },
    { event: 'internal_review', created_at: today },
    { event: 'viewed', created_at: today },
  ], viewed_at: today + 'T10:00:00Z' })
  assert.deepEqual(Array.from(t, x => x.action), ['PDF opened', 'Signing link created', 'Submitted for internal review'])
})
test('publishing and delivery do not overwrite paid or signed statuses across the admin pages', () => {
  for (const section of ['documents/quotations', 'documents/invoices', 'documents/sow', 'documents/agreements', 'marketing']) {
    const code = fs.readFileSync('app/(dashboard)/' + section + '/page.tsx', 'utf8')
    const publish = code.slice(code.indexOf('async function handlePublishAction')).split('\n  }')[0]
    assert.match(publish, /published: true/)
    assert.match(publish, /requireSavedRow/)
    assert.doesNotMatch(publish, /^\s+status:/m)
    assert.doesNotMatch(code, /updateStatus\(shareDoc.id, 'sent'\)/)
  }
})

test('the PDF request records only a successful GET, never failures or a HEAD', async () => {
  const recorded = [], callbacks = []
  let audience = 'client', renderFails = false
  const db = { storage:{from:()=>({download:async()=>({data:null}),upload:async()=>({})})}, from: () => ({ select: () => ({ eq: () => ({
    maybeSingle: async () => ({ data: { id: 'example', published: true }, error: null })
  }) }) }) }
  class Response {
    constructor(body, init) { this.body = body; this.status = init.status }
    static json(body, init) { return new Response(body, init) }
  }
  const { GET } = load('app/api/document-pdf/route.ts', {
    URL, Buffer, console: { error() {}, warn() {} },
    process: { env: { NEXT_PUBLIC_SUPABASE_URL: 'https://example.invalid', SUPABASE_SERVICE_ROLE_KEY: 'synthetic-key' } },
    require: function dependency(name) {
      if (name.endsWith('saved-document-pdf')) return load('lib/saved-document-pdf.ts',{require:dependency,Buffer})
      if (name === 'node:crypto') return require(name)
      if (name.endsWith('document-edition')) return load('lib/document-edition.ts')
      if (name.endsWith('document-edition-path')) return {}
      if (name.endsWith('pdf-render-cache')) return {cachedPdf: async (_p,_h,render) => render()}
      if (name === 'next/server') return { NextResponse: Response, after: fn => callbacks.push(fn) }
      if (name === '@supabase/supabase-js') return { createClient: () => db }
      if (name.endsWith('pdf-payload-builder')) return { buildPdfPayload: async () => ({}) }
      if (name.endsWith('document-access')) return { documentReadAudience: async () => audience }
      if (name.endsWith('pdf-generator-server')) return { resolvePdfTemplate: async () => ({}), generatePdfBuffer: async () => {
        if (renderFails) throw new Error('test renderer failure')
        return { buffer: [1], filename: 'test.pdf' }
      } }
      if (name.endsWith('document-pdf-activity')) return { recordServedDocumentPdf: async (...args) => recorded.push(args.slice(3)) }
      throw new Error(name)
    },
  })
  const url = 'https://test.invalid/api/document-pdf?id=example&type=Invoice&download=1'
  assert.equal((await GET({ method: 'HEAD', headers:new Headers(), url })).status, 200)
  assert.deepEqual(recorded, [])
  renderFails = true
  assert.equal((await GET({ method: 'GET', headers:new Headers(), url })).status, 500)
  assert.deepEqual(recorded, [])
  renderFails = false
  assert.equal((await GET({ method: 'GET', headers:new Headers(), url })).status, 200)
  assert.equal(callbacks.length, 1)
  assert.deepEqual(recorded, [])
  await callbacks.shift()()
  assert.deepEqual(recorded, [['client', true]])
  audience = null
  assert.equal((await GET({ method: 'GET', headers:new Headers(), url })).status, 403)
  assert.equal(callbacks.length, 0)
  assert.equal(recorded.length, 1)
})

test('a resolved PDF link stays bound to one visible document and expires before use', async () => {
  let lookups = 0
  const doc = { id: 'one', published: true }
  const data = { document_id: doc.id, document_type: 'Invoice', status: 'used', expires_at: '2099-12-31' }
  const guard = {
    supabaseAdmin: { from: () => ({ select: () => ({ eq: () => ({
      maybeSingle: async () => { lookups++; return { data } },
    }) }) }) },
    authenticateStaffRequest: async () => ({ user: null }),
    authenticateClientRequest: async () => { throw Error('must not fall back to session') },
  }
  const { resolveDocumentToken, documentReadAudience } = load('lib/document-access.ts', { require: () => guard })
  const link = await resolveDocumentToken('a'.repeat(48))
  assert.equal(await documentReadAudience({}, doc, 'Invoice', link), 'link')
  assert.equal(await documentReadAudience({}, { ...doc, id: 'two' }, 'Invoice', link), null)
  assert.equal(await documentReadAudience({}, { ...doc, visibility_status: 'hidden' }, 'Invoice', link), null)
  assert.equal(await documentReadAudience({}, doc, 'Quotation', link), null)
  assert.equal(await documentReadAudience({}, doc, 'Invoice', null), null)
  assert.equal(await documentReadAudience({}, doc, 'Invoice', { ...link, expires_at: '2000-01-01' }), null)
  assert.equal(lookups, 1)
})

test('client billing does not mix paid, due and void invoices', () => {
  const { clientInvoicePaymentState, documentStatus } = load('lib/document-status.ts');
  const paid = { status: 'Sent', paid_at: '2026-12-08' };
  assert.equal(clientInvoicePaymentState(paid), 'paid');
  assert.equal(clientInvoicePaymentState({ status: ' PAID ' }), 'paid');
  assert.equal(clientInvoicePaymentState({ status: 'Published', due_date: '2050-12-10' }), 'unpaid');
  assert.equal(clientInvoicePaymentState({ status: 'Overdue' }), 'unpaid');
  assert.equal(clientInvoicePaymentState({ ...paid, status: 'Void' }), 'other');
  assert.equal(documentStatus('Invoice', { ...paid, status: 'Canceled' }, true), 'cancelled');
});
