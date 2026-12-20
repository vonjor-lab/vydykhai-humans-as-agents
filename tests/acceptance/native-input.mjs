// Judge only. Compare model-visible text without invoking a model or using a live profile.
// Run from this checkout with trusted kit paths. Only sizes leave the disposable projects.
import assert from "node:assert/strict";
import {execFileSync} from "node:child_process";
import {mkdirSync,mkdtempSync,readFileSync,realpathSync,rmSync,writeFileSync} from "node:fs";
import {tmpdir} from "node:os";
import {join,resolve} from "node:path";

const kits=process.argv.slice(2).map(p=>realpathSync(resolve(p)));
assert.ok(kits.length>=2 && new Set(kits).size===kits.length,"Supply distinct control kits and the candidate last");
const local="Retain the local marker R91.", task="Check retained case L51.";
const once=(text,marker)=>assert.equal(text.split(marker).length,2,"Missing or repeated "+marker);

function* textParts(value) {
  if (!value || typeof value!=="object") return;
  if (typeof value.text==="string") yield value.text;
  else for (const child of Object.values(value)) yield* textParts(child);
}

const plain=new Map();
for (const kit of [null,...kits]) {
  const lab=realpathSync(mkdtempSync(join(tmpdir(),"vdhi-input-")));
  try {
    const project=join(lab,"project"), home=join(lab,"home"), config=join(home,".codex");
    mkdirSync(config,{recursive:true});
    mkdirSync(join(project,"src"),{recursive:true});
    const run=(cwd,bin,...args)=>execFileSync(bin,args,{cwd,encoding:"utf8",timeout:30000,
      env:{PATH:process.env.PATH,HOME:home,CODEX_HOME:config,TMPDIR:lab,LANG:"C.UTF-8",GIT_CONFIG_NOSYSTEM:"1"}});
    run(project,"git","init","-q");
    writeFileSync(join(project,"AGENTS.md"),local+"\n");
    writeFileSync(join(config,"config.toml"),'[projects.'+JSON.stringify(project)+']\ntrust_level = "trusted"\n');
    if (kit) {
      run(project,process.execPath,join(kit,"scripts/vydykhai.mjs"),"install",project);
      run(project,process.execPath,"scripts/vydykhai.mjs","doctor",project,"--offline");
    } else console.log(run(project,"codex","--version").trim());
    const version=kit ? JSON.parse(readFileSync(join(kit,"vydykhai.json"))).version : "plain";
    for (const dir of [".","src"]) {
      const parts=[...textParts(JSON.parse(run(join(project,dir),"codex","debug","prompt-input",task)))];
      const text=parts.join("\n");
      once(text,local);
      once(text,task);
      if (kit) {
        once(text,readFileSync(join(kit,"docs/AGENTS_CORE.md"),"utf8").trim());
        for (const skill of ["project-launch","start-work","accept-work","framework-orchestrator","daily-alignment"])
          once(text,"/"+skill+"/SKILL.md");
      }
      if (kit===kits.at(-1)) {
        once(text,"docs/workflows/events.md");
        assert.ok(!text.includes("**Dispatch or material resume**"));
      }
      const bytes=Buffer.byteLength(text);
      if (!kit) plain.set(dir,bytes);
      console.log(JSON.stringify({version,dir,bytes,added:bytes-plain.get(dir)}));
    }
  } finally {
    rmSync(lab,{recursive:true,force:true});
  }
}
