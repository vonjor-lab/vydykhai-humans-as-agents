import test from "node:test";
import assert from "node:assert/strict";
import {spawnSync} from "node:child_process";
import {fileURLToPath} from "node:url";
import {mkdtempSync,writeFileSync,readFileSync,rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {graph,node,fixtureRanges} from "./adoption-fixture.mjs";
import {knowledge,memoryHealth,reviewInventory,recheck} from "../scripts/memory-review.mjs";
import {deriveMemoryRoute} from "../scripts/memory-route.mjs";
import {focusWork,inspectChange} from "../scripts/work-focus.mjs";
import {sha256} from "../scripts/memory-brief.mjs";

const checks=[
  {request:"quotation",required:["MEM-RATE"]},
  {request:"inventory",required:["MEM-GOAL"]},
  {request:"supplier offer",required:["MEM-DOWNSTREAM"],transfers:[["ENT-QUOTE","ENT-DATA","ENT-DOWNSTREAM"]]},
  {request:"invoice projection",required:["MEM-DOWNSTREAM"]}
];
function source(){
  let i=0;
  return graph().replaceAll("| fixture | declared route",()=>"| "+checks[i++].request+" | declared route");
}
const apply="Missing stays absent. Preserve an explicit zero.";
const verify="Compare {}, 0 and 4 after reopening";
const change={expectation:0,because:"Keep agreed behavior",source:["public contract","v2"]};
const review={ranges:[...fixtureRanges,change.source],expectations:[["dispatch label","ENT-QUOTE",apply,verify]],
  basis:[[0,["public.md"]]]};
function lab(t){
  const cwd=mkdtempSync(join(tmpdir(),"vdhi-focus-"));
  t.after(()=>rmSync(cwd,{recursive:true,force:true}));
  const cli=(args,code=0,input,approval="")=>{
    const p=spawnSync(process.execPath,[fileURLToPath(new URL("../scripts/vydykhai.mjs",import.meta.url)),...args],
      {cwd,encoding:"utf8",input:input&&JSON.stringify(input),env:{HOME:cwd,PATH:process.env.PATH,VYDYKHAI_ACCEPTED_REVIEW:approval}});
    assert.equal(p.status,code,p.stderr+p.stdout.slice(0,320));
    return JSON.parse(p.stdout);
  };
  return {cli,put:(name,s)=>writeFileSync(join(cwd,name),s),get:name=>readFileSync(join(cwd,name),"utf8")};
}

test("Focus replays the same independent cases, keeps a damaged ledger historical and checks the live copy",t=>{
  const {cli,put,get}=lab(t);
  const seed=source(), old=seed.replace("ENT-QUOTE | MEM-RATE | COVERED","ENT-QUOTE | none | COVERED");
  const audit=["memory-recall","--audit","--graph"], map=["memory-recall","--map","--graph"];
  put("old.md",old);put("copy.md",seed);put("public.md","one");
  assert.equal(cli([...map,"old.md","--request","quotation"],1).code,"MEMORY_GRAPH_INVALID");
  const args=[...audit,"copy.md","--candidate","draft.md"];
  const input={graphSha256:sha256(seed),checks,changes:[change],review};
  assert.equal(cli(args,1,{...input,changes:[{...change,apply:"new"}]}).code,"CHECK_EXPECTATION");
  assert.equal(cli(args,1,{...input,checks:[{request:"unknown"}]}).code,"CONFIRM_PROBE");
  const draft=cli(args,0,input);
  assert.equal(draft.bound,4);
  assert.equal(draft.review.status,"READY_FOR_REVIEW");
  assert.equal(draft.review.semanticTruth,"NOT_VERIFIED");
  const after=get("draft.md");
  assert.equal(memoryHealth(after).status,"PROBES_MATCH");
  assert.equal(cli([...audit,"draft.md","--candidate","again.md"],0,
    {...input,graphSha256:sha256(after)}).status,"NO_CHANGE");
  const compare=[...audit,"old.md","--against","draft.md"];
  const result=cli(compare,0,review);
  assert.deepEqual(result.previousUncovered,["MEM-RATE"]);
  assert.equal(result.previousSha256,sha256(old));
  assert.equal(result.graphSha256,sha256(after));
  assert.equal(result.status,"READY_FOR_REVIEW");
  assert.equal(get("old.md"),old);
  assert.equal(get("copy.md"),seed);
  const approved=JSON.stringify(result);
  const lookup=[...map,"draft.md","--request","dispatch label"];
  const read=cli(lookup,0,null,approved);
  assert.deepEqual(read.reuseFacts,draft.ids);
  assert.ok(read.decisions.some(n=>n.apply===apply && n.verify===verify));
  put("public.md","two");
  assert.equal(cli(lookup,2,null,approved).next,"REVIEW_CHANGED_FACT");
  put("old.md",old.replace("Declared nodes: 4","Declared nodes: 9"));
  assert.equal(cli(compare,1,review).code,"MEMORY_GRAPH_INVALID");
  put("old.md",old);
  put("draft.md",after.replace("MEM-RATE | COVERED","none | COVERED"));
  assert.equal(cli(compare,1,review).code,"MEMORY_GRAPH_INVALID");
  put("draft.md",after.replace("MEM-RATE | COVERED","MEM-RATE | EVIDENCE_ONLY"));
  assert.ok(cli(compare,2,review).issues.some(i=>i.reason==="UNCOVERED_HISTORY"));
  put("draft.md",after.replace(apply,"Use the computed value instead."));
  assert.ok(cli(compare,2,review).issues.some(i=>i.reason==="CHECK_MEANING"));
  put("draft.md",after);
  assert.ok(cli(compare,2,{...review,ranges:fixtureRanges}).issues.some(i=>i.reason==="UNCHECKED_SOURCE"));
});

test("Focus compact map retains every operative value and withholds unresolved packets",()=>{
  const text=graph([node("MEM-SHARED","REQUIREMENT","ENT-QUOTE",apply,{"Owner gate":"owner",
    "Return / close when":"each activation",Verify:verify})]);
  const route=deriveMemoryRoute(text,"quotation",{impact:true});
  for (const n of route.items) n.because="Long motivation ".repeat(110);
  const view=knowledge(route,{reuseFacts:["MEM-SHARED"]});
  assert.equal(view.status,"RECALL_CANDIDATE");
  assert.ok(Buffer.byteLength(JSON.stringify(view))<=4096);
  assert.deepEqual(view.rules,route.items.map(n=>n.id));
  assert.equal(view.executionAuthorized,false);
  assert.equal(view.navigationOnly,true);
  assert.deepEqual(view.fields,["about","scope","apply","avoid","verify","ownerGate","returnWhen"]);
  for (const n of route.items) assert.deepEqual(view.rows[n.id],view.fields.map(k=>n[k]));
  assert.equal(knowledge(route,{changed:["MEM-SHARED"]}).rows,undefined);
  assert.equal(knowledge({...route,navigationCandidates:[{id:"pending"}]}).rows,undefined);
  route.items[0].protectedPointer="secret reference";
  assert.equal(knowledge(route).rows,undefined);
  delete route.items[0].protectedPointer;
  route.items[0].apply="Я".repeat(3000);
  const held=knowledge(route);
  assert.equal(held.reason,"PACKET_BYTES");
  assert.equal(held.rows,undefined);
  assert.equal(held.status,"NEEDS_DISCOVERY");
});

test("Focus separates a known term from its activation without removing or replaying a gate",async t=>{
  const {cli,put,get}=lab(t);
  const seed=source();
  put("g",seed);
  cli(["memory-recall","--audit","--graph","g","--candidate","base"],0,{graphSha256:sha256(seed),checks});
  const base=get("base");
  const gated=base
    .replace("Owner gate: none\n- Return / close when: NOT_REQUIRED\n- Relations: about -> ENT-DOWNSTREAM",
      "Owner gate: customer\n- Return / close when: explicit request\n- Relations: about -> ENT-DOWNSTREAM");
  assert.notEqual(gated,base);
  const inventory={ranges:fixtureRanges,expectations:[["quotation","ENT-DOWNSTREAM","Keep stable quote ids","public consumer result"]],basis:review.basis};
  const files=async()=>({"public.md":"rule"});
  const issued=await reviewInventory(base,gated,inventory,files);
  assert.equal(issued.status,"READY_FOR_REVIEW");
  const lookup=async graph=>{
    const r=deriveMemoryRoute(graph,"quotation",{impact:true});
    return knowledge(r,await recheck(r,graph,JSON.stringify(issued),files));
  };
  const initial=await lookup(gated);
  assert.deepEqual(initial.reuseFacts,["MEM-DOWNSTREAM"]);
  assert.equal(initial.decisions.find(n=>n.id==="MEM-DOWNSTREAM").ownerGate,"customer");
  assert.ok(initial.decisions.some(n=>n.id==="MEM-RETURN" && n.ownerGate==="owner"));
  assert.equal(initial.executionAuthorized,false);
  assert.equal((await lookup(gated.replace("explicit request","new gate"))).next,"REVIEW_CHANGED_FACT");
  const changed=await lookup(gated.replace("Obtain approval before changing the discount policy","Wait for a new decision"));
  assert.deepEqual(changed.reuseFacts,initial.reuseFacts);
  assert.ok(changed.decisions.some(n=>n.apply==="Wait for a new decision"));
  const pending={...inventory,expectations:[["quotation","ENT-QUOTE","Obtain approval before changing the discount policy","public consumer result"]]};
  assert.equal((await reviewInventory(base,gated,pending,files)).status,"BLOCKED");
});

test("Focus orders nearby readers ahead of distant ones. The full proof includes removed and new links",()=>{
  const f={"root.ts":"export const a=0","z.ts":"import './root'","a.ts":"import './z'"};
  const spec={targets:["root.ts"],request:"update"};
  assert.deepEqual(focusWork(spec,f).focus.verify,["z.ts","a.ts"]);
  for (let i=0;i<10;i++) f["d"+i+".ts"]="import './a'";
  const after={...f,"z.ts":"","new.ts":"import './root'"};
  const targets=["root.ts","new.ts","z.ts"];
  const ranked=focusWork({...spec,targets},after,undefined,f);
  const original=inspectChange(f,after,targets);
  assert.equal(ranked.focus.verify.first[0],"a.ts");
  assert.equal(ranked.focus.verify.count,11);
  assert.deepEqual([...ranked.impact.affected].sort(),original.affected);
  assert.equal(ranked.impact.candidate,original.candidate);
  assert.equal(ranked.productAccepted,false);
});
