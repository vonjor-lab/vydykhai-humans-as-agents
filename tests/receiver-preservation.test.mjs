import test from "node:test";
import assert from "node:assert/strict";
import {mkdtemp,realpath,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {openControlHost} from "../scripts/control-host.mjs";
import {sha256} from "../scripts/memory-brief.mjs";
import {assignment,dispositionFixture} from "./assignment-fixture.mjs";
import {graph,node} from "./adoption-fixture.mjs";

test("accepted receiver input is replayed across jobs, including a cold host",async t=>{
  const dir=await realpath(await mkdtemp(join(tmpdir(),"preserve-")));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  const open=()=>openControlHost(dir,{workspace:"lab",owner:"manager",executor:"owner",
    reviewer:"reviewer",policy:"1".repeat(64),allowanceJournal:"delta-v1"},{});
  await (await open()).initialize();
  const producer="ENT-QUOTE",input="ENT-DATA",consumer="ENT-DOWNSTREAM";
  const g=graph([node("MEM-UNIT","DECISION",input,"Preserve explicit units",{
    Verify:"case:unit after reopening","Source / checked":"public.json#unit"})]);
  let calls=0;
  async function run(mode) {
    const host=await open(), task=dispositionFixture();
    task.work="job-"+mode;
    task.candidate="candidate-"+mode;
    task.assignment=assignment(task);
    const {work,revision,candidate,authority,owner}=task;
    const identity={work,revision,candidate,authority};
    task.review={required:false,triggers:[],basis:"bounded work"};
    task.routing={boundary:"work-routing",work,revision,actor:owner,orchestrator:"manager",
      purpose:"show the unit",source:"contract",expectedOutput:"label",operation:"implement",evidenceNeed:"ready"};
    task.assignment.obligations=[{id:"output",state:"READY",owner,evidence:"contract"}];
    delete task.assignment.outcomes;
    task.budget.bounds=Object.fromEntries(["tokens","ms","commands","readBytes"].map(k=>
      [k,{limit:k==="tokens"?1000:5000,spent:10,next:k==="tokens"?100:900}]));
    const data=JSON.stringify({manual:mode==="input"?9:7});
    const edge={given:"legacy",expected:{[consumer]:mode==="weaken"?"0":"7"},
      caseRef:"public.json#unit",fixtureSha256:sha256(data)};
    if(mode==="unmark")delete edge.fixtureSha256;
    const contract={producer,input,signal:"scale",source:"public.json",given:"zero",expected:{[consumer]:"0"},
      control:"invalid",absent:{[consumer]:"reject"},edges:[edge]};
    const raw=JSON.stringify([contract]);
    const sources={"label.mjs":"copy","public.json":raw,"old.json":data};
    const registry={...identity,complete:true,source:"registry",files:["label.mjs"],modules:[
      {id:producer,outputs:[{input,consumers:[consumer],sources:[sha256(raw),sha256(data)],decision:"unit"}]},
      {id:consumer,outputs:[]}]};
    const observation={...identity,registry,roots:[producer],request:"quotation"};
    return host.runChange({task,graph:g,observation,sources},{
      authorize:async()=>true, discover:async()=>contract,
      worker:async(b,send)=>{
        calls++;
        if(!b.difference)await send({op:"edit",file:"label.mjs",before:"copy",after:mode==="loss"?"empty":"manual"});
        return {commands:2,readBytes:300,tokens:10,ms:20};
      },
      measure:async({given},{files,fixture,impact})=>{
        if(given!=="legacy")return {actual:given==="zero"?"0":"reject",evidence:"fresh run"};
        const row=JSON.parse(fixture);
        return {actual:String(row[files["label.mjs"]]??0),evidence:"receiver run",
          consumer:mode==="wrong-reader"?"another":consumer,inputSha256:mode==="wrong-input"?"0".repeat(64):sha256(fixture),
          candidate:mode==="stale"?"old":impact.candidate};
      },
      verify:async({impact})=>({registry,graph:g,candidate:impact.candidate,evidence:"independent read",
        checked:impact.affected,passed:mode!=="reject"})
    });
  }
  assert.equal((await run("reject")).productAccepted,false);
  assert.equal((await (await open()).snapshot()).receiverCases,undefined);
  assert.equal((await run("first")).productAccepted,true);
  const seen=calls;
  for(const mode of ["unmark","input","weaken"])assert.equal((await run(mode)).reason,"RESTORE_RECEIVER_CASE");
  assert.equal(calls,seen);
  for(const mode of ["loss","wrong-reader","wrong-input","stale"])assert.equal((await run(mode)).productAccepted,false);
  assert.equal((await run("reopen")).productAccepted,true);
  const saved=(await (await open()).snapshot()).receiverCases;
  assert.equal(Object.keys(saved).length,1);
  assert.doesNotMatch(JSON.stringify(saved),/manual|legacy|public|ENT-/);
});
