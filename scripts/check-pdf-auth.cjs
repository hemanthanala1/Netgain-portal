const fs=require('fs'),vm=require('vm'),ts=require('typescript'),assert=require('assert/strict');
(async()=>{
 for(const file of ['app/api/generate-pdf/route.ts','app/api/document-templates/render-document/route.ts']) {
  for(const status of [401,403,503]) {
   const exports={};let checked=false;
   vm.runInNewContext(ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,esModuleInterop:true}}).outputText,{
    exports,process:{env:{},cwd:()=>process.cwd()},console,
    require:name=>name==='@/lib/ads/server-guard'?{authenticateStaffRequest:async(_req,permission)=>{assert.equal(permission,'documents:read');checked=true;return {user:null,errorResponse:{status}}}}:name==='path'?require('path'):name==='fs'?require('fs'):{},
   });
   const response=await exports.POST({json:()=>{throw Error('Unauthorized body must not be processed')}});
   assert.ok(checked);assert.equal(response.status,status);
  }
 }
 console.log('PDF authorization checks passed: missing/denied/unavailable authentication stops both render endpoints before body processing.');
})().catch(error=>{console.error(error);process.exitCode=1});
