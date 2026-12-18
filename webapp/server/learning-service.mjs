import {restrictionIds} from '../shared/processing-restrictions.mjs';
import { createOverviewService } from './overview-service.mjs';
import { includesRequiredEvidence, validRubric } from '../shared/report-metrics.mjs';
import { cleanModelLog, modelViewCount, thinkingModel } from '../shared/thinking-model.mjs';
import { cleanClues, cleanSelfChecks, cleanWhy, isWorkedQuestion } from '../shared/guided-practice.mjs';
import { createPlacementService } from './placement-service.mjs';
import { createCourseService } from './course-service.mjs';
import { createCalibrationApplication } from './calibration-application.mjs';
import { createPilotService } from './pilot-service.mjs';
import {activeAccount,canTeachClass,classForStudents,assignmentEnrollments,hasAssignmentEnrollment} from '../shared/organization.mjs';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import {learningHoldState,validLearningHold} from './learning-content-hold.mjs';
import {ACCESS_META} from '../shared/access-meta.mjs';
import {currentReadingRelease} from './learning-publication.mjs';

const lessons = JSON.parse(readFileSync(new URL('../src/data/corpusLessons.generated.json', import.meta.url), 'utf8'));
const fail = (status, message) => { throw Object.assign(new Error(message), { status }); };
const levels = ['supported', 'standard', 'challenge'];
const clean = (value, max) => typeof value === 'string' && value.length <= max ? value.trim() : '';
const hash = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const blank = () => ({ phase: 'model', modelStep: 0, index: 0, reached: 0, responses: {}, annotations: [], archives: [] });
const questions = (lesson, level) => lesson.levelQuestions?.[level] || lesson.questions;
const paragraphs = (lesson, level) => levels.slice(0, levels.indexOf(level) + 1).flatMap(l => lesson.layers[l]);
const completedReview=(run,assignment)=>!!run.note&&questions(assignment.lesson,assignment.level).every(q=>run.reviews?.[q.id]);
const reviewContent=run=>JSON.stringify([run.note??'',Object.entries(run.reviews??{}).sort(([a],[b])=>a.localeCompare(b))
  .map(([id,{outcome,note,rubric}])=>[id,outcome,note,rubric??null])]);
const summary = a => ({ id: a.id, classId:a.classId, title: a.title, lessonId: a.lesson.id, lessonTitle: a.lesson.title, grade: a.lesson.grade, level: a.level, studentIds: a.studentIds, createdAt: a.createdAt, dueAt: a.dueAt, contentHash: a.contentHash });

// Each assignment, learner run and release has its own durable row. The caller's
// transaction also includes the shared account/session state and audit events.
export function createLearningService({ db, randomUUID, queueRecovery }) {
  for (const table of ['learning_assignments', 'learning_runs', 'learning_releases', 'learning_approvals'])
    db.exec(`CREATE TABLE IF NOT EXISTS ${table} (id TEXT PRIMARY KEY, tenant_id TEXT NOT NULL, body TEXT NOT NULL)`);
  for (const table of ['learning_assignments','learning_runs','learning_releases','learning_approvals']) {
    for (const row of db.prepare(`SELECT id,tenant_id,body FROM ${table}`).all()) { const id = JSON.parse(row.body).id, key = row.tenant_id+':'+id; if(row.id!==key) db.prepare(`UPDATE ${table} SET id=? WHERE id=? AND tenant_id=?`).run(key,row.id,row.tenant_id); }
  }
  db.exec('CREATE INDEX IF NOT EXISTS learning_runs_tenant ON learning_runs(tenant_id)');
  const overview = createOverviewService({db});
  const all = (table, tenant) => db.prepare(`SELECT body FROM ${table} WHERE tenant_id=?`).all(tenant).map(r => JSON.parse(r.body));
  const get = (table, id, tenant) => { const r = db.prepare(`SELECT body FROM ${table} WHERE id=? AND tenant_id=?`).get(tenant+':'+id, tenant); return r && JSON.parse(r.body); };
  const put = (table, value, tenant, id=value.id) => db.prepare(`INSERT INTO ${table}(id,tenant_id,body) VALUES(?,?,?) ON CONFLICT(id) DO UPDATE SET body=excluded.body`).run(tenant+':'+id, tenant, JSON.stringify(value));
  const availability=(approval,contentHash)=>({approved:!approval?.hold&&approval?.contentHash===contentHash,
    paused:!!approval?.hold,holdRevision:approval?.holdRevision??0});
  const blocksStart=(approval,assignment)=>!!approval?.hold||
    !!approval?.holdRevision&&approval.contentHash!==assignment.contentHash;
  const currentLessons=new Map(lessons.map(lesson=>[lesson.id,lesson]));
  const replaceable=(assignment,approval)=>{
    const lesson=currentLessons.get(assignment.lesson.id);
    return lesson&&blocksStart(approval,assignment)&&availability(approval,hash(lesson)).approved?lesson:null;
  };
  const replacementStudents=(assignment,state,tenantId,at,blocked,runs)=>{
    if(!state.classes.some(room=>room.tenantId===tenantId&&room.id===assignment.classId&&room.active))return [];
    const started=new Set(runs.filter(run=>run.assignmentId===assignment.id).map(run=>run.studentId));
    const eligible=new Set(state.users.filter(student=>student.tenantId===tenantId&&student.role==='student'&&
      activeAccount(student,at)&&hasAssignmentEnrollment(state,assignment,student)).map(student=>student.id));
    return assignment.studentIds.filter(id=>eligible.has(id)&&!blocked.has(id)&&!started.has(id)&&!assignment.studentClosures?.[id]);
  };
  const moveLearningLinks=(tenantId,studentId,sourceId,assignment,at)=>{
    const placement=get('learning_placements',studentId,tenantId);
    if(placement?.assignmentId===sourceId){
      placement.assignmentId=assignment.id;
      placement.revision++;
      placement.updatedAt=at;
      put('learning_placements',placement,tenantId);
    }
    const course=get('learning_courses',studentId,tenantId);
    if(!course)return;
    const training=course.plan.training.filter(item=>item.assignmentId===sourceId);
    const remedial=[
      ...(course.plan.remediations??[]),
      ...course.history.flatMap(plan=>plan.status==='reassigned'?[]:(plan.remediations??[]))
    ].filter(item=>item.assignmentId===sourceId);
    if(!training.length&&!remedial.length)return;
    for(const link of training)link.title=assignment.lessonTitle;
    for(const link of [...training,...remedial])link.assignmentId=assignment.id;
    course.revision++;
    put('learning_courses',course,tenantId,studentId);
  };
  function availabilityImpact(state,tenantId,at,assignments,runs){
    const rooms=new Map(state.classes.filter(room=>room.tenantId===tenantId).map(room=>[room.id,room.name]));
    const eligible=new Map(state.users.filter(student=>student.tenantId===tenantId&&student.role==='student'&&activeAccount(student,at)).map(student=>[student.id,student]));
    const assignmentIds=new Set(assignments.map(assignment=>assignment.id));
    const started=new Map();
    for(const run of runs){
      if(!assignmentIds.has(run.assignmentId))continue;
      const participants=started.get(run.assignmentId)??new Set();
      participants.add(run.studentId);
      started.set(run.assignmentId,participants);
    }
    const impact=new Map();
    for(const assignment of assignments){
      let waiting=0,startedCount=0;
      const participants=started.get(assignment.id);
      for(const studentId of assignment.studentIds){
        if(participants?.has(studentId))startedCount++;
        else if(at<=assignment.dueAt&&hasAssignmentEnrollment(state,assignment,eligible.get(studentId))&&!assignment.studentClosures?.[studentId])waiting++;
      }
      if(!waiting&&!startedCount)continue;
      const rows=impact.get(assignment.lesson.id)??[];
      rows.push({id:assignment.id,title:assignment.title,className:rooms.get(assignment.classId)??'이전 반',
        dueAt:assignment.dueAt,waiting,started:startedCount});
      impact.set(assignment.lesson.id,rows);
    }
    return impact;
  }
  const report = (run, assignment) => {
    const rows = questions(assignment.lesson, assignment.level).map(q => {
      const submissions = run.run.responses[q.id]?.submissions || [];
      return { questionId: q.id, prompt: q.prompt, skill: q.skill, submissions, selfChecks: run.run.responses[q.id]?.selfChecks || {}, review: run.reviews?.[q.id] || null };
    });
    return { rows, submitted: rows.filter(r => r.submissions.length).length, total: rows.length, reviewed: rows.filter(r => r.review).length, writing: run.writing, note: run.note || '' };
  };
  const view = (run, assignment, viewer) => ({ ...run, assignment: {...summary(assignment),studentIds:viewer?.role==='teacher'?assignment.studentIds:[run.studentId],dueAt:Math.max(run.dueAtOverride||0,assignment.dueAt)}, lesson: assignment.lesson, report: report(run, assignment) });
  const validateRun = (input, previous, assignment, at) => {
    if (!input || !['model', 'questions', 'complete'].includes(input.phase) || !Number.isInteger(input.index) || input.index < 0 || input.index >= questions(assignment.lesson, assignment.level).length || !Number.isInteger(input.modelStep) || input.modelStep < 0 || input.modelStep >= modelViewCount(thinkingModel(assignment.lesson.model), assignment.lesson.grade)) fail(400, '수업 진행 정보를 확인해 주세요.');
    // 시범 참여 기록(예상하기·따라 하기·다시 보기). 점수에는 쓰지 않는다.
    const modelLog = cleanModelLog(input.modelLog, previous.modelLog, thinkingModel(assignment.lesson.model), assignment.lesson.grade);
    if (modelLog.problem) fail(400, '시범 기록을 확인해 주세요.');
    const qs = questions(assignment.lesson, assignment.level), ps = paragraphs(assignment.lesson, assignment.level);
    const ids = ps.map(p => p.id), responses = {}, allSubmissionIds = new Set();
    const notes = input.annotations || [];
    if (!Array.isArray(notes) || notes.length > 100) fail(400, '생각 표시 수를 확인해 주세요.');
    const annotations = notes.map(n => {
      const p = ps.find(p => p.id === n.sentenceId);
      if (n.passageId !== `${assignment.lesson.id}-${assignment.level}`) fail(400, '다른 지문의 생각 표시는 사용할 수 없습니다.');
      for (const a of [n.anchor, n.linkedAnchor].filter(Boolean)) {
        const target = ps.find(p => p.id === a.sentenceId);
        if (!target || !Number.isInteger(a.start) || !Number.isInteger(a.end) || a.start < 0 || a.start >= a.end || a.end > target.text.length || target.text.slice(a.start, a.end) !== a.quote) fail(400, '생각 표시 위치를 확인해 주세요.');
      }
      if (!p || !['target', 'evidence', 'link', 'condition', 'question'].includes(n.kind) || !clean(n.id, 150) || !clean(n.note || '', 2000) || (n.quote && !p.text.includes(n.quote))) fail(400, '본문과 생각 표시를 확인해 주세요.');
      return { ...n, note: clean(n.note, 2000) };
    });
    for (const q of qs) {
      const r = input.responses?.[q.id], old = previous.responses[q.id];
      if (!r) { if (old) fail(409, '이전 응답 기록을 지울 수 없습니다.'); continue; }
      if (!Array.isArray(r.evidence) || r.evidence.some(id => !ids.includes(id)) || typeof r.reason !== 'string' || r.reason.length > 5000 || !(r.choice === null || Number.isInteger(r.choice) && r.choice >= 0 && r.choice < q.options.length) || !Number.isInteger(r.hintLevel) || r.hintLevel < 0 || r.hintLevel > 3 || !Array.isArray(r.submissions) || r.submissions.length > 50) fail(400, '응답·근거·도움 기록을 확인해 주세요.');
      // 반쯤 푼 문제(첫 질문)에서 고른 문장과, 근거 문단에 붙인 한 줄. 둘 다 점수가 아니라 학생이 한 일의 기록이다.
      const worked = isWorkedQuestion(qs.indexOf(q)), given = ps.filter(p => q.evidence.includes(p.id));
      const draftClues = worked ? cleanClues(r.clues, given) : { clues: [] }, draftWhy = cleanWhy(r.why, ids);
      if (draftClues.problem || draftWhy.problem) fail(400, '고른 문장과 한 줄을 확인해 주세요.');
      const oldSubs = old?.submissions || [];
      if (r.submissions.length < oldSubs.length) fail(409, '처음 답과 수정 이력을 보존해 주세요.');
      const subs = r.submissions.map((s, i) => {
        if (!clean(s.id, 150) || allSubmissionIds.has(s.id)) fail(400, '응답 식별자가 중복되었거나 올바르지 않습니다.');
        allSubmissionIds.add(s.id);
        if (i < oldSubs.length) {
          const prior = oldSubs[i];
          if (s.id !== prior.id || s.choice !== prior.choice || s.reason !== prior.reason || JSON.stringify(s.evidence) !== JSON.stringify(prior.evidence)) fail(409, '제출했던 응답을 덮어쓸 수 없습니다.');
          return prior;
        }
        if (!clean(s.reason, 5000) || !Array.isArray(s.evidence) || !s.evidence.length || s.evidence.some(id => !ids.includes(id)) || (q.responseKind !== 'explanation' && !(Number.isInteger(s.choice) && s.choice >= 0 && s.choice < q.options.length))) fail(400, '판단과 근거, 설명을 함께 남겨 주세요.');
        const hintLevel = Math.max(old?.hintLevel || 0, Math.min(3, Number(s.hintLevel) || 0));
        // 근거를 선생님이 짚어 준 제출은 화면이 그렇다고 알려 온 첫 질문에서만 받는다. 근거는 원고의 근거 문단으로 적고, 근거를 찾았는지는 판정하지 않는다(null).
        if (s.evidenceGiven !== undefined && !(worked && s.evidenceGiven === true)) fail(400, '판단과 근거, 설명을 함께 남겨 주세요.');
        const givenEvidence = s.evidenceGiven === true, evidence = givenEvidence ? [...q.evidence] : [...new Set(s.evidence)];
        const clues = givenEvidence ? cleanClues(s.clues, given) : { clues: [] }, why = cleanWhy(s.why, ids, evidence);
        if (clues.problem || why.problem || (givenEvidence && !clues.clues.length)) fail(400, '고른 문장과 한 줄을 확인해 주세요.');
        return { id: s.id, at: new Date(at).toISOString(), choice: q.responseKind === 'explanation' ? null : s.choice, reason: s.reason.trim(), evidence, hintLevel,
          choiceMatch: q.responseKind === 'explanation' ? null : s.choice === q.answer, evidenceMatch: givenEvidence ? null : includesRequiredEvidence(q.evidence, s.evidence), explanationReview: 'pending',
          ...(givenEvidence ? { evidenceGiven: true, clues: clues.clues } : {}), ...(why.why ? { why: why.why } : {}),
          support: qs.indexOf(q) < 2 || assignment.level === 'supported' || hintLevel > 0 || old?.revealed || r.revealed || i > 0 ? 'guided' : 'independent',
          revised: i > 0, level: assignment.level, passageExposure: 'practiced', annotations: structuredClone(annotations) };
      });
      // 제출 뒤 스스로 점검. 제출 자체는 바꾸지 않고 응답 옆에 따로 둔다.
      const selfChecks = cleanSelfChecks(r.selfChecks, old?.selfChecks, subs.map(s => s.id));
      if (selfChecks.problem) fail(400, '스스로 점검 기록을 확인해 주세요.');
      responses[q.id] = { choice: q.responseKind === 'explanation' ? null : r.choice, evidence: [...new Set(r.evidence)], reason: r.reason, hintLevel: Math.max(old?.hintLevel || 0, r.hintLevel), revealed: !!old?.revealed || (!!r.revealed && subs.length > 0), submissions: subs,
        ...(draftClues.clues.length ? { clues: draftClues.clues } : {}), ...(draftWhy.why ? { why: draftWhy.why } : {}), ...(selfChecks.checks ? { selfChecks: selfChecks.checks } : {}) };
    }
    if (input.phase === 'complete' && qs.some(q => !responses[q.id]?.submissions.length)) fail(400, '모든 활동에 응답한 뒤 수업을 마쳐 주세요.');
    return { phase: input.phase, modelStep: input.modelStep, index: input.index, reached: Math.max(previous.reached, Math.min(qs.length - 1, Number(input.reached) || 0)), responses, annotations, archives: [], ...(modelLog.log ? { modelLog: modelLog.log } : {}) };
  };
  const upgrade = state => { for(const tenant of [...new Set(state.users.map(u=>u.tenantId))]) for (const a of all('learning_assignments',tenant).filter(a=>!a.classId)) { a.classId=state.users.find(v=>v.id===a.teacherId)?.classIds?.[0] || state.users.find(v=>v.id===a.studentIds[0])?.classId; put('learning_assignments',a,tenant); } };
  const reviewWork=({user,state,at})=>{
    const assignments=new Map(all('learning_assignments',user.tenantId).filter(a=>canTeachClass(user,a.classId)).map(a=>[a.id,a]));
    const blocked=restrictionIds(state,at);
    const releases=new Map(all('learning_releases',user.tenantId).map(r=>[r?.id,r]));
    return all('learning_runs',user.tenantId).flatMap(run=>{
      const assignment=assignments.get(run.assignmentId);
      if(!assignment?.studentIds.includes(run.studentId)||blocked.has(run.studentId)||!['submitted','reviewed'].includes(run.status))return [];
      const snapshot=currentReadingRelease(releases.get(run.id),run,assignment)?.snapshot;
      const previouslyPublished=!!snapshot;
      if(previouslyPublished&&reviewContent(run)===reviewContent(snapshot))return [];
      return [{run,assignment,previouslyPublished,complete:completedReview(run,assignment)}];
    });
  };
  const route = ({user:u,state,path,method,body,query,at}) => {
    upgrade(state);
    const blocked=restrictionIds(state,at),visibleAll=(table,rows=all(table,u.tenantId))=>rows.filter(r=>!blocked.has(r.studentId)&&!r.processingWithheld).map(r=>Array.isArray(r.studentIds)?{...r,studentIds:r.studentIds.filter(id=>!blocked.has(id))}:r).filter(r=>!r.studentIds||r.studentIds.length);
    if(path.startsWith('/learning/calibration')) return calibration.route({user:u,state,path,method,body,at});
    if(path.startsWith('/learning/pilot')) return pilot({user:u,state,path,method,body,at});
    if(path.startsWith('/learning/placement')) return placement({user:u,state,path,method,body,at});
    if(path.startsWith('/learning/course')) return course({user:u,state,path,method,body,at});
    if(path.startsWith('/overview'))return overview.route({user:u,state,path,method,body,at});
    const teacher = () => { if (u.role !== 'teacher') fail(403, '교사 권한이 필요합니다.'); };
    const audit = (action, id) => state.audit.push({ at, actor: u.id, action, id });
    if (path === '/learning/catalog' && method === 'GET') {
      teacher();
      const approvals = new Map(all('learning_approvals', u.tenantId).map(a=>[a.id,a]));
      return { lessons: lessons.map(l => ({ id: l.id, title: l.title, grade: l.grade, goalIds: l.goalIds, version: l.version,
        ...availability(approvals.get(l.id),hash(l)),editorialStatus: '교사 검토와 학년별 시범 대상' })) };
    }
    const catalog = /^\/learning\/catalog\/([^/]+)$/.exec(path);
    if (catalog && method === 'GET') {
      teacher(); const l=lessons.find(l=>l.id===catalog[1]);
      if(!l)fail(404,'수업을 찾을 수 없습니다.');
      const contentHash=hash(l),approval=get('learning_approvals',l.id,u.tenantId);
      const ownerStatus=()=>{
        const assignments=visibleAll('learning_assignments').filter(a=>a.lesson.id===l.id);
        const impact=assignments.length?availabilityImpact(state,u.tenantId,at,assignments,visibleAll('learning_runs')).get(l.id):null;
        return {hold:approval?.hold??null,waitingStarts:(impact??[]).reduce((total,row)=>total+row.waiting,0)};
      };
      return {lesson:l,contentHash,...availability(approval,contentHash),...(u.isOwner?ownerStatus():{})};
    }
    if(path==='/learning/availability'&&method==='GET'){
      if(u.role!=='teacher'||!u.isOwner)fail(403,'수업 중지 현황은 학원 운영자만 확인할 수 있습니다.');
      const approvals=all('learning_approvals',u.tenantId).filter(a=>a.holdRevision);
      if(!approvals.length)return {lessons:[]};
      const approvalById=new Map(approvals.map(a=>[a.id,a]));
      const current=new Map(lessons.map(lesson=>[lesson.id,lesson]));
      const assignments=visibleAll('learning_assignments').filter(a=>approvalById.has(a.lesson.id)&&blocksStart(approvalById.get(a.lesson.id),a));
      const impact=availabilityImpact(state,u.tenantId,at,assignments,assignments.length?visibleAll('learning_runs'):[]);
      const assignedLessons=new Map(assignments.map(a=>[a.lesson.id,a.lesson]));
      const rows=approvals.flatMap(approval=>{
        const lesson=current.get(approval.id);
        const affected=(impact.get(approval.id)??[]).filter(row=>row.waiting>0);
        const waiting=affected.reduce((total,row)=>total+row.waiting,0);
        const status=!lesson?'unavailable':approval.hold?'paused':
          approval.contentHash!==hash(lesson)?'review_required':waiting?'previous_version':null;
        if(!status||status==='unavailable'&&!approval.hold&&!waiting)return [];
        const label=lesson??assignedLessons.get(approval.id);
        return [{id:approval.id,title:label?.title??approval.id,grade:label?.grade??null,status,hold:approval.hold??null,
          waiting,assignments:affected.sort((a,b)=>a.dueAt-b.dueAt)}];
      });
      rows.sort((a,b)=>b.waiting-a.waiting||(a.grade??7)-(b.grade??7)||a.title.localeCompare(b.title,'ko'));
      return {lessons:rows};
    }
    if(path==='/learning/availability'&&method==='POST'){
      if(u.role!=='teacher'||!u.isOwner)fail(403,'수업 중지와 해제는 학원 운영자만 할 수 있습니다.');
      const lesson=lessons.find(l=>l.id===body.lessonId);
      if(!lesson)fail(404,'수업을 찾을 수 없습니다.');
      const prior=get('learning_approvals',lesson.id,u.tenantId),revision=prior?.holdRevision??0;
      const contentHash=hash(lesson);
      if(body.holdRevision!==revision||body.contentHash!==contentHash||!!prior?.hold===body.paused)fail(409,'수업 상태가 바뀌었습니다. 최신 수업을 다시 불러와 주세요.');
      const event={type:'learning_content_hold',tenantId:u.tenantId,subjectId:u.id,lessonId:lesson.id,
        revision:revision+1,paused:body.paused,reason:body.reason,reference:body.reference,at};
      if(body.confirmed!==true||!validLearningHold(event))fail(400,'수업 중지 또는 해제 사유와 검토 문서 번호를 확인해 주세요.');
      const next=learningHoldState(event);
      queueRecovery(event);
      put('learning_approvals',next,u.tenantId);
      const operation=event.paused?'learning.content.pause':'learning.content.resume';
      audit(operation,lesson.id);
      return {...availability(next,contentHash),[ACCESS_META]:{review:{operation,lessonId:lesson.id,reference:event.reference}}};
    }
    if (path === '/learning/approvals' && method === 'POST') {
      teacher(); const l = lessons.find(l => l.id === body.lessonId);
      if (!l || hash(l) !== body.contentHash || !clean(body.note, 2000) || body.pilot !== true) fail(400, '지문·문항을 검토한 의견과 시범 수업 승인이 필요합니다.');
      const prior=get('learning_approvals',l.id,u.tenantId);
      if(prior?.hold)fail(409,'현재 중지된 수업 자료입니다.');
      if(prior?.holdRevision&&body.holdRevision!==prior.holdRevision){
        if(body.holdRevision===undefined&&prior.contentHash===body.contentHash)return {ok:true};
        fail(409,'중지 이력이 있는 자료는 새 수업 준비에서 현재 자료를 다시 검토해 주세요.');
      }
      put('learning_approvals', {id:l.id,holdRevision:prior?.holdRevision??0,contentHash:hash(l),note:body.note.trim(),reviewedBy:u.id,reviewedAt:at,scope:'teacher-approved-pilot'},u.tenantId);
      audit('learning.approve', l.id); return { ok: true };
    }
    if (path === '/learning/dashboard' && method === 'GET') {
      const stored=all('learning_assignments',u.tenantId),visibleRuns=visibleAll('learning_runs');
      const selfRuns=new Set(visibleRuns.filter(r=>r.studentId===u.id).map(r=>r.assignmentId));
      const startedStudents=new Set(visibleRuns.map(r=>r.assignmentId+':'+r.studentId));
      const learners=new Map(state.users.filter(v=>v.tenantId===u.tenantId&&v.role==='student').map(v=>[v.id,v]));
      const visibleStudents=a=>u.role==='teacher'?a.studentIds:a.studentIds.filter(id=>
        (u.role==='student'?id===u.id:u.childIds.includes(id))&&
        (startedStudents.has(a.id+':'+id)||hasAssignmentEnrollment(state,a,learners.get(id))));
      const accessible=a=>u.role==='teacher'?canTeachClass(u,a.classId):visibleStudents(a).length>0;
      const assignments=visibleAll('learning_assignments',stored).filter(accessible)
        .filter(a=>u.role!=='student'||!a.studentClosures?.[u.id]||selfRuns.has(a.id));
      const assignmentById=new Map(assignments.map(a=>[a.id,a]));
      const runById=new Map(visibleRuns.map(r=>[r.id,r]));
      const releases=new Map();
      for(const saved of all('learning_releases',u.tenantId)){
        const release=currentReadingRelease(saved,runById.get(saved?.id),assignmentById.get(saved?.assignmentId));
        if(release)releases.set(release.id,release);
      }
      const runs=visibleRuns.filter(r=>u.role==='teacher'?assignmentById.has(r.assignmentId):u.role==='student'&&r.studentId===u.id);
      const released=u.role==='parent'?[...releases.values()].filter(r=>u.childIds.includes(r.studentId)):[];
      const approvals=new Map(all('learning_approvals',u.tenantId).map(a=>[a.id,a]));
      const replacements=new Set(u.role==='student'?stored.flatMap(a=>(a.contentReplacements??[]).map(r=>r.assignmentId)):[]);
      const selected=u.role==='student'?query?.get('assignment'):null;
      let focusedAssignmentId=null;
      if(selected){
        const available=new Set(assignments.map(a=>a.id)),byId=new Map(stored.map(a=>[a.id,a]));
        const visited=new Set(),pending=[selected];
        while(pending.length){
          const id=pending.pop();
          if(available.has(id)){focusedAssignmentId=id;break;}
          if(visited.has(id))continue;
          visited.add(id);
          for(const next of byId.get(id)?.contentReplacements??[])pending.push(next.assignmentId);
        }
      }
      let persistedRuns;
      return { ...(selected?{focusedAssignmentId}:{}),assignments: assignments.map(a => {
        const approval=approvals.get(a.lesson.id);
        const count=u.role==='teacher'&&replaceable(a,approval)?
          replacementStudents(a,state,u.tenantId,at,blocked,persistedRuns??=all('learning_runs',u.tenantId)).length:0;
        return {...summary(a),newStartsPaused:blocksStart(approval,a),
          ...(count?{replacement:{contentHash:approval.contentHash,count}}:{}),
          ...(replacements.has(a.id)?{replacedEdition:true}:{}),
          ...(a.studentClosures?{closedStudentIds:a.studentIds.filter(id=>a.studentClosures[id]&&(u.role==='teacher'||id===u.id))}:{}),
          studentIds:visibleStudents(a)};
      }), runs: [...runs.map(r => ({ id: r.id, assignmentId: r.assignmentId, studentId: r.studentId, status: r.status, revision: r.revision, updatedAt: r.updatedAt, publishedAt: releases.get(r.id)?.publishedAt,dueAtOverride:r.dueAtOverride })), ...released.map(r => ({ id: r.id, assignmentId: r.assignmentId, studentId: r.studentId, status: 'published', updatedAt: r.publishedAt, publishedAt: r.publishedAt }))] };
    }
    if (path === '/learning/assignments' && method === 'POST') {
      teacher(); const l = lessons.find(l => l.id === body.lessonId), approval = l && get('learning_approvals', l.id, u.tenantId);
      if(approval?.hold)fail(409,'현재 중지된 수업 자료입니다.');
      if (!l || !approval || approval.contentHash !== hash(l)) fail(409, '교사 검토와 시범 승인 후 배정할 수 있습니다.');
      const ids = [...new Set(Array.isArray(body.studentIds) ? body.studentIds : [])];
      if (!ids.length || ids.some(id => !state.users.some(s => s.id === id && s.tenantId === u.tenantId && s.role === 'student')) || !levels.includes(body.level) || !Number.isFinite(body.dueAt) || body.dueAt <= at) fail(400, '학생·글 수준·마감 시각을 확인해 주세요.');
      const classId=classForStudents(state,u,ids,body.classId,at);
      const a = { id: randomUUID(), tenantId: u.tenantId, classId, teacherId: u.id, title: clean(body.title, 100) || l.title, lesson: structuredClone(l), contentHash: hash(l), approval: structuredClone(approval), studentIds: ids, level: body.level, dueAt: body.dueAt, createdAt: at,
        enrollmentIds:assignmentEnrollments(state,u.tenantId,ids) };
      put('learning_assignments', a, u.tenantId); audit('learning.assign', a.id); return { assignment: summary(a) };
    }
    const replacement=/^\/learning\/assignments\/([^/]+)\/replace$/.exec(path);
    if(replacement&&method==='POST'){
      teacher();
      const source=get('learning_assignments',replacement[1],u.tenantId);
      if(!source||!canTeachClass(u,source.classId))fail(404,'담당 수업을 찾을 수 없습니다.');
      if(body.confirmed!==true||typeof body.requestId!=='string'||!(/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(body.requestId))){
        fail(400,'수업 교체 요청을 다시 확인해 주세요.');
      }
      const prior=source.contentReplacements?.find(record=>record.requestId===body.requestId);
      if(prior){
        if(prior.contentHash!==body.contentHash||prior.dueAt!==body.dueAt)fail(409,'이미 다른 수업 교체에 사용한 요청입니다.');
        return {assignmentId:prior.assignmentId,moved:prior.moved};
      }
      const approval=get('learning_approvals',source.lesson.id,u.tenantId);
      const current=replaceable(source,approval);
      if(!current||body.contentHash!==approval.contentHash)fail(409,'현재 승인 판본과 수업 상태를 다시 확인해 주세요.');
      const studentIds=replacementStudents(source,state,u.tenantId,at,blocked,all('learning_runs',u.tenantId));
      if(!studentIds.length)fail(409,'이 반에서 교체할 수 있는 미시작 학생이 없습니다.');
      const {assignment}=route({user:u,state,path:'/learning/assignments',method:'POST',at,
        body:{lessonId:current.id,studentIds,classId:source.classId,level:source.level,title:source.title,dueAt:body.dueAt}});
      const moved=new Set(studentIds);
      source.studentIds=source.studentIds.filter(id=>!moved.has(id));
      if(source.enrollmentIds)for(const id of moved)delete source.enrollmentIds[id];
      source.contentReplacements??=[];
      source.contentReplacements.push({requestId:body.requestId,contentHash:approval.contentHash,dueAt:assignment.dueAt,
        assignmentId:assignment.id,moved:moved.size,at});
      put('learning_assignments',source,u.tenantId);
      for(const studentId of moved)moveLearningLinks(u.tenantId,studentId,source.id,assignment,at);
      audit('learning.replace',source.id);
      return {assignmentId:assignment.id,moved:moved.size,[ACCESS_META]:{subjects:studentIds,
        review:{operation:'learning.content.replace',replacementId:assignment.id}}};
    }
    const extend = /^\/learning\/assignments\/([^/]+)\/extend$/.exec(path);
    if (extend && method === 'POST') {
      teacher(); const a = get('learning_assignments', extend[1], u.tenantId);
      if (!a || !canTeachClass(u,a.classId)) fail(404, '담당 수업을 찾을 수 없습니다.');
      if (!Number.isFinite(body.dueAt) || body.dueAt <= Math.max(at, a.dueAt) || !clean(body.reason, 1000)) fail(400, '새 제출 기한과 연장 사유를 확인해 주세요.');
      a.extensions ||= []; a.extensions.push({ previousDueAt: a.dueAt, dueAt: body.dueAt, at, actor: u.id, reason: body.reason.trim() }); a.dueAt = body.dueAt;
      put('learning_assignments', a, u.tenantId); audit('learning.extend', a.id); return { assignment: summary(a) };
    }
    const start = /^\/learning\/assignments\/([^/]+)\/start$/.exec(path);
    if (start && method === 'POST') {
      const a = get('learning_assignments', start[1], u.tenantId);
      if (!a || u.role !== 'student' || !a.studentIds.includes(u.id)) fail(404, '배정된 수업을 찾을 수 없습니다.');
      const old = visibleAll('learning_runs').find(r => r.assignmentId === a.id && r.studentId === u.id);
      if (old) return view(old, a, u);
      if(!hasAssignmentEnrollment(state,a,u))fail(409,'이전 재원 기간의 읽기 과제는 지금 시작할 수 없습니다.');
      if(blocksStart(get('learning_approvals',a.lesson.id,u.tenantId),a))fail(409,'선생님이 이 수업의 새 시작을 중지했습니다.');
      if (a.studentClosures?.[u.id]) fail(409, '재배치 전 수업입니다. 현재 계획에서 학습해 주세요.');
      if (at > a.dueAt) fail(409, '수업 제출 기간이 지났습니다. 선생님에게 문의해 주세요.');
      const r = { id: randomUUID(), assignmentId: a.id, studentId: u.id, studentName: u.name, status: 'in_progress', revision: 0, run: blank(), writing: '', writingHistory: [], reviews: {}, createdAt: at, updatedAt: at };
      put('learning_runs', r, u.tenantId); return view(r, a, u);
    }
    const match = /^\/learning\/runs\/([^/]+)(?:\/(save|submit|review|revoke|publication))?$/.exec(path);
    if (match) {
      const r = get('learning_runs', match[1], u.tenantId);
      if (!r) fail(404, '수업 기록을 찾을 수 없습니다.');
      const a = get('learning_assignments', r.assignmentId, u.tenantId);
      if (!a) fail(404, '수업 기록을 찾을 수 없습니다.');
      if (u.role === 'parent') {
        if(method!=='GET'||match[2]&&match[2]!=='publication'||!u.childIds.includes(r.studentId)){
          fail(404,'공개된 자녀 기록이 없습니다.');
        }
        const published=currentReadingRelease(get('learning_releases',r.id,u.tenantId),r,a);
        if(!published)fail(404,'공개된 자녀 기록이 없습니다.');
        if(match[2]==='publication')return {revision:published.snapshot.revision};
        return {...published.snapshot,assignment:{...published.snapshot.assignment,studentIds:[r.studentId]}};
      }
      if (!(u.role === 'teacher' && canTeachClass(u,a.classId)) && !(u.role === 'student' && r.studentId === u.id)) fail(404, '본인의 수업 기록만 확인할 수 있습니다.');
      if (!match[2] && method === 'GET') {
        const release=r.publishedAt&&currentReadingRelease(get('learning_releases',r.id,u.tenantId),r,a);
        return view(release||!r.publishedAt?r:{...r,publishedAt:undefined},a,u);
      }
      if (match[2] === 'save' && method === 'POST') {
        if (u.role !== 'student' || r.status !== 'in_progress') fail(409, '진행 중인 본인 수업만 수정할 수 있습니다.');
        if (!clean(body.mutationId, 150)) fail(400, '저장 요청 식별자가 필요합니다.');
        if (r.lastMutationId === body.mutationId) return view(r, a, u);
        if (body.revision !== r.revision) fail(409, '다른 화면에서 기록이 바뀌었습니다. 현재 입력을 보관하고 다시 불러와 주세요.');
        if (typeof body.writing !== 'string' || body.writing.length > 10000) fail(400, '글은 10000자 이내로 작성해 주세요.');
        r.run = validateRun(body.run, r.run, a, at);
        if (r.writing !== body.writing) r.writingHistory.push({ text: body.writing, at });
        r.writing = body.writing; r.updatedAt = at; r.revision++; r.lastMutationId = body.mutationId;
        put('learning_runs', r, u.tenantId); return view(r, a, u);
      }
      if (match[2] === 'submit' && method === 'POST') {
        if (u.role !== 'student') fail(403, '학생이 자신의 수업을 제출해야 합니다.');
        if (r.status !== 'in_progress') return view(r, a, u);
        if (body.revision !== r.revision) fail(409, '최신 답안을 저장한 뒤 제출해 주세요.');
        if (at > (Math.max(r.dueAtOverride||0,a.dueAt))) fail(409, '제출 기간이 지났습니다. 입력은 보존되어 있으니 선생님에게 문의해 주세요.');
        if (questions(a.lesson, a.level).some(q => !r.run.responses[q.id]?.submissions.length) || !r.writing.trim()) fail(400, '모든 활동과 내 말로 설명하기를 작성해 주세요.');
        r.status = 'submitted'; r.submittedAt = at; r.updatedAt = at; r.revision++;
        put('learning_runs', r, u.tenantId); audit('learning.submit', r.id); return view(r, a, u);
      }
      if (match[2] === 'review' && method === 'POST') {
        teacher(); if (!['submitted','reviewed'].includes(r.status)) fail(409, '학생 제출 후 검토해 주세요. 중단된 기록은 보존됩니다.');
        if (body.revision !== r.revision) fail(409, '다른 화면에서 검토가 바뀌었습니다. 최신 기록을 확인해 주세요.');
        const qs = questions(a.lesson, a.level);
        for (const [id, review] of Object.entries(body.reviews || {})) {
          if (!review || typeof review !== 'object' || !qs.some(q => q.id === id) || !['success', 'needs_support'].includes(review.outcome) || !clean(review.note, 2000)) fail(400, '문항별 판단과 지도 의견을 작성해 주세요.');
          // 설명 4기준은 선택이다. 성취 확인과 같은 꼴([0~2] × 4)로 둔다.
          if (review.rubric != null && !validRubric(review.rubric)) fail(400, '설명 4기준 점수를 0~2점으로 매겨 주세요.');
          r.reviews[id] = { outcome: review.outcome, note: review.note.trim(), ...(review.rubric ? { rubric: [...review.rubric] } : {}), at, teacherName: u.name };
        }
        r.note = clean(body.note, 2000); r.updatedAt = at; r.revision++;
        if (body.publish) {
          if (!completedReview(r,a)) fail(400, '모든 활동 검토와 종합 의견을 마친 뒤 공개해 주세요.');
          r.publishedAt = at; r.status = 'reviewed';
          put('learning_releases', { id: r.id, assignmentId: a.id, studentId: r.studentId, publishedAt: at, snapshot: view(r, a) }, u.tenantId);
        }
        put('learning_runs', r, u.tenantId); audit('learning.review', r.id); return view(r, a, u);
      }
      if (match[2] === 'revoke' && method === 'POST') {
        teacher();
        if(body.revision!==r.revision)fail(409,'공개 상태가 변경되었습니다. 최신 기록을 확인해 주세요.');
        const removed=db.prepare('DELETE FROM learning_releases WHERE id=? AND tenant_id=?').run(u.tenantId+':'+r.id,u.tenantId);
        if(removed.changes||r.publishedAt!=null){
          delete r.publishedAt;
          r.revision++;r.updatedAt=at;
          put('learning_runs',r,u.tenantId);
          audit('learning.revoke',r.id);
        }
        return {ok:true};
      }
    }
    fail(404, '학습 요청을 찾을 수 없습니다.');
  };
  const calibration = createCalibrationApplication({db,lessons});
  const placement = createPlacementService({ db, lessons, delegate: route, calibration });
  const course = createCourseService({ db, lessons, delegate: route, randomUUID, calibration });
  const pilot = createPilotService({ db, lessons, randomUUID });
  return { route, upgrade, reviewWork };
}
