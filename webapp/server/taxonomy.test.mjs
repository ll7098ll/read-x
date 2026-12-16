import test from 'node:test';
import assert from 'node:assert/strict';
import { auditTaxonomy } from './taxonomy-audit.mjs';
import { authoredDiagnostic } from './assessment-2026-12/index.mjs';
import { publicForm } from './placement-content.mjs';
import { readFileSync } from 'node:fs';
import { courseBundle, coursePolicyForFirstLesson } from './course-content.mjs';
import { courseOrder, legacyCourseLessonIds } from '../shared/learning-config.mjs';
import { skillOf, skillForGoal, goalCodesForSkill, subjectsOf, parseGoalId } from '../shared/taxonomy.mjs';

const lessons = JSON.parse(readFileSync(new URL('../src/data/corpusLessons.generated.json', import.meta.url), 'utf8'));

test('모든 자산의 꼬리표가 사전 안에 있다', () => {
  const { errors, counts } = auditTaxonomy();
  assert.deepEqual(errors, []);
  assert.equal(counts.diagnostic, 188); // 판본 6: 172 + 5·6학년 추가 16
  assert.equal(counts.check, 288);
  assert.equal(counts.lesson, 294);
  assert.equal(counts.lessonQuestion, 1470);
  // g16-course-5: 성취 확인 목표와 코스에 이은 수업 글이 모두 대응표의 그 기능 안에 있다(이전 판본은 175과제·68편이 어긋났다).
  assert.equal(counts.checkGoalOutsideCourse, undefined);
  assert.equal(counts.checkGoalUnlinked, undefined);
  assert.equal(counts.courseLessonOutsideCourse, undefined);
  assert.equal(counts.courseLesson, 108);
});

test('g16-course-5는 글·문항을 그대로 두고 목표와 이은 수업 글만 바꾸며, 옛 판본은 당시 자료를 다시 만든다', () => {
  for (const grade of [1, 3, 6]) for (const course of courseOrder) {
    const now = courseBundle(grade, course, lessons), old = courseBundle(grade, course, lessons, { version: 'g16-course-4' });
    assert.equal(now.policyVersion, 'g16-course-5');
    assert.deepEqual(now.checks.map(({ goalId, ...q }) => q), old.checks.map(({ goalId, ...q }) => q));
    assert.deepEqual(old.training.map(l => l.id.replace('corpus-v2:', '')), legacyCourseLessonIds[grade].slice(courseOrder.indexOf(course) * 3, courseOrder.indexOf(course) * 3 + 3));
    for (const q of now.checks) assert.equal(skillForGoal(q.goalId), course);
    assert.equal(coursePolicyForFirstLesson(grade, course, old.training[0].id), old.training[0].id === now.training[0].id ? 'g16-course-5' : 'g16-course-4');
    assert.equal(coursePolicyForFirstLesson(grade, course, now.training[0].id), 'g16-course-5');
  }
  // 1학년 뜻 익히기: 낱말 뜻 문항 8개가 이제 V2-1(낱말 뜻 짐작) 목표이고 V2-1 글 3편과 이어진다.
  const words = courseBundle(1, 'words', lessons);
  assert.ok(words.checks.every(q => q.goalId === 'G1-EXP-V2-1'));
  assert.ok(words.training.every(l => l.goalIds.includes('G1-EXP-V2-1')));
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
