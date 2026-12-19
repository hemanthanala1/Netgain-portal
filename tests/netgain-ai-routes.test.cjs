const assert = require('node:assert/strict')
const fs = require('node:fs')
const vm = require('node:vm')
const ts = require('typescript')
const { test } = require('node:test')
function load(path, mocks, extra = {}) {
  const js = ts.transpileModule(fs.readFileSync(path,'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText
  const exports = {}
  vm.runInNewContext(js, { exports, require(name) { if (name in mocks) return mocks[name]; throw new Error(name) },
    Response, Request, Headers, TextEncoder, TextDecoder, ReadableStream, AbortController, AbortSignal, console, process:{env:{}}, ...extra })
  return exports
}

test('authorization requires AI permission, active employment and non-client identity', async () => {
  const state = { user:{ id:'fixture-staff', role:'Employee', email:'staff@example.test', permissions:['ai_hub:read'] }, status:'active', clients:[] }
  const db = { from(table) { return { select(){return this}, eq(){return this},
    maybeSingle:async()=>({data:{status:state.status}}), limit:async()=>({data:table==='client_accounts'?state.clients:[]}) } } }
  const { requireAiStaff } = load('lib/netgain-ai/server.ts', {
    'next/server': { NextResponse:Response },
    '@/lib/ads/server-guard': { authenticateStaffRequest:async()=>({ user:state.user, accessToken:'fixture' }), supabaseAdmin:db },
    '@/lib/server-permissions': { serverHasPermission: perms=>perms.includes('ai_hub:read') },
    '@supabase/supabase-js': {}, '@/lib/crypto-helper': {}
  })
  assert.equal((await requireAiStaff({})).actor.id, 'fixture-staff')
  state.clients = [{id:'linked'}]
  assert.equal((await requireAiStaff({})).error.status,403)
  state.clients = []; state.status = 'inactive'
  assert.equal((await requireAiStaff({})).error.status,403)
  state.status = 'active'; state.user.permissions = []
  assert.equal((await requireAiStaff({})).error.status,403)
  state.user = null
  assert.equal((await requireAiStaff({})).error.status,401)
})

test('CRM registry denies unauthorized queries before touching storage and bounds returned fields', async () => {
  const registry = load('lib/netgain-ai/registry.ts', {
    '@/lib/global-search': { SEARCH_LIMIT:80, searchPattern:x=>'%'+x+'%', searchSources:[{table:'crm_clients',format: r=>({title:r.name,subtitle:r.business,link:'/crm/'+r.id})}] },
    '@/lib/server-permissions': { serverHasPermission:p=>p.includes('crm:read') }
  })
  let hits = 0
  const db = { from(n) { hits++; assert.equal(n,'crm_clients'); return {
    select(x){assert.equal(x,'id,name,business');return this},ilike(_k,x){assert.equal(x,'%Test%');return this},
    limit:async n=>{assert.equal(n,5);return {data:[{id:'abc-1',name:'Test',business:'Workshop',email:'not-returned@example.test'},{id:'../x',name:'Invalid'}]}},
  } } }
  await assert.rejects(registry.executeCrmSearch(db, [], 'Test'), {status:403})
  await assert.rejects(registry.executeCrmSearch(db, ['crm:read'], 'a'), {status:400})
  assert.equal(hits,0)
  const data = await registry.executeCrmSearch(db,['crm:read'],'Test')
  assert.equal(JSON.stringify(data),'[{"id":"abc-1","title":"Test","subtitle":"Workshop","link":"/crm/abc-1"}]')
  assert.equal(registry.parseToolCommand('please /find-client Test'),null)
  assert.equal(registry.parseToolCommand('/find-client Test').query,'Test')
})

test('chat uses private lookup without a provider; rejected quotas never call a provider', async () => {
  let allowQuota=false, providerCalls=0, persistence=0, lookups=0
  const { POST }=load('app/api/netgain-ai/chat/route.ts', {
    '@/lib/netgain-ai/server': {
      requireAiStaff:async()=>({actor:{id:'actor',permissions:[]},db:{},accessToken:'fixture'}), aiEnabled:()=>true,
      smallJson:request=>request.json(), aiError:(error,status)=>Response.json({error},{status}),
      privateHeaders:{}, getAiConfig:async()=>({gateway:{provider:'openrouter',model:'openrouter/free'},daily:10,monthly:25}), userScopedDb:()=>({}),
    },
    '@/lib/netgain-ai/storage': {
      isConversationId:id=>id==='owned', reserveQuota:async()=>allowQuota, conversationTitle: m=>m,
      readConversation:async()=>null, createConversation:async()=>({id:'owned'}), appendMessage:async()=>{persistence++;return true},recordExecution:async()=>{},
    },
    '@/lib/netgain-ai/gateway': { GatewayError:Error, streamGateway:async function*(){providerCalls++;yield 'A stored draft'} },
    '@/lib/netgain-ai/registry': {
      obviousSecret:m=>m==='secret', ToolInputError:Error,
      parseToolCommand:m=>m.startsWith('/find-client')?{key:'crm.search',query:'fixture'}:null,
      executeCrmSearch:async()=>{lookups++;return [{id:'fixture',title:'Fixture',subtitle:'Test',link:'/crm/fixture'}]},
    },
  })
  const request=(message,extra={})=>new Request('https://example.test/api/netgain-ai/chat',{method:'POST',body:JSON.stringify({message,...extra})})
  const tool=await POST(request('/find-client fixture'))
  assert.match(await tool.text(),/"type":"tool-result"/)
  assert.equal(lookups,1)
  assert.equal((await POST(request('secret'))).status,400)
  assert.equal((await POST(request('Draft a plan',{conversationId:'owned'}))).status,404)
  assert.equal((await POST(request('Draft a plan'))).status,429)
  assert.equal(providerCalls,0)
  assert.equal(persistence,0)
  allowQuota=true
  const body=await (await POST(request('Draft a plan'))).text()
  assert.match(body,/"type":"start"/)
  assert.match(body,/A stored draft/)
  assert.match(body,/"type":"done"/)
  assert.equal(providerCalls,1)
  assert.equal(persistence,2)
})
