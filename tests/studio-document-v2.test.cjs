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
 assert.equal(formats.length,9)
 assert.equal(formats[0],legacy)
 assert.equal(mergeStudioTemplates(formats).length,9)
 assert.equal(modernDraftTemplate('Invoice',legacy.id),'invoice-studio-v2')
 assert.equal(modernDraftTemplate('Quotation','tpl_user'),'tpl_user')
 assert.equal(isLegacyPickerTemplate('Invoice',legacy.id),true)
 assert.equal(isLegacyPickerTemplate('SOW','modern'),true)
 assert.equal(modernDraftTemplate('Agreement','agreement-standard'),'agreement-studio-v2')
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


test('a linked SOW prefers its actual quote and cannot pair with another client or project',()=>{
 const {compatibleDocumentSources,chooseDocumentPair}=load('document-templates/narrative-layout')
 const q={id:'q1',docId:'QT-1',client:'Demo Studio',projectId:'p1'}
 const sow={id:'s1',docId:'SOW-1',client:'Demo Studio',projectId:'p1',quotationRef:'QT-1'}
 assert.equal(compatibleDocumentSources(q,sow),true)
 assert.equal(compatibleDocumentSources({...q,client:'Other client'},sow),false)
 assert.equal(compatibleDocumentSources({...q,projectId:'p2'},sow),false)
 assert.equal(compatibleDocumentSources({...q,docId:'QT-2'},sow),false)
 assert.deepEqual(chooseDocumentPair(q,sow),{quotationRef:'QT-1',sowRef:'SOW-1'})
 assert.deepEqual(chooseDocumentPair({...q,docId:'QT-2'},sow),{quotationRef:'',sowRef:'SOW-1'})
})

test('the narrative uses saved scope and legal terms, without adding policy text or invoice-style prices',()=>{
 const {guideNarrativeSections,agreementNarrativeFields}=load('document-templates/narrative-layout')
 const sow=guideNarrativeSections('SOW',{objectives:'Launch the site.',milestones:'Client tests the form.',payment:'30% due at kickoff.'},[{serviceName:'Responsive site',deliverables:['Contact form']}],'One-time services: 50% advance.\nHosting excluded.')
 assert.deepEqual(sow.map(s=>s.title),['Objectives','Deliverables','Project milestones','Payment terms','Additional terms'])
 assert.equal(JSON.stringify(sow).includes('50%'),false)
 const agreement=guideNarrativeSections('Agreement',agreementNarrativeFields({services:'Website work',paymentTerms:'30% at kickoff',confidentiality:'Confidential for twelve months.',disputeResolution:'Agree a resolution before escalation.'}))
 assert.deepEqual(agreement.map(s=>s.title),['Scope of services','Payment obligations','Confidentiality','Dispute resolution'])
 assert.equal(JSON.stringify(agreement).includes('arbitration'),false)
})

test('refined classic templates default to the same Netgain color families without overriding uploaded templates',()=>{
 const {CLASSIC_REFRESH_TEMPLATES,classicDraftTemplate,isRetiredPilot,mergeClassicRefresh,splitClassicTable,withNetgainProjectPlan}=load('document-templates/classic-refresh')
 assert.equal(CLASSIC_REFRESH_TEMPLATES.length,4)
 assert.equal(CLASSIC_REFRESH_TEMPLATES.find(x=>x.category==='Quotation').accentColor,'#2478ed')
 assert.equal(CLASSIC_REFRESH_TEMPLATES.find(x=>x.category==='Invoice').accentColor,'#15945b')
 assert.equal(classicDraftTemplate('Invoice','invoice-upi-payment'),'invoice-netgain-classic-v3')
 assert.equal(classicDraftTemplate('Agreement','tpl_user'),'tpl_user')
 assert.equal(isRetiredPilot('sow-print-v2'),true)
 const older=[{id:'sow-professional',category:'SOW'}]
 assert.equal(mergeClassicRefresh(older)[0],older[0])
 const rows=Array.from({length:30},(_,i)=>({serviceName:'Line item '+i,deliverables:['A'.repeat(80)]}))
 const parts=splitClassicTable(rows)
 assert.ok(parts.length>2)
 assert.deepEqual(parts.flat(),rows)
 assert.deepEqual(withNetgainProjectPlan([])[0].points.map(p=>p.pct),[30,20,50])
})

test('saved edition selection follows exact publication and preserves later paid or signed status',()=>{
 const {recordEdition,findEdition,currentUnsignedEdition}=load('document-edition')
 const id='00000000-0000-4000-8000-000000000001',other='00000000-0000-4000-8000-000000000002'
 const date='2026-12-14T14:00:00.000Z',newer='2026-12-14T14:05:00.000Z'
 const a=recordEdition([{action:'Old activity row, no stored PDF'}],id,date,1)
 const b=recordEdition(a,other,newer,2)
 assert.equal(findEdition(b,id).version,1)
 assert.equal(findEdition(b,'../../other'),undefined)
 assert.equal(currentUnsignedEdition({published:true,published_at:newer,history:b}).id,other)
 assert.equal(currentUnsignedEdition({published:true,published_at:newer,history:a}),undefined)
 assert.equal(currentUnsignedEdition({published:true,published_at:newer,history:b,status:'paid'}),undefined)
 assert.equal(currentUnsignedEdition({published:true,published_at:newer,history:b,signed_at:newer}),undefined)
 assert.equal(currentUnsignedEdition({published:false,published_at:newer,history:b}),undefined)
})
