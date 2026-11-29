import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {DatabaseSync} from 'node:sqlite';
import {randomBytes,randomUUID} from 'node:crypto';
import {mkdtemp,mkdir,readFile,writeFile,readdir,rename,rm,unlink,access} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';
import {createExamService} from './exam-service.mjs';
import {createAccessLog} from './access-log.mjs';
import {createRecoveryJournal} from './recovery-journal.mjs';
import {readOperationsPolicy} from './operations-policy.mjs';
import {createOperationsLedger} from './operations-ledger.mjs';
import {approveOperationsPolicy,runOperations,readOperationsStatus,watchOperations,readOperationsExpiryInventory,applyOperationsExpiry,inspectOperationsCustody,restoreOperationsCustody,planOperationsOffsiteExpiry,applyOperationsOffsiteExpiry} from './operations.mjs';
import {acquireFileLease} from './maintenance-lock.mjs';
import {erasureGroups,residualGroups} from './live-erasure.mjs';
import {verifyPersonalStore} from './verify-personal-store.mjs';
const ring=()=>({activeId:'test',keys:{test:randomBytes(32).toString('base64')}}),password='Operations-synthetic-2026!';
async function fixture(t){
 const dir=await mkdtemp(join(tmpdir(),'readx-operations-')),dbPath=join(dir,'source.sqlite'),keys={dataKeyring:ring(),auditKeyring:ring(),recoveryKeyring:ring(),mfaKeyring:ring(),backupKeyring:ring()};let at=Date.now(),cookie='';
 const service=createExamService({...keys,dbPath,now:()=>at,timer:false,privacyMode:'synthetic',operationsPolicyPath:join(dir,'academy.ops-policy.json')}),server=createServer(service.handler);await new Promise(r=>server.listen(0,'127.0.0.1',r));
 let stopped=false;
 const stop=async()=>{if(stopped)return;stopped=true;server.closeAllConnections();await new Promise(r=>server.close(r));service.close();};
 t.after(async()=>{await stop();assert.ok(resolve(dir).startsWith(resolve(tmpdir())+'\\readx-operations-')||resolve(dir).startsWith(resolve(tmpdir())+'/readx-operations-'));await rm(dir,{recursive:true,force:true});});
 const origin=`http://127.0.0.1:${server.address().port}`,api=async(path,body)=>{const r=await fetch(origin+'/api/exam'+path,{method:body?'POST':'GET',headers:{Cookie:cookie,Origin:origin,'Content-Type':'application/json'},...(body?{body:JSON.stringify(body)}:{})});if(r.headers.get('set-cookie'))cookie=r.headers.get('set-cookie').split(';')[0];const d=await r.json();assert.equal(r.status,200,JSON.stringify(d));return d;};
 await api('/setup',{name:'Private Operations Owner',username:'owner',password});await api('/roster',{student:{name:'Private Operations Student',username:'student',password}});
 const backupDirectory=join(dir,'backups'),auditDirectory=join(dir,'audit'),drillDirectory=join(dir,'drills'),external=join(dir,'independent');for(const folder of [backupDirectory,auditDirectory,drillDirectory,external])await mkdir(folder);
 const journalPath=dbPath+'.recovery.ndjson',recoveryAnchorPath=join(external,'recovery-anchor.json'),auditAnchorPath=join(external,'audit-anchor.json'),policyPath=join(dir,'academy.ops-policy.json');
 const db=new DatabaseSync(dbPath);let databaseId;try{const log=createAccessLog({db,dbPath,keyring:keys.auditKeyring,readOnly:true});databaseId=log.databaseId;await writeFile(auditAnchorPath,JSON.stringify(log.checkpoint()));await writeFile(recoveryAnchorPath,JSON.stringify(createRecoveryJournal({db,dbPath,keyring:keys.recoveryKeyring}).checkpoint()));}finally{db.close();}
 const policy={v:1,kind:'readx-operations-policy',id:randomUUID(),revision:1,databaseId,enabled:true,reviewReference:'OPS-SYNTHETIC-001',reviewedBy:'Synthetic reviewer',reviewedAt:new Date(at).toISOString(),dbPath,journalPath,recoveryAnchorPath,auditAnchorPath,ledgerPath:join(external,'operations.ops.ndjson'),backupDirectory,auditDirectory,drillDirectory,retryAfterMs:60000,heartbeatMaxAgeMs:90000,runningMaxAgeMs:120000,jobs:{verify:{everyMs:60000,maxAgeMs:120000},backup:{everyMs:60000,maxAgeMs:120000,retentionMs:600000},audit:{everyMs:60000,maxAgeMs:120000,retentionMs:600000},restore_drill:{everyMs:120000,maxAgeMs:300000}}};
 const save=()=>writeFile(policyPath,JSON.stringify(policy)),options=()=>({policyPath,...keys,now:()=>at});await save();
 const approve=(initialize=true)=>approveOperationsPolicy({...options(),now:at,confirmed:true,initialize});
 const ledger=()=>createOperationsLedger({policy:readOperationsPolicy(policyPath,{now:at}).policy,keyring:keys.recoveryKeyring});
 return {dir,dbPath,keys,policy,policyPath,api,options,approve,save,ledger,origin,stop,health:()=>service.checkHealth('operations'),now:()=>at,advance:n=>{at+=n;},setAt:n=>{at=n;}};
}

test('reviewed worker creates encrypted backups and audit copies, actually restores a quarantined clone and reports fresh jobs',async t=>{
 const f=await fixture(t),approved=f.approve();assert.equal(approved.schedulerInstalled,false);const initial=readOperationsStatus({...f.options(),now:f.now()});assert.equal(initial.operationalChecksPassed,false);assert.ok(initial.jobs.every(j=>j.outcome==='not_run'));assert.equal(f.health(),'OPS_WORKER_STALE');
 const ran=await runOperations(f.options());assert.equal(ran.ok,true,JSON.stringify(ran.results));assert.deepEqual(ran.results.map(r=>r.job),['verify','backup','audit','restore_drill']);assert.equal(ran.status.operationalChecksPassed,true);assert.equal(ran.externalNotificationsConfigured,false);assert.equal((await readdir(f.policy.drillDirectory)).length,0);assert.equal(f.health(),'OK');
 const frames=f.ledger().read(),drill=frames.find(v=>v.event.job==='restore_drill'&&v.event.type==='job_succeeded').event;assert.equal(drill.receipt.restoredAndChecked,true);assert.equal(drill.receipt.plaintextCopyRemoved,true);assert.equal(drill.receipt.mediaSanitizationCertified,false);
 const records=JSON.stringify(frames);for(const secret of [password,'Private Operations Student',f.dir,f.keys.dataKeyring.keys.test])assert.equal(records.includes(secret),false);
 const backups=await readdir(f.policy.backupDirectory),audits=await readdir(f.policy.auditDirectory);assert.equal(backups.length,1);assert.equal(audits.length,1);const bytes=await readFile(join(f.policy.backupDirectory,backups[0]));assert.equal(bytes.includes(Buffer.from('Private Operations Student')),false);
 const again=await runOperations(f.options());assert.equal(again.ok,true);assert.equal(again.results.length,0);assert.equal((await readdir(f.policy.backupDirectory)).length,1);
 f.advance(91000);assert.equal(readOperationsStatus({...f.options(),now:f.now()}).workerStale,true);assert.equal(f.health(),'OPS_WORKER_STALE');
});

test('job failures retain sanitized evidence and stop being reported as success until an eligible retry succeeds',async t=>{
 const f=await fixture(t);f.approve();const failed=await runOperations({...f.options(),beforeJob:job=>{if(job==='backup')throw Error('SECRET raw path '+f.dir+' '+password);}});assert.equal(failed.ok,false);assert.equal(failed.results.find(r=>r.job==='backup').errorCode,'JOB_EXECUTION_FAILED');assert.equal(failed.status.jobs.find(j=>j.kind==='backup').outcome,'job_failed');assert.equal(JSON.stringify(f.ledger().read()).includes(password),false);
 assert.equal(f.health(),'OPS_JOB_FAILED');
 const immediate=await runOperations(f.options());assert.equal(immediate.results.some(r=>r.job==='backup'),false);assert.equal(immediate.ok,false);f.advance(60001);assert.equal((await runOperations(f.options())).ok,true);assert.equal(f.health(),'OK');
});

test('source verification failure blocks dependent jobs and cannot create successful backup receipts',async t=>{
 const f=await fixture(t);f.approve();const failed=await runOperations({...f.options(),auditKeyring:ring()});assert.equal(failed.ok,false);assert.equal(failed.results[0].job,'verify');assert.ok(failed.results.slice(1).every(r=>r.blockedBy==='verify'));assert.equal((await readdir(f.policy.backupDirectory)).length,0);assert.equal(f.ledger().read().filter(v=>v.event.type==='job_succeeded').length,0);
 const retry=await runOperations(f.options());assert.equal(retry.results.some(r=>r.job==='verify'),false);assert.ok(retry.results.every(r=>r.blockedBy==='verify_retry'));f.advance(60001);assert.equal((await runOperations(f.options())).ok,true);
});

test('changed and missing encrypted artifacts are detected rather than trusting an old green receipt',async t=>{
 const f=await fixture(t);f.approve();assert.equal((await runOperations(f.options())).ok,true);const file=join(f.policy.backupDirectory,(await readdir(f.policy.backupDirectory))[0]),bytes=await readFile(file),changed=Buffer.from(bytes);changed[changed.length-20]^=1;await writeFile(file,changed);f.advance(60001);const result=await runOperations(f.options());assert.equal(result.ok,false);assert.equal(result.results[0].job,'verify');assert.equal(result.results[0].ok,false);
 assert.equal((await readdir(f.policy.backupDirectory)).length,2);const latest=f.ledger().read().filter(v=>v.event.type==='job_succeeded'&&v.event.job==='backup').at(-1).event.receipt.artifacts[0];await unlink(join(f.policy.backupDirectory,latest.file));const state=readOperationsStatus({...f.options(),now:f.now()});assert.equal(state.jobs.find(j=>j.kind==='backup').artifactsPresent,false);assert.equal(state.operationalChecksPassed,false);assert.equal(f.health(),'OPS_ARTIFACT_MISSING');
});

async function expiryFixture(t){
 const f=await fixture(t);
 f.approve();
 assert.equal((await runOperations(f.options())).ok,true);
 f.advance(600001);
 const status=readOperationsStatus({...f.options(),now:f.now()});
 assert.equal(status.operationalChecksPassed,false);
 assert.ok(status.jobs.filter(job=>job.kind!=='verify').every(job=>job.artifactsExpired));
 const inventory=()=>readOperationsExpiryInventory({...f.options(),now:f.now(),details:true});
 assert.equal(inventory().counts.protected,2);
 assert.equal(inventory().counts.expired,0);
 const renewed=await runOperations(f.options());
 assert.equal(renewed.ok,true,JSON.stringify(renewed.results));
 assert.equal(f.health(),'OK');
 const initial=inventory(),expired=initial.items.filter(item=>item.status==='expired');
 assert.equal(initial.counts.protected,2);
 assert.deepEqual(expired.map(item=>item.kind).sort(),['audit','backup']);
 const reviewFile=join(f.dir,'reviewed.ops-expiry-review.json');
 const writeReview=(targets,extra={})=>writeFile(reviewFile,JSON.stringify({kind:'readx-operations-expiry-review',v:1,
  policyHash:initial.policyHash,reviewedAt:new Date(f.now()).toISOString(),reviewReference:'SYNTHETIC-EXPIRY-REVIEW',
  holdsCleared:true,targets:targets.map(row=>row.reviewKey),...extra}));
 const apply=(extra={})=>applyOperationsExpiry({...f.options(),now:f.now(),reviewFile,confirmed:true,...extra});
 const path=item=>join(item.kind==='backup'?f.policy.backupDirectory:f.policy.auditDirectory,item.file);
 return {...f,initial,expired,inventory,writeReview,apply,path};
}

test('expired managed copies become eligible after fresh recovery verification; only reviewed files can be removed',async t=>{
 const f=await expiryFixture(t),[first,second]=f.expired;
 const unnamed=join(f.policy.backupDirectory,'manual-copy.readxbackup');
 await writeFile(unnamed,'SYNTHETIC-UNTRACKED');
 const summary=await f.api('/ops/expiry');
 assert.deepEqual([summary.counts.expired,summary.counts.protected,summary.counts.untracked],[2,2,1]);
 assert.ok(!JSON.stringify(summary).includes(f.dir));
 assert.equal(summary.items,undefined);
 const protectedCopy=f.initial.items.find(item=>item.status==='protected');
 await f.writeReview([first,protectedCopy]);await assert.rejects(f.apply(),/파기 문서/);
 await f.writeReview([first],{holdsCleared:false});await assert.rejects(f.apply(),/파기 문서/);
 await f.writeReview([first,second]);await assert.rejects(f.apply({confirmed:false}),/파기 문서/);
 const original=await readFile(f.path(second)),altered=Buffer.from(original);
 altered[altered.length-1]^=1;await writeFile(f.path(second),altered);
 await assert.rejects(f.apply(),e=>e.code==='OPS_EXPIRY_ARTIFACT_CHANGED');
 await access(f.path(first));
 await writeFile(f.path(second),original);
 await f.writeReview([first]);
 const removed=await f.apply();
 assert.deepEqual(removed.results.map(item=>item.status),['purged']);
 assert.equal(removed.localFileRemovalOnly,true);
 await assert.rejects(access(f.path(first)),e=>e.code==='ENOENT');
 await access(f.path(second));await access(f.path(protectedCopy));await access(unnamed);
 assert.equal((await f.apply()).results[0].status,'already_purged');
 assert.equal(f.inventory().counts.purged,1);
 assert.equal(f.inventory().counts.expired,1);
});

test('expiry apply resumes a reviewed removal after unlinking is interrupted before a completed receipt',async t=>{
 const f=await expiryFixture(t),archive=f.expired.find(row=>row.kind==='audit');
 await f.writeReview([archive]);
 const db=new DatabaseSync(f.dbPath);
 try{
  db.exec("CREATE TRIGGER test_expiry_interruption BEFORE INSERT ON recovery_events WHEN json_extract(NEW.event,'$.type')='access_archive_purged' BEGIN SELECT RAISE(ABORT,'synthetic completion failure'); END");
  const stopped=await f.apply();
  assert.equal(stopped.ok,false);assert.equal(stopped.errorCode,'OPS_EXPIRY_ITEM_FAILED');
  await assert.rejects(access(f.path(archive)),e=>e.code==='ENOENT');
  assert.equal(f.inventory().counts.pending,1);
  db.exec('DROP TRIGGER test_expiry_interruption');
 }finally{db.close();}
 const resumed=await f.apply();
 assert.equal(resumed.results[0].status,'purged');assert.equal(f.inventory().counts.pending,0);
 assert.equal(f.inventory().counts.purged,1);
});

test('external custody collects signed checkpoints on schedule and detects corrupt, stale or rolled-back evidence after restart',async t=>{
 const f=await fixture(t),directory=await mkdtemp(join(tmpdir(),'readx-custody-fixture-'));
 t.after(async()=>{assert.equal(resolve(directory).includes('readx-custody-fixture-'),true);await rm(directory,{recursive:true,force:true});});
 const volumeId='SYNTHETIC-CUSTODY-01',marker=join(directory,'readx-volume.ops-custody.json');
 const markerBody=JSON.stringify({v:1,kind:'readx-operations-custody-volume',volumeId});
 await writeFile(marker,markerBody);
 f.policy.custody={directory,volumeId,everyMs:300000,maxAgeMs:360000};
 await f.save();const approval=f.approve();
 const status=()=>readOperationsStatus({...f.options(),now:f.now()});
 const inspect=(extra={})=>inspectOperationsCustody({...f.options(),now:f.now(),...extra});
 assert.equal(f.health(),'OPS_CUSTODY_PENDING');
 const previousRuntime=process.env.READX_RUNTIME;
 try{
  process.env.READX_RUNTIME='production';
  assert.throws(()=>inspect({opsAnchor:approval.checkpoint}),e=>e.code==='OPS_CUSTODY_UNAVAILABLE');
 }finally{if(previousRuntime===undefined)delete process.env.READX_RUNTIME;else process.env.READX_RUNTIME=previousRuntime;}
 await assert.rejects(runOperations(f.options()),e=>e.code==='OPS_CUSTODY_PENDING');
 assert.throws(()=>inspect({initialize:true}),e=>e.code==='OPS_REVIEW_REQUIRED');
 const first=inspect({initialize:true,confirmed:true});
 const earlier=await readFile(f.policy.ledgerPath);
 assert.deepEqual(inspect(),first);
 assert.throws(()=>inspect({initialize:true,confirmed:true}),e=>e.code==='OPS_ALREADY_INITIALIZED');
 assert.equal((await runOperations(f.options())).ok,true);
 assert.deepEqual(inspect(),first);
 f.advance(300001);
 assert.equal((await runOperations(f.options())).ok,true);
 assert.equal(f.health(),'OK');
 const latest=inspect();
 assert.ok(latest.checkpoints.operations.seq>first.checkpoints.operations.seq);
 assert.ok(latest.checkpoints.audit.seq>first.checkpoints.audit.seq);
 assert.equal(latest.checkpoints.recovery.databaseId,f.policy.databaseId);
 const files=(await readdir(directory)).filter(name=>name.startsWith('checkpoint-')).sort();
 assert.equal(files.length,2);
 const newest=join(directory,files.at(-1)),published=await readFile(newest);
 assert.ok(!/Private Operations|reviewReference|ops-policy\.json|recovery\.ndjson/.test(published.toString('utf8')));
 const scoped=await f.api('/ops/status');
 assert.deepEqual(scoped.custody,{lastCollectedAt:f.now(),errorCode:null});
 assert.ok(!JSON.stringify(scoped).includes(volumeId));
 const altered=JSON.parse(published);altered.checkpoints.audit.seq++;
 await writeFile(newest,JSON.stringify(altered));
 assert.throws(()=>inspect(),e=>e.code==='OPS_CUSTODY_INVALID');
 await assert.rejects(runOperations(f.options()),e=>e.code==='OPS_CUSTODY_INVALID');
 await writeFile(newest,published);
 await unlink(newest);
 await assert.rejects(runOperations(f.options()),e=>e.code==='OPS_CUSTODY_INVALID');
 await writeFile(newest,published);
 await writeFile(marker,'{}');
 assert.equal(f.health(),'OK');
 assert.throws(()=>inspect(),e=>e.code==='OPS_CUSTODY_UNAVAILABLE');
 f.advance(60001);
 const interrupted=await runOperations(f.options());
 assert.equal(interrupted.ok,false);
 assert.ok(interrupted.results.some(result=>result.errorCode==='OPS_CUSTODY_UNAVAILABLE'));
 assert.ok(interrupted.results.some(result=>result.job==='backup'&&result.ok));
 assert.equal((await readdir(directory)).filter(name=>name.startsWith('checkpoint-')).length,2);
 await writeFile(marker,markerBody);
 const current=await readFile(f.policy.ledgerPath);
 await writeFile(f.policy.ledgerPath,earlier);
 assert.equal(status().custody.errorCode,'OPS_CUSTODY_INVALID');
 await assert.rejects(runOperations(f.options()),e=>e.code==='OPS_CUSTODY_INVALID');
 assert.deepEqual(await readFile(f.policy.ledgerPath),earlier);
 await writeFile(f.policy.ledgerPath,current);
 f.advance(360001);
 assert.equal(f.health(),'OPS_CUSTODY_STALE');
 assert.equal((await runOperations(f.options())).ok,true);
 assert.equal(f.health(),'OK');
});

test('verified encrypted offsite replicas restore into quarantine without the original server files',async t=>{
 const f=await fixture(t),remote=await mkdtemp(join(tmpdir(),'readx-custody-replica-'));
 t.after(async()=>{assert.ok(resolve(remote).includes('readx-custody-replica-'));await rm(remote,{recursive:true,force:true});});
 const volumeId='SYNTHETIC-REPLICA-01';
 await writeFile(join(remote,'readx-volume.ops-custody.json'),JSON.stringify({v:1,kind:'readx-operations-custody-volume',volumeId}));
 f.policy.custody={directory:remote,volumeId,everyMs:300000,maxAgeMs:360000,replicate:true};
 await f.save();f.approve();
 const inspect=(extra={})=>inspectOperationsCustody({...f.options(),now:f.now(),...extra});
 const initial=inspect({initialize:true,confirmed:true});
 assert.equal(initial.bundle,undefined);
 assert.equal(f.health(),'OPS_CUSTODY_BUNDLE_PENDING');
 const first=await runOperations(f.options());
 assert.equal(first.ok,true,JSON.stringify(first.results));
 assert.equal(f.health(),'OK');
 const receipt1=inspect(),name1=(await readdir(remote)).filter(n=>n.startsWith('checkpoint-')).sort().at(-1);
 assert.equal(receipt1.bundle.restoredAndChecked,true);
 assert.equal((await f.api('/ops/status')).custody.replicaExpiresAt,receipt1.bundle.expiresAt);
 f.advance(300001);
 const next=await runOperations(f.options());
 assert.equal(next.ok,true,JSON.stringify(next.results));
 const receipt=inspect(),name=(await readdir(remote)).filter(n=>n.startsWith('checkpoint-')).sort().at(-1);
 assert.notEqual(name1,name);
 assert.equal((await readdir(f.policy.drillDirectory)).length,0);
 const files=await readdir(join(remote,'bundle-'+receipt.bundle.id));
 assert.deepEqual(files.sort(),['academy.readxbackup','access.readxaudit','history.readxledger']);
 for(const file of files){
  const bytes=await readFile(join(remote,'bundle-'+receipt.bundle.id,file));
  for(const secret of ['Private Operations Student','Private Operations Owner',f.keys.backupKeyring.keys.test])assert.equal(bytes.includes(Buffer.from(secret)),false);
 }
 await f.stop();
 for(const path of [f.dbPath,f.policy.journalPath,f.policy.ledgerPath,f.policyPath,f.policy.backupDirectory,f.policy.auditDirectory]){
  await rename(path,path+'.offline');await assert.rejects(access(path),{code:'ENOENT'});
 }
 const targetDirectory=join(f.dir,'restored');
 const restore=(options={})=>restoreOperationsCustody({...f.keys,receiptFile:join(remote,name),expectedSignature:receipt.signature,
  targetDirectory,reviewReference:'SYNTHETIC-RESTORE-01',confirmed:true,now:f.now(),...options});
 await assert.rejects(restore({receiptFile:join(remote,name1),expectedSignature:receipt1.signature}),e=>e.code==='OPS_CUSTODY_INVALID');
 await assert.rejects(restore({expectedSignature:'0'.repeat(64)}),e=>e.code==='OPS_CUSTODY_INVALID');
 await assert.rejects(restore({now:receipt.bundle.expiresAt}),e=>e.code==='OPS_CUSTODY_BUNDLE_EXPIRED');
 const encryptedHistory=join(remote,'bundle-'+receipt.bundle.id,'history.readxledger'),authentic=await readFile(encryptedHistory);
 const changed=Buffer.from(authentic);changed[changed.length-1]^=1;await writeFile(encryptedHistory,changed);
 await assert.rejects(restore(),e=>e.code==='OPS_CUSTODY_BUNDLE_INVALID');
 await assert.rejects(access(targetDirectory),{code:'ENOENT'});
 await writeFile(encryptedHistory,authentic);
 const restored=await restore();
 assert.equal(restored.quarantined,true);
 assert.equal(restored.guardianReverificationRequired,true);
 const target=join(targetDirectory,'db','academy.sqlite');
 await access(target+'.restore.pending');
 assert.throws(()=>createExamService({...f.keys,dbPath:target,timer:false}),e=>e.code==='MAINTENANCE_REQUIRED');
 const db=new DatabaseSync(target,{readOnly:true});
 try{
  const students=JSON.parse(db.prepare('SELECT body FROM exam_state WHERE id=1').get().body).users.filter(u=>u.role==='student');
  assert.deepEqual(students.map(u=>[u.name,u.restoreCredentialHold?.reference]),[['Private Operations Student','SYNTHETIC-RESTORE-01']]);
  const verified=createAccessLog({db,dbPath:target,keyring:f.keys.auditKeyring,readOnly:true}).verify(receipt.checkpoints.audit);
  assert.ok(verified.count>=receipt.checkpoints.audit.seq);
 }finally{db.close();}
 await assert.rejects(restore(),e=>e.code==='OPS_CUSTODY_BUNDLE_INVALID');
});

test('reviewed offsite expiry keeps the latest verified replica and resumes the same signed removal after interruption',async t=>{
 const f=await fixture(t),remote=await mkdtemp(join(tmpdir(),'readx-custody-expiry-'));
 t.after(async()=>{assert.ok(resolve(remote).includes('readx-custody-expiry-'));await rm(remote,{recursive:true,force:true});});
 const volumeId='SYNTHETIC-OFFSITE-EXPIRY';
 await writeFile(join(remote,'readx-volume.ops-custody.json'),JSON.stringify({v:1,kind:'readx-operations-custody-volume',volumeId}));
 f.policy.custody={directory:remote,volumeId,everyMs:300000,maxAgeMs:360000,replicate:true};
 await f.save();f.approve();
 const options=()=>({...f.options(),now:f.now()});
 inspectOperationsCustody({...options(),initialize:true,confirmed:true});
 assert.equal((await runOperations(f.options())).ok,true);
 for(let n=0;n<3;n++){f.advance(300001);const cycle=await runOperations(f.options());assert.equal(cycle.ok,true,JSON.stringify(cycle.results));}
 const orphan=join(remote,'bundle-'+randomUUID());await mkdir(orphan);
 const plan=()=>planOperationsOffsiteExpiry(options()),initial=plan();
 assert.equal(initial.counts.protected,1);
 assert.equal(initial.counts.expired,2);
 assert.equal(initial.counts.untracked,1);
 const [first,second]=initial.items.filter(row=>row.status==='expired'),latest=initial.items.find(row=>row.status==='protected');
 const folder=row=>join(remote,'bundle-'+row.bundleId),file=(row,name='academy.readxbackup')=>join(folder(row),name);
 const reviewFile=join(f.dir,'approved.ops-expiry-review.json');
 const writeReview=(rows,extra={})=>writeFile(reviewFile,JSON.stringify({kind:'readx-operations-expiry-review',v:1,scope:'offsite',
   policyHash:initial.policyHash,reviewedAt:new Date(f.now()).toISOString(),reviewReference:'SYNTHETIC-OFFSITE-REVIEW-01',
   holdsCleared:true,targets:rows.map(row=>row.reviewKey),...extra}));
 const apply=(extra={})=>applyOperationsOffsiteExpiry({...options(),reviewFile,confirmed:true,...extra});
 await writeReview([first],{holdsCleared:false});await assert.rejects(apply(),e=>e.code==='OPS_EXPIRY_REVIEW_REQUIRED');
 await writeReview([first,latest]);await assert.rejects(apply(),e=>e.code==='OPS_EXPIRY_REVIEW_REQUIRED');
 await writeReview([first,second]);
 const original=await readFile(file(second)),damaged=Buffer.from(original);damaged[damaged.length-1]^=1;
 await writeFile(file(second),damaged);
 await assert.rejects(apply(),e=>e.code==='OPS_CUSTODY_PURGE_CHANGED');
 await access(file(first));await writeFile(file(second),original);
 const safeCopy=await readFile(file(latest));await writeFile(file(latest),Buffer.alloc(safeCopy.length));
 await assert.rejects(apply(),e=>e.code==='OPS_CUSTODY_PURGE_CHANGED');
 await access(file(first));await writeFile(file(latest),safeCopy);
 await writeReview([first]);
 const interrupted=await apply({beforeUnlink:kind=>{if(kind==='audit')throw Error('synthetic interruption');}});
 assert.equal(interrupted.errorCode,'OPS_CUSTODY_PURGE_INTERRUPTED');
 await assert.rejects(access(file(first)),{code:'ENOENT'});
 await access(file(first,'access.readxaudit'));
 assert.equal(plan().counts.pending,1);
 await writeReview([first],{reviewReference:'SYNTHETIC-OTHER-REVIEW'});
 await assert.rejects(apply(),e=>e.code==='OPS_CUSTODY_PURGE_INVALID');
 await writeReview([first]);
 assert.deepEqual((await apply()).results.map(result=>result.status),['purged']);
 assert.deepEqual((await apply()).results.map(result=>result.status),['already_purged']);
 await assert.rejects(access(folder(first)),{code:'ENOENT'});
 await access(file(second));await access(file(latest));await access(orphan);await access(join(remote,first.receiptFile));
 assert.equal(plan().counts.purged,1);
 assert.equal(plan().counts.expired,1);
 await mkdir(folder(first));
 assert.equal(plan().counts.resurfaced,1);
 await assert.rejects(apply(),e=>e.code==='OPS_EXPIRY_REVIEW_REQUIRED');
});

test('policy changes require the next reviewed revision and tampered or rolled-back ledgers fail external checkpoints',async t=>{
 const f=await fixture(t);f.approve();const prefix=await readFile(f.policy.ledgerPath);await runOperations(f.options());const known=f.ledger(),anchor=known.checkpoint(f.now()),current=await readFile(f.policy.ledgerPath);await writeFile(f.policy.ledgerPath,prefix);assert.throws(()=>known.read(),e=>e.code==='OPS_LEDGER_INVALID');assert.throws(()=>readOperationsStatus({...f.options(),now:f.now(),opsAnchor:anchor}),e=>e.code==='OPS_LEDGER_INVALID');await writeFile(f.policy.ledgerPath,current);
 f.policy.jobs.verify.everyMs=90000;await f.save();assert.throws(()=>readOperationsStatus({...f.options(),now:f.now()}),e=>e.code==='OPS_POLICY_MISMATCH');assert.throws(()=>f.approve(false),e=>e.code==='OPS_POLICY_MISMATCH');f.policy.revision++;await f.save();assert.equal(f.approve(false).revision,2);assert.equal(readOperationsStatus({...f.options(),now:f.now()}).configured,true);
 assert.equal(readOperationsStatus({...f.options(),now:f.now()}).operationalChecksPassed,false);
 const damaged=Buffer.from(await readFile(f.policy.ledgerPath));damaged[damaged.length-40]^=1;await writeFile(f.policy.ledgerPath,damaged);assert.throws(()=>readOperationsStatus({...f.options(),now:f.now()}),e=>e.code==='OPS_LEDGER_INVALID');
});

test('actual killed worker ownership is reclaimed and its incomplete job is recorded before a fresh attempt',async t=>{
 const f=await fixture(t);f.approve();const env={...process.env,READX_RECOVERY_KEYS:JSON.stringify(f.keys.recoveryKeyring),READX_AUDIT_KEYS:JSON.stringify(f.keys.auditKeyring),READX_DATA_KEYS:JSON.stringify(f.keys.dataKeyring),READX_BACKUP_KEYS:JSON.stringify(f.keys.backupKeyring),OPS_TEST_POLICY:f.policyPath};
 const entry=new URL('./operations.mjs',import.meta.url).href,script=`import {runOperations} from ${JSON.stringify(entry)}; await runOperations({policyPath:process.env.OPS_TEST_POLICY,beforeJob:j=>{if(j==='backup')process.exit(23);}});`;
 const child=spawnSync(process.execPath,['--input-type=module','-e',script],{env,encoding:'utf8'});assert.equal(child.status,23,child.stderr);f.setAt(Date.now()+1000);const restarted=await runOperations(f.options());assert.equal(restarted.ok,false);assert.ok(f.ledger().read().some(v=>v.event.type==='job_interrupted'&&v.event.job==='backup'));f.advance(60001);assert.equal((await runOperations(f.options())).ok,true);
});

test('live worker locks prevent competing work; observation timeouts never reclaim a live owner',async t=>{
 const f=await fixture(t);f.approve();const release=acquireFileLease(f.policy.dbPath+'.ops.run.lock','operations-worker');try{await assert.rejects(runOperations(f.options()),e=>e.code==='MAINTENANCE_REQUIRED');assert.equal((await readdir(f.policy.backupDirectory)).length,0);}finally{release();}
});

test('invalid policies, wrong database identities and missing production custody cannot be approved or reported healthy',async t=>{
 const f=await fixture(t);f.policy.reviewedAt=new Date(f.now()+10000).toISOString();await f.save();assert.throws(()=>f.approve(),e=>e.code==='OPS_POLICY_INVALID');f.policy.reviewedAt=new Date(f.now()).toISOString();f.policy.databaseId='other';await f.save();assert.throws(()=>f.approve(),e=>e.code==='OPS_DATABASE_MISMATCH');
 f.policy.databaseId=JSON.parse(await readFile(f.policy.auditAnchorPath,'utf8')).databaseId;await f.save();f.approve();const runtime=process.env.READX_RUNTIME;try{process.env.READX_RUNTIME='production';assert.throws(()=>readOperationsStatus({...f.options(),now:f.now()}),e=>e.code==='OPS_CUSTODY_REQUIRED');}finally{if(runtime===undefined)delete process.env.READX_RUNTIME;else process.env.READX_RUNTIME=runtime;}
 assert.equal(readOperationsStatus({}).configured,false);
});

test('HTTP status is owner-only, audited and read-only; private paths and signed artifact metadata stay on the server',async t=>{
 const f=await fixture(t);f.approve();assert.equal((await runOperations(f.options())).ok,true);
 const state=await f.api('/ops/status');assert.equal(state.configured,true);assert.equal(state.jobs.length,4);assert.equal(JSON.stringify(state).includes(f.dir),false);assert.equal(JSON.stringify(state).includes(f.keys.recoveryKeyring.keys.test),false);assert.equal(JSON.stringify(state).includes('.readxbackup'),false);
 const people=await f.api('/org/dashboard');await f.api('/org/teachers',{name:'가상 담당 교사',username:'teacher',password,classIds:[people.classes[0].id],currentPassword:password});await f.api('/roster',{student:{name:'가상 연결 학생',username:'child',password},parent:{name:'가상 보호자',username:'parent',password}});
 for(const username of [null,'student','teacher','parent']){
  let cookie='';const request=async(path,body)=>{const r=await fetch(f.origin+'/api/exam'+path,{method:body?'POST':'GET',headers:{Cookie:cookie,Origin:f.origin,'Content-Type':'application/json'},...(body?{body:JSON.stringify(body)}:{})});if(r.headers.get('set-cookie'))cookie=r.headers.get('set-cookie').split(';')[0];return r;};
  if(username)assert.equal((await request('/login',{username,password})).status,200);assert.equal((await request('/ops/status')).status,username?403:401);
  assert.equal((await request('/ops/expiry')).status,username?403:401);
 }
 const count=(await readdir(f.policy.backupDirectory)).length;await assert.rejects(f.api('/ops/run',{}));assert.equal((await readdir(f.policy.backupDirectory)).length,count);
 const db=new DatabaseSync(f.dbPath);try{assert.ok(db.prepare("SELECT 1 FROM access_log WHERE json_extract(body,'$.route')='/ops/status' AND status=200").get());}finally{db.close();}
 const original=await readFile(f.policy.ledgerPath);await writeFile(f.policy.ledgerPath,original.subarray(0,original.length-3));await assert.rejects(f.api('/ops/status'),/OPS_LEDGER_INVALID/);await writeFile(f.policy.ledgerPath,original);
});

test('CLI exposes failure exit codes and signed checkpoints without a false scheduler or notification claim',async t=>{
 const f=await fixture(t),env={...process.env,READX_RECOVERY_KEYS:JSON.stringify(f.keys.recoveryKeyring),READX_AUDIT_KEYS:JSON.stringify(f.keys.auditKeyring),READX_DATA_KEYS:JSON.stringify(f.keys.dataKeyring),READX_BACKUP_KEYS:JSON.stringify(f.keys.backupKeyring)},args=[fileURLToPath(new URL('./operations.mjs',import.meta.url)),'--policy',f.policyPath,'--action'];
 const unreviewed=spawnSync(process.execPath,[...args,'initialize'],{env,encoding:'utf8'});assert.equal(unreviewed.status,1);assert.equal(unreviewed.stderr.includes(f.dir),false);
 const initialized=spawnSync(process.execPath,[...args,'initialize','--confirmed'],{env,encoding:'utf8'});assert.equal(initialized.status,0,initialized.stderr);const initial=JSON.parse(initialized.stdout);assert.equal(initial.schedulerInstalled,false);assert.ok(initial.checkpoint.signature);
 assert.equal(spawnSync(process.execPath,[...args,'status'],{env,encoding:'utf8'}).status,1);const done=spawnSync(process.execPath,[...args,'run'],{env,encoding:'utf8'});assert.equal(done.status,0,done.stderr+' '+done.stdout);const result=JSON.parse(done.stdout);assert.equal(result.ok,true);assert.equal(result.externalNotificationsConfigured,false);assert.ok(result.checkpoint.signature);
});

test('wrong personal-data keys fail restored-copy verification and owned plaintext drill files are cleaned on failure',async t=>{
 const f=await fixture(t),owner=(await f.api('/org/dashboard')).users.find(u=>u.isOwner);await f.api('/rights/requests',{requestId:randomUUID(),subjectId:owner.id,type:'access',details:'SYNTHETIC PRIVATE RIGHTS REQUEST',scopes:['profile'],currentPassword:password});f.approve();
 const original=f.keys.dataKeyring.keys.test;let result;try{result=await runOperations({...f.options(),beforeJob:job=>{if(job==='restore_drill')f.keys.dataKeyring.keys.test=randomBytes(32).toString('base64');}});}finally{f.keys.dataKeyring.keys.test=original;}
 assert.equal(result.ok,false);assert.equal(result.results.find(r=>r.job==='restore_drill').errorCode,'OPS_PERSONAL_STORE_INVALID');assert.equal((await readdir(f.policy.drillDirectory)).length,0);assert.equal(JSON.stringify(f.ledger().read()).includes('SYNTHETIC PRIVATE RIGHTS REQUEST'),false);
 f.advance(60001);assert.equal((await runOperations(f.options())).ok,true);
});

test('source personal-data corruption prevents further copies and validly signed incomplete job receipts cannot claim success',async t=>{
 const f=await fixture(t),owner=(await f.api('/org/dashboard')).users.find(u=>u.isOwner);await f.api('/rights/requests',{requestId:randomUUID(),subjectId:owner.id,type:'access',details:'SYNTHETIC INTEGRITY REQUEST',scopes:['profile'],currentPassword:password});f.approve();
 const failed=await runOperations({...f.options(),dataKeyring:ring()});assert.equal(failed.results[0].errorCode,'OPS_PERSONAL_STORE_INVALID');assert.ok(failed.results.slice(1).every(r=>r.blockedBy==='verify'));assert.equal((await readdir(f.policy.backupDirectory)).length,0);
 const ledger=f.ledger(),attemptId=randomUUID();ledger.append({type:'job_started',job:'backup',attemptId,at:f.now()});ledger.append({type:'job_succeeded',job:'backup',attemptId,at:f.now(),receipt:{}});assert.throws(()=>readOperationsStatus({...f.options(),now:f.now()}),e=>e.code==='OPS_LEDGER_INVALID');
});

test('production worker accepts separate custody anchors and preserved old recovery keys after rotation',async t=>{
 const f=await fixture(t),separate=join(f.dir,'independent','source-erasure.ndjson');await writeFile(separate,await readFile(f.policy.journalPath));f.policy.journalPath=separate;await f.save();
 const runtime=process.env.READX_RUNTIME;try{
  process.env.READX_RUNTIME='production';const approved=f.approve();const run=await runOperations({...f.options(),opsAnchor:approved.checkpoint});assert.equal(run.ok,true,JSON.stringify(run.results));const anchor=run.checkpoint;
  f.keys.recoveryKeyring.keys.next=randomBytes(32).toString('base64');f.keys.recoveryKeyring.activeId='next';assert.equal((await runOperations({...f.options(),opsAnchor:anchor})).ok,true);
  assert.throws(()=>readOperationsStatus({...f.options(),now:f.now(),opsAnchor:anchor,recoveryKeyring:{activeId:'next',keys:{next:f.keys.recoveryKeyring.keys.next}}}),e=>e.code==='OPS_LEDGER_INVALID');
 }finally{if(runtime===undefined)delete process.env.READX_RUNTIME;else process.env.READX_RUNTIME=runtime;}
});

test('watch mode executes real due jobs and stops cleanly before another cycle when cancelled',async t=>{
 const f=await fixture(t);f.approve();const controller=new AbortController(),reports=[];const stopped=await watchOperations({...f.options(),signal:controller.signal,onReport:r=>{reports.push(r);controller.abort();}});assert.equal(stopped.stopped,true);assert.equal(reports.length,1);assert.equal(reports[0].ok,true);assert.equal((await readdir(f.policy.backupDirectory)).length,1);
});

test('real provided rights copies and retained erasure bodies survive the drill; missing or altered bodies fail inspection',async t=>{
 const f=await fixture(t),people=(await f.api('/org/dashboard')).users,owner=people.find(u=>u.isOwner),student=people.find(u=>u.role==='student');
 const action=async(r,name,body)=>f.api(`/rights/requests/${r.id}/${name}`,{revision:r.revision,mutationId:randomUUID(),currentPassword:password,...body});
 const verify=async r=>(await action(r,'verify',{method:'in_person',reference:'SYNTHETIC-IDENTITY-001',confirmed:true})).request;
 let access=(await f.api('/rights/requests',{requestId:randomUUID(),subjectId:owner.id,type:'access',details:'Synthetic provided rights copy',scopes:['profile'],currentPassword:password})).request;access=await verify(access);const preview=await f.api(`/rights/requests/${access.id}/preview`,{scopes:['profile'],currentPassword:password});await action(access,'resolve',{outcome:'provide',scopes:['profile'],sourceHash:preview.sourceHash,redactions:[],response:'검토한 가상 본인 자료',reviewReference:'SYNTHETIC-PROVIDE-001',reviewed:true});
 let deletion=(await f.api('/rights/requests',{requestId:randomUUID(),subjectId:student.id,type:'deletion',details:'Synthetic deletion with reviewed profile hold',origin:'offline',identityChecked:true,intakeReference:'SYNTHETIC-INTAKE-001',currentPassword:password})).request;deletion=await verify(deletion);
 const decisions={policy:Object.fromEntries(erasureGroups.map(g=>[g,{action:g==='profile'?'retain':'delete',reference:'SYNTHETIC-'+g,reason:'가상 삭제·보존 근거 검토',...(g==='profile'?{until:f.now()+600000}:{})}])),residuals:Object.fromEntries(residualGroups.map(g=>[g,{reference:'SYNTHETIC-'+g,reason:'가상 잔여 보존 근거',until:f.now()+600000}]))};
 const plan=await f.api(`/rights/requests/${deletion.id}/erasure-preview`,{...decisions,currentPassword:password});await action(deletion,'resolve',{outcome:'erase_live',...decisions,planHash:plan.plan.planHash,response:'가상 운영 자료 제거·검토 사본 별도 보존',reviewReference:'SYNTHETIC-ERASURE-001',reviewed:true,confirmed:true,freeTextReviewed:true,freeTextReviewReference:'SYNTHETIC-TEXT-001',backupReviewed:true,backupReviewReference:'SYNTHETIC-BACKUP-001'});
 f.approve();assert.equal((await runOperations(f.options())).ok,true);const checked=f.ledger().read().find(v=>v.event.type==='job_succeeded'&&v.event.job==='restore_drill').event.receipt.personal;assert.equal(checked.providedBundles,1);assert.equal(checked.retainedRecords,1);
 const db=new DatabaseSync(f.dbPath);try{
  assert.equal(verifyPersonalStore({db,dbPath:f.dbPath,dataKeyring:f.keys.dataKeyring}).providedBundles,1);
  const held=db.prepare('SELECT * FROM retained_personal_bodies').get();db.prepare('UPDATE retained_personal_bodies SET tenant_id=? WHERE id=?').run('swapped-tenant',held.id);assert.throws(()=>verifyPersonalStore({db,dbPath:f.dbPath,dataKeyring:f.keys.dataKeyring}),e=>e.code==='OPS_PERSONAL_STORE_INVALID');db.prepare('UPDATE retained_personal_bodies SET tenant_id=? WHERE id=?').run(held.tenant_id,held.id);
  const provided=db.prepare('SELECT * FROM privacy_request_bundles').get();const cipher=JSON.parse(provided.payload);cipher.ciphertext=(cipher.ciphertext[0]==='A'?'B':'A')+cipher.ciphertext.slice(1);db.prepare('UPDATE privacy_request_bundles SET payload=? WHERE request_id=?').run(JSON.stringify(cipher),provided.request_id);assert.throws(()=>verifyPersonalStore({db,dbPath:f.dbPath,dataKeyring:f.keys.dataKeyring}),e=>e.code==='OPS_PERSONAL_STORE_INVALID');
 }finally{db.close();}
});
