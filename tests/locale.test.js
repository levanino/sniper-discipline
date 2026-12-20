const test=require('node:test'), assert=require('node:assert/strict');
const fs=require('node:fs'), vm=require('node:vm'), path=require('node:path');
const html=fs.readFileSync(path.join(__dirname,'../dist/focus.html'),'utf8');
const text=nodeValue=>({nodeType:3,nodeValue});
const heading=text('ჩეკლისტი'), note=text('ლონდონი');
const element=(...childNodes)=>({nodeType:1,childNodes,matches:()=>false,getAttributeNode:()=>null});
const body=element(heading,{...element(note),matches:()=>true});
const store=new Map(),view={addEventListener(){}};
let click;
const languages={querySelectorAll:()=>[],addEventListener:(_,fn)=>click=fn};
const ctx={document:{body,documentElement:{},getElementById:id=>id==='languages'?languages:view,querySelectorAll:()=>[]},location:{hash:'',protocol:'file:'},navigator:{},localStorage:{getItem:k=>store.get(k),setItem:(k,v)=>store.set(k,v),removeItem:k=>store.delete(k)},scrollTo(){},addEventListener(){}};
ctx.window=ctx;
for(const m of html.matchAll(/<script>([\s\S]*?)<\/script>/g))vm.runInNewContext(m[1],ctx);
const select=lang=>click({target:{closest:()=>({lang})}});
const C=ctx.SDCore,L=ctx.FocusLocale;
test('Switch language in place without editing the draft or personal notes',()=>{
 const d=C.loadData(ctx.localStorage);
 d.draft.setup.session='ლონდონი';d.draft.answers.news=true;
 C.saveData(ctx.localStorage,d);ctx.SDApp.reload();
 select('ru');
 assert.equal(store.get('focus.language'),'ru');
 assert.equal(heading.nodeValue,'Чек-лист');assert.equal(note.nodeValue,'ლონდონი');
 assert.match(view.innerHTML,/value="ლონდონი" selected/);
 select('ka');assert.equal(heading.nodeValue,'ჩეკლისტი');
 assert.deepEqual(C.loadData(ctx.localStorage),d);
});
test('Russian checklist, journal, progress and validation',()=>{
 select('ru');
 for (const route of ['checklist','journal','progress']){
  ctx.location.hash='#'+route;ctx.SDApp.reload();
  for(const s of view.innerHTML.split(/<[^>]*>/))assert.doesNotMatch(L.translate(s),/[ა-ჰ]/);
 }
 for(const def of Object.values(C.CHECKLISTS)){
  for(const item of def.items) for(const line of [item.title,item.text,item.hint,...(item.options||[]).map(o=>o.text)])if(line)assert.doesNotMatch(L.translate(line),/[ა-ჰ]/);
 }
 assert.equal(L.translate('ლონდონი + ნიუ-იორკი'),'Лондон + Нью-Йорк');
 assert.equal(L.translate('Trend Bar-ის ფერი არ ემთხვევა BUY-ს.'),'Цвет Trend Bar не соответствует направлению BUY.');
 assert.equal(L.translate('შეიყვანე დადებითი თანხა'),'Введи положительную сумму');
});
test('English selection persists across startup and preserves the current draft',()=>{
 const before=JSON.stringify(C.loadData(ctx.localStorage));
 select('en');
 assert.equal(heading.nodeValue,'Checklist');
 assert.equal(store.get('focus.language'),'en');
 assert.equal(L.dateLocale,'en-GB');
 assert.equal(note.nodeValue,'ლონდონი');
 for(const [code,title] of [['ka','ჩეკლისტი'],['ru','Чек-лист'],['en','Checklist']]){
  select(code);assert.equal(heading.nodeValue,title);
 }
 const copy=new Map(store);
 select('ka');
 L.init({getItem:k=>copy.get(k)});
 assert.equal(ctx.document.documentElement.lang,'en');
 assert.equal(heading.nodeValue,'Checklist');
 assert.equal(JSON.stringify(C.loadData(ctx.localStorage)),before);
});
test('English screens, advanced confirmations and warnings',()=>{
 select('en');
 for(const route of ['checklist','journal','progress']){
  ctx.location.hash='#'+route;ctx.SDApp.reload();
  for(const s of view.innerHTML.split(/<[^>]*>/))assert.doesNotMatch(L.translate(s),/[ა-ჰА-яЁё]/);
 }
 for(const def of Object.values(C.CHECKLISTS)) for(const item of def.items){
  for(const line of [item.title,item.text,item.hint,...(item.options||[]).flatMap(o=>[o.label,o.text])])
   if(line) assert.doesNotMatch(L.translate(line),/[ა-ჰА-яЁё]/);
 }
 assert.equal(L.translate('ჩეკლისტის დასრულება'),'Complete checklist');
 assert.equal(L.translate('ლონდონი + ნიუ-იორკი'),'London + New York');
 assert.equal(L.translate('Trend Bar-ის ფერი არ ემთხვევა BUY-ს.'),'Trend Bar color does not match BUY.');
 assert.equal(L.translate('შეიყვანე დადებითი თანხა'),'Enter a positive amount');
});
