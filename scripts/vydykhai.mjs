#!/usr/bin/env node

import {deriveMemoryRoute} from "./memory-route.mjs";
import {versionParts,compareVersions} from "./framework-version.mjs";
import {waitForReturn,prepareNativeWait,preflightDispatch,retiredWorkerResume} from "./manager-event-wait.mjs";
import {portableGuard,installOpenHook,foregroundState,preUpdateWork,historicalLocalWork,savedAcceptance} from "./project-guard-open.mjs";
import { createHash, randomUUID } from "node:crypto";
import { execFile, execFileSync, spawnSync } from "node:child_process";
import { promisify } from "node:util";
import { existsSync } from "node:fs";
import {
  copyFile,
  lstat,
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  realpath,
  rename,
  rm,
  stat,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { canonicalJson, compileExecutableBrief, validateApplicationReceipt } from "./memory-brief.mjs";
import { parseContextJson, runContextFile } from "./context-run.mjs";
import { checkWriteCapacity, observeWorkspaceSpace } from "./resource-capacity.mjs";
import { prepareContext } from "./context-prepare.mjs";
import { planAdoption, assessWorkerAdoption, assessCapabilityReadiness, readCapabilityAdoption, kitIdentity, assessUpdateAcceptance } from "./adoption-plan.mjs";
import { classifyCheckpointReviews, compareResourceInventory, validResourceScope } from "./checkpoint-review.mjs";
import { changeBinding, validSurface, publicTransfers, briefTask, guideTask, evaluateCurrentAssignment, evaluateTaskIdentity, evaluateResumeReceipt, evaluateTaskDisposition, evaluateWorkRouting, visibleChatArgs, visibleChatProfile } from "./task-continuity.mjs";
import { readMemoryGraph, memoryStorageCommand } from "./memory-storage.mjs";
import { section, tableRows, bulletFields } from "./artifact-markdown.mjs";
export { evaluateTaskIdentity, evaluateResumeReceipt, evaluateTaskDisposition, evaluateWorkRouting } from "./task-continuity.mjs";
export { checkpointNoticeStillDue } from "./checkpoint-review.mjs";

const SCRIPT_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const LOCK_FILE = ".vydykhai-lock.json";
export async function compileWorker(v,binding,project=SCRIPT_ROOT) {
  const r=evaluateWorkRouting(v,binding);
  if(!r.afterDispatch)return r;
  if(!existsSync(path.join(project,LOCK_FILE)))return {status:"LIMITED",reason:"Dispatch requires the installed project",executionProven:false,replayAuthorized:false};
  return preflightDispatch(project,process.env.VYDYKHAI_SESSION_ID || process.env.CODEX_THREAD_ID,r,{...binding,parse:parseDurableOutboxComment,readContinuation:readProductionContinuation});
}
const AGENTS_START = "<!-- vydykhai:managed:start -->";
const AGENTS_END = "<!-- vydykhai:managed:end -->";
const CANONICAL_UPSTREAM = "https://github.com/vonjor-lab/vydykhai-humans-as-agents.git";
const CANONICAL_RAW = "https://raw.githubusercontent.com/vonjor-lab/vydykhai-humans-as-agents";
const CANONICAL_SOURCE = "https://github.com/vonjor-lab/vydykhai-humans-as-agents";
const FRAMEWORK_CREATOR = "Alexander Rozhnov";
const FRAMEWORK_LICENSE = "PolyForm-Small-Business-1.0.0";
const RETURN_STATUSES = new Set([
  "BLOCKED_BEFORE_START",
  "NEEDS_REBRIEF",
  "CHECKPOINT_READY",
  "ACCEPT",
  "ACCEPT_WITH_FOLLOWUPS",
  "NEEDS_FIXES",
  "BLOCKED",
  "OUTCOME_UNKNOWN",
]);

function usage() {
  return `Vydykhai framework manager

Usage:
  node scripts/vydykhai.mjs install <target-repo> [--force] [--approve-transition <from-version>:<to-version>] [--receipt <transition-export.json>]
  node scripts/vydykhai.mjs doctor [target-repo] [--offline] [--graph <graph> [--mode review [--cursor <next>]]] [--accepted-base <commit-id|refs/...>] [--receipt <transition-export.json>] [--input <resource-exports.json>] [--json]
  node scripts/vydykhai.mjs action-receipt --input <resume-receipt.json>
  node scripts/vydykhai.mjs action-receipt --worker-spawn [--receipt <accepted-launch.json>] [--activity <host-evidence.json>]   (format: --worker-spawn --help)
  node scripts/vydykhai.mjs action-receipt --visible-chat-args   (format authorized visible chat call from stdin; --help)
  node scripts/vydykhai.mjs context-run --native-wait <receipt-id> <target> [<target> ...]
  node scripts/vydykhai.mjs context-run --native-wait --dispatch   (host binding JSON on stdin)
  node scripts/vydykhai.mjs action-receipt --input <return-application.json> --receipt <current-authority.json> --state <state.md> --graph <graph.md> --outbox <outbox.md> [--candidate <new-file> | --expect-state-sha <candidate-sha>]
  node scripts/vydykhai.mjs action-receipt --input <return-application.json> --host <trusted-host.mjs>
    Bound review: --receipt (or host readCurrent().currentAuthority) adds review:
    {claim:{owner,receipt,targets,reviewDispatch:{receipt,actor}},candidate,sourceSha256,verdictSha256}
    The host authenticates the original native claim and reviewer verdict. Use the review Return block SHA
    from the durable outbox parser and SHA-256 of the canonical verdict JSON. Hashes do not prove authorship.
    Parent ACCEPT requires an exact git:<commit> or sha256:<artifact> candidate in the parent Return,
    verdict.finalReturnSha256 from that Return block, and verdict.effectsSha256 from canonical JSON
    of assignment.effects (null if absent). For affected resources bind resourcesSha256 to canonical JSON of currentAuthority.resources.
  node scripts/vydykhai.mjs action-receipt --input <active-work.json> --state <prior.md> --graph <graph.md> --outbox <outbox.md> --receipt <native-evidence.json> --candidate <candidate.md>
  node scripts/vydykhai.mjs action-receipt --input <active-work-restore.json> --state <latest.md> --receipt <historical-accepted.md> --graph <graph.md> --outbox <outbox.md> --candidate <restored.md>
  node scripts/vydykhai.mjs action-receipt --input <observed-correction.json> --state <ready.md> --graph <graph.md> --outbox <outbox.md> --receipt <authority.json> --expect-state-sha <ready-sha256> --candidate <working.md>
  node scripts/vydykhai.mjs control-activate --runtime-source <trusted-source> --input <private-request.json>
  node scripts/vydykhai.mjs control-check --state <project-state.md> --graph <project-memory-graph.md> [--outbox <durable-outbox.md>] [--expect-state-sha <sha256>] [--expect-graph-sha <sha256>] [--json]
  node scripts/vydykhai.mjs guard-check --state <project-state.md> --graph <project-memory-graph.md> [--outbox <durable-outbox.md>] [--activity <fresh-observation.json>] [--accepted-incident <semantic-id>] [--woken-incident <semantic-id>] [--repair-incident <semantic-id> --repair-attempts <count>] [--json]
  node scripts/vydykhai.mjs guard-check --mode checkpoints --state <project-state.md> --graph <project-memory-graph.md> --outbox <durable-outbox.md> [--woken-incident <id> --notice-at <UTC-time> | --uncertain-incident <id>] [--accepted-incident <id>] [--json]
  node scripts/vydykhai.mjs memory-brief-compile --input <brief-input.json>
  node scripts/vydykhai.mjs guard-foreground [target] [--state <authoritative-github-issue-url>] [--expect-work <current-work-key>] [--receipt <update-acceptance.json>]
  node scripts/vydykhai.mjs memory-brief-validate --envelope <brief-envelope.json> --receipt <application-receipt.json>
  node scripts/vydykhai.mjs memory-storage plan --input <current-graph> --candidate <next-graph> --limit <number|unknown> --unit <utf8-bytes|unicode-points|utf16-units>
  node scripts/vydykhai.mjs memory-storage pack --input <graph> --output <new-directory> --part-bytes <number>
  node scripts/vydykhai.mjs action-receipt --input <task-disposition.json> [--brief] [--graph <current-graph>] [--receipt <independent-evidence.json>]
  node scripts/vydykhai.mjs memory-recall --audit --graph <graph-or-storage-manifest> [--candidate <new-private-file> | --against <reviewed-copy>]  # JSON checks or source ranges on stdin
  node scripts/vydykhai.mjs memory-recall [--map [--target <approved-path>]] [--impact] --graph <graph-or-storage-manifest> --request <ordinary-request> [--scope <ids>] [--cursor <page.next>]
  node scripts/vydykhai.mjs context-run --input <context-request.json>
  node scripts/vydykhai.mjs context-run --wait-for <expected-return-id> [--dispatch]
  node scripts/vydykhai.mjs adoption-step [--stdin | --begin STATE WORK GRAPH SOURCE...]
  node scripts/vydykhai.mjs adoption-plan [target] [--worker <worker-repo> [--accepted-base <commit-id>]] [--input <readiness-snapshot.json> | --state <state.md>] [--graph <graph-or-storage-manifest>] [--receipt <transition-export.json>] --json
  node scripts/vydykhai.mjs work --focus | --hygiene  (read-only, JSON on stdin)
  node scripts/vydykhai.mjs work --output <prepared-dir> --worker <id> [--reply <binding>]  (reply lines on stdin)
  node scripts/vydykhai.mjs context-prepare <plan|confirm|brief|read|ack|bind> --output <task-local-dir> ...
  node scripts/vydykhai.mjs context-prepare estimate --input <cost-estimate.json>
  node scripts/vydykhai.mjs context-prepare measure --input <actual-context-usage.json>
  node scripts/vydykhai.mjs update [target-repo] [--from <framework-repo>] [--force] [--approve-transition <from-version>:<to-version>]
    Recovery only: --pre-update-commit <full SHA of owner-verified authoritative local State immediately before the pending update>

Major changes and downgrades require explicit human approval of the exact pair.
For update, --approve-transition also requires --from. --force only resolves file conflicts.
`;
}

function parseArgs(argv) {
  const positionals = [];
  const flags = {
    force: false,
    offline: false,
    json: false,
    from: null,
    approveTransition: null,
    state: null,
    graph: null,
    outbox: null,
    activity: null,
    acceptedIncident: null,
    wokenIncident: null,
    repairIncident: null,
    repairAttempts: null,
    expectStateSha: null,
    expectGraphSha: null,
    input: null,
    host: null,
    candidate: null,
    envelope: null,
    receipt: null,
    acceptedBase: null,
    worker: null,
    mode: null,
    uncertainIncident: null,
    noticeAt: null,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const value = argv[i];
    if(value==='--pre-update-commit'){
      if(flags.preUpdateCommit || !/^[a-f0-9]{40}$/.test(argv[i+1]||''))throw Error('expected full pre-update commit SHA');
      flags.preUpdateCommit=argv[++i];continue;
    }
    if (value === "--expect-work") {
      if(flags.expectWork!==undefined || !argv[i+1] || argv[i+1].startsWith('--')) throw Error('--expect-work requires one work key');
      flags.expectWork=argv[++i]; continue;
    }
    if (value === "--brief") { flags.brief = true; continue; }
    if (value === "--worker-spawn") { flags.codexSpawn = true; continue; }
    if (value === "--worker-resume") { flags.workerResume = true; continue; }
    if (value === "--guard-background-approved" || value === "--guard-background-declined") {
      if(flags.guardDecision)throw Error("Conflicting background decisions");
      flags.guardDecision=value.endsWith("-approved")?"APPROVED":"DECLINED";
    } else if (value === "--force") flags.force = true;
    else if (value === "--offline") flags.offline = true;
    else if (value === "--json") flags.json = true;
    else if (value === "--accepted-base") {
      if (flags.acceptedBase !== null) throw new Error("Duplicate --accepted-base");
      const selector = argv[++i];
      if (!selector || selector.startsWith("-")) throw new Error("--accepted-base requires a commit ID or full ref");
      flags.acceptedBase = selector;
    }
    else if (value === "--approve-transition") {
      if (flags.approveTransition !== null) throw new Error("Duplicate --approve-transition");
      const pair = argv[++i]?.split(":");
      if (!pair || pair.length !== 2) throw new Error("--approve-transition requires <from-version>:<to-version>");
      pair.forEach(versionParts);
      flags.approveTransition = pair.join(":");
    } else if (value === "--from") {
      flags.from = argv[i + 1];
      i += 1;
      if (!flags.from) throw new Error("--from requires a framework repository path");
    } else if (
      ["--cursor", "--state", "--graph", "--outbox", "--activity", "--accepted-incident", "--woken-incident", "--repair-incident", "--repair-attempts", "--expect-state-sha", "--expect-graph-sha", "--input", "--host", "--candidate", "--envelope", "--receipt", "--worker", "--mode", "--uncertain-incident", "--notice-at"].includes(
        value,
      )
    ) {
      const key = {
        "--cursor": "cursor",
        "--state": "state",
        "--graph": "graph",
        "--outbox": "outbox",
        "--activity": "activity",
        "--accepted-incident": "acceptedIncident",
        "--woken-incident": "wokenIncident",
        "--repair-incident": "repairIncident",
        "--repair-attempts": "repairAttempts",
        "--expect-state-sha": "expectStateSha",
        "--expect-graph-sha": "expectGraphSha",
        "--input": "input",
        "--host": "host",
        "--candidate": "candidate",
        "--worker": "worker",
        "--envelope": "envelope",
        "--receipt": "receipt",
        "--mode": "mode",
        "--uncertain-incident": "uncertainIncident",
        "--notice-at": "noticeAt",
      }[value];
      flags[key] = argv[i + 1];
      i += 1;
      if (!flags[key]) throw new Error(`${value} requires a value`);
    } else if (value.startsWith("--")) {
      throw new Error(`Unknown option: ${value}`);
    } else {
      positionals.push(value);
    }
  }

  return { positionals, flags };
}

function normalizeManagedPath(value) {
  const normalized = value.replaceAll("\\", "/");
  if (!normalized || normalized.startsWith("/") || normalized.split("/").includes("..")) {
    throw new Error(`Unsafe managed path: ${value}`);
  }
  return normalized;
}

async function readJson(file) {
  return JSON.parse(await readFile(file, "utf8"));
}

function updateChannel(version) {
  const major = versionParts(version)[0];
  // Never follow remote HEAD for an installed 2.x kit or opt a 1.x kit into 2.x.
  const branch = major === 1 ? "main" : major === 2 ? "release/2.x" : null;
  if (!branch) throw new Error(`Unsupported framework update major: ${major}`);
  return { major, branch, manifestUrl: `${CANONICAL_RAW}/${branch}/vydykhai.json` };
}

function assertInstalledIdentity(manifest, lock) {
  versionParts(manifest?.version);
  versionParts(lock?.installedVersion);
  if (manifest.schemaVersion !== 1 || manifest.name !== "vydykhai" || manifest.canonicalSource !== CANONICAL_SOURCE ||
      lock.schemaVersion !== 1 || lock.framework !== manifest.name || lock.canonicalSource !== CANONICAL_SOURCE ||
      lock.installedVersion !== manifest.version || !lock.managedFiles || typeof lock.managedFiles !== "object" ||
      Array.isArray(lock.managedFiles)) throw new Error("Installed framework identity conflict");
}

async function installedIdentity(root) {
  for (const file of ["vydykhai.json", LOCK_FILE]) await assertNoTargetSymlink(root, file);
  const manifestFile = path.join(root, "vydykhai.json");
  const hasManifest = existsSync(manifestFile), hasLock = existsSync(path.join(root, LOCK_FILE));
  if (!hasManifest && !hasLock) return null;
  if (!hasManifest || !hasLock) throw new Error("Incomplete installed framework identity");
  const bytes = await readFile(manifestFile), manifest = JSON.parse(bytes), lock = await loadLock(root);
  assertInstalledIdentity(manifest, lock);
  if (sha256(bytes) !== lock.managedFiles["vydykhai.json"]) throw new Error("Installed framework manifest differs from lock");
  return { manifest, lock };
}

async function loadManifest(root) {
  const file = path.join(root, "vydykhai.json");
  if (!existsSync(file)) throw new Error(`Missing framework manifest: ${file}`);
  const manifest = await readJson(file);
  versionParts(manifest?.version);
  if (manifest.schemaVersion !== 1 || !manifest.version || !Array.isArray(manifest.managedPaths)) {
    throw new Error(`Invalid framework manifest: ${file}`);
  }
  if (manifest.name !== "vydykhai") throw new Error(`Unexpected framework name in ${file}`);
  if (manifest.creator?.name !== FRAMEWORK_CREATOR) throw new Error(`Invalid framework creator in ${file}`);
  if (manifest.license !== FRAMEWORK_LICENSE) throw new Error(`Invalid framework license in ${file}`);
  if (manifest.canonicalSource !== CANONICAL_SOURCE) throw new Error(`Invalid canonical source in ${file}`);
  if (!String(manifest.requiredNotice || "").startsWith("Required Notice:")) {
    throw new Error(`Invalid required notice in ${file}`);
  }
  if (
    manifest.defaultAgentProfile?.modelPolicy !== "latest-available-flagship" ||
    manifest.defaultAgentProfile?.reasoningPolicy !== "deepest-bounded" ||
    manifest.defaultAgentProfile?.reasoningEffort !== "xhigh"
  ) {
    throw new Error(`Invalid default agent profile in ${file}`);
  }
  const routing = manifest.agentRoutingPolicy;
  // Older installers require the legacy profile fields; effortPolicy overrides them.
  if (routing?.effortPolicy !== undefined) {
    const { orchestrator: control, discovery } = routing.effortPolicy || {};
    if (control?.default !== "low" || control?.recovery !== "high" ||
        control?.escalateWhen !== "control-failure-after-one-targeted-correction" ||
        control?.restoreWhen !== "verified-recovery-at-safe-boundary" ||
        control?.onUnresolved !== "existing-blocker-or-confirmed-rotation" || discovery?.default !== "high") {
      throw new Error(`Invalid bounded effort policy in ${file}`);
    }
  }
  if (
    routing?.policy !== "role-routed" ||
    routing?.modelPolicy !== "latest-available-flagship" ||
    routing?.profiles?.orchestrator?.reasoningPolicy !== "maximum-available" ||
    routing?.profiles?.orchestrator?.preferredEffortWhenAvailable !== "ultra" ||
    routing?.profiles?.discovery?.reasoningPolicy !== "deep-bounded" ||
    routing?.profiles?.discovery?.preferredEffortWhenAvailable !== "xhigh" ||
    routing?.profiles?.execution?.reasoningPolicy !== "efficient-bounded" ||
    routing?.profiles?.execution?.preferredEffortWhenAvailable !== "low"
  ) {
    throw new Error(`Invalid agent routing policy in ${file}`);
  }
  if (routing.selectionPolicy !== undefined) {
    const profiles = routing.profiles;
    if (routing.selectionPolicy !== "capability-and-cost" || ["orchestrator", "discovery"].some(role => profiles[role]?.modelPolicy !== "latest-available-flagship") ||
        ["preparation", "execution"].some(role => profiles[role]?.modelPolicy !== "lowest-proven-capable" ||
          profiles[role]?.fallback !== "latest-available-flagship") ||
        profiles.preparation.reasoningPolicy !== "retrieval-bounded" ||
        profiles.preparation.preferredEffortWhenAvailable !== "low" || profiles.preparation.adoption !== "opt-in") {
      throw new Error(`Invalid capability-based agent routing policy in ${file}`);
    }
  }
  if (
    manifest.orchestratorAdvisoryPolicy &&
    (manifest.orchestratorAdvisoryPolicy.policy !== "control-only-advisory" ||
      manifest.orchestratorAdvisoryPolicy.guardSignal !== "unowned-project-work")
  ) {
    throw new Error(`Invalid orchestrator advisory policy in ${file}`);
  }
  if (
    manifest.controlLoopPolicy &&
    (manifest.controlLoopPolicy.policy !== "single-ledger-anomaly-escalation" ||
      manifest.controlLoopPolicy.projectStateVersion !== 2 ||
      manifest.controlLoopPolicy.routineTransition !== "deterministic-validate-publish-readback" ||
      manifest.controlLoopPolicy.governorScope !== "semantic-anomalies-only")
  ) {
    throw new Error(`Invalid control loop policy in ${file}`);
  }
  if (
    manifest.controlStatePublicationPolicy &&
    (manifest.controlStatePublicationPolicy.policy !== "validate-publish-readback-or-restore" ||
      manifest.controlStatePublicationPolicy.failedWriteState !== "never-current")
  ) {
    throw new Error(`Invalid control state publication policy in ${file}`);
  }
  if (
    manifest.projectGuardPolicy &&
    (manifest.projectGuardPolicy.policy !== "external-event-and-schedule" ||
      manifest.projectGuardPolicy.healthyPath !== "deterministic-no-model" ||
      manifest.projectGuardPolicy.anomalyProfile !== "maximum-available" ||
      manifest.projectGuardPolicy.maxAutomaticRepairsPerIncident !== 1 ||
      manifest.projectGuardPolicy.repeatedRepairAction !== "control-degraded" ||
      manifest.projectGuardPolicy.lockPolicy?.evaluator !== "scripts/vydykhai.mjs#evaluateGuardLock" ||
      manifest.projectGuardPolicy.lockPolicy?.sameHostStaleAfterSeconds !== 120 ||
      manifest.projectGuardPolicy.lockPolicy?.recovery !== "quarantine-then-recheck-never-replay" ||
      manifest.projectGuardPolicy.lockPolicy?.unknownExternalOutcome !== "block" ||
      manifest.projectGuardPolicy.staleServiceContextAction !== "one-observable-start-check-then-fresh-bounded-owner" ||
      manifest.projectGuardPolicy.verificationShell !== "preserve-command-exit-status" ||
      (manifest.projectGuardPolicy.incidentIdentity &&
        manifest.projectGuardPolicy.incidentIdentity !== "semantic-condition-set"))
  ) {
    throw new Error(`Invalid project guard policy in ${file}`);
  }
  if (
    manifest.humanAttentionPolicy &&
    (manifest.humanAttentionPolicy.policy !== "durable-single-manager-attention" ||
      manifest.humanAttentionPolicy.unchangedGuardAction !== "silent" ||
      manifest.humanAttentionPolicy.completion !== "restore-or-explicitly-supersede" ||
      manifest.humanAttentionPolicy.orchestratorAvailability !== "release-after-observable-dispatch")
  ) {
    throw new Error(`Invalid human attention policy in ${file}`);
  }
  if (manifest.executionLeasePolicy?.policy && manifest.executionLeasePolicy.policy !== "one-work-one-owning-context") {
    throw new Error(`Invalid execution lease policy in ${file}`);
  }
  if (manifest.continuationPolicy &&
      (manifest.continuationPolicy.policy !== "evidence-backed-next-action" ||
       manifest.continuationPolicy.activityMaxAgeSeconds !== 300 ||
       manifest.continuationPolicy.bindingIdentity !== "semantic-owner-state-excluding-receipt-prose")) {
    throw new Error(`Invalid continuation policy in ${file}`);
  }
  if (
    manifest.taskReturnPolicy?.policy &&
    (manifest.taskReturnPolicy.policy !== "durable-outbox-native-wakeup" ||
      manifest.taskReturnPolicy.terminalReceipt !== "return-sync" ||
      manifest.taskReturnPolicy.actionReceiptSubstitutes !== false ||
      manifest.taskReturnPolicy.nativeWakeup !== "required-attempt" ||
      manifest.taskReturnPolicy.nativeThreadRead !== "non-authoritative" ||
      manifest.taskReturnPolicy.guardFallback !== "discover-unrouted-durable-return" ||
      manifest.taskReturnPolicy.writer !== "scripts/vydykhai.mjs#createReturnSync+createReturnRoute" ||
      manifest.taskReturnPolicy.readerCompatibility !== "bounded-legacy-field-and-status-normalization" ||
      manifest.taskReturnPolicy.adapterParser !== "scripts/vydykhai.mjs#parseDurableOutboxComment" ||
      (manifest.taskReturnPolicy.machineFormat &&
        manifest.taskReturnPolicy.machineFormat !== "marked-return-sync-and-route-v1"))
  ) {
    throw new Error(`Invalid task return policy in ${file}`);
  }
  if (manifest.rotationPolicy?.policy && manifest.rotationPolicy.policy !== "independent-health-gated") {
    throw new Error(`Invalid rotation policy in ${file}`);
  }
  if (manifest.memoryPolicy?.executableBriefPolicy &&
      (manifest.memoryPolicy.executableBriefPolicy.schema !== "memory.executable-brief.v1" ||
       manifest.memoryPolicy.executableBriefPolicy.applicationReceiptSchema !== "memory.application-receipt.v1" ||
       manifest.memoryPolicy.executableBriefPolicy.compiler !== "scripts/memory-brief.mjs#compileExecutableBrief" ||
       manifest.memoryPolicy.executableBriefPolicy.validator !== "scripts/memory-brief.mjs#validateApplicationReceipt" ||
       manifest.memoryPolicy.executableBriefPolicy.useWhen !== "non-factorable-obligations-only" ||
       manifest.memoryPolicy.executableBriefPolicy.ordinaryMemory !== "advisory-prose" ||
       manifest.memoryPolicy.executableBriefPolicy.applicationReceipt !== "required-before-claim")) {
    throw new Error(`Invalid executable memory brief policy in ${file}`);
  }
  manifest.managedPaths = manifest.managedPaths.map(normalizeManagedPath);
  return manifest;
}

async function listFiles(root, relativePath) {
  const absolute = path.join(root, relativePath);
  const info = await stat(absolute);
  if (info.isFile()) return [relativePath];
  if (!info.isDirectory()) throw new Error(`Managed path is not a file or directory: ${relativePath}`);

  const files = [];
  const entries = await readdir(absolute, { withFileTypes: true });
  entries.sort((a, b) => a.name.localeCompare(b.name));
  for (const entry of entries) {
    if (entry.name === ".DS_Store") continue;
    const child = path.posix.join(relativePath, entry.name);
    if (entry.isDirectory()) files.push(...(await listFiles(root, child)));
    else if (entry.isFile()) files.push(child);
    else throw new Error(`Managed symlinks or special files are not supported: ${child}`);
  }
  return files;
}

async function managedFiles(root, manifest) {
  const files = [];
  for (const managedPath of manifest.managedPaths) {
    const absolute = path.join(root, managedPath);
    if (!existsSync(absolute)) throw new Error(`Manifest path does not exist: ${managedPath}`);
    files.push(...(await listFiles(root, managedPath)));
  }
  return [...new Set(files)].sort();
}

function sha256(content) {
  return createHash("sha256").update(content).digest("hex");
}

async function hashFile(file) {
  return sha256(await readFile(file));
}

async function assertNoTargetSymlink(targetRoot, relativePath) {
  const parts = normalizeManagedPath(relativePath).split("/");
  let current = targetRoot;
  for (const part of parts) {
    current = path.join(current, part);
    if (!existsSync(current)) continue;
    const info = await lstat(current);
    if (info.isSymbolicLink()) {
      throw new Error(`Refusing to write through target symlink: ${path.relative(targetRoot, current)}`);
    }
  }
}

async function sourceRevision(root) {
  try {
    return execFileSync("git", ["-C", root, "rev-parse", "HEAD"], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
  } catch {
    return "unknown";
  }
}

async function agentsBlock(sourceRoot) {
  const core = (await readFile(path.join(sourceRoot, "docs/AGENTS_CORE.md"), "utf8")).trim();
  return `${AGENTS_START}\n${core}\n${AGENTS_END}`;
}

function extractAgentsBlock(content) {
  const start = content.indexOf(AGENTS_START);
  const end = content.indexOf(AGENTS_END);
  if (start === -1 && end === -1) return null;
  if (start === -1 || end === -1 || end < start) throw new Error("AGENTS.md has a broken Vydykhai managed block");
  return content.slice(start, end + AGENTS_END.length);
}

function replaceAgentsBlock(content, block) {
  const current = extractAgentsBlock(content);
  if (!current) return `${content.trimEnd()}${content.trim() ? "\n\n" : ""}${block}\n`;
  return `${content.slice(0, content.indexOf(current))}${block}${content.slice(content.indexOf(current) + current.length)}`;
}

async function loadLock(targetRoot) {
  const file = path.join(targetRoot, LOCK_FILE);
  if (!existsSync(file)) return null;
  return readJson(file);
}

async function observedKit(root) {
  for (const file of ["vydykhai.json", LOCK_FILE, "AGENTS.md"]) await assertNoTargetSymlink(root, file);
  // An old kit need not declare today's policies. Its observed ownership and
  // hashes are enough to compare it; loading current-only policy validation is not.
  const manifest = await readJson(path.join(root, "vydykhai.json")), lock = await loadLock(root);
  if (manifest.schemaVersion !== 1 || manifest.name !== "vydykhai" || !/^\d+\.\d+\.\d+$/.test(manifest.version || "") ||
      !Array.isArray(manifest.managedPaths) || !manifest.managedPaths.length) throw new Error("KIT_MANIFEST_INVALID");
  if (!lock || lock.installedVersion !== manifest.version || !lock.managedFiles || Array.isArray(lock.managedFiles)) throw new Error("KIT_LOCK_MISMATCH");
  const declared = manifest.managedPaths.map(normalizeManagedPath), files = Object.keys(lock.managedFiles).sort();
  if (!["vydykhai.json", "docs/AGENTS_CORE.md", "scripts/vydykhai.mjs"].every(file => files.includes(file))) throw new Error("KIT_FILE_SET_MISMATCH");
  for (const relative of declared) {
    await assertNoTargetSymlink(root, relative);
    if ((await lstat(path.join(root, relative))).isFile() && !files.includes(relative)) throw new Error("KIT_FILE_SET_MISMATCH");
  }
  const hashes = {};
  for (const file of files) {
    const relative = normalizeManagedPath(file);
    if (!declared.some(p => relative === p || relative.startsWith(p + "/"))) throw new Error("KIT_FILE_SET_MISMATCH");
    await assertNoTargetSymlink(root, file);
    hashes[file] = await hashFile(path.join(root, file));
    if (hashes[file] !== lock.managedFiles[file]) throw new Error("MANAGED_FILES_CHANGED");
  }
  const block = extractAgentsBlock(await readFile(path.join(root, "AGENTS.md"), "utf8"));
  if (!block || sha256(block) !== lock.agentsBlockHash || block !== await agentsBlock(root)) throw new Error("MANAGED_CORE_CHANGED");
  return kitIdentity(manifest, hashes, sha256(block));
}

export async function checkWorkerAdoption(targetRoot, workerRoot, acceptedBase = null) {
  const result = { target: null, worker: null, checkout: null, readOnly: true, activeUse: "UNPROVEN_BY_KIT_CHECK" };
  const failed = (reason, error) => ({ ...result, status: "BLOCKED", reason,
    detail: ["KIT_MANIFEST_INVALID", "KIT_LOCK_MISMATCH", "KIT_FILE_SET_MISMATCH", "MANAGED_FILES_CHANGED", "MANAGED_CORE_CHANGED"].includes(error.message)
      ? error.message : "KIT_UNAVAILABLE_OR_UNSAFE" });
  try { targetRoot = await realpath(targetRoot); result.target = await observedKit(targetRoot); }
  catch (error) { return failed("TARGET_KIT_INVALID", error); }
  try { workerRoot = await realpath(workerRoot); }
  catch { return { ...result, status: "LIMITED", reason: "WORKER_UNAVAILABLE" }; }
  try { result.worker = await observedKit(workerRoot); }
  catch (error) { return failed("WORKER_KIT_INVALID", error); }
  const checkout = async () => {
    const git = async args => (await branchGit(workerRoot, args)).output.trim();
    const repository = await realpath(await git(["rev-parse", "--show-toplevel"]));
    if (repository !== workerRoot) throw new Error("WORKER_NOT_REPOSITORY_ROOT");
    const head = await git(["rev-parse", "HEAD"]), branch = await git(["rev-parse", "--abbrev-ref", "HEAD"]);
    return { workspace: workerRoot, head, branch };
  };
  try { result.checkout = await checkout(); }
  catch { return { ...result, status: "LIMITED", reason: "CHECKOUT_IDENTITY_UNAVAILABLE" }; }
  const kit = assessWorkerAdoption(result.target, result.worker);
  if (acceptedBase !== null && !shaPattern.test(acceptedBase)) throw new Error("Worker comparison requires an exact accepted commit ID");
  if (acceptedBase !== null && kit.status === "KIT_MATCH") {
    try {
      if ((await branchGit(workerRoot, ["rev-parse", "--verify", acceptedBase + "^{commit}"])).output.trim() !== acceptedBase)
        throw new Error("Not an exact commit ID");
      const { code } = await branchGit(workerRoot, ["merge-base", "--is-ancestor", acceptedBase, result.checkout.head], [0, 1]);
      if (code && (await branchGit(workerRoot, ["rev-parse", "--is-shallow-repository"])).output.trim() !== "false")
        throw new Error("Incomplete history");
      result.acceptedBase = acceptedBase;
      if (code) return { ...result, status: "REVIEW_REQUIRED", reason: "WORKER_BASE_NOT_INCORPORATED" };
    } catch { return { ...result, status: "LIMITED", reason: "WORKER_BASE_UNVERIFIED" }; }
  }
  // Reconcile after reading checkout identity; never certify a kit changed during this check.
  try {
    if (JSON.stringify(await observedKit(targetRoot)) !== JSON.stringify(result.target)) throw new Error("MANAGED_FILES_CHANGED");
    if (JSON.stringify(await observedKit(workerRoot)) !== JSON.stringify(result.worker)) throw new Error("MANAGED_FILES_CHANGED");
  } catch (error) { return failed("KIT_CHANGED_DURING_CHECK", error); }
  try {
    if (JSON.stringify(await checkout()) !== JSON.stringify(result.checkout)) throw new Error("CHECKOUT_CHANGED");
  } catch { return { ...result, status: "LIMITED", reason: "CHECKOUT_CHANGED_DURING_CHECK" }; }
  return { ...result, ...kit };
}

async function installFrom(sourceRoot, targetRoot, { force = false, approveTransition = null, automaticMajor = null, preUpdateCommit } = {},receipt) {
  const sourceReal = await realpath(sourceRoot);
  const targetReal = await realpath(targetRoot);
  if (sourceReal === targetReal) throw new Error("Refusing to install the framework into its canonical source repository");

  const manifest = await loadManifest(sourceRoot);
  const channel = updateChannel(manifest.version);
  const installed = await installedIdentity(targetRoot);
  const oldLock = installed?.lock || null;
  const previousVersion = installed?.manifest.version;
  if (automaticMajor !== null && channel.major !== automaticMajor) throw new Error("Upstream framework channel major mismatch");
  const pair = previousVersion ? `${previousVersion}:${manifest.version}` : null;
  if (approveTransition !== null && approveTransition !== pair) throw new Error("Transition approval does not match installed/source versions");
  if (previousVersion && (versionParts(previousVersion)[0] !== channel.major || compareVersions(manifest.version, previousVersion) < 0) &&
      approveTransition !== pair) throw new Error(`Framework transition requires explicit human approval: --approve-transition ${pair}`);
  const files = await managedFiles(sourceRoot, manifest);
  const newHashes = {};
  const conflicts = [];

  for (const relative of files) {
    const sourceFile = path.join(sourceRoot, relative);
    const targetFile = path.join(targetRoot, relative);
    await assertNoTargetSymlink(targetRoot, relative);
    const nextHash = await hashFile(sourceFile);
    newHashes[relative] = nextHash;

    if (!existsSync(targetFile)) continue;
    const currentHash = await hashFile(targetFile);
    const previousHash = oldLock?.managedFiles?.[relative];
    const locallyChanged = previousHash ? currentHash !== previousHash : currentHash !== nextHash;
    if (locallyChanged && currentHash !== nextHash) conflicts.push(relative);
  }

  const staleFiles = [];
  for (const [relative, previousHash] of Object.entries(oldLock?.managedFiles || {})) {
    if (relative in newHashes) continue;
    const targetFile = path.join(targetRoot, relative);
    if (!existsSync(targetFile)) continue;
    const currentHash = await hashFile(targetFile);
    if (currentHash !== previousHash) conflicts.push(`${relative} (removed upstream, modified locally)`);
    else staleFiles.push(relative);
  }

  const targetAgents = path.join(targetRoot, "AGENTS.md");
  await assertNoTargetSymlink(targetRoot, "AGENTS.md");
  const currentAgents = existsSync(targetAgents) ? await readFile(targetAgents, "utf8") : "";
  const nextBlock = await agentsBlock(sourceRoot);
  await assertNoTargetSymlink(targetRoot, LOCK_FILE);
  const revision = await sourceRevision(sourceRoot);
  const adoptionPlan = planAdoption({ manifest, managedFiles: newHashes, agentsBlockHash: sha256(nextBlock),
    sourceRevision: revision, previousLock: oldLock,
    changelog: await readFile(path.join(sourceRoot, "docs/COLLABORATION_FRAMEWORK_CHANGELOG.md"), "utf8").catch(e => {
      if (e.code === "ENOENT") return ""; throw e;
    }) });
  const currentBlock = extractAgentsBlock(currentAgents);
  if (currentBlock) {
    const previousBlockHash = oldLock?.agentsBlockHash;
    const currentBlockHash = sha256(currentBlock);
    if (previousBlockHash && currentBlockHash !== previousBlockHash && currentBlock !== nextBlock) {
      conflicts.push("AGENTS.md managed block");
    } else if (!previousBlockHash && currentBlock !== nextBlock) {
      conflicts.push("AGENTS.md managed block");
    }
  }

  if (conflicts.length && !force) {
    throw new Error(`Refusing to overwrite locally modified framework files:\n- ${conflicts.join("\n- ")}\nReview them or rerun with --force.`);
  }

  if(oldLock?.ownerHandoff && receipt===undefined)receipt=await savedAcceptance(targetReal);
  const pending=oldLock?.ownerHandoff && assessUpdateAcceptance({version:oldLock.installedVersion,
    sourceRevision:oldLock.sourceRevision,workspace:targetReal,ownerHandoff:oldLock.ownerHandoff},receipt)
    .checks.find(c=>c.id==="continuation").reason==="OWNER_HANDOFF_PENDING";
  const before=!pending && manifest.projectGuardPolicy?await preUpdateWork(targetReal,process.env.CODEX_THREAD_ID,readProductionContinuation):null;
  let retained=oldLock?.ownerHandoff;
  const githubBound=manifest.projectGuardPolicy && await lstat(path.join(targetReal,'.vydykhai/guard-state-source.json')).catch(e=>{
    if(e.code!=='ENOENT')throw e;
  });
  if(githubBound && ((!pending && !before) || preUpdateCommit))
    throw Error('Authoritative GitHub pre-update work required; local history is not a substitute');
  if(preUpdateCommit){
    if(!pending || retained.before!==null)throw Error('Recovery requires a pending handoff with unknown prior work');
    const git=(...args)=>execFileSync('git',['-C',targetReal,...args],{encoding:'utf8',timeout:5000});
    git('merge-base','--is-ancestor',preUpdateCommit,'HEAD');
    if(git('rev-parse','--show-toplevel').trim()!==targetReal ||
       git('ls-tree',preUpdateCommit,'--','.vydykhai/guard-state-source.json').trim() ||
       !/^100644 blob /.test(git('ls-tree',preUpdateCommit,'--','PROJECT_STATE.md')))
      throw Error('Recovery requires historical local State at the project root');
    if(git('ls-tree',preUpdateCommit,'--','.vydykhai-lock.json').trim() &&
       JSON.parse(git('show',preUpdateCommit+':.vydykhai-lock.json')).ownerHandoff?.id===retained.id)
      throw Error('Historical commit already contains this handoff');
    retained={...retained,before:historicalLocalWork(git('show',preUpdateCommit+':PROJECT_STATE.md'),
      process.env.CODEX_THREAD_ID,readProductionContinuation),preUpdateCommit};
  }
  for (const relative of files) {
    const targetFile = path.join(targetRoot, relative);
    await mkdir(path.dirname(targetFile), { recursive: true });
    await copyFile(path.join(sourceRoot, relative), targetFile);
  }

  for (const relative of staleFiles) {
    await rm(path.join(targetRoot, relative), { force: true });
  }

  await writeFile(targetAgents, replaceAgentsBlock(currentAgents, nextBlock), "utf8");

  const lock = {
    schemaVersion: 1,
    ...(pending ? {ownerHandoff:retained} : {}),
    framework: manifest.name,
    installedVersion: manifest.version,
    creator: manifest.creator,
    copyright: manifest.copyright,
    license: manifest.license,
    canonicalSource: manifest.canonicalSource,
    requiredNotice: manifest.requiredNotice,
    upstream: manifest.upstream,
    sourceRevision: revision,
    adoptionPlan,
    managedFiles: newHashes,
    agentsBlockHash: sha256(nextBlock),
  };
  await writeFile(path.join(targetRoot, LOCK_FILE), `${JSON.stringify(lock, null, 2)}\n`, "utf8");

  return { manifest, lock, files, conflicts, staleFiles, fresh: !installed, before };
}

function printAdoption(plan, details = false) {
  console.log(`Activation: ${plan.activeUse}; adoption plan ${plan.id}`);
  console.log(`Release review: ${plan.reviewFromVersion || "fresh/unknown baseline"} -> ${plan.target.version}; ${plan.releases.map(r => r.version).join(", ") || plan.releaseCoverage}`);
  if (details) for (const requirement of plan.requirements) console.log(`- ${requirement.id}: ${requirement.action}`);
  else console.log(`Adoption requirements (retained): ${plan.requirements.map(r => r.id).join(", ")}`);
  console.log(plan.next);
  console.log("First use or unreviewed upgrade: reconcile the complete memory inventory with the owner at the safe checkpoint (memory-recall.md#memory-review).");
  console.log("For route preparation in the installed root run node scripts/vydykhai.mjs adoption-step now. Continue with the same authorised owner and attempt. Full evidence only: adoption-plan --json. Installation is not activation.");
}

async function fetchUpstreamManifest(manifest) {
  if (typeof fetch !== "function") return null;
  const channel = updateChannel(manifest.version);
  const response = await fetch(channel.manifestUrl, { signal: AbortSignal.timeout(5000) });
  if (!response.ok) throw new Error(`Upstream manifest returned HTTP ${response.status}`);
  const upstream = await response.json();
  if (upstream?.schemaVersion !== 1 || upstream.name !== "vydykhai" || upstream.canonicalSource !== CANONICAL_SOURCE ||
      updateChannel(upstream.version).major !== channel.major) throw new Error("Upstream framework channel identity mismatch");
  if (compareVersions(upstream.version, manifest.version) < 0) throw new Error("Upstream framework channel version regressed");
  return upstream;
}

const shaPattern = /^(?:[a-f0-9]{40}|[a-f0-9]{64})$/;
const failure = reason => Object.assign(new Error(reason), {reason});
const execBranchGit = promisify(execFile);
async function branchGit(cwd, args, allowed = [0]) {
  const env = {PATH: process.env.PATH, LC_ALL: "C", GIT_OPTIONAL_LOCKS: "0",
    GIT_ALLOW_PROTOCOL: "", GIT_NO_LAZY_FETCH: "1", GIT_GRAFT_FILE: "/dev/null",
    GIT_CONFIG_NOSYSTEM: "1", GIT_CONFIG_GLOBAL: "/dev/null"};
  if (process.env.SystemRoot) env.SystemRoot = process.env.SystemRoot;
  try {
    const {stdout, stderr} = await execBranchGit("git", ["--no-replace-objects", "-c", "advice.graftFileDeprecated=false", ...args],
      {cwd, env, encoding:"utf8", timeout:2000, killSignal:"SIGKILL", maxBuffer:512 * 1024});
    return {code:0, output:stdout, errors:stderr};
  } catch (error) {
    if (allowed.includes(error.code)) return {code:error.code, output:error.stdout, errors:error.stderr};
    throw failure(error.code === "ERR_CHILD_PROCESS_STDIO_MAXBUFFER" ? "OUTPUT_LIMIT" :
      error.killed ? "COMMAND_TIMEOUT" : error.code === "ENOENT" ? "GIT_UNAVAILABLE" : "GIT_COMMAND_FAILED");
  }
}
const refFormat = "--format=%(refname)%00%(objectname)%00%(symref)%00";
function parseRefs(output) {
  return output ? output.trimEnd().split("\n").map(line => {
    const [name, sha, target, end, extra] = line.split("\0");
    if (!/^refs\/(heads|remotes)\/.+/.test(name) || !shaPattern.test(sha) || end !== "" || extra !== undefined)
      throw failure("INVALID_GIT_OUTPUT");
    return {name, sha, target};
  }) : [];
}
function countRefs(refs) {
  const counts = {localHeads:0, cachedRemoteHeads:0, symbolicRefs:0, liveRemoteHeads:null};
  for (const {name, target} of refs) {
    if (target) counts.symbolicRefs++;
    else if (name.startsWith("refs/heads/")) counts.localHeads++;
    else counts.cachedRemoteHeads++;
  }
  return counts;
}

export async function observeBranchBase(cwd, selector = null) {
  const run = (args, allowed) => branchGit(cwd, args, allowed);
  const result = {
    refCounts: null, checkoutCounts: null,
    acceptedBase: {selector, sha: null},
    comparison: {status: "UNKNOWN", reason: selector === null ? "NO_ACCEPTED_BASE" : "NOT_COMPARED", localHeads: null},
    current: {branch: null, sha: null, status: "UNKNOWN", ahead: null, behind: null},
  };
  try {
    const inside = await run(["rev-parse", "--is-inside-work-tree"], [0, 128]);
    if (inside.code !== 0 || inside.output.trim() !== "true") throw failure("NOT_A_WORKTREE");
    const listArgs = ["for-each-ref", refFormat, "refs/heads/", "refs/remotes/"];
    const listedRefs = await run(listArgs);
    if (listedRefs.errors) throw failure("REF_INVENTORY_INCOMPLETE");
    const inventory = listedRefs.output;
    const refs = parseRefs(inventory);
    result.refCounts = countRefs(refs);
    const locals = refs.filter(row => !row.target && row.name.startsWith("refs/heads/"));
    const readHead = () => run(["symbolic-ref", "--quiet", "HEAD"], [0, 1]);
    const symbolic = await readHead();
    result.current.branch = symbolic.code === 0 ? symbolic.output.trim() : null;
    result.current.sha = locals.find(row => row.name === result.current.branch)?.sha ?? null;
    const readTrees = async () => (await run(["worktree", "list", "--porcelain", "-z"])).output;
    const worktrees = await readTrees();
    const checkedOut = new Set(worktrees.split("\0").filter(field => field.startsWith("branch ")).map(field => field.slice(7)));
    const checkedOutCount = locals.filter(row => checkedOut.has(row.name)).length;
    result.checkoutCounts = {listedAsCheckedOut: checkedOutCount, notListedAsCheckedOut: locals.length - checkedOutCount};
    const verifySnapshot = async () => {
      const recheck = await run(listArgs), head = await readHead();
      if (recheck.errors || recheck.output !== inventory || head.code !== symbolic.code ||
          head.output !== symbolic.output || await readTrees() !== worktrees) throw failure("WORKSPACE_CHANGED");
    };
    if (selector === null) { await verifySnapshot(); return result; }

    let object = selector;
    if (!shaPattern.test(selector)) {
      if (!selector.startsWith("refs/") || (await run(["check-ref-format", selector], [0, 1])).code !== 0)
        throw failure("EXACT_ACCEPTED_BASE_REQUIRED");
      const ref = await run(["show-ref", "--verify", "--hash", selector], [0, 1, 128]);
      if (ref.code !== 0) throw failure("ACCEPTED_BASE_UNRESOLVED");
      object = ref.output.trim();
    }
    if (!shaPattern.test(object)) throw failure("INVALID_GIT_OUTPUT");
    const commit = await run(["rev-parse", "--verify", "--quiet", "--end-of-options", `${object}^{commit}`], [0, 1]);
    const base = commit.output.trim();
    if (commit.code !== 0 || !shaPattern.test(base) || (object === selector && base !== object))
      throw failure("ACCEPTED_BASE_NOT_A_COMMIT");
    result.acceptedBase.sha = base;
    if ((await run(["rev-parse", "--is-shallow-repository"])).output.trim() !== "false")
      throw failure("SHALLOW_HISTORY");

    // Inclusion in the base and incorporation of the base are opposite questions.
    const reachable = await run(["for-each-ref", refFormat, `--merged=${base}`, "refs/heads/"]);
    if (reachable.errors) throw failure("REACHABILITY_INCOMPLETE");
    const merged = new Map(parseRefs(reachable.output)
      .filter(row => !row.target).map(row => [row.name, row.sha]));
    const containing = await run(["for-each-ref", refFormat, `--contains=${base}`, "refs/heads/"]);
    if (containing.errors) throw failure("REACHABILITY_INCOMPLETE");
    const based = new Map(parseRefs(containing.output).filter(row => !row.target).map(row => [row.name, row.sha]));
    const missingBaseRefs = locals.filter(row => based.get(row.name) !== row.sha).map(row => row.name);
    const counts = {merged: 0, notMerged: 0, mergedNotListedAsCheckedOut: 0, notMergedNotListedAsCheckedOut: 0};
    for (const row of locals) {
      if (merged.get(row.name) === row.sha) {
        counts.merged++;
        if (!checkedOut.has(row.name)) counts.mergedNotListedAsCheckedOut++;
      } else {
        counts.notMerged++;
        if (!checkedOut.has(row.name)) counts.notMergedNotListedAsCheckedOut++;
      }
    }
    result.comparison = {status: "COMPARED", reason: null, localHeads: counts,
      containsBase: locals.length - missingBaseRefs.length, missingBaseRefs};
    if (result.current.sha) {
      const range = `${base}...${result.current.sha}`;
      const divergence = await run(["rev-list", "--left-right", "--count", range]);
      if (divergence.errors) throw failure("REACHABILITY_INCOMPLETE");
      const values = divergence.output.trim();
      if (!/^\d+\t\d+$/.test(values)) throw failure("INVALID_GIT_OUTPUT");
      const [behind, ahead] = values.split("\t").map(Number);
      if (![behind, ahead].every(Number.isSafeInteger)) throw failure("INVALID_GIT_OUTPUT");
      Object.assign(result.current, {ahead, behind,
        status: ahead === 0 ? "MERGED" : behind === 0 ? "AHEAD" : "DIVERGED"});
    } else {
      result.current.reason = result.current.branch ? "NO_LOCAL_BRANCH_TIP" : "DETACHED_HEAD";
    }
    await verifySnapshot();
  } catch (error) {
    const reason = error.reason ?? "OBSERVATION_FAILED";
    result.comparison = {status:"UNKNOWN", reason, localHeads:null};
    result.current = {branch:null, sha:null, status:"UNKNOWN", ahead:null, behind:null, reason};
    if (reason === "WORKSPACE_CHANGED") { result.checkoutCounts = null; result.refCounts = null; }
  }
  return result;
}

async function doctor(targetRoot, { offline = false, acceptedBase = null } = {}) {
  const manifest = await loadManifest(targetRoot);
  const lock = await loadLock(targetRoot);
  const sourceMode = path.resolve(targetRoot) === path.resolve(SCRIPT_ROOT) && !existsSync(path.join(targetRoot, LOCK_FILE));
  const missing = [];
  const modified = [];
  const warnings = [];

  if (!lock && !sourceMode) {
    missing.push(LOCK_FILE);
  }

  if (lock) {
    try { assertInstalledIdentity(manifest, lock); }
    catch (error) { modified.push(`Framework identity (${error.message})`); }
    for (const [relative, expectedHash] of Object.entries(lock.managedFiles || {})) {
      const file = path.join(targetRoot, relative);
      if (!existsSync(file)) missing.push(relative);
      else if ((await hashFile(file)) !== expectedHash) modified.push(relative);
    }

    const agentsFile = path.join(targetRoot, "AGENTS.md");
    if (!existsSync(agentsFile)) missing.push("AGENTS.md managed block");
    else {
      try {
        const block = extractAgentsBlock(await readFile(agentsFile, "utf8"));
        if (!block) missing.push("AGENTS.md managed block");
        else if (sha256(block) !== lock.agentsBlockHash) modified.push("AGENTS.md managed block");
      } catch (error) {
        modified.push(`AGENTS.md managed block (${error.message})`);
      }
    }
  }

  let upstreamVersion = null;
  if (!offline && missing.length === 0 && modified.length === 0) {
    try {
      upstreamVersion = (await fetchUpstreamManifest(manifest))?.version || null;
    } catch (error) {
      warnings.push(`Upstream check unavailable: ${error.message}`);
    }
  }

  const installedVersion = lock?.installedVersion || manifest.version;
  return {
    ok: missing.length === 0 && modified.length === 0,
    mode: sourceMode ? "canonical-source" : "installed-copy",
    installedVersion,
    upstreamVersion,
    updateAvailable: Boolean(upstreamVersion && compareVersions(upstreamVersion, installedVersion) > 0),
    sourceRevision: lock?.sourceRevision || (await sourceRevision(targetRoot)),
    ...(lock?.ownerHandoff ? {ownerHandoff:lock.ownerHandoff} : {}),
    branchBase: await observeBranchBase(targetRoot, acceptedBase),
    workspaceSpace: await observeWorkspaceSpace(targetRoot),
    agentProfilePolicy: manifest.defaultAgentProfile,
    agentRoutingPolicy: manifest.agentRoutingPolicy,
    orchestratorAdvisoryPolicy: manifest.orchestratorAdvisoryPolicy,
    projectActivationPolicy: manifest.projectActivationPolicy,
    controlLoopPolicy: manifest.controlLoopPolicy,
    controlStatePublicationPolicy: manifest.controlStatePublicationPolicy,
    projectGuardPolicy: manifest.projectGuardPolicy,
    humanAttentionPolicy: manifest.humanAttentionPolicy,
    continuationPolicy: manifest.continuationPolicy,
    executionLeasePolicy: manifest.executionLeasePolicy,
    taskReturnPolicy: manifest.taskReturnPolicy,
    rotationPolicy: manifest.rotationPolicy,
    memoryPolicy: manifest.memoryPolicy,
    actionReceiptPolicy: manifest.actionReceiptPolicy,
    trackerPolicy: manifest.trackerPolicy,
    creator: manifest.creator,
    license: manifest.license,
    canonicalSource: manifest.canonicalSource,
    missing,
    modified,
    warnings,
  };
}

async function workspaceEvidence(flags, setup) {
  const receipt = flags.receipt ? await readJson(path.resolve(flags.receipt)) : undefined;
  if (receipt !== undefined) assessUpdateAcceptance({}, receipt);
  const inventory = flags.input ? await readJson(path.resolve(flags.input)) : null;
  const resourceInventory = flags.input ? compareResourceInventory(inventory?.checkpoint, inventory?.resources) : {status:"NOT_OBSERVED"};
  if (setup && resourceInventory.status === "NOT_COMPARED") throw Error("Invalid or unbound resource inventory; installation unchanged");
  return {receipt, resourceInventory};
}

async function checkInstalledWorkspace(target, flags, {receipt, resourceInventory}, setup = false, guardLimited = false) {
  const result = await doctor(target, {...flags, offline:setup || flags.offline});
  result.resourceInventory = resourceInventory;
  result.updateAcceptance = assessUpdateAcceptance({version:result.installedVersion, sourceRevision:result.sourceRevision,
    integrity:result.ok, workspace:await realpath(target), resourceInventory:result.resourceInventory,guardLimited,ownerHandoff:result.ownerHandoff},
    receipt);
  if (!result.ok) process.exitCode = 1;
  else if (flags.receipt && result.updateAcceptance.status !== "DOCUMENTED_COMPLETE") process.exitCode = 2;
  if (setup) {
    printResourceHealth(result);
    if(guardLimited) console.log('Update handoff: '+JSON.stringify(result.updateAcceptance.checks.find(c=>c.id==='continuation')));
  }
  return result;
}

function printResourceHealth(result) {
  const {status, coverage} = result.updateAcceptance.checks.find(c => c.id === "work-hygiene");
  console.log(`Work hygiene: ${status}; unverified: ${coverage.missing.join(", ") || "none"}; drift: ${coverage.drift.join(", ") || "none"}.`);
  if (status !== "CONFIRMED") console.log("Setup or environment owner: reconcile listed gaps at the next safe checkpoint (framework-activation.md#resource-coverage).");
  const space = result.workspaceSpace;
  console.log(`Workspace volume: ${space.status}${space.availableBytes === null ? "" : ` (${space.availableBytes} bytes available)`}.`);
  if (space.status !== "NO_LOW_SPACE_SIGNAL") console.log("Work Hygiene Check: reconcile actual storage and consumers with retained work; no cleanup authorized by this reading.");
  const inventory = result.resourceInventory;
  if (inventory) {
    console.log(`Resource inventory: ${inventory.status} (supplied scope only; not removal authority).`);
    for (const key of ["unexpected","unobserved","unknown"]) if (inventory[key]?.length) {
      console.log(`  ${key}: ${inventory[key].slice(0,5).join(", ")} (${inventory[key].length} total)`);
    }
  }
}

function printDoctor(result, asJson) {
  if (asJson) {
    console.log(JSON.stringify(result, null, 2));
    return;
  }
  if (result.memoryHealth) console.log("Memory (separate from kit integrity): "+JSON.stringify(result.memoryHealth));
  if (result.memoryReview) console.log(JSON.stringify(result.memoryReview));
  console.log(`Vydykhai ${result.installedVersion} (${result.mode})`);
  const acceptance = result.updateAcceptance.status;
  const next = acceptance === "INCOMPLETE" && result.ok ? "; on update, resume the existing adoption-plan: active owner reads guard-foreground for its current work and pending Return" : "";
  console.log(`Integrity: ${result.ok ? "OK" : "FAILED"} (kit); Update acceptance: ${acceptance} (declared evidence)${next}.`);
  printResourceHealth(result);
  const {refCounts, checkoutCounts, acceptedBase, comparison, current} = result.branchBase;
  const refs = refCounts ? `${refCounts.localHeads} local heads, ${refCounts.cachedRemoteHeads} cached remote-tracking refs, ${refCounts.symbolicRefs} symbolic refs` : "ref counts unknown";
  console.log(`Branch inventory: ${refs}; live remote not checked.`);
  if (comparison.status === "COMPARED") {
    const {merged, notMerged, mergedNotListedAsCheckedOut, notMergedNotListedAsCheckedOut} = comparison.localHeads;
    console.log(`Accepted base ${acceptedBase.sha}: ${merged} local heads merged by ancestry, ${notMerged} not merged. Not listed as checked out: ${mergedNotListedAsCheckedOut} merged, ${notMergedNotListedAsCheckedOut} not merged.`);
    const missing = comparison.missingBaseRefs;
    console.log(`Contain selected base: ${comparison.containsBase}/${refCounts.localHeads} local heads. Missing base: ${missing.length}${missing.length ? " (e.g. " + missing.slice(0,3).join(", ") + ")" : ""}. Match to active tasks before treating as debt.`);
    const detail = current.status === "UNKNOWN" ? current.reason : `ahead ${current.ahead}, behind ${current.behind}`;
    console.log(`Current branch ${current.branch ?? "(none)"}: ${current.status} (${detail}).`);
    console.log("Checkout presence does not establish active work; ancestry is not merge/delete authorization or a project health verdict.");
  } else {
    const detail = comparison.reason === "NO_ACCEPTED_BASE" ? "no base selected; use --accepted-base" :
      `${comparison.reason}${acceptedBase.sha ? ` vs ${acceptedBase.sha}` : ""}`;
    const checkedOut = checkoutCounts ? `; ${checkoutCounts.listedAsCheckedOut} local heads listed as checked out` : "";
    console.log(`Current branch ${current.branch ?? "(none)"}: UNKNOWN (${detail}${checkedOut}).`);
  }
  for (const row of result.updateAcceptance.checks) console.log(`  ${row.id}: ${row.status}`);
  const routing = result.agentRoutingPolicy;
  console.log(`Agent routing: ${routing.selectionPolicy || routing.modelPolicy} / ${routing.policy}`);
  console.log(
    `Profiles: ORCHESTRATOR=${routing.effortPolicy ? `${routing.effortPolicy.orchestrator.default} (recovery=${routing.effortPolicy.orchestrator.recovery})` : routing.profiles.orchestrator.reasoningPolicy}; ` +
      `DISCOVERY=${routing.effortPolicy?.discovery.default || routing.profiles.discovery.reasoningPolicy}; ` +
      `EXECUTION=${routing.profiles.execution.reasoningPolicy}`,
  );
  console.log(routing.profiles.preparation ?
    `Preparation: ${routing.profiles.preparation.reasoningPolicy}; opt-in; live adoption NOT_EVALUATED` :
    "Preparation: not declared by installed version");
  if (result.orchestratorAdvisoryPolicy?.policy) {
    console.log(
      `Orchestrator advisory: ${result.orchestratorAdvisoryPolicy.policy}; ` +
        `guard=${result.orchestratorAdvisoryPolicy.guardSignal}`,
    );
  } else {
    console.log("Orchestrator advisory: not declared by installed version");
  }
  if (result.projectActivationPolicy?.policy && Array.isArray(result.projectActivationPolicy.requiredChecks)) {
    console.log(
      `Project activation: ${result.projectActivationPolicy.policy}; ` +
        `${result.projectActivationPolicy.requiredChecks.length} live checks via project-launch`,
    );
  } else {
    console.log("Project activation: not declared by installed version");
  }
  if (result.controlLoopPolicy?.policy) {
    console.log(
      `Control loop: ${result.controlLoopPolicy.policy}; Project State v${result.controlLoopPolicy.projectStateVersion}`,
    );
    if (result.controlLoopPolicy.routineTransition && result.controlLoopPolicy.governorScope) {
      console.log(
        `Control fast path: ${result.controlLoopPolicy.routineTransition}; ` +
          `Governor=${result.controlLoopPolicy.governorScope}; Graph=${result.controlLoopPolicy.graphUpdate}`,
      );
    }
  } else {
    console.log("Control loop: not declared by installed version");
  }
  if (result.controlStatePublicationPolicy?.policy) {
    console.log(`Control state publication: ${result.controlStatePublicationPolicy.policy}`);
  } else {
    console.log("Control state publication: not declared by installed version");
  }
  if (result.projectGuardPolicy?.policy) {
    console.log(
      `Project Guard: ${result.projectGuardPolicy.policy}; healthy=${result.projectGuardPolicy.healthyPath}; ` +
        `anomaly=${result.projectGuardPolicy.anomalyProfile}; incident=${result.projectGuardPolicy.incidentIdentity || "legacy"}`,
    );
    if (Number.isInteger(result.projectGuardPolicy.maxAutomaticRepairsPerIncident)) {
      console.log(
        `Guard repair: ${result.projectGuardPolicy.maxAutomaticRepairsPerIncident} per incident; ` +
          `repeat=${result.projectGuardPolicy.repeatedRepairAction}`,
      );
    }
    if (result.projectGuardPolicy.lockPolicy?.recovery) {
      console.log(`Guard lock: ${result.projectGuardPolicy.lockPolicy.recovery}`);
    }
  } else {
    console.log("Project Guard: not declared by installed version");
  }
  console.log(result.projectGuardPolicy?.checkpointReview?.policy
    ? `Checkpoint review: ${result.projectGuardPolicy.checkpointReview.policy}; available, live adoption NOT_EVALUATED`
    : "Checkpoint review: not declared by installed version");
  if (result.humanAttentionPolicy?.policy) {
    console.log(
      `Human attention: ${result.humanAttentionPolicy.policy}; ` +
        `guard=${result.humanAttentionPolicy.unchangedGuardAction}; ` +
        `completion=${result.humanAttentionPolicy.completion}`,
    );
  } else {
    console.log("Human attention: not declared by installed version");
  }
  console.log(`Production continuation: ${result.continuationPolicy?.policy || "not declared by installed version"}`);
  if (result.executionLeasePolicy?.policy) {
    console.log(`Execution leases: ${result.executionLeasePolicy.policy}`);
  } else {
    console.log("Execution leases: not declared by installed version");
  }
  if (result.taskReturnPolicy?.policy) {
    console.log(
      `Task returns: ${result.taskReturnPolicy.policy}; ` +
        `terminal=${result.taskReturnPolicy.terminalReceipt}; ` +
        `fallback=${result.taskReturnPolicy.guardFallback}`,
    );
  } else {
    console.log("Task returns: not declared by installed version");
  }
  if (result.rotationPolicy?.policy) {
    console.log(
      `Rotation: ${result.rotationPolicy.policy}; independent check after ` +
        `${result.rotationPolicy.maxCompactionsWithoutIndependentCheck} compactions or ${result.rotationPolicy.activeReviewHours} active hours`,
    );
  } else {
    console.log("Rotation: not declared by installed version");
  }
  const memoryDescription = result.memoryPolicy.entityDocumentationPolicy
    ? "entity-routed goal-to-evidence context; Module Contracts before code; no fixed node cap"
    : result.memoryPolicy.contextRoutingPolicy
      ? "complete goal-to-evidence context; no fixed node cap"
      : `task brief <= ${result.memoryPolicy.taskBriefMaxNodes} executable nodes`;
  console.log(`Memory: ${result.memoryPolicy.policy} v${result.memoryPolicy.graphVersion}; ${memoryDescription}`);
  if (Array.isArray(result.memoryPolicy.acceptanceOrder)) {
    console.log(`Memory acceptance: ${result.memoryPolicy.acceptanceOrder.join(" -> ")}`);
  }
  if (result.memoryPolicy.executableBriefPolicy?.schema) {
    console.log(`Executable memory brief: ${result.memoryPolicy.executableBriefPolicy.schema}; atomic obligations only`);
  }
  if (result.actionReceiptPolicy?.policy && Array.isArray(result.actionReceiptPolicy.boundaries)) {
    console.log(
      `Action receipts: ${result.actionReceiptPolicy.policy}; ${result.actionReceiptPolicy.boundaries.length} critical boundaries`,
    );
  } else {
    console.log("Action receipts: not declared by installed version");
  }
  console.log(`Tracker: ${result.trackerPolicy.policy}`);
  console.log(`Creator: ${result.creator.name} (@${result.creator.github})`);
  console.log(`License: ${result.license}`);
  console.log(`Canonical source: ${result.canonicalSource}`);
  if (result.upstreamVersion) {
    console.log(`Upstream: ${result.upstreamVersion}${result.updateAvailable ? " (update available)" : " (current)"}`);
  }
  if (result.missing.length) console.log(`Missing:\n- ${result.missing.join("\n- ")}`);
  if (result.modified.length) console.log(`Modified managed files:\n- ${result.modified.join("\n- ")}`);
  for (const warning of result.warnings) console.log(`Warning: ${warning}`);
}

function countExact(content, value) {
  return content.split(value).length - 1;
}

function tableFirstColumnValues(value) {
  return value
    .split("\n")
    .filter((line) => /^\|/.test(line))
    .map((line) => line.split("|")[1]?.trim())
    .filter((cell) => cell && !/^[-: ]+$/.test(cell) && !/^(Work|Receipt|Task|Item|ID)$/i.test(cell));
}

function duplicateValues(values) {
  const seen = new Set();
  const duplicates = new Set();
  for (const value of values) {
    if (seen.has(value)) duplicates.add(value);
    seen.add(value);
  }
  return [...duplicates];
}

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function markedBlocks(content, kind, label) {
  const startMarker = `<!-- vydykhai:${kind} v1 -->`;
  const endMarker = `<!-- vydykhai:${kind}:end -->`;
  const issues = [];
  const startCount = countExact(content, startMarker);
  const endCount = countExact(content, endMarker);
  if (startCount !== endCount) {
    issues.push(`Durable outbox: ${label} marker count differs (${startCount} start / ${endCount} end)`);
  }
  const pattern = new RegExp(`${escapeRegExp(startMarker)}([\\s\\S]*?)${escapeRegExp(endMarker)}`, "g");
  const blocks = [...content.matchAll(pattern)].map((match) => match[1]);
  if (blocks.length !== startCount || blocks.some((block) => /<!-- vydykhai:return-(?:sync|route)(?: v1|:end) -->/.test(block))) {
    issues.push(`Durable outbox: ${label} framing is incomplete or nested`);
  }
  return {
    blocks,
    issues,
  };
}

function blockField(block, name) {
  return block.match(new RegExp(`^${escapeRegExp(name)}:[\\t ]*([^\\r\\n]*)$`, "m"))?.[1]?.trim() || "";
}

function compatibleBlockField(block, canonicalName, legacyNames = []) {
  const names = [canonicalName, ...legacyNames];
  const occurrences = names.flatMap((name) => [...block.matchAll(
    new RegExp(`^${escapeRegExp(name)}:[\\t ]*([^\\r\\n]*)$`, "gm"),
  )].map((match) => ({ name, value: match[1].trim() })));
  return {
    value: occurrences.length === 1 ? occurrences[0].value : "",
    selectedName: occurrences.length === 1 ? occurrences[0].name : null,
    occurrenceCount: occurrences.length,
    legacy: occurrences.length === 1 && occurrences[0].name !== canonicalName,
  };
}

export function parseReturnStatus(value) {
  if (typeof value !== "string") return { valid: false, status: null, qualifiers: [] };
  const parts = value.split(/\s*\/\s*/);
  const [status, ...qualifiers] = parts;
  const valid = RETURN_STATUSES.has(status) && qualifiers.every((part) => /^[A-Z][A-Z0-9_]*$/.test(part));
  return { valid, status: valid ? status : null, qualifiers: valid ? qualifiers : [] };
}

function requiredWriterLine(name, value) {
  if (typeof value !== "string" || !value.trim() || /[\r\n]/.test(value) || /<.*>/.test(value)) {
    throw new TypeError(`${name} must be one concrete line`);
  }
  return value.trim();
}

export function createReturnSync({
  status,
  statusDetail = null,
  returnReceiptId,
  returnLifecycle = "WRITTEN",
  taskContextArtifact,
  memoryCandidates,
  artifactDisposition,
  recommendedNextAction,
} = {}) {
  if (!RETURN_STATUSES.has(status)) throw new TypeError("status must be one canonical Return Sync status");
  if (!/^WRITTEN(?:\s*->\s*SENT)?$/.test(returnLifecycle || "")) {
    throw new TypeError("returnLifecycle must be WRITTEN or WRITTEN -> SENT");
  }
  const lines = [
    "<!-- vydykhai:return-sync v1 -->",
    "# Return Sync",
    `Status: ${status}`,
  ];
  if (statusDetail !== null) lines.push(`Status detail: ${requiredWriterLine("statusDetail", statusDetail)}`);
  lines.push(
    `Return receipt id: ${requiredWriterLine("returnReceiptId", returnReceiptId)}`,
    `Return lifecycle: ${returnLifecycle}`,
    `Task / context / PR / commit / artifact: ${requiredWriterLine("taskContextArtifact", taskContextArtifact)}`,
    `Memory candidates: ${requiredWriterLine("memoryCandidates", memoryCandidates)}`,
    `Artifact disposition: ${requiredWriterLine("artifactDisposition", artifactDisposition)}`,
    `Recommended orchestrator next action: ${requiredWriterLine("recommendedNextAction", recommendedNextAction)}`,
    "<!-- vydykhai:return-sync:end -->",
  );
  return lines.join("\n");
}

export function createReturnRoute({
  returnReceiptId,
  consumer,
  routedNextAction,
  evidence,
  application,
} = {}) {
  if (application !== undefined && !validReturnApplication(application)) {
    throw new TypeError("invalid Return application binding");
  }
  return [
    "<!-- vydykhai:return-route v1 -->",
    "# Return Route",
    `Return receipt id: ${requiredWriterLine("returnReceiptId", returnReceiptId)}`,
    "Return lifecycle: RECEIVED -> CONSUMED -> ROUTED",
    `Consumer: ${requiredWriterLine("consumer", consumer)}`,
    `Routed next action: ${requiredWriterLine("routedNextAction", routedNextAction)}`,
    `Evidence: ${requiredWriterLine("evidence", evidence)}`,
    ...(application ? [`Application: ${JSON.stringify(application)}`] : []),
    "<!-- vydykhai:return-route:end -->",
  ].join("\n");
}

const digest = value => typeof value === "string" && /^[a-f0-9]{64}$/.test(value);
const applicationFields = ["sourceSha256", "priorStateSha256", "graphSha256", "decisionSha256",
  "sourceWork", "sourceRevision", "sourceOwner", "work", "revision", "actionId", "owner", "authority", "disposition"];
const validApplicationBinding = value => value &&
  ["sourceSha256", "priorStateSha256", "graphSha256", "decisionSha256"].every(key => digest(value[key])) &&
  ["sourceWork", "sourceRevision", "sourceOwner", "work", "revision", "actionId", "owner", "authority"]
    .every(key => concreteLine(value[key])) &&
  ["EXECUTE", "WAIT", "ACCEPT"].includes(value.disposition);
const validReturnApplication = value => validApplicationBinding(value) &&
  digest(value.stateSha256) && Object.keys(value).length === applicationFields.length + 1;

// Shared by the CLI and host adapters; only complete, unambiguous pairs close returns.
export function validateDurableOutbox(content) {
  const returnBlocks = markedBlocks(content, "return-sync", "Return Sync");
  const routeBlocks = markedBlocks(content, "return-route", "Return Route");
  const issues = [...returnBlocks.issues, ...routeBlocks.issues];
  const warnings = [];
  const unframed = content
    .replace(/<!-- vydykhai:return-sync v1 -->[\s\S]*?<!-- vydykhai:return-sync:end -->/g, "")
    .replace(/<!-- vydykhai:return-route v1 -->[\s\S]*?<!-- vydykhai:return-route:end -->/g, "");
  if (/(^|\n)Return receipt id:/.test(unframed)) {
    issues.push("Durable outbox: unmarked Return Sync data requires canonical v1 framing");
  }
  if (/(^|\n)Return lifecycle:[\t ]*RECEIVED/.test(unframed)) {
    issues.push("Durable outbox: unmarked Return Route data requires canonical v1 framing");
  }
  // A JSON claim is not a protocol record, but must not masquerade as an empty outbox.
  const jsonClaims = [unframed.trim(),
    ...Array.from(unframed.matchAll(/^```(?:json)?[\t ]*\r?\n([\s\S]*?)^```[\t ]*\r?$/gm), match => match[1])];
  for (const candidate of jsonClaims) {
    let value;
    try { value = JSON.parse(candidate); } catch { continue; }
    if (value && typeof value === "object" && !Array.isArray(value) &&
        typeof value.marker === "string" && /^vydykhai:return-(?:sync|route) v\d+$/.test(value.marker)) {
      const claimedId = typeof value.receiptId === "string" && value.receiptId.trim()
        ? JSON.stringify(value.receiptId) : "unidentified";
      const issue = `Durable outbox: JSON Return claim requires canonical v1 framing (${value.marker}; claimed id ${claimedId})`;
      if (!issues.includes(issue)) issues.push(issue);
    }
  }
  const returns = new Map();
  const routes = new Map();
  const ambiguousReturns = new Set();
  const ambiguousRoutes = new Set();
  const framingValid = returnBlocks.issues.length === 0 && routeBlocks.issues.length === 0;

  for (const block of returnBlocks.blocks) {
    const issueStart = issues.length;
    const id = blockField(block, "Return receipt id");
    const rawStatus = blockField(block, "Status");
    const parsedStatus = parseReturnStatus(rawStatus);
    const status = parsedStatus.status || rawStatus;
    const lifecycle = blockField(block, "Return lifecycle");
    const required = [
      ["Status", status],
      ["Return receipt id", id],
      ["Return lifecycle", lifecycle],
      ["Task / context / PR / commit / artifact", blockField(block, "Task / context / PR / commit / artifact")],
      ["Memory candidates", blockField(block, "Memory candidates")],
      ["Artifact disposition", blockField(block, "Artifact disposition")],
      ["Recommended orchestrator next action", blockField(block, "Recommended orchestrator next action")],
    ];
    for (const [field, value] of required) {
      if (!value || /<.*>/.test(value)) issues.push(`Durable outbox: Return Sync ${id || "<missing>"} lacks ${field}`);
      if (countExact(block, new RegExp(`^${escapeRegExp(field)}:`, "gm")) > 1) {
        issues.push(`Durable outbox: Return Sync ${id || "<missing>"} repeats ${field}`);
      }
    }
    if (
      status &&
      !parsedStatus.valid
    ) {
      issues.push(`Durable outbox: Return Sync ${id || "<missing>"} has invalid status ${rawStatus}`);
    } else if (parsedStatus.qualifiers.length) {
      warnings.push(`Durable outbox: Return Sync ${id || "<missing>"} uses legacy status qualifiers; emit canonical Status plus Status detail next time`);
    }
    if (lifecycle && !/^WRITTEN(?:\s*->\s*SENT)?$/.test(lifecycle)) {
      issues.push(`Durable outbox: Return Sync ${id || "<missing>"} lifecycle must be WRITTEN or WRITTEN -> SENT`);
    }
    if (!id) continue;
    if (returns.has(id)) {
      issues.push(`Durable outbox: duplicate Return Sync ${id}`);
      ambiguousReturns.add(id);
    }
    returns.set(id, {
      id,
      sha256: sha256(block),
      fields: Object.fromEntries(required),
      rawStatus,
      statusQualifiers: parsedStatus.qualifiers,
      statusDetail: blockField(block, "Status detail"),
      valid: framingValid && issues.length === issueStart,
    });
  }

  for (const block of routeBlocks.blocks) {
    const issueStart = issues.length;
    const id = blockField(block, "Return receipt id");
    const lifecycle = blockField(block, "Return lifecycle");
    const consumer = compatibleBlockField(block, "Consumer", ["Consumer / route"]);
    const evidence = compatibleBlockField(block, "Evidence", ["Accepted evidence"]);
    const required = [
      ["Return receipt id", id],
      ["Return lifecycle", lifecycle],
      ["Consumer", consumer.value],
      ["Routed next action", blockField(block, "Routed next action")],
      ["Evidence", evidence.value],
    ];
    for (const [field, value] of required) {
      if (!value || /<.*>/.test(value)) issues.push(`Durable outbox: Return Route ${id || "<missing>"} lacks ${field}`);
      if (!["Consumer", "Evidence"].includes(field) && countExact(block, new RegExp(`^${escapeRegExp(field)}:`, "gm")) > 1) {
        issues.push(`Durable outbox: Return Route ${id || "<missing>"} repeats ${field}`);
      }
    }
    for (const [field, parsed] of [["Consumer", consumer], ["Evidence", evidence]]) {
      if (parsed.occurrenceCount > 1) {
        issues.push(`Durable outbox: Return Route ${id || "<missing>"} repeats or mixes ${field} aliases`);
      } else if (parsed.legacy) {
        warnings.push(`Durable outbox: Return Route ${id || "<missing>"} uses legacy ${parsed.selectedName}; emit ${field} next time`);
      }
    }
    if (lifecycle && !/^RECEIVED\s*->\s*CONSUMED\s*->\s*ROUTED$/.test(lifecycle)) {
      issues.push(`Durable outbox: Return Route ${id || "<missing>"} lifecycle is not RECEIVED -> CONSUMED -> ROUTED`);
    }
    let application;
    const binding = compatibleBlockField(block, "Application");
    if (binding.occurrenceCount) {
      try { application = JSON.parse(binding.value); } catch { /* Invalid declaration. */ }
      if (!validReturnApplication(application) || application.sourceSha256 !== returns.get(id)?.sha256) {
        issues.push(`Durable outbox: Return Route ${id || "<missing>"} has an invalid application binding`);
      }
    }
    if (!id) continue;
    if (routes.has(id)) {
      issues.push(`Durable outbox: duplicate Return Route ${id}`);
      ambiguousRoutes.add(id);
    }
    routes.set(id, {
      id,
      sha256: sha256(block),
      ...(application === undefined ? {} : { application }),
      fields: Object.fromEntries(required),
      compatibility: {
        consumerField: consumer.selectedName,
        evidenceField: evidence.selectedName,
      },
      valid: framingValid && issues.length === issueStart,
    });
  }

  for (const id of ambiguousReturns) returns.get(id).valid = false;
  for (const id of ambiguousRoutes) routes.get(id).valid = false;
  const routedReturnIds = [...returns.keys()].filter((id) => returns.get(id).valid && routes.get(id)?.valid);
  const routedIds = new Set(routedReturnIds);
  const pendingReturnIds = [...returns.keys()].filter((id) => !routedIds.has(id));
  for (const id of returns.keys()) {
    if (!routedIds.has(id)) issues.push(`Durable outbox: return ${id} requires routing`);
  }
  for (const id of routes.keys()) {
    if (!returns.has(id)) issues.push(`Durable outbox: Return Route ${id} has no matching Return Sync`);
  }

  return {
    issues,
    warnings,
    returnCount: returns.size,
    routeCount: routes.size,
    routedCount: routedReturnIds.length,
    pendingReturnIds,
    routedReturnIds,
    returns: [...returns.values()],
    routes: [...routes.values()],
  };
}

// Host adapters use the same parser for individual task/tracker comments.
export function parseDurableOutboxComment(content) {
  return validateDurableOutbox(content);
}

function validateClosedArtifact(content, { label, startMarker, endMarker, requiredHeadings }) {
  const issues = [];
  if (countExact(content, startMarker) !== 1) issues.push(`${label}: expected exactly one ${startMarker}`);
  if (countExact(content, endMarker) !== 1) issues.push(`${label}: expected exactly one ${endMarker}`);

  const start = content.indexOf(startMarker);
  const end = content.indexOf(endMarker);
  if (start !== -1 && content.slice(0, start).trim()) issues.push(`${label}: content exists before start marker`);
  if (end !== -1 && content.slice(end + endMarker.length).trim()) issues.push(`${label}: content exists after end marker`);
  if (start !== -1 && end !== -1 && end < start) issues.push(`${label}: end marker precedes start marker`);

  for (const heading of requiredHeadings) {
    if (countExact(content, heading) !== 1) issues.push(`${label}: expected exactly one ${heading}`);
  }
  return issues;
}

function validateProjectState(content, manifest, operationalIssues) {
  const label = "Project State";
  const issues = validateClosedArtifact(content, {
    label,
    startMarker: `<!-- vydykhai:project-state v${manifest.controlLoopPolicy.projectStateVersion} -->`,
    endMarker: "<!-- vydykhai:project-state:end -->",
    requiredHeadings: [
      "## Control Snapshot",
      "## Current DOD",
      "## Execution Leases",
      "## Pending Return Inbox",
      "## Detours And Recall",
      "## Next-Best-Action",
    ],
  });

  for (const field of [
    "Snapshot as of:",
    "Governor:",
    "Project Guard:",
    "Human attention:",
    "Orchestrator health:",
    "Work origin:",
    "Last independent check:",
    "DOD Control Line:",
    "Memory coverage:",
    "Agent routing:",
    "Coordination inputs:",
    "Environment adapter:",
    "Orchestrator rotation:",
    "Scope freshness:",
  ]) {
    if (!content.includes(field)) issues.push(`${label}: missing ${field}`);
  }

  const declaredHealthIssue = (issue) => { issues.push(issue); operationalIssues.push(issue); };
  const governorLine = content.match(/^Governor:.*$/m)?.[0] || "";
  const governorState = governorLine.match(/^Governor:\s*(HEALTHY|REPAIR|ROTATE)(?=\s*(?:\||$))/)?.[1];
  if (!governorState) issues.push(`${label}: Governor state is missing or unresolved`);
  else if (governorState !== "HEALTHY") declaredHealthIssue(`${label}: Governor requires ${governorState}`);
  const guardLine = content.match(/^Project Guard:.*$/m)?.[0] || "";
  const guardState = guardLine.match(/^Project Guard:\s*(ACTIVE|LIMITED|MISSING)(?=\s*(?:\||$))/)?.[1];
  if (!guardState) issues.push(`${label}: Project Guard state is missing or unresolved`);
  else if (guardState !== "ACTIVE") declaredHealthIssue(`${label}: Project Guard requires ${guardState}`);
  for (const [field, pattern] of [
    ["runner", /\|\s*Runner:\s*([^|]+)/],
    ["event route", /\|\s*Event route:\s*([^|]+)/],
    ["schedule", /\|\s*Schedule:\s*([^|]+)/],
    ["last proof", /\|\s*Last proof:\s*([^|]+)/],
    ["wakeup", /\|\s*Wakeup:\s*([^|]+)/],
    ["incident", /\|\s*Incident:\s*([^|]+)/],
  ]) {
    const value = guardLine.match(pattern)?.[1]?.trim();
    if (!value || /<.*>/.test(value)) issues.push(`${label}: Project Guard ${field} is missing or unresolved`);
  }
  const guardIndependent = guardLine.match(/\|\s*Independent:\s*(YES|NO)\b/)?.[1];
  if (guardIndependent !== "YES") issues.push(`${label}: Project Guard is not independently triggered`);
  const attentionLines = content.match(/^Human attention:.*$/gm) || [];
  if (attentionLines.length !== 1) {
    issues.push(`${label}: expected exactly one Human attention state`);
  } else {
    const attentionLine = attentionLines[0];
    const attentionState = attentionLine.match(/^Human attention:\s*(NONE|PENDING|RESURFACE_DUE)\b/)?.[1];
    if (!attentionState) {
      issues.push(`${label}: human attention state is missing or unresolved`);
    } else if (attentionState !== "NONE") {
      const fields = [
        ["id", /\|\s*ID:\s*([^|]+)/],
        ["request", /\|\s*Request:\s*([^|]+)/],
        ["source", /\|\s*Source:\s*([^|]+)/],
        ["raised at", /\|\s*Raised:\s*([^|]+)/],
        ["resume after", /\|\s*Resume after:\s*([^|]+)/],
      ];
      for (const [field, pattern] of fields) {
        const value = attentionLine.match(pattern)?.[1]?.trim();
        if (!value || /<.*>/.test(value)) issues.push(`${label}: human attention ${field} is missing or unresolved`);
      }
      const attentionId = attentionLine.match(/\|\s*ID:\s*([^|]+)/)?.[1]?.trim() || "unknown";
      if (attentionState === "RESURFACE_DUE") {
        issues.push(`${label}: human attention ${attentionId} requires resurfacing`);
      }
    }
  }
  const governorReceipt = governorLine.match(/\|\s*Receipt:\s*([^|]+)/)?.[1]?.trim();
  const governorTrigger = governorLine.match(/\|\s*Trigger:\s*([^|]+)/)?.[1]?.trim();
  if (!governorReceipt || /<.*>/.test(governorReceipt)) issues.push(`${label}: Governor receipt is missing or unresolved`);
  if (!governorTrigger || /<.*>/.test(governorTrigger)) issues.push(`${label}: Governor trigger is missing or unresolved`);
  const snapshotEvent = content.match(/^Snapshot as of:\s*(.+)$/m)?.[1]?.trim();
  const auditedEvent = content.match(/^Governor:.*\|\s*(?:Audited incident|Audited event):\s*([^|]+?)(?:\s*\||$)/m)?.[1]?.trim();
  if (!snapshotEvent || /<.*>/.test(snapshotEvent)) issues.push(`${label}: snapshot event is missing or unresolved`);
  if (!auditedEvent || /<.*>/.test(auditedEvent)) issues.push(`${label}: Governor audit reference is missing or unresolved`);
  const orchestratorLine = content.match(/^Orchestrator health:.*$/m)?.[0] || "";
  const orchestratorState = orchestratorLine.match(/^Orchestrator health:\s*(HEALTHY|REVIEW|REPAIR|ROTATE)(?=\s*(?:\||$))/)?.[1];
  if (!orchestratorState) issues.push(`${label}: orchestrator health is missing or unresolved`);
  else if (orchestratorState !== "HEALTHY") declaredHealthIssue(`${label}: orchestrator health requires ${orchestratorState}`);
  const orchestratorProfile = orchestratorLine.match(/\|\s*Profile:\s*([^|]+)/)?.[1]?.trim();
  if (!orchestratorProfile || !/\bORCHESTRATOR\b/i.test(orchestratorProfile) || !/\bmaximum\b/i.test(orchestratorProfile)) {
    issues.push(`${label}: orchestrator profile is not explicitly ORCHESTRATOR / maximum`);
  }
  const compactionCount = Number(orchestratorLine.match(/Last compaction\/context-loss signal:\s*(\d+)/)?.[1]);
  if (!Number.isFinite(compactionCount)) issues.push(`${label}: compaction/context-loss count is missing or unresolved`);
  else if (compactionCount >= manifest.rotationPolicy.maxCompactionsWithoutIndependentCheck) {
    issues.push(`${label}: independent check required after ${compactionCount} compaction/context-loss signals`);
  }
  const workOriginLine = content.match(/^Work origin:.*$/m)?.[0] || "";
  const workOriginState = workOriginLine.match(/^Work origin:\s*(PASS|REVIEW|UNOWNED_PROJECT_WORK)\b/)?.[1];
  if (!workOriginState) issues.push(`${label}: work origin is missing or unresolved`);
  else if (workOriginState !== "PASS") issues.push(`${label}: work origin requires ${workOriginState}`);
  for (const [field, pattern] of [
    ["advisory contract", /\|\s*Advisory contract:\s*([^|]+)/],
    ["accepted evidence owner", /\|\s*Accepted evidence owner:\s*([^|]+)/],
    ["last checked", /\|\s*Last checked:\s*([^|]+)/],
  ]) {
    const value = workOriginLine.match(pattern)?.[1]?.trim();
    if (!value || /<.*>/.test(value)) issues.push(`${label}: work origin ${field} is missing or unresolved`);
  }
  const dodLine = content.match(/^DOD Control Line:\s*(.+)$/m)?.[1]?.trim();
  if (!dodLine || /<.*>/.test(dodLine)) issues.push(`${label}: DOD Control Line is unresolved`);
  const continuation = manifest.continuationPolicy ? readProductionContinuation(content) : null;
  if (continuation) issues.push(...continuation.issues);
  const failureMatch = content.match(/Same-class failures since repair:\s*(\d+)/);
  const failureCount = Number(failureMatch?.[1]);
  if (!failureMatch) issues.push(`${label}: same-class failure count is missing or unresolved`);
  else if (failureCount >= manifest.rotationPolicy.sameClassFailureLimit) {
    issues.push(`${label}: same-class failure threshold reached (${failureCount})`);
  }

  const leaseSection = section(content, "## Execution Leases", ["## Pending Return Inbox"]);
  const duplicateLeases = duplicateValues(tableFirstColumnValues(leaseSection));
  if (duplicateLeases.length) issues.push(`${label}: duplicate execution lease ${duplicateLeases.join(", ")}`);
  for (const row of tableRows(leaseSection, /^Work$/i)) {
    const [work, state] = row;
    // A durable prepared lease is valid before dispatch; fresh activity decides whether it stalled.
    const ready = continuation?.issues.length === 0 && continuation.value.state === "READY" &&
      (work === continuation.value.work || work.startsWith(`${continuation.value.work} `));
    if (state === "PREPARED" && ready) continue;
    if (!["PREPARED", "STARTED", "WORKING", "WAITING", "RETURNED", "CLOSED", "OUTCOME_UNKNOWN"].includes(state)) {
      issues.push(`${label}: lease ${work} has invalid state ${state || "missing"}`);
    } else if (["PREPARED", "RETURNED", "OUTCOME_UNKNOWN"].includes(state)) {
      issues.push(`${label}: lease ${work} has unresolved transition ${state}`);
    }
  }

  const returnSection = section(content, "## Pending Return Inbox", ["## Detours And Recall"]);
  const duplicateReturns = duplicateValues(tableFirstColumnValues(returnSection));
  if (duplicateReturns.length) issues.push(`${label}: duplicate pending return ${duplicateReturns.join(", ")}`);
  for (const [receipt] of tableRows(returnSection, /^Receipt$/i)) {
    issues.push(`${label}: pending return ${receipt} requires reconciliation`);
  }

  const detourSection = section(content, "## Detours And Recall", [
    "## Active Work",
    "## Decisions And Blockers",
    "## Safe Continuation",
    "## Next-Best-Action",
  ]);
  for (const row of tableRows(detourSection, /^ID$/i)) {
    if (row.at(-1) === "RETURN_DUE") issues.push(`${label}: detour ${row[0]} is due for return`);
  }

  return issues;
}

function concreteLine(value) {
  return typeof value === "string" && Boolean(value.trim()) && !/[\r\n]/.test(value) &&
    !/<[^>]*>/.test(value) && value.trim().toLowerCase() !== "none";
}

// Bind observations to semantic ownership and state, not mutable receipt prose.
export function readProductionContinuation(content) {
  const issues = [];
  const fail = (reason) => issues.push(`Production continuation: ${reason}`);
  const body = section(content, "## Next-Best-Action", ["<!-- vydykhai:project-state:end -->"]);
  const blocks = [...body.matchAll(/^```json\s*\n([\s\S]*?)^```\s*$/gm)];
  let value;
  try {
    if (blocks.length !== 1) throw new Error("one JSON record required");
    value = JSON.parse(blocks[0][1]);
    if (!value || Array.isArray(value) || typeof value !== "object") throw new Error("object required");
  } catch {
    fail("Next-Best-Action needs one valid JSON record");
    return { value: null, key: null, issues };
  }
  for (const field of ["id", "work", "action", "owner", "state", "evidence"]) {
    if (!concreteLine(value[field])) fail(`${field} is missing or unresolved`);
  }
  if (value.schemaVersion !== 1) fail("schemaVersion must be 1");
  if (!["READY", "WORKING", "WAITING"].includes(value.state)) fail("state must be READY, WORKING, or WAITING");
  if (value.state === "WAITING" && !concreteLine(value.resumeWhen)) fail("WAITING needs a concrete resumeWhen");
  if (value.obligation !== undefined && !concreteLine(value.obligation)) fail("invalid obligation reference");
  const orchestrator = content.match(/^Orchestrator health:.*\|\s*Context:\s*([^|\n]+)/m)?.[1]?.trim();
  if (!concreteLine(orchestrator)) fail("current orchestrator context is unresolved");
  if (value.state === "READY" && value.owner !== orchestrator) fail("READY must belong to the current orchestrator");
  const leases = tableRows(section(content, "## Execution Leases", ["## Pending Return Inbox"]), /^Work$/i);
  const matches = leases.filter(([work]) => work === value.work || work.startsWith(`${value.work} `));
  if (matches.length > 1) fail("work resolves to more than one lease");
  const lease = matches[0];
  const taskOwner = lease?.[2]?.split(/\s+\/\s+/).includes(value.owner);
  if (value.state === "WORKING" &&
      (!lease || !["STARTED", "WORKING"].includes(lease[1]) ||
       !taskOwner || value.owner === orchestrator)) {
    fail("WORKING needs its matching started task lease and context");
  }
  if (value.state === "WAITING" && value.owner !== orchestrator && !taskOwner) {
    fail("WAITING needs the current orchestrator or its matching task owner");
  }
  if (lease?.[1] === "OUTCOME_UNKNOWN") fail("uncertain work needs reconciliation before continuation");
  const application = value.returnApplication;
  const retainedWait = value.retainedWait;
  const actionStart = value.actionStart;
  if (actionStart !== undefined && (!retainedWait || !validSelectedStart(actionStart, value.work) ||
      actionStart.owner !== retainedWait.start?.owner || actionStart.revision !== retainedWait.start?.revision ||
      sameNativeTurn(actionStart, retainedWait.start) ||
      (value.state === "WORKING" && (actionStart.actionId !== value.id || actionStart.evidence !== value.evidence)))) {
    fail("invalid current independent action start");
  }
  if (retainedWait !== undefined) {
    const wait = retainedWait?.action;
    const waitLeases = leases.filter(([work]) => workMatches(work, wait?.work));
    if (wait?.state !== "WAITING" || wait.work === value.work || waitLeases.length !== 1 ||
        waitLeases[0][1] !== "WAITING" || (wait.owner !== orchestrator &&
          !waitLeases[0][2]?.split(/\s+\/\s+/).includes(wait.owner)) ||
        !["id", "action", "evidence", "resumeWhen"].every(key => concreteLine(wait[key])) ||
        !Array.isArray(retainedWait.dependsOn) || !retainedWait.dependsOn.every(concreteLine) ||
        !Array.isArray(retainedWait.protectedEffects) || !retainedWait.protectedEffects.every(concreteLine) ||
        typeof retainedWait.dodSection !== "string" || !concreteLine(retainedWait.controlLine) ||
        !concreteLine(retainedWait.outcome) || !validSelectedStart(retainedWait.start, value.work) ||
        !Array.isArray(retainedWait.effects) || !retainedWait.effects.every(concreteLine)) {
      fail("invalid retained independent wait");
    }
  }
  if (application !== undefined && (!validApplicationBinding(application) ||
      !concreteLine(application.receiptId) || Object.keys(application).length !== applicationFields.length + 1 ||
      application.work !== value.work || application.actionId !== value.id ||
      (application.disposition === "EXECUTE" ? value.state !== "READY" &&
        (value.state !== "WORKING" || application.owner !== value.owner)
        : value.state !== "WAITING" || application.owner !== value.owner))) {
    fail("invalid current Return application");
  }
  const record = Object.fromEntries(["schemaVersion", "id", "work", "action", "owner", "state", "evidence", "resumeWhen"]
    .map((field) => [field, value[field] ?? null]));
  const binding = {
    schemaVersion: value.schemaVersion,
    id: value.id,
    work: value.work,
    owner: value.owner,
    state: value.state,
    orchestrator,
    leaseIdentity: lease ? { work: lease[0], state: lease[1], owner: lease[2] } : null,
    ...(retainedWait === undefined ? {} : {retainedWait}),
    ...(actionStart === undefined ? {} : {actionStart}),
  };
  return {
    value: record,
    ...(value.launchReceipt === undefined ? {} : {launchReceipt:value.launchReceipt}),
    // READY identifies the coordinator, not the executor. This is a view of
    // the existing lease, never a second assignment or permission to spawn.
    ...(!issues.length && value.work.length <= 180 && lease &&
      ((value.state === "READY" && lease[1] === "PREPARED") || value.state === "WORKING") &&
      concreteLine(lease[2]) && ![orchestrator, orchestrator.replace(/^codex:\/\/threads\//, "")].includes(lease[2]) &&
      !/\s+\/\s+/.test(lease[2]) && lease[2].length <= 256 && (!application || application.owner === lease[2])
      ? {ownerRoute:{work:value.work, worker:lease[2], next:value.state === "READY" ? "action-receipt" : "retain-worker"}} : {}),
    ...(application === undefined ? {} : { returnApplication: application }),
    ...(value.obligation === undefined ? {} : { obligation: value.obligation }),
    ...(retainedWait === undefined ? {} : { retainedWait }),
    ...(actionStart === undefined ? {} : { actionStart }),
    orchestrator,
    binding,
    issues,
    key: issues.length ? null : sha256(JSON.stringify(binding)),
  };
}

const heldReturn = (status, reason, details = {}) => ({status, reason, ...details, replayAuthorized: false});
const returnDecision = ({result = null, next = null, taskDisposition = null, currentAuthority}) =>
  sha256(canonicalJson({result, next, taskDisposition,
    ...(Object.hasOwn(currentAuthority ?? {}, "reviewReadback") ? {reviewReadback:currentAuthority.reviewReadback} : {}),
    ...(Object.hasOwn(currentAuthority ?? {}, "review") ? {reviewAuthority:currentAuthority.review} : {}),
    ...(Object.hasOwn(currentAuthority ?? {}, "resources") ? {resources:currentAuthority.resources} : {})}));
const returnSnapshot = current => ({
  stateSha256: sha256(current.state), outboxSha256: sha256(current.outbox),
  graphSha256: sha256(current.graph), decisionSha256: returnDecision(current),
});

function replaceReturnSection(state, heading, end, update) {
  const body = section(state, heading, [end], {stopAtPeerHeading: true});
  const start = state.indexOf(heading) + heading.length;
  return state.slice(0, start) + update(body) + state.slice(start + body.length);
}

const leaseRows = state => tableRows(section(state, "## Execution Leases", ["## Pending Return Inbox"]), /^Work$/i);
const workMatches = (name, key) => concreteLine(key) && (name === key || name.startsWith(key + " "));
const resourceWorkKey = name => name?.match(/^\[[^\]]+\]|^\S+/)?.[0];
const inboxRows = state => tableRows(section(state, "## Pending Return Inbox", ["## Detours And Recall"]), /^Receipt$/i);
const currentDodSection = state => section(state, "## Current DOD", ["## Execution Leases"], {stopAtPeerHeading: true});
const putAction = (state, record) =>
  replaceReturnSection(state, "## Next-Best-Action", "<!-- vydykhai:project-state:end -->", body =>
    body.replace(/^\x60\x60\x60json\s*\n[\s\S]*?^\x60\x60\x60\s*$/m,
      () => "\x60\x60\x60json\n" + JSON.stringify(record) + "\n\x60\x60\x60\n"));
const putDod = (state, body, controlLine) =>
  replaceReturnSection(replaceReturnSection(state, "## Current DOD", "## Execution Leases", () => body),
    "## Control Snapshot", "## Current DOD", snapshot =>
      snapshot.replace(/^DOD Control Line: [^\r\n]+/m, () => "DOD Control Line: " + controlLine));
const startFields = ["work", "revision", "owner", "authority", "contextEpoch", "actionId", "stateSha256",
  "turnId", "source", "evidence"];
const validSelectedStart = (start, work) => start?.work === work && digest(start?.stateSha256) &&
  startFields.every(key => concreteLine(start[key]));
const selectStart = observed => Object.fromEntries(startFields.map(key => [key, observed[key]]));
const sameNativeTurn = (a, b) => a?.turnId === b?.turnId || a?.source === b?.source;
const selectedReturnMatches = (result, {value, retainedWait, actionStart}) => {
  const latest = actionStart ?? (value.id === retainedWait.start.actionId || value.state === "WAITING"
    ? retainedWait.start : null);
  return value.state !== "READY" && latest && result.previousActionId === value.id &&
    canonicalJson(result.start ?? null) === canonicalJson(retainedWait.start) &&
    canonicalJson(result.actionStart ?? result.start ?? null) === canonicalJson(latest);
};
const routeBindingMatches = (route, app) => route?.valid && app &&
  applicationFields.every(key => route.application?.[key] === app[key]);

function returnApplicationCheck(state, graph, manifest, application, outbox, next) {
  const operational = [];
  const issues = validateProjectState(state, manifest, operational);
  const leases = leaseRows(state);
  const adoption = readCapabilityAdoption(section(state, "## Control Snapshot", ["## Current DOD"]), leases);
  const unrelated = new Set();
  for (const [id, sender] of inboxRows(state)) {
    const work = sender?.split(/\s+\/\s+/)[0];
    const receipt = outbox.returns.find(row => row.id === id && row.valid);
    const matches = leases.filter(([name]) => workMatches(name, work));
    if (outbox.pendingReturnIds.includes(id) && receipt &&
        work === receipt.fields["Task / context / PR / commit / artifact"].split(/\s+\/\s+/)[0] &&
        matches.length === 1 && ![application.sourceWork, application.work].some(key => workMatches(matches[0][0], key))) {
      unrelated.add(`Project State: pending return ${id} requires reconciliation`);
    }
  }
  const pending = tableRows(section(graph, "## Pending Memory Events", ["## Live Retrieval Probes"],
    {stopAtPeerHeading: true}), /^Event$/i);
  const pendingIds = pending.filter(row => row.at(-1) === "PENDING").map(row => row[0]);
  const result = [...issues.filter(issue => !unrelated.has(issue) &&
    (application.disposition !== "WAIT" || !operational.includes(issue))),
    ...adoption.issues, ...validateMemoryGraph(graph, manifest, {inspectionOnly: true})];
  if (duplicateValues(pending.map(row => row[0])).length) result.push("Project Memory Graph: duplicate memory event");
  if ((pendingIds.length || next.memoryEvents !== undefined) && (!Array.isArray(next.memoryEvents) ||
      !next.memoryEvents.every(id => pending.some(row => row[0] === id)))) {
    result.push("current action memory dependencies are unresolved");
  } else if (pendingIds.some(id => next.memoryEvents.includes(id))) {
    result.push("current action depends on a pending memory event");
  }
  return result;
}

// The current authority export authenticates this projection of the existing
// native claim and the verdict's origin. Hashes bind readback, not authorship.
function returnReviewIssue(current, outbox, parentReceipt, orchestrator) {
  const {currentAuthority: authority, taskDisposition: task, state} = current;
  const review = task?.review, dispatch = review?.dispatch;
  const enrolled = Object.hasOwn(authority ?? {}, "review");
  if (!enrolled && !(dispatch && typeof dispatch === "object")) return null;
  const expected = authority?.review, claim = expected?.claim, original = claim?.reviewDispatch;
  const manager = /^codex:\/\/threads\/([a-f0-9-]{36})$/i.exec(orchestrator)?.[1] ?? orchestrator;
  if (!currentNativeAuthority(authority, state, task) || !concreteLine(manager) || claim?.owner !== manager ||
      !concreteLine(original?.receipt) || !concreteLine(original?.actor) ||
      claim.receipt !== original.receipt || !Array.isArray(claim.targets) ||
      claim.targets.length !== 1 || claim.targets[0] !== original.actor) {
    return "current authority lacks the authenticated independent review claim";
  }
  if (review?.required !== true || dispatch?.receipt !== original.receipt || dispatch?.actor !== original.actor ||
      original.receipt === parentReceipt || !concreteLine(expected.candidate) || expected.candidate !== task.candidate ||
      !digest(expected.sourceSha256) || !digest(expected.verdictSha256)) {
    return "independent review binding mismatches the current candidate or parent Return";
  }
  const verdict = review.verdict;
  const row = outbox.returns.find(entry => entry.id === original.receipt);
  const [work, actor] = row?.fields["Task / context / PR / commit / artifact"].split(/\s+\/\s+/) ?? [];
  if (!row?.valid || row.sha256 !== expected.sourceSha256 || work !== task.work || actor !== original.actor ||
      !["CHECKPOINT_READY","ACCEPT","ACCEPT_WITH_FOLLOWUPS","NEEDS_FIXES"].includes(row.rawStatus) ||
      verdict?.id !== original.receipt || verdict?.reviewer !== original.actor ||
      !["work","revision","candidate","plan","ledger"].every(key => verdict[key] === task[key]) ||
      sha256(canonicalJson(verdict)) !== expected.verdictSha256) {
    return "exact durable review Return and verdict are missing or mismatched";
  }
  return null;
}

function finalReturnReviewIssue(current, source) {
  const {taskDisposition: task, result} = current;
  const anchor = task?.candidate;
  const verdict = task?.review?.verdict;
  const parts = source.fields["Task / context / PR / commit / artifact"].split(/\s+\/\s+/);
  if (!current.currentAuthority?.review || typeof anchor !== "string" ||
      !/^(?:git:(?:[0-9a-f]{40}|[0-9a-f]{64})|sha256:[0-9a-f]{64})$/.test(anchor) ||
      source.rawStatus !== "ACCEPT" || result?.scope !== "PARENT_DOD" || result.sha256 !== source.sha256 ||
      result.work !== task.work || parts.length < 3 || parts[0] !== task.work ||
      parts[1] !== result.owner || parts.at(-1) !== anchor || verdict?.finalReturnSha256 !== source.sha256 ||
      verdict.effectsSha256 !== sha256(canonicalJson(task.assignment?.effects ?? null))) {
    return "final independent review must cover the exact owner Return, immutable candidate and effect scope";
  }
  const resources = current.currentAuthority.resources;
  if ((resources && resources.phase !== "unaffected") || Object.hasOwn(verdict, "resourcesSha256")) {
    if (!resources || verdict.resourcesSha256 !== sha256(canonicalJson(resources)))
      return "final independent review does not cover the current resource observation";
  }
  return null;
}

function inspectReturn(request, current, {readback = false} = {}) {
  const stop = reason => ({stop: heldReturn("HELD", reason)});
  if (!concreteLine(request?.receiptId) || !digest(request.stateSha256) ||
      ![current?.state, current?.outbox, current?.graph].every(v => typeof v === "string")) {
    return stop("exact prior State, current exports and Return receipt id required");
  }
  const outbox = validateDurableOutbox(current.outbox);
  const source = outbox.returns.find(row => row.id === request.receiptId);
  if (!source?.valid || outbox.issues.some(issue =>
    !outbox.pendingReturnIds.some(id => issue === `Durable outbox: return ${id} requires routing`))) {
    return stop("current outbox or selected Return is missing or ambiguous");
  }
  const paired = outbox.routes.find(row => row.id === source.id);
  const continuation = readProductionContinuation(current.state);
  const reviewIssue = returnReviewIssue(current, outbox, source.id, continuation.orchestrator);
  if (reviewIssue) return stop(reviewIssue);
  if (readback && continuation.returnApplication?.receiptId === source.id &&
      continuation.returnApplication.disposition === "ACCEPT") {
    const issue = finalReturnReviewIssue(current, source);
    if (issue) return stop(issue);
  }
  return {outbox, source, paired, continuation};
}

// Compare the worker's disposition to the owner's scoped observations, not to
// the list the worker remembered to report. This grants no mutation authority.
function resourceReturnIssue(current, source, leases, closingWork, commitments, checkpoint) {
  const {result, taskDisposition:task, currentAuthority:authority} = current;
  const scope = authority?.resources;
  const plan = checkpoint?.resources;
  const markedMerge = plan?.phase === "merge" || source.statusDetail === "MERGED";
  if (!scope && !closingWork.length && !markedMerge && checkpoint?.receiptId === source.id &&
      plan?.phase === "unaffected" && validResourceScope(plan)) return null;
  if (!currentNativeAuthority(authority, current.state, task) ||
      scope?.receipt !== source.id || scope.work !== result.work || scope.revision !== result.revision || scope.owner !== result.owner ||
      !concreteLine(scope.evidence) || !Array.isArray(scope.rows) || scope.rows.length > 128)
    return "current owner's affected-resource observation required";
  if (markedMerge && scope.phase !== "merge") return "merge requires post-merge observations";
  if (!Object.hasOwn(checkpoint ?? {}, "resources") && scope.phase === "unaffected" && !scope.rows.length &&
      concreteLine(scope.priorEvidence)) return null;
  const inventory = compareResourceInventory(checkpoint, scope);
  if (inventory.status === "NOT_COMPARED" || inventory.status === "SCOPE_DIFFERS")
    return "resource observations do not cover the scope enrolled in the original lease";
  if (scope.phase === "unaffected") return null;
  let rows;
  try { rows = JSON.parse(source.fields["Artifact disposition"]); } catch {}
  if (!Array.isArray(rows) || rows.length !== scope.rows.length) return "resource disposition does not cover the observed set";
  for (const fact of scope.rows) {
    const kind = fact.id.split(":",1)[0];
    const row = rows.find(r => r?.id === fact.id);
    if (!row) return "missing disposition: " + fact.id;
    const keyFor = work => "RESOURCE-" + sha256(canonicalJson([resourceWorkKey(work),fact.id]));
    commitments.set(keyFor(result.work), null);
    if (["temp","output"].includes(kind) && !([fact.previousBytes,fact.currentBytes].every(
        n => Number.isSafeInteger(n) && n >= 0) || concreteLine(fact.measurementLimit))) return "size change not accounted for: " + fact.id;
    if (row.action === "removed" && fact.state === "absent") continue;
    if (row.action === "accepted" && ["archive","output"].includes(kind) &&
        fact.state === "present" && concreteLine(fact.acceptedAt)) continue;
    const target = leases.filter(([name]) => workMatches(name,row.work));
    if (row.action === "keep" && fact.state !== "absent" && concreteLine(row.reason) && concreteLine(row.exit) &&
        concreteLine(row.owner) && concreteLine(row.reviewBy) && Date.parse(row.reviewBy) > Date.now() &&
        target.length === 1 && !closingWork.includes(resourceWorkKey(target[0][0])) &&
        ["PREPARED","STARTED","WORKING","WAITING"].includes(target[0][1]) && target[0][2] === row.owner) {
      const work = resourceWorkKey(target[0][0]), key = keyFor(work);
      const cells = [key, work, fact.id + ": " + row.reason, row.exit + " by " + row.reviewBy,
        row.owner + "; Return " + source.id, "OPEN"];
      commitments.set(key, "| " + cells.map(c => c.replaceAll("|","&#124;")).join(" | ") + " |");
      continue;
    }
    return "unresolved resource: " + fact.id;
  }
  return null;
}

function prepareReturnApplication(request, current, manifest) {
  const inspection = inspectReturn(request, current);
  if (inspection.stop) return inspection.stop;
  const {outbox, source, paired, continuation} = inspection;
  const {result, next, taskDisposition: task, state, graph} = current;
  const stop = (reason, status = "HELD") => heldReturn(status, reason);
  if (continuation.retainedWait && [result?.work, task?.work].includes(continuation.retainedWait.action?.work)) {
    return stop("restore the retained wait as the current action before applying its Return", "LIMITED");
  }
  if (paired) return stop(paired.application
    ? "bound Return Route already exists; reconcile any unobserved next operation without replay"
    : "legacy Return Route is delivery evidence only; reconcile its application before proceeding",
  paired.application ? "ALREADY_RECORDED" : "LIMITED");
  const prior = continuation.returnApplication;
  if (prior && (!outbox.routes.some(row => row.id === prior.receiptId && routeBindingMatches(row, prior)) ||
      (prior.disposition === "EXECUTE" && result?.previousActionId !== prior.actionId))) {
    return stop("prior State publication or next operation requires reconciliation", "OUTCOME_UNKNOWN");
  }
  const expected = returnSnapshot(current);
  if (expected.stateSha256 !== request.stateSha256) return stop("prior State no longer matches", "CONFLICT");
  if (task?.action === "halt" && next?.kind !== "WAIT") return stop("safety stop; no action invoked");
  const {value, orchestrator} = continuation;
  const leases = leaseRows(state);
  const sourceLeases = leases.filter(([name]) => workMatches(name, result?.work));
  const targetLeases = leases.filter(([name]) => workMatches(name, task?.work));
  const [sourceLease] = sourceLeases, [targetLease] = targetLeases;
  const sameWork = result?.work === task?.work;
  const managerResult = result?.owner === orchestrator && outbox.routes.some(row => row.valid &&
    row.application?.disposition === "EXECUTE" && row.application.owner === result.owner &&
    row.application.work === result.work && row.application.revision === result.revision &&
    row.application.actionId === result.previousActionId);
  if (continuation.issues.length || !task || sourceLeases.length !== 1 || targetLeases.length !== 1 ||
      (!sameWork && sourceLease === targetLease) ||
      [sourceLease[1], targetLease[1]].some(s => ["CLOSED", "OUTCOME_UNKNOWN"].includes(s)) ||
      result?.sha256 !== source.sha256 || ![result.revision, result.owner, result.evidence].every(concreteLine) ||
      (!managerResult && !sourceLease[2]?.split(/\s+\/\s+/).includes(result.owner)) ||
      (sameWork && result.revision !== task.revision) ||
      (task.owner !== orchestrator && !targetLease[2]?.split(/\s+\/\s+/).includes(task.owner))) {
    return stop("Return source lease or next assignment identity is unresolved");
  }
  if (![result.work, task.work].includes(value.work) || (!sameWork && result.parentWork !== task.work)) {
    return stop("Return is outside the current action and accepted parent assignment; current action retained", "LIMITED");
  }
  const kind = next?.kind;
  if (!["EXECUTE", "WAIT", "ACCEPT"].includes(kind) ||
      !["id", "owner", "action", "evidence"].every(key => concreteLine(next[key])) ||
      next.id === value.id || (kind !== "EXECUTE" && !concreteLine(next.resumeWhen))) {
    return stop("a material next action with exact owner and evidence is required");
  }
  const dod = bulletFields(section(state, "## Current DOD", ["## Execution Leases"], {stopAtPeerHeading: true}).split("\n"));
  const outcome = dod.fields.get("Current DOD"), proof = dod.fields.get("Accepted proof"), remaining = dod.fields.get("Remaining");
  if (dod.duplicates.length || ![outcome, proof, remaining].every(concreteLine) || result.dod !== outcome) {
    return stop("exact current parent DOD, retained proof and remaining work required");
  }
  const selected = continuation.retainedWait;
  if (selected && (task.work !== value.work || task.revision !== selected.start.revision ||
      task.owner !== selected.start.owner || targetLease[2] !== selected.start.owner || outcome !== selected.outcome ||
      (kind === "ACCEPT" && result.owner !== selected.start.owner) ||
      (sameWork && !selectedReturnMatches(result, continuation)) ||
      (["EXECUTE", "ACCEPT"].includes(kind) &&
        canonicalJson(task.assignment?.effects ?? null) !== canonicalJson(selected.effects)))) {
    return stop("operation is outside the selected parent start, assignment or retained effects", "LIMITED");
  }
  const assignment = evaluateCurrentAssignment(task);
  if (assignment.status !== "PASS") return stop(assignment.reason);
  const obligation = task.assignment.obligations.find(row => row.id === next.obligation);
  const sourceStatus = source.fields.Status;
  const waitReadback = result.previousWait?.evidence === value.evidence && concreteLine(result.previousWait.id) &&
    (!continuation.obligation || continuation.obligation === result.previousWait.id) ? result.previousWait : null;
  if (kind === "EXECUTE" && value.state === "WAITING" && waitReadback?.status !== "SATISFIED") {
    return stop("current gate is not evidenced as satisfied; preserve the existing action", "LIMITED");
  }
  if (kind === "WAIT") {
    const priorGate = continuation.obligation ?? waitReadback?.id;
    if (value.state === "WAITING" && waitReadback?.status === "PENDING" && priorGate === waitReadback.id &&
        next.obligation === priorGate && value.evidence === next.evidence &&
        value.resumeWhen === next.resumeWhen && value.owner === next.owner &&
        obligation?.state === "WAITING" && obligation.owner === next.owner &&
        obligation.evidence === next.evidence && obligation.resumeWhen === next.resumeWhen) {
      return stop("existing source-backed gate remains pending; preserve the current action without claiming application", "LIMITED");
    }
    if (obligation?.state !== "WAITING" || obligation.owner !== next.owner ||
        obligation.evidence !== next.evidence || obligation.resumeWhen !== next.resumeWhen ||
        (task.pause === "CLEARED" && task.effects === "RECONCILED" &&
         task.assignment.obligations.some(row => row.state === "READY")) ||
        (value.state === "WAITING" && (!priorGate || priorGate === next.obligation || value.evidence === next.evidence))) {
      return stop("WAIT must record a distinct current external gate and owner, not unchanged or ready work");
    }
  } else {
    if (sourceStatus === "OUTCOME_UNKNOWN" || task.action !== (kind === "EXECUTE" ? "execute" : "accept")) {
      return stop("Return does not authorize the requested operation");
    }
    const pin = task.assignment?.impact;
    const route = pin ? deriveMemoryRoute(graph,pin.request,{impact:true,scope:pin.scope ?? undefined}) : undefined;
    const disposition = evaluateTaskDisposition(task,current.currentAuthority?.reviewReadback,route);
    if (disposition.status !== "PASS") return heldReturn(disposition.status, disposition.reason,
      disposition.ownerNext ? {ownerNext:disposition.ownerNext, dispatch:disposition.dispatch} : {});
    if (kind === "EXECUTE" && (obligation?.state !== "READY" || obligation.owner !== next.owner ||
        next.owner !== task.owner || obligation.evidence !== next.evidence ||
        (!sameWork && next.owner !== orchestrator && ["STARTED", "WORKING"].includes(targetLease[1])) ||
        evaluateWorkRouting(task.routing, {work: task.work, revision: task.revision,
          actor: next.owner, orchestrator}).status !== "PASS")) {
      return stop("current owned execution obligation and enrolled route are required");
    }
    if (kind === "ACCEPT" && (!sameWork || source.rawStatus !== "ACCEPT" || result.scope !== "PARENT_DOD" ||
        task.acceptanceEvidence !== result.evidence || next.owner !== orchestrator)) {
      return stop("only accepted parent DOD evidence can close the parent");
    }
    if (kind === "ACCEPT" && task.review.required !== true) {
      return stop("parent closure here requires the existing independent acceptance verdict", "LIMITED");
    }
    if (kind === "ACCEPT") {
      const issue = finalReturnReviewIssue(current, source);
      if (issue) return stop(issue);
    }
  }

  const closesChild = !sameWork && !managerResult && source.rawStatus === "ACCEPT" && result.scope === "CHILD_OUTCOME";
  const closingWork = kind === "ACCEPT" || closesChild ? [resourceWorkKey(sourceLease[0])] : [];
  let checkpoint;
  try { checkpoint = JSON.parse(sourceLease[6]); } catch { /* Older leases may have a plain-text checkpoint. */ }
  const enrolled = Object.hasOwn(checkpoint ?? {}, "resources");
  const commitments = new Map();
  if (closingWork.length || enrolled || source.statusDetail === "MERGED" ||
      current.currentAuthority?.resources) {
    let issue = resourceReturnIssue(current, source, leases, closingWork, commitments, checkpoint);
    if (!issue && closingWork.length && tableRows(section(state, "## Detours And Recall", ["## Next-Best-Action"]), /^ID$/i)
        .some(row => /^RESOURCE-[a-f0-9]{64}$/.test(row[0]) && closingWork.includes(resourceWorkKey(row[1])) &&
          ["OPEN","RETURN_DUE"].includes(row[5]) && !commitments.has(row[0]))) issue = "existing resource commitment still needs an owner";
    if (issue) return heldReturn("HELD", issue, {ownerNext:"RECONCILE_RESOURCES", owner:result.owner});
  }
  const application = {receiptId: source.id, sourceSha256: source.sha256,
    priorStateSha256: expected.stateSha256, graphSha256: expected.graphSha256,
    sourceWork: result.work, sourceRevision: result.revision, sourceOwner: result.owner, work: task.work, revision: task.revision,
    actionId: next.id, owner: next.owner, disposition: kind, authority: task.authority,
    decisionSha256: expected.decisionSha256};
  const record = {schemaVersion: 1, id: next.id, work: task.work, action: next.action,
    owner: kind === "EXECUTE" ? orchestrator : next.owner,
    state: kind === "EXECUTE" ? "READY" : "WAITING", evidence: next.evidence,
    ...(kind === "EXECUTE" ? {} : {resumeWhen: next.resumeWhen}),
    ...(kind === "WAIT" ? {obligation: next.obligation} : {}), returnApplication: application};
  if (continuation.retainedWait) record.retainedWait = continuation.retainedWait;
  if (kind !== "ACCEPT" && continuation.actionStart) record.actionStart = continuation.actionStart;
  const settled = "No remaining work for this accepted DOD";
  const snapshot = state.replace(/^Snapshot as of: [^\r\n]+/m, () => `Snapshot as of: Return application ${source.id}`);
  let candidate = replaceReturnSection(snapshot, "## Control Snapshot", "## Current DOD", body =>
    body.replace(/^DOD Control Line: [^\r\n]+/m, () =>
      `DOD Control Line: ${outcome} -> ${kind === "ACCEPT" ? result.evidence : proof} -> ${kind === "ACCEPT" ? settled : remaining} -> ${next.action}`));
  if (kind === "ACCEPT") candidate = replaceReturnSection(candidate, "## Current DOD", "## Execution Leases", body =>
    body.replace(/^- Accepted proof: [^\r\n]+/m, () => `- Accepted proof: ${result.evidence}`)
      .replace(/^- Remaining: [^\r\n]+/m, () => `- Remaining: ${settled}`));
  candidate = replaceReturnSection(candidate, "## Execution Leases", "## Pending Return Inbox", body =>
    body.split("\n").map(line => {
      const row = tableRows(line, /^Work$/i)[0];
      const isSource = row?.[0] === sourceLease[0] && (!managerResult || kind === "ACCEPT"),
        targetWait = kind === "WAIT" && row?.[0] === targetLease[0];
      if (!isSource && !targetWait) return line;
      const closeChild = !sameWork && isSource && source.rawStatus === "ACCEPT" && result.scope === "CHILD_OUTCOME";
      row[1] = kind === "ACCEPT" || closeChild ? "CLOSED" : "WAITING"; // No first action observed yet.
      if (row.length === 8) {
        let checkpoint;
        try { checkpoint = JSON.parse(row[6]); } catch { /* Legacy checkpoint prose. */ }
        if (!checkpoint || checkpoint.receiptId === source.id || row[1] === "CLOSED") {
          row[6] = !sameWork && isSource ? result.evidence
            : kind === "EXECUTE" ? `${next.id}: ${next.action}` : next.resumeWhen;
        }
      }
      return `| ${row.map(cell => cell.replaceAll("|", "\\|")).join(" | ")} |`;
    }).join("\n"));
  candidate = replaceReturnSection(candidate, "## Pending Return Inbox", "## Detours And Recall", body =>
    body.split("\n").filter(line => tableRows(line, /^Receipt$/i)[0]?.[0] !== source.id).join("\n"));
  if (commitments.size) candidate = replaceReturnSection(candidate, "## Detours And Recall", "## Next-Best-Action", body => {
    const retained = body.split("\n").filter(line => !commitments.has(line.match(/^\| (RESOURCE-[a-f0-9]{64}) \|/)?.[1]));
    return [...retained.join("\n").trimEnd().split("\n"), ...[...commitments.values()].filter(Boolean), ""].join("\n");
  });
  candidate = replaceReturnSection(candidate, "## Next-Best-Action", "<!-- vydykhai:project-state:end -->", body =>
    body.replace(/^\`\`\`json\s*\n[\s\S]*?^\`\`\`\s*$/m, () => "\`\`\`json\n" + JSON.stringify(record) + "\n\`\`\`\n"));
  const issues = returnApplicationCheck(candidate, graph, manifest, application, outbox, next);
  const applied = readProductionContinuation(candidate).returnApplication;
  if (applied?.receiptId !== source.id || applied.actionId !== next.id) issues.push("current action was not replaced");
  if (kind === "ACCEPT") {
    const accepted = bulletFields(section(candidate, "## Current DOD", ["## Execution Leases"],
      {stopAtPeerHeading: true}).split("\n")).fields;
    if (accepted.get("Accepted proof") !== result.evidence || accepted.get("Remaining") !== settled) {
      issues.push("accepted proof and remaining DOD did not render exactly");
    }
  }
  if (issues.length) return heldReturn("HELD", "candidate failed existing control validation", {issues});
  return {status: "CANDIDATE", candidate, expected, candidateSha256: sha256(candidate),
    receiptId: source.id, work: task.work, revision: task.revision, disposition: kind, next, orchestrator,
    replayAuthorized: false};
}

function boundReturnRoute(current, inspection) {
  const {source, continuation: {returnApplication: applied, orchestrator, value}} = inspection;
  return createReturnRoute({returnReceiptId: source.id, consumer: orchestrator, routedNextAction: value.action,
    evidence: value.evidence, application: {...Object.fromEntries(applicationFields.map(key => [key, applied[key]])),
      stateSha256: sha256(current.state)}});
}

function matchesReturnAction(observed, binding) {
  return Object.keys(binding).every(key => observed?.[key] === binding[key]);
}

function observedReturnAction(observed, binding) {
  return ["FIRST_ACTION", "TERMINAL_RETURN"].includes(observed?.kind) && digest(observed.observedStateSha256) &&
    concreteLine(observed.turnId) && concreteLine(observed.evidence) && matchesReturnAction(observed, binding);
}

function observedWorkingState(observed, binding, current, seen) {
  const {value, returnApplication, issues, retainedWait, actionStart} = seen.continuation;
  return observed?.kind === "FIRST_ACTION" && observedReturnAction(observed, binding) &&
    sha256(current.state) === observed.observedStateSha256 && !issues.length &&
    value.state === "WORKING" && value.id === binding.actionId && value.work === binding.work &&
    value.owner === binding.owner && value.evidence === observed.evidence &&
    returnApplication?.receiptId === binding.receiptId && routeBindingMatches(seen.paired, returnApplication) &&
    seen.paired.application.stateSha256 === binding.stateSha256 &&
    (!retainedWait || (actionStart && canonicalJson(actionStart) === canonicalJson(selectStart(observed))));
}

function observedTerminalReturn(observed, binding, current, seen) {
  const {value, issues} = seen.continuation;
  const receipt = seen.outbox.returns.find(row => row.id === observed.returnReceiptId && row.valid);
  const result = current.result;
  return observed.kind === "TERMINAL_RETURN" && !issues.length &&
    sha256(current.state) === observed.observedStateSha256 && receipt?.id !== binding.receiptId &&
    receipt && seen.outbox.pendingReturnIds.includes(receipt.id) && result?.sha256 === receipt.sha256 &&
    result.work === binding.work && result.owner === binding.owner && result.revision === binding.revision &&
    result.previousActionId === binding.actionId && result.evidence === observed.evidence &&
    value.state === "READY" && value.work === binding.work && value.id !== binding.actionId &&
    value.evidence === receipt.id && inboxRows(current.state).some(([id, sender]) =>
      id === receipt.id && sender === `${binding.work} / ${binding.owner}`);
}

function currentNativeAuthority(receipt, state, task) {
  const current = evaluateCurrentAssignment(task);
  return current.status === "PASS" && receipt?.stateSha256 === sha256(state) &&
    receipt.work === task.work && receipt.owner === task.owner && receipt.revision === task.revision &&
    receipt.contextEpoch === task.assignment.contextEpoch && concreteLine(receipt.evidence) &&
    receipt.direction && canonicalJson(receipt.direction) === canonicalJson(task.assignment.directions.at(-1));
}

async function manualReturnApplication(input, flags) {
  if (!flags.state || !flags.graph || !flags.outbox || !flags.receipt ||
      (flags.candidate && Boolean(flags.expectStateSha) !== Boolean(input.observed))) {
    return heldReturn("LIMITED", "manual application requires current State, graph, outbox and separate authority exports");
  }
  const manifest = await loadManifest(SCRIPT_ROOT);
  const current = {...input, state: await readFile(path.resolve(flags.state), "utf8"),
    graph: (await readMemoryGraph(path.resolve(flags.graph))).text,
    outbox: await readFile(path.resolve(flags.outbox), "utf8")};
  const authority = await readJson(path.resolve(flags.receipt));
  if (!currentNativeAuthority(authority, current.state, input.taskDisposition)) {
    return heldReturn("HELD", "refresh the applicable original authority against the current State export");
  }
  current.currentAuthority = authority;
  if (!flags.expectStateSha) {
    const prepared = prepareReturnApplication(input, current, manifest);
    if (prepared.status !== "CANDIDATE") return prepared;
    const {candidate, status, ...summary} = prepared;
    if (flags.candidate) await writeFile(path.resolve(flags.candidate), candidate, {flag: "wx", mode: 0o600});
    return heldReturn("LIMITED", "candidate validated; native publication, concurrency and execution not verified",
      {...summary, phase: status, candidateFile: flags.candidate ? path.resolve(flags.candidate) : null});
  }
  const seen = inspectReturn(input, current, {readback:true});
  if (seen.stop) return seen.stop;
  const {returnApplication: applied, retainedWait, value, issues} = seen.continuation;
  if (issues.length || applied?.receiptId !== input.receiptId ||
      applied.priorStateSha256 !== input.stateSha256 || applied.sourceSha256 !== seen.source.sha256 ||
      applied.graphSha256 !== sha256(current.graph) || applied.decisionSha256 !== returnDecision(current) ||
      (retainedWait && applied.sourceWork === applied.work &&
        canonicalJson(current.result?.start ?? null) !== canonicalJson(retainedWait.start))) {
    return heldReturn("HELD", "State, Return or current decision does not match candidate readback");
  }
  const controlIssues = returnApplicationCheck(current.state, current.graph, manifest, applied, seen.outbox, input.next);
  if (controlIssues.length) return heldReturn("HELD", "readback failed existing control validation", {issues: controlIssues});
  const binding = {receiptId: applied.receiptId, work: applied.work, revision: applied.revision,
    actionId: applied.actionId, owner: applied.owner, authority: applied.authority, stateSha256: flags.expectStateSha};
  if (input.observed) {
    if (seen.paired?.fields["Routed next action"] !== input.next?.action ||
        seen.paired?.fields.Evidence !== input.next?.evidence ||
        seen.paired?.fields.Consumer !== seen.continuation.orchestrator) {
      return heldReturn("HELD", "observed action does not match the bound Return Route");
    }
    if (flags.candidate) {
      const observed = input.observed;
      const priorStart = seen.continuation.actionStart ?? retainedWait?.start;
      if (!retainedWait || applied.disposition !== "EXECUTE" || value.state !== "READY" ||
          sha256(current.state) !== binding.stateSha256 || !routeBindingMatches(seen.paired, applied) ||
          seen.paired.application.stateSha256 !== binding.stateSha256 ||
          observed.kind !== "FIRST_ACTION" || !matchesReturnAction(observed, binding) ||
          !validSelectedStart(observed, value.work) || sameNativeTurn(observed, priorStart) ||
          sameNativeTurn(observed, retainedWait.start) || observed.contextEpoch !== authority.contextEpoch ||
          observed.readbackEvidence !== input.taskDisposition.assignment.readback.evidence ||
          !Number.isSafeInteger(observed.readbackSequence) || observed.readbackSequence < 0 ||
          !Number.isSafeInteger(observed.sequence) || observed.sequence <= observed.readbackSequence ||
          input.taskDisposition.pause !== "CLEARED" || input.taskDisposition.effects !== "RECONCILED") {
        return heldReturn("HELD", "corrected action requires a fresh owner turn bound to the exact READY State and Return Route");
      }
      const candidate = putAction(replaceReturnSection(current.state, "## Execution Leases", "## Pending Return Inbox", body =>
        body.split("\n").map(line => tableRows(line, /^Work$/i)[0]?.[0] === seen.continuation.binding.leaseIdentity?.work
          ? line.replace(/^(\s*\|[^|]*\|\s*)(WAITING|PREPARED|STARTED)(?=\s*\|)/, "$1WORKING") : line).join("\n")),
      {...value, owner:observed.owner, state:"WORKING", evidence:observed.evidence,
        returnApplication:applied, retainedWait, actionStart:selectStart(observed)});
      const issues = returnApplicationCheck(candidate, current.graph, manifest, applied, seen.outbox, input.next);
      if (issues.length) return heldReturn("HELD", "corrected WORKING candidate failed control validation", {issues});
      await writeFile(path.resolve(flags.candidate), candidate, {flag:"wx", mode:0o600});
      return heldReturn("LIMITED", "observed WORKING candidate validated; publish against unchanged READY State",
        {phase:"WORKING_CANDIDATE", candidateSha256:sha256(candidate), dispatch:"NOT_INVOKED"});
    }
    if (!observedWorkingState(input.observed, binding, current, seen)) {
      return heldReturn("HELD", "observed action does not match current WORKING State and bound Return Route");
    }
    return heldReturn("LIMITED", "working State and declared observation match; native authenticity is host-owned",
      {phase: "WORKING_READBACK", binding, firstAction: "DECLARED_MATCH", routeReadback: true});
  }
  if (sha256(current.state) !== flags.expectStateSha || value.state === "WORKING") {
    return heldReturn("HELD", "exported State is not the exact candidate");
  }
  const route = boundReturnRoute(current, seen);
  const routeMatches = seen.paired?.sha256 === sha256(markedBlocks(route, "return-route", "Return Route").blocks[0]);
  if (seen.paired && !routeMatches) return heldReturn("LIMITED", "existing route is not this application; do not append another");
  return heldReturn("LIMITED", "exact exported readback matched; native concurrency and observation authenticity are host-owned",
    {phase: "STATE_READBACK", binding, disposition: applied.disposition, nextAction: value.action,
      firstAction: applied.disposition === "EXECUTE" ? "UNVERIFIED" : "NOT_REQUIRED",
      returnRoute: routeMatches ? undefined : route, routeReadback: routeMatches});
}

// For a bound review, readCurrent supplies the same currentAuthority export as
// manual --receipt, refreshed for each State read. The host must authenticate
// enrollment, the exact claim, actor and verdict from their original sources.
// CAS guards current State/outbox/decision; it cannot establish authorship.
// A transport error is not evidence of non-delivery; a duplicate never rewrites.
export async function applyReturnApplication(request, host) {
  const stop = (status, reason, details) => heldReturn(status, reason, details);
  if (typeof host?.readCurrent !== "function" ||
      !["compareAndSwapState", "appendReturnRoute"].every(key => typeof host[key] === "function")) {
    return stop("LIMITED", "guarded State and Return host callbacks unavailable");
  }
  const read = (receiptId = request?.receiptId) => host.readCurrent({receiptId});
  let stage = "current read";
  let details, reconcile;
  try {
    const manifest = await loadManifest(SCRIPT_ROOT);
    const prepared = prepareReturnApplication(request, await read(), manifest);
    if (prepared.status !== "CANDIDATE") return prepared;
    const {candidate, expected, next, status, ...summary} = prepared;
    details = summary;
    if (next.kind === "EXECUTE" && typeof host.runNext !== "function") {
      return stop("LIMITED", "no enrolled handler for the ready operation", details);
    }
    reconcile = (status, reason, changed) => stop(status, reason, {...details,
      recovery: {stage, owner: prepared.orchestrator, changed, receipt:request.receiptId,
        operation:"CHECK_PUBLISHED_EVIDENCE", replayAuthorized:false}});
    stage = "State publication";
    const write = await host.compareAndSwapState({receiptId: request.receiptId, expected, candidate});
    if (write === "CONFLICT") return stop("CONFLICT", "guarded State publication refused", details);
    if (write !== "APPLIED") return reconcile("OUTCOME_UNKNOWN", "State publication not confirmed", ["state"]);
    stage = "State readback";
    const current = await read();
    if (current.state !== candidate) return reconcile("OUTCOME_UNKNOWN", "State readback differs; reconcile without rollback or dispatch", ["state"]);
    const pinned = returnSnapshot(current);
    const changed = ["decision","graph","outbox"].filter(k => pinned[k+"Sha256"] !== expected[k+"Sha256"]);
    if (changed.length) {
      return reconcile("HELD", "current authority, memory or Return changed after State publication", changed);
    }
    const stateReadback = inspectReturn(request, current, {readback:true});
    if (stateReadback.stop) return stateReadback.stop;
    const route = boundReturnRoute(current, stateReadback);
    stage = "Return Route publication";
    const appended = await host.appendReturnRoute({receiptId: request.receiptId, expected: pinned, route});
    if (appended !== "APPLIED") return stop(appended === "CONFLICT" ? "CONFLICT" : "OUTCOME_UNKNOWN",
      "Return Route publication not confirmed; no next action invoked", details);
    const live = await read();
    const seen = inspectReturn(request, live, {readback:true});
    if (seen.stop || seen.paired?.sha256 !== sha256(markedBlocks(route, "return-route", "Return Route").blocks[0])) {
      return stop("OUTCOME_UNKNOWN", "Return Route readback differs; no next action invoked", details);
    }
    const admission = returnSnapshot(live);
    if (live.state !== candidate || admission.decisionSha256 !== pinned.decisionSha256 ||
        admission.graphSha256 !== pinned.graphSha256) {
      return stop("HELD", "State or current authority changed before next operation", details);
    }
    if (next.kind !== "EXECUTE") return {status: next.kind === "ACCEPT" ? "ACCEPTED" : "WAITING",
      ...details, next, ownerNext:next.kind === "ACCEPT" ? "PARENT_ACCEPTED" : "WAIT_FOR_GATE", replayAuthorized: false};
    stage = "next operation";
    const binding = {receiptId: request.receiptId, work: details.work, revision: details.revision,
      actionId: next.id, owner: next.owner, authority: live.taskDisposition.authority, stateSha256: pinned.stateSha256};
    const observed = await host.runNext({binding, expected: admission, next, routing: live.taskDisposition.routing});
    if (!observedReturnAction(observed, binding)) {
      return stop("OUTCOME_UNKNOWN", "next operation lacks bound first-action readback; do not resend", details);
    }
    const after = await read(observed.kind === "TERMINAL_RETURN" ? observed.returnReceiptId : undefined);
    const readback = inspectReturn(request, after);
    if (readback.stop || readback.paired?.sha256 !== seen.paired.sha256 ||
        canonicalJson(after.currentAuthority?.review ?? null) !== canonicalJson(live.currentAuthority?.review ?? null) ||
        canonicalJson(readback.continuation.retainedWait ?? null) !== canonicalJson(seen.continuation.retainedWait ?? null) ||
        after.taskDisposition?.authority !== binding.authority || after.taskDisposition?.pause !== "CLEARED" ||
        after.taskDisposition.work !== binding.work || after.taskDisposition.revision !== binding.revision ||
        evaluateCurrentAssignment(after.taskDisposition).status !== "PASS" ||
        canonicalJson(after.taskDisposition.assignment.directions.at(-1)) !==
          canonicalJson(live.taskDisposition.assignment.directions.at(-1))) {
      return stop("OUTCOME_UNKNOWN", "observed operation, current authority or Return Route needs reconciliation", details);
    }
    if (observedTerminalReturn(observed, binding, after, readback)) {
      return {status: "APPLICATION_PENDING", ...details, ownerNext:"APPLY_RETURN", returnReceiptId: observed.returnReceiptId, observed, replayAuthorized: false};
    }
    if (!observedWorkingState(observed, binding, after, readback) ||
        (seen.continuation.actionStart && sameNativeTurn(observed, seen.continuation.actionStart))) {
      return stop("OUTCOME_UNKNOWN", "bound observation lacks current WORKING State or durable terminal Return; do not resend", details);
    }
    return {status: "CONTINUED", ...details, ownerNext:"AWAIT_ACTIVE_OWNER", next, observed, replayAuthorized: false};
  } catch {
    if (reconcile) return reconcile("OUTCOME_UNKNOWN", stage + " unavailable; reconcile current evidence before any dependent operation", ["unknown"]);
    return stop(stage === "current read" ? "LIMITED" : "OUTCOME_UNKNOWN",
      `${stage} unavailable; reconcile current evidence before any dependent operation`, details);
  }
}

async function manualActiveWork(input, flags) {
  const stop = heldReturn;
  const restoring = input.operation === "restore";
  if (!flags.state || !flags.graph || !flags.outbox || (!restoring && !flags.receipt) || !flags.candidate ||
      (input.operation !== undefined && !["select", "restore"].includes(input.operation)) ||
      !digest(input.stateSha256) || !concreteLine(input.work)) {
    return stop("LIMITED", "independent publication requires prior State, graph, outbox, native evidence and candidate path");
  }
  const state = await readFile(path.resolve(flags.state), "utf8");
  if (sha256(state) !== input.stateSha256) return stop("CONFLICT", "prior State no longer matches");
  const graph = (await readMemoryGraph(path.resolve(flags.graph))).text;
  const outbox = validateDurableOutbox(await readFile(path.resolve(flags.outbox), "utf8"));
  const manifest = await loadManifest(SCRIPT_ROOT);
  const waiting = readProductionContinuation(state);
  if (outbox.issues.some(issue => !outbox.pendingReturnIds.some(id =>
    issue === "Durable outbox: return " + id + " requires routing"))) {
    return stop("HELD", "current outbox cannot be verified");
  }
  if (restoring) {
    const {retainedWait: saved, returnApplication: accepted, value, binding} = waiting;
    const historical = flags.receipt ? await readFile(path.resolve(flags.receipt), "utf8") : state;
    const historicalView = readProductionContinuation(historical);
    const scopedRows = body => leaseRows(body).filter(([name]) =>
      [value?.work, saved?.action?.work].some(work => workMatches(name, work)));
    if (waiting.issues.length || !saved || accepted?.disposition !== "ACCEPT" ||
        value.work !== input.work || binding.leaseIdentity?.state !== "CLOSED" ||
        accepted.sourceWork !== value.work || accepted.revision !== saved.start.revision ||
        accepted.sourceOwner !== saved.start.owner ||
        !outbox.returns.some(row => row.valid && row.id === accepted.receiptId && row.rawStatus === "ACCEPT" &&
          row.sha256 === accepted.sourceSha256) ||
        !outbox.routes.some(row => row.id === accepted.receiptId && routeBindingMatches(row, accepted) &&
          row.application.stateSha256 === sha256(historical)) ||
        historicalView.issues.length || canonicalJson(historicalView) !== canonicalJson(waiting) ||
        currentDodSection(historical) !== currentDodSection(state) ||
        historical.match(/^DOD Control Line: .*$/m)?.[0] !== state.match(/^DOD Control Line: .*$/m)?.[0] ||
        canonicalJson(scopedRows(historical)) !== canonicalJson(scopedRows(state)) ||
        (saved.action.returnApplication && !outbox.routes.some(row =>
          row.id === saved.action.returnApplication.receiptId && routeBindingMatches(row, saved.action.returnApplication)))) {
      return stop("HELD", "restore requires the selected parent's exact accepted State and bound Return Route");
    }
    const candidate = putAction(putDod(state, saved.dodSection, saved.controlLine), saved.action);
    const issues = returnApplicationCheck(candidate, graph, manifest, accepted, outbox, input);
    if (issues.length) return stop("HELD", "restored State failed existing control validation", {issues});
    return exportActiveWork(candidate, flags, {work:saved.action.work, owner:saved.action.owner,
      actionId:saved.action.id}, "WAITING_READBACK");
  }
  const proof = await readJson(path.resolve(flags.receipt));
  const {next, taskDisposition: task} = input;
  const a = waiting.value;
  const rows = leaseRows(state);
  const bRows = rows.filter(([name]) => workMatches(name, input.work));
  const [b] = bRows;
  if (waiting.issues.length || a.state !== "WAITING" || waiting.retainedWait || bRows.length !== 1 ||
      !["PREPARED", "WORKING", "STARTED"].includes(b[1]) || workMatches(b[0], a.work) ||
      waiting.binding.leaseIdentity?.state !== "WAITING" || task?.work !== input.work ||
      task.owner === waiting.orchestrator || task.owner === a.owner ||
      b[2] !== task.owner || /\s+\/\s+/.test(task.owner) ||
      task.action !== "execute" || evaluateTaskDisposition(task).status !== "PASS" ||
      !currentNativeAuthority(proof, state, task) ||
      evaluateWorkRouting(task.routing, {work: task.work, revision: task.revision,
        actor: task.owner, orchestrator: waiting.orchestrator}).status !== "PASS" ||
      next?.kind !== "EXECUTE" || next.owner !== task.owner || next.id === a.id ||
      ![next.id, next.action, next.evidence].every(concreteLine) ||
      !task.assignment.obligations.some(o => o.id === next.obligation && o.state === "READY" &&
        o.owner === task.owner && o.evidence === next.evidence)) {
    return stop("HELD", "current wait and separately authorized independent assignment required");
  }

  const {wait, observed, scope, dod} = proof;
  const dodSection = currentDodSection(state);
  const controlLine = state.match(/^DOD Control Line: (.+)$/m)?.[1];
  if (!dod || ![controlLine, dod.outcome, dod.acceptedProof, dod.remaining].every(concreteLine) ||
      dod.outcome === bulletFields(dodSection.split("\n")).fields.get("Current DOD") ||
      canonicalJson(task.assignment.dod ?? null) !== canonicalJson(dod)) {
    return stop("HELD", "independent parent requires its own accepted assignment DOD");
  }
  const effectSet = list => Array.isArray(list) && list.length > 0 &&
    list.every(key => typeof key === "string" && /^[a-z0-9_-]+(?:\/[a-z0-9_.-]+)*$/.test(key) &&
      !key.split("/").some(part => part === "." || part === "..")) && new Set(list).size === list.length;
  const age = Date.now() - Date.parse(proof.observedAt);
  if (!Number.isFinite(age) || age < -5000 || age > 300000 || proof.pause !== "CLEARED" ||
      wait?.status !== "PENDING" || wait.work !== a.work || wait.owner !== a.owner ||
      wait.id !== a.id || wait.obligation !== waiting.obligation ||
      wait.resumeWhen !== a.resumeWhen || wait.evidence !== a.evidence ||
      !Array.isArray(wait.dependsOn) || !wait.dependsOn.every(dep => concreteLine(dep) &&
        !workMatches(b[0], dep) && !workMatches(waiting.binding.leaseIdentity.work, dep) &&
        !rows.some(([name, status]) => status === "CLOSED" && workMatches(name, dep))) ||
      scope?.status !== "COMPLETE" || scope.actionId !== next.id || !concreteLine(scope.evidence) ||
      !effectSet(wait.protectedEffects) || !effectSet(scope.protectedEffects) || !effectSet(scope.effects) ||
      !wait.protectedEffects.every(key => scope.protectedEffects.includes(key)) ||
      scope.effects.some(key => scope.protectedEffects.some(held =>
        key === held || key.startsWith(held + "/") || held.startsWith(key + "/"))) ||
      canonicalJson(task.assignment.effects ?? null) !== canonicalJson(scope.effects)) {
    return stop("HELD", "fresh pending dependency, clear pause and complete disjoint effect scope required");
  }
  const binding = {work: task.work, revision: task.revision, owner: task.owner, authority: task.authority,
    contextEpoch: task.assignment.contextEpoch, actionId: next.id, stateSha256: input.stateSha256};
  if (observed?.kind !== "FIRST_ACTION" || !validSelectedStart(observed, task.work) ||
      !concreteLine(observed.evidence) || observed.readbackEvidence !== task.assignment.readback.evidence ||
      !Number.isSafeInteger(observed.readbackSequence) || observed.readbackSequence < 0 ||
      !Number.isSafeInteger(observed.sequence) || observed.sequence <= observed.readbackSequence ||
      !Object.keys(binding).every(key => observed[key] === binding[key])) {
    return stop("LIMITED", "native first action and exact observed owner, turn and State required");
  }

  if (waiting.returnApplication && !outbox.routes.some(row => row.id === waiting.returnApplication.receiptId &&
        routeBindingMatches(row, waiting.returnApplication))) {
    return stop("HELD", "outbox or current wait application cannot be verified");
  }
  const prior = {...Object.fromEntries(Object.entries(a).filter(([, value]) => value !== null)),
    ...(waiting.obligation === undefined ? {} : {obligation: waiting.obligation}),
    ...(waiting.returnApplication ? {returnApplication: waiting.returnApplication} : {})};
  const started = replaceReturnSection(state, "## Execution Leases", "## Pending Return Inbox", body =>
    body.split("\n").map(line => tableRows(line, /^Work$/i)[0]?.[0] === b[0]
      ? line.replace(/^(\s*\|[^|]*\|\s*)(PREPARED|STARTED)(?=\s*\|)/, "$1WORKING") : line).join("\n"));
  const record = {schemaVersion: 1, id: next.id, work: task.work, action: next.action, owner: task.owner,
    state: "WORKING", evidence: observed.evidence,
    retainedWait: {action: prior, dependsOn: wait.dependsOn, protectedEffects: wait.protectedEffects, dodSection, controlLine,
      outcome: dod.outcome, effects: scope.effects, start: selectStart(observed)}};
  const candidate = putAction(putDod(started,
    "\n\n- Current DOD: " + dod.outcome + "\n- Accepted proof: " + dod.acceptedProof + "\n- Remaining: " + dod.remaining + "\n\n",
    [dod.outcome, dod.acceptedProof, dod.remaining, next.action].join(" -> ")), record);
  const issues = returnApplicationCheck(candidate, graph, manifest, {sourceWork: a.work, work: task.work}, outbox, next);
  const working = readProductionContinuation(candidate);
  if (working.value?.state !== "WORKING" || working.value.id !== next.id) issues.push("observed start did not render");
  if (issues.length) return stop("HELD", "candidate failed existing control validation", {issues});

  return exportActiveWork(candidate, flags, {work:task.work, owner:task.owner, actionId:next.id}, "WORKING_READBACK");
}

async function exportActiveWork(candidate, flags, identity, phase) {
  const stop = heldReturn;
  const candidateSha256 = sha256(candidate);
  const summary = {...identity, candidateSha256,
    concurrency: "UNVERIFIED", dispatch: "NOT_INVOKED"};
  if (flags.expectStateSha) {
    const published = await readFile(path.resolve(flags.candidate), "utf8");
    if (flags.expectStateSha !== candidateSha256 || published !== candidate) {
      return stop("CONFLICT", "published State does not match the exact validated candidate");
    }
    return stop("LIMITED", "published State matches the candidate; concurrency and native authenticity not verified",
      {...summary, phase});
  }
  await writeFile(path.resolve(flags.candidate), candidate, {flag: "wx", mode: 0o600});
  return stop("LIMITED", "candidate validated; publish only against unchanged current State and read it back",
    {...summary, phase: "CANDIDATE"});
}
export function evaluateGuardLock(
  observation,
  { now = Date.now(), graceSeconds = 120 } = {},
) {
  const result = (status, reason, ageSeconds = null) => ({ status, reason, ageSeconds });
  if (observation?.exists === false) return result("FREE", "no lock exists");
  if (!observation || observation.exists !== true) return result("LIMITED", "lock existence is unknown");
  if (!concreteLine(observation.hostId) || !concreteLine(observation.currentHostId)) {
    return result("LIMITED", "lock host identity is unavailable");
  }
  if (observation.hostId !== observation.currentHostId) {
    return result("LIMITED", "cross-host process liveness cannot be inferred");
  }
  if (!Number.isInteger(observation.pid) || observation.pid < 1 || typeof observation.pidAlive !== "boolean") {
    return result("LIMITED", "lock process liveness is unavailable");
  }
  const acquired = typeof observation.acquiredAt === "string" ? Date.parse(observation.acquiredAt) : NaN;
  if (!Number.isFinite(acquired) || acquired > now + 5000) {
    return result("LIMITED", "lock acquisition time is invalid");
  }
  const ageSeconds = Math.max(0, (now - acquired) / 1000);
  if (observation.pidAlive) return result("HELD", "owning process is alive", ageSeconds);
  if (!Number.isFinite(graceSeconds) || graceSeconds < 0) return result("LIMITED", "lock grace period is invalid");
  if (ageSeconds <= graceSeconds) return result("HELD", "dead process is still inside the settlement window", ageSeconds);
  return result("STALE_RECLAIMABLE", "same-host process is dead beyond the settlement window", ageSeconds);
}

export function planGuardLockRecovery(evaluation, { externalOutcome = "UNKNOWN" } = {}) {
  if (!evaluation || evaluation.status !== "STALE_RECLAIMABLE") {
    return { action: "NONE", replayExternalAction: false, reason: "lock is not safely reclaimable" };
  }
  if (!["NO_EXTERNAL_ACTION", "RECONCILED"].includes(externalOutcome)) {
    return { action: "BLOCKED", replayExternalAction: false, reason: "external outcome must be reconciled first" };
  }
  return {
    action: "QUARANTINE_STALE_LOCK_THEN_RECHECK",
    replayExternalAction: false,
    reason: "remove only the stale lock boundary and recompute current control state",
  };
}

// Adapter evidence describes current capability; this checker never grants permissions.
export function evaluateExecutionReadiness(checks) {
  if (checks === undefined) return { status: "NOT_REQUESTED", nextAction: null, blocked: [], unresolved: [] };
  const blocked = [];
  const unresolved = [];
  for (const field of ["cwd", "sources", "report", "delivery"]) {
    const check = checks?.[field];
    const optional = field === "report" || field === "delivery";
    if (!concreteLine(check?.evidence) ||
        !["AVAILABLE", "MISSING", "DENIED", ...(optional ? ["NOT_REQUIRED"] : [])].includes(check.status) ||
        (["MISSING", "DENIED"].includes(check.status) && !concreteLine(check.resumeWhen))) {
      unresolved.push(field);
    } else if (["MISSING", "DENIED"].includes(check.status)) blocked.push(field);
  }
  const status = unresolved.length ? "LIMITED" : blocked.length ? "BLOCKED" : "READY";
  const nextAction = unresolved.length ? "CHECK_READINESS" : blocked.length
    ? blocked.some((field) => checks[field].status === "DENIED") ? "RESOLVE_ACCESS" : "REPAIR_ENVIRONMENT"
    : null;
  return { status, nextAction, blocked, unresolved };
}

function evaluateExecutionObservation(view, work, orchestrator) {
  const limited = (reason, nextAction = "RECOVER_OBSERVATION") => ({ coverage: "LIMITED", reason, nextAction });
  const terminalObserved = view.status === "IDLE" && concreteLine(view.turnId) &&
    view.terminal?.turnId === view.turnId && concreteLine(view.terminal?.evidence) &&
    (view.terminal.status === "RESULT" || (view.terminal.status === "BLOCKED" && concreteLine(view.terminal.resumeWhen)));
  if (view.dispositionRequired === true || Object.hasOwn(view, "disposition")) {
    const receipt = view.disposition;
    if (!receipt || receipt.work !== work?.split(/\s/)[0] || receipt.owner !== view.context ||
        !view.taskIdentity?.current || receipt.revision !== view.taskIdentity.current.revision ||
        receipt.assignment?.contextEpoch !== view.taskIdentity.current.contextEpoch ||
        receipt.authority !== view.taskIdentity.current.humanEvent) {
      return limited("current task disposition unavailable", "RECONCILE_DISPOSITION");
    }
    // Receiving a completed turn is not another dispatch. Preserve all existing
    // authority checks, but do not lose its Return because route enrollment is missing.
    const {routingRequired, routing, ...withoutRouting} = receipt;
    const decision = evaluateTaskDisposition(terminalObserved ? withoutRouting : receipt, view.reviewReadback);
    if (decision.status !== "PASS") return {...limited(decision.reason, decision.ownerNext ?? "RECONCILE_DISPOSITION"),
      ...(decision.dispatch ? {reviewDispatch:decision.dispatch} : {})};
    if (receipt.action !== "execute") return limited("terminal disposition requires owner routing, not execution", "RECONCILE_DISPOSITION");
  }
  let resultPending = false;
  if (Object.hasOwn(view, "terminal")) {
    const terminal = view.terminal;
    if (view.status !== "IDLE" || !concreteLine(view.turnId) || terminal?.turnId !== view.turnId ||
        !concreteLine(terminal.evidence)) return limited("terminal evidence is missing or belongs to another turn");
    if (terminal.status === "RESULT") {
      resultPending = true;
    } else if (terminal.status === "BLOCKED" && concreteLine(terminal.resumeWhen)) {
      return { coverage: "COVERED", signal: "observed blocker awaits routing", nextAction: "RESOLVE_BLOCKER" };
    } else return limited("current turn outcome is unavailable or unresolved");
  }
  if (!resultPending) {
    const readiness = evaluateExecutionReadiness(Object.hasOwn(view, "readiness") ? view.readiness ?? null : undefined);
    if (readiness.status === "LIMITED") return limited("execution readiness is incomplete", readiness.nextAction);
    if (readiness.status === "BLOCKED") {
      const boundaries = readiness.blocked.map((field) => `${field}:${view.readiness[field].status}`).join(", ");
      return { coverage: "COVERED", signal: `execution boundary ${boundaries} needs repair`,
        nextAction: readiness.nextAction };
    }
  }
  const taskIdentity = evaluateTaskIdentity(Object.hasOwn(view, "taskIdentity") ? view.taskIdentity ?? null : undefined,
    { work: work?.split(/\s/)[0], context: view.context, turnId: view.turnId });
  const identity = { identityCoverage: taskIdentity.coverage, identityKey: taskIdentity.observationKey };
  if (taskIdentity.coverage === "LIMITED") return { ...limited(taskIdentity.reason, taskIdentity.nextAction), ...identity };
  if (taskIdentity.nextAction) return { coverage: "COVERED", signal: taskIdentity.reason, nextAction: taskIdentity.nextAction, ...identity };
  if (resultPending) return { coverage: "COVERED", signal: "terminal result awaits reconciliation", nextAction: "RECONCILE_RESULT", ...identity };
  if (view.resumeRequired === true || Object.hasOwn(view, "resumeReceipt")) {
    const receipt = view.resumeReceipt;
    if (!receipt || receipt.work !== work?.split(/\s/)[0] || receipt.owner !== view.context ||
        receipt.observed?.turnId !== view.turnId ||
        !["current", "seen"].every(part => ["work", "revision", "checkpoint", "humanEvent", "contextEpoch", "evidence",
          ...(part === "current" ? ["owner"] : ["turnId"])].every(key =>
          receipt.taskIdentity?.[part]?.[key] === view.taskIdentity?.[part]?.[key]))) {
      return { ...limited("current resume receipt unavailable or bound to another observation", "RECONCILE_RESUME"), ...identity };
    }
    const resume = evaluateResumeReceipt(receipt);
    if (resume.status !== "PASS") return { ...limited(resume.reason, "RECONCILE_RESUME"), ...identity };
  }
  const sources = [view, view.resumeReceipt, view.disposition].filter(Boolean);
  if (sources.some(source => Object.hasOwn(source, "routingRequired") && typeof source.routingRequired !== "boolean")) {
    return { ...limited("invalid routing enrollment", "RECONCILE_ROUTING"), ...identity };
  }
  const routingSources = sources.filter(source =>
    (source.routingRequired === true || Object.hasOwn(source, "routing")));
  if ((Object.hasOwn(view,"spawnProfileRequired") && typeof view.spawnProfileRequired !== "boolean") ||
      (view.spawnProfileRequired && !routingSources.length)) {
    return { ...limited("current worker launch route unavailable", "RECONCILE_ROUTING"), ...identity };
  }
  for (const source of routingSources) {
    const routing = evaluateWorkRouting(source.routing, {work:work?.split(/\s/)[0],
      revision:view.taskIdentity?.current?.revision, actor:view.context, orchestrator,
      requireSpawnProfile:view.spawnProfileRequired, nativeProfile:view.nativeProfile, turnId:view.turnId});
    if (routing.status !== "PASS") return { ...limited(routing.reason, "RECONCILE_ROUTING"), ...identity };
  }
  const distinctRoutes = [...new Set(routingSources.map(source =>
    JSON.stringify(Object.fromEntries(Object.entries(source.routing).sort(([a], [b]) => a.localeCompare(b))))))];
  if (distinctRoutes.length > 1) return { ...limited("conflicting current routes", "RECONCILE_ROUTING"), ...identity };
  const routingKey = distinctRoutes.length ? sha256(distinctRoutes[0]) : null;
  return { coverage: "COVERED", signal: null, nextAction: null, ...identity, routingKey };
}

export function evaluateProductionContinuation(content, activity, { now = Date.now(), maxAgeSeconds = 300 } = {}) {
  const record = readProductionContinuation(content);
  const limited = (reason) => ({ ...record, coverage: "LIMITED", identityCoverage: "NOT_EVALUATED", signal: null, orchestratorActive: false,
    issues: [...record.issues, `Production continuation: activity LIMITED (${reason})`] });
  if (record.issues.length) return limited("invalid next action");
  if (!activity || activity.schemaVersion !== 1 || activity.continuationKey !== record.key) return limited("missing or stale action binding");
  const observed = typeof activity.observedAt === "string" ? Date.parse(activity.observedAt) : NaN;
  if (!Number.isFinite(observed) || observed > now + 5000 || now - observed > maxAgeSeconds * 1000) return limited("observation is not fresh");
  const known = (view, context) => view?.context === context && ["ACTIVE", "IDLE"].includes(view.status) &&
    concreteLine(view.evidence);
  if (!known(activity.orchestrator, record.orchestrator)) return limited("orchestrator activity unavailable");
  const orchestratorActive = activity.orchestrator.status === "ACTIVE";
  let signal = null;
  let nextAction = null;
  let identityCoverage = "NOT_EVALUATED";
  if (record.value.state === "READY" && !orchestratorActive) signal = "ready step has no active coordinator";
  if (record.value.state === "WORKING") {
    if (!known(activity.owner, record.value.owner)) return limited("task activity unavailable");
    const execution = evaluateExecutionObservation(activity.owner, record.value.work, record.orchestrator);
    identityCoverage = execution.identityCoverage || "NOT_EVALUATED";
    if (execution.coverage === "LIMITED") return { ...limited(execution.reason), nextAction: execution.nextAction, identityCoverage,
      ...(execution.reviewDispatch ? {reviewDispatch:execution.reviewDispatch} : {}) };
    signal = execution.signal;
    nextAction = execution.nextAction;
    if (!signal && activity.owner.status === "IDLE") signal = "task is idle without a routed continuation";
  }
  if (record.value.state === "WAITING") {
    if (!["PENDING", "CHANGED"].includes(activity.wait?.status) ||
        !concreteLine(activity.wait.evidence)) return limited("wait condition unavailable");
    if (activity.wait.status === "CHANGED") signal = "wait condition changed";
  }
  return { ...record, coverage: "COVERED", identityCoverage, signal, nextAction, orchestratorActive,
    issues: signal ? [`Production continuation: ${record.value.id} requires routing (${signal})`] : [] };
}

export function readLeaseActivityScope(content) {
  const orchestrator = content.match(/^Orchestrator health:.*\|\s*Context:\s*([^|\n]+)/m)?.[1]?.trim();
  const rows = tableRows(section(content, "## Execution Leases", ["## Pending Return Inbox"]), /^Work$/i);
  return { key: sha256(JSON.stringify({ orchestrator, rows })), orchestrator,
    leases: rows.map(([work, state, owner]) => ({ work, state, owner })) };
}

export function evaluateCheckpointReview(content, outboxContent, options = {}) {
  const continuation = readProductionContinuation(content);
  const rows = tableRows(section(content, "## Execution Leases", ["## Pending Return Inbox"]), /^Work$/i);
  const result = classifyCheckpointReviews({ orchestrator: continuation.orchestrator,
    leases: rows.map(([work, state, owner, , , , checkpointText]) => ({ work, state, owner, checkpointText })),
    outbox: typeof outboxContent === "string" ? validateDurableOutbox(outboxContent) : null }, options);
  if (continuation.issues.length) {
    result.action = "LIMITED"; result.coverage = "LIMITED";
    result.issues.push(...continuation.issues);
    for (const review of result.reviews) if (review.status === "REVIEW_DUE") review.status = "WITHHELD";
  }
  return result;
}

// Optional whole-lease observation uses the existing timer, not a second control loop.
export function evaluateLeaseActivity(content, activity, { now = Date.now(), maxAgeSeconds = 300 } = {}) {
  const scope = readLeaseActivityScope(content);
  const result = (coverage, issues = []) => ({ key: scope.key, coverage, issues,
    signal: coverage === "COVERED" && issues.length > 0, nextActions: [] });
  const limited = (reason) => result("LIMITED", [`Lease activity: LIMITED (${reason})`]);
  const {retainedWait, issues: continuationIssues} = readProductionContinuation(content);
  if (retainedWait !== undefined && continuationIssues.length) return limited("invalid retained wait");
  if (!activity || !Object.hasOwn(activity, "leases")) return retainedWait
    ? limited("retained wait needs whole-lease observation") : result("NOT_REQUESTED");
  const observed = typeof activity.observedAt === "string" ? Date.parse(activity.observedAt) : NaN;
  if (activity.schemaVersion !== 1 || activity.leaseKey !== scope.key) return limited("missing or stale lease binding");
  if (!Number.isFinite(observed) || observed > now + 5000 || now - observed > maxAgeSeconds * 1000) {
    return limited("observation is not fresh");
  }
  if (!Array.isArray(activity.leases)) return limited("leases must be an array");
  const live = scope.leases.filter((lease) => ["STARTED", "WORKING", "WAITING"].includes(lease.state));
  const resolve = (work) => concreteLine(work)
    ? scope.leases.filter((lease) => lease.work === work || lease.work.startsWith(`${work} `)) : [];
  const entries = new Map();
  for (const view of activity.leases) {
    const matches = resolve(view?.work);
    if (matches.length !== 1 || !live.includes(matches[0])) return limited("unknown or inactive lease");
    const lease = matches[0];
    if (entries.has(lease.work)) return limited("duplicate lease observation");
    if (!concreteLine(view.context) || !lease.owner?.split(/\s+\/\s+/).includes(view.context) ||
        !["ACTIVE", "IDLE"].includes(view.status) || !concreteLine(view.evidence)) {
      return limited(`activity unavailable for ${lease.work}`);
    }
    if (activity.owner?.context === view.context && activity.owner.status !== view.status) {
      return limited(`conflicting activity for ${lease.work}`);
    }
    if (lease.state !== "WAITING" && activity.owner?.context === view.context) {
      const primary = evaluateExecutionObservation(activity.owner, lease.work, scope.orchestrator);
      const current = evaluateExecutionObservation(view, lease.work, scope.orchestrator);
      if (["coverage", "identityCoverage", "identityKey", "routingKey", "signal", "nextAction", "reason"].some((field) => primary[field] !== current[field]) ||
          primary.reviewDispatch?.receipt !== current.reviewDispatch?.receipt || primary.reviewDispatch?.actor !== current.reviewDispatch?.actor) {
        return limited(`conflicting execution evidence for ${lease.work}`);
      }
    }
    const dependencies = [];
    if (lease.state === "WAITING") {
      if (!["PENDING", "CHANGED"].includes(view.wait?.status) || !concreteLine(view.wait.evidence) ||
          !concreteLine(view.wait.resumeWhen) || !Array.isArray(view.wait.dependsOn)) {
        return limited(`wait condition unavailable for ${lease.work}`);
      }
      if (retainedWait && workMatches(lease.work, retainedWait.action?.work) &&
          view.wait.status === "PENDING" &&
          (view.wait.resumeWhen !== retainedWait.action.resumeWhen || view.wait.evidence !== retainedWait.action.evidence ||
           retainedWait.dependsOn.some(dep => resolve(dep).length > 0 &&
             !view.wait.dependsOn.some(key => resolve(key)[0] === resolve(dep)[0])))) {
        return limited(`retained wait readback differs for ${lease.work}`);
      }
      for (const dependency of view.wait.dependsOn) {
        const targets = resolve(dependency);
        if (targets.length !== 1 || dependencies.includes(targets[0].work)) {
          return limited(`ambiguous wait dependency for ${lease.work}`);
        }
        dependencies.push(targets[0].work);
      }
    }
    entries.set(lease.work, { lease, view, dependencies });
  }
  if (entries.size !== live.length) return limited("not all live leases were observed");
  const issues = [];
  const nextActions = [];
  const taskIdentities = [];
  for (const { lease, view, dependencies } of entries.values()) {
    if (lease.state !== "WAITING") {
      const execution = evaluateExecutionObservation(view, lease.work, scope.orchestrator);
      taskIdentities.push({ work: lease.work, context: view.context, coverage: execution.identityCoverage || "NOT_EVALUATED" });
      if (execution.coverage === "LIMITED") {
        const resumeActions = ["RECONCILE_RESUME","RECONCILE_REVIEW_DELIVERY"].includes(execution.nextAction) || execution.reviewDispatch
          ? [{work: lease.work, context: view.context, action: execution.nextAction,
              ...(execution.reviewDispatch ? {reviewDispatch:execution.reviewDispatch} : {})}] : [];
        return { ...limited(`${lease.work}: ${execution.reason}`), taskIdentities, nextActions: resumeActions };
      }
      if (execution.nextAction) nextActions.push({ work: lease.work, context: view.context, action: execution.nextAction });
      if (execution.signal || view.status === "IDLE") {
        issues.push(`Lease activity: ${lease.work} requires routing (${execution.signal || "idle without a wait"})`);
      }
    } else if (lease.state === "WAITING" && (view.wait.status === "CHANGED" || dependencies.some((work) =>
      scope.leases.some((target) => target.work === work && target.state === "CLOSED")))) {
      issues.push(`Lease activity: ${lease.work} requires routing (wait condition changed)`);
    }
  }
  const visiting = new Set();
  const visited = new Set();
  const cycles = new Set();
  function visit(work, path = []) {
    if (visiting.has(work)) {
      cycles.add(path.slice(path.indexOf(work)).sort().join(" / "));
      return;
    }
    if (visited.has(work)) return;
    visiting.add(work);
    const entry = entries.get(work);
    if (entry?.lease.state === "WAITING" && entry.view.wait.status === "PENDING") {
      for (const dependency of [...entry.dependencies].sort()) visit(dependency, [...path, work]);
    }
    visiting.delete(work);
    visited.add(work);
  }
  for (const work of [...entries.keys()].sort()) visit(work);
  for (const cycle of [...cycles].sort()) issues.push(`Lease activity: circular wait ${cycle}`);
  return { ...result("COVERED", issues), nextActions, taskIdentities };
}

function memoryGraphVersion(content) {
  const matches = [...content.matchAll(/<!-- vydykhai:project-memory-graph v(\d+) -->/g)];
  return matches.length === 1 ? Number(matches[0][1]) : null;
}

// Adapt a complete, independently read registration table. Explicit leaves
// distinguish a proven local target from an unobserved one.
export function traceChange(task, registry, roots) {
  const identity = ["work","revision","candidate","authority"];
  if (!registry || !identity.every(k=>task?.[k] && registry[k]===task[k]) ||
      registry.complete!==true || !Array.isArray(registry.modules) || !Array.isArray(roots) || !roots.length) return;
  const modules = new Map(), groups = [];
  for (const row of registry.modules) {
    if (!row?.id || modules.has(row.id) || !Array.isArray(row.outputs)) return;
    modules.set(row.id,row.outputs);
  }
  const frontier = new Set(roots);
  for (const producer of frontier) {
    const outputs = modules.get(producer);
    if (!outputs) return;
    for (const output of outputs) {
      if (!Array.isArray(output?.consumers) || !output.consumers.length ||
          !Array.isArray(output.sources) || !output.sources.length ||
          !output.sources.every(s=>typeof s==="string" && s.trim())) return;
      const {input,consumers,shared=false,sources} = output;
      groups.push({producer,input,consumers:[...consumers],shared,digest:sha256(canonicalJson(sources)),
        ...(output.decision!==undefined ? {decision:output.decision} : {})});
      for (const id of consumers) frontier.add(id);
    }
  }
  const {work,revision,candidate,authority,complete,source,files,check,expected} = registry;
  return structuredClone({work,revision,candidate,authority,complete,source,files,roots,groups,
    ...(groups.length ? {} : {check,expected})});
}

// Optional project-local accelerator. A stable decision supersedes its own
// examples only. Keep legacy slots for callers without semantic identity.
const slot = g => canonicalJson([g.producer,g.input,...(g.decision ? [g.decision] : [])]);
const fingerprint = (g,c) => sha256(canonicalJson([g,c]));

export function acceptChange(task, graph, proof, memory) {
  const pin = task?.assignment?.impact;
  const route = pin ? deriveMemoryRoute(graph,pin.request,{impact:true,scope:pin.scope ?? undefined}) : undefined;
  const verdict = evaluateTaskDisposition(task,proof,route);
  if (!verdict.productAccepted) return verdict;
  if (!task.assignment.surface || !proof?.surface)
    return {...verdict,status:"UNVERIFIED",productAccepted:false,reason:"missing independent scope"};
  let learned = 0;
  if (memory) for (const [i,g] of proof.surface.groups.entries()) {
    const contract = structuredClone(proof.contract[i]);
    const key = slot(g), digest = fingerprint(g,contract);
    if (memory.get(key)?.digest !== digest || fingerprint(g,memory.get(key)?.contract ?? null) !== digest) {
      memory.set(key,{digest,contract});
      learned++;
    }
  }
  return {...verdict,learned};
}

// Refine an existing decision in the graph. The proposal has no write power.
// Only the owner can approve it, revalidate the graph and rerun recall.
export function proposeLesson(task,graph,proof,{id,apply,because,verify}={}) {
  const gap = {status:"UNVERIFIED",owner:task?.owner,reason:"check acceptance, decision and original evidence"};
  if (!acceptChange(task,graph,proof).productAccepted || !task.assignment.impact ||
      !/^MEM-[A-Za-z0-9_-]+$/.test(id) || ![apply,because,verify,task.acceptanceEvidence].every(x=>
        typeof x==="string" && x.trim() && x.length<=512 && !/[\r\n\0<>|]/.test(x))) return gap;
  const pin = task.assignment.impact;
  const route = deriveMemoryRoute(graph,pin.request,{impact:true,scope:pin.scope ?? undefined});
  const node = route.items.find(item=>item.id===id && item.type==="DECISION" && item.status==="ACTIVE");
  if (!node) return gap;
  const normalize = s=>s.normalize("NFKC").trim().toLowerCase().replace(/\s+/gu," ");
  if ([apply,because,verify].every((x,i)=>normalize(x)===normalize([node.apply,node.because,node.verify][i])))
    return {status:"NO_CHANGE"};
  const lines = graph.split("\n"), start = lines.findIndex(line=>line.startsWith("### "+id+" - "));
  if (start<0) return gap;
  const edits = [];
  for (const [label,old,value] of [["Apply",node.apply,apply],["Because",node.because,because],
        ["Verify",node.verify,verify],["Source / checked",node.source,task.acceptanceEvidence]]) {
    const before = "- "+label+": "+old;
    const at = lines.indexOf(before,start+1);
    if (at<0 || lines.slice(start+1,at).some(line=>line.startsWith("##"))) return gap;
    if (old!==value) edits.push({at,before,after:"- "+label+": "+value});
  }
  return {status:"PROPOSED",graphSha256:pin.graphSha256,id,edits,executionAuthorized:false};
}

// Inputs are owner observations. Never derive the inventory from the graph.
export async function prepareChange(task, graph, observation, discover, memory) {
  const gap = reason => ({status:"UNVERIFIED",owner:task?.owner,ownerNext:"RECONCILE_IMPACT",reason});
  const t = structuredClone(task), proof = structuredClone(observation);
  const reusable = proof?.registry ? new Set() : null;
  if (proof?.registry) {
    proof.surface = traceChange(t,proof.registry,proof.roots);
    // Reuse a single independently registered producer for a literal miss.
    // prepareImpact still checks every public receiver and the original request.
    if (proof.entry===undefined && proof.roots?.length===1 &&
        proof.surface?.groups.some(g=>g.producer===proof.roots[0])) proof.entry=proof.roots[0];
    // Labels and file names still support fresh discovery, never a cache hit.
    if (proof.surface) for (const {id,outputs} of proof.registry.modules)
      for (const o of outputs) if (Array.isArray(o?.sources) && o.sources.length &&
          o.sources.every(x=>typeof x==="string" && /^[a-f0-9]{64}$/.test(x)))
        reusable.add(JSON.stringify([id,o.input]));
    delete proof.registry;
    delete proof.roots;
  }
  const a = t?.assignment;
  if (!a || t.action !== "execute" || a.surface !== undefined || a.impact !== undefined ||
      a.outcomes !== undefined || a.obligations?.length !== 1 || a.obligations[0]?.owner !== t.owner ||
      a.obligations[0].covers !== undefined || !validSurface(t,proof) || proof.contract !== undefined)
    return gap("need a fresh scope and independent inventory");
  if (evaluateCurrentAssignment(t).status !== "PASS" || t.pause !== "CLEARED" || t.effects !== "RECONCILED")
    return gap("reconcile authority, pause and effects before discovery");
  const groups = proof.surface.groups;
  let reused = 0;
  if (groups.length) {
    proof.contract = [];
    for (const group of groups) {
      const prior = !reusable || reusable.has(JSON.stringify([group.producer,group.input])) ?
        memory?.get(slot(group)) : undefined;
      if (prior?.contract && prior.digest === fingerprint(group,prior.contract)) {
        proof.contract.push(structuredClone(prior.contract));
        reused++;
      } else {
        if (typeof discover !== "function") return gap("supply the public contract");
        proof.contract.push(structuredClone(await discover(structuredClone(group))));
      }
    }
  }
  a.surface = changeBinding(t,proof);
  if (!a.surface) return gap("reconcile registered receivers with public examples");
  let route;
  if (groups.length) {
    const p = prepareImpact(t,graph,proof);
    if (p.status !== "PROPOSED") return {...p,owner:t.owner,ownerNext:p.ownerNext ?? "RECONCILE_IMPACT"};
    t.assignment = p.assignment;
    route = p.route;
  } else {
    a.outcomes = [];
  }
  const check = briefTask(t,proof,route);
  if (!check.brief) return {...check,owner:t.owner};
  return {status:"PROPOSED",assignment:t.assignment,readback:proof,route,reused,executionAuthorized:false};
}

// One-owner proposal only. The owner approves the scope before dispatch.
// Never overwrite an existing assignment or silently narrow an ambiguous hit.
export function prepareImpact(task, graph, readback) {
  const a = task?.assignment, request = readback?.request;
  const gap = reason => ({status:"UNVERIFIED",owner:task?.owner,reason});
  if (task?.action !== "execute" || !a || a.impact || a.outcomes !== undefined ||
      a.obligations?.length !== 1 || a.obligations[0]?.owner !== task.owner || a.obligations[0].covers)
    return gap("resolve existing scope or multiple owners");
  let route = deriveMemoryRoute(graph,request,{impact:true});
  if (route.reason === "NO_ANCHOR_MATCH" && readback.entry)
    route = deriveMemoryRoute(graph,request,{impact:true,scope:[readback.entry]});
  if (route.status !== "RECALL_CANDIDATE") return gap(route.gaps?.[0] ?? route.reason ?? route.code);
  const assignment = {...a,impact:route.impact.binding,
    obligations:[{...a.obligations[0],covers:route.impact.required}]};
  const proposed = {...task,assignment};
  assignment.outcomes = publicTransfers(proposed,readback);
  if (!assignment.outcomes) return gap("restore current public examples and controls");
  const check = guideTask(proposed,readback,route);
  if (check.status !== "PASS") return check;
  return {status:"PROPOSED",assignment,route,executionAuthorized:false};
}


// Propose a single edit to the current anchor. No parallel alias store and
// no automatic publication. Only a proven cold miss can teach a new name.
export function proposeAlias(task, graph, proof) {
  const pin = task?.assignment?.impact, alias = pin?.request;
  const gap = {status:"UNVERIFIED",owner:task?.owner,reason:"check acceptance, source and unique alias"};
  if (task?.action !== "accept" || !Array.isArray(pin?.scope) || pin.scope.length !== 1 ||
      pin.scope[0] !== proof?.entry || !/^[\p{L}\p{N}][\p{L}\p{N} -]{1,63}$/u.test(alias) ||
      deriveMemoryRoute(graph,alias,{impact:true}).reason !== "NO_ANCHOR_MATCH") return gap;
  const route=deriveMemoryRoute(graph,alias,{scope:pin.scope,impact:true});
  if (!evaluateTaskDisposition(task,proof,route).productAccepted) return gap;
  const anchor=route.anchors.find(a=>a.id===proof.entry);
  const source=task.acceptanceEvidence;
  if (!anchor || !/^[\p{L}\p{N}_.:/@ -]{1,120}$/u.test(source)) return gap;
  const prefix="| "+anchor.id+" | "+anchor.kind+" | "+anchor.name+" |";
  const lines=graph.split("\n"), found=lines.filter(line=>line.startsWith(prefix));
  if (found.length!==1 || !found[0].endsWith(" |")) return gap;
  const before=found[0], after=prefix.slice(0,-2)+" / "+alias+" |"+before.slice(prefix.length,-2)+" + "+source+" |";
  lines[lines.indexOf(before)]=after;
  const warmed=deriveMemoryRoute(lines.join("\n"),alias,{impact:true});
  if (warmed.status!=="RECALL_CANDIDATE" || JSON.stringify(warmed.impact.required)!==JSON.stringify(route.impact.required) ||
      JSON.stringify(warmed.roots)!==JSON.stringify(route.roots)) return gap;
  return {status:"PROPOSED",graphSha256:pin.graphSha256,before,after};
}

export function validateMemoryGraph(content, manifest, {inspectionOnly = false, missingCoverage} = {}) {
  const label = "Project Memory Graph";
  const graphVersion = memoryGraphVersion(content);
  const compatibleVersions = manifest.memoryPolicy.compatibleGraphVersions || [manifest.memoryPolicy.graphVersion];
  const effectiveVersion = graphVersion || manifest.memoryPolicy.graphVersion;
  const issues = validateClosedArtifact(content, {
    label,
    startMarker: `<!-- vydykhai:project-memory-graph v${effectiveVersion} -->`,
    endMarker: "<!-- vydykhai:project-memory-graph:end -->",
    requiredHeadings: [
      "## Anchor Index",
      ...(effectiveVersion >= 4 ? ["## Entity Routes", "## Source Coverage Ledger"] : []),
      "## Current Memory Nodes",
      "## Pending Memory Events",
      "## Live Retrieval Probes",
      "## Legacy Source Map",
    ],
  });
  if (graphVersion !== null && !compatibleVersions.includes(graphVersion)) {
    issues.push(`${label}: unsupported graph version ${graphVersion}; supported versions are ${compatibleVersions.join(", ")}`);
  }

  for (const field of ["Watermark:", "Declared nodes:", "Last compaction:", "Last retrieval check:"]) {
    if (!content.includes(field)) issues.push(`${label}: missing ${field}`);
  }
  if (effectiveVersion >= 4) {
    for (const field of ["Operating Brief:", "Source ledger:", "Declared anchors:", "Declared routes:"]) {
      if (!content.includes(field)) issues.push(`${label}: missing ${field}`);
    }
  }

  const nodeSection = section(content, "## Current Memory Nodes",
    effectiveVersion >= 4 ? ["## Source Coverage Ledger"] : ["## Pending Memory Events"]);
  const nodeIds = [...nodeSection.matchAll(/^### (MEM-[A-Za-z0-9_-]+)/gm)].map((match) => match[1]);
  const declared = content.match(/^Declared nodes:\s*(\d+)\s*$/m);
  if (!declared) issues.push(`${label}: declared node count is missing or unresolved`);
  else if (Number(declared[1]) !== nodeIds.length) {
    issues.push(`${label}: declared ${declared[1]} nodes but found ${nodeIds.length}`);
  }
  const nodeIdSet = new Set(nodeIds);
  const duplicateNodes = duplicateValues(nodeIds);
  if (duplicateNodes.length) issues.push(`${label}: duplicate memory node ${duplicateNodes.join(", ")}`);

  const anchorSection = section(content, "## Anchor Index",
    effectiveVersion >= 4 ? ["## Entity Routes"] : ["## Current Memory Nodes"]);
  const anchorRows = tableRows(anchorSection, /^ID$/i);
  const anchorIds = anchorRows.map((row) => row[0]);
  const anchorIdSet = new Set(anchorIds);
  const duplicateAnchors = duplicateValues(anchorIds);
  if (duplicateAnchors.length) issues.push(`${label}: duplicate anchor ${duplicateAnchors.join(", ")}`);

  const present = (value) => Boolean(value?.trim()) && !/^<[^>]*>$/.test(value.trim());
  const expectedAnchorColumns = effectiveVersion >= 4 ? 6 : 5;
  const anchorKinds = new Map();
  const anchorDocs = new Map();
  for (const row of anchorRows) {
    if (!/^ENT-[A-Za-z0-9_-]+$/.test(row[0]) || row.length !== expectedAnchorColumns || row.some((value) => !present(value))) {
      issues.push(`${label}: incomplete anchor row ${row[0] || "(unnamed)"}`);
    } else if (!manifest.memoryPolicy.anchorKinds.includes(row[1].toLowerCase())) {
      issues.push(`${label}: unknown anchor kind ${row[1]}`);
    }
    anchorKinds.set(row[0], row[1]?.toLowerCase());
    if (effectiveVersion >= 4) anchorDocs.set(row[0], row[4]);
  }
  if (effectiveVersion >= 4) {
    const duplicateNames = duplicateValues(anchorRows.map((row) => row[2]?.trim().toLowerCase()).filter(Boolean));
    if (duplicateNames.length) issues.push(`${label}: duplicate canonical anchor name ${duplicateNames.join(", ")}`);
    const declaredAnchors = content.match(/^Declared anchors:\s*(\d+)\s*$/m);
    if (!declaredAnchors) issues.push(`${label}: declared anchor count is missing or unresolved`);
    else if (Number(declaredAnchors[1]) !== anchorIds.length) {
      issues.push(`${label}: declared ${declaredAnchors[1]} anchors but found ${anchorIds.length}`);
    }
  }

  // This checks records and references, not whether their meaning is correct.
  const knownIds = new Set([...anchorIds, ...nodeIds]);
  const usedAnchors = new Set();
  for (const record of nodeSection.split(/^### /m).slice(1)) {
    const [heading, ...lines] = record.split(/\r?\n/);
    const id = heading.match(/^(MEM-[A-Za-z0-9_-]+)(?:\s|$)/)?.[1];
    if (!id) {
      issues.push(`${label}: invalid node heading ${heading}`);
      continue;
    }
    const {fields, duplicates} = bulletFields(lines);
    for (const key of duplicates) issues.push(`${label}: ${id} duplicate field ${key}`);
    const requiredFields = ["Type / status", "About", "Because", "Apply", "Avoid", "Verify", "Applies / exceptions", "Relations", "Source / checked"];
    if (effectiveVersion >= 4) requiredFields.push("Recall when", "Owner gate", "Return / close when");
    const missing = requiredFields
      .filter((name) => !present(fields.get(name)));
    const legacyLayout = fields.has("Current meaning") && (fields.has("Why / change") || fields.has("Sources / aliases"));
    if (legacyLayout && missing.length) {
      issues.push(`${label}: ${id} legacy field layout requires reconciliation; missing canonical fields: ${missing.join(", ")}`);
    } else {
      for (const name of missing) issues.push(`${label}: ${id} missing ${name}`);
    }
    for (const name of ["Because", "Apply", "Verify", "Source / checked"]) {
      if (/^(none|tbd|unknown)$/i.test(fields.get(name) || "")) issues.push(`${label}: ${id} unresolved ${name}`);
    }
    const [type, status, ...extra] = (fields.get("Type / status") || "").split(/\s*\/\s*/);
    if (present(fields.get("Type / status")) && (!manifest.memoryPolicy.nodeTypes.includes(type.toLowerCase()) || extra.length ||
        !["ACTIVE", "PROVISIONAL", "CONFLICT", "DORMANT", "SUPERSEDED", "RETIRED"].includes(status))) {
      issues.push(`${label}: ${id} invalid Type / status`);
    }
    const about = present(fields.get("About")) ? fields.get("About").split(/\s*[,;]\s*/) : [];
    for (const anchor of about) {
      if (!anchorIdSet.has(anchor)) issues.push(`${label}: ${id} unknown anchor ${anchor || "(missing)"}`);
      else usedAnchors.add(anchor);
    }
    if (effectiveVersion >= 4 && type === "COMMITMENT") {
      if (/^(none|not_required|not required|tbd|unknown)$/i.test(fields.get("Owner gate") || "")) {
        issues.push(`${label}: ${id} commitment lacks an owner gate`);
      }
      if (/^(none|not_required|not required|tbd|unknown)$/i.test(fields.get("Return / close when") || "")) {
        issues.push(`${label}: ${id} commitment lacks a return or close condition`);
      }
    }
    if (effectiveVersion >= 4 && type.toUpperCase() === "POINTER") {
      const pointer = fields.get("Protected pointer (POINTER only)");
      // Catch common pasted credentials before a locator can be projected.
      // This is a guardrail, not proof that arbitrary prose is safe.
      if (/(?:-----BEGIN [^|]*PRIVATE KEY|\bBearer\s+\S+|:\/\/[^/\s|]*@|(?:password|passwd|secret|token|signature|api[_-]?key)\s*=)/i.test(pointer??""))
        issues.push(`${label}: ${id} unsafe protected pointer, replace with an opaque reference`);
      const parts = pointer?.split(/\s*\|\s*/) || [];
      if (parts.length !== manifest.memoryPolicy.protectedPointerRequiredFields.length ||
          parts.some(value=>!present(value) || /^(none|tbd|unknown)$/i.test(value))) {
        issues.push(`${label}: ${id} protected pointer must contain ${manifest.memoryPolicy.protectedPointerRequiredFields.length} complete fields`);
      }
    }
    const relations = fields.get("Relations");
    if (relations && relations !== "none") {
      for (const relation of relations.split(/\s*;\s*/)) {
        const parsed = relation.match(/^([a-z-]+)\s*(?:->|\u2192)\s*((?:MEM|ENT)-[A-Za-z0-9_-]+(?:\s*,\s*(?:MEM|ENT)-[A-Za-z0-9_-]+)*)$/);
        if (!parsed || !manifest.memoryPolicy.relationTypes.includes(parsed[1])) {
          issues.push(`${label}: ${id} invalid relation ${relation}`);
        } else {
          for (const target of parsed[2].split(/\s*,\s*/)) {
            if (!knownIds.has(target)) issues.push(`${label}: ${id} unknown relation target ${target}`);
            else if (target === id) issues.push(`${label}: ${id} self-referencing relation ${parsed[1]}`);
          }
        }
      }
    }
  }

  if (effectiveVersion >= 4) {
    const entityRouteSection = section(content, "## Entity Routes", ["## Current Memory Nodes"]);
    const entityRouteRows = tableRows(entityRouteSection, /^From$/i);
    const routeKeys = [];
    const adjacency = new Map(anchorIds.map((id) => [id, new Set()]));
    for (const row of entityRouteRows) {
      if (row.length !== 5 || row.some((value) => !present(value))) {
        issues.push(`${label}: incomplete entity route ${row[0] || "(unnamed)"}`);
        continue;
      }
      const [from, relation, to] = row;
      routeKeys.push(`${from}|${relation}|${to}`);
      if (!anchorIdSet.has(from)) issues.push(`${label}: entity route has unknown source ${from}`);
      if (!anchorIdSet.has(to)) issues.push(`${label}: entity route has unknown target ${to}`);
      if (!manifest.memoryPolicy.entityRouteTypes.includes(relation)) {
        issues.push(`${label}: invalid entity route relation ${relation}`);
      }
      if (from === to) issues.push(`${label}: self-referencing entity route ${from}`);
      if (adjacency.has(from) && adjacency.has(to) && from !== to) {
        adjacency.get(from).add(to);
        adjacency.get(to).add(from);
        usedAnchors.add(from);
        usedAnchors.add(to);
      }
    }
    const duplicateRoutes = duplicateValues(routeKeys);
    if (duplicateRoutes.length) issues.push(`${label}: duplicate entity route ${duplicateRoutes.join(", ")}`);
    const declaredRoutes = content.match(/^Declared routes:\s*(\d+)\s*$/m);
    if (!declaredRoutes) issues.push(`${label}: declared route count is missing or unresolved`);
    else if (Number(declaredRoutes[1]) !== entityRouteRows.length) {
      issues.push(`${label}: declared ${declaredRoutes[1]} routes but found ${entityRouteRows.length}`);
    }

    const outcomes = anchorIds.filter((id) => anchorKinds.get(id) === "outcome");
    if (!outcomes.length) issues.push(`${label}: v4 requires at least one OUTCOME anchor`);
    const reachable = new Set(outcomes);
    const queue = [...outcomes];
    while (queue.length) {
      const current = queue.shift();
      for (const next of adjacency.get(current) || []) {
        if (!reachable.has(next)) {
          reachable.add(next);
          queue.push(next);
        }
      }
    }
    for (const id of anchorIds) {
      if (!usedAnchors.has(id)) issues.push(`${label}: orphan anchor ${id}`);
      if (anchorKinds.get(id) !== "actor" && !reachable.has(id)) {
        issues.push(`${label}: anchor ${id} has no entity route to an OUTCOME`);
      }
      if (manifest.memoryPolicy.entityDocumentationPolicy.requiredForAnchorKinds.includes(anchorKinds.get(id))) {
        const references = (anchorDocs.get(id) || "").match(/^contract:\s*(.+?)\s*;\s*implementation:\s*(.+)$/i);
        const invalidReference = (value) => !present(value) || /^(none|not[-_ ]required(?::.*)?|tbd|unknown)$/i.test(value);
        if (!references || invalidReference(references[1]) || invalidReference(references[2])) {
          issues.push(`${label}: ${id} requires explicit current contract and implementation references`);
        }
      }
    }

    const coverageSection = section(content, "## Source Coverage Ledger", ["## Pending Memory Events"]);
    const coverageRows = tableRows(coverageSection, /^Source \/ participant$/i);
    const coveredAnchors = new Set();
    const coveredNodes = new Set();
    const coverageKeys = [];
    const coverageStates = new Set(["COVERED", "PARTIAL", "CONFLICT", "UNAVAILABLE", "EVIDENCE_ONLY"]);
    for (const row of coverageRows) {
      if (row.length !== 7 || row.some((value) => !present(value))) {
        issues.push(`${label}: incomplete source coverage row ${row[0] || "(unnamed)"}`);
        continue;
      }
      coverageKeys.push(`${row[0]}|${row[1]}`);
      if (!coverageStates.has(row[4])) issues.push(`${label}: invalid source coverage state ${row[4]}`);
      for (const id of row[2].split(/\s*[,;]\s*/)) {
        if (!anchorIdSet.has(id)) issues.push(`${label}: source coverage has unknown anchor ${id}`);
        else coveredAnchors.add(id);
      }
      if (!/^none$/i.test(row[3])) {
        for (const id of row[3].split(/\s*[,;]\s*/)) {
          if (!nodeIdSet.has(id)) issues.push(`${label}: source coverage has unknown node ${id}`);
          else coveredNodes.add(id);
        }
      }
      if (["PARTIAL", "CONFLICT", "UNAVAILABLE"].includes(row[4]) && /^none$/i.test(row[5])) {
        issues.push(`${label}: ${row[4]} source coverage lacks an explicit gap`);
      }
    }
    const duplicateCoverage = duplicateValues(coverageKeys);
    if (duplicateCoverage.length) issues.push(`${label}: duplicate source coverage range ${duplicateCoverage.join(", ")}`);
    for (const id of anchorIds) {
      if (!coveredAnchors.has(id)) issues.push(`${label}: anchor ${id} is absent from Source Coverage Ledger`);
    }
    for (const id of nodeIds) {
      if (!coveredNodes.has(id)) {
        missingCoverage?.push(id);
        issues.push(`${label}: node ${id} is absent from Source Coverage Ledger`);
      }
    }
  }

  const probes = section(content, "## Live Retrieval Probes", ["## Legacy Source Map"]);
  for (const probe of ["CURRENT", "NEXT", ...(effectiveVersion >= 4 ? ["CROSS_DOMAIN"] : []), "PRIOR_MISS"]) {
    const rows = tableRows(probes, /^Slot$/i).filter((row) => row[0] === probe);
    if (!rows.length) issues.push(`${label}: missing ${probe} retrieval probe`);
    else if (rows.length > 1) issues.push(`${label}: duplicate ${probe} retrieval probe`);
    else if (!/^PASS(?:\s|$)/.test(rows[0][4] || "")) issues.push(`${label}: ${probe} retrieval probe has not passed`);
    if (rows.some((row) => row.length !== 6 || row.some((value) => !present(value)))) {
      issues.push(`${label}: incomplete ${probe} retrieval probe`);
    }
  }

  const pendingEvents = section(content, "## Pending Memory Events", ["## Live Retrieval Probes"], {stopAtPeerHeading: true});
  for (const row of tableRows(pendingEvents, /^Event$/i)) {
    if (row.length !== 8 || row.some(value => !present(value)) || !["PENDING", "INTEGRATED", "NEEDS_HUMAN"].includes(row[7])) {
      issues.push(`${label}: incomplete or invalid pending event ${row[0] || "(unnamed)"}`);
    }
    for (const id of row[3]?.match(/ENT-[A-Za-z0-9_-]+/g) || []) {
      if (!anchorIdSet.has(id)) issues.push(`${label}: memory event ${row[0]} has unknown anchor ${id}`);
    }
    if (!inspectionOnly && row.at(-1) === "PENDING") issues.push(`${label}: memory event ${row[0]} is still pending`);
  }

  return issues;
}

async function controlCheck(
  statePath,
  graphPath,
  { outboxPath = null, expectStateSha = null, expectGraphSha = null, stateContent = null, mode } = {},
) {
  const manifest = await loadManifest(SCRIPT_ROOT);
  const state = stateContent ?? await readFile(statePath, "utf8");
  const storedGraph = await readMemoryGraph(graphPath);
  const graph = storedGraph.text;
  const operationalIssues = [];
  const stateIssues = validateProjectState(state, manifest, operationalIssues);
  const controlSnapshot = section(state, "## Control Snapshot", ["## Current DOD"]);
  const capabilityAdoption = readCapabilityAdoption(controlSnapshot,
    tableRows(section(state, "## Execution Leases", ["## Pending Return Inbox"]), /^Work$/i));
  stateIssues.push(...capabilityAdoption.issues);
  const graphIssues = validateMemoryGraph(graph, manifest);
  const actualMemoryGraphVersion = memoryGraphVersion(graph);
  const stateSha256 = sha256(state);
  const graphSha256 = sha256(graph);
  if (expectStateSha && stateSha256 !== expectStateSha) {
    stateIssues.push(`Project State: readback sha256 ${stateSha256} does not match expected ${expectStateSha}`);
  }
  if (expectGraphSha && graphSha256 !== expectGraphSha) {
    graphIssues.push(`Project Memory Graph: readback sha256 ${graphSha256} does not match expected ${expectGraphSha}`);
  }
  let outbox = null;
  if (outboxPath) {
    const outboxContent = await readFile(outboxPath, "utf8");
    outbox = {
      path: outboxPath,
      sha256: sha256(outboxContent),
      ...validateDurableOutbox(outboxContent),
    };
  }
  const publicationReady = stateIssues.length === operationalIssues.length &&
    graphIssues.length === 0 && (!outbox || outbox.issues.length === 0);
  return {
    ok: publicationReady && operationalIssues.length === 0,
    publicationReady,
    operationalIssues,
    policy: manifest.controlLoopPolicy.policy,
    publicationPolicy: manifest.controlStatePublicationPolicy?.policy || null,
    continuationPolicy: manifest.continuationPolicy || null,
    capabilityAdoption,
    projectStateVersion: manifest.controlLoopPolicy.projectStateVersion,
    memoryGraphVersion: actualMemoryGraphVersion || manifest.memoryPolicy.graphVersion,
    memoryGraphTargetVersion: manifest.memoryPolicy.graphVersion,
    memoryMigrationRequired: actualMemoryGraphVersion !== manifest.memoryPolicy.graphVersion,
    memoryValidationScope: "structure-and-references-only",
    ...(mode==="checkpoints" && !graphIssues.length ? {memoryHealth:(await import("./memory-review.mjs")).memoryHealth(graph)}:{}),
    memoryStorage: { ...storedGraph.storage, index: undefined },
    statePath,
    graphPath,
    stateSha256,
    graphSha256,
    outbox,
    stateIssues,
    graphIssues,
  };
}

function semanticIssueKey(issue) {
  if (/Project State: independent check required after \d+ compaction\/context-loss signals/.test(issue)) {
    return "Project State: independent check required after compaction/context-loss threshold";
  }
  if (/Project State: same-class failure threshold reached \(\d+\)/.test(issue)) {
    return "Project State: same-class failure threshold reached";
  }
  return issue;
}

export function classifyGuard(
  result,
  stateContent,
  {
    acceptedIncidentId = null,
    wokenIncidentId = null,
    repairIncidentId = null,
    repairAttempts = 0,
    maxAutomaticRepairs = 1,
  } = {},
) {
  if (result.ok) {
    return {
      action: "NOOP",
      incidentId: null,
      incidentIdentity: "semantic-condition-set",
      recordedIncidentId: null,
      incidentChanged: false,
      repairAttempts: 0,
      circuitBroken: false,
    };
  }
  const wakeOnly = [
    /unresolved transition (PREPARED|RETURNED)/,
    /pending return .* requires reconciliation/,
    /Durable outbox: return .* requires routing/,
    /detour .* is due for return/,
    /memory event .* is still pending/,
    /human attention .* requires resurfacing/,
    /^Production continuation: .* requires routing/,
    /^Lease activity: .* requires routing/,
    /^Capability adoption: .* requires routing/,
  ];
  const issues = [...result.stateIssues, ...result.graphIssues, ...(result.outbox?.issues || [])];
  const initialRequiredAction = issues.length > 0 && issues.every((issue) => wakeOnly.some((pattern) => pattern.test(issue)))
    ? "WAKE"
    : "AUDIT_REQUIRED";
  const recordedIncident = stateContent.match(/^Project Guard:.*\|\s*Incident:\s*([^|\n]+)/m)?.[1]?.trim();
  const recordedIncidentId = recordedIncident && recordedIncident.toLowerCase() !== "none" && !/<.*>/.test(recordedIncident)
    ? recordedIncident
    : null;
  const semanticConditions = issues.map(semanticIssueKey).filter(Boolean).sort();
  if (!semanticConditions.length) semanticConditions.push("Project State: recorded incident requires reconciliation");
  const incidentId = `guard-${sha256(JSON.stringify({ semanticConditions })).slice(0, 16)}`;
  const unresolvedWake = initialRequiredAction === "WAKE" && wokenIncidentId === incidentId;
  const requiredAction = unresolvedWake ? "AUDIT_REQUIRED" : initialRequiredAction;
  const deduplicated = Boolean(acceptedIncidentId && acceptedIncidentId === incidentId &&
    !result.continuation?.signal && !result.leaseActivity?.signal);
  const deferred = requiredAction === "WAKE" && result.continuation?.orchestratorActive === true;
  const parsedRepairAttempts = Number(repairAttempts);
  const repeatedRepair = requiredAction === "AUDIT_REQUIRED" && repairIncidentId === incidentId &&
    Number.isInteger(parsedRepairAttempts) && parsedRepairAttempts >= maxAutomaticRepairs;
  return {
    action: repeatedRepair ? "CONTROL_DEGRADED" : deduplicated || deferred ? "NOOP" : requiredAction,
    requiredAction,
    incidentId,
    incidentIdentity: "semantic-condition-set",
    semanticConditions,
    recordedIncidentId,
    incidentChanged: Boolean(recordedIncidentId && recordedIncidentId !== incidentId),
    acceptedIncidentId,
    deduplicated,
    deferred,
    repairIncidentId,
    repairAttempts: Number.isInteger(parsedRepairAttempts) ? parsedRepairAttempts : 0,
    circuitBroken: repeatedRepair,
    wokenIncidentId,
    unresolvedWake,
  };
}

async function guardCheck(statePath, graphPath, options = {}) {
  const stateContent = await readFile(statePath, "utf8");
  const result = await controlCheck(statePath, graphPath, { ...options, stateContent });
  if (options.mode === "checkpoints") {
    const manifest = await loadManifest(SCRIPT_ROOT);
    const outboxContent = await readFile(options.outboxPath, "utf8");
    const review = evaluateCheckpointReview(stateContent, outboxContent, {
      notifiedIncidentIds: options.wokenIncidentId ? [options.wokenIncidentId] : [],
      uncertainIncidentIds: options.uncertainIncidentId ? [options.uncertainIncidentId] : [],
      attentionIncidentIds: options.acceptedIncidentId ? [options.acceptedIncidentId] : [],
      noticeTimes: options.wokenIncidentId ? { [options.wokenIncidentId]: options.noticeAt } : {},
      responseWaitSeconds: manifest.projectGuardPolicy.checkpointReview.responseWaitSeconds,
    });
    // A publishable health declaration does not authorize checkpoint routing.
    const blocking = [...result.stateIssues.filter(issue => issue !== "Project State: Project Guard requires LIMITED"), ...result.graphIssues];
    if (sha256(outboxContent) !== result.outbox.sha256) blocking.push("Checkpoint review: outbox changed during readback");
    if (blocking.length) {
      review.action = "LIMITED"; review.coverage = "LIMITED"; review.issues.push(...blocking);
      for (const item of review.reviews) if (item.status === "REVIEW_DUE") item.status = "WITHHELD";
    }
    return { ...result, mode: "checkpoints", action: review.action, checkpointReview: review };
  }
  if (result.continuationPolicy) {
    const activity = options.activityPath ? await readJson(options.activityPath).catch(() => null) : null;
    result.continuation = evaluateProductionContinuation(stateContent, activity, {
      maxAgeSeconds: result.continuationPolicy.activityMaxAgeSeconds,
    });
    result.leaseActivity = evaluateLeaseActivity(stateContent, activity, {
      maxAgeSeconds: result.continuationPolicy.activityMaxAgeSeconds,
    });
    result.stateIssues = [...new Set([...result.stateIssues, ...result.continuation.issues, ...result.leaseActivity.issues])];
    result.ok = result.ok && result.continuation.issues.length === 0 && result.leaseActivity.issues.length === 0;
  }
  return { ...result, ...classifyGuard(result, stateContent, options) };
}

function printGuardCheck(result, asJson) {
  if (asJson) {
    console.log(JSON.stringify(result, null, 2));
    return;
  }
  if (result.memoryHealth) console.log("Memory checkpoint: "+JSON.stringify(result.memoryHealth));
  console.log(`Project Guard action: ${result.action}`);
  if (result.checkpointReview) {
    console.log(`Checkpoint coverage: ${result.checkpointReview.coverage}; not runtime activity, permission or task completion`);
    for (const review of result.checkpointReview.reviews) console.log(`- ${review.work}: ${review.status} (${review.reason})`);
    for (const issue of result.checkpointReview.issues) console.log(`- ${issue}`);
  }
  if (result.incidentId) console.log(`Incident: ${result.incidentId}`);
  if (result.circuitBroken) console.log(`Circuit breaker: CONTROL_DEGRADED after ${result.repairAttempts} bounded repair`);
  console.log(`Control check: ${result.ok ? "PASS" : "MISMATCH"}`);
  if (result.continuation) console.log(`Production continuation: ${result.continuation.coverage}`);
  if (result.leaseActivity) console.log(`Lease activity: ${result.leaseActivity.coverage}`);
  for (const issue of [...result.stateIssues, ...result.graphIssues, ...(result.outbox?.issues || [])]) console.log(`- ${issue}`);
  for (const warning of result.outbox?.warnings || []) console.log(`Warning: ${warning}`);
}

function printControlCheck(result, asJson) {
  if (asJson) {
    console.log(JSON.stringify(result, null, 2));
    return;
  }
  console.log(`Control check: ${result.ok ? "PASS" : "MISMATCH"}`);
  console.log(`Policy: ${result.policy}`);
  console.log(`Snapshot publication: ${result.publicationReady ? "VALID (preserve declared limits)" : "BLOCKED"}; not operational readiness or action authority`);
  const stateStatus = result.stateIssues.length === 0 ? "PASS" :
    result.stateIssues.length === result.operationalIssues.length ? "LIMITED" : "FAILED";
  console.log(`Project State: v${result.projectStateVersion} / ${stateStatus}`);
  const migration = result.memoryMigrationRequired
    ? `target v${result.memoryGraphTargetVersion}; migration required`
    : "current target";
  console.log(`Memory Graph: v${result.memoryGraphVersion}${result.graphIssues.length ? " / FAILED" : " / PASS"} (${migration}; structure and references only; semantic coverage requires reviewed retrieval evidence)`);
  console.log(`Project State sha256: ${result.stateSha256}`);
  console.log(`Memory Graph sha256: ${result.graphSha256}`);
  if (result.outbox) {
    console.log(
      `Durable outbox: ${result.outbox.returnCount} returns / ${result.outbox.routedCount} routed / ` +
        `${result.outbox.issues.length ? "FAILED" : "PASS"}`,
    );
  }
  for (const issue of [...result.stateIssues, ...result.graphIssues, ...(result.outbox?.issues || [])]) console.log(`- ${issue}`);
  for (const warning of result.outbox?.warnings || []) console.log(`Warning: ${warning}`);
}

async function cloneUpstream(upstream, branch) {
  const parent = await mkdtemp(path.join(tmpdir(), "vydykhai-update-"));
  const checkout = path.join(parent, "framework");
  const result = spawnSync("git", ["clone", "--depth", "1", "--single-branch", "--branch", branch, upstream, checkout], {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  });
  if (result.status !== 0) {
    await rm(parent, { recursive: true, force: true });
    throw new Error(`Unable to clone framework upstream: ${result.stderr.trim() || result.stdout.trim()}`);
  }
  return { parent, checkout };
}

async function activatePrivateControl(argv) {
  const need = (value, code) => { if (!value) throw new Error(`CONTROL_ACTIVATE_${code}`); };
  const record = value => value !== null && typeof value === "object" && !Array.isArray(value);
  const inside = (a, b) => a === b || b.startsWith(a + path.sep);
  const separate = (a, b) => !inside(a, b) && !inside(b, a);
  const args = {};
  need(argv.length === 4, "ARGUMENTS_INVALID");
  for (let i = 0; i < argv.length; i += 2) {
    const key = argv[i], value = argv[i + 1];
    need(["--runtime-source", "--input"].includes(key) && !Object.hasOwn(args, key) &&
      typeof value === "string" && value.length > 0 && !value.startsWith("--"), "ARGUMENTS_INVALID");
    args[key] = value;
  }
  need(process.platform === "darwin", "HOST_UNSUPPORTED");
  const directory = async (file, privateOnly = false) => {
    need(typeof file === "string" && path.isAbsolute(file) && path.resolve(file) === file, "PATH_INVALID");
    const info = await lstat(file);
    need(info.isDirectory() && !info.isSymbolicLink() && await realpath(file) === file &&
      (!privateOnly || info.uid === process.getuid() && !(info.mode & 0o077)), "DIRECTORY_UNSAFE");
    return file;
  };
  const privateJson = async file => {
    need(typeof file === "string" && path.isAbsolute(file) && path.resolve(file) === file, "PATH_INVALID");
    const info = await lstat(file);
    need(info.isFile() && !info.isSymbolicLink() && info.nlink === 1 && info.uid === process.getuid() &&
      !(info.mode & 0o077) && info.size <= 1024 * 1024 && await realpath(file) === file, "PRIVATE_FILE_UNSAFE");
    await directory(path.dirname(file), true);
    const bytes = await readFile(file);
    need(bytes.length <= 1024 * 1024, "PRIVATE_FILE_UNSAFE");
    try { return JSON.parse(bytes); }
    catch { throw new Error("CONTROL_ACTIVATE_PRIVATE_JSON_INVALID"); }
  };
  const request = await privateJson(args["--input"]);
  need(record(request) && Object.keys(request).length === 4 &&
    ["expectedDigest", "runtimeDirectory", "root", "profile"].every(key => Object.hasOwn(request, key)) &&
    typeof request.expectedDigest === "string" && /^[a-f0-9]{64}$/.test(request.expectedDigest) &&
    record(request.profile), "REQUEST_INVALID");
  const workspace = await directory(request.profile.config?.workspace);
  need(workspace === await realpath(SCRIPT_ROOT), "WORKSPACE_KIT_MISMATCH");
  const root = await directory(request.root, true);
  const runtimeDirectory = await directory(request.runtimeDirectory, true);
  const sourceRoot = await directory(args["--runtime-source"]);
  need([root, runtimeDirectory, sourceRoot].every(dir => separate(workspace, dir)) &&
    separate(root, runtimeDirectory) && separate(root, sourceRoot) && separate(runtimeDirectory, sourceRoot) &&
    !inside(workspace, args["--input"]) && !inside(runtimeDirectory, args["--input"]) &&
    !inside(sourceRoot, args["--input"]), "PATH_BOUNDARY");
  await observedKit(workspace);
  const installedManifest = await loadManifest(workspace), sourceManifest = await loadManifest(sourceRoot);
  need(installedManifest.version === sourceManifest.version, "SOURCE_VERSION_MISMATCH_UPDATE_KIT_FIRST");
  const {inspectControlRuntime, stageControlRuntime, verifyControlRuntime} = await import("./control-runtime.mjs");
  // The operator supplies a trusted pin. Computing a digest here proves only
  // byte identity, not source authenticity or release qualification.
  const snapshot = await inspectControlRuntime(sourceRoot);
  need(snapshot.digest === request.expectedDigest, "SOURCE_DIGEST_MISMATCH");
  const descriptorFile = path.join(root, "activation.json");
  const selectedFile = await lstat(descriptorFile).catch(error => {
    if (error.code !== "ENOENT") throw error;
    return null;
  });
  if (selectedFile) {
    const selected = await privateJson(descriptorFile);
    need(selected?.runtime?.digest === request.expectedDigest, "CUTOVER_REQUIRED");
  }
  const staged = await stageControlRuntime({sourceRoot, directory: runtimeDirectory, workspace,
    expectedDigest: request.expectedDigest});
  await verifyControlRuntime(staged.root, request.expectedDigest);
  // Import only the verified private copy, never code from the source checkout.
  const {activateControl, verifyControlActivation} = await import(
    pathToFileURL(path.join(staged.root, "scripts/control-activation.mjs")).href);
  const descriptor = await activateControl({sourceRoot: staged.root, root,
    expectedDigest: request.expectedDigest, profile: request.profile});
  await verifyControlActivation(descriptor.descriptorFile);
  return {status: descriptor.status, descriptorFile: descriptor.descriptorFile, runtime: descriptor.runtime,
    runtimeKind: staged.description.kind, kitVersion: installedManifest.version,
    kitInstallation: "SEPARATE_PREVIOUS_STEP", scheduler: "NOT_CHANGED", observer: "NOT_RUN",
    projectReadiness: "NOT_CERTIFIED"};
}

async function retainLimitedHandoff(target,result){
  if(result.lock.ownerHandoff)return;
  const file=path.join(target,LOCK_FILE),tmp=file+'.'+randomUUID();
  const ownerHandoff={id:randomUUID(),before:result.before};
  try{
    await writeFile(tmp,JSON.stringify({...result.lock,ownerHandoff},null,2)+'\n',{flag:'wx',mode:0o600});
    await assertNoTargetSymlink(target,LOCK_FILE);
    if(JSON.stringify(await loadLock(target))!==JSON.stringify(result.lock))throw Error('Install lock changed before owner handoff; reconcile without retry');
    await rename(tmp,file);
  }finally{await rm(tmp,{force:true});}
}
async function reportGuardSetup(target,result,flags){
  if(!result.manifest.projectGuardPolicy)return;
  try{
    target=await realpath(target);
    const {setupProjectGuard,backgroundGrant}=await import('./guard-setup.mjs');
    // Withdraw external authority even when local state or hook configuration is broken.
    if(flags.guardDecision==='DECLINED')await backgroundGrant(target,'DECLINED');
    const local=await portableGuard(target,{decision:flags.guardDecision});
    const allowed=local.background==='APPROVED' && await backgroundGrant(target,flags.guardDecision);
    const hook=local.status==='PAUSED' && existsSync(path.join(target,'.codex/hooks.json'))
      ? 'UNCHANGED (paused project)' : await installOpenHook(target);
    const status=local.status==='PAUSED'?'PAUSED':allowed && local.background==='APPROVED'?
      await setupProjectGuard(target,result.fresh):'FOREGROUND (independent background unverified or not authorized)';
    console.log('Project Guard: '+status+'; project-local foreground '+(local.status==='PAUSED'?'paused':'available')+'; opening hook: '+hook);
    if(hook.startsWith('CONFIGURED') && process.env.CODEX_THREAD_ID){
      try{
        const proof=await foregroundState(target,{session:process.env.CODEX_THREAD_ID,readContinuation:readProductionContinuation,parse:parseDurableOutboxComment});
        console.log('Stop State: '+proof.status+'; callback: '+proof.callbackEvidence);
        if(proof.handoff)console.log('Owner checkpoint (not execution authority): '+JSON.stringify(proof.handoff));
      }catch{
        console.log('Stop State: UNVERIFIED by installer. The active owner reads guard-foreground --expect-work <pre-update-work-key>; for an origin GitHub issue add --state <verified-issue-url>.');
        // A separate installer cannot attest an owner callback. Do not equate that with setup failure.
      }
    }
    return [status,hook,local.status].some(s=>s.startsWith('LIMITED'));
  }catch(e){console.log('Project Guard: LIMITED (kit installed; '+e.message+')');return true;}
}

const readInput=async()=>{
  const chunks=[];let bytes=0;
  for await(const chunk of process.stdin){
    bytes+=chunk.length;if(bytes>65536)throw Error("Dispatch binding is oversized");chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString("utf8");
};
const dispatchInput=async()=>{
  const data=JSON.parse(await readInput());
  if(!data || typeof data!=="object" || Array.isArray(data))throw Error("Dispatch binding object required");
  return data;
};

async function main() {
  const [command, ...rest] = process.argv.slice(2);
  if(rest.includes('--expect-work') && command!=='guard-foreground')throw Error('--expect-work is a read-only guard-foreground option');
  if(rest.includes('--pre-update-commit') && command!=='update')throw Error('--pre-update-commit requires update');
  if (command === "action-receipt" && rest[0] === "--visible-chat-args") {
    if (rest.length === 2 && rest[1] === "--help") {
      console.log(`Format only, no launch or authorization. From the current authorized assignment supply {work,role,spawnProfile:{source,model,effort},target,title,prompt} on stdin. For a local chat outside a project use target={"type":"projectless"}; for a saved project use target={"type":"project","projectId":"<selected project>","environment":{"type":"local"}}. For Discovery put [DISCOVERY] after the track. Pass stdout unchanged to create_thread; verify id and first-turn profile. Without an explicit user model choice or launch permission keep the launch pending; never substitute defaults.
Before codex_app.send_message_to_thread use --prepare-send with {threadId,prompt,assignment,activity} on stdin in the installed owner project. Send PREPARED.args once unchanged, with both model and thinking. Plain formatting is not admission. Follow docs/workflows/context-routing.md#visible-chat-reuse.
assignment: {work,revision,actor,role,previousTurnId,spawnProfile,recovery}. actor = threadId. Keep the durable {source,model,effort} in spawnProfile.
activity: same work, revision, actor and role plus {turnId,status:"IDLE",observedAt,evidence,model,effort,manualProfile,explicitSelectors:true}. Independently read current settings and human choice. Only confirmed absence permits manualProfile:null. Reconcile changes first.
recovery: null or same work, revision, actor and role plus {blocker,base,profile,state:"once",turnId,until,messageSha256}. Bind original pair, temporary profile, prior turn, UTC deadline and exact UTF-8 brief. On return bind the actual correction turnId, evidence and state resolved, failed, paused, cancelled or completed. Only resolved permits continuation.
--check-profile without prompt compares settings only, including for the orchestrator. Never send this output. After actual delivery --confirm-send compares supplied recipient metadata {threadId,actor,work,revision,role,previousTurnId,turnId,model,effort,observedAt,messageSha256,evidence} with the pending call. Use an independent observation of the exact new turn and its message. No native read or send. Never probe or retry an uncertain call.`); return;
    }
    if (rest.length===2 && ["--prepare-send","--confirm-send"].includes(rest[1])) {
      const session=process.env.CODEX_THREAD_ID;
      if (!session || !existsSync(path.join(SCRIPT_ROOT,LOCK_FILE))) throw Error("Installed project and current Codex owner session required");
      const result=await portableGuard(SCRIPT_ROOT,{session,visibleRequest:{op:rest[1],input:await dispatchInput()}});
      console.log(JSON.stringify(result));
      if (!["PREPARED","READBACK_MATCH"].includes(result.status)) process.exitCode=2;
      return;
    }
    if (rest.length === 2 && rest[1] === "--check-profile") {
      console.log(JSON.stringify(visibleChatProfile(await dispatchInput()))); return;
    }
    if (rest.length !== 1) throw Error("--visible-chat-args takes the current assignment on stdin");
    console.log(JSON.stringify(visibleChatArgs(await dispatchInput()))); return;
  }
  if (command === "action-receipt" && rest.length === 2 && rest.includes("--worker-spawn") && rest.includes("--help")) {
    console.log(`Fresh focused worker: node scripts/vydykhai.mjs action-receipt --worker-spawn [--receipt FILE] [--activity FILE]
Without FILE, read the current authoritative State. Its READY action must have a PREPARED worker lease and an action-scoped launchReceipt {actionId,file,sha256}; file is the basename of the already accepted JSON receipt in .vydykhai/. The pointer expires with the action. No selection from WAITING, older comments, coordinator aliases or defaults.
FILE is a projection of the current accepted assignment, NOT a proposed route. A FILE with a full brief must match the current State pin byte for byte; its location grants no authority. Example shape:
{"work":"WORK_ID","revision":"ACCEPTED_REV","actor":"WORKER","spawnProfile":{"source":"ACCEPTED_PROFILE_REF","model":"MODEL_ID","effort":"ACCEPTED_EFFORT"},"observation":{"receipt":"RETURN_ID","deadline":"ACCEPTED_UTC_DEADLINE","outerBudgetMs":"ACCEPTED_INTEGER_MS"},"routing":{"orchestrator":"ROOT_ID","operation":"verify","evidenceNeed":"investigation","purpose":"Outcome to deliver","source":"Evidence locator","expectedOutput":"Result required"}}
Fill model AND effort from the accepted project choice; the example is not policy. Do not invent acceptance.
Only PASS supplies native spawnArgs. Put the complete assignment in the State-pinned receipt's brief field: its exact text becomes spawnArgs.message. Send it on the first turn, never a preliminary READY followed by the real assignment. fork_context:false means no inherited conversation (fork_turns:none on that adapter). Bind the actual worker and first-turn profile to the same lease. This command does not launch anything.
A fresh launch requires an accepted observation. Use {receipt,deadline,outerBudgetMs} on a host with bounded wait, from existing authority, never a made-up allowance. Pass receipt to the worker for durable Return (also verdict.id for review). LIMITED grants no dispatch: recover the route from existing authority or retain the scoped gap.
For a shared local Return Sync, select delivery:"local-outbox" in the pinned observation; it is also the wait plan. Separate projections still require the matching manager-wait-plan.json. Give the worker its work, revision, actor and receipt; in its Return the taskContextArtifact field is JSON.stringify([work,revision,actor,workerThreadId]), with the substantive answer or pointer in artifactDisposition. On AWAIT_LOCAL_RETURN run afterDispatch.args once with {handoff:afterDispatch,binding:{dispatchKey,actor,handle,workerThreadId,ownerTurnId}} on stdin. Bind actual host identities after dispatch, not guessed ids. Keep that same file observer until it returns; no model sleep/status loop. Read the matching Return and record the owner's decision; delivery is not acceptance.
Alternatively use {receipt,delivery:"host-event"} with --activity FILE from the current host: eventDelivery:{work,revision,owner,actor,receipt,resultEvidence,earlyStopEvidence,ownerWakeEvidence}. The adapter authenticates these locators; ownerWakeEvidence must show that a terminal event resumes this owner after turn release without a human message. ON_HOST_EVENT applies the matching Return on arrival; neither a worker status nor CLI validation proves wake-up.
For BIND_NATIVE_WAIT after successful dispatch, use afterDispatch.args with host-supplied JSON on stdin: {handoff, binding:{dispatchKey, actor, handle, selector}}. Copy afterDispatch unchanged as handoff. The host must authenticate the current accepted dispatch, current owner and the accepted actor's mapping to the actual launch handle; a matching dispatchKey is not proof of authenticity. An exact /root/name actor must match the handle. Use selector "named" for exact targets or "any" only for an actual ANY-event adapter; unavailable selectors grant no wait.
Only native-wait PASS grants one immediate host wait with waitArgs unchanged. On progress or foreign wake, follow onUnmatchedEvent: retain the original handle when supported, otherwise retain its owned durable Return trigger. Only on a matching terminal event or timeout use onSettled once to check durable Return without re-arming. Use reviewDispatch as task-disposition review.dispatch when independent review is required. Only a scoped terminal Return verified by the current owner through the existing Return and review rules is applicable; a native event is not a verdict or application.
For separate sources use --input ROUTE --receipt ASSIGNMENT. Do not send another brief to an idle worker through managed followup_task. Read the last Return: keep active or uncertain work with its owner; send a delivered candidate directly to independent review, or put separately authorized unstarted work in its own first-turn packet. A denied send is not a transfer of ownership.`);
    return;
  }
  if (rest.some(v=>["--worker-spawn","--worker-resume"].includes(v)) && command !== "action-receipt") throw new Error("worker selection requires action-receipt");
  if (!command || command === "help" || command === "--help") {
    console.log(usage());
    return;
  }

  if (command === "control-activate") {
    console.log(JSON.stringify(await activatePrivateControl(rest), null, 2));
    return;
  }

  if (command === "work" && rest[0] === "--hygiene" && rest.length===1) {
    const {planHygiene} = await import("./checkpoint-review.mjs");
    const {checkpoint,observation} = await dispatchInput();
    const result = planHygiene(checkpoint,observation);
    console.log(JSON.stringify(result));
    if (result.status==="HELD") process.exitCode = 2;
    return;
  }
  if (command === "work" && rest[0] === "--focus") {
    if (rest.length!==1) throw Error("work --focus takes JSON on stdin");
    const {focusWork,readScope} = await import("./work-focus.mjs");
    const input = await dispatchInput();
    const files = await readScope(input.scope ?? input.targets);
    const graph = input.graph ? (await readMemoryGraph(input.graph)).text : undefined;
    if (graph!==undefined) {
      const missingCoverage=[];
      const issues=validateMemoryGraph(graph,await loadManifest(SCRIPT_ROOT),{inspectionOnly:true,missingCoverage});
      if (issues.length) {
        if (input.compose!==true && input.clarity!==true) throw Error("MEMORY_GRAPH_INVALID");
        const recover=issues.length===missingCoverage.length && missingCoverage.length<=32;
        console.log(JSON.stringify({status:"HELD",executionAuthorized:false,productAccepted:false,
          reason:recover?"CONFIRM_HISTORICAL_IDS":"MEMORY_GRAPH_INVALID",
          ...(recover?{missingCoverage}:{})}));
        process.exitCode=2;
        return;
      }
    }
    const before = input.base ? await readScope(input.scope ?? input.targets,input.base) : files;
    if (input.compose===true || input.clarity===true) {
      const {prepareCompose}=await import("./compose.mjs");
      const result=await prepareCompose(input,files,graph,before,paths=>readScope(paths,process.cwd(),true));
      console.log(JSON.stringify(result));
      if (result.status==="HELD") process.exitCode=2;
      return;
    }
    let route;
    const result = focusWork(input,files,graph,before,r=>{route=r;});
    if (graph && result.focus && process.env.VYDYKHAI_ACCEPTED_REVIEW) {
      const {recheck}=await import("./memory-review.mjs");
      const checked=await recheck(route,graph,
        process.env.VYDYKHAI_ACCEPTED_REVIEW,paths=>readScope(paths,process.cwd(),true));
      if (checked.invalidReview || checked.changed || result.impact.gap) {
        result.status="HELD";
        result.reason=checked.invalidReview?"RESTORE_ACCEPTED_REVIEW":checked.changed?"REVIEW_CHANGED_FACT":"RESOLVE_MEMORY";
        if (checked.changed) result.impact.changedFacts=checked.changed;
        delete result.focus;
      } else if (checked.reuseFacts) {
        result.focus.reuseFacts=checked.reuseFacts;
        if (Buffer.byteLength(JSON.stringify(result.focus))>4096) {
          result.status="HELD";result.reason="SPLIT_WITHOUT_DROPPING_CONSTRAINTS";delete result.focus;
        }
      }
    }
    console.log(JSON.stringify(result));
    if (result.status==="HELD") process.exitCode = 2;
    return;
  }
  if (command === "work") {
    const result = await prepareContext(["work",...rest], {createReturnSync,parseDurableOutboxComment,readReply:readInput});
    console.log(JSON.stringify(result));
    process.exitCode = result.status === "BLOCKED" ? 1 : 0;
    return;
  }
  if (command === "context-prepare") {
    const result = await prepareContext(rest, { createReturnSync, parseDurableOutboxComment });
    console.log(JSON.stringify(result, null, rest[0] === "brief" ? 0 : 2));
    process.exitCode = result.status === "BLOCKED" ? 1 : 0;
    return;
  }
  if (command === "memory-storage") {
    const result = await memoryStorageCommand(rest);
    console.log(JSON.stringify(result, null, 2));
    process.exitCode = result.status === "BLOCKED" || result.status === "EXPAND_STORAGE_REQUIRED" ? 1 :
      ["CAPACITY_UNKNOWN", "EXPANSION_DUE"].includes(result.status) ? 2 : 0;
    return;
  }
  if (command === "adoption-step") {
    const begin=rest[0]==="--begin" && rest.length>=5;
    if(!begin && rest.length && (rest.length!==1 || rest[0]!=="--stdin"))throw Error("Use adoption-step [--stdin | --begin STATE WORK GRAPH SOURCE...]");
    const target=await realpath(process.cwd());
    if(target!==await realpath(SCRIPT_ROOT) || !(await doctor(target,{offline:true})).ok)
      throw Error("Run the intact installed kit from the authorised workspace");
    const lock=await loadLock(target),manifest=await loadManifest(target);
    if(!lock)throw Error("Installed workspace required");
    const plan=planAdoption({manifest,managedFiles:lock.managedFiles,agentsBlockHash:lock.agentsBlockHash,
      sourceRevision:lock.sourceRevision,previousLock:lock,changelog:""});
    const {adoptionStep}=await import("./adoption-step.mjs");
    const [,state,work,graph,...sources]=rest;
    const input=begin?{state,work,graph,sources}:rest.length?await dispatchInput():null;
    const result=await adoptionStep(target,plan,input,
      text=>validateMemoryGraph(text,manifest,{inspectionOnly:true}));
    console.log(JSON.stringify(result));
    if(["RECONCILE_OWNER","WAIT_CHECKPOINT"].includes(result.action))process.exitCode=2;
    return;
  }
  if (command === "memory-recall") {
    const { memoryRecallCommand, auditMemory } = await import("./memory-route.mjs");
    const readPublic=async paths=>(await import("./work-focus.mjs")).readScope(paths,process.cwd(),true);
    if (rest[0]==="--map") {
      const {knowledge,recheck}=await import("./memory-review.mjs");
      const {mapOwner}=await import("./work-focus.mjs");
      let graph;
      const route=await memoryRecallCommand(["--impact",...rest.slice(1)],{mapOwner,onSnapshot:g=>{graph=g;},
        validateGraph:validateMemoryGraph,manifest:await loadManifest(SCRIPT_ROOT)});
      const view=knowledge(route,await recheck(route,graph,process.env.VYDYKHAI_ACCEPTED_REVIEW,readPublic));
      console.log(JSON.stringify(view));
      process.exitCode=view.status==="BLOCKED"?1:view.status==="NEEDS_DISCOVERY"?2:0;
      return;
    }
    if (rest[0]==="--audit") {
      let result={status:"BLOCKED",code:"INVALID_AUDIT_INPUT",admission:"NOT_GRANTED"};
      try {
        const draft=rest.length===5 && rest[3]==="--candidate" && rest[4];
        const against=rest.length===5 && rest[3]==="--against" && rest[4];
        if ((rest.length===3 || draft || against) && rest[1]==="--graph") {
          const content=(await readMemoryGraph(rest[2])).text;
          const manifest=await loadManifest(SCRIPT_ROOT);
          const validate=(text,missingCoverage)=>validateMemoryGraph(text,manifest,{inspectionOnly:true,missingCoverage});
          // An old ledger omission is evidence of damage, never a valid active graph.
          // Only independent comparison or an explicit private reconstruction may read it.
          const uncovered=[], issues=validate(content,uncovered);
          const submission=draft ? await dispatchInput() : undefined;
          if (issues.length && !submission?.repairProbe && (!(against || submission?.compose) || issues.length!==uncovered.length)) result.code="MEMORY_GRAPH_INVALID";
          else if (against) {
            const {reviewInventory}=await import("./memory-review.mjs");
            const copy=(await readMemoryGraph(against)).text;
            if (validate(copy).length) result.code="MEMORY_GRAPH_INVALID";
            else {
              result=await reviewInventory(content,copy,await dispatchInput(),readPublic,uncovered);
              if (uncovered.length) result.previousUncovered=uncovered;
            }
          } else if (draft) {
            const {review,...input}=submission;
            let compiled;
            if (input.repairProbe) {
              const {repairProbe}=await import("./memory-change.mjs");
              compiled=repairProbe(content,submission,validate);
            } else if (input.compose) {
              const {composeDraft}=await import("./memory-change.mjs");
              compiled=await composeDraft(content,submission,validate,readPublic,uncovered);
            } else {
              const {refineMemory}=await import("./memory-review.mjs");
              const compile=(Object.hasOwn(input,"changes") || Object.hasOwn(input,"probes") ||
                (Object.hasOwn(input,"checks") && !input.refine))?(await import("./memory-change.mjs")).draftChanges:refineMemory;
              compiled=compile(content,input,validate,review);
              if (review!==undefined && (compiled.candidate || compiled.status==="NO_CHANGE")) {
                const {reviewInventory}=await import("./memory-review.mjs");
                compiled.review=await reviewInventory(content,compiled.candidate??content,review,readPublic);
              }
            }
            const {candidate,...report}=compiled;
            if (candidate) {
              if (content!==(await readMemoryGraph(rest[2])).text) throw Error("STALE_GRAPH");
              await writeFile(path.resolve(draft),candidate,{flag:"wx",mode:0o600});
            }
            result=report;
          } else result=auditMemory(content,await dispatchInput());
        }
      } catch { /* Do not echo malformed JSON or private source paths. */ }
      console.log(JSON.stringify(result));
      process.exitCode=result.status==="BLOCKED"?1:result.status==="NEEDS_DISCOVERY" ||
        (result.review && result.review.status!=="READY_FOR_REVIEW")?2:0;
      return;
    }
    const result = await memoryRecallCommand(rest, {validateGraph: validateMemoryGraph,
      manifest: await loadManifest(SCRIPT_ROOT)});
    console.log(JSON.stringify(result));
    process.exitCode = result.status === "BLOCKED" ? 1 : result.status === "NEEDS_DISCOVERY" ? 2 : 0;
    return;
  }
  if (command === "context-run") {
    if(rest[0]==="--native-wait"){
      if(!existsSync(path.join(SCRIPT_ROOT,LOCK_FILE)))throw Error("Wait requires an installed project");
      const owner=process.env.VYDYKHAI_SESSION_ID || process.env.CODEX_THREAD_ID;
      let reply;
      if(rest[1]==="--dispatch"){
        if(rest.length!==2)throw Error("Native dispatch wait accepts only host binding JSON on stdin");
        reply=await prepareNativeWait(SCRIPT_ROOT,undefined,owner,undefined,await dispatchInput());
      }else reply=await prepareNativeWait(SCRIPT_ROOT,rest[1],owner,rest.slice(2));
      console.log(JSON.stringify(reply));if(reply.status!=="PASS")process.exitCode=2;
      return;
    }
    if(rest[0]==='--wait-for' && (rest.length===2 || (rest.length===3 && rest[2]==='--dispatch'))){
      if(!existsSync(path.join(SCRIPT_ROOT,LOCK_FILE)))throw Error('Wait requires an installed project');
      const owner=process.env.VYDYKHAI_SESSION_ID || process.env.CODEX_THREAD_ID;
      const reply=await waitForReturn(SCRIPT_ROOT,rest[1],owner,parseDurableOutboxComment,rest.length===3?await dispatchInput():undefined,readProductionContinuation)
        .catch(e=>({status:'LIMITED',owner:owner||null,receipt:rest[1],reason:e.message,durableWait:'unverified'}));
      console.log(JSON.stringify(reply));if(reply.status==='LIMITED')process.exitCode=2;
      return;
    }
    const result = rest.length === 2 && rest[0] === "--input"
      ? await runContextFile(path.resolve(rest[1]), { createReturnSync, parseDurableOutboxComment,
        onWorkspaceEvent: workspace=>workspace===SCRIPT_ROOT && existsSync(path.join(SCRIPT_ROOT,LOCK_FILE))?
          portableGuard(SCRIPT_ROOT,{parse:parseDurableOutboxComment,session:process.env.VYDYKHAI_SESSION_ID || process.env.CODEX_THREAD_ID}):null })
      : { status: "BLOCKED", code: "REQUEST_ARGUMENTS_INVALID", stats: { commands: 0 } };
    if (result.status === "ACTION_COMPLETED" && result.coverageBasis.replayProtection === "LOCAL_EXCLUSIVE_CLAIM") {
      console.log(JSON.stringify({status:result.status, action:result.action,
        next:"Return to the owner for external verification. Do not replay.",
        projectGuard:result.projectGuard}));
    } else console.log(JSON.stringify(result, null, 2));
    process.exitCode = result.status === "LIMITED" ? 2 : result.status === "BLOCKED" ? 1 : 0;
    return;
  }

  const { positionals, flags } = parseArgs(rest);
  if (flags.cursor && (command!=="doctor" || flags.mode!=="review") ||
      command==="doctor" && flags.mode && (!flags.graph || flags.mode!=="review"))
    throw Error("Review requires doctor --graph <graph> --mode review [--cursor <next>]");
  if (flags.brief && (command !== "action-receipt" || !flags.input)) throw Error("--brief requires action-receipt --input");
  if(command==='guard-foreground'){
    if(positionals.length>1 || rest.some(s=>s.startsWith('--') && !['--state','--expect-work','--receipt'].includes(s)))throw Error('invalid guard-foreground option');
    const proof=await foregroundState(path.resolve(positionals[0]||'.'),{
      receipt:flags.receipt?await readJson(path.resolve(flags.receipt)):undefined,session:process.env.CODEX_THREAD_ID,url:flags.state,expectWork:flags.expectWork,readContinuation:readProductionContinuation,parse:parseDurableOutboxComment});
    console.log(JSON.stringify(proof,null,2));
    if(proof.status==='LIMITED')process.exitCode=2;
    return;
  }
  if ((flags.host || flags.candidate) && command !== "action-receipt") {
    throw new Error("--host and --candidate require action-receipt");
  }
  if(flags.guardDecision && !["install","update"].includes(command))throw Error("Guard permission only applies to setup");
  if (flags.approveTransition !== null && command !== "install" && command !== "update") {
    throw new Error("--approve-transition is only supported by install/update");
  }
  if (flags.worker && command !== "adoption-plan") throw new Error("--worker is only supported by adoption-plan");
  if (flags.acceptedBase !== null && command !== "doctor" && !(command === "adoption-plan" && flags.worker))
    throw new Error("--accepted-base requires doctor or adoption-plan --worker");
  if (((flags.mode && command !== "doctor") || flags.uncertainIncident || flags.noticeAt) && command !== "guard-check") throw new Error("checkpoint options are only supported by guard-check");

  if (command === "install") {
    if (!positionals[0]) throw new Error(`install requires a target repository\n\n${usage()}`);
    const target = path.resolve(positionals[0]);
    if (!existsSync(target)) throw new Error(`Target repository does not exist: ${target}`);
    const evidence = await workspaceEvidence(flags, true);
    const result = await installFrom(SCRIPT_ROOT, target, flags,evidence.receipt);
    console.log(`Installed Vydykhai ${result.manifest.version} into ${target}`);
    console.log(`Managed files: ${result.files.length}; project-specific files were preserved.`);
    printAdoption(result.lock.adoptionPlan);
    const guardLimited=await reportGuardSetup(target, result, flags);
    if(guardLimited)await retainLimitedHandoff(target,result);
    await checkInstalledWorkspace(target, flags, evidence, true,guardLimited);
    return;
  }

  if (command === "doctor") {
    const target = path.resolve(positionals[0] || process.cwd());
    const result = await checkInstalledWorkspace(target, flags, await workspaceEvidence(flags, false));
    if (flags.graph) {
      const {memoryHealth,reviewPage}=await import("./memory-review.mjs");
      const graph=(await readMemoryGraph(path.resolve(flags.graph))).text;
      const issues=validateMemoryGraph(graph,await loadManifest(SCRIPT_ROOT),{inspectionOnly:true});
      result.memoryHealth=issues.length ? {status:"RECONCILE_GRAPH",issues:issues.length} : memoryHealth(graph);
      if (flags.mode==="review" && !issues.length) result.memoryReview=reviewPage(graph,flags.cursor);
      if (result.memoryHealth.status!=="PROBES_MATCH" && !process.exitCode) process.exitCode=2;
    }
    printDoctor(result, flags.json);
    return;
  }

  if (command === "action-receipt") {
    if(flags.workerResume){console.log(JSON.stringify(retiredWorkerResume()));process.exitCode=2;return;}
    if (flags.codexSpawn && !flags.input) {
      const fromState = !flags.receipt && rest.includes("--worker-spawn") &&
        (rest.length===1 || (rest.length===3 && rest.includes("--activity") && !!flags.activity));
      if (!fromState && (rest.length !== (flags.activity ? 5 : 3) || !flags.receipt || !rest.includes("--receipt") || (flags.activity && !rest.includes("--activity")))) throw Error("Fresh launch: action-receipt --worker-spawn [--receipt FILE]; format: --worker-spawn --help");
      const supplied=flags.receipt?await readFile(path.resolve(flags.receipt)):null;
      const projection=supplied?JSON.parse(supplied):null;
      let selected;
      if(fromState || (projection && Object.hasOwn(projection,"brief"))){
        try{
          selected=await foregroundState(SCRIPT_ROOT,{session:process.env.CODEX_THREAD_ID,readContinuation:readProductionContinuation,launchInput:true});
          if(supplied && sha256(supplied)!==selected.receiptSha256)
            throw Error("This file is not the current State-pinned packet. Reconcile the assignment; a different file or a GitHub write is not authorized by this refusal.");
        }catch(error){
          console.log(JSON.stringify({status:"LIMITED",reason:error.message,executionProven:false,replayAuthorized:false}));
          process.exitCode=2;return;
        }
      }
      const packet=selected?.receipt??projection;
      const {routing,brief,...acceptedAssignment}=packet;
      if(Object.hasOwn(packet,"brief") && (typeof brief!=="string" ||
          !brief.trim() || Buffer.byteLength(brief)>32768)){
        console.log(JSON.stringify({status:"LIMITED",reason:"Complete first-turn brief requires a bounded nonempty text in the current State-pinned receipt",replayAuthorized:false}));process.exitCode=2;return;
      }
      if (!routing || typeof routing !== "object" || Array.isArray(routing) ||
          Object.keys(routing).some(k=>!["orchestrator","operation","evidenceNeed","purpose","source","expectedOutput","question","stopWhen"].includes(k))) {
        throw Error("Invalid accepted launch routing; see action-receipt --worker-spawn --help");
      }
      const {work,revision,actor,spawnProfile}=acceptedAssignment;
      const workerActivity=flags.activity ? JSON.parse(await readFile(path.resolve(flags.activity),"utf8")) : null;
      const result=await compileWorker({...routing,boundary:"work-routing",work,revision,actor,spawnProfile},{focusedLaunch:true,compileSpawn:true,acceptedAssignment,workerActivity,
        ...(selected?{expectedStateSha256:selected.sourceSha256}:{})});
      if(result.status==="PASS" && selected){
        result.spawnArgs.message=brief ?? JSON.stringify({work,revision,actor,...routing,receipt:acceptedAssignment.observation.receipt});
      }
      console.log(JSON.stringify(result,null,2));
      if(result.status!=="PASS") process.exitCode=2;
      return;
    }
    if (!flags.input) throw new Error("action-receipt requires --input");
    const input = parseContextJson(await readFile(path.resolve(flags.input)));
    if (flags.brief && input?.boundary !== "task-disposition") throw Error("--brief requires task-disposition");
    if (flags.codexSpawn && input?.boundary !== "work-routing") throw new Error("select one worker route for work-routing");
    if (input?.boundary === "active-work") {
      if (flags.host) throw new Error("active-work is native State publication, not host dispatch");
      console.log(JSON.stringify(await manualActiveWork(input, flags), null, 2));
      process.exitCode = 2;
      return;
    }
    if (input?.boundary === "return-application") {
      if (flags.host && (flags.state || flags.graph || flags.outbox || flags.candidate || flags.expectStateSha || flags.receipt)) {
        throw new Error("--host cannot be combined with manual State exports");
      }
      const result = flags.host
        ? await applyReturnApplication(input, (await import(pathToFileURL(path.resolve(flags.host)).href)).default)
        : await manualReturnApplication(input, flags);
      console.log(JSON.stringify(result, null, 2));
      if (!["CONTINUED", "WAITING", "ACCEPTED"].includes(result.status)) process.exitCode = 2;
      return;
    }
    if (flags.host || flags.candidate) throw new Error("--host and --candidate require boundary return-application");
    const acceptedAssignment = flags.codexSpawn && flags.receipt
      ? JSON.parse(await readFile(path.resolve(flags.receipt), "utf8")) : null;
    const workerActivity = flags.codexSpawn && flags.activity ? JSON.parse(await readFile(path.resolve(flags.activity),"utf8")) : null;
    let impactRoute;
    if (input?.boundary === "task-disposition" && flags.graph && input.action !== "halt") {
      const pin = input.assignment?.impact;
      const {memoryRecallCommand} = await import("./memory-route.mjs");
      impactRoute = await memoryRecallCommand(["--impact", "--graph", flags.graph, "--request", pin?.request,
        ...(Array.isArray(pin?.scope) ? ["--scope", pin.scope.join(",")] : [])],
        {validateGraph:validateMemoryGraph, manifest:await loadManifest(SCRIPT_ROOT)});
    }
    const result = input?.boundary === "storage-write" ? await checkWriteCapacity(input, flags.receipt && await readJson(path.resolve(flags.receipt)))
      : input?.boundary === "work-routing" ? await compileWorker(input,{compileSpawn:flags.codexSpawn,acceptedAssignment,workerActivity})
      : input?.boundary === "task-disposition" ? (flags.brief ? briefTask : guideTask)(input, flags.receipt && parseContextJson(await readFile(path.resolve(flags.receipt))), impactRoute) : evaluateResumeReceipt(input);
    console.log(JSON.stringify(result, null, 2));
    if (result.status !== "PASS") process.exitCode = 2;
    return;
  }

  if (command === "adoption-plan") {
    const target = path.resolve(positionals[0] || process.cwd());
    const lock = await loadLock(target);
    if (!lock) throw new Error("Install lock missing; establish installed kit identity first");
    // Older loaded updaters cannot call new code after copying it. Supply their
    // missing handoff without writing in the active accepted checkout.
    const manifest = await loadManifest(target);
    if (manifest.version !== lock.installedVersion) throw new Error("Installed manifest/lock mismatch; resolve kit integrity first");
    const plan = planAdoption({ manifest, managedFiles: lock.managedFiles, agentsBlockHash: lock.agentsBlockHash,
      sourceRevision: lock.sourceRevision, previousLock: lock.adoptionPlan ? lock : { ...lock, installedVersion: null },
      changelog: await readFile(path.join(target, "docs/COLLABORATION_FRAMEWORK_CHANGELOG.md"), "utf8").catch(e => {
        if (e.code === "ENOENT") return ""; throw e;
      }) });
    if (flags.worker) {
      plan.workerCheck = await checkWorkerAdoption(target, path.resolve(flags.worker), flags.acceptedBase);
      if (plan.workerCheck.target && JSON.stringify(plan.workerCheck.target) !== JSON.stringify(plan.target)) {
        plan.workerCheck.status = "BLOCKED";
        plan.workerCheck.reason = "TARGET_PLAN_CHANGED";
      }
      if (plan.workerCheck.status !== "KIT_MATCH") process.exitCode = plan.workerCheck.status === "LIMITED" ? 2 : 1;
    }
    if (flags.state && (flags.input || !flags.graph)) throw Error("Use --state with --graph instead of --input");
    const receipt = flags.receipt ? await readJson(path.resolve(flags.receipt)) : undefined;
    let input = flags.input ? await readJson(path.resolve(flags.input)) : undefined;
    let stateSha256, graph;
    if (flags.graph) {
      graph = (await readMemoryGraph(path.resolve(flags.graph))).text;
      if (flags.expectGraphSha && flags.expectGraphSha!==sha256(graph)) throw Error("Transition graph changed");
      if (validateMemoryGraph(graph, manifest, {inspectionOnly:true}).length) throw Error("Invalid transition graph");
      const {memoryHealth,reviewPage}=await import("./memory-review.mjs");
      const {total,flagged}=reviewPage(graph);
      plan.memoryReview={...memoryHealth(graph),total,flagged,action:"RECONCILE_UNREVIEWED_ROWS"};
    }
    if (flags.state) {
      const state = await readFile(path.resolve(flags.state),"utf8");
      const check = await controlCheck(path.resolve(flags.state),path.resolve(flags.graph),{
        stateContent:state,expectGraphSha:sha256(graph),expectStateSha:flags.expectStateSha,
        outboxPath:flags.outbox ? path.resolve(flags.outbox) : null});
      const record = check.capabilityAdoption.value;
      const snapshot = section(state,"## Control Snapshot",["## Current DOD"]);
      const versions = [...snapshot.matchAll(/^Framework:[ \t]*(\S+)/gm)];
      if (!check.publicationReady || !record?.readiness || versions.length!==1 || versions[0][1]!==manifest.version)
        throw Error("Reconcile current State, installed version and graph before transition review");
      input = {...record.readiness,trigger:"continue",scope:record.scope,owner:undefined};
      if (record.status==="PENDING") {
        const [work,status,,,,,checkpoint] = tableRows(section(state,"## Execution Leases",["## Pending Return Inbox"]),/^Work$/i)
          .find(([work])=>work===record.work || work.startsWith(record.work+" ")) || [];
        input.owner={id:work,status,scope:record.scope,checkpoint};
      }
      if (record.status==="ACCEPTED" && check.ok) stateSha256=check.stateSha256;
    }
    if (input) {
      plan.capabilityReadiness = assessCapabilityReadiness(input, {
        requireArchitecture: true, requireTeamSync: true, requireScenarioProof: compareVersions(manifest.version, "2.2.0") >= 0,
        requireSharedGraph: compareVersions(manifest.version, "2.2.1") >= 0 });
    }
    const integrity = input ? (await doctor(target,{offline:true})).ok : undefined;
    plan.updateAcceptance = assessUpdateAcceptance({version: manifest.version, sourceRevision: lock.sourceRevision,
      integrity,workspace:await realpath(target), ownerHandoff:lock.ownerHandoff, ...(plan.workerCheck ? {workerCheck: plan.workerCheck} : {})},receipt);
    const {auditMemory} = await import("./memory-route.mjs");
    const {assessTransition,preparationStatus}=await import("./adoption-step.mjs");
    plan.transition = assessTransition(plan,input,receipt,{graph,integrity,stateSha256,audit:auditMemory});
    if (plan.memoryReview) {
      const m=plan.memoryReview;
      if (m.status!=="PROBES_MATCH") m.action=m.status==="REVIEW_BRANCH"?"REVIEW_MEMORY_BRANCH":"BIND_EXPECTATIONS";
      else if (plan.transition.inventoryReviewed) m.action="REVIEW_RECORDED";
    }
    if (stateSha256) plan.transition.stateSha256=stateSha256;
    if (["READ_PROJECT_STATE","INVENTORY_ROUTES"].includes(plan.transition.action) ||
        plan.transition.reason==="REPAIR_ROUTES"){
      const status=await preparationStatus(await realpath(target),plan);
      const pending=status!=="SELECT_SOURCES";
      if (pending)plan.transition.action=status;
      plan.transition.preparation={command:"node scripts/vydykhai.mjs adoption-step",pending,
        next:status==="RECONCILE_OWNER"?"Preserve prior drafts and reconcile the changed kit with the owner before continuing.":
          pending?"Resume the same private checkpoint after rechecking owner and pauses. Never restart.":
          "After owner readback collect independent sources before reading graph contents. Continue in this turn."};
    }
    if ((flags.graph || input?.transition) && plan.transition.status!=="ACCEPTED" && !process.exitCode) process.exitCode=2;
    if (flags.receipt && plan.updateAcceptance.status !== "DOCUMENTED_COMPLETE" && !process.exitCode) process.exitCode = 2;
    if (flags.json) console.log(JSON.stringify(plan, null, 2));
    else {
      printAdoption(plan, true);
      console.log(`Transition: ${plan.transition.status} — ${plan.transition.action}`);
      console.log(`Update acceptance: ${plan.updateAcceptance.status}; evidence export only.`);
      if (plan.workerCheck) console.log(`Worker kit: ${plan.workerCheck.status} (${plan.workerCheck.reason}); instruction readback is separate.`);
      if (plan.capabilityReadiness) {
        const readiness = plan.capabilityReadiness;
        console.log(`Whole project mapped: ${readiness.preparation.codeMapped ? "YES" : "NO"}; modular architecture confirmed: ${readiness.preparation.modular ? "YES" : "NO"}`);
        console.log(`Capability readiness: ${readiness.action}; gaps: ${[...readiness.gaps, ...readiness.architecture.gaps].join(", ") || "none"}`);
        console.log(`Team sync: ${readiness.teamSync.status}; gaps: ${readiness.teamSync.gaps.map(g => `${g.participant || "scope"}: ${g.reason}`).join("; ") || "none"}; declared receipts only.`);
      }
    }
    return;
  }

  if (command === "control-check") {
    if (!flags.state || !flags.graph) throw new Error(`control-check requires --state and --graph\n\n${usage()}`);
    const statePath = path.resolve(flags.state);
    const graphPath = path.resolve(flags.graph);
    const result = await controlCheck(statePath, graphPath, {
      outboxPath: flags.outbox ? path.resolve(flags.outbox) : null,
      expectStateSha: flags.expectStateSha,
      expectGraphSha: flags.expectGraphSha,
    });
    printControlCheck(result, flags.json);
    if (!result.ok) process.exitCode = 1;
    return;
  }

  if (command === "guard-check") {
    if (!flags.state || !flags.graph) throw new Error(`guard-check requires --state and --graph\n\n${usage()}`);
    if (flags.mode && flags.mode !== "checkpoints") throw new Error("guard-check supports only --mode checkpoints; omit for existing activity checks");
    if (flags.mode === "checkpoints" && (!flags.outbox || flags.activity || flags.repairIncident || flags.repairAttempts)) {
      throw new Error("checkpoint mode requires --outbox and cannot run activity/evaluator repair");
    }
    if (flags.uncertainIncident && flags.mode !== "checkpoints") throw new Error("--uncertain-incident requires checkpoint mode");
    if (flags.noticeAt && (flags.mode !== "checkpoints" || !flags.wokenIncident || !Number.isFinite(Date.parse(flags.noticeAt)))) {
      throw new Error("--notice-at requires checkpoint mode, --woken-incident and a valid time");
    }
    if ((flags.repairIncident == null) !== (flags.repairAttempts == null)) {
      throw new Error("guard-check requires --repair-incident and --repair-attempts together");
    }
    if (flags.repairAttempts != null && !/^\d+$/.test(flags.repairAttempts)) {
      throw new Error("--repair-attempts must be a non-negative integer");
    }
    const statePath = path.resolve(flags.state);
    const graphPath = path.resolve(flags.graph);
    const result = await guardCheck(statePath, graphPath, {
      outboxPath: flags.outbox ? path.resolve(flags.outbox) : null,
      acceptedIncidentId: flags.acceptedIncident,
      wokenIncidentId: flags.wokenIncident,
      repairIncidentId: flags.repairIncident,
      repairAttempts: flags.repairAttempts == null ? 0 : Number(flags.repairAttempts),
      activityPath: flags.activity ? path.resolve(flags.activity) : null,
      mode: flags.mode,
      uncertainIncidentId: flags.uncertainIncident,
      noticeAt: flags.noticeAt,
      expectStateSha: flags.expectStateSha,
      expectGraphSha: flags.expectGraphSha,
    });
    printGuardCheck(result, flags.json);
    return;
  }

  if (command === "memory-brief-compile") {
    if (!flags.input) throw new Error(`memory-brief-compile requires --input\n\n${usage()}`);
    const input = await readJson(path.resolve(flags.input));
    console.log(JSON.stringify(compileExecutableBrief(input), null, 2));
    return;
  }

  if (command === "memory-brief-validate") {
    if (!flags.envelope || !flags.receipt) {
      throw new Error(`memory-brief-validate requires --envelope and --receipt\n\n${usage()}`);
    }
    const result = validateApplicationReceipt({
      envelope: await readJson(path.resolve(flags.envelope)),
      receipt: await readJson(path.resolve(flags.receipt)),
    });
    console.log(JSON.stringify(result, null, 2));
    if (result.status !== "APPLIED") process.exitCode = 1;
    return;
  }

  if (command === "update") {
    const target = path.resolve(positionals[0] || process.cwd());
    if (flags.approveTransition !== null && !flags.from) throw new Error("--approve-transition requires explicit --from for update");
    const evidence = await workspaceEvidence(flags, true);
    let source = flags.from ? path.resolve(flags.from) : null;
    let temporary = null;
    let automaticMajor = null;
    if (!source) {
      const installed = await installedIdentity(target);
      if (!installed) throw new Error("Automatic update requires an installed framework identity");
      if(installed.manifest.distributionStatus==='LOCAL_RELEASE_CANDIDATE'){
        if(await realpath(SCRIPT_ROOT)===await realpath(target))throw Error('Local RC update requires the extracted RC source (--from); no published branch is selected.');
        source=SCRIPT_ROOT;
      }
      const channel = updateChannel(installed.manifest.version);
      automaticMajor = channel.major;
      if(!source){temporary = await cloneUpstream(CANONICAL_UPSTREAM, channel.branch);source = temporary.checkout;}
    }
    try {
      const runtimeRoot = await realpath(SCRIPT_ROOT);
      const sourceRoot = await realpath(source);
      const targetRoot = await realpath(target);
      // Setup uses both loaded and lazy imports. Only the running standalone
      // source can supply both; never load setup code from a copied kit.
      const canSetup = sourceRoot === runtimeRoot && !existsSync(path.join(runtimeRoot, LOCK_FILE)) &&
        targetRoot !== runtimeRoot &&
        !runtimeRoot.startsWith(targetRoot + path.sep) && !targetRoot.startsWith(runtimeRoot + path.sep);
      const sourceCli = 'Run the verified standalone source CLI: node "<verified-source>/scripts/vydykhai.mjs" update "<target>" --from "<verified-source>".';
      if (!canSetup && flags.guardDecision) {
        throw new Error(`Cannot apply a Guard decision from a different runtime. ${sourceCli} Repeat the explicit Guard flag there.`);
      }
      const result = await installFrom(source, target, { ...flags, automaticMajor },evidence.receipt);
      console.log(`Updated Vydykhai to ${result.manifest.version} in ${target}`);
      printAdoption(result.lock.adoptionPlan);
      const guardLimited=canSetup ? await reportGuardSetup(targetRoot,result,flags) : Boolean(result.manifest.projectGuardPolicy);
      if (!canSetup && result.manifest.projectGuardPolicy) {
        console.log(`Project Guard: LIMITED (kit copied; setup not run). ${sourceCli}`);
      }
      if(guardLimited)await retainLimitedHandoff(targetRoot,result);
      await checkInstalledWorkspace(targetRoot, flags, evidence, true,guardLimited);
    } finally {
      if (temporary) await rm(temporary.parent, { recursive: true, force: true });
    }
    return;
  }

  throw new Error(`Unknown command: ${command}\n\n${usage()}`);
}

const entryPath = process.argv[1] ? await realpath(process.argv[1]).catch(() => null) : null;
if (entryPath === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error(`Vydykhai: ${error.message}`);
    process.exitCode = 1;
  });
}
