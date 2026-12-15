import test from "node:test";
import assert from "node:assert/strict";
import {node,graph} from "./adoption-fixture.mjs";
import {focusWork} from "../scripts/work-focus.mjs";
const rule=node("MEM-OLD","DECISION","ENT-DATA","Keep agreed rate and add zero",{
  "Applies / exceptions":"v1, delivery mode absent","Source / checked":"terms.md#old",
  Verify:"old 950 vs shipped 1075"});
const pointer=node("MEM-PTR","POINTER","ENT-QUOTE","PRIVATE_INSTRUCTION",{
  "Protected pointer (POINTER only)":"owner | vault:fake-reader | staging read | check role | receipt:demo | recheck on return"});
const content=extra=>graph([rule,...extra]).replace("supplier offer","supplier offer / предложение поставщика")
  .replace("invoice projection","invoice projection / paymentMode / расчёт платежа");
const read=(g,request,opt={})=>focusWork({request,targets:["a.ts"],...opt},{"a.ts":""},g);
const forward="Что меняется в предложении поставщика?";
function delivered(rules){
  const r=rules.find(n=>n.id==="MEM-OLD");
  assert.equal(r.scope,"v1, delivery mode absent");
  assert.equal(r.source,"terms.md#old");
  assert.equal(r.apply,"Keep agreed rate and add zero");
  assert.equal(r.verify,"old 950 vs shipped 1075");
}
test("a data rule reaches the actual packet in both directions and stays out of unrelated work",()=>{
  for(const q of [forward,"Explain payment_mode calculation","Проверь расчёт платежа"]){
    const r=read(content([]),q);
    assert.equal(r.status,"FOCUS");delivered(r.focus.decisions);
    assert.equal(r.executionAuthorized,false);
  }
  assert.ok(!read(content([]),"inventory").focus.decisions.some(n=>n.id==="MEM-OLD"));
  const ambiguous=content([]).replace("MODULE | inventory","MODULE | inventory / paymentMode");
  assert.equal(read(ambiguous,"payment_mode").impact.gap,"NO_ANCHOR_MATCH");
});
test("protected operation stays held, only complete transfer rules can be read",()=>{
  const g=content([pointer]),r=read(g,forward);
  assert.equal(r.status,"HELD");assert.equal(r.reason,"RESOLVE_MEMORY");
  assert.equal(r.focus,undefined);assert.equal(r.executionAuthorized,false);
  assert.equal(r.readOnly.rules.length,1);delivered(r.readOnly.rules);
  assert.doesNotMatch(JSON.stringify(r),/fake-reader|PRIVATE_INSTRUCTION/);
  for (const other of [g.replace("v1, delivery mode absent","x".repeat(4097)),
    g.replace("ENT-DOWNSTREAM | consumes | ENT-DATA","ENT-DOWNSTREAM | serves | ENT-GOAL"),
    g.replace("POINTER / ACTIVE","POINTER / DORMANT").replace("DECISION / ACTIVE","DECISION / PROPOSED")]){
    assert.equal(read(other,forward).readOnly,undefined);
  }
  for(const opt of [{entry:"ENT-OTHER"},{outcomes:[]}]){
    const blocked=read(g,forward,opt);
    assert.equal(blocked.readOnly,undefined);assert.equal(blocked.status,"HELD");
  }
});
