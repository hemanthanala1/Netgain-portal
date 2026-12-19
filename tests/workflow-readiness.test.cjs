const assert = require('node:assert/strict')
const {readFileSync} = require('node:fs')
const {test} = require('node:test')
const {runInNewContext} = require('node:vm')
const ts = require('typescript')

function load(file, dependencies = {}, globals = {}) {
  const exports = {}
  const { outputText } = ts.transpileModule(readFileSync(file,'utf8'), {
    compilerOptions: {module:ts.ModuleKind.CommonJS, target:ts.ScriptTarget.ES2022, esModuleInterop:true},
  })
  const require = name => {
    assert.ok(Object.hasOwn(dependencies,name),`Unexpected dependency: ${name}`)
    return dependencies[name]
  }
  runInNewContext(outputText, {exports,require,console,URLSearchParams,process:{env:{
    NEXT_PUBLIC_SUPABASE_URL:'https://example.invalid', SUPABASE_SERVICE_ROLE_KEY:'not-a-real-key',
  }}, ...globals})
  return exports
}
const next = {NextResponse:{json:(body,opts)=>({body,status:opts?.status||200})}}
const statuses = load('lib/document-status.ts')

test('payment initiation guards nonpayable invoices before creating any provider order', async () => {
  let calls = 0
  let invoice = {id:'synthetic', doc_id:'SYNTHETIC', amount:100, published:true, status:'published'}
  let dbError = null
  const query = {select(){return this},eq(){return this},async maybeSingle(){return {data:invoice,error:dbError}}}
  const {POST} = load('app/api/razorpay/create-order/route.ts', {
    'next/server':next,'@supabase/supabase-js':{createClient:()=>({from:()=>query})},
    'razorpay':class {orders={create:async ({amount})=>{calls++;return {id:'fake-order',amount}}}},
    '@/lib/document-access':{canReadDocument:async()=>true,isClientVisibleDocument:d=>d.published===true&&d.visibility_status!=='hidden'},
    '@/lib/document-status':statuses,
    '@/lib/workspace-settings':{paymentError:()=>null},'@/lib/crypto-helper':{decrypt:s=>s},
    '@/lib/settings-security':{isMaskedValue:()=>false,loadLatestCompanySettings:async()=>({
      data:{payment:{razorpayEnabled:true,razorpayKeyId:'rzp_test_fake',razorpaySecretKey:'not-a-real-key'}},
    })},
  })
  const request = {json:async()=>({invoiceId:'SYNTHETIC'})}
  const available = invoice
  for (const patch of [{status:'Void'},{status:'Cancelled'},{status:'Archived'},{status:'Refunded'},
    {status:'paid'},{paid_at:'2026-12-01'},{payment_date:'2026-12-01'},{published:false},{visibility_status:'hidden'}]) {
    invoice = {...available,...patch}
    assert.equal((await POST(request)).status,409)
  }
  dbError = new Error('fixture unavailable')
  assert.equal((await POST(request)).status,503)
  assert.equal(calls,0)
  invoice = {...available,status:'Overdue'}
  dbError = null
  assert.equal((await POST(request)).status,200)
  assert.equal(calls,1)
})

test('meeting cancellation confirms only provider-confirmed and saved rows; missing or failed rows are not reported cancelled', async () => {
  const rows = [{id:'local',calendar_event_id:null},{id:'success',calendar_event_id:'event-ok'},
    {id:'failed',calendar_event_id:'event-unconfirmed'},{id:'not-saved',calendar_event_id:null}]
  const updated = []
  const db = {
    auth:{getUser:async()=>({data:{user:{id:'staff'}}})},
    from: table => table==='company_settings'
      ? {select(){return this},order(){return this},limit(){return this},async maybeSingle(){return {data:{comm:{googleAccessToken:'fake-token'}}}}}
      : {select(){return this},update(){this.updating=true;return this},in(_col, ids){
        if (!this.updating) return {data:rows}
        updated.push(...ids)
        return {select:async()=>({data:ids.filter(id=>id!=='not-saved').map(id=>({id}))})}
      }},
  }
  const {POST} = load('app/api/meetings/cancel/route.ts', {
    'next/server':next,'@supabase/supabase-js':{createClient:()=>db},
    '@/lib/ads/server-guard':{authenticateStaffRequest:async()=>({user:{id:'staff'}})},
    '@/lib/crypto-helper':{decrypt:s=>s,encrypt:s=>s},
  }, {fetch:async url=>({ok:url.includes('event-ok'),status:url.includes('event-ok')?204:403})})
  const res = await POST({headers:{get:()=> 'Bearer fixture'},json:async()=>({
    ids:['local','success','failed','not-saved','missing','local'],
  })})
  assert.equal(res.status,503)
  assert.equal(res.body.count,2)
  assert.deepEqual(Array.from(res.body.confirmedIds),['local','success'])
  assert.deepEqual(updated,['local','not-saved','success'])
  assert.match(res.body.error,/Calendar did not confirm/)
  assert.match(res.body.error,/could not be found/)
  assert.match(res.body.error,/portal did not confirm/)
})
