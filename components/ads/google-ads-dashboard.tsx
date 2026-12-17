'use client'

import { useMemo, useState } from 'react'
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'
import { Download, FileText, Search, Info, ArrowUpDown } from '@/components/ui/icons'
import { useToast } from '@/hooks/use-toast'
import { downloadAuthorizedFile } from '@/lib/download-helper'
import { formatters } from '@/lib/ads/aggregator'
import { GOOGLE_KIND_LABELS, googleTotals } from '@/lib/ads/google-report'
import type { GoogleReportBundle, GoogleInsightRow } from '@/lib/ads/types'

type Totals = ReturnType<typeof googleTotals>
type Metric = keyof Totals
const METRICS: { key:Metric; label:string; unit:'money'|'number'|'percent'|'ratio'; description:string }[] = [
  {key:'spend',label:'Ad spend',unit:'money',description:'Total imported cost'},
  {key:'impressions',label:'Impressions',unit:'number',description:'Ad displays'},
  {key:'clicks',label:'Clicks',unit:'number',description:'Recorded ad clicks'},
  {key:'ctr',label:'CTR',unit:'percent',description:'Clicks / impressions'},
  {key:'cpc',label:'Avg. CPC',unit:'money',description:'Cost / clicks'},
  {key:'cpm',label:'CPM',unit:'money',description:'Cost per 1,000 impressions'},
  {key:'conversions',label:'Conversions',unit:'number',description:'Reported conversion actions'},
  {key:'cpa',label:'Cost / conversion',unit:'money',description:'Cost / conversions'},
  {key:'cvr',label:'Conversion rate',unit:'percent',description:'Conversions / clicks'},
  {key:'value',label:'Conversion value',unit:'money',description:'Reported value'},
  {key:'roas',label:'ROAS',unit:'ratio',description:'Value / cost'},
  {key:'interactions',label:'Interactions',unit:'number',description:'Recorded interactions'},
  {key:'viewThrough',label:'View-through conversions',unit:'number',description:'Conversions after viewing'}
]
const number = new Intl.NumberFormat('en-IN',{maximumFractionDigits:2})
function formatMetric(key:Metric,v:number|null|undefined,currency:string) {
  if(v==null) return '—'
  const unit=METRICS.find(m=>m.key===key)?.unit
  return unit==='money'?formatters.inr2(v,currency):unit==='percent'?formatters.pct(v):unit==='ratio'?formatters.x(v):number.format(v)
}

export function GoogleAdsDashboard({bundle,reportTitle,clientName,downloadUrl}:{bundle:GoogleReportBundle;reportTitle?:string;clientName?:string;downloadUrl?:string}) {
  const [selected,setSelected]=useState(bundle.primaryIndex)
  const [campaign,setCampaign]=useState('')
  const [query,setQuery]=useState('')
  const [from,setFrom]=useState('')
  const [to,setTo]=useState('')
  const [metric,setMetric]=useState<Metric>('spend')
  const [sort,setSort]=useState<Metric>('spend')
  const [descending,setDescending]=useState(true)
  const [page,setPage]=useState(0)
  const [busy,setBusy]=useState(false)
  const {toast}=useToast()
  const data=bundle.datasets[selected] || bundle.datasets[bundle.primaryIndex]
  const auction=data.kind==='auction'
  const overlap=data.kind==='audiences'
  const campaigns=useMemo(()=>[...new Set(data.rows.map(r=>r.campaign).filter(Boolean))].sort(),[data])
  const hasDays=data.rows.some(r=>!!r.date)
  const scope=useMemo(()=>data.rows.filter(r=>(!campaign || r.campaign===campaign) && (!from || r.date>=from) && (!to || r.date<=to)),[data,campaign,from,to])
  const total=useMemo(()=>googleTotals(scope),[scope])
  const visibleMetrics=METRICS.filter(m=>total[m.key]!=null)
  const availableMetrics=visibleMetrics.filter(m=>m.key!=='value'||total.value!==undefined)
  const activeMetric=availableMetrics.some(m=>m.key===metric)?metric:availableMetrics[0]?.key || 'spend'
  const activeSort=availableMetrics.some(m=>m.key===sort)?sort:activeMetric
  const groups=useMemo(()=>{
    const grouped=new Map<string, GoogleInsightRow[]>()
    scope.forEach((r)=>{
      const key=JSON.stringify([r.label,r.campaign,r.adGroup])
      const values=grouped.get(key)
      if(values) values.push(r); else grouped.set(key,[r])
    })
    return [...grouped.entries()].map(([key,rs])=>({key,label:rs[0].label,campaign:rs[0].campaign,adGroup:rs[0].adGroup,totals:googleTotals(rs),details:rs[0].details}))
  },[scope])
  const daily=useMemo(()=>{
    const byDay=new Map<string,GoogleInsightRow[]>()
    scope.forEach(r=>{if(r.date){const rs=byDay.get(r.date);if(rs)rs.push(r);else byDay.set(r.date,[r])}})
    return [...byDay].sort(([a],[b])=>a.localeCompare(b)).map(([date,rs])=>({date,...googleTotals(rs)}))
  },[scope])
  const ordered=useMemo(()=>groups.filter(g=>[g.label,g.campaign,g.adGroup,...Object.values(g.details)].join(' ').toLowerCase().includes(query.toLowerCase())).sort((a,b)=>{
    const x=a.totals[activeSort],y=b.totals[activeSort]
    if(x==null) return y==null?a.label.localeCompare(b.label):1
    if(y==null) return -1
    return (descending?-1:1)*(x-y) || a.label.localeCompare(b.label)
  }),[groups,query,activeSort,descending])
  const top=[...groups].filter(g=>g.totals[activeMetric]!=null).sort((a,b)=>(b.totals[activeMetric]??0)-(a.totals[activeMetric]??0)).slice(0,8)
  const max=Math.max(1,...top.map(g=>g.totals[activeMetric]??0))
  const auctionHeaders=useMemo(()=>[...new Set(scope.flatMap(r=>Object.keys(r.details)))].filter(h=>/share|rate/i.test(h)),[scope])
  const auctionRows=scope.filter(r=>r.label.toLowerCase().includes(query.toLowerCase()))
  const rowsCount=auction?auctionRows.length:ordered.length
  const pages=Math.max(1,Math.ceil(rowsCount/15))
  const safePage=Math.min(page,pages-1)
  const rowStart=safePage*15
  const selectDataset=(i:number)=>{setSelected(i);setCampaign('');setQuery('');setFrom('');setTo('');setPage(0);setSort('spend');setDescending(true)}
  const metricLabel=METRICS.find(m=>m.key===activeMetric)?.label || 'Metric'
  const spentWithoutConv=groups.filter(g=>(g.totals.spend??0)>0 && g.totals.conversions===0).reduce((sum,g)=>sum+(g.totals.spend??0),0)
  const bestCpc=groups.filter(g=>g.totals.cpc!=null && (g.totals.clicks??0)>=3).sort((a,b)=>(a.totals.cpc??0)-(b.totals.cpc??0))[0]

  return <div className="min-w-0 space-y-5">
    <Card className="overflow-hidden border-border">
      <CardContent className="p-4 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="mb-2 flex flex-wrap items-center gap-2"><Badge variant="secondary">Google Ads</Badge><span className="text-xs text-muted-foreground">{bundle.datasets.length} source{bundle.datasets.length!==1?'s':''}</span></div>
            <h2 className="break-words text-xl font-semibold tracking-tight sm:text-2xl">{reportTitle || 'Campaign performance'}</h2>
            {clientName && <p className="mt-1 text-sm text-muted-foreground">{clientName}</p>}
          </div>
          {downloadUrl && <Button variant="outline" size="sm" disabled={busy} onClick={async()=>{setBusy(true); try {await downloadAuthorizedFile(downloadUrl)} catch(e){toast({title:'Download failed',description:e instanceof Error?e.message:'Unable to download source files.',variant:'destructive'})} finally{setBusy(false)}}}><Download className="mr-2 h-4 w-4"/>{busy?'Downloading…':'Download originals'}</Button>}
        </div>
        <div className="mt-5 flex flex-wrap gap-2" role="group" aria-label="Report sources">
          {bundle.datasets.map((d,i)=><Button key={i} size="sm" variant={i===selected?'default':'outline'} className="h-auto min-h-9 whitespace-normal text-left" onClick={()=>selectDataset(i)} aria-pressed={selected===i}>{i===bundle.primaryIndex?'Overview':GOOGLE_KIND_LABELS[d.kind]}{bundle.datasets.filter(x=>x.kind===d.kind).length>1?' · '+d.name:''}</Button>)}
        </div>
        <div className="mt-4 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
          <FileText className="h-4 w-4 shrink-0"/><span className="break-all">{data.name}</span><span>· {number.format(data.rows.length)} rows</span>
          {data.periodStart && <span>· {formatters.date(data.periodStart)}{data.periodEnd?' – '+formatters.date(data.periodEnd):''}</span>}
        </div>
        {bundle.warnings.map(w=><div key={w} className="mt-2 flex items-start gap-2 text-xs text-muted-foreground"><Info className="mt-0.5 h-3.5 w-3.5 shrink-0"/>{w}</div>)}
      </CardContent>
    </Card>
    {(campaigns.length>0 || hasDays) && <div className="flex flex-wrap items-end gap-3 rounded-xl border bg-card p-3">
      {campaigns.length>0 && <div className="min-w-0 space-y-1"><label htmlFor="google-campaign" className="block text-xs font-medium text-muted-foreground">Campaign</label>
      <select id="google-campaign" className="h-9 min-w-0 max-w-full rounded-md border bg-background px-3 text-sm" value={campaign} onChange={e=>{setCampaign(e.target.value);setPage(0)}}><option value="">All campaigns</option>{campaigns.map(c=><option key={c}>{c}</option>)}</select></div>}
      {hasDays && <><div className="space-y-1"><label htmlFor="google-from" className="block text-xs font-medium text-muted-foreground">From</label><Input id="google-from" type="date" value={from} max={to || undefined} onChange={e=>{setFrom(e.target.value);setPage(0)}} /></div><div className="space-y-1"><label htmlFor="google-to" className="block text-xs font-medium text-muted-foreground">To</label><Input id="google-to" type="date" value={to} min={from || undefined} onChange={e=>{setTo(e.target.value);setPage(0)}} /></div></>}
      <Button size="sm" variant="ghost" onClick={()=>{setCampaign('');setFrom('');setTo('');setQuery('');setPage(0)}}>Reset filters</Button>
    </div>}
    {!auction && !overlap && <>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">
        {visibleMetrics.map(m=><Card key={m.key} className="min-w-0 border-border"><CardContent className="p-3 sm:p-4">
          <p className="text-xs font-medium text-muted-foreground">{m.label}</p>
          <p className="mt-2 break-words text-lg font-semibold tabular-nums tracking-tight sm:text-2xl">{formatMetric(m.key,total[m.key],data.currency)}</p>
          <p className="mt-1 text-xs leading-snug text-muted-foreground">{m.description}</p>
        </CardContent></Card>)}
      </div>
      {!data.metrics.includes('conversions') && <p className="text-xs text-muted-foreground">Conversion metrics were not included in this source. They are not assumed to be zero.</p>}
      {(bestCpc || spentWithoutConv>0) && <div className="grid gap-3 sm:grid-cols-2">
        {bestCpc && <Card><CardContent className="p-4"><p className="text-xs font-medium text-muted-foreground">Lowest CPC (3+ clicks)</p><p className="mt-2 break-words font-semibold">{bestCpc.label}</p><p className="mt-1 text-sm text-muted-foreground">{formatMetric('cpc',bestCpc.totals.cpc,data.currency)} per click · {number.format(bestCpc.totals.clicks??0)} clicks</p></CardContent></Card>}
        {spentWithoutConv>0 && <Card><CardContent className="p-4"><p className="text-xs font-medium text-muted-foreground">Spend with no recorded conversions</p><p className="mt-2 text-xl font-semibold text-amber-700 dark:text-amber-300">{formatMetric('spend',spentWithoutConv,data.currency)}</p><p className="mt-1 text-xs text-muted-foreground">Review these groups before adjusting budgets.</p></CardContent></Card>}
      </div>}
    </>}
    {selected===bundle.primaryIndex && bundle.datasets.length>1 && <Card><CardHeader className="pb-3"><CardTitle className="text-base">Additional insights</CardTitle><CardDescription>Open each source for its own measurements. These figures are not added to overview totals.</CardDescription></CardHeader><CardContent className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {bundle.datasets.map((d,i)=>{if(i===selected)return null;const t=googleTotals(d.rows);return <button type="button" key={i} onClick={()=>selectDataset(i)} className="rounded-lg border bg-background p-3 text-left transition-colors hover:bg-muted/40"><p className="text-xs font-medium text-muted-foreground">{GOOGLE_KIND_LABELS[d.kind]} · {number.format(d.rows.length)} rows</p><p className="mt-2 font-semibold break-words">{d.kind==='auction'?'View competitors':d.kind==='audiences'?'View audience segments':t.conversions!==undefined?`${number.format(t.conversions)} conversions`:t.clicks!==undefined?`${number.format(t.clicks)} clicks`:'View breakdown'}</p><p className="mt-1 truncate text-xs text-muted-foreground" title={d.name}>{d.name}</p></button>})}
    </CardContent></Card>}
    {data.overlapRisk && <p className="rounded-lg border border-amber-500/40 bg-amber-500/5 p-3 text-sm text-amber-800 dark:text-amber-300">This source is segmented by click type or conversion action. Impressions, delivery metrics and calculated rates can overlap; use an unsegmented report for account-wide figures.</p>}
    {overlap && <p className="rounded-lg border bg-muted/30 p-3 text-sm text-muted-foreground">Segments may overlap. Compare individual audiences below; a combined audience total would be misleading.</p>}
    {!auction && <div className="grid min-w-0 gap-4 lg:grid-cols-2">
      {daily.length>1 && !overlap && <Card className="min-w-0">
        <CardHeader className="pb-2"><CardTitle className="text-base">Daily performance</CardTitle><CardDescription>Recorded dates in this template</CardDescription></CardHeader>
        <CardContent><div className="h-64 min-w-0"><ResponsiveContainer width="100%" height="100%"><AreaChart data={daily} margin={{top:8,right:8,left:0,bottom:0}}>
          <CartesianGrid vertical={false} stroke="hsl(var(--border))" strokeDasharray="3 4"/><XAxis dataKey="date" tickFormatter={v=>String(v).slice(5)} tick={{fontSize:11,fill:'hsl(var(--muted-foreground))'}}/><YAxis width={55} tick={{fontSize:11,fill:'hsl(var(--muted-foreground))'}} tickFormatter={v=>formatters.compact(Number(v))}/>
          <Tooltip contentStyle={{background:'hsl(var(--card))',border:'1px solid hsl(var(--border))',borderRadius:8,color:'hsl(var(--foreground))'}} formatter={v=>formatMetric(activeMetric,Number(v),data.currency)} labelFormatter={v=>formatters.date(String(v))}/>
          <Area type="monotone" dataKey={activeMetric} name={metricLabel} stroke="hsl(var(--primary))" fill="hsl(var(--primary) / .13)" strokeWidth={2} connectNulls={false}/>
        </AreaChart></ResponsiveContainer></div></CardContent>
      </Card>}
      <Card className="min-w-0">
        <CardHeader className="pb-3"><div className="flex flex-wrap justify-between gap-3"><div><CardTitle className="text-base">Top groups</CardTitle><CardDescription>Ranked by {metricLabel.toLowerCase()}</CardDescription></div><select aria-label="Chart metric" className="h-9 rounded-md border bg-background px-2 text-sm" value={activeMetric} onChange={e=>setMetric(e.target.value as Metric)}>{availableMetrics.map(m=><option key={m.key} value={m.key}>{m.label}</option>)}</select></div></CardHeader>
        <CardContent className="space-y-3">{top.map(g=><div key={g.key}><div className="mb-1 flex items-start justify-between gap-2 text-xs"><span className="min-w-0 break-words font-medium">{g.label}{g.adGroup && g.adGroup!==g.label && <span className="block text-muted-foreground">{g.adGroup}</span>}</span><span className="shrink-0 tabular-nums">{formatMetric(activeMetric,g.totals[activeMetric],data.currency)}</span></div><div className="h-2 rounded-full bg-muted"><div className="h-2 rounded-full bg-primary/75" style={{width:`${Math.max(0,(g.totals[activeMetric]??0)/max*100)}%`}}/></div></div>)}{!top.length && <p className="text-sm text-muted-foreground">No comparable metric in this selection.</p>}</CardContent>
      </Card>
    </div>}
    {auction && <Card><CardHeader><CardTitle className="text-base">Auction position comparison</CardTitle><CardDescription>Top of page rate from the export. Thresholds and unavailable values are not estimated.</CardDescription></CardHeader><CardContent className="space-y-4">
      {scope.map((r,i)=>{const header=Object.keys(r.details).find(h=>/^top of page rate$/i.test(h));const raw=header?r.details[header]:'';const n=raw && /^\d+(\.\d+)?%$/.test(raw)?Number(raw.slice(0,-1)):null;return <div key={i}><div className="flex justify-between gap-3 text-sm"><span className="min-w-0 break-all">{r.label}</span><span className="shrink-0 tabular-nums">{raw||'—'}</span></div>{n!==null&&<div className="mt-1 h-2 rounded-full bg-muted"><div className={'h-2 rounded-full '+(r.label==='You'?'bg-primary':'bg-muted-foreground/60')} style={{width:`${Math.min(100,n)}%`}}/></div>}</div>})}
    </CardContent></Card>}
    <Card className="min-w-0 overflow-hidden"><CardHeader className="pb-3"><div className="flex flex-wrap items-center justify-between gap-3"><div><CardTitle className="text-base">{auction?'Competitor metrics':GOOGLE_KIND_LABELS[data.kind]+' breakdown'}</CardTitle><CardDescription>{rowsCount} matching {auction?'domains':'groups'}</CardDescription></div><div className="relative w-full sm:w-64"><Search className="absolute left-3 top-3 h-4 w-4 text-muted-foreground"/><Input aria-label="Search report rows" placeholder="Search…" className="pl-9" value={query} onChange={e=>{setQuery(e.target.value);setPage(0)}}/></div></div></CardHeader>
      <CardContent className="px-0 pb-0">
        <div className="overflow-x-auto"><table className="w-full text-left text-xs"><thead className="border-y bg-muted/30 text-muted-foreground"><tr><th className="min-w-[200px] px-4 py-3 font-medium">{auction?'Domain':'Name'}</th>{auction?auctionHeaders.map(h=><th key={h} className="min-w-[120px] px-3 py-3 text-right font-medium">{h}</th>):visibleMetrics.map(m=><th key={m.key} className="whitespace-nowrap px-3 py-3 text-right"><button type="button" className="inline-flex items-center gap-1 font-medium hover:text-foreground" onClick={()=>{setSort(m.key);setDescending(sort===m.key?!descending:true);setPage(0)}}>{m.label}<ArrowUpDown className="h-3 w-3"/></button></th>)}{!auction&&<th className="min-w-[160px] px-3 py-3">Source fields</th>}</tr></thead>
        <tbody className="divide-y divide-border">{auction?auctionRows.slice(rowStart,rowStart+15).map((r,i)=><tr key={i} className="hover:bg-muted/30"><td className="px-4 py-3 font-medium">{r.label}</td>{auctionHeaders.map(h=><td key={h} className="whitespace-nowrap px-3 py-3 text-right tabular-nums">{r.details[h]||'—'}</td>)}</tr>):ordered.slice(rowStart,rowStart+15).map(g=><tr key={g.key} className="align-top hover:bg-muted/30"><td className="px-4 py-3"><span className="font-medium">{g.label}</span><span className="mt-1 block text-muted-foreground">{[g.campaign!==g.label?g.campaign:'',g.adGroup!==g.label?g.adGroup:''].filter(Boolean).join(' · ')}</span></td>{visibleMetrics.map(m=><td key={m.key} className="whitespace-nowrap px-3 py-3 text-right tabular-nums">{formatMetric(m.key,g.totals[m.key],data.currency)}</td>)}<td className="px-3 py-3"><details><summary className="cursor-pointer font-medium text-primary">View fields for first matching row</summary><dl className="mt-2 max-w-[280px] space-y-2">{Object.entries(g.details).map(([k,v])=><div key={k}><dt className="text-muted-foreground">{k}</dt><dd className="break-words">{v}</dd></div>)}</dl></details></td></tr>)}</tbody></table></div>
        {!rowsCount&&<p className="p-6 text-center text-sm text-muted-foreground">No matching rows.</p>}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t p-3 text-xs text-muted-foreground"><span>{rowsCount?rowStart+1:0}–{Math.min(rowStart+15,rowsCount)} of {rowsCount}</span><div className="flex gap-2"><Button variant="outline" size="sm" disabled={!safePage} onClick={()=>setPage(safePage-1)}>Previous</Button><Button variant="outline" size="sm" disabled={safePage+1>=pages} onClick={()=>setPage(safePage+1)}>Next</Button></div></div>
      </CardContent>
    </Card>
  </div>
}
