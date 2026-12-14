// Synthetic offline data only. Call a fresh CLI with an empty home for each observation.
import assert from "node:assert/strict";
import test from "node:test";
import {spawnSync} from "node:child_process";
import {mkdtempSync,readFileSync,writeFileSync,rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join,resolve} from "node:path";
import {fileURLToPath} from "node:url";
const root=resolve(process.env.KIT_UNDER_TEST || fileURLToPath(new URL("../../",import.meta.url)));
const cli=join(root,"scripts/vydykhai.mjs");

function node(id, type, about, apply, extra = {}) {
  const f = {"Type / status": `${type} / ACTIVE`, About: about, "Recall when": "before modifying import policy",
    Because: "Preserve accepted behavior", Apply: apply, Avoid: "copying the algorithm",
    Verify: "public consumer result", "Applies / exceptions": "declared capability",
    "Owner gate": type === "COMMITMENT" ? "owner" : "none",
    "Return / close when": type === "COMMITMENT" ? "before modifying import policy" : "NOT_REQUIRED",
    Relations: `about -> ${about}`, "Source / checked": "accepted decision / revision-2", ...extra};
  return `### ${id} - ${id}\n` + Object.entries(f).map(([k,v]) => `- ${k}: ${v}`).join("\n");
}
function graph(extraNodes = []) {
  const nodes = [node("MEM-GOAL", "INVARIANT", "ENT-GOAL", "Keep owner isolation"),
    node("MEM-RULE", "DECISION", "ENT-CATALOG", "Keep explicit zero prices separate from missing prices"),
    node("MEM-RETURN", "COMMITMENT", "ENT-CATALOG", "Obtain approval before changing the import policy"),
    node("MEM-DOWNSTREAM", "REQUIREMENT", "ENT-CARD", "Keep stable catalogue ids"), ...extraNodes];
  return `<!-- vydykhai:project-memory-graph v4 -->
Watermark: event-2
Operating Brief: accepted-brief
Source ledger: this graph
Declared anchors: 5
Declared routes: 4
Declared nodes: ${nodes.length}
Last compaction: none
Last retrieval check: synthetic structural fixture, not inference
## Anchor Index
| ID | Kind | Canonical name / real-world aliases | Scope / identity | Documentation / implementation | Source / checked |
| --- | --- | --- | --- | --- | --- |
| ENT-GOAL | OUTCOME | approved catalogue | project | NOT_REQUIRED: outcome | brief / revision-1 |
| ENT-CATALOG | MODULE | каталог товаров / список товаров | catalogue | contract: public/catalogue.md; implementation: private/catalogue/ | design / revision-2 |
| ENT-DATA | ARTIFACT | строка товара | catalogue output | public example | result / revision-2 |
| ENT-CARD | MODULE | публичная витрина | downstream | contract: public/card.md; implementation: private/card/ | design / revision-1 |
| ENT-OTHER | MODULE | inventory | unrelated | contract: public/inventory.md; implementation: private/inventory/ | design / revision-1 |
## Entity Routes
| From | Relation | To | Applies / qualification | Source / checked |
| --- | --- | --- | --- | --- |
| ENT-CATALOG | serves | ENT-GOAL | purpose | brief / revision-1 |
| ENT-CATALOG | produces | ENT-DATA | output | contract / revision-2 |
| ENT-CARD | consumes | ENT-DATA | downstream | contract / revision-1 |
| ENT-OTHER | serves | ENT-GOAL | independent | brief / revision-1 |
## Current Memory Nodes
${nodes.join("\n")}
## Source Coverage Ledger
| Source / participant | Range / revision | Anchors | Current nodes | Coverage | Gap / supersession | Checked |
| --- | --- | --- | --- | --- | --- | --- |
${nodes.map((n,i) => `| decision-${i} | revision-2 | ${n.match(/^- About: (.*)$/m)[1]} | ${n.match(/^### (MEM-\S+)/)[1]} | COVERED | none | fixture reviewer |`).join("\n")}
| artifact | revision-2 | ENT-DATA | none | EVIDENCE_ONLY | output fixture | fixture reviewer |
| inventory | revision-1 | ENT-OTHER | none | EVIDENCE_ONLY | independent fixture | fixture reviewer |
## Pending Memory Events
| Event | Trigger | Before / Now / Why | Anchors | Miss | Action | Source | State |
| --- | --- | --- | --- | --- | --- | --- | --- |
## Live Retrieval Probes
| Slot | Raw trigger | Expected route | Observed evidence | Result / checked | Regression source |
| --- | --- | --- | --- | --- | --- |
${["CURRENT", "NEXT", "CROSS_DOMAIN", "PRIOR_MISS"].map(x=>`| ${x} | fixture | declared route | structural fixture | PASS / fixture | source |`).join("\n")}
## Legacy Source Map
| Previous id or artifact | Current anchor/node(s) | Coverage | Recall / action check |
| --- | --- | --- | --- |
<!-- vydykhai:project-memory-graph:end -->
`;
}
const access=(env)=>node("MEM-"+env,"POINTER","ENT-CATALOG","Use owner review",{
  "Protected pointer (POINTER only)":`fixture owner | vault:fake-${env} | ${env} read | confirm known item | prior simulation | recheck on return`
});
const read="Открой список товаров на стенде";
const change="Пополни каталог товаров на стенде";
const request="Обнови каталог товаров и проверь новую цену";
const transfer=["ENT-CATALOG","ENT-DATA","ENT-CARD"];

function cold(g,query,focus=false) {
  const cwd=mkdtempSync(join(tmpdir(),"vdhi-cold-"));
  try {
    writeFileSync(join(cwd,"memory.md"),g);
    writeFileSync(join(cwd,"catalogue.js"),"export const price=0;");
    const args=focus?["work","--focus"]:["memory-recall","--audit","--graph","memory.md"];
    const input=focus?{request:query,targets:["catalogue.js"],graph:"memory.md"}:{checks:[query]};
    const p=spawnSync(process.execPath,[cli,...args],{cwd,encoding:"utf8",input:JSON.stringify(input),
      timeout:15000,env:{HOME:cwd,TMPDIR:cwd,LANG:"C.UTF-8"}});
    assert.equal(readFileSync(join(cwd,"memory.md"),"utf8"),g);
    assert.ok(!/vault:fake|prior simulation|fixture owner|private-sentinel/.test(p.stdout+p.stderr),"unexpected disclosure");
    assert.ok([0,1,2].includes(p.status),"CLI interrupted");
    const result=JSON.parse(p.stdout);
    if(focus) {
      assert.equal(result.executionAuthorized,false);
      assert.equal(result.productAccepted,false);
    } else {
      assert.equal(result.admission,"NOT_GRANTED");
      assert.equal(p.status,({EXPECTED_LINKS_FOUND:0,NEEDS_DISCOVERY:2,BLOCKED:1})[result.status]);
    }
    return result;
  } finally {rmSync(cwd,{recursive:true,force:true});}
}

for(const [title,entries,phrase,state] of [
  ["known read reference after a paraphrase",["STAGE"],read,"RECHECK_ACCESS"],
  ["missing reference",[],read,"MISSING_POINTER"],
  ["ambiguous environments",["STAGE","OTHER"],read,"SELECT_ENVIRONMENT"],
  ["read reference cannot authorize import",["STAGE"],change,"RECHECK_ACCESS"],
  ["unrecognised wording with an existing reference",["STAGE"],"Покажи ассортимент","RETRIEVAL_MISS"]
]) test(title,t=>{
  const g=graph(entries.map(access));
  const result=cold(g,{request:phrase,access:["ENT-CATALOG"]});
  assert.equal(result.status,"NEEDS_DISCOVERY");
  assert.deepEqual(result.checks[0].accessReview,[{anchor:"ENT-CATALOG",state,nodes:entries.map(x=>"MEM-"+x)}]);
  const work=cold(g,phrase,true);
  t.diagnostic("audit="+state+" focus="+work.status+" authorized="+work.executionAuthorized);
  if(state==="RECHECK_ACCESS" || state==="SELECT_ENVIRONMENT") {
    assert.equal(work.status,"HELD");
    assert.equal(work.focus,undefined);
  }
});
test("unsafe pasted value stops without echoing",()=>{
  const g=graph([access("STAGE")]).replace("vault:fake-STAGE","password=private-sentinel");
  assert.equal(cold(g,{request:read,access:["ENT-CATALOG"]}).code,"MEMORY_GRAPH_INVALID");
});
test("find the lost consumer, restore only that link, repeat from another wording",()=>{
  const baseline=graph().replace("ENT-CARD | consumes | ENT-DATA","ENT-CARD | serves | ENT-GOAL");
  const probe={request,required:["MEM-RULE","MEM-DOWNSTREAM"],transfers:[transfer]};
  const first=cold(baseline,probe);
  assert.equal(first.status,"NEEDS_DISCOVERY");
  assert.deepEqual(first.checks[0].broken,[transfer]);
  const restored=baseline.replace("ENT-CARD | serves | ENT-GOAL","ENT-CARD | consumes | ENT-DATA");
  for(const phrase of [request,read]){
    assert.equal(cold(restored,{...probe,request:phrase}).status,"EXPECTED_LINKS_FOUND");
    const work=cold(restored,phrase,true);
    assert.equal(work.status,"FOCUS");
    for(const id of probe.required) assert.ok(work.focus.decisions.some(x=>x.id===id));
  }
});
