import { dashboard } from '@/lib/ads/unified/dashboard.mjs'
import { analyzeSheet } from '@/lib/ads/unified/analyzer.mjs'
import { analysisWorkbook } from '@/lib/ads/unified/analysis-xlsx.mjs'
import { brief } from '@/lib/ads/unified/pdf.mjs'
import { readFile } from 'node:fs/promises'
import { authenticateClientRequest, authenticateStaffRequest, supabaseAdmin as db } from '@/lib/ads/server-guard'
import { getReportFileBuffer } from '@/lib/ads/storage'
import { recordAdsAudit } from '@/lib/ads/report-store'
import { analyze, legacy } from '@/lib/ads/unified/analytics.mjs'
import { day, fingerprint, ingest, readSheets } from '@/lib/ads/unified/import.mjs'
import { scope, visible } from '@/lib/ads/unified/scope.mjs'
import { archive, workbook, paper } from '@/lib/ads/unified/export.mjs'
import { plan } from '@/lib/ads/unified/model.mjs'
import { sourceFields } from '@/lib/ads/unified/source-fields.mjs'
import { render, renderSections } from '@/lib/ads/unified/view.mjs'

export const dynamic='force-dynamic'
export const maxDuration=90
const headers={'Cache-Control':'private, no-store'}
const fail=(error,status=400)=>Response.json({error},{status,headers})
const cache=new Map()
const summaries=new Map()
function summary(documents,records,q,clientId,client){
  const key=JSON.stringify([clientId,client,records.map(r=>[r.id,r.updated_at]),q.platform,q.account,q.campaign,q.currency,q.from,q.to])
  if(!summaries.has(key)){
    const result=analyze(documents,q)
    if(result.raw.length>10000)return result
    summaries.set(key,result)
    if(summaries.size>12)summaries.delete(summaries.keys().next().value)
  }
  const result=summaries.get(key)
  return {...result,sources:result.sources.map(s=>({...s}))}
}
async function load(clientId,client){
  const records=[]
  for(let start=0;;start+=200){
    let req=db.from('ads_reports').select('id,client_id,created_at,updated_at,status,published_to_client,report_name,file_name,file_size_bytes,storage_path')
      .eq('client_id',clientId).eq('status','active').order('id')
    if(client)req=req.eq('published_to_client',true)
    const {data,error}=await req.range(start,start+199)
    if(error)throw error
    records.push(...data)
    if(data.length<200)break
  }
  const documents=[]
  for(let i=0;i<records.length;i+=6){
    const batch=records.slice(i,i+6)
    const missing=batch.filter(r=>!cache.has(JSON.stringify([clientId,r.id,r.updated_at])))
    const fetched=new Map()
    if(missing.length){
      let req=db.from('ads_reports').select('id,client_id,created_at,updated_at,platform,status,period_start,period_end,published_to_client,file_name,currency,parsed_data')
        .eq('client_id',clientId).eq('status','active').in('id',missing.map(r=>r.id))
      if(client)req=req.eq('published_to_client',true)
      const {data,error}=await req
      if(error)throw error
      for(const r of data)if(visible(r,clientId,client))fetched.set(r.id,r)
    }
    for(const meta of batch){
      const key=JSON.stringify([clientId,meta.id,meta.updated_at])
      if(!visible(meta,clientId,client))throw Error('Invalid source')
      let doc=cache.get(key)
      if(!doc){
        const row=fetched.get(meta.id)
        if(!row||row.updated_at!==meta.updated_at)throw Error('Source changed')
        doc=legacy(row)
        if(doc.rows.length<=5000)cache.set(key,doc)
        if(cache.size>24)cache.delete(cache.keys().next().value)
      }
      documents.push(doc)
    }
  }
  return {records,documents}
}
async function pdf(d){
  const [{default:puppeteer},{default:chromium},css]=await Promise.all([
    import('puppeteer-core'),import('@sparticuz/chromium'),
    readFile(process.cwd()+'/components/ads/showcase.css','utf8')
  ])
  const browser=await puppeteer.launch({args:chromium.args,headless:true,executablePath:process.env.CHROME_EXECUTABLE_PATH||await chromium.executablePath()})
  try{
    const page=await browser.newPage()
    await page.setJavaScriptEnabled(false)
    await page.setOfflineMode(true)
    await page.setContent(paper(d,css),{waitUntil:'load'})
    return await page.pdf({format:'A4',printBackground:true,preferCSSPageSize:true})
  }finally{await browser.close()}
}
// Analyze only the file opened by the viewer. The combined tabs intentionally
// have a wider scope and must never determine the rows in a single-source XLSX.
async function sourceAnalysis(doc,record,q,download){
  let bytes,source=doc
  const historical=doc.sheets[0]?.sheet==='Legacy import'
  if(historical||download){
    const file=await getReportFileBuffer(record.storage_path)
    bytes=file.buffer
    if(!bytes||doc.fingerprint&&fingerprint(bytes)!==doc.fingerprint)throw Error('Original unavailable')
  }
  if(historical){
    const XLSX=await import('xlsx')
    const currency=doc.rows[0]?.currency
    source=ingest(bytes,doc.name,{platform:doc.platform,currency:/^[A-Z]{3}$/.test(currency)?currency:''},XLSX)
    if(source.missing.length)return null
  }
  const options=source.sheets.flatMap((s,i)=>{
    const keys=new Set(s.cols.map(c=>c.id))
    return keys.has('campaign')&&keys.has('spend')&&!s.cols.some(c=>c.date)?[{i,name:s.sheet}]:[]
  })
  const selected=q.sheet?options.find(x=>x.i===Number(q.sheet)):options[0]
  if(!selected)return null
  const a=analyzeSheet(source,selected.i)
  if(!a)return null
  if(!download)return {...a,options,findings:a.findings.map(f=>f.text)}
  const XLSX=await import('xlsx')
  const table=readSheets(bytes,doc.name,XLSX,true).find(([name])=>name===selected.name)?.[1]
  if(!table||!source.sheets[selected.i].header)throw Error('Missing source sheet')
  return {a,bytes:analysisWorkbook(a,source,table,record.report_name||doc.name)}
}
async function serve(request,edit){
  try{
    const q=Object.fromEntries(new URL(request.url).searchParams)
    const client=q.viewer==='client'
    if(client&&edit)return fail('Staff only.',403)
    const auth=client?await authenticateClientRequest(request):await authenticateStaffRequest(request,edit?'ads:create':'ads:read')
    if(auth.errorResponse)return auth.errorResponse
    if(client?!auth.session?.clientId:!auth.user)return fail('Sign in required.',401)
    if(!db)return fail('Reporting unavailable.',503)
    if(q.from&&day(q.from)!==q.from||q.to&&day(q.to)!==q.to||q.from&&q.to&&q.from>q.to)return fail('Check the date range.')
    const single=!edit&&!q.export&&q.dashboard==='1'
    const worksheetExport=!edit&&q.export==='analysis'
    const fieldsOnly=!edit&&!q.export&&q.fieldsOnly==='1'
    const reportOnly=!edit&&q.reportOnly==='1'
    if(reportOnly&&q.export&&q.export!=='xlsx')return fail('Invalid export format.')
    const columns=single||reportOnly||worksheetExport||fieldsOnly?'id,client_id,status,published_to_client,report_name,file_name,platform,period_start,period_end,created_at,currency,parsed_data,updated_at,storage_path':
      'id,client_id,status,published_to_client,client:crm_clients(name,business)'
    let anchor=db.from('ads_reports').select(columns).eq('id',q.id).eq('status','active')
    if(client)anchor=anchor.eq('client_id',auth.session.clientId).eq('published_to_client',true)
    const {data:record,error:anchorError}=await anchor.maybeSingle()
    if(anchorError)throw anchorError
    const clientId=client?auth.session.clientId:record?.client_id
    if(!clientId||!visible(record,clientId,client))return fail('Report unavailable.',404)
    if(fieldsOnly){
      const saved=legacy(record)
      const {buffer}=await getReportFileBuffer(record.storage_path)
      if(!buffer||saved.fingerprint&&fingerprint(buffer)!==saved.fingerprint)return fail('The original file is unavailable. Use the saved field list or upload the original again.',409)
      const XLSX=await import('xlsx')
      const tables=readSheets(buffer,saved.name,XLSX)
      let doc=saved
      if(saved.sheets[0]?.sheet==='Legacy import'){
        try{doc=ingest(buffer,saved.name,{platform:record.platform,currency:record.currency,start:record.period_start,end:record.period_end},XLSX)}
        catch{doc={sheets:[]}}
      }
      const view=sourceFields(tables,doc,q)
      return view?Response.json(view,{headers}):fail('This worksheet or column is unavailable.',404)
    }
    if(single){
      const data=dashboard(legacy(record),q.sheet)
      if(!data)return Response.json({dashboard:null,title:record.report_name||record.file_name},{headers})
      if(Buffer.byteLength(JSON.stringify(data))>3900000)return Response.json({dashboard:null,title:record.report_name||record.file_name},{headers})
      return Response.json({dashboard:data,title:record.report_name||record.file_name},{headers})
    }
    // A single-report fallback must never blend other uploads for the same client.
    if(reportOnly){
      const doc=legacy(record)
      const selectedSheet=q.sheet==null||q.sheet===''?null:Number(q.sheet)
      if(selectedSheet!==null&&(!Number.isInteger(selectedSheet)||!doc.sheets[selectedSheet]))return fail('Worksheet unavailable.',404)
      const selected=selectedSheet===null?doc:{...doc,rows:doc.rows.filter(row=>row.sheet===selectedSheet)}
      const d=analyze([selected],q)
      d.client=record.report_name||record.file_name
      if(!q.export){
        return Response.json({...renderSections(d,q,client,true),title:d.client,
          names:d.sources.map(source=>source.name)}, {headers})
      }
      if(!d.sources.length)return fail('No rows match these filters.')
      const bytes=workbook(d)
      await recordAdsAudit('report_downloaded',q.id,clientId,{format:'xlsx',ids:[q.id]},auth.user||{id:clientId})
      return new Response(new Blob([bytes]).stream(),{headers:{...headers,
        'Content-Type':'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        'Content-Disposition':"attachment; filename*=UTF-8''Netgain-Analyzed-"+d.from+'-'+d.to+'.xlsx'}})
    }
    if(worksheetExport){
      let result
      try{result=await sourceAnalysis(legacy(record),record,q,true)}
      catch{return fail('The original worksheet is unavailable. Re-upload the original to export it.',409)}
      if(!result)return fail('Choose a campaign export with a single currency and platform.')
      const {a,bytes}=result
      await recordAdsAudit('report_downloaded',q.id,clientId,{format:'analysis',ids:[q.id],sheet:a.index},auth.user||{id:clientId})
      return new Response(new Blob([bytes]).stream(),{headers:{...headers,'Content-Type':'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        'Content-Disposition':"attachment; filename*=UTF-8''Netgain-Analyzed-"+a.from+'-'+a.to+'.xlsx'}})
    }
    const {records,documents}=await load(clientId,client)
    const anchorIndex=records.findIndex(r=>r.id===q.id)
    if(anchorIndex<0)return fail('Report unavailable.',404)
    const source=records[anchorIndex],doc=documents[anchorIndex]
    const d=summary(documents,records,q,clientId,client)
    d.client=record.client?.business||record.client?.name||'Campaigns'
    const {key,filters,ids,complete}=scope(d,q,documents)
    if(edit){
      const body=await request.json()
      if(body.scope!==key||!ids.length)return fail('The selection changed. Reload before saving.',409)
      const approve=body.approve===true
      if(approve&&!complete)return fail('Select the full scope of each original before publishing.',409)
      if(typeof body.strategy!=='string'||body.strategy.length>6000)return fail('Use up to 6,000 characters.')
      const {error}=await db.rpc('ads_save_edition',{p_client:clientId,p_key:key,p_filters:filters,p_ids:ids,
        p_snapshot:{totals:d.totals,comparison:d.comparison,insights:d.insights},p_strategy:body.strategy,p_approve:approve,p_author:auth.user.email||auth.user.id})
      if(error)return fail('Check the migration and reload the active sources.',409)
      await recordAdsAudit(approve?'report_published':'strategy_saved',q.id,clientId,{ids,filters},auth.user)
      return Response.json({saved:true},{headers})
    }
    let edition=db.from('ads_editions').select('approved,strategy').eq('client_id',clientId).eq('scope_key',key)
    if(client)edition=edition.eq('approved',true)
    const {data:latest,error}=await edition.order('created_at',{ascending:false}).limit(1).maybeSingle()
    if(error)return fail('The reporting migration is required.',503)
    d.strategy=latest?.strategy??(client?'':plan(d))
    if(!client&&q.tab==='Data Sources'&&q.dim==='Import history'){
      const history=await db.from('ads_reports').select('id,report_name,created_at,status,replaces,import_batch,platform')
        .eq('client_id',clientId).order('created_at',{ascending:false}).limit(500)
      if(history.error)return fail('Could not load import history.',503)
      d.history=history.data
    }
    if(!q.export){
      // Send only rendered, authorized panels. Keep raw rows on the server.
      const view=q.sections==='1'&&q.compact!=='1'?renderSections(d,q,client):{html:render(d,q,client)}
      let analysis=null,analysisError=''
      if(view.panels){
        try{analysis=await sourceAnalysis(doc,source,q,false)}
        catch{analysisError='Could not read this original. Check the source or replace it with a fresh export.'}
      }
      return Response.json({...view,analysis,analysisError,canPublish:!client&&auth.user.permissions.some(p=>['all','ads','ads:create'].includes(p)),
        scope:key,complete,strategy:d.strategy,approved:latest?.approved,names:d.sources.map(s=>s.name),client:d.client},{headers})
    }
    if(!ids.length)return fail('No sources selected.')
    let bytes,filename='Netgain-'+d.from+'-'+d.to+'.'+q.export
    if(q.export==='xlsx')bytes=workbook(d)
    else if(q.export==='pdf')bytes=brief(d) || await pdf(d)
    else if(['zip','raw'].includes(q.export)){
      const selected=records.filter(r=>ids.includes(r.id)&&(q.export==='zip'||q.raw===r.id))
      if(!selected.length||selected.some(r=>!d.sources.find(s=>s.id===r.id)?.rawAllowed))return fail('Clear filters to include the entire original.',403)
      if(selected.reduce((n,r)=>n+Number(r.file_size_bytes),0)>50000000)return fail('Select fewer sources or download individually.')
      const files=[]
      for(const r of selected){
        const {buffer}=await getReportFileBuffer(r.storage_path)
        const digest=d.sources.find(s=>s.id===r.id).fingerprint
        if(!buffer||digest&&fingerprint(buffer)!==digest)return fail('An original failed verification. Retry the download.',409)
        const name=r.file_name.replace(/[\\/\x00-\x1f]/g,'_')
        files.push([selected.filter(x=>x.file_name===r.file_name).length>1?r.id+'/'+name:name,buffer])
      }
      if(q.export==='raw')[filename,bytes]=files[0]
      else bytes=archive(files)
    }else return fail('Invalid export format.')
    await recordAdsAudit('report_downloaded',q.id,clientId,{format:q.export,ids,filters},auth.user||{id:clientId})
    const mime={zip:'application/zip',pdf:'application/pdf',xlsx:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}
    return new Response(new Blob([bytes]).stream(),{headers:{...headers,'Content-Type':mime[q.export]||'application/octet-stream',
      'Content-Disposition':"attachment; filename*=UTF-8''"+encodeURIComponent(filename).replaceAll("'","%27")}})
  }catch(e){console.error('Ads Showcase',e.code||e.name);return fail('Unable to process the report. Narrow the dates or retry.',500)}
}
export function GET(request){return serve(request,false)}
export function POST(request){return serve(request,true)}
