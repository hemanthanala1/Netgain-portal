import {fields,platforms} from './fields.mjs'
import {sum,unique,groups,byPeriod,breakdown} from './analytics.mjs'
export const labels={name:'Name',platform:'Platform',from:'Start',to:'End',sheet:'Sheet',source:'Original file',line:'Row',role:'Role',type:'Report',notes:'Definition',basis:'Click type',previous:'Previous',current:'Current',change:'Change',scope:'Scope'}
export const label=k=>fields[k]?.label||labels[k]||k
export const sections={
  Performance:['campaign','campaignId','group','groupId','campaignType','objective','keyword','term','match','domain','clickType','network','product','assetGroup','traffic','event','hour','weekday','placement','publisher','device'],
  Audience:['age','gender','audience','industry','jobFunction','jobTitle','seniority','company','companySize','region','country','city','location','language','parentalStatus','income','affinity','interests','market'],
  Creatives:['ad','adId','creative','creativeId','post','headline','headline1','description1','format','assetId','content','adType','primaryText','destinationUrl']
}
const ok=Number.isFinite
export const measureOrder=['spend','impressions','clicks','ctr','cpc','reach','frequency','cpm','leads','cpl','conversions','cpa','purchases','cpp','purchaseRoas','roas','results','cpr','lpv','costLpv','views','videoViews']
export const keysOf=rows=>unique(rows.flatMap(r=>Object.keys(r)))
export function metricLabel(k,basis){
  if(k==='clicks'&&basis)return label(basis)
  if(k==='ctr'||k==='cpc'){
    const prefix={linkClicks:'Link ',outboundClicks:'Outbound ',allClicks:'All ' }[basis]
    if(prefix)return prefix+label(k)
  }
  return label(k)
}
export function kpis(d){
  const t=d.totals
  const pairs=[['leads','cpl'],['purchases','cpp'],['conversions','cpa'],['results','cpr'],['clicks','cpc']]
  const priority=pairs.find(([key])=>ok(t[key]))||[]
  return unique(['spend','impressions',...priority,'clicks','ctr','reach','cpm','views','engagements','videoViews','delivered','orders','sales'])
    .filter(k=>ok(t[k])).slice(0,4).map(k=>({key:k,name:metricLabel(k,d.basis),current:t[k],previous:d.previous[k]}))
}
export function available(d,section){
  const keys=new Set(d.facts.flatMap(r=>Object.keys(r.m)))
  return (sections[section]||[]).filter(k=>keys.has(k))
}
export function detail(d,k){
  if(k==='daily')return d.trend
  if(k==='domain')return d.facts.filter(r=>r.m.domain).map(r=>({name:r.m.domain,from:r.from,to:r.to,...r.m}))
  const entries=[]
  const set=d.facts.filter(r=>r.m[k])
  // Never add audience, click-type and keyword views together in a campaign table.
  const byScope=groups(set,r=>JSON.stringify([r.platform,r.account,r.currency]))
  const main=new Set(d.primary)
  for(const list of byScope.values()){
    let rows=list.filter(r=>main.has(r))
    if(!rows.length){
      const types=unique(list.map(r=>r.type))
      rows=list.filter(r=>r.type===(types.includes(k)?k:types[0]))
    }
    const first=rows[0]
    const dimensions=['group','ad','creative','keyword','term'].includes(k)?['campaign','group'].filter(x=>x!==k):[]
    const parts=groups(rows,r=>JSON.stringify([r.m[k+'Id']||r.m[k],...dimensions.map(a=>r.m[a+'Id']||r.m[a])]))
    for(const facts of parts.values()){
      const m=facts[0].m
      entries.push({name:m[k],platform:platforms[first.platform]?.[0],account:first.account,currency:first.currency,
        ...Object.fromEntries(dimensions.map(x=>[x,m[x]])),...sum(facts)})
    }
  }
  return entries.sort((a,b)=>(b.spend??b.impressions??0)-(a.spend??a.impressions??0))
}
export function sourceRows(d){
  const index=new Map(d.sources.map(s=>[s.id,s]))
  const selected=new Set(d.primary.map(r=>[r.source,r.sheet,r.line,r.from].join('|')))
  return d.raw.map(r=>{
    const s=index.get(r.source),sheet=s.sheets[r.sheet],m={}
    for(const [k,v] of Object.entries(r.m)){
      let name=k
      if(/^extra\d+$/.test(k)){
        const i=+k.slice(5),col=sheet.cols.find(c=>c.i===i||c.id===k)
        name='Column '+(i+1)+' · '+(col?.h||k)
      }
      m[name]=v
    }
    return {source:s.name,sheet:sheet.sheet,line:r.line,from:r.from,to:r.to,platform:r.platform,account:r.account,currency:r.currency,
      timezone:r.timezone,type:r.type,role:r.total?'Source total':selected.has([r.source,r.sheet,r.line,r.from].join('|'))?'Headline':'Detail',...m}
  })
}
export function glossary(d){
  const keys=new Set([...keysOf(d.raw.map(r=>r.m)),...keysOf(d.comparison)])
  return [...keys].filter(k=>fields[k]).map(k=>({name:label(k),unit:fields[k].unit,aggregation:fields[k].aggregation,notes:fields[k].description}))
}
export function periods(d,grain){
  if(grain==='day'||!grain)return d.trend
  const daily=d.facts.filter(r=>r.from===r.to)
  if(!daily.length)return byPeriod(d.primary,grain)
  const data=new Map()
  for(const row of d.trend){
    const key=grain==='month'?row.name.slice(0,7):new Date(Date.parse(row.name)-86400000*((new Date(row.name).getUTCDay()+6)%7)).toISOString().slice(0,10)
    if(!data.has(key))data.set(key,[])
    data.get(key).push({m:row,currency:d.currency,platform:'period'})
  }
  return [...data].map(([name,rows])=>({name,...sum(rows)}))
}
export function plan(d){
  const items=[]
  const clicks=d.comparison.reduce((n,p)=>n+(p.clicks||0),0)
  if(clicks && d.insights.some(i=>i.title.includes('Outcomes unavailable')||i.title.includes('No recorded conversions')))
    items.push('Before launch — Validate each form and call conversion against a test record. Target one matching event per verified submission.')
  if(d.facts.some(r=>r.m.keyword))
    items.push('Search — Review actual queries for the highest-spend keywords. Compare exact and broad match using qualified inquiries per 1,000 in account currency.')
  if(d.facts.some(r=>r.m.audience))
    items.push('Audience — Compare the strongest segment with a broad control on the same creative. Keep spend and attribution windows equal.')
  if(d.facts.some(r=>r.m.ad||r.m.creative))
    items.push('Creative — Keep the leading ad as a control. Change one headline or opening frame and compare cost per qualified visit.')
  if(d.totals.spend>0)
    items.push('Budget — Use '+d.currency+' '+d.totals.spend.toFixed(2)+' as the period baseline. Only move spend once the test has a comparable outcome measure.')
  if(d.previous.cpc>0)items.push('Prior period — Review current CPC against '+d.currency+' '+d.previous.cpc.toFixed(2)+' before scaling.')
  return (items.length?items:d.insights.slice(0,5).map(i=>i.action+' '+i.experiment)).join('\n\n')
}
export function allocation(d){
  if(!d.totals.spend || !d.currency)return []
  const rows=d.comparison.length>1?d.comparison:breakdown(d.primary,'campaign')
  const items=rows.filter(p=>p.spend>0).sort((a,b)=>b.spend-a.spend)
  if(items.length<2||Math.abs(items.reduce((s,x)=>s+x.spend,0)-d.totals.spend)>.01)return []
  return items.length>5?[...items.slice(0,4),{name:'Other',spend:items.slice(4).reduce((s,x)=>s+x.spend,0)}]:items
}
