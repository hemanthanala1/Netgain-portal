import {fields,platforms} from './fields.mjs'
import {unique} from './analytics.mjs'
import {available,allocation,detail,glossary,sourceRows,label,metricLabel,kpis,keysOf,measureOrder,periods} from './model.mjs'

export const esc=x=>String(x??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#39;')
const ok=Number.isFinite
export const fmt=(v,k,c='')=>{
  if(!ok(v))return esc(v??'—')
  const unit=fields[k]?.unit
  const money=unit==='currency'
  const prefix=money&&c&&c!=='N/A'?c==='INR'?'₹':esc(c)+' ':''
  return prefix+v.toLocaleString('en-US',{maximumFractionDigits:2,minimumFractionDigits:money?2:0})+(unit==='percent'?'%':'')
}
const date=s=>s?new Date(s+'T00:00:00Z').toLocaleDateString('en-GB',{day:'numeric',month:'short',timeZone:'UTC'}):''
const colors=['#0da27c','#6984df','#db9740','#b67ad3','#6da6b2','#e38387']
const card=(title,body,sub='')=>'<section class="ar-panel"><h3>'+esc(title)+'</h3>'+(sub?'<p>'+esc(sub)+'</p>':'')+body+'</section>'
const button=(action,value,txt,active=false)=>'<button type="button" data-k="'+action+'" data-v="'+esc(value)+'" aria-pressed="'+active+'">'+esc(txt)+'</button>'
export function choose(k,values,current,empty='',names=label){
  return '<select data-field="'+k+'" aria-label="'+esc(empty||label(k))+'">'+(empty?'<option value="">'+esc(empty)+'</option>':'')+values.map(v=>'<option value="'+esc(v)+'" '+(v===current?'selected':'')+'>'+esc(names(v))+'</option>').join('')+'</select>'
}
function cards(d){
  const metrics=kpis(d)
  if(!metrics.length)return ''
  return '<div class="ar-cards">'+metrics.map(({key,name,current,previous})=>{
    const delta=previous>0?((current-previous)/previous)*100:null
    return '<section title="'+esc(fields[key]?.description||'Platforms with data')+'"><span>'+esc(name)+'</span><strong>'+fmt(current,key,d.currency)+'</strong>'+
    (ok(previous)?'<small>'+(delta!=null?(delta>=0?'+':'')+delta.toFixed(1)+'% · ':'')+'Prior '+fmt(previous,key,d.currency)+'</small>':'')+'</section>'
  }).join('')+'</div>'
}
function trend(d,q,print){
  const points=periods(d,q.grain)
  const metrics=measureOrder.filter(k=>points.length>1&&points.every(p=>ok(p[k]))&&
    (fields[k]?.unit!=='currency'||d.currency)&&(!['clicks','cpc','ctr'].includes(k)||d.basis)&&
    (d.comparison.length<2||ok(d.totals[k])))
  if(!metrics.length)return !print&&q.grain&&q.grain!=='day'?card('Performance trend',choose('grain',['day','week','month'],q.grain),'Fewer than two complete periods. Choose another interval.') : ''
  const key=metrics.includes(q.metric)?q.metric:metrics[0]
  const data=points.filter(p=>ok(p[key]))
  const top=Math.max(1,...data.map(p=>p[key]))*1.1
  const x=i=>64+460*i/(data.length-1),y=v=>164-v*146/top
  const coords=data.map((p,i)=>x(i)+','+y(p[key])).join(' ')
  const grid=[0,.5,1].map(t=>'<path d="M64 '+y(top*t)+'H524" stroke="var(--line)" /><text x="54" text-anchor="end" y="'+(y(top*t)+4)+'">'+(top*t).toLocaleString('en',{maximumFractionDigits:1,notation:'compact'})+'</text>').join('')
  const dots=data.map((p,i)=>{
    const tick=i===0||i===data.length-1||i%Math.ceil(data.length/5)===0&&i<data.length-1-data.length/12
    return '<circle cx="'+x(i)+'" cy="'+y(p[key])+'" r="'+(data.length>50?2:4)+'" fill="var(--accentInk)" stroke="var(--paper)" stroke-width="1.5"><title>'+esc(p.name)+' · '+fmt(p[key],key,d.currency)+'</title></circle>'+
    (tick?'<text x="'+x(i)+'" y="190" text-anchor="middle">'+esc(p.name.length===10?date(p.name):p.name)+'</text>':'')
  }).join('')
  return card(metricLabel(key,d.basis)+' trend'+(fields[key]?.unit==='currency'?' · '+d.currency:''),(!print?'<div class="ar-tools">'+choose('metric',metrics,key,'',k=>metricLabel(k,d.basis))+choose('grain',['day','week','month'],q.grain||'day','',v=>({day:'Daily',week:'Weekly',month:'Monthly'})[v])+'</div>':'')+
  '<svg role="img" aria-label="Performance over time" viewBox="0 0 566 202">'+grid+'<polygon fill="var(--tint)" points="64,164 '+coords+' 524,164"/><polyline points="'+coords+'" fill="none" stroke="var(--accentInk)" stroke-width="3" stroke-linejoin="round"/>'+dots+'</svg>',d.primary.some(r=>r.from!==r.to)?'Available daily detail only':'')
}
function donut(d){
  const items=allocation(d)
  if(!items.length)return ''
  let start=0
  const ring=items.map((r,i)=>{
    const pct=100*r.spend/d.totals.spend
    const s='<circle cx="60" cy="60" r="47" fill="none" stroke-width="16" stroke="'+colors[i]+'" pathLength="100" stroke-dasharray="'+Math.max(.01,pct-.6)+' 100" stroke-dashoffset="'+(-start)+'" transform="rotate(-90 60 60)"><title>'+esc(r.name)+' · '+fmt(r.spend,'spend',d.currency)+'</title></circle>'
    start+=pct
    return s
  }).join('')
  return card('Spend distribution','<div class="ar-split"><svg viewBox="0 0 120 120">'+ring+'<text x="60" y="64" text-anchor="middle">100%</text></svg><div>'+items.map((r,i)=>'<p title="'+fmt(r.spend,'spend',d.currency)+'"><i style="background:'+colors[i]+'"></i>'+esc(r.name)+' <b>'+(100*r.spend/d.totals.spend).toFixed(1)+'%</b></p>').join('')+'</div></div>',d.comparison.length>1?'By platform':'By campaign')
}
function table(rows,cols,currency,q,first='Name',basis){
  if(!rows.length)return '<p>No rows for this selection.</p>'
  const sorted=q&&cols.includes(q.sort)?q.sort:''
  const page=Math.min(Math.max(0,Number(q?.page)||0),Math.floor((rows.length-1)/20))
  const view=sorted?[...rows].sort((a,b)=>{
    const v=a[sorted],w=b[sorted]
    if(v==null||w==null)return (v==null?1:0)-(w==null?1:0)
    return (q.dir==='up'?1:-1)*(ok(v)&&ok(w)?v-w:String(v).localeCompare(String(w)))
  }):rows
  return '<div class="ar-scroll" tabindex="0"><table><thead><tr>'+cols.map(k=>{
    const title=k==='name'?first:metricLabel(k,basis)
    return '<th title="'+esc(fields[k]?.description)+'">'+(q?button('sort',k,title+(k===sorted?q.dir==='up'?' ↑':' ↓':'')):esc(title))+'</th>'
  }).join('')+'</tr></thead><tbody>'+view.slice(page*20,page*20+20).map(r=>'<tr>'+cols.map(k=>'<td'+(ok(r[k])?' class="ar-number"':'')+'>'+fmt(r[k],k,r.currency||currency)+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>'+
  (q&&rows.length>20?'<div class="ar-pager">'+(page?button('page',page-1,'Previous'):'')+' '+(page*20+1)+'–'+Math.min(rows.length,page*20+20)+' of '+rows.length+' '+((page+1)*20<rows.length?button('page',page+1,'Next'):'')+'</div>':'')
}
function platformSummary(d,p,reportOnly=false){
  const single=d.comparison.length===1
  const shown=single?kpis(d).map(k=>k.key):[]
  const fieldsToShow=['spend','impressions','reach','frequency','clicks','ctr','cpc','cpm','leads','cpl','conversions','cpa','purchases','cpp','purchaseValue','purchaseRoas','roas','results','cpr','lpv','costLpv','views','engagements','videoViews','orders','sales','revenue']
  const summary=d.highlights.find(h=>h.platform===p.platform)
  const currency=summary.currency
  const metrics=fieldsToShow.filter(k=>ok(p[k])&&!shown.includes(k))
  const stats=metrics.map(k=>'<div title="'+esc(fields[k]?.description)+'"><dt>'+esc(metricLabel(k,p.basis))+'</dt><dd>'+fmt(p[k],k,currency)+'</dd></div>').join('')
  const items=summary.items.map(h=>{
    const title=h.dimension==='daily'?(d.from.slice(0,4)===d.to.slice(0,4)?date(h.name):h.name):h.name
    const extra=ok(h.share)?h.share.toFixed(1)+'% of spend':ok(h.count)&&h.other?fmt(h.count,h.other)+' '+esc(label(h.other).toLowerCase()):''
    const target=esc(p.platform+'|'+h.dimension)
    return '<li><button type="button" data-k="detail" data-v="'+target+'" title="View '+esc(h.dimension==='daily'?'daily performance':label(h.dimension).toLowerCase()+' breakdown')+'">'+
      '<span><span>'+esc(h.title)+'</span><b>'+esc(title)+'</b></span><span><b>'+fmt(h.value,h.metric,currency)+'</b><small>'+extra+'</small></span></button></li>'
  }).join('')
  const note=!reportOnly&&d.insights.find(i=>i.priority==='High'&&i.title.startsWith(p.name+' · '))
  if(!stats&&!items&&!note)return ''
  return '<section class="ar-panel ar-platform"><div class="ar-heading"><h3>'+esc(p.name)+'</h3>'+
    (!single?button('platform',p.platform,'View details'):'')+'</div>'+
    (stats?'<dl class="ar-metrics">'+stats+'</dl>':'')+
    (items?'<ul class="ar-highlights">'+items+'</ul>':'')+
    (note?'<p class="ar-alert">'+esc(note.evidence)+' '+esc(note.action)+'</p>':'')+'</section>'
}
export function overview(d,q={},print=false,reportOnly=false){
  const charts=trend(d,q,print)+donut(d)
  if(print){
    const list=d.comparison.map(p=>({...p,basis:p.basis?label(p.basis):'—'}))
    const cols=['name','spend','impressions','reach','clicks','basis','cpc','leads','conversions','cpm'].filter(k=>list.some(p=>p[k]!=null))
    return cards(d)+'<div class="ar-grid">'+charts+'</div>'+card('Platform comparison',table(list,cols,d.currency,null,'Platform'),'A dash means unavailable. Click definitions can differ.')
  }
  const panels=d.comparison.map(p=>platformSummary(d,p,reportOnly)).join('')
  const findings=d.insights.filter(i=>i.priority!=='High'&&!i.title.includes(' · Lowest ')).slice(0,3)
  const note=[
    d.comparison.length>1&&!d.basis&&d.comparison.some(p=>p.clicks!=null)?'Each platform uses its own click definition.':'',
    d.highlights.some(h=>h.items.some(i=>i.metric==='ctr'||i.metric==='cpc'))?'Daily click rates and costs are ranked on days with at least five clicks.':''
  ].filter(Boolean).join(' ')
  const restricted=d.choices.currency.length>1&&!d.currency?'Select one currency to compare costs.':''
  return cards(d)+
    (restricted?'<p class="ar-alert">'+restricted+'</p>':'')+
    (panels?'<div class="ar-platforms">'+panels+'</div>':'')+
    (note?'<p class="ar-caption">'+note+'</p>':'')+
    (charts?'<div class="ar-grid">'+charts+'</div>':'')+
    (!reportOnly&&findings.length?card('Key findings',findings.map(i=>'<div class="ar-note"><b>'+esc(i.title)+'</b><p>'+esc(i.evidence)+' '+esc(i.action)+'</p></div>').join('')+button('tab','Insights','View all findings')):'')
}
function plots(rows,k,c){
  const metric=['spend','impressions','clicks','overlap','share','views','videoViews','engagements'].find(key=>rows.filter(r=>r[key]>0).length>=2)
  if(!metric)return ''
  const series=rows.filter(r=>r[metric]>0).sort((a,b)=>b[metric]-a[metric]).slice(0,7)
  const bars=series.map(r=>{
    const pct=r[metric]/series[0][metric]*100
    return '<div class="ar-rank"><span>'+esc(r.name)+'</span><div><div style="width:'+pct+'%"></div></div><b>'+fmt(r[metric],metric,r.currency||c)+'</b></div>'
  }).join('')
  const pts=rows.filter(r=>r.spend>0&&ok(r.clicks))
  let scatter=''
  if(pts.length>=3&&c){
    const maxX=Math.max(...pts.map(r=>r.spend)),maxY=Math.max(1,...pts.map(r=>r.clicks))
    scatter=card('Spend × clicks','<svg viewBox="0 0 320 165"><path d="M23 10V140H310" fill="none" stroke="var(--line)"/><text x="1" y="12">'+maxY+'</text><text x="20" y="158">0</text><text x="306" y="158" text-anchor="end">'+fmt(maxX,'spend',c)+'</text>'+pts.slice(0,1000).map(p=>'<circle r="4" opacity=".7" fill="var(--accentInk)" cx="'+(24+280*p.spend/maxX)+'" cy="'+(138-126*p.clicks/maxY)+'"><title>'+esc(p.name)+' · '+fmt(p.spend,'spend',c)+' · '+p.clicks+' clicks</title></circle>').join('')+'</svg>','Spend on the horizontal axis · '+Math.min(1000,pts.length)+' rows')
  }
  return '<div class="ar-grid">'+card(label(k)+' · '+label(metric),bars,'Top '+series.length+' by '+label(metric).toLowerCase())+scatter+'</div>'
}
export function body(d,q={},client=false,reportOnly=false){
  const tab=q.tab||'Overview'
  if(tab==='Overview')return overview(d,q,false,reportOnly)
  if(tab==='Insights'){
    return (!d.insights.length?card('Insights','<p>No comparable performance metrics for this selection.</p>'):'')+d.insights.map(i=>card(i.title,'<div class="ar-note"><b>'+esc(i.evidence)+'</b><p>'+esc(i.impact)+'</p></div><p><b>Action</b> · '+esc(i.action)+'</p><p><b>Test</b> · '+esc(i.experiment)+'</p><p><b>Measure</b> · '+esc(i.measure)+'</p>',i.priority+' priority · '+i.confidence)).join('')+
      (client?card('Next period strategy','<p class="ar-preserve">'+esc(d.strategy||'No approved plan for this selection.')+'</p>'):'')
  }
  if(tab==='Data Sources'){
    const modes=['Originals','Organized data','Additional data','Metric glossary','Reconciliation']
    if(!client&&d.history!==null)modes.push('Import history')
    const mode=modes.includes(q.dim)?q.dim:modes[0]
    let inner=''
    if(mode==='Originals')inner=d.sources.map(s=>'<div class="ar-note"><b>'+esc(s.name)+'</b> · '+esc(s.role)+' <small>'+esc(s.created?.slice(0,10))+'</small><p>'+esc(s.sheets.map(a=>a.sheet+' · '+label(a.type)).join(' / '))+'</p>'+(s.rawAllowed===false?'<p>Clear filters to download the complete original.</p>':button('raw',s.id,'Download original'))+'</div>').join('')
    else if(mode==='Import history')inner=table(d.history||[],['report_name','platform','created_at','status','id','replaces','import_batch'],'',q)
    else if(mode==='Reconciliation')inner=d.warnings.map(w=>'<p class="ar-note">'+esc(w)+'</p>').join('')||'No warnings.'
    else {
      const list=mode==='Metric glossary'?glossary(d):sourceRows(d)
      const cols=keysOf(list)
      const extra=cols.filter(k=>k.startsWith('Column '))
      inner=mode==='Additional data'?!extra.length?'No unrecognized fields.':'<p>Unverified fields are excluded from totals.</p>'+table(list.filter(row=>extra.some(k=>row[k]!=null)),['source','sheet','line',...extra],d.currency,q):table(list,cols,d.currency,q)
    }
    return card('Data sources',choose('dim',modes,mode)+inner)
  }
  const dims=available(d,tab)
  if(tab==='Performance'&&d.trend.length)dims.unshift('daily')
  const extra=tab==='Performance'?previous(d)+funnel(d):tab==='Audience'?heat(d):''
  if(!dims.length)return extra||card(tab,'<p>This export contains no matching breakdowns.'+(reportOnly?'':' Check Data Sources for additional fields.')+'</p>')
  const dim=dims.includes(q.dim)?q.dim:dims[0]
  const rows=detail(d,dim)
  const cols=keysOf(rows)
  const context=['platform','account','currency','campaign','group']
  const redundant={linkClicks:'clicks',allClicks:'clicks',outboundClicks:'clicks',linkCpc:'cpc',allCpc:'cpc',linkCtr:'ctr',allCtr:'ctr'}
  const ordered=unique(['name',...context,...measureOrder,...cols]).filter(k=>{
    if(!cols.includes(k)||k===dim)return false
    if(context.includes(k)&&unique(rows.map(r=>r[k])).length<2)return false
    if(Object.hasOwn(redundant,k)&&d.basis===({linkCpc:'linkClicks',linkCtr:'linkClicks',allCpc:'allClicks',allCtr:'allClicks'}[k]||k)
       &&rows.every(r=>r[k]===r[redundant[k]]))return false
    return true
  })
  return extra+card(tab,'<div class="ar-tools">'+choose('dim',dims,dim,'',v=>v==='daily'?'Daily performance':label(v))+'</div>'+
    (dim==='daily'?trend(d,q,false):plots(rows,dim,d.currency))+table(rows,ordered,d.currency,q,dim==='daily'?'Date':label(dim),d.basis),
    'Breakdowns may overlap. Use Overview for totals.')
}
export const reportTabs=['Overview','Performance','Audience','Creatives','Insights','Data Sources']

function controls(d,q){
  const filters=choose('platform',d.choices.platform,q.platform,'All platforms',v=>platforms[v]?.[0]||v)+
    (d.choices.account.length>1?choose('account',d.choices.account,q.account,'All accounts',v=>v):'')+
    (d.choices.campaign.length>1?choose('campaign',d.choices.campaign,q.campaign,'All campaigns',v=>v):'')+
    (d.choices.currency.length>1?choose('currency',d.choices.currency,q.currency,'All currencies',v=>v):'')+
    ['from','to'].map(k=>'<label>'+label(k)+' <input type="date" data-field="'+k+'" value="'+esc(d[k])+'"></label>').join('')+
    (q.from||q.to||q.platform||q.account||q.campaign||q.currency?button('reset','','Reset'):'')
  return '<div class="ar-tools ar-filters">'+filters+'</div>'
}
function panel(d,q,client,reportOnly=false){
  return (q.tab&&q.tab!=='Overview'?'':'<div class="ar-caption">'+esc(d.from)+' – '+esc(d.to)+' · '+d.sources.length+' source'+(d.sources.length===1?'':'s')+' · '+(Object.keys(d.previous).length?'Compared with '+esc(d.prevFrom)+' – '+esc(d.prevTo):'No comparable prior period')+'</div>')+
   (d.facts.length?body(d,q,client,reportOnly):'<p>No complete records in this range. Try a wider period.</p>')
}
export function render(d,q={},client=false){
  if(q.compact==='1')return cards(d)
  return controls(d,q)+'<nav aria-label="Report sections">'+reportTabs.map(t=>button('tab',t,t,t===(q.tab||'Overview'))).join('')+'</nav>'+panel(d,q,client)
}

// Keep the query that produced the current response stable during tab changes.
// Only the requested section owns its table filters, sorting and page.
function sectionQuery(query,tab){
  return tab===(query.tab||'Overview')?query:change(query,'tab',tab)
}
export function navigateReport(state,key,value){
  if(key==='tab')return reportTabs.includes(value)?{...state,tab:value}:state
  const query=change(sectionQuery(state.query,state.tab),key,value)
  return {query,tab:query.tab||'Overview'}
}
export function renderSections(d,query,client,reportOnly=false){
  return {
    controls:controls(d,query),
    panels:Object.fromEntries((reportOnly?reportTabs.slice(0,4):reportTabs).map(tab=>[tab,panel(d,sectionQuery(query,tab),client,reportOnly)]))
  }
}
export function change(q,key,value){
  if(key==='reset')return {}
  if(key==='detail'){
    const [platform,dim]=value.split('|')
    const tab=['ad','creative'].includes(dim)?'Creatives':['age','region'].includes(dim)?'Audience':'Performance'
    const next={...q,platform,dim,tab}
    for(const k of ['sort','dir','page','grain','metric'])delete next[k]
    return next
  }
  const next={...q,[key]:value}
  if(key!=='page')delete next.page
  if(key==='sort')next.dir=q.sort===value&&q.dir!=='up'?'up':'down'
  if(key==='platform'||key==='account')delete next.campaign
  if(key==='platform'){delete next.account;delete next.currency}
  if(key==='tab'||key==='platform')delete next.dim
  if(['tab','platform','dim','account','campaign'].includes(key))delete next.sort
  return next
}
// Only compare a sequence when all stages belong to the same population.
function funnel(d){
  const t=d.totals
  if(d.comparison.length!==1||unique(d.primary.map(r=>r.m.objective)).length>1)return ''
  const stages=[['video25','video50','video75','video100'],['formOpens','submissions']].find(ids=>
    t[ids[0]]>0&&ids.every((k,i)=>ok(t[k])&&(!i||t[k]<=t[ids[i-1]])&&d.primary.every(r=>ok(r.m[k]))))
  if(!stages)return ''
  return card('Stage completion',stages.map(k=>{
    const pct=100*t[k]/t[stages[0]]
    return '<div class="ar-rank"><span>'+esc(label(k))+'</span><div><div style="width:'+pct+'%"></div></div><b>'+fmt(t[k],k)+' · '+pct.toFixed(1)+'%</b></div>'
  }).join(''),'Share of the first recorded stage')
}
function heat(d){
  if(d.comparison.length!==1)return ''
  const rows=d.primary.filter(r=>r.m.age&&r.m.gender&&ok(r.m.impressions))
  const ages=unique(rows.map(r=>r.m.age)).sort(),gender=unique(rows.map(r=>r.m.gender))
  if(ages.length<2||gender.length<2||gender.length>6||ages.length>14)return ''
  const cells=ages.map(a=>gender.map(g=>{
    const list=rows.filter(r=>r.m.age===a&&r.m.gender===g)
    return list.length?list.reduce((n,r)=>n+r.m.impressions,0):null
  }))
  const top=Math.max(...cells.flat())
  if(!top)return ''
  const values=cells.map((r,i)=>'<tr><td>'+esc(ages[i])+'</td>'+r.map(v=>'<td style="background:rgba(15,174,126,'+(.35*v/top)+')">'+fmt(v,'impressions')+'</td>').join('')+'</tr>').join('')
  return card('Impressions by age and gender','<div class="ar-scroll"><table><thead><tr><th>Age</th>'+gender.map(g=>'<th>'+esc(g)+'</th>').join('')+'</tr></thead><tbody>'+values+'</tbody></table></div>','Darker cells indicate more impressions.')
}
function previous(d){
  const entries=kpis(d).filter(k=>ok(k.previous)&&Math.max(k.previous,k.current)>0)
  if(!entries.length)return ''
  return card('Previous period',entries.map(k=>{
    const top=Math.max(k.current,k.previous)
    return [k.current,k.previous].map((v,i)=>'<div class="ar-rank"><span>'+esc(k.name)+(i?' · prior':' · current')+'</span><div><div style="width:'+Math.max(0,100*v/top)+'%;background:'+colors[i]+'"></div></div><b>'+fmt(v,k.key,d.currency)+'</b></div>').join('')
  }).join(''),d.prevFrom+' – '+d.prevTo+' compared with the selected period.')
}
