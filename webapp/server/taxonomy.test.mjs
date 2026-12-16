import test from 'node:test';
import assert from 'node:assert/strict';
import { auditTaxonomy } from './taxonomy-audit.mjs';
import { authoredDiagnostic } from './assessment-2026-12/index.mjs';
import { publicForm } from './placement-content.mjs';
import { skillOf, skillForGoal, goalCodesForSkill, subjectsOf, parseGoalId } from '../shared/taxonomy.mjs';

test('모든 자산의 꼬리표가 사전 안에 있다', () => {
  const { errors, counts } = auditTaxonomy();
  assert.deepEqual(errors, []);
  assert.equal(counts.diagnostic, 188); // 판본 6: 172 + 5·6학년 추가 16
  assert.equal(counts.check, 288);
  assert.equal(counts.lesson, 294);
  assert.equal(counts.lessonQuestion, 1470);
  // 대응표와 어긋난 성취 확인은 모두 코스에 이은 수업 글의 목표를 물려받은 것이다(표가 아니라 배치의 문제).
  assert.equal(counts.checkGoalInherited, counts.checkGoalOutsideCourse);
});

test('대응표는 학년군마다 목표 번호를 기능 하나에만 잇는다', () => {
  assert.equal(skillForGoal('G1-EXP-V1-2'), 'words');
  assert.equal(skillForGoal('G4-EXP-V1-2'), 'connect');
  assert.equal(skillForGoal('G6-EXP-W3'), 'integrate');
  assert.deepEqual(goalCodesForSkill(5, 'evidence'), ['V1-1']);
  assert.equal(parseGoalId('G7-EXP-V1-1'), null);
});

test('기능·읽기 행동·목표 어느 꼬리표로도 기능을 읽는다', () => {
  assert.equal(skillOf({ skill: 'connect' }), 'connect');
  assert.equal(skillOf({ skill: '근거 판단' }), 'evaluate');
  assert.equal(skillOf({ goalId: 'G3-EXP-V2-4' }), 'interpret');
  assert.equal(skillOf({ skill: '모름' }), null);
});

test('교과 칸의 묶음 표기를 기본 교과로 푼다', () => {
  assert.deepEqual(subjectsOf('통합(계절)'), ['통합교과']);
  assert.deepEqual(subjectsOf('수학·사회'), ['수학', '사회']);
});

test('진단 문항은 목표 번호와 교과를 갖고, 학생에게 보내는 문항에는 싣지 않는다', () => {
  const form = authoredDiagnostic(5, 'extend', 'g16-placement-6');
  for (const q of form.questions) {
    assert.match(q.goalId, /^G5-EXP-/);
    assert.equal(skillForGoal(q.goalId), q.skill);
    assert.ok(q.subject);
  }
  assert.ok(form.passages.every(p => p.subject));
  for (const q of publicForm(form).questions) assert.equal('goalId' in q, false);
});
