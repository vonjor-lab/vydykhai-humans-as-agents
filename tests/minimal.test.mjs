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
