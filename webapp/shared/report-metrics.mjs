// 세 리포트(교사·학부모·학생)가 함께 쓰는 숫자 계산(2026-12-16 계획 5절, 4단계).
// 계정 서버의 /overview와 체험 화면(src/services/reportMetrics)이 이 모듈 하나로 계산한다. 자료를 읽어 오는 부분만 따로 둔다.
// 원칙: 숫자는 분자/분모와 함께, 분모가 5보다 작으면 %를 쓰지 않음, 첫 응답으로 셈, 순위·백분위·종합 지수는 만들지 않음.

import { moveLabels } from './thinking-process.mjs';

/** 비율. percent는 소수 첫째 자리까지(모의고사 점수와 같은 자리). 분모가 0이면 null. */
export const ratio = (numerator, denominator) => ({
  numerator, denominator,
  percent: denominator ? Math.round(numerator / denominator * 1000) / 10 : null
});

/** 분모가 이보다 작으면 %를 보이지 않는다(원칙 2). */
export const minDenominatorForPercent = 5;

export const percentText = r => r?.percent == null ? '—' : `${r.percent}%`;

/** "6/8 · 75%". 분모가 0이면 "—", 분모가 5보다 작으면 "3/4"처럼 개수만. */
export function ratioText(r, { unit = '' } = {}) {
  if (!r?.denominator) return '—';
  const count = `${r.numerator}/${r.denominator}${unit}`;
  return r.denominator < minDenominatorForPercent ? count : `${count} · ${percentText(r)}`;
}

/** 상태 말 네 가지(원칙 3). 색 없이도 읽히도록 화면은 이 말을 함께 쓴다. */
export const statusOrder = ['secure', 'check', 'practice', 'unseen'];
export const statusWords = { secure: '확인됨', check: '더 확인 필요', practice: '연습 필요', unseen: '아직 안 봄' };

/** 기능 하나의 상태: 문항 수와 상관없이 오답 개수로 본다(진단 g16-placement-6과 같은 잣대). 잰 문항이 없으면 부르는 쪽이 'unseen'을 쓴다. */
export const skillStatus = wrong => wrong <= 1 ? 'secure' : wrong <= 2 ? 'check' : 'practice';

/** 근거 일치: 필요한 근거를 모두 포함하면 일치다. 함께 고른 다른 문장은 따지지 않는다(계획 5-2에서 통일). */
export const includesRequiredEvidence = (required, selected) =>
  Array.isArray(required) && Array.isArray(selected) && required.every(id => selected.includes(id));

/**
 * 첫 응답 지표. observations: [{ first: { choiceMatch, evidenceMatch, hintLevel } | null, submissions, review: { outcome } | null }]
 * choiceMatch·evidenceMatch가 null이면 그 지표의 분모에서 뺀다(설명형 문항 등).
 */
export function firstResponseMetrics(observations) {
  const first = observations.filter(o => o.first);
  const choice = first.filter(o => typeof o.first.choiceMatch === 'boolean');
  const evidence = first.filter(o => typeof o.first.evidenceMatch === 'boolean');
  const reviewed = observations.filter(o => o.review);
  const helped = o => (o.first.hintLevel || 0) > 0;
  return {
    firstChoice: ratio(choice.filter(o => o.first.choiceMatch).length, choice.length),
    firstEvidence: ratio(evidence.filter(o => o.first.evidenceMatch).length, evidence.length),
    hints: ratio(first.filter(helped).length, first.length),
    teacherExplanation: ratio(reviewed.filter(o => o.review.outcome === 'success').length, reviewed.length),
    revisions: observations.filter(o => o.submissions > 1).length
  };
}

/** 도움과 정답: 혼자 정답 / 혼자 오답 / 도움 뒤 정답 / 도움 뒤 오답의 개수(선택형 첫 응답). */
export function helpOutcome(observations) {
  const out = { aloneRight: 0, aloneWrong: 0, helpedRight: 0, helpedWrong: 0 };
  for (const o of observations) {
    if (!o.first || typeof o.first.choiceMatch !== 'boolean') continue;
    const helped = (o.first.hintLevel || 0) > 0;
    out[`${helped ? 'helped' : 'alone'}${o.first.choiceMatch ? 'Right' : 'Wrong'}`]++;
  }
  return out;
}

/** 설명 4기준, 기준마다 0~2점(계획 4-4). 기준의 이름과 차례는 생각의 네 걸음(shared/thinking-process)과 같다. */
export const rubricCriteria = [
  { name: moveLabels.notice, levels: ['무관한 근거 또는 근거 없음', '필요한 근거 중 일부 제시', '질문에 필요한 근거를 모두 제시'] },
  { name: moveLabels.connect, levels: ['근거와 답의 관계를 설명하지 못함', '관계를 언급하지만 이유가 불충분', '근거가 답을 뒷받침하는 이유를 설명'] },
  { name: moveLabels.judge, levels: ['질문의 핵심 조건을 놓침', '일부 조건만 반영', '질문의 조건과 대상을 모두 반영'] },
  { name: moveLabels.express, levels: ['핵심 내용 오류 또는 설명 없음', '핵심은 맞지만 설명이 불완전', '핵심을 왜곡 없이 자기 문장으로 설명'] }
];
export const rubricMax = rubricCriteria.length * 2;
export const validRubric = value => Array.isArray(value) && value.length === rubricCriteria.length && value.every(v => Number.isInteger(v) && v >= 0 && v <= 2);
export const rubricTotal = rubric => validRubric(rubric) ? rubric.reduce((a, b) => a + b, 0) : null;

/** 설명 점수 묶음: 채점한 수, 합의 평균(8점 만점), 기준별 평균. 채점이 없으면 평균은 null. */
export function rubricSummary(rubrics) {
  const scored = rubrics.filter(validRubric);
  const mean = values => scored.length ? values.reduce((a, b) => a + b, 0) / scored.length : null;
  return {
    reviewed: scored.length,
    average: mean(scored.map(rubricTotal)),
    criterionAverages: rubricCriteria.map((_, i) => mean(scored.map(r => r[i])))
  };
}

/** 숫자 사전(계획 5-2). 화면이 어떤 숫자를 누구에게 보이는지 이 표를 따른다. parent·student: 'full' | 'words'(상태 말만) | 'count'(개수만) | null. */
export const metricDictionary = [
  { key: 'skillProfile', name: '기능 프로필', formula: '기능별 정답 수/문항 수와 상태', source: '진단', teacher: 'full', parent: 'words', student: 'words' },
  { key: 'courseStage', name: '코스 단계', formula: '학습 중 → 혼자 확인(n/5) → 새 상황 적용 → 유지', source: '코스', teacher: 'full', parent: 'full', student: 'full' },
  { key: 'independentChecks', name: '혼자 해낸 확인', formula: '성공한 독립 확인/검토 끝난 독립 확인', source: '성취 확인', teacher: 'full', parent: 'full', student: 'full' },
  { key: 'goalsConfirmed', name: '확인한 목표 수', formula: '기준을 채운 목표 수/이번 계획의 목표 수', source: '코스·성취 확인', teacher: 'full', parent: 'full', student: 'full' },
  { key: 'firstChoice', name: '첫 선택 정답', formula: '첫 선택 정답/선택형 첫 응답', source: '읽기 수업', teacher: 'full', parent: null, student: null },
  { key: 'firstEvidence', name: '첫 근거 포함', formula: '필요한 근거를 포함한 첫 응답/근거 확인 응답', source: '읽기 수업·성취 확인', teacher: 'full', parent: 'full', student: 'count' },
  { key: 'helpOutcome', name: '도움과 정답', formula: '혼자 정답·혼자 오답·도움 뒤 정답·도움 뒤 오답의 개수', source: '읽기 수업', teacher: 'full', parent: null, student: null },
  { key: 'rubric', name: '설명 점수', formula: '4기준 0~2점 합(8점)의 평균과 기준별 평균', source: '교사 채점', teacher: 'full', parent: 'full', student: 'words' },
  { key: 'modelReview', name: '시범 다시 봄', formula: '질문을 풀다가 시범을 다시 연 횟수. 점수에 넣지 않음', source: '읽기 수업', teacher: 'full', parent: null, student: null },
  { key: 'revisedAfterSelfCheck', name: '스스로 점검 뒤 고쳐 씀', formula: "스스로 점검에 '아직'이라고 답한 뒤 설명을 고쳐 낸 질문 수. 점수에 넣지 않음", source: '읽기 수업', teacher: 'full', parent: null, student: 'count' },
  { key: 'completion', name: '제출', formula: '제출/배정, 기한 지난 미제출 수', source: '배정', teacher: 'full', parent: 'count', student: 'count' },
  { key: 'examAccuracy', name: '모의고사 점수', formula: '정답/유효 문항, 100점 환산', source: '모의고사', teacher: 'full', parent: 'full', student: 'full' }
];
