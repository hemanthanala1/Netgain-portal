const fs=require('fs'),ts=require('typescript'),vm=require('vm'),assert=require('node:assert/strict');
let session={clientId:'a',name:'Client A',email:'a@test.invalid'}, own=true, changed=true, calls=[], rpcError=null;
let record={id:'req-a',project_id:'project-a',allow_text:true,allow_link:true,allow_file:true,allow_multiple:false};
const admin={from(table){const call={table,filters:[]};calls.push(call);const q={select(){return q},eq(k,v){call.filters.push([k,v]);return q},update(v){call.update=v;return q},limit(){return q},maybeSingle(){return Promise.resolve({data:table==='projects'?(own?{id:'project-a'}:null):record,error:null})},then(resolve){return Promise.resolve({data:table==='project_files'?[]:(changed?[{id:'req-a'}]:[]),error:null}).then(resolve)}};return q},rpc:async(name,args)=>{calls.push({rpc:name,args});return {error:rpcError}}};
const routes={};vm.runInNewContext(ts.transpileModule(fs.readFileSync('app/api/client/workspace/actions/route.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText,{exports:routes,URL,require:n=>n==='next/server'?{NextResponse:{json:(body,opts)=>({body,status:opts?.status||200})}}:{authenticateClientRequest:async()=>({session,errorResponse:{status:401}}),supabaseAdmin:admin}});
const send=body=>routes.POST({json:async()=>body});
(async()=>{
 own=false;assert.equal((await send({action:'approve',id:'foreign'})).status,404);assert.ok(!calls.some(c=>c.update||c.rpc));assert.ok(calls.find(c=>c.table==='projects').filters.some(([k,v])=>k==='client_id'&&v==='a'));
 own=true;calls=[];assert.equal((await send({action:'approve',id:'req-a',approved_by:'spoof'})).status,200);let update=calls.find(c=>c.update);assert.equal(update.update.approved_by,'Client A');assert.ok(update.filters.some(([k,v])=>k==='status'&&v==='Pending'));
 changed=false;assert.equal((await send({action:'reject',id:'req-a'})).status,409);
 calls=[];assert.equal((await send({action:'submit',id:'req-a',text:'Answer',submitted_by:'spoof',clientId:'other'})).status,200);let rpc=calls.find(c=>c.rpc);assert.equal(rpc.args.p_client_id,'a');assert.equal(rpc.args.p_submitted_by,'Client A');
 for(const fields of [{links:['javascript:alert(1)']},{files:['/api/project-files/download?path=secret']},{files:['https://example.com']},{text:''},{links:['https://a.test','https://b.test']}]){calls=[];assert.ok((await send({action:'submit',id:'req-a',...fields})).status>=400);assert.ok(!calls.some(c=>c.rpc));}
 record.allow_text=false;assert.equal((await send({action:'submit',id:'req-a',text:'not allowed'})).status,400);record.allow_text=true;rpcError={code:'P0001'};assert.equal((await send({action:'submit',id:'req-a',text:'repeat'})).status,409);
 session=null;calls=[];assert.equal((await send({action:'submit',id:'req-a',text:'x'})).status,401);assert.equal(calls.length,0);
 console.log('Workspace action checks passed: ownership, trusted identity, pending-only decisions, response controls, links/files, transaction conflict and authentication.');
})().catch(e=>{console.error(e);process.exitCode=1});
