// Judge side only. Read pre-approved manifests, never execute a project or log private paths.
import {createHash} from "node:crypto";
import {readFileSync, mkdirSync, writeFileSync} from "node:fs";
import {join} from "node:path";
import {fileURLToPath} from "node:url";
import {schedule,template} from "../a8-final-trial.mjs";

const candidate="8871516f7606e888c95ef4b549e0726ad2b0eef0";
const hash=bytes=>createHash("sha256").update(bytes).digest("hex");
const digest=x=>typeof x==="string" && /^[a-f0-9]{64}$/.test(x);
function check(ok,reason){if(!ok)throw new Error(reason);}
export function freeze(read){
  const plan=template();
  check(plan.protocol==="d8c4c42927f35c7318467fa6fdafbfee27a21de2b5ceaca6ab8dae88b48f6a79","protocol");
  check(hash(readFileSync(new URL("../a8-final-trial.mjs",import.meta.url)))===
    "3714fc1840fb485fd77d93c00ac24da5a7f21f19c961d39a3e471bb6839fdfc3","judge");
  plan.final=candidate;
  const harness=read("harness");
  const h=JSON.parse(harness);
  check(h.a8===plan.a8 && h.final===candidate,"wrong source pair");
  check(["adapter","judge","accounting","tools"].every(k=>digest(h[k])),"harness evidence");
  plan.harness=hash(harness);
  plan.profiles=h.profiles;
  for(const name of Object.keys(plan.cases)){
    const bytes=read(name), c=JSON.parse(bytes);
    check(c.kind===name && ["snapshot","request","rights","oracle","baselineFailure","knownFixPass"]
      .every(k=>digest(c[k])),name+" manifest");
    check(c.baselineFailure!==c.knownFixPass,name+" control evidence");
    // Match the independently expected inputs against bytes observed INSIDE the filtered copy.
    const roles=name==="local"?["source"]:["source","receiverContract","examples"];
    check(roles.every(k=>Object.hasOwn(c.required,k)) &&
      Object.entries(c.required).every(([k,v])=>digest(v) && c.observed?.[k]===v),name+" incomplete host inputs");
    plan.cases[name]=hash(bytes);
  }
  return {plan,matrix:schedule(plan)};
}
if(process.argv[1]===fileURLToPath(import.meta.url)){
  try{
    const [src,dest]=process.argv.slice(2);
    const frozen=freeze(name=>readFileSync(join(src,name+".json")));
    mkdirSync(dest); // refuse to reuse an earlier trial
    for(const [name,value] of Object.entries(frozen)){
      const bytes=JSON.stringify(value,null,2)+"\n";
      writeFileSync(join(dest,name+".json"),bytes,{flag:"wx",mode:0o400});
      console.log(hash(bytes),name+".json");
    }
  }catch(e){
    const reason=/^(?:wrong source pair|protocol|judge|harness evidence|(?:team|flow|local) (?:manifest|incomplete host inputs|control evidence))$/.test(e.message)
      ?e.message:"check manifests, profiles and unused output directory";
    console.error("INCOMPLETE",reason);
    process.exitCode=2;
  }
}
