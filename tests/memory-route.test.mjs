import {dispositionFixture} from "./assignment-fixture.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import {readFile, mkdtemp, mkdir, writeFile, rm, realpath} from "node:fs/promises";
import {tmpdir} from "node:os";
import path from "node:path";
import {spawnSync} from "node:child_process";
import {deriveMemoryRoute, memoryRecallCommand} from "../scripts/memory-route.mjs";
import {validateMemoryGraph} from "../scripts/vydykhai.mjs";
import {packMemoryGraph} from "../scripts/memory-storage.mjs";
import {openReviewSources} from "../scripts/control-review-sources.mjs";

const manifest = JSON.parse(await readFile(new URL("../vydykhai.json", import.meta.url), "utf8"));
const services = {manifest, validateGraph: validateMemoryGraph};
function node(id, type, about, apply, extra = {}) {
  const f = {"Type / status": `${type} / ACTIVE`, About: about, "Recall when": "next consumer",
    Because: "Preserve accepted behavior", Apply: apply, Avoid: "copying the algorithm",
    Verify: "public consumer result", "Applies / exceptions": "declared capability",
    "Owner gate": type === "COMMITMENT" ? "owner" : "none",
    "Return / close when": type === "COMMITMENT" ? "before the next consumer" : "NOT_REQUIRED",
    Relations: `about -> ${about}`, "Source / checked": "accepted decision / revision-2", ...extra};
  return `### ${id} - ${id}\n` + Object.entries(f).map(([k,v]) => `- ${k}: ${v}`).join("\n");
}
function graph(extraNodes = []) {
  const nodes = [node("MEM-GOAL", "INVARIANT", "ENT-GOAL", "Keep owner isolation"),
    node("MEM-RATE", "DECISION", "ENT-QUOTE", "Use accepted rounded cents, not the old floating rate"),
    node("MEM-RETURN", "COMMITMENT", "ENT-QUOTE", "Obtain approval before changing the discount policy"),
    node("MEM-DOWNSTREAM", "REQUIREMENT", "ENT-DOWNSTREAM", "Keep stable quote ids"), ...extraNodes];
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
| ENT-GOAL | OUTCOME | approved commercial work | project | NOT_REQUIRED: outcome | brief / revision-1 |
| ENT-QUOTE | MODULE | quotation / supplier offer | quote | contract: public/quote.md; implementation: private/quote/ | design / revision-2 |
| ENT-DATA | ARTIFACT | accepted quotation record | quote output | public example | result / revision-2 |
| ENT-DOWNSTREAM | MODULE | invoice projection | downstream | contract: public/invoice.md; implementation: private/invoice/ | design / revision-1 |
| ENT-OTHER | MODULE | inventory | unrelated | contract: public/inventory.md; implementation: private/inventory/ | design / revision-1 |
## Entity Routes
| From | Relation | To | Applies / qualification | Source / checked |
| --- | --- | --- | --- | --- |
| ENT-QUOTE | serves | ENT-GOAL | purpose | brief / revision-1 |
| ENT-QUOTE | produces | ENT-DATA | output | contract / revision-2 |
| ENT-DOWNSTREAM | consumes | ENT-DATA | downstream | contract / revision-1 |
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
function addRoutes(content, added) {
  return content.replace(/^Declared routes: (\d+)$/m, (_, n) => `Declared routes: ${Number(n) + added.length}`)
    .replace("## Current Memory Nodes", added.map(r=>`| ${r[0]} | ${r[1]} | ${r[2]} | fixture | source |`).join("\n") + "\n## Current Memory Nodes");
}

test("journey aliases and contract impact reach the declared operation, not sibling work", () => {
  const content = addRoutes(graph().replace("Declared anchors: 5", "Declared anchors: 8")
    .replace("## Entity Routes", [
      "| ENT-J | JOURNEY | получить счёт / issue an invoice | product | public brief | brief |",
      "| ENT-OP | OPERATION | register quote | technical | public flow | contract |",
      "| ENT-C | CONTRACT | selected quote | boundary | public contract | contract |",
      "## Entity Routes"].join("\n")), [
      ["ENT-J","serves","ENT-GOAL"], ["ENT-OP","part-of","ENT-J"],
      ["ENT-OP","depends-on","ENT-QUOTE"], ["ENT-OP","consumes","ENT-C"]]);
  for (const query of ["получить счёт", "issue an invoice", "selected quote"]) {
    const r = deriveMemoryRoute(content, query);
    assert.equal(r.status, "RECALL_CANDIDATE");
    for (const id of ["ENT-GOAL","ENT-J","ENT-OP","ENT-QUOTE","ENT-C"]) assert.ok(r.anchors.some(a => a.id === id));
    assert.ok(r.items.some(n => n.id === "MEM-RATE"));
    assert.ok(!r.anchors.some(a => a.id === "ENT-OTHER"));
  }
});

test("consumer traces a saved input to its producer without pulling other outputs", () => {
  const content = graph().replace("Declared anchors: 5", "Declared anchors: 7")
    .replace("## Entity Routes", [
      "| ENT-READ | OPERATION | open record | technical | public flow | source |",
      "| ENT-WRITE | OPERATION | save record | technical | public flow | source |",
      "## Entity Routes"].join("\n"));
  const result = deriveMemoryRoute(addRoutes(content, [
    ["ENT-WRITE","produces","ENT-DATA"], ["ENT-WRITE","depends-on","ENT-QUOTE"],
    ["ENT-READ","consumes","ENT-DATA"], ["ENT-READ","depends-on","ENT-QUOTE"],
    ["ENT-WRITE","produces","ENT-OTHER"]]), "open record");
  assert.ok(result.routes.some(r => r.from === "ENT-WRITE" && r.to === "ENT-DATA"));
  assert.ok(!result.anchors.some(a => a.id === "ENT-OTHER"));
  assert.ok(!result.items.some(n => n.id === "MEM-DOWNSTREAM"));
  assert.ok(deriveMemoryRoute(content, "accepted quotation record").items.some(n => n.id === "MEM-DOWNSTREAM"));
});

test("reverse storage and contract navigation preserves direction without inferring consumption", () => {
  const content = graph([node("MEM-WRITE","DECISION","ENT-ROW","Rewrite record")])
    .replace("Declared anchors: 5","Declared anchors: 9").replace("## Entity Routes", [
      "| ENT-ROW | DATA | record | current | public | source |",
      "| ENT-OBJ | ENTITY | draft | current | public | source |",
      "| ENT-STORE | SYSTEM | vault | storage | public | source |",
      "| ENT-PACKET | CONTRACT | package | transfer | public | source |",
      "## Entity Routes"].join("\n"));
  const covered = content.replace("## Pending Memory Events",
    "| topology | revision-1 | ENT-OBJ, ENT-STORE, ENT-PACKET | none | EVIDENCE_ONLY | public topology | fixture reviewer |\n## Pending Memory Events");
  const g = addRoutes(covered, [["ENT-ROW","stored-in","ENT-STORE"], ["ENT-OBJ","stored-in","ENT-STORE"],
    ["ENT-ROW","produces","ENT-PACKET"], ["ENT-QUOTE","produces","ENT-PACKET"], ["ENT-PACKET","constrains","ENT-DATA"]]);
  assert.deepEqual(validateMemoryGraph(g, manifest, {inspectionOnly:true}), []);
  const store = deriveMemoryRoute(g, "vault");
  assert.equal(store.routes.filter(r => r.relation === "stored-in" && r.qualification === "fixture").length, 2);
  assert.ok(!store.items.some(n => n.id === "MEM-WRITE"));
  const packet = deriveMemoryRoute(g, "package");
  assert.equal(packet.routes.filter(r => r.relation === "produces").length, 2);
  assert.ok(packet.routes.some(r => r.relation === "constrains" && r.to === "ENT-DATA"));
  assert.ok(!packet.routes.some(r => r.relation === "consumes"));
  assert.ok(!packet.items.some(n => n.id === "MEM-WRITE"));
});

test("reverse provenance never clears a producer's separate applicability gap", () => {
  const g = addRoutes(graph([node("MEM-SHARED","REQUIREMENT","ENT-QUOTE, ENT-OTHER","Shared")]),
    [["ENT-OTHER","produces","ENT-DATA"], ["ENT-OTHER","depends-on","ENT-DOWNSTREAM"]]);
  assert.deepEqual(validateMemoryGraph(g, manifest, {inspectionOnly:true}), []);
  for (const scope of [["ENT-QUOTE"], ["ENT-QUOTE","ENT-DATA"]]) {
    const r = deriveMemoryRoute(g, "read", {scope});
    assert.equal(r.status, "NEEDS_DISCOVERY");
    assert.match(r.gaps.join(" "), /ENT-OTHER depends-on ENT-DOWNSTREAM/);
  }
});

test("nested journeys share a capability without expanding an unrelated branch", () => {
  const names = {TOP:"JOURNEY", NEW:"JOURNEY", OPEN:"JOURNEY", SHARED:"CAPABILITY", SAVE:"OPERATION"};
  const content = graph().replace("ARTIFACT | accepted quotation record","CONTRACT | saved boundary").replace("Declared anchors: 5","Declared anchors: 10").replace("## Entity Routes",
    Object.entries(names).map(([id,k]) => `| ENT-${id} | ${k} | alias ${id} | area | contract: public/api; implementation: owner/code | receipt |`).join("\n")+"\n## Entity Routes");
  const links = [["ENT-NEW","part-of","ENT-TOP"],["ENT-OPEN","part-of","ENT-TOP"],
    ["ENT-TOP","serves","ENT-GOAL"],["ENT-NEW","depends-on","ENT-SHARED"],["ENT-OPEN","depends-on","ENT-SHARED"],
    ["ENT-SAVE","part-of","ENT-SHARED"],["ENT-SAVE","depends-on","ENT-QUOTE"],["ENT-SAVE","consumes","ENT-DATA"]];
  const route = (query, selected = links) => deriveMemoryRoute(addRoutes(content,selected),query);
  const described = content.replace("alias NEW | area", "alias NEW | передача документа")
    .replace("alias SHARED | area", "alias SHARED | передача документа");
  const common = deriveMemoryRoute(addRoutes(described,links), "Как устроена передача документа?");
  assert.deepEqual(common.roots, ["ENT-SAVE"]);
  assert.match(common.gaps.join(" "), /unresolved boundaries/);
  assert.equal(common.status, "NEEDS_DISCOVERY");
  const disjoint = addRoutes(described, links.filter(([from]) => from !== "ENT-NEW"));
  assert.equal(deriveMemoryRoute(disjoint, "Как устроена передача документа?").reason, "NO_ANCHOR_MATCH");
  for (const q of ["alias TOP","alias NEW","saved boundary"]) {
    const r = route(q);
    assert.equal(r.status,"RECALL_CANDIDATE",q + ": " + r.gaps.join("; "));
    const ids = r.anchors.map(a => a.id);
    for (const id of ["ENT-TOP","ENT-NEW","ENT-SHARED","ENT-SAVE","ENT-QUOTE"]) assert.ok(ids.includes(id));
    assert.equal(ids.includes("ENT-OPEN"),q !== "alias NEW");
    assert.ok(!ids.includes("ENT-OTHER"));
  }
  assert.equal(route("alias TOP",links.filter(r => r[0] !== "ENT-OPEN" || r[1] !== "depends-on")).status,"NEEDS_DISCOVERY");
  assert.equal(route("alias TOP",[...links,["ENT-TOP","part-of","ENT-NEW"]]).status,"NEEDS_DISCOVERY");
  assert.equal(route("saved boundary",[...links,["ENT-TOP","part-of","ENT-NEW"]]).status,"NEEDS_DISCOVERY");
  const mixed = deriveMemoryRoute(addRoutes(content,links),"inspect selected work",{scope:["ENT-NEW","ENT-OTHER"]});
  assert.ok(mixed.anchors.some(a => a.id === "ENT-NEW"));
  assert.ok(!mixed.anchors.some(a => a.id === "ENT-OPEN"));
  const partial = content.replace("Declared anchors: 10","Declared anchors: 11").replace("## Entity Routes",
    "| ENT-LOAD | OPERATION | open saved | technical | public flow | source |\n## Entity Routes");
  const incomplete = deriveMemoryRoute(addRoutes(partial,[...links,["ENT-LOAD","part-of","ENT-OPEN"]]),"alias TOP");
  assert.equal(incomplete.status,"NEEDS_DISCOVERY");
  assert.ok(incomplete.gaps.some(g => g.includes("ENT-LOAD")));
  const fork = partial.replace("alias NEW | area", "alias NEW | передача документа")
    .replace("alias SHARED | area", "alias SHARED | передача документа");
  const participants = [...links, ["ENT-LOAD","part-of","ENT-SHARED"],["ENT-LOAD","depends-on","ENT-OTHER"]];
  const choose = rel => deriveMemoryRoute(addRoutes(fork,[...participants,["ENT-LOAD",rel,"ENT-DATA"]]), "передача документа");
  assert.equal(choose("consumes").reason, "NO_ANCHOR_MATCH");
  const bridge = choose("produces");
  assert.deepEqual(bridge.roots, ["ENT-DATA"]);
  assert.equal(bridge.status, "NEEDS_DISCOVERY");
  assert.match(bridge.gaps.join(" "), /No action selected: ENT-SAVE, ENT-LOAD/);
  const peers = addRoutes(partial, [...participants,["ENT-LOAD","produces","ENT-DATA"]])
    .replaceAll(/(ENT-(?:LOAD|SAVE) \| OPERATION \| [^|]+\| )[^|]+/g, "$1передача документа ");
  const shared = deriveMemoryRoute(peers, "передача документа");
  assert.deepEqual(shared.roots, ["ENT-DATA"]);
  assert.match(shared.gaps.join(" "), /No action selected/);
  assert.equal(shared.admission, "NOT_GRANTED");
  const ambiguous = addRoutes(peers.replace("Declared anchors: 11","Declared anchors: 12")
    .replace("## Entity Routes","| ENT-SECOND | CONTRACT | another | boundary | public | source |\n## Entity Routes"),
    [["ENT-LOAD","produces","ENT-SECOND"],["ENT-SAVE","consumes","ENT-SECOND"]]);
  assert.equal(deriveMemoryRoute(ambiguous, "передача документа").reason, "NO_ANCHOR_MATCH");
});

test("explicit scope works without aliases and does not guess sibling roots", () => {
  const content = graph([
    node("MEM-SIBLING", "DECISION", "ENT-OTHER", "Retain independent history"),
    node("MEM-TRIGGER", "COMMITMENT", "ENT-OTHER", "Confirm the independent hold", {"Recall when": "lift the hold"})
  ]).replace("inventory |", "inventory / supplier offer |");
  const options = {scope: ["ENT-QUOTE"]};
  const result = deriveMemoryRoute(content, "Wire up the next stage", options);
  assert.equal(result.status, "RECALL_CANDIDATE");
  assert.deepEqual(result.roots, ["ENT-QUOTE"]);
  assert.deepEqual(result.items.map(n => n.id).sort(), ["MEM-DOWNSTREAM", "MEM-GOAL", "MEM-RATE", "MEM-RETURN"]);
  assert.equal(result.semanticTruth, "NOT_VERIFIED");
  assert.equal(result.admission, "NOT_GRANTED");
  assert.equal(result.coverageBasis, "DECLARED_GRAPH_ONLY");
  assert.doesNotMatch(JSON.stringify(result), /ENT-OTHER|MEM-SIBLING/);
  assert.deepEqual(deriveMemoryRoute(content, "Use supplier offer", options), result);
  assert.equal(deriveMemoryRoute(content, "Use supplier offer").status, "NEEDS_DISCOVERY");
  assert.equal(deriveMemoryRoute(content, "Wire up the next stage").reason, "NO_ANCHOR_MATCH");
  assert.equal(deriveMemoryRoute(content, "Wire up the next stage", {scope: ["ENT-GOAL"]}).status, "NEEDS_DISCOVERY");
  const triggered = deriveMemoryRoute(content, "Lift the hold", options);
  assert.deepEqual(triggered.roots, ["ENT-QUOTE", "ENT-OTHER"]);
  assert.ok(triggered.items.some(n => n.id === "MEM-TRIGGER"));
});

test("explicit scope closes declared shared dependencies, requirements and constraints", () => {
  const content = addRoutes(graph([
    node("MEM-SHARED", "INVARIANT", "ENT-SHARED", "Keep the shared approval boundary", {
      Relations: "about -> ENT-SHARED; requires -> MEM-PREREQ"}),
    node("MEM-PREREQ", "REQUIREMENT", "ENT-OTHER", "Preserve prerequisite evidence"),
    node("MEM-LIMIT", "REQUIREMENT", "ENT-OTHER", "Reject changes without approval", {
      Relations: "about -> ENT-OTHER; constrains -> MEM-SHARED"}),
    node("MEM-SIBLING", "DECISION", "ENT-OTHER", "Retain independent history")
  ]).replace("Declared anchors: 5", "Declared anchors: 6")
    .replace("## Entity Routes", "| ENT-SHARED | CAPABILITY | approval boundary | shared | contract: public/approval.md; implementation: private/approval/ | source |\n## Entity Routes"),
  [["ENT-QUOTE", "depends-on", "ENT-SHARED"]]);
  assert.deepEqual(validateMemoryGraph(content, manifest), []);
  const result = deriveMemoryRoute(content, "Wire up the next stage", {scope: ["ENT-QUOTE"]});
  assert.deepEqual(result.roots, ["ENT-QUOTE"]);
  assert.ok(result.routes.some(r => r.relation === "depends-on" && r.to === "ENT-SHARED"));
  assert.ok(result.contracts.some(c => c.path === "public/approval.md"));
  for (const id of ["MEM-SHARED", "MEM-PREREQ", "MEM-LIMIT", "MEM-GOAL"]) {
    assert.ok(result.items.some(n => n.id === id), id);
  }
  assert.ok(!result.items.some(n => n.id === "MEM-SIBLING"));
  assert.ok(result.navigationCandidates.some(n => n.id === "MEM-SIBLING"));
});

test("explicit scope preserves negative evidence and unresolved obligations", () => {
  const content = graph([
    node("MEM-OLD", "DECISION", "ENT-QUOTE", "Use floating amounts", {"Type / status": "DECISION / SUPERSEDED"}),
    node("MEM-CURRENT", "DECISION", "ENT-QUOTE", "Use exact amounts", {
      Avoid: "floating amounts", Relations: "about -> ENT-QUOTE; supersedes -> MEM-OLD; requires -> MEM-OLD"}),
    node("MEM-CONFLICT", "DECISION", "ENT-QUOTE", "Two contradictory approvals", {
      "Type / status": "DECISION / CONFLICT", Relations: "about -> ENT-QUOTE; conflicts -> MEM-CURRENT"})
  ]).replace("## Live Retrieval Probes",
    "| event-goal | correction | pending policy | ENT-GOAL | NONE | REFINE | decision | NEEDS_HUMAN |\n" +
    "| event-other | correction | independent policy | ENT-OTHER | NONE | REFINE | decision | PENDING |\n## Live Retrieval Probes");
  assert.deepEqual(validateMemoryGraph(content, manifest, {inspectionOnly:true}), []);
  const result = deriveMemoryRoute(content, "Wire up the next stage", {scope: ["ENT-QUOTE"]});
  assert.equal(result.status, "NEEDS_DISCOVERY");
  assert.equal(result.semanticTruth, "NOT_VERIFIED");
  assert.equal(result.admission, "NOT_GRANTED");
  assert.ok(!result.items.some(n => n.id === "MEM-OLD"));
  const decision = result.items.find(n => n.id === "MEM-CURRENT");
  assert.equal(decision.avoid, "floating amounts");
  assert.match(decision.relations, /supersedes -> MEM-OLD/);
  assert.match(result.gaps.join("\n"), /required current memory MEM-OLD is unresolved/);
  assert.match(result.gaps.join("\n"), /MEM-CONFLICT: conflicts MEM-CURRENT/);
  assert.ok(result.gaps.includes("Pending event event-goal: NEEDS_HUMAN"));
  assert.doesNotMatch(result.gaps.join("\n"), /event-other/);
});

test("explicit scope rejects unknown, malformed and duplicate IDs without alias fallback", () => {
  const content = graph();
  for (const scope of [null, "ENT-QUOTE", [], Array(1), [1], ["supplier offer"], ["MEM-RATE"],
    ["ent-quote"], ["ENT-QUOTE "], ["ENT-QUOTE", "ENT-QUOTE"]]) {
    const result = deriveMemoryRoute(content, "Use quotation", {scope});
    assert.equal(result.status, "BLOCKED");
    assert.equal(result.code, "MEMORY_RECALL_INPUT_INVALID");
  }
  const result = deriveMemoryRoute(content, "Use quotation", {scope: ["ENT-QUOTE", "ENT-UNKNOWN"]});
  assert.equal(result.status, "BLOCKED");
  assert.equal(result.code, "MEMORY_RECALL_SCOPE_UNKNOWN");
  assert.equal(result.items, undefined);
});

test("explicit scope CLI supports a single comma-separated option and rejects invalid arguments", async t => {
  const root = await mkdtemp(path.join(tmpdir(), "memory-route-scope-"));
  t.after(() => rm(root, {recursive:true, force:true}));
  const file = path.join(root, "graph.md");
  const content = graph();
  await writeFile(file, content);
  const request = "Wire up the next stage";
  const args = ["--graph", file, "--request", request];
  const run = scope => spawnSync(process.execPath, [new URL("../scripts/vydykhai.mjs", import.meta.url).pathname,
    "memory-recall", ...args, "--scope", scope], {encoding:"utf8", timeout:5000});
  const ok = run("ENT-QUOTE,ENT-DOWNSTREAM");
  assert.equal(ok.status, 0, ok.stderr);
  const result = JSON.parse(ok.stdout);
  assert.deepEqual(result.roots, ["ENT-QUOTE", "ENT-DOWNSTREAM"]);
  assert.deepEqual(result, deriveMemoryRoute(content, request, {scope: ["ENT-QUOTE", "ENT-DOWNSTREAM"]}));
  const unknown = run("ENT-UNKNOWN");
  assert.equal(unknown.status, 1, unknown.stderr);
  assert.equal(JSON.parse(unknown.stdout).code, "MEMORY_RECALL_SCOPE_UNKNOWN");
  for (const malformed of [
    [...args, "--scope"], [...args, "--scope", ""], [...args, "--scope", "ENT-QUOTE,"],
    [...args, "--scope", "ENT-QUOTE, ENT-DOWNSTREAM"], [...args, "--scope", "ENT-QUOTE,ENT-QUOTE"],
    [...args, "--scope", "ENT-QUOTE", "--scope", "ENT-DOWNSTREAM"], ["--graph", file, "--scope", "ENT-QUOTE"]
  ]) {
    assert.equal((await memoryRecallCommand(malformed, services)).code, "MEMORY_RECALL_ARGUMENTS_INVALID");
  }
});

test("recall condition finds an active commitment without naming its original module", async t => {
  const content = graph([node("MEM-PAYMENT", "COMMITMENT", "ENT-OTHER",
    "Obtain owner approval of retained stock reservation before enabling payments", {
      "Recall when": "enable payments", "Return / close when": "owner accepts stock reservation review"
    })]);
  assert.deepEqual(validateMemoryGraph(content, manifest), []);
  const result = deriveMemoryRoute(content, "Please enable payments for invoice projection");
  assert.ok(result.items?.some(n => n.id === "MEM-PAYMENT"), JSON.stringify(result));
  assert.equal(result.admission, "NOT_GRANTED");
  assert.equal(result.semanticTruth, "NOT_VERIFIED");
  const root = await mkdtemp(path.join(tmpdir(), "recall-trigger-"));
  t.after(() => rm(root, {recursive:true, force:true}));
  const graphFile = path.join(root, "graph.md"); await writeFile(graphFile, content);
  const cli = await memoryRecallCommand(["--graph", graphFile, "--request", "Please enable payments for invoice projection"], services);
  assert.deepEqual(cli.items, result.items);
  const unrelated = deriveMemoryRoute(content, "invoice projection");
  assert.ok(!unrelated.items.some(n => n.id === "MEM-PAYMENT"));
  const retired = deriveMemoryRoute(content.replace("### MEM-PAYMENT - MEM-PAYMENT\n- Type / status: COMMITMENT / ACTIVE", "### MEM-PAYMENT - MEM-PAYMENT\n- Type / status: COMMITMENT / SUPERSEDED"), "Please enable payments for invoice projection");
  assert.ok(!retired.items.some(n => n.id === "MEM-PAYMENT"));
});

test("protected recall retains the safe locator and re-entry conditions without reading or granting access", async t => {
  const pointer = "operations owner | vault:quotation-reader (reference only) | staging read-only | ordinary login status | historical receipt-2 | recheck after logout or environment change";
  const content = graph([node("MEM-ACCESS", "POINTER", "ENT-QUOTE", "Use the existing ordinary route, not a new account", {
    "Protected pointer (POINTER only)": pointer,
    "Owner gate": "existing scoped authority; this record is not a new grant",
    "Source / checked": "historical access decision / receipt-2"
  })]);
  assert.deepEqual(validateMemoryGraph(content, manifest), []);
  const root = await realpath(await mkdtemp(path.join(tmpdir(), "memory-safe-pointer-")));
  t.after(() => rm(root, {recursive:true, force:true}));
  const workspace = path.join(root, "workspace"); await mkdir(workspace);
  const graphFile = path.join(workspace, "graph.md"); await writeFile(graphFile, content);
  const packed = await packMemoryGraph(graphFile, path.join(workspace, "packed"), 4096);
  const storage = JSON.parse(await readFile(packed.path, "utf8"));
  const registry = path.join(root, "sources.json");
  await writeFile(registry, JSON.stringify({schema:"control.review-sources.v1", workspace,
    sources:[{id:"graph",path:"packed/graph.json",purpose:"Accepted memory"},
      ...storage.parts.map((p,i) => ({id:`part-${i}`,path:`packed/${p.path}`,purpose:"Graph part"}))]}), {mode:0o600});
  const registered = await openReviewSources(registry);
  const results = [deriveMemoryRoute(content, "Use quotation"),
    await memoryRecallCommand(["--graph", graphFile, "--request", "Use quotation"], services),
    await registered.recallMemory({id:"graph", request:"Use quotation"})];
  for (const result of results) {
    const item = result.items.find(n => n.id === "MEM-ACCESS");
    assert.equal(item.protectedPointer, pointer);
    assert.equal(item.source, "historical access decision / receipt-2");
    assert.equal(result.status, "NEEDS_DISCOVERY");
    assert.equal(result.admission, "NOT_GRANTED");
    assert.equal(result.semanticTruth, "NOT_VERIFIED");
    assert.match(result.gaps.join(" "), /authorized retrieval boundary/);
    assert.ok(!Object.hasOwn(result.items.find(n => n.id === "MEM-RATE"), "protectedPointer"));
  }
  assert.ok(results[2].acquiredSources.every(s => s.id === "graph" || s.id.startsWith("part-")));
  assert.equal(await readFile(graphFile, "utf8"), content);
  const tooLarge = content.replace(pointer, pointer + " condition".repeat(9000));
  assert.equal(deriveMemoryRoute(tooLarge, "Use quotation").reason, "RECALL_PACKET_TOO_LARGE");
  await writeFile(graphFile, content.replace(`- Protected pointer (POINTER only): ${pointer}\n`, ""));
  assert.equal((await memoryRecallCommand(["--graph", graphFile, "--request", "Use quotation"], services)).code, "MEMORY_GRAPH_INVALID");
});

test("association-only anchors retain explicit constraints and dependency applicability", () => {
  for (const relation of ["constrains", "depends-on"]) {
    let content = graph([
      node("MEM-SHARED", "DECISION", "ENT-QUOTE, ENT-OTHER", "Retain shared rationale"),
      node("MEM-LIMIT", "REQUIREMENT", "ENT-LIMIT", "Obtain owner approval before changing this boundary"),
    ]).replace("Declared anchors: 5", "Declared anchors: 6")
      .replace("## Entity Routes", "| ENT-LIMIT | MODULE | approval limit | limit | contract: public/limit.md; implementation: private/limit/ | decision / revision-2 |\n## Entity Routes")
      .replace("## Live Retrieval Probes", "| event-limit | correction | pending limit | ENT-LIMIT | NONE | REFINE | decision | PENDING |\n## Live Retrieval Probes");
    content = addRoutes(content, [relation === "constrains"
      ? ["ENT-LIMIT", relation, "ENT-OTHER"] : ["ENT-OTHER", relation, "ENT-LIMIT"]]);
    assert.deepEqual(validateMemoryGraph(content, manifest, {inspectionOnly:true}), []);
    const result = deriveMemoryRoute(content, "Use quotation");
    assert.equal(result.status, "NEEDS_DISCOVERY", relation);
    assert.ok(result.gaps.some(g=>g.includes("event-limit")), relation);
    assert.ok(result.contracts.some(c=>c.path === "public/limit.md"), relation);
    assert.ok(result.routes.some(r=>r.relation === relation && (r.to === "ENT-LIMIT" || r.from === "ENT-LIMIT")), relation);
    if (relation === "constrains") assert.ok(result.items.some(n=>n.id === "MEM-LIMIT"));
    else assert.ok(result.navigationCandidates.some(n=>n.id === "MEM-LIMIT"));
    assert.equal(result.admission, "NOT_GRANTED");
  }
});

test("adjacent public-contract tables do not contaminate recall or hide pending meaning", () => {
  const adjacent = "## Current Module Contract Routes\n| Anchor | Exact source | File SHA |\n| --- | --- | --- |\n| ENT-QUOTE | public/quote.md | " + "a".repeat(64) + " |\n";
  const content = graph().replace("## Live Retrieval Probes", adjacent + "## Live Retrieval Probes");
  assert.deepEqual(validateMemoryGraph(content, manifest), []);
  const {graphSha256: changedHash, ...actual} = deriveMemoryRoute(content, "Use quotation");
  const {graphSha256: originalHash, ...expected} = deriveMemoryRoute(graph(), "Use quotation");
  assert.notEqual(changedHash, originalHash);
  assert.deepEqual(actual, expected);
  const pending = content.replace(adjacent, "| event-3 | correction | changed quotation | ENT-QUOTE | NONE | REFINE | source | PENDING |\n" + adjacent);
  assert.deepEqual(validateMemoryGraph(pending, manifest, {inspectionOnly: true}), []);
  const route = deriveMemoryRoute(pending, "Use quotation");
  assert.equal(route.status, "NEEDS_DISCOVERY");
  assert.ok(route.gaps.some(gap => gap.includes("event-3")));
});

test("incoming declared entity and memory constraints and entity prerequisites are retained", () => {
  const constrained = addRoutes(graph([node("MEM-EXTERNAL", "REQUIREMENT", "ENT-OTHER", "Preserve inventory isolation",
    {Relations: "about -> ENT-OTHER; constrains -> MEM-RATE"})]), [["ENT-OTHER", "constrains", "ENT-QUOTE"]]);
  assert.deepEqual(validateMemoryGraph(constrained, manifest), []);
  const r = deriveMemoryRoute(constrained, "Use quotation");
  assert.ok(r.items.some(x=>x.id === "MEM-EXTERNAL"));
  assert.ok(r.contracts.some(x=>x.path === "public/inventory.md"));
  const required = graph([node("MEM-EXTERNAL", "REQUIREMENT", "ENT-OTHER", "Preserve inventory isolation")])
    .replace("Relations: about -> ENT-QUOTE", "Relations: about -> ENT-QUOTE; requires -> ENT-OTHER");
  assert.ok(deriveMemoryRoute(required, "Use quotation").items.some(x=>x.id === "MEM-EXTERNAL"));
});

test("shared About links retain navigation without expanding every sibling into current guidance", () => {
  const content = graph([
    node("MEM-SHARED", "LESSON", "ENT-QUOTE; ENT-OTHER", "Historical cross-domain lesson",
      {Relations:"about -> ENT-QUOTE, ENT-OTHER"}),
    node("MEM-INVENTORY", "DECISION", "ENT-OTHER", "Inventory-only history " + "detail ".repeat(12000))
  ]);
  assert.deepEqual(validateMemoryGraph(content, manifest), []);
  const result = deriveMemoryRoute(content, "Use quotation");
  assert.equal(result.status, "NEEDS_DISCOVERY");
  assert.ok(result.items.some(n => n.id === "MEM-SHARED"));
  assert.ok(!result.items.some(n => n.id === "MEM-INVENTORY"));
  assert.ok(result.navigationCandidates.some(n => n.id === "MEM-INVENTORY"));
  assert.ok(result.contracts.some(c => c.path === "public/inventory.md"));
  assert.match(result.gaps.join(" "), /applicability review/);
  assert.equal(result.admission, "NOT_GRANTED");
  assert.ok(Buffer.byteLength(JSON.stringify(result)) < 10000);
  // An explicit requirement must still return the full meaning or refuse overflow.
  const explicit = content.replace("Relations: about -> ENT-QUOTE, ENT-OTHER", "Relations: about -> ENT-QUOTE, ENT-OTHER; requires -> MEM-INVENTORY");
  assert.equal(deriveMemoryRoute(explicit, "Use quotation").reason, "RECALL_PACKET_TOO_LARGE");
});

test("contract names and ordinary language aliases use the existing v4 route", () => {
  const content = graph().replace("ENT-DATA | ARTIFACT | accepted quotation record", "ENT-DATA | CONTRACT | accepted quotation record / согласованный расчет / согласованного расчета")
    .replace("| ENT-QUOTE | produces | ENT-DATA |", "| ENT-QUOTE | consumes | ENT-DATA |");
  assert.deepEqual(validateMemoryGraph(content, manifest), []);
  const result = deriveMemoryRoute(content, "Используй данные согласованного расчета");
  assert.deepEqual(result.roots, ["ENT-DATA"]);
  assert.ok(result.items.some(n => n.id === "MEM-RATE"));
  assert.ok(!result.gaps.some(g => g.includes("broad outcome")));
  assert.equal(result.admission, "NOT_GRANTED");
});

test("historical evidence remains provisional with original meaning and current-applicability gaps", () => {
  const content = graph([node("MEM-HISTORY", "LESSON", "ENT-QUOTE", "A historical acceptance retained a known residual",
    {"Type / status":"LESSON / PROVISIONAL", "Applies / exceptions":"Historical success only; current applicability unresolved",
      "Source / checked":"original messages and audit / retained revision"})]);
  assert.deepEqual(validateMemoryGraph(content, manifest), []);
  const result = deriveMemoryRoute(content, "Use quotation");
  assert.equal(result.status, "NEEDS_DISCOVERY");
  assert.equal(result.items.find(n => n.id === "MEM-HISTORY").status, "PROVISIONAL");
  assert.match(result.gaps.join(" "), /MEM-HISTORY/);
});

test("external memory prerequisites extend pending and contract relevance without internal access", () => {
  const external = graph([node("MEM-EXTERNAL", "REQUIREMENT", "ENT-OTHER", "Preserve inventory isolation")])
    .replace("Relations: about -> ENT-QUOTE", "Relations: about -> ENT-QUOTE; requires -> MEM-EXTERNAL")
    .replace("## Live Retrieval Probes", "| event-3 | correction | changed inventory | ENT-OTHER | NONE | REFINE | source | PENDING |\n## Live Retrieval Probes");
  const r = deriveMemoryRoute(external, "Use quotation");
  assert.equal(r.status, "NEEDS_DISCOVERY"); assert.ok(r.gaps.some(x=>x.includes("event-3")));
  assert.ok(r.contracts.some(x=>x.path === "public/inventory.md"));
});

test("consumer relevance does not depend on route row ordering or open composite internals", () => {
  const route = ["ENT-OTHER", "consumes", "ENT-DOWNSTREAM"];
  const last = addRoutes(graph(), [route]);
  const row = "| ENT-OTHER | consumes | ENT-DOWNSTREAM | fixture | source |\n";
  const first = last.replace(row, "").replace("| ENT-QUOTE | serves", row + "| ENT-QUOTE | serves");
  const a = deriveMemoryRoute(first, "Use quotation"), b = deriveMemoryRoute(last, "Use quotation");
  assert.deepEqual(a.items, b.items); assert.deepEqual(a.contracts, b.contracts);
  assert.equal(a.status, b.status); assert.ok(!a.contracts.some(x=>x.path === "public/inventory.md"));
});

test("escaped Markdown pipes and field continuations do not hide pending state or obligation text", async () => {
  const content = graph().replace("Apply: Keep owner isolation", "Apply: Keep owner isolation\n  Never mix owners on restoration.")
    .replace("## Live Retrieval Probes", "| event-3 | correction | changed A\\|B | ENT-QUOTE | NONE | REFINE | source | PENDING |\n## Live Retrieval Probes");
  const r = deriveMemoryRoute(content, "Use quotation");
  assert.equal(r.status, "NEEDS_DISCOVERY"); assert.match(r.items.find(x=>x.id === "MEM-GOAL").apply, /Never mix owners/);
  const root = await mkdtemp(path.join(tmpdir(), "memory-route-markdown-"));
  try {
    const file = path.join(root, "graph.md"); await writeFile(file, content);
    assert.equal((await memoryRecallCommand(["--graph", file, "--request", "Use quotation"], services)).status, "NEEDS_DISCOVERY");
    await writeFile(file, content.replace("changed A\\|B", "changed A|B"));
    assert.equal((await memoryRecallCommand(["--graph", file, "--request", "Use quotation"], services)).code, "MEMORY_GRAPH_INVALID");
  } finally {await rm(root, {recursive:true, force:true});}
});

test("explicit supersession inconsistency and conflicts require reconciliation, not silently mixed guidance", () => {
  for (const relation of ["supersedes", "conflicts"]) {
    const content = graph([node("MEM-NEW", "DECISION", "ENT-QUOTE", "Use a different current rule",
      {Relations:`about -> ENT-QUOTE; ${relation} -> MEM-RATE`})]);
    const r = deriveMemoryRoute(content, "Use quotation");
    assert.equal(r.status, "NEEDS_DISCOVERY"); assert.ok(r.gaps.some(x=>x.includes(relation)));
  }
});

test("overlapping aliases require resolution while explicitly named distinct boundaries remain possible", () => {
  const overlap = graph().replace("invoice projection |", "invoice projection / offer |");
  assert.deepEqual(deriveMemoryRoute(overlap, "Supplier Offer").roots, ["ENT-QUOTE"]);
  assert.deepEqual(deriveMemoryRoute(overlap, "offer").roots, ["ENT-DOWNSTREAM"]);
  assert.deepEqual(deriveMemoryRoute(overlap, "supplier offer and offer").roots, ["ENT-QUOTE","ENT-DOWNSTREAM"]);
  assert.equal(deriveMemoryRoute(overlap, "Use supplier offer").status, "NEEDS_DISCOVERY");
  const explicit = deriveMemoryRoute(graph(), "Connect quotation and invoice projection");
  assert.equal(explicit.status, "RECALL_CANDIDATE");
});

test("ordinary alias finds parent obligations, low-match commitment and downstream contract without internals", () => {
  assert.deepEqual(validateMemoryGraph(graph(), manifest), []);
  const r = deriveMemoryRoute(graph(), "Connect a new consumer of the supplier offer");
  assert.equal(r.status, "RECALL_CANDIDATE");
  assert.deepEqual(r.roots, ["ENT-QUOTE"]);
  assert.deepEqual(r.items.map(n=>n.id).sort(), ["MEM-DOWNSTREAM", "MEM-GOAL", "MEM-RATE", "MEM-RETURN"]);
  assert.deepEqual(r.contracts.map(x=>x.path).sort(), ["public/invoice.md", "public/quote.md"]);
  assert.doesNotMatch(JSON.stringify(r), /private\/|public\/inventory/);
  assert.equal(r.semanticTruth, "NOT_VERIFIED"); assert.equal(r.admission, "NOT_GRANTED");
});

test("unknown language is an explicit discovery gap, never guessed readiness", () => {
  const r = deriveMemoryRoute(graph(), "Improve the ambient sound");
  assert.equal(r.status, "NEEDS_DISCOVERY"); assert.equal(r.reason, "NO_ANCHOR_MATCH");
  assert.equal(r.admission, "NOT_GRANTED");
});

test("superseded text is not current guidance, and applicable conflict remains a gap", () => {
  const r = deriveMemoryRoute(graph([node("MEM-OLD", "DECISION", "ENT-QUOTE", "Use floating amounts", {"Type / status": "DECISION / SUPERSEDED"}),
    node("MEM-CONFLICT", "DECISION", "ENT-QUOTE", "Two contradictory approvals", {"Type / status": "DECISION / CONFLICT"})]), "Use the quotation");
  assert.ok(!r.items.some(x=>x.id === "MEM-OLD"));
  assert.ok(r.gaps.some(x=>x.includes("MEM-CONFLICT")));
  assert.equal(r.status, "NEEDS_DISCOVERY");
});

test("pending meaning and unavailable relevant primary evidence cannot become a sufficient packet", () => {
  const pending = graph().replace("## Live Retrieval Probes", "| event-3 | correction | changed discount | ENT-QUOTE | NONE | REFINE | decision | PENDING |\n## Live Retrieval Probes");
  assert.equal(deriveMemoryRoute(pending, "Use quotation").status, "NEEDS_DISCOVERY");
  const unavailable = graph().replace("| COVERED | none | fixture reviewer |", "| UNAVAILABLE | source missing | fixture reviewer |");
  assert.equal(deriveMemoryRoute(unavailable, "Use quotation").status, "NEEDS_DISCOVERY");
});

test("transport budget refuses an oversized projection rather than dropping low-ranked obligations", () => {
  const r = deriveMemoryRoute(graph(), "Use quotation", {maxBytes: 100});
  assert.equal(r.status, "NEEDS_DISCOVERY"); assert.equal(r.reason, "RECALL_PACKET_TOO_LARGE");
  assert.equal(r.stats.relevantItems, 4); assert.equal(r.admission, "NOT_GRANTED");
});

test("read-only CLI entry works for inline and existing packed graph and rejects malformed source/arguments", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "memory-route-"));
  try {
    const file = path.join(root, "graph.md"); await writeFile(file, graph());
    const args = ["--graph", file, "--request", "Use supplier offer"];
    const r = await memoryRecallCommand(args, services); assert.equal(r.status, "RECALL_CANDIDATE");
    const cli = spawnSync(process.execPath, [new URL("../scripts/vydykhai.mjs", import.meta.url).pathname,
      "memory-recall", ...args], {encoding:"utf8", timeout:5000});
    assert.equal(cli.status, 0, cli.stderr); assert.deepEqual(JSON.parse(cli.stdout), r);
    assert.equal(await readFile(file, "utf8"), graph());
    const packed = await packMemoryGraph(file, path.join(root, "packed"), 500);
    const p = await memoryRecallCommand(["--graph", packed.path, "--request", "Use supplier offer"], services);
    assert.equal(p.graphSha256, r.graphSha256); assert.deepEqual(p.items, r.items);
    await writeFile(file, graph().replace("Declared nodes: 4", "Declared nodes: 5"));
    assert.equal((await memoryRecallCommand(args, services)).code, "MEMORY_GRAPH_INVALID");
    assert.equal((await memoryRecallCommand([...args, "--graph", file], services)).status, "BLOCKED");
  } finally { await rm(root, {recursive:true, force:true}); }
});

test("pending unrelated knowledge does not stop read-only recall; pending relevant meaning does", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "memory-route-pending-"));
  try {
    const file = path.join(root, "graph.md");
    const pending = anchor => graph().replace("## Live Retrieval Probes",
      `| event-3 | correction | changed policy | ${anchor} | NONE | REFINE | decision | PENDING |\n## Live Retrieval Probes`);
    await writeFile(file, pending("ENT-OTHER"));
    assert.ok(validateMemoryGraph(pending("ENT-OTHER"), manifest).some(x=>x.includes("still pending")));
    assert.equal((await memoryRecallCommand(["--graph", file, "--request", "Use quotation"], services)).status, "RECALL_CANDIDATE");
    await writeFile(file, pending("ENT-QUOTE"));
    assert.equal((await memoryRecallCommand(["--graph", file, "--request", "Use quotation"], services)).status, "NEEDS_DISCOVERY");
  } finally {await rm(root, {recursive:true, force:true});}
});

test("broad outcomes and colliding aliases require Discovery instead of guessed boundaries", () => {
  assert.equal(deriveMemoryRoute(graph(), "Improve approved commercial work").status, "NEEDS_DISCOVERY");
  const collision = graph().replace("invoice projection |", "invoice projection / supplier offer |");
  const result = deriveMemoryRoute(collision, "Use supplier offer");
  assert.equal(result.status, "NEEDS_DISCOVERY"); assert.ok(result.gaps.some(x=>x.includes("Ambiguous")));
});

test("fresh next-task recall reads integrated correction, preserves obligations and does not replay old guidance", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "memory-route-next-"));
  try {
    const file = path.join(root, "graph.md"); await writeFile(file, graph());
    const first = await memoryRecallCommand(["--graph", file, "--request", "Use supplier offer"], services);
    assert.ok(first.items.some(n=>n.id === "MEM-RATE" && n.apply.includes("rounded cents")));
    const pending = graph().replace("## Live Retrieval Probes",
      "| event-3 | correction | use half-even rounding | ENT-QUOTE | NONE | REFINE | acceptance | PENDING |\n## Live Retrieval Probes");
    await writeFile(file, pending);
    assert.equal((await memoryRecallCommand(["--graph", file, "--request", "Connect quotation to a new consumer"], services)).status, "NEEDS_DISCOVERY");
    const integrated = graph().replace("Watermark: event-2", "Watermark: event-3")
      .replace("Use accepted rounded cents, not the old floating rate", "Use integer cents and half-even rounding; the old floating rate stays rejected")
      .replace(/### MEM-RATE[^#]+/, record => record
        .replace("Avoid: copying the algorithm", "Avoid: Never issue a quote without a currency")
        .replace("Verify: public consumer result", "Verify: missing currency is rejected before billing"))
      .replaceAll("revision-2", "revision-3");
    await writeFile(file, integrated);
    const next = await memoryRecallCommand(["--graph", file, "--request", "Connect quotation to a new consumer"], services);
    assert.equal(next.status, "RECALL_CANDIDATE"); assert.equal(next.watermark, "event-3");
    assert.notEqual(next.graphSha256, first.graphSha256);
    assert.match(next.items.find(n=>n.id === "MEM-RATE").apply, /half-even rounding/);
    const policy = next.items.find(n=>n.id === "MEM-RATE");
    assert.match(policy.avoid, /without a currency/);
    assert.match(policy.verify, /rejected before billing/);
    assert.match(policy.source, /revision-3/);
    assert.ok(!next.anchors.some(a=>a.id==="ENT-OTHER"));
    assert.ok(next.items.some(n=>n.id === "MEM-RETURN"));
    assert.equal(next.admission, "NOT_GRANTED");
    assert.equal(await readFile(file, "utf8"), integrated);
  } finally {await rm(root, {recursive:true, force:true});}
});

test("CLI streams whole obligations without mixing versions, requests or partial approvals", async t => {
  const root = await mkdtemp(path.join(tmpdir(), "recall-pages-"));
  t.after(() => rm(root,{recursive:true,force:true}));
  const file = path.join(root,"graph.md");
  const content = graph(Array.from({length:7},(_,i) =>
    node(`MEM-BOUND-${i}`, "REQUIREMENT", "ENT-QUOTE", `Limit ${i} ` + "проверка ".repeat(1100))))
    .replace("| COVERED | none | fixture reviewer |","| UNAVAILABLE | missing | fixture reviewer |");
  await writeFile(file, content);
  const read = (cursor,request = "quotation") => memoryRecallCommand(["--graph", file, "--request",request,
    ...(cursor ? ["--cursor",cursor] : [])],services);
  const expected = deriveMemoryRoute(content, "quotation", {maxBytes:500000});
  const first = await read();
  assert.match(first.gaps.join(" "), /UNAVAILABLE/);
  const all = [];
  for (let r = first; ; r = await read(r.page.next)) {
    assert.equal(r.status, "NEEDS_DISCOVERY");
    assert.equal(r.admission, "NOT_GRANTED");
    assert.equal(r.items, undefined);
    assert.equal(r.page.digest, first.page.digest);
    assert.equal(r.page.offset, all.length);
    assert.ok(r.page.items.length && Buffer.byteLength(JSON.stringify(r)) <= 65536);
    all.push(...r.page.items);
    if (!r.page.next) break;
  }
  assert.equal(all.length, first.page.total);
  assert.deepEqual(all.map(({source,...rest})=>rest), expected.items.map(({source,...rest})=>rest));
  assert.equal((await read(first.page.next, "supplier offer")).status, "BLOCKED");
  await writeFile(file, content.replace("event-2","event-3"));
  assert.equal((await read(first.page.next)).status, "BLOCKED");
});

test("large multipart graph keeps bounded ordinary recall and never drops an oversized relevant obligation", async t => {
  const root = await mkdtemp(path.join(tmpdir(), "memory-route-envelope-"));
  t.after(() => rm(root, {recursive:true, force:true}));
  const unrelated = Array.from({length:512}, (_, i) => node(`MEM-INVENTORY-${i}`, "DECISION", "ENT-OTHER",
    `Inventory-only retained choice ${i}. ` + "unrelated evidence ".repeat(128)));
  const content = graph(unrelated), file = path.join(root, "graph.md");
  assert.ok(Buffer.byteLength(content) > 1024 * 1024);
  await writeFile(file, content);
  const packed = await packMemoryGraph(file, path.join(root, "packed"), 128 * 1024);
  const recalled = await memoryRecallCommand(["--graph", packed.path, "--request", "Use supplier offer"], services);
  assert.equal(recalled.status, "RECALL_CANDIDATE");
  assert.equal(recalled.stats.relevantItems, 4);
  const baseline = deriveMemoryRoute(graph(), "Use supplier offer");
  assert.deepEqual(recalled.items, baseline.items);
  assert.deepEqual(recalled.routes, baseline.routes);
  assert.equal(Buffer.byteLength(JSON.stringify(recalled)), Buffer.byteLength(JSON.stringify(baseline)));
  assert.ok(Buffer.byteLength(JSON.stringify(recalled)) < 8192);
  assert.equal(recalled.admission, "NOT_GRANTED");
  assert.equal(await readFile(file, "utf8"), content);
  const oversized = content.replace("Apply: Keep owner isolation", "Apply: Keep owner isolation " + "required ".repeat(10000));
  await writeFile(file, oversized);
  const refused = await memoryRecallCommand(["--graph", file, "--request", "Use supplier offer"], services);
  assert.equal(refused.reason, "RECALL_PACKET_TOO_LARGE");
  assert.equal(refused.stats.relevantItems, 4);
  assert.deepEqual(refused.navigationOnly.routes, recalled.routes);
  assert.deepEqual(refused.navigationOnly.obligations, recalled.items.map(n => n.id));
  assert.equal(refused.items, undefined);
  assert.ok(Buffer.byteLength(JSON.stringify(refused)) <= 65536);
  assert.equal(refused.admission, "NOT_GRANTED");
  assert.equal(await readFile(file, "utf8"), oversized);
});

test("Russian inflection and reordered words require a unique complete alias", () => {
  const content = graph().replace("supplier offer", "supplier offer / проверенный документ");
  const query = "У документа проверенного изменился срок";
  assert.deepEqual(deriveMemoryRoute(content, query).roots, ["ENT-QUOTE"]);
  const clash = content.replace("| inventory |", "| inventory / проверенные документы |");
  assert.equal(deriveMemoryRoute(clash, query).reason, "NO_ANCHOR_MATCH");
  assert.equal(deriveMemoryRoute(content, "Документы").reason, "NO_ANCHOR_MATCH");
});

test("associations navigate but explicit constraints and prerequisites are mandatory", () => {
  const content = graph([
    node("MEM-SHARED", "LESSON", "ENT-QUOTE; ENT-OTHER", "Related", {Relations:"about -> ENT-QUOTE, ENT-OTHER"}),
    node("MEM-POLICY", "REQUIREMENT", "ENT-OTHER", "Inventory ".repeat(8000),
      {Relations:"about -> ENT-OTHER"})
  ]);
  const r = deriveMemoryRoute(content, "Use quotation");
  assert.ok(r.navigationCandidates.some(n => n.id === "MEM-POLICY"));
  assert.equal(r.status, "NEEDS_DISCOVERY");
  assert.equal(deriveMemoryRoute(content, "inventory").reason, "RECALL_PACKET_TOO_LARGE");
  assert.equal(deriveMemoryRoute(content.replace("Relations: about -> ENT-OTHER",
    "Relations: about -> ENT-OTHER; constrains -> ENT-OTHER"), "Use quotation").reason, "RECALL_PACKET_TOO_LARGE");
  assert.equal(deriveMemoryRoute(content.replace("about -> ENT-QUOTE, ENT-OTHER",
    "about -> ENT-QUOTE, ENT-OTHER; requires -> MEM-POLICY"), "Use quotation").reason, "RECALL_PACKET_TOO_LARGE");
});

test("adding a caller never hides the requested module's cross-boundary obligations", () => {
  const content = graph([
    node("MEM-SHARED", "REQUIREMENT", "ENT-QUOTE, ENT-OTHER", "Shared"),
    node("MEM-LIMIT", "INVARIANT", "ENT-OTHER", "Keep limit", {
      Relations: "about -> ENT-OTHER; constrains -> ENT-OTHER"}),
    node("MEM-OP", "REQUIREMENT", "ENT-OP", "Open record")
  ]).replace("Declared anchors: 5", "Declared anchors: 6")
    .replace("## Entity Routes", "| ENT-OP | OPERATION | open record | technical | public flow | source |\n## Entity Routes")
    .replace("| EVIDENCE_ONLY | independent fixture", "| UNAVAILABLE | missing");
  for (const target of ["ENT-DOWNSTREAM", "ENT-QUOTE"]) {
    const g = addRoutes(content, [["ENT-OP", "depends-on", target]]);
    for (const scope of [["ENT-QUOTE"], ["ENT-QUOTE", "ENT-OP"]]) {
      const r = deriveMemoryRoute(g, "read", {scope});
      assert.equal(r.status, "NEEDS_DISCOVERY");
      assert.ok(r.items.some(n => n.id === "MEM-LIMIT"));
      assert.ok(r.contracts.some(c => c.anchor === "ENT-OTHER"));
      assert.match(r.gaps.join(" "), /UNAVAILABLE/);
    }
  }
});

test("action description plus qualified handoff locates a candidate, not an authorization", () => {
  const content = addRoutes(graph().replace("Declared anchors: 5","Declared anchors: 6")
    .replace("## Entity Routes", "| ENT-SIGN | OPERATION | sign | подтверждение заявки | public | source |\n## Entity Routes"),
    [["ENT-SIGN","depends-on","ENT-QUOTE"], ["ENT-SIGN","produces","ENT-DATA"]])
    .replace("produces | ENT-DATA | fixture", "produces | ENT-DATA | сохраняет подпись");
  const result = deriveMemoryRoute(content, "Где подпись для заявки?");
  assert.deepEqual(result.roots, ["ENT-SIGN"]);
  assert.equal(result.status, "NEEDS_DISCOVERY");
  assert.equal(result.admission, "NOT_GRANTED");
  assert.equal(deriveMemoryRoute(content, "Где подпись?").reason, "NO_ANCHOR_MATCH");
  const other = content.replace("| inventory | unrelated |", "| inventory | архив подписи заявки поставщика |");
  const archive = deriveMemoryRoute(other, "Где архив подписи заявки поставщика?");
  assert.deepEqual(archive.roots, ["ENT-OTHER"]);
  assert.equal(archive.status, "NEEDS_DISCOVERY");
  assert.equal(deriveMemoryRoute(other, "Где подписи заявки?").reason, "NO_ANCHOR_MATCH");
  const isolated = content.replace("Declared anchors: 6","Declared anchors: 7").replace("## Entity Routes",
    "| ENT-ID | CONTRACT | проверенный документ | context | public | source |\n## Entity Routes");
  const request = "Для проверенного документа сохраняет подпись заявки";
  const combined = deriveMemoryRoute(isolated, request);
  assert.deepEqual(combined.roots, ["ENT-SIGN"]);
  assert.ok(combined.anchors.some(a => a.id === "ENT-ID"));
  assert.match(combined.gaps.join(" "), /ENT-ID: unlinked/);
  assert.equal(combined.status, "NEEDS_DISCOVERY");
  assert.deepEqual(deriveMemoryRoute(isolated, request, {scope:["ENT-ID"]}).roots, ["ENT-ID"]);
  assert.deepEqual(deriveMemoryRoute(isolated, "проверенный документ сохраняет подпись заявки").roots, ["ENT-ID"]);
});

test("mentioning a sibling in an input rule does not execute sibling policies", () => {
  const content = graph([
    node("MEM-SHARED","REQUIREMENT","ENT-DATA, ENT-OTHER","Preserve format"),
    node("MEM-LOCAL","DECISION","ENT-OTHER","Other action", {
      Relations:"about -> ENT-OTHER; constrains -> ENT-OTHER"})
  ]);
  const read = deriveMemoryRoute(content, "accepted quotation record");
  assert.ok(read.items.some(n => n.id === "MEM-SHARED"));
  assert.ok(read.navigationCandidates.some(n => n.id === "MEM-LOCAL"));
  assert.ok(!read.items.some(n => n.id === "MEM-LOCAL"));
  const required = content.replace("Relations: about -> ENT-DATA, ENT-OTHER",
    "Relations: about -> ENT-DATA, ENT-OTHER; requires -> ENT-OTHER");
  assert.ok(deriveMemoryRoute(required, "accepted quotation record").items.some(n => n.id === "MEM-LOCAL"));
});

test("inherit scenario safeguards without starting a parent's transfers or a sibling procedure", () => {
  const content = graph([
    node("MEM-SHARED","REQUIREMENT","ENT-QUOTE, ENT-CLEAN","Shared"),
    node("MEM-CLEAN","DECISION","ENT-CLEAN","Cleanup", {Relations:"about -> ENT-CLEAN; constrains -> ENT-CLEAN"}),
    node("MEM-SHIP","INVARIANT","ENT-SHIP","Publish signed package"),
    node("MEM-LIMIT","INVARIANT","ENT-OTHER","Keep limit"),
    node("MEM-SAFE","REQUIREMENT","ENT-DOWNSTREAM","Protect goal", {
      Relations:"about -> ENT-DOWNSTREAM; constrains -> ENT-GOAL; requires -> MEM-LIMIT"})
  ]).replace("Declared anchors: 5","Declared anchors: 9").replace("## Entity Routes", [
    "| ENT-J | JOURNEY | review | product | public brief | brief |",
    "| ENT-OP | OPERATION | open record | technical | public flow | source |",
    "| ENT-CLEAN | OPERATION | cleanup | technical | public flow | source |",
    "| ENT-SHIP | CONTRACT | shipment | boundary | public contract | contract |",
    "## Entity Routes"].join("\n")).replace("| EVIDENCE_ONLY | independent fixture", "| UNAVAILABLE | missing");
  const g = addRoutes(content, [["ENT-OP","part-of","ENT-J"], ["ENT-OP","depends-on","ENT-QUOTE"],
    ["ENT-J","serves","ENT-GOAL"], ["ENT-OTHER","constrains","ENT-J"], ["ENT-SHIP","constrains","ENT-GOAL"]]);
  const r = deriveMemoryRoute(g, "open record");
  assert.ok(r.items.some(n => n.id === "MEM-SAFE"));
  assert.ok(r.routes.some(e => e.from === "ENT-OTHER" && e.to === "ENT-J"));
  assert.match(r.gaps.join(" "), /UNAVAILABLE/);
  assert.ok(r.navigationCandidates.some(n => n.id === "MEM-SHIP"));
  assert.ok(deriveMemoryRoute(g, "approved commercial work").items.some(n => n.id === "MEM-SHIP"));
  assert.ok(deriveMemoryRoute(g, "quotation").navigationCandidates.some(n => n.id === "MEM-CLEAN"));
});

test("module input, output and purpose retain their safeguards and missing evidence", () => {
  const content = graph([node("MEM-LIMIT", "INVARIANT", "ENT-OTHER", "Keep limit")])
    .replace("| EVIDENCE_ONLY | independent fixture", "| UNAVAILABLE | missing");
  for (const edge of [["ENT-OTHER","constrains","ENT-GOAL"], ["ENT-OTHER","constrains","ENT-DATA"],
    ["ENT-DATA","stored-in","ENT-OTHER"], ["ENT-DATA","depends-on","ENT-OTHER"]]) {
    for (const role of ["produces", "consumes"]) {
      const r = deriveMemoryRoute(addRoutes(content.replace("produces", role), [edge]), "quotation");
      assert.equal(r.status, "NEEDS_DISCOVERY");
      assert.ok(r.items.some(n => n.id === "MEM-LIMIT"));
      assert.match(r.gaps.join(" "), /UNAVAILABLE/);
    }
  }
});

test("compact references preserve mandatory text and unresolved source coverage", () => {
  const content = graph().replace("accepted decision / revision-2", "source ".repeat(12000))
    .replace("| COVERED | none | fixture reviewer |", "| UNAVAILABLE | missing | fixture reviewer |")
    .replace("| artifact | revision-2 | ENT-DATA | none | EVIDENCE_ONLY", "| decision-0 | revision-3 | ENT-DATA | none | UNAVAILABLE");
  const full = deriveMemoryRoute(content, "quotation", {maxBytes:200000});
  const compact = deriveMemoryRoute(content, "quotation");
  assert.equal(compact.status, "NEEDS_DISCOVERY");
  assert.equal(compact.graphSha256, full.graphSha256);
  assert.deepEqual(compact.anchors.map(a => a.scope), full.anchors.map(a => a.scope));
  assert.match(compact.gaps.join(" "), /UNAVAILABLE/);
  assert.equal(compact.gaps.filter(g => /^L#\d+: UNAVAILABLE/.test(g)).length, 2);
  const withoutSource = ({source, ...rest}) => rest;
  assert.deepEqual(compact.items.map(withoutSource), full.items.map(withoutSource));
  assert.deepEqual(compact.routes.map(withoutSource), full.routes.map(withoutSource));
});

test("only public boundaries can select rules, including their explicit prerequisites", () => {
  const content = graph([
    node("MEM-ARCHIVE","DECISION","ENT-OTHER, ENT-QUOTE","Archive CANARY", {
      "Applies / exceptions":"передача архива", Because:"смена владельца",
      Relations:"about -> ENT-OTHER, ENT-QUOTE; requires -> MEM-RATE"}),
    node("MEM-AUDIT","REQUIREMENT","ENT-OTHER","Preserve audit",
      {Relations:"about -> ENT-OTHER; constrains -> MEM-ARCHIVE"})
  ]);
  const result = deriveMemoryRoute(content, "inventory: передача архива при смене владельца");
  assert.equal(result.status, "NEEDS_DISCOVERY");
  assert.deepEqual(result.roots, ["ENT-OTHER"]);
  const miss = deriveMemoryRoute(content, "передача архива при смене владельца");
  assert.equal(miss.reason, "NO_ANCHOR_MATCH");
  assert.doesNotMatch(JSON.stringify(miss), /CANARY|MEM-ARCHIVE/);
  for (const id of ["MEM-ARCHIVE","MEM-RATE","MEM-AUDIT"]) assert.ok(result.items.some(n => n.id === id));
  assert.equal(result.admission, "NOT_GRANTED");
});

test("a shared module inherits safeguards but not a local procedure or its prerequisites", () => {
  const g = graph([
    node("MEM-SHARED","REQUIREMENT","ENT-QUOTE, ENT-OTHER","Shared"),
    node("MEM-LOCAL","DECISION","ENT-OTHER","During cleanup only", {
      Relations:"about -> ENT-OTHER; constrains -> ENT-OTHER; requires -> MEM-PURGE"}),
    node("MEM-PURGE","DECISION","ENT-OTHER","Purge")
  ]);
  const result = deriveMemoryRoute(g, "quotation");
  assert.ok(result.navigationCandidates.some(n => n.id === "MEM-LOCAL"));
  assert.ok(!result.items.some(n => n.id === "MEM-PURGE"));
  assert.ok(deriveMemoryRoute(g, "inventory").items.some(n => n.id === "MEM-PURGE"));
});

test("stored input retains access limits without activating store maintenance", () => {
  const content = graph([
    node("MEM-ACCESS","INVARIANT","ENT-STORE","Check reader access"),
    node("MEM-DENY","REQUIREMENT","ENT-OTHER","Reject unauthorized input",
      {Relations:"about -> ENT-OTHER; constrains -> ENT-DATA; requires -> MEM-ACCESS"}),
    node("MEM-PURGE","DECISION","ENT-CLEAN","Maintenance only")
  ]).replace("Declared anchors: 5","Declared anchors: 7").replace("## Entity Routes", [
    "| ENT-STORE | SYSTEM | vault | storage | public | source |",
    "| ENT-CLEAN | OPERATION | rotation | maintenance | public | source |", "## Entity Routes"].join("\n"));
  const g = addRoutes(content, [["ENT-DATA","stored-in","ENT-STORE"],["ENT-CLEAN","constrains","ENT-STORE"]]);
  const read = deriveMemoryRoute(g, "accepted quotation record");
  assert.ok(read.routes.some(r => r.relation === "stored-in"));
  assert.ok(read.items.some(i => i.id === "MEM-ACCESS"));
  assert.ok(read.items.some(i => i.id === "MEM-DENY"));
  assert.ok(!read.items.some(i => i.id === "MEM-PURGE"));
  assert.ok(deriveMemoryRoute(g, "vault").items.some(i => i.id === "MEM-PURGE"));
  const guarded = addRoutes(graph([node("MEM-LIMIT","INVARIANT","ENT-OTHER","Authorize each read")])
    .replace("Declared anchors: 5","Declared anchors: 6")
    .replace("## Entity Routes","| ENT-STORE | SYSTEM | vault | storage | public | source |\n## Entity Routes")
    .replace("| EVIDENCE_ONLY | independent fixture", "| UNAVAILABLE | missing")
    .replace("## Live Retrieval Probes", "| check | correction | pending | ENT-OTHER | NONE | REFINE | source | NEEDS_HUMAN |\n## Live Retrieval Probes"),
    [["ENT-DATA","stored-in","ENT-STORE"], ["ENT-OTHER","constrains","ENT-STORE"]]);
  const r = deriveMemoryRoute(guarded, "quotation");
  assert.ok(r.items.some(i => i.id === "MEM-LIMIT"));
  assert.match(r.gaps.join(" "), /UNAVAILABLE/);
  assert.match(r.gaps.join(" "), /NEEDS_HUMAN/);
});

test("partial wording suggests a boundary without claiming a match", () => {
  const handoff = addRoutes(graph(), [["ENT-DATA","stored-in","ENT-OTHER"]])
    .replace("stored-in | ENT-OTHER | fixture", "stored-in | ENT-OTHER | immutable snapshot");
  const miss = deriveMemoryRoute(handoff, "immutable snapshot");
  assert.equal(miss.reason, "NO_ANCHOR_MATCH");
  assert.deepEqual(miss.suggestions.map(h => h.id).sort(), ["ENT-DATA","ENT-OTHER"]);
  const large = graph().replace("supplier offer", "supplier offer " + "extra ".repeat(600));
  assert.ok(Buffer.byteLength(JSON.stringify(deriveMemoryRoute(large, "supplier", {maxBytes:1400}))) <= 1400);
  const result = deriveMemoryRoute(graph(), "supplier");
  assert.equal(result.reason, "NO_ANCHOR_MATCH");
  assert.deepEqual(result.roots, []);
  assert.ok(result.suggestions.some(a => a.name.toLowerCase().includes("supplier offer")));
  assert.equal(result.admission, "NOT_GRANTED");
});

function impactGraph() {
  const anchors = {INVOICE:"CONTRACT", ARCHIVE:"OPERATION", HISTORY:"JOURNEY", REPORT:"CAPABILITY",
    EXPORT:"MODULE", AUDIT:"OPERATION", SIDE:"OPERATION", SHARED:"DATA"};
  const rows = Object.entries(anchors).map(([id,kind]) =>
    `| ENT-${id} | ${kind} | ${id} | public | contract: public/${id}.md; implementation: private/${id}/ | source |`);
  const g = graph([node("MEM-ARCHIVE","INVARIANT","ENT-ARCHIVE","An approved snapshot can bypass the live date check",
    {Avoid:"Never bypass account isolation",Verify:"Expired approved snapshot visible only to its own account"}),
    node("MEM-HISTORY","REQUIREMENT","ENT-HISTORY","Preserve previous public exports")])
    .replace("Declared anchors: 5","Declared anchors: "+(5+rows.length))
    .replace("## Entity Routes",[...rows,"## Entity Routes"].join("\n"))
    .replace("## Pending Memory Events",Object.keys(anchors).map(id =>
      `| ${id} | v1 | ENT-${id} | none | EVIDENCE_ONLY | public fixture | checked |`).join("\n")+"\n## Pending Memory Events");
  return addRoutes(g, [
    ["ENT-ARCHIVE","consumes","ENT-INVOICE"], ["ENT-DOWNSTREAM","produces","ENT-INVOICE"],
    ["ENT-ARCHIVE","part-of","ENT-REPORT"], ["ENT-HISTORY","depends-on","ENT-REPORT"],
    ["ENT-ARCHIVE","depends-on","ENT-EXPORT"], ["ENT-AUDIT","depends-on","ENT-ARCHIVE"],
    ["ENT-AUDIT","depends-on","ENT-EXPORT"], ["ENT-DOWNSTREAM","consumes","ENT-SHARED"],
    ["ENT-SIDE","consumes","ENT-SHARED"], ["ENT-SIDE","part-of","ENT-HISTORY"],
    ["ENT-SIDE","depends-on","ENT-EXPORT"]
  ]).replace("consumes | ENT-INVOICE | fixture","consumes | ENT-INVOICE | exact approved flag permits history");
}

test("change impact follows successive consumers, retained journeys and prerequisites without sibling spill", () => {
  const g=impactGraph();
  assert.deepEqual(validateMemoryGraph(g,manifest,{inspectionOnly:true}),[]);
  const read=deriveMemoryRoute(g,"quotation");
  assert.equal(read.impact,undefined);
  assert.ok(!read.items.some(n=>n.id==="MEM-ARCHIVE"));
  const r=deriveMemoryRoute(g,"quotation",{impact:true});
  assert.equal(r.status,"RECALL_CANDIDATE",JSON.stringify(r.gaps));
  for (const id of ["ENT-INVOICE","ENT-ARCHIVE","ENT-HISTORY","ENT-EXPORT","ENT-AUDIT","MEM-ARCHIVE","MEM-HISTORY"])
    assert.ok(r.impact.required.includes(id),id);
  assert.doesNotMatch(JSON.stringify(r),/ENT-SIDE|ENT-OTHER/);
  assert.equal(r.items.find(n=>n.id==="MEM-ARCHIVE").avoid,"Never bypass account isolation");
  assert.ok(r.routes.some(row=>row.qualification.includes("approved flag")));
  const hints=deriveMemoryRoute(g,"reconcile inventory and quotation",{scope:["ENT-QUOTE"],impact:true});
  assert.deepEqual(hints.impact.reuse,[{id:"ENT-OTHER",name:"inventory"}]);
  assert.deepEqual(r.impact.required,hints.impact.required);
  const sameOutput=deriveMemoryRoute(addRoutes(g,[["ENT-OTHER","produces","ENT-INVOICE"]]),"quotation",{impact:true});
  assert.deepEqual(sameOutput.impact.reuse,[{id:"ENT-OTHER",name:"inventory",produces:["ENT-INVOICE"]}]);
  assert.deepEqual(sameOutput.impact.required,r.impact.required);
  assert.ok(!sameOutput.contracts.some(c=>c.anchor==="ENT-OTHER"));
  const reverse=deriveMemoryRoute(g,"invoice projection",{impact:true});
  assert.ok(reverse.routes.some(r=>r.from==="ENT-QUOTE" && r.relation==="produces"));
  assert.ok(!reverse.impact.required.includes("ENT-QUOTE"));
  const loop=deriveMemoryRoute(addRoutes(g,[["ENT-AUDIT","produces","ENT-DATA"]]),"quotation",{impact:true});
  assert.deepEqual(loop.impact.required,r.impact.required);
  const gap=deriveMemoryRoute(g.replace("ENT-EXPORT | none | EVIDENCE_ONLY","ENT-EXPORT | none | PARTIAL"),
    "quotation",{impact:true});
  assert.equal(gap.status,"NEEDS_DISCOVERY");
  assert.equal(deriveMemoryRoute(g,"quotation",{impact:true,maxBytes:500}).reason,"RECALL_PACKET_TOO_LARGE");
});

test("ordinary impact CLI catches omitted consumer, carries receiver checks and reopens stale acceptance without a v3 package", async t=>{
  const dir=await mkdtemp(path.join(tmpdir(),"impact-"));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  const src=path.resolve("scripts/vydykhai.mjs");
  const installed=spawnSync(process.execPath,[src,"install",dir],{cwd:dir,encoding:"utf8"});
  assert.equal(installed.status,0,installed.stderr || installed.stdout);
  const cli=path.join(dir,"scripts/vydykhai.mjs");
  const run=(expected,...args)=>{
    const p=spawnSync(process.execPath,[cli,...args],{cwd:dir,encoding:"utf8"});
    assert.equal(p.status,expected,p.stderr||p.stdout);
    return JSON.parse(p.stdout);
  };
  const g=impactGraph();
  await writeFile(path.join(dir,"graph.md"),g);
  const graphArgs=["--graph","graph.md"];
  const {impact}=run(0,"memory-recall","--impact",...graphArgs,"--request","quotation");
  const v=dispositionFixture();
  const assess=async(code,args=graphArgs)=>{
    await writeFile(path.join(dir,"input.json"),JSON.stringify(v));
    return run(code,"action-receipt","--input","input.json",...args);
  };
  const local={id:"quote",owner:"producer",state:"DONE",evidence:"retained quote",covers:["ENT-QUOTE"]};
  v.assignment.obligations=[local];
  v.assignment.outcomes=[
    {producer:"ENT-QUOTE",input:"ENT-DATA",consumer:"ENT-DOWNSTREAM",
      signal:"quotation.totalCents",given:"totalCents 0",expected:"invoice",control:"missing total",absent:"reject empty totals",source:"quote contract §2"},
    {producer:"ENT-DOWNSTREAM",input:"ENT-INVOICE",consumer:"ENT-ARCHIVE",
      signal:"invoice.approved === true",given:"expired approved",expected:"archive",control:"expired unapproved",absent:"hidden",source:"invoice contract §7"}
  ];
  v.assignment.impact=impact.binding;
  v.action="accept"; v.acceptanceEvidence="local proof"; v.review.verdict.decision="ACCEPT";
  const missing=await assess(2);
  assert.equal(missing.productAccepted,false);
  assert.ok(missing.missing.includes("MEM-ARCHIVE"));
  const check={id:"history",owner:v.owner,state:"READY",evidence:"consumer test",covers:missing.missing};
  v.assignment.obligations.push(check);
  assert.deepEqual((await assess(2)).remaining,[{id:"history",owner:"owner",state:"READY"}]);
  const execute=dispositionFixture();
  execute.assignment=v.assignment;
  execute.routing={boundary:"work-routing",work:v.work,revision:v.revision,actor:v.owner,orchestrator:"manager",
    purpose:"correct public output",source:"brief",expectedOutput:"observed example",operation:"implement",evidenceNeed:"ready"};
  // Give the worker only its receiving operation. Signal origin and the
  // governing rule must arrive even when their proof belongs to a peer.
  execute.assignment=structuredClone(v.assignment);
  execute.assignment.obligations[1].covers=["ENT-ARCHIVE"];
  execute.assignment.obligations[0].covers=impact.required.filter(id=>id!=="ENT-ARCHIVE");
  await writeFile(path.join(dir,"run.json"),JSON.stringify(execute));
  const surface={work:v.work,revision:v.revision,authority:v.authority,candidate:v.candidate,request:"quotation",
    contract:[
      {producer:"ENT-QUOTE",input:"ENT-DATA",source:"quote contract §2",signal:"quotation.totalCents",
        given:"totalCents 0",control:"missing total",expected:{"ENT-DOWNSTREAM":"invoice"},absent:{"ENT-DOWNSTREAM":"reject empty totals"}},
      {producer:"ENT-DOWNSTREAM",input:"ENT-INVOICE",source:"invoice contract §7",signal:"invoice.approved === true",
        given:"expired approved",control:"expired unapproved",expected:{"ENT-ARCHIVE":"archive"},absent:{"ENT-ARCHIVE":"hidden"}}
    ]};
  const dispatch=[...graphArgs,"--receipt","surface.json"];
  const publish=async value=>writeFile(path.join(dir,"surface.json"),JSON.stringify(value));
  await publish(surface);
  const ready=()=>run(0,"action-receipt","--brief","--input","run.json",...dispatch).brief;
  const withheld=()=>run(2,"action-receipt","--brief","--input","run.json",...dispatch);
  assert.equal(run(2,"action-receipt","--input","run.json",...graphArgs).owner,v.owner);
  const brief=ready();
  assert.equal(brief.outcomes[0].absent,"hidden");
  assert.match(JSON.stringify(brief),/Never bypass account isolation/);
  assert.doesNotMatch(JSON.stringify(brief),/graphSha256|ENT-SIDE|ledger/);
  const {prepareImpact}=await import(path.join(dir,"scripts/vydykhai.mjs"));
  const blank=structuredClone(execute);
  blank.assignment.obligations.shift();
  delete blank.assignment.obligations[0].covers;
  delete blank.assignment.impact;
  delete blank.assignment.outcomes;
  const proposal=prepareImpact(blank,g,surface);
  assert.equal(proposal.status,"PROPOSED",proposal.reason);
  assert.deepEqual(proposal.assignment.outcomes,v.assignment.outcomes);
  assert.equal(prepareImpact(execute,g,surface).status,"UNVERIFIED");
  const synonym={...surface,request:"unfamiliar nomenclature"};
  assert.equal(prepareImpact(blank,g,synonym).status,"UNVERIFIED");
  assert.deepEqual(prepareImpact(blank,g,{...synonym,entry:"ENT-QUOTE"}).assignment.impact.scope,["ENT-QUOTE"]);
  execute.assignment.outcomes=proposal.assignment.outcomes;
  await writeFile(path.join(dir,"run.json"),JSON.stringify(execute));
  assert.deepEqual(ready(),brief);
  await publish({...surface,revision:"old"});
  assert.equal(withheld().brief,undefined);
  const extra=structuredClone(surface);
  extra.contract[1].expected["ENT-NEW"]="print";
  await publish(extra);
  assert.equal(withheld().brief,undefined);
  extra.contract[1].absent["ENT-NEW"]="no print";
  await publish(extra);
  assert.equal(withheld().missing[0].consumer,"ENT-NEW");
  await publish(surface);
  const step=run(0,"action-receipt","--input","run.json",...dispatch).workerStep;
  assert.equal(step.obligation,"history");
  assert.deepEqual(step.impact.outcomes,[v.assignment.outcomes[1]]);
  assert.deepEqual(step.impact.upstream,[{producer:"ENT-QUOTE",input:"ENT-DATA",consumer:"ENT-DOWNSTREAM",
    signal:"quotation.totalCents",source:"quote contract §2"}]);
  assert.deepEqual(step.impact.covers,["ENT-ARCHIVE"]);
  assert.ok(step.impact.handoffs.some(r=>r.relation==="produces" && r.from==="ENT-DOWNSTREAM"));
  assert.match(JSON.stringify(step.impact),/approved flag/);
  assert.doesNotMatch(JSON.stringify(step.impact),/MEM-RATE|ENT-OTHER/);
  assert.match(JSON.stringify(step.impact),/Never bypass account isolation/);
  execute.assignment.obligations[1].covers=["ENT-QUOTE"];
  execute.assignment.obligations[0].covers=impact.required.filter(id=>id!=="ENT-QUOTE");
  await writeFile(path.join(dir,"run.json"),JSON.stringify(execute));
  const start=run(0,"action-receipt","--input","run.json",...dispatch).workerStep;
  assert.deepEqual(start.impact.downstream,[{producer:"ENT-DOWNSTREAM",input:"ENT-INVOICE",
    consumer:"ENT-ARCHIVE",signal:"invoice.approved === true",source:"invoice contract §7"}]);
  assert.deepEqual(start.impact.covers,["ENT-QUOTE"]);
  execute.assignment.obligations[1].covers=["ENT-EXPORT"];
  execute.assignment.obligations[0].covers=impact.required.filter(id=>id!=="ENT-EXPORT");
  await writeFile(path.join(dir,"run.json"),JSON.stringify(execute));
  const moduleStep=run(0,"action-receipt","--input","run.json",...dispatch).workerStep;
  assert.match(JSON.stringify(moduleStep.impact),/approved flag/);
  assert.doesNotMatch(JSON.stringify(moduleStep.impact),/ENT-SIDE/);
  check.state="DONE"; check.evidence="retained and new consumer examples";
  // Completing the graph's own list alone is insufficient.
  assert.equal((await assess(2)).productAccepted,false);
  const proof={...surface,outcomes:[
      {producer:"ENT-QUOTE",input:"ENT-DATA",consumer:"ENT-DOWNSTREAM",source:"quote contract §2",
        signal:"quotation.totalCents",given:"totalCents 0",control:"missing total",
        observed:"invoice",preserved:"reject empty totals",evidence:"check 1"},
      {producer:"ENT-DOWNSTREAM",input:"ENT-INVOICE",consumer:"ENT-ARCHIVE",source:"invoice contract §7",
        signal:"invoice.approved === true",given:"expired approved",control:"expired unapproved",
        observed:"archive",preserved:"hidden",evidence:"check 2"}
    ]};
  const checked=[...graphArgs,"--receipt","proof.json"];
  const observe=async value=>writeFile(path.join(dir,"proof.json"),JSON.stringify(value));
  await observe({...proof,candidate:"stale"});
  assert.equal((await assess(2,checked)).productAccepted,false);
  await observe(proof);
  assert.equal((await assess(0,checked)).productAccepted,true);
  await observe({...proof,contract:extra.contract});
  assert.equal((await assess(2,checked)).missing[0].consumer,"ENT-NEW");
  await observe(proof);
  const [first,last]=proof.outcomes;
  for (const patch of [{observed:"hidden by extra guard"},{preserved:"visible"},{control:"other"},
    {evidence:""},{given:"another call"},{source:"old contract"},{signal:"different signal"}]) {
    await observe({...proof,outcomes:[first,{...last,...patch}]});
    assert.equal((await assess(2,checked)).productAccepted,false);
  }
  await observe(proof);
  const old=v.assignment.outcomes[1];
  for (const patch of [{given:old.control},{expected:old.absent},{control:undefined}]) {
    v.assignment.outcomes[1]={...old,...patch};
    assert.equal((await assess(2,checked)).productAccepted,false);
  }
  v.assignment.outcomes[1]=old;
  for (const outcomes of [[first],[first,first],[first,last,last],[first,{...last,consumer:"ENT-OTHER"}]]) {
    await observe({...proof,outcomes});
    assert.equal((await assess(2,checked)).productAccepted,false);
  }
  await observe({...proof,outcomes:[last,first]});
  assert.equal((await assess(0,checked)).productAccepted,true);
  await observe(proof);
  const promises=v.assignment.outcomes;
  v.assignment.outcomes=promises.slice(0,1);
  assert.equal((await assess(2,checked)).ownerNext,"RECONCILE_IMPACT");
  v.assignment.outcomes=[promises[0],{...promises[1],signal:""}];
  assert.equal((await assess(2,checked)).ownerNext,"RECONCILE_IMPACT");
  v.assignment.outcomes=promises;
  // An unrelated but valid root should not certify the promised route.
  const wrong=run(0,"memory-recall","--impact",...graphArgs,"--request","quotation","--scope","ENT-OTHER").impact;
  v.assignment.impact=wrong.binding;
  v.assignment.obligations=[{...local,covers:wrong.required}];
  assert.equal((await assess(2,checked)).productAccepted,false);
  v.assignment.impact=impact.binding;
  v.assignment.obligations=[local,check];
  // Remove only the handoff. Even a fresh graph pin and perfect local
  // coverage cannot certify the outcome independently required by the owner.
  const broken=g.replace(/^\| ENT-ARCHIVE \| consumes .*\n/m,"").replace(/^Declared routes: (\d+)$/m,
    (_,n)=>"Declared routes: "+(Number(n)-1));
  await writeFile(path.join(dir,"graph.md"),broken);
  const short=run(0,"memory-recall",...graphArgs,"--impact","--request","quotation").impact;
  const full=structuredClone(v.assignment);
  v.assignment.impact=short.binding;
  v.assignment.obligations=[{...local,covers:short.required}];
  assert.deepEqual((await assess(2,checked)).missing,[{producer:"ENT-DOWNSTREAM",input:"ENT-INVOICE",consumer:"ENT-ARCHIVE"}]);
  v.assignment.outcomes=promises.slice(0,1);
  await observe({...proof,outcomes:[first]});
  assert.deepEqual((await assess(2,checked)).missing,[{producer:"ENT-DOWNSTREAM",input:"ENT-INVOICE",consumer:"ENT-ARCHIVE"}]);
  await observe(proof);
  v.assignment.impact=impact.binding;
  v.assignment.outcomes=promises;
  v.assignment.obligations=[local,check];
  assert.deepEqual(v.assignment,full);
  await writeFile(path.join(dir,"graph.md"),g);
  check.covers.push("ENT-OTHER");
  assert.equal((await assess(2,checked)).productAccepted,false);
  check.covers.pop();
  check.state="WAITING"; check.resumeWhen="release reaches the receiver";
  assert.equal((await assess(2)).remaining[0].resumeWhen,check.resumeWhen);
  check.state="DONE"; delete check.resumeWhen;
  assert.equal((await assess(2,[])).productAccepted,false);
  await writeFile(path.join(dir,"graph.md"),g.replace("event-2","event-3"));
  assert.equal((await assess(2)).ownerNext,"RECONCILE_IMPACT");
  delete v.assignment.impact;
  assert.equal((await assess(2)).productAccepted,false);
  v.assignment.obligations=[{id:"local",state:"DONE",owner:v.owner,evidence:"local proof"}];
  assert.equal((await assess(2,[])).productAccepted,false);
  delete v.assignment.outcomes;
  assert.equal((await assess(2,[])).productAccepted,false);
});

test("change target survives an exact preservation clause and literal commitments remain live",()=>{
  const g=impactGraph().replace("quotation / supplier offer","расчёт предложения / quotation")
    .replace("| inventory | unrelated", "| учёт остатков / inventory | unrelated");
  const scope=deriveMemoryRoute(g,"В расчёте предложения исправь вывод. Не меняй учёт остатков.",{impact:true});
  assert.deepEqual(scope.roots,["ENT-QUOTE"]);
  assert.ok(scope.impact.required.includes("ENT-ARCHIVE"));
  assert.ok(!scope.impact.required.includes("ENT-OTHER"));
  assert.deepEqual(scope.impact.preserve,["Не меняй учёт остатков"]);
  const reversed=deriveMemoryRoute(g,"Не меняй учёт остатков, а в расчёте предложения исправь вывод.",{impact:true});
  assert.deepEqual(reversed.roots,scope.roots);
  assert.deepEqual(reversed.impact.preserve,scope.impact.preserve);
  const clause=deriveMemoryRoute(g,"Do not change inventory.",{impact:true});
  assert.equal(clause.index,undefined);
  assert.equal(clause.status,"NEEDS_DISCOVERY");
  const retained=deriveMemoryRoute(g,"quotation. Preserve next consumer.",{impact:true});
  assert.ok(retained.items.some(n=>n.id==="MEM-RETURN"));
});

test("host learns a verified alias once and tests substitution of the shared rule",async()=>{
  const {prepareImpact,proposeAlias}=await import("../scripts/vydykhai.mjs");
  const {evaluateTaskDisposition,briefTask}=await import("../scripts/task-continuity.mjs");
  const g=graph(), v=dispositionFixture();
  v.assignment.obligations=[{id:"output",state:"READY",owner:v.owner,evidence:"case"}];
  delete v.assignment.outcomes;
  v.routing={boundary:"work-routing",work:v.work,revision:v.revision,actor:v.owner,orchestrator:"manager",
    purpose:"correct public output",source:"brief",expectedOutput:"observed example",operation:"implement",evidenceNeed:"ready"};
  const request="commercial proposal";
  const c={producer:"ENT-QUOTE",input:"ENT-DATA",source:"contract@v2",signal:"amount",given:"zero",control:"missing",
    expected:{"ENT-DOWNSTREAM":"visible"},absent:{"ENT-DOWNSTREAM":"reject"},
    rule:"formatAmount",probe:{"ENT-DOWNSTREAM":"wrapped"}};
  const proof={work:v.work,revision:v.revision,authority:v.authority,candidate:v.candidate,request,entry:"ENT-QUOTE",contract:[c]};
  const prepared=prepareImpact(v,g,proof);
  assert.equal(prepared.status,"PROPOSED",prepared.reason);
  const task={...structuredClone(v),assignment:prepared.assignment};
  const route=deriveMemoryRoute(g,request,{impact:true,scope:[proof.entry]});
  assert.equal(briefTask(task,proof,route).brief.outcomes[0].rule,c.rule);
  task.assignment.obligations[0].state="DONE";
  task.action="accept";task.acceptanceEvidence="review-v2";task.review.verdict.decision="ACCEPT";
  delete task.routing;
  const run=receiver=>{
    const row={...task.assignment.outcomes[0],observed:receiver(0,()=>"visible"),preserved:receiver(undefined,()=>"visible"),
      substituted:receiver(0,()=>"wrapped"),evidence:"receiver run",probeEvidence:"rule substitution"};
    proof.outcomes=[row];
    return evaluateTaskDisposition(task,proof,route);
  };
  assert.equal(run(amount=>amount===undefined?"reject":"visible").productAccepted,false);
  assert.equal(proposeAlias(task,g,proof).status,"UNVERIFIED");
  assert.equal(run((amount,format)=>amount===undefined?"reject":format(amount)).productAccepted,true);
  proof.outcomes[0].extension={previous:"visible",evidence:"existing function"};
  assert.equal(evaluateTaskDisposition(task,proof,route).productAccepted,false);
  delete proof.outcomes[0].extension;
  const edit=proposeAlias(task,g,proof);
  assert.equal(edit.status,"PROPOSED");
  const warm=g.replace(edit.before,edit.after);
  assert.deepEqual(validateMemoryGraph(warm,manifest,{inspectionOnly:true}),[]);
  const next=prepareImpact(v,warm,{...proof,entry:undefined});
  assert.equal(next.status,"PROPOSED",next.reason);
  assert.equal(next.assignment.impact.scope,null);
  assert.deepEqual(next.assignment.obligations[0].covers,prepared.assignment.obligations[0].covers);
  assert.equal(proposeAlias(task,warm,proof).status,"UNVERIFIED");
  assert.equal(proposeAlias(task,g.replace("revision-2","revision-3"),proof).status,"UNVERIFIED");
  c.source="contract@v3";
  assert.equal(evaluateTaskDisposition(task,proof,route).productAccepted,false);
});

test("unrelated memory growth does not enlarge the linked worker brief",async()=>{
  const {prepareImpact}=await import("../scripts/vydykhai.mjs");
  const {briefTask}=await import("../scripts/task-continuity.mjs");
  const task=dispositionFixture();
  task.assignment.obligations=[{id:"render",owner:task.owner,evidence:"public example",state:"READY"}];
  delete task.assignment.outcomes;
  task.routing={boundary:"work-routing",work:task.work,revision:task.revision,actor:task.owner,orchestrator:"manager",
    purpose:"render the public label",source:"public example",expectedOutput:"label and check",operation:"implement",evidenceNeed:"ready"};
  const proof={work:task.work,revision:task.revision,candidate:task.candidate,authority:task.authority,request:"quotation",
    contract:[{producer:"ENT-QUOTE",input:"ENT-DATA",source:"contract@v2",signal:"amount",given:"zero",control:"missing",
      expected:{"ENT-DOWNSTREAM":"visible"},absent:{"ENT-DOWNSTREAM":"reject"}}]};
  const run=g=>{
    assert.deepEqual(validateMemoryGraph(g,manifest,{inspectionOnly:true}),[]);
    const route=deriveMemoryRoute(g,proof.request,{impact:true});
    const {assignment}=prepareImpact(task,g,proof);
    return briefTask({...task,assignment},proof,route);
  };
  const cold=run(graph());
  assert.equal(cold.status,"PASS");
  const larger=graph(Array.from({length:200},(_,i)=>node("MEM-SIDE"+i,"INVARIANT","ENT-OTHER","Preserve other "+i)));
  assert.deepEqual(run(larger).brief,cold.brief);
  const related=graph(Array.from({length:12},(_,i)=>node("MEM-RETAIN"+i,"INVARIANT","ENT-QUOTE","Retain boundary "+i)));
  assert.equal(run(related).status,"HELD");
  assert.equal(run(related).brief,undefined);
});

import {prepareChange} from "../scripts/vydykhai.mjs";
import {briefTask, evaluateTaskDisposition} from "../scripts/task-continuity.mjs";

function change(n=1) {
  const task = dispositionFixture();
  const {work,revision,candidate,authority,owner} = task;
  const identity = {work,revision,candidate,authority};
  task.review = {required:false,triggers:[],basis:"bounded work"};
  task.routing = {boundary:"work-routing",work,revision,actor:owner,orchestrator:"manager",
    purpose:"render the public label",source:"contract",expectedOutput:"label",operation:"implement",evidenceNeed:"ready"};
  task.assignment.obligations = [{id:"output",state:"READY",owner,evidence:"contract"}];
  delete task.assignment.outcomes;
  const ids = Array.from({length:n},(_,i)=>i ? "ENT-PANEL"+i : "ENT-DOWNSTREAM");
  const groups = n ? [{producer:"ENT-QUOTE",input:"ENT-DATA",consumers:ids,digest:"1".repeat(64),shared:true}] : [];
  const surface = {...identity,complete:true,source:"integration registry",groups,files:["label.mjs"],...(n ? {} : {check:"label",expected:"shown"})};
  const observation = {...identity,surface,...(n ? {request:"quotation"} : {})};
  const table = value=>Object.fromEntries(ids.map(id=>[id,id+value]));
  const contract = {producer:"ENT-QUOTE",input:"ENT-DATA",signal:"amount",source:"contract",given:"zero",
    control:"absent",condition:"Show every numeric value, including zero",expected:table(":0"),absent:table(":-")};
  const more = ids.slice(1);
  const g = graph().replace("Declared anchors: 5","Declared anchors: "+(5+more.length))
    .replace("Declared routes: 4","Declared routes: "+(4+more.length))
    .replace("## Entity Routes",more.map(id=>"| "+id+" | MODULE | panel "+id+" | public | contract: public/panel.md; implementation: private/panel/ | checked |\n").join("")+"## Entity Routes")
    .replace("## Current Memory Nodes",more.map(id=>"| "+id+" | consumes | ENT-DATA | downstream | contract / revision-1 |\n").join("")+"## Current Memory Nodes")
    .replace("## Pending Memory Events",more.map(id=>"| "+id+" | revision-1 | "+id+" | none | EVIDENCE_ONLY | public fixture | reviewer |\n").join("")+"## Pending Memory Events");
  return {task,observation,g,contract,prepare:()=>prepareChange(task,g,observation,()=>contract)};
}

function finishChange(task,p) {
  const done = {...task,assignment:structuredClone(p.assignment),action:"accept",acceptanceEvidence:"verified"};
  delete done.routing;
  if (!done.attempts.length) done.attempts = [{id:"attempt",outcome:"succeeded",hypothesis:"changed",escalated:false,
    evidence:"attempt evidence",progressEvidence:"live replay"}];
  done.assignment.obligations[0].state = "DONE";
  const proof = {...structuredClone(p.readback),changed:["label.mjs"]};
  if (done.assignment.impact) proof.outcomes = done.assignment.outcomes.map(o=>({...o,observed:o.expected,preserved:o.absent,evidence:"observed"}));
  else proof.local = {check:"label",expected:"shown",actual:"shown",evidence:"observed"};
  return {done,proof,accept:()=>evaluateTaskDisposition(done,proof,p.route).productAccepted};
}

test("A7 local work skips recall and holds when its real boundary changes",async()=>{
  const {task,observation} = change(0);
  const run = ()=>prepareChange(task,null,observation,()=>assert.fail("no discovery"));
  const p = await run();
  assert.equal(p.status,"PROPOSED",p.reason);
  const brief = briefTask({...task,assignment:p.assignment},p.readback).brief;
  assert.deepEqual(Object.keys(brief),["purpose","source","deliver","check"]);
  const {proof,accept} = finishChange(task,p);
  assert.ok(accept());
  proof.local.actual = "wrong";
  assert.equal(accept(),false);
  proof.local.actual = "shown";
  proof.changed.push("policy.mjs");
  assert.equal(accept(),false);
  observation.surface.complete = false;
  assert.equal((await run()).status,"UNVERIFIED");
});

test("A7 keeps one common rule for 100 real consumers and requires the last observation",async()=>{
  for (const n of [3,10,30,100]) {
    const {task,g,prepare} = change(n);
    assert.deepEqual(validateMemoryGraph(g,manifest,{inspectionOnly:true}),[]);
    const p = await prepare();
    assert.equal(p.status,"PROPOSED",p.reason);
    const {brief} = briefTask({...task,assignment:p.assignment},p.readback,p.route);
    assert.equal(brief.shared[0].receivers,n);
    assert.ok(Buffer.byteLength(JSON.stringify(brief)) < 4096);
    assert.equal(p.assignment.outcomes.length,n);
    const {proof,accept} = finishChange(task,p);
    assert.ok(accept());
    proof.outcomes.pop();
    assert.equal(accept(),false);
  }
});

test("A7 catches a receiver omitted from both graph and examples, rejects stale scope",async()=>{
  const {task,prepare,observation,contract} = change(2);
  const p = await prepare();
  const {accept,proof} = finishChange(task,p);
  proof.surface.groups[0].consumers.pop();
  assert.equal(accept(),false);
  observation.surface.groups[0].consumers.push("ENT-LATE");
  assert.equal((await prepare()).ownerNext,"RECONCILE_IMPACT");
  contract.expected["ENT-LATE"]="visible";
  contract.absent["ENT-LATE"]="reject";
  assert.equal((await prepare()).ownerNext,"RECONCILE_IMPACT");
  observation.surface.revision = "old";
  assert.equal((await prepare()).status,"UNVERIFIED");
});

import {acceptChange} from "../scripts/vydykhai.mjs";

test("A7 reuses accepted preparation across workers, refreshes only the changed transfer and never caches success",async()=>{
  const {task,contract,observation} = change();
  const downstream = {producer:"ENT-DOWNSTREAM",input:"ENT-INVOICE",consumers:["ENT-ARCHIVE"],digest:"2".repeat(64)};
  observation.surface.groups.push(downstream);
  const g = impactGraph();
  let memory = new Map(), calls = [];
  const discover = group=>{
    calls.push(group.input);
    return group.input==="ENT-DATA" ? contract : {producer:group.producer,input:group.input,
      given:"ready",control:"empty",source:"archive",expected:{"ENT-ARCHIVE":"ok"},absent:{"ENT-ARCHIVE":"none"},signal:"file"};
  };
  const prepare = ()=>prepareChange(task,g,observation,discover,memory);
  const cold = await prepare();
  assert.equal(cold.status,"PROPOSED",cold.reason);
  const {done,proof} = finishChange(task,cold);
  assert.equal(memory.size,0);
  assert.equal(acceptChange(done,g,{...proof,outcomes:[]},memory).productAccepted,false);
  assert.equal(memory.size,0);
  assert.equal(acceptChange(done,g,proof,memory).learned,2);
  assert.equal(acceptChange(done,g,proof,memory).learned,0);
  memory = new Map(JSON.parse(JSON.stringify([...memory])));
  calls = [];
  task.candidate = observation.candidate = observation.surface.candidate = "next";
  const warm = await prepare();
  assert.equal(warm.reused,2);
  assert.deepEqual(calls,[]);
  assert.deepEqual(warm.assignment.outcomes,cold.assignment.outcomes);
  const next = finishChange(task,warm);
  next.proof.outcomes[0].observed = "wrong";
  assert.equal(acceptChange(next.done,g,next.proof,memory).productAccepted,false);
  assert.equal(acceptChange(done,g.replace("event-2","event-3"),proof,memory).productAccepted,false);
  downstream.digest = "3".repeat(64);
  assert.equal((await prepare()).reused,1);
  assert.deepEqual(calls,["ENT-INVOICE"]);
  memory.values().next().value.contract.given = "damaged";
  assert.equal((await prepare()).reused,0);
});

import {observeChange} from "../scripts/task-continuity.mjs";

test("A7 finds a public counterexample, preserves the failed attempt and verifies repair at every receiver",async()=>{
  const {task,contract,prepare,g} = change(3);
  task.budget.bounds = Object.fromEntries(["tokens","ms","commands","readBytes"].map(k=>[k,{limit:1000,spent:10,next:100}]));
  contract.edges = ["string-zero","null"].map(given=>({given,expected:contract.absent}));
  const p = await prepare();
  task.assignment = p.assignment;
  const measure = bad=>async({consumer,given})=>({actual:consumer+(given==="zero" || bad && given!=="absent" ? ":0" : ":-"),evidence:"public fixture"});
  const mismatch = await observeChange(task,p.readback,measure(true));
  assert.equal(mismatch.status,"DIFFERENCE");
  assert.match(mismatch.checks[0].check,/null/);
  task.attempts.push({id:"one",outcome:"failed",hypothesis:"loose",evidence:"fixture",escalated:false,checks:mismatch.checks});
  task.next.check = mismatch.checks[0].check;
  const b = briefTask(task,p.readback,p.route);
  assert.equal(b.brief.difference.actual,mismatch.checks[0].actual);
  const held = await observeChange(task,p.readback,async()=>undefined);
  assert.equal(held.owner,task.owner);
  assert.equal(held.status,"UNVERIFIED");
  const {done} = finishChange(task,p);
  const good = await observeChange(task,p.readback,measure(false));
  assert.equal(good.status,"OBSERVED");
  const receipt = {...good.proof,changed:["label.mjs"]};
  assert.equal(acceptChange(done,g,receipt).productAccepted,false);
  done.attempts = [...done.attempts,{id:"two",outcome:"succeeded",hypothesis:"strict",evidence:"repair",escalated:false,progressEvidence:"receiver replay"}];
  assert.ok(acceptChange(done,g,receipt).productAccepted);
  receipt.outcomes.at(-1).edges.pop();
  assert.equal(acceptChange(done,g,receipt).productAccepted,false);
});

import {traceChange} from "../scripts/vydykhai.mjs";

test("A7 walks actual registrations transitively, including cycles, and refuses an unknown leaf",async()=>{
  const {task,observation,contract,g} = change();
  const {surface,...proof} = observation;
  const root = {id:"ENT-QUOTE",outputs:[{input:"ENT-DATA",consumers:["ENT-DOWNSTREAM"],sources:["spec v2","adapter v1"]}]};
  const leaf = {id:"ENT-DOWNSTREAM",outputs:[]};
  const registry = {...surface,modules:[root,leaf]};
  delete registry.groups;
  const roots = [root.id];
  const run = ()=>prepareChange(task,g,{...proof,registry,roots},()=>contract);
  assert.equal((await run()).status,"PROPOSED");
  leaf.outputs.push({input:"ENT-BACK",consumers:[root.id],sources:["callback v1"]});
  assert.equal(traceChange(task,registry,roots).groups.length,2);
  assert.equal((await run()).status,"UNVERIFIED");
  registry.modules.pop();
  assert.equal(traceChange(task,registry,roots),undefined);
  assert.equal((await run()).status,"UNVERIFIED");
});

test("A7 host path builds, edits and checks one draft with real substitution and metering",async t=>{
  const {openControlHost} = await import("../scripts/control-host.mjs");
  const dir = await realpath(await mkdtemp(path.join(tmpdir(),"draft-")));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  const host = await openControlHost(dir,{workspace:"lab",owner:"manager",executor:"owner",reviewer:"reviewer",policy:"1".repeat(64)},{});
  await host.initialize();
  const {task,contract,prepare,g} = change(10);
  task.budget.bounds = Object.fromEntries(["tokens","ms","commands","readBytes"].map(k=>[k,{limit:1000,spent:10,next:k==="tokens"?100:900}]));
  contract.rule = "format";
  contract.probe = Object.fromEntries(Object.keys(contract.expected).map(id=>[id,id+":alt"]));
  const p = await prepare();
  task.assignment = p.assignment;
  await host.enrollAllowance(task);
  const grant = await host.reserveBrief(task,p.readback,p.route,{"label.mjs":"copy"});
  const {send,close} = grant.tools;
  assert.equal((await send({op:"case",producer:contract.producer,input:contract.input,index:9})).consumer,"ENT-PANEL9");
  await send({op:"edit",file:"label.mjs",before:"copy",after:"shared"});
  const draft = close();
  const measure = async({given,consumer,substitute})=>{
    const format = substitute ? ()=>"alt" : ()=>"0";
    const render = draft.files["label.mjs"]==="shared" ? format : ()=>"0";
    return {actual:consumer+":"+(given==="zero" ? render() : "-"),evidence:"fresh public run"};
  };
  const observations = await observeChange(task,p.readback,measure);
  assert.equal(observations.status,"OBSERVED");
  const attempt = {id:"one",outcome:"succeeded",hypothesis:task.next.hypothesis,escalated:false,evidence:"run",progressEvidence:"observed"};
  const usage = {...draft.usage,tokens:10,ms:20};
  await host.observeBrief(task,grant.reservationId,attempt,usage);
  task.attempts.push(attempt);
  task.budget.spent += usage.tokens;
  for (const [k,v] of Object.entries(task.budget.bounds)) v.spent += usage[k];
  const {done} = finishChange(task,p);
  const receipt = {...observations.proof,changed:draft.changed};
  assert.ok(acceptChange(done,g,receipt).productAccepted);
  draft.files["label.mjs"] = "copy";
  assert.equal((await observeChange(task,p.readback,measure)).status,"DIFFERENCE");
});

import {proposeLesson} from "../scripts/vydykhai.mjs";
import {focusWork} from "../scripts/work-focus.mjs";

test("A8 decisions survive five unrelated rules and only the changed rule expires",async()=>{
  const {task,g,observation,contract} = change();
  const group = observation.surface.groups[0];
  const memory = new Map();
  for (let i=0;i<6;i++) {
    group.decision = "rule-"+i;
    group.digest = String(i).repeat(64);
    const p = await prepareChange(task,g,observation,()=>({...contract,signal:"field-"+i}),memory);
    const {done,proof} = finishChange(task,p);
    assert.equal(acceptChange(done,g,proof,memory).learned,1);
  }
  const restart = new Map(JSON.parse(JSON.stringify([...memory])));
  group.decision="rule-0";
  group.digest="0".repeat(64);
  const a = await prepareChange(task,g,observation,()=>assert.fail("should reuse"),restart);
  assert.equal(a.readback.contract[0].signal,"field-0");
  group.digest="a".repeat(64);
  const b = await prepareChange(task,g,observation,()=>contract,restart);
  assert.equal(b.reused,0);
  const {done,proof} = finishChange(task,b);
  assert.equal(acceptChange(done,g,proof,restart).learned,1);
  assert.equal(restart.size,6);
  assert.equal(restart.get(JSON.stringify(["ENT-QUOTE","ENT-DATA","rule-1"])).contract.signal,"field-1");
});

test("A8 accepted lesson supersedes a decision in place and reaches a new ordinary request",async()=>{
  const {task,g,prepare} = change();
  const {done,proof} = finishChange(task,await prepare());
  const lesson = {id:"MEM-RATE",apply:"Reuse formatAmount with zero",because:"Zero is a valid quote",verify:"Compare zero and absence"};
  const edit = proposeLesson(done,g,proof,lesson);
  assert.equal(edit.status,"PROPOSED");
  const lines = g.split("\n");
  for (const {at,before,after} of edit.edits) {
    assert.equal(lines[at],before);
    lines[at]=after;
  }
  const updated = lines.join("\n");
  assert.deepEqual(validateMemoryGraph(updated,manifest,{inspectionOnly:true}),[]);
  const r = focusWork({request:"quotation",targets:["a"]},{a:""},updated);
  assert.equal(r.focus.decisions.find(x=>x.id===lesson.id).apply,lesson.apply);
  assert.equal(proposeLesson(done,updated,proof,lesson).status,"UNVERIFIED");
  assert.equal(proposeLesson(done,g,proof,{...lesson,id:"MEM-RETURN"}).status,"UNVERIFIED");
});

test("A8 linked host run replays all registered outputs and checks physical consumers",async t=>{
  const {openControlHost} = await import("../scripts/control-host.mjs");
  const dir = await realpath(await mkdtemp(path.join(tmpdir(),"linked-")));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  const host = await openControlHost(dir,{workspace:"lab",owner:"manager",executor:"owner",reviewer:"reviewer",policy:"1".repeat(64),allowanceJournal:"delta-v1"},{});
  await host.initialize();
  const {task,contract,observation,g} = change(3);
  task.budget.bounds = Object.fromEntries(["tokens","ms","commands","readBytes"].map(k=>[k,{limit:1000,spent:10,next:k==="tokens"?100:900}]));
  const {groups,...registry}=observation.surface;
  const {producer,input,consumers}=groups[0];
  registry.modules=[{id:producer,outputs:[{input,consumers,shared:true,sources:["spec"],decision:"label"}]},
    ...consumers.map(id=>({id,outputs:[]}))];
  delete observation.surface;
  Object.assign(observation,{registry,roots:[producer]});
  const sources={"label.mjs":"copy","panel.ts":"import './label.mjs'"};
  const seen=[];
  const r=await host.runChange({task,graph:g,observation,sources},{
    authorize:async()=>true,discover:async()=>contract,
    worker:async(brief,send)=>{
      await send({op:"edit",file:"label.mjs",before:"copy",after:"shared"});
      return {commands:2,readBytes:300,tokens:10,ms:20};
    },
    measure:async({given,consumer},{files})=>{
      seen.push(consumer);
      return {actual:consumer+":"+(given==="zero" && files["label.mjs"]==="shared" ? "0":"-"),evidence:"fresh run"};
    },
    verify:async({impact})=>({registry,graph:g,passed:true,checked:["label.mjs","panel.ts"],candidate:impact.candidate,evidence:"observed"})
  });
  assert.equal(r.productAccepted,true,r.reason);
  assert.deepEqual(r.impact.affected,["label.mjs","panel.ts"]);
  assert.equal(seen.length,6);
});

test("A9 exact paths on a name miss guide the owner without silently binding a module",()=>{
  const request="Update details after an earlier trip", file="private/quote/detail.ts";
  const r=focusWork({request,targets:[file]},{[file]:""},graph());
  assert.equal(r.impact.gap,"NO_ANCHOR_MATCH");
  assert.deepEqual(r.impact.suggestions,[{id:"ENT-QUOTE",name:"quotation / supplier offer"}]);
  assert.equal(r.focus.decisions,undefined);
  assert.equal(r.executionAuthorized,false);
  const other="private/quotes/detail.ts";
  const miss=focusWork({request,targets:[other]},{[other]:""},graph());
  assert.ok(!miss.impact.suggestions?.some(s=>s.id==="ENT-QUOTE"));
});

const mappedGraph=()=>graph().replace("private/invoice/","private/invoice/; check: tests/bill.test.ts");
const fileSet={"private/quote/rate.ts":"export const cents=0","private/invoice/view.ts":"import '../quote/rate'",
  "public/quote.md":"Public rule","tests/bill.test.ts":"export const sample=1"};
const mappedJob={request:"quotation",targets:["private/quote/rate.ts"]};
test("A10 separates missing words, missing paths, missing purpose and an unobserved receiver",()=>{
  const g=mappedGraph();
  assert.deepEqual(validateMemoryGraph(g,manifest,{inspectionOnly:true}),[]);
  const cold={...mappedJob,request:"Recalculate the supplier amount tomorrow"};
  const r=focusWork(cold,fileSet,g);
  assert.equal(r.focus.gap,"NO_ANCHOR_MATCH");
  assert.equal(r.focus.decisions,undefined);
  assert.deepEqual(r.focus.contracts,["public/quote.md"]);
  assert.deepEqual(r.focus.checks,["tests/bill.test.ts"]);
  assert.deepEqual(r.impact.memory.receivers,["ENT-DOWNSTREAM"]);
  assert.deepEqual(r.impact.memory.missingPurpose,["ENT-DOWNSTREAM"]);
  assert.ok(r.impact.memory.unavailable.some(x=>x.path==="public/invoice.md"));
  const confirmed=focusWork({...cold,entry:"ENT-QUOTE"},fileSet,g);
  assert.ok(confirmed.focus.decisions.some(d=>d.id==="MEM-RATE"));
  assert.equal(confirmed.executionAuthorized,false);
  const sparse=focusWork(mappedJob,{[mappedJob.targets[0]]:""},g);
  assert.deepEqual(sparse.impact.memory.unobserved,["ENT-DOWNSTREAM"]);
  assert.equal(sparse.focus.checks,undefined);
  const unknown=focusWork({...cold,targets:["other.ts"]},{"other.ts":""},g);
  assert.deepEqual(unknown.impact.memory.unmapped,["other.ts"]);
  assert.equal(unknown.impact.suggestions,undefined);
});
test("A10 graph and physical links can disagree in a valid connected graph",()=>{
  const g=mappedGraph().replace("ENT-DOWNSTREAM | consumes | ENT-DATA","ENT-DOWNSTREAM | serves | ENT-GOAL");
  assert.deepEqual(validateMemoryGraph(g,manifest,{inspectionOnly:true}),[]);
  const r=focusWork(mappedJob,fileSet,g);
  assert.deepEqual(r.impact.memory.unreached,["private/invoice/view.ts"]);
  const ambiguous=focusWork({...mappedJob,request:"Revise details tomorrow"},fileSet,
    mappedGraph().replace("private/inventory/","private/quote/"));
  assert.deepEqual(ambiguous.impact.memory.ambiguous,mappedJob.targets);
  assert.equal(ambiguous.focus.decisions,undefined);
  assert.equal(ambiguous.impact.memory.receivers,undefined);
});

test("A10 a new downstream dependency on disk reopens the graph comparison after preparation",async t=>{
  const {prepareWork}=await import("../scripts/vydykhai.mjs");
  const dir=await mkdtemp(path.join(tmpdir(),"recheck-"));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  await mkdir(path.join(dir,"private/quote"),{recursive:true});
  await mkdir(path.join(dir,"private/inventory"),{recursive:true});
  await writeFile(path.join(dir,"graph.md"),graph());
  await writeFile(path.join(dir,mappedJob.targets[0]),"export const cents=0;");
  const job=await prepareWork({...mappedJob,scope:["private"],graph:"graph.md"},dir);
  assert.deepEqual(job.impact.memory.unreached,[]);
  await writeFile(path.join(dir,"private/inventory/new.ts"),"import '../quote/rate'");
  const checked=await job.check();
  assert.equal(checked.status,"HELD");
  assert.deepEqual(checked.impact.memory.unreached,["private/inventory/new.ts"]);
  assert.deepEqual(checked.impact.outside,["private/inventory/new.ts"]);
  assert.equal(checked.productAccepted,false);
});

test("A10 one accepted consumer check returns to the next task and cannot be silently skipped",async t=>{
  const {openControlHost}=await import("../scripts/control-host.mjs");
  const {proposeCheck}=await import("../scripts/vydykhai.mjs");
  const file="tests/total.test.ts", anchor="ENT-DOWNSTREAM";
  async function run(g,connected,checked) {
    const dir=await realpath(await mkdtemp(path.join(tmpdir(),"roundtrip-")));
    t.after(()=>rm(dir,{recursive:true,force:true}));
    const host=await openControlHost(dir,{workspace:"lab",owner:"manager",executor:"owner",reviewer:"reviewer",policy:"1".repeat(64)},{});
    await host.initialize();
    const {task,contract,observation}=change();
    task.budget.bounds=Object.fromEntries(["tokens","ms","commands","readBytes"].map(k=>[k,{limit:1000,spent:10,next:k==="tokens"?100:900}]));
    const {groups,...registry}=observation.surface;
    const {producer,input,consumers}=groups[0];
    registry.modules=[{id:producer,outputs:[{input,consumers,shared:true,sources:["spec"]}]},{id:anchor,outputs:[]}];
    delete observation.surface;
    Object.assign(observation,{registry,roots:[producer]});
    const sources={"label.mjs":"copy",[file]:connected?"import '../label.mjs'":"test('integration')"};
    let verified;
    const r=await host.runChange({task,graph:g,observation,sources},{
      authorize:async()=>true,discover:async()=>contract,
      worker:async(brief,send)=>{
        await send({op:"edit",file:"label.mjs",before:"copy",after:"shared"});
        return {commands:2,readBytes:300,tokens:10,ms:20};
      },
      measure:async({given,consumer})=>({actual:consumer+":"+(given==="zero"?"0":"-"),evidence:"fresh run"}),
      verify:async({impact})=>verified={registry,graph:g,passed:true,checked,candidate:impact.candidate,evidence:"run",
        exercised:{anchor,path:file,evidence:"public-run-1"}}
    });
    return {r,verified,sources};
  }
  const g=graph(), {r,verified,sources}=await run(g,true,["label.mjs",file]);
  assert.ok(r.productAccepted,r.reason);
  assert.equal(r.proposal.status,"PROPOSED");
  const next=g.replace(r.proposal.before,r.proposal.after);
  assert.deepEqual(validateMemoryGraph(next,manifest,{inspectionOnly:true}),[]);
  const discovered=focusWork({request:"supplier offer",targets:["label.mjs"]},sources,next);
  assert.deepEqual(discovered.focus.checks,[file]);
  assert.equal(proposeCheck(r.task,g,r.proof,r.impact,{...verified,candidate:"old"}).status,"UNVERIFIED");
  assert.equal(proposeCheck(r.task,g,r.proof,r.impact,{...verified,checked:[]}).status,"UNVERIFIED");
  assert.equal((await run(next,false,["label.mjs"])).r.reason,"VERIFY_AFFECTED_PATHS");
  assert.ok((await run(next,false,["label.mjs",file])).r.productAccepted);
});

test("A10 one short name from a long accepted request reaches a new unprompted request",async()=>{
  const {proposeAlias}=await import("../scripts/vydykhai.mjs");
  const {task,observation,g,prepare}=change();
  observation.entry="ENT-QUOTE";
  observation.request="Please update the commercial proposal for tomorrow and leave previous reports unchanged.";
  const p=await prepare();
  assert.equal(p.status,"PROPOSED",p.reason);
  const {done,proof}=finishChange(task,p);
  assert.equal(proposeAlias(done,g,proof,"invented term").status,"UNVERIFIED");
  const edit=proposeAlias(done,g,proof,"commercial proposal");
  assert.equal(edit.status,"PROPOSED",edit.reason);
  const next=g.replace(edit.before,edit.after);
  assert.deepEqual(validateMemoryGraph(next,manifest,{inspectionOnly:true}),[]);
  const fresh=deriveMemoryRoute(next,"Revise my commercial proposal for Monday",{impact:true});
  assert.deepEqual(fresh.roots,["ENT-QUOTE"]);
  assert.ok(fresh.impact.required.includes("ENT-DOWNSTREAM"));
});

test("A10 trace the retained journey back to its own goal and distinguish a sibling",()=>{
  const g=addRoutes(impactGraph(),[["ENT-HISTORY","serves","ENT-GOAL"]]);
  const r=focusWork(mappedJob,{...fileSet,"private/ARCHIVE/report.ts":"import '../invoice/view'"},g);
  assert.deepEqual(r.impact.memory.scenarios,["ENT-HISTORY"]);
  assert.ok(r.impact.memory.receivers.includes("ENT-ARCHIVE"));
  assert.ok(!r.impact.memory.missingPurpose.includes("ENT-ARCHIVE"));
  assert.ok(!JSON.stringify(r.impact.memory).includes("ENT-SIDE"));
  assert.ok(r.focus.decisions.some(d=>d.id==="MEM-HISTORY"));
  assert.ok(validateMemoryGraph(mappedGraph().replace("tests/bill.test.ts","../elsewhere.ts"),manifest,
    {inspectionOnly:true}).some(x=>x.includes("invalid or duplicate check")));
});
