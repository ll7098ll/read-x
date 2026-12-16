// 꼬리표 사전과 대응표(2026-12-16 계획 4-1·4-2). 공개 편집 정보만 둔다: 글·정답·채점 열쇠는 없다.
// 진단·성취 확인은 기능 6종, 정규 수업·모의고사는 읽기 행동 5종, 목표는 학년 × 16개 번호로 꼬리표가 달려 있다.
// 이 파일이 셋을 잇는 하나의 표다. 대응표는 '안'이며 교사 확인 전이다(taxonomyStatus).
import { courseOrder, courseNames } from './learning-config.mjs';

export const taxonomyVersion = 'taxonomy-1';
export const taxonomyStatus = 'draft-teacher-review';

/** 기능 6종. 코스와 같은 열쇠를 쓴다. label은 진단 결과 이름, courseName은 코스 이름. */
export const skillOrder = courseOrder;
export const skillLabels = {
  words: '어휘·문장', evidence: '정보 확인', connect: '관계 연결',
  interpret: '추론·해석', evaluate: '근거 평가', integrate: '자료 통합'
};
export const skillCourseNames = courseNames;

/** 읽기 행동 5종(정규 수업·모의고사의 skill 값). */
export const behaviorOrder = ['직접 확인', '정보 연결', '추론', '근거 판단', '새 상황 적용'];

/** 기능 ↔ 읽기 행동. 어휘·문장에 맞는 행동은 없다(낱말 문항·낱말 활동으로 잰다). */
export const behaviorBySkill = {
  words: null, evidence: '직접 확인', connect: '정보 연결',
  interpret: '추론', evaluate: '근거 판단', integrate: '새 상황 적용'
};
export const skillByBehavior = Object.fromEntries(
  Object.entries(behaviorBySkill).filter(([, b]) => b).map(([skill, b]) => [b, skill]));

/** 목표 번호 16개(학년마다 같은 번호, 이름은 학년군마다 다르다). */
export const goalCodes = ['V1-1', 'V1-2', 'V1-3', 'V1-4', 'V2-1', 'V2-2', 'V2-3', 'V2-4', 'V3-1', 'V3-2', 'V3-3', 'W1', 'W2', 'W3', 'W4', 'W5'];
const goalPattern = /^G([1-6])-EXP-(V\d-\d|W\d)$/;
export const goalIdFor = (grade, code) => `G${grade}-EXP-${code}`;
export function parseGoalId(goalId) {
  const match = goalPattern.exec(goalId || '');
  return match && goalCodes.includes(match[2]) ? { grade: Number(match[1]), code: match[2] } : null;
}

/**
 * 기능 → 목표 번호(안). 1·2학년의 V1-2(가리키는 말과 내용 잇기)는 낱말·문장 기능, 3~6학년의
 * V1-2(중심 문장·문단 관계)는 관계 기능으로 본다. 첫 번호가 진단 문항의 기본 목표다.
 */
const goalsBySkillBand = {
  lower: { words: ['V2-1', 'V1-2'], evidence: ['V1-1'], connect: ['V1-3', 'V1-4'], interpret: ['V2-2', 'V2-4'], evaluate: ['V3-2', 'V3-1'], integrate: ['V3-3', 'V2-3', 'W1', 'W2', 'W3', 'W4', 'W5'] },
  upper: { words: ['V2-1'], evidence: ['V1-1'], connect: ['V1-3', 'V1-4', 'V1-2'], interpret: ['V2-2', 'V2-4'], evaluate: ['V3-2', 'V3-1'], integrate: ['V3-3', 'V2-3', 'W1', 'W2', 'W3', 'W4', 'W5'] }
};
const band = grade => grade <= 2 ? 'lower' : 'upper';
export const goalCodesForSkill = (grade, skill) => goalsBySkillBand[band(grade)][skill] || [];
export const primaryGoalCode = (grade, skill) => goalCodesForSkill(grade, skill)[0] || null;
export function skillForGoal(goalIdOrCode, grade) {
  const parsed = parseGoalId(goalIdOrCode), code = parsed?.code || goalIdOrCode, g = parsed?.grade || grade;
  return skillOrder.find(skill => goalCodesForSkill(g, skill).includes(code)) || null;
}

/** 교과. 원고의 교과 칸은 '통합(계절)', '국어·사회'처럼 적혀 있어 기본 교과 목록으로 풀어 읽는다. */
export const subjectOrder = ['국어', '수학', '사회', '과학', '통합교과', '도덕', '실과', '체육', '음악', '미술'];
export function subjectsOf(text) {
  if (!text) return [];
  return String(text).split('·').map(part => part.trim()).map(part => part.startsWith('통합') ? '통합교과' : part);
}

/** 모의고사 영역. */
export const examDomainOrder = ['독서', '문학', '언어·매체'];

/** 응답 형식. 자산마다 이름이 다른 값을 이 넷으로 읽는다. */
export const responseKindOrder = ['choice', 'explanation', 'writing', 'oral'];

/** 오답 유형 6종(계획 4-5, 안). 선지 꼬리표는 9단계에서 붙인다. */
export const errorTypes = {
  'not-in-text': '글에 없음', partial: '일부만 맞음', reversed: '뒤바꿈',
  overreach: '범위 넘김', 'wrong-place': '다른 곳의 정보', 'calc-unit': '계산·단위'
};

/** 어느 꼬리표든 기능 하나로 읽는다. 기능 열쇠, 읽기 행동, 목표 번호를 받는다. */
export function skillOf({ skill, behavior, goalId, grade } = {}) {
  if (skillOrder.includes(skill)) return skill;
  const fromBehavior = skillByBehavior[behavior ?? skill];
  if (fromBehavior) return fromBehavior;
  return goalId ? skillForGoal(goalId, grade) : null;
}
