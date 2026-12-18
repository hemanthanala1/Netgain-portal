import * as XLSX from 'xlsx'
import { randomUUID } from 'node:crypto'
import { authenticateStaffRequest, supabaseAdmin as db } from '../server-guard'
import { recordAdsAudit } from '../report-store'
import { ingest, fingerprint, day } from './import.mjs'
import { analyze, unique } from './analytics.mjs'
import { platforms } from './fields.mjs'

const fail=(error,status=400)=>Response.json({error},{status})
const uuid=/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i
export async function receive(request,preview){
  const {user,errorResponse}=await authenticateStaffRequest(request,'ads:create')
  if(errorResponse||!user)return errorResponse||fail('Staff session required',403)
  if(!db)return fail('Reporting storage unavailable',503)
  try{
    const form=await request.formData()
    const str=k=>String(form.get(k)||'').trim().slice(0,180)
    const clientId=str('clientId'),replace=str('replaceId')||str('replaceReportId')
    const bucket='ads-reports',storage=db.storage.from(bucket)
    const prefix='incoming/'+fingerprint(user.id)+'/'
    if(preview&&str('action')==='stage'){
      const stage=randomUUID()
      const {data,error}=await storage.createSignedUploadUrl(prefix+stage)
      if(error)return fail('Private upload could not start.',503)
      return Response.json({stage,path:prefix+stage,token:data.token},{headers:{'Cache-Control':'no-store'}})
    }
    const stage=str('stage')
    if(stage&&!uuid.test(stage))return fail('Invalid upload reference.')
    if(preview&&stage&&str('action')==='discard'){
      await storage.remove([prefix+stage])
      return Response.json({success:true})
    }
    const file=stage?(await storage.download(prefix+stage)).data:form.get('file')
    if(!file?.size||file.size>50*1024*1024)return fail('Choose a nonempty export up to 50 MB or restart this upload.')
    const name=(stage?String(form.get('fileName')||''):file.name).replace(/[\\/\x00-\x1f]/g,'_')
    if(name.length>240)return fail('Shorten the filename to 240 characters.')
    const options=Object.fromEntries(['platform','account','timezone','currency','order','start','end'].map(k=>[k,str(k)]))
    options.start ||= str('periodStart')
    options.end ||= str('periodEnd')
    if(options.platform&&options.platform!=='auto'&&!Object.hasOwn(platforms,options.platform))return fail('Choose a supported platform.')
    if(options.currency&&!/^[A-Za-z]{3}$/.test(options.currency))return fail('Use a three-letter currency code.')
    if([options.start,options.end].some(s=>s&&day(s)!==s))return fail('Check the date range.')
    const bytes=Buffer.from(await file.arrayBuffer())
    const data=ingest(bytes,name,options,XLSX)
    const {rows,...meta}=data
    const summary=data.missing.length?{}:analyze([{...data,id:'preview'}]).totals
    if(preview)return Response.json({...meta,count:rows.length,summary,
      accounts:unique(rows.map(r=>r.account)),currencies:unique(rows.map(r=>r.currency)),
      zones:unique(rows.map(r=>r.timezone)),daily:rows.some(r=>r.from===r.to),
      sheets:data.sheets.map(s=>({sheet:s.sheet,platform:s.platform,type:s.type,unknown:s.cols.filter(c=>c.inferred).map(c=>c.h)}))})
    if(data.missing.length)return fail('Check '+data.missing.join(', ')+'.')
    if(!clientId || replace&&!uuid.test(replace))return fail('Select a valid client and source.')
    const client=await db.from('crm_clients').select('id').eq('id',clientId).maybeSingle()
    if(!client.data)return fail('Client unavailable.',404)
    if(replace){
      const old=await db.from('ads_reports').select('id').eq('client_id',clientId).eq('status','active').eq('id',replace).maybeSingle()
      if(!old.data)return fail('Select an active source for this client.',409)
    }
    const existing=await db.from('ads_reports').select('id').eq('client_id',clientId).eq('fingerprint',data.fingerprint).eq('status','active').maybeSingle()
    if(existing.error)return fail('Check the Reports migration and retry.',503)
    if(existing.data&&existing.data.id!==replace)return fail('Already imported for this client. Use Replace to correct its settings.',409)
    const path='v2/'+fingerprint(clientId)+'/'+data.fingerprint
    const mime='application/octet-stream'
    const stored=await storage.upload(path,bytes,{contentType:mime,upsert:false})
    if(stored.error){
      const check=await storage.download(path)
      if(!check.data||fingerprint(Buffer.from(await check.data.arrayBuffer()))!==data.fingerprint)return fail('Private storage unavailable. Retry this file.',503)
    }
    const publish=str('publishDirectly')==='true'
    const by=user.email||user.id, currencies=unique(rows.map(r=>r.currency).filter(c=>c!=='N/A'))
    const payload={client_id:clientId,report_name:str('reportName')||name,platform:data.platform,period_start:data.from,period_end:data.to,
      status:'active',published_to_client:publish,published_at:publish?new Date().toISOString():null,published_by:publish?by:null,
      fingerprint:data.fingerprint,replaces:replace||null,import_batch:uuid.test(str('batch'))?str('batch'):randomUUID(),
      file_name:name,file_size_bytes:bytes.length,file_mime_type:mime,storage_path:path,storage_bucket:bucket,
      currency:currencies.length===1?currencies[0]:'N/A',summary_metrics:summary,parsed_data:data,
      dimensions:Object.fromEntries(data.sheets.flatMap(s=>s.cols.map(c=>[c.id,true]))),created_by:by}
    const {data:report,error}=await db.from('ads_reports').insert(payload)
      .select('id,client_id,report_name,platform,period_start,period_end,status,published_to_client,published_at,file_name,file_size_bytes,currency,summary_metrics,created_at,client:crm_clients(id,name,business,email)').single()
    if(error)return fail(error.code==='23505'?'Duplicate file.':'Could not save this version. Check the migration and source selection.',409)
    if(stage)await storage.remove([prefix+stage])
    await recordAdsAudit(replace?'report_replaced':'report_uploaded',report.id,clientId,{batch:payload.import_batch,replace,publish,rows:rows.length},user)
    return Response.json({success:true,report})
  }catch(e){return fail(e instanceof Error?e.message:'Unable to read file.')}
}
