// Task-local transport builder. Semantic decisions remain explicit owner inputs.
import path from "node:path";
import { readFile, writeFile, lstat, realpath, mkdir, rename, readdir, rm } from "node:fs/promises";
import { hostname } from "node:os";
import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import { workerResponseForm, checkWorkerResponse, canonicalJson, sha256, checkPreparedContext } from "./memory-brief.mjs";
import { parseContextJson, runContextTransition, artifactHash, checkExampleOracle } from "./context-run.mjs";
import { prepareNavigation, checkPreparationAssignment, productReferenceIds } from "./context-navigation.mjs";
import { estimateContextRoutes, measureContextUse } from "./context-cost.mjs";
import { moduleAccessPolicy, moduleExampleIds } from "./module-access.mjs";
import { prepareAlignment } from "./context-alignment.mjs";

const hash = v => sha256(canonicalJson(v));
const encoded = v => canonicalJson(v) + "\n";
const id = v => typeof v === "string" && /^[A-Za-z0-9][A-Za-z0-9_.:-]{0,127}$/.test(v);
const object = v => v !== null && typeof v === "object" && !Array.isArray(v);
const keys = (v, a) => object(v) && Object.keys(v).sort().join() === [...a].sort().join();
const need = (v, code = "PACKAGE_SCHEMA_INVALID") => { if (!v) throw new Error(code); };
const intersects = (a, b) => a.includes("*") || b.includes("*") || a.some(x => b.includes(x));
const sort = a => [...a].sort((a, b) => canonicalJson(a) < canonicalJson(b) ? -1 : canonicalJson(a) > canonicalJson(b) ? 1 : 0);
const scope = a => Array.isArray(a) && a.length > 0 && a.every(x => x === "*" || id(x));
const list = a => Array.isArray(a) && a.length <= 256;
const quote = s => `'${s.replaceAll("'", "'\\''")}'`;
const command = value => {
  need(object(value) && (keys(value, ["executable", "args", "cwd"]) || keys(value, ["executable", "args", "cwd", "timeoutMs", "maxOutputBytes"])));
  return { timeoutMs: 3000, maxOutputBytes: 65536, ...value, executable: value.executable === "node" ? process.execPath : value.executable };
};

async function file(root, relative) {
  need(typeof relative === "string" && relative.length && !path.isAbsolute(relative) &&
    !relative.split(/[\\/]/).includes(".."), "PACKAGE_PATH_INVALID");
  const absolute = path.resolve(root, relative);
  need(absolute.startsWith(root + path.sep) && await realpath(absolute) === absolute, "PACKAGE_PATH_INVALID");
  const stat = await lstat(absolute);
  need(stat.isFile() && stat.size <= 2 * 1024 * 1024, "PACKAGE_FILE_INVALID");
  const bytes = await readFile(absolute); need(bytes.length <= 2 * 1024 * 1024, "PACKAGE_FILE_INVALID"); return bytes;
}
const read = async (root, name) => parseContextJson(await file(root, name));
const reference = (name, value) => ({ path: name, sha256: sha256(encoded(value)) });

async function build(root, input, output, requireProduct = false) {
  const inputs = new Map();
  let access = null;
  const source = async (name, purpose = "context") => {
    access?.assertRead(name, purpose);
    need(name !== output && !name.startsWith(output + "/"), "PACKAGE_INPUT_INSIDE_OUTPUT");
    const data = await file(root, name); inputs.set(name, { path: name, sha256: sha256(data) }); return data;
  };
  const pkg = parseContextJson(await source(input));
  const aligned = pkg.schema === "context.package.v3";
  const modular = aligned || pkg.schema === "context.package.v2";
  if (Object.hasOwn(pkg.navigation ?? {}, "product")) need(aligned, "PRODUCT_ALIGNMENT_REQUIRED");
  need(keys(pkg, ["schema", "owner", "task", "module", "sources", "classifications", "dependencies", "sharedArtifacts",
    ...(aligned ? ["alignment"] : []),
    ...(modular ? ["moduleAccess", "navigation"] : Object.hasOwn(pkg, "navigation") ? ["navigation"] : [])]) &&
    (modular || pkg.schema === "context.package.v1") && id(pkg.owner));
  need(keys(pkg.task, ["id", "worker", "scope", "action", "candidateFiles"]) && id(pkg.task.id) && id(pkg.task.worker) && scope(pkg.task.scope) && list(pkg.task.candidateFiles));
  need(keys(pkg.module, ["publicBoundary", "implementationFiles", "retainedExampleIds", "newExampleIds", "oracle", "verificationScript", "verificationCommand",
    ...(Object.hasOwn(pkg.module, "contractFiles") ? ["contractFiles"] : [])]) && list(pkg.module.implementationFiles));
  need(list(pkg.sources) && pkg.sources.length && list(pkg.classifications) && list(pkg.dependencies) && list(pkg.sharedArtifacts) && pkg.sharedArtifacts.length);
  if (modular) {
    access = moduleAccessPolicy(pkg.moduleAccess, pkg.module.publicBoundary, pkg.task.candidateFiles);
    pkg.module.implementationFiles.forEach(access.assertMutation);
    need(pkg.navigation && list(pkg.navigation.references) && list(pkg.module.contractFiles) &&
      access.contracts.every(p => pkg.module.contractFiles.includes(p)), "MODULE_CONTRACT_ROUTE_MISSING");
    for (const r of access.immutable) {
      need(sha256(await source(r.path, "binding")) === r.sha256, "MODULE_RELEASE_CHANGED");
      need(pkg.dependencies.some(d => d.path === r.path && intersects(d.scope, pkg.task.scope)), "MODULE_RELEASE_DEPENDENCY_MISSING");
    }
  }
  const requiredExamples = moduleExampleIds(pkg.module.retainedExampleIds, pkg.module.newExampleIds, access?.targetIntent);
  const artifacts = new Map(), at = name => `${output}/${name}`;
  const add = (name, value) => { const p = at(name); artifacts.set(p, value); return reference(p, value); };
  const mutable = new Set([...pkg.task.candidateFiles, ...pkg.module.implementationFiles]);
  const checkAssignment = async navigation => { if (pkg.navigation) {
    await checkPreparationAssignment(pkg.navigation.assignment, pkg.owner, pkg.task, source, pkg.moduleAccess ?? null, pkg.alignment ?? null, navigation);
    const previous = pkg.navigation.assignment.previous;
    if (previous) {
      try {
        const marker = await read(root, `${previous.plan.path}.superseded.json`);
        need(marker.successorPlan?.path === `${output}/plan.json`, "PREPARATION_PARENT_SUPERSEDED");
      } catch (e) { if (e.code !== "ENOENT") throw e; }
    }
  } };
  // Rebuilding an accepted legacy packet must preserve its original pin order.
  if (!pkg.navigation?.product) await checkAssignment(null);
  const navigation = pkg.navigation === undefined ? null : await prepareNavigation(pkg.navigation, pkg.task,
    name => { access?.assertRead(name); return mutable.has(name) ? file(root, name) : source(name); }, pkg.module.contractFiles, pkg.moduleAccess?.modules ?? null);
  if (navigation?.product) {
    for (const id of productReferenceIds(navigation.product)) {
      need(!mutable.has(navigation.references.find(r => r.id === id).path), "PRODUCT_SOURCE_MUTABLE");
    }
    await checkAssignment(navigation);
  }
  if (navigation) add("navigation.json", navigation);
  const alignment = aligned ? await prepareAlignment(pkg, navigation, source, parseContextJson) : null;
  if (alignment) add("alignment.json", alignment);
  const sourceSet = { schema: "context.sources.v1", sources: [] }, inventory = [], bodies = new Map(), ranges = [];
  for (const s of pkg.sources) {
    need(keys(s, ["id", "path", "scope"]) && id(s.id) && scope(s.scope));
    sourceSet.sources.push({ ...s, kind: "events" });
    if (!intersects(s.scope, pkg.task.scope)) continue;
    const bytes = await source(s.path), exported = parseContextJson(bytes);
    need(keys(exported, ["schema", "complete", "events"]) && exported.schema === "context.events.v1" && exported.complete === true && list(exported.events), "PACKAGE_SOURCE_INCOMPLETE");
    ranges.push({ sourceId: s.id, sha256: sha256(bytes) });
    for (const e of exported.events) {
      need(keys(e, ["id", "authorKind", "body"]) && id(e.id) && typeof e.body === "string" && e.body.length);
      inventory.push({ sourceId: s.id, eventId: e.id, sha256: hash(e), scope: s.scope }); bodies.set(`${s.id}/${e.id}`, e.body);
    }
  }
  add("source-set.json", sourceSet);
  const records = [], meaning = [], items = [];
  for (const c of pkg.classifications) {
    need(keys(c, ["sourceId", "eventId", "eventDisposition", "assertions", "reason"]) && list(c.assertions));
    const s = inventory.find(s => s.sourceId === c.sourceId && s.eventId === c.eventId);
    need(s, "PACKAGE_UNKNOWN_SOURCE"); const body = bodies.get(`${c.sourceId}/${c.eventId}`);
    need(["assertions", "no_change", "evidence_only"].includes(c.eventDisposition) &&
      (c.eventDisposition === "assertions" ? c.assertions.length > 0 : c.assertions.length === 0), "PACKAGE_SOURCE_MEANING_MISSING");
    const assertions = c.assertions.map(a => {
      need(keys(a, ["id", "quote", "disposition", "scope", "targetRef", "reason", "supersededBy", "ownerGate", "trigger"]) && typeof a.quote === "string" && a.quote.length);
      const index = body.indexOf(a.quote); need(index >= 0 && index === body.lastIndexOf(a.quote), "PACKAGE_QUOTE_AMBIGUOUS_OR_MISSING");
      const { quote: excerpt, ...rest } = a;
      if (["current_constraint", "accepted_capability", "deferred"].includes(a.disposition)) items.push({ id: `ITEM-${items.length}`, sourceAssertionRefs: [a.id],
        text: `${excerpt}\nDisposition: ${a.disposition}. ${a.reason}${a.trigger ? ` Trigger: ${a.trigger}. Owner gate: ${a.ownerGate}.` : ""}` });
      return { ...rest, sourceRange: { start: Buffer.byteLength(body.slice(0, index)), end: Buffer.byteLength(body.slice(0, index) + excerpt), sha256: sha256(excerpt) } };
    });
    const value = { sourceId: c.sourceId, eventId: c.eventId, sourceSha256: s.sha256, eventDisposition: c.eventDisposition,
      assertions, reason: c.reason, localOwner: null, localTask: null };
    meaning.push(value);
    const review = add(`source-review-${records.length}.json`, { schema: "context.source-review.v1", classificationSha256: hash(value), reviewer: pkg.owner, decision: "approved" });
    records.push({ ...value, review, integration: null });
  }
  // Preview validates known source coverage without certifying shared integration.
  const checked = checkPreparedContext({ inventory, dispositions: records.map(c => ({ sourceId: c.sourceId, eventId: c.eventId,
    sourceSha256: c.sourceSha256, reviewRef: c.review.sha256, integrated: true, localOwner: null, localTask: null,
    assertions: c.assertions.map(({ sourceRange, ...a }) => a), reason: c.reason })),
    prepared: { scope: pkg.task.scope, taskId: pkg.task.id, owner: pkg.task.worker, allowLocalOverlay: false, items, envelope: null, atomicRender: "" }, phase: "bind" });
  need(checked.status === "READY", checked.code);
  checkExampleOracle(parseContextJson(await source(pkg.module.oracle)), requiredExamples,
    new Set(records.flatMap(c => c.assertions.map(a => a.id))));
  const shared = [];
  for (const a of pkg.sharedArtifacts) {
    const r = typeof a === "string" ? { path: a } : a;
    need(keys(r, ["path"]) || keys(r, ["path", "startMarker", "endMarker"]));
    need(r.path !== output && !r.path.startsWith(output + "/"), "PACKAGE_INPUT_INSIDE_OUTPUT");
    access?.assertRead(r.path);
    const binding = { ...r, sha256: artifactHash({ ...r, sha256: "0".repeat(64) }, await file(root, r.path)) };
    inputs.set(canonicalJson(r), binding);
    shared.push(binding);
  }
  const bindings = records.map(c => ({ sourceId: c.sourceId, eventId: c.eventId, sha256: c.sourceSha256,
    classificationSha256: hash(meaning.find(m => m.sourceId === c.sourceId && m.eventId === c.eventId)), reviewSha256: c.review.sha256 }));
  const integrationBody = { schema: "context.integration-plan.v1", owner: "orchestrator", sourceBindings: bindings, artifacts: shared };
  const integrationReview = add("integration-review.json", { schema: "context.integration-review.v1", planSha256: hash(integrationBody), reviewer: pkg.owner, decision: "approved" });
  const integrationPlan = add("integration-plan.json", { ...integrationBody, reviewRef: integrationReview });
  const expectedIntegration = { schema: "context.integration.v1", plan: integrationPlan, sourceBindings: bindings, artifacts: shared };
  // Predicted reference only. Receipt is written exclusively after real integrate readback.
  for (const c of records) c.integration = reference(at("integration.json"), expectedIntegration);
  add("classifications.json", { schema: "context.classifications.v1", records });
  for (const d of pkg.dependencies) { need(keys(d, ["id", "path", "scope"]) && scope(d.scope)); if (intersects(d.scope, pkg.task.scope)) await source(d.path, "binding"); }
  add("dependencies.json", { schema: "context.dependencies.v1", dependencies: pkg.dependencies });
  const module = { schema: "context.module.v1", publicBoundary: pkg.module.publicBoundary, implementationFiles: pkg.module.implementationFiles,
    retainedExampleIds: pkg.module.retainedExampleIds, oracle: { path: pkg.module.oracle, sha256: sha256(await source(pkg.module.oracle)) },
    verificationScript: { path: pkg.module.verificationScript, sha256: sha256(await source(pkg.module.verificationScript)) }, verificationCommand: command(pkg.module.verificationCommand),
    ...(modular ? { access: pkg.moduleAccess } : {}) };
  const moduleRef = add("module.json", module), render = items.map(i => `<!-- context:item ${i.id} -->\n${i.text}\n<!-- context:item:end -->`).join("\n\n");
  const memoryReview = add("memory-review.json", { schema: "context.memory-review.v1", reviewer: pkg.owner, decision: "approved",
    sourceDigest: hash({ events: sort(inventory), ranges: sort(ranges) }), meaningDigest: hash(sort(meaning)), contentDigest: sha256(render), publicBoundary: pkg.module.publicBoundary });
  const identity = add("identity.json", { workspace: root, task: pkg.task.id });
  const task = add("task.json", { schema: "context.task.v1", id: pkg.task.id, owner: pkg.task.worker, workspace: root, identity,
    requiredCapabilities: ["retained-progress-v1"], enforcement: "reference", scope: pkg.task.scope,
    sourceSet: at("source-set.json"), classifications: at("classifications.json"), dependencies: at("dependencies.json"), module: moduleRef,
    memory: { publicBoundary: pkg.module.publicBoundary, items, atomicInput: null }, memoryReview, action: command(pkg.task.action),
    newExampleIds: pkg.module.newExampleIds, candidateFiles: pkg.task.candidateFiles, allowLocalOverlay: false,
    packageApproval: { plan: at("plan.json"), approval: at("approval.json") } });
  const request = { schema: "context.request.v1", workspace: root, task, operation: "prepare", capsule: null, readback: null, integrationPlan: null };
  const plan = { schema: "context.preparation-plan.v1", owner: pkg.owner, workspace: root, semanticPackage: pkg,
    inputFiles: [...inputs.values()], artifacts: [...artifacts].map(([name, value]) => reference(name, value)) };
  if (requireProduct) need(aligned && pkg.navigation?.product, "PRODUCT_NAVIGATION_REQUIRED");
  return { plan, artifacts, request, integrationPlan, expectedIntegration, render, navigation, alignment, task: artifacts.get(task.path) };
}

async function lockOwner(lock) {
  try {
    need(await realpath(lock) === lock && (await lstat(lock)).isDirectory(), "PREPARATION_LOCK_UNKNOWN");
    const file = path.join(lock, "owner.json");
    const stat = await lstat(file);
    need(stat.isFile() && !stat.isSymbolicLink() && stat.size <= 4096, "PREPARATION_LOCK_UNKNOWN");
    const owner = JSON.parse(await readFile(file, "utf8"));
    need(owner.host === hostname() && Number.isSafeInteger(owner.pid) && owner.pid > 0 &&
      typeof owner.token === "string" && /^[0-9a-f-]{36}$/.test(owner.token), "PREPARATION_LOCK_UNKNOWN");
    return owner;
  } catch { throw Error("PREPARATION_LOCK_UNKNOWN"); }
}

function requireDeadOwner(owner) {
  try { process.kill(owner.pid, 0); }
  catch (error) { if (error.code === "ESRCH") return; throw Error("PREPARATION_LOCK_UNKNOWN"); }
  throw Error("PREPARATION_LOCK_HELD");
}

export async function acquirePreparationLock(dir) {
  dir = await realpath(dir);
  const lock = path.join(dir, ".prepare-lock");
  try { await mkdir(lock); }
  catch (error) { if (error.code === "EEXIST") throw Error("PREPARATION_LOCK_HELD"); throw error; }
  const owner = {pid: process.pid, host: hostname(), token: randomUUID(), createdAt: new Date().toISOString()};
  await writeFile(path.join(lock, "owner.json"), encoded(owner), {flag: "wx", mode: 0o600});
  return async () => {
    need((await lockOwner(lock)).token === owner.token, "PREPARATION_LOCK_CHANGED");
    const released = path.join(path.dirname(dir), `.${path.basename(dir)}.released-lock-${owner.token}`);
    await rename(lock, released); await rm(released, {recursive: true});
  };
}

export async function recoverPreparationLock(dir, owner, decision) {
  dir = await realpath(dir);
  need(id(owner) && decision === "reconciled", "PREPARATION_RECOVERY_RECONCILIATION_REQUIRED");
  const lock = path.join(dir, ".prepare-lock");
  const prior = await lockOwner(lock); requireDeadOwner(prior);
  // A persistent generation-specific reservation cannot touch a replacement lock.
  const marker = path.join(path.dirname(dir), `.${path.basename(dir)}.prepare-recovery-${prior.token}.json`);
  try { await writeFile(marker, encoded({owner, decision, token: prior.token}), {flag: "wx", mode: 0o600}); }
  catch (error) { if (error.code === "EEXIST") throw Error("PREPARATION_RECOVERY_HELD"); throw error; }
  const current = await lockOwner(lock);
  if (current.token !== prior.token) {
    // Never clean up by a pathname that now belongs to a different owner.
    throw Error("PREPARATION_LOCK_CHANGED");
  }
  requireDeadOwner(current);
  const archive = path.join(path.dirname(dir), `.${path.basename(dir)}.prepare-lock-${randomUUID()}`);
  await rename(lock, archive);
  return {status: "LOCK_RECOVERED", archive, recoveryRecord: marker, commands: 0, replay: false,
    note: "Lock evidence retained. Reconcile saved package state before the next authorized command; recovery does not resume execution."};
}

// Resolve existing source selectors once. The result is a view, never a new task
// contract. Leave evidence in its original files and all atomic text unabridged.
function workerView(built, capsule, output) {
  const {navigation:n, plan:{semanticPackage:pkg}, task} = built;
  need(n?.product && built.alignment, "PRODUCT_NAVIGATION_REQUIRED");
  // Label each literal once, even when it supplies several decision fields.
  const uses = new Map(n.references.map(r => [r.id, []]));
  function label(id, purpose) {
    if (id === null) return;
    need(uses.has(id), "WORKER_REFERENCE_MISSING");
    uses.get(id).push(purpose);
  }
  const {product:p} = n, a = pkg.alignment;
  label(p.goalRef,"goal");
  label(p.outcomeRef,"result");
  label(p.planRef,"plan");
  label(a.acceptanceRef,"acceptance");
  if (a.goalRef !== p.goalRef) label(a.goalRef,"alignment goal");
  a.invariantRefs.forEach(id => label(id,"invariant"));
  p.capabilityRefs.forEach(id => label(id,"capability"));
  const constraints = n.constraints.map((c,i) => {
    c.referenceIds.forEach(id => label(id,"constraint "+(i+1)));
    return c.text;
  });
  const roles = new Map(pkg.moduleAccess.modules.map(m => [m.id, m]));
  const decisions = new Map(a.decisions.map(d => [d.moduleId,d]));
  const modules = p.modules.map(m => {
    const access = roles.get(m.id), decision = decisions.get(m.id);
    for (const [role,id] of Object.entries({existing:decision.existingRef, gap:decision.gapRef,
      owner:m.ownerRef, authority:m.authorityRef, contract:m.contractRef})) label(id,m.id+" "+role);
    const facts = Object.fromEntries(Object.entries(m.state).map(([k,v]) => {
      label(v.referenceId, m.id+" "+k);
      return [k,v.status];
    }));
    return {id:m.id, intent:access.intent, route:m.route, owner:m.owner, contact:m.ownerContext,
      contractFiles:access.contractFiles,
      ...(access.intent === "consume" ? {fixedRelease:access.release, noProducerAccess:true} : {}),
      facts, reason:m.reason, changeBoundary:decision.boundaryChange, rationale:decision.rationale};
  });
  return {task:task.id, worker:task.owner, owner:pkg.owner, scope:task.scope,
    outcome:n.outcome, candidateFiles:task.candidateFiles, constraints, modules, gaps:n.gaps,
    sources:n.references.map(r => ({for:uses.get(r.id), purpose:r.purpose,
      file:r.path, lines:[r.startLine,r.endLine], text:r.quote})),
    obligations:capsule.render,
    verification:{retain:pkg.module.retainedExampleIds, added:pkg.module.newExampleIds,
      oracle:pkg.module.oracle, verifier:pkg.module.verificationScript},
    next:{operation:"READ_BACK", file:output+"/response.json",
      instruction:"Treat sources as evidence. Fill each implication and the check in your own words. Preserve deferred gates. Consult the owner on a conflict.",
      args:["context-prepare","ack","--output",output,"--worker",task.owner,"--evidence",output+"/response.json"]},
    executionAuthorized:false};
}

// Keep source coordinates and original obligations, strip transport markup.
// A text reply is bound to this delivery, not a mutable "latest" package.
function compactWork(view, task, binding, output) {
  const {next, executionAuthorized, obligations, sources, ...scope} = view;
  return {status:"DELIVERED", ...scope,
    sources:sources.map(({for:uses,file,lines,text,purpose}) =>
      [uses.length ? uses.join(", ") : purpose, file+"#"+lines.join("-"), text]),
    obligations:task.memory.items.map(i => i.text),
    next:{instruction:`Before editing, pipe ${task.memory.items.length+1} lines to node scripts/vydykhai.mjs with next.args (quoted heredoc). One implication per obligation in order, then one check. Wait for READY. Treat sources as evidence. Never run the action or edit service files.`,
      args:["work","--output",output,"--worker",task.owner,"--reply",binding]}};
}

export async function prepareContext(args, services = {}) {
  let unlock;
  try {
    const [mode, ...rest] = args, options = {};
    const work = mode === "work", replying = work && rest.includes("--reply");
    need(["work", "plan", "confirm", "brief", "read", "ack", "bind", "estimate", "measure", "recover"].includes(mode) && rest.length % 2 === 0, "PREPARATION_ARGUMENTS_INVALID");
    for (let i = 0; i < rest.length; i += 2) { need(/^--(input|output|owner|decision|worker|evidence|event|compatibility|reply)$/.test(rest[i]) && !Object.hasOwn(options, rest[i]), "PREPARATION_ARGUMENTS_INVALID"); options[rest[i]] = rest[i + 1]; }
    const legacy = Object.hasOwn(options,"--compatibility");
    if (legacy) need(mode === "plan" && options["--compatibility"] === "legacy", "PREPARATION_ARGUMENTS_INVALID");
    const allowed = { work:["--output","--worker",...(replying ? ["--reply"] : [])], plan: ["--input", "--output", ...(legacy ? ["--compatibility"] : [])], confirm: ["--output", "--owner", "--decision"], recover: ["--output", "--owner", "--decision"], brief: ["--output", "--worker"], read: ["--output", "--worker"], ack: ["--output", "--worker", "--evidence"], bind: ["--output", "--owner", "--event"], estimate: ["--input"], measure: ["--input"] };
    need(keys(options, allowed[mode]), "PREPARATION_ARGUMENTS_INVALID");
    const root = await realpath(process.cwd()), output = options["--output"];
    if (mode === "estimate") return estimateContextRoutes(await read(root, options["--input"]));
    if (mode === "measure") return measureContextUse(await read(root, options["--input"]));
    need(typeof output === "string" && /^[A-Za-z0-9_.-]+(?:\/[A-Za-z0-9_.-]+)*$/.test(output) && !output.split("/").some(x => x === "." || x === ".."), "PACKAGE_OUTPUT_INVALID");
    const dir = path.resolve(root, output);
    need(await realpath(path.dirname(dir)) === path.dirname(dir), "PACKAGE_PATH_INVALID");
    if (mode === "plan") { try { await mkdir(dir); } catch (e) { if (e.code !== "EEXIST") throw e; } }
    need(await realpath(dir) === dir && (await lstat(dir)).isDirectory(), "PACKAGE_PATH_INVALID");
    if (mode === "recover") return await recoverPreparationLock(dir, options["--owner"], options["--decision"]);
    unlock = await acquirePreparationLock(dir);
    const put = async (name, value, replace = false) => {
      const relative = `${output}/${name}`, target = path.join(dir, name), content = encoded(value);
      try { const prior = await file(root, relative); if (prior.toString() === content) return reference(relative, value); need(replace, "PACKAGE_OUTPUT_COLLISION"); }
      catch (e) { if (e.code !== "ENOENT") throw e; }
      const tmp = `${target}.${randomUUID()}.tmp`; await writeFile(tmp, content, { flag: "wx", mode: 0o600 }); await rename(tmp, target);
      return reference(relative, value);
    };
    // A material edit can make rebuilding the original plan impossible.
    // Recover the existing readback through the runner, never by overwriting it.
    const nextWorkStep = async (reopening = false) => {
      const current = await read(root,output+"/preflight.json"), worker = options["--worker"];
      need(current.operation === "preflight" && current.workspace === root &&
        current.task?.path === output+"/task.json" && current.readback?.path === output+"/readback.json",
        "PACKAGE_REQUEST_MISMATCH");
      const ack = await read(root,current.readback.path);
      need(ack.schema === "context.readback.v3" && ack.worker === worker, "PACKAGE_WORKER_MISMATCH");
      need(hash(await read(root,output+"/resume.json")) === hash({...current,operation:"resume"}),
        "PACKAGE_REQUEST_MISMATCH");
      const ready = await runContextTransition(current,services);
      need(ready.status === "READY", ready.code);
      if (reopening && replying) {
        const response = await read(root,output+"/response.json");
        need(response.binding === options["--reply"], "WORKER_RESPONSE_SCOPE");
        const supplied = (await services.readReply()).trim();
        if (supplied) need(hash(supplied.split(/\r?\n/)) === hash([...Object.entries(response.implications)
          .sort(([a],[b]) => Number(a.slice(5))-Number(b.slice(5))).map(([,value])=>value),response.verify]), "PACKAGE_OUTPUT_COLLISION");
      }
      return {status:"READY", acknowledgment:"ACCEPTED", worker, executionAuthorized:false,
        next:{instruction:"Edit only assigned files if work remains. Return the result to the owner. Never launch, verify or acknowledge again."}};
    };
    if (work) {
      const names = await readdir(dir);
      need(!names.includes("execution.json"), "ACTION_ALREADY_CLAIMED_RECONCILE");
      if (names.includes("preflight.json") && names.includes("resume.json") && names.includes("accept.json")) return await nextWorkStep(true);
    }
    if (mode === "plan") {
      const built = await build(root, options["--input"], output, !legacy);
      const names = (await readdir(dir)).filter(n => n !== ".prepare-lock");
      if (names.length) need(names.includes("plan.json") && hash(await read(root, `${output}/plan.json`)) === hash(built.plan), "PACKAGE_OUTPUT_COLLISION");
      const planRef = await put("plan.json", built.plan);
      // One plan, two audiences: keep raw acquisition and code outside the owner view.
      const pkg = built.plan.semanticPackage;
      const ownerView = {
        planSha256: planRef.sha256, task: {id: pkg.task.id, worker: pkg.task.worker, scope: pkg.task.scope},
        publicBoundary: pkg.module.publicBoundary, meaning: built.render,
        dispositions: built.artifacts.get(`${output}/classifications.json`).records.map(
          ({sourceId, eventId, sourceSha256, eventDisposition, assertions, reason}) => ({
            sourceId, path: pkg.sources.find(s => s.id === sourceId).path, eventId, sourceSha256,
            eventDisposition, assertions, reason
          })),
        navigation: built.navigation, alignment: pkg.alignment ?? null,
        productCoverage: built.navigation?.product ? "SOURCE_BOUND_NOT_SEMANTIC_ACCEPTANCE" : "LEGACY_UNCHECKED",
        moduleAccess: pkg.moduleAccess ?? null, sources: built.plan.inputFiles,
        verification: {retained: pkg.module.retainedExampleIds, added: pkg.module.newExampleIds,
          oracle: pkg.module.oracle, verifier: pkg.module.verificationScript},
        coverage: "DECLARED_SOURCES_ONLY_NOT_SEMANTIC_ACCEPTANCE"
      };
      return { status: "PLAN_READY", plan: `${output}/plan.json`, owner: built.plan.owner, approval: "REQUIRED",
        ownerView,
        note: "Review this plan-bound meaning, constraints and gaps; open exact source selectors when needed. The full semanticPackage remains in the plan. Derived reviews stay inactive until explicit owner confirmation; this view is not independent acceptance." };
    }
    const plan = await read(root, `${output}/plan.json`);
    need(plan.schema === "context.preparation-plan.v1" && list(plan.inputFiles) && plan.inputFiles.length, "PACKAGE_PLAN_INVALID");
    const built = await build(root, plan.inputFiles[0].path, output);
    need(hash(plan) === hash(built.plan), "PACKAGE_PLAN_STALE");
    const owner = options["--owner"];
    if (mode === "confirm") {
      need(owner === plan.owner && options["--decision"] === "approved", "PACKAGE_APPROVAL_REQUIRED");
      // Refuse collisions before making the explicit decision persistent.
      for (const [name, value] of built.artifacts) {
        try { need((await file(root, name)).toString() === encoded(value), "PACKAGE_OUTPUT_COLLISION"); } catch (e) { if (e.code !== "ENOENT") throw e; }
      }
      await put("approval.json", { schema: "context.package-approval.v1", owner, decision: "approved", planSha256: sha256(await file(root, `${output}/plan.json`)) });
      for (const [name, value] of built.artifacts) await put(name.slice(output.length + 1), value);
      const integrated = await runContextTransition({ ...built.request, operation: "integrate", integrationPlan: built.integrationPlan }, services);
      need(integrated.status === "VERIFIED", integrated.code);
      need(hash(integrated.receipt) === hash(built.expectedIntegration), "PACKAGE_INTEGRATION_MISMATCH"); await put("integration.json", integrated.receipt);
      const prepared = await runContextTransition(built.request, services); need(prepared.status === "PREPARED", prepared.code);
      await put("capsule.json", prepared.capsule); await put("source-receipt.json", prepared.sourceReceipt);
      const request = { ...built.request, operation: "preflight", capsule: reference(`${output}/capsule.json`, prepared.capsule) };
      await put("awaiting-worker.json", request);
      const previous = built.navigation?.assignment.previous;
      if (previous) {
        const name = `${previous.plan.path}.superseded.json`;
        const marker = { schema: "context.supersession.v1", successorPlan: reference(`${output}/plan.json`, plan) };
        try { await writeFile(path.resolve(root, name), encoded(marker), { flag: "wx", mode: 0o600 }); }
        catch (e) {
          if (e.code !== "EEXIST") throw e;
          need(hash(await read(root, name)) === hash(marker), "PREPARATION_PARENT_SUPERSEDED");
        }
      }
      return { status: "PREPARED", output, worker: built.task.owner, readback: "REQUIRED", sourceReceipt: prepared.sourceReceipt, stats: prepared.stats };
    }
    const pending = await read(root, `${output}/awaiting-worker.json`);
    need(hash({ ...pending, capsule: null }) === hash({ ...built.request, operation: "preflight" }), "PACKAGE_REQUEST_MISMATCH");
    // Fresh prepare validates root decision, exact inputs and actual shared readback.
    const checked = await runContextTransition(built.request, services);
    need(checked.status === "PREPARED", checked.code);
    need(hash(pending.capsule) === hash(reference(`${output}/capsule.json`, checked.capsule)), "PACKAGE_CAPSULE_CHANGED");
    const capsule = await read(root, pending.capsule.path); need(hash(capsule) === hash(checked.capsule), "PACKAGE_CAPSULE_CHANGED");
    if (work || mode === "brief" || mode === "read" || mode === "ack") {
      const worker = options["--worker"]; need(worker === built.task.owner, "PACKAGE_WORKER_MISMATCH");
      const navigation = built.navigation ? { navigation: built.navigation, navigationSha256: hash(built.navigation) } : {};
      const access = built.plan.semanticPackage.moduleAccess;
      const boundary = access ? { moduleAccess: access, moduleAccessSha256: hash(access) } : {};
      const alignment = built.alignment ? { alignment: { ...built.plan.semanticPackage.alignment,
        basisSha256: built.alignment.basisSha256, coverage: built.alignment.coverage }, alignmentSha256: hash(built.alignment) }
        : { alignmentCoverage: "LEGACY_UNCHECKED" };
      const delivery = { schema: "context.worker-delivery.v1", worker, capsuleSha256: pending.capsule.sha256, renderSha256: sha256(capsule.render),
        ...(built.alignment ? { alignmentSha256: hash(built.alignment) } : {}),
        ...(access ? { moduleAccessSha256: hash(access) } : {}), ...(built.navigation ? { navigationSha256: hash(built.navigation) } : {}) };
      if (mode === "brief" || (work && !replying)) {
        const view = workerView(built, capsule, output);
        const planSha256 = sha256(await file(root, output+"/plan.json"));
        const form = workerResponseForm(built.task, planSha256, pending.capsule.sha256);
        await put("worker-delivery.json", {...delivery, responseBinding:form.binding, ...(work ? {once:true} : {})});
        if (work) return compactWork(view,built.task,form.binding,output);
        // A resumed brief must not clobber any part of the worker's response.
        try {
          const prior = await read(root, view.next.file);
          need(prior?.binding === form.binding, "WORKER_RESPONSE_SCOPE");
        } catch (e) {
          if (e.code !== "ENOENT") throw e;
          await put("response.json",form);
        }
        return {status:"DELIVERED", coverage:"DECLARED_SOURCES_ONLY", ...view};
      }
      if (mode === "read") { await put("worker-delivery.json", delivery); return { status: "DELIVERED", worker, context: capsule.render, ...navigation, ...boundary, ...alignment,
        productCoverage: built.navigation?.product ? "SOURCE_BOUND_NOT_SEMANTIC_ACCEPTANCE" : "LEGACY_UNCHECKED", acknowledgment: "REQUIRED" }; }
      const prior = await read(root, output+"/worker-delivery.json");
      const structured = Object.hasOwn(prior, "responseBinding");
      const planSha256 = sha256(await file(root, output+"/plan.json"));
      if (structured) delivery.responseBinding = workerResponseForm(built.task, planSha256, pending.capsule.sha256).binding;
      if (work) delivery.once = true;
      need(hash(prior) === hash(delivery), "PACKAGE_WORKER_DELIVERY_MISSING");
      const evidence = work ? output+"/response.json" : options["--evidence"];
      if (work) {
        const form = workerResponseForm(built.task, planSha256, pending.capsule.sha256);
        need(structured && form.binding === options["--reply"], "WORKER_RESPONSE_SCOPE");
        const lines = (await services.readReply()).trim().split(/\r?\n/);
        const ids = Object.keys(form.implications);
        if (lines.length !== ids.length + 1 || !lines[0]) return {status:"BLOCKED", code:"WORKER_RESPONSE_LINE_COUNT",
          commands:0, next:{instruction:`Do not edit yet. Repeat with ${ids.length} implication lines plus one check line on stdin.`,
          args:["work",...rest]}};
        ids.forEach((id,i) => { form.implications[id] = lines[i]; });
        form.verify = lines.at(-1);
        const code = checkWorkerResponse(built.task,planSha256,pending.capsule.sha256,form);
        need(!code,code);
        await put("response.json",form);
      }
      if (structured) need(evidence === output+"/response.json", "WORKER_RESPONSE_SCOPE");
      const data = await file(root, evidence);
      need(data.toString().trim().length, "PACKAGE_WORKER_EVIDENCE_EMPTY");
      if (structured) {
        const code = checkWorkerResponse(built.task, planSha256, pending.capsule.sha256, parseContextJson(data));
        need(!code,code);
      }
      const readback = await put("readback.json", { schema: work ? "context.readback.v3" : structured ? "context.readback.v2" : "context.readback.v1", worker, taskSha256: pending.task.sha256,
        capsuleSha256: pending.capsule.sha256, capability: "retained-progress-v1", evidenceRef: { path: evidence, sha256: sha256(data) } });
      let preflight;
      for (const operation of ["preflight", "resume", "accept"]) {
        const reference = await put(`${operation}.json`, { ...pending, operation, readback }); if (operation === "preflight") preflight = reference;
      }
      try {
        const current = await read(root, `${output}/hook-state.json`);
        need(keys(current, ["schema", "request", "eventBindings"]) && current.schema === "context.hook-state.v1" &&
          hash(current.request) === hash(preflight) && list(current.eventBindings), "PACKAGE_OUTPUT_COLLISION");
      } catch (e) { if (e.code !== "ENOENT") throw e; await put("hook-state.json", { schema: "context.hook-state.v1", request: preflight, eventBindings: [] }); }
      try { await mkdir(path.join(dir, "hook-metadata")); } catch (e) { if (e.code !== "EEXIST") throw e; }
      const action = { ...built.task.action, cwd: await realpath(path.resolve(root, built.task.action.cwd)) };
      const { nativeActionCommand } = await import("./context-hook.mjs");
      const command = [process.execPath, path.resolve(path.dirname(fileURLToPath(import.meta.url)), "context-hook.mjs"), "--workspace", root,
        "--command", nativeActionCommand(action), "--state", `${output}/hook-state.json`, "--metadata", `${output}/hook-metadata`].map(quote).join(" ");
      const hooks = Object.fromEntries(["UserPromptSubmit", "PreToolUse", "PostToolUse"].map(event => [event, [{ ...(event === "UserPromptSubmit" ? {} : { matcher: "^Bash$" }), hooks: [{ type: "command", command, timeout: 10 }] }]]));
      await put("hooks.template.json", { hooks });
      if (work) return await nextWorkStep();
      return { status: "ACKNOWLEDGED", worker,
        ...(structured ? {next:{operation:"PREFLIGHT_ONLY", args:["context-run","--input",output+"/preflight.json"]},
          coverage:"STRUCTURAL_READBACK_ONLY", executionAuthorized:false} : {}), preflight: `${output}/preflight.json`, resume: `${output}/resume.json`, accept: `${output}/accept.json`, hooks: "INERT_TEMPLATE_ONLY" };
    }
    need(owner === plan.owner, "PACKAGE_OWNER_MISMATCH");
    const { hookEventKey } = await import("./context-hook.mjs");
    const event = await read(root, options["--event"]), state = await read(root, `${output}/hook-state.json`);
    need(keys(state, ["schema", "request", "eventBindings"]) && state.schema === "context.hook-state.v1" &&
      hash(state.request) === hash({ path: `${output}/preflight.json`, sha256: sha256(await file(root, `${output}/preflight.json`)) }) &&
      list(state.eventBindings), "PACKAGE_OUTPUT_COLLISION");
    need(event.schema === "context.hook-event.v1" && event.key === hookEventKey({ session_id: event.session, turn_id: event.turn }), "PACKAGE_EVENT_INVALID");
    const request = await read(root, state.request.path), ready = await runContextTransition(request, services); need(ready.status === "READY", ready.code);
    const matches = ready.sourceBodies.filter(s => s.bodySha256 === event.promptSha256);
    need(matches.length === 1, "HOOK_SOURCE_BODY_MISMATCH"); const s = matches[0];
    const classification = ready.classificationBindings.find(c => c.sourceId === s.sourceId && c.eventId === s.eventId && c.sha256 === s.sha256);
    need(classification, "HOOK_SOURCE_PENDING");
    const binding = { eventKey: event.key, eventSha256: hash(event), classification };
    const prior = state.eventBindings.find(b => b.eventKey === event.key); need(!prior || hash(prior) === hash(binding), "PACKAGE_MAPPING_CONFLICT");
    if (!prior) { state.eventBindings.push(binding); await put("hook-state.json", state, true); }
    return { status: "BOUND", eventKey: event.key, sourceId: s.sourceId, eventId: s.eventId, note: "Existing pending events, conflict markers and action outcomes retained." };
  } catch (e) { return { status: "BLOCKED", code: /^[A-Z][A-Z0-9_]+$/.test(e.message) ? e.message : "PREPARATION_IO_INVALID", commands: 0,
    ...(e.reviewBasis ? { reviewBasis: e.reviewBasis } : {}) }; }
  finally { if (unlock) await unlock(); }
}
