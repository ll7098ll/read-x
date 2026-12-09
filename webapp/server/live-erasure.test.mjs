import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {DatabaseSync} from 'node:sqlite';
import {randomBytes,randomUUID} from 'node:crypto';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createExamService} from './exam-service.mjs';
import {createPrivacyVault} from './privacy-vault.mjs';
import {buildRightsBundle,bundleHash,redactBundle} from './rights-bundle.mjs';
import {erasureGroups,residualGroups} from './live-erasure.mjs';
import {totp} from './totp.mjs';
const password='Rights-synthetic-2026!',ring=()=>({activeId:'test',keys:{test:randomBytes(32).toString('base64')}});
async function fixture(t){
 const dir=await mkdtemp(join(tmpdir(),'readx-erasure-')),dbPath=join(dir,'test.sqlite'),dataKeyring=ring(),mfaKeyring=ring();let at=Date.now(),service,server,origin,closed=true;
 const open=async()=>{service=createExamService({dbPath,dataKeyring,mfaKeyring,privacyMode:'synthetic',timer:false,now:()=>at});server=createServer(service.handler);await new Promise(r=>server.listen(0,'127.0.0.1',r));origin=`http://127.0.0.1:${server.address().port}`;closed=false;};
 const close=async()=>{if(closed)return;closed=true;server.closeAllConnections();await new Promise(r=>server.close(r));service.close();};t.after(async()=>{await close();await rm(dir,{recursive:true,force:true});});await open();
 const client=()=>{let cookie='';return async(path,body,expected=200)=>{const res=await fetch(origin+'/api/exam'+path,{method:body===undefined?'GET':'POST',headers:{Cookie:cookie,Origin:origin,'Content-Type':'application/json'},...(body===undefined?{}:{body:JSON.stringify(body)})});if(res.headers.get('set-cookie'))cookie=res.headers.get('set-cookie').split(';')[0];const d=await res.json();assert.equal(res.status,expected,path+': '+JSON.stringify(d));return d;};};
 const owner=client(),setup=await owner('/setup',{name:'가상 원장',username:'owner',password}),roster=await owner('/roster',{student:{name:'요청 대상 가상 학생',username:'student',password},parent:{name:'요청 가상 보호자',username:'parent',password}}),other=await owner('/roster',{student:{name:'다른 학생 비공개',username:'other',password}});
 const parent=client(),student=client();await parent('/login',{username:'parent',password});await student('/login',{username:'student',password});
 const state=fn=>{const db=new DatabaseSync(dbPath),s=JSON.parse(db.prepare('SELECT body FROM exam_state WHERE id=1').get().body);if(fn){fn(s,db);db.prepare('UPDATE exam_state SET body=? WHERE id=1').run(JSON.stringify(s));}db.close();return s;};
 const create=async(type='access',extra={})=>(await parent('/rights/requests',{requestId:randomUUID(),subjectId:roster.student.id,type,details:'PRIVATE-RIGHTS-DETAIL: 본인 기록 확인 요청',scopes:['profile','consultations'],currentPassword:password,...extra})).request;
 const action=async(r,path,body={},expected=200)=>(await owner(`/rights/requests/${r.id}/${path}`,{revision:r.revision,mutationId:randomUUID(),currentPassword:password,...body},expected)).request;
 const verify=r=>action(r,'verify',{method:'in_person',reference:'IDENTITY-001',confirmed:true});
 const preview=(r,scopes=r.scopes)=>owner(`/rights/requests/${r.id}/preview`,{scopes,currentPassword:password});
 const provide=async(r,extra={})=>{const p=await preview(r);return action(r,'resolve',{outcome:'provide',scopes:r.scopes,sourceHash:p.sourceHash,redactions:[],response:'검토한 본인 기록을 제공합니다.',reviewReference:'REVIEW-001',reviewed:true,...extra});};
 return {owner,parent,student,client,create,action,verify,preview,provide,roster,other,setup,state,dbPath,dir,dataKeyring,close,restart:async()=>{await close();await open();},now:()=>at,advance:ms=>{at+=ms;}};
}
const decisions=(f,retain=[])=>({policy:Object.fromEntries(erasureGroups.map(g=>[g,{action:retain.includes(g)?'retain':'delete',reference:'REVIEW-'+g,reason:'가상 자료의 목적 종료 및 별도 보존 필요성 검토',...(retain.includes(g)?{until:f.now()+86400000}:{})}])),residuals:Object.fromEntries(residualGroups.map(g=>[g,{reference:'LEGAL-'+g,reason:'가상 권리·보안·공동 기록 검토, 별도 만료 집행 대기',until:f.now()+30*86400000}]))});
const preview=(f,r,d)=>f.owner(`/rights/requests/${r.id}/erasure-preview`,{...d,currentPassword:password});
const execute=(f,r,d,p,extra={},expected=200)=>f.owner(`/rights/requests/${r.id}/resolve`,{revision:r.revision,mutationId:randomUUID(),outcome:'erase_live',response:'본인 운영 자료 제거, 별도 보존 및 매체·백업 파기 검증은 별도',reviewReference:'ERASURE-REVIEW-001',reviewed:true,...d,planHash:p.plan.planHash,confirmed:true,freeTextReviewed:true,freeTextReviewReference:'MANUAL-001',backupReviewed:true,backupReviewReference:'BACKUP-REVIEW-001',currentPassword:password,...extra},expected);
const query=f=>f.owner('/rights/retention/query',{currentPassword:password});
const retained=(f,id,action,body={},expected=200)=>f.owner(`/rights/retention/${id}/${action}`,{currentPassword:password,reviewed:true,reviewReference:'RETAIN-REVIEW-001',purpose:'data_subject_request',reference:'ERASURE-REVIEW-001',...body},expected);
async function populate(f,withSupport=false){
 const assignment=(await f.owner('/assignments',{studentIds:[f.roster.student.id,f.other.student.id],opensAt:f.now()-1000,closesAt:f.now()+3600000})).assignment;
 if(withSupport){
  const support={extraMinutes:5,readAloud:true,revision:0,reference:'SYNTHETIC-SUPPORT-001',confirmed:true,currentPassword:password};
  for(const studentId of assignment.studentIds)await f.owner(`/assignments/${assignment.id}/exam-support`,{...support,studentId});
 }
 const attempt=(await f.student(`/assignments/${assignment.id}/start`,{})).attempt;
 const lesson=(await f.owner('/learning/catalog')).lessons[0],draft=await f.owner('/learning/catalog/'+lesson.id);await f.owner('/learning/approvals',{lessonId:lesson.id,contentHash:draft.contentHash,note:'가상 수업 검토',pilot:true});const reading=(await f.owner('/learning/assignments',{lessonId:lesson.id,level:'standard',studentIds:[f.roster.student.id,f.other.student.id],dueAt:f.now()+3600000})).assignment;const run=await f.student(`/learning/assignments/${reading.id}/start`,{});await f.student('/account/device-key',{});
 f.state((s,db)=>{s.attendance.push({id:randomUUID(),tenantId:f.roster.student.tenantId,studentId:f.roster.student.id,date:'2026-11-17',status:'present',note:'SENSITIVE-ATTENDANCE'});s.consultations.push({id:randomUUID(),tenantId:f.roster.student.tenantId,studentId:f.roster.student.id,note:'SENSITIVE-CONSULTATION'});s.recoveryCodes.push({userId:f.roster.student.id,hash:'SENSITIVE-RECOVERY'});s.mfaRecoveries=[{userId:f.roster.student.id,hash:'SENSITIVE-MFA-RECOVERY',expiresAt:f.now()+600000}];for(const table of ['learning_placements','learning_courses','pilot_runs'])db.prepare(`INSERT INTO ${table} VALUES(?,?,?)`).run(f.roster.student.tenantId+':'+f.roster.student.id,f.roster.student.tenantId,JSON.stringify({id:f.roster.student.id,studentId:f.roster.student.id,private:'SENSITIVE-'+table,answers:{personal:'SENSITIVE-RESPONSE'},items:[{answer:'PRIVATE-PILOT-KEY'}]}));db.prepare('INSERT INTO pilot_sessions VALUES(?,?,?)').run(f.roster.student.tenantId+':test-pilot',f.roster.student.tenantId,JSON.stringify({id:'test-pilot',teacherId:f.setup.user.id,studentIds:[f.roster.student.id,f.other.student.id]}));});
 return {assignment,attempt,reading,run};
}

test('verified deletion removes owned operational records, credentials and memberships, preserves other students and encrypted reviewed holds',async t=>{
 const f=await fixture(t),records=await populate(f,true),old=await f.verify(await f.create('access',{scopes:['profile','consultations','exams','tuition']}));
 f.state(s=>delete s.assignments.find(a=>a.id===records.assignment.id).hasStarted);
 const makeInvoice=studentId=>f.owner('/tuition',{studentId,period:'2026-11',amount:123000,requestId:randomUUID(),reference:'TUITION-SYNTHETIC-001',
  retentionReference:'SYNTHETIC-HOLD-001',retentionUntil:f.now()+86400000,confirmed:true,currentPassword:password});
 const invoice=(await makeInvoice(f.roster.student.id)).invoice;
 const otherInvoice=(await makeInvoice(f.other.student.id)).invoice;
 const [studentNotice]=(await f.student('/notifications')).items;
 await f.student('/notifications/read',{ids:[studentNotice.id]});
 const {request:help}=await f.student('/assistance/request',{kind:'exam',recordId:records.attempt.id,topic:'screen',requestId:randomUUID()});
 await f.owner('/assistance/reply',{id:help.id,revision:0,reply:'continue'});
 assert.equal(f.state().noticeReads[0].recipientId,f.roster.student.id);
 const guest=f.client();
 await guest('/login',{username:'student',password:'synthetic wrong password'},401);
 await guest('/login',{username:'other',password:'synthetic wrong password'},401);
 const failures=()=>{
  const db=new DatabaseSync(f.dbPath);
  try{return db.prepare('SELECT subject_bucket FROM credential_failures ORDER BY id').all().map(v=>v.subject_bucket);}
  finally{db.close();}
 };
 const [targetBucket,otherBucket]=failures();
 assert.ok(targetBucket&&otherBucket&&targetBucket!==otherBucket);
 const {bundle}=await f.preview(old);assert.equal(bundle.exams[0].examSupport.extraMinutes,5);assert.equal(bundle.exams[0].helpRequests[0].reply,'continue');assert.equal(bundle.exams[0].helpRequests[0].nonce,undefined);assert.equal(bundle.examSupportApprovals.length,1);assert.equal(bundle.examSupportApprovals[0].reference,undefined);
 assert.deepEqual(bundle.tuition.map(row=>row.id),[invoice.id]);assert.equal(bundle.tuition[0].fingerprint,undefined);
 await f.provide(old);const r=await f.verify(await f.create('deletion')),d=decisions(f,['profile','consultations','rights','pilot','tuition']),p=await preview(f,r,d);assert.ok(p.plan.groups.find(g=>g.group==='learning').count>=3);assert.equal(p.plan.groups.find(g=>g.group==='tuition').count,1);const out=(await execute(f,r,d,p)).request;assert.equal(out.status,'live_data_removed');assert.equal(out.execution.liveVerification,true);assert.equal(out.execution.mediaAndBackupsVerified,false);assert.deepEqual(failures(),[otherBucket]);await f.student('/dashboard',undefined,401);await f.student('/login',{username:'student',password},401);
 const s=f.state(),stub=s.users.find(u=>u.id===f.roster.student.id);assert.equal(stub.name,'삭제된 계정');assert.equal(stub.password,undefined);assert.equal(stub.deviceDraftKey,undefined);assert.equal(stub.mfa,undefined);assert.equal(stub.active,false);assert.equal(s.attempts.some(a=>a.id===records.attempt.id),false);assert.equal(s.recoveryCodes.some(a=>a.userId===stub.id),false);assert.equal(s.mfaRecoveries.some(a=>a.userId===stub.id),false);assert.deepEqual(s.noticeReads,[]);assert.deepEqual(s.helpRequests,[]);assert.ok(s.users.some(u=>u.id===f.other.student.id&&u.active));assert.ok(s.assignments[0].studentIds.includes(f.other.student.id));assert.equal(s.assignments[0].studentIds.includes(stub.id),false);
 assert.equal(s.assignments[0].examSupports[stub.id],undefined);assert.equal(s.assignments[0].examSupports[f.other.student.id].readAloud,true);
 assert.equal(s.assignments[0].enrollmentIds[stub.id],undefined);
 assert.ok(s.assignments[0].enrollmentIds[f.other.student.id]);
 const readDb=new DatabaseSync(f.dbPath,{readOnly:true});
 try{
  const reading=JSON.parse(readDb.prepare('SELECT body FROM learning_assignments WHERE id=?').get(stub.tenantId+':'+records.reading.id).body);
  assert.equal(reading.enrollmentIds[stub.id],undefined);
  assert.ok(reading.enrollmentIds[f.other.student.id]);
 }finally{readDb.close();}
 assert.equal(s.assignments[0].hasStarted,true,'legacy attempts prevent rescheduling after the attempt is erased');
 assert.deepEqual(s.tuitionInvoices.map(row=>row.id),[otherInvoice.id]);
 await f.parent('/login',{username:'parent',password});assert.equal((await f.parent(`/rights/requests/${r.id}`)).request.status,'live_data_removed');await f.parent(`/rights/requests/${old.id}`,undefined,404);await f.owner(`/org/accounts/${stub.id}`,{revision:stub.revision,active:true,name:'복원'},423);await f.restart();const list=await query(f);assert.equal(list.records.length,5);const profile=list.records.find(r=>r.group==='profile'),copy=await retained(f,profile.id,'download');assert.ok(copy.json.includes(f.roster.student.name));assert.equal(copy.json.includes('password'),false);assert.equal(copy.json.includes('deviceDraftKey'),false);await f.parent(`/rights/retention/${profile.id}/download`,{currentPassword:password},403);
 const tuition=list.records.find(r=>r.group==='tuition');
 const held=JSON.parse((await retained(f,tuition.id,'download')).json).data[0].value;
 assert.equal(held.id,invoice.id);assert.equal(held.amount,123000);assert.equal(held.requestId,undefined);
 await f.owner('/privacy/verifications',{studentId:stub.id,parentId:f.roster.parent.id,method:'in_person',reference:'CANNOT-RESTORE-001',reason:'삭제 계정 연결 복원 시도',confirmed:true},423);
 const db=new DatabaseSync(f.dbPath);for(const table of ['learning_runs','learning_placements','learning_courses','pilot_runs'])assert.equal(db.prepare(`SELECT COUNT(*) n FROM ${table} WHERE json_extract(body,'$.studentId')=?`).get(stub.id).n,0);const raw=JSON.stringify([db.prepare('SELECT * FROM retained_personal_records').all(),db.prepare('SELECT * FROM retained_personal_bodies').all()]);assert.equal(raw.includes('SENSITIVE-'),false);assert.equal(raw.includes(f.roster.student.name),false);assert.equal(db.prepare('SELECT body FROM pilot_sessions').get().body.includes(stub.id),false);assert.ok(db.prepare('SELECT COUNT(*) n FROM access_log').get().n>0);db.close();
});

test('live removal is stale-safe, decisions are bound to preview and a repeated mutation cannot delete twice',async t=>{
 const f=await fixture(t),r=await f.verify(await f.create('deletion')),d=decisions(f),p=await preview(f,r,d);f.state(s=>s.consultations.push({id:randomUUID(),studentId:f.roster.student.id,tenantId:f.roster.student.tenantId,note:'동시 변경'}));await execute(f,r,d,p,{},409);assert.ok(f.state().users.find(u=>u.id===f.roster.student.id).password);const fresh=await preview(f,r,d),modified=structuredClone(d);modified.policy.profile.action='retain';modified.policy.profile.until=f.now()+100000;await execute(f,r,modified,fresh,{},409);const mutationId=randomUUID(),a=(await execute(f,r,d,fresh,{mutationId})).request,b=(await execute(f,r,d,fresh,{mutationId})).request;assert.equal(a.execution.jobId,b.execution.jobId);assert.equal(a.revision,b.revision);await f.parent('/login',{username:'parent',password});await f.parent(`/rights/requests/${r.id}/cancel`,{revision:a.revision,mutationId:randomUUID(),currentPassword:password},409);
});

test('missing per-group, residual, free-text or backup review cannot claim actual removal',async t=>{
 const f=await fixture(t),r=await f.verify(await f.create('deletion')),d=decisions(f),missing=structuredClone(d);delete missing.policy.pilot;await f.owner(`/rights/requests/${r.id}/erasure-preview`,{...missing,currentPassword:password},400);const p=await preview(f,r,d);for(const extra of [{confirmed:false},{freeTextReviewed:false},{backupReviewed:false},{freeTextReviewReference:''},{backupReviewReference:''}])await execute(f,r,d,p,extra,400);await f.owner(`/rights/requests/${r.id}/erasure-preview`,{...d,currentPassword:'wrong'},400);assert.equal((await f.owner(`/rights/requests/${r.id}`)).request.status,'verified');assert.ok(f.state().users.find(u=>u.id===f.roster.student.id).active);
});

test('new storage areas require explicit deletion coverage instead of silently skipping data',async t=>{
 const f=await fixture(t),r=await f.verify(await f.create('deletion')),d=decisions(f);f.state((s,db)=>db.exec('CREATE TABLE new_private_uploads (id TEXT)'));await f.owner(`/rights/requests/${r.id}/erasure-preview`,{...d,currentPassword:password},409);assert.ok(f.state().users.find(u=>u.id===f.roster.student.id).password);
});

test('retained metadata stays separate, expired bodies stop downloads and reviewed purge removes both active rows',async t=>{
 const f=await fixture(t);await populate(f);const r=await f.verify(await f.create('deletion')),d=decisions(f,['consultations']),p=await preview(f,r,d);await execute(f,r,d,p);let list=await query(f),record=list.records[0];await retained(f,record.id,'purge',{revision:record.revision},409);
 const db=new DatabaseSync(f.dbPath),original=db.prepare('SELECT payload FROM retained_personal_bodies WHERE id=?').get(record.id).payload;db.prepare('UPDATE retained_personal_bodies SET payload=? WHERE id=?').run('invalid-body',record.id);assert.equal((await query(f)).records.length,1);await retained(f,record.id,'download',{},500);db.prepare('UPDATE retained_personal_bodies SET payload=? WHERE id=?').run(original,record.id);db.close();
 f.advance(2*86400000);await f.owner('/login',{username:'owner',password});await retained(f,record.id,'download',{},410);const extended=await retained(f,record.id,'extend',{revision:0,until:f.now()+86400000,reason:'새로 확인한 가상 보존 의무 근거'});assert.ok(extended.extended);await retained(f,record.id,'purge',{revision:0},409);assert.ok((await retained(f,record.id,'download')).json.includes('SENSITIVE-CONSULTATION'));f.advance(2*86400000);await f.owner('/login',{username:'owner',password});assert.equal((await retained(f,record.id,'purge',{revision:1})).mediaAndBackupsVerified,false);assert.equal((await query(f)).records.length,0);const check=new DatabaseSync(f.dbPath);assert.equal(check.prepare('SELECT COUNT(*) n FROM retained_personal_bodies').get().n,0);check.close();
});

test('retained indexes and encrypted row context cannot be swapped to extend access',async t=>{
 const f=await fixture(t),r=await f.verify(await f.create('deletion')),d=decisions(f,['profile']),p=await preview(f,r,d);await execute(f,r,d,p);const record=(await query(f)).records[0],db=new DatabaseSync(f.dbPath);db.prepare('UPDATE retained_personal_records SET expires_at=expires_at+1000 WHERE id=?').run(record.id);await query({...f,owner:(path,body)=>f.owner(path,body,500)});await retained(f,record.id,'download',{},500);db.close();
});

test('audit outage rolls back active removal, separately retained copies, session revocation and request status',async t=>{
 const f=await fixture(t),live=await populate(f),r=await f.verify(await f.create('deletion')),d=decisions(f,['profile','learning']),p=await preview(f,r,d),db=new DatabaseSync(f.dbPath);db.exec("CREATE TRIGGER fail_erasure BEFORE INSERT ON access_log BEGIN SELECT RAISE(ABORT,'synthetic erasure audit outage'); END;");await execute(f,r,d,p,{},500);db.exec('DROP TRIGGER fail_erasure');assert.equal(db.prepare('SELECT COUNT(*) n FROM retained_personal_records').get().n,0);db.close();assert.equal(f.state().attempts.find(a=>a.id===live.attempt.id).status,'in_progress');assert.ok((await f.student('/dashboard')).user);assert.equal((await f.owner(`/rights/requests/${r.id}`)).request.status,'verified');
});

test('last owner and a guardian with active child dependencies must complete handoff before erasure',async t=>{
 const f=await fixture(t);const create=async(id,client)=>{let r=(await client('/rights/requests',{requestId:randomUUID(),subjectId:id,type:'deletion',details:'계정 삭제 요청',currentPassword:password})).request;return f.verify(r);};let r=await create(f.setup.user.id,f.owner);await f.owner(`/rights/requests/${r.id}/erasure-preview`,{...decisions(f),currentPassword:password},409);r=await create(f.roster.parent.id,f.parent);await f.owner(`/rights/requests/${r.id}/erasure-preview`,{...decisions(f),currentPassword:password},409);assert.ok(f.state().users.find(u=>u.id===f.roster.parent.id).active);
});

test('registered MFA is required again for deletion preview and execution',async t=>{
 const f=await fixture(t),r=await f.verify(await f.create('deletion')),d=decisions(f),e=await f.owner('/auth/mfa/enroll',{currentPassword:password});await f.owner('/auth/mfa/confirm',{enrollmentId:e.enrollmentId,code:totp(e.secret,f.now())});await f.owner(`/rights/requests/${r.id}/erasure-preview`,{...d,currentPassword:password},400);f.advance(30000);const p=await f.owner(`/rights/requests/${r.id}/erasure-preview`,{...d,currentPassword:password,mfaCode:totp(e.secret,f.now())});await execute(f,r,d,p,{},400);f.advance(30000);assert.equal((await execute(f,r,d,p,{mfaCode:totp(e.secret,f.now())})).request.status,'live_data_removed');
});

test('guardian account removal after handoff preserves the child and teacher removal preserves jointly authored student records',async t=>{
 const f=await fixture(t);const parentUser=f.state().users.find(u=>u.id===f.roster.parent.id);await f.owner('/org/guardian-links',{parentId:parentUser.id,revision:parentUser.revision,studentIds:[],reason:'새 법정대리인 확인과 권한 인계 가상 검토'});await f.parent('/login',{username:'parent',password});let r=(await f.parent('/rights/requests',{requestId:randomUUID(),subjectId:parentUser.id,type:'deletion',details:'인계 후 본인 계정 삭제',currentPassword:password})).request;r=await f.verify(r);let d=decisions(f),p=await preview(f,r,d);await execute(f,r,d,p);await f.parent('/login',{username:'parent',password},401);assert.ok(f.state().users.find(u=>u.id===f.roster.student.id).password);
 const classId=f.state().classes[0].id,teacher=(await f.owner('/org/teachers',{name:'삭제할 교사',username:'retired_teacher',password,classIds:[classId]})).user;f.state((s,db)=>{s.assignments.push({id:'shared-teacher-assignment',tenantId:teacher.tenantId,createdBy:teacher.id,classId,studentIds:[f.roster.student.id],title:'공동 수업'});});r=(await f.owner('/rights/requests',{requestId:randomUUID(),subjectId:teacher.id,type:'deletion',details:'대면 교사 본인 요청',origin:'offline',intakeReference:'PAPER-TEACHER-001',identityChecked:true,currentPassword:password})).request;r=await f.verify(r);d=decisions(f,['profile']);p=await preview(f,r,d);await execute(f,r,d,p);assert.equal(f.state().users.find(u=>u.id===teacher.id).password,undefined);assert.ok(f.state().assignments.find(a=>a.id==='shared-teacher-assignment').studentIds.includes(f.roster.student.id));const archives=await query(f);assert.equal(archives.records.length,1);
});

test('a different academy or a normal teacher cannot view, execute or download an erasure hold',async t=>{
 const f=await fixture(t),r=await f.verify(await f.create('deletion')),d=decisions(f,['profile']),p=await preview(f,r,d);await execute(f,r,d,p);const record=(await query(f)).records[0],teacher=(await f.owner('/org/teachers',{name:'일반 교사',username:'normal',password,classIds:[f.state().classes[0].id]})).user,client=f.client();await client('/login',{username:'normal',password});await client('/account/password',{currentPassword:password,newPassword:password+'Own'});await client('/rights/retention/query',{currentPassword:password+'Own'},403);await client(`/rights/retention/${record.id}/download`,{currentPassword:password+'Own'},403);f.state(s=>{s.users.push({id:'separate-owner',tenantId:'separate',name:'별도 기관 원장',username:'other_academy',password:s.users[0].password,role:'teacher',isOwner:true,active:true,childIds:[],classIds:[],revision:0});s.organizations.push({id:'separate',name:'별도 기관',privacyMode:'synthetic',revision:0});});const separate=f.client();await separate('/login',{username:'other_academy',password});assert.equal((await separate('/rights/retention/query',{currentPassword:password})).records.length,0);await separate(`/rights/retention/${record.id}/download`,{currentPassword:password,reviewed:true,reviewReference:'REVIEW-001'},404);assert.ok(teacher);
});

