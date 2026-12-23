// Judge-side frozen revision inventory. No runtime installation or product access.
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {parseSnapshot,deriveMemoryRoute} from "../../scripts/memory-route.mjs";
import {compareInventory,memoryHealth,reviewPage} from "../../scripts/memory-review.mjs";
import {validateMemoryGraph} from "../../scripts/vydykhai.mjs";
const read=path=>readFileSync(new URL("../../"+path,import.meta.url),"utf8");
const manifest=JSON.parse(read("vydykhai.json"));
const graph=read("docs/evidence/next-history.md");
const ranges= [
  ["A1", "595aa6a0f7ba0210bf00871a5f8d08d1efb188a6"],
  ["A2", "78ab72cfaa5f6519cf50290f3f2ab025c86de03e"],
  ["A3", "2673256874f2e8ce075c5c6322d662647c4befa1"],
  ["A4", "392cd4dc36f2ce90cbb114bd22696c47a1b1c056"],
  ["A5", "6cf2059ef9163b45c437b84efe11c12969caa099"],
  ["A6", "3d20643c9d67c320f703343b9ce48f60bab86388"],
  ["A7", "6f4dfa233a5bee4cd92116e0fb885a28632070c4"],
  ["A8", "5476e49ec54bc1d4fb0b88880fec842b0356e4b9"],
  ["A9", "98e3285326bd7a707712dead00473ac8b9e304a6"],
  ["A10", "9e9b8dc84baf0c8a937a457159d1944da3e01fed"],
  ["A8 Integration", "8871516f7606e888c95ef4b549e0726ad2b0eef0"],
  ["A8 acceptance", "90990b6946eaac95bfaee387d4e0d16920932e8f"],
  ["A8 Final", "2b49523281c982268fd64f13c59cd8de9bd5f837"],
  ["RC1", "0f2c46d98046f81aa6d81d8b0d673c15081d1cb3"],
  ["RC2", "15249879b626887003462c69d8e6087cc3e84c22"],
  ["RC3", "e80e8a5cee754097ed83f220c003523a8dacb19d"],
  ["RC3.1", "0410a6e18f1f0e9b4780bfa4dfe0e17c719ff0a9"],
  ["RC3.2", "1733acde816272473c7dd64a3f73e07ead508027"],
  ["Final pilot", "65cdfeca9454aac912be2fa11c59375714ffd831"],
  ["Final Patch", "57fe9f8bb10fccbbe484867b94a393a1c302ce3f"],
  ["Lean", "db66801a8747f8d71df9ad8d3982eac51c2cd265"],
  ["Closed modules", "c9cc98e22b7db93ba5b4503d9e62ed122625064f"],
  ["First Pass", "1f83553b398790c2ab3f30509536f8d954b4f17d"],
  ["Native", "83b974f2ef6bd66f21d6f0c510ef4466ff1a8258"],
  ["Direct", "59821c51196e07fde6e5994da48a0c8e41ba0bff"],
  ["Guarded comparison", "fd2bff39b8b9062ec1a70dcfa9cb1d9026118664"],
  ["Retained", "661e69ec6719ed528c347f3558eab0ab445f2601"],
  ["Lab lifecycle", "ee98c21e55e44bce633773a18332b4d612a1bd3e"],
  ["Memory", "0ed768b6bf38e6cd71aafefc52b97b4f31a3d79a"],
  ["Audit 2.1.18", "07e6141705353fe442f7b721fdf6df2b2e375cec"],
  ["Evidence 2.1.19", "e030ac0eaa10cc1da185466cad8c9a72bfe79342"],
  ["Clean consumer", "5dfc432a7088092d92dcae7c3eba990aaf27e36d"],
  ["Shared memory 2.2.1", "9f7dc786dc6e687981361f49f7c647608197285a"],
  ["Increment 2.1.68", "f05cdf0e9859ee219993dc542a7ca8cc68795064"],
  ["Reproducible delivery", "cb56dc155b3d050264547a195411e85f597ae8ea"],
  ["Visible owner", "d7bdadefc4a6f3a8d9d4c760b81d06df7c323f2e"],
  ["Standalone pilot", "ace30a28d93c7b841e74bf332326467dc6fab8ad"],
  ["MEM237","S1-S4"],
  ["Next","c067141e5725a2a979c3a680c4fd987dca2aab7e"],
  ["NEXT238","S1-S4"],
  ["Continuity","5773195eca3b73a0b5fbbf0e92c9275bc5741c1b"],
  ["CONT239","27-sessions"],
  ["Reuse","f6fe5a5a892533b9c3298e4ed34b7237c7b8fd64"],
  ["REUSE2310","12-sessions"]
];
const validate=g=>validateMemoryGraph(g,manifest,{inspectionOnly:true});
assert.deepEqual(validate(graph),[]);
const entries=[];
let cursor;
do {
  const page=reviewPage(graph,cursor);
  assert.equal(page.offset,entries.length);
  assert.equal(page.flagged+page.pageMisses,0);
  entries.push(...page.rows);
  cursor=page.next;
  if (!cursor) assert.equal(entries.length,page.total);
} while(cursor);
const expectations=[["запись нового решения","ENT-RECALL",
  "Владелец передаёт условие, основание и источник. Программа оформляет черновик. Независимый проверяющий задаёт решение и проверку один раз, сверяет с оригиналом и указывает основания. Разрешение на действие проверяется отдельно.",
  "Повторить запись без дублирования. Сменить исполнителя и проверить применение на новом входе."],
  ["почему забыли договорённость","ENT-RECALL",
  "Показать применимые правила до чтения архива. Проверить изменившееся основание и всех получателей. При нехватке места сохранить условия и запреты либо явно остановить передачу.",
  "Сопоставить чтение до первой правки, поведение при неизменных данных и реакцию на замену источника."]];
const summary=compareInventory(graph,graph,{ranges,expectations});
const misleading=graph.replace("Программа оформляет черновик.","Программа сразу публикует решение.");
assert.equal(memoryHealth(misleading).status,"PROBES_MATCH");
assert.equal(compareInventory(graph,misleading,{ranges,expectations}).issues[0].reason,"CHECK_MEANING");
assert.equal(summary.status,"READY_FOR_REVIEW");
assert.equal(summary.sourceCount,ranges.length);
const snapshot=parseSnapshot(graph);
for (const n of snapshot.nodes) {
  const result=deriveMemoryRoute(graph,n.fields.get("Recall when"),{impact:true});
  if (n.status==="DORMANT") {
    assert.ok(!result.items?.some(x=>x.id===n.id));
  } else {
    assert.equal(result.status,"RECALL_CANDIDATE");
    assert.ok(result.items.some(x=>x.id===n.id));
  }
}
// The four live queries cannot detect the loss of this rejected source.
const loss=graph.split("\n").filter(x=>!x.startsWith("| Direct | ")).join("\n");
assert.deepEqual(validate(loss),[]);
assert.equal(memoryHealth(loss).status,"PROBES_MATCH");
const report=compareInventory(graph,loss,{ranges});
assert.equal(report.status,"NEEDS_DISCOVERY");
assert.deepEqual(report.issues.map(i=>i.reason),["MISSING_SOURCE","LOST_HISTORY"]);
const omitted=compareInventory(loss,loss,{ranges});
assert.deepEqual(omitted.issues.map(i=>i.reason),["MISSING_SOURCE"]);
console.log({revisionSources:ranges.length-4,trialSummaries:4,rows:entries.length,nodes:snapshot.nodes.length,
  probes:memoryHealth(graph).checked,removedHistory:report.issues.map(i=>i.reason),
  initiallyMissing:omitted.issues[0].reason,original:summary.status,semanticTruth:summary.semanticTruth});

// Rehearse approval in memory on a synthetic owner input. The reviewer must
// establish actual authority independently when running the model experiment.
const {reviewInventory,recheck,knowledge}=await import("../../scripts/memory-review.mjs");
const basis=[[0,["scripts/memory-change.mjs","docs/workflows/memory-recall.md"]],
  [1,["scripts/memory-review.mjs","docs/workflows/memory-recall.md"]]];
const inputs=async paths=>Object.fromEntries(paths.map(p=>[p,read(p)]));
const verifiedSnapshot=await reviewInventory(graph,graph,{ranges,expectations,basis},inputs);
const route=snapshot.impact(expectations[1][0]);
const show=async read=>knowledge(route,await recheck(route,graph,JSON.stringify(verifiedSnapshot),read));
const ready=await show(inputs);
assert.equal(ready.reuseFacts.length,2);
assert.equal(ready.executionAuthorized,false);
const stale=await show(async paths=>({...await inputs(paths),"scripts/memory-review.mjs":"replacement"}));
assert.deepEqual(stale.changed,["MEM-LOOKUP"]);
assert.equal(stale.retained.length,1);
assert.equal(stale.status,"NEEDS_DISCOVERY");
console.log({stable:ready.reuseFacts,stale:stale.changed,retained:stale.retained.map(n=>n.id)});
