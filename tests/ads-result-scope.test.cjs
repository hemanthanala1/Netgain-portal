const test=require('node:test'),assert=require('node:assert/strict')
const {summarizeReportResults}=require('../lib/ads/unified/result-scope.mjs')
const {recoverLegacyResultTypes}=require('../lib/ads/unified/legacy-result-types.mjs')
const {dashboard,expandDashboard}=require('../lib/ads/unified/dashboard.mjs')
const {legacy}=require('../lib/ads/unified/analytics.mjs')
const {readFileSync}=require('node:fs')

test('do not display or rank mixed reach and conversion outcomes as one result',()=>{
  const rows=[{campaign:'Intent',results:9,spend:20,resultType:'Leads'},
    {campaign:'Awareness',results:400,spend:15,resultType:'Reach'},
    {campaign:'Awareness',results:30,spend:5}]
  const total=summarizeReportResults(rows)
  assert.equal(total.display,false);assert.equal(total.comparable,false)
  assert.deepEqual(total.groups.map(g=>[g.campaign,g.types.map(t=>t.label),g.untyped]),[['Intent',['Leads'],0],['Awareness',['Reach'],30]])
  assert.equal(summarizeReportResults(rows.slice(0,1)).comparable,true)
  assert.equal(summarizeReportResults(rows.slice(1,2)).comparable,false)
  assert.equal(summarizeReportResults(rows.slice(2)).label,'Reported results')
  assert.equal(summarizeReportResults(rows.slice(2)).display,true)
  assert.equal(summarizeReportResults([{campaign:'A',results:0,resultType:'Leads'}]).hasResults,true)
  assert.equal(summarizeReportResults([{campaign:'A',results:null}]).hasResults,false)
  assert.equal(summarizeReportResults([rows[0],{...rows[1],campaign:'Intent'}]).display,false)
  assert.equal(summarizeReportResults([rows[0],{campaign:'Intent',spend:20,results:null}]).comparable,false)
})

test('legacy source metadata are recovered only from the aligned raw prefix',()=>{
  const saved={headers:['Campaign name','Day','Results','Cost','Result type'],
    map:{campaign:0,date:1,results:2,spend:3},dim:{campaign:true},
    rawRows:[['Intent','2026-09-10',9,20,'Leads'],['Awareness','2026-09-10',400,15,'Reach']],
    rows:[{campaign:'Intent',date:'2026-09-10',results:9,spend:20},
      {campaign:'Awareness',date:'2026-09-10',results:400,spend:15},
      {campaign:'Awareness',date:'2026-09-11',results:30,spend:5}]}
  assert.deepEqual([...recoverLegacyResultTypes(saved)],[[0,'Leads'],[1,'Reach']])
  assert.deepEqual([...recoverLegacyResultTypes({...saved,rows:[saved.rows[1],...saved.rows]})],[])
  const doc=legacy({id:'sample',file_name:'sample.xlsx',platform:'meta',created_at:'2026-09-10',currency:'INR',parsed_data:saved})
  const {rows}=expandDashboard(dashboard(doc))
  assert.deepEqual(rows.map(r=>[r.results,r.resultType]),[[9,'Leads'],[400,'Reach'],[30,'']])
  assert(!summarizeReportResults(rows).display)
})

test('tooltip deduplicates the display while the existing bar and line remain',()=>{
  const code=readFileSync(require('node:path').join(__dirname,'../components/ads/ads-dashboard.tsx'),'utf8')
  assert.match(code,/<RechartsTooltip\s+payloadUniqBy=\{item => item\.dataKey \?\? item\.name\}/)
  assert.match(code,/<Bar[\s\S]*?dataKey=\{shownTrendMetric\}/)
  assert.match(code,/<Line[\s\S]*?dataKey=\{shownTrendMetric\}/)
  assert.match(code,/Highest CTR day/)
  assert.match(code,/not to scale/)
})
