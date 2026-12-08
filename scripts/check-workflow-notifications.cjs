const fs=require('fs'),ts=require('typescript'),vm=require('vm'),assert=require('node:assert/strict'),crypto=require('crypto');
let owner={user_type:'client',user_id:'verified-user',client_id:'client-a'},calls=[],jobs=[],sendError=null;
const sub={id:'sub-a',...owner,subscription:{endpoint:'https://fcm.googleapis.com/fcm/send/test',keys:{p256dh:'a'.repeat(87),auth:'b'.repeat(22)}}};
const admin={from(table){const call={table,filters:[]};calls.push(call);const q={select(){return q},eq(k,v){call.filters.push([k,v]);return q},contains(k,v){call.filters.push([k,v]);return q},upsert(v){call.write=v;return q},update(v){call.write=v;return q},delete(){call.deleted=true;return q},limit(){return q},maybeSingle(){return q},then(resolve){return Promise.resolve({data:table==='portal_push_subscriptions'?sub:table==='client_accounts'?[{id:'active'}]:[],error:null}).then(resolve)}};return q},rpc:async()=>({data:jobs,error:null})};
const json=(body,o)=>({body,status:o?.status||200});
function load(path,deps={},env={}){const exports={};vm.runInNewContext(ts.transpileModule(fs.readFileSync(path,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020,esModuleInterop:true}}).outputText,{exports,URL,Buffer,Date,console,process:{env},require:n=>deps[n]||({'crypto':crypto,'next/server':{NextResponse:{json}},'@/lib/ads/server-guard':{supabaseAdmin:admin},'@/lib/workflow-push':{pushOwner:async()=>owner,validPushEndpoint:endpoint}}[n]||{})});return exports;}
let endpoint=()=>true;endpoint=load('lib/workflow-push.ts').validPushEndpoint;
assert.ok(endpoint(sub.subscription.endpoint));for(const url of ['http://fcm.googleapis.com/x','https://localhost/x','https://fcm.googleapis.com.evil.test/x','https://user@fcm.googleapis.com/x','https://fcm.googleapis.com:4433/x'])assert.equal(endpoint(url),false);
(async()=>{
const register=load('app/api/push/register/route.ts');const unregister=load('app/api/push/unregister/route.ts');
assert.equal((await register.POST({json:async()=>({subscription:sub.subscription,userId:'victim',userType:'admin'})})).status,200);assert.equal(calls[0].write.user_id,'verified-user');assert.equal(calls[0].write.user_type,'client');
calls=[];await unregister.DELETE({json:async()=>({endpoint:sub.subscription.endpoint,userId:'victim'})});assert.ok(calls[0].filters.some(([k,v])=>k==='user_id'&&v==='verified-user'));
owner=null;calls=[];assert.equal((await register.POST({})).status,401);assert.equal((await unregister.DELETE({})).status,401);assert.equal(calls.length,0);owner=sub;
const worker=load('app/api/push/dispatch/route.ts',{'web-push':{setVapidDetails(){},async sendNotification(){if(sendError)throw sendError}},'@/lib/meeting-webhook-auth':{validCronAuthorization:h=>h==='Bearer secret'}},{NEXT_PUBLIC_VAPID_PUBLIC_KEY:'test',VAPID_PRIVATE_KEY:'test',CRON_SECRET:'secret'});
assert.equal((await worker.POST({headers:{get:()=>null}})).status,401);
jobs=[{id:'job',subscription_id:'sub-a',lease_id:'lease',attempts:1,payload:{}}];calls=[];
let result=await worker.POST({headers:{get:()=>'Bearer secret'}});assert.equal(result.body.sent,1);const ack=calls.find(c=>c.table==='portal_push_queue');assert.ok(ack.write.sent_at);assert.ok(ack.filters.some(([k,v])=>k==='lease_id'&&v==='lease'));
sendError={statusCode:503};calls=[];result=await worker.POST({headers:{get:()=>'Bearer secret'}});assert.equal(result.body.failed,1);assert.ok(calls.find(c=>c.table==='portal_push_queue').write.available_at);assert.ok(!calls.some(c=>c.write?.sent_at));
sendError={statusCode:410};calls=[];await worker.POST({headers:{get:()=>'Bearer secret'}});assert.ok(calls.some(c=>c.table==='portal_push_subscriptions'&&c.deleted));
console.log('Workflow push checks passed: trusted ownership, endpoint restrictions, cron authorization, delivery acknowledgement, retry and expired subscription cleanup.');
})().catch(e=>{console.error(e);process.exitCode=1});
