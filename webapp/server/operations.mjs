import {DatabaseSync} from 'node:sqlite';
import {randomUUID} from 'node:crypto';
import {existsSync,lstatSync,writeFileSync,readFileSync,mkdtempSync,readdirSync,unlinkSync,rmdirSync} from 'node:fs';
import {isAbsolute,join,resolve,basename,sep} from 'node:path';
import {fileURLToPath} from 'node:url';
import {setTimeout as pause} from 'node:timers/promises';
import {readOperationsPolicy,readOperationsAnchor,operationKinds,opsError,validTime} from './operations-policy.mjs';
import {createOperationsLedger} from './operations-ledger.mjs';
import {assertPlainFile,acquireFileLease,privateRuntimePath} from './maintenance-lock.mjs';
import {maintainDatabase} from './recovery-maintenance.mjs';
import {createEncryptedBackup,restoreEncryptedBackup,verifyEncryptedBackup,purgeEncryptedBackup} from './encrypted-backup.mjs';
import {createAccessArchive,readAccessArchive,assertAccessArchiveRestorable,purgeAccessArchive} from './access-archive.mjs';
import {createAccessLog} from './access-log.mjs';
import {createRecoveryJournal} from './recovery-journal.mjs';
import {verifyPersonalStore} from './verify-personal-store.mjs';
import {artifactExpired,artifactKey,artifactPath,artifactPresent,reviewArtifactInventory,preflightExpirySelection} from './operations-artifacts.mjs';
import {assertOperationsCustodyFrame,cacheOperationsCustody,custodyVolume,publishOperationsCustody,readDetachedCustody,readOperationsCustody,readOperationsCustodyCache,readOperationsCustodyHistory} from './operations-custody.mjs';
import {prepareOffsiteReplica,restoreOffsiteReplica,verifyRestoredOperationsDatabase} from './operations-offsite.mjs';
import {applyOffsiteExpiry,reviewOffsiteExpiry} from './operations-offsite-expiry.mjs';

const knownError=e=>typeof e?.code==='string'&&/^(?:OPS_[A-Z_]+|MAINTENANCE_REQUIRED|RECOVERY_SYNC_REQUIRED|RECOVERY_REPLAY_REQUIRED)$/.test(e.code)?e.code:'JOB_EXECUTION_FAILED';
const invalid=()=>opsError('OPS_LEDGER_INVALID','운영 작업의 시작·완료 기록을 확인해 주세요.');
function history(frames){
 const jobs=Object.fromEntries(operationKinds.map(k=>[k,{last:null,success:null,running:null}]));let approved=null,heartbeat=null;
 for(const {event:e}of frames.slice(1)){
  if(e.type==='policy_approved'){if(e.revision!==(approved?.revision||0)+1||typeof e.policyHash!=='string')throw invalid();approved=e;for(const k of operationKinds)jobs[k]={last:null,success:null,running:null};heartbeat=null;continue;}
  if(e.type==='heartbeat'){heartbeat=e.at;continue;}
  const j=jobs[e.job];if(!j)throw invalid();
  if(e.type==='job_started'){if(j.running)throw invalid();j.running=e;j.last=e;}
  else{
   if(!j.running||j.running.attemptId!==e.attemptId)throw invalid();
   if(e.type==='job_succeeded'){
    const r=e.receipt,artifacts=r?.artifacts;
    if(e.job==='verify'&&(r?.sourceIntegrity!==true||!Number.isSafeInteger(r.artifactHashesChecked)||r.artifactHashesChecked<0))throw invalid();
    if(e.job!=='verify'&&(!Array.isArray(artifacts)||artifacts.length!==(e.job==='restore_drill'?2:1)||artifacts.some(a=>!['backup','audit'].includes(a.kind)||!/^[a-f0-9]{64}$/.test(a.sha256)||!Number.isSafeInteger(a.bytes)||a.bytes<=0||!validTime(a.expiresAt))||e.job!=='restore_drill'&&artifacts[0].kind!==e.job))throw invalid();
    if(e.job==='restore_drill'&&(r.restoredAndChecked!==true||r.plaintextCopyRemoved!==true||new Set(artifacts.map(a=>a.kind)).size!==2))throw invalid();
   }
   j.running=null;j.last=e;if(e.type==='job_succeeded')j.success=e;
  }
 }
 return {jobs,approved,heartbeat};
}
function context({policyPath=process.env.READX_OPS_POLICY,recoveryKeyring,opsAnchor,now=Date.now(),initialize=false,checkPolicy=true}={}){
 const config=readOperationsPolicy(policyPath,{now}),{policy}=config;
 opsAnchor||=process.env.READX_OPS_ANCHOR?readOperationsAnchor(process.env.READX_OPS_ANCHOR):undefined;
 if(process.env.READX_RUNTIME==='production'&&!initialize&&!opsAnchor)throw opsError('OPS_CUSTODY_REQUIRED','운영 실행 기록의 별도 기준점이 필요합니다.');
 const ledger=createOperationsLedger({policy,keyring:recoveryKeyring,anchor:opsAnchor,initialize,at:now}),frames=ledger.read();
 if(frames.at(-1).event.at>now)throw opsError('OPS_CLOCK_INVALID','운영 기록과 서버 시각을 확인해 주세요.');
 const state=history(frames);
 if(checkPolicy&&(state.approved?.policyHash!==config.hash||state.approved?.revision!==policy.revision))throw opsError('OPS_POLICY_MISMATCH','정책 변경을 실제 검토하고 새 개정으로 승인해 주세요.');
 return {...config,ledger,frames,state,externalCheckpoint:!!opsAnchor};
}
function sourceIdentity(policy){
 let db;try{db=new DatabaseSync(policy.dbPath,{readOnly:true});if(db.prepare('SELECT database_id FROM access_log_identity WHERE id=1').get()?.database_id!==policy.databaseId)throw Error();}
 catch{throw opsError('OPS_DATABASE_MISMATCH','검토한 정책과 운영 DB가 일치하지 않습니다.');}finally{db?.close();}
}
function sourceOptions(policy,keys,custody){
 const anchor=readOperationsAnchor(policy.recoveryAnchorPath),auditAnchor=readOperationsAnchor(policy.auditAnchorPath);
 const checkpoints=custody?.checkpoints;
 return {...keys,dbPath:policy.dbPath,journalPath:policy.journalPath,
  anchor:checkpoints?.recovery.seq>anchor.seq?checkpoints.recovery:anchor,
  auditAnchor:checkpoints?.audit.seq>auditAnchor.seq?checkpoints.audit:auditAnchor,
  reviewReference:policy.reviewReference,confirmed:true};
}
const recoverInterrupted=(ledger,now)=>{for(const [job,j]of Object.entries(history(ledger.read()).jobs))if(j.running)ledger.append({type:'job_interrupted',job,attemptId:j.running.attemptId,at:now,errorCode:'OPS_PREVIOUS_WORKER_INTERRUPTED'});};

const custodyRequired=()=>opsError('OPS_CUSTODY_PENDING','별도 보관 볼륨에서 첫 기준점을 검토해 등록해 주세요.');
function custodyContext(c,recoveryKeyring,now){
 const options={policy:c.policy,recoveryKeyring,now},stored=readOperationsCustody(options);
 assertOperationsCustodyFrame(stored.latest,c.frames);
 let cached;
 try{cached=readOperationsCustodyCache(options);}catch{}
 if(cached&&(!stored.latest||cached.checkpoints.operations.seq>stored.latest.checkpoints.operations.seq||
    cached.checkpoints.operations.seq===stored.latest.checkpoints.operations.seq&&cached.signature!==stored.latest.signature)){
  throw opsError('OPS_CUSTODY_INVALID','외부 보관 볼륨의 최신 이력이 축소됐습니다.');
 }
 return stored;
}

function captureCustody(c,stored,keys,now,archivedAudit){
 const {policy,ledger}=c,{anchor,auditAnchor}=sourceOptions(policy,keys);
 const db=new DatabaseSync(policy.dbPath,{readOnly:true});
 try{
  db.exec('PRAGMA busy_timeout=5000; BEGIN');
  const audit=createAccessLog({db,dbPath:policy.dbPath,keyring:keys.auditKeyring,readOnly:true});
  const journal=createRecoveryJournal({db,dbPath:policy.dbPath,journalPath:policy.journalPath,keyring:keys.recoveryKeyring,anchor,initialize:false});
  if(audit.databaseId!==policy.databaseId||journal.databaseId!==policy.databaseId)throw opsError('OPS_DATABASE_MISMATCH','현재 운영 서버의 정책을 확인해 주세요.');
  audit.verify(auditAnchor);
  const prior=stored.latest?.checkpoints;
  if(prior){
   audit.verify(prior.audit);
   if(journal.verify()[prior.recovery.seq]?.hash!==prior.recovery.hash)throw Error();
  }
  const recovery=journal.snapshot(now);
  if(archivedAudit)audit.verify(archivedAudit);
  const checkpoints={audit:archivedAudit||audit.checkpoint(now),recovery:recovery.checkpoint,operations:ledger.checkpoint(now)};
  const frames=archivedAudit?{recovery:recovery.frames,operations:ledger.read()}:undefined;
  return {checkpoints,frames};
 }catch(e){if(e.code)throw e;throw opsError('OPS_CUSTODY_INVALID','외부 기준점과 접속기록·삭제 원장의 이력을 확인해 주세요.');}
 finally{db.close();}
}

function saveCustody(policy,stored,contents,recoveryKeyring,now){
 const receipt=publishOperationsCustody({policy,...stored,...contents,recoveryKeyring,now});
 cacheOperationsCustody({policy,receipt,recoveryKeyring,now});
 return receipt;
}

export function inspectOperationsCustody({policyPath,opsAnchor,initialize=false,confirmed=false,now=Date.now(),...keys}={}){
 const c=context({policyPath,opsAnchor,recoveryKeyring:keys.recoveryKeyring,now});
 if(!c.policy.custody)throw opsError('OPS_CUSTODY_NOT_CONFIGURED','승인된 정책에 별도 보관 볼륨을 연결해 주세요.');
 if(!initialize){
  const {latest}=custodyContext(c,keys.recoveryKeyring,now);
  if(!latest)throw custodyRequired();
  return latest;
 }
 if(confirmed!==true)throw opsError('OPS_REVIEW_REQUIRED','별도 보관 볼륨을 확인한 뒤 초기화해 주세요.');
 const release=acquireFileLease(c.policy.dbPath+'.ops.run.lock','operations-worker');
 try{
  const current=context({policyPath,opsAnchor,recoveryKeyring:keys.recoveryKeyring,now}),stored=custodyContext(current,keys.recoveryKeyring,now);
  if(current.policy.dbPath!==c.policy.dbPath||stored.latest)throw opsError('OPS_ALREADY_INITIALIZED','기존 외부 기준점은 초기화하지 않습니다.');
  return saveCustody(current.policy,stored,captureCustody(current,stored,keys,now),keys.recoveryKeyring,now);
 }finally{release();}
}

export async function restoreOperationsCustody({receiptFile,expectedSignature,targetDirectory,reviewReference,confirmed,now=Date.now(),...keys}={}){
 const inspect=()=>readDetachedCustody({receiptFile,expectedSignature,recoveryKeyring:keys.recoveryKeyring,now});
 const {directory,receipt}=inspect();
 return restoreOffsiteReplica({...keys,remote:directory,receipt,assertCurrent:inspect,targetDirectory,reviewReference,confirmed,now});
}

export function approveOperationsPolicy({policyPath,recoveryKeyring,opsAnchor,confirmed=false,initialize=false,now=Date.now(),...keys}={}){
 if(confirmed!==true)throw opsError('OPS_REVIEW_REQUIRED','실제 정책·작업 담당 검토를 확인한 후 승인해 주세요.');
 const {policy}=readOperationsPolicy(policyPath,{now}),release=acquireFileLease(policy.dbPath+'.ops.run.lock','operations-worker');
 try{
  if(initialize&&existsSync(policy.ledgerPath))throw opsError('OPS_ALREADY_INITIALIZED','기존 운영 실행 기록을 초기화하지 않습니다.');
  sourceIdentity(policy);maintainDatabase({...sourceOptions(policy,{...keys,recoveryKeyring}),action:'verify',now});
  const c=context({policyPath,recoveryKeyring,opsAnchor,now,initialize,checkPolicy:false});
  if(policy.revision!==(c.state.approved?.revision||0)+1)throw opsError('OPS_POLICY_MISMATCH','이전 승인에 이어지는 개정 번호가 필요합니다.');
  recoverInterrupted(c.ledger,now);c.ledger.append({type:'policy_approved',at:now,revision:policy.revision,policyHash:c.hash,reviewReference:policy.reviewReference});
  return {ok:true,policyId:policy.id,revision:policy.revision,checkpoint:c.ledger.checkpoint(now),schedulerInstalled:false,externalNotificationsConfigured:false};
 }finally{release();}
}

const artifactsFrom=state=>[...new Map(Object.values(state.jobs).flatMap(j=>j.success?.receipt?.artifacts||[]).map(a=>[artifactKey(a),a])).values()];
async function verifyArtifacts(policy,state,keys,at){
 const artifacts=artifactsFrom(state).filter(a=>!artifactExpired(a,at));if(!artifacts.length)return 0;let db;
 try{
  db=new DatabaseSync(policy.dbPath);db.exec('PRAGMA busy_timeout=5000; BEGIN');
  const access=createAccessLog({db,dbPath:policy.dbPath,keyring:keys.auditKeyring,readOnly:true}),journal=createRecoveryJournal({db,dbPath:policy.dbPath,journalPath:policy.journalPath,keyring:keys.recoveryKeyring,anchor:readOperationsAnchor(policy.recoveryAnchorPath),initialize:false});
  const events=journal.verify().slice(1).map(f=>f.event);
  for(const a of artifacts){
   if(!artifactPresent(policy,a))throw opsError('OPS_ARTIFACT_MISSING','보관 파일의 부재·크기 변경을 확인해 주세요.');
   const path=artifactPath(policy,a);
   if(a.kind==='backup'){
    const verified=await verifyEncryptedBackup({archivePath:path,expectedSha256:a.sha256,backupKeyring:keys.backupKeyring,databaseId:policy.databaseId,now:at});
    if(events.some(e=>['backup_purge_prepared','backup_purged'].includes(e.type)&&e.backupId===verified.backupId))throw opsError('OPS_ARTIFACT_REVOKED','파기 대상으로 확정한 사본입니다.');
   }else{
    const saved=readAccessArchive({archivePath:path,expectedSha256:a.sha256,backupKeyring:keys.backupKeyring,now:at});access.verifyArchive(saved.rows,saved.checkpoint);assertAccessArchiveRestorable({archive:saved,journal});
   }
  }
  return artifacts.length;
 }finally{db?.close();}
}

export function readOperationsStatus({policyPath=process.env.READX_OPS_POLICY,recoveryKeyring,opsAnchor,dbPath,databaseId,now=Date.now()}={}){
 if(!policyPath)return {configured:false,operationalChecksPassed:false,jobs:[],externalNotificationsConfigured:false,notice:'운영 정책·실행 기록이 아직 연결되지 않았습니다.'};
 const c=context({policyPath,recoveryKeyring,opsAnchor,now}),{policy,state}=c;
 if(dbPath&&privateRuntimePath(dbPath)!==policy.dbPath||databaseId&&databaseId!==policy.databaseId)throw opsError('OPS_DATABASE_MISMATCH','현재 운영 서버의 정책을 확인해 주세요.');
 const workerStale=state.heartbeat==null||now-state.heartbeat>policy.heartbeatMaxAgeMs;
 const jobs=operationKinds.map(kind=>{
  const j=state.jobs[kind],rule=policy.jobs[kind],outcome=j.last?.type||'not_run',stale=!j.success||now-j.success.at>rule.maxAgeMs;
  const artifacts=j.success?.receipt?.artifacts||[],artifactsPresent=artifacts.every(a=>artifactPresent(policy,a)),artifactsExpired=artifacts.some(a=>artifactExpired(a,now)),runningOverdue=!!j.running&&now-j.running.at>policy.runningMaxAgeMs;
  return {kind,outcome,lastStartedAt:j.running?.at||j.last?.startedAt||null,lastFinishedAt:j.last&&j.last.type!=='job_started'?j.last.at:null,lastSucceededAt:j.success?.at||null,nextDueAt:j.last&&['job_failed','job_interrupted'].includes(j.last.type)?j.last.at+policy.retryAfterMs:j.success&&!artifactsExpired?j.success.at+rule.everyMs:now,stale,runningOverdue,artifactsPresent,artifactsExpired,errorCode:j.last?.errorCode||null,lastAttemptId:j.last?.attemptId||null,recordedVerification:kind==='restore_drill'?j.success?.receipt?.restoredAndChecked===true:!!j.success};
 });
 let custody;
 if(policy.custody){
  try{
   const latest=readOperationsCustodyCache({policy,recoveryKeyring,now});
   assertOperationsCustodyFrame(latest,c.frames);
   let errorCode=null;
   if(!latest)errorCode='OPS_CUSTODY_PENDING';
   else if(now-latest.createdAt>policy.custody.maxAgeMs||latest.policyHash!==c.hash)errorCode='OPS_CUSTODY_STALE';
   else if(policy.custody.replicate&&!latest.bundle)errorCode='OPS_CUSTODY_BUNDLE_PENDING';
   else if(policy.custody.replicate&&latest.bundle.expiresAt<=now)errorCode='OPS_CUSTODY_BUNDLE_EXPIRED';
   custody={lastCollectedAt:latest?.createdAt??null,errorCode};
   if(policy.custody.replicate)custody.replicaExpiresAt=latest?.bundle?.expiresAt??null;
  }catch(e){custody={lastCollectedAt:null,errorCode:knownError(e)};}
 }
 return {configured:true,operationalChecksPassed:!custody?.errorCode&&!workerStale&&jobs.every(j=>!j.stale&&!j.runningOverdue&&j.artifactsPresent&&!j.artifactsExpired&&j.outcome==='job_succeeded'),policyRevision:policy.revision,lastWorkerAt:state.heartbeat,workerStale,jobs,custody,externalCheckpoint:c.externalCheckpoint,externalNotificationsConfigured:false,notice:'기록된 작업 결과와 현재 파일 존재·크기 검사입니다. 파일 내용 인증은 검증 작업에서 수행합니다.'};
}

function expiryInventory(c,recoveryKeyring,at){
 const {policy,frames,hash}=c;
 const db=new DatabaseSync(policy.dbPath,{readOnly:true});
 try{
  db.exec('BEGIN');
  const anchor=readOperationsAnchor(policy.recoveryAnchorPath);
  const journal=createRecoveryJournal({db,dbPath:policy.dbPath,journalPath:policy.journalPath,keyring:recoveryKeyring,anchor,initialize:false});
  if(journal.databaseId!==policy.databaseId)throw opsError('OPS_DATABASE_MISMATCH','현재 운영 서버의 정책을 확인해 주세요.');
  journal.assertSynced();
  const events=journal.verify().slice(1).map(frame=>frame.event);
  return reviewArtifactInventory({policy,policyHash:hash,frames,events,now:at});
 }finally{db.close();}
}

export function readOperationsExpiryInventory({policyPath=process.env.READX_OPS_POLICY,recoveryKeyring,opsAnchor,dbPath,databaseId,now=Date.now(),details=false}={}){
 if(!policyPath)return {configured:false};
 const c=context({policyPath,recoveryKeyring,opsAnchor,now});
 if(dbPath&&privateRuntimePath(dbPath)!==c.policy.dbPath||databaseId&&databaseId!==c.policy.databaseId){
  throw opsError('OPS_DATABASE_MISMATCH','현재 운영 서버의 정책을 확인해 주세요.');
 }
 const inventory=expiryInventory(c,recoveryKeyring,now);
 const result={configured:true,policyRevision:c.policy.revision,counts:inventory.counts};
 if(!details)return result;
 return {...result,policyHash:c.hash,items:inventory.rows.map(({path,present,...item})=>item)};
}

const expiryReviewError=()=>opsError('OPS_EXPIRY_REVIEW_REQUIRED','보존 예외와 파일별 승인 키를 검토한 파기 문서가 필요합니다.');
function readExpiryReview(file){
 if(typeof file!=='string'||!isAbsolute(file)||!file.toLowerCase().endsWith('.ops-expiry-review.json'))throw expiryReviewError();
 try{
  const path=privateRuntimePath(file);
  assertPlainFile(path);
  if(lstatSync(path).size>65536)throw expiryReviewError();
  return JSON.parse(readFileSync(path,'utf8'));
 }catch{throw expiryReviewError();}
}

function requireExpiryReview({reviewFile,confirmed,now,scope}){
 if(confirmed!==true)throw expiryReviewError();
 const review=readExpiryReview(reviewFile),reviewedAt=Date.parse(review?.reviewedAt);
 if(review?.kind!=='readx-operations-expiry-review'||review.v!==1||review.scope!==scope||!Number.isFinite(reviewedAt)||reviewedAt>now||
    typeof review.reviewReference!=='string'||!/^[a-zA-Z0-9][a-zA-Z0-9._:/-]{2,99}$/.test(review.reviewReference)||
    review.holdsCleared!==true||!Array.isArray(review.targets)||!review.targets.length||review.targets.length>20||
    new Set(review.targets).size!==review.targets.length||!review.targets.every(key=>typeof key==='string'&&/^[a-f0-9]{64}$/.test(key))){
  throw expiryReviewError();
 }
 return review;
}

export async function applyOperationsExpiry({policyPath=process.env.READX_OPS_POLICY,opsAnchor,reviewFile,confirmed=false,now=Date.now(),...keys}={}){
 const review=requireExpiryReview({reviewFile,confirmed,now});
 const {policy}=readOperationsPolicy(policyPath,{now});
 const release=acquireFileLease(policy.dbPath+'.ops.run.lock','operations-worker');
 try{
  const c=context({policyPath,opsAnchor,recoveryKeyring:keys.recoveryKeyring,now});
  if(c.policy.dbPath!==policy.dbPath||review.policyHash!==c.hash)throw expiryReviewError();
  const custody=c.policy.custody?custodyContext(c,keys.recoveryKeyring,now).latest:null;
  if(c.policy.custody&&(!custody||now-custody.createdAt>c.policy.custody.maxAgeMs||custody.policyHash!==c.hash))throw custodyRequired();
  const inventory=expiryInventory(c,keys.recoveryKeyring,now);
  const rowsByKey=new Map(inventory.rows.map(row=>[row.reviewKey,row]));
  const selected=review.targets.map(key=>rowsByKey.get(key));
  if(selected.some(row=>!row||!['expired','pending','purged'].includes(row.status)))throw expiryReviewError();
  const active=artifactsFrom(c.state);
  if(selected.some(row=>row.status!=='purged')){
   if(!active.length||Object.entries(c.state.jobs).some(([kind,job])=>!job.success||job.last?.type!=='job_succeeded'||
      now-job.success.at>c.policy.jobs[kind].maxAgeMs)||active.some(a=>artifactExpired(a,now)||!artifactPresent(c.policy,a))){
    throw opsError('OPS_EXPIRY_RECOVERY_REQUIRED','현재 정책으로 새 백업·접속기록·복원 점검을 먼저 완료해 주세요.');
   }
   await preflightExpirySelection(selected);
   await verifyArtifacts(c.policy,c.state,keys,now);
  }
  const results=[];
  for(const row of selected){
   if(row.status==='purged'){results.push({reviewKey:row.reviewKey,kind:row.kind,status:'already_purged'});continue;}
   const options={...sourceOptions(c.policy,keys,custody),archivePath:row.path,expectedSha256:row.sha256,
    reviewReference:review.reviewReference,holdsCleared:true,now};
   try{
    const receipt=row.kind==='backup'?await purgeEncryptedBackup(options):purgeAccessArchive(options);
    results.push({reviewKey:row.reviewKey,kind:row.kind,status:receipt.alreadyPurged?'already_purged':'purged'});
   }catch{
    return {ok:false,errorCode:'OPS_EXPIRY_ITEM_FAILED',failedKey:row.reviewKey,results,localFileRemovalOnly:true};
   }
  }
  return {ok:true,results,localFileRemovalOnly:true};
 }finally{release();}
}

function offsiteInventory(c,recoveryKeyring,now){
 if(!c.policy.custody)throw opsError('OPS_CUSTODY_NOT_CONFIGURED','승인된 정책에 별도 보관 볼륨을 연결해 주세요.');
 const {latest}=custodyContext(c,recoveryKeyring,now);
 const history=readOperationsCustodyHistory({policy:c.policy,recoveryKeyring,now});
 if(history.latest?.signature!==latest?.signature)throw opsError('OPS_CUSTODY_INVALID','외부 기준점이 조회 중 변경됐습니다.');
 return reviewOffsiteExpiry({history,frames:c.frames,policy:c.policy,hash:c.hash,recoveryKeyring,now});
}

export function planOperationsOffsiteExpiry({policyPath,opsAnchor,recoveryKeyring,now=Date.now()}={}){
 const c=context({policyPath,opsAnchor,recoveryKeyring,now}),inventory=offsiteInventory(c,recoveryKeyring,now);
 const items=inventory.rows.map(({receiptFile,expiresAt,status,reviewKey,receipt})=>
  ({receiptFile,expiresAt,status,reviewKey,bundleId:receipt.bundle.id,files:receipt.bundle.files}));
 return {scope:'offsite',policyHash:c.hash,counts:inventory.counts,items};
}

export async function applyOperationsOffsiteExpiry({policyPath=process.env.READX_OPS_POLICY,opsAnchor,reviewFile,confirmed=false,
 recoveryKeyring,now=Date.now(),beforeUnlink}={}){
 const review=requireExpiryReview({reviewFile,confirmed,now,scope:'offsite'});
 const {policy}=readOperationsPolicy(policyPath,{now});
 const release=acquireFileLease(policy.dbPath+'.ops.run.lock','operations-worker');
 try{
  const c=context({policyPath,opsAnchor,recoveryKeyring,now});
  if(c.policy.dbPath!==policy.dbPath||c.hash!==review.policyHash)throw expiryReviewError();
  const inventory=offsiteInventory(c,recoveryKeyring,now),byKey=new Map(inventory.rows.map(row=>[row.reviewKey,row]));
  const selected=review.targets.map(key=>byKey.get(key));
  if(selected.some(row=>!row||!['expired','pending','purged'].includes(row.status)))throw expiryReviewError();
  const latest=inventory.latest;
  if(selected.some(row=>row.status!=='purged')&&(!latest?.bundle||latest.policyHash!==c.hash||latest.bundle.expiresAt<=now||
      !readOperationsStatus({policyPath,opsAnchor,recoveryKeyring,now}).operationalChecksPassed)){
   throw opsError('OPS_EXPIRY_RECOVERY_REQUIRED','현재 정책의 새 외부 복원 사본과 운영 점검을 먼저 완료해 주세요.');
  }
  const assertCurrent=()=>{
   const seen=custodyContext(c,recoveryKeyring,now);
   if(seen.directory!==inventory.directory||seen.latest?.signature!==latest?.signature){
    throw opsError('OPS_CUSTODY_INVALID','외부 기준점이 집행 중 변경됐습니다.');
   }
  };
  return await applyOffsiteExpiry({inventory,selected,review,now,assertCurrent,beforeUnlink});
 }finally{release();}
}

function removeDrill(dir,nonce,root){
 if(resolve(dir).startsWith(resolve(root)+sep)!==true||!basename(dir).startsWith('.readx-ops-drill-')||lstatSync(dir).isSymbolicLink()||JSON.parse(readFileSync(join(dir,'stage.json'),'utf8')).nonce!==nonce)throw opsError('OPS_DRILL_CLEANUP_REQUIRED','복원 점검 사본의 경계를 확인해 주세요.');
 const allowed=new Set(['stage.json','restored.sqlite','restored.sqlite-wal','restored.sqlite-shm','restored.sqlite.restore.pending']);
 for(const name of readdirSync(dir))if(!allowed.has(name))throw opsError('OPS_DRILL_CLEANUP_REQUIRED','알 수 없는 복원 점검 파일이 있습니다.');
 for(const name of readdirSync(dir)){const file=join(dir,name);assertPlainFile(file);unlinkSync(file);}rmdirSync(dir);
}

export async function runOperations({policyPath=process.env.READX_OPS_POLICY,opsAnchor,now=Date.now,beforeJob,...keys}={}){
 const {policy:lockedPolicy}=readOperationsPolicy(policyPath||process.env.READX_OPS_POLICY,{now:now()});
 const release=acquireFileLease(lockedPolicy.dbPath+'.ops.run.lock','operations-worker');
 const results=[],tickArtifacts={};
 try{
  const c=context({policyPath,recoveryKeyring:keys.recoveryKeyring,opsAnchor,now:now()}),{policy,ledger}=c;
  if(policy.dbPath!==lockedPolicy.dbPath)throw opsError('OPS_POLICY_MISMATCH','검토한 정책이 실행 준비 중 변경됐습니다.');
  let stored;
  if(policy.custody){
   try{stored=custodyContext(c,keys.recoveryKeyring,now());}
   catch(e){
    if(e.code!=='OPS_CUSTODY_UNAVAILABLE')throw e;
    const latest=readOperationsCustodyCache({policy,recoveryKeyring:keys.recoveryKeyring,now:now()});
    if(!latest)throw e;
    assertOperationsCustodyFrame(latest,c.frames);
    stored={latest,directory:null};
    results.push({ok:false,errorCode:e.code});
   }
  }
  if(stored&&!stored.latest)throw custodyRequired();
  if(stored?.directory)cacheOperationsCustody({policy,receipt:stored.latest,recoveryKeyring:keys.recoveryKeyring,now:now()});
  const source=()=>sourceOptions(policy,keys,stored?.latest);
  sourceIdentity(policy);recoverInterrupted(ledger,now());ledger.append({type:'heartbeat',at:now()});const state=history(ledger.read());
  const due=Object.fromEntries(operationKinds.map(k=>{const j=state.jobs[k],retry=j.last&&['job_failed','job_interrupted'].includes(j.last.type);return [k,retry?now()-j.last.at>=policy.retryAfterMs:!j.success||now()-j.success.at>=policy.jobs[k].everyMs||j.success.receipt?.artifacts?.some(a=>artifactExpired(a,now()))];}));
  const verificationRetryBlocked=['job_failed','job_interrupted'].includes(state.jobs.verify.last?.type)&&now()-state.jobs.verify.last.at<policy.retryAfterMs;
  if(due.backup||due.audit||due.restore_drill)due.verify=!verificationRetryBlocked;
  let sourceVerified=false;
  const makeBackup=async(attemptId,suffix='')=>{
   const made=await createEncryptedBackup({...source(),outPath:join(policy.backupDirectory,`ops-${attemptId}${suffix}.readxbackup`),expiresAt:now()+policy.jobs.backup.retentionMs,now:now()});
   return {kind:'backup',file:basename(made.path),sha256:made.sha256,bytes:made.bytes,expiresAt:made.expiresAt,id:made.backupId,auditCheckpoint:made.auditCheckpoint};
  };
  const makeAudit=(attemptId,suffix='')=>{
   const made=createAccessArchive({...source(),outPath:join(policy.auditDirectory,`ops-${attemptId}${suffix}.readxaudit`),expiresAt:now()+policy.jobs.audit.retentionMs,now:now()});
   return {kind:'audit',file:basename(made.path),sha256:made.sha256,bytes:made.bytes,expiresAt:made.expiresAt,id:made.archiveId,checkpoint:made.checkpoint};
  };
  for(const job of operationKinds){
   if(!due[job])continue;
   if(job!=='verify'&&!sourceVerified){results.push({job,ok:false,blockedBy:verificationRetryBlocked?'verify_retry':'verify'});continue;}
   const attemptId=randomUUID(),startedAt=now();ledger.append({type:'job_started',job,attemptId,at:startedAt});let receipt;
   try{
    beforeJob?.(job);
    if(job==='verify'){const verified=maintainDatabase({...source(),action:'verify',now:now()});const db=new DatabaseSync(policy.dbPath,{readOnly:true});let personal;try{db.exec('BEGIN');personal=verifyPersonalStore({db,dbPath:policy.dbPath,dataKeyring:keys.dataKeyring});}finally{db.close();}sourceVerified=true;receipt={sourceIntegrity:true,personal,journalSeq:verified.journalSeq,artifactHashesChecked:await verifyArtifacts(policy,state,keys,now())};}
    if(job==='backup'){tickArtifacts.backup=await makeBackup(attemptId);receipt={artifacts:[tickArtifacts.backup]};}
    if(job==='audit'){tickArtifacts.audit=makeAudit(attemptId);receipt={artifacts:[tickArtifacts.audit]};}
    if(job==='restore_drill'){
     const backup=tickArtifacts.backup||await makeBackup(attemptId,'-drill'),audit=tickArtifacts.audit?.checkpoint.seq>=backup.auditCheckpoint.seq?tickArtifacts.audit:makeAudit(attemptId,'-drill');
     const dir=mkdtempSync(join(policy.drillDirectory,'.readx-ops-drill-')),nonce=randomUUID(),target=join(dir,'restored.sqlite');writeFileSync(join(dir,'stage.json'),JSON.stringify({kind:'readx-operations-drill',nonce,attemptId}),{flag:'wx',mode:0o600});
     let personal;try{await restoreEncryptedBackup({...source(),archivePath:artifactPath(policy,backup),targetDbPath:target,expectedSha256:backup.sha256,accessArchivePath:artifactPath(policy,audit),accessArchiveSha256:audit.sha256,auditAnchor:audit.checkpoint,now:now()});
     personal=verifyRestoredOperationsDatabase({dbPath:target,auditAnchor:audit.checkpoint,keys});
     }finally{removeDrill(dir,nonce,policy.drillDirectory);}receipt={restoredAndChecked:true,plaintextCopyRemoved:true,personal,mediaSanitizationCertified:false,artifacts:[backup,audit]};
    }
    ledger.append({type:'job_succeeded',job,attemptId,at:now(),startedAt,receipt});results.push({job,ok:true});
   }catch(e){const errorCode=knownError(e);ledger.append({type:'job_failed',job,attemptId,at:now(),startedAt,errorCode});results.push({job,ok:false,errorCode});}
  }
  ledger.append({type:'heartbeat',at:now()});
  if(stored?.directory&&results.every(r=>r.ok)&&(now()-stored.latest.createdAt>=policy.custody.everyMs||stored.latest.policyHash!==c.hash||policy.custody.replicate&&!stored.latest.bundle)){
   try{
    const at=now(),contents=policy.custody.replicate?await prepareOffsiteReplica({policy,remote:stored.directory,source:source(),keys,now:at,
     capture:audit=>captureCustody(c,stored,keys,at,audit),assertVolume:()=>{if(custodyVolume(policy)!==stored.directory)throw opsError('OPS_CUSTODY_UNAVAILABLE','별도 보관 볼륨을 다시 확인해 주세요.');}}):
     captureCustody(c,stored,keys,at);
    saveCustody(policy,stored,contents,keys.recoveryKeyring,at);
   }
   catch(e){results.push({ok:false,errorCode:knownError(e)});}
  }
  const status=readOperationsStatus({policyPath,recoveryKeyring:keys.recoveryKeyring,opsAnchor,now:now()});
  const custodyFailure=results.find(result=>result.errorCode?.startsWith('OPS_CUSTODY_'));
  if(custodyFailure){
   status.operationalChecksPassed=false;
   status.custody={...status.custody,errorCode:custodyFailure.errorCode};
  }
  return {ok:results.every(r=>r.ok)&&status.operationalChecksPassed,results,status,checkpoint:ledger.checkpoint(now()),schedulerInstalled:false,externalNotificationsConfigured:false};
 }finally{release();}
}

export async function watchOperations({signal,onReport=()=>{},...options}={}){
 const {policy}=readOperationsPolicy(options.policyPath||process.env.READX_OPS_POLICY),delay=Math.min(60000,Math.floor(policy.heartbeatMaxAgeMs/2));
 let anchor=options.opsAnchor;
 while(!signal?.aborted){
  let report;try{report=await runOperations({...options,opsAnchor:anchor});if(report.checkpoint)anchor=report.checkpoint;}catch(e){report={ok:false,errorCode:knownError(e),externalNotificationsConfigured:false};}
  onReport(report);if(signal?.aborted)break;
  try{await pause(delay,undefined,{signal});}catch(e){if(e.name!=='AbortError')throw e;}
 }
 return {stopped:true};
}

if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const args=process.argv.slice(2),value=f=>{const i=args.indexOf(f);return i<0?'':args[i+1];};
 try{
  const options={policyPath:value('--policy')||process.env.READX_OPS_POLICY,opsAnchor:value('--ops-anchor')?readOperationsAnchor(value('--ops-anchor')):undefined},action=value('--action');let result;
  if(action==='initialize'||action==='approve')result=approveOperationsPolicy({...options,initialize:action==='initialize',confirmed:args.includes('--confirmed')});
  else if(action==='run')result=await runOperations(options);
  else if(action==='status')result=readOperationsStatus(options);
  else if(action==='expiry-plan')result=readOperationsExpiryInventory({...options,details:true});
  else if(action==='expiry-apply')result=await applyOperationsExpiry({...options,reviewFile:value('--review-file'),confirmed:args.includes('--confirmed')});
  else if(action==='custody-expiry-plan')result=planOperationsOffsiteExpiry(options);
  else if(action==='custody-expiry-apply')result=await applyOperationsOffsiteExpiry({...options,reviewFile:value('--review-file'),confirmed:args.includes('--confirmed')});
  else if(action==='custody-show'||action==='custody-initialize')result=inspectOperationsCustody({...options,initialize:action==='custody-initialize',confirmed:args.includes('--confirmed')});
  else if(action==='custody-restore')result=await restoreOperationsCustody({receiptFile:value('--receipt'),expectedSignature:value('--expected-signature'),
   targetDirectory:value('--target-directory'),reviewReference:value('--review-reference'),confirmed:args.includes('--confirmed')});
  else if(action==='watch'){
   const controller=new AbortController(),stop=()=>controller.abort();for(const s of ['SIGINT','SIGTERM'])process.once(s,stop);
   try{result=await watchOperations({...options,signal:controller.signal,onReport:r=>console.log(JSON.stringify(r))});}finally{for(const s of ['SIGINT','SIGTERM'])process.removeListener(s,stop);}
  }else throw opsError('OPS_ACTION_INVALID','허용된 작업을 운영 절차에서 확인해 주세요.');
  console.log(JSON.stringify(result,null,2));if(result.ok===false||result.operationalChecksPassed===false)process.exitCode=1;
 }catch(e){console.error(JSON.stringify({ok:false,errorCode:knownError(e),notice:'운영 정책·기록·작업 실패를 확인해 주세요. 원본·보관 사본과 증거를 보전하세요.'}));process.exitCode=1;}
}
