const {registerHooks}=require('node:module')
const test=require('node:test'),assert=require('node:assert/strict')
const files=new Map(),records=[]
let staff=true,failUpload=false
const storage={
 async createSignedUploadUrl(path){return {data:{path,token:'test'}}},
 async upload(p,b){if(failUpload||files.has(p))return {error:true};files.set(p,b);return {}},
 async download(p){return {data:files.has(p)?new Blob([files.get(p)]):null}},
 async remove(list){list.forEach(k=>files.delete(k))}
}
const db={
 storage:{from:()=>storage},
 from(name){
  let rows=name==='crm_clients'?[{id:'tenant1'},{id:'tenant2'}]:records.slice()
  return {select(){return this},eq(k,v){rows=rows.filter(r=>r[k]===v);return this},maybeSingle(){return {data:rows[0]}},
   insert(payload){const r={...payload,id:'00000000-0000-4000-8000-00000000000'+records.length};records.push(r);rows=[r];return this},
   single(){return {data:rows[0]}}}
 }
}
test('Import API checks staff, client, duplicate digest, stage ownership, correction target and bytes',{skip:!registerHooks},async()=>{
 globalThis.__adsImport={supabaseAdmin:db,authenticateStaffRequest:async(req,perm)=>staff&&perm==='ads:create'?{user:{id:'staff',email:'example@test.invalid'}}:{},recordAdsAudit:async()=>{},xlsx:require(process.env.ADS_XLSX||'xlsx')}
 const hooks=registerHooks({resolve(spec,ctx,next){
  if(spec==='xlsx')return {url:'data:text/javascript,export const {read,utils}=globalThis.__adsImport.xlsx',shortCircuit:true}
  if(['../server-guard','../report-store'].includes(spec))return {url:'data:text/javascript,export const {supabaseAdmin,authenticateStaffRequest,recordAdsAudit}=globalThis.__adsImport',shortCircuit:true}
  return next(spec,ctx)
 }})
 try{
  const {receive}=await import('../lib/ads/unified/receive.js')
  const original=Buffer.from('Platform,Campaign,Date,Cost (INR),Impressions\nMeta Ads,A,2026-05-01,3,100\nGoogle Ads,B,2026-05-01,12,200')
  const call=(values,preview=false)=>{
    const form=new FormData()
    if(!values.stage&&!values.action)form.set('file',new File([original],'Mixed.csv'))
    for(const [k,v] of Object.entries(values))form.set(k,v)
    return receive({formData:async()=>form},preview)
  }
  staff=false;assert.equal((await call({clientId:'tenant1'})).status,403)
  staff=true
  const preview=await (await call({},true)).json()
  assert.equal(preview.platform,'mixed');assert.equal(preview.count,2)
  assert.equal((await call({clientId:'missing'})).status,404)
  failUpload=true
  assert.equal((await call({clientId:'tenant1'})).status,503)
  assert.equal(records.length,0)
  failUpload=false
  assert.equal((await call({clientId:'tenant1'})).status,200)
  assert.equal(records[0].published_to_client,false)
  assert.equal(records[0].summary_metrics.spend,15)
  assert(files.get(records[0].storage_path).equals(original))
  assert.equal((await call({clientId:'tenant1'})).status,409)
  assert.equal((await call({clientId:'tenant2',replaceId:records[0].id})).status,409)
  const {stage,path}=await (await call({action:'stage'},true)).json()
  assert.equal((await call({stage:'../other'})).status,400)
  files.set(path,original)
  assert.equal((await call({stage,fileName:'Export.csv',clientId:'tenant2'})).status,200)
  assert(!files.has(path))
  assert.notEqual(records[0].storage_path,records[1].storage_path)
 }finally{hooks.deregister();delete globalThis.__adsImport}
})
