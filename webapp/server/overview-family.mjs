// 학부모·학생 리포트 묶음(2026-12-16 계획 6-3·6-4, 7단계). /overview가 보호자와 학생에게만 덧붙인다.
// 보호자에게 가는 것: 교사가 공개한 읽기 수업·모의고사, 교사가 승인한 시작 코스와 기능 상태 말, 교사가 검토한 성취 확인의 개수.
// 진단의 원응답·정답·맞힌 수, 확인 활동의 글과 답은 보내지 않는다.
import { ratio, firstResponseMetrics, statusWords } from '../shared/report-metrics.mjs';
import { moveSummary, moveSummaryForParent } from '../shared/move-record.mjs';
import { skillOrder, skillLabels, skillCourseNames, skillByBehavior } from '../shared/taxonomy.mjs';
import { conditionKey, examConditionLabel } from '../shared/exam-support.mjs';
import { attainment } from './course-service.mjs';

const day = at => new Date(at + 9 * 3600000).toISOString().slice(0, 10);
const helpedCheck = a => a.answer?.responseMode === 'oral_requested' && a.oralObservation?.support !== 'independent';
const checkOutcome = a => a.status !== 'reviewed' ? 'pending'
  : a.choiceMatch && a.evidenceMatch && a.review?.outcome === 'success' && !helpedCheck(a) ? 'success' : 'fail';
const purposeWords = { independent: '혼자 확인', transfer: '새 상황 적용', maintenance: '유지 확인' };

/** 집에서 함께 할 질문 하나(코스마다). 답을 맞히는 질문이 아니라 근거를 말해 보게 하는 질문이다. */
export const homeQuestions = {
  words: '오늘 읽은 글에서 처음 본 낱말 하나를 골라, 앞뒤 문장으로 뜻을 짐작해 볼까?',
  evidence: '그렇게 생각한 까닭이 글의 어느 문장에 있었어?',
  connect: '글에서 무엇 때문에 무슨 일이 일어났는지 이어서 말해 줄래?',
  interpret: '글쓴이가 정말 하고 싶었던 말은 무엇일까? 어디를 보고 알았어?',
  evaluate: '글의 주장을 믿을 만한 근거가 충분했어? 더 있어야 할 근거는 무엇일까?',
  integrate: '두 자료를 함께 보니 새로 알게 된 것이 있어? 어느 부분을 이어 봤어?'
};

/** 코스 계단의 자리(교사 대시보드와 같은 잣대). */
function stageOf(plan, at) {
  const a = attainment(plan, at);
  return a.transfer ? 3 : a.independent ? 2 : plan.checks.some(c => c.purpose === 'independent') ? 1 : 0;
}
const band = grade => !grade ? null : grade <= 2 ? 'lower' : grade <= 4 ? 'middle' : 'upper';

export function familyOverview({ db, user: u, state: s, childIds, records, observations, examResults, previousSkills, at }) {
  const parent = u.role === 'parent';
  const read = (table, id) => { const row = db.prepare(`SELECT body FROM ${table} WHERE id=? AND tenant_id=?`).get(`${u.tenantId}:${id}`, u.tenantId); return row ? JSON.parse(row.body) : null; };
  return childIds.map(id => {
    const st = s.users.find(v => v.id === id && v.tenantId === u.tenantId && v.role === 'student');
    if (!st) return null;
    const mine = records.filter(r => r.studentId === id);
    const lessons = mine.filter(r => r.kind === 'lesson' && (parent ? r.publishedAt : r.submittedAt));
    const os = observations.filter(o => lessons.some(r => r.runId && o.id.slice(0, o.id.indexOf(':')) === r.runId));
    const placement = read('learning_placements', id), course = read('learning_courses', id);
    const decided = placement?.decision ? placement : null; // 보호자·학생에게는 교사가 승인한 시작점만
    const grade = placement?.grade || mine.map(r => r.grade).find(Boolean) || null;

    // 성취 확인: 개수와 결과만. 보호자에게는 교사가 검토한 확인만 센다.
    const checks = course ? [...course.history, course.plan].flatMap(p => p.checks.filter(c => c.submittedAt).map(c => ({ ...c, course: p.course })))
      .sort((a, b) => a.submittedAt - b.submittedAt) : [];
    const shown = parent ? checks.filter(c => c.status === 'reviewed') : checks;
    const independent = shown.filter(c => c.purpose === 'independent' && c.status === 'reviewed');
    const position = course && decided ? { course: course.plan.course, stage: stageOf(course.plan, at),
      completed: course.history.filter(p => p.status === 'confirmed').map(p => p.course), next: attainment(course.plan, at).reason } : null;

    const skills = skillOrder.map(skill => {
      const m = firstResponseMetrics(os.filter(o => skillByBehavior[o.skill] === skill));
      const prev = previousSkills?.find(p => skillByBehavior[p.id] === skill)?.firstEvidence;
      const status = decided?.recommendation?.profile.find(p => p.skill === skill && p.total)?.status;
      return { skill, label: skillLabels[skill], firstEvidence: m.firstEvidence, ...(prev?.denominator ? { previous: prev } : {}),
        status: status || 'unseen', statusWord: statusWords[status || 'unseen'] };
    });

    const changed = lessons.filter(r => r.sample?.firstReason && r.sample.latestReason && r.sample.firstReason !== r.sample.latestReason)
      .sort((a, b) => (b.publishedAt || b.submittedAt) - (a.publishedAt || a.submittedAt))[0];

    // 모의고사: 응시 조건이 같은 회차끼리 한 줄. 결과가 공개된(학생은 학생 공개, 보호자는 보호자 공개) 회차만 examResults에 있다.
    const exams = mine.filter(r => r.kind === 'exam' && examResults.has(r.id) && examResults.get(r.id).total).sort((a, b) => a.assignedAt - b.assignedAt);
    const series = new Map();
    for (const r of exams) {
      const key = r.conditions ? conditionKey(r.conditions) : 'unrecorded', res = examResults.get(r.id);
      if (!series.has(key)) series.set(key, { key, label: r.conditions ? examConditionLabel(r.conditions) : '응시 조건 기록 없음', points: [] });
      series.get(key).points.push({ key: r.id, label: `${day(r.assignedAt).slice(5).replace('-', '/')} ${r.title}`, value: ratio(res.correct, res.total) });
    }
    const latest = exams.at(-1), latestResult = latest && examResults.get(latest.id);

    const focus = position?.course || decided?.decision.course || null;
    return {
      studentId: id, name: st.name, grade, band: band(grade),
      readCount: lessons.length,
      evidenceFound: os.filter(o => o.first?.evidenceMatch === true).length,
      teacherExplanation: firstResponseMetrics(os).teacherExplanation,
      // 생각의 네 걸음. 보호자에게는 도움 없이 한 걸음과 도움 받아 한 걸음의 수만 간다(공개된 수업만).
      moves: parent ? moveSummaryForParent(moveSummary(os.map(o => o.moves))) : moveSummary(os.map(o => o.moves)),
      start: decided ? { course: decided.decision.course, courseName: skillCourseNames[decided.decision.course], at: decided.decision.at } : null,
      position, skills,
      independent: ratio(independent.filter(c => checkOutcome(c) === 'success').length, independent.length),
      checks: parent ? [] : shown.slice(-20).map(c => ({ key: c.id, label: `${day(c.submittedAt)} ${skillCourseNames[c.course]} ${purposeWords[c.purpose]}`, outcome: checkOutcome(c), helped: helpedCheck(c) })),
      changed: changed ? { title: changed.title, prompt: changed.sample.prompt, first: changed.sample.firstReason, latest: changed.sample.latestReason, teacherNote: changed.sample.teacherNote || '' } : null,
      exams: { series: [...series.values()], latest: latest ? { title: latest.title, correct: latestResult.correct, total: latestResult.total, wrong: latestResult.wrong,
        domains: latestResult.domains.map(d => ({ label: d.label, correct: d.correct, total: d.total })),
        skills: latestResult.skills.map(d => ({ label: d.label, correct: d.correct, total: d.total })) } : null },
      next: focus ? { course: focus, courseName: skillCourseNames[focus], goal: position?.next || '선생님이 첫 수업을 준비하고 있어요', homeQuestion: homeQuestions[focus] } : null
    };
  }).filter(Boolean);
}
