const test=require('node:test')
const assert=require('node:assert/strict')
const xlsx=require('xlsx')
const {ingest,readSheets}=require('../lib/ads/unified/import.mjs')
const {analyze}=require('../lib/ads/unified/analytics.mjs')
const {detectHeaders}=require('../lib/ads/unified/fields.mjs')
const {sourceFields}=require('../lib/ads/unified/source-fields.mjs')

test('shared metrics do not misidentify a ChatGPT Ads upload; explicit Google signals still work',()=>{
  const headers=['Campaign','Date','Spend','Impressions','Clicks','Conversions','Click-through conversions','View-through conversions','Avg CPC','Avg CPM']
  assert.equal(detectHeaders(headers),null)
  assert.equal(detectHeaders(['Campaign','Impr.','Cost / conv.']), 'google')
  const csv=Buffer.from(headers.join(',')+'\nDemo,2026-12-01,100,1000,20,5,4,1,5,100')
  const doc=ingest(csv,'chatgpt-ads.csv',{platform:'chatgpt',currency:'INR'},xlsx)
  assert.equal(doc.platform,'chatgpt')
  assert.deepEqual(doc.rows.map(r=>[r.m.conversions,r.m.postClick,r.m.viewThrough]),[[5,4,1]])
})

test('wide source retains every recognized, blank, unknown and duplicate column by physical position',()=>{
  const extras=Array.from({length:180},(_,i)=>'Partner metric '+i)
  const header=['Campaign','Date','Cost (INR)','Impr.','Clicks','Conversions','Conv. value','Cost (INR)',...extras]
  const values=['Synthetic','2026-12-01',100,500,7,0,150,900,...extras.map((_,i)=>i===179?'=Example text':i===178?'':i)]
  const bytes=Buffer.from(header.join(',')+'\n'+values.join(','))
  const doc=ingest(bytes,'wide-google.csv',{platform:'google'},xlsx)
  const raw=readSheets(bytes,'wide-google.csv',xlsx)
  const view=sourceFields(raw,doc,{column:'187'})
  assert.equal(view.columns.length,188)
  assert.equal(view.columns[187].kind,'Original only')
  assert.equal(view.rows[0].value,'=Example text')
  assert.equal(sourceFields(raw,doc,{column:'186'}).rows[0].value,'')
  assert.equal(sourceFields(raw,doc,{column:'5'}).rows[0].value,'0')
  assert.equal(sourceFields(raw,doc,{column:'6'}).columns[6].label,'Conversion value')
  assert.equal(sourceFields(raw,doc,{column:'7'}).columns[7].kind,'Duplicate column')
  assert.equal(sourceFields(raw,doc,{column:'7'}).rows[0].value,'900')
  assert.equal(analyze([{...doc,id:'synthetic'}]).totals.spend,100)
})

test('field viewer keeps worksheet boundaries and pages without losing later rows',()=>{
  const rows=[['Metric'],...Array.from({length:52},(_,i)=>[i])]
  const result=sourceFields([['One', [['Metric'],['Do not combine']]],['Two',rows]],{sheets:[]},{fieldSheet:'1',page:'2'})
  assert.deepEqual(result.rows.map(x=>x.value),['50','51'])
  assert.equal(result.total,52)
  assert.equal(sourceFields([['One',rows]],{sheets:[]},{fieldSheet:'2'}),null)
})
