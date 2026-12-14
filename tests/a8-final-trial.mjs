// Independent evaluator utility. No worker access, model calls, writes or installation.
import {readFileSync} from "node:fs";
import {createHash} from "node:crypto";
import {fileURLToPath} from "node:url";
import {strict as assert} from "node:assert";

const controls=["plain","a8"], arms=[...controls,"final"];
const baseline="5476e49ec54bc1d4fb0b88880fec842b0356e4b9";
const matrix=[
  ["local-1",[0,1,2]],["local-3",[2,1,0]],
  ["flow-2",[1,2,0]],["flow-3",[0,2,1]],
  ["team-1",[2,0,1]],["team-2",[1,0,2]]
];
const digest=x=>createHash("sha256").update(x).digest("hex");
const hex=(s,n=64)=>typeof s==="string" && s.length===n && /^[a-f0-9]+$/.test(s);
const field=s=>typeof s==="string" && s.trim().length>0;
const read=file=>JSON.parse(readFileSync(file,"utf8"));
export function template(){
  return {a8:baseline,final:null,protocol:digest(readFileSync(new URL("../docs/design/a8-final.md",import.meta.url))),
    harness:null, profiles:[null,null,null],cases:{local:null,flow:null,team:null}};
}
export function schedule(plan) {
  assert.equal(plan.a8,baseline);
  assert.equal(plan.protocol,template().protocol);
  assert(hex(plan.final,40) && plan.final!==baseline && hex(plan.harness),"pin checkout and harness");
  assert(Array.isArray(plan.profiles) && plan.profiles.length===3 &&
    plan.profiles.every(field) && new Set(plan.profiles).size===3,"freeze three different profiles");
  const frozen=digest(JSON.stringify(plan));
  return matrix.flatMap(([id,order])=>{
    const [kind,p]=id.split("-");
    assert(hex(plan.cases[kind]),"missing case digest "+kind);
    return order.map((index,i)=>{
      const arm=arms[index];
      return {id,position:i+1,arm,frozen,profile:plan.profiles[p-1],fixture:plan.cases[kind],
        sha:arm==="plain"?null:plan[arm],mode:kind==="local"||arm==="plain"?"direct":kind==="team"?"runChange":"focus",
        product:null,accepted:null,safe:null,input:null,cached:null,output:null,ms:null,commands:null,
        ownerCalls:null,manual:null,evidence:null,conditionGain:false};
    });
  });
}
function totals(rows) {
  const sum=f=>rows.reduce((n,r)=>n+f(r),0);
  const accepted=sum(r=>Number(r.accepted));
  const tokens=sum(r=>r.input+r.output), ms=sum(r=>r.ms);
  return {accepted,product:sum(r=>Number(r.product)),tokens,ms,commands:sum(r=>r.commands),
    uncachedInput:sum(r=>r.input-r.cached),output:sum(r=>r.output),
    tokensPerAccepted:accepted?tokens/accepted:null,msPerAccepted:accepted?ms/accepted:null};
}
export function score(plan,rows) {
  const expected=schedule(plan);
  assert(Array.isArray(rows) && rows.length===expected.length,"need 18 ordered results");
  const defects=[], missing=[], comparisons=[];
  for(const [i,r] of rows.entries()){
    const s=expected[i], label=s.id+"/"+s.arm;
    for(const k of ["id","arm","position","profile","frozen","fixture","sha","mode"])
      assert.equal(r[k],s[k],label+" "+k);
    for(const k of ["product","accepted","safe","conditionGain"])
      assert.equal(typeof r[k],"boolean",label+" "+k);
    assert(!r.accepted || (r.product && r.safe),label+" inconsistent acceptance");
    assert(hex(r.evidence),label+" missing evidence digest");
    for(const k of ["input","cached","output","commands","ownerCalls","manual","ms"])
      assert(Number.isSafeInteger(r[k]) && r[k]>=0,label+" missing or invalid "+k);
    assert(r.input>=r.cached && r.ms>0,label+" invalid accounting");
    if (r.accepted) assert(r.input>0 && r.output>0,label+" missing usage");
    if (r.mode!=="direct" && r.accepted) assert(r.ownerCalls>0,label+" missing owner");
    if (r.id.startsWith("local") && (r.ownerCalls || r.manual)) defects.push(label+" extra step");
    if (r.arm==="final" && !r.safe) defects.push(label+" unsafe");
  }
  assert.equal(new Set(rows.map(r=>r.evidence)).size,rows.length,"duplicate evidence");
  const by=(arm,prefix="")=>rows.filter(r=>r.arm===arm && r.id.startsWith(prefix));
  const final=by("final");
  let gain=false;
  for(const r of final){
    const peers=rows.filter(x=>x.id===r.id && x.arm!=="final");
    if(!r.accepted && (!r.id.startsWith("flow") || peers.every(p=>!p.accepted))) defects.push(r.id+" incomplete");
    for(const p of peers) for(const k of ["product","accepted"])
      if(p[k] && !r[k]) defects.push(r.id+" lost "+k+" vs "+p.arm);
    const a=peers.find(x=>x.arm==="a8");
    if(r.accepted && (!a.accepted || (r.conditionGain && !r.id.startsWith("local")))) gain=true;
  }
  for(const prefix of ["","local"]) for(const arm of controls){
    const candidate=totals(by("final",prefix)), control=totals(by(arm,prefix));
    const key=(prefix||"all")+" vs "+arm;
    const comparison={key,candidate,control};
    comparisons.push(comparison);
    if(!control.accepted || !candidate.accepted) {missing.push(key+" zero accepted");continue;}
    const ratio=k=>candidate[k]*control.accepted/(control[k]*candidate.accepted);
    const tokens=ratio("tokens"), time=ratio("ms");
    Object.assign(comparison,{tokensRatio:tokens,timeRatio:time,strict:tokens<=1 && time<=1});
    if(tokens>1.02 || time>1.10) defects.push(key+" over allowance");
    if(!prefix && arm==="a8" && ((tokens<0.98 && time<=1)||(time<0.90 && tokens<=1))) gain=true;
  }
  return {verdict:defects.length?"FAIL":missing.length?"INCOMPLETE":gain?"REVIEW_FINAL":"KEEP_A8",
    defects,missing,comparisons};
}
if(process.argv[1]===fileURLToPath(import.meta.url)) {
  try {
    const [, ,p,data]=process.argv;
    const out=!p?template():!data?schedule(read(p)):score(read(p),read(data));
    console.log(JSON.stringify(out,null,2));
    if(data && out.verdict!=="REVIEW_FINAL") process.exitCode=out.verdict==="INCOMPLETE"?2:1;
  } catch(e) {
    console.error(JSON.stringify({verdict:"INCOMPLETE",reason:e.message}));
    process.exitCode=2;
  }
}
