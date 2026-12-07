const fs = require('fs'), ts = require('typescript'), vm = require('vm'), assert = require('node:assert/strict'), crypto = require('crypto');
function load(file, dependencies, env = {}) {
 const exports = {};
 vm.runInNewContext(ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, esModuleInterop: true } }).outputText,
  { exports, Buffer, console, process: { env }, require: name => dependencies[name] || (name === 'crypto' ? crypto : {}) });
 return exports;
}
const auth = load('lib/meeting-webhook-auth.ts', {});
const payload = '{"triggerEvent":"BOOKING_CREATED"}', secret = 'test-secret';
const signature = crypto.createHmac('sha256', secret).update(payload).digest('hex');
assert.equal(auth.validCalSignature(payload, signature, secret), true);
assert.equal(auth.validCalSignature(payload, 'sha256=' + signature, secret), true);
for (const [body, sig, key] of [[payload+' ',signature,secret],[payload,null,secret],[payload,'x'.repeat(64),secret],[payload,signature,undefined],[payload,signature,'wrong']]) assert.equal(auth.validCalSignature(body,sig,key),false);
assert.equal(auth.validCronAuthorization('Bearer test', 'test'),true);
for(const [header,key] of [[null,'test'],['Bearer test',undefined],['Bearer wrong','test'],['test','test']]) assert.equal(auth.validCronAuthorization(header,key),false);
let permissions = [], dbTouched = false;
const dependencies = {
 'next/server': { NextResponse: { json: (body,options) => ({body,status:options?.status||200}) } },
 '@supabase/supabase-js': { createClient: () => new Proxy({}, {get(){dbTouched=true;throw Error('Database reached before authorization')}}) },
 '@/lib/ads/server-guard': { authenticateStaffRequest: async (_,permission) => {permissions.push(permission);return {user:null,errorResponse:{status:403}}} },
 '@/lib/meeting-webhook-auth': auth,
 'web-push': {}
};
(async()=>{
 for(const [path,permission] of [['meetings/create','meetings:create'],['meetings/cancel','meetings:update'],['meetings/send','communications:create'],['meetings/draft','communications:create'],['google/sync','meetings:update'],['push/send','communications:create']]) {
  const route=load(`app/api/${path}/route.ts`,dependencies,{NEXT_PUBLIC_SUPABASE_URL:'https://test.invalid',SUPABASE_SERVICE_ROLE_KEY:'test'});
  assert.equal((await route.POST({})).status,403);assert.equal(permissions.pop(),permission);assert.equal(dbTouched,false);
 }
 const cron=load('app/api/meetings/cron/route.ts',dependencies,{});
 assert.equal((await cron.POST({headers:{get:()=>null}})).status,401);
 const cal=load('app/api/webhooks/cal/route.ts',dependencies,{});
 assert.equal((await cal.POST({text:async()=>payload,headers:{get:()=>signature}})).status,401);
 assert.equal(dbTouched,false);
 console.log('Meeting/support entry checks passed: permission gates, no database access on rejection, webhook tamper detection, cron authentication.');
})().catch(e=>{console.error(e);process.exitCode=1});
