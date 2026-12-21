// Maintainer-only demonstration. No project paths, model calls or publication.
import assert from "node:assert/strict";
import {spawnSync} from "node:child_process";
import {mkdtempSync,readFileSync,writeFileSync,rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {fileURLToPath} from "node:url";
import {graph} from "../adoption-fixture.mjs";

const lab=mkdtempSync(join(tmpdir(),"memory-trial-"));
const cli=fileURLToPath(new URL("../../scripts/vydykhai.mjs",import.meta.url));
function run(args,status=0,input) {
  const script=args[0]==="install"?cli:join(lab,"scripts/vydykhai.mjs");
  const p=spawnSync(process.execPath,[script,...args],{cwd:lab,encoding:"utf8",timeout:30000,
    env:{HOME:lab,PATH:process.env.PATH,TMPDIR:lab},input:input && JSON.stringify(input)});
  assert.equal(p.status,status,p.stderr||p.stdout.slice(-250));
  if (args[0]!=="install") return JSON.parse(p.stdout);
}
const doctor=(file,status)=>run(["doctor","--offline","--graph",file,"--mode","review","--json"],status);
const map=(file,request,status)=>run(["memory-recall","--map","--graph",file,"--request",request],status);
const symptom="при повторном открытии пропала цена";
const original=graph()
  .replace("CURRENT | fixture | declared route","CURRENT | quotation | check MEM-RATE")
  .replace("NEXT | fixture | declared route","NEXT | inventory | check MEM-GOAL !MEM-RATE")
  .replace("CROSS_DOMAIN | fixture | declared route","CROSS_DOMAIN | supplier offer | check ENT-QUOTE>ENT-DATA>ENT-DOWNSTREAM MEM-DOWNSTREAM")
  .replace("PRIOR_MISS | fixture | declared route","PRIOR_MISS | "+symptom+" | check MEM-RATE");

try {
  run(["install",lab]);
  writeFileSync(join(lab,"before.md"),original);
  const first=doctor("before.md",2);
  const before=map("before.md",symptom,2);
  assert.equal(before.reason,"NO_ANCHOR_MATCH");
  console.log("1. Строк в исходном графе —",first.memoryReview.total,"\nЗапрос «"+symptom+"» →",before.reason);
  const proposal=run(["memory-recall","--audit","--graph","before.md","--candidate","draft.md"],0,{
    graphSha256:first.memoryHealth.graphSha256,
    checks:["quotation",symptom].map(request=>({request,required:["MEM-RATE"]})),
    refine:{id:"MEM-RATE",recallWhen:symptom,apply:"Читать сохранённую цену в целых центах, включая ноль.",
      because:"Только отсутствие цены разрешает пересчёт.",verify:"Повторное открытие с нулём, с ценой и без цены.",
      source:"decision-1 revision-3"}});
  assert.equal(proposal.status,"DRAFT_ONLY");
  console.log("2. Уточнено одно правило в отдельной копии",proposal.id,proposal.status);
  const second=doctor("draft.md",0);
  assert.equal(second.memoryReview.total,first.memoryReview.total);
  assert.equal(second.memoryHealth.status,"PROBES_MATCH");
  const found=map("draft.md","Почему "+symptom+"?");
  assert.ok(found.rules.includes("MEM-RATE"));
  assert.ok(!JSON.stringify(found).includes("ENT-OTHER"));
  writeFileSync(join(lab,"rule.ts"),"// public example");
  const result=run(["work","--focus"],0,{graph:"draft.md",request:symptom,targets:["rule.ts"]});
  assert.match(JSON.stringify(result.focus),/включая ноль/);
  console.log("3. Новый процесс получил правило о нуле. Проверок —",second.memoryHealth.checked,second.memoryHealth.status);
  console.log("Зачем",found.why,"\nОткуда",found.from,"\nКуда",found.to,"\nГде искать проверки",found.rules);
  const edited=readFileSync(join(lab,"draft.md"),"utf8");
  writeFileSync(join(lab,"missing.md"),edited.replace("ENT-DOWNSTREAM | consumes | ENT-DATA","ENT-DOWNSTREAM | serves | ENT-GOAL"));
  const loss=doctor("missing.md",2);
  assert.equal(loss.memoryHealth.findings[0].reason,"BROKEN_TRANSFER");
  console.log("4. Удалили связь в копии",loss.memoryHealth.findings[0]);
  assert.equal(readFileSync(join(lab,"before.md"),"utf8"),original);
  console.log("Оригинал сохранён. Испытание проверяет поиск и связи. Правильность решения требует отдельной проверки поведения.");
} finally {rmSync(lab,{recursive:true,force:true});}
