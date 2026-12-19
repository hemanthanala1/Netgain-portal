// Node 22.13+   node --test tests/ads-unified.test.cjs
// Optional private regression files live outside git, under ADS_FIXTURES.
const test=require('node:test'),assert=require('node:assert/strict')
const fs=require('node:fs'),path=require('node:path')
const root='../lib/ads/unified/'
const {analyze,legacy,sum,offset}=require(root+'analytics.mjs')
const {ingest,day,number}=require(root+'import.mjs')
const {fields,identify,detect}=require(root+'fields.mjs')
const {render,change,navigateReport,reportTabs,renderSections}=require(root+'view.mjs')
const {scope,visible}=require(root+'scope.mjs')
const {workbook,archive}=require(root+'export.mjs')
const {brief}=require(root+'pdf.mjs')
const {plan,available}=require(root+'model.mjs')
const xlsx=require(process.env.ADS_XLSX||'xlsx')
const parse=(s,opts={},name='Google Ads.csv')=>ingest(Buffer.from(s),name,opts,xlsx)
const row=(m,dt='2026-12-01',extra={})=>({platform:'google',type:'campaign',from:dt,to:dt,timezone:'UTC',account:'A',currency:'INR',sheet:0,line:2,m,...extra})
const doc=(id,rows)=>({id,rows,name:id,sheets:[{sheet:'Raw',type:'campaign',cols:[]}]})
test('Six platform selectors, aliases and provisional mappings',()=>{
  for(const [platform,title] of Object.entries({meta:'Facebook',google:'Google Ads',chatgpt:'ChatGPT',x:'Twitter',jiohotstar:'JioHotstar',linkedin:'LinkedIn'})){
    assert.equal(detect(title),platform)
    const result=parse('Date,Campaign,Spend (INR),Clicks\n2026-12-08,A,50,3',{},title+'.csv')
    assert.equal(result.platform,platform)
    if(['jiohotstar','chatgpt'].includes(platform))assert(result.warnings.some(w=>w.includes('Provisional')))
  }
  for(const h of ['Cost','Spend','Amount spent (INR)','Spent'])assert.equal(identify(h),'spend')
  assert.equal(identify('Cost / conv.'),'cpa')
  assert.equal(identify('Avg. CPC'),'cpc')
  assert.equal(identify('Views','google'),'videoViews')
  assert(Object.keys(fields).length>150)
})
test('Unknown fields survive quoted text, Unicode and embedded delimiters',()=>{
  const result=parse('Date;Campaign;Cost (EUR);Impr.;Odd field\n2026-02-28;"Å; Test";1.233,42;1200;"=1+1"',{},'Google Ads.txt')
  assert.equal(result.rows[0].m.extra4,'=1+1')
  assert.equal(result.rows[0].m.spend,1233.42)
  assert.equal(result.rows[0].m.campaign,'Å; Test')
  assert.equal(result.sheets[0].cols[4].inferred,'text')
  assert.equal(number('≤10%'),null)
  assert.equal(number('1,748'),1748)
  assert.equal(day('29/02/2026'),'')
  assert.equal(day('02/03/2026'),'')
  assert.equal(day('02/03/2026','dmy'),'2026-03-02')
})
test('Date columns unpivot. A period cost cannot be repeated per day',()=>{
  const data=parse('Report\nCampaign\t2026-01-01_Clicks\t2026-01-02_Clicks\tCost (INR)\nA\t0\t7\t21',{},'Google Ads.tsv')
  assert.equal(data.rows.length,2)
  assert.equal(data.rows[0].m.clicks,0)
  assert.equal(data.rows[1].from,'2026-01-02')
  assert.equal(sum(data.rows).spend,undefined)
})
test('Two platform worksheets, XLS and XLSX, no macro or formula execution',()=>{
  const book=xlsx.utils.book_new()
  for(const platform of ['Meta Ads','Google Ads']){
    const sheet=xlsx.utils.aoa_to_sheet([['Date','Campaign','Impressions','Clicks','Cost (INR)'],['2026-01-01','A',700,4,20]])
    xlsx.utils.book_append_sheet(book,sheet,platform)
  }
  for(const bookType of ['xlsx','xls']){
    const data=ingest(xlsx.write(book,{type:'buffer',bookType}),'both.'+bookType,{},xlsx)
    assert.equal(data.platform,'mixed')
    assert.equal(analyze([{...data,id:'a'}]).totals.spend,40)
  }
  assert.throws(()=>ingest(Buffer.from('PK!'),'broken.xlsm',{},xlsx))
})
test('Weighted CPC and CTR, missing leads, non-additive reach and zero denominator',()=>{
 const s=sum([row({spend:100,impressions:160,clicks:10,reach:140}),row({spend:1,impressions:40,clicks:1,reach:35})])
 assert.equal(s.cpc,101/11);assert.equal(s.ctr,5.5);assert.equal(s.reach,undefined)
 assert.equal(s.leads,undefined);assert.equal(sum([row({clicks:0,spend:6,cpc:0})]).cpc,undefined)
 assert.equal(sum([row({results:5,objective:'A'}),row({results:8,objective:'B'})]).results,undefined)
})
test('Equivalent periods, corrections, version precedence, prior period and deduplication',()=>{
 const r=[1,2,3,4,5,6,7].map((v,i)=>row({campaignId:'91',spend:v},offset('2026-12-01',i)))
 const weekly=doc('week',[{...r[0],to:'2026-12-07',m:{campaignId:'91',spend:28}}])
 const daily=doc('daily',r)
 const correction=doc('latest',[{...r[1],m:{campaignId:'91',spend:4}}])
 const a=analyze([weekly,daily,correction])
 assert.equal(a.totals.spend,30);assert.equal(a.trend.length,7)
 assert.equal(analyze([weekly]).trend.length,0)
 assert.equal(analyze([daily],{from:'2026-12-03',to:'2026-12-04'}).previous.spend,3)
 assert.equal(analyze([weekly],{from:'2026-12-03'}).totals.spend,undefined)
 assert.equal(analyze([{...daily,fingerprint:'abc'},{...weekly,fingerprint:'abc'}]).totals.spend,28)
})
test('Separate currency, separate account, separate dates',()=>{
 const d=doc('a',[row({spend:1,clicks:1}),row({spend:3,clicks:2},undefined,{currency:'USD',account:'B'})])
 assert.equal(analyze([d]).totals.spend,undefined)
 assert.equal(analyze([d],{currency:'USD'}).totals.spend,3)
 assert.equal(analyze([d],{account:'A'}).totals.spend,1)
})
test('Legacy Meta maps nullable measures without synthetic leads',()=>{
 const item=legacy({id:'abc',platform:'meta',created_at:'2026-12-01',currency:'INR',parsed_data:{has:{leads:false},rows:[{campaign:'Prior',impr:123,leads:0,spend:2,clicksLink:3}]}})
 const d=analyze([item])
 assert.equal(d.totals.leads,undefined);assert.equal(d.totals.impressions,123);assert.equal(d.totals.linkClicks,3)
})
test('Draft, archive, replacement and tenant visibility. No partial original publication.',()=>{
 const draft={status:'active',client_id:'A',published_to_client:false},pub={...draft,published_to_client:true}
 assert(visible(draft,'A',false));assert(!visible(draft,'A',true));assert(visible(pub,'A',true))
 assert(!visible(pub,'B',true));assert(!visible({...pub,status:'archived'},'A',true));assert(!visible({...pub,status:'replaced'},'A',true))
 const mixed=[doc('mix',[row({spend:3}),row({spend:5},undefined,{platform:'meta'})])]
 const q={platform:'google'}
 assert(!scope(analyze(mixed,q),q,mixed).complete);assert(scope(analyze(mixed),{},mixed).complete)
})
test('No HTML or Excel formula injection from imported names',()=>{
 const name='=HYPERLINK("<img onerror=alert(1)>")'
 const d=analyze([doc('source',[row({campaign:name,spend:50})])])
 assert(!render(d,{tab:'Performance',dim:'campaign'}).includes('<img'))
 const w=xlsx.read(workbook(d),{type:'buffer'})
 assert.equal(w.Sheets['Campaign Analysis'].A4.t,'s')
 assert.equal(w.Sheets['Campaign Analysis'].A4.f,undefined)
 assert.equal(w.Sheets['Campaign Analysis'].A4.v,name)
})
test('Historical dataset of 20,000 campaign dates',()=>{
 const rows=Array.from({length:20000},(_,i)=>row({campaignId:String(i%20),spend:5,clicks:1},offset('2023-01-01',Math.floor(i/20))))
 const t=Date.now(),d=analyze([doc('hist',rows)])
 assert.equal(d.totals.spend,100000);assert.equal(d.trend.length,1000)
 console.log('20,000 records analyzed in '+(Date.now()-t)+'ms')
})
test('Real Hearth workbook, five original files, combined duplicates, exports and all tabs',{skip:!process.env.ADS_FIXTURES},()=>{
 const dir=process.env.ADS_FIXTURES
 const files=fs.readdirSync(dir).filter(n=>/\.(xlsm|xlsx|csv)$/i.test(n))
 const all=files.map(id=>({id,...ingest(fs.readFileSync(path.join(dir,id)),id,{},xlsx)}))
 const originals=all.filter(s=>!s.name.endsWith('.xlsm')),book=all.find(s=>s.name.endsWith('.xlsm'))
 assert.equal(originals.length,5);assert.equal(book.platform,'mixed')
 assert.equal(book.sheets.length,4)
 for(const docs of [originals,[book],all]){
  const d=analyze(docs)
  assert.equal(d.from,'2026-12-08');assert.equal(d.to,'2026-12-12')
  assert.equal(d.totals.spend,3179.56);assert.equal(d.totals.impressions,553198)
  const g=d.comparison.find(x=>x.platform==='google'),m=d.comparison.find(x=>x.platform==='meta')
  assert.equal(g.spend,1541.36);assert.equal(g.impressions,2938);assert.equal(g.clicks,52);assert.equal(g.conversions,0)
  assert.equal(m.spend,1638.2);assert.equal(m.impressions,550260);assert.equal(m.leads,undefined)
  assert.equal(m.reach,462919);assert.equal(m.linkClicks,415);assert.equal(d.totals.clicks,undefined)
  assert.equal(d.trend.length,5);assert.equal(d.trend.reduce((n,r)=>n+r.impressions,0),553198)
 }
 for(const platform of ['','meta','google']){
  const d=analyze(originals,{platform})
  if(!platform){
    const html=render(d)
    for(const text of ['415','₹3.95','₹29.64','0.08%','Highest link CTR','Peak spend day'])assert(html.includes(text))
    const q=change({from:d.from,page:3,sort:'clicks'},'detail','meta|ad')
    assert.deepEqual(q,{from:d.from,tab:'Creatives',dim:'ad',platform:'meta'})
    assert.match(render(analyze(originals,q),q),/M1-C1/)
  }
  for(const tab of ['Overview','Performance','Audience','Creatives','Insights','Data Sources']){
    const opts=tab==='Data Sources'?['Reconciliation','Additional data','Organized data','Metric glossary']:available(d,tab)
    for(const dim of ['',...opts])assert(render(d,{platform,tab,dim},true).includes('Report sections'))
  }
 }
 const d=analyze(originals)
 d.client='Hearth Global School';d.strategy=plan(d)
 const w=xlsx.read(workbook(d),{type:'buffer'})
 assert.equal(xlsx.utils.sheet_to_json(w.Sheets['Organized Source Data'],{range:2}).length,d.raw.length)
 assert.equal(w.Sheets['Executive Summary'].B5.v,d.totals.spend)
 assert.equal(brief(d).subarray(0,5).toString(),'%PDF-')
 const zipped=archive(files.map(n=>[n,fs.readFileSync(path.join(dir,n))]))
 const z=xlsx.CFB.read(zipped,{type:'buffer'})
 for(const file of files)assert(Buffer.from(xlsx.CFB.find(z,file).content).equals(fs.readFileSync(path.join(dir,file))))
})

test('Summary reconciles sparse link clicks only against a matching total and preserves original blanks',()=>{
  const rows=[
    row({campaign:'A',spend:30,impressions:100,linkClicks:6}),
    row({campaign:'B',spend:10,impressions:100}),
    row({impressions:200,spend:40,linkClicks:6},undefined,{total:true})]
  const d=analyze([doc('meta',rows)])
  assert.equal(d.totals.cpc,40/6)
  assert.equal(d.totals.ctr,3)
  assert.equal(d.raw[1].m.linkClicks,undefined)
  assert.equal(analyze([doc('meta',rows.slice(0,2))]).totals.cpc,undefined)
  rows[2].m.linkClicks=7
  assert.equal(analyze([doc('meta',rows)]).totals.linkCtr,undefined)
  assert.equal(analyze([doc('meta',rows)]).totals.cpc,undefined)
})
test('Legacy reports retain link click priority, weighted traffic rates and the top ad',()=>{
  const record=legacy({id:'old',file_name:'old.csv',created_at:'2026-12-01',platform:'meta',currency:'₹',
    parsed_data:{has:{clicksLink:true,clicksAll:true},rows:[
      {campaign:'A',ad:'<Budget>',impr:150,spend:75,clicksLink:10,clicksAll:19},
      {campaign:'A',ad:'Other',impr:50,spend:5,clicksLink:null,clicksAll:2}
    ]}})
  const d=analyze([record]),html=render(d)
  assert.equal(d.totals.clicks,10)
  assert.equal(d.totals.cpc,8)
  assert.equal(d.totals.ctr,5)
  assert.match(html,/Link clicks/)
  assert.match(html,/Top ad by spend/)
  assert.match(html,/&lt;Budget&gt;/)
  assert(!html.includes('<Budget>'))
  assert(!html.includes('Peak spend day'))
})
test('Highlights use the selected dates and prioritize verified outcomes over cheap clicks',()=>{
  const data=doc('sales',[
    row({campaign:'A',spend:100,clicks:100,impressions:1000,leads:1}),
    row({campaign:'B',spend:150,clicks:15,impressions:200,leads:5},'2026-12-02'),
    row({campaign:'C',spend:50,clicks:2,impressions:100,leads:0},'2026-12-03')
  ])
  const d=analyze([data]),items=d.highlights[0].items
  assert.equal(items.find(i=>i.title==='Lowest cost per lead').value,30)
  assert.equal(items.find(i=>i.title==='Highest CTR').name,'2026-12-01')
  assert.equal(d.highlights[0].without.amount,50)
  const filtered=analyze([data],{from:'2026-12-02',to:'2026-12-02'})
  assert.equal(filtered.highlights[0].items.length,0)
  assert.equal(filtered.highlights[0].without,undefined)
})
test('Combined dashboards keep different click types and currencies separate',()=>{
  const d=analyze([doc('mixed',[
    row({spend:80,clicks:10,impressions:200,conversions:0}),
    row({spend:12,linkClicks:7,impressions:80},'2026-12-02',{platform:'meta',currency:'USD'})
  ])])
  assert.equal(d.totals.clicks,undefined)
  assert.equal(d.totals.spend,undefined)
  assert(d.trend.every(r=>r.clicks===undefined&&r.spend===undefined))
  const html=render(d)
  for(const text of ['No lead or conversion field','0 recorded conversions','USD 12.00','₹80.00','Select one currency','View details'])assert(html.includes(text))
  assert(!html.includes('NaN'))
})

test('Switching sections preserves the request, isolates table settings and keeps filtered results',()=>{
  const query={tab:'Performance',platform:'google',from:'2026-12-01',dim:'campaign',sort:'spend',page:'1'}
  const rows=Array.from({length:25},(_,i)=>row({campaign:'Campaign '+i,impressions:200,spend:5,age:'25-34',ad:'Creative '+i}))
  const d=analyze([doc('one',rows)],query)
  const {panels,controls}=renderSections(d,query,false)
  assert(controls.includes('value="google" selected'))
  assert.match(panels.Performance,/21–25 of 25/)
  assert.match(panels.Creatives,/1–20 of 25/)
  let state={query,tab:'Performance'}
  for(const tab of [...reportTabs,...reportTabs].reverse()){
    state=navigateReport(state,'tab',tab)
    assert.equal(state.query,query)
    assert.equal(state.tab,tab)
    const expected=tab===query.tab?query:change(query,'tab',tab)
    assert(render(d,expected,false).endsWith(panels[tab]))
  }
  const next=navigateReport(navigateReport(state,'tab','Audience'),'dim','age')
  assert.deepEqual(next.query,{platform:'google',from:query.from,tab:'Audience',dim:'age'})
  assert.deepEqual(navigateReport(next,'reset',''),{tab:'Overview',query:{}})
  assert.equal(navigateReport(next,'tab','unknown'),next)
})
