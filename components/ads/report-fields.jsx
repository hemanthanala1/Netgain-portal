'use client'

import {useEffect,useState} from 'react'
import {Button} from '@/components/ui/button'

export function ReportFields({reportId,clientView=false,sheet='',request}){
  const [selection,setSelection]=useState({})
  const [filter,setFilter]=useState('')
  const [result,setResult]=useState(null)
  const [attempt,retry]=useState(0)
  const params=new URLSearchParams({id:reportId,viewer:clientView?'client':'admin',fieldsOnly:'1',sheet:String(sheet),...selection})
  const url='/api/ads/showcase?'+params
  const key=url+'#'+attempt
  useEffect(()=>{
    const controller=new AbortController()
    request(url,{signal:controller.signal},clientView).then(r=>r.json()).then(model=>{
      if(!controller.signal.aborted)setResult({key,model})
    }).catch(e=>{if(!controller.signal.aborted)setResult({key,error:e.message})})
    return ()=>controller.abort()
  },[clientView,key,request,url])
  const pending=result?.key!==key
  const m=result?.model
  const error=!pending&&result?.error
  const matches=m?.columns.filter(c=>[c.title,c.label,c.kind,'Column '+(c.i+1)].join(' ').toLowerCase().includes(filter.trim().toLowerCase()))||[]
  const view=matches.some(c=>c.i===m?.column)?matches:m?.columns[m.column]?[m.columns[m.column],...matches]:matches
  return <section className="min-w-0 rounded-xl border border-border bg-card p-4 text-card-foreground" aria-busy={pending}>
    <h3 className="font-semibold">Fields in this upload</h3>
    <p className="mt-1 text-sm text-muted-foreground">Search any original column and inspect its values. Unmapped columns stay out of totals. Duplicate columns are shown separately, not counted twice. Long values are shortened here.</p>
    {error&&<p role="alert" className="mt-3 text-sm text-destructive">{error} <Button variant="outline" size="sm" onClick={()=>retry(v=>v+1)}>Retry</Button></p>}
    {pending&&<p role="status" className="mt-2 text-sm text-muted-foreground">Loading fields…</p>}
    {m&&<div className="mt-4 space-y-3">
      <div className="grid min-w-0 gap-3 sm:grid-cols-2">
        <label className="grid min-w-0 gap-1 text-sm">Worksheet
          <select className="h-10 min-w-0 w-full rounded-lg border bg-background px-2" value={m.sheet} disabled={pending}
            onChange={e=>{setFilter('');setSelection({fieldSheet:e.target.value})}}>
            {m.sheets.map(s=><option key={s.i} value={s.i}>{s.label}</option>)}
          </select>
        </label>
        <label className="grid min-w-0 gap-1 text-sm">Find a field
          <input className="h-10 min-w-0 w-full rounded-lg border bg-background px-2" value={filter}
            placeholder="e.g. Conversion value" onChange={e=>setFilter(e.target.value)}/>
        </label>
      </div>
      <label className="grid min-w-0 gap-1 text-sm">Column ({matches.length} of {m.columns.length} shown)
        <select className="h-10 min-w-0 w-full rounded-lg border bg-background px-2" value={m.column} disabled={pending}
          onChange={e=>setSelection({fieldSheet:m.sheet,column:e.target.value})}>
          {view.map(c=><option key={c.i} value={c.i}>{c.i+1}. {c.title} · {c.kind}</option>)}
        </select>
      </label>
      {filter&&!matches.length&&<p className="text-sm text-muted-foreground">No fields match your search.</p>}
      {!pending&&!error&&<>
        <p className="break-words text-sm text-muted-foreground">{m.columns[m.column]?.label||'Unmapped source field'} · {m.columns[m.column]?.kind}</p>
        <div className="max-h-72 overflow-auto rounded-lg border">
          <table className="w-full table-fixed text-left text-sm">
            <thead className="bg-muted"><tr><th className="w-20 p-2">Row</th><th className="break-words p-2">Original value</th></tr></thead>
            <tbody>{m.rows.map(row=><tr key={row.line} className="border-t"><td className="p-2">{row.line}</td><td className="p-2 [overflow-wrap:anywhere]">{row.value||<span className="text-muted-foreground">Blank</span>}</td></tr>)}</tbody>
          </table>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
          <Button variant="outline" size="sm" disabled={!m.page} onClick={()=>setSelection({fieldSheet:m.sheet,column:m.column,page:m.page-1})}>Previous</Button>
          <Button variant="outline" size="sm" disabled={(m.page+1)*m.pageSize>=m.total} onClick={()=>setSelection({fieldSheet:m.sheet,column:m.column,page:m.page+1})}>Next</Button>
          <span>{m.total?m.page*m.pageSize+1:0}–{Math.min((m.page+1)*m.pageSize,m.total)} of {m.total} rows</span>
        </div>
      </>}
    </div>}
  </section>
}
