import test from "node:test";
import assert from "node:assert/strict";
import { briefTask, guideTask } from "../scripts/task-continuity.mjs";
import { dispositionFixture } from "./assignment-fixture.mjs";

function local() {
  const r=dispositionFixture();
  r.review={required:false,triggers:[],basis:"bounded work"};
  r.assignment.obligations=[{id:"render",owner:r.owner,evidence:"public example",state:"READY"}];
  r.routing={boundary:"work-routing",work:r.work,revision:r.revision,actor:r.owner,orchestrator:"manager",
    purpose:"render the public label",source:"public example",expectedOutput:"label and check",operation:"implement",evidenceNeed:"ready"};
  return r;
}

test("one ready assignment needs no preparer or management transcript",()=>{
  const r=local(), d=briefTask(r);
  assert.equal(d.executionAuthorized,false);
  assert.deepEqual(d.brief,{operation:"implement",purpose:r.routing.purpose,source:"public example",
    deliver:"label and check",obligation:"render",check:"check"});
  assert.ok(JSON.stringify(d.brief).length < JSON.stringify(guideTask(r).workerStep).length/2);
  for (const change of [v=>v.effects="UNKNOWN",v=>v.budget.spent=999,v=>v.assignment.readback.revision="old",
    v=>v.assignment.obligations.push({...v.assignment.obligations[0],id:"second"}),
    v=>{v.pause="ACTIVE";v.assignment.directions[0].kind="PAUSE";},
    v=>v.routing.purpose="x".repeat(4096)]) {
    const other=local(); change(other);
    assert.equal(briefTask(other).brief,undefined);
    assert.notEqual(briefTask(other).status,"PASS");
  }
});

import {openControlHost} from "../scripts/control-host.mjs";
import {mkdtemp,realpath,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import path from "node:path";

async function meter(t) {
  const dir=await realpath(await mkdtemp(path.join(tmpdir(),"allowance-")));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  const open=()=>openControlHost(dir,{workspace:"lab",owner:"manager",executor:"owner",reviewer:"reviewer",policy:"1".repeat(64)},{});
  const host=await open();
  await host.initialize();
  const r=local();
  r.budget.bounds=Object.fromEntries(["tokens","commands","readBytes","ms"].map(k=>[k,{limit:1000,spent:10,next:100}]));
  await host.enrollAllowance(r);
  return {r,host,open};
}

test("a single reservation survives races, lost effects, fresh copies and smaller receipts",async t=>{
  const {r,host,open}=await meter(t);
  const remote=await open();
  const both=await Promise.allSettled([host.reserveBrief(r),remote.reserveBrief(r)]);
  const won=both.filter(a=>a.status==="fulfilled");
  assert.equal(won.length,1);
  const id=won[0].value.reservationId;
  assert.ok(won[0].value.brief);
  const a={id:"one",outcome:"succeeded",hypothesis:r.next.hypothesis,escalated:false,evidence:"check",progressEvidence:"pass"};
  const usage={tokens:34,readBytes:7,ms:17,commands:1};
  for (const args of [[r,id,{...a,outcome:"unknown"},usage],[r,id,a,{...usage,ms:101}],[r,"wrong",a,usage]])
    await assert.rejects(remote.observeBrief(...args),/RECONCILE_WORK_METER/);
  await assert.rejects((await open()).reserveBrief(r),/WORK_ALLOWANCE_HELD/);
  await remote.observeBrief(r,id,a,usage);
  await assert.rejects(host.observeBrief(r,id,a,usage),/RECONCILE_WORK_METER/);
  await assert.rejects(host.enrollAllowance(r),/EXISTS/);
  await assert.rejects(host.reserveBrief(r),/WORK_ALLOWANCE_HELD/);
  r.attempts.push(a);
  for (const [k,v] of Object.entries(usage)) r.budget.bounds[k].spent+=v;
  r.budget.spent+=usage.tokens;
  for (const patch of [x=>x.attempts.pop(),x=>x.budget.bounds.commands.spent=0,
    x=>x.budget.spent=x.budget.bounds.tokens.spent=0,x=>x.maxAttempts++]) {
    const changed=structuredClone(r); patch(changed);
    await assert.rejects(remote.reserveBrief(changed),/WORK_ALLOWANCE_HELD/);
  }
  await host.pause(true);
  await assert.rejects(remote.reserveBrief(r),/WORK_ALLOWANCE_HELD/);
  await host.pause(false);
  assert.ok((await remote.reserveBrief(r)).brief);
});

test("a new citation alone cannot release a repeated difference",async t=>{
  const {r,host}=await meter(t);
  const x={...r,work:"repair",maxAttempts:5};
  x.assignment.work=x.routing.work=x.assignment.directions[0].work=x.work;
  x.attempts=["one","two"].map(id=>({id,hypothesis:id,evidence:"run "+id,escalated:false,
    outcome:"failed",checks:[{check:"check",expected:"visible",actual:"hidden"}]}));
  x.next.reframe={evidence:"brief",outcome:"label",preserved:"account",change:"trace rule",
    attemptIds:["one","two"],check:"check"};
  x.next.discovery={attempt:"two",fact:"Optional input",source:"contract v2"};
  await host.enrollAllowance(x);
  const first=await host.reserveBrief(x);
  assert.equal(first.brief.difference.actual,"hidden");
  const a={...x.attempts[0],id:"three",hypothesis:x.next.hypothesis,evidence:"third run"};
  await host.observeBrief(x,first.reservationId,a,{tokens:1,commands:1,readBytes:1,ms:1});
  x.attempts.push(a); x.budget.spent++;
  for (const bound of Object.values(x.budget.bounds)) bound.spent++;
  x.next.reframe.attemptIds.push(a.id);
  x.next.hypothesis="other";
  x.next.discovery={attempt:a.id,fact:"optional   INPUT",source:"contract v3"};
  await assert.rejects(host.reserveBrief(x),/WORK_FACT_REPEATED/);
  x.next.discovery.fact="Zero is valid";
  assert.ok((await host.reserveBrief(x)).brief);
});

test("A7 restricts a reserved draft to named tools and stops on pause or close",async t=>{
  const {host,r,open} = await meter(t);
  const {prepareChange} = await import("../scripts/vydykhai.mjs");
  const {work,revision,candidate,authority} = r;
  const identity = {work,revision,candidate,authority};
  const surface = {...identity,complete:true,source:"registry",files:["public.txt"],groups:[],check:"label",expected:"new"};
  delete r.assignment.outcomes;
  const p = await prepareChange(r,null,{...identity,surface});
  r.assignment = p.assignment;
  r.budget.bounds.readBytes.next = 950;
  const files = {"public.txt":"old"};
  const reserve = data=>host.reserveBrief(r,p.readback,p.route,data);
  await assert.rejects(reserve({...files,private:"outside"}),/SCOPE/);
  const {tools,reservationId} = await reserve(files);
  const {send} = tools;
  const denied = [{op:"shell",command:"git diff"},{op:"read",file:"../private"},{op:"changes",unexpected:true}];
  for (const q of denied) assert.ok((await send(q)).error);
  assert.deepEqual(await send({op:"read",file:"public.txt"}),{text:"old"});
  const remote = await open();
  await remote.pause(true);
  await assert.rejects(send({op:"changes"}),/HELD/);
  await remote.pause(false);
  assert.ok((await send({op:"edit",file:"public.txt",before:"old",after:"new"})).edited);
  assert.deepEqual((await send({op:"changes"})).changed,["public.txt"]);
  assert.equal(files["public.txt"],"old");
  const draft = tools.close();
  assert.equal(draft.files["public.txt"],"new");
  assert.equal(draft.usage.denied,3);
  assert.equal(draft.usage.commands,6);
  await assert.rejects(send({op:"changes"}),/HELD/);
  await host.observeBrief(r,reservationId,{id:"one",outcome:"failed",hypothesis:r.next.hypothesis,escalated:false,evidence:"run"},
    {tokens:1,commands:draft.usage.commands,readBytes:draft.usage.readBytes,ms:1});
});
