const test=require('node:test'), assert=require('node:assert/strict'), fs=require('node:fs'), ts=require('typescript')
const load=name=>{
 const result={}
 const text=fs.readFileSync(new URL('../lib/'+name+'.ts','file://'+__filename),'utf8')
 const {outputText}=ts.transpileModule(text,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}})
 new Function('exports','require',outputText)(result,require)
 return result
}
const {modernDraftTemplate,isLegacyPickerTemplate,mergeStudioTemplates,allocateMilestones}=load('document-templates/studio-layout')
const {quotationFromHistory,quoteMatchesInvoice}=load('quotation-invoice-source')
test('new draft picker retires legacy choices without removing them from registry or overriding custom formats',()=>{
 const legacy={id:'invoice-upi-payment',category:'Invoice'}
 const formats=mergeStudioTemplates([legacy])
 assert.equal(formats.length,5)
 assert.equal(formats[0],legacy)
 assert.equal(mergeStudioTemplates(formats).length,5)
 assert.equal(modernDraftTemplate('Invoice',legacy.id),'invoice-studio-v2')
 assert.equal(modernDraftTemplate('Quotation','tpl_user'),'tpl_user')
 assert.equal(isLegacyPickerTemplate('Invoice',legacy.id),true)
 assert.equal(isLegacyPickerTemplate('SOW','modern'),false)
})
test('30/20/50 schedule has exact amounts and no implied advance if schedule is absent or incomplete',()=>{
 const points=[{label:'Deposit',pct:30},{label:'Midpoint',pct:20},{label:'Handover',pct:50}]
 const rows=allocateMilestones(49285.57,points)
 assert.equal(Math.round(rows.reduce((sum,r)=>sum+r.amount,0)*100),4928557)
 assert.deepEqual(allocateMilestones(100,[{label:'Advance',pct:30}]),[])
 assert.deepEqual(allocateMilestones(100),[])
 assert.deepEqual(allocateMilestones(75000,points).map(x=>x.amount),[22500,15000,37500])
})
test('invoice reference uses its linked quote metadata and rejects a different client or project',()=>{
 const q={id:'q121',ref:'QT-0121',client:'Demo Company',projectId:'p-7'}
 const source=quotationFromHistory([{date:'2026-12-14',action:'Saved',sourceQuotation:q}])
 assert.deepEqual(source,q)
 assert.equal(quoteMatchesInvoice(source,{client:' demo company ',projectId:'p-7'}),true)
 assert.equal(quoteMatchesInvoice(source,{client:'Different',projectId:'p-7'}),false)
 assert.equal(quoteMatchesInvoice(source,{client:'Demo Company',projectId:'p-8'}),false)
 assert.equal(quotationFromHistory([{action:'not an actual reference'}]),undefined)
})
