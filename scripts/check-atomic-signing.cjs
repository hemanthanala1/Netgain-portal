const fs=require('fs'),ts=require('typescript'),vm=require('vm'),assert=require('node:assert/strict'),crypto=require('crypto');
let session={clientId:'a',authUserId:'auth-a',email:'a@test.invalid'},doc={id:'doc',client_id:'a',published:true,version:1},calls=[],rpcError=null;
const admin={from(table){calls.push({table});return {select(){return this},eq(){return this},maybeSingle:async()=>({data:doc,error:null})}},rpc:async(name,args)=>{calls.push({name,args});return {data:{verificationId:'CERT-EXISTING',signedAt:'2026-12-08',replayed:true},error:rpcError}}};
const route={};vm.runInNewContext(ts.transpileModule(fs.readFileSync('app/api/sign-document/route.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,esModuleInterop:true}}).outputText,{exports:route,crypto,console,fetch:()=>{},process:{env:{NEXT_PUBLIC_SUPABASE_URL:'https://example.invalid',SUPABASE_SERVICE_ROLE_KEY:'test'}},require:n=>n==='crypto'?crypto:n==='next/server'?{NextResponse:{json:(body,o)=>({body,status:o?.status||200})}}:n==='@supabase/supabase-js'?{createClient:()=>admin}:n.includes('server-guard')?{authenticateClientRequest:async()=>({session})}:{isClientVisibleDocument:d=>d.published,resolveDocumentToken:async()=>null}});
const body={id:'doc',type:'Quotation',clientName:'Alice',email:'a@test.invalid',signatureType:'typed',signatureText:'Alice',agreementAccepted:true};const send=b=>route.POST({json:async()=>b,headers:{get:()=>''}});
(async()=>{
let r=await send(body);assert.equal(r.status,200);assert.equal(r.body.verificationId,'CERT-EXISTING');const key=calls.find(c=>c.name).args.p_request_key;calls=[];await send(body);assert.equal(calls.find(c=>c.name).args.p_request_key,key);
rpcError={code:'P0001',message:'Document changed'};assert.equal((await send(body)).status,409);rpcError={code:'XX000',message:'private DB detail'};r=await send(body);assert.equal(r.status,503);assert.ok(!JSON.stringify(r).includes('private DB detail'));
rpcError=null;doc.client_id='foreign';calls=[];assert.equal((await send(body)).status,403);assert.ok(!calls.some(c=>c.name));doc.client_id='a';
assert.equal((await send({...body,signatureText:''})).status,400);assert.equal((await send({...body,signatureType:'drawn',signatureImage:'<svg/>'})).status,400);
session=null;calls=[];assert.equal((await send(body)).status,401);assert.equal(calls.length,0);
console.log('Atomic signing route checks passed: single transaction call, stable retry key, authoritative certificate response, ownership, input validation and conflict/error handling.');
})().catch(e=>{console.error(e);process.exitCode=1});
