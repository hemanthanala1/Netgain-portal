const fs=require('node:fs'),vm=require('node:vm'),ts=require('typescript'),assert=require('node:assert/strict');
const exportsObject={};
const next=()=>({kind:'next',cookies:{set(...args){this.setArgs=args},delete(...args){this.deleteArgs=args}}});
vm.runInNewContext(ts.transpileModule(fs.readFileSync('proxy.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText,{exports:exportsObject,URL,process:{env:{NEXT_PUBLIC_SUPABASE_URL:'https://example.supabase.co'}},require:()=>({NextResponse:{next,redirect:url=>({...next(),kind:'redirect',url:String(url)})}})});
function request(path,cookies={}){return {url:'https://erp.netgainstudio.com'+path,nextUrl:new URL('https://erp.netgainstudio.com'+path),cookies:{get:key=>cookies[key]?{value:cookies[key]}:undefined,getAll:()=>Object.entries(cookies).map(([name,value])=>({name,value}))}}}
assert.equal(exportsObject.proxy(request('/client/dashboard')).kind,'next');
let r=exportsObject.proxy(request('/login',{nbos_client_token:'client'}));assert.equal(r.kind,'next');assert.equal(r.cookies.setArgs[0],'nbos_client_token');assert.equal(r.cookies.setArgs[2].maxAge,0);
r=exportsObject.proxy(request('/dashboard',{nbos_client_token:'client'}));assert.ok(r.url.endsWith('/client/dashboard'));
r=exportsObject.proxy(request('/dashboard'));assert.ok(r.url.endsWith('/login'));
assert.equal(exportsObject.proxy(request('/dashboard',{'sb-access-token':'staff'})).kind,'next');
assert.equal(exportsObject.config.matcher[0],'/((?!_next/static|_next/image|favicon.ico|logo.png|api).*)');
for (const path of ['/sw.js','/manifest.json','/icon-192.png','/icon-72.png']) {
  for (const cookies of [{},{nbos_client_token:'client'}]) {
    const result = exportsObject.proxy(request(path,cookies));
    assert.equal(result.kind,'next',path);
    assert.equal(result.cookies.setArgs,undefined);
  }
}
console.log('Proxy migration checks passed: public routes, staff login switching, client redirect, missing staff cookie, matcher preservation. Server API authorization remains separate.');
