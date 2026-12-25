import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { exam, transfers, allItems } from '../shared/g5-01.mjs';
import { pilotForms, pilotStandards } from '../shared/exam-forms/index.mjs';
import { build, passage, q, transfer } from '../shared/exam-forms/kit.mjs';
import { auditExamForm, examFormSpec, independentForms } from './exam-form-rules.mjs';
import { validateExamForm } from './exam-catalog.mjs';
import { createLocalExamClient } from '../shared/local-exam-client.mjs';
import { scoreAttempt } from '../shared/exam-grading.mjs';

const registry = JSON.parse(readFileSync(new URL('../../data/curriculum_2022/achievement_standards.json', import.meta.url)));

test('every grade has a pilot form that follows its blueprint and the authoring rules', () => {
  for (const form of pilotForms) {
    const { issues } = auditExamForm(form, pilotStandards[form.id], registry);
    assert.deepEqual(issues, [], form.id);
  }
  const grades = new Set([exam, ...pilotForms].map(form => form.grade));
  assert.deepEqual([...grades].sort(), [1, 2, 3, 4, 5, 6]);
  assert.equal(new Set(pilotForms.map(form => form.id)).size, pilotForms.length);
  for (const form of [exam, ...pilotForms]) {
    const spec = examFormSpec[form.grade];
    assert.equal(allItems(form).length, spec.items, form.id);
    assert.ok(allItems(form).every(item => item.options.length === spec.options), form.id);
  }
});

test('rounds do not share a passage family or body with each other or with the grade 5 first round', () => {
  assert.ok(independentForms([{ ...exam, transfers }, ...pilotForms]));
  const titles = [exam, ...pilotForms].flatMap(form => form.passages.map(p => p.title));
  assert.equal(new Set(titles).size, titles.length);
});

test('a pilot form is already in the shape the reviewed catalog accepts', () => {
  for (const form of pilotForms) assert.doesNotThrow(() => validateExamForm(structuredClone(form)), form.id);
});

test('the audit blocks a long correct option, an absolute foil and a lopsided answer key', () => {
  const options = (correct, foil = '다른 것을 고릅니다') => [[correct, '글에 나온 내용과 같다.'], [foil, '글의 내용과 다르다.'], ['또 다른 것을 봅니다', '글에 없는 내용이다.']];
  const item = (skill, prompt, choice = options('알맞은 것을 고릅니다')) => q(skill, prompt, choice, 0, [1], '글의 첫 문단에서 단서를 찾아 답과 잇는다.');
  const { form, standards } = build({ id: 'g1-01', grade: 1, title: '검사 견본', minutes: 20 }, [
    passage('a', '독서', '목표 가', '첫 글', ['2국02-03'], ['가'.repeat(130)], [item('직접 확인', '하나를 고르세요.', options('알맞은 것을 아주 길게 풀어서 적어 놓은 선지입니다')),
      item('정보 연결', '둘을 고르세요.', options('알맞은 것을 고릅니다', '언제나 다른 것입니다')), item('추론', '셋을 고르세요.'), item('추론', '넷을 고르세요.')]),
    passage('b', '문학', '목표 나', '둘째 글', ['2국05-02'], ['나'.repeat(130)], [item('직접 확인', '다섯을 고르세요.'), item('정보 연결', '여섯을 고르세요.'), item('추론', '일곱을 고르세요.')]),
    passage('c', '문학', '목표 다', '셋째 글', ['2국05-02'], ['첫 줄\n둘째 줄\n셋째 줄', '넷째 줄\n다섯째 줄\n여섯째 줄'], [item('직접 확인', '여덟을 고르세요.'), item('정보 연결', '아홉을 고르세요.')]),
    passage('d', '언어·매체', '목표 라', '넷째 글', ['9국99-99'], ['다'.repeat(90)], [item('직접 확인', '열을 고르세요.'), item('정보 연결', '열하나를 고르세요.'), item('추론', '열둘을 고르세요.')]),
  ], ['목표 가', '목표 나', '목표 다', '목표 라'].map((goal, i) => transfer(goal, '새 글 ' + i, '라'.repeat(20 + i) + ' 근거가 되는 문장입니다. ' + '마'.repeat(20), '무엇인가요?', ['하나입니다', '둘입니다', '셋입니다'], i % 3, '근거가 되는 문장입니다.', '근거가 되는 문장에서 답을 찾는다.')));
  const { issues } = auditExamForm(form, standards, registry);
  for (const expected of ['정답 선지가 오답 평균보다 지나치게 김', '오답에 단정어', '정답 위치 분포 12/0/0', '정답이 모두 1번', '9국99-99가 원장에 없음']) {
    assert.ok(issues.some(issue => issue.includes(expected)), expected);
  }
});

test('hardened exam-form-rules blocks poem slashes, table caption authorSpeak, excludedKeywords, and transfer longest-correct skew', () => {
  const options = (correct, foil = '다른 것을 고릅니다') => [
    [correct, '글에 나온 내용과 같다.'],
    [foil, '글의 내용과 다르다.'],
    ['또 다른 것을 봅니다', '글에 없는 내용이다.'],
    ['네 번째 선택지입니다', '글의 설명과 다르다.'],
  ];
  const item = (skill, prompt, choice = options('알맞은 것을 고릅니다')) => q(skill, prompt, choice, 0, [1], '글의 첫 문단에서 단서를 찾아 답과 잇는다.');
  const { form, standards } = build({ id: 'g4-01', grade: 4, title: '강화 규칙 견본', minutes: 35 }, [
    passage('a', '독서', '목표 가', '첫 글', ['4과01-04'], ['지레의 원리 ' + '가'.repeat(530)], [
      item('직접 확인', '하나를 고르세요.'),
      item('정보 연결', '둘을 고르세요.', options('알맞은 것을 고릅니다', '늘 다른 것입니다')),
      item('추론', '셋을 고르세요.', options('알맞은 것을 고릅니다', '학생이 늘 것 같아서')),
      item('근거 판단', '넷을 고르세요.'),
    ], { caption: '가상 기록 표', columns: ['항목', '값'], rows: [['가', '1']] }),
    passage('b', '독서', '목표 나', '둘째 글', ['4국02-01'], ['나'.repeat(540)], [item('직접 확인', '다섯'), item('정보 연결', '여섯'), item('추론', '일곱'), item('새 상황 적용', '여덟')]),
    passage('c', '문학', '목표 다', '셋째 글', ['4국05-01'], ['다'.repeat(500)], [item('직접 확인', '아홉'), item('정보 연결', '열'), item('추론', '열하나'), item('근거 판단', '열둘')]),
    passage('d', '문학', '목표 라', '넷째 글', ['4국05-02'], ['줄1\n줄2\n줄3\n줄4\n줄5\n줄6', '줄7\n줄8\n줄9\n줄10\n줄11\n줄12'], [item('직접 확인', '열셋'), item('정보 연결', '열넷'), item('추론', '열다섯')]),
    passage('e', '언어·매체', '목표 마', '다섯째 글', ['4국06-01'], ['마'.repeat(450)], [item('직접 확인', '열여섯'), item('정보 연결', '열일곱'), item('추론', '열여덟'), item('근거 판단', '열아홉'), item('새 상황 적용', '스물')]),
  ], ['목표 가', '목표 나', '목표 다', '목표 라', '목표 마'].map((goal, i) => transfer(
    goal,
    '새 글 ' + i,
    i === 0 ? '첫 줄입니다 / 둘째 줄입니다 / 셋째 줄입니다 / 넷째 줄입니다. 근거가 되는 문장입니다. ' + '라'.repeat(15) : '라'.repeat(20 + i) + ' 근거가 되는 문장입니다. ' + '마'.repeat(20 + i),
    '무엇인가요?',
    i % 3 === 0 ? ['조금 더 긴 정답 선지입니다', '짧은 오답', '짧은 둘째'] : i % 3 === 1 ? ['짧은 오답', '조금 더 긴 정답 선지입니다', '짧은 둘째'] : ['짧은 오답', '짧은 둘째', '조금 더 긴 정답 선지입니다'],
    i % 3,
    '근거가 되는 문장입니다.',
    '근거가 되는 문장에서 답을 찾는다.',
  )));
  const { issues } = auditExamForm(form, standards, registry);
  for (const expected of ['배제 내용 \'지레의 원리\'', '표 제목에 시험·집필 지칭', '줄바꿈 사용', '새 글 확인 정답이 혼자 가장 긴 선지', '오답에 단정어 "늘 다른 것입니다"']) {
    assert.ok(issues.some(issue => issue.includes(expected)), `${expected} not in ${JSON.stringify(issues)}`);
  }
  assert.equal(issues.some(issue => issue.includes('학생이 늘 것 같아서')), false, 'verb 늘 것 must not false-positive as adverb 늘');
});

test('the demo assigns the first round of every grade and grades a lower-grade form on the device', async () => {
  const entries = new Map(), at = Date.UTC(2026, 11, 14);
  const client = createLocalExamClient({ storage: { getItem: key => entries.get(key), setItem: (key, value) => entries.set(key, value) }, now: () => at });
  const learner = await client('/dashboard', undefined, 'student');
  assert.deepEqual(learner.assignments.map(a => a.title), [1, 2, 3, 4, 5, 6].map(grade => `초${grade} 1회차 · 모의고사 체험`));
  assert.deepEqual(learner.assignments.map(a => a.optionCounts), [[3], [3], [4], [4], [5], [5]]);
  // 다시 들어와도 배정이 늘지 않는다.
  assert.equal((await client('/dashboard', undefined, 'student')).assignments.length, 6);
  const teacher = await client('/dashboard', undefined, 'teacher');
  assert.deepEqual(teacher.forms.map(form => form.id), [exam.id, ...pilotForms.map(form => form.id)]);

  const first = pilotForms.find(form => form.grade === 1), assignment = learner.assignments[0];
  const started = (await client(`/assignments/${assignment.id}/start`, {}, 'student')).attempt;
  const open = await client(`/attempts/${started.id}`, undefined, 'student');
  assert.equal(JSON.stringify(open).includes(first.passages[0].questions[0].reasons[0]), false, 'answers stay hidden while the attempt is open');
  await client(`/attempts/${started.id}/answers`, { changes: allItems(first).map(item => ({ id: item.id, choice: item.number === 1 ? (item.answer + 1) % 3 : item.answer, seq: 1 })) }, 'student');
  const result = scoreAttempt({ answers: Object.fromEntries(allItems(first).map(item => [item.id, item.number === 1 ? (item.answer + 1) % 3 : item.answer])), startedAt: 0, submittedAt: 1000 }, first);
  assert.equal(result.correct, 11);
  assert.equal(result.total, 12);
});

test('a demo record made before the grade forms keeps its grade 5 assignment and gains the other grades once', async () => {
  const entries = new Map(), at = Date.UTC(2026, 11, 14);
  const client = createLocalExamClient({ storage: { getItem: key => entries.get(key), setItem: (key, value) => entries.set(key, value) }, now: () => at });
  await client('/dashboard', undefined, 'student');
  const saved = JSON.parse(entries.get('readx:exam-demo:v1'));
  const guest = Object.values(saved.state.sessions)[0];
  delete guest.demoForms;
  saved.state.assignments = saved.state.assignments.filter(a => a.form.id === exam.id);
  const kept = saved.state.assignments[0].id;
  entries.set('readx:exam-demo:v1', JSON.stringify(saved));
  const again = await client('/dashboard', undefined, 'student');
  assert.equal(again.assignments.length, 6);
  assert.equal(again.assignments.filter(a => a.formId === exam.id).length, 1);
  assert.equal(again.assignments.find(a => a.formId === exam.id).id, kept);
});
