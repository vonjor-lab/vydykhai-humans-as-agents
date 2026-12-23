# Supported Context Preparation
## Role contract
- **Purpose:** supply all applicable task meaning with the smallest sufficient working context, not summarize the whole project.
- **Inputs:** owner-defined outcome and boundary, relevant memory/code-map anchors, module owner and accepted baseline, source access and known gaps.
- **Actions and boundaries:** trace applicable decisions, invariants and affected dependencies to originals; distinguish current meaning from superseded history. Use public contracts before implementation. Do not invent missing facts, change authority or certify independent acceptance.
- **Output and recipient:** one source-backed packet. Even for plain text, show the user effect, exact public fields and guards, where they reach each receiver, a working example and its nearest control. Use approved contracts or open checks. Name the existing rule to reuse, applicable constraints and the first missing fact with its lookup. Keep private evaluation cases outside the packet. For cross-module work use [change impact](memory-recall.md#change-impact).
- **Evidence:** source/version applicability and coverage of the touched dependency chain; executor readback of material constraints. A hash proves identity, not understanding or semantic completeness.
- **Failure and exit:** expose a specific missing or contradictory link for bounded discovery or memory repair; do not silently omit it. Once sufficient, stop; reopen only for an identified gap and return a targeted supplement, not repeated whole-packet preparation. Independent PRE remains required where the adopted mode requires it.

The agent prepares a task from ordinary reviewed inputs using `context-prepare`; the person states the desired work and makes existing semantic decisions. No manual hash graph, test helper, provider call or hook installation is required.

## Inputs and ownership
Use `examples/context-preparation/package-product.json` as the current input shape (`package.json` and `package-modular.json` are legacy fixtures). Paths are workspace-relative. Run the installed entry from that workspace. Copy the example into a separate scratch workspace; its Candidate deliberately lacks the new case-insensitive fix.

New prepared implementation tasks use [module-bound packages](module-context.md) (`context.package.v3`, including goal/necessity alignment and the product navigation below); compatible `context.package.v1` declares owner, task/worker/scope/action/Candidate files, module boundary/oracle/verifier, original complete event exports, explicit event and assertion dispositions, relevant dependencies and existing shared artifacts. Every assertion names a unique literal source quote, scope, reason, target, supersession and any deferred trigger/owner gate. The builder computes byte ranges and hashes; it cannot decide meaning or certify unseen history. An event without assertions needs an explicit `no_change` or `evidence_only` decision. Missing classifications and unresolved required meaning block.

Shared artifacts are paths or `{path,startMarker,endMarker}` selectors. Selected sections are pinned individually, including multiple sections in one file. Unrelated section changes do not invalidate that binding. Sources, oracle, verifier and declared dependencies retain their exact identities. Candidate implementation may change after preparation: acceptance verifies its current behavior against retained and new examples. Do not list mutable implementation as an immutable dependency unless that restriction is intended. In consume tasks, Candidate files are consumer wiring; the accepted producer release/contract is an immutable dependency, not mutable implementation. Pin bounded release identity/observed remote revision rather than scanning its source tree; hashing bytes is not model-context loading.

Include agreed entry/mechanism, upstream and downstream public boundaries, actual runtime/test conditions and human-control decisions in the existing scoped sources/dependencies. Trace the promised result through every applicable delivery boundary, not only the next command: input, operation, retention, consumer selection and reopen when DOD requires them. Reuse contract/release/acceptance evidence; name unread, missing or incompatible links and their owner before dependent costly work. A declared link is not observed compatibility. Do not require irrelevant stages, inspect every implementation or repeat accepted checks; a gap holds only dependent action and may be the authorized work itself. Refresh changed evidence, not the whole packet. Never include secret values. Unexported human corrections and undeclared environment changes remain observation limits.

## Product Navigation In The Same Packet
`navigation.product` selects existing records, not another graph or owner registry.
Add `goalRef`, `outcomeRef`, `planRef`, nonempty `capabilityRefs`, and `modules`.
References are ids in task-scoped `navigation.references`; quotes, coordinates and source identities are checked.
Reuse one concise source section for related facts where appropriate. Do not copy
the whole plan or create a new record per claim. Align `goalRef` with the accepted
goal/necessity review; the owner checks meaning, not just matching identifiers.

Each module-access entry has exactly one product row:
```json
{"id":"module-id","owner":"producer","ownerContext":"visible-producer-entry",
 "ownerRef":"ownership","contractRef":"public-contract","route":"assist",
 "authorityRef":"scoped-assignment","reason":"Bounded help; producer retains responsibility.",
 "state":{"needed":{"status":"YES","referenceId":"goal"},
          "implemented":{"status":"YES","referenceId":"accepted-source"},
          "verified":{"status":"UNKNOWN","referenceId":null},
          "available":{"status":"NO","referenceId":"consumer-gap"}}}
```

`state` keeps four independent facts; YES/NO needs an applicable reference;
UNKNOWN may cite the limit or use null. Verification names revision/conditions;
availability names the user scenario. Implementation proves neither. The row
projects selected records, not inferred missing states.
`contractRef` selects a declared accepted contract revision. To change the contract, retain that immutable baseline artifact in `contractFiles` and separately declare/cite the editable contract as an owned Candidate; acceptance reviews the new contract. Do not bind authority to editable text. `ownerContext` retains
its durable human entry, even outside this project; it is not a workspace path
or a command to create a chat. The host must prove the actual dispatch separately.
`owner` routes to the current producer; the task worker must match. `assist`
retains a different producer and needs an explicit scoped assignment reference.
`transfer` is held as `PRODUCT_TRANSFER_PENDING`: finish the existing sole-lease
handover, retire the former execution route and acknowledge the successor before
preparing a current-owner package. Neither author identity nor an available subagent
implicitly transfers responsibility. `integrate` is only for consumed modules;
their private implementation remains inaccessible under module access policy.
The consumer's own module has its own producer/assistant/transfer row.
Plan confirmation, worker delivery/readback, supported command execution and
acceptance bind the same navigation. An ownership/product change needs a new
initial reviewed package, not a supplement that silently changes the assignment.
Affected independent alignment reviews bind the product meaning too; no new
review is required merely because the field is present. Legacy packets remain
readable with `productCoverage`/`coverageBasis.product = LEGACY_UNCHECKED`, never
certified adoption. New coverage is `SOURCE_BOUND_NOT_SEMANTIC_ACCEPTANCE`:
checks establish structure and pinned declared evidence, not source authenticity,
human permission, host interception, completeness or product acceptance. Product
claims use immutable sources, never mutable Candidate excerpts. Fresh `plan`
requires aligned product navigation; explicit `--compatibility legacy` is only
for legacy preparation, not adoption. Already approved legacy packets stay readable.

## One ordinary path
**Clarity trial.** For a proven isolated edit within current authority use the original request directly. No preparer, graph lookup or index. If a link, uncertainty or changed boundary appears, stop that part and identify the gap. A shared task uses one trusted owner call, for example JSON `{"clarity":true,"request":"Preserve explicit zero","targets":["src/quote.ts"],"scope":["src","public"],"graph":"graph.md"}` on stdin to `node scripts/vydykhai.mjs work --focus`. The owner approves public paths, graph, entry and receiver contracts independently. Include all relevant consumers in scope. Use `index:true` only for an unresolved code question with a trusted adapter. For measured local replay omit graph and set `local:true` only after confirming isolation.

Keep the JSON response private. Send only `assignment` once under existing task and host controls. DIRECT echoes the exact request. PREPARED groups identical constraints and keeps distinct conditions and gates. HELD sends nothing. Resolve the specific conflict with the owner, or split oversized work without dropping obligations. Never edit the graph or run infrastructure from a worker assignment. Return a meaningful change with its source and check, if any.

On a prepared return repeat the same input from the independently read candidate with the saved `receipt` and `base` directory of the original snapshot. Include `hygiene:{checkpoint,observation}` when the existing Work Hygiene Check is due. REVIEW is pending owner review. Inspect the complete diff beyond the declared scope, unknown imports, registrations, all receivers and actual current behavior. A receipt detects drift within supplied evidence only. Reconcile any drift before continuing. A hygiene proposal grants no deletion. Use ordinary acceptance and return sync.

Legacy FOCUS sends focus once. On a protected HELD result, readOnly.rules is for authorised graph readers to inspect the shared data contract. Keep the operation blocked. Never use these rules as a partial assignment or an access grant. Keep impact.gap, unresolved and review with the owner. Resolve gaps independently. On a name miss, approved targets can resolve one exact contract path or implementation file/directory in the map. A directory ends in /. An ambiguous match needs the owner. Never open a path from the map. A confirmed entry can resolve a name miss. For known transfers pass existing public outcomes independently of the graph. A discrepancy or oversized assignment requires owner review, never a partial brief. Use the managed draft only for a bounded change with a trusted host, independent registrations, public checks and a measured budget. Include approved test inputs such as JSON when building the source snapshot. Missing sources require a fresh read. For authorized drafts follow [Change impact](memory-recall.md#change-impact). At a hygiene checkpoint `work --hygiene` compares checkpoint and observation JSON without removing anything. For a confirmed product package on the existing path the owner supplies the output of `work` to the assigned worker. Keep ongoing `brief` deliveries on their original response and ack path. Existing read deliveries keep their original ack contract, with limited evidence. Never switch modes to bypass a rejection. Replace the sample identities and paths with the actual assignment. These commands illustrate separate decisions. Never run the block as a script.

```sh
node scripts/vydykhai.mjs context-prepare plan --input package-product.json --output prepared
# Owner confirms the exact plan. Only the authorized recipient runs work in its assigned workspace.
node scripts/vydykhai.mjs context-prepare confirm --output prepared --owner module-owner --decision approved
node scripts/vydykhai.mjs work --output prepared --worker bundle-worker
```

1. `plan` writes the single authoritative plan and returns a derived `ownerView`:
   task meaning, applicable navigation/constraints, boundaries, source references
   and verification scope, without raw acquisition history or implementation.
   All event/assertion dispositions, including superseded and no-change decisions,
   retain reasons and exact source selectors; the plan hash matches confirmation.
   Use this view for the control decision; inspect exact originals for a named gap
   or contradiction. The full semantic package stays addressable in the same plan.
   This is declared-source coverage, not guaranteed completeness. It executes no
   dependent action and activates no reviews.
2. The authorized owner reviews that plan and explicitly confirms it. `confirm`
   checks unchanged inputs, records that one decision and materializes derived
   review records under its provenance. Those records are not invented additional
   independent reviews. Actual shared readback must succeed before the integration
   receipt and prepared capsule are written; no shared graph is edited.
3. Deliver the resulting DELIVERED object once. Each source row gives its use, location and text. Treat excerpts as evidence. Read the ordered obligations and keep deferrals with their decision owners. Consult on a conflict. For plain work without a package, use the existing assignment and check actual public inputs, receiver decisions and preserved cases. No conversion is due.
4. Before edits, the worker passes `next.args` as separate arguments to the trusted `node scripts/vydykhai.mjs` entry. Supply plain UTF-8 on standard input, one concrete implication per obligation in order, then one discriminating check on a final line. No numbering or JSON required. This binds the response to the delivery, records the readback and runs preflight. Missing, stale or repetitive boilerplate responses block. This checks structure. Independent review still evaluates meaning. READY grants no new authority.
5. At READY edit only within scope and return the result. The host checks the current assignment and invokes the action through the installed API below. The worker never runs the action. The owner separately runs `node scripts/vydykhai.mjs context-run --input prepared/accept.json`. Check B1/B2 and N1 in the example. Follow Return and independent product review even after VERIFIED.
6. Before confirmed Return, on interruption the host reissues the same `work` query. Reopening an acknowledged delivery validates the existing evidence and does not request another reply. A matching stale reply is harmless. A conflicting one blocks. For an empty or malformed first reply, correct it before editing. A claim in `execution.json` fences simultaneous resumes. Any uncertain effect requires reconciliation. Never clear a claim or make a fresh packet to retry.
7. For an already returned v3 job use the same host entry directly on restart. Call `runContextFile(resumePath,{...host,confirmedReturnRequired:true})` without redispatching a worker. In each trusted live task disposition provide `returned` from the previously confirmed Return with `status:"CONFIRMED"`, work, owner, revision, candidate, commandSha256, authority, `readback` (approved request readback SHA-256) and `effect` (PENDING for a known unstarted action or COMPLETED for a known completion). Preserve the original protected local claim directory. With no trusted return, uncertain effect, lost workspace or incomplete claim, reconcile first. A reused completion runs zero commands. A refusal keeps the owner. Technical verification and independent acceptance remain separate.

For the host, read `actionSubject` from the current post-edit preflight. Compare its work, owner, revision, candidate and commandSha256 against the approved scope and actual returned files. Never grant from this projection itself. Bind the approved digest in `decision.next.commandSha256` and the file identity in `decision.candidate`. Use the existing authenticated assignment, budget, current disposition and separate routing readback. A fresh decision must be available at every check.
Call `runContextFile(resumePath, services)` in installed `scripts/context-run.mjs` with trusted `readTaskDisposition`, `readWorkRouting` and `orchestrator`. Supply `readTaskImpact` for enrolled work and preserve existing host dispatch, Return and confinement services. The ordinary CLI has no authority provider. A withheld or stale grant blocks the prepared launch. These checks cover one local delivery. Enforce filesystem isolation and direct command restrictions outside the worker.

Existing v1 readbacks remain supported. Their `read` delivery uses the former worker evidence file and does not attest structured coverage. Preserve that route for ongoing work. Neither route is a native sandbox or an authentication service. With structured readback and host disposition checks enrolled, context-run also validates the sole workerStep against the host route on command boundaries. Resume requires implement, acceptance requires verify. Ordinary work uses one [brief](context-routing.md#bounded-autonomous-assignment). Standalone preflight can only check the declared packet. It cannot observe an external pause or authorize a command.

Changed source meaning needs a new reviewed package in a fresh output directory; unchanged calls are reusable. Output collisions, crossed task packets, stale approvals, changed selected inputs and missing worker readback block. Preparation does not overwrite a previous packet or erase its pending state.

## Optional cheap preparation
Check context sufficiency for every task. Reuse an adequate current packet; use the opt-in `PREPARATION` profile when context is missing, stale or scattered. Start from the ordinary module map/index and entity-linked memory, then Module Contracts: public-use sections and fixed releases for consume, maintainer design and owned code for change/create. Missing map or prior decision is a visible gap, not permission to fabricate a complete history. Mechanical file/symbol indexes should link existing contracts; do not create duplicate prose documentation or split proven code solely to meet a universal line count. Update affected contracts/map links with the owning increment; reusable semantic changes remain owner-reviewed. Stop retrieval at an accepted public boundary, including composites: deliver its relevant obligations, not every child's source or algorithm history. Changing a composite needs its own maintainer context plus child public contracts; expand inside a child only for a separately scoped change or evidenced diagnostic question. Cheap retrieval is not permission to scan every closed module.

Preparation is bounded evidence retrieval in an ordinary focused context, not another management layer. Prefer deterministic lookup for known paths/ids. A cheaper retrieval model may select source excerpts when qualified for that class, but cannot certify semantic completeness or independent acceptance. The preparer owns applicable source/dependency coverage; the orchestrator owns boundary decisions. Where separate preparation is unnecessary, the owner performs that limited selection from contracts. Unresolved meaning goes to bounded Discovery. Record actual model/effort and supported fallback under the accepted project policy; preserve explicit human choices. Do not automatically run a cheap-then-strong cascade or oscillate models after failures.

The optional `navigation` object in `context.package.v1` contains `taskId`, `worker`, a distinct `preparedBy`, `outcome`, `references`, `constraints`, `gaps`, and owner-issued `assignment`; see [Context Routing](context-routing.md). Each reference declares `id`, workspace-relative `path` copied from the actual file inventory, exact `quote`, `purpose`, `appliesTo` (`task` or `preparation`). By default omit line numbers: the builder resolves a unique literal quote and computes inclusive `startLine`/`endLine` and hashes; no model-authored Markdown links. Ambiguous/missing quotes require source selection, never fuzzy matching. Explicit `startLine`/`endLine` remain supported and strictly checked, never silently repaired. Each constraint has `text`, `appliesTo`, `referenceIds`. Each gap has `text` and boolean `critical`; critical gaps block implementation handoff, not an authorized scoped research task to resolve them. For this route the owner declares nonempty `module.contractFiles` from the module map/graph independently of the preparer's found-code list. Each must have a task-wide cited quote; an omitted contract blocks. Review the complete applicable contract for the declared use/change mode, not just a keyword hit or all maintainer internals. Distinguish an unavailable source from an available but unread source: neither proves absence of the underlying decision. Recover existing access decisions before asking again; follow [safe pointer recall](memory-recall.md#operational-recall), separating historical authority from current readiness. The builder checks bounds/quotes and computes file hashes. Owner review still decides semantic coverage, correct audience and unresolved contradictions; structural checks cannot detect a wrongly classified natural-language rule.

Only task-wide references/constraints and assignment identity reach `navigation.json` and worker `read`; the preparer's question stays in the owner plan. Preparation-only read-only restrictions do not grant or remove executor rights; actual authority remains the current task. Real task-wide read-only rules stay. Navigation inputs are pinned by the existing plan except declared mutable Candidate/implementation files: their cited hashes describe the pre-change baseline, not a ban on the authorized edit. After edits use current-code `context-run` checks; re-prepare navigation if it must describe the new revision. The complete original semantic classifications remain mandatory; navigation is not a replacement for the Memory Brief, source coverage or owner confirmation.

At the initial approved handoff, use a fresh authorized execution context with the checked packet, not preparer history. Model switching in the same conversation does not remove history. Verify native readiness, packet read/ack and first action; no ACK-only pause. Unsupported fresh-context capability stays LIMITED. A gap returns to preparation and the same logical task; it does not require an immortal conversation. At a safe boundary an authorized successor may continue that task, preserving its identity, candidate and spend, with the old executor inactive. Never create competing workers or rotate an in-flight effect. Orchestrator rotation retains its separate human-confirmed migration rule.

Keep durable memory separate from working input. Use the [working-selection and context-pivot protocol](memory-recall.md#working-selection-and-context-pivot) when the current selection is incomplete or wrong, not only oversized. Retrieve graph anchors for the current goal and module, then applicable contracts, negative findings, authority and exact source selectors. Archive access remains available; no whole-history export, recursive child implementation or global graph rebuild by default. Every expansion names a concrete unresolved question and stops when answered. Full logs/pins remain artifacts; return outcome, changed identities, failure evidence and next action, not repeated full manifests. Semantic obligations must not be dropped to meet a token target.

Before dispatch choose a task-class input budget and record its rationale in the existing packet/lease; no universal hard cap. Include host instructions/history/tool overhead, not only capsule bytes. If native telemetry is absent, economy is UNPROVEN, not zero. At the first action and material repair/role boundary compare actual request input with that budget. Overshoot triggers the existing safe-boundary reframe: identify inherited history, oversized outputs, unnecessary retrieval or genuinely required complexity; compact/rebind an authorized context or record a justified exception. Do not interrupt DOD work, truncate required evidence or add a timer/model check for every tool call.

Use `context-prepare measure --input usage.json` for a read-only assessment. Input `context.usage.v1` has `owner`, `taskId`, positive `maxInputTokens`, boolean `complete`, `unknownCosts`, and `samples`. Each sample has a unique request `id`, `role` (preparation/execution/review/recovery/coordination), actual `model`, `effort`, `evidence`, `inputTokens`, `cachedInputTokens`, `outputTokens`. Supply deduplicated per-request telemetry, never cumulative session totals; merge rotations without double counting. Completeness is a caller declaration. The command cannot authenticate telemetry or shrink the host context; an alert is not adoption or authority.

The migration packet retains goal/acceptance, current candidate/effects, unresolved UNKNOWN, applicable negative findings, human questions/pauses, model/fallback authority, independent reviewer, cumulative usage, remaining step and Return route. The recipient proves retrieval/application against these sources before the old context is released; a small summary alone is not coverage. Preparation may use the lowest proven capable factual model; uncertainty returns to the owner, not a cheaper invented decision. Preserve the accepted reviewer profile. A model switch alone earns no context-saving claim.

Record all roles, input/cached/output, elapsed time, retrieval and repair to accepted outcome, including preparation overhead. Cached input and reasoning output are subsets. Separate monetary cost, credit proxy and subscription allowance; concurrent activity prevents causal quota attribution. Compare a suitable retained baseline and the next real task with quality/coverage and retained behavior; without comparability, report measured size only, not percentage savings. No mandatory repeat experiment. Match the final receipt to current task/artifact; accepted installation does not establish this economy.

## Optional lifecycle adapter
`ack` also emits an inert `hooks.template.json` for one declared action. The common command path above works without it. Installing/reviewing/trusting an exact native definition is a separate opt-in adapter step; no global settings are touched and no other task inherits interception. See [Context Hook Adapter](context-hook-adapter.md) for limits and host requirements.

After an actual callback writes a source event, the authorized owner can use:

```sh
node scripts/vydykhai.mjs context-prepare bind --output prepared --owner module-owner --event prepared/hook-metadata/event-KEY.json
```

This binds only an exact observed prompt body already covered by this approved package. A different or ambiguous body blocks until its meaning is reviewed in the ordinary preparation path. Existing event bindings, conflict markers and action observations remain intact. Hooks admit the host-owned action; they do not execute it or grant permission. Tested callback transport alone does not establish native adoption or complete live history.

## Interrupted Preparation
`PREPARATION_LOCK_HELD` means another preparation owns the output, not corrupt input. Do not rebuild the packet or replay effects to bypass it. After an actual interrupted process, the existing owner reconciles the saved plan, confirmations, acknowledgements and action outcomes. Only then use:

```sh
node scripts/vydykhai.mjs context-prepare recover --output prepared --owner task-owner --decision reconciled
```

Recovery requires a dead PID on this host, archives the old lock with its owner and reconciliation record, and runs no task command. It is an owner attestation, not independent acceptance or proof that UNKNOWN effects are resolved. Continue only the next authorized step against retained evidence. Live owners, foreign hosts, incomplete/legacy ownerless locks and uncertain liveness stay blocked; never remove them on age alone. An interrupted recovery remains a named gap, not permission to retry by deleting files. Reuse observed evidence; do not kill a real worker or manufacture a failure just to demonstrate adoption.
