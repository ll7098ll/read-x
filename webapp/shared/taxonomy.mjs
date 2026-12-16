// 꼬리표 사전과 대응표(2026-12-16 계획 4-1·4-2). 공개 편집 정보만 둔다: 글·정답·채점 열쇠는 없다.
// 진단·성취 확인은 기능 6종, 정규 수업·모의고사는 읽기 행동 5종, 목표는 학년 × 16개 번호로 꼬리표가 달려 있다.
// 이 파일이 셋을 잇는 하나의 표다.
// 2026-12-16 검토로 확정: 목표 번호의 층(V1 사실적 이해, V2 추론, V3 비판, W 쓰기)을 따른다. 성취 확인 175과제가 이 표와
// 어긋나는 것은 문항이 재는 기능 때문이 아니라, 코스에 이은 수업 글(목표당 글이 1편이던 때의 배치)의 목표를 그대로 물려받았기 때문이다.
// 예: 1학년 '뜻 익히기' 성취 확인 8과제는 모두 낱말 뜻 문항인데 목표는 V1-1(무엇을 알려 주는 글인지 찾기)이다. 고칠 곳은 표가 아니라 배치(계획 3단계)다.
import { courseOrder, courseNames } from './learning-config.mjs';

export const taxonomyVersion = 'taxonomy-1';
export const taxonomyStatus = 'reviewed-2026-12-16';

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

/**
 * 오답 유형(계획 4-5). 안의 여섯 가지에 실제 원고를 붙여 보고 둘을 더했다:
 * '글과 반대'(글이 그 내용을 부정함, 원고에서 가장 많다)와 '낱말 뜻 혼동'(어휘 문항의 오답).
 * 교사가 표본을 보고 확정하기 전이므로 리포트는 '안'이라고 밝히고, 원인을 단정하는 문장을 만들지 않는다.
 */
export const errorTypeStatus = 'draft-teacher-review';
export const errorTypeOrder = ['absent', 'contradicts', 'partial', 'swapped', 'overreach', 'elsewhere', 'calculation', 'wordSense'];
export const errorTypeLabels = {
  absent: '글에 없음', contradicts: '글과 반대', partial: '일부만 맞음', swapped: '뒤바꿈',
  overreach: '범위 넘김', elsewhere: '다른 곳의 정보', calculation: '계산·단위', wordSense: '낱말 뜻 혼동'
};
export const errorTypeMeanings = {
  absent: '본문에 없는 내용', contradicts: '본문이 부정하거나 반대로 말한 내용', partial: '한 부분·한 조건만 맞음',
  swapped: '원인과 결과, 대상, 차례를 바꿈', overreach: '본 것보다 넓게 단정함', elsewhere: '다른 문단·다른 대상의 사실',
  calculation: '수나 단위, 시각·표의 값을 잘못 다룸', wordSense: '비슷한 말, 글자 그대로의 뜻, 다른 뜻으로 앎'
};
