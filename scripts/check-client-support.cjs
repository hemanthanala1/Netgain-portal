const fs=require('fs'),ts=require('typescript'),vm=require('vm'),assert=require('node:assert/strict');
let session={clientId:'a',clientAccountId:'account-a',email:'a@test.invalid',name:'Client A'}, calls=[], ticket={id:'ticket-a',project_id:null,status:'open'}, project=true;
const admin={from(table){const c={table,filters:[]};calls.push(c);const q={select(){return q},eq(k,v){c.filters.push([k,v]);return q},neq(){return q},in(k,v){c.filters.push([k,v]);return q},limit(){return q},insert(v){c.insert=v;return q},update(v){c.update=v;return q},maybeSingle(){return Promise.resolve({data:table==='projects'?(project?{id:'p'}:null):ticket,error:null})},then(r){return Promise.resolve({data:[],error:null}).then(r)}};return q}};
const route={};vm.runInNewContext(ts.transpileModule(fs.readFileSync('app/api/client/support/route.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText,{exports:route,console,require:n=>n==='next/server'?{NextResponse:{json:(body,o)=>({body,status:o?.status||200})}}:n.includes('notification')?{clientNotificationKeys:async()=>['a']}:{authenticateClientRequest:async()=>({session,errorResponse:{status:401}}),supabaseAdmin:admin}});
const send=body=>route.POST({json:async()=>body});
(async()=>{
let r=await send({action:'create',title:'Help',message:'Details',priority:'medium',requestType:'general',client_id:'victim'});assert.equal(r.status,200);assert.equal(calls.find(c=>c.insert).insert.client_id,'a');
calls=[];ticket=null;r=await send({action:'reply',ticketId:'other',message:'attack'});assert.equal(r.status,404);assert.ok(!calls.some(c=>c.insert||c.update));assert.ok(calls[0].filters.some(([k,v])=>k==='client_id'&&v[0]==='a'));
calls=[];project=false;r=await send({action:'create',projectId:'foreign',title:'Help',message:'x',priority:'medium',requestType:'general'});assert.equal(r.status,403);assert.ok(!calls.some(c=>c.insert));
ticket={id:'ticket-a',project_id:null,status:'closed'};r=await send({action:'reply',ticketId:'ticket-a',message:'x'});assert.equal(r.status,409);
calls=[];ticket.status='open';r=await send({action:'reply',ticketId:'ticket-a',message:'hello',sender_role:'team',sender_id:'victim'});assert.equal(r.status,200);const msg=calls.find(c=>c.table==='support_messages').insert;assert.equal(msg.sender_role,'client');assert.equal(msg.sender_id,'account-a');
r=await send({action:'reply',ticketId:'ticket-a',message:'x',attachments:[{name:'secret',url:'https://example.com'}]});assert.equal(r.status,400);
session=null;calls=[];assert.equal((await send({action:'close',ticketId:'ticket-a'})).status,401);assert.equal(calls.length,0);
console.log('Support checks passed: trusted identity, foreign ticket/project rejection, closed requests, attachment validation, authentication.');
})().catch(e=>{console.error(e);process.exitCode=1});
