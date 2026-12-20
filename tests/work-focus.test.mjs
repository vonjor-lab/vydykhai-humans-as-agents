import test from "node:test";
import assert from "node:assert/strict";
import {fileURLToPath} from "node:url";
import {mkdtemp,writeFile,rm,symlink} from "node:fs/promises";
import path from "node:path";
import {tmpdir} from "node:os";
import {spawnSync} from "node:child_process";
import {focusWork,readScope} from "../scripts/work-focus.mjs";

const request = "Keep the user's choice. Preserve other views.";
const input = {request,targets:["rule.ts"]};
test("A8 installed work preserves the exact request, needs no preparer and reads only approved sources",async t=>{
  const dir = await mkdtemp(path.join(tmpdir(),"ordinary-"));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  const cli = fileURLToPath(new URL("../scripts/vydykhai.mjs",import.meta.url));
  const run = (file,args,data)=> {
    const r = spawnSync(process.execPath,[file,...args],{cwd:dir,input:JSON.stringify(data),encoding:"utf8"});
    assert.equal(r.status,0,r.stderr);
    return r.stdout;
  };
  run(cli,["install",dir]);
  await writeFile(path.join(dir,"rule.ts"),"const privateText = 99");
  const raw = run("scripts/vydykhai.mjs",["work","--focus"],input);
  assert.equal(JSON.parse(raw).focus.request,request);
  assert.equal(JSON.parse(raw).productAccepted,false);
  assert.ok(!raw.includes("privateText"));
  await symlink("rule.ts",path.join(dir,"alias.ts"));
  await assert.rejects(readScope(["alias.ts"],dir),/INDIRECT/);
  await assert.rejects(readScope(["../outside"],dir),/SCOPE/);
  assert.throws(()=>focusWork(input,{}),/TARGETS/);
});

import {inspectChange} from "../scripts/work-focus.mjs";
const sources = {"rule.ts":"export const valid=true", "barrel.ts":"export * from './rule.js'",
  "view.tsx":"import {valid} from './barrel'", "unused.ts":"export const unrelated=true"};
test("A8 follows reexports, removed consumers, new branches and cycles without leaking sibling work",()=>{
  const edited = {...sources,"rule.ts":"export const valid=false"};
  const r = focusWork(input,edited,undefined,sources);
  assert.deepEqual(r.focus.verify,["barrel.ts","view.tsx"]);
  assert.deepEqual(r.impact.changed,["rule.ts"]);
  const other = {...edited,"unused.ts":"changed"};
  assert.equal(focusWork(input,other,undefined,sources).status,"HELD");
  const base = {...sources,"unused.ts":"changed"};
  assert.equal(inspectChange(base,other,input.targets).candidate,r.impact.candidate);
  const next = {...edited,"barrel.ts":"","new.ts":"const x=require('./rule')","x.ts":"import(x)"};
  assert.ok(inspectChange(sources,next,input.targets).affected.includes("view.tsx"));
  assert.deepEqual(inspectChange(sources,next,input.targets).unresolved,["x.ts"]);
  assert.equal(inspectChange(sources,{...edited,"rule.ts":"import './view'"},input.targets).affected.length,3);
  assert.ok(inspectChange(edited,{...edited,"new.ts":"import './rule'"},input.targets).outside.includes("new.ts"));
});

import {openControlHost} from "../scripts/control-host.mjs";
import {dispositionFixture} from "./assignment-fixture.mjs";
import {realpath} from "node:fs/promises";
async function fixture(t) {
  const dir = await realpath(await mkdtemp(path.join(tmpdir(),"flow-")));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  const host = await openControlHost(dir,{workspace:"lab",owner:"manager",executor:"owner",reviewer:"reviewer",policy:"1".repeat(64)},{});
  await host.initialize();
  const task = dispositionFixture();
  const {work,revision,candidate,authority,owner} = task;
  task.review = {required:false,triggers:[],basis:"bounded work"};
  task.routing = {boundary:"work-routing",work,revision,actor:owner,orchestrator:"manager",
    purpose:request,source:"contract",expectedOutput:"label",operation:"implement",evidenceNeed:"ready"};
  task.assignment.obligations = [{id:"output",state:"READY",owner,evidence:"contract"}];
  delete task.assignment.outcomes;
  task.budget.bounds = Object.fromEntries(["tokens","ms","commands","readBytes"].map(k=>[k,{limit:5000,spent:10,next:1000}]));
  Object.assign(task.budget.bounds.tokens,{limit:1000,next:100});
  const identity = {work,revision,candidate,authority};
  const registry = {...identity,complete:true,source:"registry",files:input.targets,check:"choice",expected:"right",
    modules:[{id:"rule",outputs:[]}]};
  const job = {task,observation:{...identity,registry,roots:["rule"]},sources:{"rule.ts":"old"}};
  const usage = {tokens:10,commands:2,readBytes:300,ms:20};
  const services = {authorize:async()=>true,worker:async(brief,send)=>{
    assert.equal(brief.purpose,request);
    const before = (await send({op:"read",file:"rule.ts"})).text;
    await send({op:"edit",file:"rule.ts",before,after:brief.difference?"right":"wrong"});
    return usage;
  },measure:async(q,{files})=>({actual:files["rule.ts"],evidence:"fresh run"}),
  verify:async({impact})=>({registry,passed:true,checked:impact.affected,candidate:impact.candidate,evidence:"independent verification"})};
  return {host,job,services,usage};
}

test("a fresh worker finds its file solely from the authorized message",async t=>{
  const {host,job,services,usage}=await fixture(t);
  const target="src/choice-"+process.pid+".ts";
  job.sources={[target]:"old","unrelated.ts":"private"};
  job.observation.registry.files=[target];
  services.worker=async(brief,send)=>{
    const message=workerMessage(brief,request);
    assert.ok(!message.includes("unrelated.ts"));
    const {targets:[file]}=JSON.parse(message.slice(request.length+1));
    const {text:before}=await send({op:"read",file});
    await send({op:"edit",file,before,after:"right"});
    return usage;
  };
  services.measure=async(q,{files})=>({actual:files[target],evidence:"fresh"});
  const result=await host.runChange(job,services);
  assert.ok(result.productAccepted,result.reason);
  assert.deepEqual(result.files,{[target]:"right"});
  assert.equal(result.task.attempts.length,1);
});

test("protected targets count towards the existing cap and never arrive in part",async t=>{
  const {host,job,services}=await fixture(t);
  const files=Array.from({length:32},(_,i)=>i+"-"+"x".repeat(128)+".ts");
  job.sources=Object.fromEntries(files.map(f=>[f,"old"]));
  job.observation.registry.files=files;
  let launched=false;
  services.worker=async()=>{launched=true;};
  const result=await host.runChange(job,services);
  assert.equal(launched,false);
  assert.equal(result.status,"HELD");
  assert.equal(result.next,"SELECT_OBLIGATION");
});

test("A8 one host call repairs a fresh draft after a public failure and charges both turns",async t=>{
  const {host,job,services} = await fixture(t);
  const result = await host.runChange(job,services);
  assert.ok(result.productAccepted,result.reason);
  assert.equal(result.task.budget.spent,30);
  assert.equal(result.files["rule.ts"],"right");
  assert.equal(result.published,false);
  assert.equal(job.sources["rule.ts"],"old");
});

test("A8 repeated observation needs new evidence, missing usage keeps the reservation",async t=>{
  const {host,job,services,usage} = await fixture(t);
  services.worker=async()=>usage;
  const r = await host.runChange(job,services);
  assert.equal(r.reason,"NEW_EVIDENCE_OR_REVIEW_REQUIRED");
  assert.equal(r.task.attempts.length,2);
  const other = await fixture(t);
  other.services.worker=async()=>{throw Error("transport lost");};
  const gap = await other.host.runChange(other.job,other.services);
  assert.equal(gap.reason,"RECONCILE_WORK_METER");
  assert.equal(Object.values((await other.host.snapshot()).allowances)[0].pending.id,gap.reservationId);
});

test("A8 disallows a false local classification and stale independent verification",async t=>{
  const {host,job,services} = await fixture(t);
  job.sources["consumer.ts"]="import './rule'";
  assert.equal((await host.runChange(job,services)).reason,"LOCAL_SCOPE_HAS_CONSUMERS");
  delete job.sources["consumer.ts"];
  const verify = services.verify;
  services.verify=async x=>({...await verify(x),candidate:"old"});
  assert.equal((await host.runChange(job,services)).reason,"VERIFY_AFFECTED_PATHS");
});

test("A8 parallel reservations stop only intersecting writes and allow a fresh continuation",async t=>{
  const {host,job,services,usage} = await fixture(t);
  const rename = (work,file)=>{
    const x=structuredClone(job), a=x.task.assignment;
    x.task.work=a.work=a.directions[0].work=x.task.routing.work=x.observation.work=x.observation.registry.work=work;
    x.observation.registry.files=[file];
    x.sources={[file]:"old"};
    return x;
  };
  const submit = (x,wait)=>host.runChange(x,{...services,worker:async(brief,send)=>{
    if (wait) await wait();
    await send({op:"edit",file:x.observation.registry.files[0],before:"old",after:"right"});
    return usage;
  },measure:async()=>({actual:"right",evidence:"fresh"}),verify:async({impact})=>({
    registry:x.observation.registry,passed:true,checked:impact.affected,candidate:impact.candidate,evidence:"confirmed"})});
  const started = Promise.withResolvers(), release = Promise.withResolvers();
  const first = submit(job,()=>{started.resolve();return release.promise;});
  await started.promise;
  const overlap = rename("other","rule.ts");
  const second = await submit(overlap);
  assert.equal(second.reason,"WORK_OVERLAP");
  assert.equal(second.blockedBy,job.task.work);
  assert.ok((await submit(rename("third","other.ts"))).productAccepted);
  release.resolve();
  assert.ok((await first).productAccepted);
  assert.ok((await submit(overlap)).productAccepted);
  await assert.rejects(submit(overlap),/WORK_ALLOWANCE_EXISTS/);
});

import {planHygiene} from "../scripts/checkpoint-review.mjs";
test("A8 cleanup keeps clean donors and unique drafts, requires independent restored content",()=>{
  const digest="1".repeat(64), archive="archive:backup";
  const rows=["worktree:donor","runtime:live","output:draft","temp:old",archive].map(id=>({
    id,state:"present",owner:"dev",purpose:"fixture",evidence:"observed",active:false,unique:false,uses:[],digest,rollback:archive}));
  Object.assign(rows[1],{active:true,uses:[rows[0].id]});
  rows[2].unique=true;
  Object.assign(rows[4],{restored:digest,independent:true,restoreEvidence:"read back"});
  const cp={receiptId:"cp",resources:{phase:"run",ids:rows.map(r=>r.id)}};
  const run=()=>planHygiene(cp,{receipt:"cp",phase:"run",rows,evidence:"inventory"});
  assert.equal(run().executionAuthorized,false);
  assert.deepEqual(run().plan.map(x=>x.next),["KEEP","KEEP","PRESERVE_AND_REVIEW","REVIEW_RETIREMENT","KEEP"]);
  rows[4].restored="old";
  assert.equal(run().plan[3].next,"VERIFY_RESTORE");
  delete rows[1].uses;
  assert.equal(run().status,"HELD");
  rows.pop();
  assert.equal(run().reason,"SCOPE_DIFFERS");
});

import {openControlStore} from "../scripts/control-store.mjs";
import {readFile,readdir,stat} from "node:fs/promises";
test("A8 allowance deltas preserve history, capacity and tamper checks on restart",async t=>{
  const dir=await realpath(await mkdtemp(path.join(tmpdir(),"delta-")));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  const store=await openControlStore(dir,{compactAllowances:true});
  await store.initialize({allowances:{}});
  let full=0, head;
  for (let i=1;i<=32;i++) {
    head=await store.transact(s=>{
      s.allowances[String(i).padStart(64,"0")]={row:"a".repeat(512)};
      return s;
    });
    full+=Buffer.byteLength(JSON.stringify(head)+"\n");
  }
  const size=(await Promise.all((await readdir(dir)).map(async f=>(await stat(path.join(dir,f))).size))).reduce((a,b)=>a+b);
  t.diagnostic("32 allowances, bytes on disk "+size+", full rows excluding genesis "+full);
  assert.ok(size<full/3);
  assert.deepEqual(await (await openControlStore(dir)).read(),head);
  assert.equal(Object.keys((await store.readAt(3)).state.allowances).length,3);
  await assert.rejects(store.transact(s=>{
    s.allowances["f".repeat(64)]={row:"a".repeat(8*1024*1024-5000)};
    return s;
  }),/CONTROL_STATE_CAPACITY/);
  const file=path.join(dir,"0000000003.json");
  const row=JSON.parse(await readFile(file));
  assert.equal(Object.keys(row.delta).length,1);
  row.delta={};
  await writeFile(file,JSON.stringify(row));
  await assert.rejects(store.read(),/HISTORY_INVALID/);
});

test("A8 Final keeps possible calls in owner review across deleted links, cycles and languages",async t=>{
  const before={"rule.ts":"function calculateAmount() {}","receiver.js":"calculateAmount()",
    "view.js":"import './receiver.js'","other.py":"calculateAmount()","extra.js":"import 'external'"};
  const r=focusWork(input,before);
  assert.deepEqual(r.focus,input);
  assert.deepEqual(r.impact.review,["receiver.js","view.js"]);
  assert.deepEqual(r.impact.unresolved,["extra.js"]);
  const after={...before,"rule.ts":""};
  assert.deepEqual(inspectChange(before,after,["rule.ts"]).review,["receiver.js","view.js"]);
  const drift={...before,"view.js":"import './receiver.js'; // changed"};
  assert.notEqual(focusWork(input,drift).impact.candidate,r.impact.candidate);
  assert.equal(focusWork(input,{...before,"other.js":before["rule.ts"]}).impact.review,undefined);
  const dir=await mkdtemp(path.join(tmpdir(),"calls-"));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  await Promise.all(Object.entries({"a.py":"def compute_price(): pass","b.py":"from .a import compute_price as p",
    "test_b.py":"import b","c.js":"compute_price()"}).map(([f,v])=>writeFile(path.join(dir,f),v)));
  const py=await readScope([dir.split("/").at(-1)],path.dirname(dir));
  const key=f=>path.basename(dir)+"/"+f;
  assert.deepEqual(inspectChange(py,py,[key("a.py")]).review,[key("b.py"),key("test_b.py")]);
});

test("A8 Final fresh owner review includes a possible receiver absent from declared imports",async t=>{
  const {host,job,services,usage}=await fixture(t);
  job.sources["rule.ts"]="function computeAmount() {}";
  job.sources["other.ts"]="computeAmount()";
  services.worker=async(_,send)=>{
    await send({op:"edit",file:"rule.ts",before:job.sources["rule.ts"],after:"right"});
    return usage;
  };
  const r=await host.runChange(job,services);
  assert.equal(r.reason,"VERIFY_AFFECTED_PATHS");
  assert.deepEqual(r.impact.review,["other.ts"]);
  assert.equal(r.productAccepted,false);
});

test("Integration cleanup keeps an access route without an active session and detects loss",()=>{
  const digest="0".repeat(64),id="runtime:access:demo";
  const rows=[id,"archive:backup"].map(id=>({id,state:"present",owner:"dev",purpose:"fixture",
    evidence:"observed",active:false,unique:false,uses:[],digest,rollback:"archive:backup"}));
  Object.assign(rows[1],{restored:digest,independent:true,restoreEvidence:"read back"});
  const cp={receiptId:"cp",resources:{phase:"run",ids:rows.map(r=>r.id)}};
  const run=()=>planHygiene(cp,{receipt:"cp",phase:"run",rows,evidence:"inventory"});
  assert.equal(run().plan[0].next,"KEEP");
  rows[0].state="absent";
  assert.equal(run().plan[0].next,"VERIFY_ACCESS");
  assert.equal(run().executionAuthorized,false);
});

test("Integration host refuses an omitted JSON input then checks a fresh complete snapshot",async t=>{
  for (const complete of [false,true]) {
    const {host,job,services,usage}=await fixture(t);
    const check="checks/accepted.cjs", source="require('../examples.json')";
    job.observation.registry.files=[check];
    job.sources={[check]:"old",...(complete?{"examples.json":"{}"}:{})};
    services.worker=async(_,send)=>{
      await send({op:"edit",file:check,before:"old",after:source});
      return usage;
    };
    services.measure=async(q,{files})=>({actual:files[check]===source?"right":"wrong",evidence:"draft readback"});
    const result=await host.runChange(job,services);
    assert.deepEqual(result.impact.unresolved,complete?[]:[check]);
    assert.equal(result.productAccepted,complete);
    if(!complete)assert.equal(result.reason,"VERIFY_AFFECTED_PATHS");
  }
});

import {graph,node} from "./adoption-fixture.mjs";
import {observeFocus} from "../scripts/work-focus.mjs";
function publicCase() {
  const rule = node("MEM-UNIT","DECISION","ENT-DATA","Keep inherited units on reopening",{
    Verify:"case:unit after reopening","Source / checked":"public.json#unit"});
  const contract = "public.json", spec = {...input,request:"quotation",contract,scope:["rule.ts",contract]};
  const table = value=>({"ENT-DOWNSTREAM":value});
  const row = {producer:"ENT-QUOTE",input:"ENT-DATA",signal:"scale",source:contract,
    given:'{"scale":0}',expected:table("0"),control:'{"scale":false}',absent:table("invalid"),
    edges:[{given:'{}',expected:table("inherit"),caseRef:"public.json#unit"}]};
  const files = {"rule.ts":"base",[contract]:JSON.stringify([row])};
  return {rule,row,spec,files,memory:graph([rule])};
}

test("RC3 public example reaches both directions through the installed ordinary command",async t=>{
  const {spec,files,memory} = publicCase();
  const cwd = await mkdtemp(path.join(tmpdir(),"transfer-"));
  t.after(()=>rm(cwd,{recursive:true,force:true}));
  const cli = fileURLToPath(new URL("../scripts/vydykhai.mjs",import.meta.url));
  assert.equal(spawnSync(process.execPath,[cli,"install",cwd],{cwd}).status,0);
  for (const [file,body] of Object.entries({...files,"graph.md":memory})) await writeFile(path.join(cwd,file),body);
  for (const request of ["quotation","invoice projection"]) {
    const run = spawnSync(process.execPath,["scripts/vydykhai.mjs","work","--focus"],{cwd,encoding:"utf8",
      input:JSON.stringify({...spec,graph:"graph.md",request})});
    assert.equal(run.status,0,run.stderr+run.stdout);
    const r = JSON.parse(run.stdout);
    const [pair]=r.focus.transfers;
    assert.deepEqual([pair.given,pair.expected,pair.control,pair.absent],['{"scale":0}',"0",'{"scale":false}',"invalid"]);
    assert.deepEqual(r.focus.verifyAtReceiver,[{producer:"ENT-QUOTE",input:"ENT-DATA",consumer:"ENT-DOWNSTREAM",signal:"scale",source:"public.json#unit",given:"{}",expected:"inherit"}]);
    assert.equal(r.executionAuthorized,false);
    assert.equal(r.productAccepted,false);
  }
});

test("RC3 public rules cannot read files, invent cases, truncate or bypass a protected hold",()=>{
  const {spec,files,memory,row,rule} = publicCase();
  const alter = r=>({...files,"public.json":JSON.stringify([r])});
  for (const [s,f=files,g=memory] of [
    [{...spec,contract:undefined}],[{...spec,contract:"../other"}],[{...spec,targets:["public.json"]}],
    [{...spec,outcomes:[]}],[spec,{"rule.ts":"base"}],[spec,{...files,"public.json":"{"}],
    [spec,alter({...row,edges:[]})],[spec,alter({...row,edges:row.edges.concat(row.edges)})],
    [spec,alter({...row,edges:[{...row.edges[0],expected:{OTHER:"x"}}]})],
    [spec,files,memory.replace("case:unit","case:other")],[spec,files,memory.replace("public.json#","other.json#")],
    [spec,files,graph()],[spec,files,graph([rule.replaceAll("ENT-DATA","ENT-OTHER")])],
    [spec,alter({...row,edges:[{...row.edges[0],given:"x".repeat(3000)}]})]]) {
    const r = focusWork(s,f,g);
    assert.equal(r.status,"HELD",JSON.stringify(s));
    assert.equal(r.focus,undefined);
  }
  const pointer = node("MEM-PTR","POINTER","ENT-DATA","PRIVATE_INSTRUCTION",{
    "Protected pointer (POINTER only)":"owner | vault:fake-reader | staging read | check role | receipt:demo | recheck on return"});
  const blocked = focusWork(spec,files,graph([rule,pointer]));
  assert.equal(blocked.status,"HELD");
  assert.ok(blocked.readOnly.rules);
  assert.doesNotMatch(JSON.stringify(blocked),/fake-reader|PRIVATE_INSTRUCTION|verifyAtReceiver|"given"/);
});

test("RC3 owner reads, saves and reopens actual values, rejecting guesses, stale inputs and drift",async()=>{
  const {spec,files,memory} = publicCase();
  const base = {files,graph:memory}, current = structuredClone(base);
  const read = ()=>current;
  const replay = measure=>observeFocus(spec,base,read,measure);
  const receiver = ({given,...args})=>{
    assert.equal(args.consumer,"ENT-DOWNSTREAM");
    assert.equal(args.expected,undefined);
    const record = JSON.parse(given);
    if (!("scale" in record) && current.files["rule.ts"]==="guess") record.scale = 0;
    const saved = JSON.stringify(record), {scale} = JSON.parse(saved);
    const actual = scale===undefined ? "inherit" : typeof scale==="number" ? String(scale) : "invalid";
    return {actual,evidence:saved};
  };
  current.files["rule.ts"]="guess";
  const bad = await replay(receiver);
  assert.equal(bad.status,"DIFFERENCE");
  assert.equal(bad.checks[0].actual,"0");
  assert.equal(bad.checksRun,3);
  current.files["rule.ts"]="preserve";
  assert.deepEqual(await replay(receiver),{status:"OBSERVED",checksRun:3,productAccepted:false});
  assert.equal((await replay(()=>({actual:"inherit"}))).status,"UNVERIFIED");
  assert.equal((await replay(a=>{current.files["rule.ts"]+="!";return receiver(a)})).status,"UNVERIFIED");
  current.graph+=" ";
  assert.equal((await replay(assert.fail)).status,"UNVERIFIED");
  current.graph=memory;
  current.files["public.json"]+=" ";
  assert.equal((await replay(assert.fail)).status,"UNVERIFIED");
});

test("accepted public transfer survives a real process restart without a supplied Map or cached success",async t=>{
  const dir=await realpath(await mkdtemp(path.join(tmpdir(),"reuse-")));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  const cli=fileURLToPath(new URL("./acceptance/retained-contract.mjs",import.meta.url));
  const run=mode=>{
    const r=spawnSync(process.execPath,[cli,dir,mode],{encoding:"utf8"});
    assert.equal(r.status,0,r.stderr);
    return JSON.parse(r.stdout);
  };
  const initial=run("first");
  assert.ok(initial.accepted,initial.reason);
  assert.equal(initial.learned,1);
  assert.match(JSON.stringify(initial.index),/^\{"[0-9a-f]{64}":"[0-9a-f]{64}"\}$/);
  for (const mode of ["missing","labels","stale","guess","private-fail","drift"]) {
    const r=run(mode);
    assert.equal(r.accepted,false,mode);
    assert.deepEqual(r.index,initial.index);
    if (["missing","labels","stale"].includes(mode)) assert.equal(r.workers,0);
    else assert.ok(r.measure>=3);
  }
  const warm=run("restart");
  assert.ok(warm.accepted,warm.reason);
  assert.deepEqual([warm.reused,warm.learned,warm.discover,warm.measure,warm.verify],[1,0,0,3,1]);
  for (const mode of ["spec","revision","reader"]) {
    const r=run(mode);
    assert.ok(r.accepted,r.reason);
    assert.deepEqual([r.reused,r.learned,r.discover,r.measure,r.verify],[0,1,1,3,1]);
    assert.equal(Object.keys(r.index).length,1);
  }
  const wrong=run("substitute");
  assert.equal(wrong.accepted,false);
  assert.equal(wrong.workers,0);
});

const accessFor = root=>({schema:"context.module-access.v1",modules:[
  {id:"rule",intent:"change",contractFiles:["rule.md"],privatePaths:[root],release:null}
]});
test("focus checks new paths without following them, preserves internal imports and permits repair",()=>{
  const file="a/src/main.ts", spec={request,targets:[file],moduleAccess:accessFor("a")};
  const valid={[file]:"// import '../../old'\nexport * from '../ok.js'", "a/ok.ts":"export const ok=true"};
  for (const code of ["import '../../old'","export * from '../../b/lib'","require('/old')",
    "import('file:///old')","new URL('../../image',import.meta.url)"]) {
    const bad={...valid,[file]:code};
    const result=focusWork(spec,bad,undefined,valid);
    assert.equal(result.reason,"MODULE_PATH_ESCAPE",code);
    assert.equal(result.impact.violation.file,file);
    assert.equal(focusWork(spec,valid,undefined,bad).status,"FOCUS");
  }
  spec.moduleAccess.modules[0].privatePaths.push("old");
  assert.throws(()=>focusWork(spec,valid),/SINGLE_ROOT/);
});
test("a draft cannot consume a sibling even when its edit is allowed",async t=>{
  const {host,job,services,usage}=await fixture(t);
  job.moduleAccess=accessFor("rule.ts");
  services.worker=async(_,send)=>{
    await send({op:"edit",file:"rule.ts",before:"old",after:"import './private'"});
    return usage;
  };
  let called=false;
  services.measure=async()=>{ called=true; };
  const result=await host.runChange(job,services);
  assert.equal(result.reason,"MODULE_PATH_ESCAPE");
  assert.equal(called,false);
});

test("First focus carries both public outcomes without adding an exception or exposing owner probes",async()=>{
  const {spec,files,row}=publicCase();
  row.condition="Preserve a supplied numeric scale";
  row.edges=[{given:"owner probe",expected:{"ENT-DOWNSTREAM":"private"}}];
  const base={files:{...files,[spec.contract]:JSON.stringify([row])},graph:graph()};
  const current=structuredClone(base);
  current.files["rule.ts"]="edited";
  const {focus}=focusWork(spec,base.files,base.graph);
  assert.deepEqual(focus.transfers,[{producer:row.producer,consumer:"ENT-DOWNSTREAM",input:row.input,
    condition:row.condition,source:row.source,signal:row.signal,given:row.given,expected:"0",control:row.control,absent:"invalid"}]);
  assert.doesNotMatch(JSON.stringify(focus),/private|owner probe|verifyAtReceiver/);
  const result=await observeFocus(spec,base,()=>current,({given})=>({
    actual:given===row.given?"0":"invalid",evidence:"read"}));
  assert.deepEqual(result,{status:"UNVERIFIED",checksRun:3,productAccepted:false});
  row.source="unapproved.json";
  assert.equal(focusWork(spec,{...files,[spec.contract]:JSON.stringify([row])},base.graph).status,"HELD");
});

test("First assignment includes retained state and a live repair sends only the first public difference",async t=>{
  const {host,job,services,usage}=await fixture(t);
  const {row,memory,files}=publicCase();
  job.sources={...files,...job.sources};
  job.graph=memory;
  const registry=job.observation.registry;
  delete registry.check;
  delete registry.expected;
  registry.modules=[{id:row.producer,outputs:[{input:row.input,consumers:["ENT-DOWNSTREAM"],sources:[row.source]}]},
    {id:"ENT-DOWNSTREAM",outputs:[]}];
  Object.assign(job.observation,{request:"quotation",roots:[row.producer]});
  services.discover=async()=>row;
  const workers=[];
  services.authorize=async(task,id,{stage})=>{if(stage==="worker")workers.push(id);return true;};
  let first,delta,count=0;
  services.worker=async(brief,send)=>{
    assert.equal(first,undefined);
    first=brief;
    await send({op:"edit",file:"rule.ts",before:"old",after:"guess"});
    return {...usage,continueInPlace:async(change,again)=>{
      delta=change;
      await again({op:"edit",file:"rule.ts",before:"guess",after:"preserve"});
      return usage;
    }};
  };
  services.measure=async({given},{files})=>{
    count++;
    const record=JSON.parse(given);
    if (!("scale" in record) && files["rule.ts"]==="guess") record.scale=0;
    const saved=JSON.stringify(record),{scale}=JSON.parse(saved);
    return {actual:scale===undefined?"inherit":typeof scale==="number"?String(scale):"invalid",evidence:saved};
  };
  services.verify=async({impact})=>({registry,graph:memory,passed:true,checked:impact.affected,
    candidate:impact.candidate,evidence:"reopened"});
  const result=await host.runChange(job,services);
  assert.ok(result.productAccepted,result.reason);
  const [pair]=first.outcomes;
  assert.deepEqual([pair.expected,pair.absent,pair.edges[0].expected],["0","invalid","inherit"]);
  assert.deepEqual(Object.keys(delta),["difference"]);
  assert.equal(delta.difference.expected,"inherit");
  assert.equal(delta.difference.actual,"0");
  assert.equal(count,6);
  assert.equal(workers.length,2);
  assert.notEqual(workers[0],workers[1]);
  assert.equal(result.task.budget.spent,30);
  const bytes=v=>Buffer.byteLength(JSON.stringify(v));
  assert.ok(bytes(delta)<bytes(first));
  t.diagnostic('first '+bytes(first)+' bytes, continuation '+bytes(delta)+' bytes');
});

test("A missing continuation response stops without sending the task a second time",async t=>{
  const {host,job,services,usage}=await fixture(t);
  let starts=0,returns=0;
  services.worker=async()=>{starts++;return {...usage,continueInPlace:async()=>{returns++;throw Error("lost");}};};
  const result=await host.runChange(job,services);
  assert.equal(result.reason,"RECONCILE_WORK_METER");
  assert.deepEqual([starts,returns],[1,1]);
  assert.equal(result.productAccepted,false);
});

test("A local assignment supplies the observable target before the first edit",async t=>{
  const {host,job,services,usage}=await fixture(t);
  const target="reopened choice";
  job.observation.registry.expected=target;
  services.worker=async({local,difference},send)=>{
    assert.equal(difference,undefined);
    assert.equal(local.check,"choice");
    await send({op:"edit",file:"rule.ts",before:"old",after:local.expected});
    return usage;
  };
  const result=await host.runChange(job,services);
  assert.ok(result.productAccepted,result.reason);
  assert.equal(result.files["rule.ts"],target);
  assert.equal(result.task.attempts.length,1);
});

test("A continuation cannot cross an owner refusal on the changed draft",async t=>{
  const {host,job,services,usage}=await fixture(t);
  const baseline=inspectChange(job.sources,job.sources,["rule.ts"]).candidate;
  let continued=false;
  services.authorize=async(task,id,{stage})=>stage!=="worker" || id===baseline;
  services.worker=async(brief,send)=>{
    await send({op:"edit",file:"rule.ts",before:"old",after:"wrong"});
    return {...usage,continueInPlace:async()=>{continued=true;return usage;}};
  };
  const result=await host.runChange(job,services);
  assert.equal(result.reason,"CURRENT_AUTHORITY_REQUIRED");
  assert.equal(continued,false);
  assert.equal(result.task.attempts.length,1);
  assert.equal(result.productAccepted,false);
});

import {workerMessage, retainedChecks} from "../scripts/task-continuity.mjs";
import {acceptChange} from "../scripts/vydykhai.mjs";

// A record remains readable, even when an action needs additional information.
function priorState() {
  const {row,spec}=publicCase();
  delete row.edges;
  const table=value=>({"ENT-DOWNSTREAM":value});
  const old={...row,source:"accepted.json",signal:"reopen",given:'{"id":7}',
    expected:table("readable"),control:'{"id":0}',absent:table("invalid")};
  const action={...old,signal:"apply",expected:table("ask")};
  const retained=[old,action];
  const files={"rule.ts":"old","public.json":JSON.stringify([row]),"accepted.json":JSON.stringify(retained)};
  return {row,spec:{...spec,retained:"accepted.json",scope:Object.keys(files)},retained,files};
}

function receiver({signal,given,expected},mode) {
  assert.equal(expected,undefined);
  const reopened=JSON.parse(JSON.stringify(JSON.parse(given)));
  const actual=signal==="scale" ? typeof reopened.scale==="number" ? String(reopened.scale) : "invalid"
    : !reopened.id ? "invalid" : signal==="apply" ? "ask" : mode==="reject" ? "blocked" : "readable";
  return {actual,evidence:"observed after reopening"};
}

test("Earlier public behavior reaches ordinary focus and is measured without widening the write scope",async()=>{
  const {spec,files,row,retained}=priorState(),memory=graph();
  retained[0].edges=[{given:"owner probe",expected:{"ENT-DOWNSTREAM":"secret"}}];
  files[spec.retained]=JSON.stringify(retained);
  const base={files,graph:memory},current=structuredClone(base);
  const {focus}=focusWork(spec,files,memory);
  assert.deepEqual(focus.targets,["rule.ts"]);
  assert.deepEqual(focus.keep.map(k=>[k.query.signal,k.expected]),[
    ["reopen","readable"],["reopen","invalid"],["apply","ask"],["apply","invalid"]]);
  assert.doesNotMatch(JSON.stringify(focus),/owner probe|secret/);
  const replay=()=>observeFocus(spec,base,()=>current,q=>receiver(q,current.files["rule.ts"]));
  current.files["rule.ts"]="reject";
  const bad=await replay();
  assert.equal(bad.status,"DIFFERENCE");
  assert.equal(bad.checksRun,6);
  assert.equal(bad.checks[0].expected,"readable");
  current.files["rule.ts"]="preserve";
  assert.equal((await replay()).status,"OBSERVED");
  current.files[spec.retained]+=" ";
  assert.equal((await replay()).status,"UNVERIFIED");
  for (const retained of ["not-there",spec.contract,"../other","rule.ts"]) {
    assert.equal(focusWork({...spec,retained},files,memory).status,"HELD");
  }
  assert.deepEqual(retainedChecks([row],[row]),[]);
  assert.equal(retainedChecks([{...row,expected:row.absent}],[row]),undefined);
  assert.equal(retainedChecks([{...row,input:"ENT-OTHER"}],[row]),undefined);
  const large=structuredClone(files);
  large[spec.retained]=JSON.stringify([{...retained[0],given:"x".repeat(3000)}]);
  assert.equal(focusWork(spec,large,memory).reason,"SPLIT_WITHOUT_DROPPING_CONSTRAINTS");
});

async function retainedFixture(t) {
  const ctx=await fixture(t),{job,services}=ctx;
  const {row,retained,files}=priorState();
  job.sources=files;
  job.graph=graph();
  const registry=job.observation.registry;
  delete registry.check;
  delete registry.expected;
  registry.retained=retained;
  registry.modules=[{id:row.producer,outputs:[{input:row.input,consumers:["ENT-DOWNSTREAM"],sources:[row.source]}]},
    {id:"ENT-DOWNSTREAM",outputs:[]}];
  Object.assign(job.observation,{request:"quotation",roots:[row.producer]});
  services.discover=async()=>row;
  services.measure=async(q,{files})=>receiver(q,files["rule.ts"]);
  services.verify=async({impact})=>({registry,graph:job.graph,passed:true,checked:impact.affected,
    candidate:impact.candidate,evidence:"current independent proof"});
  return {...ctx,registry,row};
}

test("A single request carries prior checks, repairs the actual failure and requires every retained receipt",async t=>{
  const {host,job,services,usage}=await retainedFixture(t);
  let first,again,calls=0;
  const measure=services.measure;
  services.measure=async(...args)=>{calls++;return measure(...args);};
  services.worker=async(brief,send)=>{
    first=workerMessage(brief,request);
    await send({op:"edit",file:"rule.ts",before:"old",after:"reject"});
    return {...usage,continueInPlace:async(delta,next)=>{
      again=delta;
      await next({op:"edit",file:"rule.ts",before:"reject",after:"preserve"});
      return usage;
    }};
  };
  const out=await host.runChange(job,services);
  assert.ok(out.productAccepted,out.reason);
  assert.equal(first.split(request).length,2);
  assert.throws(()=>workerMessage({purpose:request},"other"),/CHECK_WORKER_REQUEST/);
  const packet=JSON.parse(first.slice(request.length+1));
  assert.deepEqual(packet.targets,["rule.ts"]);
  assert.equal(packet.keep.length,4);
  assert.equal(JSON.parse(again.difference.check).signal,"reopen");
  assert.equal(again.difference.expected,"readable");
  assert.equal(again.difference.actual,"blocked");
  assert.equal(calls,12);
  assert.equal(out.proof.kept.length,4);
  assert.ok(acceptChange(out.task,job.graph,out.proof).productAccepted);
  for (const change of [p=>p.kept.pop(),p=>p.kept.reverse(),p=>p.kept[0].actual="blocked",
    p=>delete p.surface.retained,p=>delete p.kept]) {
    const proof=structuredClone(out.proof);
    change(proof);
    assert.equal(acceptChange(out.task,job.graph,proof).productAccepted,false);
  }
  t.diagnostic("task + 4 retained observations "+Buffer.byteLength(first)+" bytes");
});

test("Changed promises or lost receivers stop before spending, stale inventory cannot certify a repair",async t=>{
  for (const which of ["changed","missing","stale","private"]) {
    const {host,job,services,usage,registry,row}=await retainedFixture(t);
    if (which==="changed") registry.retained=[{...row,expected:{"ENT-DOWNSTREAM":"different"}}];
    if (which==="missing") registry.retained[0].producer="ENT-OTHER";
    let starts=0;
    services.worker=async(brief,send)=>{
      starts++;
      await send({op:"edit",file:"rule.ts",before:"old",after:"preserve"});
      return usage;
    };
    const verify=services.verify;
    services.verify=async args=>{
      const v=structuredClone(await verify(args));
      if (which==="stale") delete v.registry.retained;
      if (which==="private") Object.assign(v,{passed:false,difference:"private oracle",evidence:"private oracle"});
      return v;
    };
    const result=await host.runChange(job,services);
    assert.equal(result.productAccepted,false,which);
    assert.equal(starts,["changed","missing"].includes(which)?0:1,which);
    if (which==="stale") assert.equal(result.reason,"RECHECK_REGISTRATIONS");
    if (which==="private") {
      assert.equal(result.next,"LOCATE_FIRST_DIFFERENCE");
      assert.doesNotMatch(JSON.stringify(result),/private oracle/);
    }
  }
});
