// Compare authenticated checkpoint projections; never infer intent from final prose.
import {canonicalJson,sha256} from "./memory-brief.mjs";
import { createHash } from "node:crypto";
import { usableNativeWait } from "./manager-event-wait.mjs";

const object = v => v !== null && typeof v === "object" && !Array.isArray(v);
const keys = (v, names) => object(v) && Object.keys(v).length === names.length && names.every(k => Object.hasOwn(v, k));
const text = v => typeof v === "string" && v.trim() === v && v.length > 0 && v.length <= 4096 &&
  !/[\r\n\0]/.test(v) && !/<[^>]*>/.test(v);

// A trusted adapter reads affected registrations independently of recall and
// executable examples. Bind that observation to both dispatch and acceptance.
const stamp = value => sha256(canonicalJson(value));
const sameTask = (task, proof) => object(proof) &&
  ["work","revision","candidate","authority"].every(k => proof[k] === task[k]);
export function validSurface(task, proof) {
  const s = proof?.surface;
  if (!sameTask(task,proof) || !sameTask(task,s) || s.complete !== true || !text(s.source) ||
      !Array.isArray(s.groups) || s.groups.length > 128 ||
      !Array.isArray(s.files) || !s.files.length || !s.files.every(text) ||
      new Set(s.files).size !== s.files.length) return false;
  const seen = new Set();
  for (const g of s.groups) {
    if (!object(g) || !text(g.producer) || !text(g.input) || !text(g.digest) ||
        !/^[a-f0-9]{64}$/.test(g.digest) || !Array.isArray(g.consumers) || !g.consumers.length ||
        !g.consumers.every(text) || new Set(g.consumers).size !== g.consumers.length ||
        (g.decision !== undefined && !text(g.decision)) ||
        (g.shared !== undefined && typeof g.shared !== "boolean")) return false;
    const key = JSON.stringify([g.producer,g.input]);
    if (seen.has(key)) return false;
    seen.add(key);
  }
  return true;
}

function validExamples(c,consumers) {
  return c?.edges === undefined || (Array.isArray(c.edges) && c.edges.length <= 16 &&
    c.edges.every(e=>object(e) && text(e.given) && keys(e.expected,consumers) && Object.values(e.expected).every(text)) &&
    new Set([c.given,c.control,...c.edges.map(e=>e.given)]).size === c.edges.length+2);
}

export function changeBinding(task, proof) {
  if (!validSurface(task,proof)) return;
  const {surface,contract} = proof;
  if (surface.retained !== undefined &&
      (!surface.groups.length || !retainedChecks(surface.retained,contract))) return;
  if (!surface.groups.length) {
    if (contract !== undefined || proof.request !== undefined || !text(surface.check) || !text(surface.expected)) return;
    return stamp(surface);
  }
  if (!text(proof.request) || !Array.isArray(contract) || contract.length !== surface.groups.length) return;
  for (const [i,g] of surface.groups.entries()) {
    const c = contract[i];
    if (!validExamples(c,g.consumers)) return;
    if (c?.producer !== g.producer || c.input !== g.input || !keys(c.expected,g.consumers) ||
        (g.shared && !text(c.condition)) || (c.condition !== undefined && !text(c.condition))) return;
  }
  return stamp([surface,contract]);
}

const identity = ["work", "revision", "checkpoint", "humanEvent", "contextEpoch"];
const validProfile = p => keys(p, ["source","model","effort"]) && text(p.source) && text(p.model) &&
  /^[a-zA-Z0-9][a-zA-Z0-9._:/-]{0,127}$/.test(p.model) && ["low","medium","high","xhigh","max","ultra"].includes(p.effort);

// Host argument projection only: neither the profile source nor a valid call grants authority.
function visibleEnvironment(env) {
  if (keys(env, ["type"])) return env.type === "local" || env.type === "worktree";
  if (!keys(env, ["type","startingState"]) || env.type !== "worktree") return false;
  const start = env.startingState;
  if (keys(start, ["type"])) return start.type === "working-tree";
  return (keys(start, ["type","branchName"]) || (keys(start, ["type","branchName","onMissing"]) &&
    start.onMissing === "create-branch")) && start.type === "branch" && text(start.branchName);
}
const sameProfile = (a,b) => a.model === b.model && a.effort === b.effort;
const respectsChoice = (base,manual) => manual===null ||
  (validProfile(manual) && sameProfile(manual,base) && manual.source===base.source);
function freshIdle(a,n,now) {
  const age = now - Date.parse(n?.observedAt);
  return text(a.previousTurnId) && Number.isFinite(age) && age >= 0 && age <= 300000 &&
    n?.actor === a.actor && n.status === "IDLE" && n.turnId === a.previousTurnId &&
    n.work === a.work && n.revision === a.revision && [n.model,n.effort,n.evidence].every(text);
}

// The host supplies the current lease and an independent settings readback.
// A recovery is a one-turn exception. Never promote it to the durable choice.
export function visibleChatProfile({threadId,assignment:a,activity:n}, now=Date.now()) {
  const scope = ["work","revision","actor","role"];
  if (!object(a) || !scope.every(k=>text(a[k])) || threadId !== a.actor ||
      !validProfile(a.spawnProfile) || !freshIdle(a,n,now) || n.role !== a.role)
    throw Error("Current assignment and fresh idle profile for this thread required");
  const base = a.spawnProfile, manual = n.manualProfile, r = a.recovery;
  if (!respectsChoice(base,manual))
    throw Error("Reconcile the current human choice in the lease before continuing");
  const atBase = sameProfile(n,base);
  if (r === null) {
    if (!atBase) throw Error("Unexplained profile change requires reconciliation");
    return {status:"MATCH",profile:base};
  }
  if (!object(r) || !scope.every(k=>r[k] === a[k]) || !text(r.blocker) ||
      !validProfile(r.base) || !sameProfile(r.base,base) || r.base.source !== base.source ||
      !validProfile(r.profile) || sameProfile(r.profile,base) || r.turnId !== n.turnId)
    throw Error("Recovery must match this assignment, original profile and turn");
  if (r.state === "once") {
    if (manual !== null || !atBase || !text(r.until) || !(Date.parse(r.until) > now) ||
        !/^[a-f0-9]{64}$/.test(r.messageSha256))
      throw Error("Recovery requires an unexpired, authorized brief without a manual override");
    return {status:"RECOVERY",profile:r.profile};
  }
  if (!["resolved","failed","paused","cancelled","completed"].includes(r.state) ||
      !text(r.evidence) || (!atBase && !sameProfile(n,r.profile)))
    throw Error("Reconcile recovery outcome and current profile before proceeding");
  return {status:atBase ? "MATCH" : "RESTORE_PENDING",profile:base};
}

function visibleFollowupArgs(input,now) {
  const {threadId,assignment:a,activity:n,prompt} = input;
  if (!keys(input,["threadId","assignment","activity","prompt"]) ||
      typeof prompt !== "string" || !prompt.trim() || n?.explicitSelectors !== true)
    throw Error("Explicit model and thinking support and a bounded message required");
  const {profile,status} = visibleChatProfile(input,now);
  if (a.recovery && !["once","resolved"].includes(a.recovery.state))
    throw Error("Closed or suspended recovery cannot dispatch work");
  if (status === "RECOVERY" && createHash("sha256").update(prompt).digest("hex") !== a.recovery.messageSha256)
    throw Error("Recovery is bound to a different message");
  return {threadId,prompt,model:profile.model,thinking:profile.effort};
}

// The trusted sender owns the current lease and an atomic send-if-current
// operation. A lost reply leaves the prior turn claimed, never auto-retried.
export async function dispatchVisibleFollowup({threadId,previousTurnId,prompt},host) {
  const held = {status:"HELD",replayAuthorized:false};
  if (![threadId,previousTurnId].every(text) || typeof prompt!=="string" || !prompt.trim() ||
      !["readCurrent","claim","sendIfCurrent","readTurn"].every(k=>typeof host?.[k]==="function")) return held;
  const messageSha256 = createHash("sha256").update(prompt).digest("hex");
  let sent = false;
  try {
    const current = async () => {
      const {assignment,activity,version,authorizedMessageSha256} = await host.readCurrent(threadId);
      if (!text(version) || authorizedMessageSha256!==messageSha256 || assignment?.previousTurnId!==previousTurnId)
        throw Error("Reconcile current delivery");
      const args = visibleFollowupArgs({threadId,prompt,assignment,activity},Date.now());
      return {args,version,assignment:structuredClone(assignment)};
    };
    const plan = await current();
    const key = stamp([threadId,previousTurnId]);
    if (await host.claim(key,stamp(plan))!==true) return held;
    const fresh = await current();
    if (stamp(plan)!==stamp(fresh)) return held;
    const {args,version,assignment:a} = fresh;
    const guard = {version,previousTurnId,messageSha256,
      ...(a.recovery?.state==="once"?{until:a.recovery.until}:{})};
    sent = true;
    const result = await host.sendIfCurrent({...args},guard);
    if (!text(result?.turnId) || result.turnId===previousTurnId || result.threadId!==threadId)
      throw Error("Reconcile uncertain delivery");
    const n = await host.readTurn(threadId,result.turnId);
    if (n?.turnId!==result.turnId || n.previousTurnId!==previousTurnId || !text(n.evidence) ||
        !["work","revision","actor","role"].every(k=>n[k]===a[k]) || !text(n.model) || !text(n.effort))
      throw Error("Reconcile actual turn");
    const match = n.model===args.model && n.effort===args.thinking;
    return {status:match?"MATCH":"MISMATCH",turnId:n.turnId,evidence:n.evidence,replayAuthorized:false};
  } catch {
    return sent ? {status:"OUTCOME_UNKNOWN",replayAuthorized:false} : held;
  }
}

export function visibleChatArgs(input,now=Date.now()) {
  if (Object.hasOwn(input,"threadId") || Object.hasOwn(input,"activity") || Object.hasOwn(input,"assignment"))
    return visibleFollowupArgs(input,now);
  return visibleCreateArgs(input);
}

function visibleCreateArgs({work, role, spawnProfile, target, title, prompt}) {
  if (!validProfile(spawnProfile)) throw Error("Explicit selected profile required");
  const suffix = typeof title === "string" && typeof work === "string" ? title.slice(work.length) : "";
  const modes = new Set(["DISCOVERY", "LAB", "MAINT", "REVIEW"]);
  const track = /^\s+\[([^\[\]]+)\]\s+(.+)$/u.exec(suffix);
  const remainder = track?.[2].trim() || "";
  const mode = /^\[([^\[\]]+)\](?:\s+|$)/u.exec(remainder);
  const outcome = remainder.slice(mode?.[0].length || 0);
  if (!text(work) || !text(role) || !text(title) || !title.startsWith(work + " ") ||
      (!track?.[1].trim() || modes.has(track[1].trim()) ||
        (mode && !modes.has(mode[1])) || outcome.startsWith("[") || !/[\p{L}\p{N}]/u.test(outcome)) ||
      mode?.[1] !== (modes.has(role) ? role : undefined))
    throw Error("Visible title must identify the assigned work and mode");
  if (/^(?:#?\d+|\[#\d+\])$/.test(work) && target?.type !== "project")
    throw Error("Resolve the owning project before opening a GitHub task chat");
  // A projectless chat is already local. Never discard worktree, profile or other intent.
  if (target?.type === "projectless" && keys(target.environment, ["type"]) && target.environment.type === "local") {
    const {environment, ...destination} = target;
    target = destination;
  }
  // Both host schemas fail on a missing branch by default; only some accept an explicit "error".
  const env = target?.environment, start = env?.startingState;
  if (target?.type === "project" && env?.type === "worktree" && start?.type === "branch" && start.onMissing === "error") {
    const {onMissing, ...branch} = start;
    target = {...target, environment:{...env, startingState:branch}};
  }
  if (!object(target) || !["project","projectless"].includes(target.type) ||
      (Object.hasOwn(target,"directoryName") && !text(target.directoryName)) ||
      Object.keys(target).some(k => !(target.type === "project" ? ["type","projectId","environment"] : ["type","directoryName"]).includes(k)) ||
      (target.type === "project" && (!text(target.projectId) || !visibleEnvironment(target.environment))))
    throw Error("Use a supported chat destination, not nested model settings");
  if (typeof prompt !== "string" || !prompt.trim()) throw Error("Complete first-turn brief required");
  return {target, title, prompt, model:spawnProfile.model, thinking:spawnProfile.effort};
}

// Route a coherent increment, not each tool call. This validates declarations;
// the host must supply actual identities and evidence, not infer them from prose.
export function evaluateWorkRouting(v, binding = {}) {
  const result = (status, reason, route = null) => ({status, reason, route,
    assurance:"DECLARED_EVIDENCE_ONLY", executionProven:false, replayAuthorized:false});
  if (!object(v) || v.boundary !== "work-routing" ||
      !["work","revision","orchestrator","purpose","source","expectedOutput"].every(k => text(v[k])) ||
      !["decide","coordinate","publish-state","lookup","investigate","implement","verify"].includes(v.operation) ||
      !["ready","named-fact","investigation"].includes(v.evidenceNeed)) {
    return result("UNVERIFIED", "current work, evidence need and acting context required");
  }
  const focused = v.evidenceNeed === "investigation" ||
    ["investigate","implement","verify"].includes(v.operation);
  if (binding.focusedLaunch && !focused) {
    return result("MISMATCH", "compact launch requires a focused outcome, not a ready control decision");
  }
  if ((v.operation === "lookup" || v.evidenceNeed === "named-fact") &&
      (v.operation !== "lookup" || v.evidenceNeed !== "named-fact" ||
       !text(v.question) || !text(v.stopWhen))) {
    return result("UNVERIFIED", "bounded lookup needs a named question and expansion stop condition");
  }
  const preparation = Object.hasOwn(v, "preparation");
  // Select the execution lane before the actor. Only the launch compiler may
  // bind an omitted worker from an accepted assignment; never infer a running actor.
  if (!Object.hasOwn(v, "actor") && !preparation && !Object.hasOwn(binding, "actor")) {
    if (focused && (binding.compileSpawn || binding.compileResume) && text(binding.acceptedAssignment?.actor)) {
      v = {...v, actor:binding.acceptedAssignment.actor};
    } else {
      return result("OWNER_REQUIRED", focused ? "bind the delivery worker before inspecting project evidence"
        : "bind the control owner before acting", focused ? "FOCUSED_CONTEXT" : "CONTROL_CONTEXT");
    }
  }
  if (!text(v.actor)) return result("UNVERIFIED", "current acting context required");
  for (const field of ["work","revision","actor","orchestrator"]) {
    if (Object.hasOwn(binding, field) && (!text(binding[field]) || binding[field] !== v[field])) {
      return result("MISMATCH", `routing belongs to another ${field}`);
    }
  }
  if (preparation) {
    const p = v.preparation, parent = p?.parent;
    if (!object(p) || !object(parent) ||
        !["authority","evidence"].every(k => text(parent[k])) ||
        !Array.isArray(parent.sources) || !parent.sources.length || parent.sources.length > 32 ||
        !parent.sources.every(text) || new Set(parent.sources).size !== parent.sources.length ||
        !["affectedOperation","retained"].every(k => text(p[k]))) {
      return result("UNVERIFIED", "preparation requires current parent custody, allowed sources and retained work");
    }
    if (v.operation !== "lookup" || v.actor === v.orchestrator ||
        parent.work !== v.work || parent.revision !== v.revision || parent.owner !== v.actor ||
        (Object.hasOwn(binding, "authority") && parent.authority !== binding.authority) ||
        (Object.hasOwn(binding, "preparationSources") &&
          (!Array.isArray(binding.preparationSources) ||
           binding.preparationSources.length !== parent.sources.length ||
           !parent.sources.every(source => binding.preparationSources.includes(source)))) ||
        !parent.sources.includes(v.source) ||
        binding.compileSpawn || binding.compileResume) {
      return result("MISMATCH", "preparation cannot change parent custody, authority, source scope or execution route", "OWNER_DECISION");
    }
    if (["boundary","contract","conflict","safety","authority"].includes(p.gap)) {
      return result("HELD", "material gap requires owner decision", "OWNER_DECISION");
    }
    if (p.gap !== "fact" || p.readOnly !== true) {
      return result("UNVERIFIED", "only a read-only factual gap can stay in the worker cycle");
    }
    if (Object.hasOwn(p, "delta")) {
      const d = p.delta;
      if (!keys(d, ["fact","source","locator"]) || !Object.values(d).every(text)) {
        return result("UNVERIFIED", "compact fact and addressable original required");
      }
      if (d.source !== v.source) return result("MISMATCH", "delta is not from the scoped source", "OWNER_DECISION");
    } else if (binding.requirePreparationDelta) {
      return result("UNVERIFIED", "complete the scoped lookup before continuing the dependent operation");
    }
  }
  if (focused && v.actor === v.orchestrator) {
    return result("MISMATCH", "missing project evidence belongs to a focused execution context", "FOCUSED_CONTEXT");
  }
  const decision = result("PASS", "declared route consistent; not dispatch, execution or native interception proof",
    preparation ? "WORKER_PREPARATION" : focused || v.actor !== v.orchestrator ? "FOCUSED_CONTEXT" : "CONTROL_CONTEXT");
  const resume = binding.compileResume === true;
  if (!Object.hasOwn(v, "spawnProfile") && !binding.requireSpawnProfile && !binding.compileSpawn && !resume) return decision;
  const p = v.spawnProfile;
  if (v.actor === v.orchestrator || !validProfile(p)) {
    return result("UNVERIFIED", "worker route needs a sourced, explicit model and effort");
  }
  if (Object.hasOwn(binding,"nativeProfile")) {
    const n = binding.nativeProfile;
    if (!text(binding.turnId) || !object(n) || !text(n.evidence) ||
        n.turnId !== binding.turnId || n.actor !== v.actor || n.work !== v.work || n.revision !== v.revision ||
        !text(n.model) || !text(n.effort)) return result("UNVERIFIED", "current native profile readback missing");
    if (n.model !== p.model || n.effort !== p.effort) return result("MISMATCH", "observed native model/effort differs from selected profile");
  }
  if (!binding.compileSpawn && !resume) return decision;
  const a = binding.acceptedAssignment;
  const observed = object(a) && Object.hasOwn(a,"observation");
  const hasBrief=resume && object(a) && Object.hasOwn(a,"messageSha256");
  if (!keys(a,["work","revision","actor","spawnProfile",...(resume?["previousTurnId"]:[]),...(hasBrief?["messageSha256"]:[]),...(observed?["observation"]:[])]) ||
      (hasBrief && !/^[0-9a-f]{64}$/.test(a.messageSha256)) || !["work","revision","actor"].every(k => a[k] === v[k]) ||
      !["source","model","effort"].every(k => a.spawnProfile?.[k] === p[k])) {
    return result("UNVERIFIED", "selected profile does not match the accepted assignment readback");
  }
  const o = a.observation;
  const waitOwner = /^codex:\/\/threads\/([a-f0-9-]{36})$/i.exec(v.orchestrator)?.[1] ?? v.orchestrator;
  const waitId = value => typeof value === "string" && /^[a-zA-Z0-9_.:-]{1,180}$/.test(value);
  if (resume) {
    if (Object.hasOwn(v,"followupMessage") && (!hasBrief || typeof v.followupMessage !== "string" ||
        !v.followupMessage.trim() || createHash("sha256").update(v.followupMessage).digest("hex") !== a.messageSha256)) {
      return result("MISMATCH","follow-up text differs from the accepted brief; recover the original without dispatch");
    }
    // A follow-up with no selector retains the existing profile. Never send it to discover the mismatch.
    const n = binding.workerActivity;
    if (!freshIdle(a,n,binding.now ?? Date.now())) {
      return result("UNVERIFIED", "fresh idle worker profile bound to the accepted assignment and last turn required");
    }
    if (Object.hasOwn(n,"manualProfile") && !respectsChoice(p,n.manualProfile))
      return result("MISMATCH", "reconcile the current manual choice before resuming");
    if (n.model !== p.model || n.effort !== p.effort) {
      return result("MISMATCH", "follow-up would inherit a different profile; preserve ownership, choose an authorized compatible route");
    }
  }
  const limited = reason => ({...result("LIMITED",reason,decision.route), ownerNext:"BIND_RETURN_ROUTE"});
  if (!observed) return limited("Bind a qualified Return route to the same assignment under existing authority before dispatch");
  if (!waitId(o?.receipt) || !waitId(waitOwner)) return result("UNVERIFIED","invalid Return identity");
  const args = resume ? {resumeArgs:{target:v.actor,...(Object.hasOwn(v,"followupMessage")?{message:v.followupMessage}:{})}} :
    {spawnArgs:{model:p.model, reasoning_effort:p.effort, fork_context:false}};
  if (keys(o,["receipt","delivery"]) && o.delivery==="host-event") {
    const e=binding.workerActivity?.eventDelivery;
    if (!e || e.owner!==waitOwner || e.work!==a.work || e.revision!==a.revision ||
        e.actor!==a.actor || e.receipt!==o.receipt || e.previousTurnId!==a.previousTurnId ||
        !text(e.resultEvidence) || !text(e.earlyStopEvidence) || !text(e.ownerWakeEvidence)) return limited("Host-event requires evidence that a worker result or stop reaches the owner after its turn ends; otherwise bind a local outbox or bounded wait and keep the owner turn open");
    return {...decision,...args,afterDispatch:{status:"ON_HOST_EVENT",owner:waitOwner,actor:a.actor,
      work:a.work,revision:a.revision,receipt:o.receipt}};
  }
  const local=o.delivery==="local-outbox";
  if (!keys(o,["receipt","deadline","outerBudgetMs",...(local?["delivery"]:[])]) || !text(o.deadline) ||
      !Number.isFinite(Date.parse(o.deadline)) || !Number.isSafeInteger(o.outerBudgetMs) || o.outerBudgetMs<=0)
    return result("UNVERIFIED","invalid accepted observation metadata");
  if (!usableNativeWait(Date.parse(o.deadline)-(binding.now ?? Date.now()),o.outerBudgetMs)) return limited("Return deadline or outer budget cannot cover an admitted wait; recover a usable route within existing authority before dispatch");
  const dispatch = {work:a.work,revision:a.revision,actor:a.actor,owner:waitOwner,
    ...(resume?{previousTurnId:a.previousTurnId}:{}),
    spawnProfile:{...p},observation:{...o}};
  if(local)return {...decision,...args,afterDispatch:{status:"AWAIT_LOCAL_RETURN",dispatch,
    args:["context-run","--wait-for",o.receipt]}};
  const dispatchKey = createHash("sha256").update(JSON.stringify(dispatch)).digest("hex");
  return {...decision,...args,afterDispatch:{status:"BIND_NATIVE_WAIT",dispatch,dispatchKey,
    args:["context-run","--native-wait","--dispatch"],
    bindingSource:"Host must authenticate the current accepted dispatch and bind the actual successful spawn handle",
    onSettled:["context-run","--wait-for",o.receipt]}};
}

function evaluateEnrolledRouting(v, revision = v.revision) {
  const binding = {work:v.work, revision, actor:v.owner,
    authority:v.authority ?? v.humanEvent, preparationSources:v.assignment?.preparationSources};
  if (Object.hasOwn(v.assignment ?? {}, "preparationEvidence")) {
    const evidence = evaluateWorkRouting(v.assignment.preparationEvidence, {...binding, requirePreparationDelta:true});
    if (evidence.status !== "PASS") return evidence;
    if (evidence.route !== "WORKER_PREPARATION") {
      return {status:"UNVERIFIED", reason:"scoped factual preparation evidence required"};
    }
  }
  if (v.routingRequired === undefined && !Object.hasOwn(v, "routing")) return null;
  if (v.routingRequired !== undefined && typeof v.routingRequired !== "boolean") {
    return {status:"UNVERIFIED", reason:"invalid routing enrollment"};
  }
  if (v.routingRequired === false && !Object.hasOwn(v, "routing")) return null;
  if (object(v.routing) && Object.hasOwn(v.routing, "preparation")) {
    return {status:"UNVERIFIED", reason:"retain preparation as assignment evidence, not the active route"};
  }
  return evaluateWorkRouting(v.routing, binding);
}

// Projection of the existing assignment, not a second authority journal. Sequence
// belongs to the original source, never to message delivery or compaction order.
export function evaluateCurrentAssignment(v) {
  const result = (status, reason, pause = "UNKNOWN") => ({status, reason, pause,
    assurance:"DECLARED_EVIDENCE_ONLY", replayAuthorized:false});
  const a = v?.assignment;
  if (!object(a) || !["work","owner","revision","contextEpoch","evidence"].every(k => text(a[k])) ||
      a.work !== v.work || a.owner !== v.owner || a.revision !== v.revision ||
      !Array.isArray(a.directions) || !a.directions.length || a.directions.length > 64) {
    return result("UNVERIFIED", "current assignment and original direction chain required");
  }
  let previous = a.predecessor ?? null;
  const ids = new Set();
  if (previous !== null) {
    if (!object(previous) || !["id","source","orderSource"].every(k => text(previous[k])) ||
        previous.work !== v.work || !Number.isSafeInteger(previous.sequence) || previous.sequence < 0) {
      return result("UNVERIFIED", "original predecessor anchor required for a bounded suffix");
    }
    ids.add(previous.id);
  }
  for (const e of a.directions) {
    if (!object(e) || !["id","source","orderSource"].every(k => text(e[k])) || e.work !== v.work ||
        !["AUTHORIZE","PAUSE","RESUME"].includes(e.kind) || (e.kind === "AUTHORIZE" && previous !== null) ||
        !Number.isSafeInteger(e.sequence) || e.sequence < 0 ||
        ids.has(e.id) || (previous ? e.sequence <= previous.sequence || e.orderSource !== previous.orderSource ||
          e.supersedes !== previous.id : e.supersedes !== null)) {
      return result("UNVERIFIED", "ambiguous source chronology or scope; delivery is not authority");
    }
    ids.add(e.id); previous = e;
  }
  const pause = previous.kind === "PAUSE" ? "ACTIVE" : "CLEARED";
  const seen = a.readback;
  if (a.humanEvent !== previous.id || v.authority !== previous.id ||
      !object(seen) || !text(seen.evidence) || seen.humanEvent !== previous.id ||
      seen.revision !== a.revision || seen.contextEpoch !== a.contextEpoch) {
    return result("UNVERIFIED", "restore current assignment before transition", pause);
  }
  if (v.pause !== pause) return result("UNVERIFIED", "reported pause contradicts original direction", pause);
  if (!Array.isArray(a.obligations) || a.obligations.length > 128 ||
      a.obligations.some(o => !object(o) || !["id","owner","evidence"].every(k => text(o[k])) ||
        !["READY","WAITING","DONE"].includes(o.state) || (o.state === "WAITING" && !text(o.resumeWhen))) ||
      new Set(a.obligations.map(o => o.id)).size !== a.obligations.length) {
    return result("UNVERIFIED", "owned remaining obligations required", pause);
  }
  if (v.action === "accept" && a.obligations.some(o => o.state !== "DONE")) {
    return {...result("UNVERIFIED", "accepted closure cannot leave assignment obligations open", pause),
      remaining:a.obligations.filter(o => o.state !== "DONE").map(({id,owner,state,resumeWhen})=>
        ({id,owner,state,...(state === "WAITING" ? {resumeWhen} : {})}))};
  }
  if (v.action === "handoff" && a.obligations.some(o => o.owner === v.owner && o.state === "READY")) {
    return result("UNVERIFIED", "apply available outcomes and ready owner work before handoff", pause);
  }
  return result("PASS", "current scoped assignment read back; source authenticity remains host-owned", pause);
}

// The owner fixes public transfers in the approved assignment before recall.
// A graph can reveal a missing promise. It cannot remove a promised outcome.
const transferKey = row => JSON.stringify([row.producer,row.input,row.consumer]);
const transfer = row => object(row) && ["producer","input","consumer"].every(k => text(row[k]));
const triple = ({producer,input,consumer}) => ({producer,input,consumer});
// Adapt public integration fixtures independently of the graph and brief.
// Compare the keys of BOTH observations, including explicit refusal/absence.
export function publicTransfers(v, proof) {
  const cases = proof?.contract;
  if (!object(proof) || !["work","revision","candidate","authority"].every(k => proof[k] === v[k]) ||
      proof.request !== v.assignment.impact?.request) return;
  return contractOutcomes(cases);
}

export function contractOutcomes(cases, includeCondition=false) {
  if (!Array.isArray(cases) || !cases.length || cases.length > 128) return;
  const rows = [];
  for (const c of cases) {
    if (!object(c) || !object(c.expected) || !object(c.absent) ||
        !Object.keys(c.expected).length || Object.keys(c.expected).length !== Object.keys(c.absent).length) return;
    const {producer,input,signal,given,control,source} = c;
    if (!validExamples(c,Object.keys(c.expected)) || (c.condition!==undefined && !text(c.condition))) return;
    // Unnamed probes stay host-only. A named public example needs an active graph reference.
    const named = c.edges?.filter(e=>e.caseRef!==undefined) ?? [];
    if (named.some(e=>!text(e.caseRef) || !/^[^#]+#[a-zA-Z0-9_-]+$/.test(e.caseRef)) ||
        new Set(named.map(e=>e.caseRef)).size!==named.length) return;
    if (Object.hasOwn(c,"rule") !== Object.hasOwn(c,"probe")) return;
    if (Object.hasOwn(c,"rule") && (!text(c.rule) || !object(c.probe) ||
        Object.keys(c.probe).length !== Object.keys(c.expected).length)) return;
    for (const [consumer,expected] of Object.entries(c.expected)) {
      if (!Object.hasOwn(c.absent,consumer) || rows.length >= 128) return;
      if (c.rule && (!Object.hasOwn(c.probe,consumer) || !text(c.probe[consumer]) ||
          [expected,c.absent[consumer]].includes(c.probe[consumer]))) return;
      rows.push({producer,input,consumer,signal,given,control,source,expected,absent:c.absent[consumer],
        ...(includeCondition && c.condition ? {condition:c.condition} : {}),
        ...(named.length ? {edges:named.map(({caseRef:source,given,expected})=>({source,given,expected:expected[consumer]}))} : {}),
        ...(c.rule ? {rule:c.rule,probe:c.probe[consumer]} : {})});
    }
  }
  return rows;
}

// Both snapshots are owner-approved public contracts. Keep only distinct
// earlier observations on current routes. An absent receiver or changed
// promise requires a decision before dispatch, never a guess by the worker.
export function retainedChecks(previous,current) {
  const prior = contractOutcomes(previous,true), now = contractOutcomes(current,true);
  if (!prior || !now) return;
  const routes = new Set(now.map(transferKey)), seen = new Map(), keep = [];
  for (const rows of [now,prior]) for (const row of rows) {
    if (!routes.has(transferKey(row)) || !transfer(row) ||
        ![row.source,row.signal,row.given,row.expected,row.control,row.absent].every(text) ||
        row.given===row.control || row.expected===row.absent) return;
    const {producer,input,consumer,signal,source,condition}=row;
    const examples = [{given:row.given,expected:row.expected},
      {given:row.control,expected:row.absent},...(row.edges??[])];
    if (row.rule) examples.push({given:row.given,substitute:row.rule,expected:row.probe});
    for (const e of examples) {
      const query={producer,input,consumer,signal,given:e.given,...(e.substitute ? {substitute:e.substitute} : {})};
      const key=JSON.stringify(query);
      if (seen.has(key)) {
        if (seen.get(key)!==e.expected) return;
        continue;
      }
      seen.set(key,e.expected);
      if (rows===prior) keep.push({query,expected:e.expected,source:e.source??source,...(condition ? {condition} : {})});
    }
  }
  return keep;
}

export function caseRules(route) {
  return route.items.filter(n=>n.status==="ACTIVE" && ["DECISION","REQUIREMENT","INVARIANT"].includes(n.type) &&
    /^case:/i.test(n.verify));
}

export function checkTransfers(expected, route, required, gap) {
  if (!Array.isArray(expected) || !expected.length ||
      !expected.every(o => transfer(o) && ["source","signal","given","expected","control","absent"].every(k=>text(o[k])) &&
        o.given !== o.control && o.expected !== o.absent) ||
      new Set(expected.map(transferKey)).size !== expected.length)
    return gap("restore each sourced signal and a distinguishing public example and control from the approved assignment");
  const edges = new Set(route.routes.map(r => JSON.stringify([r.from,r.relation,r.to])));
  // A named input may be read in reverse at the affected receiver. Both links are
  // still mandatory. Neither the input nor its producer becomes a write target.
  const lost = expected.filter(o => !required.has(o.consumer) || (!required.has(o.input) && !o.edges?.length) ||
    !edges.has(JSON.stringify([o.producer,"produces",o.input])) ||
    !edges.has(JSON.stringify([o.consumer,"consumes",o.input])));
  if (lost.length) return gap("promised handoff missing from change impact", lost.map(triple));
  const rules = caseRules(route);
  const matches = (n,o,e)=>n.source===e.source && n.verify.split(/\s/)[0]==="case:"+e.source.split("#")[1] &&
    n.about.some(id=>[o.producer,o.input,o.consumer].includes(id));
  if (rules.some(n=>!expected.some(o=>o.edges?.some(e=>matches(n,o,e))) ||
      expected.some(o=>n.about.includes(o.input) && !o.edges?.some(e=>matches(n,o,e)))) ||
      expected.some(o=>o.edges?.some(e=>!rules.some(n=>matches(n,o,e)))))
    return gap("reconcile named public examples with active rules and their receivers");
  // Receiver coverage in the opposite direction catches an incomplete brief.
  // Alternative producers of the same input are reuse leads, not extra work.
  const receivers = new Set(expected.map(o=>JSON.stringify([o.consumer,o.input])));
  const extra = route.routes.filter(r => r.relation === "consumes" && required.has(r.from) &&
    required.has(r.to) && !receivers.has(JSON.stringify([r.from,r.to])));
  if (extra.length) return gap("resolve uncovered receivers with the owner",
    extra.map(r=>({input:r.to,consumer:r.from})));
}

// Only public observations belong in a correction. Hidden oracles stay external.
const resourceKeys = ["tokens","readBytes","commands","ms"];
function correctionStep(attempts, next) {
  // A verified, completed repair releases the next obligation. Neither
  // a local success label nor a partial improvement clears the last failure.
  const resolved = attempts.findLastIndex(a=>a.outcome === "succeeded" && text(a.progressEvidence));
  const failures = attempts.slice(resolved+1).filter(a=>a.outcome === "failed");
  if (!failures.length) return;
  const seen = new Set();
  let step;
  for (const {id,evidence,checks} of failures) {
    if (!Array.isArray(checks) || !checks.length || checks.length > 128 ||
        checks.some(c=>!object(c) || !["check","expected","actual"].every(k=>text(c[k]))) ||
        new Set(checks.map(c=>c.check)).size !== checks.length)
      return {gap:"recover the ordered public observations for "+id};
    const first = checks.findIndex(c=>c.expected !== c.actual);
    if (first < 0) return {gap:"locate a public counterexample for "+id};
    const {check,expected,actual} = checks[first];
    const key = JSON.stringify([check,expected,actual]);
    step = {attempt:id,check,expected,actual,evidence,
      ...(first ? {lastPassing:checks[first-1].check} : {}), repeated:seen.has(key)};
    seen.add(key);
  }
  if (next.check !== step.check) return {gap:"target the first public divergence",step};
  if (step.repeated) {
    const d = next.discovery;
    if (!object(d) || d.attempt !== step.attempt || !text(d.fact) || !text(d.source) ||
        attempts.some(a=>a.evidence === d.source || a.hypothesis === d.fact || a.discovery?.fact === d.fact))
      return {gap:"obtain a new sourced fact after the repeated divergence",step};
    step.discovery = {fact:d.fact,source:d.source};
  }
  return {step};
}

// Validate a projection of the existing task ledger, not a new ledger or authority.
export function evaluateTaskDisposition(v, reviewReadback, route) {
  const result = (status, reason) => ({status, reason, replayAuthorized:false,
    assurance:"DECLARED_EVIDENCE_ONLY", productAccepted:status === "PASS" && v?.action === "accept"});
  const hold = reason => result("UNVERIFIED", reason);
  if (!object(v) || v.boundary !== "task-disposition" ||
      !["work","owner","revision","candidate","plan","authority","ledger"].every(k => text(v[k])) ||
      !["execute","accept","handoff","halt"].includes(v.action)) return hold("current task disposition missing");
  if (v.action === "halt") return result("HELD", "stop requires no independent permission; product remains open");
  if (v.effects !== "RECONCILED") return result("OUTCOME_UNKNOWN", "reconcile effects; no replay or accepted closure");
  const assignment = evaluateCurrentAssignment(v);
  if (assignment.status !== "PASS") return assignment.remaining && assignment.pause === "CLEARED" ?
    {...hold(assignment.reason),remaining:assignment.remaining,ownerNext:"RECONCILE_OBLIGATIONS"} : hold(assignment.reason);
  if (v.pause !== "CLEARED") return result("HELD", "human pause or unresolved authority");
  // The host supplies a fresh recall separately. An assignment cannot specify
  // its own list of required consumers. A single proof can cover many links.
  const a = v.assignment;
  if (Object.hasOwn(a,"surface") || reviewReadback?.surface !== undefined) {
    const mismatch = reason => ({...hold(reason),owner:v.owner,ownerNext:"RECONCILE_IMPACT"});
    if (!text(a.surface) || a.surface !== changeBinding(v,reviewReadback) ||
        !!a.impact !== !!reviewReadback.surface.groups.length)
      return mismatch("restore the current independent registration inventory and public contract");
    if (v.action === "accept") {
      const {changed,local} = reviewReadback;
      if (!Array.isArray(changed) || !changed.every(file=>reviewReadback.surface.files.includes(file)))
        return mismatch("read the actual change set and recheck its boundary");
      if (!a.impact && (!object(local) || local.check !== reviewReadback.surface.check || local.expected !== reviewReadback.surface.expected ||
          local.expected !== local.actual || !text(local.evidence)))
        return mismatch("verify the local outcome independently");
    }
  }
  if (v.action === "accept" && !Array.isArray(a.outcomes))
    return {...hold("restore the approved local or cross-module boundary"),ownerNext:"RECONCILE_IMPACT"};
  if ((Object.hasOwn(a,"outcomes") && (!Array.isArray(a.outcomes) || a.outcomes.length)) ||
      route !== undefined || (object(reviewReadback) && (Object.hasOwn(reviewReadback,"outcomes") || Object.hasOwn(reviewReadback,"contract"))) || Object.hasOwn(a,"impact") || a.obligations.some(o => Object.hasOwn(o,"covers"))) {
    const pin = a.impact, current = route?.impact?.binding;
    const gap = (reason, missing) => ({...hold(reason), owner:v.owner, ownerNext:"RECONCILE_IMPACT",
      ...(missing ? {missing} : {})});
    if (route?.status !== "RECALL_CANDIDATE" || !Array.isArray(route.anchors) || !Array.isArray(route.items) || !Array.isArray(route.routes) ||
        !current || !keys(pin,["request","scope","graphSha256"]) ||
        pin.graphSha256 !== route.graphSha256 || pin.graphSha256 !== current.graphSha256 || pin.request !== current.request ||
        JSON.stringify(pin.scope) !== JSON.stringify(current.scope) ||
        !Array.isArray(route.impact.required) || !route.impact.required.length)
      return gap("rebuild change impact from the current graph and resolve coverage gaps", route?.gaps ?? [pin?.request ?? v.work]);
    const required = new Set(route.impact.required), covered = new Set();
    for (const o of a.obligations) {
      if (!Object.hasOwn(o,"covers")) continue;
      if (!Array.isArray(o.covers) || !o.covers.length || new Set(o.covers).size !== o.covers.length || o.covers.some(id => !required.has(id)))
        return gap("coverage outside this impact route");
      for (const id of o.covers) covered.add(id);
    }
    const missing = [...required].filter(id => !covered.has(id));
    if (missing.length) return gap("assign missing consumer checks or justify preservation with evidence", missing);
    const cases = publicTransfers(v,reviewReadback);
    if (!cases) return gap("read current public examples and controls at every receiver", [pin.request]);
    const issue = checkTransfers(cases,route,required,gap);
    if (issue) return issue;
    if (!Array.isArray(a.outcomes) || !a.outcomes.every(transfer))
      return gap("restore the approved transfers");
    const byKey = new Map(a.outcomes.map(o=>[transferKey(o),o]));
    const mismatch = cases.filter(c=>{
      const assigned = byKey.get(transferKey(c));
      return !assigned || Object.keys(c).some(k=>k!=="edges" && assigned[k] !== c[k]) ||
        canonicalJson(assigned.edges??null) !== canonicalJson(c.edges??null) ||
        assigned.rule !== c.rule || assigned.probe !== c.probe;
    });
    if (mismatch.length || a.outcomes.length !== cases.length)
      return gap("resolve disagreement between public cases and assignment", mismatch.map(triple));
    if (v.action === "accept") {
      const proof = reviewReadback;
      if (!Array.isArray(proof.outcomes) ||
          !proof.outcomes.every(o => transfer(o) && text(o.observed) && text(o.preserved) && o.observed !== o.preserved))
        return gap("supply the current independent outcome checks from the accepted brief");
      const seen = new Map(proof.outcomes.map(row=>[transferKey(row),row]));
      if (a.surface || cases.some(o=>o.edges)) for (const c of proof.contract) {
        if (!c.edges?.length) continue;
        for (const consumer of Object.keys(c.expected)) {
          const {producer,input,signal} = c;
          const rows = seen.get(transferKey({producer,input,consumer}))?.edges;
          if (!Array.isArray(rows) || rows.length !== c.edges.length || c.edges.some(({given,expected},i)=>
            rows[i]?.check !== JSON.stringify({producer,input,consumer,signal,given}) ||
            rows[i].actual !== expected[consumer] || !text(rows[i].evidence)))
            return gap("replay public boundary cases at every receiver",[{producer,input,consumer}]);
        }
      }
      if (proof.surface?.retained) {
        const keep=retainedChecks(proof.surface.retained,proof.contract);
        if (!keep || !Array.isArray(proof.kept) || proof.kept.length!==keep.length ||
            keep.some(({query,expected},i)=>proof.kept[i]?.check!==JSON.stringify(query) ||
              proof.kept[i].actual!==expected || !text(proof.kept[i].evidence)))
          return gap("replay retained public outcomes on the current draft");
      }
      const unverified = cases.filter(o=>{
        const row = seen.get(transferKey(o));
        if (o.rule && (row?.rule !== o.rule || row.substituted !== o.probe || !text(row.probeEvidence))) return true;
        if (row && Object.hasOwn(row,"extension") &&
            (!o.rule || !text(row.extension?.evidence) || !text(row.extension.previous) ||
              row.extension.previous === o.expected)) return true;
        return !row || !text(row.evidence) || row.observed !== o.expected || row.preserved !== o.absent ||
          ["source","signal","given","control"].some(k => row[k] !== o[k]);
      });
      if (unverified.length || seen.size !== proof.outcomes.length || seen.size !== cases.length)
        return gap("match each promised transfer exactly once with current receiver evidence",unverified.map(triple));
    }
  }
  const b = v.budget;
  if (!object(b) || !["limit","spent","reserved","next","reviewReserve"].every(k =>
      Number.isSafeInteger(b[k]) && b[k] >= 0) || b.limit === 0 || !text(b.unit)) return hold("complete task budget unavailable");
  if (!Array.isArray(v.attempts) || v.attempts.length > 128 ||
      !v.attempts.every(a => object(a) && ["id","hypothesis","evidence"].every(k => text(a[k])) &&
        ["failed","succeeded","unknown"].includes(a.outcome) && typeof a.escalated === "boolean" &&
        (a.progressEvidence === undefined || text(a.progressEvidence))) ||
      new Set(v.attempts.map(a => a.id)).size !== v.attempts.length ||
      !Number.isSafeInteger(v.maxAttempts) || v.maxAttempts < 1 || v.maxAttempts > 128 ||
      !Number.isSafeInteger(v.maxEscalations) || v.maxEscalations < 0 || v.maxEscalations > v.maxAttempts) {
    return hold("bounded cumulative attempt history unavailable");
  }
  if (v.attempts.some(a => a.outcome === "unknown")) return result("OUTCOME_UNKNOWN", "unknown attempt requires reconciliation");
  if (a.surface && v.action === "accept" &&
      (v.attempts.at(-1)?.outcome !== "succeeded" || !text(v.attempts.at(-1).progressEvidence)))
    return hold("confirm a successful measured attempt after the last failure");
  const routing = evaluateEnrolledRouting(v);
  if (routing && routing.status !== "PASS") return hold(routing.reason);
  const r = v.review;
  if (!object(r) || typeof r.required !== "boolean" || !Array.isArray(r.triggers) ||
      !r.triggers.every(t => ["acceptance","no-progress","handoff"].includes(t)) || !text(r.basis)) {
    return hold("review applicability missing");
  }
  if ((r.triggers.length || v.action === "handoff") && !r.required) return hold("mandatory review cannot be waived");
  const boundReview = object(r.dispatch);
  if (boundReview && (!keys(r.dispatch, ["receipt","actor"]) || !text(r.dispatch.receipt) ||
      !text(r.dispatch.actor) || !r.required || r.dispatch.actor === v.owner ||
      !Array.isArray(v.authors) || !v.authors.length || !v.authors.every(text) ||
      v.authors.includes(r.dispatch.actor))) return hold("invalid independent review dispatch");
  let correction;
  if (v.action === "execute") {
    const n = v.next;
    if (!object(n) || !["hypothesis","check","reason"].every(k => text(n[k])) ||
        typeof n.escalated !== "boolean") return hold("concrete changed plan and discriminating check required");
    if (v.attempts.length >= v.maxAttempts ||
        v.attempts.filter(a => a.escalated).length + Number(n.escalated) > v.maxEscalations ||
        b.spent + b.reserved + b.next + b.reviewReserve > b.limit || b.spent + b.reserved >= b.limit) {
      return result("HELD", "task allowance exhausted; verdict cannot grant more attempts or spend");
    }
    if (v.attempts.some(a => a.outcome === "failed" && a.hypothesis === n.hypothesis)) {
      return result("HELD", "failed hypothesis cannot be replayed unchanged");
    }
    // Different hypotheses can still be the same outcome-level stagnation.
    const stalled = [];
    for (const attempt of v.attempts) {
      if (text(attempt.progressEvidence)) stalled.length = 0;
      else if (attempt.outcome === "failed") stalled.push(attempt.id);
    }
    if (stalled.length >= 2) {
      const reframe = n.reframe;
      if (!object(reframe) || !["evidence","outcome","preserved","change"].every(k => text(reframe[k])) ||
          !Array.isArray(reframe.attemptIds) || reframe.attemptIds.length !== stalled.length ||
          reframe.attemptIds.some((id, i) => id !== stalled[i]) || reframe.check !== n.check) {
        return hold("outcome stagnation requires an existing-brief reframe covering all unsuccessful approaches");
      }
    }
    if (n.escalated && v.cause !== "capability") return hold("model escalation requires a capability gap");
    const repair = correctionStep(v.attempts,n);
    if (repair?.gap) return {...hold(repair.gap),ownerNext:"LOCATE_FIRST_DIFFERENCE",
      ...(repair.step ? {difference:repair.step} : {})};
    correction = repair?.step;
    if (v.attempts.some(a=>a.outcome === "failed") || Object.hasOwn(b,"bounds")) {
      for (const k of resourceKeys) {
        const row = b.bounds?.[k];
        if (!object(row) || !["limit","spent","next"].every(f=>Number.isSafeInteger(row[f]) && row[f] >= 0))
          return hold("restore cumulative allowance for "+k);
        if (!row.limit || row.spent >= row.limit || row.next > row.limit-row.spent)
          return result("HELD","cumulative allowance exhausted for "+k);
      }
    }
  }
  if (r.required) {
    const q = r.verdict, a = r.application;
    // A dispatch identifies the destination. Only receiver-side evidence confirms delivery.
    const received = boundReview && reviewReadback?.status === "RECEIVED" &&
      reviewReadback.actor === r.dispatch.actor && reviewReadback.receipt === r.dispatch.receipt &&
      ["work","revision","candidate"].every(k => reviewReadback[k] === v[k]) && text(reviewReadback.evidence);
    const undelivered = () => ({...hold("independent verdict unconfirmed; sender retains delivery: if known unsent, use the authorized route once; if uncertain, reconcile without resending; if denied, name the gate"),
      ownerNext:"RECONCILE_REVIEW_DELIVERY", ...(boundReview ? {dispatch:r.dispatch} : {})});
    if (!q) return received ? {...hold("reviewer received the candidate; reuse its existing return route"),
      ownerNext:"AWAIT_REVIEW_RETURN", dispatch:r.dispatch} : undelivered();
    if (boundReview && (!object(q) || q.id !== r.dispatch.receipt || q.reviewer !== r.dispatch.actor ||
        !text(q.evidence) || !["work","revision","candidate","plan","ledger"].every(k => q[k] === v[k]))) {
      return received ? {...hold("resolve missing or mismatched proof with its reviewer"),
        ownerNext:"RETURN_REVIEW_GAP",dispatch:r.dispatch} : undelivered();
    }
    if (boundReview && !a && ["ACCEPT","CORRECT","CONSULT"].includes(q.decision)) {
      return {...hold("received review requires owner disposition, not another test"),ownerNext:"APPLY_REVIEW_RETURN",dispatch:r.dispatch};
    }
    if ((!boundReview && !text(r.dispatch)) || !object(q) || !object(a) ||
        !["id","reviewer","evidence"].every(k => text(q[k])) ||
        !Array.isArray(v.authors) || !v.authors.length || !v.authors.every(text) ||
        q.reviewer === v.owner || v.authors.includes(q.reviewer)) return hold("independent verdict not received");
    if (!["work","revision","candidate","plan","ledger"].every(k => q[k] === v[k]) ||
        a.verdict !== q.id || a.owner !== v.owner || !text(a.evidence)) return hold("stale verdict or unapplied disposition");
    const expected = {execute:"CORRECT", accept:"ACCEPT", handoff:"CONSULT"}[v.action];
    if (q.decision !== expected) return result("HELD", "verdict does not support requested action");
    if (v.action === "execute" && (!text(q.gap) || !text(q.check) || q.check !== v.next.check)) {
      return hold("continuation requires an actionable independently identified gap and check");
    }
    if (v.action === "handoff" && !text(q.reason)) return hold("handoff grounds missing");
  }
  if (v.action === "accept" && !text(v.acceptanceEvidence)) return hold("actual product acceptance evidence missing");
  if (v.action === "handoff" && (!object(v.handoff) ||
      !["retained","alternatives","decisionNeeded","resumeWhen","delivered"].every(k => text(v.handoff[k])))) {
    return hold("human decision package not delivered");
  }
  return {...result("PASS", "declared disposition consistent; host authority and evidence authenticity remain required"),
    ...(correction ? {difference:correction} : {})};
}

// A resume receipt proves this transition, not completion of the task or host delivery.
export function evaluateResumeReceipt(value) {
  const result = (status, reason) => ({status, reason, replayAuthorized: false});
  if (!object(value) || value.boundary !== "task-resume" ||
      !["work", "owner", "humanEvent", "checkpoint", "action"].every(k => text(value[k]))) {
    return result("UNVERIFIED", "current resume scope missing");
  }
  if (value.effects === "UNKNOWN") return result("OUTCOME_UNKNOWN", "reconcile effects before any retry");
  const assignment = evaluateCurrentAssignment({...value, revision:value.taskIdentity?.current?.revision,
    authority:value.humanEvent});
  if (assignment.status !== "PASS") return result("UNVERIFIED", assignment.reason);
  if (value.pause !== "CLEARED" || value.effects !== "RECONCILED") {
    return result("UNVERIFIED", "pause authority or effects not reconciled");
  }
  const routing = evaluateEnrolledRouting(value, value.taskIdentity?.current?.revision);
  if (routing && routing.status !== "PASS") return result(routing.status, routing.reason);
  const dispatch = value.dispatch, observed = value.observed;
  if (!object(dispatch) || !text(dispatch.evidence) || !text(dispatch.turnId)) {
    return result("UNVERIFIED", "promise is not dispatch");
  }
  if (!object(observed) || !text(observed.evidence)) {
    return result("UNVERIFIED", "dispatch is not first action");
  }
  for (const row of [dispatch, observed]) {
    if (!["work", "owner", "humanEvent", "checkpoint", "action"].every(k => row[k] === value[k])) {
      return result("MISMATCH", "receipt does not match current resume");
    }
  }
  if (observed.turnId !== dispatch.turnId) return result("MISMATCH", "stale or different worker turn");
  const task = evaluateTaskIdentity(value.taskIdentity, {
    work: value.work, context: value.owner, turnId: observed.turnId
  });
  if (task.coverage !== "COVERED") return result("UNVERIFIED", task.reason);
  if (task.nextAction || value.taskIdentity.current.humanEvent !== value.humanEvent ||
      value.taskIdentity.current.checkpoint !== value.checkpoint) {
    return result("MISMATCH", "restore current authoritative assignment before closing resume");
  }
  if (value.assignment.contextEpoch !== value.taskIdentity.current.contextEpoch) {
    return result("UNVERIFIED", "assignment readback belongs to an earlier context epoch");
  }
  const readback = value.readback;
  if (!object(readback) || readback.evidence !== value.taskIdentity.seen.evidence ||
      readback.contextEpoch !== value.taskIdentity.current.contextEpoch ||
      observed.contextEpoch !== readback.contextEpoch ||
      !Number.isSafeInteger(readback.sequence) || readback.sequence < 0 ||
      !Number.isSafeInteger(observed.sequence) || observed.sequence <= readback.sequence) {
    return result("UNVERIFIED", "first action must follow current readback in the same observed epoch");
  }
  if (observed.kind !== "FIRST_ACTION") return result("UNVERIFIED", "acknowledgement or blocker is not execution");
  return result("PASS", "scoped first action observed; not DOD or autonomous delivery proof");
}

export function evaluateTaskIdentity(value, { work, context, turnId } = {}) {
  let observationKey = null;
  const result = (coverage, nextAction, reason) => ({ coverage, nextAction, reason,
    observationKey, replacementAuthorized: false, replayAuthorized: false });
  const limited = reason => result("LIMITED", "RECOVER_OBSERVATION", reason);
  if (value === undefined) return result("NOT_REQUESTED", null, "task identity not enrolled");
  if (!keys(value, ["schemaVersion", "current", "seen", "failedRestorations"]) || value.schemaVersion !== 1 ||
      ![work, context, turnId].every(text)) return limited("invalid task identity scope");
  const current = value.current;
  if (!keys(current, [...identity, "owner", "evidence"]) || !Object.values(current).every(text) ||
      current.work !== work || current.owner !== context) return limited("current assignment does not match the lease owner/work");
  if (!Array.isArray(value.failedRestorations) || value.failedRestorations.length > 32 ||
      !value.failedRestorations.every(r => keys(r, ["turnId", "evidence"]) && Object.values(r).every(text)) ||
      new Set(value.failedRestorations.map(r => r.turnId)).size !== value.failedRestorations.length) {
    return limited("restoration evidence is invalid or duplicated");
  }
  const seen = value.seen;
  if (!keys(seen, [...identity, "turnId", "evidence"]) || !Object.values(seen).every(text) || seen.turnId !== turnId) {
    return limited("current-turn assignment readback is unavailable");
  }
  // Equal routing verdicts do not prove two views observed the same assignment.
  observationKey = createHash("sha256").update(JSON.stringify([work, context, turnId,
    identity.map(k => current[k]), identity.map(k => seen[k]),
    value.failedRestorations.map(r => r.turnId).sort()])).digest("hex");
  const changed = identity.filter(k => seen[k] !== current[k]);
  if (!changed.length) return result("COVERED", null, "current assignment read back; not semantic acceptance");
  return result("COVERED", value.failedRestorations.length ? "REBRIEF_FRESH_CONTEXT" : "RESTORE_CURRENT_TASK",
    `current assignment mismatch: ${changed.join(", ")}`);
}

// Keep both public ends of a transfer together even when another owner
// verifies one end. The assignment alone determines writable scope.
function workerImpact(route, covers, outcomes) {
  const focus = new Set(covers);
  for (const n of route.items) if (focus.has(n.id)) for (const id of n.about) focus.add(id);
  // An owner may receive the implementing module instead of an operation id.
  // Limit expansion to already affected operations, never all module siblings.
  const modules = new Set(route.anchors.filter(a => a.kind === "MODULE" && focus.has(a.id)).map(a => a.id));
  const affected = new Set(route.impact.required);
  for (const r of route.routes) {
    if (r.relation === "depends-on" && modules.has(r.to) && affected.has(r.from)) focus.add(r.from);
  }
  const links = route.routes.filter(r => r.relation === "produces" || r.relation === "consumes");
  const transfers = new Set(links.filter(r => focus.has(r.from) || focus.has(r.to)).map(r => r.to));
  const handoffs = links.filter(r => transfers.has(r.to));
  for (const {from,to} of handoffs) { focus.add(from); focus.add(to); }
  const reuse = (route.impact.reuse ?? []).filter(r=>r.produces?.some(id=>transfers.has(id)));
  // Keep the path in both directions. Each hop is visited once per
  // direction, including cycles. Only local transfers carry full examples.
  const path = (start,end) => {
    const index = new Map(), frontier = new Set(), rows = [];
    for (const o of outcomes) {
      if (!index.has(o[start])) index.set(o[start],[]);
      index.get(o[start]).push(o);
      if (transfers.has(o.input)) frontier.add(o[end]);
    }
    for (const id of frontier) {
      for (const o of index.get(id) ?? []) {
        frontier.add(o[end]);
        if (!transfers.has(o.input)) rows.push({...triple(o),signal:o.signal,source:o.source});
      }
    }
    return rows;
  };
  const upstream = path("consumer","producer"), downstream = path("producer","consumer");
  return {covers, check:route.impact.check, handoffs,
    outcomes:outcomes.filter(o=>transfers.has(o.input)).map(o=>({...triple(o),source:o.source,signal:o.signal,
      given:o.given,expected:o.expected,control:o.control,absent:o.absent,...(o.edges ? {edges:o.edges} : {}),...(o.rule ? {rule:o.rule,probe:o.probe} : {})})),
    ...(upstream.length ? {upstream} : {}),
    ...(downstream.length ? {downstream} : {}),
    ...(route.impact.preserve?.length ? {preserve:route.impact.preserve} : {}),
    ...(reuse.length ? {reuse} : {}),
    items:route.items.filter(n => focus.has(n.id) || n.about.some(id => focus.has(id)))};
}

// Worker-facing projection of the existing disposition. Never convert a verdict,
// incomplete assignment or list order into an instruction to run a command.
export function guideTask(task, reviewReadback, route) {
  const d = evaluateTaskDisposition(task, reviewReadback, route);
  const stop = (route, reason = d.reason) => ({
    ...d, status: d.status === "PASS" ? "HELD" : d.status, reason,
    workerStep: {route, executionAuthorized: false}
  });
  if (d.status !== "PASS") {
    if (task?.action === "halt") return stop("STOP");
    if (d.status === "OUTCOME_UNKNOWN") return stop("RECONCILE_EFFECTS");
    if (d.status === "HELD" && task.pause === "ACTIVE") return stop("KEEP_PAUSED");
    return stop(d.ownerNext ?? "RESOLVE_NAMED_GAP");
  }
  const {work, owner, revision, authority, candidate, assignment, budget, next, routing} = task;
  const identity = {work, owner, revision, authority, candidate, executionAuthorized: false};
  if (task.action !== "execute") {
    return {...d, workerStep: {...identity,
      route: task.action === "handoff" ? "RETAIN_HANDOFF" : "RETURN_ACCEPTANCE_EVIDENCE"}};
  }

  const owned = assignment.obligations.filter(row => row.owner === owner);
  const ready = owned.filter(row => row.state === "READY");
  if (ready.length === 0) {
    const waiting = owned.filter(row => row.state === "WAITING");
    if (waiting.length === 1) {
      return {...stop("WAIT", "preserve the current gate"), workerStep: {
        ...identity, route:"WAIT", obligation: waiting[0].id, resumeWhen: waiting[0].resumeWhen}};
    }
    return stop("RESTORE_ASSIGNMENT", "no unique ready obligation for this owner");
  }
  if (ready.length !== 1 || (Object.hasOwn(next, "obligation") && next.obligation !== ready[0].id)) {
    return stop("SELECT_OBLIGATION", "owner must resolve the conflicting selection in the current assignment");
  }
  if (assignment.impact && !ready[0].covers) return stop("RECONCILE_IMPACT","bind the ready obligation to its affected receivers");
  if (!routing || routing.actor === routing.orchestrator ||
      !["implement","investigate","verify"].includes(routing.operation)) {
    return stop("RESTORE_WORKER_ROUTE", "use the current focused assignment and its bounded operation");
  }
  // evaluateTaskDisposition already checked enrolled routing, pause, review,
  // escalation limits, cumulative attempts and the whole remaining allowance.
  return {...d, workerStep: {...identity, route: "CHECK_ASSIGNED_STEP",
    obligation: ready[0].id, basis: ready[0].evidence, operation: routing.operation,
    ...(ready[0].covers ? {impact:workerImpact(route,ready[0].covers,assignment.outcomes)} : {}),
    purpose: routing.purpose, source: routing.source, deliver: routing.expectedOutput,
    hypothesis: next.hypothesis, check: next.check, reason: next.reason,
    ...(task.review.required ? {correction: task.review.verdict.gap} : {}),
    ...(d.difference ? {difference:d.difference} : {}),
    allowance: {unit: budget.unit, next: budget.next,
      ...(budget.bounds ? {caps:Object.fromEntries(resourceKeys.map(k=>[k,budget.bounds[k].next]))} : {}),
      freeAfterStep: budget.limit - budget.spent - budget.reserved - budget.reviewReserve - budget.next,
      attemptsAfterStep: task.maxAttempts - task.attempts.length - 1},
    returnTo: routing.orchestrator}};
}

// A rule travels with its applicability and return condition on both paths.
export function workerConstraint({id,apply,avoid,verify,scope,ownerGate,source,returnWhen,protectedPointer}) {
  return {id,apply,avoid,verify,scope,ownerGate,source,returnWhen,protectedPointer};
}

// A projection for the worker channel. Authority, accounting and delivery stay
// in the host. A blocked projection never contains a partial assignment.
export function briefTask(task, readback, route) {
  const {workerStep:s, ...decision} = guideTask(task, readback, route);
  if (decision.status !== "PASS" || s.route !== "CHECK_ASSIGNED_STEP")
    return {...decision, route:s.route};
  const {operation,purpose,source,deliver,basis,obligation,check,correction,difference,impact} = s;
  const brief = {operation, purpose, source, obligation, ...(basis !== source ? {basis} : {}),
    deliver, ...(difference ? {difference} : {check}), ...(correction ? {correction} : {})};
  // The bounded tools have no directory listing. Use the same verified paths they accept.
  if (task.assignment.surface) brief.targets = [...readback.surface.files];
  if (task.assignment.surface && !impact && operation === "implement" &&
      basis === source && !correction && !difference) {
    delete brief.operation;
    delete brief.obligation;
    const {check:at,expected} = readback.surface;
    brief.local = {check:at,expected};
  }
  if (impact) {
    const {covers,outcomes,upstream,downstream,preserve,reuse,items,handoffs} = impact;
    Object.assign(brief,{trace:impact.check,covers,outcomes,upstream,downstream,preserve,reuse,
      constraints:items.map(workerConstraint),
      links:handoffs.map(({from,relation,to,qualification,source})=>[from,relation,to,qualification,source])});
  }
  if (impact && task.assignment.surface) {
    projectGroups(brief,readback);
    if (readback.surface.retained) {
      const keep=retainedChecks(readback.surface.retained,readback.contract);
      if (keep.length) brief.keep=keep;
    }
    for (const key of ["covers","links","outcomes","constraints"])
      if (!brief[key].length) delete brief[key];
  }
  if (Buffer.byteLength(JSON.stringify(brief)) > 4096)
    return {status:"HELD", reason:"split this obligation without dropping a receiver or constraint",
      ownerNext:"SELECT_OBLIGATION", replayAuthorized:false, productAccepted:false};
  return {status:"PASS",executionAuthorized:false,replayAuthorized:false,brief};
}

// A launcher sends this once as user input. Installed rules stay in AGENTS.md.
// The owner has already authorised the exact request and the bounded brief.
export function workerMessage(brief,request) {
  if (!object(brief) || typeof request!=="string" || !request.trim() || brief.purpose!==request)
    throw Error("CHECK_WORKER_REQUEST");
  const {purpose,...context}=brief;
  const message=purpose+"\n"+JSON.stringify(context);
  if (Buffer.byteLength(message)>4096) throw Error("CHECK_WORKER_REQUEST");
  return message;
}

// Only owner-certified common changes can delegate receiver-specific checks
// to the host. A differing qualification, separate path or constraint stays.
function projectGroups(brief,{surface,contract}) {
  const delegated = new Set(), groups = [];
  for (const [i,g] of surface.groups.entries()) {
    const rows = brief.outcomes.filter(o=>o.producer===g.producer && o.input===g.input);
    const {condition} = contract[i];
    if (!g.shared || rows.some(o=>o.edges) || rows.length < 2 || rows.length !== g.consumers.length) {
      if (condition) for (const row of rows) row.condition = condition;
      continue;
    }
    const ids = new Set(g.consumers);
    const links = new Set(brief.links.filter(([id,rel,to])=>rel==="consumes" && to===g.input && ids.has(id)));
    const qualifications = new Map([...links].map(([, , ,q,s])=>[JSON.stringify([q,s]),{qualification:q,source:s}]));
    if (links.size !== ids.size || qualifications.size !== 1) {
      for (const row of rows) row.condition = condition;
      continue;
    }
    groups.push({condition,example:rows[0],receivers:rows.length,
      ...(rows.length<=8 ? {others:rows.slice(1).map(({consumer,expected,absent,probe})=>({consumer,expected,absent,probe}))} : {}),...qualifications.values().next().value,
      verify:"Host checks every registered receiver. Inspect by producer, input and zero-based index."});
    for (const row of rows) delegated.add(row);
    brief.links = brief.links.filter(link=>!links.has(link));
  }
  if (!groups.length) return;
  brief.shared = groups;
  brief.outcomes = brief.outcomes.filter(o=>!delegated.has(o));
  const receivers = new Set([...delegated].map(o=>o.consumer));
  brief.covers = brief.covers.filter(id=>!receivers.has(id) || brief.links.some(link=>link[0]===id));
}

// Public checks are executable on the host. The adapter measures the changed
// candidate and never sees the expected response or the private evaluator.
export async function observeChange(task, readback, measure) {
  const t = structuredClone(task), proof = structuredClone(readback);
  const gap = reason=>({status:"UNVERIFIED",owner:t?.owner,ownerNext:"LOCATE_FIRST_DIFFERENCE",reason});
  if (!t?.assignment?.surface || t.assignment.surface !== changeBinding(t,proof) ||
      t.effects !== "RECONCILED" || t.pause !== "CLEARED" || evaluateCurrentAssignment(t).status !== "PASS" ||
      typeof measure !== "function") return gap("restore current public inputs and authority");
  const results = [];
  if (!proof.surface.groups.length) {
    const {check,expected} = proof.surface;
    const observed = await measure({check});
    proof.local = {check,expected,actual:observed?.actual,evidence:observed?.evidence};
    results.push(proof.local);
  } else {
    proof.outcomes = await measureTransfers(proof.contract,proof.surface.groups,measure,results);
    if (proof.surface.retained)
      proof.kept=await replayRetained(retainedChecks(proof.surface.retained,proof.contract),measure,results);
  }
  const verdict = compareObservations(results);
  if (verdict.status==="UNVERIFIED") return gap("verify observations or obtain a public counterexample");
  if (verdict.status==="DIFFERENCE") return {...verdict,owner:t.owner};
  return {status:"OBSERVED",proof,productAccepted:false};
}

async function observe(query,expected,measure,results) {
  const observed=await measure({...query});
  const result={check:JSON.stringify(query),expected,actual:observed?.actual,evidence:observed?.evidence};
  results.push(result);
  return result;
}

async function replayRetained(keep,measure,results) {
  const rows=[];
  for (const {query,expected} of keep) rows.push(await observe(query,expected,measure,results));
  return rows;
}

async function measureTransfers(contract,groups,measure,results) {
  const outcomes = [];
  for (const [i,c] of contract.entries()) {
    for (const consumer of groups[i].consumers) {
      const {producer,input,signal,source,given,control,rule} = c;
      const row = {producer,input,consumer,signal,source,given,control};
      const read = async (value,expected,substitute=false)=>{
        const args = {producer,input,consumer,signal,given:value,...(substitute ? {substitute:rule} : {})};
        return observe(args,expected,measure,results);
      };
      const positive = await read(given,c.expected[consumer]);
      const negative = await read(control,c.absent[consumer]);
      row.observed = positive.actual;
      row.preserved = negative.actual;
      row.evidence = positive.evidence;
      if (rule) {
        const alt = await read(given,c.probe[consumer],true);
        Object.assign(row,{rule,substituted:alt.actual,probeEvidence:alt.evidence});
      }
      if (c.edges) {
        row.edges = [];
        for (const edge of c.edges) {
          const result = await read(edge.given,edge.expected[consumer]);
          if (edge.caseRef===undefined) result.ownerOnly=true;
          row.edges.push(result);
        }
      }
      outcomes.push(row);
    }
  }
  return outcomes;
}

function compareObservations(results) {
  if (!results.length || results.some(r=>![r.check,r.expected,r.actual,r.evidence].every(text)))
    return {status:"UNVERIFIED"};
  // The owner supplies the traversal order. Identifier length has no semantic meaning.
  const mismatch = results.find(r=>!r.ownerOnly && r.actual!==r.expected);
  if (mismatch) return {status:"DIFFERENCE",checks:[mismatch]};
  if (results.some(r=>r.actual!==r.expected)) return {status:"UNVERIFIED"};
  return {status:"OBSERVED"};
}

// Only for a trusted host with a fresh public contract. No acceptance or execution grant.
export async function observePublicExamples(contract,measure,keep=[]) {
  const results = [];
  const groups = contract.map(c=>({consumers:Object.keys(c.expected)}));
  await measureTransfers(contract,groups,measure,results);
  await replayRetained(keep,measure,results);
  return {...compareObservations(results),checksRun:results.length,productAccepted:false};
}
