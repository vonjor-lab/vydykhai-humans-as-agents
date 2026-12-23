// Judge only. Optional replay of the archived Focus-SpannerCG comparison.
// Read isolated public source trees and frozen observations. No project execution.
import {readFileSync,readdirSync} from "node:fs";
import {resolve,join} from "node:path";
import {readScope} from "../../scripts/work-focus.mjs";
import {openCodeMap,compose} from "../../scripts/compose.mjs";
import assert from "node:assert/strict";
const root=resolve(process.argv[2]);
const reference=JSON.parse(readFileSync(join(root,"results/reference.json")));
const traces=JSON.parse(readFileSync(join(root,"results/traces.json")));
for(const suite of ["small","real"]) {
  const dir=join(root,suite);
  const scope=readdirSync(dir,{recursive:true}).filter(x=>/\.(mjs|ts)$/.test(x)).sort();
  const files=await readScope(scope,dir,true);
  for(const name of scope) files[name]=files[name].toString("utf8");
  const pool=suite==="small"?scope.filter(p=>p.startsWith("tests/")):Object.keys(traces);
  const map=await openCodeMap(process.env.VYDYKHAI_SPANNERCG);
  const rows=[];
  try {
    for(const {target,known} of reference.suites[suite].rows){
      const r=await compose({request:"inspect "+target,scope,targets:[target]},files,undefined,files,{map});
      const {impact}=r;
      const seen=new Set([...impact.affected,...(impact.review??[])]);
      const matched=known.filter(p=>seen.has(p));
      rows.push({target,status:r.status,reason:r.reason,index:impact.index,matched:matched.length,
        missed:known.length-matched.length,extra:pool.filter(p=>seen.has(p)&&!known.includes(p)).length,
        indexOmissions:impact.indexOmissions??[],unresolved:impact.unresolved.length});
    }
    console.log(JSON.stringify({suite,files:scope.length,rows}));
    assert.ok(rows.length===8 && rows.every(r=>r.status==="PREPARED" && r.index==="SpannerCG@0.1.19"));
    assert.equal(rows.reduce((n,r)=>n+r.matched,0),suite==="small"?12:39);
  } finally {await map.close();}
}
