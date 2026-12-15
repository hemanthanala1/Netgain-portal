const fs=require('fs'),path=require('path'),vm=require('vm'),ts=require('typescript'),React=require('react'),QR=require('qrcode');
(async()=>{
 const renderer=await import('@react-pdf/renderer');
 function load(file){const exports={};const code=ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.React,esModuleInterop:true}}).outputText;vm.runInNewContext(code,{exports,require:n=>n==='@react-pdf/renderer'?renderer:n.startsWith('.')?load(path.resolve(path.dirname(file),n+(n.endsWith('/layout')?'.tsx':'.ts'))):require(n),console,process,Buffer});return exports}
 const {NbosDocument}=load(path.resolve('lib/pdf-template.tsx'));
 const out='output/pdf';fs.mkdirSync(out,{recursive:true});
 const base={date:'08 Dec 2026',clientName:'Sample Client',companyName:'Sample Client Private Limited',projectTitle:'Customer portal implementation and workflow automation',companySettings:{name:'Netgain Studio',email:'hello@example.invalid',website:'example.invalid',sigSow:false,sigAgreement:false,sigInvoice:false,sigQuotation:false},clientInfo:{address:'123 Sample Road, Business District, Hyderabad, Telangana 500001',email:'client@example.invalid'},bankSettings:{accountName:'Sample Account',accountNumber:'0000000000',ifsc:'TEST0000000',bank:'Sample Bank',upiId:'sample@example',qrCodeDataUrl:await QR.toDataURL('upi://pay?pa=sample%40example&pn=Sample&am=24999.00&cu=INR')},subtotal:24999,grandTotal:24999,items:[{serviceName:'Portal setup and integrations',quantity:1,finalPrice:24999,deliverables:['Requirements workshop','Responsive client workspace','Documentation and handover']}]};
 const content=['## Project Overview','A structured delivery plan with aligned text, clear responsibilities, and predictable milestones.','## Investment','The agreed value is ₹24,999.00.'].concat(Array.from({length:12},(_,i)=>['## Phase '+(i+1)+' - Delivery milestone','- Design and implement the agreed workflow, including validation, client review and handover. '.repeat(3),'| Deliverable | Responsibility | Acceptance criteria |','| --- | --- | --- |','| Responsive portal and approval interface | Netgain Studio | Works on desktop and mobile, with clear error states and accessible controls. |'].join('\n'))).join('\n');
 if(process.argv.includes('--collection')) {
  const {SYSTEM_TEMPLATES}=load(path.resolve('lib/document-templates/defaults.ts'))
  const assert=require('node:assert/strict')
  assert.equal(SYSTEM_TEMPLATES.length,22)
  for(const t of SYSTEM_TEMPLATES){
   const payload={...base,docType:t.category,templateId:t.id,docNumber:'NG-2026-014',validUntil:'22 Dec 2026',
    templateFields:{objectives:'Deliver the client workspace.',deliverables:'Workflow design and dashboard setup',services:'Implementation and handover',quotationRef:t.category==='Quotation'?'':'NG-Q-014',paymentTerms:'Pay in three instalments.',revisions:'Two rounds of revisions.',exclusions:'Hosting and third-party subscriptions.'},
    paymentScheduleObj:{points:[{label:'Advance',pct:30},{label:'Midway',pct:20},{label:'Handover',pct:50}]}}
   if(t.layout==='classic' && t.category==='Invoice')payload.items=Array.from({length:40},(_,i)=>({...base.items[0],serviceName:'Task '+(i+1)}))
   const buffer=await renderer.renderToBuffer(React.createElement(NbosDocument,{payload}))
   fs.writeFileSync(out+'/'+t.id+'.pdf',buffer)
   const {text,numpages}=await require('pdf-parse/lib/pdf-parse.js')(buffer)
   console.log(t.id,numpages,buffer.length)
   assert.match(text,/NG-2026-014/)
   assert.match(text,/Sample Client/)
   if(t.category==='SOW')assert.doesNotMatch(text,/24,999|UPI|Payment terms|Jurisdiction/)
   else assert.match(text,/24,999/)
   if(t.category==='Invoice' && t.layout==='classic')assert.match(text,/Task 40/)
  }
 } else if(process.argv.includes('--signed-themes')) {
  const {SYSTEM_TEMPLATES}=load(path.resolve('lib/document-templates/defaults.ts'))
  for(const {id:templateId} of SYSTEM_TEMPLATES.filter(t=>t.category==='Agreement').concat({id:'stored-document'})) {
   const signatureFont=templateId.endsWith('classic')?'Sacramento':templateId.endsWith('modern')?'AlexBrush':'DancingScript';
   const payload={...base,templateId,docType:'Agreement',docNumber:'SAMPLE-'+templateId,content:'## Scope\nImplement the agreed client workspace.\n## Investment\nThe agreed value is ₹24,999.00.\n## Acceptance\nReview and approve the delivered workflow before handover.',signatureDetails:{clientName:'Sample Signer',signatureType:'typed',signatureText:'Sample Signer',signatureFont,signedAt:'2026-12-08T10:00:00Z',verificationId:'SAMPLE-VERIFY-42'}};
   payload.date='15 Jan 2025';
   payload.templateFields={legacyIssued:templateId==='stored-document',services:'Implement the agreed client workspace.'};
   const buffer=await renderer.renderToBuffer(React.createElement(NbosDocument,{payload}));
   fs.writeFileSync(out+'/'+templateId+'-signed-check.pdf',buffer);
   const text=(await require('pdf-parse/lib/pdf-parse.js')(buffer)).text;
   const assert=require('assert/strict');
   assert.ok(text.includes('15 Jan 2025'),'Saved date must survive regeneration');
   assert.ok(text.includes('Sample Signer'),'Signature name must appear');
   assert.ok(text.includes('SAMPLE-VERIFY-42'),'Signature verification ID must appear');
   console.log(templateId+' signed PDF rendered');
  }
 } else {
  for(const docType of ['SOW','Agreement','Quotation','Invoice']){const payload={...base,docType,docNumber:'SAMPLE-'+docType,content:['SOW','Agreement'].includes(docType)?content:undefined};const buffer=await renderer.renderToBuffer(React.createElement(NbosDocument,{payload}));fs.writeFileSync(out+'/'+docType.toLowerCase()+'-layout-check.pdf',buffer);console.log(docType,buffer.length)}
 }
})().catch(e=>{console.error(e);process.exitCode=1});
