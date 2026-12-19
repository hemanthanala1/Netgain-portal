// One source, one sheet, one period. Do not reconcile away repeated export
// rows here. Every detail row must contribute exactly once as in SUMIFS.
import {platforms} from './fields.mjs'

const distinct=values=>[...new Set(values.filter(Boolean))]
const finite=Number.isFinite
const norm=x=>String(x??'').trim().toLowerCase()
const reach=/^(reach|impressions?|people reached|accounts? reached|awareness)$/i
const order=new Intl.Collator('en',{numeric:true,sensitivity:'base',ignorePunctuation:true})
const ratio=(a,b)=>finite(a)&&b>0?a/b:null
const sum=(rows,k)=>k?rows.reduce((n,r)=>n+(finite(r.m[k])?r.m[k]:0),0):null
export const symbol=code=>{
  if(!/^[A-Z]{3}$/.test(code))return ''
  return new Intl.NumberFormat('en-US',{style:'currency',currency:code}).formatToParts(0).find(x=>x.type==='currency').value
}
export function display(a,k,x){
  if(!finite(x))return '–'
  const money=['spend','cpc','cpr'].includes(k)
  const num=(k==='ctr'?100*x:x).toLocaleString('en-US',{minimumFractionDigits:money||k==='ctr'||!Number.isInteger(x)?2:0,maximumFractionDigits:2})
  return (money?a.sign:'')+num+(k==='ctr'?'%':'')
}
export function outcome(rows,cols){
  const types=distinct(rows.map(r=>r.m.indicator))
  const counts=k=>rows.some(r=>finite(r.m[k]))
  // Prefer a directly reported objective when it is present, including a
  // measured zero. A reach result must never become a lead.
  for(const [key,name,unit] of [['leads','Leads','Lead'],['conversions','Conversions','Conversion'],['purchases','Purchases','Purchase'],['orders','Orders','Order']]){
    if(cols[key]!=null&&counts(key))return {key,name,unit}
  }
  if(cols.results==null)return {name:'Results',unit:'Result'}
  const candidates=types.filter(x=>!reach.test(x))
  const type=candidates.find(x=>/lead/i.test(x))||candidates.find(x=>/conversion|purchase/i.test(x))||candidates[0]
  const onlyReach=types.length&&!type
  const name=onlyReach?'Conversions':type&&/lead/i.test(type)?'Leads':type||'Results'
  return {key:'results',type:onlyReach?'Conversions':type,name,unit:name.replace(/s$/i,''),onlyReach:!!onlyReach}
}
function grouped(rows,k){
  const map=new Map()
  for(const r of rows){
    const label=String(r.m[k]??''),id=norm(label)
    if(!map.has(id))map.set(id,{label,items:[]})
    map.get(id).items.push(r)
  }
  return [...map.values()]
}
export function analyzeSheet(doc,index=0){
  const sheet=doc.sheets[index]
  if(!sheet||sheet.cols.some(c=>c.date))return null
  const rows=doc.rows.filter(r=>r.sheet===index&&!r.total)
  const cols={}
  for(const c of sheet.cols)if(!Object.hasOwn(cols,c.id))cols[c.id]=c.i
  if(!rows.length||cols.campaign==null||cols.spend==null||!rows.every(r=>r.m.campaign&&finite(r.m.spend)))return null
  const currencies=distinct(rows.map(r=>r.currency)),providers=distinct(rows.map(r=>r.platform))
  if(currencies.length!==1||providers.length!==1||currencies[0]==='N/A')return null
  const has=k=>cols[k]!=null&&rows.some(r=>r.m[k]!=null&&r.m[k]!=='')
  const result=outcome(rows,cols)
  const click=['linkClicks','clicks','outboundClicks','allClicks'].find(has)
  const measures={spend:'spend',reach:has('reach')?'reach':undefined,impressions:has('impressions')?'impressions':undefined,clicks:click,results:result.key}
  const metrics=list=>{
    const matches=result.type?list.filter(r=>norm(r.m.indicator)===norm(result.type)):list
    const spend=sum(list,'spend'),impressions=sum(list,measures.impressions),clicks=sum(list,click),results=sum(matches,result.key)
    return {spend,impressions,clicks,results,reach:sum(list,measures.reach),ctr:ratio(clicks,impressions),cpc:ratio(spend,clicks),cpr:ratio(spend,results)}
  }
  const dims={group:'group',age:'age',gender:'gender',ad:['ad','creative','headline1','post'].find(has)}
  const sets={campaign:[],group:[],age:[],gender:[],ad:[]}
  for(const {label,items} of grouped(rows,'campaign')){
    const indicators=distinct(items.map(r=>r.m.indicator||r.m.objective))
    sets.campaign.push({name:label,...metrics(items),reachOnly:indicators.length>0&&indicators.every(x=>reach.test(x))})
  }
  // Keep the main outcome campaign first, then the other campaigns in source order.
  const primary=[...sets.campaign].sort((x,y)=>y.results-x.results||y.spend-x.spend)[0]
  sets.campaign.sort((x,y)=>Number(y===primary)-Number(x===primary))
  const campaigns=new Map(grouped(rows,'campaign').map(g=>[g.label,g.items]))
  for(const campaign of sets.campaign){
    const items=campaigns.get(campaign.name)
    for(const [key,dim] of Object.entries(dims)){
      if(!dim||!has(dim))continue
      const parts=grouped(items,dim)
      if(key==='gender'){
        const rank=v=>({male:1,female:2,unknown:4})[norm(v)]||3
        parts.sort((a,b)=>rank(a.label)-rank(b.label))
      }else if(key==='group'){
        for(const x of parts)x.volume=metrics(x.items).results
        parts.sort((a,b)=>b.volume-a.volume||order.compare(a.label,b.label))
      }else parts.sort((a,b)=>order.compare(a.label,b.label))
      for(const part of parts){
        const context=distinct(part.items.map(r=>r.m.group))
        sets[key].push({name:part.label||'Unspecified',criterion:part.label,campaign:campaign.name,
          ...(key==='ad'?{context:context.join(', ')}:{}),...metrics(part.items)})
      }
    }
  }
  const a={index,file:doc.name,platform:platforms[providers[0]]?.[0]||providers[0],currency:currencies[0],sign:symbol(currencies[0]),
    from:rows.map(r=>r.m.start||r.from).sort()[0],to:rows.map(r=>r.m.end||r.to).sort().at(-1),result,click,measures,dims,
    sets,primary,totals:metrics(rows),count:rows.length,clickLabel:click==='linkClicks'?'Link Clicks':click==='outboundClicks'?'Outbound Clicks':'Clicks'}
  a.findings=findings(a)
  return a
}
export function findings(a){
  const out=[],{sets,primary,totals,result}=a
  const entry=(title,row,extra='',rule='')=>{
    if(!row)return
    const value=result.key?display(a,'results',row.results)+' '+result.name.toLowerCase():'results unavailable'
    const text=title+' · '+row.name+' — '+display(a,'spend',row.spend)+' spent, '+value+', cost per '+result.unit.toLowerCase()+' '+display(a,'cpr',row.cpr)+extra
    out.push({title,row,extra,text,rule})
  }
  for(const c of sets.campaign)entry(c.results>0?'Results recorded':c.reachOnly?'Reach only':c.results===0?'No recorded results':'Delivery',c)
  if(!result.key)return out
  const best=(list,key,direction=1)=>list.filter(x=>finite(x[key])).sort((x,y)=>direction*(x[key]-y[key]))[0]
  const rank=(list,label)=>{
    const positive=list.filter(x=>x.results>0)
    entry(label+' · most results',best(positive,'results',-1),'','volume')
    entry(label+' · lowest cost',best(positive,'cpr'),'','cost')
  }
  // Ignore tiny samples when flagging expensive ad sets. Compare only
  // outcome campaigns, never penalize awareness for buying reach.
  const eligible=new Set(sets.campaign.filter(c=>!c.reachOnly).map(c=>c.name))
  const groups=sets.group.filter(g=>eligible.has(g.campaign))
  rank(groups,'Ad set')
  const floor=totals.spend*.01
  entry('Highest cost · ≥1% of spend',best(groups.filter(x=>x.spend>=floor&&x.results>0),'cpr',-1),'','high')
  entry('Spend with zero results',best(groups.filter(x=>x.spend>0&&x.results===0),'spend',-1),'','idle')
  for(const [key,label] of [['age','Age'],['gender','Gender']])rank(sets[key].filter(r=>r.campaign===primary.name),label+' · '+primary.name)
  const top=sets.ad.filter(x=>x.results>0).sort((a,b)=>b.results-a.results).slice(0,2)
  for(const row of top)entry('Top creative',row,' · '+display(a,'ctr',row.results/totals.results)+' of results',row===top[0]?'volume':'runner')
  return out
}
