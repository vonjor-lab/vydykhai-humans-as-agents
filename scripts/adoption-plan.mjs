import { createHash } from "node:crypto";
import { assessTeamSync } from "./team-sync.mjs";
import { compareResourceInventory } from "./checkpoint-review.mjs";

const stable = value => JSON.stringify(value, (_, v) => v && typeof v === "object" && !Array.isArray(v)
  ? Object.fromEntries(Object.keys(v).sort().map(k => [k, v[k]])) : v);
const hash = value => createHash("sha256").update(stable(value)).digest("hex");
import {validVersion as version,compareVersions as compare} from "./framework-version.mjs";

const roleReference = v => typeof v === "string" && v.length > 0 && v === v.trim() &&
  !/^(unknown|pending|tbd|n\/a|null|undefined)$/i.test(v);

// Coverage of the existing work-hygiene check, not an inventory of individual assets.
const resourceAreas = ["delivery","workspace","runtime","storage","runs","records"];
const sourceList = xs => Array.isArray(xs) && xs.length <= 128 && new Set(xs).size === xs.length &&
  xs.every(x => typeof x === "string" && /^[^\s@]{1,160}@[^\s@]{1,160}$/.test(x) && x.split("@").every(roleReference));
export function resourceCoverageBinding(sources) {
  if (!sources || typeof sources !== "object" || Array.isArray(sources) ||
      !Object.values(sources).every(sourceList)) return null;
  return hash(Object.fromEntries(Object.entries(sources).map(([k,v]) => [k,[...v].sort()])));
}
function resourceCoverage(areas, sources, binding, actual) {
  const ref = v => roleReference(v) && !/[\r\n]/.test(v) && !/^(?:none|not checked|unverified)$/i.test(v);
  const keys = new Set([...resourceAreas, ...Object.keys(sources ?? {}), ...Object.keys(areas ?? {})]);
  const bound = Boolean(binding) && binding === resourceCoverageBinding(sources);
  const missing = [], drift = [];
  for (const key of keys) {
    if (!/^[a-z][a-z0-9-]{0,47}$/.test(key)) { missing.push("unmapped-area"); continue; }
    const row = areas?.[key], expected = sources?.[key];
    const sample = row && Object.hasOwn(row,"inventory") ? compareResourceInventory(row.inventory?.checkpoint,row.inventory?.resources).status : null;
    if (sample === "SCOPE_DIFFERS" || (row?.status === "DRIFT" && ref(row.evidence))) drift.push(key);
    else if (!bound || !sourceList(expected) || !ref(row?.evidence) ||
      (row.status === "NOT_APPLICABLE" ? key === "workspace" || expected.length || sample || !ref(row.reason) ||
        (row.sources !== undefined && (!sourceList(row.sources) || row.sources.length)) :
        row.status !== "CHECKED" || !expected.length || !sourceList(row.sources) || (sample && sample !== "MATCHED_IN_SCOPE"))) missing.push(key);
    else if (row.status === "CHECKED") {
      for (const name of expected) if (!row.sources.includes(name)) missing.push(key + "/" + name);
      for (const name of row.sources) if (!expected.includes(name)) drift.push(key + "/" + name);
    }
  }
  if (actual === "SCOPE_DIFFERS") drift.push("compared-scope");
  else if (actual && !["NOT_OBSERVED","MATCHED_IN_SCOPE"].includes(actual)) missing.push("compared-scope");
  return {missing, drift};
}

export function managerRoleBinding(observation) {
  if (!observation || !["manager","work","revision","turn"].every(k => roleReference(observation[k])) ||
      ["worker","workerTurn"].some(k => observation[k] !== undefined && !roleReference(observation[k]))) return null;
  return hash(Object.fromEntries(["manager","work","revision","turn","worker","workerTurn"]
    .map(k => [k, observation[k] ?? null])));
}

// An export of the existing transition, never a second ledger or host attestation.
export function assessUpdateAcceptance(target, receipt) {
  const ids = ["installation", "manager", "participants", "work-hygiene", "memory",
    "continuation", "independence", "productive-resumption"];
  const filled = v => typeof v === "string" && v.trim().length > 0;
  if (receipt !== undefined && (!receipt || receipt.schema !== "vydykhai.update-acceptance.v1" ||
      !Array.isArray(receipt.checks) || receipt.checks.some(r => !r || !ids.includes(r.id)) ||
      new Set(receipt.checks.map(r => r.id)).size !== receipt.checks.length)) {
    throw new Error("Invalid update acceptance receipt");
  }
  const matching = version(target?.version) && filled(target?.sourceRevision) &&
    target.sourceRevision !== "unknown" && receipt?.version === target.version && receipt?.sourceRevision === target.sourceRevision;
  const localChecks = new Set(["installation", "manager", "work-hygiene", "productive-resumption"]);
  const workspaceMatches = target?.workspace === undefined ||
    filled(target.workspace) && receipt?.workspace === target.workspace;
  const checks = ids.map(id => {
    const row = receipt?.checks.find(r => r.id === id);
    const localMatch = !localChecks.has(id) || workspaceMatches;
    const current = matching && localMatch && filled(receipt?.stateEvidence) && filled(row?.binding) &&
      receipt?.currentBindings?.[id] === row.binding;
    const supported = current && filled(row?.evidence) && filled(row?.owner);
    let status = supported && ["CONFIRMED", "NOT_DONE", "NOT_CHECKED", "NOT_APPLICABLE"].includes(row.status)
      ? row.status : "NOT_CHECKED";
    if (status === "NOT_APPLICABLE" && (id === "installation" || !filled(row.reason))) status = "NOT_CHECKED";
    if (id === "installation" && target.integrity === false) status = "NOT_DONE";
    const observed=row?.ownerReadback;
    const reconciled=supported && workspaceMatches && status==="CONFIRMED" &&
      filled(target.ownerHandoff?.id) && observed?.handoffId===target.ownerHandoff.id && observed?.status==="OWNER_READBACK_ONLY" &&
      target.ownerHandoff.before?.work===observed.work && target.ownerHandoff.before?.session===observed.session &&
      target.ownerHandoff.before?.source===observed.source && filled(observed.source) &&
      filled(observed?.work) && observed.work===observed.expectedWork && /^[a-f0-9]{64}$/.test(observed.sourceSha256) &&
      /^codex:\/\/threads\/[a-f0-9-]{36}$/i.test(row.owner) && row.owner==="codex://threads/"+observed.session;
    const pendingHandoff = id === "continuation" && (target.guardLimited === true || (target.ownerHandoff && !reconciled));
    let coverage;
    if (id === "work-hygiene") {
      coverage = resourceCoverage(current ? row.areas : undefined, current ? receipt.resourceSources : undefined,
        current ? row.binding : null, target.resourceInventory?.status);
      if (coverage.drift.length) status = "NOT_DONE";
      else if ((coverage.missing.length || status === "NOT_APPLICABLE") && status !== "NOT_DONE") status = "NOT_CHECKED";
    }
    const workerMismatch = id === "participants" && target.workerCheck !== undefined &&
      target.workerCheck?.status !== "KIT_MATCH";
    if (workerMismatch) status = ["UPDATE_REQUIRED", "REVIEW_REQUIRED", "BLOCKED"].includes(target.workerCheck?.status)
      ? "NOT_DONE" : "NOT_CHECKED";
    let roleCoverage = "NOT_REQUESTED", roleReason = null;
    if (id === "manager" && row && (row.roleObservationRequired !== undefined || Object.hasOwn(row, "roleObservation"))) {
      const observation = row.roleObservation;
      const enrolled = row.roleObservationRequired !== false || Object.hasOwn(row, "roleObservation");
      if (enrolled) {
        roleCoverage = "LIMITED";
        const bound = supported && (row.roleObservationRequired === undefined || typeof row.roleObservationRequired === "boolean") &&
          observation && filled(receipt.manager) && observation.manager === receipt.manager &&
          observation.binding === row.binding && observation.binding === managerRoleBinding(observation) &&
          roleReference(observation.evidence) &&
          ["COMPLETE","PARTIAL"].includes(observation.coverage) &&
          ["APPLIED","ROLE_VIOLATION","DISPATCHED","UNKNOWN"].includes(observation.result);
        if (!bound) {
          if (status !== "NOT_DONE") status = "NOT_CHECKED";
          roleReason = "MISSING_OR_STALE_ROLE_OBSERVATION";
        } else if (observation.result === "ROLE_VIOLATION") {
          // One sourced violation is contrary evidence even if the rest of the turn is unknown.
          status = "NOT_DONE"; roleCoverage = "MISMATCH"; roleReason = "OBSERVED_ROLE_VIOLATION";
        } else if (observation.coverage !== "COMPLETE" || observation.result !== "APPLIED" ||
            !["worker","workerTurn","applicationEvidence"].every(k => roleReference(observation[k])) ||
            observation.worker === observation.manager || observation.workerTurn === observation.turn) {
          if (status !== "NOT_DONE") status = "NOT_CHECKED";
          roleReason = "ROLE_APPLICATION_NOT_OBSERVED";
        } else roleCoverage = "OBSERVED";
      }
    }
    if (pendingHandoff) return {id,status:"NOT_DONE",owner:"active orchestrator",evidence:"Current Guard setup LIMITED",
      reason:"OWNER_HANDOFF_PENDING",next:"In your own workspace now, compare the pre-update work key with guard-foreground --expect-work <key>. Reconcile its registered Return, existing acceptance or actual gate; never substitute the displayed task or repeat accepted work."};
    return { id, status, evidence: row?.evidence || null, owner: row?.owner || null,
      ...(coverage ? {coverage} : {}),
      ...(id === "manager" ? {roleCoverage} : {}),
      next: row?.next || null, reason: !localMatch ? "MISSING_OR_STALE_WORKSPACE" : workerMismatch
        ? target.workerCheck?.reason || "WORKER_KIT_NOT_CONFIRMED" : !current ? "MISSING_OR_STALE_BINDING"
        : coverage?.drift.length ? "RESOURCE_DRIFT" : coverage?.missing.length ? "RESOURCE_COVERAGE_INCOMPLETE" : roleReason || row?.reason || null };
  });
  return { status: checks.every(r => ["CONFIRMED", "NOT_APPLICABLE"].includes(r.status))
    ? "DOCUMENTED_COMPLETE" : "INCOMPLETE", checks,
    unowned: checks.filter(r => ["NOT_DONE", "NOT_CHECKED"].includes(r.status) && (!filled(r.owner) || !filled(r.next))).map(r => r.id),
    assurance: "DECLARED_EVIDENCE_ONLY_NOT_HOST_OR_SEMANTIC_VERIFICATION" };
}

// Compares observed kits only; the project owner still accepts the target and
// the worker must read back its changed instructions at a safe boundary.
export function assessWorkerAdoption(target, worker) {
  const valid = kit => kit && version(kit.version) && typeof kit.source === "string" && kit.source &&
    /^[a-f0-9]{64}$/.test(kit.bundleSha256 || "");
  if (!valid(target) || !valid(worker)) return { status: "LIMITED", reason: "KIT_IDENTITY_UNAVAILABLE" };
  if (target.source !== worker.source) return { status: "REVIEW_REQUIRED", reason: "DIFFERENT_SOURCE" };
  if (compare(worker.version, target.version) > 0) return { status: "REVIEW_REQUIRED", reason: "WORKER_NEWER_THAN_TARGET" };
  if (worker.version !== target.version || worker.bundleSha256 !== target.bundleSha256) {
    return { status: "UPDATE_REQUIRED", reason: "TARGET_KIT_DIFFERS" };
  }
  return { status: "KIT_MATCH", reason: "WORKER_READBACK_REQUIRED" };
}

export function kitIdentity(manifest, managedFiles, agentsBlockHash) {
  return { version: manifest.version, source: manifest.canonicalSource || manifest.upstream || "unknown",
    bundleSha256: hash({ managedFiles, agentsBlockHash }) };
}

// Applicability only. A matching identity is never semantic/host acceptance.
export function adoptionEvidenceScope(requirement, current, recorded = {}) {
  const bindings = {};
  for (const key of requirement.reuseBy) {
    if (typeof current[key] !== "string" || !current[key]) return { status: "MISSING_SCOPE", missing: key };
    bindings[key] = current[key];
  }
  const scopeSha256 = hash({ requirement: requirement.id, bindings });
  return { status: recorded.scopeSha256 === scopeSha256 ? "REVIEW_EXISTING_EVIDENCE" : "REVIEW_CHANGED_SCOPE",
    scopeSha256, acceptance: "NOT_ESTABLISHED", progressOwner: "Project State" };
}

// Metadata for the existing module map, not a new progress ledger. The inventory
// is established from project sources before selecting an individual task route.
export function assessArchitectureCoverage(value) {
  const filled = v => typeof v === "string" && v.trim().length > 0;
  const gaps = [], limits = [], improvements = [];
  if (value === undefined) return { status: "PENDING", gaps: ["project assessment missing"], limits, improvements,
    key: null, productMutation: "NOT_AUTHORIZED" };
  if (!value || !filled(value.project) || !filled(value.scope) || !filled(value.inventory?.source) ||
      !Array.isArray(value.inventory.areas) || !value.inventory.areas.length ||
      value.inventory.areas.some(id => !filled(id)) || new Set(value.inventory.areas).size !== value.inventory.areas.length ||
      !filled(value.source) || !Array.isArray(value.coverage) ||
      new Set(value.coverage.map(row => row?.area)).size !== value.coverage.length ||
      value.coverage.some(row => !row || !value.inventory.areas.includes(row.area) ||
        !["AVAILABLE", "INACCESSIBLE"].includes(row.access) ||
        !["ENCAPSULATED", "PARTIAL", "TANGLED", "UNKNOWN"].includes(row.modularity) ||
        !["CURRENT", "GAPS", "UNKNOWN"].includes(row.documentation) || !filled(row.evidence) ||
        (row.access === "INACCESSIBLE" && (row.modularity !== "UNKNOWN" || row.documentation !== "UNKNOWN"))) ||
      (value.proposal !== undefined && (!filled(value.proposal?.source) ||
        !["PROPOSED", "APPROVED", "DEFERRED"].includes(value.proposal.disposition) ||
        (value.proposal.disposition !== "PROPOSED" && !filled(value.proposal.decision))))) {
    throw new Error("Invalid architecture assessment");
  }
  if (value.scope !== value.project) gaps.push("assessment does not cover the declared project");
  if (!filled(value.reviewedBy) || !filled(value.review)) gaps.push("project coverage review missing");
  for (const area of value.inventory.areas) {
    const row = value.coverage.find(row => row.area === area);
    if (!row) { gaps.push(`${area}: not assessed`); continue; }
    if (row.access === "INACCESSIBLE") {
      limits.push(area);
      if (!filled(row.followUp)) gaps.push(`${area}: access owner/checkpoint missing`);
      continue;
    }
    if (row.modularity === "UNKNOWN" || row.documentation === "UNKNOWN") gaps.push(`${area}: assessment incomplete`);
    if (["PARTIAL", "TANGLED"].includes(row.modularity)) improvements.push(area);
    if ((row.modularity !== "ENCAPSULATED" || row.documentation !== "CURRENT") && !filled(row.followUp)) {
      gaps.push(`${area}: finding has no owned follow-up`);
    }
  }
  if (improvements.length && !value.proposal) gaps.push("modularity findings need a user-facing proposal");
  return { status: gaps.length ? "PENDING" : limits.length ? "COMPLETE_WITH_LIMITS" : "COMPLETE",
    gaps, limits, improvements, key: hash({ ...value, inventory: { ...value.inventory, areas: [...value.inventory.areas].sort() },
      coverage: [...value.coverage].sort((a, b) => a.area.localeCompare(b.area)) }), productMutation: "NOT_AUTHORIZED" };
}

// Read-only transition advice over the existing Project State evidence. The
// caller supplies source-backed checks; this function never certifies their
// truth, creates tasks, or treats a file name as semantic coverage.
export function assessCapabilityReadiness(input, { requireArchitecture = true, requireTeamSync = false, requireScenarioProof = false, requireSharedGraph = false } = {}) {
  const required = ["code-map", "module-map", "module-contracts", "graph-routes", "verification"];
  const statuses = new Set(["VERIFIED", "MISSING", "STALE", "CONTRADICTORY", "INACCESSIBLE", "CANDIDATE"]);
  const filled = value => typeof value === "string" && value.trim().length > 0;
  if (!input || !["launch", "reconnect", "update", "continue"].includes(input.trigger) ||
      !filled(input.scope) || !input.bindings || typeof input.bindings !== "object" || Array.isArray(input.bindings) ||
      (input.sourceRevision !== undefined && !filled(input.sourceRevision)) ||
      (input.boundaryChange !== undefined && typeof input.boundaryChange !== "boolean") ||
      (input.boundaryApproved !== undefined && typeof input.boundaryApproved !== "boolean") ||
      required.some(id => !filled(input.bindings[id])) || !Array.isArray(input.checks) ||
      input.checks.some(c => !c || !required.includes(c.id) || !statuses.has(c.status) ||
        !filled(c.binding) || c.binding !== input.bindings[c.id] ||
        (c.status === "VERIFIED" && (!filled(c.source) || !filled(c.checkedBinding)))) ||
      new Set(input.checks.map(c => c.id)).size !== input.checks.length ||
      (input.modules && (!Array.isArray(input.modules) || input.modules.some(m => !filled(m.id) ||
        typeof m.requiredForConsumption !== "boolean" ||
        !["EXPERIMENTAL", "CANDIDATE", "ACCEPTED", "DEPRECATED"].includes(m.behavior) ||
        !["UNPROVEN", "PROVEN"].includes(m.packaging)) ||
        new Set(input.modules.map(m => m.id)).size !== input.modules.length))) {
    throw new Error("Invalid capability readiness input");
  }
  const architecture = requireArchitecture || input.architecture !== undefined
    ? assessArchitectureCoverage(input.architecture) : { status: "LEGACY_UNVERIFIED", gaps: [], limits: [], improvements: [], key: null };
  const architecturePending = architecture.status === "PENDING";
  const teamSync = assessTeamSync(input.teamSync, { required: requireTeamSync || requireSharedGraph,
    graphRevision: requireSharedGraph ? input.bindings["graph-routes"] : undefined });
  if (input.teamSync && input.teamSync.scope !== input.scope) throw new Error("Mismatched team sync scope");
  const syncPending = ["MISSING", "PENDING"].includes(teamSync.status);
  const graphCheck = input.checks.find(c => c.id === "graph-routes");
  const scenario = graphCheck?.scenarioProof;
  const relevantKey = hash({ scope: input.scope, bindings: Object.fromEntries(required.map(id => [id, input.bindings[id]])),
    ...(requireScenarioProof ? { scenarioProof: scenario ?? null } : {}),
    ...(architecture.key ? { architectureKey: architecture.key } : {}), ...(teamSync.key ? { teamSyncKey: teamSync.key } : {}) });
  const checks = new Map(input.checks.map(c => [c.id, c]));
  const gaps = required.filter(id => checks.get(id)?.status !== "VERIFIED" || checks.get(id)?.checkedBinding !== input.bindings[id]);
  // This is a declared, revision-bound proof, not a second version of the graph.
  if (requireScenarioProof && !gaps.includes("graph-routes") &&
      (scenario?.binding !== input.bindings["graph-routes"] || scenario?.scope !== input.scope ||
       !["outcomeInventory", "technicalHandoffs", "forwardRecall", "reverseImpact"].every(k =>
         filled(scenario?.[k]) && !/^(?:unknown|pending|none|tbd|pass|verified)$/i.test(scenario[k].trim())))) gaps.push("graph-routes");
  // Two independent project-level facts. Partial/local evidence remains useful
  // input, but cannot turn either answer into yes.
  const assessment = input.architecture;
  const fullCoverage = !!assessment && assessment.scope === assessment.project &&
    filled(assessment.reviewedBy) && filled(assessment.review) &&
    assessment.inventory.areas.every(area => assessment.coverage.some(row => row.area === area && row.access === "AVAILABLE"));
  const preparation = {
    codeMapped: fullCoverage && !["code-map", "module-map"].some(id => gaps.includes(id)),
    modular: fullCoverage && !["module-map", "module-contracts"].some(id => gaps.includes(id)) &&
      assessment.coverage.every(row => row.modularity === "ENCAPSULATED" && row.documentation === "CURRENT"),
  };
  preparation.required = [!preparation.codeMapped && "COMPLETE_PROJECT_MAP", !preparation.modular && "ASSESS_AND_PLAN_MODULES"].filter(Boolean);
  const inaccessible = gaps.filter(id => checks.get(id)?.status === "INACCESSIBLE");
  const actionable = gaps.filter(id => !inaccessible.includes(id));
  // One unresolved adoption defect per shared scope. Evidence revisions and
  // partial repairs cannot reset its retry history; a reviewed new condition
  // may explicitly clear the recorded attempt in Project State.
  const defectKey = hash({ scope: input.scope, defect: "module-context-readiness" });
  const proofSteps = ["moduleFound", "contextDelivered", "retainedAndNewAcceptance", "documentationUpdated", "semanticIntegration", "nextRetrieval"];
  const proof = input.accepted?.routeProof;
  const proofComplete = proofSteps.every(step => filled(proof?.[step]));
  const accepted = input.accepted?.relevantKey === relevantKey && input.accepted.status === "ACCEPTED" &&
    filled(input.accepted.acceptedBy) && proofComplete;
  const packagingGaps = (input.modules || []).filter(module => module.requiredForConsumption &&
    (module.behavior !== "ACCEPTED" || module.packaging !== "PROVEN" || !filled(module.connectionEvidence))).map(module => module.id);
  const candidateOwner = input.owner;
  const owner = candidateOwner?.scope === input.scope &&
    filled(candidateOwner.id) && ["PREPARED", "STARTED", "WORKING", "WAITING", "RETURNED"].includes(candidateOwner.status) &&
    (candidateOwner.status !== "WAITING" || filled(candidateOwner.checkpoint)) ? candidateOwner : null;
  const ownerNeedsReconciliation = candidateOwner && !owner;
  let action;
  if (input.boundaryChange && !input.boundaryApproved) action = "PROPOSE_MIGRATION";
  else if (accepted && gaps.length === 0 && !architecturePending && !syncPending && !input.boundaryChange) action = "REUSE_ACCEPTED";
  else if (owner?.status === "RETURNED") action = "REVIEW_MAINTENANCE_RETURN";
  else if (owner?.status === "PREPARED") action = "START_OWNER";
  else if (owner?.status === "WAITING") action = "WAIT_OWNER";
  else if (owner) action = "REUSE_OWNER";
  else if (ownerNeedsReconciliation) action = "RECONCILE_OWNER";
  else if ((actionable.length || architecturePending || input.boundaryChange || syncPending) && input.repairAttemptedFor === defectKey) action = "WAIT_CHECKPOINT";
  else if (actionable.length || architecturePending || input.boundaryChange) action = "ASSIGN_MAINTENANCE";
  else if (inaccessible.length) action = "LIMITED_ACCESS";
  else if (syncPending) action = "RECONCILE_TEAM_SYNC";
  else action = "REVIEW_ROUTE_PROOF";
  return { status: action === "REUSE_ACCEPTED" ? packagingGaps.length || architecture.limits.length ? "ACCEPTED_WITH_LIMITS" : "ACCEPTED" : "PENDING", action,
    relevantKey, defectKey, gaps, inaccessible, packagingGaps, architecture, preparation, teamSync, owner: owner?.id || null,
    dependentDispatch: action === "REUSE_ACCEPTED" && packagingGaps.length === 0 && architecture.limits.length === 0 ? "READY" : "WAIT_FOR_APPLICABLE_PROOF",
    independentWork: "CONTINUE_WITHIN_EXISTING_AUTHORITY",
    note: "Project State owns progress; this classifier does not authenticate sources or certify semantic proof." };
}

// A compact obligation in the existing State, not another progress ledger.
// Lease state/owner/wait remain authoritative. This checks routing, not truth
// of the supplied evidence or the runtime liveness of an agent.
export function readCapabilityAdoption(content, leases, { now = Date.now() } = {}) {
  const lines = content.match(/^Capability adoption:.*$/gm) || [];
  const framework = content.match(/^Framework:\s*(\d+\.\d+\.\d+)\b/m)?.[1];
  const required = framework && compare(framework, "1.32.3") >= 0;
  const evidenceRequired = framework && compare(framework, "1.32.4") >= 0;
  const preparationRequired = framework && compare(framework, "1.32.6") >= 0;
  const followThroughRequired = framework && compare(framework, "1.32.7") >= 0;
  const areaRoutingRequired = framework && compare(framework, "1.32.8") >= 0;
  const issues = [];
  const fail = detail => issues.push(`Capability adoption: ${detail}`);
  if (!lines.length && !required) return { coverage: "LEGACY_UNVERIFIED", value: null, issues };
  if (lines.length !== 1) {
    fail("expected one structured record in Control Snapshot");
    return { coverage: "INVALID", value: null, issues };
  }
  let value;
  try { value = JSON.parse(lines[0].slice("Capability adoption:".length).trim()); }
  catch {
    if (!required && !lines[0].includes("{")) return { coverage: "LEGACY_UNVERIFIED", value: null, issues };
  }
  const concrete = v => typeof v === "string" && v.trim() && !/[\r\n]|<[^>]*>/.test(v) &&
    !/^(none|unknown|pending|tbd)$/i.test(v.trim());
  if (!value || value.schemaVersion !== 1 || !concrete(value.scope) || !concrete(value.evidence) ||
      !["PENDING", "ACCEPTED", "ACCEPTED_WITH_LIMITS"].includes(value.status)) {
    fail("invalid record; schemaVersion, scope, evidence and status are required");
    return { coverage: "INVALID", value: value ?? null, issues };
  }
  let readiness = null;
  if (evidenceRequired || value.readiness !== undefined) {
    try {
      if (!value.readiness || (value.readiness.scope !== undefined && value.readiness.scope !== value.scope)) {
        throw new Error("Missing or mismatched readiness scope");
      }
      // Reuse the existing classifier; no second artifact ledger or owner state.
      const result = assessCapabilityReadiness({ ...value.readiness, trigger: "continue", scope: value.scope, owner: undefined },
        { requireArchitecture: !!framework && compare(framework, "1.32.5") >= 0,
          requireTeamSync: !!framework && compare(framework, "1.34.1") >= 0,
          requireSharedGraph: !!framework && compare(framework, "2.2.1") >= 0,
          requireScenarioProof: !!framework && compare(framework, "2.2.0") >= 0 });
      const { status, gaps, inaccessible, packagingGaps, architecture, preparation, teamSync, dependentDispatch } = result;
      readiness = { status, gaps, inaccessible, packagingGaps, architecture, preparation, teamSync,
        dependentDispatch: value.status === "PENDING" ? "WAIT_FOR_APPLICABLE_PROOF" : dependentDispatch };
      if (preparationRequired && preparation.required.length) {
        if (!concrete(value.plan) || !concrete(value.notice)) fail(`scope ${value.scope} requires routing: missing visible preparation plan`);
        if (!preparation.codeMapped && value.status !== "PENDING") fail("project code mapping is not complete; partial acceptance is not completion");
      }
      if (followThroughRequired) {
        issues.push(...checkPreparationSteps(value, preparation, leases, content, now, areaRoutingRequired));
      }
      if (value.status !== "PENDING" && (status === "PENDING" ||
          (value.status === "ACCEPTED" && status !== "ACCEPTED"))) {
        fail("claimed acceptance lacks project architecture coverage, independently verified artifacts, route proof, participant sync or declared limits");
      }
    } catch {
      fail("readiness needs scoped bindings and checks from the current adoption inventory");
    }
  }
  if (value.status !== "PENDING") {
    if (value.status === "ACCEPTED_WITH_LIMITS" && !concrete(value.limits)) fail("accepted limits must be explicit");
    if (value.work != null || value.phase != null) fail("accepted result must not retain unfinished maintenance work");
  } else if (!concrete(value.work) || !["INVENTORY", "REPAIR", "PROOF"].includes(value.phase)) {
    fail("pending adoption needs an existing work key and INVENTORY, REPAIR or PROOF phase");
  } else {
    const matches = leases.filter(([work]) => work === value.work || work.startsWith(`${value.work} `));
    if (matches.length !== 1) fail(`scope ${value.scope} requires routing: work must resolve to one lease`);
    else {
      if (matches[0].length !== 8) fail(`scope ${value.scope} requires routing: lease must retain all eight columns`);
      const [, state, owner, , , , checkpoint] = matches[0];
      if (!concrete(owner)) fail(`scope ${value.scope} requires routing: lease owner is unresolved`);
      if (["CLOSED", "RETURNED", "OUTCOME_UNKNOWN"].includes(state)) {
        fail(`scope ${value.scope} requires routing: ${state} is not continuing adoption`);
      } else if (state === "PREPARED") {
        fail(`scope ${value.scope} requires routing: reserved owner has not started`);
      } else if (state === "WAITING") {
        if (!concrete(checkpoint)) fail(`scope ${value.scope} requires routing: wait has no checkpoint`);
      } else if (!["STARTED", "WORKING"].includes(state)) {
        fail(`scope ${value.scope} requires routing: invalid lease state`);
      }
    }
  }
  if (readiness && issues.length) readiness.dependentDispatch = "WAIT_FOR_APPLICABLE_PROOF";
  return { coverage: issues.length ? "INVALID" : "STRUCTURE_ONLY", value, readiness, issues };
}

// Use actual leases and their existing checkpoint format, not a second queue.
// A due checkpoint asks the manager to review; it never authorizes execution.
function checkPreparationSteps(value, preparation, leases, content, now, areaRoutingRequired = false) {
  const required = ["codeMapped", "modular"].filter(key => !preparation[key]);
  if (!required.length) return [];
  const issues = [];
  const fail = detail => issues.push(`Capability adoption: scope ${value.scope} requires routing: ${detail}`);
  const concrete = v => typeof v === "string" && !!v.trim() && !/[\r\n]|<[^>]*>/.test(v) &&
    !/^(none|unknown|pending|tbd)$/i.test(v.trim());
  const steps = value.steps;
  if (!Array.isArray(steps) || !steps.length) {
    fail("each preparation NO needs an actionable step, not plan links alone");
    return issues;
  }
  const assessment = value.readiness?.architecture;
  const unresolved = areaRoutingRequired ? (assessment?.inventory.areas || []).filter(area => {
    const row = assessment.coverage.find(row => row.area === area);
    return !row || row.access !== "AVAILABLE" || row.modularity !== "ENCAPSULATED" || row.documentation !== "CURRENT";
  }) : [];
  for (const key of required) {
    const count = steps.filter(step => Array.isArray(step?.covers) && step.covers.includes(key)).length;
    if (key === "modular" && unresolved.length) {
      if (!count) fail("modular needs area-scoped preparation steps");
    } else if (count !== 1) {
      fail(`${key} needs exactly one next step`);
    }
  }
  if (areaRoutingRequired) {
    // Coverage lives on existing steps; lease state remains the only progress ledger.
    for (const area of unresolved) {
      const covering = steps.filter(step => Array.isArray(step?.covers) && step.covers.includes("modular") &&
        Array.isArray(step.areas) && step.areas.includes(area));
      if (covering.length !== 1) { fail(`${area}: unresolved area needs exactly one preparation step`); continue; }
      const row = assessment.coverage.find(row => row.area === area);
      if (row && row.followUp !== covering[0].work) fail(`${area}: followUp must name its covering step work`);
    }
  }
  for (const step of steps) {
    if (!step || !Array.isArray(step.covers) || !step.covers.length ||
        step.covers.some(key => !required.includes(key)) || new Set(step.covers).size !== step.covers.length ||
        !concrete(step.work) || !concrete(step.action)) {
      fail("invalid preparation step"); continue;
    }
    if (areaRoutingRequired && (step.covers.includes("modular") && unresolved.length
      ? !Array.isArray(step.areas) || !step.areas.length || new Set(step.areas).size !== step.areas.length ||
        step.areas.some(area => !unresolved.includes(area))
      : step.areas !== undefined)) {
      fail("modular steps must name only their unresolved inventory areas; other steps omit areas"); continue;
    }
    const matches = leases.filter(([work]) => work === step.work || work.startsWith(step.work + " "));
    if (matches.length !== 1 || matches[0].length !== 8) {
      fail("preparation step must resolve to one complete lease"); continue;
    }
    const [, state, owner, , , , checkpointText] = matches[0];
    if (!concrete(owner) || !["STARTED", "WORKING", "WAITING"].includes(state)) {
      fail("preparation step needs actual execution or an explicit wait, not a reserved or finished owner"); continue;
    }
    let checkpoint;
    try { checkpoint = JSON.parse(checkpointText); } catch { /* Report the missing agreed checkpoint below. */ }
    const fields = ["id", "owner", "dueAt", "expected", "receiptId", "authority"];
    if (!checkpoint || fields.some(key => !concrete(checkpoint[key])) ||
        Object.keys(checkpoint).some(key => !fields.includes(key)) ||
        !owner.split(/\s+\/\s+/).includes(checkpoint.owner) ||
        !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/.test(checkpoint.dueAt) ||
        !Number.isFinite(Date.parse(checkpoint.dueAt)) ||
        new Date(checkpoint.dueAt).toISOString().replace(".000Z", "Z") !== checkpoint.dueAt.replace(".000Z", "Z")) {
      fail("preparation lease needs its agreed owner, expected result, authority and finite review checkpoint"); continue;
    }
    if (step.decisionId !== undefined) {
      const attention = (content.match(/^Human attention:.*$/gm) || []);
      const line = attention[0] || "";
      const id = line.match(/\|\s*ID:\s*([^|]+)/)?.[1]?.trim();
      if (state !== "WAITING" || !concrete(step.decisionId) || attention.length !== 1 ||
          !/^Human attention:\s*PENDING\b/.test(line) || id !== step.decisionId ||
          ["Request", "Source", "Resume after"].some(key => !concrete(line.match(new RegExp("\\|\\s*" + key + ":\\s*([^|]+)"))?.[1]?.trim()))) {
        fail("preparation decision must be the actual visible pending human action"); continue;
      }
      // A genuinely unanswered human gate stays quiet. Its source and relevance
      // are reviewed by the manager, not inferred from a timer or unrelated reply.
      continue;
    }
    if (!Number.isFinite(now) || Date.parse(checkpoint.dueAt) <= now) {
      fail("preparation review checkpoint is due; reconcile the step without overriding pauses");
    }
  }
  return issues;
}

// Final decision for the existing Project State transition. A documentary receipt
// and capability readiness are prerequisites, neither alone proves adoption.
export function assessTransition(plan, input, receipt, {graph, audit, integrity, stateSha256} = {}) {
  const r = plan.capabilityReadiness, t = input?.transition, lease = input?.owner;
  const policy = plan.requirements.find(q => q.id === "team-memory")?.reviewRevision;
  const base = {status:"PENDING", executionAuthorized:false, independentWork:"CONTINUE_WITHIN_EXISTING_AUTHORITY",
    assurance:"LOCAL_AUDIT_AND_DECLARED_EVIDENCE", scope:input?.scope ?? null};
  const next = (action, data={}) => ({...base,action,...data});
  const ref = x => roleReference(x) && !/[\r\n]/.test(x) && !/^(?:pass|verified|none|true|false|ok|done|unknown|<.*>)$/i.test(x);
  if (policy!=="routes-and-operations-v2") return next("REVIEW_LEGACY_KIT");
  if (integrity === false) return next("RESTORE_INSTALLATION");
  if (!input || !r) return next("READ_PROJECT_STATE");
  // A return is reviewed by the parent. Never treat a pause, stale lease or
  // an already delivered result as permission to start another worker.
  if (lease) {
    if (lease.scope !== input.scope || !ref(lease.id)) return next("RECONCILE_OWNER");
    if (lease.status === "WAITING") return next(ref(lease.checkpoint) ? "WAIT_OWNER" : "RECONCILE_OWNER");
    if (lease.status === "RETURNED") return next("REVIEW_MAINTENANCE_RETURN");
    if (!["PREPARED","STARTED","WORKING"].includes(lease.status)) return next("RECONCILE_OWNER");
  }
  if (input.boundaryChange && !input.boundaryApproved) return next("PROPOSE_MIGRATION");
  const repair = (reason, data={}) => {
    const action = input.repairAttemptedFor === r.defectKey ? "WAIT_CHECKPOINT" :
      !lease ? "ASSIGN_MAINTENANCE" : lease.status === "PREPARED" ? "START_OWNER" : "REUSE_OWNER";
    return next(action,{reason,defectKey:r.defectKey,...data});
  };
  if (r.inaccessible.length || r.architecture.limits.length) return next("LIMITED_ACCESS");
  if (!input.architecture || r.architecture.gaps.length) return repair("REVIEW_READINESS");
  const areas = input.architecture.inventory.areas;
  if (!Array.isArray(t?.probes) || !t.probes.length) return next("INVENTORY_ROUTES");
  // Compare to independent source coverage, including resources no longer in
  // the graph. The order and shape of claims may never silently shrink scope.
  const checks = [], covered = new Set(), inventory = new Set(areas);
  for (const p of t.probes) {
    if (!p || !inventory.has(p.area) || !ref(p.source) || !ref(p.request) ||
        !Array.isArray(p.required) || !Array.isArray(p.access) || !Array.isArray(p.transfers) ||
        (!p.access.length && !ref(p.noAccess)) || (!p.transfers.length && !ref(p.noTransfer)) ||
        !(p.required.length || p.access.length || p.transfers.length)) return next("INVENTORY_ROUTES");
    covered.add(p.area);
    const {request,required,access,transfers} = p;
    checks.push({request,required,access,transfers});
  }
  if (covered.size!==inventory.size) return next("INVENTORY_ROUTES");
  if (!graph) return next("READ_CURRENT_GRAPH");
  const graphSha256 = createHash("sha256").update(graph).digest("hex");
  const reviewKey = hash({policy,readiness:r.relevantKey,graphSha256,probes:t.probes});
  const proof = t.review;
  const refs = (x,keys) => keys.every(k=>ref(x?.[k]));
  const reviewed = proof?.key===reviewKey && refs(proof,["author","reader","forward","reverse","neighbour"]) &&
    proof.author!==proof.reader && new Set([proof.forward,proof.reverse,proof.neighbour]).size===3 &&
    proof.reader===input.accepted?.acceptedBy;
  // Only the maintainer's explicit assessment can bind the verified source
  // set. Reuse an independently accepted review on unchanged patch inputs.
  const findings = [], access = new Set();
  for (let i=0;i<checks.length;i+=32) {
    const report = audit(graph,{checks:checks.slice(i,i+32)});
    if (!report.checks) return next("CHECK_GRAPH_AND_PROBES");
    for (const row of report.checks) {
      const index=i+row.index;
      const resources=row.accessReview;
      for (const a of resources) access.add(a.anchor);
      if (row.missing.length || row.missed.length || row.broken.length || row.offRoute.length ||
          resources.some(a=>a.state!=="RECHECK_ACCESS") || row.recall!=="RECALL_CANDIDATE" &&
          !(row.recall==="NEEDS_DISCOVERY" && resources.length && report.pointerOnly?.includes(row.index))) {
        findings.push({...row,index});
      }
    }
  }
  if (findings.length) return repair("REPAIR_ROUTES",{findings});
  if (r.gaps.length) return repair("REVIEW_READINESS");
  const keys={reviewKey,graphSha256};
  if (access.size && (!Array.isArray(t.access) || t.access.length!==access.size ||
      [...access].some(anchor=>!t.access.some(x=>x?.anchor===anchor && x.key===reviewKey &&
        refs(x,["owner","evidence"]) && x.status==="RECHECKED"))))
    return next("VERIFY_ACCESS",{...keys,anchors:[...access]});
  if (lease) return next(lease.status==="PREPARED" ? "START_OWNER" : "REUSE_OWNER",keys);
  if (r.status!=="ACCEPTED" || r.dependentDispatch!=="READY") return next(r.action==="REUSE_ACCEPTED" ?
    "REVIEW_LIMITS" : r.action,keys);
  if (!reviewed) return next("INDEPENDENT_REVIEW",keys);
  const use = t.use;
  if (use?.key!==reviewKey || use.kind!=="REAL" || !refs(use,["work","application","verification","continuation"]) ||
      new Set([use.application,use.verification,use.continuation]).size!==3 || !Number.isSafeInteger(use.elapsedMs) || use.elapsedMs<=0 ||
      !(Number.isSafeInteger(use.tokens) && use.tokens>=0 || use.tokens===null && ref(use.unmetered)))
    return next("OBSERVE_NEXT_USE",keys);
  if (use.result!=="PASS") return repair("REVIEW_OBSERVED_FAILURE",keys);
  if (!stateSha256) return next("READ_ACCEPTED_STATE",keys);
  if (!receipt || receipt.stateSha256!==stateSha256 || plan.updateAcceptance?.status!=="DOCUMENTED_COMPLETE" || integrity!==true ||
      receipt?.planId!==plan.id || receipt?.reviewKey!==reviewKey ||
      !["installation","manager","memory","continuation","independence","productive-resumption"].every(id=>
        plan.updateAcceptance.checks.some(c=>c.id===id && c.status==="CONFIRMED" && ref(c.evidence) && ref(c.owner))))
    return next("RECONCILE_RECEIPT",keys);
  // Strings, hashes and even an internally consistent REAL receipt are claims.
  // Never let a workspace choose its own verifier or certify an effect.
  return next("VERIFY_HOST_APPLICATION",{...keys,status:"DECLARED_COMPLETE",claims:hash({proof,use}),binding:hash({
    plan:plan.id,source:plan.sourceRevision,stateSha256,...keys,scope:input.scope,receipt,proof,use
  })});
}

// Only a trusted host calls this API, from its own pinned runtime. The host
// re-derives the decision from current inputs and resolves each event by id in
// its authenticated journal. There is intentionally no CLI flag for this.
export async function verifyAdoptionUse(decision, transition, readEvent) {
  const wait = {...decision,status:"PENDING",action:"VERIFY_HOST_APPLICATION",executionAuthorized:false};
  if (decision?.status!=="DECLARED_COMPLETE" || !/^[a-f0-9]{64}$/.test(decision.binding) ||
      typeof readEvent!=="function") return wait;
  const {review:r,use:u}=transition||{};
  if(!r || !u || r.author===r.reader || hash({proof:r,use:u})!==decision.claims)return wait;
  const observed=new Set();
  const refs=[r.forward,r.reverse,r.neighbour,u.application,u.verification,u.continuation];
  if(new Set(refs).size!==refs.length)return wait;
  let attempt;
  for (const [i,kind] of ["forward","reverse","neighbour","application","verification","continuation"].entries()) {
    let event;
    try{event=await readEvent(refs[i],decision.binding);}catch{return wait;}
    if(!event || event.id!==refs[i] || event.kind!==kind || event.binding!==decision.binding ||
       event.work!==u.work || !roleReference(event.attempt) || (attempt && attempt!==event.attempt) ||
       event.actor!==(i===3?r.author:i===5?event.owner:r.reader) || !roleReference(event.actor) ||
       event.source!=="LIVE" || !roleReference(event.readback) || observed.has(event.readback) ||
       !(i===5?["CONTINUE","WAIT","DONE"].includes(event.result):event.result==="PASS")) return wait;
    observed.add(event.readback);attempt=event.attempt;
  }
  return {...decision,status:"ACCEPTED",action:"REUSE_ACCEPTED",executionAuthorized:false,
    assurance:"HOST_VERIFIED_APPLICATION"};
}

export function planAdoption({ manifest, managedFiles, agentsBlockHash, sourceRevision, previousLock, changelog }) {
  if (!version(manifest.version)) throw new Error("Adoption target version must be semver");
  const target = kitIdentity(manifest, managedFiles, agentsBlockHash);
  const id = hash(target), previous = previousLock?.adoptionPlan;
  const sameTarget = previous?.schema === "vydykhai.adoption-plan.v1" && previous.id === id && stable(previous.target) === stable(target);
  const reviewFromVersion = previous && Object.hasOwn(previous, "reviewFromVersion") ? previous.reviewFromVersion
    : previousLock?.installedVersion === manifest.version ? null : previousLock?.installedVersion ?? null;
  if (reviewFromVersion !== null && !version(reviewFromVersion)) throw new Error("Invalid previous installed version");
  const releases = [...changelog.matchAll(/^## (\d+\.\d+\.\d+(?:-rc\.\d+)?)[^\n]*\n([\s\S]*?)(?=^## |$(?![\s\S]))/gm)]
    .filter(m => compare(m[1], manifest.version) <= 0 && (reviewFromVersion ? compare(m[1], reviewFromVersion) > 0 : true))
    .map(m => ({ version: m[1], path: "docs/COLLABORATION_FRAMEWORK_CHANGELOG.md",
      heading: m[0].split("\n")[0], contentSha256: hash(m[2].trim()) })).sort((a, b) => compare(a.version, b.version));
  const requirements = manifest.adoptionRequirements ?? [{ id: "legacy-release-review", since: manifest.version,
    action: "Review release deltas and existing project-launch/update activation obligations before claiming active use.",
    reuseBy: ["targetBundle", "activeContext"], workflow: "docs/workflows/framework-orchestrator.md" }];
  if (!Array.isArray(requirements) || requirements.some(r => !r || typeof r.id !== "string" || !version(r.since) ||
      typeof r.action !== "string" || typeof r.workflow !== "string" || !Array.isArray(r.reuseBy) || !r.reuseBy.length ||
      r.reuseBy.some(k => typeof k !== "string" || !k))) throw new Error("Invalid adoption requirements");
  if (new Set(requirements.map(r => r.id)).size !== requirements.length) throw new Error("Duplicate adoption requirement");
  return { schema: "vydykhai.adoption-plan.v1", id, target, sourceRevision,
    reviewFromVersion, supersedesPlanId: sameTarget ? previous.supersedesPlanId : previous?.id ?? null, releases,
    releaseCoverage: reviewFromVersion === null ? "UNKNOWN_BASELINE_REVIEW_ALL_DECLARED" : releases.length ? "DECLARED_CHANGELOG_RANGE" : "REVIEW_RELEASE_GAP_OR_SAME_VERSION",
    requirements: requirements.filter(r => compare(r.since, manifest.version) <= 0),
    activeUse: "UNPROVEN_BY_INSTALLER", progressOwner: "Project State",
    next: `Read transition.action from the installed adoption-plan. Never close from DOCUMENTED_COMPLETE alone. Maintenance retains delivery until reviewer receipt or verdict. Active orchestrator: at the safe checkpoint, retrieve the shared project record and apply ${manifest.adoptionRequirements ? "docs/workflows/framework-activation.md" : "docs/workflows/framework-orchestrator.md"} to current Project State. After kit readback, reconcile the open product action and outstanding Returns from that State and its registered inbox, including those received during installation or after a wait. Return any LIMITED continuation row to the active owner on this turn; compare the pre-update work, reconcile its Return or existing acceptance without substituting another task, and preserve pauses. Finish on accepted adoption evidence, not kit readback or dispatch. If genuinely blocked, record the owner, obstacle and next checkpoint; leave adoption open.` };
}
