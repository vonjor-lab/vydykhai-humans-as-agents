// Owner-only qualification of a single-file Node release, outside ordinary work.
// The caller supplies approved source bytes, frozen dependencies and a trusted
// independent consumer. Never execute a worker command or fall back to the host.
import {execFile} from "node:child_process";
import {promisify} from "node:util";
import {mkdtemp, mkdir, writeFile, rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import path from "node:path";
import {moduleBoundary} from "./module-access.mjs";
import {sha256,canonicalJson} from "./memory-brief.mjs";

const need = (v,code)=>{ if (!v) throw Error(code); };
const bytes = v=>typeof v==="string" || Buffer.isBuffer(v);
const run = promisify(execFile);
export async function verifyModulePackage({moduleAccess,files,build,consumer,releases={}}) {
  const boundary=moduleBoundary(moduleAccess,Object.keys(files));
  const owners=moduleAccess.modules.filter(m=>m.intent!=="consume");
  need(owners.length===1 && bytes(consumer) && consumer.length && Object.hasOwn(files,build),"MODULE_PACKAGE_INPUT");
  const [root]=owners[0].privatePaths;
  const snapshot=new Map(), hashes=[];
  function add(name,data) {
    need(bytes(data) && !snapshot.has(name),"MODULE_PACKAGE_INPUT");
    const buffer=Buffer.from(data);
    snapshot.set(name,buffer);
    hashes.push([name,sha256(buffer)]);
  }
  for (const file of Object.keys(files).sort()) {
    need(file.startsWith(root+"/") && !file.split("/").some(part=>[".git","node_modules"].includes(part)),
      "MODULE_PACKAGE_INPUT");
    add("src/"+file.slice(root.length+1),files[file]);
    need(!boundary.check(file,String(files[file])),"MODULE_PATH_ESCAPE");
  }
  const dependencies=moduleAccess.modules.filter(m=>m.intent==="consume");
  for (const {id,release} of dependencies) {
    need(/^(?:@[a-z0-9-]+\/)?[a-z][a-z0-9-]*$/.test(id) && Object.hasOwn(releases,id) &&
      bytes(releases[id]) && sha256(releases[id])===release.artifact.sha256,"MODULE_RELEASE_CHANGED");
    add("node_modules/"+id+"/package.json",'{"exports":"./public.mjs"}');
    add("node_modules/"+id+"/public.mjs",releases[id]);
  }
  add("check.mjs",consumer);
  const pin=sha256(canonicalJson([moduleAccess,build,hashes]));
  need(process.platform==="linux","MODULE_ISOLATION_UNAVAILABLE");
  const directory=await mkdtemp(path.join(tmpdir(),"vdhi-build-"));
  try {
    for (const [name,data] of snapshot) {
      const file=path.join(directory,name);
      await mkdir(path.dirname(file),{recursive:true});
      await writeFile(file,data,{flag:"wx",mode:0o400});
    }
    const sandbox=["--unshare-all","--die-with-parent","--new-session","--clearenv",
      "--ro-bind","/lib","/lib","--ro-bind","/lib64","/lib64","--ro-bind",process.execPath,"/node","--dev","/dev"];
    const mount=name=>["--ro-bind",path.join(directory,name),"/"+name];
    async function stage(entry,names,reason,options=[]) {
      try {
        const {stdout}=await run("/usr/bin/bwrap",[...sandbox,...names.flatMap(mount),...(dependencies.length?mount("node_modules"):[]),
          "--chdir",path.posix.dirname(entry),"--","/node",...options,entry],
          {encoding:"buffer",timeout:10000,maxBuffer:8*1024*1024,env:{}});
        return stdout;
      } catch (e) { throw Error(e.code==="ENOENT"?"MODULE_ISOLATION_UNAVAILABLE":reason); }
    }
    const artifact=await stage("/src/"+build.slice(root.length+1),["src"],"MODULE_BUILD_FAILED");
    need(artifact.length,"MODULE_BUILD_EMPTY");
    await writeFile(path.join(directory,"release.mjs"),artifact,{flag:"wx",mode:0o400});
    await stage("/check.mjs",["check.mjs","release.mjs"],"MODULE_CONSUMER_FAILED",["--import","file:///release.mjs"]);
    return {inputs:pin,artifact:sha256(artifact),node:process.version,productAccepted:false};
  } finally { await rm(directory,{force:true,recursive:true}); }
}
