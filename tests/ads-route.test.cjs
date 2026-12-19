// Exercise the actual route with deterministic in-memory doubles. No network or production IDs.
const test=require('node:test')
const assert=require('node:assert/strict')
const {registerHooks}=require('node:module')
const {pathToFileURL}=require('node:url')
const {resolve}=require('node:path')
const {ingest,fingerprint}=require('../lib/ads/unified/import.mjs')
const xlsx=require(process.env.ADS_XLSX||'xlsx')
const campaign=Buffer.from('Campaign name,Ad set name,Amount spent (INR),Impressions,Link clicks,Results,Result type,Reporting starts,Reporting ends\nLaunch,A,20,300,12,2,Leads,2026-08-04,2026-08-11')
const state={user:'founder',client:'A',audits:[],editions:[]}
function report(id,client,publish,amount){
  const body=Buffer.from('bytes '+id)
  return {id,status:'active',client_id:client,published_to_client:publish,storage_path:id,file_name:id+'.csv',file_size_bytes:body.length,
    client:{name:'Tenant '+client},updated_at:'v1',created_at:'2026-01-01',platform:'meta',parsed_data:{
    version:2,platform:'meta',fingerprint:fingerprint(body),sheets:[{sheet:'Test',cols:[]}],
    rows:[{platform:'meta',account:'A',type:'campaign',currency:'INR',sheet:0,line:4,from:'2026-01-01',to:'2026-01-01',m:{campaign:id,spend:amount}}]}}
}
const reports=[report('public','A',true,10),report('private','A',false,20),report('foreign','B',true,30),{...report('inactive','A',true,80),status:'replaced'}]
const db={
 from(name){
   let data=(name==='ads_reports'?reports:state.editions).slice()
   return {select(){return this},eq(k,v){data=data.filter(r=>r[k]===v);return this},
     in(k,arr){data=data.filter(r=>arr.includes(r[k]));return this},order(){return this},limit(){return this},
     maybeSingle(){return {data:data[0]}},range(a,b){return {data:data.slice(a,b+1)}},
     then(cb){return cb({data})}}
 },
 async rpc(name,p){
   assert.equal(name,'ads_save_edition')
   state.editions.unshift({client_id:p.p_client,scope_key:p.p_key,approved:p.p_approve,strategy:p.p_strategy})
   if(p.p_approve)for(const r of reports.filter(r=>r.client_id===p.p_client&&p.p_ids.includes(r.id))){
     r.published_to_client=true;r.updated_at='v2'
   }
   return {data:'version'}
 }
}
const denied={errorResponse:Response.json({error:'denied'},{status:403})}
globalThis.__adsMocks={
 xlsx,supabaseAdmin:db,
 authenticateClientRequest:async()=>state.client?{session:{clientId:state.client}}:denied,
 authenticateStaffRequest:async(_,perm)=>state.user==='founder'||state.user==='reader'&&perm==='ads:read'?{user:{id:state.user,permissions:state.user==='reader'?['ads:read']:['all']}}:denied,
 recordAdsAudit:async(...args)=>state.audits.push(args),
 getReportFileBuffer:async id=>({buffer:id==='campaign'?campaign:Buffer.from('bytes '+id)})
}
test('API authentication, publication, scoped downloads, draft visibility and cache invalidation',{skip:!registerHooks},async()=>{
 const hooks=registerHooks({
  resolve(spec,ctx,next){
    if(spec==='xlsx')return {url:'data:text/javascript,export const {read,utils}=globalThis.__adsMocks.xlsx',shortCircuit:true}
    if(spec.startsWith('@/lib/ads/unified/'))return {url:pathToFileURL(resolve(__dirname,'..',spec.slice(2))).href,shortCircuit:true}
    if(spec.startsWith('@/lib/ads/'))return {url:'data:text/javascript,export const {authenticateClientRequest,authenticateStaffRequest,supabaseAdmin,getReportFileBuffer,recordAdsAudit}=globalThis.__adsMocks',shortCircuit:true}
    return next(spec,ctx)
  }
 })
 try{
  const api=await import('../app/api/ads/showcase/route.js')
  const call=(query,body)=>api[body?'POST':'GET'](new Request('https://test.invalid/api/ads/showcase?'+query,body?{method:'POST',body:JSON.stringify(body)}:{}))
  const user='id=public&viewer=client',staff='id=public'
  state.client=null;assert.equal((await call(user)).status,403)
  state.client='A';state.user='reader'
  assert.equal((await call('id=foreign&viewer=client&clientId=B')).status,404)
  assert.equal((await call('id=private&viewer=client')).status,404)
  assert.equal((await call('id=inactive&viewer=client')).status,404)
  assert.equal((await call(user+'&export=raw&raw=private')).status,403)
  assert.equal(await (await call(user+'&export=raw&raw=public')).text(),'bytes public')
  const viewer=await (await call(user)).json()
  const sections=await (await call(user+'&sections=1')).json()
  assert.deepEqual(Object.keys(sections.panels),['Overview','Performance','Audience','Creatives','Insights','Data Sources'])
  assert.equal(sections.scope,viewer.scope)
  assert(!sections.html)
  assert(!/private.csv|foreign.csv|Import history|parsed_data/.test(JSON.stringify(sections)))
  assert.match(sections.panels['Data Sources'],/public.csv/)
  const compact=await (await call(user+'&compact=1&sections=1')).json()
  assert(compact.html&&!compact.panels)
  assert.deepEqual(viewer.names,['public.csv']);assert(!viewer.canPublish)
  assert.equal((await call(user,{approve:true})).status,403)
  assert.equal((await call(staff,{approve:true})).status,403)
  const focused=await (await call(staff+'&reportOnly=1')).json()
  assert.deepEqual(Object.keys(focused.panels),['Overview','Performance','Audience','Creatives'])
  assert.deepEqual(focused.names,['public.csv'])
  assert(!/private.csv|foreign.csv|Data Sources|View all findings/.test(JSON.stringify(focused)))
  assert.equal((await call(user+'&reportOnly=1&export=zip')).status,400)
  assert.equal((await call('id=foreign&viewer=client&reportOnly=1')).status,404)
  assert.equal((await call('id=private&viewer=client&reportOnly=1&export=xlsx')).status,404)
  assert.equal((await call(staff+'&reportOnly=1&export=xlsx&sheet=99')).status,404)
  const direct=await call(staff+'&reportOnly=1&export=xlsx&sheet=0')
  assert.equal(direct.status,200)
  const directBook=xlsx.read(Buffer.from(await direct.arrayBuffer()),{type:'buffer'})
  assert(!JSON.stringify(directBook.Sheets).includes('private.csv'))
  const staffView=await (await call(staff)).json()
  assert.equal(staffView.names.length,2);assert(!staffView.canPublish)
  state.user='founder'
  assert.equal((await call(staff,{scope:'stale',approve:true,strategy:'test'})).status,409)
  const body={scope:staffView.scope,approve:true,strategy:'approved plan'}
  assert.equal((await call(staff,body)).status,200)
  const after=await (await call(user)).json()
  assert.equal(after.names.length,2);assert.equal(after.strategy,'approved plan')
  assert.equal((await call(staff,{...body,approve:false,strategy:'private draft'})).status,200)
  assert.equal((await (await call(user)).json()).strategy,'approved plan')
  const clientTabs=await (await call(user+'&sections=1')).json()
  assert.match(clientTabs.panels.Insights,/approved plan/)
  assert(!JSON.stringify(clientTabs).includes('private draft'))
  reports[1].published_to_client=false
  const updatedTabs=await (await call(user+'&sections=1')).json()
  assert(!JSON.stringify(updatedTabs).includes('private.csv'))
  assert.equal((await (await call(user)).json()).names.length,1)
  assert.equal((await call(user+'&export=raw&raw=private')).status,403)
  const single=report('campaign','A',true,20)
  single.parsed_data=ingest(campaign,single.file_name,{platform:'meta'},xlsx)
  reports.push(single)
  const path='id=campaign&viewer=client'
  for (const id of ['private','foreign','inactive']) {
    assert.equal((await call('id='+id+'&viewer=client&dashboard=1')).status,404)
  }
  const selected=await (await call(path+'&dashboard=1')).json()
  assert.equal(selected.dashboard.values.length,1)
  assert.equal(selected.dashboard.selected.canExport,true)
  assert(!/private.csv|foreign.csv|public.csv|storage_path|parsed_data/.test(JSON.stringify(selected)))
  const fieldRequest='&fieldsOnly=1&column=4'
  const originalField=await (await call(path+fieldRequest)).json()
  assert.equal(originalField.columns[4].title,'Link clicks')
  assert.equal(originalField.rows[0].value,'12')
  assert.equal((await call(path+'&fieldsOnly=1&column=999')).status,404)
  assert.equal((await call('id=foreign&viewer=client'+fieldRequest)).status,404)
  assert.equal((await call('id=private&viewer=client'+fieldRequest)).status,404)
  const data=await (await call(path+'&sections=1')).json()
  assert.equal(data.analysis.totals.results,2)
  assert.equal(data.analysis.totals.spend,20)
  const response=await call(path+'&export=analysis')
  assert.equal(response.status,200)
  assert.match(response.headers.get('content-disposition'),/2026-08-04-2026-08-11/)
  const file=xlsx.read(Buffer.from(await response.arrayBuffer()),{type:'buffer'})
  assert.equal(file.Sheets['Raw Data'].A2.v,'Launch')
  assert.equal(file.Sheets['Executive Summary'].B6.v,data.analysis.totals.spend)
  assert.equal(file.Sheets['Executive Summary'].B14.v,data.analysis.totals.cpr)
  assert.equal(file.Sheets['Raw Data'].A3,undefined)
  single.published_to_client=false
  assert.equal((await call(path+'&dashboard=1')).status,404)
  assert.equal((await call(path+'&export=analysis')).status,404)
  assert.equal((await call('id=foreign&viewer=client&export=analysis')).status,404)
  assert(state.audits.length>1)
 }finally{hooks.deregister();delete globalThis.__adsMocks}
})
