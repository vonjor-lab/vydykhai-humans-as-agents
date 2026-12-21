# Project Memory Graph Template

This is one **logical** graph, not a single-document size limit. Use [Memory Retention And Storage](memory-storage.md) for stable-id updates, capacity checks, visible pending writes and lossless storage expansion. An inline graph and a verified multipart snapshot use the same meaning/schema; a successful file split is not semantic acceptance.

Use one shared graph per project or product stream. Project State is current control memory; this graph is reusable semantic and decision memory; linked briefs, meetings, messages, tasks, PRs, code, and accepted artifacts are episodic evidence. Use [Context Route](context-route.md) for goal-to-evidence navigation and [Module Contract](module-contract-template.md) for the current purpose, interfaces, algorithm, and verification of durable modules and capabilities.

Graph v4 separates a stable entity map from atomic current meaning. The entity map answers what this thing is, where it belongs, what it consumes or produces, and what depends on it. Memory nodes answer what is currently required, decided, learned, promised, or safely locatable about those entities. Do not turn an entity anchor into a long knowledge document or copy raw history into current memory.

Build an existing project's v4 Candidate beside its accepted graph. Graph v3 remains readable during migration. Cut over only after source coverage, natural retrieval, task-application, and update replay pass. Publish the logical graph snapshot atomically from integrated events, whether stored inline or through a verified manifest. Never append current meaning after the end marker or make chat history, module documentation, or a visualization another competing memory graph.

```md
<!-- vydykhai:project-memory-graph v4 -->

# Project Memory Graph: <project or stream>

Project State: <link>
Operating Brief: <link and accepted revision>
Source ledger: <durable location or this graph's Source Coverage Ledger>
Watermark: <last integrated event id / revision / date>
Declared anchors: <current anchor count>
Declared routes: <current entity-route count>
Declared nodes: <current node count>
Last compaction: <date / trigger / previous snapshot>
Last reflection: <event / miss class / result>
Last retrieval check: <CURRENT/NEXT/CROSS_DOMAIN/PRIOR_MISS receipt / evaluator / result>

## Anchor Index

| ID | Kind | Canonical name / real-world aliases | Scope / identity | Documentation / implementation | Source / checked |
| --- | --- | --- | --- | --- | --- |
| ENT-01 | <OUTCOME / ACTOR / JOURNEY / MODULE / CAPABILITY / ENTITY / SURFACE / CONTRACT / DATA / ARTIFACT / SYSTEM / OPERATION> | <stable name; phrases people, tasks, UI, and code actually use> | <what this identity includes and excludes> | <for MODULE/CAPABILITY: contract: path-or-link; implementation: paths/services; otherwise accepted artifact or NOT_REQUIRED: reason> | <durable source / date or revision> |

## Entity Routes

| From | Relation | To | Applies / qualification | Source / checked |
| --- | --- | --- | --- | --- |
| <ENT id> | <part-of / serves / produces / consumes / depends-on / stored-in / constrains> | <ENT id> | <scope, direction, and material qualification> | <durable source / date or revision> |

Product view: JOURNEY serves OUTCOME; outcomes link to parent goals. Use participant language and aliases only for the same meaning. Compose child JOURNEY part-of parent JOURNEY; each JOURNEY depends-on its required CAPABILITY. Reuse ids. Containment has no cycles; alternatives are not mandatory steps.

## Current Memory Nodes

Technical view: OPERATION part-of a CAPABILITY or directly part-of a JOURNEY; it depends-on its MODULE and prerequisite operations, and produces/consumes a CONTRACT or DATA. Qualify handoffs with trigger, identity/version and expected receiver state (including material refusals/retries). Link observed evidence and revision; intended or manually bypassed transitions are not verified. Attach reasons, limits and rejected alternatives to the relevant anchors. Follow module contracts to code/tests.

Recover one active or retained journey at a time in the existing Candidate. Bind each decision and its coverage gap to the narrowest true scope. Reserve module-wide scope for genuinely shared obligations. A condition belongs in Applies / exceptions even if a trigger also mentions it. Before adoption compare each real producer, input and receiver against independent public cases in both directions. Replay one exception and a neighbouring scenario after a fresh ordinary request. Structural validation alone cannot detect an omitted handoff. Reconcile planned outcomes and retained successes with observed handoffs. Preserve ids, sources, obligations and rollback. Merge equivalent assertions; retain superseded reasons and rejected alternatives as history, not active instructions. Qualify unknown/conflicting links. Before shared cutover, independently probe two natural requests and reverse contract impact against sources, excluding unrelated siblings. Compare obligations and packet size before and after unrelated growth. Keep uncovered scope explicit.

### MEM-01 - <short atomic title>
- Type / status: `<INVARIANT / REQUIREMENT / DECISION / LESSON / COMMITMENT / IDEA / POINTER> / <ACTIVE / PROVISIONAL / CONFLICT>`
- About: <canonical ENT ids where this assertion applies, not every participant or store mentioned>
- Recall when: <ordinary aliases plus event, task touch, condition, or checkpoint>
- Because: <why this one meaning matters to the current course>
- Apply: <one current independently applicable statement>
- Avoid: <rejected path or none>
- Verify: <observable evidence that proves application>
- Applies / exceptions: <trigger and exclusions; bind action-specific limits to the action, shared safeguards to the common boundary>
- Owner gate: <owner and pending human decision, or none>
- Return / close when: <COMMITMENT trigger, checkpoint, closure evidence, and owner; otherwise NOT_REQUIRED>
- Protected pointer (POINTER only): <owner | protected reference, never value | environment and scope | allowed non-destructive route | last safe check time, result, and source | expiry or re-entry condition>
- Relations: <type -> one canonical ENT or MEM id; type -> another id, or none>
- Source / checked: <durable evidence link / date or result>

## Source Coverage Ledger

Process a source range once, then revisit only a changed revision or a declared gap. User corrections and participant decisions are sources, not model narration. Later evidence may supersede earlier meaning but never erases its provenance.

For a task requiring `retained-progress-v1`, `Checked` points to the bounded intake/classification/integration receipts in [Context Route](context-route.md#bounded-reference-caller). Sources are inventoried independently of MEM ids; observed ranges differ from classified prefixes. An unclassified range remains pending even without a node. Reviewed no-change receipts do not advance the semantic Graph watermark. Existing columns/schemas remain readable; receipts do not create a second graph.

| Source / participant | Range / revision | Anchors | Current nodes | Coverage | Gap / supersession | Checked |
| --- | --- | --- | --- | --- | --- | --- |
| <brief / dialogue / meeting / task / PR / code / artifact / participant packet> | <bounded range or exact revision> | <ENT ids> | <MEM ids or none> | <COVERED / PARTIAL / CONFLICT / UNAVAILABLE / EVIDENCE_ONLY> | <exact missing source, conflict, or superseding node; none when covered> | <actor / date / receipt> |

## Pending Memory Events

Every material task return, meeting decision, correction, detour, recall request, or acceptance is classified as one semantic event or `NO_CHANGE`. Only a semantic event enters Pending Memory Events and advances the graph watermark; `NO_CHANGE` remains a source receipt and routine control events never rewrite Graph. Events remain pending until any required task-owned Module Contract update is present in the accepted Candidate and the graph plus owning control records are rebuilt and read back.

| Event | Trigger | Before / Now / Why | Anchors | Miss | Action | Source | State |
| --- | --- | --- | --- | --- | --- | --- | --- |
| <id> | <task / meeting / acceptance / correction> | <compact delta> | <ENT ids / unresolved terms> | <NONE / ABSENT / RETRIEVAL_MISS / APPLICATION_MISS / VERIFICATION_MISS> | <ADD / REFINE / SUPERSEDE / RETIRE / CONFLICT / NO_CHANGE> | <durable link> | <PENDING / INTEGRATED / NEEDS_HUMAN> |

## Live Retrieval Probes

Coverage is current only when fresh actors can reconstruct executable meaning from ordinary language and carry it through a task. Start a Candidate with cheap unhinted real-task probes before any broad evaluation; a miss blocks promotion and becomes the targeted regression. Keep exactly one current active-work probe, one immediate-next probe, one cross-domain consumer probe, and the latest proven miss. Replace them as work changes and retain older receipts as linked evidence.

For [memory review](memory-recall.md#memory-review) write an independent executable expectation in column three, e.g. `check MEM-RATE !ENT-OTHER`. Require a MEM id, prefix a forbidden neighbour with ! and include every expected transfer as `ENT-QUOTE>ENT-DATA>ENT-DOWNSTREAM` for CROSS_DOMAIN. Include the pointer MEM id when a protected stop is expected. Access remains separately gated. Keep behavior and evidence in the following columns. Legacy prose needs binding. In Recall when use short literal user phrases separated by semicolons. A unique active rule can supply a missing anchor. Ambiguity requires discovery.

| Slot | Raw trigger | Expected route and executable action or gate | Observed brief / application evidence | Result / checked | Regression source |
| --- | --- | --- | --- | --- | --- |
| CURRENT | <ordinary language for current work> | <vertical route plus Apply / Avoid / Verify or BLOCKED> | <brief and task evidence> | <PASS / MISS / date> | <source> |
| NEXT | <ordinary language for immediate next work> | <...> | <...> | <...> | <...> |
| CROSS_DOMAIN | <ordinary request touching one entity whose consumers cross modules or systems> | <parent purpose, dependencies, consumers, commitments, docs, and verification> | <brief and task evidence> | <...> | <...> |
| PRIOR_MISS | <latest representative miss language> | <...> | <...> | <...> | <source> |

## Legacy Source Map

| Previous id or artifact | Current anchor/node(s) | Coverage | Recall / action check |
| --- | --- | --- | --- |
| <Graph v3 / Intent Trail / Idea Memory / task / decision source> | <ENT/MEM ids> | <covered / superseded / evidence only / ambiguous> | <ordinary future-work query and expected result/gate> |

<!-- vydykhai:project-memory-graph:end -->
```

Rules (structural checks do not prove semantic coverage):

- Anchors are navigation addresses, not prose containers. Use one stable identity across human terms, UI labels, code names, and historical aliases. `JOURNEY`, `MODULE`, and `CAPABILITY` create the goal-to-implementation spine; `ENTITY`, `CONTRACT`, `DATA`, `ARTIFACT`, `SYSTEM`, and `OPERATION` describe inputs, outputs, persistence, integrations, and execution boundaries. Do not create a new kind when one of these plus a typed relation expresses the meaning.
- Keep one direction per route; navigate both ways. `part-of` composes; `serves` explains purpose; `produces` and `consumes` pair a handoff; `depends-on` requires a prerequisite; `stored-in` locates data without invoking store maintenance. Identify current vs historical sources and derived views; record what version crosses the boundary and how receipt is proven. `About` locates context, not a prerequisite. Bind each mandatory limit with `constrains` to what it restricts. Check both the protected action and a neighboring action that must remain distinct. Do not add inverse duplicates such as `used-by`.
- Every non-actor anchor must connect to an `OUTCOME` through entity routes. Every anchor must participate in a route or current node. A disconnected anchor is not retrievable project memory.
- Every durable `MODULE` and `CAPABILITY` anchor uses `contract: <path-or-link>; implementation: <paths/services>` to link a current Module Contract and exact implementation boundary. A helper, file, or temporary experiment that has no durable behavior, decisions, consumers, or independent documentation need not become an anchor.
- A node contains one independently applicable, verifiable, and supersedable meaning. If one clause can change without changing the rest, split it. `INVARIANT` is a durable boundary; `REQUIREMENT` is a demanded behavior; `DECISION` is a current choice; `LESSON` preserves reusable cause or failed-path learning; `COMMITMENT` is an unresolved promise to return; `IDEA` is valuable but outside the nearest DOD; `POINTER` safely locates operational knowledge without copying it.
- A `COMMITMENT` is never an orphan note. It names affected entities, ordinary recall aliases, owner or decision gate, exact return/checkpoint condition, closure evidence, source, and current status. Intersect commitments before topical ranking so a lower lexical match cannot hide a required return.
- Current meaning and evidence stay separate. Update `Apply`, `Avoid`, `Verify`, scope, relations, and provenance; link chronology instead of copying it. Use `supersedes` rather than leaving competing current rules. Prefer one typed relation per semicolon-delimited item; existing comma-separated target lists remain readable during v3 migration when every target resolves.
- Task contexts never rewrite shared memory. When accepted behavior changes, the owning task updates affected project-owned Module Contracts in the same Candidate and returns source-backed graph candidates plus exact documentation impact. The orchestrator integrates unseen durable events after rereading the watermark, recomputes on concurrent change, and atomically rebuilds only the shared graph. It never edits product code or Module Contracts. Node/anchor/route counts, watermark, source ledger, pending events, probes, start marker, and end marker must agree before publication.
- On cold-path work, resolve exact anchors and aliases, intersect open commitments/checkpoints, traverse the vertical spine and applicable cross-domain routes, then filter by authority, status, scope, applicability, and supersession. Use linked Module Contracts by consume/change/create intent: public interface and release/dependency evidence for consumption, maintainer rationale and owned code for authorized development. Preserve parent/child capability links, approved boundaries, release identity and proof limits; do not expand a consumer route into every internal algorithm. Return complete applicable `Because / Apply / Avoid / Verify / Source` items plus public connection or owned-code evidence. Raise `MEMORY_COVERAGE_GAP` when required meaning or documentation is missing, stale, or contradicted.
- Use bounded Discovery when a required route, accepted artifact, module contract, source qualification, or current implementation cannot be established; when several modules/systems are affected; or when the request is to recover previous behavior. The graph supplies the search map. Discovery reads only linked source ranges plus the exact gaps it uncovers, then returns repaired understanding before implementation.
- A correction, first human recall hint, missed return condition, or forgotten prior direction triggers Memory Reflection through [Memory Understanding Escalation](memory-recall.md#memory-understanding-escalation) before apology or patch: `Before / Now / Why / scope`, related anchors, `ABSENT / RETRIEVAL_MISS /APPLICATION_MISS / VERIFICATION_MISS`, smallest repair, independent source check, unhinted retrieval/application, and impact on active/queued work. A repeated hint reopens the failed repair chain, not another identical reminder.
- Acceptance records every brief item as applied, missed, contradicted, or not exercised; checks documentation impact; and links observed behavior back to outcome, affected entities, accepted artifact, and current code revision. A miss replaces `PRIOR_MISS`; dispatch replaces `CURRENT` and `NEXT`; a cross-module change refreshes `CROSS_DOMAIN`. At changed handoff acceptance or repeated failure, compare the affected planned transition with the actual receiver state and merged evidence. A missing link routes to the existing owner for repair; do not broaden a local success or rescan unchanged journeys.
- Compact at a milestone, rotation, duplicate cluster, retrieval miss, or loss of scanability. Preserve stable ids, aliases, entity routes, current meaning, typed relations, source coverage, old-id mapping, and immutable evidence. Compaction may reorganize; it cannot silently merge independently changeable meanings.
- Never store credentials, private payloads, production data, or recovery values. A protected `POINTER` records owner, protected reference without value, environment/scope, allowed non-destructive route, last safe check time/result/source, and expiry/re-entry condition. Use a separate alias per service, environment and role. Keep a safe procedure reference for a clean machine. Include the user’s ordinary task wording in the anchor. Rehearse after rotation or cleanup via [Operational Recall](memory-recall.md#operational-recall). A missing pointer is `MEMORY_COVERAGE_GAP`: recover authorized non-secret decision history through bounded preparation, not credential archaeology or a repeated permission request. Block the dependent protected action until its actual authority and current readiness are established; keep unrelated authorized work moving. Historical success does not prove a live session, and an untested session is not expired by inference.
- Run `node scripts/vydykhai.mjs control-check --state <exported-state.md> --graph <exported-graph.md>` before activation, graph cutover, or orchestrator rotation. Graph v3 remains compatible evidence during migration but does not prove v4 entity routing, documentation coverage, source coverage, or cross-domain retrieval. Promote v4 only through side-by-side inventory, natural probes, source-to-task application replay, visible loss/conflict delta, human confirmation, and retained rollback source.
