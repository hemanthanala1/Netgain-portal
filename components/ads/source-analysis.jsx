'use client'

import {useState} from 'react'
import {display} from '@/lib/ads/unified/analyzer.mjs'

function Comparison({a,title,rows,metrics}){
  const [expanded,expand]=useState(false)
  const series=metrics.filter(([key])=>rows.some(r=>Number.isFinite(r[key])))
  if(!rows.length||!series.length)return null
  const limits=series.map(([k])=>rows.reduce((max,r)=>Math.max(max,r[k]||0),0))
  return <section className="ar-panel">
    <h3>{title}</h3>
    <div className="ana-legend">{series.map(([key,label],i)=><span key={key}><i className={'ana-s'+i}/>{label}</span>)}</div>
    {(expanded?rows:rows.slice(0,8)).map((r,i)=><div className="ana-row" key={i}>
      <b>{r.name}</b>{r.campaign&&<small> · {r.campaign}</small>}
      {series.map(([k,label],j)=><div key={k} className="ana-bar" aria-label={label}>
        <div><i className={'ana-s'+j} style={{width:(limits[j]>0?Math.max(0,r[k]/limits[j]*100):0)+'%'}}/></div>
        <span>{display(a,k,r[k])}</span>
      </div>)}
    </div>)}
    {rows.length>8&&<button type="button" onClick={()=>expand(v=>!v)}>{expanded?'Show less':'View all '+rows.length}</button>}
  </section>
}
function Ads({a}){
  const [sort,setSort]=useState({key:'results',dir:-1}),[page,setPage]=useState(0)
  const columns=[['campaign','Campaign'],['name','Ad name'],['context','Ad set'],['impressions','Impressions'],['spend','Spend'],['clicks',a.clickLabel],['ctr','CTR'],['results',a.result.name],['cpr','Cost per '+a.result.unit.toLowerCase()]]
    .filter(([key])=>a.sets.ad.some(r=>r[key]!=null&&r[key]!==''))
  const rows=[...a.sets.ad].sort((x,y)=>{
    const l=x[sort.key],r=y[sort.key]
    if(l==null||r==null)return Number(l==null)-Number(r==null)
    return sort.dir*(typeof l==='number'?l-r:l.localeCompare(r,undefined,{numeric:true}))
  })
  if(!rows.length)return null
  return <section className="ar-panel">
    <h3>Ad-level performance</h3>
    <div className="ar-scroll" tabIndex={0}><table><thead><tr>
      {columns.map(([key,title])=><th key={key} aria-sort={sort.key===key?(sort.dir===1?'ascending':'descending'):'none'}>
        <button type="button" onClick={()=>{setPage(0);setSort({key,dir:sort.key===key?-sort.dir:1})}}>{title}{sort.key===key?(sort.dir===1?' ↑':' ↓'):''}</button></th>)}
    </tr></thead><tbody>
      {rows.slice(page*20,page*20+20).map((r,i)=><tr key={i}>{columns.map(([k])=><td className={typeof r[k]==='number'?'ar-number':''} key={k}>
        {typeof r[k]==='string'?r[k]:display(a,k,r[k])}
      </td>)}</tr>)}
    </tbody></table></div>
    {rows.length>20&&<div className="ar-pager">
      <button disabled={!page} type="button" onClick={()=>setPage(page-1)}>Previous</button>
      {page*20+1}–{Math.min(rows.length,(page+1)*20)} of {rows.length}
      <button disabled={(page+1)*20>=rows.length} type="button" onClick={()=>setPage(page+1)}>Next</button>
    </div>}
  </section>
}
export function SourceAnalysis({a,onSheet}){
  const [campaign,choose]=useState(a.primary.name)
  const {sets,result,totals}=a
  const metric=[['spend','Spend'],['results',result.name]]
  const cost='Cost per '+result.unit.toLowerCase()
  const groups=[...sets.group].sort((x,y)=>(x.cpr??Infinity)-(y.cpr??Infinity)||y.spend-x.spend)
  return <div>
    <div className="ar-tools"><b>{a.file}</b>
      {a.options.length>1&&<select aria-label="Worksheet" value={a.index} onChange={e=>onSheet(e.target.value)}>
        {a.options.map(o=><option key={o.i} value={o.i}>{o.name}</option>)}
      </select>}
    </div>
    <div className="ar-caption">{a.platform} · {a.from} – {a.to} · {a.currency} · {a.count.toLocaleString('en-US')} detail rows</div>
    <div className="ar-cards">{[...metric,['cpr','Blended '+cost.toLowerCase()],['ctr','Overall CTR']].map(([k,label])=>
      <section key={k}><span>{label}</span><strong>{display(a,k,totals[k])}</strong></section>)}</div>
    <p>{a.primary.name} · {display(a,'spend',a.primary.spend)} spent · {cost} {display(a,'cpr',a.primary.cpr)}</p>
    {totals.reach!=null&&<p>Reach {display(a,'reach',totals.reach)} across reported rows. Repeat viewers can be counted more than once.</p>}
    {result.onlyReach&&<p>Reach is reported separately. No conversions are recorded in this export.</p>}
    {!result.key&&<p>This file has no measured result column. A dash indicates unavailable data.</p>}
    <div className="ar-platforms">
      <Comparison a={a} title="Campaign performance" rows={sets.campaign} metrics={metric}/>
      <Comparison a={a} title="Ad sets by cost per result" rows={groups} metrics={groups.some(g=>g.cpr!=null)?[['cpr',cost],['results',result.name]]:metric}/>
    </div>
    <section className="ar-panel"><h3>Key findings</h3>
      {a.findings.map((line,i)=><p className="ar-note" key={i}>{line}</p>)}
    </section>
    {(sets.age.length>0||sets.gender.length>0)&&<>
      <div className="ar-tools"><label>Audience by campaign <select value={campaign} onChange={e=>choose(e.target.value)}>
        {sets.campaign.map(r=><option key={r.name}>{r.name}</option>)}</select></label></div>
      <div className="ar-platforms">{[['age','Age groups'],['gender','Gender']].map(([k,label])=>
        <Comparison key={campaign+k} a={a} title={label} rows={sets[k].filter(r=>r.campaign===campaign)} metrics={metric}/>)}</div>
    </>}
    <Ads a={a}/>
  </div>
}
