import React from 'react';
import test from 'node:test';
import assert from 'node:assert/strict';
import { renderToStaticMarkup } from 'react-dom/server';
import data from '../src/data/shortPractice.json';
import { PracticeSet, QuestionCard, type ShortPracticeSet } from '../src/next/ShortPractice';

test('every short Korean practice set renders its text and questions without showing answers first', () => {
  for (const set of data.sets as ShortPracticeSet[]) {
    const html = renderToStaticMarkup(<PracticeSet set={set} onBack={() => {}} />);
    assert.equal(html.split('class="spr-q"').length - 1, set.questions.length, set.id);
    assert.ok(!html.includes('예시 답 (') && !html.includes('맞았어요'), set.id);
    assert.ok(!html.includes('class="spr-evidence"') && !html.includes('class="spr-rubric"'), set.id);
  }
  for (let grade = 1; grade <= 6; grade++) assert.ok(data.sets.filter(s => s.grade === grade).length >= 15);
});

test('poem sets render line numbers and separate reader notes visually from poem stanzas', () => {
  const poemWithNotes = (data.sets as ShortPracticeSet[]).find(s => s.poem && s.notes && s.notes.length > 0);
  assert.ok(poemWithNotes, 'expected at least one poem set with reader notes');
  const html = renderToStaticMarkup(<PracticeSet set={poemWithNotes} onBack={() => {}} />);
  assert.ok(html.includes('class="spr-poem__lines"'), poemWithNotes.id);
  assert.equal(html.split('class="spr-poem__num"').length - 1, poemWithNotes.poem!.lines.length, poemWithNotes.id);
  assert.ok(html.includes('class="spr-notes"'), poemWithNotes.id);
  assert.ok(html.indexOf('class="spr-poem"') < html.indexOf('class="spr-notes"'), poemWithNotes.id);
  assert.ok(html.includes('시와 함께 보는 메모'), poemWithNotes.id);
});

test('revealed answers render evidence quotes and self-check rubric checkpoints', () => {
  const setWithRubric = (data.sets as ShortPracticeSet[]).find(s =>
    s.questions.some(q => !q.options && q.evidence?.length && q.rubric?.length),
  );
  assert.ok(setWithRubric, 'expected a set with open-ended evidence and rubric');
  const targetQ = setWithRubric.questions.find(q => !q.options && q.evidence?.length && q.rubric?.length)!;
  const openHtml = renderToStaticMarkup(
    <QuestionCard no={1} q={targetQ} value="내 답안" checked={true} onAnswer={() => {}} onCheck={() => {}} />,
  );
  assert.ok(openHtml.includes('예시 답 ('), targetQ.id);
  assert.ok(openHtml.includes('class="spr-evidence"'), targetQ.id);
  assert.ok(openHtml.includes('글에서 찾은 근거'), targetQ.id);
  assert.ok(openHtml.includes(targetQ.evidence![0]), targetQ.id);
  assert.ok(openHtml.includes('class="spr-rubric"'), targetQ.id);
  assert.ok(openHtml.includes('내 답 점검하기'), targetQ.id);
  assert.ok(openHtml.includes(targetQ.rubric![0]), targetQ.id);

  const choiceSet = (data.sets as ShortPracticeSet[]).find(s =>
    s.questions.some(q => q.options && q.evidence?.length),
  );
  assert.ok(choiceSet, 'expected a set with choice question and evidence');
  const choiceQ = choiceSet.questions.find(q => q.options && q.evidence?.length)!;
  const choiceHtml = renderToStaticMarkup(
    <QuestionCard no={2} q={choiceQ} value={String(choiceQ.answer)} checked={true} onAnswer={() => {}} onCheck={() => {}} />,
  );
  assert.ok(choiceHtml.includes('맞았어요.'), choiceQ.id);
  assert.ok(choiceHtml.includes('class="spr-evidence"'), choiceQ.id);
  assert.ok(!choiceHtml.includes('class="spr-rubric"'), choiceQ.id);
});
