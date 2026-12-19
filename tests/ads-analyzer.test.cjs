const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs')
const xlsx=require(process.env.ADS_XLSX||'xlsx')
const {ingest,readSheets}=require('../lib/ads/unified/import.mjs')
const {analyzeSheet,display}=require('../lib/ads/unified/analyzer.mjs')
const {dashboard,expandDashboard}=require('../lib/ads/unified/dashboard.mjs')
const {analysisWorkbook}=require('../lib/ads/unified/analysis-xlsx.mjs')
const parse=(csv,platform)=>ingest(Buffer.from(csv),'Export.csv',{platform},xlsx)
const header='Campaign name,Ad set name,Age,Gender,Ad name,Reach,Impressions,Amount spent (INR),Link clicks,Result type,Results,Reporting starts,Reporting ends'
const meta=[header,
 'Sales,East,18-24,male,A,90,120,120,20,Leads,6,2026-08-04,2026-08-11',
 'Sales,West,25-34,female,B,38,60,10,10,Leads,2,2026-08-04,2026-08-11',
 'Sales,Zero,25-34,male,C,34,47,30,4,,,2026-08-04,2026-08-11',
 'Awareness,East,18-24,male,A,50,60,40,1,Reach,50,2026-08-04,2026-08-11'].join('\n')

function verify(data,name,platform){
  const bytes=Buffer.from(data)
  const doc=ingest(bytes,name,{platform},xlsx)
  assert.deepEqual(doc.missing,[])
  const a=analyzeSheet(doc),raw=readSheets(bytes,name,xlsx,true)[0][1]
  const view=expandDashboard(JSON.parse(JSON.stringify(dashboard(doc))))
  assert.equal(view.rows.length,a.count)
  const total=k=>view.rows.reduce((n,row)=>n+(row[k]||0),0)
  assert.equal(total('spend'),a.totals.spend)
  assert.equal(total('impr'),a.totals.impressions??0)
  assert.equal(total('clicksLink')+total('clicksAll')+total('clicksOut'),a.totals.clicks??0)
  const selectedRows=a.result.type ? view.rows.filter(row=>String(row.resultType||'').trim().toLowerCase()===a.result.type.trim().toLowerCase()) : view.rows
  const measure=view.has.leads?'leads':view.has.results?'results':'purchases'
  assert.equal(selectedRows.reduce((n,row)=>n+(row[measure]||0),0),a.totals.results??0)
  assert.equal(view.currency,a.sign)
  assert.equal(view.dim.gender,!!a.sets.gender.length)
  const file=analysisWorkbook(a,doc,raw,'Test')
  const w=xlsx.read(file,{type:'buffer',cellNF:true})
  const titles=['Executive Summary','Campaign Performance',a.sets.group.length&&'Ad Set Performance',a.sets.age.length&&'Age Group Performance',a.sets.gender.length&&'Gender Performance',a.sets.ad.length&&'Ad-Level Performance','Raw Data'].filter(Boolean)
  assert.deepEqual(w.SheetNames,titles)
  const summary=w.Sheets[titles[0]]
  function check(c,k,x){
    assert(c.f)
    if(x===null){assert.equal(c.v,'-');return}
    assert(Math.abs(c.v-x)<1e-7)
    const actual=xlsx.utils.format_cell(c).replace(/\s/g,'')
    assert.equal(actual,display(a,k,x).replace(/\s/g,''))
  }
  for(const [i,k] of ['spend','reach','impressions','clicks','ctr','results'].entries())check(summary['B'+(i+6)],k,a.totals[k])
  check(summary.B12,'spend',a.primary.spend)
  check(summary.B13,'cpr',a.primary.cpr)
  check(summary.B14,'cpr',a.totals.cpr)
  assert(summary.A2.v.includes('2026'))
  assert(summary.A16.f)
  assert.match(w.Sheets[titles[1]].D3.f,/SUMIFS\('Raw Data'!/)
  for(const [i,row] of a.sets.campaign.entries())for(const [col,key] of Object.entries({B:'reach',C:'impressions',D:'spend',E:'clicks',F:'ctr',G:'cpc',H:'results',I:'cpr'})){
    if(row[key]!=null||['ctr','cpc','cpr'].includes(key))check(w.Sheets[titles[1]][col+(i+3)],key,row[key])
  }
  const xml=xlsx.CFB.read(file,{type:'buffer'})
  const colors=new Set()
  for(let i=1;i<=titles.length;i++){
    const sheet=Buffer.from(xlsx.CFB.find(xml,'/xl/worksheets/sheet'+i+'.xml').content).toString()
    assert(sheet.includes('state="frozen"'))
    colors.add(sheet.match(/tabColor rgb="([^"]+)/)[1])
    assert(!sheet.includes('#DIV/0!'))
  }
  assert.equal(colors.size,titles.length)
  assert(Buffer.from(xlsx.CFB.find(xml,'/xl/styles.xml').content).toString().includes('style="thin"'))
  return {a,w}
}

test('Live workbook and dashboard use the same denominators, dates and objective',()=>{
  const {a,w}=verify(meta,'raw.csv','meta')
  assert.equal(a.from,'2026-08-04');assert.equal(a.to,'2026-08-11')
  assert.equal(a.totals.spend,200);assert.equal(a.totals.results,8)
  assert.equal(a.totals.cpr,25);assert.equal(a.primary.cpr,20)
  assert.equal(w.Sheets['Campaign Performance'].I4.v,'-')
  assert.equal(a.findings.find(i=>i.rule==='volume').row.name,'East')
  assert.equal(a.findings.find(i=>i.rule==='cost').row.name,'West')
  assert.equal(a.findings.find(i=>i.rule==='idle').row.name,'Zero')
  assert.equal(a.findings.find(i=>i.rule==='high').row.name,'East')
  assert(a.findings.some(i=>i.text.includes('75.00%')))
  assert.notDeepEqual(analyzeSheet(parse(meta.replace('Leads,6','Leads,1'),'meta')).findings,a.findings)
})
test('Reordered Google and LinkedIn exports, optional breakdowns, no conversions',()=>{
  const google='  CONV. ,Day,Impr.,Campaign,Ad group,Cost (USD),Clicks,Views\n0,2026-08-05,120,Search,G,24,4,27'
  const {a,w}=verify(google,'source.csv','google')
  assert.equal(a.sign,'$');assert.equal(a.totals.cpc,6)
  assert.equal(a.totals.cpr,null)
  assert.equal(parse(google,'google').rows[0].m.videoViews,27)
  assert.equal(w.SheetNames.length,4)
  const linkedin='Creative name,Campaign name,Campaign group name,Start date,End date,Total spent (local currency),Currency,Clicks,Impressions,Leads\nAd,Trial,Group,2026-01-01,2026-01-05,50,EUR,10,100,2'
  const fractional=verify(google.replace('0,2026','1.5,2026'),'source.csv','google')
  assert.equal(fractional.a.totals.cpr,16)
  const l=verify(linkedin,'export.csv','linkedin').a
  assert.equal(l.sign,'€');assert.equal(l.sets.ad[0].name,'Ad');assert.equal(l.sets.group[0].name,'Group')
})
test('Reject conflicting, empty and incomplete exports',()=>{
  assert.throws(()=>parse(meta,'google'),/Google Ads.*Meta Ads/)
  assert.throws(()=>parse('Campaign,Impr.,Cost,Ad group,Conv.\nA,15,20,G,3','meta'),/Meta Ads.*Google Ads/)
  assert.throws(()=>parse(header,'meta'),/No detail/)
  assert.throws(()=>parse('Campaign name,Impressions\nA,10','meta'),/Spend/)
  assert.throws(()=>parse('Date,Spend,Impressions\n2026-08-01,10,20','meta'),/Campaign/)
  assert.throws(()=>parse(meta.replace('120,120','120,error'),'meta'),/row 2:.*Spend/)
})
test('Large source preserves 650 rows and keeps user text inert',()=>{
  const body=Array.from({length:650},(_,i)=>'=1+1,G,18-24,male,Ad '+i%10+',5,10,3,1,Leads,1,2026-08-04,2026-08-11')
  const {a,w}=verify([header,...body].join('\n'),'report.csv','meta')
  assert.equal(a.totals.results,650)
  assert.equal(w.Sheets['Raw Data'].A651.t,'s')
  assert.equal(w.Sheets['Raw Data'].A651.f,undefined)
})
for(const [i,spend,leads,cost] of [[0,41205.39,132,31578.24],[1,9563.80,28,7379.05]]){
  if(process.env.SIT_FIXTURES)test('SIT source '+i,()=>{
    const {a}=verify(fs.readFileSync(process.env.SIT_FIXTURES+'/raw'+i+'.xlsx'),'report.xlsx','meta')
    assert.equal(+a.totals.spend.toFixed(2),spend)
    assert.equal(a.totals.results,leads);assert.equal(+a.primary.spend.toFixed(2),cost)
  })
}

if(process.env.ADS_FIXTURES)test('Unedited Google keyword CSV matches the export',()=>{
  const {a}=verify(fs.readFileSync(process.env.ADS_FIXTURES+'/Search keyword.csv'),'Search keyword.csv','google')
  assert.equal(+a.totals.spend.toFixed(2),1541.36)
  assert.equal(a.totals.clicks,52)
  assert.equal(a.totals.results,0)
})

test('Saved report filters use one worksheet and never count reach as leads',()=>{
  const doc=parse(meta,'meta')
  doc.sheets.push({...doc.sheets[0],sheet:'Other'})
  doc.rows.push({...doc.rows[0],sheet:1})
  const d=dashboard(doc)
  assert.equal(d.options.length,2)
  assert.equal(d.values.length,4)
  assert.equal(dashboard(doc,'1').values.length,1)
  const v=expandDashboard(d)
  assert.equal(v.rows.filter(r=>r.gender==='male' && r.age==='18-24' && r.resultType==='Leads').reduce((t,r)=>t+r.results,0),6)
  const awareness=v.rows.find(r=>r.campaign==='Awareness')
  assert.deepEqual([awareness.results, awareness.resultType, awareness.leads],[50,'Reach',undefined])
  assert.equal(require('../lib/ads/unified/result-scope.mjs').summarizeReportResults(v.rows).display,false)
  assert.equal(v.has.hasClicks,true)
  assert.equal(v.has.lpv,undefined)
})
test('Historical dashboard works without reloading the original or exposing raw fields',()=>{
  const {legacy}=require('../lib/ads/unified/analytics.mjs')
  const saved=legacy({platform:'meta',currency:'₹',created_at:'2026-09-16',parsed_data:{
    has:{leads:true,results:false,clicksLink:true},rows:[{campaign:'SIT',date:'2026-09-16',impr:800,clicksLink:32,
      lpv:20,leads:5,results:999,spend:30.55,extra:'private source text'}]}})
  const d=dashboard(saved)
  assert(!JSON.stringify(d).includes('private source text'))
  const v=expandDashboard(d)
  assert(v.legacy && v.has.lpv && v.has.leads && !v.has.showResults)
  assert.equal(v.rows[0].spend,30.55)
  assert.equal(v.rows[0].clicksLink,32)
  assert.equal(v.currency,'₹')
})
