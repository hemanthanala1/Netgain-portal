'use client'

import {useEffect, useState} from 'react'
import {Button} from '@/components/ui/button'
import {Download, Loader2, ArrowLeft, Layers} from '@/components/ui/icons'
import {expandDashboard} from '@/lib/ads/unified/dashboard.mjs'
import {adsFetch, saveReportFile, UnifiedShowcase} from './unified-showcase'

// Keep the selected worksheet and its filters mounted when opening the
// separate, client-wide analysis. Never mix the scopes on the same screen.
export function LiveReport({reportId, clientView=false, Dashboard, reportTitle='', downloadUrl=''}) {
  const [sheet, choose] = useState('')
  const [attempt, retry] = useState(0)
  const [model, setModel] = useState(null)
  const [error, setError] = useState('')
  const [more, setMore] = useState(false)
  const [visited, setVisited] = useState(false)
  const [busy, setBusy] = useState(false)
  const url = '/api/ads/showcase?' + new URLSearchParams({id:reportId,viewer:clientView?'client':'admin',sheet})

  useEffect(() => {
    const controller = new AbortController()
    const {signal} = controller
    setError('')
    setModel(null)
    adsFetch(url+'&dashboard=1',{signal},clientView).then(r=>r.json()).then(({dashboard,title})=>{
      if(signal.aborted)return
      setModel({dashboard,title,data:dashboard && expandDashboard(dashboard)})
    }).catch(e=>{if(!signal.aborted)setError(e.message)})
    return () => controller.abort()
  }, [url,clientView,attempt])

  async function workbook() {
    setBusy(true)
    setError('')
    try {
      await saveReportFile(url+'&export=analysis',clientView,'xlsx')
    } catch(e) {setError(e.message)}
    finally {setBusy(false)}
  }
  if(!model) return error ?
    <div role="alert">{error} <Button variant="outline" size="sm" onClick={()=>retry(n=>n+1)}>Retry</Button></div> :
    <div className="flex items-center gap-2 py-6 text-sm text-muted-foreground" role="status">
      <Loader2 className="size-4 animate-spin"/> Loading report…
    </div>
  const {dashboard:d, title, data} = model
  if(!d)return <UnifiedShowcase reportId={reportId} clientView={clientView}/>
  return <>
    <div hidden={more}>
      <Dashboard key={d.selected.i} reportTitle={title||reportTitle} reportData={data}
        platformLabel={d.platform} downloadUrl={downloadUrl}
        sheetPicker={d.options.length>1 && <label className="flex min-w-0 max-w-full flex-col gap-1 text-[11px] font-semibold text-muted-foreground">
          Worksheet
          <select className="h-8 max-w-full rounded-full border bg-background px-3 text-xs text-foreground" value={d.selected.i}
            disabled={busy} onChange={e=>choose(e.target.value)}>
            {d.options.map(o=><option key={o.i} value={o.i}>{o.name}</option>)}
          </select>
        </label>}
        actions={<>
          {d.selected.canExport && <Button size="sm" className="h-9 gap-1.5 text-xs" disabled={busy}
            title="Full worksheet, including rows hidden by filters" onClick={workbook}>
            {busy?<Loader2 className="size-4 animate-spin"/>:<Download className="size-4"/>}
            {busy?'Preparing Excel…':'Download Analyzed Report'}
          </Button>}
          <Button variant="outline" size="sm" className="h-9 gap-1.5 text-xs" onClick={()=>{setVisited(true);setMore(true)}}>
            <Layers className="size-4"/> More reports &amp; exports
          </Button>
          {error && <p role="alert" className="w-full text-xs text-destructive">{error}</p>}
        </>}/>
    </div>
    {visited && <div hidden={!more}>
      <Button size="sm" variant="outline" className="mb-4 gap-2" onClick={()=>setMore(false)}>
        <ArrowLeft className="size-4"/> Back to this report
      </Button>
      <UnifiedShowcase key={d.selected.i} reportId={reportId} clientView={clientView} initialSheet={String(d.selected.i)}/>
    </div>}
  </>
}
