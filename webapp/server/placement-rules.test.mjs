// 진단 g16-placement-6 규칙 시험(2026-12-16 계획 4-3). 판본 5 응시는 그대로 다시 만들어지는지도 본다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { placementForm, placementFormAtVersion, recommend, branchFor, commonBranch, skillStatus, placementVersion } from './placement-content.mjs';
import { authoredGrades } from './assessment-2026-12/index.mjs';
import { diagnosticAdditions } from './assessment-2026-12/diagnostic-v6-additions.mjs';
import { auditDiagnosticAdditions } from './assessment-authoring-rules.mjs';
import { placementProfiles, gradeProfiles } from '../shared/learning-config.mjs';

const grades = [1, 2, 3, 4, 5, 6];
const choice = form => form.questions.filter(q => q.options.length);
const wrongChoice = q => ({ choice: (q.answer + 1) % q.options.length });
// 기능별로 틀릴 개수를 정해 답안을 만든다. 나머지는 정답.
// fromEnd면 뒤(분기 단계)의 문항부터 틀리게 한다.
function answersFor(form, wrongBySkill = {}, { fromEnd = false } = {}) {
  const left = { ...wrongBySkill }, answers = {};
  for (const q of fromEnd ? [...form.questions].reverse() : form.questions) {
    if (!q.options.length) { answers[q.id] = { text: '설명', evidence: [0] }; continue; }
    answers[q.id] = left[q.skill] > 0 ? (left[q.skill]--, wrongChoice(q)) : { choice: q.answer };
  }
  return answers;
}
const counts = form => choice(form).reduce((c, q) => ({ ...c, [q.skill]: (c[q.skill] || 0) + 1 }), {});

test('판본 6이 기본이고, 5·6학년은 끝났을 때 여섯 기능이 4문항씩이다', () => {
  assert.equal(placementVersion, 'g16-placement-6');
  for (const grade of grades) for (const branch of ['support', 'extend']) {
    const form = placementForm(grade, branch);
    assert.equal(form.version, 'g16-placement-6');
    assert.equal(form.questions.length, placementProfiles[grade].totalCount, `${grade} ${branch}`);
    const c = counts(form), values = Object.values(c);
    assert.ok(values.every(v => v === values[0]), `${grade} ${branch} ${JSON.stringify(c)}`);
    if (grade >= 5) { assert.equal(Object.keys(c).length, 6); assert.equal(values[0], 4); }
  }
});

test('추가 문항은 원고 규칙(선지 수·정답 위치·정답만 긴 선지)을 지킨다', () => {
  for (const grade of grades) assert.deepEqual(auditDiagnosticAdditions(authoredGrades[grade], grade, diagnosticAdditions).issues, [], `초${grade}`);
});

test('분기는 공통 단계 전체 정답 수로 가른다: 한 문제 오답으로는 쉬운 글로 가지 않는다', () => {
  for (const grade of grades) {
    const form = placementForm(grade), qs = choice(form), need = Math.ceil(qs.length * 2 / 3);
    const withWrong = k => Object.fromEntries(qs.map((q, i) => [q.id, i < k ? wrongChoice(q) : { choice: q.answer }]));
    assert.equal(branchFor(form, withWrong(1)), 'extend', `초${grade} 1문항 오답`);
    assert.equal(commonBranch(form, withWrong(qs.length - need)), 'extend', `초${grade} 경계`);
    assert.equal(commonBranch(form, withWrong(qs.length - need + 1)), 'support', `초${grade} 경계 아래`);
  }
});

test('기능 상태는 오답 수로 정한다', () => {
  assert.deepEqual([0, 1, 2, 3, 4].map(skillStatus), ['secure', 'secure', 'check', 'practice', 'practice']);
});

test('연습 필요가 있으면 그 가운데 가장 앞선 기능, 보충은 최대 2개', () => {
  const form = placementForm(5, 'support');
  const r = recommend(form, answersFor(form, { evidence: 3, interpret: 4, evaluate: 2, integrate: 2 }));
  assert.equal(r.course, 'evidence');
  assert.deepEqual(r.candidates.map(c => c.course), ['evidence']);
  assert.deepEqual(r.supplements, ['추론·해석', '근거 평가']);
  assert.equal(r.profile.find(p => p.skill === 'interpret').status, 'practice');
  assert.match(r.reason, /정보 확인에서 4문항 중 3문항/);
});

test('더 확인 필요만 있으면 후보 둘을 보인다', () => {
  const form = placementForm(6, 'extend');
  const two = recommend(form, answersFor(form, { connect: 2, evaluate: 2 }));
  assert.equal(two.course, 'connect');
  assert.deepEqual(two.candidates.map(c => c.course), ['connect', 'evaluate']);
  const one = recommend(form, answersFor(form, { words: 2 }));
  assert.deepEqual(one.candidates.map(c => c.course), ['words', 'integrate']);
});

test('잰 기능을 모두 확인하면 이미 확인한 코스가 아니라 다음 기능으로 간다', () => {
  const expected = { 1: 'interpret', 2: 'interpret', 3: 'evaluate', 4: 'evaluate', 5: 'integrate', 6: 'integrate' };
  for (const grade of grades) {
    const form = placementForm(grade, 'extend'), r = recommend(form, answersFor(form));
    assert.equal(r.course, expected[grade], `초${grade}`);
    assert.ok(r.profile.every(p => p.status === 'secure'));
    assert.equal(r.unmeasured.length, grade <= 2 ? 3 : grade <= 4 ? 2 : 0);
    assert.ok(r.unmeasured.every(p => p.status === 'unmeasured'));
  }
});

test('글 수준은 분기와 분기 정답 수로 정한다(낱말만 맞혀도 기준글이 되지 않는다)', () => {
  const support = placementForm(4, 'support');
  // 낱말은 다 맞히고 나머지 기능을 모두 틀린 답안: 판본 5에서는 '기준글'이었다.
  const wordsOnly = recommend(support, answersFor(support, { evidence: 5, connect: 5, interpret: 5 }));
  assert.equal(wordsOnly.level, 'supported');
  assert.equal(recommend(support, answersFor(support)).level, 'standard');
  const extend = placementForm(5, 'extend');
  assert.equal(recommend(extend, answersFor(extend, { words: 1 }, { fromEnd: true })).level, 'challenge');
  assert.equal(recommend(extend, answersFor(extend, { evidence: 2 }, { fromEnd: true })).level, 'standard');
});

test('판본 5 응시는 당시 문항과 당시 규칙으로 그대로 다시 만들어진다', () => {
  for (const grade of grades) for (const branch of [null, 'support', 'extend']) {
    const v5 = placementFormAtVersion(grade, branch, 'g16-placement-5'), v6 = placementFormAtVersion(grade, branch, 'g16-placement-6');
    assert.equal(v5.version, 'g16-placement-5');
    assert.equal(v5.questions.length, branch ? gradeProfiles[grade].totalCount : gradeProfiles[grade].commonCount);
    // 판본 5의 문항은 판본 6에 같은 id·같은 내용으로 모두 들어 있다(새 문항만 더해짐).
    const byId = new Map(v6.questions.map(q => [q.id, q]));
    for (const q of v5.questions) assert.deepEqual(byId.get(q.id), q, `${grade} ${branch} ${q.id}`);
  }
  const v5 = placementFormAtVersion(5, 'extend', 'g16-placement-5');
  const legacy = recommend(v5, answersFor(v5));
  assert.equal(legacy.course, 'evaluate');
  assert.equal(legacy.policyVersion, 'g16-placement-5');
  assert.equal('candidates' in legacy, false);
  const common5 = placementFormAtVersion(5, null, 'g16-placement-5');
  assert.equal(branchFor(common5, answersFor(common5, { words: 1 })), 'support');
});
