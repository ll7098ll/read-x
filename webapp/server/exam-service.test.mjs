import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import {randomUUID} from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { createExamService, scoreAttempt } from './exam-service.mjs';
import { exam, allItems, publicForm, transfers, validateContent } from './content/g5-01.mjs';
import {examConditions} from '../shared/exam-support.mjs';
import {createLocalExamClient} from '../shared/local-exam-client.mjs';

const password = 'Integration-Test-2026';
async function fixture(t, options = {}) {
  let time = Date.UTC(2026, 9, 24, 1);
  const service = createExamService({privacyMode: 'synthetic', dbPath: ':memory:', now: () => time, timer: false, ...options });
  const server = createServer(service.handler);
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  t.after(async () => { await new Promise(r => server.close(r)); service.close(); });
  const origin = `http://127.0.0.1:${server.address().port}`;
  const client = () => {
    let cookie = '';
    return async (path, body, expected = 200, extra = {}) => {
      const response = await fetch(`${origin}/api/exam${path}`, { method: body === undefined ? 'GET' : 'POST', headers: { 'Content-Type': 'application/json', Cookie: cookie, Origin: origin, ...extra }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
      if (response.headers.get('set-cookie')) cookie = response.headers.get('set-cookie').split(';')[0];
      const result = await response.json();
      assert.equal(response.status, expected, `${path}: ${JSON.stringify(result)}`); return result;
    };
  };
  const teacher = client(); await teacher('/setup', { name: '검증 교사', username: 'teacher', password, className: '초5 검증반' });
  const one = await teacher('/roster', { student: { name: '학생 하나', username: 'student1', password }, parent: { name: '보호자 하나', username: 'parent1', password } });
  const two = await teacher('/roster', { student: { name: '학생 둘', username: 'student2', password }, parent: { name: '보호자 둘', username: 'parent2', password } });
  const student1 = client(), student2 = client(), parent1 = client(), parent2 = client();
  await student1('/login', { username: 'student1', password }); await student2('/login', { username: 'student2', password });
  await parent1('/login', { username: 'parent1', password }); await parent2('/login', { username: 'parent2', password });
  const assigned = await teacher('/assignments', { title: '초5 통합 검증', opensAt: time - 60000, closesAt: time + 3600000, studentIds: [one.student.id, two.student.id] });
  return { teacher, student1, student2, parent1, parent2, client, one, two, assignment: assigned.assignment, setTime: value => { time = value; }, now: () => time };
}

test('content has 24 original items, 12/8/4 coverage, valid evidence and complete option rationales', () => {
  validateContent();
  assert.deepEqual(exam.passages.map(p => p.questions.length), [4, 4, 4, 4, 4, 4]);
  const items = allItems();
  assert.deepEqual(['독서', '문학', '언어·매체'].map(d => items.filter(q => q.domain === d).length), [12, 8, 4]);
  assert.deepEqual(items.map(q => q.answer), [2, 1, 3, 4, 0, 2, 3, 1, 0, 4, 2, 1, 3, 0, 2, 4, 1, 3, 2, 0, 4, 1, 3, 0]);
  for (const p of exam.passages) assert.ok(p.paragraphs.reduce((n, p) => n + p.text.length, 0) > 110);
  assert.equal(transfers.length, 6);
  const serialized = JSON.stringify(publicForm());
  for (const name of ['"answer":', '"reasons":', '"evidence":', '"explanation":']) assert.ok(!serialized.includes(name), name);
  const result = scoreAttempt({ answers: { 'g5-01-q1': 2 }, startedAt: 0, submittedAt: 1000 }, exam);
  assert.equal(result.percent, 4.2); assert.equal(result.unanswered, 23); assert.equal(result.wrong, 0);
});

test('pre-start exam changes are revision-checked, notify current students and preserve cancelled and started records',async t=>{
 const f=await fixture(t),base='/assignments/'+f.assignment.id;
 const original=(await f.student1('/notifications')).items.find(n=>n.kind==='exam_assignment');
 const mutation={revision:0,requestId:randomUUID(),confirmed:true};
 const edit={...mutation,classId:f.one.student.classId,studentIds:[f.one.student.id],
  title:'일정 수정 검증',opensAt:f.now()-2000,closesAt:f.now()+7200000};
 await f.student1(base+'/reschedule',edit,403);
 await f.parent1(base+'/cancel',mutation,403);
 await f.teacher(base+'/reschedule',{...edit,closesAt:f.now()-1},400);
 await f.teacher(base+'/reschedule',{...edit,studentIds:[f.one.student.id,{}]},400);
 const changed=(await f.teacher(base+'/reschedule',edit)).assignment;
 assert.deepEqual([changed.title,changed.scheduleRevision,changed.closesAt],[edit.title,1,edit.closesAt]);
 assert.equal((await f.teacher(base+'/reschedule',edit)).assignment.scheduleRevision,1);
 await f.teacher(base+'/reschedule',{...edit,title:'같은 번호로 변경'},409);
 await f.teacher(base+'/cancel',{...mutation,requestId:randomUUID()},409);
 assert.ok(!(await f.student2('/dashboard')).assignments.some(a=>a.id===changed.id));
 assert.ok(!(await f.student2('/notifications')).items.some(n=>n.title===edit.title));
 assert.ok(!(await f.parent1('/notifications')).items.some(n=>n.kind==='exam_rescheduled'));
 const notice=(await f.student1('/notifications')).items.find(n=>n.kind==='exam_rescheduled');
 assert.equal(notice.title,edit.title);assert.notEqual(notice.id,original.id);
 await f.student1('/notifications/read',{ids:[original.id]},404);
 await f.student1(base+'/start',{},409);
 const {attempt}=await f.student1(base+'/start',{scheduleRevision:1});
 assert.equal((await f.student1(base+'/start',{})).attempt.id,attempt.id);
 assert.equal((await f.teacher('/dashboard')).assignments.find(a=>a.id===changed.id).canChangeSchedule,false);
 await f.teacher(base+'/reschedule',{...edit,revision:1,requestId:randomUUID(),title:'응시 중 변경'},409);
 await f.teacher(base+'/cancel',{...mutation,revision:1,requestId:randomUUID()},409);
 assert.equal((await f.student1('/attempts/'+attempt.id)).attempt.deadlineAt,attempt.deadlineAt);
 await f.student1('/attempts/'+attempt.id+'/submit',{});
 await f.teacher(base+'/release',{},409);
 assert.ok((await f.teacher(base+'/release',{scheduleRevision:1})).assignment.studentPublishedAt);

 const upcoming=(await f.teacher('/assignments',{title:'취소 검증 회차',studentIds:[f.one.student.id],
  opensAt:f.now()-1000,closesAt:f.now()+3600000})).assignment;
 const cancel={...mutation,requestId:randomUUID()},root='/assignments/'+upcoming.id;
 assert.ok((await f.teacher(root+'/cancel',cancel)).assignment.cancelledAt);
 assert.equal((await f.teacher(root+'/cancel',cancel)).assignment.scheduleRevision,1);
 await f.student1(root+'/start',{scheduleRevision:1},409);
 await f.teacher(root+'/release',{},409);
 assert.ok(!(await f.student1('/dashboard')).assignments.some(a=>a.id===upcoming.id));
 assert.ok(!(await f.parent1('/overview')).records.some(a=>a.assignmentId===upcoming.id));
 const cancelled=(await f.student1('/notifications')).items.filter(n=>n.title===upcoming.title);
 assert.deepEqual(cancelled.map(n=>n.kind),['exam_cancelled']);
 const reviews=(await f.teacher('/audit/query',{})).entries.filter(e=>e.review?.operation?.startsWith('assignment.'));
 assert.equal(reviews.filter(e=>e.review.operation==='assignment.reschedule').length,1);
 assert.equal(reviews.filter(e=>e.review.operation==='assignment.cancel').length,1);
});

test('teacher assignment → two students → item statistics → parent release → remediation', async t => {
  const f = await fixture(t);
  const a1 = (await f.student1(`/assignments/${f.assignment.id}/start`, {})).attempt;
  const a2 = (await f.student2(`/assignments/${f.assignment.id}/start`, {})).attempt;
  assert.equal((await f.student1(`/assignments/${f.assignment.id}/start`, {})).attempt.id, a1.id, 'start is idempotent');
  const before = await f.student1(`/attempts/${a1.id}`);
  assert.equal(before.report, null); assert.ok(!JSON.stringify(before.form).includes('"answer":'));
  await f.student1('/form', undefined, 403);
  await f.student1(`/attempts/${a2.id}`, undefined, 404);
  await f.parent1(`/attempts/${a1.id}`, undefined, 404);
  await f.teacher(`/assignments/${f.assignment.id}/release`, {}, 409);
  await f.student1(`/attempts/${a1.id}/answers`, { changes: [{ id: 'g5-01-q1', choice: 0, seq: 1 }] });
  const changed = await f.student1(`/attempts/${a1.id}/answers`, { changes: [{ id: 'g5-01-q1', choice: 2, seq: 2 }] });
  assert.equal(changed.answers['g5-01-q1'], 2);
  const stale = await f.student1(`/attempts/${a1.id}/answers`, { changes: [{ id: 'g5-01-q1', choice: 0, seq: 1 }] });
  assert.equal(stale.answers['g5-01-q1'], 2, 'stale write cannot overwrite');
  await f.student1(`/attempts/${a1.id}/answers`, { changes: allItems().slice(1).map(q => ({ id: q.id, choice: q.number === 3 ? 0 : q.answer, seq: 1 })), flags: ['g5-01-q3'] });
  await f.student2(`/attempts/${a2.id}/answers`, { changes: [{ id: 'g5-01-q1', choice: 1, seq: 1 }] });
  await f.student1(`/attempts/${a1.id}/submit`, {}); await f.student1(`/attempts/${a1.id}/submit`, {});
  await f.student2(`/attempts/${a2.id}/submit`, {});
  await f.student1(`/attempts/${a1.id}/answers`, { changes: [] }, 409);
  assert.equal((await f.student1(`/attempts/${a1.id}`)).report, null, 'submitted result still private');
  const stats = await f.teacher(`/assignments/${f.assignment.id}/statistics`);
  assert.equal(stats.count, 2); assert.equal(stats.rows[0].correct, 1);
  assert.equal(stats.rows[2].unanswered.length, 1);
  assert.equal(stats.rows[2].choices.reduce((n, c) => n + c.count, 0) + stats.rows[2].unanswered.length, 2);
  await f.teacher(`/assignments/${f.assignment.id}/release`, {});
  const studentReport = await f.student1(`/attempts/${a1.id}`);
  assert.equal(studentReport.report.correct, 23); assert.equal(studentReport.report.percent, 95.8);
  assert.equal((await f.student2(`/attempts/${a2.id}`)).report.percent, 0);
  await f.teacher(`/attempts/${a1.id}/review`, { note: '3번의 상태 확인 순서를 다시 살펴봅시다.', publish: true });
  const parentReport = await f.parent1(`/attempts/${a1.id}`);
  assert.deepEqual(parentReport.report, studentReport.report);
  await f.parent2(`/attempts/${a1.id}`, undefined, 404);
  assert.deepEqual((await f.parent1('/dashboard')).assignments[0].studentIds, [f.one.student.id]);
  await f.teacher(`/attempts/${a1.id}/review`, { note: '아직 공개하지 않은 의견' });
  assert.equal((await f.parent1(`/attempts/${a1.id}`)).attempt.note, '3번의 상태 확인 순서를 다시 살펴봅시다.');
  const fu = (await f.teacher(`/attempts/${a1.id}/followups`, { questionId: 'g5-01-q3' })).followup;
  assert.equal((await f.student1(`/attempts/${a1.id}`)).followups[0].transfer, undefined);
  await f.student2(`/followups/${fu.id}/review`, { reflection: '다른 학생' }, 404);
  await f.student1(`/followups/${fu.id}/complete`, { choice: 0, evidence: '근거' }, 409);
  await f.student1(`/followups/${fu.id}/review`, { reflection: '예약보다 책 상태를 먼저 확인해야 한다.' });
  await f.student1(`/followups/${fu.id}/complete`, { choice: 0, evidence: '바람이 빠진 공은 먼저 점검함에 넣는다.' });
  const finished = await f.parent1(`/attempts/${a1.id}`);
  assert.equal(finished.followups[0].result.correct, true); assert.equal(finished.followups[0].fresh, true);
  assert.equal(finished.report.percent, 95.8, 'followup never changes exam score');
  await f.student1(`/followups/${fu.id}/feedback`, { outcome: 'supported', comment: '학생의 자기 승인' }, 403);
  await f.teacher(`/followups/${fu.id}/feedback`, { outcome: 'supported', comment: '우선 적용할 조건을 본문에서 정확히 찾았습니다.' });
  assert.equal((await f.parent1(`/attempts/${a1.id}`)).followups[0].teacherReview.outcome, 'supported');
  assert.equal((await f.student1(`/attempts/${a1.id}`)).followups[0].teacherReview.teacherName, '검증 교사');
  const repeated = (await f.teacher(`/attempts/${a1.id}/followups`, { questionId: 'g5-01-q4' })).followup;
  await f.student1(`/followups/${repeated.id}/review`, { reflection: '같은 글로 추가 연습한다.' });
  assert.equal((await f.student1(`/attempts/${a1.id}`)).followups[1].fresh, false);
  await f.teacher(`/attempts/${a1.id}/review`, { note: '공개 회수', revoke: true });
  await f.parent1(`/attempts/${a1.id}`, undefined, 404);
});

test('guardian report review rejects stale saves, publication and revocation across same-time mutations and grading changes',async t=>{
  const f=await fixture(t), base='/assignments/'+f.assignment.id;
  const {attempt}=await f.student1(base+'/start',{});
  const detail='/attempts/'+attempt.id, review=detail+'/review';
  await f.student1(detail+'/submit',{});
  await f.teacher(base+'/release',{});
  const initial=(await f.teacher(detail)).attempt.reviewState;
  assert.ok(initial);
  assert.equal((await f.student1(detail)).attempt.reviewState,undefined);
  const published=await f.teacher(review,{reviewState:initial,note:'가상 첫 의견',publish:true});
  assert.notEqual(published.reviewState,initial);
  const parentView=await f.parent1(detail);
  assert.equal(parentView.attempt.reviewState,undefined);
  assert.equal(parentView.attempt.note,'가상 첫 의견');
  for(const body of [{note:'가상 오래된 초안'}, {note:'가상 오래된 공개',publish:true},{revoke:true}]){
    assert.equal((await f.teacher(review,{...body,reviewState:initial},409)).code,'EXAM_GUARDIAN_REVIEW_CHANGED');
  }
  assert.equal((await f.parent1(detail)).attempt.note,'가상 첫 의견');
  await f.teacher(review,{reviewState:published.reviewState,publish:true,revoke:true,note:'가상 모순'},400);
  const saved=await f.teacher(review,{reviewState:published.reviewState,note:'가상 최신 지도 의견'});
  assert.notEqual(saved.reviewState,published.reviewState);
  assert.equal((await f.teacher(detail)).attempt.reviewState,saved.reviewState);
  await f.teacher(review,{reviewState:published.reviewState,revoke:true},409);
  assert.equal((await f.parent1(detail)).attempt.note,'가상 첫 의견');
  const revoked=await f.teacher(review,{reviewState:saved.reviewState,note:'저장하지 않은 로컬 초안',revoke:true});
  await f.parent1(detail,undefined,404);
  assert.equal((await f.teacher(detail)).attempt.note,'가상 최신 지도 의견');
  assert.notEqual(revoked.reviewState,saved.reviewState);
  const correction={version:1,reference:'QA-GUARDIAN-FENCE',notice:'가상 문항 재검토',
    changes:[{questionId:'g5-01-q1',kind:'void',explanation:'가상 편집 검토에서 제외했습니다.'}]};
  const preview=await f.teacher(base+'/grading-preview',correction);
  await f.teacher(base+'/grading',{...correction,previewHash:preview.previewHash,confirmed:true,currentPassword:password});
  assert.equal((await f.teacher(review,{reviewState:revoked.reviewState,note:'정정 전 공개',publish:true},409)).code,'EXAM_GUARDIAN_REVIEW_CHANGED');
  assert.equal((await f.teacher(detail)).attempt.note,'가상 최신 지도 의견');
  const current=(await f.teacher(detail)).attempt.reviewState;
  await f.teacher(review,{reviewState:current,note:'가상 정정 후 의견',publish:true});
  assert.equal((await f.parent1(detail)).report.version,2);
  assert.equal((await f.parent1(detail)).attempt.note,'가상 정정 후 의견');
});

test('teacher review queue binds exam release to current submissions and tracks guardian publication separately',async t=>{
  const f=await fixture(t),path=`/assignments/${f.assignment.id}`;
  assert.deepEqual((await f.teacher('/review-queue',{})).items,[]);
  await f.student1('/review-queue',{},403);
  await f.parent1('/review-queue',{},403);
  await f.teacher('/review-queue',{classId:'different-class'},404);
  const first=(await f.student1(path+'/start',{})).attempt;
  await f.student1(`/attempts/${first.id}/submit`,{});
  const load=()=>f.teacher('/review-queue',{kind:'exam'});
  const [entry]=(await load()).items;
  assert.equal(entry.stage,'exam_release');
  assert.equal(entry.target,`#/teacher/exams/${first.id}`);
  assert.deepEqual([entry.release.submitted,entry.release.inProgress,entry.release.unstarted],[1,0,1]);
  assert.deepEqual((await f.teacher('/review-queue',{kind:'reading'})).items,[]);
  const second=(await f.student2(path+'/start',{})).attempt;
  await f.teacher(path+'/release',{reviewQueueHash:entry.release.hash},409);
  const [running]=(await load()).items;
  assert.equal(running.release.inProgress,1);
  await f.teacher(path+'/release',{reviewQueueHash:running.release.hash},409);
  await f.student2(`/attempts/${second.id}/submit`,{});
  const [ready]=(await load()).items;
  await f.teacher(path+'/release',{reviewQueueHash:ready.release.hash});
  assert.ok((await load()).items.every(item=>item.stage==='exam_guardian'));
  await f.parent1(`/attempts/${first.id}`,undefined,404);
  await f.teacher(`/attempts/${first.id}/review`,{note:'첫 지도 의견',publish:true});
  assert.equal((await load()).items.length,1);
  await f.teacher(`/attempts/${first.id}/review`,{note:'수정한 지도 의견'});
  const revised=(await load()).items.find(item=>item.recordId===first.id);
  assert.equal(revised.stage,'exam_republish');
  assert.ok(!JSON.stringify(revised).includes('수정한 지도 의견'));
  assert.equal((await f.parent1(`/attempts/${first.id}`)).attempt.note,'첫 지도 의견');
  await f.teacher(`/attempts/${first.id}/review`,{note:'수정한 지도 의견',publish:true});
  assert.equal((await load()).items.length,1);
});

const expectedAnswers=(choices={})=>Object.fromEntries(allItems().map(q=>[q.id,choices[q.id]??null]));

test('students request exam operations help and only coded staff replies can reach the requesting student',async t=>{
 const f=await fixture(t);
 const {attempt}=await f.student1(`/assignments/${f.assignment.id}/start`,{});
 const activity={kind:'exam',recordId:attempt.id};
 const body={...activity,topic:'operation',requestId:randomUUID()};
 assert.equal((await f.student1('/assistance/activity',activity)).canRequest,true);
 await f.student2('/assistance/request',body,404);
 await f.parent1('/assistance/activity',activity,403);
 await f.teacher('/assistance/request',body,403);
 const first=(await f.student1('/assistance/request',body)).request;
 assert.deepEqual((await f.student1('/assistance/request',body)).request,first);
 assert.deepEqual((await f.student1('/assistance/request',{...body,requestId:randomUUID()})).request,first);
 assert.equal(first.nonce,undefined);
 const [waiting]=(await f.teacher('/review-queue',{})).items;
 assert.equal(waiting.stage,'help_exam');
 assert.equal(waiting.help.id,first.id);
 await f.teacher('/assistance/reply',{id:first.id,revision:0,reply:'guidance',note:'금지된 안내'},400);
 await f.teacher('/assistance/reply',{id:first.id,revision:0,reply:'continue',note:'금지된 자유 입력'},400);
 await f.teacher('/assistance/reply',{id:first.id,revision:1,reply:'continue'},409);
 const reply={id:first.id,revision:0,reply:'continue'};
 assert.equal((await f.teacher('/assistance/reply',reply)).request.status,'answered');
 assert.equal((await f.teacher('/assistance/reply',reply)).request.revision,1);
 await f.student1('/assistance/cancel',{id:first.id,revision:0},409);
 assert.deepEqual((await f.teacher('/review-queue',{})).items,[]);
 assert.equal((await f.student1('/notifications')).items.find(item=>item.kind==='exam_help').target,`#/student/exams/${attempt.id}?help=1`);
 assert.ok(!(await f.parent1('/notifications')).items.some(item=>item.kind==='exam_help'));
 assert.equal((await f.student1('/assistance/activity',activity)).requests[0].reply,'continue');
 assert.equal((await f.student1(`/attempts/${attempt.id}`)).attempt.deadlineAt,attempt.deadlineAt);
 const second=(await f.student1('/assistance/request',{...body,requestId:randomUUID()})).request;
 assert.notEqual(second.id,first.id);
 await f.student1('/assistance/cancel',{id:second.id,revision:0});
 await f.student1('/assistance/cancel',{id:second.id,revision:0});
 await f.student1(`/attempts/${attempt.id}/submit`,{});
 await f.student1('/assistance/request',{...body,requestId:randomUUID()},409);
 assert.equal((await f.student1('/assistance/activity',activity)).requests.length,2);
});

test('final submission saves pending choices and flags atomically and repeated receipts preserve the original outcome',async t=>{
  const f=await fixture(t),a=(await f.student1(`/assignments/${f.assignment.id}/start`,{})).attempt;
  const path='/attempts/'+a.id,id='g5-01-q1';
  const body={changes:[{id,choice:2,seq:1}],expectedAnswers:expectedAnswers({[id]:2}),flags:[id]};
  await f.student2(path+'/submit',body,404);
  await f.student1(path+'/submit',{...body,flags:['invalid']},400);
  assert.deepEqual((await f.student1(path)).attempt.answers,{});
  const first=await f.student1(path+'/submit',body);
  assert.equal(first.answersAccepted,true);
  assert.equal(first.attempt.status,'submitted');
  f.setTime(f.now()+1000);
  assert.deepEqual(await f.student1(path+'/submit',body),first);
  const different=await f.student1(path+'/submit',{changes:[{id,choice:1,seq:2}],expectedAnswers:expectedAnswers({[id]:1})});
  assert.equal(different.answersAccepted,false);
  assert.equal(different.attempt.submittedAt,first.attempt.submittedAt);
  const detail=await f.student1(path);
  assert.deepEqual(detail.attempt.answers,{[id]:2});
  assert.deepEqual(detail.attempt.flags,[id]);
});

test('conflicting answers roll back the final request and the authoritative deadline rejects unreceived edits',async t=>{
  const f=await fixture(t),a=(await f.student1(`/assignments/${f.assignment.id}/start`,{})).attempt;
  const path='/attempts/'+a.id,id='g5-01-q1',other='g5-01-q2';
  await f.student1(path+'/answers',{changes:[{id,choice:2,seq:1}]});
  const stale={changes:[{id,choice:1,seq:1},{id:other,choice:0,seq:1}],expectedAnswers:expectedAnswers({[id]:1,[other]:0})};
  assert.equal((await f.student1(path+'/submit',stale,409)).code,'ANSWER_STATE_CHANGED');
  const current=(await f.student1(path)).attempt;
  assert.equal(current.status,'in_progress');
  assert.deepEqual(current.answers,{[id]:2});
  assert.deepEqual(current.itemSeq,{[id]:1});
  f.setTime(a.deadlineAt);
  const closed=await f.student1(path+'/submit',{changes:[{id:other,choice:0,seq:1}],expectedAnswers:expectedAnswers({[id]:2,[other]:0})});
  assert.equal(closed.answersAccepted,false);
  assert.equal(closed.attempt.status,'auto_submitted');
  assert.equal(closed.attempt.submittedAt,a.deadlineAt);
  assert.deepEqual((await f.student1(path)).attempt.answers,{[id]:2});
  assert.equal((await f.student1(path+'/submit',{changes:[],expectedAnswers:expectedAnswers({[id]:2})})).answersAccepted,true);
});

test('browser-local demo uses atomic final submission and replay receipts',async()=>{
  const entries=new Map(),client=createLocalExamClient({storage:{getItem:key=>entries.get(key),setItem:(key,value)=>entries.set(key,value)},now:()=>Date.UTC(2026,10,19)});
  const dashboard=await client('/dashboard');
  // 체험에는 학년마다 한 회차가 배정된다. 이 검사는 초5 1회로 한다.
  const {attempt}=await client(`/assignments/${dashboard.assignments.find(a=>a.formId==='g5-01').id}/start`,{});
  const id='g5-01-q1',path='/attempts/'+attempt.id+'/submit';
  const request={changes:[{id,choice:2,seq:1}],expectedAnswers:expectedAnswers({[id]:2})};
  const receipt=await client(path,request);
  assert.equal(receipt.answersAccepted,true);
  assert.deepEqual(await client(path,request),receipt);
});

test('approved grading revisions synchronize learner, guardian, print, item counts and overview without changing answers',async t=>{
  const f=await fixture(t), base='/assignments/'+f.assignment.id;
  const review='/grading-preview', apply='/grading';
  const {attempt:a}=await f.student1(base+'/start',{});
  const detail='/attempts/'+a.id;
  await f.student1(detail+'/answers',{changes:[{id:'g5-01-q1',choice:1,seq:1}]});
  await f.student1(detail+'/submit',{});
  const changes=[
    {questionId:'g5-01-q1',kind:'answers',answers:[2,1],explanation:'두 보기의 표현 모두 본문의 순서를 정확하게 나타냅니다.'},
    {questionId:'g5-01-q2',kind:'void',explanation:'제시 조건을 다시 확인해야 하므로 이 문항을 제외합니다.'}
  ];
  const proposal={version:1,notice:'1번의 복수 정답을 인정하고 2번을 채점에서 제외합니다.',reference:'EXAM-REVIEW-01',changes};
  await f.teacher(base+review,proposal,409);
  await f.teacher(base+'/release',{});
  const before=await f.student1(detail);
  assert.equal(before.report.percent,0);
  await f.teacher(detail+'/review',{note:'시험 지도 의견',publish:true});
  for(const recipient of [f.student1,f.parent1]){
    const original=(await recipient('/notifications')).items.find(n=>n.kind==='exam_result');
    await recipient('/notifications/read',{ids:[original.id]});
    assert.equal((await recipient('/notifications')).unread,0);
  }
  await f.student1(base+apply,undefined,403);
  await f.parent1(base+review,proposal,403);
  const colleague=f.client();
  await f.teacher('/org/teachers',{name:'담당 교사',username:'colleague',password,classIds:[f.one.student.classId]});
  await colleague('/login',{username:'colleague',password});
  await colleague(base+apply,undefined,403);

  const p=await f.teacher(base+review,proposal);
  assert.deepEqual(p.impact,{submitted:1,percentChanged:1,previouslyScored:24,nextScored:23});
  await f.teacher(base+apply,{...proposal,notice:'미리보기와 다른 안내',previewHash:p.previewHash,confirmed:true,currentPassword:password},409);
  await f.teacher(base+apply,{...proposal,previewHash:p.previewHash,confirmed:true,currentPassword:'wrong'},400);
  assert.equal((await f.student1(detail)).report.version,1);
  await f.teacher(base+apply,{...proposal,previewHash:p.previewHash,confirmed:true,currentPassword:password});
  await f.teacher(base+apply,{...proposal,previewHash:p.previewHash,confirmed:true,currentPassword:password},409);

  const report=(await f.student1(detail)).report;
  assert.deepEqual([report.version,report.percent,report.total,report.excluded,report.unanswered],[2,4.3,23,1,22]);
  assert.equal(report.rows[0].choice,1);
  assert.deepEqual(report.rows[0].acceptedAnswers,[1,2]);
  assert.deepEqual(report.rows[0].reasons,[]);
  assert.equal(report.rows[1].outcome,'excluded');
  assert.equal(report.rows[1].answer,null);
  assert.deepEqual((await f.parent1(detail)).report,report);
  assert.deepEqual((await f.parent1(detail+'/print',{})).report,report);
  await f.parent2(detail,undefined,404);
  let guardianNotice;
  for(const [recipient,role] of [[f.student1,'student'],[f.parent1,'parent']]){
    const inbox=await recipient('/notifications');
    const correction=inbox.items.find(n=>n.kind==='exam_correction');
    assert.equal(inbox.unread,1);
    assert.equal(correction.target,`#/${role}/exams/${a.id}`);
    assert.equal(correction.readAt,null);
    assert.ok(!JSON.stringify(correction).includes(proposal.notice));
    if(role==='parent')guardianNotice=correction;
    else await recipient('/notifications/read',{ids:[correction.id]});
  }
  assert.equal((await f.parent1('/notifications')).unread,1);
  for(const outsider of [f.student2,f.parent2]){
    assert.ok(!(await outsider('/notifications')).items.some(n=>n.kind==='exam_correction'));
    await outsider('/notifications/read',{ids:[guardianNotice.id]},404);
  }
  await f.teacher(detail+'/review',{note:'시험 지도 의견',revoke:true});
  assert.ok(!(await f.parent1('/notifications')).items.some(n=>n.kind==='exam_correction'));
  await f.parent1('/notifications/read',{ids:[guardianNotice.id]},404);
  await f.teacher(detail+'/review',{note:'시험 지도 의견',publish:true});
  assert.ok(!(await f.parent1('/notifications')).items.some(n=>n.kind==='exam_correction'));
  const stats=await f.teacher(base+'/statistics');
  assert.equal(stats.version,2);
  assert.equal(stats.rows[0].correct,1);
  assert.equal(stats.rows[1].correct,null);
  assert.equal(stats.rows[1].unanswered.length,1);
  const overview=await f.parent1('/overview');
  assert.deepEqual(overview.totals.examAccuracy,{numerator:1,denominator:23,percent:4.3});
  assert.equal(overview.records.find(r=>r.kind==='exam').gradingVersion,2);
  await f.teacher(detail+'/followups',{questionId:'g5-01-q2'},409);
  const history=await f.teacher(base+apply);
  assert.deepEqual(history.history[0].changes.map(c=>c.kind),['answers','void']);
  const logs=await f.teacher('/audit/query',{});
  assert.ok(logs.entries.some(e=>e.route==='/assignments/:id/grading'&&e.review?.gradingVersion===2));
});

test('all void rules yield no score; restore uses a new revision and withdrawal requires explicit guardian republication',async t=>{
  const f=await fixture(t), base='/assignments/'+f.assignment.id;
  const {attempt:a}=await f.student1(base+'/start',{});
  const detail='/attempts/'+a.id;
  await f.student1(detail+'/answers',{changes:[{id:'g5-01-q1',choice:2,seq:1}]});
  await f.student1(detail+'/submit',{});
  const {assignment}=await f.teacher(base+'/release',{});
  const {followup}=await f.teacher(detail+'/followups',{questionId:'g5-01-q1'});
  await f.teacher(detail+'/review',{note:'확인한 지도 의견',publish:true});
  const revise=async proposal=>{
    const preview=await f.teacher(base+'/grading-preview',proposal);
    return f.teacher(base+'/grading',{...proposal,previewHash:preview.previewHash,confirmed:true,currentPassword:password});
  };
  await revise({version:1,reference:'EXAM-WITHHOLD-01',notice:'전 문항을 다시 검토합니다.',
    changes:allItems().map(q=>({questionId:q.id,kind:'void',explanation:'이번 채점에서 제외합니다.'}))});
  const previous=(await f.student1('/notifications')).items.find(n=>n.kind==='exam_correction');
  await f.student1('/notifications/read',{ids:[previous.id]});
  const withheld=(await f.parent1(detail)).report;
  assert.equal(withheld.percent,null);
  assert.equal(withheld.total,0);
  assert.equal(withheld.excluded,24);
  assert.equal((await f.parent1('/overview')).totals.examAccuracy.percent,null);
  assert.equal((await f.parent1('/overview')).followups.assigned,0);
  await revise({version:2,reference:'EXAM-RETURN-01',notice:'검토 후 1번을 최초 기준으로 복원합니다.',
    changes:[{questionId:'g5-01-q1',kind:'original'}]});
  assert.equal((await f.student1(detail)).report.percent,100);
  assert.equal((await f.parent1(detail)).report.version,3);
  const corrections=(await f.student1('/notifications')).items.filter(n=>n.kind==='exam_correction');
  assert.equal(corrections.length,1);
  assert.notEqual(corrections[0].id,previous.id);
  assert.equal(corrections[0].readAt,null);
  await f.student1('/notifications/read',{ids:[previous.id]},404);
  const withdraw={publishedAt:assignment.studentPublishedAt,publicationVersion:assignment.publicationVersion,reference:'EXAM-REMOVE-01',confirmed:true,currentPassword:password};
  await f.teacher(base+'/withdraw-results',{...withdraw,publishedAt:assignment.studentPublishedAt-1},409);
  const firstWithdrawal=await f.teacher(base+'/withdraw-results',withdraw);
  assert.equal((await f.student1(detail)).report,null);
  assert.equal((await f.student1('/notifications')).items.length,0);
  assert.equal((await f.parent1('/notifications')).items.length,0);
  await f.student1('/notifications/read',{ids:[corrections[0].id]},404);
  assert.deepEqual((await f.student1('/dashboard')).followups,[]);
  await f.student1('/followups/'+followup.id+'/review',{reflection:'공개 회수 중'},404);
  await f.parent1(detail+'/print',{},404);
  assert.equal((await f.parent1('/overview')).totals.examAccuracy.percent,null);
  await f.student2(base+'/start',{},409);
  const afterWithdrawal=(await f.teacher('/review-queue',{kind:'exam'})).items.find(item=>item.assignmentId===f.assignment.id&&item.release)?.release;
  assert.ok(afterWithdrawal,'withdrawn results are eligible for a fresh review');
  await f.teacher(base+'/release',{},409);
  const stale=await f.teacher(base+'/release',{publicationVersion:0,gradingVersion:3},409);
  assert.equal(stale.code,'EXAM_PUBLICATION_CHANGED');
  await f.teacher(base+'/release',{publicationVersion:firstWithdrawal.assignment.publicationVersion,gradingVersion:2},409);
  assert.equal((await f.student1(detail)).report,null);
  const reissued=await f.teacher(base+'/release',{publicationVersion:firstWithdrawal.assignment.publicationVersion,gradingVersion:3});
  assert.equal((await f.student1(detail)).report.version,3);
  assert.deepEqual((await f.student1('/notifications')).items.map(n=>n.kind),['exam_result']);
  await f.parent1(detail,undefined,404);
  await f.teacher(detail+'/review',{note:'정정 결과 확인',publish:true});
  assert.deepEqual((await f.parent1('/notifications')).items.map(n=>n.kind),['exam_result']);
  await f.teacher(base+'/withdraw-results',withdraw,409);
  assert.equal((await f.parent1(detail)).report.percent,100);
  await f.teacher(base+'/withdraw-results',{...withdraw,publishedAt:reissued.assignment.studentPublishedAt,publicationVersion:reissued.assignment.publicationVersion});
  const current=(await f.teacher('/review-queue',{kind:'exam'})).items.find(item=>item.assignmentId===f.assignment.id&&item.release)?.release;
  assert.ok(current);
  assert.notEqual(current.hash,afterWithdrawal.hash);
  await f.teacher(base+'/release',{reviewQueueHash:afterWithdrawal.hash},409);
  assert.equal((await f.student1(detail)).report,null);
  await f.parent1(detail,undefined,404);
  await f.teacher(base+'/release',{reviewQueueHash:current.hash});
  assert.equal((await f.student1(detail)).report.version,3);
  await f.parent1(detail,undefined,404);
});

test('server deadline, login revocation, invalid writes, origin and permission boundaries', async t => {
  const f = await fixture(t);
  const a = (await f.student1(`/assignments/${f.assignment.id}/start`, {})).attempt;
  await f.student1(`/attempts/${a.id}/answers`, { changes: [{ id: 'g5-01-q1', choice: 5, seq: 1 }] }, 400);
  await f.student1(`/attempts/${a.id}/answers`, { changes: [{ id: 'unknown', choice: 0, seq: 1 }] }, 400);
  await f.student1('/assignments', {}, 403);
  await f.teacher('/roster', { student: { name: '유령', username: 'student3', password }, parent: { name: '중복', username: 'parent1', password } }, 409);
  assert.ok(!(await f.teacher('/dashboard')).users.some(u => u.username === 'student3'), 'failed parent creation rolls back pupil');
  await f.teacher('/assignments', {}, 403, { Origin: 'https://untrusted.example' });
  const other = f.client(); await other('/login', { username: 'student1', password });
  await f.student1('/dashboard', undefined, 401);
  await other(`/attempts/${a.id}/answers`, { changes: [{ id: 'g5-01-q1', choice: 2, seq: 1 }] });
  f.setTime(a.deadlineAt);
  await other(`/attempts/${a.id}/answers`, { changes: [{ id: 'g5-01-q2', choice: 1, seq: 1 }] }, 409);
  const expired = await other(`/attempts/${a.id}`);
  assert.equal(expired.attempt.status, 'auto_submitted'); assert.equal(expired.attempt.submittedAt, a.deadlineAt);
  assert.equal(expired.attempt.answered, 1);
  assert.equal((await f.teacher(`/attempts/${a.id}`)).report.percent, 4.2);
  const anonymous = f.client(); await anonymous('/dashboard', undefined, 401); await anonymous('/setup', {}, 409);
});

test('existing attempts without saved exam support keep unrecorded timing and reading conditions',()=>{
  const conditions=examConditions({startedAt:10,deadlineAt:210});
  assert.equal(conditions.timeLimitSec,null);
  assert.equal(conditions.readingStatus,'unrecorded');
});

test('approved exam support controls the time limit and produces separate reviewed condition groups', async t=>{
  const f=await fixture(t),base='/assignments/'+f.assignment.id,approval=base+'/exam-support';
  const settings={studentId:f.one.student.id,extraMinutes:10,readAloud:true,revision:0,
    currentPassword:password,reference:'SYNTHETIC-EXAM-PLAN-001',confirmed:true};
  await f.student1(approval,settings,403);
  const colleague=f.client();
  await f.teacher('/org/teachers',{name:'가상 담당 교사',username:'exam_colleague',password,classIds:[f.one.student.classId]});
  await colleague('/login',{username:'exam_colleague',password});
  await colleague(approval,settings,403);
  await f.teacher(approval,{...settings,extraMinutes:121},400);
  await f.teacher(approval,{...settings,currentPassword:'invalid'},400);
  assert.equal((await f.teacher(approval,settings)).revision,1);
  await f.teacher(approval,settings,409);
  assert.deepEqual((await f.student1('/dashboard')).assignments[0].support,{extraMinutes:10,readAloud:true});
  const other=(await f.student2('/dashboard')).assignments[0];
  assert.deepEqual(other.support,{extraMinutes:0,readAloud:false});
  assert.equal(other.supportPlans,undefined);
  assert.equal((await f.parent1('/dashboard')).assignments[0].support,undefined);
  assert.equal((await colleague('/dashboard')).assignments[0].supportPlans[0].reference,undefined);

  const supported=(await f.student1(base+'/start',{})).attempt;
  const usual=(await f.student2(base+'/start',{})).attempt;
  const detail='/attempts/'+supported.id;
  assert.equal(supported.deadlineAt-usual.deadlineAt,600_000);
  assert.equal(supported.conditions.timeLimitSec,3300);
  assert.equal(usual.conditions.timeLimitSec,2700);
  assert.equal(supported.conditions.readingStatus,'pending');
  await f.teacher(approval,{...settings,revision:1},409);
  await f.teacher(detail+'/exam-support',{readingDelivered:true,revision:0},409);
  const supervised=await colleague(detail);
  assert.equal(supervised.report,null);
  assert.equal(supervised.form.passages.length,6);
  assert.equal(supervised.form.passages[0].questions[0].answer,undefined);

  f.setTime(usual.deadlineAt);
  assert.equal((await f.student2('/attempts/'+usual.id)).attempt.status,'auto_submitted');
  assert.equal((await f.student1(detail)).attempt.status,'in_progress');
  await f.student1(detail+'/answers',{changes:[{id:'g5-01-q1',choice:2,seq:1}]});
  await f.teacher(base+'/release',{},409);
  f.setTime(supported.deadlineAt);
  assert.equal((await f.student1(detail)).attempt.status,'auto_submitted');
  const stats=await colleague(base+'/statistics');
  assert.equal(stats.totalSubmitted,2);
  assert.equal(stats.groups.length,2);
  const pending=stats.groups.find(g=>g.conditions.readingStatus==='pending');
  const standard=stats.groups.find(g=>g.conditions.readingStatus==='standard');
  assert.equal((await f.teacher(base+'/statistics?condition='+standard.key)).rows[0].correct,0);
  assert.equal((await f.teacher(base+'/statistics?condition='+pending.key)).rows[0].correct,1);
  await f.student1(detail+'/exam-support',{readingDelivered:true,revision:0},403);
  await colleague(detail+'/exam-support',{readingDelivered:true,revision:0});
  await colleague(detail+'/exam-support',{readingDelivered:false,revision:0},409);
  await f.teacher(base+'/statistics?condition='+pending.key,undefined,409);
  assert.equal((await f.teacher(base+'/statistics')).groups.find(g=>g.conditions.readAloud).conditions.readingStatus,'provided');
  const overview=await f.teacher('/overview');
  assert.equal(overview.totals.examAccuracy.percent,null);
  assert.equal(overview.totals.examGroups.length,2);
  const spread=overview.teacher.items[0],q1=spread.questions.find(q=>q.key==='g5-01-q1');
  assert.equal(spread.takers,2);assert.equal(q1.counts[2],1);assert.equal(q1.unanswered,1);assert.ok(q1.counts.length>=4);
  assert.equal(q1.answer,2);
  assert.equal((await f.parent1('/overview')).totals.examGroups.length,0);
  await f.teacher(base+'/release',{});
  await f.teacher(detail+'/review',{note:'가상 지원 기록 확인',publish:true});
  const printed=await f.parent1(detail+'/print',{});
  assert.equal(printed.attempt.conditions.readingStatus,'provided');
  assert.equal(printed.assignment.supportPlans,undefined);
  assert.equal((await f.parent1('/overview')).totals.examGroups.length,1);
  await f.parent2(detail+'/print',{},404);
  const signed=(await f.teacher('/audit/query',{})).entries;
  assert.ok(signed.some(e=>e.route==='/assignments/:id/exam-support'&&e.review?.reference===settings.reference));
});

test('a support approval gives the time available before the shared close',async t=>{
  const f=await fixture(t),base='/assignments/'+f.assignment.id;
  await f.teacher(base+'/exam-support',{studentId:f.one.student.id,extraMinutes:60,readAloud:false,revision:0,
    reference:'SYNTHETIC-LATE-START',confirmed:true,currentPassword:password});
  f.setTime(f.assignment.closesAt-130_000);
  const {attempt}=await f.student1(base+'/start',{});
  assert.equal(attempt.conditions.extraMinutes,60);
  assert.equal(attempt.conditions.timeLimitSec,130);
  assert.equal(attempt.deadlineAt,f.assignment.closesAt);
});

test('SQLite keeps account and submitted answers across server restart', async t => {
  const directory = await mkdtemp(join(tmpdir(), 'readx-exam-test-'));
  const dbPath = join(directory, 'test.sqlite');
  let service = createExamService({privacyMode: 'synthetic', dbPath, timer: false });
  let server = createServer(service.handler);
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  let origin = `http://127.0.0.1:${server.address().port}`;
  let cookie = '';
  const request = async (path, body) => {
    const response = await fetch(`${origin}/api/exam${path}`, { method: body === undefined ? 'GET' : 'POST', headers: { 'Content-Type': 'application/json', Cookie: cookie }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
    if (response.headers.get('set-cookie')) cookie = response.headers.get('set-cookie').split(';')[0];
    const data = await response.json(); assert.equal(response.status, 200, JSON.stringify(data)); return data;
  };
  await request('/setup', { name: '재시작 교사', username: 'persistent', password });
  const { student } = await request('/roster', { student: { name: '보존 학생', username: 'saved_student', password } });
  const { assignment } = await request('/assignments', { studentIds: [student.id], opensAt: Date.now() - 1000, closesAt: Date.now() + 3600000 });
  await request('/login', { username: 'saved_student', password });
  const { attempt } = await request(`/assignments/${assignment.id}/start`, {});
  await request(`/attempts/${attempt.id}/answers`, { changes: [{ id: 'g5-01-q1', choice: 2, seq: 1 }], flags: ['g5-01-q2'] });
  await request(`/attempts/${attempt.id}/submit`, {});
  await new Promise(r => server.close(r)); service.close();
  service = createExamService({privacyMode: 'synthetic', dbPath, timer: false }); server = createServer(service.handler);
  await new Promise(r => server.listen(0, '127.0.0.1', r)); origin = `http://127.0.0.1:${server.address().port}`;
  t.after(async () => { await new Promise(r => server.close(r)); service.close(); await rm(directory, { recursive: true, force: true }); });
  assert.equal((await request('/login', { username: 'persistent', password })).user.name, '재시작 교사');
  const restored = await request(`/attempts/${attempt.id}`);
  assert.equal(restored.attempt.status, 'submitted'); assert.equal(restored.report.correct, 1);
  assert.equal(restored.report.rows[0].choice, 2); assert.equal(restored.report.unanswered, 23);
  await request('/login', { username: 'saved_student', password });
  const pupilRecord = await request(`/attempts/${attempt.id}`);
  assert.equal(pupilRecord.attempt.answers['g5-01-q1'], 2); assert.deepEqual(pupilRecord.attempt.flags, ['g5-01-q2']);
});


test('malformed HTTP requests return useful errors and preserve the working session', async t => {
  const service = createExamService({privacyMode: 'synthetic', dbPath: ':memory:', timer: false });
  const server = createServer(service.handler);
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  t.after(async () => { await new Promise(r => server.close(r)); service.close(); });
  const origin = `http://127.0.0.1:${server.address().port}`;
  for (const [body, type, source, expected] of [
    ['{}', 'application/json', 'null', 403],
    ['{}', 'application/json', 'https://another.example', 403],
    ['{}', 'text/plain', origin, 415],
    ['{', 'application/json', origin, 400],
    ['[]', 'application/json', origin, 400],
    ['null', 'application/json', origin, 400],
    ['x'.repeat(65537), 'application/json', origin, 413],
  ]) {
    const r = await fetch(`${origin}/api/exam/setup`, { method: 'POST', headers: { 'Content-Type': type, Origin: source }, body });
    assert.equal(r.status, expected); assert.ok((await r.json()).error);
  }
  const session = await fetch(`${origin}/api/exam/session`);
  assert.equal((await session.json()).setupRequired, true);
});
