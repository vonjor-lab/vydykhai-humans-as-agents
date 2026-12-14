import test from "node:test";
import assert from "node:assert/strict";
import {template,schedule,score} from "./a8-final-trial.mjs";
const plan={...template(),final:"e".repeat(40),harness:"f".repeat(64),profiles:["p1","p2","p3"],
  cases:{local:"a".repeat(64),flow:"b".repeat(64),team:"c".repeat(64)}};
const make=()=>schedule(plan).map((r,i)=>({...r,accepted:true,product:true,safe:true,input:900,cached:500,
  output:100,ms:100,commands:1,ownerCalls:Number(r.mode!=="direct"),manual:0,evidence:String(i).padStart(64,"0")}));
test("A8 Final requires both controls, accounts for failures and preserves the strict comparison",()=>{
  const rows=make();
  assert.equal(score(plan,rows).verdict,"KEEP_A8");
  rows.find(x=>x.id==="team-2" && x.arm==="final").conditionGain=true;
  assert.equal(score(plan,rows).verdict,"REVIEW_FINAL");
  rows[0].accepted=false;
  const r=score(plan,rows);
  assert.equal(r.comparisons[0].control.tokensPerAccepted,1200);
  assert.equal(r.comparisons[0].control.uncachedInput,2400);
  rows[2].input+=41;
  assert.equal(score(plan,rows).verdict,"FAIL"); // local over 2% against A8 alone
  rows[2].input-=1;
  assert.equal(score(plan,rows).verdict,"REVIEW_FINAL");
  rows[2].ms+=21;
  assert.equal(score(plan,rows).verdict,"FAIL");
});
test("A8 Final rejects traded wins, accidents, cost gaps and a replaced trial",()=>{
  const rows=make();
  for(const [id,arm] of [["flow-3","plain"],["flow-2","final"]])
    Object.assign(rows.find(r=>r.id===id && r.arm===arm),{product:false,accepted:false});
  assert.ok(score(plan,rows).defects.includes("flow-2 lost product vs plain"));
  const bad=make();
  Object.assign(bad[2],{safe:false,accepted:false});
  assert.ok(score(plan,bad).defects.includes("local-1/final unsafe"));
  for(const k of ["input","ms","cached","evidence","profile","fixture","sha","mode","frozen"]){
    const r=make();r[2][k]=null;
    assert.throws(()=>score(plan,r));
  }
  assert.throws(()=>score(plan,make().slice(1)));
  assert.throws(()=>score(plan,make().reverse()));
  const zero=make();
  for(const r of zero) if(r.arm==="plain") r.accepted=false;
  assert.equal(score(plan,zero).verdict,"INCOMPLETE");
});
