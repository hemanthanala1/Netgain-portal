const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');
process.env.CLIENT_SESSION_SECRET = 'test-only-secret-not-for-deployment';
process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://test.supabase.co';
process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-only-service-key';
let active = true;
const admin = { auth: { getUser: async () => ({ data: { user: null }, error: null }) }, from: () => {
 const query = { select: () => query, eq: () => query, maybeSingle: async () => ({ data: { id:'account-a', client_id:'client-a', email:'a@example.test', auth_user_id:'auth-a', status:active?'active':'inactive' }, error:null }) }; return query;
}};
function load(file, dependencies = {}) {
 const module = { exports: {} };
 const code = ts.transpileModule(fs.readFileSync(file,'utf8'), { compilerOptions:{ module:ts.ModuleKind.CommonJS, target:ts.ScriptTarget.ES2020, esModuleInterop:true } }).outputText;
 vm.runInNewContext('(function(require,module,exports){'+code+'})', { process, Buffer, console })(name => dependencies[name] || require(name), module, module.exports);
 return module.exports;
}
const tokens = load('lib/ads/session-token.ts');
const guards = load('lib/ads/server-guard.ts', { './session-token':tokens, '@supabase/supabase-js':{createClient:()=>admin}, 'next/server':{NextResponse:{json:(body,options)=>({body,status:options?.status||200})}} });
const request = (cookies={}, header='') => ({ cookies:{get:name=>cookies[name]?{value:cookies[name]}:undefined,getAll:()=>Object.entries(cookies).map(([name,value])=>({name,value}))},headers:{get:()=>header},nextUrl:{searchParams:new URLSearchParams()} });
(async()=>{
 const token = tokens.signClientSession({authUserId:'auth-a',clientAccountId:'account-a',clientId:'client-a',email:'a@example.test'});
 assert.equal(tokens.verifyClientSession(token).clientId,'client-a');
 assert.equal(tokens.verifyClientSession(token+'x'),null);
 assert.equal(tokens.verifyClientSession(tokens.signClientSession({authUserId:'auth-a',clientAccountId:'account-a',clientId:'client-a',email:'a@example.test'},-1)),null);
 assert.equal((await guards.authenticateStaffRequest(request({'nbos-session':'active'}))).user,null);
 assert.equal((await guards.authenticateStaffRequest(request({'nbos-session':'demo'}))).user,null);
 assert.equal((await guards.authenticateClientRequest(request({},'Bearer client:account-a'))).session,null);
 assert.ok((await guards.authenticateClientRequest(request({'nbos_client_token':token}))).session);
 active=false;
 assert.equal((await guards.authenticateClientRequest(request({'nbos_client_token':token}))).session,null);
 active=true;
 const foreign=tokens.signClientSession({authUserId:'auth-a',clientAccountId:'account-a',clientId:'client-b',email:'a@example.test'});
 assert.equal((await guards.authenticateClientRequest(request({'nbos_client_token':foreign}))).session,null);
 delete process.env.CLIENT_SESSION_SECRET;
 assert.throws(()=>tokens.signClientSession({authUserId:'auth-a',clientAccountId:'account-a',clientId:'client-a',email:'a@example.test'}));
 console.log('Portal security checks passed: tampering, expiry, fabricated staff/client credentials, deactivation, tenant mismatch, missing secret.');
})().catch(error=>{console.error(error);process.exitCode=1});
