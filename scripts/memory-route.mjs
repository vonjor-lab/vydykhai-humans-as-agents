// Read-only candidate retrieval. Structural success never grants task admission.
import {createHash} from "node:crypto";
import {readMemoryGraph} from "./memory-storage.mjs";
import {section, tableRows, bulletFields} from "./artifact-markdown.mjs";

const ids = value => value?.match(/(?:ENT|MEM)-[A-Za-z0-9_-]+/g) || [];
const normalize = value => value.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
const matches = (request, alias) => alias && ` ${request} `.includes(` ${alias} `);
const termsOf = text => new Set(normalize(text).replaceAll("ё", "е").split(" ")
  .map(word => word.replace(/^([а-я]{4,}?)(?:иями|ами|ями|ого|ему|ому|ыми|ими|ую|ые|ый|ий|ая|ой|ом|ое|ие|ию|ия|иях|ях|ах|ам|ов|ей|(?:ть|ли|ет|ит|ют|ят)(?:ся|сь)?|[аеиоуыюя])$/, "$1"))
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
    if (!tied.every(id => ["JOURNEY","CAPABILITY"].includes(kinds.get(id)))) return;
    const paths = tied.map(id => {
      const seen = new Set([id]);
      for (const parent of seen) for (const [child] of children.get(parent) || []) seen.add(child);
      return seen;
    });
    const common = anchors.filter(([id,kind]) => kind === "OPERATION" && paths.every(p => p.has(id)));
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
const relations = node => (node.fields.get("Relations") || "").split(/\s*;\s*/).map(value =>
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
      return {id: heading.match(/^(MEM-[A-Za-z0-9_-]+)/)?.[1], heading, type, status, fields, duplicates};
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

export function deriveMemoryRoute(content, request, {maxBytes = 65536, scope: explicitScope, cursor} = {}) {
  if (typeof content !== "string" || typeof request !== "string" || !request.trim() ||
      !Number.isSafeInteger(maxBytes) || maxBytes <= 0 ||
      (explicitScope !== undefined && !validExplicitScope(explicitScope))) {
    return {...base, status: "BLOCKED", code: "MEMORY_RECALL_INPUT_INVALID"};
  }
  if (!content.includes("<!-- vydykhai:project-memory-graph v4 -->")) {
    return {...base, status: "NEEDS_DISCOVERY", reason: "GRAPH_V4_ROUTE_REQUIRED"};
  }
  const anchors = rows(content, headings[0], /^ID$/i);
  const routes = rows(content, headings[1], /^From$/i);
  const nodes = parseNodes(content);
  const pending = rows(content, headings[4], /^Event$/i);
  const counts = [["anchors", anchors.length], ["routes", routes.length], ["nodes", nodes.length]];
  if (headings.some(h => !content.includes(h)) || counts.some(([key, count]) =>
    Number(content.match(new RegExp(`^Declared ${key}:\\s*(\\d+)\\s*$`, "m"))?.[1]) !== count) ||
    anchors.some(a => a.length !== 6) || routes.some(r => r.length !== 5) ||
    pending.some(r => r.length !== 8 || !["PENDING", "INTEGRATED", "NEEDS_HUMAN"].includes(r[7])) ||
    nodes.some(n => !n.id || n.duplicates.length || !n.type || !n.status)) {
    return {...base, status: "BLOCKED", code: "MEMORY_GRAPH_INVALID"};
  }
  const declaredAnchors = new Set(anchors.map(a => a[0]));
  const explicitRoots = explicitScope && new Set(explicitScope);
  if (explicitScope?.some(id => !declaredAnchors.has(id))) {
    return {...base, status: "BLOCKED", code: "MEMORY_RECALL_SCOPE_UNKNOWN"};
  }
  const identity = {graphSha256: createHash("sha256").update(content).digest("hex"),
    watermark: content.match(/^Watermark:[ \t]*(.*)$/m)?.[1]?.trim() || null};
  const query = normalize(request);
  // Literal return conditions supplement entity aliases; they do not prove semantic applicability.
  const triggered = nodes.filter(n => current(n) && n.type === "COMMITMENT" &&
    typeof n.fields.get("Recall when") === "string" &&
    !/^(?:NOT_REQUIRED|none)$/i.test(n.fields.get("Recall when").trim()) &&
    matches(query, normalize(n.fields.get("Recall when"))));
  const triggerAnchors = new Set(triggered.flatMap(n => ids(n.fields.get("About"))));
  if (triggered.some(n => !ids(n.fields.get("About")).length) ||
      [...triggerAnchors].some(id => !declaredAnchors.has(id))) {
    return {...base, ...identity, status: "NEEDS_DISCOVERY", reason: "COMMITMENT_ANCHOR_UNRESOLVED"};
  }
  // Known scope replaces alias guesses, not declared commitment triggers.
  const exact = !explicitRoots && query && anchors.filter(a =>
    a[2].split(/\s*[/;]\s*/).some(alias => normalize(alias) === query));
  const matched = anchors.filter(a => triggerAnchors.has(a[0]) || (explicitRoots
    ? explicitRoots.has(a[0])
    : exact?.length ? exact.includes(a)
    : a[2].split(/\s*[/;]\s*/).some(alias => matches(query, normalize(alias)))));
  const terms = termsOf(query);
  const inferred = !explicitRoots && !matched.length ? anchors.filter(a =>
    a[2].split(/\s*[/;]\s*/).some(alias => {
      const words = termsOf(alias);
      return words.size >= 2 && /[а-яё]/i.test(alias) && !/(^| )(не|ни) /.test(normalize(alias))
        && [...words].every(w => terms.has(w));
    })) : [];
  if (inferred.length === 1) matched.push(inferred[0]);
  const weakLiteral = !exact?.length && matched.length === 1 && !triggerAnchors.size &&
    !["OPERATION","JOURNEY","CAPABILITY","CONTRACT","MODULE"].includes(matched[0][1]) &&
    matched[0][2].split(/\s*[/;]\s*/).every(alias => !matches(query, normalize(alias)) || termsOf(alias).size < 2);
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
  let candidate = !explicitRoots && (isolated || (!inferred.length && (!matched.length || weakLiteral)))
    ? describedBoundary(anchors, routes, terms, kinds, children) : null;
  // A question about a rule is not an instruction to run every process it mentions.
  const broad = matched.every(a => !["OPERATION","JOURNEY","CAPABILITY","CONTRACT"].includes(a[1]));
  if (!explicitRoots && !triggerAnchors.size && broad &&
      !matched.some(a => a[2].split(/\s*[/;]\s*/).some(alias => normalize(alias) === query))) {
    const fields = ["Recall when","Apply","Applies / exceptions","Avoid","Because","Verify","Owner gate","Return / close when"];
    const rules = nodes.filter(n => n.status === "ACTIVE" && n.type !== "POINTER").map(n => {
      const words = termsOf([n.heading.slice(n.id.length), ...fields.map(k => n.fields.get(k))].join(" "));
      const targets = ids(n.fields.get("About"));
      const subject = termsOf([n.heading.slice(n.id.length),n.fields.get("Applies / exceptions"),
        ...anchors.filter(a => targets.includes(a[0])).map(a => a[2])].join(" "));
      const hits = [...terms].filter(w => w.length >= 4 && words.has(w));
      return {n,targets,hits:hits.length, grounded:hits.some(w => subject.has(w))};
    }).filter(r => r.grounded && r.hits >= 2 && r.hits > (candidate?.hits || 0) && r.targets.length &&
      r.targets.every(id => declaredAnchors.has(id)) &&
      (!matched.length || matched.some(a => r.targets.includes(a[0])))).sort((a,b) => b.hits - a.hits);
    if (rules.length && rules[0].hits !== rules[1]?.hits) {
      const {n,targets} = rules[0];
      candidate = {rule:n,targets};
      if (!matched.length) matched.push(...anchors.filter(a => targets.includes(a[0])));
    }
  }
  const described = candidate && (!isolated || candidate.hits >
    [...termsOf(inferred[0][2])].filter(w => terms.has(w)).length) ? candidate.anchor : null;
  if (described && isolated) matched.length = 0;
  if (described && !matched.includes(described)) matched.push(described);
  const roots = matched.map(a => a[0]);
  if (!roots.length) {
    // Rank navigation only. Shared words never authorize a guessed boundary.
    const suggestions = anchors.map(([id, kind, name, description]) => ({
      id, kind, name, overlap: [...termsOf(name + " " + description)].filter(w => terms.has(w))
    })).filter(a => a.overlap.length).sort((a,b) => b.overlap.length - a.overlap.length).slice(0,5);
    const result = {...base, ...identity, status: "NEEDS_DISCOVERY", reason: "NO_ANCHOR_MATCH",
    roots, gaps: ["Resolve the request against the public anchor index; do not guess a module."],
    index: anchors.map(a => ({id: a[0], kind: a[1], name: a[2]})), ...(suggestions.length ? {suggestions} : {})};
    if (Buffer.byteLength(JSON.stringify(result)) > maxBytes) {
      delete result.index; result.gaps.push("The index exceeds the transport budget; resolve it outside the worker context.");
    }
    return result;
  }
  const scope = new Set(roots), retrievalScope = new Set(candidate?.rule ? [] : roots), edges = new Set();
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
  const actionRoots = candidate?.rule ? [] : roots;
  const operations = new Set(actionRoots.filter(id => kinds.get(id) === "OPERATION"));
  const reverseSeeds = new Set(operations);
  function walk(seeds, index) {
    const seen = new Set(seeds);
    for (const id of seen) for (const [next,row] of index.get(id) || []) {
      include(row,next); seen.add(next);
      if (kinds.get(next) === "OPERATION") operations.add(next);
    }
    return seen;
  }
  const expanded = walk(actionRoots.filter(id => ["JOURNEY","CAPABILITY"].includes(kinds.get(id))), children);
  for (const r of routes) {
    if (kinds.get(r[0]) !== "OPERATION" || !actionRoots.includes(r[2])) continue;
    if ((r[1] === "part-of" && kinds.get(r[2]) === "JOURNEY") ||
        (["consumes", "produces", "depends-on"].includes(r[1]) && ["MODULE", "CONTRACT"].includes(kinds.get(r[2])))) {
      operations.add(r[0]); include(r, r[0]);
      if (r[1] !== "part-of") reverseSeeds.add(r[0]);
    }
  }
  for (const r of routes) if (operations.has(r[0]) &&
    ["consumes", "produces", "depends-on"].includes(r[1])) include(r, r[2]);
  const composition = new Set([...expanded, ...walk(reverseSeeds, parents)]);
  for (const r of routes) if (actionRoots.includes(r[0]) && ["depends-on", "consumes", "produces", "stored-in"].includes(r[1])) include(r, r[2]);
  // A read does not change the input for every other reader. A contract query does.
  const consumerFrontier = new Set(actionRoots);
  for (const [producer, relation, output] of routes) {
    if (relation === "produces" && (operations.has(producer) || actionRoots.includes(producer)))
      consumerFrontier.add(output);
  }
  for (const r of routes) if (r[1] === "consumes" && consumerFrontier.has(r[2])) include(r, r[0]);
  // Follow inputs upstream without widening the downstream consumer frontier.
  const upstream = new Map();
  for (const row of routes) {
    const [op, relation, input] = row;
    if (kinds.get(op) !== "OPERATION") continue;
    const producer = relation === "produces";
    if (!producer && relation !== "consumes" && relation !== "depends-on") continue;
    const key = producer ? input : op;
    if (!upstream.has(key)) upstream.set(key, []);
    upstream.get(key).push([producer ? op : input, row]);
  }
  // Reading a contract needs its provenance, not execution of its producer.
  // Keep the entire chain in the projection; explicit dependencies still close below.
  const provenance = new Set();
  if (isolated && described) provenance.add(inferred[0][0]);
  const inputs = new Set(operations);
  for (const id of inputs) for (const [next, row] of upstream.get(id) || []) {
    edges.add(row);
    provenance.add(next);
    if (row[1] !== "depends-on" || kinds.get(next) === "OPERATION") inputs.add(next);
  }
  ancestors();
  const activeJourneys = new Set([...expanded, ...roots]);
  const selected = new Map();
  if (candidate?.rule) selected.set(candidate.rule.id, candidate.rule);
  const fork = described && candidate.alternatives;
  // Shared goals and implementation modules explain a path, not every local decision.
  const direct = new Set(fork ? roots : [...actionRoots, ...expanded, ...operations]);
  // Only an action or a declared prerequisite can activate another business process.
  // Whole module reviews cover the module's cross-boundary associations. A role,
  // artifact or data lookup does not put every associated system under review.
  const scoped = operations.size > 0 || !roots.some(id => kinds.get(id) === "MODULE");
  const appliesTo = id => scoped || candidate?.rule ? direct.has(id) : scope.has(id);
  for (const [from, rel, to] of edges) {
    if (!fork && operations.has(from) && ["consumes", "produces"].includes(rel)) direct.add(to);
    if (!fork && rel === "consumes" && consumerFrontier.has(to)) direct.add(from);
  }
  function applicable(n) {
    const about = ids(n.fields.get("About"));
    if (!about.some(id => retrievalScope.has(id))) return false;
    if (fork && !about.some(id => direct.has(id))) return about.some(id => fork.includes(id)) &&
      ["INVARIANT","REQUIREMENT","COMMITMENT"].includes(n.type);
    if (scoped && n.status === "ACTIVE" && n.type === "DECISION" &&
        !about.some(id => direct.has(id))) return false;
    if (!scoped || n.status !== "ACTIVE" || !["LESSON", "IDEA"].includes(n.type)) return true;
    return about.some(id => direct.has(id) || (retrievalScope.has(id) &&
      !["OUTCOME", "JOURNEY", "MODULE", "SYSTEM"].includes(kinds.get(id))));
  }
  const gaps = [];
  if (described && candidate.tied) gaps.push(`Shared boundary only; unresolved boundaries: ${candidate.tied.join(", ")}.`);
  if (described && candidate.alternatives) gaps.push(`No action selected: ${candidate.alternatives.join(", ")}.`);
  if (isolated && described) gaps.push(`${inferred[0][0]}: unlinked inferred reference, navigation only; verify applicability.`);
  if (isolated && !described) gaps.push("Isolated inflected reference: resolve the action before use.");
  if (candidate?.rule) gaps.push(`Rule lookup only: confirm the action and applicable obligations for ${candidate.rule.id} before use.`);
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
  for (const a of explicitRoots ? [] : matched) for (const alias of a[2].split(/\s*[/;]\s*/).map(normalize)) {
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
    const before = scope.size + retrievalScope.size + selected.size + direct.size;
    for (const r of routes) {
      if (["serves", "part-of", "depends-on", "stored-in"].includes(r[1])) {
        if (r[1] === "depends-on" && kinds.get(r[0]) === "JOURNEY" &&
            kinds.get(r[2]) === "CAPABILITY" && !activeJourneys.has(r[0])) continue;
        // Knowing where an input lives is not a request to operate its store.
        // Keep the storage edge, local safeguards and coverage; only an explicit
        // dependency or a query about the store activates its own processes.
        if (direct.has(r[0]) && r[1] === "depends-on") direct.add(r[2]);
        if (scoped && !direct.has(r[0]) && ["depends-on", "stored-in"].includes(r[1])) continue;
        if (retrievalScope.has(r[0])) include(r, r[2]);
        else if (scope.has(r[0]) && !candidate?.rule) {scope.add(r[2]); edges.add(r);}
      }
      if (r[1] === "constrains" && appliesTo(r[2])) {
        include(r, r[0]);
        direct.add(r[0]);
      }
    }
    for (const n of nodes.filter(current)) {
      const incoming = relations(n).some(r => r.kind === "constrains" && r.targets.some(id =>
        (scoped ? direct.has(id) : retrievalScope.has(id)) || selected.has(id)));
      if (incoming || applicable(n)) selected.set(n.id, n);
    }
    for (const n of selected.values()) {
      // Association retains navigation and coverage, not every sibling's full text.
      for (const id of ids(n.fields.get("About"))) {
        if (scoped && !retrievalScope.has(id)) provenance.add(id);
        else scope.add(id);
      }
      for (const relation of relations(n).filter(r => r.kind === "requires")) for (const id of relation.targets) {
        if (id.startsWith("ENT-")) {scope.add(id); retrievalScope.add(id); direct.add(id);}
        else {
          const dependency = nodes.find(candidate => candidate.id === id && current(candidate));
          if (dependency) selected.set(id, dependency);
          else gaps.push(`${n.id}: required current memory ${id} is unresolved`);
        }
      }
    }
    changed = scope.size + retrievalScope.size + selected.size + direct.size !== before;
  }
  for (const r of edges) if (!retrievalScope.has(r[0]) && !provenance.has(r[0]) && r[1] !== "constrains") {
    gaps.push(`Associated route ${r[0]} ${r[1]} ${r[2]} requires applicability review.`);
  }
  const navigationCandidates = nodes.filter(n => current(n) && !selected.has(n.id) &&
    (ids(n.fields.get("About")).some(id => scope.has(id)) || relations(n).some(r =>
      r.kind === "constrains" && r.targets.some(id => scope.has(id))))).map(n => ({
      id:n.id, type:n.type, status:n.status, about:ids(n.fields.get("About")),
      source:n.fields.get("Source / checked")}));
  if (navigationCandidates.length) gaps.push("Associated records need an applicability review; navigation alone does not establish their obligations.");
  for (const n of nodes.filter(current)) for (const relation of relations(n)) {
    if (!["supersedes", "conflicts"].includes(relation.kind)) continue;
    for (const id of relation.targets) {
      const target = nodes.find(candidate => candidate.id === id);
      if ((selected.has(n.id) || selected.has(id) || scope.has(id)) &&
          (relation.kind === "conflicts" || (target && current(target)))) {
        gaps.push(`${n.id}: ${relation.kind} ${id} requires source/status reconciliation`);
      }
    }
  }
  for (const n of selected.values()) {
    if (n.status !== "ACTIVE") gaps.push(`${n.id}: ${n.status} requires source reconciliation`);
    if (n.type === "POINTER") gaps.push(`${n.id}: protected evidence requires its authorized retrieval boundary`);
  }
  const coverageRefs = new Map();
  for (const [i,r] of rows(content, headings[3], /^Source \/ participant$/i).entries()) {
    if ((ids(r[2]).some(id => scope.has(id)) || ids(r[3]).some(id => selected.has(id))) &&
        ["PARTIAL", "CONFLICT", "UNAVAILABLE"].includes(r[4])) {
      const gap = `Source coverage ${r[0]}: ${r[4]}`;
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
    about: ids(n.fields.get("About")), recallWhen: n.fields.get("Recall when"),
    because: n.fields.get("Because"), apply: n.fields.get("Apply"), avoid: n.fields.get("Avoid"),
    verify: n.fields.get("Verify"), scope: n.fields.get("Applies / exceptions"),
    ownerGate: n.fields.get("Owner gate"), returnWhen: n.fields.get("Return / close when"),
    relations: n.fields.get("Relations"), source: n.fields.get("Source / checked"),
    ...(n.type === "POINTER" ? {protectedPointer: n.fields.get("Protected pointer (POINTER only)") ?? null} : {})}));
  const result = {...base, ...identity, status: gaps.length ? "NEEDS_DISCOVERY" : "RECALL_CANDIDATE",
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
      anchors: result.anchors.map(({id, kind, name}) => ({id, kind, name:name.split(/\s*[/;]\s*/,1)[0]})),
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

export async function memoryRecallCommand(args, {validateGraph, manifest}) {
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
    const result = deriveMemoryRoute(graph.text, opts.get("--request"), {scope,cursor});
    if (cursor && !result.page) return {...base, status:"BLOCKED", code:"MEMORY_RECALL_CURSOR_INVALID"};
    return result;
  } catch {
    return {...base, status: "BLOCKED", code: "MEMORY_RECALL_READ_FAILED"};
  }
}
