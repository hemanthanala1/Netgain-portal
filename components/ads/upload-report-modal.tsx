'use client'

import {useState,useRef,useEffect} from 'react'
import {Dialog,DialogContent,DialogDescription,DialogFooter,DialogHeader,DialogTitle} from '@/components/ui/dialog'
import {Button} from '@/components/ui/button'
import {Input} from '@/components/ui/input'
import {UploadPicker} from '@/components/ui/upload-picker'
import {useCRMClients} from '@/hooks/use-crm-clients'
import {supabase} from '@/lib/supabase'
import {adsFetch} from './unified-showcase'
import {platforms} from '@/lib/ads/unified/fields.mjs'

interface Props {
  open:boolean
  onOpenChange:(open:boolean)=>void
  onSuccess:(report:any,single:boolean)=>void
  replaceReport?:{id:string;name:string;clientId:string}|null
  defaultClientId?:string
}
type Item={file:File;id:string;params:Record<string,string>;preview?:any;error?:string;status:string}
const choices=<><option value="auto">Detect all platforms</option>{Object.entries(platforms).map(([id,p])=><option key={id} value={id}>{String(p[0])}</option>)}</>
const selector="h-9 w-full min-w-0 rounded-md border bg-background px-2 text-sm text-foreground"

export function UploadReportModal(props:Props){
  return <Dialog open={props.open} onOpenChange={props.onOpenChange}>
    {props.open&&<Queue {...props}/>}
  </Dialog>
}
function Queue({onOpenChange,onSuccess,replaceReport:replace,defaultClientId}:Props){
  const {clients}=useCRMClients()
  const [client,setClient]=useState(replace?.clientId||defaultClientId||'')
  const [items,set]=useState<Item[]>([])
  const [busy,working]=useState(false)
  const [publish,setPublish]=useState(false)
  const [platform,choose]=useState('auto')
  const [batch]=useState(()=>crypto.randomUUID())
  const staged=useRef(new Map<string,string>())
  function discard(id:string){
    const stage=staged.current.get(id)
    if(!stage)return
    staged.current.delete(id)
    const body=new FormData()
    body.set('action','discard');body.set('stage',stage)
    void adsFetch('/api/ads/parse-preview',{method:'POST',body,keepalive:true}).catch(()=>{})
  }
  useEffect(()=>{
    const uploads=staged.current
    return ()=>{for(const id of uploads.keys())discard(id)}
  },[])
  const patch=(item:Item,values:Partial<Item>)=>set(prev=>prev.map(i=>i.id===item.id?{...i,...values}:i))
  const edit=(item:Item,k:string,v:string)=>patch(item,{params:{...item.params,[k]:v},status:'Review changes',error:''})
  async function run(queue:Item[],save=false){
    working(true)
    const saved:any[]=[]
    const todo=[...queue]
    async function worker(){
      while(todo.length){
        const item=todo.shift()!
        patch(item,{status:save?'Importing…':'Reading…',error:''})
        try{
          if(item.file.size>50*1024*1024)throw Error('Split files larger than 50 MB by date.')
          const body=new FormData()
          if(item.file.size>4000000){
            let stage=staged.current.get(item.id)
            if(!stage){
              patch(item,{status:'Transferring…'})
              const start=new FormData()
              start.set('action','stage')
              const data=await (await adsFetch('/api/ads/parse-preview',{method:'POST',body:start})).json()
              staged.current.set(item.id,data.stage)
              const {error}=await supabase.storage.from('ads-reports').uploadToSignedUrl(data.path,data.token,item.file)
              if(error)throw Error('Transfer failed. Retry this file.')
              stage=String(data.stage)
            }
            body.set('stage',stage)
            body.set('fileName',item.file.name)
            patch(item,{status:save?'Importing…':'Reading…'})
          }else body.set('file',item.file)
          for(const [k,v] of Object.entries({...item.params,batch,clientId:client,replaceId:replace?.id||'',publishDirectly:String(publish)}))body.set(k,v)
          const data=await (await adsFetch('/api/ads/'+(save?'upload':'parse-preview'),{method:'POST',body})).json()
          if(save){staged.current.delete(item.id);saved.push(data.report);patch(item,{status:'Imported'})}
          else patch(item,{status:data.missing.length?'Needs details':'Ready',preview:data})
        }catch(e:any){discard(item.id);patch(item,{status:'Retry',error:e.message})}
      }
    }
    try{
      await Promise.all([worker(),worker()])
      if(saved.length)await onSuccess(saved[saved.length-1],queue.length===1)
      if(save&&saved.length===queue.length)onOpenChange(false)
    }finally{working(false)}
  }
  const pending=items.filter(i=>i.status!=='Imported')
  const ready=pending.filter(i=>i.status==='Ready')
  return <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-2xl" onEscapeKeyDown={e=>{if(busy)e.preventDefault()}} onInteractOutside={e=>{if(busy)e.preventDefault()}}>
    <DialogHeader><DialogTitle>{replace?'Replace source':'Ad Report Analyzer'}</DialogTitle>
      <DialogDescription>CSV, TSV, TXT, XLS, XLSX or XLSM · Up to 50 MB and 50,000 records per file. All matching worksheets are checked.</DialogDescription></DialogHeader>
    <div className="grid gap-3 sm:grid-cols-2">
      <label className="text-xs">Client<select className={selector} value={client} disabled={!!replace||busy||pending.length!==items.length} onChange={e=>setClient(e.target.value)}>
        <option value="">Choose client</option>{clients.map(c=><option key={c.id} value={c.id}>{c.name} {c.business}</option>)}</select></label>
      <label className="text-xs">Ad platform<select className={selector} disabled={busy} value={platform} onChange={e=>choose(e.target.value)}>{choices}</select></label>
    </div>
    <UploadPicker label="Choose files" description="Upload an original Ads Manager CSV or Excel file" spreadsheet fullWidth busy={busy} busyLabel="Processing files…" count={items.length}
      multiple={!replace} accept=".csv,.tsv,.txt,.xls,.xlsx,.xlsm" onPick={files=>{
        const added=files.slice(0,replace?1:undefined).map(file=>({file,id:crypto.randomUUID(),status:'Queued',params:{platform,reportName:replace?.name||file.name}}))
        set(old=>replace?added:[...old,...added]);void run(added)
      }}/>
    <div className="space-y-3" aria-live="polite">{items.map(item=>{
      const p=item.preview
      const input=(k:string,txt:string,type='text')=><label>{txt}<Input type={type} value={item.params[k]||''} onChange={e=>edit(item,k,e.target.value)}/></label>
      return <fieldset key={item.id} disabled={busy||item.status==='Imported'} className="min-w-0 rounded-xl border p-3 text-xs space-y-2">
        <div className="flex justify-between gap-2"><strong className="break-all">{item.file.name}</strong><span>{item.status}</span></div>
        {p&&<><p>{p.platform||'Unknown'} · {p.count} rows · {p.from} – {p.to} · {p.daily?'Daily detail':'Period totals'}</p>
          <p>{[...p.accounts,...p.currencies,...p.zones].join(' · ')}</p>
          <details><summary className="cursor-pointer">{p.sheets.length} sheets · {p.warnings.length} warnings</summary>
            {p.sheets.map((s:any)=><p key={s.sheet}>{s.sheet} · {s.type} · {s.platform} {s.unknown.join(', ')}</p>)}
            {p.warnings.map((w:string)=><p key={w}>{w}</p>)}</details></>}
        {item.error&&<p role="alert" className="text-destructive">{item.error}</p>}
        <details open={p?.missing?.length>0}><summary className="cursor-pointer">{p?.missing.length?'Check '+p.missing.join(', '):'Edit detection and account'}</summary>
          <div className="mt-2 grid gap-2 sm:grid-cols-2">
            {input('reportName','Report name')}
            <label>Platform<select className={selector} value={item.params.platform} onChange={e=>edit(item,'platform',e.target.value)}>{choices}</select></label>
            {input('account','Account override')}{input('timezone','Time zone override')}
            {(!p||p.missing.includes('period'))&&<>{input('start','Missing start','date')}{input('end','Missing end','date')}</>}
            {input('currency','Currency code')}
            <label>Date order<select className={selector} value={item.params.order||''} onChange={e=>edit(item,'order',e.target.value)}><option value="">Automatic</option><option value="dmy">Day first</option><option value="mdy">Month first</option></select></label>
          </div>
        </details>
        {['Retry','Review changes','Needs details'].includes(item.status)&&<Button variant="outline" size="sm" onClick={()=>run([item])}>{item.error?'Retry':'Check changes'}</Button>}
        <Button size="sm" variant="ghost" onClick={()=>{discard(item.id);set(prev=>prev.filter(i=>i.id!==item.id))}}>Remove</Button>
      </fieldset>
    })}</div>
    <label className="text-sm"><input type="checkbox" disabled={busy} checked={publish} onChange={e=>setPublish(e.target.checked)}/> Publish selected originals to this client on import</label>
    <DialogFooter><Button variant="outline" disabled={busy} onClick={()=>onOpenChange(false)}>Close</Button>
      <Button disabled={busy||!client||!ready.length||ready.length!==pending.length} onClick={()=>run(ready,true)}>Import {ready.length} of {pending.length} files</Button></DialogFooter>
  </DialogContent>
}
