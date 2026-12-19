import {recoverLegacyResultTypes} from './legacy-result-types.mjs'
import {fields,ratios,platforms} from './fields.mjs'

const finite=Number.isFinite
export const unique=a=>[...new Set(a.filter(x=>x!==null&&x!==undefined&&x!==''))]
const key=a=>JSON.stringify(a)
const campaign=r=>r.m.campaignId||r.m.campaign||''
const overlaps=(x,y)=>x.from<=y.to&&x.to>=y.from
const matches=(x,y)=>x.platform===y.platform && x.account===y.account && x.currency===y.currency &&
  (!campaign(x)||!campaign(y)||campaign(x)===campaign(y)||(!x.m.campaignId||!y.m.campaignId)&&x.m.campaign&&x.m.campaign===y.m.campaign)
const rank={account:1,campaign:2,group:3,ad:4,adId:4,creative:4,keyword:5,clickType:6,term:7,placement:8,device:8,country:8}
const days=(a,b)=>Math.round((Date.parse(b)-Date.parse(a))/86400000)+1
export function offset(day,n){ return new Date(Date.parse(day)+n*86400000).toISOString().slice(0,10) }
export function groups(rows,by){
  const out=new Map()
  for(const r of rows){
    const k=by(r)
    if(k===null||k===undefined||k==='')continue
    if(!out.has(k))out.set(k,[])
    out.get(k).push(r)
  }
  return out
}
export function legacy(record){
  const doc=record.parsed_data||{}
  if(doc.version===2)return {...doc,id:record.id,name:record.file_name,created:record.created_at,published:record.published_to_client}
  const map={adset:'group',impr:'impressions',clicksLink:'linkClicks',clicksAll:'allClicks',clicksOut:'outboundClicks',video:'videoViews'}
  const savedResultTypes=recoverLegacyResultTypes(doc)
  const rows=(doc.rows||[]).map((row,i)=>{
    const m={}
    for(const [k,v] of Object.entries(row)){
      if(v==null||v===''||doc.has?.[k]===false)continue
      if(k==='c'){doc.custom?.forEach((col,j)=>{m['extra'+j]=v?.[j]});continue}
      m[map[k]||k]=v
    }
    const resultType=savedResultTypes.get(i)
    if(resultType)m.indicator=resultType
    const from=row.date||record.period_start||record.created_at.slice(0,10)
    return {sheet:0,line:i+2,legacyBasis:doc.has?.clicksLink?'linkClicks':doc.has?.clicksOut?'outboundClicks':doc.has?.clicksAll?'allClicks':undefined,platform:record.platform,account:'Default',currency:({'₹':'INR','€':'EUR','£':'GBP'})[record.currency]||record.currency||'N/A',timezone:'Unspecified',
      from,to:row.dateEnd||row.date||record.period_end||from,type:m.ad?'ad':m.group?'group':'campaign',m}
  })
  return {id:record.id,name:record.file_name,platform:record.platform,created:record.created_at,published:record.published_to_client,rows,
    sheets:[{sheet:'Legacy import',cols:(doc.custom||[]).map((col,j)=>({id:'extra'+j,h:col.h,inferred:'unverified'}))}],
    warnings:['Historical mapping. Check original file for columns or zeroes omitted by the old importer.']}
}
// A missing detail count can be treated as zero only when a single total
// accounts for every impression and every click in the same sheet.
function confirmedClicks(rows){
  const confirmed=new Map()
  for(const list of groups(rows,r=>key([r.source,r.sheet,r.platform,r.account,r.currency])).values()){
    const totals=list.filter(r=>r.total)
    if(totals.length!==1)continue
    const total=totals[0],parts=list.filter(r=>!r.total)
    if(!parts.length||!(total.m.impressions>0)||!parts.every(r=>r.from>=total.from&&r.to<=total.to&&finite(r.m.impressions))
      ||parts.reduce((n,r)=>n+r.m.impressions,0)!==total.m.impressions)continue
    for(const id of ['linkClicks','clicks','outboundClicks','allClicks']){
      if(!finite(total.m[id])||!parts.some(r=>finite(r.m[id]))||parts.reduce((n,r)=>n+(r.m[id]??0),0)!==total.m[id])continue
      for(const r of parts)if(r.m[id]==null)confirmed.set(r,{...(confirmed.get(r)||r.m),[id]:0})
    }
  }
  return rows.map(r=>confirmed.has(r)?{...r,m:confirmed.get(r)}:r)
}
const clickField=r=>r.legacyBasis||['clicks','linkClicks','outboundClicks','allClicks'].find(k=>finite(r.m[k]))
export function clickBasis(rows){
  const types=unique(rows.map(clickField))
  return types.length===1?types[0]:undefined
}
export function sum(rows){
  const v={}, counts={}, units=unique(rows.map(r=>r.currency).filter(c=>c!=='N/A'))
  for(const r of rows){
    for(const [id,n] of Object.entries(r.m)){
      if(!finite(n)||!fields[id]||fields[id].unit==='currency'&&units.length>1)continue
      if(fields[id].aggregation==='sum')v[id]=(v[id]??0)+n
      else if(rows.length===1)v[id]=n
      counts[id]=(counts[id]||0)+1
    }
  }
  // A headline and sitelink can share an impression. Never add their impression counts.
  if(rows.some(r=>r.type==='clickType')){
    const primary=rows.filter(r=>r.type!=='clickType'||/^headline$/i.test(r.m.clickType))
    if(primary.some(r=>r.type==='clickType'))v.impressions=primary.reduce((n,r)=>n+(r.m.impressions||0),0)
    else delete v.impressions
  }
  // Only a uniform click definition can be used as the denominator.
  const basis=unique(rows.map(clickField))
  if(basis.length===1&&basis[0]!=='clicks'&&finite(v[basis[0]])){
    v.clicks=v[basis[0]]
    // The historical dashboard used reported clicks against all delivery.
    // Keep original blanks intact, including a wholly absent click column.
    counts.clicks=rows.every(r=>r.legacyBasis===basis[0])?rows.length:counts[basis[0]]
  }
  if(basis.length>1){delete v.clicks;delete v.ctr;delete v.cpc}
  for(const id of Object.keys(v))if(finite(v[id]))v[id]=+v[id].toFixed(6)
  for(const [id,[a,b,k]] of Object.entries(ratios)){
    if(units.length>1&&[a,b].some(x=>fields[x].unit==='currency')){delete v[id];continue}
    if(finite(v[a])&&finite(v[b])){
      if(v[b]>0&&counts[a]===counts[b]&&counts[a]===rows.length)v[id]=v[a]*k/v[b]
      else delete v[id]
    }
  }
  if(finite(v.revenue)&&v.spend>0&&rows.every(r=>r.legacyBasis!==undefined&&finite(r.m.revenue)&&finite(r.m.spend)))v.roas=v.revenue/v.spend
  if(rows.length>1 && unique(rows.map(r=>r.m.indicator||r.m.objective)).length>1){
    delete v.results;delete v.cpr
  }
  if(unique(rows.map(r=>r.platform)).length>1||unique(rows.map(r=>r.m.attribution)).length>1||unique(rows.map(r=>r.m.event)).length>1){
    for(const k of ['results','leads','purchases','cpl','cpr','cpp','conversions','cpa','cvr','roas','allConversions','value','revenue','purchaseValue','sales','purchaseRoas','orderRoas']) delete v[k]
  }
  return v
}
function identity(r){
  const m=r.m
  const dims=Object.keys(m).filter(k=>fields[k]?.type==='dimension'&&!['start','end','date','status','campaign','group','ad','account','accountId','campaignId','groupId','adId','currency','adStatus','groupStatus'].includes(k)).sort()
  return key([r.platform,r.account,r.currency,campaign(r),m.groupId||m.group,m.adId||m.ad,r.type,r.from,r.to,dims.map(k=>[k,m[k]])])
}
function reconcile(records,warn){
  // Newer versions of the same grain take precedence, retaining complementary fields.
  const facts=new Map()
  for(const r of records){
    if(r.total)continue
    const id=identity(r),older=facts.get(id)
    if(older){
      if(older.timezone!==r.timezone)warn.add('Different time zones for the same row. Check account settings.')
      const conflict=Object.keys(r.m).some(k=>finite(r.m[k])&&finite(older.m[k])&&r.m[k]!==older.m[k])
      if(conflict)warn.add('Conflicting rows at the same grain. Newest supplied values used. See source lines.')
      if(older.source===r.source&&older.sheet===r.sheet&&!conflict)warn.add('Repeated detail rows collapsed. Check dimensions in Data Sources.')
      facts.set(id,{...r,m:{...older.m,...r.m}})
    }else facts.set(id,r)
  }
  return [...facts.values()]
}
function authoritative(facts,warn){
  const candidates=groups(facts.filter(r=>Object.hasOwn(rank,r.type)),r=>key([r.platform,r.account,r.currency,campaign(r),r.type,r.from,r.to,r.sheet,r.source]))
  const selected=[],index=new Map()
  const list=[...candidates.values()].sort(([a],[b])=>rank[a.type]-rank[b.type]||days(a.from,a.to)-days(b.from,b.to)||b.order-a.order)
  for(const block of list){
    const first=block[0],id=key([first.platform,first.account,first.currency])
    if(!index.has(id))index.set(id,new Map())
    const periods=index.get(id)
    const keys=first.from===first.to?[first.from,'periods']:Array.from(periods.keys())
    const old=keys.flatMap(k=>periods.get(k)||[]).filter(r=>matches(r,first)&&overlaps(r,first))
    if(old.length){
      if(old.some(r=>r.type===first.type&& (first.from!==r.from||first.to!==r.to)))warn.add('Overlapping periods. Kept the finer grain and excluded the whole overlapping summary. Review coverage.')
      else if(old.some(r=>r.type!==first.type))warn.add('Complementary views excluded from headline totals. See source roles below.')
      if(old.some(r=>r.timezone!==first.timezone))warn.add('Timezone conflict. Check the source settings.')
      continue
    }
    const k=first.from===first.to?first.from:'periods'
    if(!periods.has(k))periods.set(k,[])
    periods.get(k).push(first)
    selected.push(...block)
  }
  return selected
}
export function breakdown(rows,field){
  return [...groups(rows,r=>r.m[field]).entries()].map(([name,list])=>({name,...sum(list)}))
    .sort((a,b)=>(b.spend??b.impressions??0)-(a.spend??a.impressions??0))
}
export function byPeriod(rows,grain='day'){
  return [...groups(rows,r=>{
    if(grain==='day')return r.from===r.to?r.from:null
    if(grain==='week'){
      const monday=offset(r.from,-((new Date(r.from).getUTCDay()+6)%7))
      return r.to<=offset(monday,6)?monday:null
    }
    return r.from.slice(0,7)===r.to.slice(0,7)?r.from.slice(0,7):null
  })].map(([name,r])=>({name,...sum(r)})).sort((a,b)=>a.name.localeCompare(b.name))
}
export function analyze(sources,q={}){
  const warn=new Set(),all=[],seen=new Set()
  const ordered=[...sources].sort((a,b)=>String(a.created||'').localeCompare(String(b.created||'')))
  ordered.forEach((s,order)=>{
    if(s.fingerprint&&seen.has(s.fingerprint)){warn.add('Duplicate file excluded.');return}
    if(s.fingerprint)seen.add(s.fingerprint)
    for(const row of s.rows)all.push({...row,source:s.id,order})
  })
  const choices={platform:unique(all.map(r=>r.platform)),account:unique(all.filter(r=>!q.platform||r.platform===q.platform).map(r=>r.account)),
    currency:unique(all.map(r=>r.currency)).filter(c=>c!=='N/A')}
  const campaignValue=r=>r.m.campaign||r.m.campaignId
  choices.campaign=unique(all.filter(r=>(!q.platform||r.platform===q.platform)&&(!q.account||r.account===q.account)).map(campaignValue))
  const scope=all.filter(r=>(!q.campaign||campaignValue(r)===q.campaign)&&(!q.platform||r.platform===q.platform)&&(!q.account||r.account===q.account)&&(!q.currency||r.currency===q.currency||r.currency==='N/A'))
  const from=q.from||scope.map(r=>r.from).sort()[0]||'',to=q.to||scope.map(r=>r.to).sort().at(-1)||''
  const prevFrom=from&&to?offset(from,-days(from,to)):'',prevTo=from?offset(from,-1):''
  if(scope.some(r=>!r.total&&r.from<=to&&r.to>=from&&(r.from<from||r.to>to)))warn.add('Partial periods omitted. Aggregated values are never divided between dates.')
  const raw=scope.filter(r=>r.from>=from&&r.to<=to)
  const used=new Set(raw.map(r=>r.source))
  const active=ordered.filter(s=>used.has(s.id))
  for(const s of active)for(const w of s.warnings||[])warn.add(s.name+' · '+w)
  const selected=new Set(scope)
  const normalized=confirmedClicks(all).filter((_,i)=>selected.has(all[i]))
  const facts=reconcile(normalized.filter(r=>r.from>=from&&r.to<=to),warn)
  const primary=authoritative(facts,warn)
  const previous=authoritative(reconcile(normalized.filter(r=>r.from>=prevFrom&&r.to<=prevTo),new Set()),new Set())
  const units=unique(facts.map(r=>r.currency).filter(c=>c!=='N/A'))
  if(units.length>1)warn.add('Multiple currencies. Select one currency to see monetary totals.')
  const totals=sum(primary)
  if(!primary.length)warn.add('No authoritative totals for this selection. Breakdown rows are available in the detailed views.')
  if(primary.some(r=>r.m.linkClicks!=null)&&primary.some(r=>r.m.clicks!=null))
    warn.add('Link clicks are separate from general clicks. No combined click count is shown when definitions differ.')
  const mainIds=new Set(primary.map(r=>r.source))
  const platformsUsed=unique(facts.map(r=>r.platform))
  const comparison=platformsUsed.map(p=>{
    const rows=primary.filter(r=>r.platform===p)
    const item={name:platforms[p]?.[0]||p,platform:p,...sum(rows),basis:clickBasis(rows)}
    const relevant=raw.filter(r=>r.total&&r.platform===p&&mainIds.has(r.source))
    for(const total of relevant){
      if(relevant.length===1&&rows.length&&rows.every(r=>r.source===total.source&&r.from>=total.from&&r.to<=total.to)&&
        finite(total.m.impressions)&&total.m.impressions===item.impressions){
        for(const k of ['reach','uniqueClicks','uniqueLinkClicks','views'])if(finite(total.m[k]))item[k]=total.m[k]
        if(finite(total.m.spend)&&finite(item.spend)&&total.m.spend!==item.spend){
          if(Math.abs(total.m.spend-item.spend)<=0.010001){
            warn.add('Source total differs from rounded detail by a minor currency unit. Matched total used.')
            item.spend=total.m.spend
          }else warn.add('Source spend disagrees with its details. Check the original before publication.')
        }
        for(const [k,[a,b,m]] of Object.entries(ratios))if(total.m[a]===item[a]&&total.m[b]===item[b]&&finite(item[a])&&item[b]>0)
          item[k]=item[a]*m/item[b]
        if(item.reach>0)item.frequency=item.impressions/item.reach
      }
    }
    if(platformsUsed.length===1)Object.assign(totals,Object.fromEntries(Object.entries(item).filter(([,v])=>finite(v))))
    return item
  })
  if(platformsUsed.length>1&&units.length===1&&comparison.every(p=>finite(p.spend))){
    totals.spend=+comparison.reduce((n,p)=>n+p.spend,0).toFixed(6)
    if(totals.impressions>0)totals.cpm=totals.spend*1000/totals.impressions
  }
  if(platformsUsed.length>1){
    for(const k of Object.keys(totals))if(!comparison.every(p=>finite(p[k])))delete totals[k]
  }
  const detail=authoritative(facts.filter(r=>r.from===r.to),new Set())
  if(detail.some(r=>r.type==='clickType'))warn.add('Click types share impressions. Only headline impressions are used for daily delivery. Clicks and spend cover all click types.')
  if(detail.length&&primary.some(r=>r.from!==r.to))warn.add('The daily trend uses only available daily detail. Check its coverage against period totals.')
  const covers=(records,start,end)=>{
    let next=start
    for(const row of [...records].sort((a,b)=>a.from.localeCompare(b.from))){
      if(row.from>next)return false
      if(row.to>=next)next=offset(row.to,1)
      if(next>end)return true
    }
    return false
  }
  const validPrevious=previous.length&&covers(previous,prevFrom,prevTo)&&covers(primary,from,to)&&unique(previous.map(x=>x.currency)).sort().join()===units.sort().join()&&
    ['platform','account','timezone'].every(k=>unique(previous.map(x=>x[k])).sort().join()===unique(primary.map(x=>x[k])).sort().join())&&
    unique(previous.map(x=>x.m.objective)).sort().join()===unique(primary.map(x=>x.m.objective)).sort().join()
  const data={from,to,prevFrom,prevTo,choices,currency:units.length===1?units[0]:'',totals,comparison,previous:validPrevious?sum(previous):{},
    trend:byPeriod(detail),primary,facts,raw,warnings:[...warn],sources:active.map(s=>({...s,rows:undefined,role:mainIds.has(s.id)?'Totals':'Breakdown'}))}
  data.basis=clickBasis(primary)
  data.previousBasis=validPrevious?clickBasis(previous):undefined
  if(platformsUsed.length>1){
    for(const obj of [data.previous,...data.trend]){
      for(const k of Object.keys(obj))if(k!=='name'&&!finite(totals[k]))delete obj[k]
    }
  }
  if(data.previousBasis!==data.basis)for(const k of ['clicks','ctr','cpc','cvr'])delete data.previous[k]
  data.highlights=comparison.map(p=>highlights(p,primary.filter(r=>r.platform===p.platform),detail.filter(r=>r.platform===p.platform)))
  data.insights=insights(data)
  return data
}
// Use only one reconciled population per platform. Rank costs within the
// selected objective and use the same outcome definition throughout.
function highlights(p,rows,daily){
  const result={platform:p.platform,items:[],currency:unique(rows.map(r=>r.currency)).length===1?rows[0].currency:''}
  if(!rows.length)return result
  const history=byPeriod(daily)
  const money=!!result.currency&&result.currency!=='N/A'&&finite(p.spend)
  const sameGoal=['objective','indicator','event','attribution'].every(k=>unique(rows.map(r=>r.m[k])).length<=1)
  const candidates=[['leads','cpl'],['purchases','cpp'],['conversions','cpa'],['results','cpr'],['lpv','costLpv'],['clicks','cpc']]
  const [volume,cost]=candidates.find(([k])=>p[k]>0)||[]
  const outcome=volume==='clicks'?p.basis:volume
  const add=(title,r,metric,dimension,other,share)=>result.items.push({
    title,name:r.name,dimension,metric,value:r[metric],other:other==='clicks'?p.basis:other,count:r[other],share
  })
  if(history.length>1){
    const peak=[...history].sort((a,b)=>b.spend-a.spend)[0]
    if(money&&peak.spend>0&&history.every(r=>finite(r.spend)))add('Peak spend day',peak,'spend','daily',volume)
    const eligible=history.filter(r=>r[volume]>=(volume==='clicks'?5:1)&&finite(r[cost])&&r.spend>0)
    if(sameGoal&&money&&eligible.length>1){
      const best=eligible.sort((a,b)=>a[cost]-b[cost])[0]
      add('Lowest '+(cost==='cpc'?'cost per '+({linkClicks:'link click',outboundClicks:'outbound click',allClicks:'click',clicks:'click'})[outcome]:fields[cost].label.toLowerCase()),best,cost,'daily',volume)
    }
    const rates=history.filter(r=>r.clicks>=5&&finite(r.ctr))
    if(p.basis&&rates.length>1)add('Highest '+(p.basis==='linkClicks'?'link ':'')+'CTR',rates.sort((a,b)=>b.ctr-a.ctr)[0],'ctr','daily','clicks')
  }
  if(!money||!(p.spend>0))return result
  for(const dims of [['campaign','ad','keyword','group','creative'],['age','region','placement','device']]){
    for(const dim of dims){
      const parts=breakdown(rows,dim)
      if(parts.length<2||!parts.every(r=>finite(r.spend))||Math.abs(parts.reduce((n,r)=>n+r.spend,0)-p.spend)>.011)continue
      const first=parts[0]
      add('Top '+(dim==='age'?'age group':fields[dim].label.toLowerCase())+' by spend',first,'spend',dim,volume,100*first.spend/p.spend)
      if(dims[0]==='campaign'&&sameGoal&&outcome&&volume!=='clicks'&&rows.every(r=>finite(r.m[volume]))){
        const idle=parts.filter(r=>r.spend>0&&r[volume]===0)
        if(idle.length)result.without={amount:idle.reduce((n,r)=>n+r.spend,0),count:idle.length,dim,volume}
      }
      break
    }
  }
  return result
}
export function insights(d){
  const out=[]
  function add(title,evidence,impact,action,experiment,measure,priority='Medium',confidence='Observed in this export'){
    out.push({title,evidence,impact,action,experiment,measure,priority,confidence})
  }
  const fmt=n=>n.toLocaleString('en-IN',{maximumFractionDigits:2})
  for(const p of d.comparison){
    const rows=d.primary.filter(r=>r.platform===p.platform)
    if(!rows.length)continue
    if(p.clicks>0&&p.leads==null&&p.conversions==null&&p.orders==null&&p.purchases==null&&p.results==null)
      add(p.name+' · Outcomes unavailable',fmt(p.clicks)+(p.linkClicks===p.clicks?' link clicks.':' clicks.')+' No lead or conversion field.','Acquisition cost cannot be calculated.','Check the objective and connect the outcome export.','Verify a test lead from click through CRM.','Matched leads and cost per verified lead','High','Missing data is not zero.')
    else if(p.conversions===0&&p.clicks>0&&rows.every(r=>finite(r.m.conversions)))
      add(p.name+' · No recorded conversions',fmt(p.clicks)+' clicks, 0 recorded conversions.','This does not establish whether sales occurred.','Audit conversion actions before increasing spend.','Test each form and call event once.','Verified events per test and CPA','High','Check attribution delay and offline outcomes.')
    const summary=d.highlights.find(r=>r.platform===p.platform)
    if(!summary.currency||summary.currency==='N/A')continue
    const money=n=>summary.currency+' '+fmt(n)
    if(summary.without){
      const {amount,count,dim,volume}=summary.without
      add(p.name+' · Spend without '+fields[volume].label.toLowerCase(),money(amount)+' ('+fmt(amount/p.spend*100)+'% of spend) across '+count+' '+fields[dim].label.toLowerCase()+(count===1?'':'s')+' with zero recorded '+fields[volume].label.toLowerCase()+'.',
        'Check whether reporting is complete for this spend.','Check attribution delay and tracking before shifting spend.','Compare a revised offer with a converting control.','Cost per verified outcome','High')
    }
    const best=summary.items.find(h=>h.title.startsWith('Lowest'))
    if(best)add(p.name+' · '+best.title,best.name+' averaged '+money(best.value)+' across '+fmt(best.count)+' '+fields[best.other].label.toLowerCase()+'.',
      'This is the lowest daily cost among comparable days.','Review the audience and creative mix on this date.','Repeat that mix on a comparable weekday.','Cost and volume at equal spend','Medium',best.other===p.basis?'At least five clicks per day.':'Days with a recorded outcome.')
    if(p.spend>0&&p.budget>0)add(p.name+' · Budget pacing',fmt(p.spend/p.budget*100)+'% of stated budget.','Budget timing may differ.','Confirm the budget covers this exact period.','Test daily caps on comparable days.','Spend versus period budget')
    const k=breakdown(rows,'keyword')[0]
    if(k?.spend>0&&p.spend>0)add('Keyword concentration',k.name+' used '+money(k.spend)+' ('+fmt(100*k.spend/p.spend)+'%).','One term can materially affect acquisition costs.','Review matching search terms for buying intent.','Test exact match against the current match type.','Qualified inquiries per '+summary.currency+' 1,000','Medium','Keyword spend does not establish intent.')
    for(const [objective,list] of groups(rows,r=>r.m.objective||'Unspecified')){
      for(const dim of ['campaign','ad','device','region','city','age','placement']){
        const ranked=breakdown(list,dim).filter(x=>x.clicks>=5&&finite(x.cpc)).sort((a,b)=>a.cpc-b.cpc)
        if(!p.basis||!finite(p.spend)||ranked.length<2||ranked[0].cpc===ranked.at(-1).cpc)continue
        const a=ranked[0],b=ranked.at(-1)
        add(p.name+' · '+fields[dim].label+' efficiency',a.name+' at '+money(a.cpc)+' per click versus '+b.name+' at '+money(b.cpc)+'.','Traffic costs vary within '+objective+'.','Continue '+a.name+' as a control. Review '+b.name+'.','Test one change with equal budgets.','CPC and qualified conversion rate','Medium','At least 5 clicks each. Traffic cost is not profitability.')
      }
    }
  }
  for(const dim of ['audience','jobTitle','industry','term','country']){
    const top=breakdown(d.facts.filter(r=>r.m[dim]),dim)[0]
    if(top?.clicks>0)add(fields[dim].label+' opportunity',top.name+' recorded '+fmt(top.clicks)+' clicks.','This segment is worth validating separately.','Inspect relevance and landing page match.','Isolate this segment against a control.','Qualified leads per click','Medium','Breakdowns may overlap.')
  }
  const rival=d.facts.filter(r=>r.m.domain&&r.m.domain!=='You'&&finite(r.m.overlap)).sort((a,b)=>b.m.overlap-a.m.overlap)[0]
  if(rival)add('Auction competition',rival.m.domain+' overlapped in '+fmt(rival.m.overlap)+'% of eligible auctions.','Competitors can affect visibility.','Review bids on high-intent queries.','Compare impression share before and after a bid test.','Impression share and cost per conversion')
  for(const k of ['cpc','cpm','ctr','cvr']){
    const now=d.totals[k],before=d.previous[k]
    if(before>0&&finite(now)&&Math.abs(now/before-1)>.1)add(fields[k].label+' changed',fmt(before)+' to '+fmt(now)+' ('+fmt((now/before-1)*100)+'%).','Efficiency shifted versus the prior period.','Check mix, delivery and attribution.','Hold audience steady and rotate one creative.','Recover the previous '+fields[k].label+' baseline','Medium','Creative fatigue is a hypothesis only.')
  }
  for(const p of d.comparison){
    const rows=d.primary.filter(r=>r.platform===p.platform)
    const history=byPeriod(rows).filter(x=>finite(x.spend))
    if(finite(p.spend)&&history.length>=5){
      const sorted=[...history].sort((a,b)=>a.spend-b.spend)
      const mid=sorted[Math.floor(sorted.length/2)],peak=sorted.at(-1)
      if(mid.spend>0&&peak.spend>2*mid.spend)add(p.name+' · Spend spike',
        peak.name+' reached '+fmt(peak.spend)+' versus a median of '+fmt(mid.spend)+'.',
        'An unusual day may change the period average.','Review budget edits, promotions and reporting cutoffs.',
        'Compare the next matching weekday at a fixed cap.','Daily spend and verified acquisition cost','Medium','A spike alone does not prove waste.')
    }
    if(p.formOpens>0&&finite(p.submissions)&&p.submissions<p.formOpens&&rows.every(r=>finite(r.m.formOpens)&&finite(r.m.submissions))){
      add(p.name+' · Form completion',fmt(p.submissions)+' submissions from '+fmt(p.formOpens)+' opens.',
        'The completion gap may indicate friction.','Check form errors and lead quality.',
        'Test a shorter form against the control.','Completion rate and verified lead rate','Medium','Counts may include repeat visits.')
    }
    if(p.reach>0&&p.frequency>3&&d.comparison.length===1&&d.previous.ctr>0&&p.ctr<d.previous.ctr*.8){
      add(p.name+' · Possible creative fatigue',fmt(p.frequency)+' impressions per person and a '+fmt(100*(1-p.ctr/d.previous.ctr))+'% CTR decline.',
        'Repeated exposure may be less effective.','Check placement and audience changes.','Compare a new opening with the current creative.',
        'CTR and cost per qualified lead','Medium','Hypothesis only. Check audience mix.')
    }
  }
  if(!out.length&&d.totals.impressions>0)add('Delivery baseline',fmt(d.totals.impressions)+' impressions.','Delivery alone cannot establish impact.','Set a comparable benchmark.','Repeat for an equal period.','Impressions and cost per thousand')
  return out.sort((a,b)=>Number(b.priority==='High')-Number(a.priority==='High'))
}
