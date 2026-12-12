// 2026-12-10 전면 개정 원고. 진단 g16-placement-5, 성취 확인 g16-course-4.
// 선지는 원고에 적은 순서 그대로 보인다(정답 위치를 코드로 돌리지 않는다).
import { courseNames, gradeProfiles } from '../../shared/learning-config.mjs';
import { guideAuthored } from '../assessment-review.mjs';
import { checkPassageRange, diagnosticPassageRange } from '../assessment-authoring-rules.mjs';
import g1 from './grade-1.mjs';
import g2 from './grade-2.mjs';
import g3 from './grade-3.mjs';
import g4 from './grade-4.mjs';
import g5 from './grade-5.mjs';
import g6 from './grade-6.mjs';
export const authoredGrades = { 1: g1, 2: g2, 3: g3, 4: g4, 5: g5, 6: g6 };
// 편집 난도의 '분량 부담' 기준: 성취 확인은 범위의 가운데, 진단은 범위의 4분의 3을 넘을 때.
const limits = (range, at) => Object.fromEntries(Object.entries(range).map(([grade, [lo, hi]]) => [grade, Math.round(lo + (hi - lo) * at)]));
const checkLimits = limits(checkPassageRange, 0.5), diagnosticLimits = limits(diagnosticPassageRange, 0.75);

export function authoredDiagnostic(grade, branch = null) {
  const { diagnostic } = authoredGrades[grade], branchPassages = branch ? diagnostic[branch] : [];
  const passages = structuredClone([...diagnostic.common, ...branchPassages]);
  const questions = passages.flatMap(p => p.questions.map((source, i) => guideAuthored({
    id: `${p.id}-q${i}`, passageId: p.id, skill: source.skill, prompt: source.prompt, options: source.options, answer: source.answer, evidence: source.evidence
  }, grade, source.skill, p.paragraphs, source, diagnosticLimits)));
  branchPassages.forEach((p, i) => {
    const source = diagnostic.explain[branch][i], skill = grade <= 2 ? 'connect' : 'integrate';
    questions.push(guideAuthored({ id: `explain-${i}`, passageId: p.id, skill, prompt: source.prompt, options: [], evidence: p.paragraphs.map((_, j) => j), rubric: source.explanation },
      grade, skill, p.paragraphs, source, diagnosticLimits, { open: true }));
  });
  return { version: 'g16-placement-5', grade, branch, profile: gradeProfiles[grade],
    passages: passages.map(({ id, title, paragraphs }) => ({ id, title, paragraphs, questions: questions.filter(q => q.passageId === id) })), questions };
}

export function authoredChecks(grade, course) {
  return authoredGrades[grade].checks[course].map((row, i) => {
    const source = structuredClone(row);
    // 새 글이므로 학년마다 따로 계열을 둔다. 옛 판본에서 본 글과도 다른 계열이다.
    return guideAuthored({
      id: `g${grade}-${course}-c4-${i}`, familyId: `course-source:g16-course-4:g${grade}:${course}:${i}`, title: source.title, paragraphs: source.paragraphs,
      prompt: source.prompt, options: source.options, answer: source.answer, evidence: source.evidence,
      rubric: `${courseNames[course]}: 선택한 답과 글의 단서를 연결해 ${grade <= 2 ? '낱말이나 짧은 말' : '관계와 조건을 갖춘 말'}로 설명했는지 확인합니다.`,
      grade, oralAllowed: gradeProfiles[grade].oralAllowed, version: 4, goalId: `G${grade}-EXP-${source.goal}`, subject: source.subject, concept: source.concept, standardId: source.standard,
      evidenceAlternatives: [source.evidence], evidenceMode: 'contains-required-set'
    }, grade, course, source.paragraphs, source, checkLimits);
  });
}
