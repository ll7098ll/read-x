import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {randomUUID} from 'node:crypto';
import {createLearningService} from './learning-service.mjs';
import {courseLessons} from './placement-content.mjs';
import {trainingEvidence,unseenAvailability} from './placement-fit.mjs';
import {buildRightsBundle} from './rights-bundle.mjs';
import {accessOperation} from './access-context.mjs';
function fixture(t,grade=3){
 const db=new DatabaseSync(':memory:'),service=createLearningService({db,randomUUID});t.after(()=>db.close());let at=Date.UTC(2026,10,19);
 const teacher={id:'teacher',tenantId:'academy',role:'teacher',classIds:['class']},student={id:'student',name:'가상 학생',tenantId:'academy',role:'student',classId:'class',consentStatus:'synthetic'},other={...student,id:'other'};
 const state={users:[teacher,student,other],classes:[{id:'class',tenantId:'academy',active:true}],audit:[]};
 const call=(u,path,body)=>service.route({user:u,state,path,method:body===undefined?'GET':'POST',body:body||{},at:at++});
 const get=table=>JSON.parse(db.prepare(`SELECT body FROM ${table} WHERE id=?`).get('academy:student').body);
 const put=(table,id,r)=>db.prepare(`INSERT INTO ${table} VALUES(?,?,?) ON CONFLICT(id) DO UPDATE SET body=excluded.body`).run('academy:'+id,'academy',JSON.stringify(r));
 const lessonId=courseLessons[grade].connect,preview=call(teacher,'/learning/catalog/'+lessonId);call(teacher,'/learning/approvals',{lessonId,contentHash:preview.contentHash,note:'가상 첫 수업 검토',pilot:true});
 const assignment=call(teacher,'/learning/assignments',{lessonId,studentIds:[student.id],classId:'class',level:'standard',dueAt:at+86400000,title:'가상 첫 수업'}).assignment;
 put('learning_placements',student.id,{studentId:student.id,grade,version:'g16-placement-3',revision:0,status:'provisional',decision:{course:'connect',level:'standard',lessonId,note:'가상 최초 배치'},assignmentId:assignment.id});
 const bundle=call(teacher,'/learning/course/preview',{studentId:student.id});const record=call(teacher,'/learning/course/activate',{studentId:student.id,revision:bundle.revision,contentHash:bundle.bundle.hash,approved:true,note:'가상 수업 자료 검토'}).course;
 const evidence=()=>call(teacher,'/learning/course/fit',{studentId:student.id}).evidence;
 const request=(action='maintain')=>({studentId:student.id,planId:get('learning_courses').plan.id,evidenceHash:evidence().evidenceHash,action,judgment:'appropriate',note:'가상 실제 수업 결과 검토',mutationId:randomUUID(),...(grade<=2?{readingObservation:{state:'observed',note:'직접 읽기를 관찰했습니다.'}}:{})});
 const decide=b=>call(teacher,'/learning/course/fit/decide',b);
 const train=(assignmentId,review=true)=>{let d=call(student,'/learning/assignments/'+assignmentId+'/start',{}),run=structuredClone(d.run),qs=d.lesson.levelQuestions?.[d.assignment.level]||d.lesson.questions;
  for(const q of qs)run.responses[q.id]={choice:q.responseKind==='explanation'?null:q.answer,evidence:q.evidence,reason:'본문 단서를 연결했습니다.',hintLevel:0,revealed:false,submissions:[{id:randomUUID(),choice:q.responseKind==='explanation'?null:q.answer,evidence:q.evidence,reason:'본문 단서를 연결했습니다.',hintLevel:0}]};
  d=call(student,'/learning/runs/'+d.id+'/save',{revision:d.revision,mutationId:randomUUID(),run,writing:'배운 내용을 정리합니다.'});d=call(student,'/learning/runs/'+d.id+'/submit',{revision:d.revision});
  if(review)d=call(teacher,'/learning/runs/'+d.id+'/review',{revision:d.revision,reviews:Object.fromEntries(qs.map(q=>[q.id,{outcome:'success',note:'실제 설명과 근거 검토'}])),note:'문항별 검토 완료'});return d;
 };
 const check=(oral=false,support='independent')=>{const plan=get('learning_courses').plan,a=call(student,'/learning/course/check/start',{planId:plan.id,purpose:'independent'}).check,c=get('learning_courses').plan.checks.find(c=>c.id===a.id).content;
  const d=call(student,'/learning/course/check/submit',{checkId:a.id,revision:a.revision,answer:{choice:c.answer,evidence:c.evidence,reason:oral?'':'본문 단서로 설명합니다.',...(oral?{responseMode:'oral_requested'}:{})}});
  return call(teacher,'/learning/course/check/review',{studentId:student.id,checkId:a.id,revision:d.check.revision,outcome:'success',note:'새 글 설명 검토',...(oral?{oralObservation:{transcript:'직접 말한 내용입니다.',support}}:{})});
 };
 const ready=()=>{record.plan.training.slice(0,2).forEach(t=>train(t.assignmentId));check();};
 return {db,service,call,teacher,student,other,state,get,put,record,evidence,request,decide,train,check,ready};
}
test('practice summary separates first and revised answers, missing answers, designed guidance and additional help',()=>{
 const a={id:'a',level:'standard',lesson:{questions:[{id:'a',options:['x','y'],answer:0},{id:'b',options:['x','y'],answer:1},{id:'c',responseKind:'explanation',options:[]}]}};
 const e=trainingEvidence(a,{status:'submitted',revision:3,createdAt:100,submittedAt:6100,reviews:{a:{outcome:'needs_support',note:'관찰'}},run:{responses:{a:{hintLevel:1,revealed:true,submissions:[{choice:1},{choice:0}]}}}});
 assert.equal(e.scored,1);assert.equal(e.firstCorrect,0);assert.equal(e.latestCorrect,1);assert.equal(e.answered,1);assert.equal(e.helpCount,1);assert.equal(e.guidedCount,2);assert.equal(e.revisedCount,1);assert.equal(e.elapsedMs,6000);assert.equal(e.complete,false);
 assert.equal(trainingEvidence(a,null).elapsedMs,null);assert.equal(trainingEvidence(a,null,false).restricted,true);
});
test('first two submissions, all teacher reviews and a reviewed independent check are required',t=>{
 const f=fixture(t);assert.equal(f.evidence().ready,false);assert.throws(()=>f.decide(f.request()),/조기 판단 사유/);
 f.record.plan.training.slice(0,2).forEach(t=>f.train(t.assignmentId,false));f.check();assert.equal(f.evidence().ready,false);assert.match(f.evidence().missing.join(' '),/문항별 교사 검토/);
 assert.equal(f.evidence().checks[0].passed,true);assert.equal(f.get('learning_courses').plan.checks.length,1);
});
test('maintain confirms an appropriate placement without awarding mastery, and freezes decision evidence',t=>{
 const f=fixture(t);f.ready();assert.equal(f.evidence().ready,true);const body=f.request(),d=f.decide(body);assert.equal(f.get('learning_placements').status,'confirmed');assert.equal(d.course.plan.attainment.ready,false);
 const frozen=d.decision.evidence;f.check();assert.equal(frozen.checks.length,1);assert.equal(f.evidence().checks.length,2);
 const replay=f.decide(body);assert.equal(replay.replayed,true);assert.equal(replay.decision.id,d.decision.id);assert.throws(()=>f.decide({...body,note:'다른 결정'}),/같은 요청 식별자/);
 const student=f.call(f.student,'/learning/course').course;assert.equal('fitReview'in student.plan,false);assert.equal('evidenceHash'in student,false);
});
test('early intervention retains provisional status and records the missing-data reason',t=>{
 const f=fixture(t);const d=f.decide({...f.request(),early:true,earlyReason:'첫 수업부터 읽기를 힘들어하여 우선 개입합니다.'});assert.equal(d.decision.early,true);assert.ok(d.decision.evidence.missing.length);assert.equal(f.get('learning_placements').status,'provisional');
});
test('course calibration counts only its annotated check material, not every eligible diagnostic item',t=>{
 const f=fixture(t),r=f.get('learning_courses');r.plan.calibrationContext={active:true,digest:'frozen',items:{diagnostic:{},check:{}}};r.plan.checkBank[0].pilotCalibration={band:'기본'};f.put('learning_courses',f.student.id,r);
 assert.equal(f.evidence().calibration.itemCount,1);assert.equal(f.evidence().calibration.applied,true);
 delete r.plan.checkBank[0].pilotCalibration;f.put('learning_courses',f.student.id,r);assert.equal(f.evidence().calibration.applied,false);
});
for(const grade of [1,2])test(`grade ${grade}: actual reading observation and oral help remain explicit`,t=>{
 const f=fixture(t,grade);f.record.plan.training.slice(0,2).forEach(t=>f.train(t.assignmentId));f.check(true,'prompted');assert.equal(f.evidence().checks[0].passed,false);assert.equal(f.evidence().checks[0].support,'prompted');
 const b=f.request();assert.throws(()=>f.decide({...b,readingObservation:null}),/실제 읽기/);f.decide({...b,readingObservation:{state:'follow_up',note:'직접 읽기를 더 관찰합니다.'}});assert.equal(f.get('learning_placements').status,'provisional');
});
test('stop/resume is student-specific, leaves approved snapshots intact and changes future bundles',t=>{
 const f=fixture(t);f.ready();f.state.classes[0].calibrationApplication={enabled:true,teacherId:f.teacher.id,revision:1};const original=f.get('learning_courses').plan.contentHash;
 f.decide(f.request('stop_calibration'));assert.equal(f.get('learning_courses').plan.contentHash,original);assert.equal(f.state.classes[0].calibrationApplication.enabled,true);
 const v=f.call(f.teacher,'/learning/course/preview',{studentId:f.student.id});assert.equal(v.bundle.calibrationContext.suspended,true);assert.equal(v.bundle.calibrationContext.active,false);
 const lessons=f.call(f.teacher,'/learning/catalog').lessons;assert.ok(lessons.length);
 const other=JSON.parse(f.db.prepare('SELECT body FROM learning_placements WHERE id=?').get('academy:student').body);f.put('learning_placements',f.other.id,{...other,studentId:f.other.id,calibrationHold:undefined});
 const otherPreview=f.call(f.teacher,'/learning/course/preview',{studentId:f.other.id});assert.equal(otherPreview.bundle.calibrationContext.suspended,undefined);
 f.decide(f.request('resume_calibration'));assert.equal(f.get('learning_placements').calibrationHold.active,false);assert.equal(f.call(f.teacher,'/learning/course/preview',{studentId:f.student.id}).bundle.calibrationContext.suspended,undefined);
});
test('reassignment creates fresh work, closes old partial work and preserves all answers and exposures',t=>{
 const f=fixture(t);f.ready();const old=f.get('learning_courses').plan;
 const partial=f.call(f.student,'/learning/assignments/'+old.training[2].assignmentId+'/start',{});const pending=f.call(f.student,'/learning/course/check/start',{planId:old.id,purpose:'independent'}).check;
 const before=f.get('learning_courses').exposures;let b={...f.request('reassign'),course:'evidence',level:'supported',suspendCalibration:true};const preview=f.call(f.teacher,'/learning/course/fit/preview',b);assert.equal(preview.availability.feasible,true);
 b={...b,approved:true,previewHash:preview.previewHash};const result=f.decide(b),next=result.course.plan;assert.notEqual(next.id,old.id);assert.equal(next.course,'evidence');assert.equal(next.level,'supported');assert.equal(next.checks.length,0);assert.equal(next.attainment.total,0);assert.equal(next.calibrationContext.suspended,true);
 assert.equal(next.training.length,3);assert.ok(next.training.every(t=>!old.training.some(o=>o.assignmentId===t.assignmentId)));assert.deepEqual(f.get('learning_courses').exposures,before);
 const archived=f.get('learning_courses').history[0];assert.equal(archived.status,'reassigned');assert.equal(archived.checks.find(c=>c.id===pending.id).status,'closed');assert.equal(archived.checks[0].status,'reviewed');
 const stopped=f.call(f.student,'/learning/runs/'+partial.id);assert.equal(stopped.status,'stopped');assert.deepEqual(stopped.run,partial.run);assert.throws(()=>f.call(f.student,'/learning/runs/'+partial.id+'/save',{revision:stopped.revision,mutationId:'x',run:partial.run,writing:'x'}),/진행 중인/);
 assert.throws(()=>f.call(f.teacher,'/learning/runs/'+partial.id+'/review',{revision:stopped.revision,reviews:{},note:'x',publish:true}),/중단된 기록/);
 assert.throws(()=>f.call(f.student,'/learning/course/check/start',{planId:old.id,purpose:'maintenance'}),/재배치 전/);
 assert.throws(()=>f.call(f.teacher,'/learning/course/check/review',{studentId:f.student.id,checkId:pending.id,revision:1,outcome:'success',note:'종료 응답'}),/제출된 확인/);
 assert.equal(f.get('learning_placements').decision.course,'evidence');assert.equal(f.get('learning_placements').initialDecision.course,'connect');assert.equal(f.get('learning_placements').status,'provisional');
 const publicPlacement=f.call(f.student,'/learning/placement').placement;assert.notEqual(publicPlacement.decision.note,b.note);assert.equal(publicPlacement.calibrationHold,undefined);assert.equal(publicPlacement.decisionHistory,undefined);assert.equal(result.decision.note,b.note);
 const count=f.db.prepare('SELECT count(*) AS n FROM learning_assignments').get().n;assert.equal(f.decide(b).replayed,true);assert.equal(f.db.prepare('SELECT count(*) AS n FROM learning_assignments').get().n,count);
 assert.equal(f.call(f.student,'/learning/assignments/'+next.training[0].assignmentId+'/start',{}).status,'in_progress');
});
test('stale evidence and changed reassignment preview are rejected before writing new assignments',t=>{
 const f=fixture(t);f.ready();let b={...f.request('reassign'),course:'evidence',level:'standard'};let p=f.call(f.teacher,'/learning/course/fit/preview',b);f.check();assert.throws(()=>f.decide({...b,previewHash:p.previewHash,approved:true}),/記録|기록이 바뀌/);
 b={...f.request('reassign'),course:'evidence',level:'standard'};p=f.call(f.teacher,'/learning/course/fit/preview',b);const n=f.db.prepare('SELECT count(*) AS n FROM learning_assignments').get().n;
 assert.throws(()=>f.decide({...b,level:'supported',previewHash:p.previewHash,approved:true}),/미리보기/);assert.equal(f.db.prepare('SELECT count(*) AS n FROM learning_assignments').get().n,n);
});
test('same-course and pilot exposures cannot be reset to manufacture new achievement material',t=>{
 const f=fixture(t);f.ready();f.check();const b={...f.request('reassign'),course:'connect',level:'supported'};const p=f.call(f.teacher,'/learning/course/fit/preview',b);assert.equal(p.availability.feasible,false);assert.throws(()=>f.decide({...b,previewHash:p.previewHash,approved:true}),/미노출 자료가 부족/);
 const bank=Array.from({length:8},(_,i)=>({familyId:'f'+i}));assert.equal(unseenAvailability({checks:bank},new Set(['f0'])).feasible,true);assert.equal(unseenAvailability({checks:bank},new Set(['f0','f1'])).feasible,false);assert.equal(unseenAvailability({checks:bank},new Set(['f5','f6'])).feasible,false);
});
test('teacher/class/tenant/restriction boundaries and former-class work are enforced',t=>{
 const f=fixture(t);for(const user of [f.student,{...f.teacher,role:'parent'},{...f.teacher,classIds:['else']},{...f.teacher,tenantId:'else'}])assert.throws(()=>f.call(user,'/learning/course/fit',{studentId:f.student.id}));
 const a=JSON.parse(f.db.prepare('SELECT body FROM learning_assignments WHERE id=?').get('academy:'+f.record.plan.training[0].assignmentId).body);a.classId='former';f.put('learning_assignments',a.id,a);assert.equal(f.evidence().training[0].restricted,true);assert.equal(f.evidence().training[0].rows,undefined);
 f.student.processingRestriction={requestId:'restricted'};assert.throws(()=>f.evidence(),/담당 재원/);delete f.student.processingRestriction;
 f.student.active=false;assert.throws(()=>f.evidence(),/담당 재원/);
});
test('early reassignment closes only the selected student in a shared assignment and hides never-started old work',t=>{
 const f=fixture(t),old=f.record.plan,assignment=JSON.parse(f.db.prepare('SELECT body FROM learning_assignments WHERE id=?').get('academy:'+old.training[0].assignmentId).body);
 assignment.studentIds.push(f.other.id);f.put('learning_assignments',assignment.id,assignment);
 const b={...f.request('reassign'),course:'words',level:'standard',early:true,earlyReason:'첫 두 수업을 마치기 어려워 조기 개입합니다.'};const preview=f.call(f.teacher,'/learning/course/fit/preview',b);f.decide({...b,approved:true,previewHash:preview.previewHash});
 assert.throws(()=>f.call(f.student,'/learning/assignments/'+assignment.id+'/start',{}),/재배치 전/);
 assert.ok(!f.call(f.student,'/learning/dashboard').assignments.some(a=>old.training.some(t=>t.assignmentId===a.id)));
 assert.equal(f.call(f.other,'/learning/assignments/'+assignment.id+'/start',{}).status,'in_progress');
 const a=f.call(f.teacher,'/learning/dashboard').assignments.find(a=>a.id===assignment.id);assert.deepEqual(a.closedStudentIds,[f.student.id]);assert.equal(f.get('learning_courses').exposures.length,0);
});
test('class calibration setting changes invalidate a prepared reassignment without rewriting the old plan',t=>{
 const f=fixture(t);f.ready();const b={...f.request('reassign'),course:'words',level:'standard'},preview=f.call(f.teacher,'/learning/course/fit/preview',b),old=f.get('learning_courses').plan.id;
 f.state.classes[0].calibrationApplication={teacherId:f.teacher.id,enabled:true,revision:1};assert.throws(()=>f.decide({...b,approved:true,previewHash:preview.previewHash}),/미리보기/);assert.equal(f.get('learning_courses').plan.id,old);assert.equal(f.get('learning_courses').history.length,0);
});
test('rights copies contain decision evidence without check banks or answer keys; access log categorizes previews as read',t=>{
 const f=fixture(t);f.ready();f.decide(f.request());const b=buildRightsBundle({db:f.db,state:f.state,subject:f.student,scopes:['placement','course']});assert.equal(b.course[0].plans[0].fitReview.decisions.length,1);const raw=JSON.stringify(b);assert.ok(!raw.includes('checkBank'));assert.ok(!raw.includes('"by":'));assert.ok(!raw.includes('"content":'));assert.ok(!raw.includes('"answer":0'));
 assert.equal(accessOperation('/learning/course/fit','POST').category,'read');assert.equal(accessOperation('/learning/course/fit/preview','POST').category,'read');assert.equal(accessOperation('/learning/course/fit/decide','POST').category,'write');
});
