// 꼬리표 검사(2026-12-16 계획 1단계). 진단·성취 확인·정규 수업·모의고사의 꼬리표가 사전(shared/taxonomy)에 있는 값인지,
// 대응표로 기능 하나에 이어지는지 본다. errors는 값이 없거나 사전 밖이거나, 지금 판본(g16-course-5)의 코스 배치가 대응표와 어긋난 것(검사 실패)이다.
// warnings는 교사 확인 전의 기본값처럼 고칠 거리다.
import { readFileSync } from 'node:fs';
import { authoredDiagnostic, authoredChecks } from './assessment-2026-12/index.mjs';
import { coursePolicy } from './course-content.mjs';
import { placementVersion } from './placement-content.mjs';
import { pilotForms } from '../shared/exam-forms/index.mjs';
import { exam as g5r1 } from '../shared/g5-01.mjs';
import { courseLessonIds, learningGrades, lessonIdOf } from '../shared/learning-config.mjs';
import {
  skillOrder, behaviorOrder, goalCodes, goalCodesForSkill, parseGoalId, skillForGoal, skillByBehavior,
  subjectOrder, subjectsOf, examDomainOrder, taxonomyVersion
} from '../shared/taxonomy.mjs';

const lessonsUrl = new URL('../src/data/corpusLessons.generated.json', import.meta.url);

export function auditTaxonomy({ lessons = JSON.parse(readFileSync(lessonsUrl, 'utf8')), examForms = [...pilotForms, g5r1] } = {}) {
  const errors = [], warnings = [], counts = {};
  const count = key => { counts[key] = (counts[key] || 0) + 1; };
  const goalOk = (where, goalId, grade) => {
    const parsed = parseGoalId(goalId);
    if (!parsed) { errors.push(`${where}: 목표 번호 '${goalId}'가 사전에 없음`); return null; }
    if (grade && parsed.grade !== grade) errors.push(`${where}: 목표 ${goalId}의 학년이 ${grade}학년과 다름`);
    return parsed;
  };
  const subjectOk = (where, text) => {
    const list = subjectsOf(text);
    if (!list.length) errors.push(`${where}: 교과 없음`);
    for (const s of list) if (!subjectOrder.includes(s)) errors.push(`${where}: 교과 '${s}'가 사전에 없음`);
  };

  // 대응표: 학년마다 목표 16개가 기능 하나에만 이어져야 한다.
  for (const grade of learningGrades) for (const code of goalCodes) {
    const owners = skillOrder.filter(skill => goalCodesForSkill(grade, skill).includes(code));
    if (owners.length !== 1) errors.push(`대응표 ${grade}학년 ${code}: 기능 ${owners.length}개에 이어짐(${owners.join(', ') || '없음'})`);
  }
  for (const behavior of behaviorOrder) if (!skillByBehavior[behavior]) errors.push(`대응표: 읽기 행동 '${behavior}'에 기능이 없음`);

  // 시작 진단: 공통·두 분기의 모든 과제.
  for (const grade of learningGrades) {
    const seen = new Set();
    for (const branch of [null, 'support', 'extend']) for (const q of authoredDiagnostic(grade, branch, placementVersion).questions) {
      const key = `${q.passageId}:${q.id}`; if (seen.has(key)) continue; seen.add(key);
      const where = `진단 ${grade}학년 ${q.passageId} ${q.id}`;
      count('diagnostic');
      if (!skillOrder.includes(q.skill)) errors.push(`${where}: 기능 '${q.skill}'가 사전에 없음`);
      const parsed = goalOk(where, q.goalId, grade);
      if (parsed && skillForGoal(q.goalId) !== q.skill) errors.push(`${where}: 목표 ${q.goalId}가 기능 ${q.skill}에 이어지지 않음`);
      if (q.goalSource === 'skill-default') count('diagnosticGoalDefault');
      subjectOk(where, q.subject);
    }
  }

  // 성취 확인(지금 판본): 코스 = 기능. 목표는 그 기능의 목표이고, 코스에 이은 수업 글 3편의 목표 가운데 하나여야 한다.
  const linkedGoals = (grade, course) => {
    const i = skillOrder.indexOf(course);
    return new Set(courseLessonIds[grade].slice(i * 3, i * 3 + 3).flatMap(id => lessons.find(l => l.id === lessonIdOf(id))?.goalIds || []));
  };
  for (const grade of learningGrades) for (const course of skillOrder) for (const q of authoredChecks(grade, course, coursePolicy)) {
    const where = `성취 확인 ${q.id}`;
    count('check');
    const parsed = goalOk(where, q.goalId, grade);
    subjectOk(where, q.subject);
    if (!parsed) continue;
    const owner = skillForGoal(q.goalId);
    if (owner !== course) { count('checkGoalOutsideCourse'); errors.push(`${where}: 목표 ${parsed.code}는 대응표상 '${owner}' 기능인데 '${course}' 코스에 있음`); }
    if (!linkedGoals(grade, course).has(q.goalId)) { count('checkGoalUnlinked'); errors.push(`${where}: 목표 ${parsed.code}의 수업 글이 코스에 이어져 있지 않음`); }
  }

  // 정규 수업: 문항 행동 5종, 글 목표 번호.
  const lessonById = new Map();
  for (const lesson of lessons) {
    lessonById.set(lesson.id, lesson);
    count('lesson');
    if (!lesson.goalIds?.length) errors.push(`수업 ${lesson.id}: 목표 번호 없음`);
    for (const goalId of lesson.goalIds || []) goalOk(`수업 ${lesson.id}`, goalId, lesson.grade);
    for (const q of lesson.questions) {
      count('lessonQuestion');
      if (!behaviorOrder.includes(q.skill)) errors.push(`수업 ${q.id}: 읽기 행동 '${q.skill}'가 사전에 없음`);
    }
  }
  // 코스에 이은 수업 글 3편의 목표가 그 코스 기능에 이어지는지(B2).
  for (const grade of learningGrades) skillOrder.forEach((course, i) => {
    for (const id of courseLessonIds[grade].slice(i * 3, i * 3 + 3)) {
      const lesson = lessonById.get(lessonIdOf(id));
      if (!lesson) { errors.push(`코스 ${grade}학년 ${course}: 수업 ${id}가 없음`); continue; }
      count('courseLesson');
      const owners = (lesson.goalIds || []).map(goalId => skillForGoal(goalId));
      if (!owners.includes(course)) {
        count('courseLessonOutsideCourse');
        errors.push(`코스 ${grade}학년 ${course}: 수업 ${id}의 목표(${lesson.goalIds.map(g => parseGoalId(g)?.code).join(', ')})가 대응표상 '${owners.join(', ')}' 기능`);
      }
    }
  });

  // 모의고사: 영역 3종, 문항 행동 5종. 목표는 아직 자유 문장이라 개수만 센다.
  const freeGoals = new Set();
  for (const form of examForms) for (const p of form.passages) {
    if (!examDomainOrder.includes(p.domain)) errors.push(`모의고사 ${form.id} ${p.id}: 영역 '${p.domain}'가 사전에 없음`);
    if (p.goal) freeGoals.add(p.goal);
    for (const q of p.questions) {
      count('examQuestion');
      if (!behaviorOrder.includes(q.skill)) errors.push(`모의고사 ${q.id}: 읽기 행동 '${q.skill}'가 사전에 없음`);
    }
  }
  counts.examFreeGoals = freeGoals.size;

  return { version: taxonomyVersion, errors, warnings, counts };
}
