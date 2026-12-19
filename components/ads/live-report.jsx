'use client'

import {useEffect, useState} from 'react'
import {Button} from '@/components/ui/button'
import {Download, Loader2} from '@/components/ui/icons'
import {ReportFields} from './report-fields'
import {expandDashboard} from '@/lib/ads/unified/dashboard.mjs'
import {adsFetch, saveReportFile, UnifiedShowcase} from './unified-showcase'

// Keep the report and its downloads scoped to the selected upload.
export function LiveReport({reportId, clientView=false, Dashboard, reportTitle='', downloadUrl=''}) {
  const [sheet, choose] = useState('')
  const [attempt, retry] = useState(0)
  const [response, setResponse] = useState(null)
  const [exportError, setExportError] = useState('')
  const [busy, setBusy] = useState(false)
  const [showFields, setShowFields] = useState(false)
  const url = '/api/ads/showcase?' + new URLSearchParams({id:reportId,viewer:clientView?'client':'admin',sheet})
  const key = url+'#'+attempt
  const model = response?.key === key ? response.model : null
  const loadError = response?.key === key ? response.error : ''

  useEffect(() => {
    const controller = new AbortController()
    const {signal} = controller
    adsFetch(url+'&dashboard=1',{signal},clientView).then(r=>r.json()).then(({dashboard,title})=>{
      if(signal.aborted)return
      setResponse({key,model:{dashboard,title,data:dashboard && expandDashboard(dashboard)}})
    }).catch(e=>{if(!signal.aborted)setResponse({key,error:e.message})})
    return () => controller.abort()
  }, [url,clientView,key])

  async function workbook() {
    setBusy(true)
    setExportError('')
    try {
      const selectedSheet = String(model.dashboard.selected.i)
      const params = new URL(url, window.location.origin)
      params.searchParams.set('sheet', selectedSheet)
      if (!model.dashboard.selected.canExport) params.searchParams.set('reportOnly', '1')
      params.searchParams.set('export', model.dashboard.selected.canExport ? 'analysis' : 'xlsx')
      await saveReportFile(params.pathname+params.search,clientView,'xlsx')
    } catch(e) {setExportError(e.message)}
    finally {setBusy(false)}
  }
  if(!model) return loadError ?
    <div role="alert">{loadError} <Button variant="outline" size="sm" onClick={()=>retry(n=>n+1)}>Retry</Button></div> :
    <div className="flex items-center gap-2 py-6 text-sm text-muted-foreground" role="status">
      <Loader2 className="size-4 animate-spin"/> Loading report…
    </div>
  const {dashboard:d, title, data} = model
  if(!d)return <>
    <UnifiedShowcase reportId={reportId} clientView={clientView} reportOnly reportTitle={title||reportTitle} downloadUrl={downloadUrl}/>
    <details className="mt-4 rounded-xl border border-border p-3" onToggle={event=>setShowFields(event.currentTarget.open)}>
      <summary className="cursor-pointer font-medium">All Fields</summary>
      {showFields&&<ReportFields reportId={reportId} clientView={clientView} request={adsFetch}/>}
    </details>
  </>
  return <Dashboard key={d.selected.i} reportTitle={title||reportTitle} reportData={data}
        platformLabel={d.platform} downloadUrl={downloadUrl}
        sourceFields={<ReportFields reportId={reportId} clientView={clientView} sheet={d.selected.i} request={adsFetch}/>}
        sheetPicker={d.options.length>1 && <label className="flex min-w-0 max-w-full flex-col gap-1 text-[11px] font-semibold text-muted-foreground">
          Worksheet
          <select className="h-8 max-w-full rounded-full border bg-background px-3 text-xs text-foreground" value={d.selected.i}
            disabled={busy} onChange={e=>{setExportError('');choose(e.target.value)}}>
            {d.options.map(o=><option key={o.i} value={o.i}>{o.name}</option>)}
          </select>
        </label>}
        actions={<>
          <Button size="sm" className="h-9 gap-1.5 text-xs" disabled={busy}
            title={d.selected.canExport ? "Analyze the original worksheet" : "Analyze the figures available in this saved worksheet"} onClick={workbook}>
            {busy?<Loader2 className="size-4 animate-spin"/>:<Download className="size-4"/>}
            {busy?'Preparing Excel…':'Download Analyzed Report'}
          </Button>
          {exportError && <p role="alert" className="w-full text-xs text-destructive">{exportError}</p>}
        </>}/>
}
