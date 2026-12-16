import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  ratio, ratioText, percentText, skillStatus, statusWords, includesRequiredEvidence,
  firstResponseMetrics, helpOutcome, validRubric, rubricTotal, rubricSummary, rubricMax, metricDictionary
} from '../shared/report-metrics.mjs';
import { ratio as overviewRatio } from './overview-service.mjs';
import { placementStatusLabels, skillStatus as placementSkillStatus } from './placement-content.mjs';

test('비율은 한 자리 소수, 분모가 5보다 작으면 %를 보이지 않는다', () => {
  assert.deepEqual(ratio(1, 3), { numerator: 1, denominator: 3, percent: 33.3 });
  assert.deepEqual(ratio(0, 0), { numerator: 0, denominator: 0, percent: null });
  assert.equal(ratioText(ratio(6, 8)), '6/8 · 75%');
  assert.equal(ratioText(ratio(3, 4)), '3/4');
  assert.equal(ratioText(ratio(0, 0)), '—');
  assert.equal(ratioText(ratio(2, 3), { unit: '편' }), '2/3편');
  assert.equal(percentText(ratio(0, 0)), '—');
  assert.equal(overviewRatio, ratio, '서버 리포트가 같은 함수를 쓴다');
});

test('상태 말 네 가지와 오답 개수 잣대는 진단과 리포트가 같다', () => {
  assert.deepEqual(Object.values(statusWords), ['확인됨', '더 확인 필요', '연습 필요', '아직 안 봄']);
  assert.deepEqual([0, 1, 2, 3, 4].map(skillStatus), ['secure', 'secure', 'check', 'practice', 'practice']);
  assert.equal(placementSkillStatus, skillStatus);
  for (const key of ['secure', 'check', 'practice']) assert.equal(placementStatusLabels[key], statusWords[key]);
});

test('근거 일치는 필요한 근거를 모두 포함하는지로 본다', () => {
  assert.equal(includesRequiredEvidence([1, 2], [2, 1]), true);
  assert.equal(includesRequiredEvidence([1, 2], [0, 1, 2]), true, '다른 문장을 함께 골라도 일치');
  assert.equal(includesRequiredEvidence([1, 2], [1]), false);
  assert.equal(includesRequiredEvidence(['s1'], ['s1', 's4']), true);
  assert.equal(includesRequiredEvidence([1], null), false);
});

test('첫 응답 지표와 도움과 정답', () => {
  const obs = [
    { first: { choiceMatch: true, evidenceMatch: true, hintLevel: 0 }, submissions: 1, review: { outcome: 'success' } },
    { first: { choiceMatch: false, evidenceMatch: true, hintLevel: 1 }, submissions: 2, review: { outcome: 'needs_support' } },
    { first: { choiceMatch: null, evidenceMatch: false, hintLevel: 0 }, submissions: 1, review: null },
    { first: { choiceMatch: true, evidenceMatch: null, hintLevel: 2 }, submissions: 1, review: null },
    { first: null, submissions: 0, review: null }
  ];
  const m = firstResponseMetrics(obs);
  assert.deepEqual(m.firstChoice, ratio(2, 3));
  assert.deepEqual(m.firstEvidence, ratio(2, 3));
  assert.deepEqual(m.hints, ratio(2, 4));
  assert.deepEqual(m.teacherExplanation, ratio(1, 2));
  assert.equal(m.revisions, 1);
  assert.deepEqual(helpOutcome(obs), { aloneRight: 1, aloneWrong: 0, helpedRight: 1, helpedWrong: 1 });
});

test('설명 4기준 점수', () => {
  assert.equal(validRubric([2, 1, 0, 2]), true);
  assert.equal(validRubric([3, 1, 0, 2]), false);
  assert.equal(rubricTotal([2, 1, 0, 2]), 5);
  assert.equal(rubricMax, 8);
  assert.deepEqual(rubricSummary([[2, 2, 2, 2], [0, 1, 0, 1], null]), { reviewed: 2, average: 5, criterionAverages: [1, 1.5, 1, 1.5] });
  assert.deepEqual(rubricSummary([]), { reviewed: 0, average: null, criterionAverages: [null, null, null, null] });
});

test('숫자 사전은 순위·백분위·종합 지수를 두지 않고, 학부모에게는 첫 선택 정답과 도움 내역을 보이지 않는다', () => {
  const keys = metricDictionary.map(m => m.key);
  assert.equal(new Set(keys).size, keys.length);
  assert.ok(!keys.some(k => /rank|percentile|composite|index$|readingAge|literacyAge/i.test(k)));
  for (const key of ['firstChoice', 'helpOutcome']) assert.equal(metricDictionary.find(m => m.key === key).parent, null);
});

test('서버 리포트와 체험 화면은 계산을 따로 두지 않는다', () => {
  const read = path => readFileSync(new URL(path, import.meta.url), 'utf8');
  const overview = read('./overview-service.mjs'), client = read('../src/services/reportMetrics.ts');
  assert.match(overview, /from '\.\.\/shared\/report-metrics\.mjs'/);
  assert.match(client, /from "\.\.\/\.\.\/shared\/report-metrics\.mjs"/);
  assert.doesNotMatch(overview, /Math\.round/);
  assert.doesNotMatch(client, /Math\.round/);
});
