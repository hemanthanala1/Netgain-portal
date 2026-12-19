const {test}=require('node:test')
const assert=require('node:assert/strict')
const fs=require('node:fs'),ts=require('typescript'),vm=require('node:vm'),path=require('node:path')
function load(name, mocks={},globals={}) {
  const file=path.resolve(name)
  const source=fs.readFileSync(file,'utf8')
  const out=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true}}).outputText
  const exports={}
  const resolve=id=> {
    if(id in mocks)return mocks[id]
    if(id.startsWith('@/'))return load(id.slice(2)+'.ts',mocks,globals)
    if(id.startsWith('.'))return load(path.resolve(path.dirname(file),id)+'.ts',mocks,globals)
    return require(id)
  }
  vm.runInNewContext(out,{exports,require:resolve,console,URL,URLSearchParams,AbortSignal,AbortController,Buffer,Response,Request,queueMicrotask,structuredClone,process:{env:{},cwd:()=>process.cwd()},...globals})
  return exports
}
const settings=load('lib/workspace-settings.ts')
test('backups and browser drafts omit credentials and keep the eight configuration sections',()=>{
  const data={company:{passwordPolicy:'strong'},comm:{smtpPass:'SECRET',googleRefreshToken:'SECRET',supabaseServiceKey:'SECRET',smtpHost:'mail.example'},ai:{openaiKey:'SECRET',openrouterKey:'SECRET',customProviderKey:'SECRET'},payment:{currency:'INR',razorpayWebhookSecret:'SECRET'},storage:{enablePreview:true}}
  const out=settings.safeSettings(data)
  assert.equal(Object.keys(out).length,8)
  assert.doesNotMatch(JSON.stringify(out),/SECRET/)
  assert.equal(out.company.passwordPolicy,'strong')
  assert.equal(out.storage.enablePreview,true)
  assert.equal(out.payment.currency,'INR')
  assert.equal(data.comm.smtpPass,'SECRET')
})
test('invalid schedules, rates, account modes and Drive destinations cannot be saved',()=>{
  for (const input of [{docs:{paymentSchedules:[{name:'a',points:[{label:'Deposit',pct:75}]}]}},{docs:{gstRate:'101'}},{company:{rateLimitRps:'0'}},{company:{calBookingUrl:'invalid'}},{storage:{defaultLocation:'google-drive',enableGoogleDrive:false}},{payment:{razorpayEnabled:true,razorpayMode:'live',razorpayKeyId:'rzp_test_123',razorpaySecretKey:'********'}}]) assert.ok(settings.settingsError(input))
  assert.equal(settings.settingsError({docs:{gstRate:'0',taxRateTDS:'0',paymentSchedules:[{name:'Split',points:[{label:'All',pct:100}]}]}}),'')
})
test('Netgain AI validates model billing, custom URLs, and request limits without changing drafting defaults', () => {
  const good={defaultProvider:'claude',assistantProvider:'openrouter',assistantModel:'openrouter/free',assistantFreeOnly:true,assistantDailyRequests:'20',assistantMonthlyRequests:'300'}
  assert.equal(settings.settingsError({ai:good}),'')
  assert.match(settings.settingsError({ai:{...good,assistantModel:'openai/gpt-paid'}}), /Free-only/)
  assert.match(settings.settingsError({ai:{...good,assistantProvider:'openai'}}), /Free-only/)
  assert.match(settings.settingsError({ai:{...good,assistantFreeOnly:'false'}}), /free-only/)
  assert.match(settings.settingsError({ai:{...good,assistantTimeoutMs:'60.5'}}), /whole number/)
  assert.match(settings.settingsError({ai:{...good,assistantMonthlyRequests:'2'}}), /monthly/)
  assert.equal(settings.settingsError({ai:{...good,assistantProvider:'custom',assistantFreeOnly:false,assistantModel:'test-model',assistantCustomBaseUrl:'https://provider.example/v1'}}),'')
  for (const bad of ['http://provider.example','https://127.0.0.1/v1','https://user:pass@provider.example','https://provider.example?token=abc']) {
    assert.match(settings.settingsError({ai:{...good,assistantProvider:'custom',assistantFreeOnly:false,assistantCustomBaseUrl:bad}}), /approved custom provider/)
  }
})
test('all four notification rules work independently',()=>{
  for(const [key,title] of Object.entries({Login:'Signed out',Support:'Ticket updated',Project:'New milestone',Invoice:'Payment received'})){
    assert(!settings.notificationEnabled({['notifyOn'+key]:false},{title}))
    assert(settings.notificationEnabled({}, {title}))
  }
})
test('audit CSV matches the search and escapes quoted fields and spreadsheet formulas',()=>{
  const filtered=settings.filterAudit([{module:'auth',action:'=SUM(A1)',user_name:'user "one"'},{module:'system',user_name:'user'}],'USER','auth')
  assert.equal(filtered.length,1)
  assert.match(settings.auditCsv(filtered),/user ""one""/)
  assert.match(settings.auditCsv(filtered),/'=SUM/)
})
test('staff policies retain minimum lengths and burst limits expire independently',()=>{
  assert.ok(settings.staffPasswordError('short','standard',false))
  assert.ok(settings.staffPasswordError('abcdefgh1234','strong',true))
  assert.ok(settings.staffPasswordError('Abcdefgh1234','enterprise',true))
  assert.equal(settings.staffPasswordError('Abcdefgh1234!','enterprise',true),'')
  const limit=load('lib/workspace-throttle.ts').createBurstLimit()
  assert(limit('a',1,1)); assert(!limit('a',1,950)); assert(limit('b',1,950)); assert(limit('a',1,1001))
})
test('each selected drafting provider uses only its own endpoint and a secret header',async()=>{
  for(const [provider,host,data] of [
    ['openai','api.openai.com',{choices:[{message:{content:'OK'}}]}],
    ['claude','api.anthropic.com',{content:[{type:'text',text:'OK'}]}],
    ['gemini','generativelanguage.googleapis.com',{candidates:[{content:{parts:[{text:'OK'}]}}]}],
  ]){
    const {draftWithProvider}=load('lib/workspace-ai.ts',{},{
      fetch:async(url,init)=>{
        assert.equal(new URL(url).host,host)
        assert(!url.includes('SECRET'))
        assert(JSON.stringify(init.headers).includes('SECRET'))
        return Response.json(data)
      },
    })
    assert.equal(await draftWithProvider(provider,'SECRET','test'),'OK')
  }
})
test('SMTP email uses a safe envelope and includes the document attachment',()=>{
  const {formatMail}=load('lib/workspace-smtp.ts')
  const message={fromEmail:'from@example.com',recipient:'to@example.com',subject:'test',html:'Hello',attachment:{filename:'demo.pdf',content:'SGVsbG8='}}
  assert.match(formatMail(message),/attachment; filename="demo.pdf"/)
  assert.throws(()=>formatMail({...message,recipient:'test@domain.org\r\nBcc:other@domain.org'}))
})
test('authorized settings managers cannot reveal AI keys; existing SMTP and payment reveals are preserved', async () => {
  let decryptions=0
  const db={auth:{getUser:async()=>({data:{user:{id:'staff',email:'staff@example.org'}}})},from(){
    return {select(){return this},order(){return this},limit(){return this},async maybeSingle(){
      return {data:{comm:{smtpPass:'smtp-stored'},payment:{razorpaySecretKey:'payment-stored'}}}
    }}
  }}
  const {POST}=load('app/api/settings/reveal/route.ts',{
    'next/server':{NextResponse:Response},
    '@supabase/supabase-js':{createClient:()=>db},
    '@/lib/crypto-helper':{decrypt:v=>{decryptions++;return 'decrypted-'+v}},
    '@/lib/server-permissions':{getStaffPermissions:async()=>({}),serverHasPermission:()=>true},
  },{process:{cwd:()=>process.cwd(),env:{NEXT_PUBLIC_SUPABASE_URL:'mock',SUPABASE_SERVICE_ROLE_KEY:'sample'}}})
  const headers=new Headers({Authorization:'Bearer example'})
  for (const field of ['openaiKey','openrouterKey','customProviderKey']) {
    const denied=await POST({headers,json:async()=>({section:'ai',field})})
    assert.equal(denied.status,403)
    assert.equal(decryptions,0)
  }
  for (const [section,field] of [['comm','smtpPass'],['payment','razorpaySecretKey']]) {
    const result=await POST({headers,json:async()=>({section,field})})
    assert.equal(result.status,200)
    assert.equal((await result.json()).ok,true)
  }
  assert.equal(decryptions,2)
})
test('workspace API reads and updates the shared row with masked credentials and checks revision and permissions',async()=>{
  let row={id:'company',user_id:'original',updated_at:'original',company:{name:'Old'},comm:{smtpPass:'stored'},ai:{geminiKey:'stored',openrouterKey:'openrouter-stored',customProviderKey:'custom-stored'},payment:{currency:'INR'},storage:{enablePreview:true}}
  let allowed=true
  const db={auth:{getUser:async()=>({data:{user:{id:'another',email:'owner@example.org'}}})},from(name){
    let patch=null
    return {select(){return this},order(){return this},limit(){return this},eq(){return this},update(data){patch=data;return this},insert(){return this},async maybeSingle(){
      if(name==='system_activities') return {data:{id:'event'}}
      if(patch)row={...row,...patch}
      return {data:row}
    }}
  }}
  const {GET,POST}=load('app/api/settings/route.ts',{
    'next/server':{NextResponse:Response},
    '@supabase/supabase-js':{createClient:()=>db},
    '@/lib/crypto-helper':{encrypt:v=>'cipher-'+v},
    '@/lib/server-cache':{invalidateServerCache:async()=>{}},
    '@/lib/document-templates/store':{},
    '@/lib/server-permissions':{getStaffPermissions:async()=>({}),serverHasPermission:()=>allowed},
  },{process:{cwd:()=>process.cwd(),env:{NEXT_PUBLIC_SUPABASE_URL:'mock',SUPABASE_SERVICE_ROLE_KEY:'sample'}}})
  const headers=new Headers({Authorization:'Bearer example'})
  const before=await (await GET({headers})).json()
  assert(!JSON.stringify(before).includes('stored'))
  assert.equal(before.ai.openrouterKey,'••••••••')
  assert.equal(before.ai.customProviderKey,'••••••••')
  const request={headers,json:async()=>({company:{name:'Updated'},comm:before.comm,ai:{openaiKey:'new',openrouterKey:before.ai.openrouterKey,customProviderKey:'replacement'},expectedRevision:'original'})}
  assert.equal((await POST(request)).status,200)
  assert.equal(row.company.name,'Updated')
  assert.equal(row.user_id,'original')
  assert.equal(row.storage.enablePreview,true)
  assert.equal(row.comm.smtpPass,'stored')
  assert.equal(row.ai.openaiKey,'cipher-new')
  assert.equal(row.ai.openrouterKey,'openrouter-stored')
  assert.equal(row.ai.customProviderKey,'cipher-replacement')
  assert.equal((await POST(request)).status,409)
  allowed=false
  assert.equal((await POST(request)).status,403)
  assert.equal((await POST({headers:new Headers(),json:async()=>({})})).status,401)
})

test('all 12 workspace sections open, edit, discard and save without provider calls',async()=>{
  const file='app/(dashboard)/settings/page.tsx'
  const src=fs.readFileSync(file,'utf8')
  const slots=[],effects=[],drafts=new Map(),alerts=[]
  let idx=0,tree,changed=true,stored={company:{name:'Test company'},comm:{},ai:{},updatedAt:'v1'}
  const mocks={}
  for(const [,id] of src.matchAll(/from ['"]([^'"]+)['"]/g)){
    if(id==='@/lib/workspace-settings' || id==='@/lib/portal-load')continue
    mocks[id]=new Proxy({},{get:(_,key)=>String(key)})
  }
  const session={user:{id:'account'},access_token:'test'}
  mocks['@/lib/utils']={cn:()=>''}
  const params=new URLSearchParams('tab=branding')
  mocks['next/navigation']={useSearchParams:()=>params}
  mocks['@/hooks/use-toast']={useToast:()=>({toast:t=>alerts.push(t)})}
  let finishAudit
  const auditResult = new Promise(resolve => { finishAudit = resolve })
  mocks['@/lib/supabase']={supabase:{auth:{getSession:async()=>({data:{session}}),onAuthStateChange:()=>({data:{subscription:{unsubscribe(){}}}})},from:()=>({select(){return this},order(){return this},limit(){return this},abortSignal:()=>auditResult})}}
  mocks['@/lib/data-cache']={invalidateCache(){},invalidateCacheByPrefix(){}}
  mocks['@/lib/google-drive-feedback']={getGoogleDriveConnectionState:()=>({})}
  mocks['@/lib/download-helper']={invalidateSharedSettingsCache(){}}
  mocks['@/lib/whatsapp-client']={fetchWhatsAppIntegrationStatus:async()=>({})}
  mocks.react={
    Suspense:'Suspense',
    useState(init){
      const i=idx++
      if(!(i in slots))slots[i]=init
      return [slots[i],fn=>{const v=typeof fn==='function'?fn(slots[i]):fn;if(v!==slots[i]){slots[i]=v;changed=true}}]
    },
    useRef(init){const i=idx++;return slots[i]??={current:init}},
    useEffect(fn,deps){
      const i=idx++,old=slots[i]
      if(!old||deps.some((v,j)=>v!==old[j]))effects.push(fn)
      slots[i]=deps
    }
  }
  const {default:Page}=load(file,mocks,{
    window:{addEventListener(){},removeEventListener(){},dispatchEvent(){},history:{replaceState(){}}},
    sessionStorage:{setItem:(k,v)=>drafts.set(k,v),getItem:k=>drafts.get(k),removeItem:k=>drafts.delete(k)},
    CustomEvent:class{},setTimeout,clearTimeout,
    fetch:async(url,init)=>{
      if(url==='/api/settings'){
        if(init.method==='POST')stored={...JSON.parse(init.body),ok:true,updatedAt:'v2'}
        return Response.json(stored)
      }
      return Response.json({connected:false})
    },
  })
  const component=Page().props.children.type
  async function render(){
    for(let i=0;i<15;i++){
      if(changed){
        changed=false;idx=0;tree=component()
        for(const effect of effects.splice(0))effect()
      }
      await new Promise(r=>setImmediate(r))
      if(!changed)return
    }
    throw Error('Too many renders')
  }
  function nodes(root) {
    if(Array.isArray(root))return root.flatMap(nodes)
    return root?.props?[root,...nodes(root.props.children),...nodes(root.props.secondaryActions)]:[]
  }
  const find=(type,condition=()=>true)=>nodes(tree).find(e=>e.type===type&&condition(e.props))
  const click=async label=>{const b=find('Button',p=>p.children===label||nodes(p.children).some(x=>x.props.children===label));assert(b,label);await b.props.onClick();await render()}
  await render()
  const nav=nodes(find('nav')).filter(n=>n.type==='Button')
  assert.equal(find('Tabs').props.value,'company')
  assert.equal(nav.length,12, 'Settings becomes usable while the audit query is still pending')
  finishAudit({data:[]})
  await render()
  const visited=new Set()
  for(const n of nav){
    n.props.onClick();await render()
    const tab=find('Tabs').props.value
    assert(find('TabsContent',p=>p.value===tab),tab)
    visited.add(tab)
  }
  assert.equal(visited.size,12)
  assert(!visited.has('branding'))
  const name=()=>nodes(find('TabsContent',p=>p.value==='company')).find(e=>e.type==='Input')
  name().props.onChange({target:{value:'New name'}});await render()
  const secret=()=>nodes(tree).find(n=>n.props.id==='claude' && n.props.onChange)
  secret().props.onChange({target:{value:'raw-secret'}});await render()
  assert(![...drafts.values()].join('').includes('raw-secret'))
  await click('Discard')
  assert.equal(name().props.value,'Test company')
  assert.equal(secret().props.value,'')
  name().props.onChange({target:{value:'Saved studio'}});await render()
  await find('PageHeader').props.primaryAction.onClick()
  await render()
  assert.equal(stored.company.name,'Saved studio',JSON.stringify(alerts))
  assert.equal(stored.expectedRevision,'v1')
  assert.equal(drafts.size,0)
})

test('scheduled backup authenticates, respects manual mode and only writes sanitized JSON privately', async()=>{
  let frequency='manual',isPublic=false
  const uploads=[]
  const db={
    from(){return {select(){return this},order(){return this},limit(){return this},insert(){},maybeSingle(){
      return {data:{company:{backupFrequency:frequency},comm:{smtpPass:'do-not-export'}}}
    }}},
    storage:{getBucket:()=>({data:{public:isPublic}}),from(){return {upload(file,content){uploads.push(content.toString());return {}}}}}
  }
  const {GET}=load('app/api/settings/backup/route.ts',{
    'next/server':{NextResponse:Response},'@/lib/ads/server-guard':{supabaseAdmin:db},
  },{process:{env:{CRON_SECRET:'test'}}})
  const authorized={headers:new Headers({authorization:'Bearer test'})}
  assert.equal((await GET({headers:new Headers()})).status,401)
  assert.equal((await (await GET(authorized)).json()).skipped,true)
  frequency='daily'
  isPublic=true
  assert.equal((await GET(authorized)).status,500)
  isPublic=false
  assert.equal((await GET(authorized)).status,200)
  assert.equal(uploads.length,1)
  assert.doesNotMatch(uploads[0],/do-not-export/)
  assert.equal(JSON.parse(uploads[0]).company.backupFrequency,'daily')
})

test('Drive upload handler checks disabled storage, size and nested paths before contacting Google', async()=>{
  const storage={enableGoogleDrive:false}
  const db={from(){return {select(){return this},order(){return this},limit(){return this},maybeSingle(){return {data:{storage}}}}}}
  const {POST}=load('app/api/storage/google/drive/route.ts',{
    'next/server':{NextResponse:Response},
    '@supabase/supabase-js':{createClient:()=>db},
    '@/lib/ads/server-guard':{authenticateStaffRequest:()=>({user:{id:'staff'}})},
    '@/lib/google-drive':{GoogleDriveClient:class{}},
    '@/lib/google-drive-workspace-state':{},'@/lib/storage-provider':{}
  })
  const upload=(size,directory='')=>POST({method:'POST',headers:new Headers({'content-type':'multipart/form-data'}),
    formData:()=>new URLSearchParams({direct:'1',size:String(size),directory})})
  assert.equal((await upload(42)).status,403)
  storage.enableGoogleDrive=true
  assert.equal((await upload(101*1024*1024)).status,413)
  assert.match((await (await upload(42,'folder')).json()).error,/Folder upload/)
  storage.allowFolderUpload=true
  assert.equal((await upload(42,'../folder')).status,400)
})

test('rejected email credentials and changed SMTP hosts do not report successful verification',async()=>{
  const db={auth:{getUser:()=>({data:{user:{id:'staff'}}})}}
  let calls=0
  const {POST}=load('app/api/settings/test-connection/route.ts',{
    'next/server':{NextResponse:Response},
    '@supabase/supabase-js':{createClient:()=>db},
    '@/lib/comm-settings':{loadWorkspaceCommSettings:()=>({smtpHost:'old.example',smtpUser:'user'})},
    '@/lib/server-permissions':{getStaffPermissions:()=>({}),serverHasPermission:()=>true},
    '@/lib/settings-security':{},'@/lib/crypto-helper':{decrypt:v=>v},
    '@/lib/workspace-smtp':{smtpRelay(){throw Error('unexpected SMTP call')}}
  },{process:{env:{NEXT_PUBLIC_SUPABASE_URL:'mock',SUPABASE_SERVICE_ROLE_KEY:'sample'}},fetch:async()=>{
    calls++
    return Response.json({},{status:403})
  }})
  const check=async(provider,credentials)=> (await POST({headers:new Headers({authorization:'Bearer example'}),
    json:()=>({channel:'email',provider,credentials})})).json()
  assert.equal((await check('resend',{resendApiKey:'test'})).success,false)
  assert.equal((await check('sendgrid',{sendgridApiKey:'test'})).success,false)
  assert.equal(calls,2)
  assert.match((await check('smtp',{smtpPass:'********',smtpHost:'new.example',smtpUser:'user'})).error,/Re-enter/)
})

test('placeholder credentials never mark WhatsApp messages sent',async()=>{
  const {dispatchWhatsAppMessage}=load('lib/comm-settings.ts',{'./crypto-helper':{decrypt:v=>v}})
  for(const waProvider of ['meta','twilio']){
    const result=await dispatchWhatsAppMessage({waProvider,waToken:'mock_test',twilioWaToken:'mock_test'},'unused','draft')
    assert.equal(result.status,'failed')
    assert.equal(result.ok,false)
  }
})

test('legacy PDF colors survive Settings saves and no longer control the portal', () => {
  const saved = settings.mergeCompanySettings(
    { name: 'Old', logo: 'logo.svg', accentColor: '#1155aa', primaryColor: '#dddddd', secondaryColor: '#111111' },
    { name: 'New', primaryColor: '#ffffff', secondaryColor: '#ffffff', accentColor: '#ffffff' },
  )
  assert.equal(saved.name, 'New')
  assert.equal(saved.logo, 'logo.svg')
  assert.equal(saved.accentColor, '#1155aa')
  assert.equal(saved.primaryColor, '#dddddd')
  assert.equal(saved.secondaryColor, '#111111')
  assert.equal(settings.mergeCompanySettings({}, { primaryColor: '#ffffff' }).primaryColor, undefined)
  const topbar = fs.readFileSync('components/layout/topbar.tsx','utf8')
  assert.doesNotMatch(topbar, /brandTokens|--workspace-slate|--primary/)
  assert.match(topbar, /notificationEnabled\(preferences,n\)/)
})
