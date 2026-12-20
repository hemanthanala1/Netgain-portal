const assert = require('node:assert/strict')
const fs = require('node:fs')
const ts = require('typescript')
const vm = require('node:vm')
const { test } = require('node:test')
function load(path, mocks = {}, env = {}) {
  const js = ts.transpileModule(fs.readFileSync(path, 'utf8'), {compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText
  const exports={}
  vm.runInNewContext(js,{exports,require:path=>mocks[path],process:{env},Response,AbortSignal,fetch,console})
  return exports
}
test('provider checks use fixed read-only model endpoints and do not generate text',async()=>{
  const providers=load('lib/ai-studio-provider.ts')
  const known={claude:['https://api.anthropic.com/v1/models/','x-api-key'],openai:['https://api.openai.com/v1/models/','Authorization'],gemini:['https://generativelanguage.googleapis.com/v1beta/models/','x-goog-api-key']}
  for(const [p,[prefix,header]] of Object.entries(known)){
    const result=await providers.checkStudioModel(p,'test-key',async(url,options)=>{
      assert.equal(url,prefix+providers.studioDraftModel(p))
      assert.equal(options.method,'GET');assert.equal(options.redirect,'error');assert.equal(options.body,undefined)
      assert.match(options.headers[header],/test-key/)
      return Response.json({supportedGenerationMethods:['generateContent']})
    })
    assert.equal(result,'available')
  }
  assert.equal(await providers.checkStudioModel('gemini','test-key',async()=>Response.json({supportedGenerationMethods:['embedContent']})),'unavailable')
  assert.equal(await providers.checkStudioModel('claude','test-key',async()=>new Response('',{status:401})),'unauthorized')
  assert.equal(await providers.checkStudioModel('openai','test-key',async()=>new Response('',{status:429})),'rate_limit')
})
test('AI Studio exposes only metadata and requires manage permission for model checks',async()=>{
  const provider=load('lib/ai-studio-provider.ts')
  let permissions=['ai_providers:read'], calls=0, linked=false
  const {GET,POST}=load('app/api/ai-studio/providers/route.ts',{
    'next/server':{NextResponse:Response},
    '@/lib/ads/server-guard':{
      authenticateStaffRequest:async()=>({user:{id:'staff',permissions}}),
      supabaseAdmin:{from(){return {select(){return this},eq(){return this},limit:async()=>({data:linked?[{id:'client'}]:[]})}}},
    },
    '@/lib/server-permissions':{serverHasPermission:(p,m,o)=>p.includes(m+':'+o)},
    '@/lib/settings-security':{isMaskedValue:()=>false,loadLatestCompanySettings:async()=>({data:{ai:{claudeKey:'hidden-test-key',defaultProvider:'claude'}}})},
    '@/lib/crypto-helper':{decrypt:x=>x},
    '@/lib/ai-studio-provider':{...provider,checkStudioModel:async(p,key)=>{calls++;assert.equal(p,'claude');assert.equal(key,'hidden-test-key');return 'available'}},
  })
  const req={nextUrl:{searchParams:new URLSearchParams('provider=claude')}}
  const res=await GET(req)
  assert.equal(res.status,200)
  const txt=await res.text()
  assert.doesNotMatch(txt,/hidden-test-key/)
  assert.match(txt,/"id":"claude".*"saved":true/)
  assert.equal((await POST(req)).status,403);assert.equal(calls,0)
  permissions=['settings:manage']
  assert.equal((await POST(req)).status,200);assert.equal(calls,1)
  linked=true
  assert.equal((await GET(req)).status,403)
  assert.equal((await POST(req)).status,403)
  assert.equal(calls,1)
})
