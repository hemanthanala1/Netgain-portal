const fs=require('fs'),ts=require('typescript'),vm=require('vm'),assert=require('node:assert/strict');
let user={email:'staff@test.invalid',permissions:['support:update','projects:update']},calls=[],error=null;
const route={};vm.runInNewContext(ts.transpileModule(fs.readFileSync('app/api/support/convert/route.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText,{exports:route,require:n=>n==='next/server'?{NextResponse:{json:(body,o)=>({body,status:o?.status||200})}}:{authenticateStaffRequest:async(req,p)=>{assert.equal(p,'support:update');return {user,errorResponse:{status:401}}},supabaseAdmin:{rpc:async(name,args)=>{calls.push({name,args});return {data:{replayed:true},error}}}}});
const body={ticketId:'00000000-0000-4000-8000-000000000001',projectId:'project',kind:'task',title:'Deliver',category:'Functional',actor:'spoofed'};
const send=b=>route.POST({json:async()=>b});
(async()=>{
assert.equal((await send(body)).status,200);assert.equal(calls[0].name,'portal_convert_support');assert.equal(calls[0].args.p_actor,user.email);
assert.equal((await send({...body,kind:'requirement'})).status,200);
for(const invalid of [{kind:'unknown'},{title:''},{projectId:''},{ticketId:12}]) assert.equal((await send({...body,...invalid})).status,400);
error={code:'P0001',message:'Client mismatch'};assert.equal((await send(body)).status,409);
error={code:'XX000',message:'private detail'};const response=await send(body);assert.equal(response.status,503);assert.ok(!JSON.stringify(response).includes('private detail'));
calls=[];user.permissions=['support:update'];assert.equal((await send(body)).status,403);assert.equal(calls.length,0);
user=null;assert.equal((await send(body)).status,401);
console.log('Support conversion checks passed: dual permissions, trusted actor, validation, single RPC, conflict and error handling.');
})().catch(e=>{console.error(e);process.exitCode=1});
