import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import { copyFile, mkdtemp, mkdir, readFile, rm, stat, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { applyReturnApplication, readLeaseActivityScope, readProductionContinuation,
  createReturnSync, createReturnRoute, validateDurableOutbox } from "../scripts/vydykhai.mjs";
import { assessCapabilityReadiness } from "../scripts/adoption-plan.mjs";
import { canonicalJson } from "../scripts/memory-brief.mjs";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const cli = path.join(root, "scripts/vydykhai.mjs");
const sourceManifest = JSON.parse(await readFile(path.join(root, "vydykhai.json"), "utf8"));

function runCli(args, cwd = root) {
  return spawnSync(process.execPath, [cli, ...args], {
    cwd,
    encoding: "utf8",
  });
}
const run = runCli;

test("invalid bounded effort settings are rejected, not silently routed as legacy", async t => {
  const target = await mkdtemp(path.join(tmpdir(), "vydykhai-effort-"));
  t.after(() => rm(target, { recursive: true, force: true }));
  const installed = run(["install", target]);
  assert.equal(installed.status, 0, installed.stderr);
  const file = path.join(target, "vydykhai.json");
  const original = JSON.parse(await readFile(file, "utf8"));
  for (const mutate of [
    p => { p.orchestrator.default = "ultra"; },
    p => { p.orchestrator.recovery = "low"; },
    p => { delete p.orchestrator.restoreWhen; },
    p => { p.orchestrator.escalateWhen = "every-failed-test"; },
    p => { p.orchestrator.onUnresolved = "retry-forever"; },
    p => { p.discovery.default = "xhigh"; },
  ]) {
    const candidate = structuredClone(original);
    mutate(candidate.agentRoutingPolicy.effortPolicy);
    await writeFile(file, JSON.stringify(candidate));
    const result = run(["doctor", target, "--offline"]);
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /Invalid bounded effort policy/);
  }
});

test("install, doctor, conflict protection, and forced repair", async () => {
  const target = await mkdtemp(path.join(tmpdir(), "vydykhai-target-"));
  try {
    await mkdir(path.join(target, ".git"));
    await mkdir(path.join(target, ".agents/skills/project-only"), { recursive: true });
    await writeFile(path.join(target, "AGENTS.md"), "# Product Rules\n\n- Keep this rule.\n");
    await writeFile(path.join(target, "LICENSE.md"), "product license\n");
    await writeFile(path.join(target, "NOTICE.md"), "product notice\n");
    await writeFile(path.join(target, ".agents/skills/project-only/SKILL.md"), "project-only\n");

    const install = run(["install", target]);
    assert.equal(install.status, 0, install.stderr);

    const agents = await readFile(path.join(target, "AGENTS.md"), "utf8");
    assert.match(agents, /Keep this rule/);
    assert.match(agents, /vydykhai:managed:start/);
    assert.match(agents, /Success Line/);
    assert.match(agents, /CONSULT/);
    assert.equal(await readFile(path.join(target, "LICENSE.md"), "utf8"), "product license\n");
    assert.equal(await readFile(path.join(target, "NOTICE.md"), "utf8"), "product notice\n");
    assert.equal(await readFile(path.join(target, ".agents/skills/project-only/SKILL.md"), "utf8"), "project-only\n");
    assert.match(await readFile(path.join(target, "docs/workflows/README.md"), "utf8"), /environment-neutral workflows/);
    assert.match(await readFile(path.join(target, "docs/workflows/task-context-handoff-template.md"), "utf8"), /Role: <existing focused role; Lab belongs in mode, not role>/);
    assert.match(await readFile(path.join(target, "docs/workflows/task-context-handoff-template.md"), "utf8"), /Consult when:/);
    assert.match(await readFile(path.join(target, "docs/workflows/task-context-handoff-template.md"), "utf8"), /Applicable Memory Brief:/);
    assert.match(await readFile(path.join(target, "docs/workflows/task-context-handoff-template.md"), "utf8"), /Executable Memory Brief:/);
    assert.match(await readFile(path.join(target, "docs/workflows/memory-brief-envelope.md"), "utf8"), /memory\.executable-brief\.v1/);
    assert.match(await readFile(path.join(target, "scripts/memory-brief.mjs"), "utf8"), /compileExecutableBrief/);
    assert.match(await readFile(path.join(target, "docs/workflows/task-context-handoff-template.md"), "utf8"), /Memory Brief result:/);
    assert.match(await readFile(path.join(target, "docs/workflows/task-context-handoff-template.md"), "utf8"), /Memory candidates:/);
    assert.match(await readFile(path.join(target, "docs/workflows/task-context-handoff-template.md"), "utf8"), /Artifact disposition:/);
    assert.match(await readFile(path.join(target, "docs/workflows/project-memory-graph-template.md"), "utf8"), /Legacy Source Map/);
    assert.match(await readFile(path.join(target, "docs/workflows/project-memory-graph-template.md"), "utf8"), /Live Retrieval Probes/);
    assert.match(await readFile(path.join(target, "docs/workflows/task-context-handoff-template.md"), "utf8"), /Recipient proof:/);
    assert.match(await readFile(path.join(target, "docs/workflows/intent-trail-template.md"), "utf8"), /APPROACH_PIVOT/);
    assert.match(await readFile(path.join(target, "docs/workflows/project-state-template.md"), "utf8"), /Task return mapping:/);
    await assert.rejects(readFile(path.join(target, "docs/codex-workflows/README.md"), "utf8"));

    const lock = JSON.parse(await readFile(path.join(target, ".vydykhai-lock.json"), "utf8"));
    assert.equal(lock.installedVersion, sourceManifest.version);
    assert.match(agents, /Isolate framework maintenance, project orchestration and focused project work/);
    assert.match(
      await readFile(path.join(target, ".agents/skills/framework-orchestrator/SKILL.md"), "utf8"),
      /docs\/workflows\/framework-orchestrator\.md/,
    );
    assert.equal(lock.creator.name, "Alexander Rozhnov");
    assert.equal(lock.creator.nameRu, "Александр Рожнов");
    assert.equal(lock.license, "PolyForm-Small-Business-1.0.0");
    assert.equal(lock.canonicalSource, "https://github.com/vonjor-lab/vydykhai-humans-as-agents");
    assert.match(await readFile(path.join(target, "docs/VYDYKHAI_NOTICE.md"), "utf8"), /Alexander Rozhnov/);

    const doctor = run(["doctor", target, "--offline"]);
    assert.equal(doctor.status, 0, doctor.stderr);
    assert.match(doctor.stdout, /Integrity: OK/);
    const installedCli = path.join(target, "scripts/vydykhai.mjs");
    const imported = spawnSync(process.execPath, [
      "--input-type=module", "--eval",
      `const {validateDurableOutbox, evaluateCheckpointReview, checkpointNoticeStillDue} = await import(${JSON.stringify(pathToFileURL(installedCli).href)}); if (typeof evaluateCheckpointReview !== "function" || typeof checkpointNoticeStillDue !== "function") throw Error("installed checkpoint API missing"); console.log(JSON.stringify(validateDurableOutbox("# Return Sync\\nread-only note")));`,
    ], { encoding: "utf8" });
    assert.equal(imported.status, 0, imported.stderr);
    assert.deepEqual(JSON.parse(imported.stdout).pendingReturnIds, []);
    const cliLink = path.join(target, "cli-link.mjs");
    await symlink(installedCli, cliLink);
    const linkedDoctor = spawnSync(process.execPath, [cliLink, "doctor", target, "--offline"], { encoding: "utf8" });
    assert.equal(linkedDoctor.status, 0, linkedDoctor.stderr);
    assert.match(linkedDoctor.stdout, /Integrity: OK/);
    assert.match(doctor.stdout, /Agent routing: capability-and-cost \/ role-routed/);
    assert.match(doctor.stdout, /ORCHESTRATOR=low \(recovery=high\)/);
    assert.match(doctor.stdout, /DISCOVERY=high/);
    assert.match(doctor.stdout, /EXECUTION=efficient-bounded/);
    assert.match(doctor.stdout, /Preparation: retrieval-bounded; opt-in; live adoption NOT_EVALUATED/);
    assert.match(doctor.stdout, /Orchestrator advisory: control-only-advisory; guard=unowned-project-work/);
    assert.match(doctor.stdout, /Project activation: evidence-backed-project-activation; 8 live checks via project-launch/);
    assert.match(doctor.stdout, /Control loop: single-ledger-anomaly-escalation; Project State v2/);
    assert.match(doctor.stdout, /Control fast path: deterministic-validate-publish-readback; Governor=semantic-anomalies-only; Graph=memory-delta-only/);
    assert.match(doctor.stdout, /Control state publication: validate-publish-readback-or-restore/);
    assert.match(doctor.stdout, /Project Guard: external-event-and-schedule; healthy=deterministic-no-model; anomaly=maximum-available; incident=semantic-condition-set/);
    assert.match(doctor.stdout, /Guard repair: 1 per incident; repeat=control-degraded/);
    assert.match(doctor.stdout, /Guard lock: quarantine-then-recheck-never-replay/);
    assert.match(doctor.stdout, /Human attention: durable-single-manager-attention; guard=silent; completion=restore-or-explicitly-supersede/);
    assert.match(doctor.stdout, /Execution leases: one-work-one-owning-context/);
    assert.match(doctor.stdout, /Checkpoint review: agreed-receipt-deadline-review; available, live adoption NOT_EVALUATED/);
    assert.match(doctor.stdout, /Task returns: durable-outbox-native-wakeup; terminal=return-sync; fallback=discover-unrouted-durable-return/);
    assert.match(doctor.stdout, /Rotation: independent-health-gated; independent check after 2 compactions or 24 active hours/);
    assert.match(doctor.stdout, /Memory: project-memory-graph v4; entity-routed goal-to-evidence context; Module Contracts before code; no fixed node cap/);
    assert.match(doctor.stdout, /Memory acceptance: ordinary-unhinted-real-task-probes -> targeted-regression -> atomic-shadow-integration -> human-confirmed-cutover/);
    assert.match(doctor.stdout, /Executable memory brief: memory\.executable-brief\.v1; atomic obligations only/);
    assert.match(doctor.stdout, /Action receipts: critical-transition-readback; 8 critical boundaries/);
    assert.match(doctor.stdout, /Tracker: task-contract-with-event-driven-projection/);
    assert.match(doctor.stdout, /Creator: Alexander Rozhnov \(@vonjor-lab\)/);
    assert.match(doctor.stdout, /License: PolyForm-Small-Business-1\.0\.0/);

    const legacyManifestPath = path.join(target, "vydykhai.json");
    const legacyManifest = JSON.parse(await readFile(legacyManifestPath, "utf8"));
    legacyManifest.agentRoutingPolicy.modelPolicy = "latest-available-flagship";
    delete legacyManifest.agentRoutingPolicy.selectionPolicy;
    delete legacyManifest.agentRoutingPolicy.effortPolicy;
    delete legacyManifest.agentRoutingPolicy.profiles.preparation;
    for (const profile of Object.values(legacyManifest.agentRoutingPolicy.profiles)) {
      delete profile.modelPolicy; delete profile.fallback;
    }
    delete legacyManifest.actionReceiptPolicy;
    legacyManifest.memoryPolicy.graphVersion = 3;
    delete legacyManifest.memoryPolicy.compatibleGraphVersions;
    delete legacyManifest.memoryPolicy.entityRouteTypes;
    delete legacyManifest.memoryPolicy.entityDocumentationPolicy;
    delete legacyManifest.memoryPolicy.retrievalSpine;
    delete legacyManifest.memoryPolicy.sourceCoveragePolicy;
    delete legacyManifest.memoryPolicy.endToEndStages;
    delete legacyManifest.memoryPolicy.contextRoutingPolicy;
    delete legacyManifest.memoryPolicy.contextRoutes;
    legacyManifest.memoryPolicy.taskBriefMaxNodes = 7;
    delete legacyManifest.projectActivationPolicy;
    delete legacyManifest.orchestratorAdvisoryPolicy;
    delete legacyManifest.controlLoopPolicy;
    delete legacyManifest.controlStatePublicationPolicy;
    delete legacyManifest.projectGuardPolicy;
    delete legacyManifest.humanAttentionPolicy;
    delete legacyManifest.continuationPolicy;
    delete legacyManifest.executionLeasePolicy;
    delete legacyManifest.taskReturnPolicy;
    delete legacyManifest.rotationPolicy;
    legacyManifest.version = "1.18.0";
    const legacyManifestText = `${JSON.stringify(legacyManifest, null, 2)}\n`;
    await writeFile(legacyManifestPath, legacyManifestText);
    const legacyLockPath = path.join(target, ".vydykhai-lock.json");
    const legacyLock = JSON.parse(await readFile(legacyLockPath, "utf8"));
    legacyLock.installedVersion = "1.18.0";
    legacyLock.managedFiles["vydykhai.json"] = createHash("sha256").update(legacyManifestText).digest("hex");
    await writeFile(legacyLockPath, `${JSON.stringify(legacyLock, null, 2)}\n`);

    const legacyDoctor = run(["doctor", target, "--offline"]);
    assert.match(legacyDoctor.stdout, /Production continuation: not declared by installed version/);
    assert.equal(legacyDoctor.status, 0, legacyDoctor.stderr);
    assert.match(legacyDoctor.stdout, /ORCHESTRATOR=maximum-available; DISCOVERY=deep-bounded/);
    assert.match(legacyDoctor.stdout, /Vydykhai 1\.18\.0/);
    assert.match(legacyDoctor.stdout, /Memory: project-memory-graph v3; task brief <= 7 executable nodes/);
    assert.match(legacyDoctor.stdout, /Orchestrator advisory: not declared by installed version/);
    assert.match(legacyDoctor.stdout, /Project activation: not declared by installed version/);
    assert.match(legacyDoctor.stdout, /Control loop: not declared by installed version/);
    assert.match(legacyDoctor.stdout, /Control state publication: not declared by installed version/);
    assert.match(legacyDoctor.stdout, /Project Guard: not declared by installed version/);
    assert.match(legacyDoctor.stdout, /Human attention: not declared by installed version/);
    assert.match(legacyDoctor.stdout, /Execution leases: not declared by installed version/);
    assert.match(legacyDoctor.stdout, /Task returns: not declared by installed version/);
    assert.match(legacyDoctor.stdout, /Rotation: not declared by installed version/);
    assert.match(legacyDoctor.stdout, /Action receipts: not declared by installed version/);

    const corePath = path.join(target, "docs/FRAMEWORK.md");
    await writeFile(corePath, "local modification\n");

    const brokenDoctor = run(["doctor", target, "--offline"]);
    assert.equal(brokenDoctor.status, 1);
    assert.match(brokenDoctor.stdout, /Modified managed files/);

    const transition = ["--approve-transition", `1.18.0:${sourceManifest.version}`];
    const protectedInstall = run(["install", target, ...transition]);
    assert.equal(protectedInstall.status, 1);
    assert.match(protectedInstall.stderr, /Refusing to overwrite locally modified framework files/);

    const repaired = run(["install", target, "--force", ...transition]);
    assert.equal(repaired.status, 0, repaired.stderr);
    assert.ok((await readFile(corePath, "utf8")).includes(`Version: ${sourceManifest.version}`));
  } finally {
    await rm(target, { recursive: true, force: true });
  }
});

test("current manifest preserves updater compatibility fields", async () => {
  const manifest = JSON.parse(await readFile(path.join(root, "vydykhai.json"), "utf8"));
  assert.equal(manifest.schemaVersion, 1);
  assert.equal(manifest.defaultAgentProfile.modelPolicy, "latest-available-flagship");
  assert.equal(manifest.defaultAgentProfile.reasoningEffort, "xhigh");
  assert.equal(manifest.defaultAgentProfile.reasoningPolicy, "deepest-bounded");
  assert.equal(manifest.agentRoutingPolicy.policy, "role-routed");
  assert.equal(manifest.agentRoutingPolicy.modelPolicy, "latest-available-flagship");
  assert.equal(manifest.agentRoutingPolicy.selectionPolicy, "capability-and-cost");
  assert.deepEqual(manifest.agentRoutingPolicy.effortPolicy, {
    orchestrator: { default: "low", recovery: "high",
      escalateWhen: "control-failure-after-one-targeted-correction",
      restoreWhen: "verified-recovery-at-safe-boundary",
      onUnresolved: "existing-blocker-or-confirmed-rotation" },
    discovery: { default: "high" },
  });
  assert.equal(manifest.agentRoutingPolicy.profiles.preparation.adoption, "opt-in");
  assert.equal(manifest.agentRoutingPolicy.profiles.execution.modelPolicy, "lowest-proven-capable");
  assert.equal(manifest.agentRoutingPolicy.profiles.orchestrator.reasoningPolicy, "maximum-available");
  assert.equal(manifest.agentRoutingPolicy.profiles.orchestrator.preferredEffortWhenAvailable, "ultra");
  assert.equal(manifest.agentRoutingPolicy.profiles.discovery.reasoningPolicy, "deep-bounded");
  assert.equal(manifest.agentRoutingPolicy.profiles.discovery.preferredEffortWhenAvailable, "xhigh");
  assert.equal(manifest.agentRoutingPolicy.profiles.execution.reasoningPolicy, "efficient-bounded");
  assert.equal(manifest.agentRoutingPolicy.profiles.execution.preferredEffortWhenAvailable, "low");
  assert.equal(manifest.orchestratorAdvisoryPolicy.policy, "control-only-advisory");
  assert.deepEqual(manifest.orchestratorAdvisoryPolicy.results, ["control-only", "route-to-focused-context"]);
  assert.deepEqual(manifest.orchestratorAdvisoryPolicy.acceptedProjectEvidenceSources, [
    "human-decision",
    "durable-source",
    "focused-context-receipt",
  ]);
  assert.equal(manifest.orchestratorAdvisoryPolicy.guardSignal, "unowned-project-work");
  assert.equal(manifest.projectActivationPolicy.policy, "evidence-backed-project-activation");
  assert.deepEqual(manifest.projectActivationPolicy.requiredChecks, [
    "target-repository-and-framework",
    "shared-repo-and-tracker",
    "participant-readiness",
    "coordination-input-route",
    "current-operational-route",
    "compass-and-first-dod",
    "orchestrator-and-return-sync",
    "first-route-and-next-best-action",
  ]);
  assert.deepEqual(manifest.projectActivationPolicy.results, [
    "project-ready",
    "project-ready-with-limits",
    "needs-decision",
    "blocked-by-access",
  ]);
  assert.equal(manifest.controlLoopPolicy.policy, "single-ledger-anomaly-escalation");
  assert.equal(manifest.controlLoopPolicy.projectStateVersion, 2);
  assert.equal(manifest.controlLoopPolicy.routineTransition, "deterministic-validate-publish-readback");
  assert.equal(manifest.controlLoopPolicy.governorScope, "semantic-anomalies-only");
  assert.equal(manifest.controlLoopPolicy.viewDriftAction, "regenerate-no-model-no-control-event");
  assert.equal(manifest.controlLoopPolicy.graphUpdate, "memory-delta-only");
  assert.deepEqual(manifest.controlLoopPolicy.states, ["healthy", "repair", "rotate"]);
  assert.ok(manifest.controlLoopPolicy.requiredChecks.includes("current-dod-line"));
  assert.ok(manifest.controlLoopPolicy.requiredChecks.includes("pending-return-inbox"));
  assert.ok(manifest.controlLoopPolicy.requiredChecks.includes("actual-orchestrator-context"));
  assert.ok(manifest.controlLoopPolicy.requiredChecks.includes("work-origin"));
  assert.ok(manifest.controlLoopPolicy.requiredChecks.includes("human-attention-continuity"));
  assert.equal(manifest.controlStatePublicationPolicy.policy, "validate-publish-readback-or-restore");
  assert.deepEqual(manifest.controlStatePublicationPolicy.stages, [
    "render-candidate",
    "validate-candidate",
    "publish-once",
    "readback-exact",
    "restore-last-accepted-on-mismatch",
  ]);
  assert.equal(manifest.controlStatePublicationPolicy.failedWriteState, "never-current");
  assert.equal(manifest.projectGuardPolicy.policy, "external-event-and-schedule");
  assert.equal(manifest.projectGuardPolicy.defaultIntervalMinutes, 30);
  assert.equal(manifest.projectGuardPolicy.healthyPath, "deterministic-no-model");
  assert.equal(manifest.projectGuardPolicy.anomalyProfile, "maximum-available");
  assert.equal(manifest.projectGuardPolicy.incidentIdentity, "semantic-condition-set");
  assert.equal(manifest.projectGuardPolicy.snapshotHashRole, "evidence-only");
  assert.equal(manifest.projectGuardPolicy.acceptedSameIncidentAction, "silent-no-model");
  assert.equal(manifest.projectGuardPolicy.changedConditionAction, "audit-required");
  assert.equal(manifest.projectGuardPolicy.settleWindowSeconds, 30);
  assert.equal(manifest.projectGuardPolicy.maxAutomaticRepairsPerIncident, 1);
  assert.equal(manifest.projectGuardPolicy.repeatedRepairAction, "control-degraded");
  assert.deepEqual(manifest.projectGuardPolicy.lockPolicy, {
    evaluator: "scripts/vydykhai.mjs#evaluateGuardLock",
    sameHostStaleAfterSeconds: 120,
    recovery: "quarantine-then-recheck-never-replay",
    unknownExternalOutcome: "block",
  });
  assert.equal(manifest.projectGuardPolicy.staleServiceContextAction, "one-observable-start-check-then-fresh-bounded-owner");
  assert.equal(manifest.projectGuardPolicy.verificationShell, "preserve-command-exit-status");
  assert.deepEqual(manifest.projectGuardPolicy.actions, ["noop", "wake", "audit-required", "control-degraded"]);
  assert.ok(manifest.projectGuardPolicy.requiredCapabilities.includes("independent-trigger"));
  assert.ok(manifest.projectGuardPolicy.requiredCapabilities.includes("idempotent-incident"));
  assert.ok(manifest.projectGuardPolicy.requiredCapabilities.includes("external-incident-ledger"));
  assert.ok(manifest.projectGuardPolicy.requiredCapabilities.includes("orchestrator-work-origin-read"));
  assert.ok(manifest.projectGuardPolicy.requiredCapabilities.includes("pending-human-action-read"));
  assert.ok(manifest.projectGuardPolicy.requiredCapabilities.includes("durable-outbox-discovery"));
  assert.equal(manifest.humanAttentionPolicy.policy, "durable-single-manager-attention");
  assert.deepEqual(manifest.humanAttentionPolicy.states, ["none", "pending", "resurface-due"]);
  assert.deepEqual(manifest.humanAttentionPolicy.requiredFields, ["id", "request", "source", "raised-at", "resume-after"]);
  assert.equal(manifest.humanAttentionPolicy.unchangedGuardAction, "silent");
  assert.equal(manifest.humanAttentionPolicy.incidentDelivery, "single-bounded-wakeup");
  assert.equal(manifest.humanAttentionPolicy.completion, "restore-or-explicitly-supersede");
  assert.equal(manifest.humanAttentionPolicy.orchestratorAvailability, "release-after-observable-dispatch");
  assert.equal(manifest.continuationPolicy.turnRelease, "productive-handoff-or-concrete-wait");
  assert.equal(manifest.continuationPolicy.policy, "evidence-backed-next-action");
  assert.equal(manifest.continuationPolicy.activityMaxAgeSeconds, 300);
  assert.equal(manifest.continuationPolicy.bindingIdentity, "semantic-owner-state-excluding-receipt-prose");
  assert.equal(manifest.executionLeasePolicy.policy, "one-work-one-owning-context");
  assert.deepEqual(manifest.executionLeasePolicy.states, [
    "prepared",
    "started",
    "working",
    "waiting",
    "returned",
    "closed",
    "outcome-unknown",
  ]);
  assert.equal(manifest.taskReturnPolicy.policy, "durable-outbox-native-wakeup");
  assert.equal(manifest.taskReturnPolicy.terminalReceipt, "return-sync");
  assert.equal(manifest.taskReturnPolicy.actionReceiptSubstitutes, false);
  assert.equal(manifest.taskReturnPolicy.nativeWakeup, "required-attempt");
  assert.equal(manifest.taskReturnPolicy.nativeThreadRead, "non-authoritative");
  assert.equal(manifest.taskReturnPolicy.guardFallback, "discover-unrouted-durable-return");
  assert.equal(manifest.taskReturnPolicy.machineFormat, "marked-return-sync-and-route-v1");
  assert.equal(manifest.taskReturnPolicy.writer, "scripts/vydykhai.mjs#createReturnSync+createReturnRoute");
  assert.equal(manifest.taskReturnPolicy.readerCompatibility, "bounded-legacy-field-and-status-normalization");
  assert.equal(manifest.taskReturnPolicy.adapterParser, "scripts/vydykhai.mjs#parseDurableOutboxComment");
  assert.deepEqual(manifest.taskReturnPolicy.adapterAcceptance, [
    "real-emitted-return-format",
    "matching-route-receipt",
    "scheduled-noop-after-routing",
    "malformed-or-mismatched-route-audits",
    "legacy-route-and-status-read-compatibility",
    "canonical-writer-only",
    "older-pending-survives-newer-routed",
    "bounded-source-refresh-preserves-edits-and-pending",
    "pending-wakeup-survives-unrelated-change-and-recipient-handoff",
  ]);
  assert.deepEqual(manifest.taskReturnPolicy.states, ["written", "sent", "received", "consumed", "routed"]);
  assert.deepEqual(manifest.taskReturnPolicy.reconcileOn, ["return-sync-written", "orchestrator-cold-path", "governor-check", "active-timer"]);
  assert.equal(manifest.rotationPolicy.policy, "independent-health-gated");
  assert.equal(manifest.rotationPolicy.maxCompactionsWithoutIndependentCheck, 2);
  assert.equal(manifest.rotationPolicy.sameClassFailureLimit, 2);
  assert.equal(manifest.rotationPolicy.activeReviewHours, 24);
  assert.ok(manifest.rotationPolicy.hardSignals.includes("unowned-project-work-after-repair"));
  assert.equal(manifest.defaultScopeFreshnessDays, 7);
  assert.equal(manifest.memoryPolicy.policy, "project-memory-graph");
  assert.equal(manifest.memoryPolicy.graphVersion, 4);
  assert.deepEqual(manifest.memoryPolicy.compatibleGraphVersions, [3, 4]);
  for (const kind of ["outcome", "journey", "module", "capability", "entity", "artifact", "system"]) {
    assert.ok(manifest.memoryPolicy.anchorKinds.includes(kind));
  }
  for (const type of ["invariant", "requirement", "decision", "lesson", "commitment", "idea", "pointer"]) {
    assert.ok(manifest.memoryPolicy.nodeTypes.includes(type));
  }
  for (const relation of ["part-of", "serves", "produces", "consumes", "depends-on", "stored-in", "constrains", "learned-from"]) {
    assert.ok(manifest.memoryPolicy.relationTypes.includes(relation));
  }
  assert.deepEqual(manifest.memoryPolicy.entityRouteTypes, [
    "part-of", "serves", "produces", "consumes", "depends-on", "stored-in", "constrains",
  ]);
  assert.deepEqual(manifest.memoryPolicy.acceptanceOrder, [
    "ordinary-unhinted-real-task-probes",
    "targeted-regression",
    "atomic-shadow-integration",
    "human-confirmed-cutover",
  ]);
  assert.deepEqual(manifest.memoryPolicy.naturalProbeRange, [3, 4]);
  assert.equal(manifest.memoryPolicy.naturalProbeFailureAction, "stop-before-broad-evaluation");
  assert.ok(manifest.memoryPolicy.memoryMissTypes.includes("retrieval-miss"));
  assert.deepEqual(manifest.memoryPolicy.protectedPointerRequiredFields, [
    "owner",
    "protected-reference",
    "environment-and-scope",
    "allowed-non-destructive-route",
    "last-safe-check",
    "expiry-or-reentry-condition",
  ]);
  assert.deepEqual(manifest.memoryPolicy.recallCommitmentRequiredFields, [
    "current-meaning",
    "source",
    "capability-aliases-and-trigger",
    "applicability-timing-and-checkpoint",
    "pending-human-question",
    "owner",
    "return-or-close-condition",
  ]);
  assert.deepEqual(manifest.memoryPolicy.entityDocumentationPolicy, {
    policy: "module-contract-before-code",
    requiredForAnchorKinds: ["module", "capability"],
    template: "docs/workflows/module-contract-template.md",
    anchorReferenceFields: ["contract", "implementation"],
    taskReadOrder: ["memory-route", "module-contracts", "current-code"],
    workModes: ["consume", "change", "create"],
    consumerReadOrder: ["memory-route", "public-contracts", "released-artifacts", "consumer-code-if-needed"],
    boundaryChangeGate: "explicit-human-agreement",
    releaseAcceptance: "independent-consumer-without-producer-source",
    updateOwner: "owning-task-same-candidate",
    orchestratorAction: "verify-and-integrate-shared-memory-only",
    updateOn: [
      "purpose-or-boundary-change",
      "input-output-or-consumer-change",
      "algorithm-or-invariant-change",
      "accepted-behavior-change",
      "operational-dependency-change",
    ],
    staleAction: "memory-coverage-gap-or-bounded-discovery",
  });
  assert.equal(manifest.memoryPolicy.sourceCoveragePolicy, "single-pass-source-ledger-with-explicit-supersession");
  assert.deepEqual(manifest.memoryPolicy.endToEndStages, [
    "source", "entity-route", "memory-node", "retrieval", "task-brief", "task-application",
    "acceptance-and-return", "memory-update",
  ]);
  assert.equal(manifest.memoryPolicy.taskBriefMaxNodes, null);
  assert.equal(manifest.memoryPolicy.contextRoutingPolicy, "goal-to-evidence-completeness");
  assert.deepEqual(manifest.memoryPolicy.contextRoutes, ["execution", "discovery", "correction-and-acceptance"]);
  assert.deepEqual(manifest.memoryPolicy.executableBriefPolicy, {
    schema: "memory.executable-brief.v1",
    applicationReceiptSchema: "memory.application-receipt.v1",
    compiler: "scripts/memory-brief.mjs#compileExecutableBrief",
    validator: "scripts/memory-brief.mjs#validateApplicationReceipt",
    useWhen: "non-factorable-obligations-only",
    ordinaryMemory: "advisory-prose",
    manifest: "compiler-derived",
    digest: "sha256-rfc8785-jcs",
    applicationReceipt: "required-before-claim",
  });
  assert.equal(manifest.actionReceiptPolicy.policy, "critical-transition-readback");
  assert.deepEqual(manifest.actionReceiptPolicy.boundaries, [
    "work-routing",
    "task-launch",
    "task-resume",
    "return-sync",
    "memory-reflection-and-detour",
    "protected-access",
    "acceptance-and-live-action",
    "side-effect-reconciliation",
  ]);
  assert.deepEqual(manifest.actionReceiptPolicy.boundaryOwners, {
    "work-routing": "orchestrator",
    "task-launch": "orchestrator",
    "task-resume": "orchestrator",
    "return-sync": "orchestrator",
    "memory-reflection-and-detour": "orchestrator",
    "protected-access": "acting-context",
    "acceptance-and-live-action": "owning-task",
    "side-effect-reconciliation": "owning-task",
  });
  assert.ok(manifest.actionReceiptPolicy.fields.includes("observed-action"));
  assert.deepEqual(manifest.actionReceiptPolicy.results, ["pass", "mismatch", "unverified", "outcome-unknown"]);
  assert.equal(manifest.trackerPolicy.policy, "task-contract-with-event-driven-projection");
  assert.ok(manifest.managedPaths.includes("docs/workflows"));
  assert.ok(manifest.managedPaths.includes("scripts/memory-brief.mjs"));
  assert.ok(!manifest.managedPaths.includes("docs/codex-workflows"));
  assert.match(await readFile(path.join(root, "docs/workflows/idea-memory-template.md"), "utf8"), /legacy\/read-only/);
  const core = await readFile(path.join(root, "docs/FRAMEWORK.md"), "utf8");
  assert.match(core, /Shared Sync Contract/);
  assert.match(core, /Expansion Check/);
  assert.match(core, /Project Memory Graph/);
  assert.match(core, /NO_MEMORY_DELTA/);
  assert.match(core, /CONSULT/);
  assert.match(core, /Touch Set/);
  assert.match(core, /Memory Brief/);
  assert.match(core, /MEMORY_COVERAGE_GAP/);
  assert.match(core, /expiry or re-entry condition/);
  assert.match(core, /Action Receipt/);
  assert.match(core, /Memory Reflection/);
  assert.match(core, /RETRIEVAL_MISS/);
  assert.match(core, /Because \/ Apply \/ Avoid \/ Verify \/ Source/);
  assert.match(core, /first-class `COMMITMENT`/);
  assert.match(core, /opaque ids alone are invalid/);
  assert.match(core, /Role-Routed Agent Profiles/);
  assert.match(core, /Low-ready/);
  assert.match(core, /Project Activation Receipt/);
  assert.match(core, /PROJECT_READY_WITH_LIMITS/);
  assert.match(core, /24 hours old/);
  assert.match(core, /Work Hygiene Check/);
  assert.match(core, /ACTIVE.*WAITING.*FINISH.*SALVAGE.*RETIRE/);
  assert.match(core, /Governor Check/);
  assert.match(core, /DOD Control Line/);
  assert.match(core, /Execution Lease/);
  assert.match(core, /durable task\/tracker outbox/);
  assert.match(core, /EXECUTION_STALLED/);
  assert.match(core, /The boundary is the owned result/);
  assert.match(core, /UNOWNED_PROJECT_WORK/);
  const agentsCore = await readFile(path.join(root, "docs/AGENTS_CORE.md"), "utf8");
  assert.match(agentsCore, /active orchestrator's own clean cwd/);
  assert.match(agentsCore, /ACTUAL_CONTEXT_COHERENCE/);
  const projectState = await readFile(path.join(root, "docs/workflows/project-state-template.md"), "utf8");
  assert.match(projectState, /Shared Sync:/);
  assert.match(projectState, /Project activation:/);
  assert.match(projectState, /## Project Activation Receipt/);
  assert.match(projectState, /Decision scope \/ backup/);
  assert.match(projectState, /Readiness receipt/);
  assert.match(projectState, /Governor:/);
  assert.match(projectState, /Audited incident:/);
  assert.match(projectState, /Orchestrator health:/);
  assert.match(projectState, /DOD Control Line:/);
  assert.match(projectState, /## Execution Leases/);
  assert.match(projectState, /## Pending Return Inbox/);
  assert.match(projectState, /## Detours And Recall/);
  assert.match(projectState, /Project Memory Graph:/);
  assert.match(projectState, /Last memory delta:/);
  assert.match(projectState, /Tracker projection:/);
  assert.match(projectState, /Operational sources:/);
  assert.match(projectState, /CURRENT\/NEXT\/CROSS_DOMAIN\/PRIOR_MISS/);
  assert.match(projectState, /Latest seen:/);
  assert.match(projectState, /Update:/);
  assert.match(projectState, /Framework context readback:/);
  assert.match(projectState, /Snapshot as of:/);
  assert.match(projectState, /Work hygiene:/);
  assert.match(projectState, /--expect-state-sha/);
  assert.match(projectState, /restore and verify the exact last accepted body/);
  assert.match(projectState, /<!-- vydykhai:return-route v1 -->/);
  assert.equal((projectState.match(/^## Next-Best-Action$/gm) || []).length, 1);
  const taskHandoff = await readFile(path.join(root, "docs/workflows/task-context-handoff-template.md"), "utf8");
  assert.match(taskHandoff, /Role: <existing focused role; Lab belongs in mode, not role>/);
  assert.match(taskHandoff, /Agent profile \/ execution context: <reference and revision of the single dispatch decision\/readback/);
  assert.match(taskHandoff, /Execution Lease:/);
  assert.match(taskHandoff, /DOD Control Line contribution:/);
  assert.match(taskHandoff, /Continue from:/);
  assert.match(taskHandoff, /Applicable Memory Brief:/);
  assert.match(taskHandoff, /Executable Memory Brief:/);
  assert.match(taskHandoff, /Memory Brief result:/);
  assert.match(taskHandoff, /Executable Memory application receipt:/);
  assert.match(taskHandoff, /Memory candidates:/);
  assert.match(taskHandoff, /Return receipt id:/);
  assert.match(taskHandoff, /CHECKPOINT_READY/);
  assert.match(taskHandoff, /Return triggers: <readiness result/);
  assert.match(taskHandoff, /Return lifecycle:/);
  assert.match(taskHandoff, /OUTCOME_UNKNOWN/);
  assert.match(taskHandoff, /Consult when:/);
  assert.match(taskHandoff, /Boundary consultation:/);
  assert.match(taskHandoff, /Progress continuity:/);
  assert.match(taskHandoff, /Recipient proof:/);
  assert.match(taskHandoff, /schema\/migration revision/);
  assert.match(taskHandoff, /Artifact disposition:/);
  assert.match(taskHandoff, /<!-- vydykhai:return-sync v1 -->/);
  assert.match(taskHandoff, /<!-- vydykhai:return-sync:end -->/);
  const orchestratorWorkflow = await readFile(path.join(root, "docs/workflows/framework-orchestrator.md"), "utf8");
  assert.match(orchestratorWorkflow, /THIS ORCHESTRATOR IS RETIRED - DO NOT CONTINUE HERE/);
  assert.match(orchestratorWorkflow, /ROTATION_CUTOVER_INCOMPLETE/);
  assert.match(orchestratorWorkflow, /Boundary consultation \(`CONSULT`\)/);
  assert.match(orchestratorWorkflow, /first active use/);
  assert.match(orchestratorWorkflow, /installed < release <= latest/);
  assert.match(orchestratorWorkflow, /one concise delta per release/);
  assert.match(orchestratorWorkflow, /never omit a skipped release/);
  assert.match(orchestratorWorkflow, /active orchestrator's own clean cwd/);
  assert.match(orchestratorWorkflow, /maintenance task or a detached verification checkout proves the Candidate, not activation/);
  assert.match(orchestratorWorkflow, /newer than the last Return Sync/);
  assert.match(orchestratorWorkflow, /no context message, no-op trace, or model wake-up/);
  assert.match(orchestratorWorkflow, /representative current, upcoming, cross-domain, and prior-miss Touch Sets/);
  assert.match(orchestratorWorkflow, /Memory Reflection/);
  assert.match(orchestratorWorkflow, /APPLICATION_MISS/);
  assert.match(orchestratorWorkflow, /Source Coverage Ledger/);
  assert.match(orchestratorWorkflow, /non-destructive access check/);
  assert.match(orchestratorWorkflow, /last safe check time\/result\/source/);
  assert.match(orchestratorWorkflow, /before history search, human secret re-request, or live action/);
  assert.match(orchestratorWorkflow, /canonical title plus actual link, role\/profile, base, and route/);
  assert.match(orchestratorWorkflow, /<work-id> \[<track>\] \[<mode>\] — <short outcome>/);
  assert.match(orchestratorWorkflow, /PR #<pr> → <canonical work reference>/);
  assert.match(orchestratorWorkflow, /Bare task, PR, and context numbers are not meaningful references/);
  assert.match(orchestratorWorkflow, /Action Receipt/);
  assert.match(orchestratorWorkflow, /Project Activation gates pass/);
  assert.match(orchestratorWorkflow, /Only `PASS` closes the transition/);
  assert.match(orchestratorWorkflow, /owning task owns acceptance\/live and side-effect receipts/);
  assert.match(orchestratorWorkflow, /graph watermark/);
  assert.match(orchestratorWorkflow, /tracker projection/);
  assert.match(orchestratorWorkflow, /Work Hygiene Check/);
  assert.match(orchestratorWorkflow, /one machine cannot certify the team/);
  assert.match(orchestratorWorkflow, /process each bounded source range once/);
  assert.match(orchestratorWorkflow, /ordinary unhinted real-task queries/);
  assert.match(orchestratorWorkflow, /Governor Check/);
  assert.match(orchestratorWorkflow, /EXECUTION_STALLED/);
  assert.match(orchestratorWorkflow, /WRITTEN -> SENT -> RECEIVED -> CONSUMED -> ROUTED/);
  assert.match(orchestratorWorkflow, /An Action Receipt never substitutes for Return Sync/);
  assert.match(orchestratorWorkflow, /paired marked Return Route receipt/);
  assert.match(orchestratorWorkflow, /partial or failed write never becomes current truth/);
  const projectGuardWorkflow = await readFile(path.join(root, "docs/workflows/project-guard.md"), "utf8");
  assert.match(projectGuardWorkflow, /discover newly written Return Sync receipts directly from the durable outbox/);
  assert.match(projectGuardWorkflow, /native task or thread read is empty/);
  assert.match(projectGuardWorkflow, /semantic incident id/);
  assert.match(projectGuardWorkflow, /two real boundary tests/);
  assert.match(projectGuardWorkflow, /no queued message, and no model call/);
  assert.match(projectGuardWorkflow, /evaluateGuardLock/);
  assert.match(projectGuardWorkflow, /one fresh bounded owner/);
  const projectLaunch = await readFile(path.join(root, "docs/workflows/project-launch.md"), "utf8");
  assert.match(projectLaunch, /Source Coverage Ledger/);
  assert.match(projectLaunch, /Do not copy full transcripts or model narration/);
  assert.match(projectLaunch, /doctor` proves framework integrity only/);
  assert.match(projectLaunch, /Never create disposable probe issues/);
  assert.match(projectLaunch, /One machine cannot certify another/);
  assert.match(projectLaunch, /Operations for the first DOD/);
  assert.match(projectLaunch, /PROJECT_READY_WITH_LIMITS/);
  const graphTemplate = await readFile(path.join(root, "docs/workflows/project-memory-graph-template.md"), "utf8");
  assert.match(graphTemplate, /Owner gate:/);
  assert.match(graphTemplate, /Pending Memory Events/);
  assert.match(graphTemplate, /Live Retrieval Probes/);
  assert.match(graphTemplate, /CURRENT/);
  assert.match(graphTemplate, /PRIOR_MISS/);
  const acceptWork = await readFile(path.join(root, "docs/workflows/accept-work.md"), "utf8");
  assert.match(acceptWork, /Unexpectedly changed/);
  assert.match(acceptWork, /recipient-side exact-artifact\/revision proof/);
  assert.match(acceptWork, /reproducible safe data source/);
  assert.match(acceptWork, /zero-spend or no-mutation contract/);
  assert.match(acceptWork, /Memory candidates/);
  assert.match(acceptWork, /least-privilege access/);
  assert.match(acceptWork, /complete protected pointer/);
  assert.match(acceptWork, /Artifact disposition/);
  assert.match(acceptWork, /Acceptance, merge, and deploy are separate authorities/);
  assert.match(acceptWork, /durable task\/tracker outbox/);
  assert.match(acceptWork, /OUTCOME_UNKNOWN/);
  const intentTrail = await readFile(path.join(root, "docs/workflows/intent-trail-template.md"), "utf8");
  assert.match(intentTrail, /protected reference without its value/);
  assert.match(intentTrail, /expiry or re-entry condition/);
});

// These text regressions keep entrypoints aligned; they are not model-compliance tests.
test("acceptance contract separates local repair, readiness delivery and approval", async () => {
  const workflow = await readFile(path.join(root, "docs/workflows/accept-work.md"), "utf8");
  const skill = await readFile(path.join(root, ".agents/skills/accept-work/SKILL.md"), "utf8");
  assert.match(workflow, /`CHECKPOINT_READY`:.*deliver it before waiting, without claiming acceptance/);
  assert.match(workflow, /an unrun or failed local test alone is not a blocker/);
  assert.match(workflow, /These are task verdicts, not raw tool statuses/);
  assert.match(workflow, /never bypass a failed gate or replay an uncertain action/);
  assert.match(workflow, /A local `NEEDS_FIXES` returns to correction and verification within scope\/burn/);
  assert.match(skill, /Resolve ordinary failures inside scope/);
  assert.match(skill, /docs\/workflows\/accept-work.md/);
  assert.match(workflow, /`OUTCOME_UNKNOWN`:.*Freeze replay and reconcile exact evidence/);
  assert.doesNotMatch(workflow, /or reliable verification is missing/);
  const reporting = workflow.split("## 6. Finish In The Task Context")[1].split("Only after technical acceptance")[0];
  assert.match(reporting, /Reporting readiness does not require the approval it requests/);
  assert.match(reporting, /write that complete marked Return Sync/);
  assert.doesNotMatch(reporting, /After human confirmation:/);
  assert.match(workflow, /A routed checkpoint remains `WAITING`.*not `CLOSED` or accepted merely because delivery succeeded/);
  assert.match(workflow, /Acceptance, merge, and deploy are separate authorities/);
});

test("update and return entrypoints retain the focused worker as execution owner", async () => {
  const workflow = await readFile(path.join(root, "docs/workflows/framework-orchestrator.md"), "utf8");
  const core = await readFile(path.join(root, "docs/AGENTS_CORE.md"), "utf8");
  const readme = await readFile(path.join(root, "README.md"), "utf8");
  const returnStep = workflow.split("\n").find(line => line.startsWith("- Return event:"));
  assert.match(returnStep, /read the owning task's marked Return Sync/);
  assert.match(returnStep, /orchestrator does not create or rewrite the task's producer record/);
  assert.match(returnStep, /append only the paired marked Return Route receipt/);
  assert.match(core, /the task uses the canonical writer/);
  assert.match(readme, /one focused maintenance task prepares or reuses the update branch/);
  assert.match(readme, /orchestrator coordinates that task.*does not perform the installation/);
  assert.match(readme, /paused work stays paused/);
  assert.doesNotMatch(readme, /At the chosen window it prepares or reuses one update branch/);
});

test("orchestrator and task contexts keep distinct hot and cold paths", async () => {
  const orchestratorSkill = await readFile(
    path.join(root, ".agents/skills/framework-orchestrator/SKILL.md"),
    "utf8",
  );
  const alignmentSkill = await readFile(path.join(root, ".agents/skills/daily-alignment/SKILL.md"), "utf8");
  const acceptSkill = await readFile(path.join(root, ".agents/skills/accept-work/SKILL.md"), "utf8");
  const orchestratorWorkflow = await readFile(path.join(root, "docs/workflows/framework-orchestrator.md"), "utf8");
  const alignmentWorkflow = await readFile(path.join(root, "docs/workflows/daily-alignment.md"), "utf8");
  const handoff = await readFile(path.join(root, "docs/workflows/task-context-handoff-template.md"), "utf8");

  assert.match(orchestratorSkill, /ordinary current-contract continuation/);
  assert.match(orchestratorSkill, /docs\/workflows\/framework-orchestrator\.md/);
  assert.match(orchestratorSkill, /Task contexts own implementation and proof/);
  assert.match(alignmentSkill, /Routine progress, task-local failure/);
  assert.match(acceptSkill, /The task proves its accepted increment/);

  assert.match(orchestratorWorkflow, /Working inside scope: stay quiet/);
  assert.match(orchestratorWorkflow, /Material external delta:[\s\S]*Do not wake unaffected work/);
  assert.match(orchestratorWorkflow, /Repeated no-progress:[\s\S]*do not restart alignment/);
  assert.match(alignmentWorkflow, /Leave unaffected tasks asleep/);
  assert.match(alignmentWorkflow, /Implementation contexts do not read raw transcripts/);
  assert.match(alignmentWorkflow, /Owner-scoped Preparation\/Discovery may retrieve permitted sources/);
  assert.match(alignmentWorkflow, /neither publishes shared guidance nor bypasses source access or participant authority/);

  const startup = handoff.split("## Startup")[1].split("## Execution Rules")[0];
  assert.match(startup, /Role: <existing focused role; Lab belongs in mode, not role>/);
  assert.match(startup, /Applicable Memory Brief:/);
  assert.doesNotMatch(startup, /Touch Set:/);
  assert.doesNotMatch(startup, /Project State:/);
  assert.match(handoff, /Resolve ordinary implementation failures autonomously/);
  assert.match(handoff, /Do not run `\$project-launch`, `\$start-work`, `\$daily-alignment`, or `\$framework-orchestrator` here/);
  assert.match(handoff, /apply Return Authorization above, write the complete marked Return Sync to the authorized durable outbox, then use the single accepted notification owner/);
  assert.match(handoff, /An Action Receipt never substitutes for this Return Sync/);
});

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
const healthyGraph = `<!-- vydykhai:project-memory-graph v3 -->
# Project Memory Graph: Example
Project State: state
Watermark: event-6
Declared nodes: 1
Last compaction: none
Last reflection: none
Last retrieval check: probes-1 / fresh evaluator / PASS
## Anchor Index
| ID | Kind | Canonical name / real-world aliases | Scope | Source |
| --- | --- | --- | --- | --- |
| ENT-01 | OUTCOME | actor flow | project | brief |
## Current Memory Nodes
### MEM-01 — Preserve actor flow
- Type / status: DECISION / ACTIVE
- About: ENT-01
- Recall when: actor flow
- Because: accepted route
- Apply: preserve it
- Avoid: parallel route
- Verify: actor completes it
- Applies / exceptions: project / none
- Owner gate: none
- Protected pointer (POINTER only): none
- Relations: about -> ENT-01
- Source / checked: brief / now
## Pending Memory Events
| Event | Trigger | Before / Now / Why | Anchors | Miss | Action | Source | State |
| --- | --- | --- | --- | --- | --- | --- | --- |
## Live Retrieval Probes
| Slot | Raw trigger | Expected executable action or gate | Observed brief / evidence | Result / checked | Regression source |
| --- | --- | --- | --- | --- | --- |
| CURRENT | change actor flow | preserve route | brief | PASS now | task |
| NEXT | accept actor flow | verify completion | brief | PASS now | task |
| PRIOR_MISS | prior route drift | avoid parallel route | brief | PASS now | lesson |
## Legacy Source Map
| Previous id or artifact | Current node(s) | Coverage | Recall / action check |
| --- | --- | --- | --- |
<!-- vydykhai:project-memory-graph:end -->
`;

function publishWorkingState(state, owner, evidence) {
  const {value, returnApplication} = readProductionContinuation(state);
  return state.replace(/^(\| WORK-1 [^|\n]*\| )WAITING( \|)/m, "$1WORKING$2")
    .replace(/^\{"schemaVersion":1,"id":[^\n]+/m, () =>
      JSON.stringify({...value, returnApplication, owner, evidence, state:"WORKING"}));
}

import {resourceBaseline} from "../scripts/checkpoint-review.mjs";
function applicationFixture({resources, detours = []} = {}) {
  const hash = value => createHash("sha256").update(value).digest("hex");
  const owner = "task-one", work = "WORK-1", revision = "brief-7", dod = "actor completes the flow";
  const earlier = readProductionContinuation(healthyState).value;
  const checkpoint = {id:"checkpoint-7", owner, dueAt:"2026-12-01T00:00:00Z", expected:"access proof",
    receiptId:"return-7", authority:"brief-7", ...(resources ? {resources} : {})};
  const state = healthyState
    .replace("Human attention: NONE", "Human attention: PENDING | ID: HUMAN-OTHER | Request: Decide future scope | Source: alignment-7 | Raised: event-7 | Resume after: next review")
    .replace("- Current DOD: " + dod, `- Current DOD: ${dod}\n- Accepted proof: actor baseline\n- Remaining: complete flow and verify actor outcome`)
    .replace("| WORK-1 [DOD] — close actor flow | WORKING | task-one |",
      `| WORK-1 [DOD] — close actor flow | WAITING | task-one | workspace | baseline -> candidate | flow | ${JSON.stringify(checkpoint)} | outbox |\n| WORK-OTHER | STARTED | other-owner |`)
    .replace("## Detours And Recall", "| return-7 | WORK-1 / task-one | RECEIVED |\n## Detours And Recall")
    .replace("| DET-1 | revisit copy at review | OPEN |", row => [row, ...detours].join("\n"))
    .replace(/\{"schemaVersion":1,"id":"NEXT-7"[^\n]+/,
      JSON.stringify({...earlier, state:"WAITING", evidence:"old-access", resumeWhen:"Access is restored"}));
  const current = {state, graph:healthyGraph, outbox:""};
  const request = {boundary:"return-application", receiptId:"return-7", stateSha256:hash(state)};
  const events = [];
  const deliver = (receiptId, status, evidence, {
    artifact = evidence, artifactDisposition = "Retain candidate at safe-ref", statusDetail, ...extra
  } = {}) => {
    current.outbox += "\n" + createReturnSync({status, statusDetail, returnReceiptId:receiptId,
      taskContextArtifact:`${extra.work ?? work} / ${extra.owner ?? owner} / ${artifact}`, memoryCandidates:"NO_MEMORY_DELTA",
      artifactDisposition, recommendedNextAction:"Non-authoritative worker suggestion"});
    current.result = {sha256:validateDurableOutbox(current.outbox).returns.find(row => row.id === receiptId).sha256,
      work, owner, revision, dod, evidence, ...extra};
  };
  deliver(request.receiptId, "CHECKPOINT_READY", "verified access and retained technical output",
    {previousWait:{id:"access-gate", evidence:"old-access", status:"SATISFIED"}});
  current.next = {kind:"EXECUTE", id:"NEXT-8", action:"Run the retained candidate against the actor flow",
    owner, evidence:"brief-7 actor check", obligation:"actor-check"};
  current.taskDisposition = {boundary:"task-disposition", work, owner, revision, action:"execute",
    candidate:"safe-ref", plan:"plan-7", authority:"human-7", ledger:"attempts-7", pause:"CLEARED", effects:"RECONCILED",
    assignment:{work, owner, revision, outcomes:[], contextEpoch:"epoch-7", evidence:"brief-7", humanEvent:"human-7",
      directions:[{id:"human-7", source:"decision-7", orderSource:"durable-human-events", work,
        sequence:7, kind:"AUTHORIZE", supersedes:null}],
      readback:{humanEvent:"human-7", contextEpoch:"epoch-7", evidence:"current-readback", revision},
      obligations:[{id:current.next.obligation, owner, state:"READY", evidence:current.next.evidence}]},
    budget:{limit:10, spent:4, reserved:1, next:2, reviewReserve:2, unit:"steps"},
    attempts:[{id:"attempt-7", hypothesis:"access probe", evidence:"access-7", outcome:"succeeded", escalated:false,
      progressEvidence:"access verified"}], maxAttempts:3, maxEscalations:0,
    next:{hypothesis:"retained candidate completes flow", check:"actor verification", reason:"access verified", escalated:false},
    authors:[owner], review:{required:false, triggers:[], basis:"ordinary execute only"},
    routing:{boundary:"work-routing", work, revision, orchestrator:"current", actor:owner,
      purpose:"resume actor outcome", source:"brief-7", expectedOutput:"actor verification",
      operation:"verify", evidenceNeed:"ready"}};
  const host = {
    async readCurrent() {return structuredClone(current);},
    async compareAndSwapState({expected, candidate}) {
      assert.equal(expected.stateSha256, hash(current.state)); events.push("state"); current.state = candidate; return "APPLIED";
    },
    async appendReturnRoute({expected, route}) {
      assert.equal(expected.stateSha256, hash(current.state)); assert.equal(expected.outboxSha256, hash(current.outbox));
      events.push("route"); current.outbox += "\n" + route; return "APPLIED";
    },
    async runNext({binding, routing, expected}) {
      assert.equal(binding.stateSha256, hash(current.state)); assert.equal(expected.outboxSha256, hash(current.outbox));
      assert.equal(routing.source, "brief-7"); events.push("operation");
      const evidence = "actor-check-started";
      current.state = publishWorkingState(current.state, binding.owner, evidence);
      return {...binding, kind:"FIRST_ACTION", evidence, turnId:"worker-turn-8", observedStateSha256:hash(current.state)};
    },
  };
  const wait = (resumeWhen = "Provider publishes completed verification report") => {
    const gate = {owner, evidence:"provider-report-id", resumeWhen};
    current.next = {kind:"WAIT", id:"NEXT-9", action:"Read the provider verification report",
      obligation:"report", ...gate};
    current.taskDisposition.assignment.obligations = [{id:"report", state:"WAITING", ...gate}];
  };
  return {current, host, request, events, hash, deliver, wait};
}

const finalCommit = "git:" + "a".repeat(40);

function returnAuthority(state, task, hash) {
  return {stateSha256:hash(state), work:task.work, owner:task.owner, revision:task.revision,
    contextEpoch:task.assignment.contextEpoch, direction:task.assignment.directions.at(-1), evidence:"fresh source read"};
}

function unaffectedResources(receipt, {work, owner, revision}, priorEvidence) {
  return {receipt, work, owner, revision, phase:"unaffected", priorEvidence,
    evidence:"fixture observed no affected resources", rows:[]};
}

function resourceCommitmentId(work, id) {
  return "RESOURCE-" + createHash("sha256").update(canonicalJson([work, id])).digest("hex");
}

function boundReturnReview({current, hash}, decision = "CORRECT", claimOwner = "current") {
  const task = current.taskDisposition;
  const dispatch = {receipt:"review-return-7", actor:"/root/reviewer"};
  const verdict = {id:dispatch.receipt, reviewer:dispatch.actor, evidence:"reviewed exact candidate",
    decision, ...(decision === "CORRECT" ? {gap:"remaining actor verification", check:task.next.check} : {}),
    ...(decision === "ACCEPT" ? {finalReturnSha256:current.result.sha256,
      effectsSha256:hash(canonicalJson(task.assignment.effects ?? null))} : {}),
    ...Object.fromEntries(["work","revision","candidate","plan","ledger"].map(key => [key,task[key]]))};
  task.review = {required:true, triggers:["no-progress"], basis:"accepted independent review", dispatch, verdict,
    application:{verdict:verdict.id, owner:task.owner, evidence:"current owner applied the review"}};
  const reviewReturn = createReturnSync({status:decision === "ACCEPT" ? "ACCEPT" : "NEEDS_FIXES", returnReceiptId:dispatch.receipt,
    taskContextArtifact:`${task.work} / ${dispatch.actor} / ${task.candidate}`, memoryCandidates:"NO_MEMORY_DELTA",
    artifactDisposition:"Retain the exact candidate", recommendedNextAction:"Address actor verification"});
  current.outbox += "\n" + reviewReturn;
  const review = {claim:{owner:claimOwner, receipt:dispatch.receipt, targets:[dispatch.actor], reviewDispatch:{...dispatch}},
    candidate:task.candidate,
    sourceSha256:validateDurableOutbox(current.outbox).returns.find(row => row.id === dispatch.receipt).sha256,
    verdictSha256:hash(canonicalJson(verdict))};
  const source = validateDurableOutbox(current.outbox).returns.find(row => row.sha256 === current.result.sha256);
  const resources = decision === "ACCEPT"
    ? {resources:unaffectedResources(source.id, current.result, task.assignment.evidence)} : {};
  const authority = state => returnAuthority(state, task, hash);
  return {review, reviewReturn, authority, boundAuthority:state => ({...authority(state), review, ...resources})};
}

test("bound review Return application requires the authenticated claim and exact original review evidence", async () => {
  const variants = [
    ["missing export", (c) => {delete c.currentAuthority;}],
    ["stale authority", (c) => {c.currentAuthority.stateSha256 = "0".repeat(64);}],
    ["missing claim", (c) => {delete c.currentAuthority.review.claim;}],
    ["wrong claim owner", (c) => {c.currentAuthority.review.claim.owner = "foreign";}],
    ["wrong claim target", (c) => {c.currentAuthority.review.claim.targets = ["/root/other"]; }],
    ["legacy downgrade", (c) => {c.taskDisposition.review.dispatch = "legacy-review";}],
    ["wrong reviewer", (c) => {c.taskDisposition.review.verdict.reviewer = "/root/other";}],
    ["different candidate", (c) => {c.taskDisposition.review.verdict.candidate = "other-candidate";}],
    ["altered verdict", (c) => {c.taskDisposition.review.verdict.gap = "some other gap";}],
    ["missing review Return", (c, proof) => {c.outbox = c.outbox.replace(proof.reviewReturn, "");}],
    ["changed Return bytes", (c) => {c.outbox = c.outbox.replace("Retain the exact candidate", "Retain that candidate");}],
    ["wrong Return actor even with matching hash", (c, proof, f) => {
      c.outbox = c.outbox.replace(proof.reviewReturn, proof.reviewReturn.replace("/root/reviewer", "/root/other"));
      c.currentAuthority.review.sourceSha256 = validateDurableOutbox(c.outbox).returns
        .find(row => row.id === f.current.taskDisposition.review.dispatch.receipt).sha256;
    }],
    ["parent reused as review receipt", (c, proof, f) => {
      const {claim} = c.currentAuthority.review;
      claim.receipt = claim.reviewDispatch.receipt = c.taskDisposition.review.dispatch.receipt = f.request.receiptId;
    }],
  ];
  for (const [label, change] of variants) {
    const f = applicationFixture(), proof = boundReturnReview(f);
    const read = f.host.readCurrent;
    f.host.readCurrent = async () => {
      const c = await read();
      c.currentAuthority = {...proof.authority(c.state), review:structuredClone(proof.review)};
      change(c, proof, f);
      return c;
    };
    const denied = await applyReturnApplication(f.request, f.host);
    assert.equal(denied.status, "HELD", label);
    assert.deepEqual(f.events, [], label);
  }
  const f = applicationFixture(), proof = boundReturnReview(f), read = f.host.readCurrent;
  f.host.readCurrent = async () => {
    const c = await read();
    return {...c, currentAuthority:{...proof.authority(c.state), review:proof.review}};
  };
  const result = await applyReturnApplication(f.request, f.host);
  assert.equal(result.status, "CONTINUED", JSON.stringify(result));
  assert.deepEqual(f.events, ["state","route","operation"]);
  assert.deepEqual(validateDurableOutbox(f.current.outbox).routedReturnIds, [f.request.receiptId]);
});

test("bound review accepts only the distinct parent Return, not the review receipt", async () => {
  const f = applicationFixture({resources:{phase:"unaffected", ids:[]}}), {current, host, request, events} = f;
  const task = current.taskDisposition;
  task.action = "accept";
  task.candidate = finalCommit;
  task.acceptanceEvidence = "verified final actor outcome";
  task.assignment.obligations[0].state = "DONE";
  task.assignment.effects = ["repo/actor-flow"];
  current.next = {kind:"ACCEPT",id:"NEXT-10",owner:"current",action:"Read the next goal",
    evidence:"project intake",resumeWhen:"New goal admitted"};
  current.outbox = "";
  f.deliver(request.receiptId, "ACCEPT", task.acceptanceEvidence, {scope:"PARENT_DOD", artifact:task.candidate});
  const proof = boundReturnReview(f,"ACCEPT"), read = host.readCurrent;
  let observed = false;
  host.readCurrent = async () => {
    const c = await read();
    const currentAuthority = proof.boundAuthority(c.state);
    if (!observed) delete currentAuthority.resources;
    return {...c,currentAuthority};
  };
  const unobserved = await applyReturnApplication(request,host);
  assert.equal(unobserved.ownerNext, "RECONCILE_RESOURCES", "an empty plan is not a final observation");
  assert.deepEqual(events,[]);
  observed = true;
  const wrong = await applyReturnApplication({...request,receiptId:proof.review.claim.receipt},host);
  assert.equal(wrong.status,"HELD");
  assert.deepEqual(events,[]);
  const {outbox, result} = current;
  const changedReturn = (from, to) => {
    current.outbox = outbox.replace(from, to);
    current.result = {...result, sha256:validateDurableOutbox(current.outbox).returns[0].sha256};
  };
  for (const [from, to] of [
    [finalCommit, "git:" + "b".repeat(40)],
    ["WORK-1 / task-one /", "WORK-NEW / task-one /"],
    ["WORK-1 / task-one /", "WORK-1 / other-owner /"],
    ["Retain candidate at safe-ref", "Retain candidate at another location"],
  ]) {
    changedReturn(from, to);
    assert.match((await applyReturnApplication(request,host)).reason, /exact owner Return/);
  }
  current.outbox = outbox;
  current.result = result;
  task.assignment.effects.push("repo/other");
  assert.match((await applyReturnApplication(request,host)).reason, /effect scope/);
  task.assignment.effects.pop();
  assert.deepEqual(events,[]);
  const accepted = await applyReturnApplication(request,host);
  assert.equal(accepted.status,"ACCEPTED",JSON.stringify(accepted));
  assert.deepEqual(events,["state","route"]);
  assert.deepEqual(validateDurableOutbox(current.outbox).routedReturnIds,[request.receiptId]);
});

test("bound review cannot be downgraded after State CAS, Return Route CAS, or first-action readback", async () => {
  for (const phase of [1,2,3]) {
    const f = applicationFixture(), proof = boundReturnReview(f), read = f.host.readCurrent;
    f.host.readCurrent = async () => {
      const c = await read();
      if (f.events.length >= phase) c.taskDisposition.review.dispatch = "legacy-review";
      else c.currentAuthority = {...proof.authority(c.state), review:proof.review};
      return c;
    };
    const result = await applyReturnApplication(f.request, f.host);
    assert.equal(result.status, phase === 3 ? "OUTCOME_UNKNOWN" : "HELD", JSON.stringify(result));
    assert.deepEqual(f.events, ["state","route","operation"].slice(0,phase));
  }
});

test("native active-work State publication keeps the wait and never dispatches", async t => {
  const dir = await mkdtemp(path.join(tmpdir(), "active-work-"));
  t.after(() => rm(dir, {recursive:true, force:true}));
  const f = applicationFixture();
  const aTask = structuredClone(f.current.taskDisposition);
  const aResult = structuredClone(f.current.result);
  const task = f.current.taskDisposition;
  const session = "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee";
  const orchestrator = "codex://threads/" + session;
  aTask.routing.orchestrator = orchestrator;
  const owner = "task-two", work = "WORK-2";
  const next = {...f.current.next, id:"NEXT-B", owner, action:"Verify independent outcome"};
  const dod = {outcome:"independent outcome is visible", acceptedProof:"B baseline", remaining:"verify B result"};
  const effects = ["repo/isolated"];
  Object.assign(task, {work, owner});
  Object.assign(task.assignment, {work, owner, dod, effects,
    obligations:[{id:next.obligation, owner, state:"READY", evidence:next.evidence}]});
  task.assignment.directions[0].work = work;
  Object.assign(task.routing, {work, actor:owner, orchestrator});
  const original = f.current.state.replace(/^\| return-7 .*\n/m, "")
    .replace("Context: current |", "Context: " + orchestrator + " |")
    .replace("| WORK-OTHER | STARTED | other-owner |",
      "| WORK-OTHER | STARTED | other-owner |\n| WORK-C | WAITING | other-wait-owner |\n| WORK-2 | PREPARED | task-two |");
  const file = name => path.join(dir, name);
  const args = ["action-receipt", "--input", file("request"), "--state", file("state"),
    "--graph", file("graph"), "--outbox", file("outbox"), "--receipt", file("receipt"), "--candidate", file("candidate")];
  await writeFile(file("graph"), healthyGraph);
  await writeFile(file("outbox"), "");
  const request = {boundary:"active-work", work, stateSha256:f.hash(original), next, taskDisposition:task};
  const a = readProductionContinuation(original).value;
  const proof = {stateSha256:request.stateSha256, work, owner, revision:task.revision,
    contextEpoch:task.assignment.contextEpoch, direction:task.assignment.directions[0], evidence:"native authority readback",
    observedAt:new Date().toISOString(), pause:"CLEARED", dod,
    wait:{work:a.work, owner:a.owner, id:a.id, status:"PENDING", resumeWhen:a.resumeWhen, evidence:a.evidence,
      dependsOn:["EXTERNAL-ACCESS"], protectedEffects:["tracker/access"]},
    scope:{status:"COMPLETE", actionId:next.id, evidence:"accepted scoped resource inventory",
      protectedEffects:["tracker/access", "repo/other"], effects},
    observed:{kind:"FIRST_ACTION", work, revision:task.revision, owner, authority:task.authority,
      stateSha256:request.stateSha256, contextEpoch:task.assignment.contextEpoch, actionId:next.id,
      turnId:"worker-two-turn", source:"native://worker-two-turn/first-action",
      evidence:"native command output", readbackEvidence:task.assignment.readback.evidence,
      readbackSequence:10, sequence:11}};
  const invoke = async (state, req, receipt, extra = [], replace = null) => {
    await writeFile(file("state"), state);
    await writeFile(file("request"), JSON.stringify(req));
    await writeFile(file("receipt"), typeof receipt === "string" ? receipt : JSON.stringify(receipt));
    const command = replace === false ? args.slice(0, -2) : replace ? [...args.slice(0, -1), file(replace)] : args;
    const result = run([...command, ...extra]);
    assert.equal(result.status, 2, result.stderr || result.stdout);
    return JSON.parse(result.stdout);
  };
  for (const [mutation, status, reason] of [
    [p => { delete p.scope; }, "HELD", /effect scope/],
    [p => { p.scope.status = "UNKNOWN"; }, "HELD", /effect scope/],
    [p => { p.scope.effects = ["tracker"]; }, "HELD", /effect scope/],
    [p => { p.scope.effects = ["repo/other"]; }, "HELD", /effect scope/],
    [p => { p.wait.dependsOn = [work]; }, "HELD", /dependency/],
    [p => { p.wait.status = "UNKNOWN"; }, "HELD", /dependency/],
    [p => { p.pause = "ACTIVE"; }, "HELD", /pause/],
    [p => { p.observedAt = "2000-01-01T00:00:00Z"; }, "HELD", /fresh/],
    [p => { delete p.observed; }, "LIMITED", /first action/],
    [p => { p.observed.owner = "wrong-owner"; }, "LIMITED", /owner/],
    [p => { delete p.observed.source; }, "LIMITED", /first action/],
    [p => { delete p.dod; }, "HELD", /assignment DOD/],
    [p => { p.observed.kind = "ACK"; }, "LIMITED", /first action/],
    [p => { p.observed.sequence = 10; }, "LIMITED", /first action/],
  ]) {
    const bad = structuredClone(proof);
    mutation(bad);
    const result = await invoke(original, request, bad);
    assert.equal(result.status, status);
    assert.match(result.reason, reason);
    await assert.rejects(readFile(file("candidate")), {code:"ENOENT"});
  }
  assert.equal((await invoke(original + "\n", request, proof)).status, "CONFLICT");
  const paused = structuredClone(request);
  paused.taskDisposition.pause = "ACTIVE";
  assert.equal((await invoke(original, paused, proof)).status, "HELD");
  const ambiguous = original.replace("| PREPARED | task-two |", "| PREPARED | task-two / second-owner |");
  const ambiguousSha = f.hash(ambiguous);
  assert.match((await invoke(ambiguous, {...request, stateSha256:ambiguousSha},
    {...proof, stateSha256:ambiguousSha, observed:{...proof.observed, stateSha256:ambiguousSha}})).reason, /separately authorized/);

  const prepared = await invoke(original, request, proof);
  assert.equal(prepared.phase, "CANDIDATE", JSON.stringify(prepared));
  assert.equal(prepared.dispatch, "NOT_INVOKED");
  const candidate = await readFile(file("candidate"), "utf8");
  const view = readProductionContinuation(candidate);
  assert.deepEqual(view.issues, []);
  assert.equal(view.value.state, "WORKING");
  assert.equal(view.value.owner, owner);
  assert.deepEqual(view.retainedWait.dependsOn, proof.wait.dependsOn);
  assert.deepEqual(view.retainedWait.protectedEffects, proof.wait.protectedEffects);
  assert.deepEqual(view.retainedWait.action, a);
  assert.match(candidate, /- Current DOD: independent outcome is visible/);
  assert.doesNotMatch(candidate, /^- Current DOD: actor completes the flow/m);
  for (const key of ["work", "revision", "owner", "contextEpoch", "turnId", "source", "stateSha256"]) {
    assert.equal(view.retainedWait.start[key], proof.observed[key], key);
  }
  for (const line of original.split("\n").filter(line => /WORK-1.*WAITING|WORK-OTHER.*STARTED|WORK-C.*WAITING/.test(line))) {
    assert.ok(candidate.includes(line));
  }
  assert.match(candidate, /\| WORK-2 \| WORKING \| task-two \|/);
  await writeFile(file("published"), candidate + "\n");
  const readback = ["--expect-state-sha", prepared.candidateSha256];
  assert.equal((await invoke(original, request, proof, readback, "published")).status, "CONFLICT");
  await writeFile(file("published"), candidate);
  const confirmed = await invoke(original, request, proof, readback, "published");
  assert.equal(confirmed.phase, "WORKING_READBACK");
  assert.equal(confirmed.concurrency, "UNVERIFIED");
  assert.equal(confirmed.replayAuthorized, false);
  assert.equal((await invoke(candidate, request, proof)).status, "CONFLICT");
  const alreadyWorking = original.replace("WORK-2 | PREPARED", "WORK-2 | WORKING");
  const stateSha256 = f.hash(alreadyWorking);
  const existing = await invoke(alreadyWorking, {...request, stateSha256},
    {...proof, stateSha256, observed:{...proof.observed, stateSha256}}, [], "existing");
  assert.equal(existing.phase, "CANDIDATE");
  assert.equal(readProductionContinuation(await readFile(file("existing"), "utf8")).retainedWait.start.stateSha256, stateSha256);

  await mkdir(file("scripts"));
  const hook = file("scripts/project-guard-hook.mjs");
  await copyFile(path.join(root, "scripts/project-guard-hook.mjs"), hook);
  for (const name of ["project-guard-open.mjs", "vydykhai.mjs"]) {
    await symlink(path.join(root, "scripts", name), file("scripts/" + name));
  }
  const invokeHook = name => {
    const result = spawnSync(process.execPath, [hook], {encoding:"utf8", input:JSON.stringify({
      cwd:dir, session_id:session, turn_id:"manager-turn", hook_event_name:name, stop_hook_active:false})});
    assert.equal(result.status, 0, result.stderr);
    return JSON.parse(result.stdout || "{}");
  };
  await writeFile(file("PROJECT_STATE.md"), original);
  assert.deepEqual(invokeHook("UserPromptSubmit"), {});
  await writeFile(file("PROJECT_STATE.md"), candidate);
  assert.deepEqual(invokeHook("Stop"), {});
  const stop = JSON.parse(await readFile(file(".vydykhai/guard-foreground.json"), "utf8")).lastOwnerStop;
  assert.equal(stop?.decision, "QUIET");
  assert.equal(stop?.state, "WORKING");

  const returned = candidate.replace("## Detours And Recall",
    "| return-7 | WORK-1 / task-one | RECEIVED |\n## Detours And Recall");
  const returnSha = f.hash(returned);
  await writeFile(file("outbox"), f.current.outbox);
  const held = await invoke(returned, {...f.request, stateSha256:returnSha, result:aResult,
    next:f.current.next, taskDisposition:aTask}, {
    stateSha256:returnSha, work:aTask.work, owner:aTask.owner, revision:aTask.revision,
    contextEpoch:aTask.assignment.contextEpoch, direction:aTask.assignment.directions[0], evidence:"native authority",
  }, [], "return-candidate");
  assert.equal(held.status, "LIMITED");
  assert.match(held.reason, /restore the retained wait/);
  await assert.rejects(readFile(file("return-candidate")), {code:"ENOENT"});

  const authority = (state, assignment) => ({stateSha256:f.hash(state), work:assignment.work, owner:assignment.owner,
    revision:assignment.revision, contextEpoch:assignment.assignment.contextEpoch,
    direction:assignment.assignment.directions.at(-1), evidence:"native authority readback"});
  const correction = structuredClone(task);
  correction.review = {required:true, triggers:["acceptance"], basis:"review identified a missing check", dispatch:"review-correct",
    verdict:{id:"correct-b", reviewer:"reviewer-b", evidence:"independent correction", decision:"CORRECT",
      gap:"Missing independent check", check:task.next.check,
      ...Object.fromEntries(["work","revision","candidate","plan","ledger"].map(key => [key, task[key]]))},
    application:{verdict:"correct-b", owner, evidence:"owner checked correction"}};
  f.deliver("return-correction", "CHECKPOINT_READY", "independent correction needed", {work, owner, dod:dod.outcome,
    previousActionId:next.id, start:view.retainedWait.start});
  const correctionState = candidate.replace("## Detours And Recall",
    "| return-correction | WORK-2 / task-two | RECEIVED |\n## Detours And Recall");
  const correctionRequest = {boundary:"return-application", receiptId:"return-correction",
    stateSha256:f.hash(correctionState), result:f.current.result, taskDisposition:correction,
    next:{...next, id:"NEXT-B-CORRECT", action:"Apply independently reviewed correction"}};
  await writeFile(file("outbox"), f.current.outbox);
  const correctionCandidate = await invoke(correctionState, correctionRequest, authority(correctionState, correction),
    [], "correction-ready");
  assert.equal(correctionCandidate.phase, "CANDIDATE", JSON.stringify(correctionCandidate));
  const ready = await readFile(file("correction-ready"), "utf8");
  const readyFlag = ["--expect-state-sha", correctionCandidate.candidateSha256];
  const correctionRoute = await invoke(ready, correctionRequest, authority(ready, correction), readyFlag, false);
  assert.equal(correctionRoute.phase, "STATE_READBACK");
  f.current.outbox += "\n" + correctionRoute.returnRoute;
  await writeFile(file("outbox"), f.current.outbox);
  const observed = {...proof.observed, ...correctionRoute.binding, turnId:"corrected-worker-turn",
    source:"native://corrected-worker-turn/first-action", evidence:"observed correction command"};
  const correctionObserved = {...correctionRequest, observed};
  const replayObservation = {...correctionObserved, observed:{...observed, turnId:proof.observed.turnId}};
  assert.match((await invoke(ready, replayObservation, authority(ready, correction), readyFlag, "corrected")).reason,
    /fresh owner turn/);
  const wrongOwner = {...correctionObserved, observed:{...observed, owner:"other-owner"}};
  assert.match((await invoke(ready, wrongOwner, authority(ready, correction), readyFlag, "corrected")).reason,
    /fresh owner turn/);
  await assert.rejects(readFile(file("corrected")), {code:"ENOENT"});
  const corrected = await invoke(ready, correctionObserved, authority(ready, correction), readyFlag, "corrected");
  assert.equal(corrected.phase, "WORKING_CANDIDATE", JSON.stringify(corrected));
  const working = await readFile(file("corrected"), "utf8");
  const correctedView = readProductionContinuation(working);
  assert.deepEqual(correctedView.retainedWait.start, view.retainedWait.start);
  assert.equal(correctedView.actionStart.source, observed.source);
  const correctedReadback = await invoke(working, {...correctionObserved,
    observed:{...observed, observedStateSha256:corrected.candidateSha256}}, authority(working, correction), readyFlag, false);
  assert.equal(correctedReadback.phase, "WORKING_READBACK");

  const bTask = structuredClone(task);
  bTask.action = "accept";
  bTask.candidate = "sha256:" + f.hash("final B artifact");
  bTask.acceptanceEvidence = "B independent verified proof";
  bTask.assignment.obligations[0].state = "DONE";
  f.deliver("return-b", "ACCEPT", bTask.acceptanceEvidence, {work, owner, dod:dod.outcome, scope:"PARENT_DOD", artifact:bTask.candidate,
    previousActionId:correctionRequest.next.id, start:view.retainedWait.start, actionStart:correctedView.actionStart});
  const bReview = boundReturnReview({...f, current:{...f.current, taskDisposition:bTask}}, "ACCEPT", session);
  f.current.outbox += "\n" + bReview.reviewReturn;
  const bReturned = working.replace("## Detours And Recall",
    "| return-b | WORK-2 / task-two | RECEIVED |\n## Detours And Recall");
  const bRequest = {boundary:"return-application", receiptId:"return-b", stateSha256:f.hash(bReturned),
    result:f.current.result, taskDisposition:bTask,
    next:{kind:"ACCEPT", id:"ACCEPT-B", owner:orchestrator, action:"Close only parent B",
      evidence:"B review verdict", resumeWhen:"Restore the retained parent A"}};
  await writeFile(file("outbox"), f.current.outbox);
  const wrongStart = structuredClone(bRequest);
  wrongStart.result.actionStart = view.retainedWait.start;
  assert.match((await invoke(bReturned, wrongStart, bReview.boundAuthority(bReturned), [], "accept-b")).reason, /selected parent start/);
  const wrongDod = structuredClone(bRequest);
  wrongDod.result.dod = aResult.dod;
  assert.match((await invoke(bReturned, wrongDod, bReview.boundAuthority(bReturned), [], "accept-b")).reason, /parent DOD/);
  const accepted = await invoke(bReturned, bRequest, bReview.boundAuthority(bReturned), [], "accept-b");
  assert.equal(accepted.phase, "CANDIDATE", JSON.stringify(accepted));
  const bAccepted = await readFile(file("accept-b"), "utf8");
  assert.match(bAccepted, /- Current DOD: independent outcome is visible\n- Accepted proof: B independent verified proof/);
  assert.match(bAccepted, /\| WORK-2 \| CLOSED \| task-two \|/);
  assert.doesNotMatch(bAccepted, /\| return-7 \| WORK-1 \/ task-one \| RECEIVED \|/);
  const changedEffects = structuredClone(bRequest);
  changedEffects.taskDisposition.assignment.effects.push("repo/other");
  assert.match((await invoke(bAccepted, changedEffects, bReview.boundAuthority(bAccepted),
    ["--expect-state-sha", accepted.candidateSha256], false)).reason, /effect scope/);
  const bReadback = await invoke(bAccepted, bRequest, bReview.boundAuthority(bAccepted),
    ["--expect-state-sha", accepted.candidateSha256], false);
  assert.equal(bReadback.disposition, "ACCEPT");
  assert.equal(bReadback.phase, "STATE_READBACK");
  const latest = bAccepted.replace("## Detours And Recall", "| return-7 | WORK-1 / task-one | RECEIVED |\n## Detours And Recall");
  const restore = {boundary:"active-work", operation:"restore", work, stateSha256:f.hash(latest)};
  assert.match((await invoke(latest, restore, bAccepted, [], "restore-a")).reason, /bound Return Route/);
  await writeFile(file("outbox"), f.current.outbox + "\n" + bReadback.returnRoute);
  const bReadbackFlags = ["--expect-state-sha", accepted.candidateSha256];
  assert.match((await invoke(bAccepted, changedEffects, bReview.boundAuthority(bAccepted),
    bReadbackFlags, false)).reason, /effect scope/);
  assert.equal((await invoke(bAccepted, bRequest, bReview.boundAuthority(bAccepted),
    bReadbackFlags, false)).routeReadback, true);
  assert.match((await invoke(bAccepted, restore, bAccepted, [], "restore-a")).reason, /prior State/);
  assert.match((await invoke(latest, restore, latest, [], "restore-a")).reason, /bound Return Route/);
  const altered = latest.replace("actor baseline", "altered retained proof");
  assert.match((await invoke(altered, {...restore, stateSha256:f.hash(altered)}, bAccepted, [], "restore-a")).reason,
    /bound Return Route/);
  const alteredDod = latest.replace("- Accepted proof: B independent verified proof", "- Accepted proof: altered B proof");
  assert.match((await invoke(alteredDod, {...restore, stateSha256:f.hash(alteredDod)}, bAccepted, [], "restore-a")).reason,
    /bound Return Route/);
  assert.equal((await invoke(bAccepted, bRequest, bReview.boundAuthority(bAccepted), [], "accept-replay")).status, "ALREADY_RECORDED");
  const restored = await invoke(latest, restore, bAccepted, [], "restore-a");
  assert.equal(restored.phase, "CANDIDATE", JSON.stringify(restored));
  const aRestored = await readFile(file("restore-a"), "utf8");
  assert.deepEqual(readProductionContinuation(aRestored).value, a);
  assert.match(aRestored, /- Current DOD: actor completes the flow\n- Accepted proof: actor baseline\n- Remaining: complete flow/);
  assert.match(aRestored, /\| WORK-2 \| CLOSED \| task-two \|/);
  assert.match(aRestored, /\| return-7 \| WORK-1 \/ task-one \| RECEIVED \|/);
  const aReadback = await invoke(latest, restore, bAccepted, ["--expect-state-sha", restored.candidateSha256], "restore-a");
  assert.equal(aReadback.phase, "WAITING_READBACK");
  const aRequest = {...f.request, stateSha256:f.hash(aRestored), taskDisposition:aTask,
    next:{...f.current.next, owner:a.owner}, result:aResult};
  const pending = structuredClone(aRequest);
  pending.result.previousWait.status = "PENDING";
  assert.match((await invoke(aRestored, pending, authority(aRestored, aTask), [], "resume-a")).reason, /not evidenced as satisfied/);
  const resumed = await invoke(aRestored, aRequest, authority(aRestored, aTask), [], "resume-a");
  assert.equal(resumed.phase, "CANDIDATE", JSON.stringify(resumed));
  assert.equal(readProductionContinuation(await readFile(file("resume-a"), "utf8")).value.work, a.work);
});

test("enrolled intermediate Returns require observations even without merge markers", async () => {
  for (const kind of ["WAIT", "EXECUTE"]) {
    for (const falselyUnaffected of [false, true]) {
      const {current, host, request, events, wait, hash} = applicationFixture({
        resources:{phase:"run", ids:["runtime:fixture-process"]},
      });
      if (kind === "WAIT") wait();
      assert.equal(current.next.kind, kind);
      assert.equal(validateDurableOutbox(current.outbox).returns[0].statusDetail, "");
      if (falselyUnaffected) {
        current.currentAuthority = {...returnAuthority(current.state, current.taskDisposition, hash),
          resources:unaffectedResources(request.receiptId, current.result, current.taskDisposition.assignment.evidence)};
      }
      const {state, outbox} = current;
      const result = await applyReturnApplication(request, host);
      const label = `${kind}: ${falselyUnaffected ? "falsely unaffected" : "missing status detail and observation"}`;
      assert.equal(result.status, "HELD", `${label}: ${JSON.stringify(result)}`);
      assert.equal(result.ownerNext, "RECONCILE_RESOURCES", label);
      assert.match(result.reason, falselyUnaffected ? /scope enrolled in the original lease/ : /observation required/, label);
      assert.deepEqual(events, []);
      assert.equal(current.state, state);
      assert.equal(current.outbox, outbox);
    }
  }
});

test("isolated Git merge handoff requires complete live resource disposition before acceptance", async t => {
  const dir = await mkdtemp(path.join(tmpdir(), "return-merge-handoff-"));
  t.after(() => rm(dir, {recursive:true, force:true}));
  const [repo, remote, workspace, archive, scratch, hooks] = ["repo","remote.git","workspace","archive","scratch","hooks"]
    .map(name => path.join(dir,name));
  await Promise.all([mkdir(repo), mkdir(hooks)]);
  const env = {...Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith("GIT_"))),
    HOME:dir, XDG_CONFIG_HOME:dir, GIT_CONFIG_NOSYSTEM:"1", GIT_CONFIG_GLOBAL:"/dev/null", GIT_TERMINAL_PROMPT:"0"};
  const git = (cwd, args, expected = 0) => {
    const result = spawnSync("git", ["-c", `core.hooksPath=${hooks}`, "-c", "user.name=Merge Fixture",
      "-c", "user.email=fixture@example.invalid", ...args], {cwd, env, encoding:"utf8"});
    assert.ifError(result.error);
    assert.equal(result.status, expected, `git ${args.join(" ")}: ${result.stderr}`);
    return result.stdout.trim();
  };
  git(repo, ["init", "-b", "main"]);
  git(dir, ["init", "--bare", remote]);
  await writeFile(path.join(repo,"tracked"), "baseline\n");
  git(repo, ["add", "tracked"]);
  git(repo, ["commit", "-m", "baseline"]);
  git(repo, ["switch", "-c", "feature"]);
  await writeFile(path.join(repo,"tracked"), "accepted change\n");
  git(repo, ["commit", "-am", "feature"]);
  const feature = git(repo, ["rev-parse", "HEAD"]);
  const ref = "refs/heads/feature";
  git(repo, ["remote", "add", "origin", remote]);
  git(repo, ["push", "origin", "feature"]);
  git(repo, ["switch", "main"]);
  git(repo, ["merge", "--no-ff", "feature", "-m", "merge fixture"]);
  const [merge, , mergedFeature] = git(repo, ["rev-list", "--parents", "-n", "1", "HEAD"]).split(" ");
  assert.equal(mergedFeature, feature);
  git(repo, ["worktree", "add", "--detach", workspace, merge]);
  const dirtyFile = path.join(workspace,"tracked");
  await writeFile(dirtyFile, "independent dirty edit\n");
  git(repo, ["branch", "-d", "feature"]);
  await writeFile(archive, git(repo, ["show", "HEAD:tracked"]) + "\n");
  await writeFile(scratch, "scratch");
  const previousBytes = (await stat(scratch)).size;

  const ids = {local:`local-ref:${ref}`, remote:`remote-ref:origin/${ref}`,
    workspace:`worktree:${workspace}`, archive:`archive:${archive}`, scratch:`temp:${scratch}`};
  const keep = {action:"keep", reason:"needed by independent follow-up", exit:"remove after follow-up",
    owner:"other-owner", work:"WORK-OTHER", reviewBy:new Date(Date.now() + 86400000).toISOString()};
  const complete = [
    {id:ids.local, action:"removed"}, {id:ids.remote, ...keep}, {id:ids.workspace, ...keep, work:"WORK-OTHER [MAINT] resource owner"},
    {id:ids.archive, action:"accepted"}, {id:ids.scratch, ...keep},
  ];
  const observe = async baseline => {
    git(repo, ["show-ref", "--verify", "--quiet", ref], 1);
    const remoteRef = git(repo, ["ls-remote", "--exit-code", "origin", ref]);
    assert.equal(remoteRef, `${feature}\t${ref}`);
    const dirty = git(workspace, ["status", "--porcelain"]);
    assert.equal(dirty, "M tracked");
    const archived = await readFile(archive, "utf8");
    assert.equal(archived, "accepted change\n");
    return [
      {id:ids.local, state:"absent", evidence:`show-ref did not find ${ref}`},
      {id:ids.remote, state:"present", evidence:remoteRef},
      {id:ids.workspace, state:"present", evidence:dirty},
      {id:ids.archive, state:"present", evidence:`archive content sha256:${createHash("sha256").update(archived).digest("hex")}`,
        acceptedAt:`git:${merge}`},
      {id:ids.scratch, state:"present", evidence:"scratch file stat",
        previousBytes:baseline, currentBytes:(await stat(scratch)).size},
    ];
  };
  const retainedKey = resourceCommitmentId(keep.work, ids.workspace);
  const retainedRow = `| ${retainedKey} | ${keep.work} | ${ids.workspace}: ${keep.reason} | ${keep.exit} by ${keep.reviewBy} | ${keep.owner}; Return return-7 | OPEN |`;
  const sourceKey = resourceCommitmentId("WORK-1", ids.workspace);
  const sourceRow = `| ${sourceKey} | WORK-1 | ${ids.workspace}: dirty changes | hand off by ${keep.reviewBy} | task-one; Return prior-return | OPEN |`;
  const unresolvedKey = resourceCommitmentId("WORK-1", "monitor:prior-follow-up");
  const unresolvedRow = `| ${unresolvedKey} | WORK-1 | monitor:prior-follow-up: still running | stop after follow-up by ${keep.reviewBy} | task-one; Return prior-return | OPEN |`;
  const before = {[ids.local]:feature,[ids.remote]:feature};
  const after = {[ids.remote]:feature,[ids.workspace]:merge,[ids.archive]:merge,[ids.scratch]:String(previousBytes)};
  const attempt = async (rows, {baseline = previousBytes, omitObservation, detours, replaceObservation,
      inventory={before,after}, initial=resourceBaseline(before)} = {}) => {
    const f = applicationFixture({resources:{phase:"merge", ids:Object.values(ids),baseline:initial}, detours});
    const {current, host, request} = f;
    current.state = current.state.replace("| WORK-OTHER | STARTED", "| WORK-OTHER [MAINT] resource owner | STARTED");
    request.stateSha256 = f.hash(current.state);
    const task = current.taskDisposition;
    task.action = "accept";
    task.candidate = `git:${merge}`;
    task.acceptanceEvidence = "verified merged actor outcome";
    task.assignment.effects = ["merge"];
    task.assignment.obligations[0].state = "DONE";
    current.next = {kind:"ACCEPT", id:"NEXT-10", owner:"current", action:"Read the next goal",
      evidence:"project intake", resumeWhen:"New goal admitted"};
    current.outbox = "";
    f.deliver(request.receiptId, "ACCEPT", task.acceptanceEvidence, {scope:"PARENT_DOD", artifact:task.candidate,
      statusDetail:"MERGED", artifactDisposition:typeof rows === "string" ? rows : JSON.stringify(rows)});
    const proof = boundReturnReview(f, "ACCEPT");
    const resources = async () => ({receipt:request.receiptId, work:current.result.work, owner:current.result.owner,
      revision:current.result.revision, phase:"merge", inventory, evidence:`post-merge reads at ${merge}`,
      rows:(await observe(baseline)).filter(row => row.id !== omitObservation)});
    task.review.verdict.resourcesSha256 = f.hash(canonicalJson(await resources()));
    proof.review.verdictSha256 = f.hash(canonicalJson(task.review.verdict));
    const read = host.readCurrent;
    host.readCurrent = async () => {
      const c = await read(), observed = await resources();
      if (replaceObservation) observed.evidence = "unreviewed replacement";
      return {...c, currentAuthority:{...proof.authority(c.state), review:proof.review, resources:observed}};
    };
    const prior = {state:current.state, outbox:current.outbox};
    const verdict = structuredClone(task.review.verdict);
    const result = await applyReturnApplication(request, host);
    return {...f, prior, result, verdict, review:proof.review};
  };
  const withAction = (id, fields) => complete.map(row => row.id === id ? {...row, ...fields} : row);
  const held = async (rows, reason, options) => {
    const {result, current, prior, events} = await attempt(rows, options);
    assert.equal(result.status, "HELD", JSON.stringify(result));
    assert.equal(result.ownerNext, "RECONCILE_RESOURCES");
    assert.match(result.reason, reason);
    assert.deepEqual(events, []);
    assert.equal(current.state, prior.state);
    assert.equal(current.outbox, prior.outbox);
  };
  await held(complete,/scope enrolled/, {inventory:null});
  await held(complete,/scope enrolled/, {inventory:{before:{},after}});
  await held(complete,/scope enrolled/, {inventory:{before,after:{...after,"runtime:forgotten-volume":"live"}}});
  await held(complete,/before and after/, {inventory:{before,after:{...after,[ids.local]:feature}}});
  const noRemote = complete.filter(row => row.id !== ids.remote);
  const replaced = await attempt(complete, {replaceObservation:true});
  assert.equal(replaced.result.status,"HELD"); assert.deepEqual(replaced.events,[]);
  assert.match(replaced.result.reason,/current resource observation/);
  await held(noRemote, /does not cover the observed set/);
  await held(noRemote, /scope enrolled in the original lease/, {omitObservation:ids.remote});
  await held("Retained the branch and dirty workspace after merge", /does not cover the observed set/);
  await held(withAction(ids.remote, {action:"removed"}), /unresolved resource: remote-ref/);
  await held(withAction(ids.workspace, {action:"accepted"}), /unresolved resource: worktree/);
  await held(withAction(ids.archive, {action:"removed"}), /unresolved resource: archive/);
  await held(withAction(ids.workspace, {owner:"unleased-owner"}), /unresolved resource: worktree/);
  await held(withAction(ids.workspace, {reviewBy:"2000-01-01T00:00:00Z"}), /unresolved resource: worktree/);
  await held(complete, /existing resource commitment still needs an owner/, {detours:[unresolvedRow]});
  await held(complete, /existing resource commitment still needs an owner/,
    {detours:[unresolvedRow.replace("| WORK-1 |","| WORK-1 [DOD] — close actor flow |")]});
  const {result, current, request, events, verdict, review} = await attempt(complete, {
    detours:[sourceRow, retainedRow.replace(keep.reason, "old commitment cause")],
  });
  assert.equal(result.status, "ACCEPTED", JSON.stringify(result));
  assert.equal(result.replayAuthorized, false);
  assert.deepEqual(events, ["state","route"]);
  assert.match(current.state, /\| WORK-1 .* \| CLOSED \| task-one/);
  assert.deepEqual(current.taskDisposition.review.verdict, verdict);
  const detours = current.state.split("## Detours And Recall\n")[1].split("\n## ")[0];
  assert.ok(!detours.includes(sourceKey), "transferred commitment no longer belongs to the closed lease");
  assert.deepEqual(detours.split("\n").filter(line => line.startsWith(`| ${retainedKey} |`)), [retainedRow]);
  const outbox = validateDurableOutbox(current.outbox);
  assert.deepEqual(outbox.routedReturnIds, [request.receiptId]);
  assert.equal(outbox.returns.find(row => row.id === verdict.id).sha256,
    review.sourceSha256);
  assert.equal(await readFile(dirtyFile, "utf8"), "independent dirty edit\n");
  await observe(previousBytes);

  await writeFile(scratch, "scratch grew on the next handoff");
  await held(complete.map(row => row.id === ids.remote ? complete[0] : row), /missing disposition: remote-ref/);
  await held(complete, /size change not accounted for: temp/, {baseline:null});
});

test("Return application runs the retained next operation and accepts only the final parent DOD", async t => {
  const {current, host, request, events, hash, deliver} = applicationFixture();
  const dir = await mkdtemp(path.join(tmpdir(), "return-application-"));
  t.after(() => rm(dir, {recursive:true, force:true}));
  const output = path.join(dir, "observed-actor-flow");
  const run = host.runNext;
  const originalOutbox = current.outbox, originalTask = structuredClone(current.taskDisposition);
  host.runNext = async args => {
    assert.match(current.state, /- Remaining: complete flow and verify actor outcome/);
    assert.match(current.state, /- Accepted proof: actor baseline/);
    assert.doesNotMatch(current.state, /Access is restored/);
    assert.match(current.outbox, /Retain candidate at safe-ref/);
    await writeFile(output, "actor flow completed", {flag:"wx"});
    const observed = await run(args);
    deliver("return-8", "ACCEPT", "proof-8", {scope:"PARENT_DOD", artifact:finalCommit, previousActionId:args.binding.actionId});
    return observed;
  };
  const partial = await applyReturnApplication(request, host);
  assert.equal(partial.status, "CONTINUED", JSON.stringify(partial));
  assert.equal(partial.ownerNext,"AWAIT_ACTIVE_OWNER");
  assert.equal(readProductionContinuation(current.state).value.state, "WORKING");
  assert.deepEqual(events, ["state", "route", "operation"]);
  assert.equal(await readFile(output, "utf8"), "actor flow completed");
  assert.ok(current.outbox.startsWith(originalOutbox));
  assert.equal(current.graph, healthyGraph);
  assert.deepEqual(current.taskDisposition, originalTask);
  assert.match(current.state, /Human attention: PENDING \| ID: HUMAN-OTHER/);
  assert.match(current.state, /Project Guard: ACTIVE .*Independent: YES/);
  assert.match(current.state, /\| WORK-OTHER \| STARTED \| other-owner \|/);
  assert.match(current.state, /\| DET-1 \| revisit copy at review \| OPEN \|/);
  assert.doesNotMatch(current.state, /checkpoint-7|\| return-7 \|/);
  assert.equal((await applyReturnApplication(request, host)).status, "ALREADY_RECORDED");
  assert.deepEqual(events, ["state", "route", "operation"]);
  const task = current.taskDisposition;
  task.action = "accept"; task.acceptanceEvidence = "proof-8";
  task.assignment.obligations[0].state = "DONE";
  current.next = {kind:"ACCEPT", id:"NEXT-10", owner:"current", action:"Read the next accepted goal",
    evidence:"project intake route", resumeWhen:"A new goal is admitted through the existing intake"};
  const finalRequest = {...request, receiptId:"return-8", stateSha256:hash(current.state)};
  assert.equal((await applyReturnApplication(finalRequest, host)).status, "LIMITED", "parent closure needs independent acceptance");
  task.review = {required:true, triggers:["acceptance"], basis:"accepted plan", dispatch:"review-8",
    verdict:{id:"verdict-8", reviewer:task.owner, evidence:"independent review proof", decision:"ACCEPT",
      ...Object.fromEntries(["work","revision","candidate","plan","ledger"].map(key => [key, task[key]]))},
    application:{verdict:"verdict-8", owner:task.owner, evidence:"owner checked verdict"}};
  assert.equal((await applyReturnApplication(finalRequest, host)).status, "UNVERIFIED", "self-review cannot close parent");
  task.review.verdict.reviewer = "reviewer-other";
  current.result.scope = "CHECKPOINT";
  assert.equal((await applyReturnApplication(finalRequest, host)).status, "HELD");
  current.result.scope = "PARENT_DOD";
  assert.match((await applyReturnApplication(finalRequest, host)).reason, /final independent review/);
  task.candidate = finalCommit;
  const proof = boundReturnReview({current, hash}, "ACCEPT"), read = host.readCurrent;
  host.readCurrent = async () => {
    const c = await read();
    return {...c, currentAuthority:proof.boundAuthority(c.state)};
  };
  const final = await applyReturnApplication(finalRequest, host);
  assert.equal(final.status, "ACCEPTED", JSON.stringify(final));
  assert.equal(final.ownerNext,"PARENT_ACCEPTED");
  assert.match(current.state, /- Current DOD: actor completes the flow\n- Accepted proof: proof-8\n- Remaining: No remaining work/);
  assert.match(current.state, /\| WORK-1 .* \| CLOSED \| task-one/);
  assert.deepEqual(events, ["state", "route", "operation", "state", "route"]);
});

test("Return application keeps genuine owned waits and rejects the stale satisfied access wait", async () => {
  const {current, host, request, events, wait} = applicationFixture();
  wait("Access is restored");
  current.next.evidence = current.taskDisposition.assignment.obligations[0].evidence = "old-access";
  assert.equal((await applyReturnApplication(request, host)).status, "HELD");
  wait("Provider restores the permission");
  current.next.obligation = current.taskDisposition.assignment.obligations[0].id = "access-gate";
  assert.equal((await applyReturnApplication(request, host)).status, "HELD", "renaming a satisfied gate does not reopen it");
  wait("Access is restored");
  current.next.obligation = current.taskDisposition.assignment.obligations[0].id = "access-gate";
  current.next.evidence = current.taskDisposition.assignment.obligations[0].evidence = "old-access";
  current.result.previousWait.status = "PENDING";
  assert.equal((await applyReturnApplication(request, host)).status, "LIMITED", "unchanged genuine wait retains its action");
  assert.equal(readProductionContinuation(current.state).value.id, "NEXT-7");
  current.result.previousWait.status = "SATISFIED";
  wait();
  const result = await applyReturnApplication(request, host);
  assert.equal(result.status, "WAITING", JSON.stringify(result));
  assert.deepEqual(events, ["state", "route"]);
  assert.equal(readProductionContinuation(current.state).value.resumeWhen, current.next.resumeWhen);
  assert.equal(readProductionContinuation(current.state).value.owner, current.next.owner);
  assert.match(current.state, /- Remaining: complete flow and verify actor outcome/);
});

test("Return application consumes the child access Return and invokes the separate parent assignment", async () => {
  const {current, host, request, events, hash, deliver} = applicationFixture();
  current.outbox = "";
  deliver(request.receiptId, "ACCEPT", "child access verified", {
    work:"CHILD-ACCESS", owner:"access-worker", revision:"access-brief", parentWork:"UNRELATED",
    scope:"CHILD_OUTCOME", previousWait:{id:"access-gate", evidence:"old-access", status:"SATISFIED"},
  });
  current.state = current.state
    .replace("## Pending Return Inbox", "| CHILD-ACCESS | RETURNED | access-worker |\n## Pending Return Inbox")
    .replace("| return-7 | WORK-1 / task-one |", "| return-7 | CHILD-ACCESS / access-worker |");
  request.stateSha256 = hash(current.state);
  assert.equal((await applyReturnApplication(request, host)).status, "LIMITED");
  assert.equal(readProductionContinuation(current.state).value.id, "NEXT-7");
  current.result.parentWork = "WORK-1";
  current.taskDisposition.assignment.effects = ["merge"]; // Future parent authority is not a child merge.
  const read = host.readCurrent;
  host.readCurrent = async () => {
    const c = await read();
    return {...c, currentAuthority:{...returnAuthority(c.state, c.taskDisposition, hash),
      resources:unaffectedResources(request.receiptId, c.result, "access-brief assignment")}};
  };
  const applied = await applyReturnApplication(request, host);
  assert.equal(applied.status, "CONTINUED", JSON.stringify(applied));
  assert.equal(applied.observed.owner, "task-one");
  assert.equal(applied.observed.revision, "brief-7");
  assert.match(current.state, /\| CHILD-ACCESS \| CLOSED \| access-worker \|/);
  assert.match(current.state, /\| WORK-1 .* \| WORKING \| task-one \|/);
  assert.match(current.state, /- Accepted proof: actor baseline\n- Remaining: complete flow/);
  const {application} = validateDurableOutbox(current.outbox).routes[0];
  assert.equal(application.sourceWork, "CHILD-ACCESS");
  assert.equal(application.sourceRevision, "access-brief");
  assert.equal(application.work, "WORK-1");
  assert.deepEqual(events, ["state", "route", "operation"]);
});

test("Return application preserves unrelated pending inbox and memory, but holds dependent action", async () => {
  const {current, host, request, events, hash, deliver} = applicationFixture();
  const ownResult = current.result;
  deliver("return-other", "CHECKPOINT_READY", "unrelated checkpoint", {work:"WORK-OTHER", owner:"other-owner"});
  current.result = ownResult;
  current.state = current.state.replace("## Detours And Recall", "| return-other | WORK-OTHER / other-owner | RECEIVED |\n## Detours And Recall");
  const memory = "| EVENT-OTHER | unrelated | a to b | ENT-01 | none | review delta | source-other | PENDING |";
  current.graph = current.graph.replace("## Live Retrieval Probes", memory + "\n## Live Retrieval Probes");
  const graph = current.graph;
  request.stateSha256 = hash(current.state);
  assert.equal((await applyReturnApplication(request, host)).status, "HELD", "unresolved memory dependencies are not assumed unrelated");
  current.next.memoryEvents = ["EVENT-OTHER"];
  assert.equal((await applyReturnApplication(request, host)).status, "HELD");
  current.next.memoryEvents = [];
  current.graph = graph.replace("ENT-01 | none | review delta", "ENT-UNKNOWN | none | review delta");
  assert.equal((await applyReturnApplication(request, host)).status, "HELD", "invalid memory anchors are still blocking");
  current.graph = graph;
  current.outbox = current.outbox.replace("WORK-OTHER / other-owner / unrelated checkpoint", "AMBIGUOUS / other-owner / unrelated checkpoint");
  assert.equal((await applyReturnApplication(request, host)).status, "HELD", "unbound pending Return is not ignored");
  current.outbox = current.outbox.replace("AMBIGUOUS / other-owner / unrelated checkpoint", "WORK-OTHER / other-owner / unrelated checkpoint");
  const applied = await applyReturnApplication(request, host);
  assert.equal(applied.status, "CONTINUED", JSON.stringify(applied));
  assert.deepEqual(events, ["state", "route", "operation"]);
  assert.equal(current.graph, graph);
  assert.match(current.state, /\| return-other \| WORK-OTHER \/ other-owner \| RECEIVED \|/);
  assert.deepEqual(validateDurableOutbox(current.outbox).pendingReturnIds, ["return-other"]);
});

test("Return application distinguishes a manager terminal operation from an observed working lease", async () => {
  const {current, host, request, events, hash, deliver, wait} = applicationFixture();
  const task = current.taskDisposition;
  current.next.owner = task.owner = task.assignment.owner = task.assignment.obligations[0].owner = "current";
  task.routing.actor = "current";
  task.routing.operation = "coordinate";
  host.runNext = async ({binding}) => {
    events.push("operation");
    const id = "manager-return", evidence = "provider verification requested";
    deliver(id, "CHECKPOINT_READY", evidence, {owner:binding.owner, previousActionId:binding.actionId});
    const {value} = readProductionContinuation(current.state);
    current.state = current.state.replace("## Detours And Recall", `| ${id} | WORK-1 / current | RECEIVED |\n## Detours And Recall`)
      .replace(/^\{"schemaVersion":1,"id":[^\n]+/m, () =>
        JSON.stringify({...value, id:"NEXT-9", action:"Apply the manager Return", evidence:id}));
    return {...binding, kind:"TERMINAL_RETURN", returnReceiptId:id, evidence, turnId:"manager-turn-8",
      observedStateSha256:hash(current.state)};
  };
  const terminal = await applyReturnApplication(request, host);
  assert.equal(terminal.status, "APPLICATION_PENDING", JSON.stringify(terminal));
  assert.equal(terminal.ownerNext,"APPLY_RETURN");
  assert.equal(readProductionContinuation(current.state).value.evidence, terminal.returnReceiptId);
  wait();
  current.next.id = "NEXT-10";
  const applied = await applyReturnApplication({...request, receiptId:terminal.returnReceiptId,
    stateSha256:hash(current.state)}, host);
  assert.equal(applied.status, "WAITING", JSON.stringify(applied));
  assert.deepEqual(events, ["state", "route", "operation", "state", "route"]);
});

test("Return application fails closed around stale, conflicting and uncertain effects", async t => {
  for (const [name, status, count, mutate] of [
    ["stale State", "CONFLICT", 0, f => {f.request.stateSha256 = "1".repeat(64);}],
    ["wrong revision", "HELD", 0, f => {f.current.result.revision = "old";}],
    ["budget exhausted", "HELD", 0, f => {f.current.taskDisposition.budget.spent = 9;}],
    ["unknown attempt", "OUTCOME_UNKNOWN", 0, f => {f.current.taskDisposition.attempts[0].outcome = "unknown";}],
    ["legacy route", "LIMITED", 0, f => {f.current.outbox += "\n" + createReturnRoute({
      returnReceiptId:f.request.receiptId, consumer:"current", routedNextAction:"continue later", evidence:"unbound"});}],
    ["CAS conflict", "CONFLICT", 0, f => {f.host.compareAndSwapState = async () => "CONFLICT";}],
    ["lost State reply", "OUTCOME_UNKNOWN", 1, f => {
      const write = f.host.compareAndSwapState;
      f.host.compareAndSwapState = async args => {await write(args); throw Error("lost reply");};
    }],
    ["mismatched State readback", "OUTCOME_UNKNOWN", 1, f => {
      const write = f.host.compareAndSwapState;
      f.host.compareAndSwapState = async args => {await write(args); f.current.state += "\n"; return "APPLIED";};
    }],
    ["newer source-backed pause", "HELD", 1, f => {
      const write = f.host.compareAndSwapState;
      f.host.compareAndSwapState = async args => {
        await write(args);
        const task = f.current.taskDisposition;
        task.assignment.directions.push({...task.assignment.directions[0], id:"human-8", kind:"PAUSE",
          supersedes:"human-7", sequence:8, source:"decision-8"});
        task.assignment.readback.humanEvent = task.assignment.humanEvent = task.authority = "human-8";
        task.pause = "ACTIVE";
        return "APPLIED";
      };
    }],
    ["lost route reply", "OUTCOME_UNKNOWN", 2, f => {
      const append = f.host.appendReturnRoute;
      f.host.appendReturnRoute = async args => {await append(args); throw Error("lost route reply");};
    }],
    ["dispatch ACK is not observed execution", "OUTCOME_UNKNOWN", 3, f => {
      const run = f.host.runNext;
      f.host.runNext = async args => ({...await run(args), kind:"ACK"});
    }],
    ["first-action claim without current WORKING State", "OUTCOME_UNKNOWN", 3, f => {
      f.host.runNext = async ({binding}) => {
        f.events.push("operation");
        return {...binding, kind:"FIRST_ACTION", evidence:"worker started", turnId:"turn-8",
          observedStateSha256:f.hash(f.current.state)};
      };
    }],
  ]) await t.test(name, async () => {
    const fixture = applicationFixture();
    mutate(fixture);
    const {current, host, request, events} = fixture;
    const result = await applyReturnApplication(request, host);
    assert.equal(result.status, status, JSON.stringify(result));
    assert.equal(events.length, count);
    assert.equal(result.replayAuthorized, false);
    if (count) {
      const stateAfter = current.state, outboxAfter = current.outbox;
      await applyReturnApplication(request, host);
      assert.equal(events.length, count, "duplicate cannot invoke another write or operation");
      assert.equal(current.state, stateAfter);
      assert.equal(current.outbox, outboxAfter);
    }
  });
});

test("manual Return application exports compact candidate and checks exact readback without claiming native execution", async t => {
  const {current, request, hash} = applicationFixture();
  const dir = await mkdtemp(path.join(tmpdir(), "return-application-cli-"));
  t.after(() => rm(dir, {recursive:true, force:true}));
  const [state, graph, outbox, input, candidate, authority] = ["state.md","graph.md","outbox.md","input.json","candidate.md","authority.json"]
    .map(name => path.join(dir, name));
  const packet = {...request, result:current.result, next:current.next, taskDisposition:current.taskDisposition};
  await Promise.all([[state,current.state],[graph,current.graph],[outbox,current.outbox],[input,JSON.stringify(packet)]]
    .map(([file, data]) => writeFile(file, data)));
  const readAuthority = exportBody => writeFile(authority, JSON.stringify({
    stateSha256:hash(exportBody), work:packet.taskDisposition.work, revision:packet.taskDisposition.revision,
    owner:packet.taskDisposition.owner, contextEpoch:packet.taskDisposition.assignment.contextEpoch,
    direction:packet.taskDisposition.assignment.directions.at(-1), evidence:"fresh source read",
  }));
  const args = ["action-receipt", "--input", input, "--state", state, "--graph", graph, "--outbox", outbox];
  assert.equal(JSON.parse(runCli([...args, "--candidate", candidate]).stdout).status, "LIMITED");
  await readAuthority(current.state);
  args.push("--receipt", authority);
  const preview = runCli([...args, "--candidate", candidate]);
  const prepared = JSON.parse(preview.stdout);
  assert.equal(preview.status, 2);
  assert.equal(prepared.status, "LIMITED");
  assert.equal(prepared.phase, "CANDIDATE");
  assert.equal(prepared.candidate, undefined);
  assert.equal(hash(await readFile(candidate, "utf8")), prepared.candidateSha256);
  const verify = [...args, "--expect-state-sha", prepared.candidateSha256];
  assert.equal(JSON.parse(runCli(verify).stdout).status, "HELD", "the old WAIT is not candidate readback");
  const candidateBody = await readFile(candidate, "utf8");
  await writeFile(state, candidateBody);
  assert.equal(JSON.parse(runCli(verify).stdout).status, "HELD", "old authority export is not current readback");
  await readAuthority(candidateBody);
  const readback = JSON.parse(runCli(verify).stdout);
  assert.equal(readback.phase, "STATE_READBACK");
  assert.equal(readback.firstAction, "UNVERIFIED");
  const matchingOutbox = current.outbox + "\n" + readback.returnRoute;
  await writeFile(outbox, matchingOutbox);
  const workingState = publishWorkingState(candidateBody, readback.binding.owner, "exact first effect");
  await writeFile(input, JSON.stringify({...packet, observed:{...readback.binding, kind:"FIRST_ACTION",
    evidence:"exact first effect", turnId:"manual-worker-turn", observedStateSha256:hash(workingState)}}));
  assert.equal(JSON.parse(runCli(verify).stdout).status, "HELD", "READY State is not a first action");
  await writeFile(state, workingState);
  await readAuthority(workingState);
  const observed = JSON.parse(runCli(verify).stdout);
  assert.equal(observed.status, "LIMITED");
  assert.equal(observed.firstAction, "DECLARED_MATCH");
  assert.equal(observed.routeReadback, true);
  assert.equal(observed.returnRoute, undefined);
});

test("manual bound review uses separate authority and rejects downgraded or changed candidate readback", async t => {
  const f = applicationFixture(), {current, request, hash} = f;
  const proof = boundReturnReview(f);
  const dir = await mkdtemp(path.join(tmpdir(), "bound-return-application-"));
  t.after(() => rm(dir, {recursive:true, force:true}));
  const [state, graph, outbox, input, candidate, authority] = ["state","graph","outbox","input","candidate","authority"]
    .map(name => path.join(dir,name));
  const packet = {...request, result:current.result, next:current.next, taskDisposition:current.taskDisposition};
  const base = ["action-receipt","--input",input,"--state",state,"--graph",graph,"--outbox",outbox,"--receipt",authority];
  const invoke = (...args) => JSON.parse(runCli([...base,...args]).stdout);
  const writeAuthority = (body, review) =>
    writeFile(authority,JSON.stringify({...proof.authority(body), ...(review ? {review} : {})}));
  await Promise.all([[state,current.state],[graph,current.graph],[outbox,current.outbox],
    [input,JSON.stringify({...packet,currentAuthority:{...proof.authority(current.state),review:proof.review}})]]
    .map(([file,data]) => writeFile(file,data)));
  await writeAuthority(current.state);
  assert.equal(invoke("--candidate",candidate).status,"HELD","request authority is not a trusted export");
  await writeAuthority(current.state,proof.review);
  const prepared = invoke("--candidate",candidate);
  assert.equal(prepared.phase,"CANDIDATE",JSON.stringify(prepared));
  const published = await readFile(candidate,"utf8");
  assert.equal(hash(published),prepared.candidateSha256);
  const verify = () => invoke("--expect-state-sha",prepared.candidateSha256);
  await writeFile(state,published);
  assert.equal(verify().status,"HELD","authority must match current State");
  await writeAuthority(published,proof.review);
  const verified = verify();
  assert.equal(verified.phase,"STATE_READBACK",JSON.stringify(verified));
  await writeFile(outbox,current.outbox.replace("Retain the exact candidate","Retain another candidate"));
  assert.equal(verify().status,"HELD","review receipt bytes changed");
  await writeFile(outbox,current.outbox);
  await writeFile(input,JSON.stringify({...packet,taskDisposition:{...packet.taskDisposition,
    review:{...packet.taskDisposition.review,dispatch:"legacy-review"}}}));
  assert.equal(verify().status,"HELD","bound authority cannot use legacy dispatch");
  await writeAuthority(published);
  assert.equal(verify().status,"HELD","dropping both cannot match the published decision digest");
});

test("truthful health publication preserves operational gates", async t => {
  const target = await mkdtemp(path.join(tmpdir(), "vydykhai-health-publication-"));
  t.after(() => rm(target, { recursive: true, force: true }));
  const statePath = path.join(target, "state.md"), graphPath = path.join(target, "graph.md"), outboxPath = path.join(target, "outbox.md");
  await writeFile(graphPath, healthyGraph);
  await writeFile(outboxPath, "");
  const args = ["--state", statePath, "--graph", graphPath, "--json"];
  for (const [field, from, states] of [["Governor", "HEALTHY", ["REPAIR", "ROTATE"]],
    ["Orchestrator health", "HEALTHY", ["REVIEW", "REPAIR", "ROTATE"]], ["Project Guard", "ACTIVE", ["MISSING"]]]) {
    for (const status of states) await t.test(`${field} ${status}`, async () => {
      await writeFile(statePath, healthyState.replace(`${field}: ${from}`, `${field}: ${status}`));
      const result = runCli(["control-check", ...args]), check = JSON.parse(result.stdout);
      assert.equal(result.status, 1); assert.equal(check.ok, false); assert.equal(check.publicationReady, true);
      assert.equal(check.operationalIssues.length, 1);
      assert.equal(JSON.parse(runCli(["guard-check", ...args]).stdout).action, "AUDIT_REQUIRED");
      const checkpoint = JSON.parse(runCli(["guard-check", ...args, "--mode", "checkpoints", "--outbox", outboxPath]).stdout);
      assert.equal(checkpoint.action, "LIMITED", "publication must not relax checkpoint withholding");
    });
  }
  const repair = healthyState.replace("Orchestrator health: HEALTHY", "Orchestrator health: REPAIR")
    .replace("Project Guard: ACTIVE", "Project Guard: LIMITED");
  for (const [field, value] of [["Governor", "HEALTHY"], ["Project Guard", "ACTIVE"], ["Orchestrator health", "HEALTHY"]]) {
    for (const suffix of ["-invalid", " invalid"]) await t.test(`reject full enum ${field}${suffix}`, async () => {
      await writeFile(statePath, healthyState.replace(`${field}: ${value}`, `${field}: ${value}${suffix}`));
      const result = JSON.parse(runCli(["control-check", ...args]).stdout);
      assert.equal(result.ok, false); assert.equal(result.publicationReady, false);
    });
  }
  for (const [field, value] of [["Governor", "REPAIR"], ["Project Guard", "LIMITED"], ["Orchestrator health", "REPAIR"]]) {
    await writeFile(statePath, repair.replace(new RegExp(`${field}: [A-Z]+`), `${field}: ${value}-invalid`));
    assert.equal(JSON.parse(runCli(["control-check", ...args]).stdout).publicationReady, false);
  }
  await writeFile(statePath, repair);
  assert.equal(JSON.parse(runCli(["control-check", ...args]).stdout).publicationReady, true);
  for (const [name, state, extra] of [
    ["unknown status", repair.replace("Governor: HEALTHY", "Governor: UNKNOWN"), []],
    ["missing receipt", repair.replace("Receipt: gov-7", "Receipt: <missing>"), []],
    ["expected hash", repair, ["--expect-state-sha", "0".repeat(64)]],
    ["independence", repair.replace("Independent: YES", "Independent: NO"), []],
    ["unresolved DOD", repair.replace("DOD Control Line: accepted visible baseline -> close actor flow -> smoke -> continue", "DOD Control Line: <unresolved>"), []],
  ]) await t.test(`still blocks ${name}`, async () => {
    await writeFile(statePath, state);
    assert.equal(JSON.parse(runCli(["control-check", ...args, ...extra]).stdout).publicationReady, false);
  });
  await writeFile(statePath, repair);
  await writeFile(graphPath, healthyGraph.replace("Declared nodes: 1", "Declared nodes: 2"));
  assert.equal(JSON.parse(runCli(["control-check", ...args]).stdout).publicationReady, false);
  await writeFile(graphPath, healthyGraph);
  await writeFile(outboxPath, "# Return Sync\nStatus: ACCEPT\nReturn receipt id: broken\n");
  assert.equal(JSON.parse(runCli(["control-check", ...args, "--outbox", outboxPath]).stdout).publicationReady, false);
});

test("control-check closes DOD, lease, return, detour, and memory transitions", async () => {
  const target = await mkdtemp(path.join(tmpdir(), "vydykhai-control-"));
  const statePath = path.join(target, "state.md");
  const graphPath = path.join(target, "graph.md");
  const outboxPath = path.join(target, "outbox.md");
  const activityPath = path.join(target, "activity.json");
  const run = (args) => runCli(args[0] === "guard-check" ? [...args, "--activity", activityPath] : args);
  try {
    await writeFile(statePath, healthyState);
    await writeFile(graphPath, healthyGraph);
    await writeFile(activityPath, JSON.stringify({ schemaVersion: 1,
      continuationKey: readProductionContinuation(healthyState).key, observedAt: new Date().toISOString(),
      orchestrator: { context: "current", status: "IDLE", evidence: "native-control-state" },
      owner: { context: "task-one", status: "ACTIVE", evidence: "native-task-state" },
    }));
    const healthy = run(["control-check", "--state", statePath, "--graph", graphPath, "--json"]);
    assert.equal(healthy.status, 0, healthy.stderr);
    const healthyResult = JSON.parse(healthy.stdout);
    assert.equal(healthyResult.ok, true);
    assert.equal(healthyResult.publicationReady, true);
    assert.deepEqual(healthyResult.operationalIssues, []);
    assert.match(healthyResult.stateSha256, /^[a-f0-9]{64}$/);
    assert.match(healthyResult.graphSha256, /^[a-f0-9]{64}$/);
    assert.equal(healthyResult.memoryGraphVersion, 3);
    assert.equal(healthyResult.memoryGraphTargetVersion, 4);
    assert.equal(healthyResult.memoryMigrationRequired, true);
    assert.equal(healthyResult.memoryValidationScope, "structure-and-references-only");
    assert.equal(healthyResult.capabilityAdoption.coverage, "LEGACY_UNVERIFIED");
    const adoption = { schemaVersion: 1, status: "PENDING", scope: "shared-context",
      evidence: "inventory-return", work: "MAINT-2", phase: "INVENTORY" };
    const withAdoption = healthyState.replace("## Control Snapshot", `## Control Snapshot\nFramework: 1.32.3\nCapability adoption: ${JSON.stringify(adoption)}`);
    const addOwner = state => withAdoption.replace("## Pending Return Inbox",
      `| MAINT-2 [SYSTEM] - preparation | ${state} | maint-worker | repo | base | setup | human-decision-1 | outbox |\n## Pending Return Inbox`);
    for (const state of ["CLOSED", "RETURNED", "PREPARED", "WORKING", "WAITING"]) {
      await writeFile(statePath, addOwner(state));
      const checked = JSON.parse(run(["control-check", "--state", statePath, "--graph", graphPath, "--json"]).stdout);
      const routable = ["CLOSED", "RETURNED", "PREPARED"].includes(state);
      assert.equal(checked.publicationReady, !routable, state);
      assert.equal(checked.capabilityAdoption.issues.length > 0, routable, state);
      if (state === "CLOSED") {
        const guard = JSON.parse(run(["guard-check", "--state", statePath, "--graph", graphPath, "--json"]).stdout);
        assert.equal(guard.action, "WAKE", "active independent product work cannot mask closed maintenance");
      }
    }
    await writeFile(statePath, healthyState.replace("## Control Snapshot", "## Control Snapshot\nFramework: 1.32.3"));
    assert.equal(JSON.parse(run(["control-check", "--state", statePath, "--graph", graphPath, "--json"]).stdout).publicationReady, false);
    const artifactIds = ["code-map", "module-map", "module-contracts", "graph-routes", "verification"];
    const artifactBindings = Object.fromEntries(artifactIds.map(id => [id, `scope:${id}:r1`]));
    const graphOnly = { bindings: artifactBindings, checks: [{ id: "graph-routes", status: "VERIFIED",
      source: "reviewed-route-document", binding: artifactBindings["graph-routes"], checkedBinding: artifactBindings["graph-routes"] }] };
    const latestAdoption = { ...adoption, phase: "REPAIR", readiness: graphOnly };
    const currentAdoptionState = addOwner("WORKING").replace("Framework: 1.32.3", "Framework: 1.32.4")
      .replace(JSON.stringify(adoption), JSON.stringify(latestAdoption));
    await writeFile(statePath, currentAdoptionState);
    const partialReadiness = JSON.parse(run(["control-check", "--state", statePath, "--graph", graphPath, "--json"]).stdout);
    assert.equal(partialReadiness.publicationReady, true, "honest pending adoption preserves independent work");
    assert.deepEqual(partialReadiness.capabilityAdoption.readiness.gaps, artifactIds.filter(id => id !== "graph-routes"));
    assert.equal(partialReadiness.capabilityAdoption.readiness.dependentDispatch, "WAIT_FOR_APPLICABLE_PROOF");
    const falseAcceptance = { schemaVersion: 1, status: "ACCEPTED", scope: adoption.scope, evidence: "route-only", readiness: graphOnly };
    await writeFile(statePath, currentAdoptionState.replace(JSON.stringify(latestAdoption), JSON.stringify(falseAcceptance)));
    assert.equal(JSON.parse(run(["control-check", "--state", statePath, "--graph", graphPath, "--json"]).stdout).publicationReady, false);
    const refs = [{ id: "rules", revision: "rules-r1" }, { id: "graph-routes", revision: artifactBindings["graph-routes"] }];
    const synced = { trigger: "update", scope: adoption.scope, bindings: artifactBindings,
      checks: artifactIds.map(id => ({ id, status: "VERIFIED", source: `fixture:${id}`,
        binding: artifactBindings[id], checkedBinding: artifactBindings[id] })),
      architecture: { project: "example", scope: "example", source: "fixture:module-map",
        reviewedBy: "maint-worker", review: "fixture:coverage-review", inventory: { source: "fixture:outline", areas: ["flow"] },
        coverage: [{ area: "flow", access: "AVAILABLE", modularity: "ENCAPSULATED", documentation: "CURRENT", evidence: "fixture:flow" }] },
      teamSync: { scope: adoption.scope, registrySource: "fixture:registry",
        artifacts: refs.map(ref => ({ ...ref, source: "fixture:" + ref.id })),
        participants: [{ id: "maint-worker", sourceRange: "fixture:event-7", artifacts: refs.map(r => r.id) }],
        receipts: [{ participant: "maint-worker",
          contribution: { disposition: "NO_CHANGE", sourceRange: "fixture:event-7", artifacts: refs, evidence: "fixture:source-review" },
          readback: { artifacts: refs, evidence: "fixture:own-readback", retrieval: "fixture:rule-query", application: "fixture:next-task-rule" } }] } };
    synced.checks.find(c => c.id === "graph-routes").scenarioProof = {
      scope: synced.scope, binding: artifactBindings["graph-routes"], outcomeInventory: "fixture:outcomes",
      technicalHandoffs: "fixture:handoffs", forwardRecall: "fixture:forward", reverseImpact: "fixture:reverse" };
    synced.accepted = { status: "ACCEPTED", acceptedBy: "maint-worker", relevantKey: assessCapabilityReadiness(synced, { requireScenarioProof: true }).relevantKey,
      routeProof: Object.fromEntries(["moduleFound", "contextDelivered", "retainedAndNewAcceptance", "documentationUpdated",
        "semanticIntegration", "nextRetrieval"].map(k => [k, `fixture:${k}`])) };
    const syncRecord = { schemaVersion: 1, scope: adoption.scope, status: "ACCEPTED", evidence: "fixture:current-proof", readiness: synced };
    const syncState = leaseState => addOwner(leaseState).replace("Framework: 1.32.3", `Framework: ${sourceManifest.version}`)
      .replace(JSON.stringify(adoption), JSON.stringify(syncRecord));
    await writeFile(statePath, syncState("CLOSED"));
    assert.equal(JSON.parse(run(["control-check", "--state", statePath, "--graph", graphPath, "--json"]).stdout).publicationReady, true);
    delete synced.teamSync.receipts[0].readback;
    await writeFile(statePath, syncState("CLOSED"));
    const unsynced = JSON.parse(run(["control-check", "--state", statePath, "--graph", graphPath, "--json"]).stdout);
    assert.equal(unsynced.publicationReady, false, "missing recipient proof cannot support accepted capability");
    assert.equal(unsynced.capabilityAdoption.readiness.teamSync.status, "PENDING");
    Object.assign(syncRecord, { status: "PENDING", work: "MAINT-2", phase: "PROOF" });
    await writeFile(statePath, syncState("WAITING"));
    assert.equal(JSON.parse(run(["control-check", "--state", statePath, "--graph", graphPath, "--json"]).stdout).publicationReady, true);
    assert.equal(JSON.parse(run(["guard-check", "--state", statePath, "--graph", graphPath, "--json"]).stdout).action, "NOOP",
      "owned sync wait must not restart work or disturb the independent active task");
    await writeFile(statePath, healthyState);
    const checkpoint = { id: "CP-CLI-1", owner: "task-one", dueAt: new Date(Date.now() - 60000).toISOString(),
      expected: "verified task result", receiptId: "RETURN-CLI-1", authority: "accepted-task-contract" };
    const checkpointState = healthyState.replace("Project Guard: ACTIVE", "Project Guard: LIMITED").replace(
      "| WORK-1 [DOD] — close actor flow | WORKING | task-one |",
      `| WORK-1 [DOD] — close actor flow | WORKING | task-one | repo | base | outcome | ${JSON.stringify(checkpoint)} | outbox |`);
    await writeFile(statePath, checkpointState); await writeFile(outboxPath, "");
    const checkpointArgs = ["guard-check", "--mode", "checkpoints", "--state", statePath, "--graph", graphPath, "--outbox", outboxPath, "--json"];
    const due = runCli(checkpointArgs);
    assert.equal(due.status, 0, due.stderr);
    const checkpointResult = JSON.parse(due.stdout);
    assert.equal(checkpointResult.action, "REVIEW_DUE");
    assert.equal(checkpointResult.ok, false, "overall LIMITED stays truthful");
    assert.equal(checkpointResult.checkpointReview.runtimeObservation, "NOT_EVALUATED");
    const noticeId = checkpointResult.checkpointReview.reviews[0].incidentId;
    const queued = runCli([...checkpointArgs, "--woken-incident", noticeId, "--notice-at", new Date().toISOString()]);
    assert.equal(JSON.parse(queued.stdout).action, "NOOP");
    const unknown = runCli([...checkpointArgs, "--uncertain-incident", noticeId]);
    assert.equal(JSON.parse(unknown.stdout).action, "NEEDS_ATTENTION");
    const recorded = runCli([...checkpointArgs, "--uncertain-incident", noticeId, "--accepted-incident", noticeId]);
    assert.equal(JSON.parse(recorded.stdout).action, "NOOP");
    assert.equal(runCli([...checkpointArgs, "--activity", activityPath]).status, 1, "cannot mix recovery and checkpoint modes");
    assert.equal(JSON.parse(runCli([...checkpointArgs, "--expect-state-sha", "wrong"]).stdout).action, "LIMITED");
    assert.equal(JSON.parse(runCli(["guard-check", "--state", statePath, "--graph", graphPath, "--json"]).stdout).action,
      "AUDIT_REQUIRED", "legacy activity guard remains unchanged");
    await writeFile(outboxPath, createReturnSync({ status: "ACCEPT", returnReceiptId: checkpoint.receiptId,
      taskContextArtifact: "task-one / result", memoryCandidates: "NO_MEMORY_DELTA", artifactDisposition: "retained",
      recommendedNextAction: "review task result" }));
    const received = JSON.parse(runCli(checkpointArgs).stdout);
    assert.equal(received.action, "NOOP", "existing result cancels checkpoint notification");
    assert.equal(received.checkpointReview.reviews[0].status, "RECEIPT_PRESENT");
    assert.deepEqual(received.outbox.pendingReturnIds, [checkpoint.receiptId], "existing courier still sees the pending result");
    await writeFile(outboxPath, (await readFile(outboxPath, "utf8")) + "\n" + createReturnRoute({
      returnReceiptId: checkpoint.receiptId, consumer: "root-one", routedNextAction: "continue preparation", evidence: "reviewed-inventory" }));
    const consumed = JSON.parse(runCli(checkpointArgs).stdout);
    assert.equal(consumed.action, "REVIEW_DUE", "consumed receipt cannot hide an unchanged active checkpoint");
    assert.equal(consumed.checkpointReview.reviews[0].reason, "routed-receipt-still-has-active-checkpoint");
    assert.equal(consumed.checkpointReview.reviews[0].incidentId, noticeId);
    assert.deepEqual(consumed.outbox.pendingReturnIds, [], "do not redeliver the consumed Return");
    assert.equal(JSON.parse(runCli([...checkpointArgs, "--woken-incident", noticeId, "--notice-at", new Date().toISOString()]).stdout).action, "NOOP");
    const resumedCheckpoint = { ...checkpoint, id: "CP-CLI-2", receiptId: "RETURN-CLI-2",
      dueAt: new Date(Date.now() + 60000).toISOString(), authority: "reviewed-repair-resume-receipt" };
    await writeFile(statePath, checkpointState.replace(JSON.stringify(checkpoint), JSON.stringify(resumedCheckpoint)));
    assert.equal(JSON.parse(runCli(checkpointArgs).stdout).action, "NOOP", "actual continuation clears the old checkpoint without a duplicate task");
    await writeFile(outboxPath, "");
    await writeFile(statePath, healthyState);
    const routineState = healthyState.replace("Snapshot as of: event-7", "Snapshot as of: event-8")
      .replace("Last checked: event-7/now/adapter", "Last checked: event-8/now/adapter");
    await writeFile(statePath, routineState);
    const routineCheck = run(["control-check", "--state", statePath, "--graph", graphPath, "--json"]);
    assert.equal(routineCheck.status, 0, routineCheck.stderr);
    assert.equal(JSON.parse(routineCheck.stdout).ok, true);
    const staleLegacyView = routineState.replace(
      "| WORK-1 [DOD] — close actor flow | In Progress |",
      "| WORK-1 [DOD] — close actor flow | stale display value |",
    );
    await writeFile(statePath, staleLegacyView);
    const viewCheck = run(["control-check", "--state", statePath, "--graph", graphPath, "--json"]);
    assert.equal(viewCheck.status, 0, viewCheck.stderr);
    assert.equal(JSON.parse(viewCheck.stdout).ok, true);
    const compactState = routineState.replace(
      /## Active Work\n[\s\S]*?(?=## Decisions And Blockers)/,
      "",
    ).replace(/## Decisions And Blockers\n[\s\S]*?(?=## Next-Best-Action)/, "");
    await writeFile(statePath, compactState);
    const compactCheck = run(["control-check", "--state", statePath, "--graph", graphPath, "--json"]);
    assert.equal(compactCheck.status, 0, compactCheck.stderr);
    assert.equal(JSON.parse(compactCheck.stdout).ok, true);
    await writeFile(statePath, healthyState);
    const exactReadback = run([
      "control-check",
      "--state",
      statePath,
      "--graph",
      graphPath,
      "--expect-state-sha",
      healthyResult.stateSha256,
      "--expect-graph-sha",
      healthyResult.graphSha256,
      "--json",
    ]);
    assert.equal(exactReadback.status, 0, exactReadback.stderr);
    const wrongReadback = run([
      "control-check",
      "--state",
      statePath,
      "--graph",
      graphPath,
      "--expect-state-sha",
      "0".repeat(64),
    ]);
    assert.equal(wrongReadback.status, 1);
    assert.match(wrongReadback.stdout, /readback sha256 .* does not match expected/);

    const healthyGuard = run(["guard-check", "--state", statePath, "--graph", graphPath, "--json"]);
    assert.equal(healthyGuard.status, 0, healthyGuard.stderr);
    assert.equal(JSON.parse(healthyGuard.stdout).action, "NOOP");
    assert.equal(JSON.parse(healthyGuard.stdout).leaseActivity.coverage, "NOT_REQUESTED");
    const baseActivity = JSON.parse(await readFile(activityPath, "utf8"));
    for (const [status, action, nextAction] of [["RESULT", "WAKE", "RECONCILE_RESULT"],
      ["BLOCKED", "WAKE", "RESOLVE_BLOCKER"], ["UNAVAILABLE", "AUDIT_REQUIRED", "RECOVER_OBSERVATION"]]) {
      const owner = { ...baseActivity.owner, status: "IDLE", turnId: "current-turn",
        terminal: { turnId: "current-turn", status, evidence: "authorized-current-turn-observation",
          resumeWhen: "Named access boundary is resolved" } };
      await writeFile(activityPath, JSON.stringify({ ...baseActivity, owner }));
      const terminalResult = JSON.parse(run(["guard-check", "--state", statePath, "--graph", graphPath, "--json"]).stdout);
      assert.equal(terminalResult.action, action);
      assert.equal(terminalResult.continuation.nextAction, nextAction);
      assert.equal(terminalResult.continuation.value.owner, "task-one");
    }
    await writeFile(activityPath, JSON.stringify(baseActivity));
    const wholeActivity = { ...baseActivity, leaseKey: readLeaseActivityScope(healthyState).key,
      owner: { ...baseActivity.owner, status: "IDLE" },
      leases: [{ work: "WORK-1", context: "task-one", status: "IDLE", evidence: "native-idle-owner" }] };
    await writeFile(activityPath, JSON.stringify(wholeActivity));
    const wholeGuard = JSON.parse(run(["guard-check", "--state", statePath, "--graph", graphPath, "--json"]).stdout);
    assert.equal(wholeGuard.leaseActivity.coverage, "COVERED");
    assert.equal(wholeGuard.action, "WAKE");
    wholeActivity.leases[0].status = "ACTIVE";
    wholeActivity.owner.status = "ACTIVE";
    await writeFile(activityPath, JSON.stringify(wholeActivity));
    assert.equal(JSON.parse(run(["guard-check", "--state", statePath, "--graph", graphPath, "--json"]).stdout).action, "NOOP");
    await writeFile(activityPath, JSON.stringify(baseActivity));
    const noActivity = JSON.parse(runCli(["guard-check", "--state", statePath, "--graph", graphPath, "--json"]).stdout);
    assert.equal(noActivity.action, "AUDIT_REQUIRED");
    assert.equal(noActivity.continuation.coverage, "LIMITED");

    const readyRecord = { ...readProductionContinuation(healthyState).value, state: "READY", owner: "current",
      action: "Dispatch the accepted actor flow", evidence: "accepted-brief-7" };
    const preparedState = healthyState.replace("| WORKING | task-one |", "| PREPARED | task-one |")
      .replace(/```json\n[\s\S]*?\n```/, `\`\`\`json\n${JSON.stringify(readyRecord)}\n\`\`\``);
    await writeFile(statePath, preparedState);
    const preparedCheck = run(["control-check", "--state", statePath, "--graph", graphPath, "--json"]);
    assert.equal(preparedCheck.status, 0, preparedCheck.stdout);
    const preparedActivityPath = path.join(target, "prepared-activity.json");
    await writeFile(preparedActivityPath, JSON.stringify({ schemaVersion: 1,
      continuationKey: readProductionContinuation(preparedState).key, observedAt: new Date().toISOString(),
      orchestrator: { context: "current", status: "IDLE", evidence: "native-idle-7" },
    }));
    const preparedGuard = JSON.parse(runCli(["guard-check", "--state", statePath, "--graph", graphPath,
      "--activity", preparedActivityPath, "--json"]).stdout);
    assert.equal(preparedGuard.action, "WAKE");
    assert.equal(preparedGuard.continuation.coverage, "COVERED");
    await writeFile(statePath, healthyState);

    const returnSync = `<!-- vydykhai:return-sync v1 -->
# Return Sync
Status: ACCEPT
Return receipt id: RET-E2E-1
Return lifecycle: WRITTEN -> SENT
Task / context / PR / commit / artifact: WORK-1 / task-one / none / abc123 / result
Memory candidates: NO_MEMORY_DELTA
Artifact disposition: context -> FINISH / clean
Recommended orchestrator next action: close the lease
<!-- vydykhai:return-sync:end -->
`;
    const returnRoute = `<!-- vydykhai:return-route v1 -->
# Return Route
Return receipt id: RET-E2E-1
Return lifecycle: RECEIVED -> CONSUMED -> ROUTED
Consumer: active-orchestrator
Routed next action: lease closed
Evidence: state event-7
<!-- vydykhai:return-route:end -->
`;
    await writeFile(outboxPath, returnSync);
    const outboxWake = JSON.parse(
      run(["guard-check", "--state", statePath, "--graph", graphPath, "--outbox", outboxPath, "--json"]).stdout,
    );
    assert.equal(outboxWake.action, "WAKE");
    assert.match(outboxWake.outbox.issues.join("\n"), /return RET-E2E-1 requires routing/);

    await writeFile(outboxPath, `${returnSync}\n${returnRoute}`);
    const scheduledNoop = run([
      "guard-check",
      "--state",
      statePath,
      "--graph",
      graphPath,
      "--outbox",
      outboxPath,
      "--json",
    ]);
    assert.equal(scheduledNoop.status, 0, scheduledNoop.stderr);
    const scheduledNoopResult = JSON.parse(scheduledNoop.stdout);
    assert.equal(scheduledNoopResult.action, "NOOP");
    assert.deepEqual(
      [scheduledNoopResult.outbox.returnCount, scheduledNoopResult.outbox.routeCount, scheduledNoopResult.outbox.routedCount],
      [1, 1, 1],
    );
    assert.deepEqual(scheduledNoopResult.outbox.issues, []);

    await writeFile(outboxPath, `${returnSync}\n${returnRoute.replace("Evidence: state event-7", "Evidence: <missing>")}`);
    const malformedRoute = JSON.parse(
      run(["guard-check", "--state", statePath, "--graph", graphPath, "--outbox", outboxPath, "--json"]).stdout,
    );
    assert.equal(malformedRoute.action, "AUDIT_REQUIRED");
    assert.match(malformedRoute.outbox.issues.join("\n"), /Return Route RET-E2E-1 lacks Evidence/);
    assert.equal(malformedRoute.outbox.routedCount, 0);
    assert.deepEqual(malformedRoute.outbox.pendingReturnIds, ["RET-E2E-1"]);

    await writeFile(outboxPath, `${returnSync}\n${returnRoute.replaceAll("RET-E2E-1", "RET-OTHER-1")}`);
    const mismatchedRoute = JSON.parse(
      run(["guard-check", "--state", statePath, "--graph", graphPath, "--outbox", outboxPath, "--json"]).stdout,
    );
    assert.equal(mismatchedRoute.action, "AUDIT_REQUIRED");
    assert.match(mismatchedRoute.outbox.issues.join("\n"), /return RET-E2E-1 requires routing/);
    assert.match(mismatchedRoute.outbox.issues.join("\n"), /Return Route RET-OTHER-1 has no matching Return Sync/);

    await writeFile(outboxPath, "# Return Sync\nStatus: ACCEPT\nReturn receipt id: RET-LEGACY-1\n");
    const unmarkedReturn = JSON.parse(
      run(["guard-check", "--state", statePath, "--graph", graphPath, "--outbox", outboxPath, "--json"]).stdout,
    );
    assert.equal(unmarkedReturn.action, "AUDIT_REQUIRED");
    assert.match(unmarkedReturn.outbox.issues.join("\n"), /unmarked Return Sync data requires canonical v1 framing/);

    const limitedState = healthyState.replace("Project Guard: ACTIVE", "Project Guard: LIMITED");
    await writeFile(statePath, limitedState);
    const limitedControl = run(["control-check", "--state", statePath, "--graph", graphPath, "--json"]);
    const limitedSnapshot = JSON.parse(limitedControl.stdout);
    assert.equal(limitedControl.status, 1);
    assert.equal(limitedSnapshot.ok, false);
    assert.equal(limitedSnapshot.publicationReady, true);
    assert.deepEqual(limitedSnapshot.operationalIssues, ["Project State: Project Guard requires LIMITED"]);
    assert.deepEqual(limitedSnapshot.graphIssues, []);
    const limitedWrongReadback = JSON.parse(run(["control-check", "--state", statePath, "--graph", graphPath,
      "--expect-state-sha", "0".repeat(64), "--json"]).stdout);
    assert.equal(limitedWrongReadback.publicationReady, false);
    const limitedFirst = JSON.parse(run(["guard-check", "--state", statePath, "--graph", graphPath, "--json"]).stdout);
    const acceptedLimitedFirst = JSON.parse(
      run([
        "guard-check",
        "--state",
        statePath,
        "--graph",
        graphPath,
        "--accepted-incident",
        limitedFirst.incidentId,
        "--json",
      ]).stdout,
    );
    assert.equal(acceptedLimitedFirst.action, "NOOP");
    assert.equal(acceptedLimitedFirst.requiredAction, "AUDIT_REQUIRED");
    assert.equal(acceptedLimitedFirst.deduplicated, true);
    const limitedLaterState = limitedState.replaceAll("event-7", "event-8");
    await writeFile(statePath, limitedLaterState);
    const limitedLater = JSON.parse(
      run([
        "guard-check",
        "--state",
        statePath,
        "--graph",
        graphPath,
        "--accepted-incident",
        limitedFirst.incidentId,
        "--json",
      ]).stdout,
    );
    assert.notEqual(limitedFirst.stateSha256, limitedLater.stateSha256);
    assert.equal(limitedFirst.incidentId, limitedLater.incidentId);
    assert.equal(limitedLater.incidentIdentity, "semantic-condition-set");
    assert.equal(limitedLater.action, "NOOP");
    assert.equal(limitedLater.deduplicated, true);

    const limitedWithExtraIssue = limitedLaterState.replace(
      "Event route: durable-outbox-and-context-watermark",
      "Event route: <missing>",
    );
    await writeFile(
      statePath,
      limitedWithExtraIssue.replace("Incident: none", `Incident: ${limitedLater.incidentId}`),
    );
    const changedIncident = JSON.parse(
      run([
        "guard-check",
        "--state",
        statePath,
        "--graph",
        graphPath,
        "--accepted-incident",
        limitedFirst.incidentId,
        "--json",
      ]).stdout,
    );
    assert.notEqual(changedIncident.incidentId, limitedLater.incidentId);
    assert.equal(changedIncident.recordedIncidentId, limitedLater.incidentId);
    assert.equal(changedIncident.incidentChanged, true);
    assert.equal(changedIncident.action, "AUDIT_REQUIRED");
    assert.equal(changedIncident.deduplicated, false);

    await writeFile(statePath, healthyState);

    const pendingAttention = healthyState.replace(
      "Human attention: NONE",
      "Human attention: PENDING | ID: HUMAN-7 | Request: Review the accepted demo | Source: task-7 | Raised: event-7 | Resume after: none",
    );
    await writeFile(statePath, pendingAttention);
    const pendingAttentionGuard = run(["guard-check", "--state", statePath, "--graph", graphPath, "--json"]);
    assert.equal(pendingAttentionGuard.status, 0, pendingAttentionGuard.stderr);
    assert.equal(JSON.parse(pendingAttentionGuard.stdout).action, "NOOP");

    const resurfaceAttention = pendingAttention.replace("Human attention: PENDING", "Human attention: RESURFACE_DUE");
    await writeFile(statePath, resurfaceAttention);
    const resurfaceGuard = run(["guard-check", "--state", statePath, "--graph", graphPath, "--json"]);
    assert.equal(resurfaceGuard.status, 0, resurfaceGuard.stderr);
    assert.equal(JSON.parse(resurfaceGuard.stdout).action, "WAKE");
    assert.match(resurfaceGuard.stdout, /human attention HUMAN-7 requires resurfacing/);

    const waitingReturn = healthyState.replace(
      "| --- | --- | --- |\n## Detours",
      "| --- | --- | --- |\n| RET-9 | task-one | WRITTEN |\n## Detours",
    );
    await writeFile(statePath, waitingReturn);
    const wakeGuard = run(["guard-check", "--state", statePath, "--graph", graphPath, "--json"]);
    assert.equal(wakeGuard.status, 0, wakeGuard.stderr);
    const wakeResult = JSON.parse(wakeGuard.stdout);
    assert.equal(wakeResult.action, "WAKE");
    assert.match(wakeResult.incidentId, /^guard-[a-f0-9]{16}$/);
    const wakeAgain = JSON.parse(run(["guard-check", "--state", statePath, "--graph", graphPath, "--json"]).stdout);
    assert.equal(wakeAgain.incidentId, wakeResult.incidentId);
    await writeFile(statePath, waitingReturn.replace("Incident: none", `Incident: ${wakeResult.incidentId}`));
    const repeatedWake = JSON.parse(run(["guard-check", "--state", statePath, "--graph", graphPath, "--json"]).stdout);
    assert.equal(repeatedWake.action, "WAKE");
    const escalatedWake = JSON.parse(run([
      "guard-check", "--state", statePath, "--graph", graphPath,
      "--woken-incident", wakeResult.incidentId, "--json",
    ]).stdout);
    assert.equal(escalatedWake.action, "AUDIT_REQUIRED");
    assert.equal(escalatedWake.incidentId, wakeResult.incidentId);
    assert.equal(escalatedWake.unresolvedWake, true);

    const brokenDod = healthyState.replace(
      "DOD Control Line: accepted visible baseline -> close actor flow -> smoke -> continue",
      "DOD Control Line: <unresolved>",
    );
    await writeFile(statePath, brokenDod);
    const auditGuard = run(["guard-check", "--state", statePath, "--graph", graphPath, "--json"]);
    assert.equal(auditGuard.status, 0, auditGuard.stderr);
    assert.equal(JSON.parse(auditGuard.stdout).action, "AUDIT_REQUIRED");
    const brokenIncident = JSON.parse(auditGuard.stdout).incidentId;
    const degradedGuard = run([
      "guard-check", "--state", statePath, "--graph", graphPath,
      "--repair-incident", brokenIncident, "--repair-attempts", "1", "--json",
    ]);
    assert.equal(degradedGuard.status, 0, degradedGuard.stderr);
    assert.equal(JSON.parse(degradedGuard.stdout).action, "CONTROL_DEGRADED");
    assert.equal(JSON.parse(degradedGuard.stdout).circuitBroken, true);

    const unownedWork = healthyState.replace("Work origin: PASS", "Work origin: UNOWNED_PROJECT_WORK");
    await writeFile(statePath, unownedWork);
    const unownedGuard = run(["guard-check", "--state", statePath, "--graph", graphPath, "--json"]);
    assert.equal(unownedGuard.status, 0, unownedGuard.stderr);
    assert.equal(JSON.parse(unownedGuard.stdout).action, "AUDIT_REQUIRED");

    await writeFile(statePath, healthyState);

    const mismatches = [
      [healthyState.replace("| WORK-1 [DOD] — close actor flow | WORKING |", "| WORK-1 [DOD] — close actor flow | PREPARED |"), healthyGraph, /unresolved transition PREPARED/],
      [healthyState.replace("Receipt: gov-7", "Receipt: <missing>"), healthyGraph, /Governor receipt is missing or unresolved/],
      [healthyState.replace("Project Guard: ACTIVE", "Project Guard: LIMITED"), healthyGraph, /Project Guard requires LIMITED/],
      [healthyState.replace("Independent: YES", "Independent: NO"), healthyGraph, /Project Guard is not independently triggered/],
      [healthyState.replace("Trigger: activation", "Trigger: <missing>"), healthyGraph, /Governor trigger is missing or unresolved/],
      [healthyState.replace("Audited incident: none", "Audited incident: <missing>"), healthyGraph, /Governor audit reference is missing or unresolved/],
      [healthyState.replace("Profile: ORCHESTRATOR / maximum / current", "Profile: ORCHESTRATOR / medium / current"), healthyGraph, /orchestrator profile is not explicitly ORCHESTRATOR \/ maximum/],
      [healthyState.replace("Last compaction/context-loss signal: 0 / none", "Last compaction/context-loss signal: 2 / now"), healthyGraph, /independent check required after 2 compaction\/context-loss signals/],
      [healthyState.replace("Work origin: PASS", "Work origin: UNOWNED_PROJECT_WORK"), healthyGraph, /work origin requires UNOWNED_PROJECT_WORK/],
      [healthyState.replace("Accepted evidence owner: durable source", "Accepted evidence owner: <missing>"), healthyGraph, /work origin accepted evidence owner is missing or unresolved/],
      [healthyState.replace("Same-class failures since repair: 0", "Same-class failures since repair: <missing>"), healthyGraph, /same-class failure count is missing or unresolved/],
      [healthyState.replace("Human attention: NONE", "Human attention: PENDING | ID: HUMAN-7 | Request: <missing> | Source: task-7 | Raised: event-7 | Resume after: none"), healthyGraph, /human attention request is missing or unresolved/],
      [healthyState.replace("DOD Control Line: accepted visible baseline -> close actor flow -> smoke -> continue", "DOD Control Line: <unresolved>"), healthyGraph, /DOD Control Line is unresolved/],
      [healthyState.replace("| --- | --- | --- |\n## Detours", "| --- | --- | --- |\n| RET-9 | task-one | SENT |\n## Detours"), healthyGraph, /pending return RET-9 requires reconciliation/],
      [healthyState.replace("| WORK-1 [DOD] — close actor flow | WORKING |", "| WORK-1 [DOD] — close actor flow | OUTCOME_UNKNOWN |"), healthyGraph, /unresolved transition OUTCOME_UNKNOWN/],
      [healthyState.replace("| DET-1 | revisit copy at review | OPEN |", "| DET-1 | revisit copy at review | RETURN_DUE |"), healthyGraph, /detour DET-1 is due for return/],
      [healthyState, healthyGraph.replace("| PRIOR_MISS | prior route drift | avoid parallel route | brief | PASS now | lesson |", "| PRIOR_MISS | prior route drift | avoid parallel route | brief | MISS now | lesson |"), /PRIOR_MISS retrieval probe has not passed/],
      [healthyState, healthyGraph.replace("| --- | --- | --- | --- | --- | --- | --- | --- |\n## Live Retrieval Probes", "| --- | --- | --- | --- | --- | --- | --- | --- |\n| EVT-9 | remember this | old / new / why | ENT-01 | ABSENT | ADD | chat | PENDING |\n## Live Retrieval Probes"), /memory event EVT-9 is still pending/],
      [`${healthyState}stale appended state\n`, healthyGraph, /content exists after end marker/],
    ];

    for (const [state, graph, expected] of mismatches) {
      await writeFile(statePath, state);
      await writeFile(graphPath, graph);
      const result = run(["control-check", "--state", statePath, "--graph", graphPath]);
      assert.equal(result.status, 1);
      assert.match(result.stdout, /Control check: MISMATCH/);
      assert.match(result.stdout, expected);
      const details = JSON.parse(run(["control-check", "--state", statePath, "--graph", graphPath, "--json"]).stdout);
      assert.equal(details.publicationReady, expected.source === "Project Guard requires LIMITED");
    }
  } finally {
    await rm(target, { recursive: true, force: true });
  }
});

test("update from a local canonical source preserves project files", async () => {
  const target = await mkdtemp(path.join(tmpdir(), "vydykhai-update-"));
  try {
    await mkdir(path.join(target, ".git"));
    await writeFile(path.join(target, "AGENTS.md"), "# Product\n");
    assert.equal(run(["install", target]).status, 0);

    const projectDoc = path.join(target, "docs/project-only.md");
    await writeFile(projectDoc, "keep\n");

    const update = run(["update", target, "--from", root]);
    assert.equal(update.status, 0, update.stderr);
    assert.equal(await readFile(projectDoc, "utf8"), "keep\n");
  } finally {
    await rm(target, { recursive: true, force: true });
  }
});

test("install refuses target symlinks in managed paths", async () => {
  const target = await mkdtemp(path.join(tmpdir(), "vydykhai-symlink-"));
  const outside = await mkdtemp(path.join(tmpdir(), "vydykhai-outside-"));
  try {
    await mkdir(path.join(target, ".git"));
    await symlink(outside, path.join(target, "docs"));
    const install = run(["install", target]);
    assert.equal(install.status, 1);
    assert.match(install.stderr, /Refusing to write through target symlink/);
  } finally {
    await rm(target, { recursive: true, force: true });
    await rm(outside, { recursive: true, force: true });
  }
});

test("post-publication drift names the lost binding without running or replaying the step", async () => {
  for (const field of ["graph","outbox","decision"]) {
    const {host, current, request, events} = applicationFixture();
    const write = host.compareAndSwapState;
    host.compareAndSwapState = async args => {
      await write(args);
      if (field === "decision") current.taskDisposition.pause = "ACTIVE";
      else current[field] += "\n";
      return "APPLIED";
    };
    const held = await applyReturnApplication(request, host);
    assert.equal(held.status, "HELD");
    assert.deepEqual(held.recovery, {stage:"State readback", owner:readProductionContinuation(current.state).orchestrator,
      receipt:request.receiptId, changed:[field], operation:"CHECK_PUBLISHED_EVIDENCE", replayAuthorized:false});
    assert.equal((await applyReturnApplication(request, host)).replayAuthorized, false);
    assert.deepEqual(events, ["state"]);
  }
});
