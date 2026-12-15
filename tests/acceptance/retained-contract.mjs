// One cold, isolated host invocation. No caller-supplied memory or live project.
import {openControlHost} from "../../scripts/control-host.mjs";
import {sha256} from "../../scripts/memory-brief.mjs";
import {dispositionFixture,assignment} from "../assignment-fixture.mjs";
import {graph,node} from "../adoption-fixture.mjs";

const [, ,dir,mode] = process.argv;
const host = await openControlHost(dir,{workspace:"lab",owner:"manager",executor:"owner",reviewer:"reviewer",
  policy:"1".repeat(64),allowanceJournal:"delta-v1"},{});
if (mode==="first") await host.initialize();
const task=dispositionFixture();
task.work="work-"+mode;
task.candidate="candidate-"+mode;
task.assignment=assignment(task);
const {work,revision,candidate,authority,owner}=task;
const identity={work,revision,candidate,authority};
task.review={required:false,triggers:[],basis:"bounded work"};
task.routing={boundary:"work-routing",work,revision,actor:owner,orchestrator:"manager",purpose:"render the public label",
  source:"contract",expectedOutput:"label",operation:"implement",evidenceNeed:"ready"};
task.assignment.obligations=[{id:"output",state:"READY",owner,evidence:"contract"}];
delete task.assignment.outcomes;
task.budget.bounds=Object.fromEntries(["tokens","ms","commands","readBytes"].map(k=>
  [k,{limit:k==="tokens"?1000:5000,spent:10,next:k==="tokens"?100:900}]));
const producer="ENT-QUOTE",input="ENT-DATA",consumer=mode==="reader"?"ENT-VIEW":"ENT-DOWNSTREAM";
const rule=node("MEM-UNIT","DECISION",input,"Keep the inherited unit",{
  Verify:"case:unit after reopening","Source / checked":"public.json#unit"});
const g=graph([rule]).replaceAll("ENT-DOWNSTREAM",consumer);
const unit=mode==="revision" || mode==="stale"?"revised":"inherit";
const contract={producer,input,signal:"scale",source:"public.json",given:"zero",expected:{[consumer]:"0"},
  control:"invalid",absent:{[consumer]:"reject"},edges:[{given:"missing",expected:{[consumer]:unit},caseRef:"public.json#unit"}]};
const raw=JSON.stringify([contract]);
const spec=mode==="spec"?"new rule":"original rule";
const refs=mode==="labels"?["public.json","spec.md"]:[sha256(mode==="stale"?raw.replace("revised","inherit"):raw),sha256(spec)];
const registry={...identity,complete:true,source:"integration registry",files:["label.mjs"],
  modules:[{id:producer,outputs:[{input,consumers:[consumer],sources:refs,decision:"unit"}]},{id:consumer,outputs:[]}]};
const observation={...identity,registry,roots:[producer],request:"quotation"};
const sources={"label.mjs":"copy","panel.ts":"import './label.mjs'","public.json":raw,"spec.md":spec};
if (mode==="missing") delete sources["spec.md"];
let discover=0,measure=0,verify=0,workers=0;
const result=await host.runChange({task,graph:g,observation,sources},{
  authorize:async()=>true,
  discover:["restart","missing","stale","labels"].includes(mode)?undefined:async()=>{
    discover++;
    return mode==="substitute"?{...contract,signal:"other"}:contract;
  },
  worker:async(b,send)=>{
    workers++;
    if (!b.difference) await send({op:"edit",file:"label.mjs",before:"copy",after:mode==="guess"?"0":unit});
    return {commands:2,readBytes:300,tokens:10,ms:20};
  },
  measure:async({given},{files})=>{
    measure++;
    return {actual:given==="zero"?"0":given==="invalid"?"reject":files["label.mjs"],evidence:"fresh run"};
  },
  verify:async({impact})=>{
    verify++;
    const current=structuredClone(registry);
    if (mode==="drift") current.modules[0].outputs[0].sources[0]=sha256("changed again");
    return {registry:current,graph:g,passed:mode!=="private-fail",checked:impact.affected,
      candidate:impact.candidate,evidence:"independent read"};
  }
});
console.log(JSON.stringify({accepted:result.productAccepted,discover,measure,verify,workers,
  learned:result.learned,reused:result.reused,reason:result.reason,index:(await host.snapshot()).prepared}));
