import React from 'react';
import test from 'node:test';
import assert from 'node:assert/strict';
import { renderToStaticMarkup } from 'react-dom/server';
import data from '../src/data/shortPractice.json';
import { PracticeSet, type ShortPracticeSet } from '../src/next/ShortPractice';

test('every short Korean practice set renders its text and questions without showing answers first', () => {
  for (const set of data.sets as ShortPracticeSet[]) {
    const html = renderToStaticMarkup(<PracticeSet set={set} onBack={() => {}} />);
    assert.equal(html.split('class="spr-q"').length - 1, set.questions.length, set.id);
    assert.ok(!html.includes('예시 답 (') && !html.includes('맞았어요'), set.id);
  }
  for (let grade = 1; grade <= 6; grade++) assert.ok(data.sets.filter(s => s.grade === grade).length >= 15);
});
