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
  const db = { from: () => ({ select: () => ({ eq: () => ({
    maybeSingle: async () => ({ data: { id: 'example', published: true }, error: null })
  }) }) }) }
  class Response {
    constructor(body, init) { this.body = body; this.status = init.status }
    static json(body, init) { return new Response(body, init) }
  }
  const { GET } = load('app/api/document-pdf/route.ts', {
    URL, console: { error() {}, warn() {} },
    process: { env: { NEXT_PUBLIC_SUPABASE_URL: 'https://example.invalid', SUPABASE_SERVICE_ROLE_KEY: 'synthetic-key' } },
    require(name) {
      if (name === 'next/server') return { NextResponse: Response, after: fn => callbacks.push(fn) }
      if (name === '@supabase/supabase-js') return { createClient: () => db }
      if (name.endsWith('pdf-payload-builder')) return { buildPdfPayload: async () => ({}) }
      if (name === '@/lib/document-edition') return load('lib/document-edition.ts')
      if (name === '@/lib/document-edition-path') return { editionObjectPath: () => 'test.pdf' }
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
  assert.equal((await GET({ method: 'HEAD', url })).status, 200)
  assert.deepEqual(recorded, [])
  renderFails = true
  assert.equal((await GET({ method: 'GET', url })).status, 500)
  assert.deepEqual(recorded, [])
  renderFails = false
  assert.equal((await GET({ method: 'GET', url })).status, 200)
  assert.equal(callbacks.length, 1)
  assert.deepEqual(recorded, [])
  await callbacks.shift()()
  assert.deepEqual(recorded, [['client', true]])
  audience = null
  assert.equal((await GET({ method: 'GET', url })).status, 403)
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

test('published PDF archive must be stored before a document becomes visible', async () => {
  const editions=load('lib/document-edition.ts')
  const doc={id:'quote-id',doc_id:'QT-1',history:[],status:'approved',published:false,published_at:null,published_version:1}
  const changes=[]
  const timeline=[]
  const editionId='00000000-0000-4000-8000-000000000123'
  let uploadError=false
  class Response { constructor(body,init={}) { this.body=body;this.status=init.status||200 } static json(body,init){return new Response(body,init)} }
  const builder={
    select(){return this},eq(){return this},is(){return this},
    update(update){changes.push(update);timeline.push('update');return this},
    async maybeSingle(){return {data:{...doc},error:null}}
  }
  const db={from:()=>builder,storage:{from:(bucket)=>({
    async upload(path,pdf,options){timeline.push('upload');assert.equal(bucket,'netgain-pdf-editions');assert.equal(options.upsert,false);assert.equal(path,'safe-object.pdf');assert.ok(pdf.length);return {error:uploadError?{message:'offline'}:null}},
    async remove(){timeline.push('remove')}
  })}}
  const {POST}=load('app/api/document-editions/route.ts',{
    console:{error(){}},require(name){
      if(name==='next/server')return {NextResponse:Response}
      if(name==='node:crypto')return {randomUUID:()=>editionId}
      if(name.endsWith('server-guard'))return {supabaseAdmin:db,authenticateStaffRequest:async()=>({user:{role:'Founder',email:'staff@example.test'}})}
      if(name.endsWith('pdf-payload-builder'))return {buildPdfPayload:async(_type,payload)=>payload}
      if(name.endsWith('pdf-generator-server'))return {resolvePdfTemplate:async()=>({}),generatePdfBuffer:async(payload)=>{assert.equal(payload.published,true);assert.equal(payload.status,'approved');return {buffer:Buffer.from('%PDF-1.7')}}}
      if(name.endsWith('document-edition'))return editions
      if(name.endsWith('document-edition-path'))return {editionObjectPath:()=> 'safe-object.pdf'}
      throw Error(name)
    }
  })
  const req={json:async()=>({id:'quote-id',type:'Quotation'})}
  uploadError=true
  assert.equal((await POST(req)).status,503)
  assert.deepEqual(timeline,['upload'])
  assert.equal(changes.length,0)
  uploadError=false;timeline.length=0
  const saved=await POST(req)
  assert.equal(saved.status,200)
  assert.deepEqual(timeline,['upload','update'])
  assert.equal(changes[0].published,true)
  assert.equal(changes[0].status,undefined)
  assert.equal(changes[0].history[0].edition.id,editionId)
})

test('the archived edition PDF is served without regenerating it and historical links stay staff-only', async () => {
  const editions=load('lib/document-edition.ts')
  const editionId='00000000-0000-4000-8000-000000000123',date='2026-12-14T14:00:00.000Z'
  const doc={id:'quote-id',doc_id:'QT-1',status:'published',published:true,published_at:date,history:editions.recordEdition([],editionId,date,1)}
  let audience='client', downloads=0
  class Response { constructor(body,init={}){this.body=body;this.status=init.status||200} static json(body,init){return new Response(body,init)} }
  const docResult={select(){return this},eq(){return this},async maybeSingle(){return {data:doc,error:null}}}
  const db={from:()=>docResult,storage:{from:()=>({download:async()=>{downloads++;return {data:{arrayBuffer:async()=>Uint8Array.from([5,9]).buffer}}}})}}
  const {GET}=load('app/api/document-pdf/route.ts',{Buffer,URL,console:{error(){}},process:{env:{NEXT_PUBLIC_SUPABASE_URL:'https://example.invalid',SUPABASE_SERVICE_ROLE_KEY:'dummy'}},require(name){
    if(name==='next/server')return {NextResponse:Response,after(){}}
    if(name==='@supabase/supabase-js')return {createClient:()=>db}
    if(name.endsWith('document-access'))return {documentReadAudience:async()=>audience}
    if(name.endsWith('document-edition'))return editions
    if(name.endsWith('document-edition-path'))return {editionObjectPath:()=> 'safe-object.pdf'}
    if(name.endsWith('pdf-payload-builder'))return {buildPdfPayload:()=>{throw Error('must not regenerate')}}
    if(name.endsWith('pdf-generator-server')||name.endsWith('document-pdf-activity'))return {}
    throw Error(name)
  }})
  const url='https://test.invalid/api/document-pdf?id=quote-id&type=Quotation'
  assert.equal((await GET({method:'GET',url})).status,200)
  assert.equal((await GET({method:'GET',url:url+'&edition='+editionId})).status,403)
  audience='staff'
  assert.equal((await GET({method:'GET',url:url+'&edition='+editionId})).status,200)
  assert.equal(downloads,2)
})
