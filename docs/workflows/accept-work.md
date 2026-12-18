# Accept Work Workflow

Goal: prove the promised boundary in the shared [Module Delivery Cycle](module-delivery.md#prove-the-promised-boundary), then retain accepted progress and continue. Tool verification is not parent completion.

## 1. Reconstruct Baseline

Use source precedence:

1. latest explicit human decision;
2. approved compass, brief, DOD, patches, and deltas;
3. current issue, PR, accepted artifact, and verified repo state;
4. agent plan or handoff;
5. inference.

Identify the `Accepted Baseline`, current `Candidate`, contract-supplied Memory Brief and [Context Route](context-route.md), touched [Module Contracts](module-contract-template.md), any [Executable Memory Brief](memory-brief-envelope.md) plus its application receipt, material task-local pivots, targeted orchestrator patches, and any `Rejected Candidate` used as evidence. Compare actual scope with the inherited constraints and affected consumers; local green tests do not prove an unexercised cross-boundary outcome. Do not reconstruct unrelated Project State, raw meeting history, or the full Project Memory Graph. Summarize:

- actor outcome, needed capability, touched module/contract and evidenced DOD impact;
- scope/out of scope;
- scope freshness and baseline/candidate references;
- product loop or linked enabler;
- progress continuity and, for an enabler, `Unlocks / Still missing / next product slice`;
- after a context reduction, current-assignment readback and preserved decisions, constraints, findings and behavior under `context-routing.md#execution-context-at-a-safe-boundary`; use this same acceptance, include transition/recovery costs, and retain missing proof as pending rather than accepting a smaller input as quality;
- reported parent DOD impact; the orchestrator decides parent closure and sequence;
- Execution Lease identity/state and DOD Control Line contribution;
- human checkpoint;
- Lab/Peer Review contract when used;
- current approach and why material pivots replaced earlier paths;
- each executable Memory Brief item and whether it was applied, missed, contradicted, or not exercised;
- every required atomic item/clause/row id and the exact validation result when an executable envelope was supplied;
- outcome owner, recipient/dependency boundary, and any required recipient proof;
- material burn limit;
- verification route;
- documentation impact across purpose/boundary, inputs/authority, algorithm/invariants, outputs/consumers, accepted behavior, operations, and verification.

## 2. Inspect Delivery

For ordinary execution, self-check the whole useful outcome against DOD. Apply the shared managed mandate and record the risk decision in the Return. The owner can accept a bounded reversible change with direct evidence. When final REVIEW is due, supply the exact Candidate, original scope/sources, successful and negative proof, required docs and retained findings to a fresh reviewer. The reviewer accepts the final delta against the promised boundary, checking that retained proof still applies rather than repeating unchanged checks. Missing or stale evidence cannot pass. After a failed final review, retain findings and return to the owning task, keeping the executor unless a safe transfer is needed. Review the corrected final delta against the new Candidate with current evidence. Combine applicable consumer/course proof in this review when its contract covers it. Preserve human authority and the protected-host exception in [mode selection](independent-control.md#select-and-prove-the-mode); no new reviewer-of-preparer or per-attempt gate.

To close a parent via Return application, use the authenticated independent review claim and its distinct durable review Return. The actual parent `ACCEPT` Return names the current work and result owner in its first two `Task / context / PR / commit / artifact` segments and ends with the exact `task.candidate`: `git:<full commit hash>` or `sha256:<artifact digest>`. The authenticated verdict includes `finalReturnSha256` (the parsed parent Return block digest) and `effectsSha256` (SHA-256 of the canonical JSON of current `assignment.effects`, or of JSON `null` if absent). For affected resources the same verdict includes `resourcesSha256`, the SHA-256 of canonical JSON of the exact `currentAuthority.resources` observation. A commit alone proves neither effect nor resource scope. Verify these bindings at application and again against current exports at readback. Changed Return bytes, candidate, or effect scope require current review evidence; legacy delivery records alone cannot close the parent.

Review changed behavior, files/artifacts, Module Contracts and other docs, tests, smoke, unresolved comments, and participant impact. Compare documentation with current code and accepted behavior; disagreement is evidence, not a reason to choose one silently. Ignore unrelated local changes unless they affect acceptance. For graph-bound work compare [independent receiver observations](memory-recall.md#change-impact) with promises fixed before lookup. Check retained behavior on public inputs and reject redundant rules.
For `consume`, prove the public connection using the unchanged producer release; route any producer change to its owner under separate change scope. For `change/create`, require the human-agreed boundary, owned implementation/contract updates and versioned Candidate. Packaged readiness requires independent connection using only public documentation, the released artifact/endpoint and declared dependencies; private imports, hidden tuning, hand-carried intermediates or internal edits fail that claim. Leave unproven readiness pending rather than widening integration. See [Use, Change Or Create](module-contract-template.md#use-change-or-create).
For claimed autonomous multi-stage behavior, check the brief's control coverage: detection, operation selection, feedback, alternatives and termination are owned inside the module, not supplied by a supervising task or human between stages. A saved intermediate proves only the downstream boundary it actually exercises. Retain useful assisted demonstrations as evidence, but never promote them to autonomous acceptance. Newly added rejection gates or internal helper tests do not establish the full successful input-to-output path. Uncovered required transitions stay `NEEDS_FIXES` or pending evidence within the agreed scope; ask the orchestrator to resolve only genuinely new scope/authority, not to approve each ordinary correction. Independent consumer proof still uses public contracts, not internal control inspection.

## 3. Verify Exact Current Code

When the pinned task requires `retained-progress-v1`, call `context-run` operation `accept` under [Context Route](context-route.md#bounded-reference-caller). It executes the declared verification script and checks retained plus new observations against frozen source expectations and exact declared Candidate/input hashes. Applied ids cannot replace missing behavior evidence. Its `VERIFIED` receipt is bounded reference evidence; task/human acceptance and parent closure are separate. Return any source-authorized local overlay for orchestrator integration; the runner never writes shared meaning.

Verify only the risks changed by the Candidate. For runtime, integration, or state work, record:

- repo/worktree, branch, commit, and dirty state;
- backend command, cwd, URL, or not needed;
- frontend command, cwd, URL, or not needed;
- browser/app target and scenario;
- smoke result and skipped steps.

Start or restart runtime from the exact code being accepted. Old servers, old tabs, or another branch are not evidence. Avoid a paid setup path when an equivalent controlled entry proves the changed risk and that path did not change.

For a zero-spend or no-mutation contract, disable the dangerous capability when practical and record relevant counters before and after. That restriction limits what the test proves: a prepared fixture or disabled AI cannot establish fresh recognition or another unexercised producer. Missing access is a blocked proof, not a reason to replace the accepted mechanism. Agree any departure from the promised test conditions with the decision owner; retain the original path as pending until actually verified. Any accidental call, spend, or mutation remains evidence and cannot later be described as zero.

For a reusable module or end-to-end capability, compare the claimed applicability with evidence, not just passing examples. Before implementation, the owner defines supported input families, meaningful variations, failure behavior and the promised entry/output; acceptance checks independent held-out/edge cases and clean-start repetitions on one fixed Candidate. Replaying one input, renaming ids, iterating intermediate results or changing code between cases cannot establish independent successes. Disclose all normalizations, manual steps, seeded intermediates, attempted failures and untested stages. A documented production preprocessing step is valid only if inside the claimed reproducible route. Finite tests bound confidence; they never prove "all inputs".
If that evidence is missing, keep reusable readiness pending even when the example is useful. `ACCEPT_WITH_FOLLOWUPS` cannot defer the promised reuse proof as optional work: a narrower accepted outcome requires the decision owner's explicit scope change. Return Sync, Module Contract and shared memory must carry the same applicability and unresolved obligations, so later integration cannot promote sample success into a ready donor. Existing frozen new-behavior expectations express the required proof; a green reference-runner receipt alone cannot certify its semantic adequacy.
Derive the coverage inventory from the authoritative input/contract, not only the subset the algorithm processed successfully. Every required entity, region or stage must be accounted for as satisfied, failed or explicitly unsupported; skipped/unexamined members cannot disappear into a green result. Review that the oracle checks this completeness independently of the implementation's selection logic.

For authentication, data, storage, migration, deployment, or recovery work, verify the exact environment, least-privilege access, current safe runbook, backup/restore route, and a non-destructive preflight before mutation. Evidence may name only a complete protected pointer: owner, protected reference, environment/scope, allowed non-destructive route, last safe check time/result/source, and expiry or re-entry condition, never a credential, token, private payload, or recovery value. Missing fields, stale check, or unavailable access is `MEMORY_COVERAGE_GAP / BLOCKED` until repaired and rechecked.

For runnable data-backed handoffs, verify the exact schema/migration revision, a reproducible safe data source such as a fixture, seed, snapshot, or shared test environment, and the recipient's access before interpreting the recipient-side scenario. Missing or inaccessible required data makes the evidence inconclusive and the handoff `BLOCKED`, not a product failure. Never move production data, private payloads, or secret values through framework memory.

## 4. Compare

Check:

- goal, scope, and acceptance criteria;
- promised DOD movement;
- parent closure versus accepted sub-slice;
- preserved/replaced/added/remaining progress after any patch, split, or re-brief;
- visible product/operator loop or linked enabler: distinguish what is needed, implemented, verified for a specific revision under stated conditions, and actually available to the intended actor. When availability is claimed, require evidence of the selected revision, environment, access and representative user path; a release or lab pass is not that evidence;
- backing data/backend/permissions/recovery for UI work;
- Lab proof followed by production transfer and real-flow verification;
- Candidate ancestry and experiment decision; a Rejected Candidate is evidence, not the implicit correction base;
- continuation basis and material delta classification: `Inherited`, `Deliberately changed`, or `Unexpectedly changed`; unexplained unexpected change is not acceptable;
- applicable Memory Brief items and unresolved learning/approach evidence;
- each brief item's `Apply / Avoid / Verify` evidence and any new, corrected, missed, or contradicted reusable lesson;
- boundary consultations and whether an undeclared entity, shared mechanism, authority conflict, or ownership overlap was resolved before expansion;
- required Peer Compass Review and alignment;
- material burn and stop limits; applicable independent review actually dispatched, current verdict obtained and applied to this exact decision, not just requested; substantive consultation and no-progress use [Bounded Autonomous Assignment](context-routing.md#bounded-autonomous-assignment), without closing product DOD from assignment completion;
- Expansion Check route and, for maintenance, proof that the representative original flow became materially smaller/faster and recurrence is covered; backup, cleanup, migration, or a cap alone is containment;
- declared human checkpoint;
- whether its observable questions match the judgment that person owns rather than delegating technical verification;
- recipient-side exact-artifact/revision proof and agreed receipt: for a changed conclusion, can the recipient follow the delivered entry point to current evidence, distinguish what it supersedes and act on what remains open without a hint or redoing settled work? Hashes alone cannot answer this. For runnable data-backed work, verify the exact environment, schema/migration revision, reproducible safe data source, recipient access and representative scenario;
- tests, exact-current-code smoke, docs, and durable handoff;
- whether every touched durable module/capability has a current Module Contract and matching module-map entry in the same Candidate; new responsibilities join the project inventory, algorithm rationale and boundary/dependency changes are documented, and proposed modules/findings are not silently promoted or dropped. This checks affected coverage, not another full audit.

## 5. Classify

- `ACCEPT`: promised scope and checkpoint are complete.
- `ACCEPT_WITH_FOLLOWUPS`: useful scope is accepted, named follow-ups remain, and parent stays open when needed.
- `CHECKPOINT_READY`: the declared review artifact is ready, but a human decision or named dependency remains; deliver it before waiting, without claiming acceptance.
- `NEEDS_FIXES`: the promised outcome, loop, verification, or inheritance proof is incomplete and can be corrected within the task's authority and burn limit.
- `BLOCKED`: an evidenced unresolved decision, access, dependency, scope/authority conflict, or actual cap prevents the next required action. Name the boundary and resume condition; an unrun or failed local test alone is not a blocker.
- `OUTCOME_UNKNOWN`: a possible external/shared-state action has no reliable result. Freeze replay and reconcile exact evidence before continuing that action.

These are task verdicts, not raw tool statuses. Inspect the reason and side-effect evidence when a check such as `context-run` returns `BLOCKED`: a local behavior mismatch calls for task-owned correction, not automatic finalization. Missing source/approval or an unknown external outcome must still be reconciled; never bypass a failed gate or replay an uncertain action.

## 6. Finish In The Task Context

On an adopted controlled route, this technical task result is not the independent
control verdict. The orchestrator consumes the producer Return, performs its own
acceptance and actual retention, then enrolls fresh post-accept REVIEW through
[Independent Control](independent-control.md). Preserve the accepted artifact while
control/retention is repaired; neither the executor nor owner can self-certify that
independent episode. Dependent continuation needs its observed disposition.

Keep fixes, smoke, and manual merge in the owning task context. A local `NEEDS_FIXES` returns to correction and verification within scope/burn, not another request to "continue". Before a final answer, apply the completion rule in `task-context-handoff-template.md`; preserve explicit pauses and consult at a real unresolved boundary.

At each declared readiness result, human checkpoint, irreducible blocker, or terminal result, the owning task reports through its agreed authorized return route before waiting. Reporting readiness does not require the approval it requests and grants no merge, deploy, spend, or acceptance authority.

Apply [Return Authorization](task-context-handoff-template.md#return-authorization) before storage or delivery. A real host denial blocks that transfer, not the completed result or independent authorized work. Preserve current permission evidence and the local result; never treat a denied disclosure as a lost notification to route around.

- report DOD impact, human checkpoint, burn, verification, merge, risks, and recommended orchestrator action; the orchestrator applies [Course Review](framework-orchestrator.md#course-review) to decide parent state and next-best-action, without another preparer or repeated task review.
- for an enabler, report `Unlocks`, `Still missing`, and the next product slice/owner; do not close the parent from technical completion alone.
- distinguish required DOD gaps, retained commitments and optional `IDEA` candidates. A deferred keep retains its reason, owner and review trigger in the existing record. Accept only the proved scope; neither close a retained obligation automatically nor repeat unchanged reminders. Optional ideas alone do not keep an accepted task or parent open.
- report graph nodes applied, confirmed, refined, superseded, or contradicted; keep local-only lineage in the task.
- report `Documentation impact: NONE` only after checking purpose/boundary, inputs, outputs/consumers, algorithm/invariants, accepted behavior, operational dependencies, and verification; otherwise require the exact Module Contract update in the same Candidate and return its files/sections plus affected graph anchors. Missing required documentation is `NEEDS_FIXES`; the orchestrator integrates graph meaning/routes, not product documentation.
- report `Memory Brief result` item by item as `applied / missed / contradicted / not exercised`; a miss is evidence for orchestrator-owned Memory Reflection and a representative regression scenario.
- validate any `memory.application-receipt.v1` against the unchanged envelope; missing ids or mismatched authority/prompt/digest cannot be accepted as applied.
- report boundary consultations and any deliberately changed or unexpected surfaces.
- publish the corresponding Return Sync with learning/approach evidence plus `Memory candidates: NO_MEMORY_DELTA`, `task-local only`, or compact `ADD / REFINE / SUPERSEDE / RETIRE / CONFLICT` candidates containing type, current value, touch keys, relations, and safe source. The orchestrator integrates reusable candidates into the graph; the task never edits shared memory and not every task note is promoted. Resume from the result, revision, decision and open question; link the evidence instead of replaying the investigation. The independent recipient checks the original criterion against that same result.
- write that complete marked Return Sync to the durable task/tracker outbox first, then use its single accepted notification owner under Return Authorization (native by default, never parallel Guard delivery). An Action Receipt never substitutes for Return Sync, including a readiness or human-checkpoint result. Report only through `SENT`; the orchestrator owns `RECEIVED -> CONSUMED -> ROUTED`, the paired marked Return Route receipt, and lease closure. Native final text and task/thread reads are non-authoritative and may be empty; native loss does not justify human polling or recreating an already durable result.
- Include `Artifact disposition` for affected resources under the return contract below. Preserve unique or ambiguous work; transfer useful stale changes (`SALVAGE`) onto the accepted base, not its old checkout. A retained thread does not require retaining its branch. The owner performs any authorized cleanup; the orchestrator consumes the result once.
- For delivery, show the accepted change in the shared base; a lab may instead close with a reproducible artifact or a recorded rejection. Keep merge pending when approval is outstanding. For demo-affecting changes prove the client path starts from the accepted revision without historical worktrees (document config names, not values); retain a known working revision and recovery path. If the check fails, do not replace the working demo. Do not rerun it for unrelated changes.
- Separate *content retained* (ancestry, equivalent tree, or named partial salvage) from *ref safe to remove*. Independent acceptance of a snapshot is not deletion authority. Before an authorized removal recheck expected heads, both PR endpoints, protection, release/deployment and runtime consumers; local owners establish dirty/ignored work and recovery without copying secrets. Skip changed or unknown items. Read back actual removals; a pending removal stays owned, not DONE. For isolated labs, scale proof to actual consumers and effects, not production ceremony.

Only after technical acceptance and any required human confirmation, promote the Candidate to the new Accepted Baseline and update task/PR acceptance status. On merge, return the shared revision and affected contracts or behavior. The orchestrator uses the module map and existing consumer lease to retain pending impact until the owner integrates or proves pinned compatibility; resolve uncertain dependencies before dependent work, dormant ones on resume. Use existing alignment only if another participant's safe action changes. No blanket rebase or wake-up. A routed checkpoint remains `WAITING` with its owner and resume condition, not `CLOSED` or accepted merely because delivery succeeded.

**Resource return.** Bind `receiptId` and `resources:{phase,ids,baseline}` in the source lease before an affected run, merge or handoff. Register new ids before creation. For merge send `Status detail: MERGED`. Use the owner's existing independent listings of the same isolated scope, before and after, as maps of present id to stable identity. Use a clean writer, isolate other leases by confirmed ownership and include unexplained changes. Pin `baseline = resourceBaseline(before)` from `scripts/checkpoint-review.mjs`. Include `inventory:{before,after}` in the existing Return authority's `resources:{receipt,work,revision,owner,phase,evidence,rows}`. Bind each `{id,state,evidence}` (present, absent or unknown) and record temp/output `previousBytes,currentBytes` or `measurementLimit`. For Git use `observeGitResources(absoluteCheckout,acceptedCommit)` from `scripts/vydykhai.mjs` at both boundaries. Match committed changes to approved paths and review the diff for unused alternatives. Read live remote refs, lab and storage from their owners. Protect access routes as `runtime:access:…`. No unavailable listing counts as empty. Keep secrets outside listings. For unaffected work retain `phase:"unaffected",rows:[]` and original assignment evidence (legacy `priorEvidence`). Finish older leases on their accepted kit or reconcile at a safe checkpoint.

Close the experiment, not just its PR. Promote only the accepted result to the shared baseline; handoff names its stable identity and exact version, not the author's path. Retain changed meaning and necessary regression/audit proof, not every failed run. The owner retires authorized disposable groups. In the existing final review verify affected [resource](framework-orchestrator.md#work-hygiene-check) dispositions against actual owner evidence and have the intended consumer resolve and open that exact version through its own documented entry, without the donor workspace or its private cache. A relative path inside a verified package is fine; a successful lookup on the author's machine is not handoff proof. Recheck the affected path after retirement. Reuse unchanged proof; no second sweep. A shared input, real identity, live consumer or unknown dependency is not disposable. For a product change, a module merge is intermediate. From the clean merged product revision with empty caches and ordinary credentials, the independent recipient runs the planned user scenario through the normal entry and verifies it used the new module. Verify the loaded versions, shared inputs and final result (reopen if promised). A manually triggered downstream step or a preloaded result cannot prove that transition. Leave the task open at the first broken handoff. Keep secrets and private projects out of Git; merge does not authorize deployment.

Use the existing Return rows: `{id,action:"removed"}` after observed absence, `accepted` for a present archive/output with observed `acceptedAt`, or `{id,action:"keep",work,owner,reason,exit,reviewBy}` against an open lease (future ISO date). The environment owner enumerates the affected namespace independently of the plan; reconcile unexpected groups before claiming closure. An empty plan is not a closing observation. Keep unresolved debt in State, not the memory graph. No extra product review or blanket deletion.

**Before a constrained write**, run `action-receipt --input FILE --receipt AUTHORITY` in the service environment; only exit 0 admits that operation on that target. Input binds `boundary:"storage-write",operationId,serviceId,dataPath` (existing canonical volume path). The separate trusted runbook receipt binds the same fields, `runbookEvidence`, positive `reserveBytes,plannedPeakBytes`, and either `mode:"filesystem-only"` explicitly permitted there, or `mode:"service",serviceObservation:{operationId,serviceId,dataPath,availableBytes,observedAtMs}` from a fresh service reading. Missing or insufficient capacity blocks this write. A pass observes capacity, not a reservation: retain native write-error handling. No scheduled measurements.

Before merge, deploy, spend, or shared-state mutation, read back owning acceptance plus fresh exact actor, environment, revision, permitted mutation, and stop conditions as the Action Receipt. Acceptance, merge, and deploy are separate authorities; an absent, stale, or cross-environment receipt is `BLOCKED` for that action.

If a timeout, empty response, transport loss, or context failure follows a possible paid/external/shared-state action, return `OUTCOME_UNKNOWN`, freeze replay, and reconcile exact provider/runtime/durable receipts. Do not infer failure or retry from missing chat output.

For a rejected Candidate, human «do it differently», or statement that the direction was already known, record learning/approach and miss evidence and return a `DECISION` or `LESSON` candidate when reusable. Apply a clear task-local correction, but leave full graph retrieval, miss classification, and impact analysis to the orchestrator. Any successor starts from the Accepted Baseline plus refreshed Memory Brief, preserves proven parts, and rebuilds failed parts using those lessons.

Do not close a parent from an accepted sub-slice unless its product loop and DOD are closed or explicitly moved out of scope.
