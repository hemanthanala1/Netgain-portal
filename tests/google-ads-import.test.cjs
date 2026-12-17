// Run with Node 24: node --test tests/google-ads-import.test.cjs
// Compile the dependency-free TS parsing modules using Node's built-in type stripping.
const {test, after}=require('node:test')
const assert=require('node:assert/strict')
const fs=require('node:fs')
const os=require('node:os')
const path=require('node:path')
const {stripTypeScriptTypes}=require('node:module')
const {pathToFileURL}=require('node:url')
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'netgain-google-ads-'))
const root=path.resolve(__dirname,'..')
for(const name of ['types','fields','parser','aggregator','google-report','import-report']){
  const raw=fs.readFileSync(path.join(root,'lib/ads',name+'.ts'),'utf8')
  const transformed=stripTypeScriptTypes(raw,{mode:'transform'}).replace(/from '(\.\/[^']+)'/g,"from '$1.mjs'")
  fs.writeFileSync(path.join(tmp,name+'.mjs'),transformed)
}
// The CSV import path does not require SheetJS; assert that tests never call Excel code.
fs.writeFileSync(path.join(tmp,'excel-parser.mjs'),"export function inspectWorkbookSheets(){throw new Error('Unexpected Excel parser call')} export function parseExcelWorkbook(){throw new Error('Unexpected Excel parser call')}")
after(()=>fs.rmSync(tmp,{recursive:true,force:true}))
const modules=Promise.all(['google-report','parser','aggregator','import-report'].map(n=>import(pathToFileURL(path.join(tmp,n+'.mjs')).href)))

const preamble='Basic Reporting\n"December 8, 2026 - December 9, 2026"\n'
const basic=preamble+'Campaign\tAd group\tCurrency code\t2026-12-08_Clicks\t2026-12-08_Impr.\t2026-12-08_Cost\t2026-12-09_Clicks\t2026-12-09_Impr.\t2026-12-09_Cost\tCost\nCampaign A\tGroup 1\tINR\t5\t100\t50\t3\t200\t30\t80\nTotal: Account\t\tINR\t5\t100\t50\t3\t200\t30\t80'
const keywords='Search keyword\n"December 8, 2026 - December 9, 2026"\nSearch keyword,Campaign,Ad group,Currency code,Clicks,Impr.,Cost,Conversions,Avg. CPC,CTR\nkeyword one,Campaign A,Group 1,INR,5,100,50,1.5,10,5%\nkeyword two,Campaign A,Group 1,INR,3,200,30,0,10,1.5%\nTotal: Account,,,INR,8,300,80,1.5,10,2.67%'
const audience='Audiences\n"December 8, 2026 - December 9, 2026"\nAudience segment\tCampaign\tCurrency code\tClicks\tImpr.\tCost\nEducation\tCampaign A\tINR\t9\t500\t90'
const auction='Auction insights\n"December 8, 2026 - December 9, 2026"\nDisplay URL domain\tSearch Impr. share (Auction Insights)\tTop of page rate\nYou\t< 10%\t55.96%\nexample.com\t12.5%\t --'
test('Google wide dates, metadata preamble, footer and non-additive exports',async()=>{
  const [g,p,a]=await modules
  const datasets=[['Basic Reporting.csv',basic],['Search keyword.csv',keywords],['Audiences.csv',audience],['Auction insights.csv',auction]].map(([n,t])=>g.parseGoogleDataset(n,p.parseDelimitedText(t)))
  assert.deepEqual(datasets.map(d=>d.kind),['performance','keywords','audiences','auction'])
  assert.equal(datasets[0].rows.length,2)
  assert.deepEqual(datasets[0].rows.map(r=>r.date),['2026-12-08','2026-12-09'])
  assert.equal(datasets[0].periodEnd,'2026-12-09')
  const b=g.bundleGoogleDatasets(datasets)
  const t=a.aggregateRows(b.rows,b.has)
  assert.equal(t.spend,80);assert.equal(t.clicks,8);assert.equal(t.impr,300)
  assert.equal(b.has.results,false)
  assert.equal(g.googleTotals(datasets[1].rows).conversions,1.5)
  assert.equal(g.googleTotals(datasets[1].rows).cpc,10)
  assert.equal(datasets[3].rows[0].details['Search Impr. share (Auction Insights)'],'< 10%')
  assert.equal(datasets[3].rows[1].details['Top of page rate'],undefined)
})
test('segmented performance is not preferred for totals over keyword coverage',async()=>{
  const [g,p]=await modules
  const segmented=basic.replace('Campaign\tAd group','Campaign\tClick type\tAd group').replace('Campaign A\tGroup 1','Campaign A\tHeadline\tGroup 1')
  const ds=[g.parseGoogleDataset('Basic Reporting.csv',p.parseDelimitedText(segmented)),g.parseGoogleDataset('Search keyword.csv',p.parseDelimitedText(keywords))]
  assert.equal(ds[0].overlapRisk,true)
  assert.equal(g.bundleGoogleDatasets(ds).google.primaryIndex,1)
})
test('period and currency mismatch, auction-only and malformed uploads reject',async()=>{
  const [g,p]=await modules;const parse=(n,t)=>g.parseGoogleDataset(n,p.parseDelimitedText(t))
  const primary=parse('Basic Reporting.csv',basic)
  assert.throws(()=>g.bundleGoogleDatasets([primary,parse('Audiences.csv',audience.replaceAll('INR','USD'))]),/currencies/)
  assert.throws(()=>g.bundleGoogleDatasets([primary,parse('Audiences.csv',audience.replace('December 9','December 10'))]),/periods/)
  assert.throws(()=>g.bundleGoogleDatasets([parse('Auction insights.csv',auction)]),/Include/)
  assert.throws(()=>parse('bad.csv','Foo,Bar\na,b'),/header/)
})
test('Meta CSV still parses and Google multi-file preview/summary share the same import logic',async()=>{
  const [,,,i]=await modules
  const meta=new FormData();meta.append('file',new File(['Campaign name,Amount spent (INR),Impressions,Link clicks,Leads\nA,100,1000,20,2'],'meta.csv'))
  const {parsedData}=await i.parseReportImport(meta,'meta');assert.equal(i.reportSummary(parsedData).leads,2)
  const form=new FormData()
  form.append('file',new File([basic],'Basic Reporting.csv'))
  form.append('file',new File([keywords],'Search keyword.csv'))
  const imported=await i.parseReportImport(form,'google')
  assert.equal(i.reportSummary(imported.parsedData).spend,80)
  assert.equal(i.reportSummary(imported.parsedData).sourceCount,2)
  assert.equal(i.reportSummary(imported.parsedData).conversions,null)
  const archive=i.archiveOriginals(imported.inputs)
  assert.equal(archive.mime,'application/zip')
  assert.equal(archive.buffer.readUInt32LE(0),0x04034b50)
  assert.equal(archive.buffer.readUInt32LE(archive.buffer.length-22),0x06054b50)
  assert.equal(archive.buffer.readUInt16LE(archive.buffer.length-12),2)
  const single=i.archiveOriginals(imported.inputs.slice(0,1));assert.equal(single.name,'Basic Reporting.csv');assert.equal(single.buffer.toString(),basic)
})
