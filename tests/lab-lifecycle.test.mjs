import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn,spawnSync} from 'node:child_process';
import {mkdir,mkdtemp,realpath,readdir,readFile,rm,writeFile,statfs,symlink} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {setTimeout as delay} from 'node:timers/promises';

const source=fileURLToPath(new URL('../',import.meta.url));
const supported=process.platform!=='win32' && spawnSync('python3',['-I','-c','import fcntl']).status===0;
const check=(name,fn)=>test(name,{skip:!supported,timeout:40000},fn);
const py=join(source,'tools/vydykhai-lab.py');
async function fixture(t,install=false){
  const root=await mkdtemp(join(await realpath(tmpdir()),'lab-test-'));
  t.after(()=>rm(root,{recursive:true,force:true}));
  const pool=join(root,'pool');
  let file=py;
  if(install){
    const kit=join(root,'kit');
    await mkdir(kit);
    const r=spawnSync(process.execPath,[join(source,'scripts/vydykhai.mjs'),'install',kit],{encoding:'utf8'});
    assert.equal(r.status,0,r.stderr);
    file=join(kit,'tools/vydykhai-lab.py');
    assert.equal(await readFile(file,'utf8'),await readFile(py,'utf8'));
  }
  const args=['-I',file,pool];
  const call=(...parts)=>spawnSync('python3',[...args,...parts],{encoding:'utf8',timeout:10000});
  const ok=(...parts)=>{const r=call(...parts);assert.equal(r.status,0,r.stderr);return JSON.parse(r.stdout||'{}')};
  const job=(work,code,peak=1048576)=>['run','--work',work,'--owner','task','--base','accepted-A',
    '--peak',String(peak),'--disposable','--','python3','-I','-c',code];
  ok('init','--floor','1048576');
  const idle=async()=>{
    assert.deepEqual(ok('sweep').jobs,{});
    assert.deepEqual((await readdir(pool)).sort(),['lock','pool.json']);
  };
  return {root,pool,args,job,call,ok,idle};
}

check('installed lab reclaims 20 successful runs, a failed job and missing executable',async t=>{
  const {job,ok,call,idle,pool}=await fixture(t,true);
  for(let i=0;i<20;i++)ok(...job('same','open("copy","wb").write(b"x"*10240)'));
  assert.equal(call(...job('bad','open("copy","w").write("test");exit(7)')).status,7);
  assert.equal(call(...job('bad','').slice(0,-4),'/nonexistent/exec').status,126);
  assert.equal(call('init','--floor','1').status,125);
  assert.equal(call(...job('x','pass').filter(x=>x!=='--disposable')).status,2);
  assert.deepEqual((await readdir(pool)).sort(),['lock','pool.json']);
  await idle();
});

check('result survives failure and executor change, transfer is bound and cannot overwrite',async t=>{
  const {job,call,ok,idle,root,pool}=await fixture(t);
  const r=call(...job('job','import os;open("cache","w").write("scratch");open(os.environ["VDHI_RESULT"]+"/unique","w").write("only");exit(3)'));
  assert.equal(r.status,3);
  const {run}=ok('sweep').jobs.job;
  assert.equal(call(...job('job','pass')).status,125);
  assert.deepEqual(await readdir(join(pool,run)),['result']);
  const target=join(root,'delivered');
  const take=(id,actor,dest)=>['take','--work','job','--run',id,'--owner',actor,'--to',dest];
  for(const a of [take('stale','task',target),take(run,'other',target),take(run,'task',root),take(run,'task',join(pool,'dir'))])
    assert.equal(call(...a).status,125);
  assert.equal(ok(...take(run,'task',target)).status,'MOVED');
  await idle();
  assert.equal(await readFile(join(target,'result','unique'),'utf8'),'only');
  assert.equal(call(...take(run,'task',target)).status,125);
});

check('unknown links and unregistered files stay intact, independent work continues',async t=>{
  const {job,call,ok,root,pool}=await fixture(t);
  const sentinel=join(root,'protected');
  await writeFile(sentinel,'untouched');
  const code='import os;os.symlink('+JSON.stringify(sentinel)+',"link")';
  assert.equal(call(...job('linked',code)).status,125);
  const {run}=ok('status').jobs.linked;
  const dir=join(pool,run);
  await writeFile(join(dir,'unknown'),'only');
  assert.equal(call('sweep').status,125);
  assert.equal(await readFile(join(dir,'unknown'),'utf8'),'only');
  assert.equal(await readFile(sentinel,'utf8'),'untouched');
  ok(...job('other','pass'));
  const alias=join(root,'alias');
  await symlink(pool,alias);
  assert.equal(spawnSync('python3',['-I',py,alias,'sweep']).status,125);
});

check('one shared budget, three private writers, duplicate rejected, TERM and orphan recovery',async t=>{
  const {args,job,call,ok,idle,root,pool}=await fixture(t);
  const fs=await statfs(pool,{bigint:true});
  const available=fs.bavail*fs.bsize;
  const children=[];
  t.after(()=>children.forEach(child=>{if(child.exitCode===null && child.signalCode===null)child.kill('SIGTERM')}));
  async function start(work,peak){
    const code='import time,os;open("private","w").write(os.environ["VDHI_RUN"]);time.sleep(25)';
    const child=spawn('python3',[...args,...job(work,code,peak)],{stdio:'ignore'});
    children.push(child);
    const ended=new Promise(resolve=>child.once('exit',(status,signal)=>resolve({status,signal})));
    for(let i=0;i<100;i++){
      const state=JSON.parse(await readFile(join(pool,'pool.json'),'utf8'));
      const row=state.jobs[work];
      if(row && await readFile(join(pool,row.run,'scratch/private'),'utf8').catch(()=>null)===row.run)
        return {row,child,ended};
      await delay(20);
    }
    assert.fail('writer did not start');
  }
  const [a,b,c]=await Promise.all([start('A',available*6n/10n),start('B'),start('C')]);
  assert.equal(new Set([a,b,c].map(x=>x.row.run)).size,3);
  assert.equal(call(...job('A','pass')).status,125);
  assert.match(call(...job('D','pass',available*6n/10n)).stderr,/INSUFFICIENT_CAPACITY/);
  assert.deepEqual(ok('sweep').dispositions,{A:'ACTIVE',B:'ACTIVE',C:'ACTIVE'});
  a.child.kill('SIGTERM'); b.child.kill('SIGTERM');
  assert.equal((await a.ended).status,143);
  assert.equal((await b.ended).status,143);
  // A killed supervisor cannot authorize deletion while the process group still lives.
  c.child.kill('SIGKILL');
  assert.equal((await c.ended).signal,'SIGKILL');
  assert.equal(ok('sweep').dispositions.C,'ACTIVE');
  process.kill(c.row.group,'SIGTERM');
  for(let i=0;i<40 && ok('sweep').jobs.C;i++)await delay(30);
  await idle();
});

check('the installed work hygiene comparator reads a preassigned run and distinguishes staging from delivery',async t=>{
  const {job,ok,root,call}=await fixture(t,true);
  const id='1'.repeat(32);
  const checkpoint={receiptId:'R',resources:{phase:'run',ids:['temp:lab-'+id,'output:lab-'+id]}};
  const command=job('one','import os;open(os.environ["VDHI_RESULT"]+"/proof","w").write("ok")');
  command.splice(1,0,'--run',id);
  ok(...command);
  const plan=()=>{
    const observation=ok('observe','--run',id,'--receipt','R');
    const r=spawnSync(process.execPath,[join(root,'kit/scripts/vydykhai.mjs'),'work','--hygiene'],
      {input:JSON.stringify({checkpoint,observation}),encoding:'utf8'});
    assert.equal(r.status,0,r.stderr+' '+r.stdout);
    return JSON.parse(r.stdout).plan.map(x=>x.next);
  };
  assert.deepEqual(plan(),['ABSENT','PRESERVE_AND_REVIEW']);
  command[command.indexOf('one')]='two';
  assert.match(call(...command).stderr,/RUN_CONFLICT/);
  ok('take','--owner','task','--work','one','--run',id,'--to',join(root,'archive'));
  assert.deepEqual(plan(),['ABSENT','ABSENT']);
  assert.equal(await readFile(join(root,'archive/result/proof'),'utf8'),'ok');
});
