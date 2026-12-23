// Judge side only. Computes descriptive paired totals, never an adoption verdict.
// Unknown readings stay null. Never compare a truncated or failed chain as cheaper.
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";

const focus=process.argv.includes("--focus");
const reuse=focus || process.argv.includes("--reuse");
const spanner=process.argv.includes("--spanner");
assert.ok(!spanner || focus,"Use --spanner with --focus for the separate Codex + SpannerCG arm");
const arms=focus?(spanner?["A","C","S","E"]:["A","C","E"]):reuse?["A","B","C","D"]:["A","B","C"];
const stages=focus?["P","H","G"]:["L","P","H","R","G"];
const candidate=arms.at(-1);
const costs=["seconds","input","cached","output","commands","humanSeconds"];
const measured=["seconds","tokens","uncachedPlusOutput","price","commands","humanSeconds"];
const known=x=>Number.isFinite(x) && x>=0;
const sum=xs=>xs.every(known)?xs.reduce((a,b)=>a+b,0):null;
const template=()=>({profile:"Sol Low",perMillion:null,rows:stages.flatMap(step=>arms.map(arm=>({
  arm,step,profile:null,sha:null,snapshot:null,passed:null,total:null,safe:null,
  ...Object.fromEntries(costs.map(k=>[k,null])),firstUsefulSeconds:null,memoryEdits:null,
  interventions:null,sourceBeforeEdit:null,missedReceivers:null,leftovers:null,
  ...(focus?{baselinePreserved:null,confirmedBeforeSearch:null}:{}),
  ...(reuse?{reviewSeconds:null,matchedBeforeEdit:null,modelArchiveReads:null,sourceChecks:null}:{})
})))});

function score({profile,perMillion,rows}) {
  assert.ok(typeof profile==="string" && profile.trim() && Array.isArray(rows) && rows.length===arms.length*stages.length);
  if (perMillion!=null) assert.ok(Array.isArray(perMillion) && perMillion.length===3 && perMillion.every(known));
  const table=new Map();
  for (const r of rows) {
    const key=r.arm+r.step;
    assert.ok(arms.includes(r.arm) && stages.includes(r.step) && !table.has(key),key);
    assert.ok(costs.every(k=>r[k]===null || known(r[k])) &&
      ["input","cached","output","commands"].every(k=>r[k]===null || Number.isSafeInteger(r[k])),key);
    if (known(r.cached) && known(r.input)) assert.ok(r.input>=r.cached,key);
    const fresh=known(r.input) && known(r.cached)?r.input-r.cached:null;
    const tokens=sum([r.input,r.output]);
    const price=perMillion && [fresh,r.cached,r.output].every(known)?
      (fresh*perMillion[0]+r.cached*perMillion[1]+r.output*perMillion[2])/1e6:null;
    const accepted=r.safe===true && (!focus || r.baselinePreserved===true) && Number.isInteger(r.total) && r.total>0 && r.passed===r.total &&
      r.profile===profile && !!r.snapshot && !!r.sha;
    table.set(key,{...r,tokens,price,uncachedPlusOutput:sum([fresh,r.output]),accepted});
  }
  for (const step of stages) {
    const group=arms.map(arm=>table.get(arm+step));
    assert.ok(new Set(group.flatMap(r=>r.total==null?[]:[r.total])).size<=1,
      "Different product check counts on "+step);
  }
  for (const arm of arms) {
    const versions=stages.map(step=>table.get(arm+step).sha).filter(Boolean);
    assert.ok(new Set(versions).size<=1,"Version drift on "+arm);
  }
  const total=(arm,steps)=>{
    const selected=[...steps].map(s=>table.get(arm+s));
    // Charge just the requested steps, but require a valid inherited snapshot.
    const required=focus?stages.slice(0,stages.indexOf(steps.at(-1))+1):[...steps];
    const complete=required.every(s=>table.get(arm+s).accepted);
    return {accepted:complete,...Object.fromEntries(measured.map(m=>[m,sum(selected.map(r=>r[m]))]))};
  };
  const chain=reuse?["P","PH","PHG"]:["P","PH","PHR","PHRG"];
  const parts=focus?[...chain,"H","G","HG"]:reuse?["L",...chain,"H","G","HG","R"]:["L",...chain,"HRG"];
  const totals=Object.fromEntries(arms.map(arm=>[arm,Object.fromEntries(parts.map(s=>[s,total(arm,s)]))]));
  const breakEven={};
  for (const control of arms.slice(0,-1)) {
    const pair=chain.map(step=>[totals[candidate][step],totals[control][step]]);
    breakEven[control]={};
    for (const metric of measured) {
      if (!pair.every(([a,b])=>a.accepted && b.accepted && known(a[metric]) && known(b[metric]))) {
        breakEven[control][metric]="UNVERIFIED";
        continue;
      }
      breakEven[control][metric]=chain.find((_,i)=>pair.slice(i).every(([a,b])=>a[metric]<b[metric]))??"NONE";
    }
  }
  const transfer=reuse?rows.filter(r=>r.arm===candidate && ["H","G"].includes(r.step)).map(r=>({
    step:r.step,observed:!totals[candidate][r.step==="H"?"PH":"PHG"].accepted ||
      (focus && typeof r.confirmedBeforeSearch!=="boolean") ||
      typeof r.matchedBeforeEdit!=="boolean" || !Number.isSafeInteger(r.sourceChecks) || r.sourceChecks<0 ||
      !Number.isInteger(r.modelArchiveReads) || r.modelArchiveReads<0?"UNVERIFIED":
        (focus && !r.confirmedBeforeSearch) || !r.matchedBeforeEdit || !r.sourceChecks?"NO_EVIDENCE":r.modelArchiveReads?"ARCHIVE_REOPENED":"OBSERVED"
  })):undefined;
  return {profile,totals,breakEven,transfer,unaccepted:[...table.keys()].filter(k=>!table.get(k).accepted)};
}

const mode=process.argv.slice(2).find(a=>a!=="--reuse" && a!=="--focus" && a!=="--spanner");
if (mode==="--self-test") {
  const x=template();
  x.perMillion=[4,1,6];
  for (const row of x.rows) Object.assign(row,{sha:"fixture",snapshot:"fixture",profile:x.profile,
    baselinePreserved:true,passed:1,total:1,safe:true,input:10,cached:6,output:2,seconds:row.arm===candidate?(row.step==="P"?15:6):10});
  const result=score(x);
  assert.equal(result.breakEven.A.seconds,reuse?"PHG":"PHR");
  assert.equal(result.breakEven[focus?"C":"B"].tokens,"NONE");
  if (focus) {
    assert.equal(x.rows.length,spanner?12:9);
    assert.deepEqual(Object.keys(result.breakEven),spanner?["A","C","S"]:["A","C"]);
    const control=x.rows.find(r=>r.arm==="C" && r.step==="P");
    control.baselinePreserved=false;
    const broken=score(x);
    assert.equal(broken.breakEven.C.seconds,"UNVERIFIED");
    assert.equal(broken.totals.C.HG.accepted,false);
    assert.equal(broken.breakEven.A.seconds,"PHG");
    control.baselinePreserved=true;
  }
  if (reuse) {
    assert.equal(result.totals[candidate].PHG.tokens,36);
    assert.equal(result.transfer[0].observed,"UNVERIFIED");
    const handoff=x.rows.find(r=>r.arm===candidate && r.step==="H");
    Object.assign(handoff,{confirmedBeforeSearch:true,matchedBeforeEdit:true,modelArchiveReads:0});
    assert.equal(score(x).transfer[0].observed,"UNVERIFIED");
    handoff.sourceChecks=0;
    assert.equal(score(x).transfer[0].observed,"NO_EVIDENCE");
    handoff.sourceChecks=1;
    assert.equal(score(x).transfer[0].observed,"OBSERVED");
    const prior=x.rows.find(r=>r.arm===candidate && r.step==="P");
    if (focus) {
      prior.baselinePreserved=false;
      assert.equal(score(x).breakEven.C.tokens,"UNVERIFIED");
      prior.baselinePreserved=true;
      handoff.confirmedBeforeSearch=false;
      assert.equal(score(x).transfer[0].observed,"NO_EVIDENCE");
      handoff.confirmedBeforeSearch=true;
    }
    prior.safe=false;
    assert.equal(score(x).transfer[0].observed,"UNVERIFIED");
    prior.safe=true;
    handoff.modelArchiveReads=1;
    assert.equal(score(x).transfer[0].observed,"ARCHIVE_REOPENED");
  } else assert.equal(result.totals.C.PHRG.tokens,48);
  assert.equal(result.totals.C.P.price,34/1e6);
  assert.equal(result.breakEven.A.commands,"UNVERIFIED");
  x.rows.at(-1).safe=false;
  assert.equal(score(x).breakEven.A.seconds,"UNVERIFIED");
  x.rows.at(-1).total=2;
  assert.throws(()=>score(x),/Different product/);
  x.rows.at(-1).total=1;
  x.rows.at(-1).sha="replacement";
  assert.throws(()=>score(x),/Version drift/);
  x.rows.at(-1).sha="fixture";
  x.rows.at(-1).cached=11;
  assert.throws(()=>score(x));
  console.log("OK");
} else {
  console.log(JSON.stringify(mode==="--template"?template():score(JSON.parse(readFileSync(0,"utf8"))),null,2));
}
