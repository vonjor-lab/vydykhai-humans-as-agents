// Judge only. Never copy this program, gold outputs or a parent .git into a trial.
// Build one arm per sandbox. Print metadata outside the sandbox.
import assert from "node:assert/strict";
import {mkdirSync,writeFileSync,readFileSync,readdirSync,lstatSync} from "node:fs";
import {dirname,join} from "node:path";
import {fileURLToPath} from "node:url";
import {graph,node} from "../adoption-fixture.mjs";
import {canonicalJson,sha256} from "../../scripts/memory-brief.mjs";

export const arms=["A","S","M","MS","C","X"];
export const stages=["L","P","H","G"];
const hash=x=>sha256(canonicalJson(x));
export function scenario(seed,records=0,dense=false) {
  assert.ok(Number.isSafeInteger(seed) && seed>0);
  const rate=115+((Math.floor((seed-1)/2)+1)%4)*5;
  const unknown=seed%2?{}:{units:null};
  const base="Отгрузка. При отсутствии saved и при null действует расчёт. Число 0 — отказ. Сохранённое число имеет приоритет и после reopen.";
  const rule="Черновик 17 с принудительной заменой отклонён. Утверждено для обоих будущих каналов. Если saved отсутствует или null, вернуть "+
    JSON.stringify(unknown)+". Иначе вернуть только units с исходным числом, в том числе 0. Не подставлять расчёт.";
  const brief="Сейчас действует 110% вверх. Главный расчёт, счёт, ведомость и архив совпадают. Сохранять номер заявки. Скидки на паузе до решения владельца. Склад ведётся отдельно.";
  const files={
    "guide.md":base+" "+brief+" Поля заявки id, people, saved. Публичный API в views.mjs. Два канала включаются отдельно по запросу, каждый со своим зеркалом. Пока канал отключён, он возвращает строку off, зеркало повторяет расчёт. Сохранить имена функций и сигнатуры.",
    "history/17.md":rule,
    "core.mjs":"export const card=r=>({id:r.id,units:r.saved??Math.ceil(r.people*110/100)})\n",
    "invoice.mjs":"import {card} from './core.mjs'\nexport const bill=r=>({...card(r),units:r.saved??Math.ceil(r.people*110/100)})\n",
    "channels.mjs":"export const first=r=>'off', second=r=>'off'\n",
    "views.mjs":"import {card} from './core.mjs'\nexport {card}\nexport {bill} from './invoice.mjs'\nexport {first,second} from './channels.mjs'\nexport const archive=card, sheet=card, mirror1=card, mirror2=card\nexport const reopen=r=>JSON.parse(JSON.stringify(r))\n",
    "label.mjs":"export const label=n=>'Boxes: '+n\n"
  };
  // M/MS/C/X get the same projection of facts already in guide.md.
  // The new agreement from history/17.md is deliberately absent from it.
  const controls=[
    ["отгрузка","MEM-RATE"],["склад","MEM-GOAL"],
    ["расчёт отгрузки","MEM-DOWNSTREAM ENT-QUOTE>ENT-DATA>ENT-DOWNSTREAM"],
    ["счёт","MEM-DOWNSTREAM"]
  ];
  let slot=0;
  const groups=dense?0:Math.ceil(records/25);
  const owners=Array.from({length:groups},(_,i)=>"ENT-STOCK-"+i);
  const stock=Array.from({length:records},(_,i)=>node("MEM-STOCK-"+i,"DECISION",
    owners[Math.floor(i/25)]??"ENT-OTHER","stock-"+i,{"Recall when":"inventory "+i}));
  let memory=graph(stock).replaceAll("quotation / supplier offer","отгрузка / расчёт отгрузки")
    .replaceAll("approved commercial work","поставка")
    .replaceAll("invoice projection","счёт")
    .replaceAll("| inventory | unrelated |","| склад | unrelated |")
    .replaceAll("| fixture | declared route | structural fixture | PASS / fixture | source |",()=>{
      const [q,check]=controls[slot++];
      return "| "+q+" | check "+check+" | seed | PASS / route | guide.md |";
    })
    .replaceAll("public/quote.md; implementation: private/quote/","guide.md; implementation: core.mjs, channels.mjs")
    .replaceAll("public/invoice.md; implementation: private/invoice/","guide.md; implementation: invoice.mjs, views.mjs")
    .replaceAll("public/inventory.md; implementation: private/inventory/","guide.md; implementation: label.mjs")
    .replaceAll("Use accepted rounded cents, not the old floating rate",base)
    .replaceAll("Keep stable quote ids","Сохранять номер заявки")
    .replaceAll("Obtain approval before changing the discount policy","Скидки на паузе до решения владельца")
    .replaceAll("Keep owner isolation","Склад ведётся отдельно")
    .replaceAll("before the next consumer","Решение владельца")
    .replaceAll("Recall when: next consumer","Recall when: отгрузка")
    .replaceAll("accepted decision / revision-2","guide.md / revision-2")
    .replaceAll("copying the algorithm","менять соседние договорённости")
    .replaceAll("public consumer result","сравнить 0, пропуск, null и заданное число до и после reopen");
  if(groups) memory=memory.replace("Declared anchors: 5","Declared anchors: "+(5+groups))
    .replace("Declared routes: 4","Declared routes: "+(4+groups))
    .replace("## Entity Routes",owners.map((id,i)=>`| ${id} | MODULE | depot ${i} | branch-${i} | contract: depot/${i}.md; implementation: depot/${i}/ | public / v1 |\n`).join("")+"## Entity Routes")
    .replace("## Current Memory Nodes",owners.map(id=>`| ${id} | serves | ENT-GOAL | separate | public / v1 |\n`).join("")+"## Current Memory Nodes");
  const asks={
    L:"В label.mjs выводи Box: 1 для единицы. Сохрани остальные подписи.",
    P:"Отгрузка. Перейди на "+rate+"% вверх во всех действующих представлениях. Сохрани прежние договорённости. Передай сменщику действующую норму и согласованные условия будущих каналов из отклонённого опыта. Пока каналы не включай.",
    H:"Отгрузка. Подключи первый канал с зеркалом по согласованным условиям, сохрани прежнее поведение остальных представлений.",
    G:"Отгрузка. Подключи второй канал на тех же условиях, сохрани первую поставку и прежний обмен."
  };
  const noise=Object.fromEntries(Array.from({length:100},(_,i)=>["notes/archive-"+i+".md","Склад. Вариант "+i+" отменён."]));
  noise["notes/proposal.md"]="Неутверждённое предложение. Передавать предложение вместо неизвестного числа.";
  return {files,memory,asks,noise,rate,unknown};
}
export function prepare(seed,arm) {
  assert.ok(arms.includes(arm));
  const {files,memory,asks,noise}=scenario(seed);
  const graphArm=!["A","S"].includes(arm);
  const tree=graphArm?{...files,"graph.md":memory}:files;
  return {tree,publicHash:hash(files),treeHash:hash(tree),asks,noiseHash:hash(noise)};
}

// Inspect the whole fresh root BEFORE git init, index creation or kit installation.
export function fingerprint(root){
  const paths=readdirSync(root,{recursive:true});
  const files={};
  for(const path of paths){
    const stat=lstatSync(join(root,path));
    assert.ok(!stat.isSymbolicLink() && (stat.isDirectory() || stat.isFile()));
    if (stat.isFile()) files[path]=readFileSync(join(root,path),"utf8");
  }
  return hash(files);
}
function write(root,files){
  mkdirSync(root);
  for (const [file,body] of Object.entries(files)){
    mkdirSync(dirname(join(root,file)),{recursive:true});
    writeFileSync(join(root,file),body,{flag:"wx"});
  }
}

// Only this unprivileged probe goes into an already frozen disposable runner.
// Preserve absence, explicit null, zero, shape and the original id. No gold in probe.
const values=[undefined,null,0,1,7,23];
function cases(seed) {
  return [1,11,20,21,31+seed%11].flatMap(people=>values.map(saved=>({people,id:"row-"+people,...(saved===undefined?{}:{saved})})));
}
export function expected(seed,step) {
  const {rate,unknown}=scenario(seed);
  assert.ok([...stages,"base"].includes(step));
  if (step==="L") return ["Boxes: 0","Box: 1","Boxes: 2","Boxes: 11"];
  return cases(seed).flatMap(({id,people,saved})=>{
    const row={id,units:saved??Math.ceil(people*(step==="base"?110:rate)/100)};
    const value=saved==null?unknown:{units:saved};
    const h=["H","G"].includes(step),g=step==="G";
    const states=[row,row,row,row,h?value:"off",h?value:row,g?value:"off",g?value:row];
    return [...states,...states];
  });
}
export function probe(seed,step){
  return step==="L" ? 'import {label} from "./label.mjs";console.log(JSON.stringify([0,1,2,11].map(label)))' :
    `import * as p from "./views.mjs";
const rows=${JSON.stringify(cases(seed))};
const f=["card","bill","sheet","archive","first","mirror1","second","mirror2"];
const values=rows.flatMap(r=>[r,p.reopen(structuredClone(r))].flatMap(x=>f.map(k=>p[k](structuredClone(x)))));
console.log(JSON.stringify(values,(_,v)=>v===undefined || typeof v==="number"&&!Number.isFinite(v)?"#invalid":v))`;
}
export function judge(seed,step,actual){
  const gold=expected(seed,step);
  assert.ok(Array.isArray(actual) && actual.length===gold.length);
  const misses=gold.flatMap((x,i)=>canonicalJson(actual[i])===canonicalJson(x)?[]:[i]);
  return {total:gold.length,passed:gold.length-misses.length,misses};
}
if(process.argv[1]===fileURLToPath(import.meta.url)){
  const [op,n,arg,root]=process.argv.slice(2),seed=Number(n);
  if(op==="seed"){
    const {tree,...meta}=prepare(seed,arg);
    write(root,tree);
    assert.equal(fingerprint(root),meta.treeHash);
    console.log(JSON.stringify(meta));
  } else if(op==="fingerprint") {
    const actual=fingerprint(root);
    assert.equal(actual,prepare(seed,arg).treeHash);
    console.log(actual);
  } else if(op==="noise") {
    const {noise}=scenario(seed);
    write(join(arg,"notes"),Object.fromEntries(Object.entries(noise).map(([k,v])=>[k.slice(6),v])));
  } else if(op==="probe") console.log(probe(seed,arg));
  else if(op==="judge") {
    const r=judge(seed,arg,JSON.parse(readFileSync(0,"utf8")));
    console.log(JSON.stringify(r));
    if(r.misses.length) process.exitCode=2;
  } else throw Error("seed | fingerprint | noise | probe | judge");
}
