// Read-only candidate retrieval. Structural success never grants task admission.
import {createHash} from "node:crypto";
import {readMemoryGraph} from "./memory-storage.mjs";
import {section, tableRows, bulletFields} from "./artifact-markdown.mjs";

const protectedGap = id => id + ": protected evidence requires its authorized retrieval boundary";
export function onlyAccessGaps(route, pointers) {
  if (route.status!=="NEEDS_DISCOVERY" || !route.gaps?.length) return false;
  const allowed=new Set(pointers.map(protectedGap));
  return route.gaps.every(g=>allowed.has(g));
}
const ids = value => value?.match(/(?:ENT|MEM)-[A-Za-z0-9_-]+/g) || [];
const normalize = value => value.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
const matches = (request, alias) => alias && ` ${request} `.includes(` ${alias} `);
const termsOf = text => new Set(normalize(text).replaceAll("ё", "е").split(" ")
  .map(word => word.replace(/^([а-я]{4,}?)(?:иями|ами|ями|ого|ему|ому|ыми|ими|ую|ые|ый|ий|ая|ой|ом|ое|ие|ии|ием|ию|ия|иях|ях|ах|ам|ов|ей|(?:ть|ли|ет|ит|ют|ят)(?:ся|сь)?|[аеиоуыюя])$/, "$1"))
  .map(word => word.replace(/ь$/, ""))
  .filter(word => word.length >= 3));

// Compare all public boundaries. A well-documented operation must not win by default.
function describedBoundary(anchors, routes, terms, kinds, children) {
  const fields = new Map(anchors.map(([id,,name,scope]) => [id, [name, scope]]));
  for (const [from,rel,,condition] of routes) {
    if (["produces","consumes","depends-on"].includes(rel)) fields.get(from)?.push(condition);
  }
  const scores = [];
  for (const [id, parts] of fields) {
    const hits = [...termsOf(parts.join(" "))].filter(w => w.length >= 4 && terms.has(w));
    if (hits.length >= 2) scores.push({id,hits});
  }
  scores.sort((a,b) => b.hits.length - a.hits.length);
  const [best, next] = scores;
  if (!best) return;
  if (best.hits.length === next?.hits.length) {
    const tied = scores.filter(s => s.hits.length === best.hits.length).map(s => s.id);
    const peers = tied.every(id => kinds.get(id) === "OPERATION");
    if (!peers && !tied.every(id => ["JOURNEY","CAPABILITY"].includes(kinds.get(id)))) return;
    const paths = tied.map(id => {
      const seen = new Set([id]);
      for (const parent of seen) for (const [child] of children.get(parent) || []) seen.add(child);
      return seen;
    });
    const common = anchors.filter(([id,kind]) => kind === "OPERATION" &&
      (peers ? tied.includes(id) : paths.every(p => p.has(id))));
    if (common.length === 1) return {anchor:common[0], hits:best.hits.length, tied};
    // Expose an actual transfer shared by all alternatives, never a preferred branch.
    if (!common.length) return;
    const handoffs = new Map();
    for (const [from,rel,to] of routes) {
      if (kinds.get(to) !== "CONTRACT" || !["produces","consumes"].includes(rel) ||
          !common.some(([id]) => id === from)) continue;
      if (!handoffs.has(to)) handoffs.set(to, {produces:new Set(),consumes:new Set()});
      handoffs.get(to)[rel].add(from);
    }
    const shared = [...handoffs].filter(([,h]) => h.produces.size && h.consumes.size &&
      new Set([...h.produces,...h.consumes]).size === common.length);
    if (shared.length !== 1) return;
    return {anchor:anchors.find(a => a[0] === shared[0][0]), hits:best.hits.length, tied,
      alternatives:common.map(a => a[0])};
  }
  return {anchor:anchors.find(a => a[0] === best.id), hits:best.hits.length};
}
const validExplicitScope = scope => Array.isArray(scope) && scope.length > 0 &&
  new Set(scope).size === scope.length &&
  [...scope].every(id => typeof id === "string" && /^ENT-[A-Za-z0-9_-]+$/.test(id));
const current = node => !["SUPERSEDED", "RETIRED", "DORMANT"].includes(node.status);
const parseRelations = fields => (fields.get("Relations") || "").split(/\s*;\s*/).map(value =>
  ({kind:value.match(/^([a-z-]+)\s*(?:->|\u2192)/)?.[1], targets:ids(value)}));
const headings = ["## Anchor Index", "## Entity Routes", "## Current Memory Nodes",
  "## Source Coverage Ledger", "## Pending Memory Events", "## Live Retrieval Probes", "## Legacy Source Map"];
const rows = (content, heading, header) => tableRows(section(content, heading,
  headings.slice(headings.indexOf(heading) + 1), {stopAtPeerHeading: heading === "## Pending Memory Events"}), header);
const base = {semanticTruth: "NOT_VERIFIED", admission: "NOT_GRANTED", coverageBasis: "DECLARED_GRAPH_ONLY"};

function parseNodes(content) {
  return section(content, "## Current Memory Nodes", ["## Source Coverage Ledger"])
    .split(/^### /m).slice(1).map(record => {
      const [heading, ...lines] = record.split(/\r?\n/);
      const {fields, duplicates} = bulletFields(lines);
      const [type, status] = (fields.get("Type / status") || "").split(/\s*\/\s*/);
      return {id: heading.match(/^(MEM-[A-Za-z0-9_-]+)/)?.[1], type:type.toUpperCase(), status, fields, duplicates,
        about:ids(fields.get("About")), relations:parseRelations(fields)};
    });
}

// CLI only. Never expose a partial list as a normal worker packet.
function obligationPage(packet, request, scope, cursor, limit) {
  const {items, ...header} = packet;
  const digest = createHash("sha256").update(JSON.stringify([request, scope, packet])).digest("hex");
  const continuation = {...base, graphSha256:header.graphSha256, watermark:header.watermark};
  const pages = [];
  let page, bytes;
  for (const [offset,item] of items.entries()) {
    const size = Buffer.byteLength(JSON.stringify(item));
    if (!page || bytes + size + 1 > limit) {
      page = {...(offset ? continuation : header), status:"NEEDS_DISCOVERY", reason:"RECALL_PACKET_TOO_LARGE",
        page:{digest, offset, total:items.length, items:[], next:digest + ":" + items.length}};
      pages.push(page);
      bytes = Buffer.byteLength(JSON.stringify(page));
    }
    bytes += size + (page.page.items.length ? 1 : 0);
    page.page.items.push(item);
    if (bytes > limit) return;
  }
  for (const [i,p] of pages.entries()) {
    p.page.next = pages[i+1] ? digest + ":" + pages[i+1].page.offset : null;
    if (cursor === (i ? digest + ":" + p.page.offset : "")) return p;
  }
}

// One parse per audit. The snapshot never leaves this call or survives a write.
function parseSnapshot(content) {
  const anchors = rows(content, headings[0], /^ID$/i);
  const routes = rows(content, headings[1], /^From$/i);
  const nodes = parseNodes(content);
  const pending = rows(content, headings[4], /^Event$/i);
  return {anchors,routes,nodes,pending};
}

export function deriveMemoryRoute(content, request, options = {}) {
  return recall(content,request,options);
}

function recall(content, request, {maxBytes = 65536, scope: explicitScope, cursor, impact = false}, snapshot) {
  if (typeof impact !== "boolean" || typeof content !== "string" || typeof request !== "string" || !request.trim() ||
      !Number.isSafeInteger(maxBytes) || maxBytes <= 0 ||
      (explicitScope !== undefined && !validExplicitScope(explicitScope))) {
    return {...base, status: "BLOCKED", code: "MEMORY_RECALL_INPUT_INVALID"};
  }
  if (!content.includes("<!-- vydykhai:project-memory-graph v4 -->")) {
    return {...base, status: "NEEDS_DISCOVERY", reason: "GRAPH_V4_ROUTE_REQUIRED"};
  }
  const {anchors,routes,nodes,pending} = snapshot ?? parseSnapshot(content);
  const counts = [["anchors", anchors.length], ["routes", routes.length], ["nodes", nodes.length]];
  if (headings.some(h => !content.includes(h)) || counts.some(([key, count]) =>
    Number(content.match(new RegExp(`^Declared ${key}:\\s*(\\d+)\\s*$`, "m"))?.[1]) !== count) ||
    anchors.some(a => a.length !== 6) || routes.some(r => r.length !== 5) ||
    pending.some(r => r.length !== 8 || !["PENDING", "INTEGRATED", "NEEDS_HUMAN"].includes(r[7])) ||
    nodes.some(n => !n.id || n.duplicates.length || !n.type || !n.status)) {
    return {...base, status: "BLOCKED", code: "MEMORY_GRAPH_INVALID"};
  }
  const nodeById = new Map(nodes.map(n => [n.id,n]));
  const active = nodes.filter(current);
  const anchorById = new Map(anchors.map(a => [a[0],a]));
  const explicitRoots = explicitScope && new Set(explicitScope);
  if (explicitScope?.some(id => !anchorById.has(id))) {
    return {...base, status: "BLOCKED", code: "MEMORY_RECALL_SCOPE_UNKNOWN"};
  }
  const identity = {graphSha256: createHash("sha256").update(content).digest("hex"),
    watermark: content.match(/^Watermark:[ \t]*(.*)$/m)?.[1]?.trim() || null};
  // An explicit preservation clause is a constraint, never by itself
  // a reason to start changing that receiver. Keep the original for recall.
  const original = normalize(request);
  const preserve = [];
  const query = !impact ? original : normalize(request.replace(
    /(?<![\p{L}\p{N}])(?:не\s+(?:меняй(?:те)?|изменяй(?:те)?|трогай(?:те)?)|сохрани(?:те)?|do not change|don't change|preserve|leave unchanged)(?![\p{L}\p{N}])[^.!?;\n]*?(?=$|[.!?;\n]|,?\s+(?:но|а|but)\s)/giu,
    clause => { preserve.push(clause.trim()); return " "; }));

  // Literal return conditions supplement entity aliases; they do not prove semantic applicability.
  const triggered = active.filter(n => n.type === "COMMITMENT" &&
    typeof n.fields.get("Recall when") === "string" &&
    !/^(?:NOT_REQUIRED|none)$/i.test(n.fields.get("Recall when").trim()) &&
    matches(original, normalize(n.fields.get("Recall when"))));
  const triggerAnchors = new Set(triggered.flatMap(n => n.about));
  if (triggered.some(n => !n.about.length) ||
      [...triggerAnchors].some(id => !anchorById.has(id))) {
    return {...base, ...identity, status: "NEEDS_DISCOVERY", reason: "COMMITMENT_ANCHOR_UNRESOLVED"};
  }
  // Known scope replaces alias guesses, not declared commitment triggers.
  const aliases = new Map(anchors.map(a => [a, a[2].split(/\s*[/;]\s*/).map(normalize)]));
  const exact = !explicitRoots && query && anchors.filter(a => aliases.get(a).includes(query));
  const matched = anchors.filter(a => triggerAnchors.has(a[0]) || (explicitRoots
    ? explicitRoots.has(a[0])
    : exact?.length ? exact.includes(a)
    : aliases.get(a).some(alias => matches(query, alias))));
  const terms = termsOf(query);
  const inferred = !explicitRoots && !matched.length ? anchors.filter(a =>
    aliases.get(a).some(alias => {
      const words = termsOf(alias);
      if (words.size < 2 || !/[а-яё]/i.test(alias) || /(^| )(не|ни) /.test(normalize(alias))) return false;
      // A noun can end in a verb suffix. Also compare its unstemmed
      // dictionary form to the inflected query, without enabling substring hits.
      return [...words].every(w => terms.has(w)) || (impact &&
        alias.replaceAll("ё","е").split(" ").every(w => terms.has(w) ||
          [...termsOf(w)].every(t => terms.has(t))));
    })) : [];
  if (inferred.length === 1) matched.push(inferred[0]);
  // Project spellings such as paymentMode and payment_mode are equivalent
  // only at a unique, complete public alias. No substring or fuzzy selection.
  if (impact && !explicitRoots && !matched.length && !preserve.length && /[a-z]/i.test(query)) {
    const words = s => normalize(s.replace(/([a-z0-9])([A-Z])/g,"$1 $2"));
    const phrase = words(request);
    const candidates = anchors.filter(a=>a[2].split(/[/;]/).some(name=>{
      const alias=words(name);
      return /^[a-z][a-z0-9]{2,}( [a-z][a-z0-9]{2,})+$/.test(alias) &&
        matches(phrase,alias);
    }));
    if (candidates.length===1) matched.push(candidates[0]);
  }
  const weakLiteral = !exact?.length && matched.length === 1 && !triggerAnchors.size &&
    !["OPERATION","JOURNEY","CAPABILITY","CONTRACT","MODULE"].includes(matched[0][1]) &&
    aliases.get(matched[0]).every(alias => !matches(query, alias) || termsOf(alias).size < 2);
  // An inflected reference to an isolated object can be context, not the action.
  const isolated = inferred.length === 1 && inferred[0][1] === "CONTRACT" &&
    !routes.some(([,rel,to]) => to === inferred[0][0] && ["consumes","produces"].includes(rel));
  const kinds = new Map(anchors.map(a => [a[0], a[1].toUpperCase()]));
  const children = new Map(), parents = new Map();
  function link(parent, child, row) {
    if (!children.has(parent)) children.set(parent, []);
    if (!parents.has(child)) parents.set(child, []);
    children.get(parent).push([child,row]); parents.get(child).push([parent,row]);
  }
  for (const r of routes) {
    const [a,rel,b] = r, ak = kinds.get(a), bk = kinds.get(b);
    if (rel === "part-of" && ((ak === "JOURNEY" && bk === "JOURNEY") ||
      (ak === "OPERATION" && ["CAPABILITY","JOURNEY"].includes(bk)))) link(b,a,r);
    if (rel === "depends-on" && ak === "JOURNEY" && bk === "CAPABILITY") link(a,b,r);
  }
  const candidate = !explicitRoots && (isolated || (!inferred.length && (!matched.length || weakLiteral)))
    ? describedBoundary(anchors, routes, terms, kinds, children) : null;
  const described = candidate && (!isolated || candidate.hits >
    [...termsOf(inferred[0][2])].filter(w => terms.has(w)).length) ? candidate.anchor : null;
  if (described && isolated) matched.length = 0;
  if (described && !matched.includes(described)) matched.push(described);
  const roots = matched.map(a => a[0]);
  if (!roots.length) {
    // Rank navigation only. Shared words never authorize a guessed boundary.
    const hints = new Map(anchors.map(([id, kind, name, description]) => [id, {
      id, kind, name, scope:description, overlap: [...termsOf(name + " " + description)].filter(w => terms.has(w))
    }]));
    // Either end may describe the transfer. Never rank by private rule bodies.
    for (const [from, relation, to, qualification] of routes) {
      const overlap = [...termsOf(qualification)].filter(w => w.length >= 4 && terms.has(w));
      if (!overlap.length) continue;
      for (const id of [from,to]) {
        const hint = hints.get(id);
        if (!hint) continue;
        const score = new Set([...hint.overlap, ...overlap]).size;
        if (score < 2 || score <= (hint.transfer?.score || 0)) continue;
        hint.transfer = {from, relation, to, qualification, score};
      }
    }
    const rank = a => a.transfer?.score || a.overlap.length;
    const suggestions = [...hints.values()].filter(rank).sort((a,b) => rank(b) - rank(a)).slice(0,5);
    const result = {...base, ...identity, status: "NEEDS_DISCOVERY", reason: "NO_ANCHOR_MATCH",
    roots, gaps: ["Resolve the request against the public anchor index; do not guess a module."],
    ...(impact ? {} : {index: anchors.map(a => ({id: a[0], kind: a[1], name: a[2]}))}), ...(suggestions.length ? {suggestions} : {})};
    if (Buffer.byteLength(JSON.stringify(result)) > maxBytes) {
      delete result.index; result.gaps.push("The index exceeds the transport budget; resolve it outside the worker context.");
      if (Buffer.byteLength(JSON.stringify(result)) > maxBytes) delete result.suggestions;
    }
    return result;
  }
  const scope = new Set(roots), retrievalScope = new Set(roots), edges = new Set();
  const include = (r, target) => {scope.add(target); retrievalScope.add(target); edges.add(r);};
  // Follow purpose upward, never from a shared goal down into sibling modules.
  function ancestors() {
    let changed = true;
    while (changed) {
      const before = retrievalScope.size;
      for (const r of routes) if (retrievalScope.has(r[0]) && ["serves", "part-of"].includes(r[1])) include(r, r[2]);
      changed = retrievalScope.size !== before;
    }
  }
  ancestors();
  // Traverse composition in one direction per seed. Never pivot through a common ancestor.
  const operations = new Set(roots.filter(id => kinds.get(id) === "OPERATION"));
  const reverseSeeds = new Set(operations);
  function walk(seeds, index) {
    const seen = new Set(seeds);
    for (const id of seen) for (const [next,row] of index.get(id) || []) {
      include(row,next); seen.add(next);
      if (kinds.get(next) === "OPERATION") operations.add(next);
    }
    return seen;
  }
  const expanded = walk(roots.filter(id => ["JOURNEY","CAPABILITY"].includes(kinds.get(id))), children);
  for (const r of routes) {
    if (kinds.get(r[0]) !== "OPERATION" || !roots.includes(r[2])) continue;
    if (impact && r[1] === "produces") continue; // provenance only
    if ((r[1] === "part-of" && kinds.get(r[2]) === "JOURNEY") ||
        (["consumes", "produces", "depends-on"].includes(r[1]) && ["MODULE", "CONTRACT"].includes(kinds.get(r[2])))) {
      operations.add(r[0]); include(r, r[0]);
      if (r[1] !== "part-of") reverseSeeds.add(r[0]);
    }
  }
  // Only a changed output (or a changed prerequisite) propagates. Reading an
  // input, sharing a store, an owner or a goal never starts a sibling change.
  let affected = new Set();
  if (impact) {
    const downstream = new Map();
    for (const r of routes) {
      const [from, rel, to] = r;
      const forward = rel === "produces" || rel === "constrains";
      if (!forward && rel !== "consumes" && rel !== "depends-on") continue;
      const key = forward ? from : to;
      if (!downstream.has(key)) downstream.set(key, []);
      downstream.get(key).push([forward ? to : from, r]);
    }
    affected = walk([...roots, ...expanded], downstream);
    for (const id of affected) if (kinds.get(id) === "OPERATION") reverseSeeds.add(id);
  }
  for (const r of routes) if (operations.has(r[0]) &&
    ["consumes", "produces", "depends-on"].includes(r[1])) include(r, r[2]);
  const composition = new Set([...expanded, ...walk(reverseSeeds, parents)]);
  for (const r of routes) if (roots.includes(r[0]) && ["depends-on", "consumes", "produces", "stored-in"].includes(r[1])) include(r, r[2]);
  // A read does not change the input for every other reader. A contract query does.
  const consumerFrontier = impact ? affected : new Set(roots);
  if (!impact) {
    for (const [producer, relation, output] of routes) {
      if (relation === "produces" && (operations.has(producer) || roots.includes(producer)))
        consumerFrontier.add(output);
    }
    for (const r of routes) if (r[1] === "consumes" && consumerFrontier.has(r[2])) include(r, r[0]);
  }
  // Follow inputs upstream without widening the downstream consumer frontier.
  const upstream = new Map();
  for (const row of routes) {
    const [op, relation, input] = row;
    if (kinds.get(op) !== "OPERATION" && !(impact && kinds.get(op) === "MODULE")) continue;
    const producer = relation === "produces";
    if (!producer && relation !== "consumes" && relation !== "depends-on") continue;
    const key = producer ? input : op;
    if (!upstream.has(key)) upstream.set(key, []);
    upstream.get(key).push([producer ? op : input, row]);
  }
  // Reading a contract needs its provenance, not execution of its producer.
  // Keep the entire chain in the projection; explicit dependencies still close below.
  const provenance = new Set(), provenanceEdges = new Set();
  function trace(row, id) {
    edges.add(row); provenanceEdges.add(row); provenance.add(id);
  }
  // Reverse navigation describes the handoff, not permission to run either side.
  for (const row of routes) {
    const [from, relation, to] = row;
    if (roots.includes(to) && ["stored-in","produces"].includes(relation)) {
      trace(row, from);
    }
    if (roots.includes(from) && relation === "constrains") {
      trace(row, to);
    }
  }
  if (isolated && described) provenance.add(inferred[0][0]);
  const inputs = new Set([...operations, ...affected]);
  for (const id of inputs) for (const [next, row] of upstream.get(id) || []) {
    trace(row, next);
    if (row[1] !== "depends-on" || kinds.get(next) === "OPERATION") inputs.add(next);
  }
  ancestors();
  const activeJourneys = new Set([...expanded, ...roots]);
  const selected = new Map();
  const fork = described && candidate.alternatives;
  // Shared goals and implementation modules explain a path, not every local decision.
  const direct = new Set(fork ? roots : [...roots, ...expanded, ...operations, ...affected]);
  // Only an action or a declared prerequisite can activate another business process.
  // Review cross-boundary obligations of a requested module even in mixed queries.
  const modules = new Set(roots.filter(id => kinds.get(id) === "MODULE"));
  const associations = new Set();
  // Review inherited safeguards without starting a parent's or store's procedures.
  const review = id => associations.has(id) || (!fork && retrievalScope.has(id));
  const safeguard = n => !["DECISION","LESSON","IDEA"].includes(n.type) || n.status !== "ACTIVE";
  for (const [from, rel, to] of edges) {
    if (!fork && (operations.has(from) || roots.includes(from)) && ["consumes", "produces"].includes(rel)) direct.add(to);
    if (!fork && rel === "consumes" && consumerFrontier.has(to)) direct.add(from);
  }
  function applicable(n) {
    const about = n.about;
    if (!about.some(id => retrievalScope.has(id))) return false;
    if (fork && !about.some(id => direct.has(id))) return about.some(id => fork.includes(id)) &&
      ["INVARIANT","REQUIREMENT","COMMITMENT"].includes(n.type);
    if (n.status === "ACTIVE" && n.type === "DECISION" &&
        !about.some(id => direct.has(id))) return false;
    if (n.status !== "ACTIVE" || !["LESSON", "IDEA"].includes(n.type)) return true;
    return about.some(id => direct.has(id) || (retrievalScope.has(id) &&
      !["OUTCOME", "JOURNEY", "MODULE", "SYSTEM"].includes(kinds.get(id))));
  }
  const gaps = [];
  if (described && candidate.tied) gaps.push(`Shared boundary only; unresolved boundaries: ${candidate.tied.join(", ")}.`);
  if (described && candidate.alternatives) gaps.push(`No action selected: ${candidate.alternatives.join(", ")}.`);
  if (isolated && described) gaps.push(`${inferred[0][0]}: unlinked inferred reference, navigation only; verify applicability.`);
  if (isolated && !described) gaps.push("Isolated inflected reference: resolve the action before use.");
  if (described) gaps.push("Confirm the boundary inferred from its description and handoff conditions before use.");
  for (const id of expanded) if (kinds.get(id) === "JOURNEY" && !children.has(id))
    gaps.push(`${id}: scenario decomposition missing; recover the handoff before dependent work.`);
  // A cycle in containment is not an executable loop. Only inspect the requested composition.
  const incoming = new Map([...composition].map(id => [id,0]));
  for (const id of composition) for (const [child] of children.get(id) || [])
    if (composition.has(child)) incoming.set(child,incoming.get(child) + 1);
  const ready = [...composition].filter(id => !incoming.get(id));
  for (const id of ready) for (const [child] of children.get(id) || []) {
    if (!composition.has(child)) continue;
    incoming.set(child,incoming.get(child) - 1);
    if (!incoming.get(child)) ready.push(child);
  }
  if (ready.length !== composition.size) gaps.push("Scenario containment cycle: reconcile the composition before dispatch.");
  const aliasMatches = [];
  for (const a of explicitRoots ? [] : matched) for (const alias of aliases.get(a)) {
    if (!matches(query, alias)) continue;
    let offset = 0, index;
    while ((index = ` ${query} `.indexOf(` ${alias} `, offset)) !== -1) {
      aliasMatches.push({owner:a[0], start:index + 1, end:index + 1 + alias.length}); offset = index + 1;
    }
  }
  if (aliasMatches.some((a,i) => aliasMatches.slice(i + 1).some(b => a.owner !== b.owner && a.start < b.end && b.start < a.end))) {
    gaps.push("Ambiguous matching alias: resolve the intended public boundary.");
  }
  const mapped = new Set(routes.filter(r => operations.has(r[0]) && r[1] === "depends-on" && kinds.get(r[2]) === "MODULE").map(r => r[0]));
  for (const id of operations) if (!mapped.has(id)) gaps.push(`${id}: responsible module missing; recover this operation before dependent work.`);
  const mappedOperation = mapped.size > 0;
  if (!mappedOperation && !matched.some(a => ["MODULE", "CAPABILITY", "ENTITY", "ARTIFACT", "SYSTEM", "CONTRACT"].includes(a[1].toUpperCase()))) {
    gaps.push(explicitRoots
      ? "The explicit scope lacks an execution boundary; resolve it through Discovery."
      : "The request names a broad outcome or actor, not an execution boundary; resolve it through Discovery.");
  }
  // Close declared obligations, not composite children or successive consumer trees.
  let changed = true;
  while (changed) {
    const before = scope.size + retrievalScope.size + selected.size + direct.size + associations.size;
    for (const r of routes) {
      if (["serves", "part-of", "depends-on", "stored-in"].includes(r[1])) {
        if (r[1] === "depends-on" && kinds.get(r[0]) === "JOURNEY" &&
            kinds.get(r[2]) === "CAPABILITY" && !activeJourneys.has(r[0])) continue;
        // Knowing where an input lives is not a request to operate its store.
        // Keep the storage edge, local safeguards and coverage; only an explicit
        // dependency or a query about the store activates its own processes.
        if (direct.has(r[0]) && r[1] === "depends-on") direct.add(r[2]);
        if (!direct.has(r[0]) && !associations.has(r[0]) && ["depends-on", "stored-in"].includes(r[1])) continue;
        if (retrievalScope.has(r[0])) include(r, r[2]);
        else if (associations.has(r[0])) {scope.add(r[2]); edges.add(r);}
      }
      if (r[1] === "constrains" && (direct.has(r[2]) || review(r[2]))) {
        // A transfer attached to a parent is not evidence this step uses it.
        if (!direct.has(r[2]) && ["CONTRACT","OPERATION"].includes(kinds.get(r[0]))) {
          edges.add(r); scope.add(r[0]);
        } else {
          include(r, r[0]);
          if (direct.has(r[2])) direct.add(r[0]);
        }
      }
    }
    for (const n of active) {
      const incoming = n.relations.some(r => r.kind === "constrains" && r.targets.some(id =>
        direct.has(id) || selected.has(id) || (review(id) && safeguard(n))));
      if (incoming || applicable(n)) selected.set(n.id, n);
    }
    for (const n of selected.values()) {
      // Association retains navigation and coverage, not every sibling's full text.
      const sharedModule = n.about.some(id => modules.has(id));
      for (const id of n.about) {
        scope.add(id);
        if (sharedModule && kinds.get(id) === "MODULE") associations.add(id);
      }
      for (const relation of n.relations.filter(r => r.kind === "requires")) for (const id of relation.targets) {
        if (id.startsWith("ENT-")) {scope.add(id); retrievalScope.add(id); direct.add(id);}
        else {
          const dependency = nodeById.get(id);
          if (dependency && current(dependency)) selected.set(id, dependency);
          else gaps.push(`${n.id}: required current memory ${id} is unresolved`);
        }
      }
    }
    changed = scope.size + retrievalScope.size + selected.size + direct.size + associations.size !== before;
  }
  for (const r of edges) if (!retrievalScope.has(r[0]) && !provenanceEdges.has(r)) {
    gaps.push(`Associated route ${r[0]} ${r[1]} ${r[2]} requires applicability review.`);
  }
  const navigationCandidates = active.filter(n => !selected.has(n.id) &&
    (n.about.some(id => scope.has(id)) || n.relations.some(r =>
      r.kind === "constrains" && r.targets.some(id => scope.has(id))))).map(n => ({
      id:n.id, type:n.type, status:n.status, about:n.about,
      source:n.fields.get("Source / checked")}));
  if (navigationCandidates.length) gaps.push("Associated records need an applicability review; navigation alone does not establish their obligations.");
  for (const n of active) for (const relation of n.relations) {
    if (!["supersedes", "conflicts"].includes(relation.kind)) continue;
    for (const id of relation.targets) {
      const target = nodeById.get(id);
      if ((selected.has(n.id) || selected.has(id) || scope.has(id)) &&
          (relation.kind === "conflicts" || (target && current(target)))) {
        gaps.push(`${n.id}: ${relation.kind} ${id} requires source/status reconciliation`);
      }
    }
  }
  for (const n of selected.values()) {
    if (n.status !== "ACTIVE") gaps.push(`${n.id}: ${n.status} requires source reconciliation`);
    if (n.type === "POINTER") gaps.push(protectedGap(n.id));
  }
  const coverageRefs = new Map();
  for (const [i,r] of rows(content, headings[3], /^Source \/ participant$/i).entries()) {
    if ((ids(r[2]).some(id => scope.has(id)) || ids(r[3]).some(id => selected.has(id))) &&
        ["PARTIAL", "CONFLICT", "UNAVAILABLE"].includes(r[4])) {
      const gap = `Source coverage ${r[0]}: ${r[4]} (L#${i+1})`;
      gaps.push(gap);
      coverageRefs.set(gap, `L#${i+1}: ${r[4]}`);
    }
  }
  for (const r of pending) {
    if (["PENDING", "NEEDS_HUMAN"].includes(r[7]) &&
        (!ids(r[3]).length || ids(r[3]).some(id => scope.has(id)))) gaps.push(`Pending event ${r[0]}: ${r[7]}`);
  }
  const contracts = anchors.filter(a => scope.has(a[0])).flatMap(a => {
    const contract = a[4].match(/(?:^|;)\s*contract:\s*([^;]+)/i)?.[1]?.trim();
    if (["MODULE", "CAPABILITY"].includes(a[1].toUpperCase()) && (!contract || /^NOT_REQUIRED/i.test(contract))) {
      gaps.push(`${a[0]}: public contract unresolved`);
    }
    return contract && !/^NOT_REQUIRED/i.test(contract) ? [{anchor: a[0], path: contract, source: a[5]}] : [];
  });
  const items = [...selected.values()].map(n => ({id: n.id, type: n.type, status: n.status,
    about: n.about, recallWhen: n.fields.get("Recall when"),
    because: n.fields.get("Because"), apply: n.fields.get("Apply"), avoid: n.fields.get("Avoid"),
    verify: n.fields.get("Verify"), scope: n.fields.get("Applies / exceptions"),
    ownerGate: n.fields.get("Owner gate"), returnWhen: n.fields.get("Return / close when"),
    relations: n.fields.get("Relations"), source: n.fields.get("Source / checked"),
    ...(n.type === "POINTER" ? {protectedPointer: n.fields.get("Protected pointer (POINTER only)") ?? null} : {})}));
  // A second producer may already implement the requested output. Show
  // public names only. Reuse leads grant neither access nor assignments.
  const reuse = [], outputs = new Map(), mappedModules = new Set();
  if (impact) {
    for (const [from,rel,to] of routes) {
      if (rel === "produces" && affected.has(to) && !affected.has(from)) {
        if (!outputs.has(from)) outputs.set(from,new Set());
        outputs.get(from).add(to);
      }
      if (rel === "depends-on" && affected.has(from) && kinds.get(to) === "MODULE") mappedModules.add(to);
    }
    for (const a of anchors) {
      const [id,,name] = a;
      if (outputs.has(id)) reuse.push({id,name,produces:[...outputs.get(id)].sort()});
      else if (explicitRoots && !scope.has(id) && ["CAPABILITY","MODULE","CONTRACT","ENTITY","OPERATION"].includes(kinds.get(id)) &&
        aliases.get(a).some(alias => matches(query,alias))) reuse.push({id,name});
    }
  }
  const result = {...base, ...identity, status: gaps.length ? "NEEDS_DISCOVERY" : "RECALL_CANDIDATE",
    ...(impact ? {impact: {
      ...(reuse.length ? {reuse} : {}), ...(preserve.length ? {preserve} : {}),
      binding: {request, scope:explicitScope ?? null, graphSha256:identity.graphSha256},
      required: [...new Set([...affected, ...composition, ...mappedModules, ...items.map(n => n.id)])].sort(),
      check: "Trace public inputs to each receiver. Replay the example and nearest control without optional facts. Reuse the shared rule unless a case disproves it."
    }} : {}),
    roots, anchors: anchors.filter(a => scope.has(a[0]) || provenance.has(a[0])).map(a => ({id:a[0], kind:a[1], name:a[2], scope:a[3], source:a[5]})),
    routes: [...edges].map(r => ({from:r[0], relation:r[1], to:r[2], qualification:r[3], source:r[4]})),
    contracts, items, ...(navigationCandidates.length ? {navigationCandidates} : {}),
    gaps:[...new Set(gaps)], stats: {relevantItems: items.length, relevantAnchors: scope.size}};
  if (Buffer.byteLength(JSON.stringify(result)) > maxBytes) {
    // The pinned graph already contains the alias dictionary and source ledger.
    // Keep every selected obligation and handoff qualification, not duplicate index text.
    const rowIndex = new Map(routes.map((row,i) => [row,i+1]));
    const ref = (source, address) => source && Buffer.byteLength(source) > address.length ? address : source;
    const nodeRef = n => ({...n, source:ref(n.source, `graph#${n.id}`)});
    const compact = {...result,
      items: items.map(nodeRef),
      ...(navigationCandidates.length ? {navigationCandidates:navigationCandidates.map(nodeRef)} : {}),
      contracts: contracts.map(c => ({...c, source:ref(c.source, `graph#${c.anchor}`)})),
      gaps: result.gaps.map(gap => coverageRefs.get(gap) || gap),
      anchors: result.anchors.map(({id, kind, name, scope}) => ({id, kind, scope, name:name.split(/\s*[/;]\s*/,1)[0]})),
      routes: [...edges].map((row,i) => ({...result.routes[i],source:`R#${rowIndex.get(row)}`}))};
    if (Buffer.byteLength(JSON.stringify(compact)) <= maxBytes) return compact;
    if (cursor !== undefined) {
      const page = obligationPage(compact, request, explicitScope, cursor, maxBytes);
      if (page) return page;
    }
    const refused = {...base, ...identity, roots, status: "NEEDS_DISCOVERY",
      reason: "RECALL_PACKET_TOO_LARGE", stats: result.stats,
      gaps: ["Navigation only. Resolve obligations at the public boundary before use."]};
    const preview = {...refused, navigationOnly: {
      routes: result.routes, obligations: items.map(n => n.id), gaps: result.gaps
    }};
    return Buffer.byteLength(JSON.stringify(preview)) <= maxBytes ? preview : refused;
  }
  return result;
}

// Owner-only comparison against independently listed expectations. Never return
// graph prose, request text, locators, credentials or command lines in this report.
export function auditMemory(content, input) {
  const blocked={...base,status:"BLOCKED",code:"INVALID_AUDIT_INPUT"};
  if (!content.includes("<!-- vydykhai:project-memory-graph v4 -->") ||
      !Array.isArray(input?.checks) || !input.checks.length || input.checks.length>32 ||
      Object.keys(input).some(k=>k!=="checks")) return blocked;
  const snapshot=parseSnapshot(content), {nodes}=snapshot;
  const anchors=new Set(snapshot.anchors.map(a=>a[0]));
  const known=new Set([...anchors,...nodes.map(n=>n.id)]);
  const pointers=nodes.filter(n=>n.type==="POINTER" && current(n));
  const links=new Set(snapshot.routes.map(r=>r.slice(0,3).join("|")));
  const reports=[], pointerOnly=[];
  for (const check of input.checks) {
    if (!check || typeof check.request!=="string" || !check.request.trim() ||
        Object.keys(check).some(k=>!["request","required","access","transfers"].includes(k))) return blocked;
    const {required=[],access=[],transfers=[]}=check;
    const id=s=>typeof s==="string" && /^ENT-[A-Za-z0-9_-]{1,100}$/.test(s);
    if (![required,access,transfers].every(Array.isArray) || !(required.length+access.length+transfers.length) ||
        !required.every(x=>id(x) || (typeof x==="string" && /^MEM-[A-Za-z0-9_-]{1,100}$/.test(x))) ||
        !access.every(id) || !transfers.every(t=>Array.isArray(t) && t.length===3 && t.every(id))) return blocked;
    const route=recall(content,check.request,{impact:true},snapshot);
    const selected=new Set([...(route.anchors??[]).map(a=>a.id),...(route.items??[]).map(n=>n.id)]);
    const expected=[...new Set([...required,...transfers.flat()])];
    const missing=expected.filter(x=>!known.has(x));
    const missed=expected.filter(x=>known.has(x) && !selected.has(x));
    const broken=transfers.filter(([producer,data,consumer])=>
      !links.has([producer,"produces",data].join("|")) || !links.has([consumer,"consumes",data].join("|")));
    const affected=new Set(route.impact?.required);
    const offRoute=transfers.filter(t=>!t.every(id=>affected.has(id)));
    const accessReview=access.map(anchor=>{
      const found=pointers.filter(n=>n.about.includes(anchor));
      const state=!found.length?"MISSING_POINTER":found.length>1?"SELECT_ENVIRONMENT":
        found[0].status!=="ACTIVE"?"RECONCILE_POINTER":!selected.has(found[0].id)?"RETRIEVAL_MISS":"RECHECK_ACCESS";
      return {anchor,state,nodes:found.map(n=>n.id)};
    });
    // A reference can be rechecked by its owner. No unrelated recall gap
    // may be waived as an access check, even on a mixed route.
    if (onlyAccessGaps(route,accessReview.flatMap(a=>a.nodes))) pointerOnly.push(reports.length);
    reports.push({index:reports.length,recall:route.reason??route.code??route.status,
      missing,missed,broken,offRoute,accessReview});
  }
  const gaps=reports.some(r=>r.recall!=="RECALL_CANDIDATE" || r.missing.length ||
    r.missed.length || r.broken.length || r.offRoute.length || r.accessReview.length);
  return {...base,status:gaps?"NEEDS_DISCOVERY":"EXPECTED_LINKS_FOUND",
    graphSha256:createHash("sha256").update(content).digest("hex"),checks:reports,
    ...(pointerOnly.length ? {pointerOnly} : {})};
}

// Project the entire route or none of it. Counts survive an oversized graph.
// No locator, source text or executable proof travels in this owner view.
function impactSummary(result) {
  const {status,reason,code,graphSha256,roots=[],routes=[],items=[],gaps=[],impact}=result;
  const header={...base,status,reason,code,graphSha256,navigationOnly:true,
    counts:{roots:roots.length,links:routes.length,obligations:items.length,gaps:gaps.length,issues:result.issues?.length??0}};
  const view={...header,roots,links:routes.map(({from,relation,to})=>[from,relation,to]),
    obligations:items.map(n=>n.id),required:impact?.required,reuse:impact?.reuse?.map(n=>n.id),
    preserveCount:impact?.preserve?.length??0,
    gaps:gaps.map(gap=>gap.startsWith("Source coverage ") ? gap.match(/L#\d+/)?.[0]??"CHECK_COVERAGE" : gap)};
  if (Buffer.byteLength(JSON.stringify(view))<2048) return view;
  return {...header,status:status==="BLOCKED"?status:"NEEDS_DISCOVERY",originalStatus:status,
    overflow:true,next:"Review the complete route and gaps without --summary"};
}

export async function memoryRecallCommand(args, services) {
  // Consume switches only in flag positions. A literal request may itself be "--summary".
  const pairs=[];
  let impact=false, summary=false;
  for (let i=0;i<args.length;i++) {
    if (args[i]==="--impact" && !impact) impact=true;
    else if (args[i]==="--summary" && !summary) summary=true;
    else pairs.push(args[i],args[++i]);
  }
  if (summary && (!impact || pairs.some((s,i)=>i%2===0 && s==="--cursor")))
    return {...base,status:"BLOCKED",code:"MEMORY_RECALL_ARGUMENTS_INVALID"};
  const result=await readRoute(pairs,services,impact,summary);
  return summary ? impactSummary(result) : result;
}

async function readRoute(args, {validateGraph, manifest}, impact, summary) {
  const opts = new Map();
  if (![4, 6, 8].includes(args.length)) return {...base, status: "BLOCKED", code: "MEMORY_RECALL_ARGUMENTS_INVALID"};
  for (let i = 0; i < args.length; i += 2) {
    const flag = args[i], value = args[i + 1];
    if (!["--graph", "--request", "--scope", "--cursor"].includes(flag) || opts.has(flag) ||
        typeof value !== "string" || !value.trim()) {
      return {...base, status: "BLOCKED", code: "MEMORY_RECALL_ARGUMENTS_INVALID"};
    }
    opts.set(flag, value);
  }
  const scope = opts.get("--scope")?.split(",");
  if (!opts.has("--graph") || !opts.has("--request") || (scope !== undefined && !validExplicitScope(scope))) {
    return {...base, status: "BLOCKED", code: "MEMORY_RECALL_ARGUMENTS_INVALID"};
  }
  try {
    const graph = await readMemoryGraph(opts.get("--graph"));
    const issues = validateGraph(graph.text, manifest, {inspectionOnly:true});
    if (issues.length) return {...base, status: "BLOCKED", code: "MEMORY_GRAPH_INVALID", issues};
    const cursor = opts.get("--cursor") ?? "";
    const result = deriveMemoryRoute(graph.text, opts.get("--request"), {scope,cursor,impact,maxBytes:summary ? Number.MAX_SAFE_INTEGER : undefined});
    if (cursor && !result.page) return {...base, status:"BLOCKED", code:"MEMORY_RECALL_CURSOR_INVALID"};
    return result;
  } catch {
    return {...base, status: "BLOCKED", code: "MEMORY_RECALL_READ_FAILED"};
  }
}
