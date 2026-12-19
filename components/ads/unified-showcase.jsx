'use client'

import {useState,useEffect,useCallback,useRef} from 'react'
import {resolvePortalAuth} from '@/lib/download-helper'
import {Button} from '@/components/ui/button'
import {Download,Loader2} from '@/components/ui/icons'
import {navigateReport,reportTabs} from '@/lib/ads/unified/view.mjs'
import {SourceAnalysis} from './source-analysis'
import './showcase.css'

export async function adsFetch(url,init={},client=false) {
  const auth=await resolvePortalAuth()
  const token=client===auth.isClient?auth.token:''
  const res=await fetch(url,{...init,credentials:'same-origin',cache:'no-store',headers:{
    ...init.headers,...(token?{Authorization:'Bearer '+token}:{})
  }})
  if(!res.ok)throw Error((await res.json().catch(()=>null))?.error||'Unable to complete request. Please retry.')
  return res
}
export async function saveReportFile(url,clientView,type){
  const res=await adsFetch(url,{},clientView)
  const a=document.createElement('a')
  a.href=URL.createObjectURL(await res.blob())
  const header=res.headers.get('Content-Disposition')||''
  const filename=header.match(/filename\*=UTF-8''([^;]+)/i)?.[1]||header.match(/filename="?([^";]+)"?/i)?.[1]||'Netgain.'+type
  try{a.download=decodeURIComponent(filename)}catch{a.download=filename}
  a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000)
}
export function UnifiedShowcase({reportId,clientView=false,compact=false,initialSheet='',reportOnly=false,reportTitle='',downloadUrl=''}){
  const content=useRef(null)
  const [navigation,setNavigation]=useState({query:{},tab:'Overview'})
  const {query:q,tab}=navigation
  const [single,setSingle]=useState(true)
  const [sheet,setSheet]=useState(initialSheet)
  const [response,setResponse]=useState(null),[revision,refresh]=useState(0)
  const [strategy,setStrategy]=useState(''),[action,setBusy]=useState(''),[actionError,setError]=useState('')
  const [status,setStatus]=useState('')
  const tabs=reportOnly?reportTabs.slice(0,4):reportTabs
  const endpoint='/api/ads/showcase?'+new URLSearchParams({...q,sheet,id:reportId,sections:compact?'0':'1',compact:compact?'1':'0',...(reportOnly?{reportOnly:'1'}:{}),viewer:clientView?'client':'admin'})
  const key=endpoint+'#'+revision
  const loading=response?.key!==key
  const model=loading?null:response?.model
  const busy=action||(loading?'Loading report':'')
  const error=actionError||(!loading?response.error:'')
  const analyzing=!reportOnly&&single&&!!model?.analysis
  const reload=useCallback(()=>{setError('');refresh(v=>v+1)},[])
  useEffect(()=>{
    const controller=new AbortController()
    adsFetch(endpoint,{signal:controller.signal},clientView).then(r=>r.json()).then(data=>{
      if(controller.signal.aborted)return
      setResponse({key,model:data});setStrategy(data.strategy)
    }).catch(e=>{if(!controller.signal.aborted)setResponse({key,error:e.message})})
    return ()=>controller.abort()
  },[endpoint,key,clientView])
  async function download(type,id=''){
    setError('');setBusy('Preparing '+type.toUpperCase())
    try{
      await saveReportFile(endpoint+'&export='+type+'&raw='+encodeURIComponent(id),clientView,type)
    }catch(e){setError(e.message)}finally{setBusy('')}
  }
  async function save(approve){
    if(approve&&!window.confirm('Publish the plan and all data in these originals to '+model.client+'?\n\n'+model.names.join('\n')))return
    setBusy('Saving');setError('')
    try{
      await adsFetch(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({scope:model.scope,strategy,approve})})
      setStatus(approve?'Plan and sources published.':'Draft saved.')
      if(approve)window.dispatchEvent(new Event('ads-publication'))
      reload()
    }catch(e){setError(e.message)}finally{setBusy('')}
  }
  function update(key,value){
    if(!key||busy)return
    if((key==='from'&&value&&q.to&&value>q.to)||(key==='to'&&value&&q.from&&value<q.from)){
      setError('The start date must be on or before the end date.')
      return
    }
    if(key==='raw')return download('raw',value)
    if(key==='tab')setSingle(value==='Analyzer')
    if(key==='tab'&&value==='Analyzer')return
    if(key!=='tab'&&strategy!==model.strategy&&!window.confirm('Discard unsaved strategy edits?'))return
    setStatus('');setError('');setNavigation(old=>navigateReport(old,key,value))
  }
  // Native listener also covers selects inserted as server-rendered markup.
  useEffect(()=>{
    const element=content.current
    const handler=e=>update(e.target.dataset.field,e.target.value)
    element?.addEventListener('change',handler)
    return ()=>element?.removeEventListener('change',handler)
  })
  if(compact) return <div className="ar" aria-busy={!!busy}>
    {model?<div dangerouslySetInnerHTML={{__html:model.html}}/>:error?<Button variant="outline" onClick={reload}>Reload campaign summary</Button>:<p role="status">Loading campaign summary…</p>}
  </div>
  return <div className="ar" aria-busy={!!busy}>
    <div className="flex items-center justify-between gap-3 flex-wrap">
      <h2 className="min-w-0 break-words text-xl font-semibold">{reportOnly?(model?.title||reportTitle):model?.client}</h2>
      <div className="ar-tools">
        {reportOnly?<>{downloadUrl&&<Button size="sm" variant="outline" disabled={!!busy} onClick={async()=>{
          setError('');setBusy('Downloading original')
          try{await saveReportFile(downloadUrl,clientView,'xlsx')}catch(e){setError(e.message)}finally{setBusy('')}
        }}><Download className="size-4"/>Download Raw</Button>}
          <Button size="sm" disabled={!!busy||!model?.names.length} onClick={()=>download('xlsx')}>
            <Download className="size-4"/>Download Analyzed Report
          </Button></>:analyzing?<Button disabled={!!busy} onClick={()=>download('analysis')}><Download className="size-4"/>Download Analyzed Report</Button>:['zip','xlsx','pdf'].map((type,i)=><Button key={type} variant="outline" size="sm"
          disabled={!!busy||!model?.names.length||(!i&&!model.complete)}
          title={!i&&!model?.complete?'Clear filters to download entire originals':undefined}
          onClick={()=>download(type)}><Download className="size-4"/>{['Raw files · ZIP','Combined Excel','PDF summary'][i]}</Button>)}
      </div>
    </div>
    {busy&&<p role="status"><Loader2 className="inline size-4 animate-spin"/> {busy}…</p>}
    {error&&<div role="alert">{error} <Button variant="outline" onClick={reload}>Reload</Button>
      {!model&&Object.keys(q).length>0&&<Button variant="outline" onClick={()=>setNavigation({query:{},tab:'Overview'})}>Reset filters</Button>}</div>}
    {status&&<p role="status">{status}</p>}
    {model&&<>
      {/* Only escaped SSR markup from the fixed report renderer. No uploaded HTML. */}
      <div inert={!!busy} onClick={e=>{
        const el=e.target.closest('button[data-k]')
        if(el)update(el.dataset.k,el.dataset.v)
      }} ref={content}>
        {!analyzing&&<div dangerouslySetInnerHTML={{__html:model.controls}}/>}
        <nav aria-label="Report sections">
          {(model.analysis&&!reportOnly?['Analyzer',...tabs]:tabs).map(name=><button type="button" key={name} data-k="tab" data-v={name}
            aria-pressed={name===(analyzing?'Analyzer':tab)}>{name}</button>)}
        </nav>
        {model.analysisError&&<p role="alert">{model.analysisError}</p>}
        {analyzing?<SourceAnalysis key={model.analysis.file+model.analysis.index} a={model.analysis}
          onSheet={value=>{if(strategy===model.strategy||window.confirm('Discard unsaved strategy edits?'))setSheet(value)}}/>:
          <div key={tab} dangerouslySetInnerHTML={{__html:model.panels[tab]}}/>}
      </div>
      {!analyzing&&model.canPublish&&!clientView&&tab==='Insights'&&model.names.length>0&&<section className="ar-panel">
        <h3>Next period strategy</h3>
        <p>{model.approved?'Approved plan':'Draft for review'} · Publishing makes every selected original available to this client.</p>
        <textarea aria-label="Next period strategy" rows={10} maxLength={6000} value={strategy} onChange={e=>setStrategy(e.target.value)}/>
        {!model.complete&&<p>Clear partial file filters before publishing.</p>}
        <div className="ar-tools"><Button disabled={!!busy} onClick={()=>save(false)}>Save draft</Button>
          <Button disabled={!!busy||!model.complete} onClick={()=>save(true)}>Approve &amp; publish {model.names.length} sources</Button></div>
      </section>}
    </>}
  </div>
}
