const fs=require('fs'),path=require('path'),vm=require('vm'),ts=require('typescript'),assert=require('assert/strict');
function load(file){const exports={};vm.runInNewContext(ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.React,esModuleInterop:true}}).outputText,{exports,require:n=>n.startsWith('./')||n.startsWith('../')?load(path.resolve(path.dirname(file),n+'.ts')):require(n),console,process,Buffer,URL,URLSearchParams,setTimeout,clearTimeout});return exports}
(async()=>{
 const {renderHtmlPdf}=load(path.resolve('lib/document-templates/pdf.ts'));
 const {interpolateTemplateHtml}=load(path.resolve('lib/document-templates/html.ts'));
 const {convertPdfPayloadToRenderData}=load(path.resolve('lib/document-templates/renderer.ts'));
 const data=await convertPdfPayloadToRenderData({docType:'Invoice',docNumber:'CUSTOM-INV-42',date:'08 Dec 2026',validUntil:'18 Dec 2026',clientName:'Sample Client',clientInfo:{address:'Sample Address',email:'sample@example.invalid'},grandTotal:24999,subtotal:24999,docsSettings:{gstRate:'0'},companySettings:{name:'Netgain Studio'},bankSettings:{upiId:'sample@example',accountName:'Sample'},items:[{serviceName:'Custom template validation',finalPrice:24999,quantity:1}],signatureDetails:{clientName:'Sample Signer',signatureType:'typed',signatureText:'Sample Signer',signedAt:'08 Dec 2026',verificationId:'SAMPLE-CERT'},templateFields:{totalAmount:'spoofed'}});
 assert.equal(data.docNumber,'CUSTOM-INV-42');assert.equal(data.issueDate,'08 Dec 2026');assert.equal(data.totalAmount,24999);assert.equal(data.client.address,'Sample Address');
 const html=interpolateTemplateHtml('<style>h1{color:#583c86}table{width:100%;border-collapse:collapse}td{padding:12px;border-bottom:1px solid #ddd}.total{text-align:right;font-size:20px}</style><h1>Custom invoice: {{docNumber}}</h1><p>{{companyName}} / {{clientName}}</p><p>{{date}} · {{dueDate}}</p><table>{{items}}</table><p class="total">₹{{totalAmount}}</p>{{qrCode}}',data);
 assert.ok(!html.includes('spoofed'));assert.ok(html.includes('SAMPLE-CERT'));assert.ok(html.includes('data:image/png'));
 fs.mkdirSync('output/pdf',{recursive:true});fs.writeFileSync('output/pdf/custom-signed-invoice.pdf',await renderHtmlPdf(html));
 fs.mkdirSync('tmp/pdfs',{recursive:true});
 require('child_process').execFileSync('pdftoppm',['-scale-to','1200','-png','output/pdf/custom-signed-invoice.pdf','tmp/pdfs/custom']);
 const raster=require('pngjs').PNG.sync.read(fs.readFileSync('tmp/pdfs/custom-1.png'));
 const decoded=require('jsqr')(new Uint8ClampedArray(raster.data),raster.width,raster.height);
 assert.ok(decoded,'QR must decode from the rendered PDF');
 const payment=new URL(decoded.data);
 assert.equal(payment.searchParams.get('pa'),'sample@example');
 assert.equal(payment.searchParams.get('am'),'24999.00');
 assert.equal(payment.searchParams.get('cu'),'INR');
 assert.equal(payment.searchParams.get('tn'),'Invoice CUSTOM-INV-42');
 await assert.rejects(()=>renderHtmlPdf('<img src="http://127.0.0.1:54321/private">'),/external asset requests/);
 console.log('Custom PDF checks passed: stored metadata, protected totals, signature, QR, network isolation and browser rendering.');
})().catch(e=>{console.error(e);process.exitCode=1});

