import { createHttpExamClient } from '../shared/http-exam-client.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import {createHash,randomUUID} from 'node:crypto';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import { createExamService } from './exam-service.mjs';

const password = 'Learning-Integration-2026';
async function fixture(t, { dbPath = ':memory:' } = {}) {
  let time = Date.now();
  const service = createExamService({privacyMode: 'synthetic', dbPath, timer: false, now: () => time });
  const server = createServer(service.handler);
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  let closed = false;
  const stop = async () => { if (closed) return; closed = true; await new Promise(r => server.close(r)); service.close(); };
  t.after(stop);
  const origin = `http://127.0.0.1:${server.address().port}`;
  const client = () => {
    let cookie = '';
    const transport = createHttpExamClient({ fetcher: async (path, options) => {
      const res = await fetch(origin+path, { ...options, headers: { ...options.headers, Cookie:cookie, Origin:origin } });
      if (res.headers.get('set-cookie')) cookie=res.headers.get('set-cookie').split(';')[0]; return res;
    } });
    return async (path, body, expected = 200) => {
      if (expected === 200) return transport(path, body);
      const res = await fetch(origin+'/api/exam'+path, { method: body === undefined ? 'GET' : 'POST', headers: { Cookie: cookie, Origin: origin, 'Content-Type':'application/json' }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
      if (res.headers.get('set-cookie')) cookie = res.headers.get('set-cookie').split(';')[0];
      const data = await res.json(); assert.equal(res.status, expected, JSON.stringify(data)); return data;
    };
  };
  const teacher = client(), student = client(), parent = client(), other = client();
  await teacher('/setup', { name:'교사', username:'teacher', password });
  const enrolled = await teacher('/roster', { student: { name:'학생', username:'student', password }, parent: { name:'보호자', username:'parent', password } });
  await teacher('/roster', { student: { name:'다른 학생', username:'other', password } });
  await student('/login', { username:'student', password }); await parent('/login', { username:'parent', password }); await other('/login', { username:'other', password });
  const catalog = await teacher('/learning/catalog');
  const preview = await teacher(`/learning/catalog/${catalog.lessons[0].id}`);
  const create = () => teacher('/learning/assignments', { lessonId:preview.lesson.id, studentIds:[enrolled.student.id], level:'standard', dueAt:Date.now()+86400000 });
  return {teacher,student,parent,other,client,enrolled,preview,create,stop,setTime:at=>{time=at;}};
}
const approve = f => f.teacher('/learning/approvals', { lessonId:f.preview.lesson.id, contentHash:f.preview.contentHash, note:'지문과 문항의 학년 적합성 및 정답 근거를 검토했습니다.', pilot:true });

test('an academy owner pauses new work without rewriting started work and requires a fresh approval after reopening',async t=>{
  const f=await fixture(t);
  await approve(f);
  const active=(await f.create()).assignment,waiting=(await f.create()).assignment;
  const run=await f.student('/learning/assignments/'+active.id+'/start',{});
  const assignments=()=>f.student('/learning/dashboard');
  const lessonId=f.preview.lesson.id,contentHash=f.preview.contentHash;
  assert.deepEqual(await f.teacher('/learning/availability'),{lessons:[]});
  assert.equal((await f.teacher('/learning/catalog/'+lessonId)).waitingStarts,1);
  const assignment={lessonId,studentIds:[f.enrolled.student.id],level:'standard',dueAt:Date.now()+86400000};
  const pause={lessonId,contentHash,holdRevision:0,paused:true,reason:'accuracy',reference:'CONTENT-REVIEW-01',confirmed:true,currentPassword:password};
  const ownerDash=await f.teacher('/org/dashboard');
  await f.teacher('/org/teachers',{name:'담당 교사',username:'reading_teacher',password,classIds:[ownerDash.classes[0].id]});
  const teacher=f.client();
  await teacher('/login',{username:'reading_teacher',password});
  for(const client of [f.student,f.parent,teacher]){
    await client('/learning/availability',pause,403);
    await client('/learning/availability',undefined,403);
  }
  await f.teacher('/learning/availability',{...pause,currentPassword:'wrong'},400);
  assert.deepEqual(await f.teacher('/learning/availability',pause),{approved:false,paused:true,holdRevision:1});
  await f.teacher('/learning/availability',pause,409);
  const teacherPreview=await teacher('/learning/catalog/'+lessonId);
  assert.equal(teacherPreview.hold,undefined);
  assert.equal(teacherPreview.waitingStarts,undefined);
  assert.equal((await f.teacher('/learning/catalog/'+lessonId)).hold.reference,pause.reference);
  const queue=async()=>(await f.teacher('/learning/availability')).lessons;
  const [status]=await queue();
  assert.equal(status.id,lessonId);
  assert.equal(status.status,'paused');
  assert.equal(status.waiting,1);
  assert.deepEqual(status.assignments,[{id:waiting.id,title:waiting.title,className:ownerDash.classes[0].name,
    dueAt:waiting.dueAt,waiting:1,started:0}]);
  assert.ok(!JSON.stringify(status).includes(f.enrolled.student.id));
  await teacher('/learning/approvals',{lessonId,contentHash,note:'가상 검토',pilot:true},409);
  await f.teacher('/learning/assignments',assignment,409);
  assert.equal((await assignments()).assignments.find(a=>a.id===waiting.id).newStartsPaused,true);
  await f.student('/learning/assignments/'+waiting.id+'/start',{},409);
  assert.equal((await f.student('/learning/assignments/'+active.id+'/start',{})).id,run.id);
  assert.equal((await f.student('/notifications')).items.filter(item=>item.kind==='reading_assignment').length,1);
  const signed=(await f.teacher('/audit/query',{})).entries.find(e=>e.review?.operation==='learning.content.pause');
  assert.deepEqual(signed?.review,{operation:'learning.content.pause',lessonId,reference:pause.reference});
  await f.teacher('/learning/availability',{...pause,holdRevision:1,paused:false,reference:'CONTENT-REVIEW-02'});
  assert.equal((await queue())[0].status,'review_required');
  await f.teacher('/learning/approvals',{lessonId,contentHash,holdRevision:0,note:'이전 검토',pilot:true},409);
  await f.student('/learning/assignments/'+waiting.id+'/start',{},409);
  await f.teacher('/learning/approvals',{lessonId,contentHash,holdRevision:2,note:'현재 자료 다시 검토',pilot:true});
  assert.deepEqual(await queue(),[]);
  assert.equal((await assignments()).assignments.find(a=>a.id===waiting.id).newStartsPaused,false);
  assert.equal((await f.student('/learning/assignments/'+waiting.id+'/start',{})).assignment.id,waiting.id);
  await f.create();
});

test('old-version replacement moves only eligible unstarted students and safely retries',async t=>{
  const {DatabaseSync}=await import('node:sqlite');
  const {mkdtemp,rm}=await import('node:fs/promises');
  const {join}=await import('node:path'),{tmpdir}=await import('node:os');
  const dir=await mkdtemp(join(tmpdir(),'readx-availability-'));
  const dbPath=join(dir,'learning.sqlite'),f=await fixture(t,{dbPath});
  t.after(async()=>{await f.stop();await rm(dir,{recursive:true,force:true});});
  await approve(f);
  const lessonId=f.preview.lesson.id,contentHash=f.preview.contentHash,tenant=f.enrolled.student.tenantId;
  const otherStudent=(await f.other('/session')).user;
  const {assignment}=await f.teacher('/learning/assignments',{lessonId,studentIds:[f.enrolled.student.id,otherStudent.id],
    level:'standard',dueAt:Date.now()+86400000});
  const originalNotice=(await f.student('/notifications')).items[0];
  assert.equal(originalNotice.target,'#/student/classes?assignment='+assignment.id);
  await f.student('/notifications/read',{ids:[originalNotice.id]});
  const started=await f.other('/learning/assignments/'+assignment.id+'/start',{});
  const hold={lessonId,contentHash,holdRevision:0,paused:true,reason:'accuracy',reference:'VERSION-REVIEW-01',confirmed:true,currentPassword:password};
  await f.teacher('/learning/availability',hold);
  await f.teacher('/learning/availability',{...hold,holdRevision:1,paused:false,reference:'VERSION-REVIEW-02'});
  await f.teacher('/learning/approvals',{lessonId,contentHash,holdRevision:2,note:'현재 판본 승인',pilot:true});
  const db=new DatabaseSync(dbPath);
  try{
    const key=tenant+':'+assignment.id;
    const previous=JSON.parse(db.prepare('SELECT body FROM learning_assignments WHERE id=?').get(key).body);
    previous.contentHash='f'.repeat(64);
    db.prepare('UPDATE learning_assignments SET body=? WHERE id=?').run(JSON.stringify(previous),key);
  }finally{db.close();}
  const [review]=(await f.teacher('/learning/availability')).lessons;
  assert.equal(review.status,'previous_version');
  assert.equal(review.waiting,1);
  assert.equal(review.assignments[0].id,assignment.id);
  assert.equal(review.assignments[0].started,1);
  f.setTime(assignment.dueAt+1);
  await f.teacher('/login',{username:'teacher',password});
  await f.student('/login',{username:'student',password});
  await f.other('/login',{username:'other',password});
  await f.parent('/login',{username:'parent',password});
  assert.deepEqual(await f.teacher('/learning/availability'),{lessons:[]});
  const {assignments}=await f.teacher('/learning/dashboard');
  assert.deepEqual(assignments.find(a=>a.id===assignment.id).replacement,{contentHash,count:1});
  const path='/learning/assignments/'+assignment.id+'/replace';
  const request={requestId:randomUUID(),contentHash,dueAt:assignment.dueAt+86400000,confirmed:true};
  await f.student(path,request,403);
  await f.teacher(path,{...request,confirmed:false},400);
  await f.teacher(path,{...request,contentHash:'e'.repeat(64)},409);
  await f.teacher(path,{...request,dueAt:assignment.dueAt},400);
  const moved=await f.teacher(path,request);
  assert.equal(moved.moved,1);
  assert.deepEqual(await f.teacher(path,request),moved);
  await f.teacher(path,{...request,dueAt:request.dueAt+1000},409);
  await f.teacher(path,{...request,requestId:randomUUID()},409);
  await f.student('/learning/assignments/'+assignment.id+'/start',{},404);
  const focused=await f.student('/learning/dashboard?assignment='+assignment.id);
  assert.equal(focused.focusedAssignmentId,moved.assignmentId);
  assert.equal(focused.runs.length,0);
  assert.equal((await f.other('/learning/dashboard?assignment='+assignment.id)).focusedAssignmentId,assignment.id);
  assert.equal((await f.other('/learning/dashboard?assignment='+moved.assignmentId)).focusedAssignmentId,null);
  assert.equal((await f.parent('/learning/dashboard?assignment='+moved.assignmentId)).focusedAssignmentId,undefined);
  const [replacedNotice]=(await f.student('/notifications')).items;
  const legacyId=createHash('sha256').update(JSON.stringify([f.enrolled.student.id,'reading_assignment',moved.assignmentId,
    f.enrolled.student.id,replacedNotice.at,0])).digest('hex');
  assert.equal(replacedNotice.id,legacyId);
  assert.equal(replacedNotice.kind,'reading_replaced');
  assert.equal(replacedNotice.readAt,null);
  assert.equal(replacedNotice.target,'#/student/classes?assignment='+moved.assignmentId);
  await f.student('/notifications/read',{ids:[originalNotice.id]},404);
  await f.student('/notifications/read',{ids:[replacedNotice.id]});
  assert.equal((await f.student('/notifications')).unread,0);
  assert.ok(!(await f.other('/notifications')).items.some(item=>item.kind==='reading_replaced'));
  const newRun=await f.student('/learning/assignments/'+moved.assignmentId+'/start',{});
  assert.equal(newRun.assignment.contentHash,contentHash);
  assert.equal(newRun.assignment.dueAt,request.dueAt);
  assert.equal((await f.other('/learning/runs/'+started.id)).assignment.id,assignment.id);
  await f.other('/learning/assignments/'+moved.assignmentId+'/start',{},404);
  assert.equal((await f.student('/learning/dashboard')).assignments.length,1);
});

test('teacher approval, immutable first answers, server grading, submission and frozen parent release', async t => {
  const dir=await mkdtemp(join(tmpdir(),'readx-current-reading-release-'));
  const dbPath=join(dir,'test.sqlite'),f=await fixture(t,{dbPath});
  t.after(()=>rm(dir,{recursive:true,force:true}));
  await f.teacher('/learning/assignments', { lessonId:f.preview.lesson.id, studentIds:[f.enrolled.student.id], level:'standard', dueAt:Date.now()+86400000 },409);
  await approve(f); const { assignment } = await f.create();
  const notices=await f.student('/notifications');
  assert.equal(notices.items[0].kind,'reading_assignment');
  assert.equal(notices.items[0].title,assignment.title);
  assert.deepEqual((await f.other('/notifications')).items,[]);
  await f.other('/notifications/read',{ids:[notices.items[0].id]},404);
  await f.teacher('/notifications',undefined,403);
  const first = await f.student(`/learning/assignments/${assignment.id}/start`,{});
  assert.equal((await f.student(`/learning/assignments/${assignment.id}/start`,{})).id,first.id);
  await f.other(`/learning/runs/${first.id}`,undefined,404);
  await f.parent(`/learning/runs/${first.id}`,undefined,404);
  const publication=`/learning/runs/${first.id}/publication`;
  await f.parent(publication,undefined,404);
  const run = structuredClone(first.run), qs = first.lesson.questions;
  for (const q of qs) run.responses[q.id] = { choice:q.responseKind==='explanation'?null:q.answer, evidence:q.evidence, reason:'본문의 조건을 연결해 설명했습니다.', hintLevel:1, revealed:false, submissions:[{ id:'sub-'+q.id, choice:q.responseKind==='explanation'?null:q.answer, evidence:q.evidence, reason:'본문의 조건을 연결해 설명했습니다.', hintLevel:1, choiceMatch:false, evidenceMatch:false, support:'independent' }] };
  const body = { revision:0, mutationId:'save-one', run, writing:'오늘 배운 조건과 관계를 내 말로 설명한 글입니다.' };
  const saved = await f.student(`/learning/runs/${first.id}/save`,body);
  assert.equal(saved.run.responses[qs[0].id].submissions[0].hintLevel,1);
  assert.equal(saved.run.responses[qs[0].id].submissions[0].support,'guided');
  assert.equal(saved.run.responses[qs[0].id].submissions[0].choiceMatch,qs[0].responseKind==='explanation'?null:true);
  assert.equal((await f.student(`/learning/runs/${first.id}/save`,body)).revision,1);
  await f.student(`/learning/runs/${first.id}/save`,{ ...body, mutationId:'stale' },409);
  const tampered = structuredClone(saved.run); tampered.responses[qs[0].id].submissions[0].reason='첫 답 변조';
  await f.student(`/learning/runs/${first.id}/save`,{revision:1,mutationId:'tamper',run:tampered,writing:saved.writing},409);
  const submitted = await f.student(`/learning/runs/${first.id}/submit`,{revision:1});
  assert.equal(submitted.status,'submitted'); assert.equal(submitted.report.reviewed,0);
  const reviewQueue=()=>f.teacher('/review-queue',{kind:'reading'});
  assert.equal((await reviewQueue()).items[0].stage,'reading_review');
  assert.deepEqual((await f.student('/notifications')).items,[]);
  assert.deepEqual((await f.parent('/notifications')).items,[]);
  await f.student(`/learning/runs/${first.id}/save`,{...body,revision:2,mutationId:'late'},409);
  const reviews = Object.fromEntries(qs.map(q=>[q.id,{outcome:'success',note:'근거와 설명이 적절합니다.'}]));
  const draft = await f.teacher(`/learning/runs/${first.id}/review`,{revision:2,reviews,note:'공개된 의견'});
  assert.equal((await reviewQueue()).items[0].stage,'reading_release');
  const published = await f.teacher(`/learning/runs/${first.id}/review`,{revision:draft.revision,reviews,note:'공개된 의견',publish:true});
  assert.equal((await f.parent(`/learning/runs/${first.id}`)).report.reviewed,5);
  assert.deepEqual(await f.parent(publication),{revision:published.revision});
  await f.other(publication,undefined,404);
  await f.parent(publication,{},404);
  assert.equal((await f.parent('/learning/dashboard')).runs.length,1);
  assert.deepEqual((await reviewQueue()).items,[]);
  const result=(await f.parent('/notifications')).items[0];
  assert.equal(result.kind,'reading_result');
  assert.equal(result.target,`#/parent/classes/${first.id}`);
  assert.equal(result.readAt,null);
  await f.parent('/notifications/read',{ids:[result.id,result.id]});
  await f.parent('/notifications/read',{ids:[result.id]});
  assert.equal((await f.parent('/notifications')).unread,0);
  assert.equal((await f.student('/notifications')).unread,1);
  assert.ok(!JSON.stringify(result).includes('공개된 의견'));
  const changedDraft=await f.teacher(`/learning/runs/${first.id}/review`,{revision:published.revision,reviews,note:'아직 공개하지 않은 수정 의견'});
  const [changed]=(await reviewQueue()).items;
  assert.equal(changed.stage,'reading_republish');
  assert.equal(changed.target,`#/teacher/classes/${first.id}`);
  assert.equal((await f.parent(`/learning/runs/${first.id}`)).note,'공개된 의견');
  assert.deepEqual(await f.parent(publication),{revision:published.revision});
  const db=new DatabaseSync(dbPath);
  try{
    const releaseId=f.enrolled.student.tenantId+':'+first.id;
    const stored=db.prepare('SELECT body FROM learning_releases WHERE id=?').get(releaseId).body;
    const release=JSON.parse(stored);
    const update=db.prepare('UPDATE learning_releases SET body=? WHERE id=?');
    for(const invalid of [
      {...release,assignmentId:randomUUID()},
      {...release,publishedAt:release.publishedAt-1},
      {...release,snapshot:{...release.snapshot,studentId:randomUUID()}},
      {...release,snapshot:{...release.snapshot,revision:changedDraft.revision+1}},
      {...release,processingWithheld:true},
    ]){
      update.run(JSON.stringify(invalid),releaseId);
      await f.parent(`/learning/runs/${first.id}`,undefined,404);
      await f.parent(publication,undefined,404);
      assert.deepEqual((await f.parent('/learning/dashboard')).runs,[]);
      assert.deepEqual((await f.parent('/notifications')).items,[]);
      const overview=await f.parent('/overview');
      assert.equal(overview.records.find(record=>record.assignmentId===assignment.id).status,'awaiting_release');
      assert.equal(overview.totals.teacherExplanation.denominator,0);
      assert.equal((await reviewQueue()).items[0].stage,'reading_release');
      assert.equal((await f.teacher(`/learning/runs/${first.id}`)).publishedAt,undefined);
    }
    update.run(stored,releaseId);
  }finally{db.close();}
  assert.equal((await f.parent(`/learning/runs/${first.id}`)).note,'공개된 의견');
  const revoke=`/learning/runs/${first.id}/revoke`;
  await f.teacher(revoke,{},409);
  await f.teacher(revoke,{revision:published.revision},409);
  await f.teacher(revoke,{revision:changedDraft.revision});
  const revoked=await f.teacher(`/learning/runs/${first.id}`);
  assert.equal(revoked.revision,changedDraft.revision+1);
  await f.teacher(`/learning/runs/${first.id}/review`,{revision:changedDraft.revision,reviews,note:'회수 전에 열었던 화면',publish:true},409);
  await f.parent(`/learning/runs/${first.id}`,undefined,404);
  await f.parent(publication,undefined,404);
  assert.equal((await f.parent('/learning/dashboard')).runs.length,0);
  assert.deepEqual((await f.parent('/notifications')).items,[]);
  assert.equal((await reviewQueue()).items[0].stage,'reading_release');
  await f.parent('/notifications/read',{ids:[result.id]},404);
});

test('unassigned, malformed, incomplete and unauthorized learning writes never become completed work', async t => {
  const f = await fixture(t); await approve(f); const {assignment}=await f.create();
  await f.other(`/learning/assignments/${assignment.id}/start`,{},404);
  await f.student('/learning/catalog',undefined,403);
  const r=await f.student(`/learning/assignments/${assignment.id}/start`,{});
  await f.student(`/learning/runs/${r.id}/submit`,{revision:0},400);
  const malformed=structuredClone(r.run);malformed.phase='complete';
  await f.student(`/learning/runs/${r.id}/save`,{revision:0,mutationId:'invalid',run:malformed,writing:'아직 미완료'},400);
  const q=r.lesson.questions[0];malformed.phase='questions';malformed.responses[q.id]={choice:0,evidence:['other-passage'],reason:'다른 글',hintLevel:0,revealed:false,submissions:[]};
  await f.student(`/learning/runs/${r.id}/save`,{revision:0,mutationId:'invalid-evidence',run:malformed,writing:''},400);
  await f.teacher(`/learning/runs/${r.id}/review`,{revision:0,note:'학습 중 공개',publish:true},409);
  assert.equal((await f.student(`/learning/runs/${r.id}`)).revision,0);
});

test('reading guidance is visible to the learner and stays out of guardian release and other learner views',async t=>{
  const f=await fixture(t);await approve(f);
  const {assignment}=await f.create();
  const run=await f.student(`/learning/assignments/${assignment.id}/start`,{});
  const activity={kind:'reading',recordId:run.id};
  const {request}=await f.student('/assistance/request',{...activity,topic:'evidence',requestId:randomUUID()});
  assert.equal((await f.teacher('/review-queue',{kind:'reading'})).items[0].stage,'help_reading');
  await f.other('/assistance/activity',activity,404);
  await f.parent('/assistance/activity',activity,403);
  const body={id:request.id,revision:0,reply:'guidance'};
  await f.teacher('/assistance/reply',{...body,note:'가'.repeat(401)},400);
  await f.teacher('/assistance/reply',{...body,note:'질문 속 조건을 먼저 찾고 표시해 보세요.'});
  assert.equal((await f.student('/assistance/activity',activity)).requests[0].note,'질문 속 조건을 먼저 찾고 표시해 보세요.');
  const notice=(await f.student('/notifications')).items.find(item=>item.kind==='reading_help');
  assert.equal(notice.target,`#/student/classes/${run.id}?help=1`);
  assert.equal(JSON.stringify(notice).includes('질문 속 조건'),false);
  assert.deepEqual((await f.parent('/notifications')).items,[]);
});

test('notification pagination reports the full unread count and no longer includes expired notices',async t=>{
  const f=await fixture(t);
  const now=(await f.student('/session')).serverNow;
  for(let i=0;i<41;i++){
    await f.teacher('/assignments',{studentIds:[f.enrolled.student.id],title:'검증 회차 '+i,
      opensAt:now-1000,closesAt:now+35*86400000});
  }
  const first=await f.student('/notifications');
  assert.equal(first.unread,41);
  assert.equal(first.items.length,40);
  const next=await f.student('/notifications?before='+first.next);
  assert.equal(next.items.length,1);
  assert.equal(next.next,null);
  assert.ok(!first.items.some(item=>item.id===next.items[0].id));
  await f.student('/notifications/read',{ids:first.items.map(item=>item.id)});
  assert.equal((await f.student('/notifications')).unread,1);
  f.setTime(now+30*86400000);
  await f.student('/login',{username:'student',password});
  assert.deepEqual(await f.student('/notifications'),{items:[],unread:0,next:null});
});

test('model participation is kept as a record of what the learner did and never rewrites the first guess',async t=>{
  const f=await fixture(t);
  const lessonId='corpus-v2:passage:G5-EXP-V2-2:001';
  assert.ok((await f.teacher('/learning/catalog')).lessons.some(l=>l.id===lessonId));
  const preview=await f.teacher('/learning/catalog/'+lessonId);
  await f.teacher('/learning/approvals',{lessonId,contentHash:preview.contentHash,note:'새 틀 시범의 질문과 장을 검토했습니다.',pilot:true});
  const {assignment}=await f.teacher('/learning/assignments',{lessonId,studentIds:[f.enrolled.student.id],level:'standard',dueAt:Date.now()+86400000});
  const r=await f.student(`/learning/assignments/${assignment.id}/start`,{});
  const steps=r.lesson.model.steps,guessAt=steps.findIndex(s=>s.predict),quote=steps.find(s=>s.quote).quote;
  const save=(revision,mutationId,change,expected)=>{const run=structuredClone(r.run);change(run);return f.student(`/learning/runs/${r.id}/save`,{revision,mutationId,run,writing:''},expected);};
  // The follow-along view is one step past the last thought; nothing lies beyond it.
  await save(0,'too-far',run=>{run.modelStep=steps.length+1;},400);
  const firstGuess=1-steps[guessAt].predict.answer;
  const log={predict:{[guessAt]:firstGuess},echo:{quote,because:'앞 문장에서 한 일을 묶어 가리킨다는 것'},reviews:1};
  const saved=await save(0,'log',run=>{run.modelStep=steps.length;run.modelLog={...log,score:100};});
  assert.equal(saved.run.modelStep,steps.length);
  assert.deepEqual(saved.run.modelLog,log);
  const again=await save(1,'log-again',run=>{run.modelLog={predict:{[guessAt]:steps[guessAt].predict.answer},echo:{quote:'',because:''},reviews:0};});
  assert.deepEqual(again.run.modelLog,log);
  // A screen that does not send the record must not erase it.
  assert.deepEqual((await save(2,'no-log',run=>{delete run.modelLog;})).run.modelLog,log);
  await save(3,'bad-quote',run=>{run.modelLog={echo:{quote:'본문에 없는 말',because:'x'}};},400);
  await save(3,'bad-guess',run=>{run.modelLog={predict:{[guessAt]:9}};},400);
  assert.deepEqual((await f.student(`/learning/runs/${r.id}`)).run.modelLog,log);
  // A grade 1–2 lesson has no follow-along view: it keeps the first guess and the review count, never an echo.
  // (Since 2026-12-19 every catalog lesson is in the new frame; the old frame is covered by tests/thinkingModel.test.tsx.)
  const lowId='corpus-v2:P22-G1-S1-01',lowPreview=await f.teacher('/learning/catalog/'+lowId);
  await f.teacher('/learning/approvals',{lessonId:lowId,contentHash:lowPreview.contentHash,note:'1학년 시범의 질문과 장을 검토했습니다.',pilot:true});
  const low=await f.teacher('/learning/assignments',{lessonId:lowId,studentIds:[f.enrolled.student.id],level:'standard',dueAt:Date.now()+86400000});
  const o=await f.student(`/learning/assignments/${low.assignment.id}/start`,{});
  const lowSteps=o.lesson.model.steps,lowGuess=lowSteps.findIndex(s=>s.predict);
  assert.ok(o.lesson.grade===1&&!o.lesson.model.slip&&lowGuess>=0);
  const lowRun=structuredClone(o.run);lowRun.modelStep=lowSteps.length;
  await f.student(`/learning/runs/${o.id}/save`,{revision:0,mutationId:'low-far',run:lowRun,writing:''},400);
  lowRun.modelStep=0;lowRun.modelLog={predict:{[lowGuess]:1},echo:{quote:lowSteps.find(s=>s.quote).quote,because:'x'},reviews:2};
  assert.deepEqual((await f.student(`/learning/runs/${o.id}/save`,{revision:0,mutationId:'low-log',run:lowRun,writing:''})).run.modelLog,{predict:{[lowGuess]:1},reviews:2});
});

test('the first question keeps teacher-given evidence apart from evidence the learner found, and one-line reasons stay with picked paragraphs',async t=>{
  const {paragraphSentences}=await import('../shared/guided-practice.mjs');
  const f=await fixture(t);await approve(f);const {assignment}=await f.create();
  const r=await f.student(`/learning/assignments/${assignment.id}/start`,{}),[q1,q2]=r.lesson.questions;
  const ps=['supported','standard'].flatMap(level=>r.lesson.layers[level]);
  const para=ps.find(p=>p.id===q1.evidence[0]),quote=paragraphSentences(para.text)[0].text,other=ps.find(p=>![...q1.evidence,...q2.evidence].includes(p.id));
  const choice=q=>q.responseKind==='explanation'?null:q.answer;
  const sub=(q,id,extra)=>({id,choice:choice(q),evidence:q.evidence,reason:'글의 문장을 보고 쓴 설명',hintLevel:0,...extra});
  const response=(q,s,extra)=>({choice:choice(q),evidence:s.evidence,reason:s.reason,hintLevel:0,revealed:false,submissions:[s],...extra});
  const save=(revision,mutationId,change,expected)=>{const run=structuredClone(r.run);run.phase='questions';change(run);return f.student(`/learning/runs/${r.id}/save`,{revision,mutationId,run,writing:''},expected);};
  const clues=[{paragraph:para.id,quote}];
  // Given evidence needs a sentence from the given paragraph, and only the first question can claim it.
  await save(0,'no-clue',run=>{run.responses[q1.id]=response(q1,sub(q1,'a',{evidenceGiven:true}));},400);
  await save(0,'bad-clue',run=>{run.responses[q1.id]=response(q1,sub(q1,'a',{evidenceGiven:true,clues:[{paragraph:para.id,quote:'글에 없는 문장입니다.'}]}));},400);
  await save(0,'other-paragraph',run=>{run.responses[q1.id]=response(q1,sub(q1,'a',{evidenceGiven:true,clues:[{paragraph:other.id,quote:paragraphSentences(other.text)[0].text}]}));},400);
  await save(0,'given-later',run=>{run.responses[q2.id]=response(q2,sub(q2,'b',{evidenceGiven:true,clues}));},400);
  await save(0,'long-why',run=>{run.responses[q2.id]=response(q2,sub(q2,'b',{why:{[q2.evidence[0]]:'가'.repeat(201)}}));},400);
  await save(0,'why-elsewhere',run=>{run.responses[q2.id]=response(q2,sub(q2,'b',{why:{'other-passage':'다른 글'}}));},400);
  const saved=await save(0,'ok',run=>{
    // Whatever paragraph the screen sent, a given-evidence submission is stored with the lesson's own evidence paragraphs.
    run.responses[q1.id]=response(q1,sub(q1,'first',{evidence:[other.id],evidenceGiven:true,clues:[...clues,...clues]}),{clues});
    run.responses[q2.id]=response(q2,sub(q2,'second',{why:{[q2.evidence[0]]:'  두 낱말이 함께 나온다  ',[other.id]:'고르지 않은 문단의 줄'}}),{why:{[q2.evidence[0]]:'두 낱말이 함께 나온다'}});
  });
  const first=saved.run.responses[q1.id].submissions[0],second=saved.run.responses[q2.id].submissions[0];
  assert.deepEqual(first.evidence,q1.evidence);
  assert.equal(first.evidenceMatch,null);
  assert.equal(first.evidenceGiven,true);
  assert.deepEqual(first.clues,clues);
  assert.equal(first.choiceMatch,q1.responseKind==='explanation'?null:true);
  assert.equal(first.support,'guided');
  assert.deepEqual(saved.run.responses[q1.id].clues,clues);
  assert.equal(second.evidenceMatch,true);
  assert.equal(second.evidenceGiven,undefined);
  assert.deepEqual(second.why,{[q2.evidence[0]]:'두 낱말이 함께 나온다'});
  assert.deepEqual(saved.run.responses[q2.id].why,{[q2.evidence[0]]:'두 낱말이 함께 나온다'});
  // The stored record can be sent back unchanged, and the teacher's view of the run carries the same lines.
  const again=await f.student(`/learning/runs/${r.id}/save`,{revision:1,mutationId:'again',run:saved.run,writing:''});
  assert.deepEqual(again.run.responses[q1.id].submissions[0],first);
  const seen=(await f.teacher(`/learning/runs/${r.id}`)).report.rows;
  assert.deepEqual(seen[0].submissions[0].clues,clues);
  assert.deepEqual(seen[1].submissions[0].why,second.why);
});

test('self-check answers sit beside a submission, never change it, and freeze once the learner has revised',async t=>{
  const f=await fixture(t);await approve(f);const {assignment}=await f.create();
  const r=await f.student(`/learning/assignments/${assignment.id}/start`,{}),q=r.lesson.questions[1];
  const choice=q.responseKind==='explanation'?null:q.answer;
  const sub=(id,reason)=>({id,choice,evidence:q.evidence,reason,hintLevel:0});
  const body=(revision,mutationId,submissions,selfChecks)=>{const run=structuredClone(r.run);run.phase='questions';
    run.responses[q.id]={choice,evidence:q.evidence,reason:submissions.at(-1).reason,hintLevel:0,revealed:true,submissions,...(selfChecks===undefined?{}:{selfChecks})};
    return {revision,mutationId,run,writing:''};};
  const save=(...args)=>f.student(`/learning/runs/${r.id}/save`,body(...args.slice(0,4)),args[4]);
  await save(0,'unknown',[sub('one','처음 쓴 설명')],{missing:{covers:'yes'}},400);
  await save(0,'bad-answer',[sub('one','처음 쓴 설명')],{one:{covers:'maybe'}},400);
  await save(0,'bad-shape',[sub('one','처음 쓴 설명')],{one:'yes'},400);
  const first=await save(0,'first',[sub('one','처음 쓴 설명')],{one:{covers:'notyet',score:5}});
  assert.deepEqual(first.run.responses[q.id].selfChecks,{one:{covers:'notyet'}});
  assert.equal(first.run.responses[q.id].submissions[0].selfChecks,undefined);
  // The answer to the latest submission may still change, and a save without the record keeps it.
  assert.deepEqual((await save(1,'change',[sub('one','처음 쓴 설명')],{one:{covers:'yes',faithful:'notyet'}})).run.responses[q.id].selfChecks,{one:{covers:'yes',faithful:'notyet'}});
  assert.deepEqual((await save(2,'silent',[sub('one','처음 쓴 설명')],undefined)).run.responses[q.id].selfChecks,{one:{covers:'yes',faithful:'notyet'}});
  // After a revision the earlier answers are kept as first given; the new submission gets its own.
  const revised=await save(3,'revised',[sub('one','처음 쓴 설명'),sub('two','물은 것을 모두 넣어 고친 설명')],{one:{covers:'notyet',faithful:'yes'},two:{covers:'yes',faithful:'yes'}});
  assert.deepEqual(revised.run.responses[q.id].selfChecks,{one:{covers:'yes',faithful:'notyet'},two:{covers:'yes',faithful:'yes'}});
  assert.equal(revised.run.responses[q.id].submissions[0].reason,'처음 쓴 설명');
  const row=(await f.teacher(`/learning/runs/${r.id}`)).report.rows[1];
  assert.deepEqual(row.selfChecks,revised.run.responses[q.id].selfChecks);
  assert.deepEqual((await f.teacher(`/learning/runs/${r.id}`)).report.rows[0].selfChecks,{});
});

test('four-step records read the same saved work for teacher, learner and guardian, and the optional rubric stays with the review',async t=>{
  const f=await fixture(t);await approve(f);const {assignment}=await f.create();
  const r=await f.student(`/learning/assignments/${assignment.id}/start`,{}),qs=r.lesson.questions;
  const run=structuredClone(r.run);run.phase='questions';run.modelLog={reviews:2};
  for(const [i,q] of qs.entries()){
    const choice=q.responseKind==='explanation'?null:q.answer;
    const sub=id=>({id,choice,evidence:q.evidence,reason:'근거를 이어 쓴 설명 '+id,hintLevel:0,...(i===2?{why:{[q.evidence[0]]:'여기에서 알 수 있다'}}:{})});
    const submissions=i===3?[sub('a'+i),sub('b'+i)]:[sub('a'+i)];
    run.responses[q.id]={choice,evidence:q.evidence,reason:submissions.at(-1).reason,hintLevel:0,revealed:false,submissions,
      ...(i===3?{selfChecks:{['a'+i]:{covers:'notyet',faithful:'yes'},['b'+i]:{covers:'yes',faithful:'yes'}}}:{})};
  }
  const saved=await f.student(`/learning/runs/${r.id}/save`,{revision:0,mutationId:'all',run,writing:'오늘 배운 것을 내 말로 쓴 글'});
  await f.student(`/learning/runs/${r.id}/submit`,{revision:saved.revision});
  const reviews=Object.fromEntries(qs.map(q=>[q.id,{outcome:'success',note:'근거와 설명이 이어졌습니다.'}]));
  // The rubric is optional; a malformed one is refused and nothing is saved.
  await f.teacher(`/learning/runs/${r.id}/review`,{revision:2,reviews:{...reviews,[qs[2].id]:{...reviews[qs[2].id],rubric:[3,0,0,0]}},note:'종합 의견'},400);
  await f.teacher(`/learning/runs/${r.id}/review`,{revision:2,reviews:{...reviews,[qs[2].id]:{...reviews[qs[2].id],rubric:[2,1]}},note:'종합 의견'},400);
  const scored={...reviews,[qs[2].id]:{...reviews[qs[2].id],rubric:[2,1,2,1]}};
  const draft=await f.teacher(`/learning/runs/${r.id}/review`,{revision:2,reviews:scored,note:'종합 의견'});
  assert.deepEqual(draft.report.rows[2].review.rubric,[2,1,2,1]);
  assert.equal(draft.report.rows[0].review.rubric,undefined);
  const published=await f.teacher(`/learning/runs/${r.id}/review`,{revision:draft.revision,reviews:scored,note:'종합 의견',publish:true});
  const cell=(moves,move)=>moves.find(c=>c.move===move);
  // Teacher dashboard: every submitted question, with the two process counts that are never scores.
  const teacher=(await f.teacher('/overview')).teacher;
  assert.deepEqual(cell(teacher.moves,'notice'),{move:'notice',alone:3,helped:2,none:0,total:5});
  assert.deepEqual(cell(teacher.moves,'connect'),{move:'connect',alone:1,helped:0,none:4,total:5});
  assert.deepEqual(cell(teacher.moves,'judge'),{move:'judge',alone:1,helped:0,none:4,total:5,revised:1});
  assert.deepEqual(cell(teacher.moves,'express'),{move:'express',alone:2,helped:3,none:0,total:5,pending:0,again:0});
  assert.deepEqual(teacher.process,{modelReview:2,revisedAfterSelfCheck:1});
  // The learner reads the same four cells; the guardian gets only the two counts, from the released snapshot.
  const own=await f.student('/overview'),guardian=await f.parent('/overview');
  assert.deepEqual(own.family[0].moves,teacher.moves);
  assert.deepEqual(guardian.family[0].moves,teacher.moves.map(({move,alone,helped})=>({move,alone,helped})));
  assert.ok(!JSON.stringify(guardian).includes('modelReviews')&&!JSON.stringify(own).includes('modelReviews'));
  // Changing only the rubric after release is a change the teacher must republish.
  const queue=()=>f.teacher('/review-queue',{kind:'reading'});
  assert.deepEqual((await queue()).items,[]);
  await f.teacher(`/learning/runs/${r.id}/review`,{revision:published.revision,reviews:{...scored,[qs[2].id]:{...scored[qs[2].id],rubric:[2,2,2,2]}},note:'종합 의견'});
  assert.equal((await queue()).items[0].stage,'reading_republish');
  assert.deepEqual((await f.parent(`/learning/runs/${r.id}`)).report.rows[2].review.rubric,[2,1,2,1]);
});

test('queued later hints do not rewrite the hint level of the first response',async t=>{
  const f=await fixture(t);await approve(f);const {assignment}=await f.create();
  const r=await f.student(`/learning/assignments/${assignment.id}/start`,{}),q=r.lesson.questions[0],run=structuredClone(r.run);
  const choice=q.responseKind==='explanation'?null:q.answer;
  run.responses[q.id]={choice,evidence:q.evidence,reason:'도움 후 고친 설명',hintLevel:3,revealed:false,submissions:[
    {id:'offline-first',choice,evidence:q.evidence,reason:'도움 전 첫 설명',hintLevel:0},
    {id:'offline-second',choice,evidence:q.evidence,reason:'도움 후 고친 설명',hintLevel:3},
  ]};
  const saved=await f.student(`/learning/runs/${r.id}/save`,{revision:0,mutationId:'queued',run,writing:'기기에서 작성한 설명'});
  assert.equal(saved.run.responses[q.id].submissions[0].hintLevel,0);
  assert.equal(saved.run.responses[q.id].submissions[1].hintLevel,3);
  assert.equal(saved.run.responses[q.id].hintLevel,3);
});


test('late work stays recoverable and teacher deadline extension restores submission eligibility', async t => {
  const f=await fixture(t);await approve(f);const {assignment}=await f.create();
  const r=await f.student(`/learning/assignments/${assignment.id}/start`,{});
  f.setTime(assignment.dueAt+1000);
  await f.student('/login',{username:'student',password});
  await f.teacher('/login',{username:'teacher',password});
  await f.student(`/learning/runs/${r.id}/submit`,{revision:0},409);
  await f.student(`/learning/assignments/${assignment.id}/extend`,{dueAt:assignment.dueAt+86400000,reason:'학생 연장 요청'},403);
  const updated=await f.teacher(`/learning/assignments/${assignment.id}/extend`,{dueAt:assignment.dueAt+86400000,reason:'추가 읽기 시간 제공'});
  assert.equal(updated.assignment.dueAt,assignment.dueAt+86400000);
  assert.equal((await f.student(`/learning/runs/${r.id}`)).id,r.id);
  await f.student(`/learning/runs/${r.id}/submit`,{revision:0},400); // eligible again, but incomplete activities still block submission
});

test('assignment, approval, learner draft and revision survive SQLite service restart', async t => {
  const {mkdtemp,rm}=await import('node:fs/promises');const {join,resolve}=await import('node:path');const {tmpdir}=await import('node:os');
  const dir=await mkdtemp(join(tmpdir(),'readx-learning-test-'));
  if (!resolve(dir).startsWith(resolve(tmpdir()))) throw Error('Unexpected temporary directory');
  let reopened;
  t.after(async()=>{ if(reopened){await new Promise(r=>reopened.server.close(r));reopened.service.close();} await rm(dir,{recursive:true,force:true});});
  const dbPath=join(dir,'learning.sqlite');const f=await fixture(t,{dbPath});await approve(f);const {assignment}=await f.create();
  const r=await f.student(`/learning/assignments/${assignment.id}/start`,{});
  await f.student(`/learning/runs/${r.id}/save`,{revision:0,mutationId:'persist',run:r.run,writing:'서버 재시작 후에도 보존할 초안'});
  await f.stop();
  const service=createExamService({privacyMode: 'synthetic',dbPath,timer:false});const server=createServer(service.handler);await new Promise(r=>server.listen(0,'127.0.0.1',r));
  reopened={server,service};
  const origin=`http://127.0.0.1:${server.address().port}`;
  const login=await fetch(origin+'/api/exam/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({username:'student',password})});
  assert.equal(login.status,200);const cookie=login.headers.get('set-cookie').split(';')[0];
  const restored=await (await fetch(origin+`/api/exam/learning/runs/${r.id}`,{headers:{Cookie:cookie}})).json();
  assert.equal(restored.writing,'서버 재시작 후에도 보존할 초안');assert.equal(restored.revision,1);assert.equal(restored.assignment.id,assignment.id);
});
