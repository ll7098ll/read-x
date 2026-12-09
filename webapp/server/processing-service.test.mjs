import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {DatabaseSync} from 'node:sqlite';
import {randomUUID} from 'node:crypto';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createExamService} from './exam-service.mjs';
import {restrictionIds} from '../shared/processing-restrictions.mjs';
const password='Processing-synthetic-2026!';
async function fixture(t){
 const dir=await mkdtemp(join(tmpdir(),'readx-processing-')),dbPath=join(dir,'test.sqlite');let at=Date.now(),service,server,origin,closed=true;
 const open=async()=>{service=createExamService({dbPath,privacyMode:'synthetic',timer:false,now:()=>at});server=createServer(service.handler);await new Promise(r=>server.listen(0,'127.0.0.1',r));origin=`http://127.0.0.1:${server.address().port}`;closed=false;};
 const close=async()=>{if(closed)return;closed=true;server.closeAllConnections();await new Promise(r=>server.close(r));service.close();};t.after(async()=>{await close();await rm(dir,{recursive:true,force:true});});await open();
 const client=()=>{let cookie='';return async(path,body,expected=200)=>{const res=await fetch(origin+'/api/exam'+path,{method:body===undefined?'GET':'POST',headers:{Cookie:cookie,Origin:origin,'Content-Type':'application/json'},...(body===undefined?{}:{body:JSON.stringify(body)})});if(res.headers.get('set-cookie'))cookie=res.headers.get('set-cookie').split(';')[0];const d=await res.json();assert.equal(res.status,expected,path+': '+JSON.stringify(d));return d;};};
 const owner=client(),setup=await owner('/setup',{name:'가상 운영자',username:'owner',password}),one=await owner('/roster',{student:{name:'정지 대상 학생',username:'student1',password},parent:{name:'대상 보호자',username:'parent',password}}),two=await owner('/roster',{student:{name:'계속 학습할 학생',username:'student2',password}});
 const student=client(),parent=client(),other=client();await student('/login',{username:'student1',password});await parent('/login',{username:'parent',password});await other('/login',{username:'student2',password});
 const state=fn=>{const db=new DatabaseSync(dbPath),s=JSON.parse(db.prepare('SELECT body FROM exam_state WHERE id=1').get().body);if(fn){fn(s,db);db.prepare('UPDATE exam_state SET body=? WHERE id=1').run(JSON.stringify(s));}db.close();return s;};
 const request=async(subjectId=one.student.id,c=parent)=>{let r=(await c('/rights/requests',{requestId:randomUUID(),type:'restriction',subjectId,details:'일반 서비스 처리정지 요청',currentPassword:password})).request;r=(await owner(`/rights/requests/${r.id}/verify`,{revision:r.revision,mutationId:randomUUID(),method:'in_person',reference:'IDENTITY-001',confirmed:true,currentPassword:password})).request;return r;};
 const preview=(r,mode='apply',c=owner)=>c(`/rights/requests/${r.id}/restriction-preview`,{mode,currentPassword:password});
 const apply=async(r,extra={})=>{const p=await preview(r);return (await owner(`/rights/requests/${r.id}/resolve`,{revision:r.revision,mutationId:randomUUID(),outcome:'apply_restriction',reviewed:true,reviewReference:'REVIEW-001',retentionReference:'RETAIN-001',confirmed:true,response:'일반 서비스 정지 적용. 별도 보존·파기 검토 진행.',impactHash:p.impact.impactHash,currentPassword:password,...extra})).request;};
 const lift=async(r,c=owner)=>{const p=await preview(r,'lift',c);return (await c(`/rights/requests/${r.id}/lift`,{revision:r.revision,mutationId:randomUUID(),retentionReference:'RETAIN-002',requesterReference:'REQUESTER-RESTART-001',confirmed:true,response:'확인한 의사와 근거로 서비스 제한 해제',impactHash:p.impact.impactHash,currentPassword:password})).request;};
 const exam=async()=>{const a=(await owner('/assignments',{studentIds:[one.student.id,two.student.id],opensAt:at-1000,closesAt:at+3600000})).assignment;return {a,attempt:(await student(`/assignments/${a.id}/start`,{})).attempt,otherAttempt:(await other(`/assignments/${a.id}/start`,{})).attempt};};
 const reading=async()=>{const l=(await owner('/learning/catalog')).lessons[0],p=await owner('/learning/catalog/'+l.id);await owner('/learning/approvals',{lessonId:l.id,contentHash:p.contentHash,note:'가상 검토',pilot:true});const a=(await owner('/learning/assignments',{lessonId:l.id,level:'standard',studentIds:[one.student.id,two.student.id],dueAt:at+3600000})).assignment;return {a,run:await student(`/learning/assignments/${a.id}/start`,{})};};
 return {owner,setup,one,two,student,parent,other,client,state,request,preview,apply,lift,exam,reading,dbPath,now:()=>at,advance:ms=>{at+=ms;},restart:async()=>{await close();await open();}};
}

test('restriction removes only the target from ordinary records, aggregates, exports and new processing while preserving rights access',async t=>{
 const f=await fixture(t),e=await f.exam(),l=await f.reading(),key=await f.student('/account/device-key',{});
 await f.student(`/attempts/${e.attempt.id}/submit`,{});await f.other(`/attempts/${e.otherAttempt.id}/submit`,{});await f.owner(`/assignments/${e.a.id}/release`,{});
 assert.equal((await f.owner('/review-queue',{})).total,2);
 const r=await f.apply(await f.request());assert.equal(r.status,'restricted');assert.equal(f.state().users.find(u=>u.id===f.one.student.id).deviceDraftKey,undefined);
 assert.deepEqual((await f.owner('/review-queue',{})).items.map(item=>item.studentId),[f.two.student.id]);
 await f.student('/dashboard',undefined,401);await f.student('/login',{username:'student1',password});assert.equal((await f.student('/session')).user.processingRestricted,true);for(const path of ['/dashboard','/learning/dashboard','/learning/catalog','/learning/placement','/learning/course'])assert.equal((await f.student(path,undefined,423)).code,'PROCESSING_RESTRICTED');await f.student('/account/device-key',{},423);await f.student(`/attempts/${e.attempt.id}/answers`,{changes:[]},423);await f.student(`/learning/runs/${l.run.id}/save`,{},423);await f.student('/rights/requests');
 await f.parent('/login',{username:'parent',password});assert.equal((await f.parent('/overview',{})).records.length,0);assert.equal((await f.parent('/learning/dashboard')).runs.length,0);await f.parent(`/rights/requests/${r.id}`);
 const dashboard=await f.owner('/dashboard'),overview=await f.owner('/overview',{});assert.equal(JSON.stringify(dashboard).includes(f.one.student.id),false);assert.ok(dashboard.users.some(u=>u.id===f.two.student.id));assert.ok(overview.records.every(v=>v.studentId===f.two.student.id));const csv=await f.owner('/overview/export',{purpose:'teaching'});assert.equal(csv.csv.includes(f.one.student.name),false);
 const roster=await f.owner('/org/dashboard'),held=roster.users.find(u=>u.id===f.one.student.id);assert.equal(held.processingRestricted,true);assert.equal(held.username,undefined);await f.owner('/org/attendance',{studentId:f.one.student.id,date:'2026-11-17',status:'present',revision:0},423);await f.owner(`/org/accounts/${f.one.student.id}`,{...held,active:true,name:'우회',reason:'우회',processingRestriction:null},423);await f.owner(`/attempts/${e.attempt.id}/review`,{note:'우회'},423);
 assert.ok((await f.other('/dashboard')).user);assert.ok(key.keyId);
});

test('in-progress exam and reading clocks pause across restart and restore only after authorized lift',async t=>{
 const f=await fixture(t),e=await f.exam(),l=await f.reading(),key=await f.student('/account/device-key',{});f.advance(120000);let r=await f.apply(await f.request());const paused=f.state().attempts.find(a=>a.id===e.attempt.id).processingPause.remainingMs;assert.ok(paused>0);f.advance(3*3600000);await f.restart();await f.owner('/form');assert.equal(f.state().attempts.find(a=>a.id===e.attempt.id).status,'in_progress');
 r=await f.lift(r);assert.equal(r.status,'restriction_lifted');await f.student('/login',{username:'student1',password});const detail=await f.student(`/attempts/${e.attempt.id}`);assert.equal(detail.attempt.deadlineAt,f.now()+paused);assert.equal(detail.attempt.status,'in_progress');assert.notEqual((await f.student('/account/device-key',{})).keyId,key.keyId);const reading=await f.student(`/learning/runs/${l.run.id}`);assert.ok(reading.assignment.dueAt>f.now());assert.equal(reading.processingPause,undefined);assert.equal((await f.student('/session')).user.processingRestricted,false);
});

test('an appeal of an applied restriction accepts a fresh result notice without repeating the restriction',async t=>{
 const f=await fixture(t);
 const applied=await f.apply(await f.request()),base='/rights/requests/'+applied.id;
 await f.parent('/login',{username:'parent',password});
 const appeal=(await f.parent(base+'/appeal',{revision:applied.revision,mutationId:randomUUID(),
  message:'가상 정지 범위를 다시 설명해 주세요.',currentPassword:password})).request;
 const reviewed=(await f.owner(base+'/verify',{revision:appeal.revision,mutationId:randomUUID(),
  method:'in_person',reference:'REVIEW-APPEAL-01',confirmed:true,currentPassword:password})).request;
 assert.equal(reviewed.status,'restricted');
 assert.equal(reviewed.resultNoticeRequired,true);
 assert.deepEqual((await f.owner('/rights/query',{queue:'pending'})).requests.map(r=>r.id),[applied.id]);
 const resolution={revision:reviewed.revision,mutationId:randomUUID(),outcome:'record_result',
  response:'기존의 처리정지 범위를 재검토해 안내했습니다.',reviewReference:'RESPONSE-APPEAL-01',reviewed:true,currentPassword:password};
 await f.owner(base+'/resolve',{...resolution,outcome:'apply_restriction'},400);
 const notified=(await f.owner(base+'/resolve',resolution)).request;
 assert.equal(notified.response,resolution.response);
 assert.equal(notified.resultNoticeRequired,false);
 assert.deepEqual(notified.execution,applied.execution);
 assert.deepEqual((await f.owner('/rights/query',{queue:'pending'})).requests,[]);
 assert.equal((await f.parent(base)).request.response,resolution.response);
});

test('guardian restriction affects linked children, cannot be bypassed by unlinking, and overlapping restrictions lift independently',async t=>{
 const f=await fixture(t);await f.exam();const childRequest=await f.request();let parentRequest=await f.apply(await f.request(f.one.parent.id));await f.parent('/login',{username:'parent',password});assert.equal((await f.parent('/session')).user.processingRestricted,true);await f.parent('/overview',{},423);await f.parent('/rights/requests');await f.student('/login',{username:'student1',password});assert.equal((await f.student('/session')).user.processingRestricted,true);
 let child=await f.apply(childRequest);parentRequest=await f.lift(parentRequest);assert.ok(restrictionIds(f.state(),f.now()).has(f.one.student.id));assert.equal(restrictionIds(f.state(),f.now()).has(f.one.parent.id),false);child=await f.lift(child);assert.equal(restrictionIds(f.state(),f.now()).has(f.one.student.id),false);
});

test('removing or expiring guardian links cannot silently clear frozen dependent restrictions',async t=>{
 const f=await fixture(t);await f.apply(await f.request(f.one.parent.id));f.state(s=>{s.users.find(u=>u.id===f.one.parent.id).childIds=[];for(const v of s.privacy.verifications.filter(v=>v.parentId===f.one.parent.id))v.revokedAt=f.now();});await f.restart();assert.ok(restrictionIds(f.state(),f.now()).has(f.one.student.id));await f.student('/login',{username:'student1',password});await f.student('/dashboard',undefined,423);
});

test('restored reading deadlines respect later class extensions and subsequent extensions',async t=>{
 const f=await fixture(t),l=await f.reading();let r=await f.apply(await f.request());f.advance(300000);const extended=f.now()+86400000;await f.owner(`/learning/assignments/${l.a.id}/extend`,{dueAt:extended,reason:'반 전체 추가 읽기 시간'});r=await f.lift(r);await f.student('/login',{username:'student1',password});assert.equal((await f.student(`/learning/runs/${l.run.id}`)).assignment.dueAt,extended);await f.owner(`/learning/assignments/${l.a.id}/extend`,{dueAt:extended+86400000,reason:'추가 일정 조정'});assert.equal((await f.student(`/learning/runs/${l.run.id}`)).assignment.dueAt,extended+86400000);
});

test('reading release snapshots require explicit review and republication after lift',async t=>{
 const f=await fixture(t),l=await f.reading(),run=structuredClone(l.run.run);assert.deepEqual(l.run.assignment.studentIds,[f.one.student.id]);for(const q of l.run.lesson.questions)run.responses[q.id]={choice:q.responseKind==='explanation'?null:q.answer,evidence:q.evidence,reason:'가상 본문의 조건을 연결한 설명입니다.',hintLevel:0,revealed:false,submissions:[{id:randomUUID(),choice:q.responseKind==='explanation'?null:q.answer,evidence:q.evidence,reason:'가상 본문의 조건을 연결한 설명입니다.',hintLevel:0}]};await f.student(`/learning/runs/${l.run.id}/save`,{revision:0,mutationId:randomUUID(),run,writing:'가상 학습 검증용 글입니다.'});await f.student(`/learning/runs/${l.run.id}/submit`,{revision:1});const reviews=Object.fromEntries(l.run.lesson.questions.map(q=>[q.id,{outcome:'success',note:'가상 근거와 설명 검토'}]));const published=await f.owner(`/learning/runs/${l.run.id}/review`,{revision:2,reviews,note:'가상 공개 의견',publish:true});const copy=await f.parent(`/learning/runs/${l.run.id}`);assert.equal(copy.note,'가상 공개 의견');assert.deepEqual(copy.assignment.studentIds,[f.one.student.id]);let r=await f.apply(await f.request());await f.parent('/login',{username:'parent',password});await f.parent(`/learning/runs/${l.run.id}`,undefined,423);r=await f.lift(r);await f.parent('/login',{username:'parent',password});await f.parent(`/learning/runs/${l.run.id}`,undefined,404);assert.equal((await f.parent('/learning/dashboard')).runs.length,0);const current=await f.owner(`/learning/runs/${l.run.id}`);assert.ok(current.revision>published.revision);await f.owner(`/learning/runs/${l.run.id}/review`,{revision:current.revision,reviews,note:'재검토 후 공개',publish:true});assert.equal((await f.parent(`/learning/runs/${l.run.id}`)).note,'재검토 후 공개');
});

test('published guardian snapshots are retained for rights review but do not automatically return after lift',async t=>{
 const f=await fixture(t),e=await f.exam();await f.student(`/attempts/${e.attempt.id}/submit`,{});await f.other(`/attempts/${e.otherAttempt.id}/submit`,{});await f.owner(`/assignments/${e.a.id}/release`,{});await f.owner(`/attempts/${e.attempt.id}/review`,{note:'가상 공개 의견',publish:true});assert.ok((await f.parent(`/attempts/${e.attempt.id}`)).report);let r=await f.apply(await f.request());await f.parent('/login',{username:'parent',password});await f.parent(`/attempts/${e.attempt.id}`,undefined,423);r=await f.lift(r);await f.parent('/login',{username:'parent',password});await f.parent(`/attempts/${e.attempt.id}`,undefined,404);assert.equal(f.state().attempts.find(v=>v.id===e.attempt.id).publishedNote,'가상 공개 의견');await f.owner(`/attempts/${e.attempt.id}/review`,{note:'재검토한 공개 의견',publish:true});assert.ok((await f.parent(`/attempts/${e.attempt.id}`)).report);
});

test('stale impact and mismatched request hashes cannot apply, and idempotent execution never applies twice',async t=>{
 const f=await fixture(t),r=await f.request(),p=await f.preview(r),body={revision:r.revision,mutationId:randomUUID(),outcome:'apply_restriction',reviewed:true,reviewReference:'REVIEW-001',retentionReference:'RETAIN-001',confirmed:true,response:'처리정지 반영',impactHash:p.impact.impactHash,currentPassword:password};f.state(s=>s.users.find(u=>u.id===f.one.student.id).revision++);await f.owner(`/rights/requests/${r.id}/resolve`,body,409);assert.equal(f.state().users.find(u=>u.id===f.one.student.id).processingRestriction,undefined);const fresh=await f.preview(r);body.impactHash=fresh.impact.impactHash;const a=(await f.owner(`/rights/requests/${r.id}/resolve`,body)).request,b=(await f.owner(`/rights/requests/${r.id}/resolve`,body)).request;assert.equal(a.execution.restrictionId,b.execution.restrictionId);assert.equal(a.history.length,b.history.length);await f.parent('/login',{username:'parent',password});await f.parent(`/rights/requests/${r.id}/cancel`,{revision:b.revision,mutationId:randomUUID(),currentPassword:password},409);
});

test('last-owner protection and held staff cannot use owner powers to clear their own restriction',async t=>{
 const f=await fixture(t),r=await f.request(f.setup.user.id,f.owner),p=await f.preview(r),body={revision:r.revision,mutationId:randomUUID(),outcome:'apply_restriction',reviewed:true,reviewReference:'REVIEW-001',retentionReference:'RETAIN-001',confirmed:true,response:'본인 업무 중지',impactHash:p.impact.impactHash,currentPassword:password};await f.owner(`/rights/requests/${r.id}/resolve`,body,409);
 const classId=f.state().classes[0].id;await f.owner('/org/teachers',{name:'다른 운영자',username:'owner2',password,classIds:[classId],isOwner:true});const fresh=await f.preview(r);body.impactHash=fresh.impact.impactHash;const applied=(await f.owner(`/rights/requests/${r.id}/resolve`,body)).request;assert.equal((await f.owner('/session')).user.processingRestricted,true);await f.owner('/org/dashboard',undefined,423);await f.owner(`/rights/requests/${r.id}/restriction-preview`,{mode:'lift',currentPassword:password},403);const otherOwner=f.client();await otherOwner('/login',{username:'owner2',password});await f.lift(applied,otherOwner);assert.equal(restrictionIds(f.state(),f.now()).has(f.setup.user.id),false);
});

test('audit failure rolls back restriction, paused deadlines, sessions and request status together',async t=>{
 const f=await fixture(t),e=await f.exam(),r=await f.request(),p=await f.preview(r),db=new DatabaseSync(f.dbPath);db.exec("CREATE TRIGGER fail_processing BEFORE INSERT ON access_log BEGIN SELECT RAISE(ABORT,'synthetic audit failure'); END;");await f.owner(`/rights/requests/${r.id}/resolve`,{revision:r.revision,mutationId:randomUUID(),outcome:'apply_restriction',reviewed:true,reviewReference:'REVIEW-001',retentionReference:'RETAIN-001',confirmed:true,response:'적용',impactHash:p.impact.impactHash,currentPassword:password},500);db.exec('DROP TRIGGER fail_processing');db.close();assert.equal(f.state().users.find(u=>u.id===f.one.student.id).processingRestriction,undefined);assert.equal(f.state().attempts.find(a=>a.id===e.attempt.id).processingPause,undefined);assert.ok((await f.student('/dashboard')).user);assert.equal((await f.owner(`/rights/requests/${r.id}`)).request.status,'verified');
});

test('historical-class permission cannot mutate a restricted transferred student record',async t=>{
 const f=await fixture(t),e=await f.exam(),a=f.state().classes[0],b=(await f.owner('/org/classes',{name:'다른 반'})).class;
 await f.owner('/org/teachers',{name:'이전 반 교사',username:'old_teacher',password,classIds:[a.id]});
 const teacher=f.client();await teacher('/login',{username:'old_teacher',password});
 const student=f.state().users.find(u=>u.id===f.one.student.id);
 const date=new Date(f.now()+9*3600000).toISOString().slice(0,10);
 const body={studentId:student.id,classId:a.id,date,status:'present',revision:0};
 const {record}=await teacher('/org/attendance',body);
 await f.owner(`/org/accounts/${student.id}`,{revision:student.revision,name:student.name,active:true,classId:b.id,studentStatus:'enrolled',reason:'반 이동'});
 await f.apply(await f.request());
 await teacher('/login',{username:'old_teacher',password});
 await teacher(`/attempts/${e.attempt.id}/review`,{note:'역사 반 권한 우회'},423);
 await teacher('/org/attendance',{...body,recordId:record.id,revision:record.revision,status:'absent'},423);
 assert.deepEqual((await teacher('/org/dashboard')).attendance,[]);
 assert.equal(f.state().attendance.find(r=>r.id===record.id).status,'present');
 assert.equal(f.state().attempts.find(a=>a.id===e.attempt.id).note,undefined);
});
