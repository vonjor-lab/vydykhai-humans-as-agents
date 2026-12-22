const healthyState = `<!-- vydykhai:project-state v2 -->
# Project State: Example
Snapshot as of: event-7
## Control Snapshot
Governor: HEALTHY | Receipt: gov-7 | Trigger: activation | Audited incident: none | Basis event: event-1 | Route: deterministic close
Project Guard: ACTIVE | Runner: local-scheduler/guard-example | Independent: YES | Event route: durable-outbox-and-context-watermark | Schedule: every-30-minutes | Last proof: now/PASS/scheduler | Wakeup: active-orchestrator-pointer | Incident: none
Human attention: NONE
Orchestrator health: HEALTHY | Context: current | Profile: ORCHESTRATOR / maximum / current | Last compaction/context-loss signal: 0 / none
Work origin: PASS | Advisory contract: CONTROL_ONLY | Accepted evidence owner: durable source | Last checked: event-7/now/adapter
Last independent check: now / state+graph+tracker / PASS | Same-class failures since repair: 0
DOD Control Line: accepted visible baseline -> close actor flow -> smoke -> continue
Memory coverage: graph v3 / watermark event-6 / CURRENT+NEXT+PRIOR_MISS PASS
Agent routing: latest flagship | Resolved: ORCHESTRATOR maximum / DISCOVERY deep / EXECUTION efficient | Checked: now | Fallback: none
Coordination inputs: shared notes / PASS | Intake: direct | Active alignment / latest delta: none
Environment adapter: native | Context mapping: task
Orchestrator rotation: stable | Candidate / previous: none
Scope freshness: 7 | Last project-level check: now / event-7 / PASS
## Current DOD
- Current DOD: actor completes the flow
## Execution Leases
| Work | State | Owner |
| --- | --- | --- |
| WORK-1 [DOD] — close actor flow | WORKING | task-one |
## Pending Return Inbox
| Receipt | Work / sender | State |
| --- | --- | --- |
## Detours And Recall
| ID | Meaning | State |
| --- | --- | --- |
| DET-1 | revisit copy at review | OPEN |
## Active Work
| Task | State |
| --- | --- |
| WORK-1 [DOD] — close actor flow | In Progress |
## Decisions And Blockers
- none
## Safe Continuation
- task may continue
## Next-Best-Action
\`\`\`json
{"schemaVersion":1,"id":"NEXT-7","work":"WORK-1","action":"Finish the accepted actor flow","owner":"task-one","state":"WORKING","evidence":"launch-7"}
\`\`\`
<!-- vydykhai:project-state:end -->
`;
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

export const fixtureRanges=[0,1,2,3].map(i=>["decision-"+i,"revision-2"]).concat([["artifact","revision-2"],["inventory","revision-1"]]);
export {healthyState,node,graph};
