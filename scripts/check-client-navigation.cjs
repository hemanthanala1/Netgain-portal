const fs = require('fs'), ts = require('typescript'), vm = require('vm'), assert = require('assert/strict');
const source = ts.createSourceFile('page.tsx', fs.readFileSync('app/client/dashboard/page.tsx', 'utf8'), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
let navigation;
let documentEffect;
function visit(node) {
  if (ts.isFunctionDeclaration(node) && node.name?.text === 'setActiveTab') navigation = node.getText(source);
  if (ts.isCallExpression(node) && node.expression.getText(source) === 'useEffect' && node.getText(source).includes('openedDocument.current')) documentEffect = node.arguments[0].body.getText(source);
  ts.forEachChild(node, visit);
}
visit(source);
const window = {location: {href:'https://portal.invalid/client/dashboard?tab=dashboard'}, history:{pushState(_state,_title,url){window.location.href = String(url); pushes++;}}};
let pushes=0, selected=null;
const doc={id:'doc & 1',type:'SOW'}, docs=[doc];
const context={URL,window,setActiveTabState:()=>{},docs,session:{clientId:'client'},openedDocument:{current:''},setSelectedDoc:d=>{selected=d},setDocumentLoading:()=>{},setDocumentError:()=>{},setDocumentRetryKey:()=>{},searchParams:null};
vm.createContext(context);
vm.runInContext(ts.transpileModule(navigation,{compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText,context);
context.setActiveTab('documents',{doc:doc.id,type:doc.type});
context.searchParams=new URL(window.location.href).searchParams;
const run=()=>vm.runInContext('(function()' + documentEffect + ')()',context);
run(); assert.equal(selected,doc); assert.equal(context.openedDocument.current,JSON.stringify(["client",doc.type,doc.id]));
run(); assert.equal(context.openedDocument.current,JSON.stringify(["client",doc.type,doc.id]));
context.setActiveTab('documents',{doc:doc.id,type:doc.type}); assert.equal(pushes,1);
context.setActiveTab('projects',{project:'project / 2'}); assert.equal(new URL(window.location.href).searchParams.get('project'),'project / 2'); assert.equal(new URL(window.location.href).searchParams.has('doc'),false);
context.searchParams=new URLSearchParams('tab=documents&doc=foreign&type=SOW'); run(); assert.equal(selected,null);
context.searchParams=new URLSearchParams({tab:'documents',doc:doc.id,type:'Invoice'}); run(); assert.equal(selected,null);
context.searchParams=new URLSearchParams({tab:'documents',doc:doc.id,type:'SOW'}); run(); assert.equal(selected,doc); assert.equal(context.openedDocument.current,JSON.stringify(["client",doc.type,doc.id]));
context.searchParams=new URLSearchParams('tab=dashboard'); run(); assert.equal(selected,null);
console.log('Navigation checks passed: encoded IDs, duplicate history prevention, document restore, close/back state, unavailable and mismatched types.');

