const {test} = require('node:test')
const assert = require('node:assert/strict')
const ts = require('typescript')
const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')

function load(name, mocks={}, globals={}) {
  const exports = {}
  const file = path.resolve(name + '.ts')
  const source = ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{
    module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,
  }}).outputText
  function resolve(id) {
    if (mocks[id]) return mocks[id]
    if (id.startsWith('@/')) return load(id.slice(2),mocks,globals)
    if (id.startsWith('.')) return load(path.resolve(path.dirname(file),id),mocks,globals)
    return require(id)
  }
  vm.runInNewContext(source,{exports,require:resolve,Buffer,console,Blob,URL,URLSearchParams,Response,Headers,...globals})
  return exports
}

test('new catalogue retires stale defaults and preserves custom and disabled choices',()=>{
  const {currentTemplates,SYSTEM_TEMPLATES}=load('lib/document-templates/defaults')
  const custom={id:'tpl_example',category:'Invoice',isActive:true,isDefault:true}
  const initial=currentTemplates([{id:'invoice-upi-payment',isSystem:true,isDefault:true},custom])
  assert.equal(initial.length,23)
  assert.equal(initial.find(t=>t.category==='Invoice' && t.isDefault).id,custom.id)
  assert.equal(new Set(SYSTEM_TEMPLATES.map(t=>t.id)).size,22)
  initial.find(t=>t.id==='ng4-sow-classic').isActive=false
  const again=currentTemplates(initial)
  assert.equal(again.filter(t=>t.isDefault).length,4)
  assert.equal(again.find(t=>t.id==='ng4-sow-classic').isActive,false)
  assert.ok(!again.some(t=>t.id==='invoice-upi-payment'))
})
test('milestones sum to the quoted amount to the paise',()=>{
  const {allocateMilestones,withNetgainProjectPlan}=load('lib/document-templates/defaults')
  const plan=withNetgainProjectPlan([])[0]
  for(const n of [0.01, 1250.05, 30000, 51999.99]) {
    assert.equal(allocateMilestones(n,plan.points).reduce((sum,p)=>sum+Math.round(p.amount*100),0),Math.round(n*100))
  }
  assert.equal(allocateMilestones(10,[{label:'Incomplete',pct:80}]).length,0)
})
test('additional fields retain plain text, multiline content and blank optional sections',()=>{
  const {readDetails,writeDetails}=load('lib/document-templates/details')
  const values={Terms:'First\nNext',Handover:'Files\nTraining','Change requests':''}
  const text=writeDetails('SOW',values)
  assert.equal(readDetails('SOW',text).Handover,values.Handover)
  assert.equal(readDetails('SOW',text).Terms,values.Terms)
  assert.doesNotMatch(text,/Change requests/)
})
test('only compatible quotation and scope references travel together',()=>{
  const {chooseDocumentPair}=load('lib/document-templates/narrative-layout')
  const q={client:'Example',docId:'Q1',projectId:'p'}
  const scope={client:'example',docId:'S1',quotationRef:'Q1',projectId:'p'}
  assert.equal(chooseDocumentPair(q,scope).quotationRef,'Q1')
  for(const change of [{client:'Another'},{projectId:'other'},{quotationRef:'Q2'}])
    assert.equal(chooseDocumentPair(q,{...scope,...change}).quotationRef,'')
})
test('a session revalidates access, reuses PDF bytes on 304, and drops them after denial or logout',async()=>{
  const tags=[]
  const {fetchDocumentPdf,clearDocumentSession}=load('lib/document-pdf-session',{},{
    window:{location:{origin:'https://example.test'}},
    fetch:async (_,init)=>{
      tags.push(init.headers.get('if-none-match'))
      if(tags.length===3)return new Response(null,{status:403})
      if(tags.length===2)return new Response(null,{status:304})
      return new Response('example',{headers:{etag:'"v1"','content-type':'application/pdf'}})
    },
  })
  const url='/api/document-pdf?id=1&type=Quotation'
  assert.equal(await (await fetchDocumentPdf(url+'&v=10')).text(),'example')
  assert.equal(await (await fetchDocumentPdf(url+'&download=1')).text(),'example')
  assert.equal((await fetchDocumentPdf(url)).status,403)
  await fetchDocumentPdf(url)
  clearDocumentSession()
  await fetchDocumentPdf(url)
  assert.deepEqual(tags,[null,'"v1"','"v1"',null,null])
})
test('stored editions survive a cold process, skip rendering, and change on payment or signature',async()=>{
  const objects = new Map()
  const bucket = {
    download:async key=>({data:objects.get(key)}),
    upload:async(key,bytes)=>{objects.set(key,new Blob([bytes]));return {}},
    list:async()=>({data:[]}),
  }
  const db={storage:{from:()=>bucket}}
  let renders=0,preparations=0
  const cold=()=>load('lib/saved-document-pdf',{
    '@/lib/pdf-generator-server':{resolvePdfTemplate:async()=>({}),generatePdfBuffer:async()=>({buffer:Buffer.from('pdf '+ ++renders)})},
    '@/lib/pdf-payload-builder':{buildPdfPayload:async(_,row)=>{preparations++;return {price:row.amount}}},
  }).loadSavedPdf
  const row={doc_id:'INV',published:true,published_at:'2026-12-14',published_version:1}
  const read=(doc,tag,edition)=>cold()(db,'Invoice','id',doc,edition,tag)
  const first=await read(row)
  assert.equal((await read({...row,viewed_at:'later'})).buffer.toString(),'pdf 1')
  assert.equal((await read(row,first.headers.ETag)).reuse,true)
  assert.equal(preparations,1)
  assert.equal((await read({...row,paid_at:'today'})).buffer.toString(),'pdf 2')
  assert.equal((await read({...row,signed_at:'today'})).buffer.toString(),'pdf 3')
  const draft=await read({amount:10})
  assert.equal((await read({amount:11},draft.headers.ETag)).reuse,false)
  await assert.rejects(read(row,null,{id:'1f166e50-f553-4c4a-8f26-244558648f08',version:1}),/unavailable/)
})

test('manual approval adds no signature and non-collection documents keep their full text renderer',async()=>{
  const {buildPdfPayload}=load('lib/pdf-payload-builder',{
    './server-cache':{getOrSetServerCache:async()=>({})},
  })
  const db={from:()=>({
    select(){return this},eq(){return this},order(){return this},limit(){return this},data:[]
  })}
  const row={id:'one',status:'Approved',client:'Example',published:true}
  const quote=await buildPdfPayload('Quotation',{...row,template_id:'ng4-quotation-netgain'},db)
  assert.equal(quote.signatureDetails,undefined)
  assert.equal(quote.templateFields.legacyIssued,false)
  assert.equal(quote.templateFields.legacyContent,false)
  const old=await buildPdfPayload('Quotation',{...row,template_id:'quotation-classic-blue'},db)
  assert.equal(old.templateFields.legacyIssued,true)
  for(const type of ['Proposal','Contract','Marketing','PRD']) {
    const other=await buildPdfPayload(type,{...row,published:false},db)
    assert.equal(other.templateFields.legacyContent,true)
    assert.ok(other.content.includes('Example'))
  }
})

test('the local template registry contains only the current collection and one default per category',()=>{
  const {SYSTEM_TEMPLATES}=load('lib/document-templates/defaults')
  const seed=JSON.parse(fs.readFileSync('.nbos-templates.json','utf8'))
  assert.deepEqual(seed.map(t=>t.id).sort(),Array.from(SYSTEM_TEMPLATES,t=>t.id).sort())
  for(const category of ['Quotation','Invoice','SOW','Agreement']) {
    assert.equal(seed.filter(t=>t.category===category && t.isDefault && t.isActive).length,1)
  }
})
