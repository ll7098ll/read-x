import {createEncryptedBackup,restoreEncryptedBackup,purgeEncryptedBackup} from './encrypted-backup.mjs';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';
import {maintainDatabase} from './recovery-maintenance.mjs';
import {createAccessLog} from './access-log.mjs';
import {createAccessArchive} from './access-archive.mjs';
import {createRecoveryJournal} from './recovery-journal.mjs';
import {acquireFileLease} from './maintenance-lock.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {backup,DatabaseSync} from 'node:sqlite';
import {randomBytes,randomUUID} from 'node:crypto';
import {mkdir,readdir,copyFile,readFile,writeFile,unlink,mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createExamService} from './exam-service.mjs';
import {createPrivacyVault} from './privacy-vault.mjs';
import {buildRightsBundle,bundleHash,redactBundle} from './rights-bundle.mjs';
import {erasureGroups,residualGroups} from './live-erasure.mjs';
import {totp} from './totp.mjs';
const password='Rights-synthetic-2026!',ring=()=>({activeId:'test',keys:{test:randomBytes(32).toString('base64')}});
async function fixture(t){
 const dir=await mkdtemp(join(tmpdir(),'readx-recovery-')),dbPath=join(dir,'test.sqlite'),dataKeyring=ring(),mfaKeyring=ring(),auditKeyring=ring(),recoveryKeyring=ring();const cleanupHooks=[];let writeFail=false,at=Date.now(),service,server,origin,closed=true;
 const open=async()=>{service=createExamService({dbPath,dataKeyring,mfaKeyring,auditKeyring,recoveryKeyring,recoveryWriteHook:()=>{if(writeFail)throw Error('synthetic recovery sink unavailable');},privacyMode:'synthetic',timer:false,now:()=>at});server=createServer(service.handler);await new Promise(r=>server.listen(0,'127.0.0.1',r));origin=`http://127.0.0.1:${server.address().port}`;closed=false;};
 const close=async()=>{if(closed)return;closed=true;server.closeAllConnections();await new Promise(r=>server.close(r));service.close();};t.after(async()=>{for(const cleanup of cleanupHooks)await cleanup();await close();await rm(dir,{recursive:true,force:true});});await open();
 const client=()=>{let cookie='';return async(path,body,expected=200)=>{const res=await fetch(origin+'/api/exam'+path,{method:body===undefined?'GET':'POST',headers:{Cookie:cookie,Origin:origin,'Content-Type':'application/json'},...(body===undefined?{}:{body:JSON.stringify(body)})});if(res.headers.get('set-cookie'))cookie=res.headers.get('set-cookie').split(';')[0];const d=await res.json();assert.equal(res.status,expected,path+': '+JSON.stringify(d));return d;};};
 const owner=client(),setup=await owner('/setup',{name:'가상 원장',username:'owner',password}),roster=await owner('/roster',{student:{name:'요청 대상 가상 학생',username:'student',password},parent:{name:'요청 가상 보호자',username:'parent',password}}),other=await owner('/roster',{student:{name:'다른 학생 비공개',username:'other',password}});
 const parent=client(),student=client();await parent('/login',{username:'parent',password});await student('/login',{username:'student',password});
 const state=fn=>{const db=new DatabaseSync(dbPath),s=JSON.parse(db.prepare('SELECT body FROM exam_state WHERE id=1').get().body);if(fn){fn(s,db);db.prepare('UPDATE exam_state SET body=? WHERE id=1').run(JSON.stringify(s));}db.close();return s;};
 const create=async(type='access',extra={})=>(await parent('/rights/requests',{requestId:randomUUID(),subjectId:roster.student.id,type,details:'PRIVATE-RIGHTS-DETAIL: 본인 기록 확인 요청',scopes:['profile','consultations'],currentPassword:password,...extra})).request;
 const action=async(r,path,body={},expected=200)=>(await owner(`/rights/requests/${r.id}/${path}`,{revision:r.revision,mutationId:randomUUID(),currentPassword:password,...body},expected)).request;
 const verify=r=>action(r,'verify',{method:'in_person',reference:'IDENTITY-001',confirmed:true});
 const preview=(r,scopes=r.scopes)=>owner(`/rights/requests/${r.id}/preview`,{scopes,currentPassword:password});
 const provide=async(r,extra={})=>{const p=await preview(r);return action(r,'resolve',{outcome:'provide',scopes:r.scopes,sourceHash:p.sourceHash,redactions:[],response:'검토한 본인 기록을 제공합니다.',reviewReference:'REVIEW-001',reviewed:true,...extra});};
 return {owner,parent,student,client,create,action,verify,preview,provide,roster,other,setup,state,dbPath,dir,cleanupHooks,dataKeyring,mfaKeyring,auditKeyring,recoveryKeyring,health:()=>service.checkHealth('ready'),failWrites:v=>{writeFail=v;},close,restart:async()=>{await close();await open();},now:()=>at,advance:ms=>{at+=ms;}};
}
const decisions=(f,retain=[])=>({policy:Object.fromEntries(erasureGroups.map(g=>[g,{action:retain.includes(g)?'retain':'delete',reference:'REVIEW-'+g,reason:'가상 자료의 목적 종료 및 별도 보존 필요성 검토',...(retain.includes(g)?{until:f.now()+86400000}:{})}])),residuals:Object.fromEntries(residualGroups.map(g=>[g,{reference:'LEGAL-'+g,reason:'가상 권리·보안·공동 기록 검토, 별도 만료 집행 대기',until:f.now()+30*86400000}]))});
const preview=(f,r,d)=>f.owner(`/rights/requests/${r.id}/erasure-preview`,{...d,currentPassword:password});
const execute=(f,r,d,p,extra={},expected=200)=>f.owner(`/rights/requests/${r.id}/resolve`,{revision:r.revision,mutationId:randomUUID(),outcome:'erase_live',response:'본인 운영 자료 제거, 별도 보존 및 매체·백업 파기 검증은 별도',reviewReference:'ERASURE-REVIEW-001',reviewed:true,...d,planHash:p.plan.planHash,confirmed:true,freeTextReviewed:true,freeTextReviewReference:'MANUAL-001',backupReviewed:true,backupReviewReference:'BACKUP-REVIEW-001',currentPassword:password,...extra},expected);
const query=f=>f.owner('/rights/retention/query',{currentPassword:password});
const retained=(f,id,action,body={},expected=200)=>f.owner(`/rights/retention/${id}/${action}`,{currentPassword:password,reviewed:true,reviewReference:'RETAIN-REVIEW-001',purpose:'data_subject_request',reference:'ERASURE-REVIEW-001',...body},expected);
async function populate(f){
 const assignment=(await f.owner('/assignments',{studentIds:[f.roster.student.id,f.other.student.id],opensAt:f.now()-1000,closesAt:f.now()+3600000})).assignment;const attempt=(await f.student(`/assignments/${assignment.id}/start`,{})).attempt;
 const lesson=(await f.owner('/learning/catalog')).lessons[0],draft=await f.owner('/learning/catalog/'+lesson.id);await f.owner('/learning/approvals',{lessonId:lesson.id,contentHash:draft.contentHash,note:'가상 수업 검토',pilot:true});const reading=(await f.owner('/learning/assignments',{lessonId:lesson.id,level:'standard',studentIds:[f.roster.student.id,f.other.student.id],dueAt:f.now()+3600000})).assignment;const run=await f.student(`/learning/assignments/${reading.id}/start`,{});await f.student('/account/device-key',{});
 f.state((s,db)=>{s.attendance.push({id:randomUUID(),tenantId:f.roster.student.tenantId,studentId:f.roster.student.id,date:'2026-11-17',status:'present',note:'SENSITIVE-ATTENDANCE'});s.consultations.push({id:randomUUID(),tenantId:f.roster.student.tenantId,studentId:f.roster.student.id,note:'SENSITIVE-CONSULTATION'});s.recoveryCodes.push({userId:f.roster.student.id,hash:'SENSITIVE-RECOVERY'});s.mfaRecoveries=[{userId:f.roster.student.id,hash:'SENSITIVE-MFA-RECOVERY',expiresAt:f.now()+600000}];for(const table of ['learning_placements','learning_courses','pilot_runs'])db.prepare(`INSERT INTO ${table} VALUES(?,?,?)`).run(f.roster.student.tenantId+':'+f.roster.student.id,f.roster.student.tenantId,JSON.stringify({id:f.roster.student.id,studentId:f.roster.student.id,private:'SENSITIVE-'+table,answers:{personal:'SENSITIVE-RESPONSE'},items:[{answer:'PRIVATE-PILOT-KEY'}]}));db.prepare('INSERT INTO pilot_sessions VALUES(?,?,?)').run(f.roster.student.tenantId+':test-pilot',f.roster.student.tenantId,JSON.stringify({id:'test-pilot',teacherId:f.setup.user.id,studentIds:[f.roster.student.id,f.other.student.id]}));});
 return {assignment,attempt,reading,run};
}

const journalPath=f=>f.dbPath+'.recovery.ndjson';
const keys=f=>({dataKeyring:f.dataKeyring,mfaKeyring:f.mfaKeyring,auditKeyring:f.auditKeyring,recoveryKeyring:f.recoveryKeyring});
const options=(f,dbPath,action)=>({...keys(f),dbPath,action,journalPath:journalPath(f),confirmed:true,reviewReference:'RECOVERY-REVIEW-001'});
const takeBackup=async(f,name)=>{const path=join(f.dir,name),db=new DatabaseSync(f.dbPath);try{await backup(db,path);}finally{db.close();}return path;};
const removeSubject=async(f,retain=[])=>{const r=await f.verify(await f.create('deletion')),d=decisions(f,retain),p=await preview(f,r,d);return (await execute(f,r,d,p)).request;};
const frames=async f=>(await readFile(journalPath(f),'utf8')).trimEnd().split('\n').map(JSON.parse);
const koreanDate=at=>new Date(at+9*3600000).toISOString().slice(0,10);
const intake=async(f,type='access',extra={})=>{
 const request=(await f.owner('/rights/requests',{requestId:randomUUID(),subjectId:f.roster.student.id,
  type,details:'가상 서면 권리 요청',scopes:['profile'],origin:'offline',identityChecked:true,
  intakeReference:'FIXTURE-INTAKE-01',currentPassword:password,...extra})).request;
 return f.verify(request);
};
const deliver=(f,r,body={},expected=200)=>f.action(r,'delivery',{
 deliveredOn:koreanDate(f.now()),channel:'written',reference:'PRIVATE-DELIVERY-FIXTURE-001',confirmed:true,...body,
},expected);
const storedRights=(f,path,id)=>{
 const db=new DatabaseSync(path,{readOnly:true});
 try{
  const row=db.prepare('SELECT * FROM privacy_requests WHERE id=?').get(id);
  if(!row)return null;
  const vault=createPrivacyVault({dbPath:path,keyring:f.dataKeyring,hasRecords:true});
  return vault.open(JSON.parse(row.payload),{tenantId:row.tenant_id,id:row.id});
 }finally{db.close();}
};

test('an encrypted snapshot replays a later signed delivery receipt once without restoring account access',async t=>{
 const f=await fixture(t),prepared=await f.provide(await intake(f));
 const backupKeyring=ring(),archive=join(f.dir,'before-delivery.readxbackup');
 const made=await createEncryptedBackup({...options(f,f.dbPath,'verify'),outPath:archive,backupKeyring,expiresAt:f.now()+86400000});
 const marker='PRIVATE-PAPER-FIXTURE-ASYNC';
 const retry={mutationId:randomUUID(),reference:marker};
 f.failWrites(true);
 await deliver(f,prepared,retry,503);
 f.failWrites(false);
 const confirmed=await deliver(f,prepared,retry);
 assert.equal(confirmed.directDelivery.reference,marker);
 const log=await frames(f);
 assert.equal(log.length,2);
 assert.deepEqual(log.map(frame=>frame.v),[1,2]);
 const event=log[1].event;
 assert.equal(event.type,'rights_delivery_state');
 assert.equal(event.kind,'confirmed');
 assert.deepEqual(Object.keys(event.payload).sort(),['ciphertext','iv','keyId','tag','v']);
 for(const plain of [marker,prepared.response,f.roster.student.name]){
  assert.ok(!JSON.stringify(log).includes(plain));
 }
 const latestArchive=join(f.dir,'delivery-in-snapshot.readxbackup');
 const latest=await createEncryptedBackup({...options(f,f.dbPath,'verify'),outPath:latestArchive,
  backupKeyring,expiresAt:f.now()+86400000});
 await f.close();
 const journal=await readFile(journalPath(f),'utf8');
 await writeFile(journalPath(f),log.map(frame=>JSON.stringify({...frame,v:1})).join('\n')+'\n');
 try{assert.throws(()=>maintainDatabase(options(f,f.dbPath,'verify')),/별도 삭제 원장/);}
 finally{await writeFile(journalPath(f),journal);}
 const target=join(f.dir,'receipt-recovered.sqlite');
 const restored=await restoreEncryptedBackup({...options(f,target,'replay'),archivePath:archive,targetDbPath:target,
  expectedSha256:made.sha256,backupKeyring});
 assert.equal(restored.recovery.replay.rightsDeliveryChecked,1);
 assert.equal(restored.recovery.replay.rightsDeliveryReapplied,1);
 const saved=storedRights(f,target,prepared.id);
 assert.equal(saved.revision,confirmed.revision);
 assert.equal(saved.history.at(-1).delivery.reference,marker);
 assert.equal(saved.mutations.filter(m=>m.id===retry.mutationId).length,1);
 const replay=maintainDatabase(options(f,target,'replay')).replay;
 assert.equal(replay.rightsDeliveryReapplied,0);
 assert.deepEqual(storedRights(f,target,prepared.id),saved);
 const currentTarget=join(f.dir,'receipt-already-in-snapshot.sqlite');
 const currentRestore=await restoreEncryptedBackup({...options(f,currentTarget,'replay'),archivePath:latestArchive,
  targetDbPath:currentTarget,expectedSha256:latest.sha256,backupKeyring});
 assert.equal(currentRestore.recovery.replay.rightsDeliveryChecked,1);
 assert.equal(currentRestore.recovery.replay.rightsDeliveryReapplied,0);
 assert.deepEqual(storedRights(f,currentTarget,prepared.id),saved);
 const current=new DatabaseSync(target,{readOnly:true});
 try{
  const {sessions,users}=JSON.parse(current.prepare('SELECT body FROM exam_state WHERE id=1').get().body);
  assert.deepEqual(sessions,{});
  assert.ok(users.find(u=>u.id===f.roster.parent.id).restoreCredentialHold);
 }finally{current.close();}
});

test('restoring behind a later rights review or the exact prepared result leaves the copy quarantined',async t=>{
 const f=await fixture(t),verified=await intake(f);
 const missingResult=await takeBackup(f,'before-reviewed-result.sqlite');
 const postponed=await f.action(verified,'resolve',{outcome:'deferred',reviewReference:'FIXTURE-DEFER-01',
  response:'가상 연기 사유와 후속 안내',reviewed:true});
 const mismatched=await takeBackup(f,'same-revision-with-different-notice.sqlite');
 const mismatchDb=new DatabaseSync(mismatched),mismatchRecord=storedRights(f,mismatched,verified.id);
 try{
  mismatchRecord.response='다른 가상 결과 안내';
  const context={tenantId:mismatchRecord.tenantId,id:mismatchRecord.id};
  const vault=createPrivacyVault({dbPath:mismatched,keyring:f.dataKeyring,hasRecords:true});
  mismatchDb.prepare('UPDATE privacy_requests SET payload=? WHERE id=?')
   .run(JSON.stringify(vault.seal(mismatchRecord,context)),context.id);
 }finally{mismatchDb.close();}
 const claimed=await deliver(f,postponed);
 const old=await takeBackup(f,'after-original-notice.sqlite');
 // A result from the same request never stands in for the actual result that was sent.
 assert.throws(()=>maintainDatabase(options(f,missingResult,'replay')),/직접 전달 기록과 요청의 검토 상태/);
 assert.equal(storedRights(f,missingResult,verified.id).status,'verified');
 assert.ok(await readFile(missingResult+'.restore.pending'));
 assert.throws(()=>maintainDatabase(options(f,mismatched,'replay')),/직접 전달 기록과 요청의 검토 상태/);
 assert.equal(storedRights(f,mismatched,verified.id).response,mismatchRecord.response);
 const newResult=await f.provide(claimed);
 const current=await takeBackup(f,'latest-review-with-delivery-still-pending.sqlite');
 const history=await frames(f);
 assert.deepEqual(history.slice(1).map(frame=>frame.event.kind),['confirmed','updated']);
 await f.close();
 assert.throws(()=>maintainDatabase(options(f,old,'replay')),/최신 검토 이력/);
 assert.ok(await readFile(old+'.restore.pending'));
 assert.equal(storedRights(f,old,verified.id).status,'deferred');
 const replay=maintainDatabase(options(f,current,'replay')).replay;
 assert.equal(replay.rightsDeliveryChecked,1);
 assert.equal(replay.rightsDeliveryReapplied,0);
 const recovered=storedRights(f,current,newResult.id);
 assert.equal(recovered.status,'provided');
 assert.equal(recovered.history.at(-1).action,'resolve');
 assert.equal(recovered.history.filter(h=>h.delivery).length,1);
});

test('replay skips erased delivery evidence and preserves later offline requests for the deleted subject',async t=>{
 const f=await fixture(t);
 const receivedOn=koreanDate(f.now()-86400000);
 const earlier=await deliver(f,await f.provide(await intake(f)));
 f.advance(30000);
 const erasure=await removeSubject(f);
 assert.equal(storedRights(f,f.dbPath,earlier.id),null);
 f.advance(30000);
 const later=await intake(f,'correction',{receivedOn,correction:{field:'other',value:'가상 별도 자료의 현재 상태 확인'}});
 const resolved=await f.action(later,'resolve',{outcome:'denied',reviewed:true,reviewReference:'FIXTURE-DENY-01',
  response:'존재를 확인하지 못한 운영 자료에 대한 가상 안내'});
 const previous=await takeBackup(f,'deleted-with-new-offline-request.sqlite');
 const confirmed=await deliver(f,resolved,{reference:'FIXTURE-POST-DELETE-01'});
 await f.close();
 const report=maintainDatabase(options(f,previous,'replay')).replay;
 assert.equal(report.eraseEvents,1);
 assert.equal(report.rightsDeliveryChecked,1);
 assert.equal(report.rightsDeliveryReapplied,1);
 assert.equal(storedRights(f,previous,earlier.id),null);
 assert.equal(storedRights(f,previous,erasure.id).status,'live_data_removed');
 const saved=storedRights(f,previous,later.id);
 assert.equal(saved.history.at(-1).delivery.reference,confirmed.directDelivery.reference);
 assert.equal(saved.receivedOn,receivedOn);
});

test('a signed reading availability change survives an older backup without reviving prior approval',async t=>{
 const f=await fixture(t),lesson=(await f.owner('/learning/catalog')).lessons[0];
 const {contentHash}=await f.owner('/learning/catalog/'+lesson.id);
 await f.owner('/learning/approvals',{lessonId:lesson.id,contentHash,note:'가상 검토 의견',pilot:true});
 const before=await takeBackup(f,'before-reading-hold.sqlite');
 const body={lessonId:lesson.id,contentHash,holdRevision:0,paused:true,reason:'rights',reference:'READING-REVIEW-01',
  confirmed:true,currentPassword:password};
 await f.owner('/learning/availability',body);
 const [event]=(await frames(f)).slice(1).map(frame=>frame.event);
 assert.equal(event.type,'learning_content_hold');
 assert.ok(!JSON.stringify(event).includes(password));
 assert.ok(!JSON.stringify(event).includes(f.roster.student.name));
 const whilePaused=await takeBackup(f,'paused-reading.sqlite');
 await f.close();
 maintainDatabase(options(f,before,'replay'));
 const recovered=path=>{
  const db=new DatabaseSync(path);
  try{return JSON.parse(db.prepare('SELECT body FROM learning_approvals WHERE id=?').get(f.roster.student.tenantId+':'+lesson.id).body);}
  finally{db.close();}
 };
 assert.equal(recovered(before).hold.reference,body.reference);
 assert.equal(recovered(before).contentHash,null);

 await f.restart();
 await f.owner('/learning/availability',{...body,holdRevision:1,paused:false,reference:'READING-REVIEW-02'});
 await f.close();
 maintainDatabase(options(f,whilePaused,'replay'));
 assert.deepEqual(recovered(whilePaused),{id:lesson.id,holdRevision:2,contentHash:null,hold:null});
});

test('tuition holds block stale restore and expired purge is reapplied without other students’ data loss',async t=>{
 const f=await fixture(t),hour=3600000;
 const charge=async(studentId,retentionUntil)=>(await f.owner('/tuition',{
  studentId,period:'2026-11',amount:754301,reference:'PRIVATE-TUITION-CHECK',retentionReference:'PRIVATE-HOLD-CHECK',
  retentionUntil,confirmed:true,requestId:randomUUID(),currentPassword:password
 })).invoice;
 const target=await charge(f.roster.student.id,f.now()+hour),other=await charge(f.other.student.id,f.now()+4*hour);
 const before=await takeBackup(f,'before-tuition-hold.sqlite'),base='/tuition/'+target.id;
 const mutation={requestId:randomUUID(),confirmed:true,currentPassword:password};
 const extension={...mutation,revision:0,reference:'SYNTHETIC-EXTENSION-001',retentionUntil:f.now()+2*hour};
 assert.equal((await f.owner(base+'/extend',extension)).invoice.revision,1);
 assert.equal((await f.owner(base+'/extend',extension)).invoice.revision,1);
 await f.close();
 assert.throws(()=>maintainDatabase(options(f,before,'replay')),/최신 수강료 보유 검토/);
 await f.restart();
 f.advance(2*hour+1);
 await f.owner('/login',{username:'owner',password});
 assert.equal((await f.owner(base+'/purge',{...mutation,requestId:randomUUID(),revision:1,reference:'SYNTHETIC-PURGE-001'})).purged,true);
 await f.close();
 const events=(await frames(f)).slice(1).map(frame=>frame.event);
 assert.deepEqual(events.map(event=>event.type),['tuition_retention_extended','tuition_purged']);
 for(const marker of ['754301','PRIVATE-TUITION-CHECK',f.roster.student.name])assert.ok(!JSON.stringify(events).includes(marker));
 assert.equal(maintainDatabase(options(f,before,'replay')).replay.eraseEvents,0);
 const db=new DatabaseSync(before);
 try{
  const stored=JSON.parse(db.prepare('SELECT body FROM exam_state WHERE id=1').get().body);
  assert.deepEqual(stored.tuitionInvoices.map(row=>row.id),[other.id]);
 }finally{db.close();}
});

test('newer audit history and the independent erasure journal replay together without resurrecting deleted student data',async t=>{
 const f=await fixture(t),records=await populate(f);
 const [notice]=(await f.student('/notifications')).items;
 await f.student('/notifications/read',{ids:[notice.id]});
 await f.student('/assistance/request',{kind:'reading',recordId:records.run.id,topic:'directions',requestId:randomUUID()});
 assert.equal(f.state().noticeReads[0].recipientId,f.roster.student.id);
 const guest=f.client();
 await guest('/login',{username:'student',password:'synthetic wrong password'},401);
 await guest('/login',{username:'other',password:'synthetic wrong password'},401);
 const comparisonDb=new DatabaseSync(f.dbPath);
 let remainingBucket;
 try{remainingBucket=comparisonDb.prepare('SELECT subject_bucket FROM credential_failures ORDER BY id DESC LIMIT 1').get().subject_bucket;}
 finally{comparisonDb.close();}
 assert.ok(remainingBucket);
 const old=await takeBackup(f,'before-erase-and-audit.sqlite');await removeSubject(f);const backupKeyring=ring(),saved=createAccessArchive({...options(f,f.dbPath,'verify'),backupKeyring,outPath:join(f.dir,'after-erasure.readxaudit'),expiresAt:f.now()+86400000});await f.close();
 const target=join(f.dir,'restored-audit-and-erasure.sqlite');await copyFile(old,target);const result=maintainDatabase({...options(f,target,'replay'),backupKeyring,accessArchivePath:saved.path,accessArchiveSha256:saved.sha256,auditAnchor:saved.checkpoint});assert.equal(result.replay.eraseEvents,1);assert.ok(result.accessArchive.imported>0);
 const db=new DatabaseSync(target);try{const s=JSON.parse(db.prepare('SELECT body FROM exam_state WHERE id=1').get().body);assert.ok(s.users.find(u=>u.id===f.roster.student.id).deletedAt);assert.deepEqual(s.noticeReads,[]);assert.deepEqual(s.helpRequests,[]);assert.equal(db.prepare("SELECT COUNT(*) n FROM learning_runs WHERE json_extract(body,'$.studentId')=?").get(f.roster.student.id).n,0);assert.deepEqual(db.prepare('SELECT subject_bucket FROM credential_failures ORDER BY id').all().map(v=>v.subject_bucket),[remainingBucket]);assert.ok(createAccessLog({db,dbPath:target,keyring:f.auditKeyring,readOnly:true}).verify(saved.checkpoint).ok);}finally{db.close();}
});
async function restoredApi(f,target){const service=createExamService({...keys(f),dbPath:target,recoveryJournalPath:journalPath(f),timer:false,privacyMode:'synthetic'}),server=createServer(service.handler);await new Promise(r=>server.listen(0,'127.0.0.1',r));f.cleanupHooks.push(async()=>{server.closeAllConnections();await new Promise(r=>server.close(r));service.close();});let cookie='';return async(path,body)=>{const origin=`http://127.0.0.1:${server.address().port}`,res=await fetch(origin+'/api/exam'+path,{method:body?'POST':'GET',headers:{Cookie:cookie,Origin:origin,'Content-Type':'application/json'},...(body?{body:JSON.stringify(body)}:{})});if(res.headers.get('set-cookie'))cookie=res.headers.get('set-cookie').split(';')[0];return {status:res.status,data:await res.json()};};}

test('acknowledged erasure and retained purge reach a signed external journal without names, credentials or answers',async t=>{
 const f=await fixture(t);await populate(f);const r=await removeSubject(f,['profile']);let data=await frames(f);assert.equal(data.length,2);assert.equal(data[1].event.type,'erase_owned');assert.equal(data[1].event.subjectId,f.roster.student.id);assert.equal(data[1].event.execution.jobId,r.execution.jobId);const raw=JSON.stringify(data);for(const secret of [password,f.roster.student.name,'SENSITIVE-CONSULTATION','SENSITIVE-RESPONSE'])assert.equal(raw.includes(secret),false);const record=(await query(f)).records[0];f.advance(2*86400000);await f.owner('/login',{username:'owner',password});await retained(f,record.id,'purge',{revision:0});data=await frames(f);assert.equal(data[2].event.type,'retained_purged');assert.equal(data[2].previous,data[1].hash);
});

test('separate recovery checkpoints are signed and altered anchors cannot bless a restored journal prefix',async t=>{
 const f=await fixture(t);await removeSubject(f);const report=maintainDatabase(options(f,f.dbPath,'checkpoint'));assert.ok(report.recoveryCheckpoint.signature);assert.ok(report.accessCheckpoint.signature);const db=new DatabaseSync(f.dbPath);assert.equal(createRecoveryJournal({db,dbPath:f.dbPath,keyring:f.recoveryKeyring,anchor:report.recoveryCheckpoint}).verify().length,2);assert.throws(()=>createRecoveryJournal({db,dbPath:f.dbPath,keyring:f.recoveryKeyring,anchor:{...report.recoveryCheckpoint,signature:'0'.repeat(64)}}));db.close();
});

test('a failed business transaction cannot put an uncommitted erasure into the independent journal',async t=>{
 const f=await fixture(t),r=await f.verify(await f.create('deletion')),d=decisions(f),p=await preview(f,r,d),db=new DatabaseSync(f.dbPath);db.exec("CREATE TRIGGER fail_recovery_business BEFORE INSERT ON access_log BEGIN SELECT RAISE(ABORT,'synthetic audit outage'); END;");await execute(f,r,d,p,{},500);db.exec('DROP TRIGGER fail_recovery_business');assert.equal(db.prepare('SELECT COUNT(*) n FROM recovery_events').get().n,0);db.close();assert.equal((await frames(f)).length,1);assert.ok((await f.student('/dashboard')).user);
});

test('post-commit journal failure reports an unconfirmed delivery, gates further service and recovers the outbox without repeating deletion',async t=>{
 const f=await fixture(t),r=await f.verify(await f.create('deletion')),d=decisions(f),p=await preview(f,r,d);f.failWrites(true);const failed=await execute(f,r,d,p,{},503);assert.equal(failed.code,'RECOVERY_SYNC_REQUIRED');assert.match(failed.error,/DB에 저장/);assert.ok(f.state().users.find(u=>u.id===f.roster.student.id).deletedAt);assert.equal((await frames(f)).length,1);await f.owner('/session',undefined,503);
 f.failWrites(false);
 assert.equal(f.health(),'RECOVERY_SYNC_REQUIRED');
 assert.equal((await frames(f)).length,1,'a health check must not push a queued erasure event into the journal');
 assert.equal((await f.owner(`/rights/requests/${r.id}`)).request.status,'live_data_removed');assert.equal((await frames(f)).length,2);
 assert.equal(f.health(),'OK');
 const db=new DatabaseSync(f.dbPath);assert.equal(db.prepare('SELECT COUNT(*) n FROM recovery_events').get().n,1);db.close();
});

test('old backup cannot serve before replay; replay removes erased data, compacts WAL and holds restored credentials and guardian grants',async t=>{
 const f=await fixture(t);await populate(f);f.state(s=>s.privacy.verifications.push({id:'old-guardian-grant',tenantId:f.roster.student.tenantId,studentId:f.roster.student.id,parentId:f.roster.parent.id,at:f.now()}));const old=await takeBackup(f,'before-erasure.sqlite');await removeSubject(f);await f.close();const target=join(f.dir,'restored.sqlite');await copyFile(old,target);assert.throws(()=>createExamService({...keys(f),dbPath:target,recoveryJournalPath:journalPath(f),timer:false,privacyMode:'synthetic'}),e=>e.code==='RECOVERY_SYNC_REQUIRED');const result=maintainDatabase(options(f,target,'replay'));assert.equal(result.replay.eraseEvents,1);assert.equal(result.sqliteVacuumCompleted,true);assert.equal(result.walBytes,0);assert.equal(result.mediaSanitizationCertified,false);const db=new DatabaseSync(target),s=JSON.parse(db.prepare('SELECT body FROM exam_state WHERE id=1').get().body);assert.equal(s.users.find(u=>u.id===f.roster.student.id).password,undefined);assert.ok(s.users.find(u=>u.id===f.other.student.id).restoreCredentialHold);assert.deepEqual(s.sessions,{});assert.equal(s.privacy.verifications.length,0);assert.equal(s.users.find(u=>u.id===f.roster.parent.id).childIds.length,0);db.close();const bytes=await readFile(target);assert.equal(bytes.includes(Buffer.from('SENSITIVE-CONSULTATION')),false);assert.equal(bytes.includes(Buffer.from(f.roster.student.name)),false);const service=createExamService({...keys(f),dbPath:target,recoveryJournalPath:journalPath(f),timer:false,privacyMode:'synthetic'});service.close();
});

test('missing or outdated required legal-hold copies fail replay and keep the restored service quarantined',async t=>{
 const f=await fixture(t),old=await takeBackup(f,'old.sqlite');await removeSubject(f,['profile']);const fresh=await takeBackup(f,'fresh.sqlite');await f.close();const bad=join(f.dir,'bad-restore.sqlite');await copyFile(old,bad);assert.throws(()=>maintainDatabase(options(f,bad,'replay')),/별도 보존 자료/);await readFile(bad+'.restore.pending');assert.throws(()=>createExamService({...keys(f),dbPath:bad,recoveryJournalPath:journalPath(f),timer:false,privacyMode:'synthetic'}),e=>e.code==='MAINTENANCE_REQUIRED');const good=join(f.dir,'good-restore.sqlite');await copyFile(fresh,good);assert.equal(maintainDatabase(options(f,good,'replay')).replay.requiredRetainedRecords,1);
});

test('a later purge in the separate journal removes resurrected retained copies from an older backup',async t=>{
 const f=await fixture(t);await removeSubject(f,['profile']);const old=await takeBackup(f,'retained.sqlite'),record=(await query(f)).records[0];f.advance(2*86400000);await f.owner('/login',{username:'owner',password});await retained(f,record.id,'purge',{revision:0});await f.close();const target=join(f.dir,'restore-purged.sqlite');await copyFile(old,target);const report=maintainDatabase(options(f,target,'replay'));assert.equal(report.replay.requiredRetainedRecords,0);const db=new DatabaseSync(target);assert.equal(db.prepare('SELECT COUNT(*) n FROM retained_personal_records').get().n,0);assert.equal(db.prepare('SELECT COUNT(*) n FROM retained_personal_bodies').get().n,0);db.close();
});

test('missing, truncated, swapped and externally rolled-back journals fail closed',async t=>{
 const f=await fixture(t),initial=await readFile(journalPath(f),'utf8');await removeSubject(f);await f.close();const current=await readFile(journalPath(f),'utf8');const open=()=>createExamService({...keys(f),dbPath:f.dbPath,timer:false,privacyMode:'synthetic'});await unlink(journalPath(f));assert.throws(open);await writeFile(journalPath(f),current.slice(0,-2));assert.throws(open);await writeFile(journalPath(f),initial);assert.throws(open);await writeFile(journalPath(f),current.replace(f.roster.student.id,'different-subject'));assert.throws(open);await writeFile(journalPath(f),current);const db=new DatabaseSync(f.dbPath),journal=createRecoveryJournal({db,dbPath:f.dbPath,keyring:f.recoveryKeyring});const anchor=journal.checkpoint();db.close();const old=join(f.dir,'old-prefix.sqlite');const source=new DatabaseSync(f.dbPath);await backup(source,old);source.close();const image=new DatabaseSync(old);image.exec('DELETE FROM recovery_events');image.prepare('UPDATE recovery_state SET seq=0,hash=?').run(JSON.parse(initial).hash);image.close();await writeFile(journalPath(f),initial);assert.throws(()=>maintainDatabase({...options(f,old,'verify'),anchor}));await writeFile(journalPath(f),current);
});

test('maintenance lease gates live requests and a busy WAL reader cannot produce a completed compaction report',async t=>{
 const f=await fixture(t),release=acquireFileLease(f.dbPath+'.maintenance.lock','db-maintenance');await f.owner('/dashboard',undefined,503);release();assert.ok((await f.owner('/dashboard')).user);const reader=new DatabaseSync(f.dbPath);reader.exec('BEGIN');reader.prepare('SELECT body FROM exam_state').get();await f.owner('/org/settings',{name:'정리 중인 가상 학원',revision:0});assert.throws(()=>maintainDatabase(options(f,f.dbPath,'compact')),/WAL/);reader.exec('ROLLBACK');reader.close();assert.equal(maintainDatabase(options(f,f.dbPath,'compact')).sqliteIntegrity,true);
});

test('restored owner must use a newly verified recovery code before private APIs resume',async t=>{
 const f=await fixture(t),image=await takeBackup(f,'credential-backup.sqlite');await f.close();const target=join(f.dir,'credential-restore.sqlite');await copyFile(image,target);maintainDatabase(options(f,target,'replay'));const service=createExamService({...keys(f),dbPath:target,recoveryJournalPath:journalPath(f),timer:false,privacyMode:'synthetic'}),server=createServer(service.handler);await new Promise(r=>server.listen(0,'127.0.0.1',r));f.cleanupHooks.push(async()=>{server.closeAllConnections();await new Promise(r=>server.close(r));service.close();});let cookie='';const api=async(path,body)=>{const origin=`http://127.0.0.1:${server.address().port}`,res=await fetch(origin+'/api/exam'+path,{method:body?'POST':'GET',headers:{Cookie:cookie,Origin:origin,'Content-Type':'application/json'},...(body?{body:JSON.stringify(body)}:{})});if(res.headers.get('set-cookie'))cookie=res.headers.get('set-cookie').split(';')[0];return {status:res.status,data:await res.json()};};assert.equal((await api('/login',{username:'owner',password})).data.user.restoreCredentialHold,true);assert.equal((await api('/dashboard')).data.code,'RESTORE_CREDENTIALS_REQUIRED');assert.equal((await api('/account/password',{currentPassword:password,newPassword:'Own-Reset-New-2026!'})).status,403);const env={...process.env,READX_AUDIT_KEYS:JSON.stringify(f.auditKeyring)};const denied=spawnSync(process.execPath,[fileURLToPath(new URL('./recover-owner.mjs',import.meta.url)),'--db',target,'--username','owner'],{env,encoding:'utf8'});assert.equal(denied.status,1);const reset=spawnSync(process.execPath,[fileURLToPath(new URL('./recover-owner.mjs',import.meta.url)),'--db',target,'--username','owner','--restore-identity-and-role-verified','--restore-reference','IDENTITY-RESTORE-001'],{env,encoding:'utf8'});assert.equal(reset.status,0,reset.stderr);const code=reset.stdout.match(/\b[a-f0-9]{64}\b/)[0];assert.equal((await api('/recover',{username:'owner',code,newPassword:password})).status,400);assert.equal((await api('/recover',{username:'owner',code,newPassword:'Own-Reset-New-2026!'})).status,200);await api('/login',{username:'owner',password:'Own-Reset-New-2026!'});assert.equal((await api('/dashboard')).status,200);const who=(await api('/org/dashboard')).data.users.find(u=>u.id===f.roster.parent.id);assert.equal(who.restoreCredentialHold,true);assert.equal((await api(`/org/accounts/${who.id}/reset`,{reason:'복원 계정 확인'})).status,400);assert.equal((await api(`/org/accounts/${who.id}/reset`,{reason:'복원 계정 확인',restoreReviewed:true,restoreReference:'IDENTITY-PARENT-001'})).status,200);
});

test('encrypted snapshot backup restores through current deletion replay, never overwrites an existing path and keeps keys separate',async t=>{
 const f=await fixture(t);await populate(f);const backupKeyring=ring(),archive=join(f.dir,'snapshot.readxbackup'),made=await createEncryptedBackup({...options(f,f.dbPath,'verify'),outPath:archive,backupKeyring,expiresAt:f.now()+30*86400000});assert.equal(made.encrypted,true);assert.equal(made.restoreDrillCompleted,false);assert.equal((await readdir(f.dir)).some(name=>name.startsWith('.readx-backup-stage-')),false);const bytes=await readFile(archive);assert.equal(bytes.includes(Buffer.from('SENSITIVE-CONSULTATION')),false);assert.equal(bytes.includes(Buffer.from(f.roster.student.name)),false);assert.equal(bytes.includes(Buffer.from(backupKeyring.keys.test)),false);await assert.rejects(createEncryptedBackup({...options(f,f.dbPath,'verify'),outPath:archive,backupKeyring,expiresAt:f.now()+86400000}),/덮어쓰지/);await removeSubject(f);const target=join(f.dir,'restored-encrypted.sqlite'),restored=await restoreEncryptedBackup({...options(f,target,'replay'),archivePath:archive,targetDbPath:target,expectedSha256:made.sha256,backupKeyring});assert.equal(restored.oldCredentialsRevoked,true);assert.equal(restored.recovery.replay.eraseEvents,1);assert.throws(()=>createExamService({...keys(f),dbPath:target,recoveryJournalPath:journalPath(f),timer:false,privacyMode:'synthetic'}),e=>e.code==='MAINTENANCE_REQUIRED');await f.close();const service=createExamService({...keys(f),dbPath:target,recoveryJournalPath:journalPath(f),timer:false,privacyMode:'synthetic'});service.close();const db=new DatabaseSync(target),s=JSON.parse(db.prepare('SELECT body FROM exam_state WHERE id=1').get().body);assert.equal(s.users.find(u=>u.id===f.roster.student.id).password,undefined);assert.ok(s.users.find(u=>u.id===f.other.student.id).restoreCredentialHold);db.close();await assert.rejects(restoreEncryptedBackup({...options(f,target,'replay'),archivePath:archive,targetDbPath:target,expectedSha256:made.sha256,backupKeyring}),/덮어쓰지/);
});

test('restoring an older backup withholds withdrawn reports through account recovery and guardian relinking',async t=>{
 const f=await fixture(t),{assignment,attempt,run}=await populate(f);
 const examPath='/attempts/'+attempt.id,assignmentPath='/assignments/'+assignment.id,readingPath='/learning/runs/'+run.id;
 const studentId=f.roster.student.id,parentId=f.roster.parent.id;
 await f.student(examPath+'/answers',{changes:[{id:'g5-01-q1',choice:2,seq:1}]});
 await f.student(examPath+'/submit',{});
 const {assignment:released}=await f.owner(assignmentPath+'/release',{});
 const examNote='복원 검증용 가상 시험 지도 의견';
 await f.owner(examPath+'/review',{note:examNote,publish:true,reviewState:(await f.owner(examPath)).attempt.reviewState});

 const response=structuredClone(run.run),questions=run.lesson.levelQuestions?.standard||run.lesson.questions;
 for(const q of questions){
  const answer={choice:q.responseKind==='explanation'?null:q.answer,evidence:q.evidence,reason:'가상의 응답 근거를 연결했습니다.',hintLevel:0};
  response.responses[q.id]={...answer,revealed:false,submissions:[{id:randomUUID(),...answer}]};
 }
 const saved=await f.student(readingPath+'/save',{revision:run.revision,mutationId:randomUUID(),run:response,writing:'복원할 가상 학생 글'});
 const submitted=await f.student(readingPath+'/submit',{revision:saved.revision});
 const reviews=Object.fromEntries(questions.map(q=>[q.id,{outcome:'success',note:'가상 읽기 근거 검토'}]));
 const readingNote='복원 검증용 가상 읽기 의견';
 const published=await f.owner(readingPath+'/review',{revision:submitted.revision,reviews,note:readingNote,publish:true});
 assert.equal((await f.parent(examPath)).attempt.note,examNote);
 assert.equal((await f.parent(readingPath)).note,readingNote);

 const backupKeyring=ring(),archivePath=join(f.dir,'before-withdrawal.readxbackup');
 const backupFile=await createEncryptedBackup({...options(f,f.dbPath,'verify'),outPath:archivePath,backupKeyring,expiresAt:f.now()+86400000});
 f.advance(1000);
 await f.owner(assignmentPath+'/withdraw-results',{publishedAt:released.studentPublishedAt,publicationVersion:released.publicationVersion,
  reference:'FIXTURE-EXAM-WITHDRAW',confirmed:true,currentPassword:password});
 await f.owner(readingPath+'/revoke',{revision:published.revision});
 await f.parent(examPath,undefined,404);
 await f.parent(readingPath,undefined,404);
 const history=createAccessArchive({...options(f,f.dbPath,'verify'),backupKeyring,outPath:join(f.dir,'after-withdrawal.readxaudit'),expiresAt:f.now()+86400000});
 await f.close();

 const target=join(f.dir,'report-restore.sqlite');
 const restore=await restoreEncryptedBackup({...options(f,target,'replay'),archivePath,targetDbPath:target,
  expectedSha256:backupFile.sha256,backupKeyring,accessArchivePath:history.path,accessArchiveSha256:history.sha256,auditAnchor:history.checkpoint});
 assert.ok(restore.recovery.accessArchive.imported>0);
 assert.deepEqual(restore.recovery.replay.withheldReportPublications,{examAssignments:1,guardianExamReports:1,readingReports:1,readingRuns:1});
 const restoredDb=new DatabaseSync(target,{readOnly:true});
 try{
  const stored=restoredDb.prepare('SELECT body FROM learning_releases WHERE id=?').get(f.roster.student.tenantId+':'+run.id);
  const readingSnapshot=JSON.parse(stored.body);
  assert.equal(readingSnapshot.processingWithheld,true);
  assert.equal(readingSnapshot.snapshot.note,readingNote);
 }finally{restoredDb.close();}
 const replay=maintainDatabase({...options(f,target,'replay'),auditAnchor:history.checkpoint}).replay;
 assert.deepEqual(replay.withheldReportPublications,{examAssignments:0,guardianExamReports:0,readingReports:0,readingRuns:0});

 const recovery=spawnSync(process.execPath,[fileURLToPath(new URL('./recover-owner.mjs',import.meta.url)),'--db',target,
  '--username','owner','--restore-identity-and-role-verified','--restore-reference','FIXTURE-OWNER-RESTORE'],
  {env:{...process.env,READX_AUDIT_KEYS:JSON.stringify(f.auditKeyring)},encoding:'utf8'});
 assert.equal(recovery.status,0,recovery.stderr);
 const api=await restoredApi(f,target);
 const call=async(path,body,status=200)=>{
  const result=await api(path,body);
  assert.equal(result.status,status,path+': '+JSON.stringify(result.data));
  return result.data;
 };
 const ownerPassword='Fixture-New-Owner-2026!',studentPassword='Fixture-New-Student-2026!',parentPassword='Fixture-New-Parent-2026!';
 const signIn=(username,password)=>call('/login',{username,password});
 await call('/recover',{username:'owner',code:recovery.stdout.match(/\b[a-f0-9]{64}\b/)[0],newPassword:ownerPassword});
 await signIn('owner',ownerPassword);
 for(const [id,username,newPassword] of [[studentId,'student',studentPassword],[parentId,'parent',parentPassword]]){
  const {code}=await call('/org/accounts/'+id+'/reset',{reason:'가상 복원 계정 확인',restoreReviewed:true,restoreReference:'FIXTURE-ACCOUNT-RESTORE'});
  await call('/recover',{username,code,newPassword});
  await signIn('owner',ownerPassword);
 }
 const roster=await call('/org/dashboard'),parent=roster.users.find(user=>user.id===parentId);
 assert.deepEqual(parent.childIds,[]);
 await call('/org/guardian-links',{parentId,studentIds:[studentId],revision:parent.revision,reason:'가상 보호자 관계 복원 확인'});
 assert.deepEqual((await signIn('parent',parentPassword)).user.childIds,[studentId]);
 await call(examPath,undefined,404);
 await call(readingPath,undefined,404);
 assert.deepEqual((await call('/notifications')).items,[]);
 await signIn('student',studentPassword);
 const waiting=await call(examPath);
 assert.equal(waiting.report,null);
 assert.equal(waiting.attempt.status,'submitted');
 assert.equal(waiting.attempt.answers['g5-01-q1'],2);

 await signIn('owner',ownerPassword);
 const heldExam=await call(examPath),heldReading=await call(readingPath);
 assert.equal(heldExam.attempt.note,examNote);
 assert.equal(heldExam.assignment.closedAt,released.closedAt);
 assert.equal(heldReading.publishedAt,undefined);
 assert.equal(heldReading.revision,published.revision+1);
 assert.equal(heldReading.note,readingNote);
 assert.equal(heldReading.report.writing,'복원할 가상 학생 글');
 await call(assignmentPath+'/release',{publicationVersion:released.publicationVersion},409);
 await call(assignmentPath+'/release',{publicationVersion:heldExam.assignment.publicationVersion});
 const freshExam=await call(examPath);
 await call(examPath+'/review',{reviewState:freshExam.attempt.reviewState,note:examNote,publish:true});
 await call(readingPath+'/review',{revision:heldReading.revision,reviews:{},note:readingNote,publish:true});
 await signIn('parent',parentPassword);
 assert.equal((await call(examPath)).attempt.note,examNote);
 assert.equal((await call(readingPath)).note,readingNote);
});

test('modified ciphertext, wrong keys, truncated envelopes and mismatched file hashes cannot produce a usable restored database',async t=>{
 const f=await fixture(t),backupKeyring=ring(),archive=join(f.dir,'protected.readxbackup'),made=await createEncryptedBackup({...options(f,f.dbPath,'verify'),outPath:archive,backupKeyring,expiresAt:f.now()+86400000}),original=await readFile(archive);let number=0;
 const attempt=async(bytes,key=backupKeyring,sha)=>{const input=join(f.dir,'bad-'+(++number)+'.readxbackup'),target=join(f.dir,'bad-target-'+number+'.sqlite');await writeFile(input,bytes);const expected=sha||createHash('sha256').update(bytes).digest('hex');await assert.rejects(restoreEncryptedBackup({...options(f,target,'replay'),archivePath:input,targetDbPath:target,expectedSha256:expected,backupKeyring:key}));await assert.rejects(readFile(target));assert.equal((await readdir(f.dir)).some(name=>name.startsWith('.readx-backup-stage-')),false);};
 const changed=Buffer.from(original);changed[changed.length-20]^=1;await attempt(changed);await attempt(original,ring());await attempt(original.subarray(0,original.length-12));await attempt(original,backupKeyring,'0'.repeat(64));assert.ok(made.sha256);
});

test('student submissions continue after the snapshot and later erasures still apply when that backup is restored',async t=>{
 const f=await fixture(t),{attempt}=await populate(f),backupKeyring=ring(),archive=join(f.dir,'concurrent.readxbackup');
 const made=await createEncryptedBackup({...options(f,f.dbPath,'verify'),outPath:archive,backupKeyring,expiresAt:f.now()+60000,
  onSnapshotReady:async()=>{
   assert.equal(f.health(),'OK');
   const answer=await f.student(`/attempts/${attempt.id}/answers`,{changes:[{id:'g5-01-q1',choice:2,seq:1}]});
   assert.equal(answer.answers['g5-01-q1'],2);
   await f.student(`/attempts/${attempt.id}/submit`,{});
   assert.equal((await f.student(`/attempts/${attempt.id}`)).attempt.status,'submitted');
   await removeSubject(f);
  }
 });
 assert.equal(made.journalHead.seq,0);
 assert.equal((await frames(f)).length,2);
 assert.equal(f.health(),'OK');
 const target=join(f.dir,'after-concurrent.sqlite');
 const restored=await restoreEncryptedBackup({...options(f,target,'replay'),targetDbPath:target,archivePath:archive,expectedSha256:made.sha256,backupKeyring});
 assert.equal(restored.recovery.replay.eraseEvents,1);
 const copy=new DatabaseSync(target,{readOnly:true});
 try{
  const state=JSON.parse(copy.prepare('SELECT body FROM exam_state').get().body);
  assert.ok(state.users.find(user=>user.id===f.roster.student.id).deletedAt);
  assert.ok(!state.attempts.some(item=>item.studentId===f.roster.student.id));
 }finally{copy.close();}
});

test('backup publication rechecks source history and preserves a file created at the destination during encryption',async t=>{
 const f=await fixture(t),backupKeyring=ring(),archive=join(f.dir,'protected-output.readxbackup');
 const now=f.now();
 const start={...options(f,f.dbPath,'verify'),outPath:archive,backupKeyring,now,expiresAt:now+60000};
 const original=await readFile(journalPath(f));
 try{
  await assert.rejects(createEncryptedBackup({...start,onSnapshotReady:()=>writeFile(journalPath(f),original.subarray(0,-1))}));
  await assert.rejects(readFile(archive),{code:'ENOENT'});
 }finally{await writeFile(journalPath(f),original);}
 await assert.rejects(createEncryptedBackup({...start,onSnapshotReady:()=>writeFile(archive,'다른 작업의 검사용 파일',{flag:'wx'})}),{code:'EEXIST'});
 assert.equal(await readFile(archive,'utf8'),'다른 작업의 검사용 파일');
 assert.equal((await readdir(f.dir)).some(name=>name.startsWith('.readx-backup-stage-')||name.includes('.readxbackup.partial-')),false);
 const originalDb=new DatabaseSync(f.dbPath,{readOnly:true});
 try{
  assert.equal(originalDb.prepare("SELECT COUNT(*) AS n FROM access_log WHERE json_extract(body,'$.route')='local/backup.created'").get().n,0);
 }finally{originalDb.close();}
});

test('expired encrypted backups are blocked from restore, verified unlink has durable receipts and removed backup IDs cannot be reused',async t=>{
 const f=await fixture(t),backupKeyring=ring(),archive=join(f.dir,'expired.readxbackup'),copy=join(f.dir,'reappeared.readxbackup'),made=await createEncryptedBackup({...options(f,f.dbPath,'verify'),outPath:archive,backupKeyring,expiresAt:f.now()+60000});await copyFile(archive,copy);await assert.rejects(purgeEncryptedBackup({...options(f,f.dbPath,'verify'),archivePath:archive,expectedSha256:made.sha256,backupKeyring,now:f.now()}),/보존기간/);await assert.rejects(restoreEncryptedBackup({...options(f,join(f.dir,'expired-restore.sqlite'),'replay'),archivePath:archive,targetDbPath:join(f.dir,'expired-restore.sqlite'),expectedSha256:made.sha256,backupKeyring,now:f.now()+120000}),/보존기간/);const purged=await purgeEncryptedBackup({...options(f,f.dbPath,'verify'),archivePath:archive,expectedSha256:made.sha256,backupKeyring,now:f.now()+120000});assert.equal(purged.fileAbsent,true);assert.equal(purged.mediaSanitizationCertified,false);const again=await purgeEncryptedBackup({...options(f,f.dbPath,'verify'),archivePath:archive,expectedSha256:made.sha256,backupKeyring,now:f.now()+120000});assert.equal(again.alreadyPurged,true);assert.ok((await frames(f)).some(f=>f.event.type==='backup_purge_prepared'));assert.ok((await frames(f)).some(f=>f.event.type==='backup_purged'));await assert.rejects(restoreEncryptedBackup({...options(f,join(f.dir,'reused.sqlite'),'replay'),archivePath:copy,targetDbPath:join(f.dir,'reused.sqlite'),expectedSha256:made.sha256,backupKeyring,now:f.now()}),/다시 복원/);
});

test('existing deletion data needs explicit adoption; verified adoption preserves real evidence without inventing historical journal entries',async t=>{
 const f=await fixture(t);await removeSubject(f,['profile']);await f.close();const legacy=join(f.dir,'legacy.sqlite');await copyFile(f.dbPath,legacy);const db=new DatabaseSync(legacy);db.exec('DROP TABLE recovery_events; DROP TABLE recovery_state');db.close();const separateJournal=legacy+'.recovery.ndjson';assert.throws(()=>createExamService({...keys(f),dbPath:legacy,recoveryJournalPath:separateJournal,timer:false,privacyMode:'synthetic'}),/이관 검토/);const adopted=maintainDatabase({...options(f,legacy,'adopt'),journalPath:separateJournal});assert.equal(adopted.adopted,1);const entries=(await readFile(separateJournal,'utf8')).trimEnd().split('\n').map(JSON.parse);assert.equal(entries[1].event.origin,'adopted_existing');assert.ok(entries[1].event.adoptedAt>=entries[1].event.at);const service=createExamService({...keys(f),dbPath:legacy,recoveryJournalPath:separateJournal,timer:false,privacyMode:'synthetic'});service.close();
});

test('latest hold extensions and recovery key rotation survive verified restore while outdated hold snapshots remain quarantined',async t=>{
 const f=await fixture(t);await removeSubject(f,['profile']);const old=await takeBackup(f,'before-extension.sqlite'),record=(await query(f)).records[0];await f.close();f.recoveryKeyring.activeId='next';f.recoveryKeyring.keys.next=randomBytes(32).toString('base64');await f.restart();await retained(f,record.id,'extend',{revision:0,until:f.now()+3*86400000,reason:'확인한 새로운 가상 보존 근거'});const fresh=await takeBackup(f,'after-extension.sqlite');assert.equal((await frames(f)).at(-1).keyId,'next');await f.close();const bad=join(f.dir,'old-hold.sqlite');await copyFile(old,bad);assert.throws(()=>maintainDatabase(options(f,bad,'replay')),/별도 보존 자료/);const good=join(f.dir,'latest-hold.sqlite');await copyFile(fresh,good);assert.equal(maintainDatabase(options(f,good,'replay')).replay.requiredRetainedRecords,1);const db=new DatabaseSync(good);assert.equal(db.prepare('SELECT revision FROM retained_personal_records').get().revision,1);db.close();assert.throws(()=>createExamService({...keys(f),recoveryKeyring:{activeId:'next',keys:{next:f.recoveryKeyring.keys.next}},dbPath:good,recoveryJournalPath:journalPath(f),timer:false,privacyMode:'synthetic'}));
});

test('old authenticators and backup codes cannot bypass restore; a verified password reset and new authenticator restore full access',async t=>{
 const f=await fixture(t),enroll=await f.owner('/auth/mfa/enroll',{currentPassword:password}),confirmed=await f.owner('/auth/mfa/confirm',{enrollmentId:enroll.enrollmentId,code:totp(enroll.secret,f.now())}),image=await takeBackup(f,'with-mfa.sqlite');await f.close();const target=join(f.dir,'mfa-restored.sqlite');await copyFile(image,target);maintainDatabase(options(f,target,'replay'));const api=await restoredApi(f,target);await api('/login',{username:'owner',password});assert.equal((await api('/dashboard')).data.code,'RESTORE_CREDENTIALS_REQUIRED');assert.equal((await api('/auth/mfa/challenge',{method:'backup',code:confirmed.recoveryCodes[0]})).status,400);assert.equal((await api('/auth/mfa/challenge',{method:'totp',code:totp(enroll.secret,Date.now()+30000)})).status,400);const env={...process.env,READX_AUDIT_KEYS:JSON.stringify(f.auditKeyring)},reset=spawnSync(process.execPath,[fileURLToPath(new URL('./recover-owner.mjs',import.meta.url)),'--db',target,'--username','owner','--restore-identity-and-role-verified','--restore-reference','RESTORE-MFA-OWNER-001'],{env,encoding:'utf8'});assert.equal(reset.status,0,reset.stderr);const code=reset.stdout.match(/\b[a-f0-9]{64}\b/)[0];assert.equal((await api('/recover',{username:'owner',code,newPassword:'Restored-Mfa-2026!'})).status,200);const login=await api('/login',{username:'owner',password:'Restored-Mfa-2026!'});assert.equal(login.data.user.mustChangePassword,false);assert.equal((await api('/dashboard')).status,403);const factor=spawnSync(process.execPath,[fileURLToPath(new URL('./recover-mfa.mjs',import.meta.url)),'--db',target,'--username','owner','--verified-identity','--reference','RESTORE-MFA-001','--reason','복원 후 실제 운영자 본인·현재 권한 확인'],{env,encoding:'utf8'});assert.equal(factor.status,0,factor.stderr);const factorCode=factor.stdout.match(/\b[a-f0-9]{64}\b/)[0];await api('/login',{username:'owner',password:'Restored-Mfa-2026!'});assert.equal((await api('/auth/mfa/challenge',{method:'server-recovery',code:factorCode})).status,200);const next=(await api('/auth/mfa/enroll',{currentPassword:'Restored-Mfa-2026!'})).data;assert.ok(next.secret);assert.equal((await api('/auth/mfa/confirm',{enrollmentId:next.enrollmentId,code:totp(next.secret,Date.now())})).status,200);assert.equal((await api('/dashboard')).status,200);
});

test('production accounts require separately verified recovery and audit anchors before startup',async t=>{
 const f=await fixture(t);await f.close();f.state(s=>s.organizations.forEach(o=>o.privacyMode='enforced'));const external=join(f.dir,'independent');await mkdir(external);const journal=join(external,'erasure.ndjson');await copyFile(journalPath(f),journal);const db=new DatabaseSync(f.dbPath),recoveryAnchor=createRecoveryJournal({db,dbPath:f.dbPath,journalPath:journal,keyring:f.recoveryKeyring}).checkpoint(),auditAnchor=createAccessLog({db,dbPath:f.dbPath,keyring:f.auditKeyring,readOnly:true}).checkpoint();db.close();const runtime=process.env.READX_RUNTIME;try{process.env.READX_RUNTIME='production';const base={...keys(f),dbPath:f.dbPath,recoveryJournalPath:journal,timer:false};assert.throws(()=>createExamService(base),/기준점 구성/);const service=createExamService({...base,recoveryAnchor,auditAnchor});service.close();assert.throws(()=>createExamService({...base,recoveryAnchor:{...recoveryAnchor,signature:'0'.repeat(64)},auditAnchor}));assert.throws(()=>createExamService({...base,recoveryAnchor,auditAnchor:{...auditAnchor,signature:'0'.repeat(64)}}));}finally{if(runtime===undefined)delete process.env.READX_RUNTIME;else process.env.READX_RUNTIME=runtime;}
});

test('operator checkpoint command writes new signed custody files and refuses overwriting evidence',async t=>{
 const f=await fixture(t),folder=join(f.dir,'anchors');await mkdir(folder);const env={...process.env,READX_AUDIT_KEYS:JSON.stringify(f.auditKeyring),READX_RECOVERY_KEYS:JSON.stringify(f.recoveryKeyring)},args=[fileURLToPath(new URL('./recovery-maintenance.mjs',import.meta.url)),'--db',f.dbPath,'--action','checkpoint','--review-reference','CUSTODY-001','--confirmed','--checkpoint-dir',folder];const first=spawnSync(process.execPath,args,{env,encoding:'utf8'});assert.equal(first.status,0,first.stderr);const result=JSON.parse(first.stdout);assert.ok(JSON.parse(await readFile(result.checkpointFiles.recovery,'utf8')).signature);assert.ok(JSON.parse(await readFile(result.checkpointFiles.audit,'utf8')).signature);const original=await readFile(result.checkpointFiles.recovery);const repeated=spawnSync(process.execPath,args,{env,encoding:'utf8'});assert.equal(repeated.status,1);assert.deepEqual(await readFile(result.checkpointFiles.recovery),original);
});

