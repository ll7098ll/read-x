// 교사 대시보드 구역(2026-12-16 계획 6-2, 6단계). /overview가 교사에게만 덧붙인다.
// 진단 프로필·코스 단계·성취 확인은 조회 기간과 상관없는 지금 상태이고, 주차 흐름의 확인 수만 기간 안의 제출일로 센다.
// 숫자는 shared/report-metrics로 계산한다. 순위·백분위·종합 지수는 만들지 않는다.
import { ratio, helpOutcome, firstResponseMetrics, rubricSummary } from '../shared/report-metrics.mjs';
import { moveSummary, processCounts } from '../shared/move-record.mjs';
import { skillOrder, skillLabels, skillCourseNames, skillByBehavior, errorTypeOrder, errorTypeLabels, errorTypeStatus } from '../shared/taxonomy.mjs';
import { distractorTypes } from './assessment-2026-12/distractor-types.mjs';
import { placementFormAtVersion } from './placement-content.mjs';
import { attainment } from './course-service.mjs';
import { median } from './active-time.mjs';

const day = at => new Date(at + 9 * 3600000).toISOString().slice(0, 10);
const week = at => { const d = new Date(day(at) + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() - (d.getUTCDay() + 6) % 7); return d.toISOString().slice(0, 10); };

/** 성취 확인 한 번의 결과: 검토 전은 pending. 성공 기준은 코스 서비스와 같다(답·근거·교사 검토, 말로 답했으면 혼자 말함). */
const helpedCheck = a => a.answer?.responseMode === 'oral_requested' && a.oralObservation?.support !== 'independent';
const checkOutcome = a => a.status !== 'reviewed' ? 'pending'
  : a.choiceMatch && a.evidenceMatch && a.review?.outcome === 'success' && !helpedCheck(a) ? 'success' : 'fail';
const purposeWords = { independent: '독립 확인', transfer: '새 상황 적용', maintenance: '유지 확인' };

/** 코스 계단의 자리: 0 학습 중, 1 혼자 확인, 2 새 상황 적용, 3 유지. */
function stageOf(plan, at) {
  const a = attainment(plan, at);
  if (a.transfer) return 3;
  if (a.independent) return 2;
  return plan.checks.some(c => c.purpose === 'independent') ? 1 : 0;
}

/** 고른 오답의 유형(계획 4-5). 진단은 제출한 응답, 성취 확인은 첫 답으로 센다. 유형이 없는 선지는 untagged. */
const typeOf = (questionId, choice) => { const t = distractorTypes[questionId]?.[choice]; return t ? (Array.isArray(t) ? t[0] : t) : null; };
function wrongChoices(placement, checks) {
  const out = [];
  if (placement?.recommendation) {
    let form = null;
    try { form = placement.formSnapshot || placementFormAtVersion(placement.grade, placement.branch, placement.version); } catch { form = null; }
    for (const q of form?.questions || []) {
      const choice = placement.answers?.[q.id]?.choice;
      if (Array.isArray(q.options) && q.options.length && Number.isInteger(choice) && choice !== q.answer) out.push({ source: 'placement', type: typeOf(q.id, choice) });
    }
  }
  for (const c of checks) {
    const choice = (c.firstAnswer || c.answer)?.choice;
    if (Number.isInteger(choice) && c.content && choice !== c.content.answer) out.push({ source: 'check', type: typeOf(c.content.id, choice) });
  }
  return out;
}
/** 머문 시간(계획 4-6): 진단은 글 묶음마다 문항 시간을 더하고, 성취 확인은 확인 하나를 한 묶음으로 본다. 시간이 없는 묶음은 뺀다. */
function activeTimes(placement, checks) {
  const times = placement?.timing?.times || {};
  let form = null;
  try { form = placement && (placement.formSnapshot || placementFormAtVersion(placement.grade, placement.branch, placement.version)); } catch { form = null; }
  const passages = form ? [...new Set(form.questions.map(q => q.passageId))].map(id => form.questions.filter(q => q.passageId === id).reduce((n, q) => n + (times[q.id] || 0), 0)).filter(ms => ms > 0) : [];
  const checkTimes = checks.map(c => c.timing?.times?.[c.id] || 0).filter(ms => ms > 0);
  return { placement: { medianMs: median(passages), groups: passages.length }, checks: { medianMs: median(checkTimes), groups: checkTimes.length } };
}
function errorTypeCounts(rows) {
  const tagged = rows.filter(r => r.type);
  return { total: tagged.length, untagged: rows.length - tagged.length,
    types: errorTypeOrder.map(type => ({ type, label: errorTypeLabels[type], ...ratio(tagged.filter(r => r.type === type).length, tagged.length) })) };
}

export function teacherOverview({ db, user: u, state: s, studentIds, records, observations, examRows, start, end, at }) {
  const read = (table, id) => { const row = db.prepare(`SELECT body FROM ${table} WHERE id=? AND tenant_id=?`).get(`${u.tenantId}:${id}`, u.tenantId); return row ? JSON.parse(row.body) : null; };
  const students = studentIds.map(id => s.users.find(v => v.id === id && v.tenantId === u.tenantId && v.role === 'student')).filter(Boolean);
  const people = students.map(st => {
    const placement = read('learning_placements', st.id), course = read('learning_courses', st.id);
    const plans = course ? [...course.history, course.plan] : [];
    const checks = plans.flatMap(p => p.checks.filter(c => c.submittedAt).map(c => ({ planId: p.id, course: p.course, ...c })))
      .sort((a, b) => a.submittedAt - b.submittedAt);
    return { st, placement, course, plans, checks };
  });

  // 반 진단 지도: 진단 결과(교사가 승인 전이어도 제출했으면 보임). 재지 않은 기능은 빈칸.
  const diagnosis = people.filter(p => p.placement?.recommendation).map(({ st, placement: r }) => ({
    studentId: st.id, name: st.name, grade: r.grade, status: r.status, version: r.version,
    cells: Object.fromEntries(skillOrder.map(skill => {
      const p = r.recommendation.profile.find(v => v.skill === skill && v.total);
      return [skill, p ? { ...ratio(p.correct, p.total), status: p.status } : null];
    }))
  }));

  // 코스 진행: 지금 계획의 코스 × 단계 인원, 학생마다 자리와 마친 코스.
  const positions = people.filter(p => p.course).map(({ st, course, checks }) => {
    const independent = checks.filter(c => c.planId === course.plan.id && c.purpose === 'independent');
    const a = attainment(course.plan, at);
    return { studentId: st.id, name: st.name, course: course.plan.course, stage: stageOf(course.plan, at),
      completed: course.history.filter(p => p.status === 'confirmed').map(p => p.course),
      independent: { successes: a.successes, total: a.total, needed: 5 }, next: a.reason, ready: a.ready,
      needsRecheck: a.needsRecheck, startedAt: course.plan.startedAt, triedIndependent: independent.length };
  });
  const courseCounts = Object.fromEntries(skillOrder.map(c => [c, [0, 0, 0, 0]]));
  for (const p of positions) courseCounts[p.course][p.stage]++;

  // 학생마다 확인 흐름(점 줄)과 혼자 해낸 확인.
  const checkFlow = people.filter(p => p.checks.length).map(({ st, checks }) => {
    const independent = checks.filter(c => c.purpose === 'independent' && c.status === 'reviewed');
    return { studentId: st.id, name: st.name,
      independent: ratio(independent.filter(c => checkOutcome(c) === 'success').length, independent.length),
      items: checks.slice(-20).map(c => ({ key: c.id, label: `${day(c.submittedAt)} ${skillCourseNames[c.course]} ${purposeWords[c.purpose]}`,
        outcome: checkOutcome(c), helped: helpedCheck(c) })) };
  });

  // 기능별 수업 수행: 수업 문항의 읽기 행동을 기능으로 옮긴다. 어휘·문장은 수업 문항으로 재지 않는다.
  const skillPerformance = skillOrder.map(skill => {
    const os = observations.filter(o => skillByBehavior[o.skill] === skill);
    const m = firstResponseMetrics(os);
    return { skill, label: skillLabels[skill], firstChoice: m.firstChoice, firstEvidence: m.firstEvidence };
  });

  // 주차별 흐름: 제출·첫 근거는 배정 주, 혼자 해낸 확인은 제출 주.
  const independentInPeriod = people.flatMap(p => p.checks.map(c => ({ ...c, studentId: p.st.id })))
    .filter(c => c.purpose === 'independent' && c.status === 'reviewed' && c.submittedAt >= start && c.submittedAt <= Math.min(at, end));
  const weekKeys = [...new Set([...records.map(r => week(r.assignedAt)), ...independentInPeriod.map(c => week(c.submittedAt))])].sort();
  const weekly = weekKeys.map(start => {
    const rs = records.filter(r => week(r.assignedAt) === start), cs = independentInPeriod.filter(c => week(c.submittedAt) === start);
    const runIds = new Set(rs.map(r => r.runId).filter(Boolean)), os = observations.filter(o => runIds.has(o.id.slice(0, o.id.indexOf(':'))));
    return { start, completion: rs.length ? ratio(rs.filter(r => r.submittedAt).length, rs.length) : null,
      firstEvidence: firstResponseMetrics(os).firstEvidence, independentChecks: cs.length ? ratio(cs.filter(c => checkOutcome(c) === 'success').length, cs.length) : null };
  });

  // 문항 분석: 모의고사 회차마다 문항별 선지 선택 수. 채점한 응시만 센다.
  const examMap = new Map();
  for (const r of records.filter(r => r.kind === 'exam' && examRows.has(r.id))) {
    const key = r.assignmentId;
    if (!examMap.has(key)) examMap.set(key, { key, title: r.title, assignedAt: r.assignedAt, takers: 0, questions: new Map() });
    const exam = examMap.get(key); exam.takers++;
    examRows.get(r.id).forEach((row, i) => {
      if (row.outcome === 'excluded') return;
      if (!exam.questions.has(row.id)) exam.questions.set(row.id, { key: row.id, label: `${i + 1}번 문항`, counts: Array(row.optionCount).fill(0), answer: row.answer, unanswered: 0 });
      const q = exam.questions.get(row.id);
      if (Number.isInteger(row.choice) && row.choice < q.counts.length) q.counts[row.choice]++; else q.unanswered++;
    });
  }
  const items = [...examMap.values()].sort((a, b) => b.assignedAt - a.assignedAt)
    .map(({ questions, ...e }) => ({ ...e, questions: [...questions.values()] }));

  const placementWaiting = people.filter(p => p.placement?.status === 'awaiting_teacher').length;
  const checkWaiting = people.reduce((n, p) => n + p.checks.filter(c => c.status === 'submitted').length, 0);
  // 다시 볼 학생: 유지 확인을 놓쳤거나, 지금 계획의 가장 최근 검토된 확인이 성공하지 못한 학생.
  const lastReviewed = p => p.checks.filter(c => c.planId === p.course?.plan.id && c.status === 'reviewed').at(-1);
  const recheck = people.filter(p => positions.find(v => v.studentId === p.st.id)?.needsRecheck || (lastReviewed(p) && checkOutcome(lastReviewed(p)) === 'fail')).map(p => p.st.id);
  for (const p of positions) p.recheck = recheck.includes(p.studentId);
  return {
    asOf: at,
    todo: {
      reviewWaiting: records.filter(r => r.kind === 'lesson' && r.submittedAt && r.reviewedCount < r.questionCount).length + checkWaiting,
      placementWaiting, overdue: records.filter(r => !r.submittedAt && r.dueAt < at).length, recheck: recheck.length
    },
    diagnosis, courses: { counts: courseCounts, positions }, checks: checkFlow,
    skillPerformance, help: helpOutcome(observations), weekly, items,
    // 생각의 네 걸음(계획 2026-12-18 5절): 제출한 읽기 수업의 질문을 걸음별로 센다. 시범 다시 봄·점검 뒤 고쳐 씀은 점수가 아니다.
    moves: moveSummary(observations.map(o => o.moves)),
    process: processCounts({ runs: records.filter(r => r.kind === 'lesson').map(r => ({ modelLog: { reviews: r.modelReviews } })), records: observations.map(o => o.moves) }),
    // 설명 4기준(계획 4-4): 진단 자기 설명 두 과제와 성취 확인 검토에 매긴 점수. 점수 없이 검토한 예전 기록은 세지 않는다.
    explanations: people.map(p => ({ studentId: p.st.id, name: p.st.name,
      ...rubricSummary([...(p.placement?.decision?.explanationRubrics || []), ...p.checks.map(c => c.review?.rubric)].filter(Boolean)) }))
      .filter(v => v.reviewed),
    activeTime: people.map(p => ({ studentId: p.st.id, name: p.st.name, ...activeTimes(p.placement, p.checks) }))
      .filter(v => v.placement.groups || v.checks.groups),
    errorTypes: (() => {
      const per = people.map(p => ({ p, rows: wrongChoices(p.placement, p.checks) }));
      return { status: errorTypeStatus, ...errorTypeCounts(per.flatMap(v => v.rows)),
        students: per.filter(v => v.rows.length).map(({ p, rows }) => ({ studentId: p.st.id, name: p.st.name, ...errorTypeCounts(rows) })) };
    })()
  };
}
