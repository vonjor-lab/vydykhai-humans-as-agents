import {test} from "node:test";
import assert from "node:assert/strict";
import {freeze} from "./freeze.mjs";
import {score} from "../a8-final-trial.mjs";

test("freeze the candidate only after checking the filtered host inputs",()=>{
  const d="1".repeat(64),e="2".repeat(64);
  const a8="5476e49ec54bc1d4fb0b88880fec842b0356e4b9",final="8871516f7606e888c95ef4b549e0726ad2b0eef0";
  const harness={a8,final,adapter:d,judge:e,accounting:d,tools:e,profiles:["P1","P2","P3"]};
  const required={source:d,receiverContract:e,examples:d};
  const observed={...required};
  const run=()=>freeze(kind=>JSON.stringify(kind==="harness"?harness:{
    kind,snapshot:d,request:d,rights:d,oracle:d,baselineFailure:d,knownFixPass:e,required,observed
  }));
  const {plan,matrix}=run();
  assert.equal(matrix.length,18);
  assert.equal(matrix.filter(r=>r.sha===final).length,6);
  assert.throws(()=>score(plan,matrix)); // a schedule is not an observed trial
  delete observed.examples;
  assert.throws(run,/incomplete host inputs/);
  observed.examples=d;
  observed.receiverContract=d;
  assert.throws(run,/incomplete host inputs/);
  observed.receiverContract=e;
  harness.final=a8;
  assert.throws(run,/wrong source pair/);
});
