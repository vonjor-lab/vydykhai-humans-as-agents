import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, writeFile, rm, mkdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { spawnSync } from "node:child_process";
import { planAdoption, adoptionEvidenceScope } from "../scripts/adoption-plan.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
const manifest = JSON.parse(await readFile(path.join(root, "vydykhai.json"), "utf8"));
const changelog = await readFile(path.join(root, "docs/COLLABORATION_FRAMEWORK_CHANGELOG.md"), "utf8");
const input = { manifest, managedFiles: { "core.md": "reviewed-bundle" }, agentsBlockHash: "core", sourceRevision: "source-1", changelog };
async function fixture(t) {
  const target = await mkdtemp(path.join(tmpdir(), "vydykhai-adoption-"));
  t.after(() => rm(target, { recursive: true, force: true }));
  const run = (args, cli = path.join(root, "scripts/vydykhai.mjs")) => {
    const r = spawnSync(process.execPath, [cli, ...args], { cwd: target, encoding: "utf8" });
    assert.equal(r.status, 0, r.stderr); return r.stdout;
  };
  const get = async name => JSON.parse(await readFile(path.join(target, name), "utf8"));
  return { target, run, get, installed: path.join(target, "scripts/vydykhai.mjs") };
}

test("ordinary install automatically exposes an actionable plan, not readiness", async t => {
  const f = await fixture(t), output = f.run(["install", f.target]);
  assert.match(output, /Activation: UNPROVEN_BY_INSTALLER/);
  assert.match(output, /Maintenance retains delivery until reviewer receipt or verdict.*Active orchestrator:.*shared project record/);
  assert.match(output, /Finish on accepted adoption evidence, not kit readback or dispatch/);
  const plan = JSON.parse(f.run(["adoption-plan", "--json"], f.installed));
  assert.equal(plan.id, (await f.get(".vydykhai-lock.json")).adoptionPlan.id);
  assert.equal(plan.target.version, manifest.version);
  assert.equal(plan.progressOwner, "Project State");
  assert.ok(plan.requirements.some(r => r.id === "prepared-work"));
  const modules = plan.requirements.find(r => r.id === "module-boundaries");
  assert.ok(modules);
  assert.match(modules.action, /Preserve accepted artifacts, direct human control and pauses/);
  assert.match(modules.action, /independent consumer connection without producer source/);
  assert.match(modules.action, /missing map\/contract maintenance still has a named owner and checkpoint/);
  assert.ok(plan.releases.every(r => r.path && r.heading && !r.notes));
});

test("same target repeat/resume preserves plan and State completion/failed repair history", async t => {
  const f = await fixture(t); f.run(["install", f.target]);
  const plan = JSON.parse(f.run(["adoption-plan", "--json"], f.installed));
  const state = "Accepted baseline retained. One unchanged defect repair already failed. Pending human question retained.\n";
  await writeFile(path.join(f.target, "project-state.md"), state);
  f.run(["update", f.target, "--from", root], f.installed);
  const {updateAcceptance:after,...afterPlan}=JSON.parse(f.run(["adoption-plan", "--json"], f.installed));
  const {updateAcceptance:before,...beforePlan}=plan;
  assert.deepEqual(afterPlan,beforePlan);
  assert.equal(after.status,before.status);
  assert.equal(after.checks.find(c=>c.id==="continuation").reason,"OWNER_HANDOFF_PENDING");
  assert.deepEqual(after.checks.filter(c=>c.id!=="continuation"),before.checks.filter(c=>c.id!=="continuation"));
  assert.deepEqual(after.unowned,before.unowned.filter(id=>id!=="continuation"));
  assert.equal(await readFile(path.join(f.target, "project-state.md"), "utf8"), state);
  assert.equal(plan.activeUse, "UNPROVEN_BY_INSTALLER");
});

test("installed reader diagnoses a producer JSON claim and carries its owned adoption work", async t => {
  const f = await fixture(t);
  f.run(["install", f.target]);
  const source = `import {validateDurableOutbox,classifyGuard} from ${JSON.stringify(pathToFileURL(f.installed).href)};
    const outbox=validateDurableOutbox(JSON.stringify({marker:"vydykhai:return-sync v1",receiptId:"installed-result",status:"ACCEPT"}));
    console.log(JSON.stringify({outbox,guard:classifyGuard({ok:outbox.issues.length===0,stateIssues:[],graphIssues:[],outbox},"")}));`;
  const processResult = spawnSync(process.execPath, ["--input-type=module", "--eval", source], {cwd:f.target,encoding:"utf8"});
  assert.equal(processResult.status,0,processResult.stderr);
  const result=JSON.parse(processResult.stdout);
  assert.equal(result.outbox.returnCount,0);
  assert.match(result.outbox.issues[0],/JSON Return claim requires canonical v1 framing/);
  assert.equal(result.guard.action,"AUDIT_REQUIRED");
  const plan=JSON.parse(f.run(["adoption-plan","--json"],f.installed));
  assert.match(plan.requirements.find(r=>r.id==="guard-continuity").action,/same owner or retain evidence-backed NO_CHANGE/);
  assert.equal(plan.activeUse,"UNPROVEN_BY_INSTALLER");
});

test("module adoption binds public release and consumer scope without claiming activation", () => {
  const p = planAdoption({ ...input, previousLock: { installedVersion: "1.31.0" } });
  const requirement = p.requirements.find(r => r.id === "module-boundaries");
  assert.ok(requirement);
  assert.deepEqual(requirement.reuseBy, ["targetBundle", "moduleContract", "moduleRelease", "consumerBoundary", "taskScope"]);
  assert.equal(p.activeUse, "UNPROVEN_BY_INSTALLER");
});

test("skipped releases are ordered and unknown baseline remains conservative on changed target", () => {
  const p = planAdoption({ ...input, previousLock: { installedVersion: "1.27.0" } });
  assert.deepEqual(p.releases.map(r => r.version), ["1.28.0", "1.29.0", "1.30.0", "1.30.1", "1.30.2", "1.30.3", "1.30.4", "1.31.0", "1.32.0", "1.32.1", "1.32.2", "1.32.3", "1.32.4", "1.32.5", "1.32.6", "1.32.7", "1.32.8", "1.33.0", "1.33.1", "1.34.0", "1.34.1", "2.0.0", "2.0.1", "2.1.0", "2.1.1", "2.1.2", "2.1.3", "2.1.4", "2.1.5", "2.1.6", "2.1.7", "2.1.8", "2.1.9", "2.1.10", "2.1.11", "2.1.12", "2.1.13", "2.1.14", "2.1.15", "2.1.16", "2.1.17", "2.1.18", "2.1.19", "2.1.20", "2.1.21", "2.1.22", "2.1.23", "2.1.24", "2.1.25", "2.1.26", "2.1.27", "2.1.28", "2.1.29", "2.1.30", "2.1.31", "2.1.32", "2.1.33", "2.1.34", "2.1.35", "2.1.36", "2.1.37", "2.1.38", "2.1.39", "2.1.40", "2.1.41", "2.1.42", "2.1.43", "2.1.44", "2.1.45", "2.1.46", "2.1.47", "2.1.48", "2.1.49", "2.1.50", "2.1.51", "2.1.52", "2.1.53", "2.1.54", "2.1.55", "2.1.56", "2.1.57", "2.1.58", "2.1.59", "2.1.60", "2.1.61", "2.1.62", "2.1.63", "2.1.64", "2.1.65", "2.1.66", "2.1.67", "2.1.68", "2.2.0", "2.2.1", "2.2.2", "2.3.0", "2.3.3", "2.3.4", "2.3.5"]);
  const unknown = planAdoption(input);
  const changed = planAdoption({ ...input, managedFiles: { "core.md": "changed" }, previousLock: { installedVersion: manifest.version, adoptionPlan: unknown } });
  assert.equal(changed.reviewFromVersion, null);
  assert.equal(changed.releaseCoverage, "UNKNOWN_BASELINE_REVIEW_ALL_DECLARED");
  assert.deepEqual(changed.requirements, unknown.requirements);
  assert.equal(changed.supersedesPlanId, unknown.id);
});

test("same bundle updates installed provenance without creating a new transition", () => {
  const before = planAdoption(input);
  const after = planAdoption({ ...input, sourceRevision: "source-2", previousLock: { adoptionPlan: before } });
  assert.equal(after.id, before.id); assert.equal(after.sourceRevision, "source-2");
});

test("legacy manifest/lock fallback is read-only and references an existing workflow", async t => {
  const f = await fixture(t); f.run(["install", f.target]);
  const lock = await f.get(".vydykhai-lock.json"); delete lock.adoptionPlan;
  await writeFile(path.join(f.target, ".vydykhai-lock.json"), JSON.stringify(lock));
  const before = await readFile(path.join(f.target, ".vydykhai-lock.json"));
  const a = JSON.parse(f.run(["adoption-plan", "--json"], f.installed));
  assert.deepEqual(JSON.parse(f.run(["adoption-plan", "--json"], f.installed)), a);
  assert.deepEqual(await readFile(path.join(f.target, ".vydykhai-lock.json")), before);
  f.run(["update", f.target, "--from", root], f.installed);
  const b = JSON.parse(f.run(["adoption-plan", "--json"], f.installed));
  assert.equal(b.id, a.id); assert.equal(b.reviewFromVersion, null);
  assert.deepEqual(b.requirements, a.requirements);
  const old = { ...manifest }; delete old.adoptionRequirements;
  const legacy = planAdoption({ ...input, manifest: old });
  assert.match(legacy.next, /framework-orchestrator\.md/);
  assert.doesNotMatch(legacy.next, /framework-activation\.md/);
});

test("actual historical updater copies new kit; new entry retrieves unknown plan without dirtying files", async t => {
  // Historical source may be absent in a shallow CI checkout; local acceptance
  // runs this real old binary. No synthetic fixture is labelled historical proof.
  const archive = spawnSync("git", ["archive", "d46692adfbbb32ab1049794677a0e704830d362c"], { cwd: root, maxBuffer: 8 * 1024 * 1024 });
  if (archive.status !== 0) { t.skip("Historical source object unavailable in this checkout"); return; }
  const f = await fixture(t), old = path.join(f.target, "old-source"); await mkdir(old);
  assert.equal(spawnSync("tar", ["-x", "-C", old], { input: archive.stdout }).status, 0);
  const target = path.join(f.target, "installed"); await mkdir(target);
  f.run(["install", target], path.join(old, "scripts/vydykhai.mjs"));
  const installed = path.join(target, "scripts/vydykhai.mjs");
  const output = f.run(["update", target, "--from", root], installed);
  assert.doesNotMatch(output, /adoption plan/);
  const before = await readFile(path.join(target, ".vydykhai-lock.json"));
  assert.equal(JSON.parse(before).adoptionPlan, undefined);
  const plan = JSON.parse(f.run(["adoption-plan", target, "--json"], installed));
  assert.equal(plan.reviewFromVersion, null); assert.equal(plan.activeUse, "UNPROVEN_BY_INSTALLER");
  assert.deepEqual(await readFile(path.join(target, ".vydykhai-lock.json")), before);
  const entry = await readFile(path.join(target, "AGENTS.md"), "utf8");
  assert.match(entry, /older updater/);
  assert.equal(entry.split("docs/workflows/events.md").length, 2);
  assert.equal(await readFile(path.join(target, "docs/workflows/events.md"), "utf8"),
    await readFile(path.join(root, "docs/workflows/events.md"), "utf8"));
  f.run(["update", target, "--from", root], installed);
  const repeated = JSON.parse(f.run(["adoption-plan", target, "--json"], installed));
  assert.equal(repeated.id, plan.id); assert.equal(repeated.reviewFromVersion, null);
  const doctor = f.run(["doctor", target, "--offline"], installed);
  assert.match(doctor, /ORCHESTRATOR=low \(recovery=high\); DISCOVERY=high/);
});

test("single-user graph reuse versus real gap compares scope only, never semantic success", () => {
  const r = manifest.adoptionRequirements.find(r => r.id === "team-memory");
  const current = { targetBundle: "kit", participant: "local", sourceRange: "range-1", moduleContract: "contract-1", sharedMeaningScope: "selected-meaning-1", sharedWatermark: "global-1" };
  const first = adoptionEvidenceScope(r, current);
  const reused = adoptionEvidenceScope(r, { ...current, sharedWatermark: "global-2" }, first);
  assert.equal(reused.status, "REVIEW_EXISTING_EVIDENCE"); assert.equal(reused.acceptance, "NOT_ESTABLISHED");
  assert.equal(adoptionEvidenceScope(r, { ...current, sourceRange: "new-gap" }, first).status, "REVIEW_CHANGED_SCOPE");
  assert.equal(adoptionEvidenceScope(r, { ...current, sharedMeaningScope: "selected-meaning-2" }, first).status, "REVIEW_CHANGED_SCOPE");
  assert.equal(adoptionEvidenceScope(r, { ...current, moduleContract: "contract-2" }, first).status, "REVIEW_CHANGED_SCOPE");
  assert.equal(adoptionEvidenceScope(r, { ...current, targetBundle: "kit-with-storage-policy" }, first).status, "REVIEW_CHANGED_SCOPE");
});

test("absent participant leaves its scope missing; arriving delta changes only its applicability", () => {
  const r = manifest.adoptionRequirements.find(r => r.id === "team-memory");
  assert.equal(adoptionEvidenceScope(r, { participant: "remote" }).status, "MISSING_SCOPE");
  const local = { targetBundle: "kit", participant: "local", sourceRange: "local-1", moduleContract: "contract", sharedMeaningScope: "selected-meaning" };
  const prior = adoptionEvidenceScope(r, local);
  assert.equal(adoptionEvidenceScope(r, { ...local, participant: "remote", sourceRange: "remote-delta" }, prior).status, "REVIEW_CHANGED_SCOPE");
  assert.equal(adoptionEvidenceScope(r, local, prior).status, "REVIEW_EXISTING_EVIDENCE");
});

test("Guard recipient change invalidates reuse; unrelated target version does not", () => {
  const r = manifest.adoptionRequirements.find(r => r.id === "guard-continuity");
  const scope = { guardBundle: "tested-service", recipient: "owner-1", installedTimer: "timer-1" }, previous = adoptionEvidenceScope(r, scope);
  assert.equal(adoptionEvidenceScope(r, { ...scope, targetVersion: "new" }, previous).status, "REVIEW_EXISTING_EVIDENCE");
  assert.equal(adoptionEvidenceScope(r, { ...scope, recipient: "owner-2" }, previous).status, "REVIEW_CHANGED_SCOPE");
  assert.equal(adoptionEvidenceScope(r, { ...scope, guardBundle: "parser-framing-fix" }, previous).status, "REVIEW_CHANGED_SCOPE");
  assert.match(r.action, /exact producer-written bytes/);
  assert.match(r.action, /expected valid receipt id/);
  assert.match(r.action, /Do not substitute a coordinator-generated receipt/);
  assert.match(r.action, /verify affected recipients apply it/);
});

test("checkpoint adoption is included from 1.30.4 and actual delivery ownership scopes reuse", () => {
  const plan = planAdoption({ ...input, previousLock: { installedVersion: "1.30.4" } });
  const requirement = plan.requirements.find(r => r.id === "checkpoint-review");
  assert.ok(requirement); assert.match(requirement.action, /real authorized workers/);
  assert.match(requirement.action, /one independent permitted human checkpoint/);
  const scope = { guardBundle: "bundle", recipient: "manager", installedTimer: "existing", checkpointScope: "work-1", deliveryOwner: "native" };
  const before = adoptionEvidenceScope(requirement, scope);
  assert.equal(adoptionEvidenceScope(requirement, { ...scope, deliveryOwner: "guard" }, before).status, "REVIEW_CHANGED_SCOPE");
  assert.equal(adoptionEvidenceScope(requirement, { ...scope, checkpointScope: "work-2" }, before).status, "REVIEW_CHANGED_SCOPE");
  assert.match(requirement.action, /consideration deadline independently of the product next action/);
  assert.match(requirement.action, /Bind checkpointScope to this enrollment/);
  assert.match(requirement.action, /Reconcile repaired source revisions against original criteria/);
  assert.match(requirement.action, /replacement records disappear or are invalid/);
});

test("worker identity changes require review; planner grants no inheritance or repair reset", () => {
  const r = manifest.adoptionRequirements.find(r => r.id === "prepared-work");
  const scope = { targetBundle: "kit", sourceRange: "range", moduleContract: "contract", worker: "old", verificationBoundary: "boundary" };
  const previous = adoptionEvidenceScope(r, scope);
  assert.equal(adoptionEvidenceScope(r, { ...scope, worker: "new" }, previous).status, "REVIEW_CHANGED_SCOPE");
  const plan = planAdoption(input);
  assert.equal(plan.completed, undefined); assert.equal(plan.repairAttempts, undefined);
  assert.match(plan.requirements.find(r => r.id === "resume-or-checkpoint").action, /never reset attempts/);
});

test("changed-feature adoption includes owned review/repair and bidirectional proof without a new owner", async t => {
  const f = await fixture(t); f.run(["install", f.target]);
  const plan = JSON.parse(f.run(["adoption-plan", "--json"], f.installed));
  const transition = plan.requirements.find(r => r.id === "own-transition");
  assert.match(transition.action, /docs\/workflows\/framework-activation\.md#apply-and-prove-the-applicable-requirements/);
  assert.match(await readFile(path.join(f.target, "docs/workflows/framework-activation.md"), "utf8"),
    /Keep rollback paused: an older reader cannot authorize reuse/);
  assert.match(transition.action, /Existing POST without resultUse stays UNKNOWN/);
  assert.match(transition.action, /rollback retains pause\/journals/);
  assert.match(transition.action, /No automatic restart, refill/);
  assert.match(transition.action, /each changed capability/);
  assert.match(transition.action, /evidence-backed NO_CHANGE/);
  assert.match(transition.action, /refactoring at a safe checkpoint/);
  assert.match(transition.action, /verify actual application before closure/);
  assert.match(transition.action, /product boundary changes still require agreement/);
  const scope = { targetBundle: "kit-1", acceptedBaseline: "project-1", transitionOwner: "same-owner" };
  const prior = adoptionEvidenceScope(transition, scope);
  assert.equal(adoptionEvidenceScope(transition, { ...scope, targetBundle: "kit-2" }, prior).status, "REVIEW_CHANGED_SCOPE");
  const memory = plan.requirements.find(r => r.id === "team-memory");
  assert.match(memory.action, /readiness\.teamSync/);
  assert.match(memory.action, /design knowledge, code\/module maps, contracts and shared rules\/skills/);
  assert.match(memory.action, /recipient retrieval\/application/);
  assert.match(memory.action, /Sent packets or old recipient rules cannot close adoption/);
  assert.equal(plan.activeUse, "UNPROVEN_BY_INSTALLER");
});

// Contract/scenario coverage only: these assertions cannot prove model compliance
// or substitute for native task/UI/publication readback in an actual transition.
const [dispatchContract, activationContract, publicationContract] = await Promise.all([
  "docs/workflows/framework-orchestrator.md", "docs/workflows/framework-activation.md", "CONTRIBUTING.md",
].map(name => readFile(path.join(root, name), "utf8")));
for (const [scenario, contract, requirements] of [
  ["first-class maintenance owner precedes mutation", dispatchContract, [
    /Select transport by the owned result before execution/, /framework installation and its Candidate\/PR are maintenance execution/,
    /product Candidates\/PRs retain their existing result-based roles/,
    /Before mutation, the launch Action Receipt must prove a first-class independently reachable visible owner/,
    /actual native task listing, title\/link and return route/, /advisory thread URL alone is not owner proof/,
  ]],
  ["disallowed task creation yields one human checkpoint", dispatchContract, [
    /requires explicit human launch/, /one precise launch\/authorization checkpoint/,
    /do not claim a hidden worker is launched or mutate before its owner is established/,
    /do not pin or navigate to convert a hidden agent/,
  ]],
  ["hidden result transfers once without a second installation or PR", dispatchContract, [
    /reconcile its result\/branch\/PR and transfer once to a visible owner/,
    /never repeat installation or create another PR merely to change container/,
    /internal advisors remain bounded to orchestration decisions/,
  ]],
  ["in-place completion and confirmed rotation identify where to continue", activationContract, [
    /active orchestrator remains the manager/, /one short linked completion in its own context/,
    /in-place update say no move is needed/, /confirmed rotation link the actual\s+new manager/,
    /installation versus capability readiness/,
  ]],
  ["service pins cannot displace human pins or other projects", activationContract, [
    /Do not auto-pin service workers or move foreground on dispatch/,
    /Remove only service pins introduced by this transition/, /preserve user pins and other projects/,
    /Restore its view only when fresh\s+supported UI readback proves the person is still on the service view displaced/,
    /no newer deliberate human navigation occurred; otherwise\s+use link-only/,
    /Missing observability means link fallback, not an extra UI poll/, /link-only\/manual fallback/,
    /cosmetic view mismatch does not block safe product work/,
  ]],
  ["completion restores the pending human decision without gratuitous rotation", activationContract, [
    /Restore the pending human decision and next productive action/,
    /Reconcile actual manager title\/link\/pin state/, /Do not rotate, archive or delete for display\s+cleanup/,
    /once activation is proven, correct a stale version in place and read back the visible title/,
  ]],
  ["source-new release-old is not publication complete and stale metadata must be reread", publicationContract, [
    /Merge is not release/, /main\/update availability may precede the public GitHub Release/,
    /unpublished or publication incomplete/, /finish the missing authorized steps/,
    /At close, reread live remote source\/version, exact tag commit/,
    /Release version\/title\/draft\/prerelease\/Latest status, source archive and updater selection/,
    /dispatch-time metadata snapshot cannot establish current publication status/,
    /do not roll back or reinstall to fix a display mismatch/,
  ]],
]) test(`workflow contract: ${scenario}`, () => {
  for (const requirement of requirements) assert.match(contract, requirement);
});
