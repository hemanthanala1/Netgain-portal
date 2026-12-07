const fs=require('fs'),ts=require('typescript'),vm=require('vm'),assert=require('node:assert/strict');
let session={clientId:'client-a',email:'a@test.invalid'};
const calls=[];
const admin={from(table){const call={table,filters:[]};calls.push(call);const q={select(c){call.columns=c;return q},eq(k,v){call.filters.push([k,v]);return q},in(k,v){call.filters.push([k,v]);return q},is(k,v){call.filters.push([k,v]);return q},order(){return q},then(resolve){return Promise.resolve({data:table==='projects'?[{id:'project-a'}]:[],error:null}).then(resolve)}};return q}};
const routeExports={};
vm.runInNewContext(ts.transpileModule(fs.readFileSync('app/api/client/workspace/route.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText,{exports:routeExports,Set,Promise,require:name=>name==='next/server'?{NextResponse:{json:(body,options)=>({body,status:options?.status||200})}}:{authenticateClientRequest:async()=>({session,errorResponse:{status:401}}),supabaseAdmin:admin}});
(async()=>{
const result=await routeExports.GET({});assert.equal(result.status,200);
assert.deepEqual(calls[0].filters,[['client_id','client-a']]);
for(const call of calls.slice(1))assert.ok(call.filters.some(([key,value])=>key==='project_id'&&value.length===1&&value[0]==='project-a'));
for(const table of ['project_files','project_links','project_reports','project_announcements'])assert.ok(calls.find(c=>c.table===table).filters.some(([key,value])=>key==='visibility'&&value==='Published to Client'));
assert.ok(calls.find(c=>c.table==='project_tasks').filters.some(([key,value])=>key==='assigned_to'&&value===session.email));
assert.ok(!calls.some(c=>c.table==='project_activity_timeline'));
session=null;calls.length=0;assert.equal((await routeExports.GET({})).status,401);assert.equal(calls.length,0);
console.log('Workspace checks passed: authentication, server-derived ownership, publication filters, task assignment, internal timeline exclusion.');
})().catch(error=>{console.error(error);process.exitCode=1});
