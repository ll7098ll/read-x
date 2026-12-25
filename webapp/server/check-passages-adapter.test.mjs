import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { courseOrder } from '../shared/learning-config.mjs';
import { loadCheckPassages, publicCheckPassage, supplementaryCheckPool } from './check-passages-adapter.mjs';
import { supplementaryChecks } from './course-content.mjs';

test('loadCheckPassages loads all 192 independent/transfer check passages mapped to valid courses with structured schemas', () => {
  const passages = loadCheckPassages({ reload: true });
  assert.equal(passages.length, 192);
  assert.equal(new Set(passages.map(p => p.id)).size, 192);

  let withTable = 0, writingItems = 0, openItems = 0, choiceItems = 0;
  for (const p of passages) {
    assert.ok(p.grade >= 1 && p.grade <= 6, p.id);
    assert.ok(courseOrder.includes(p.course), `${p.id} -> ${p.course}`);
    assert.ok(['independent_check', 'transfer_check'].includes(p.purpose), p.id);
    assert.ok(['B', 'C'].includes(p.formKind), p.id);
    assert.equal(p.noHint, true, p.id);
    assert.equal(p.review.state, 'draft', `${p.id} must keep honest draft state`);
    assert.equal(p.review.publication, 'unpublished', `${p.id} must keep honest unpublished state`);
    if (p.table) {
      withTable++;
      assert.ok(Array.isArray(p.table.columns) && p.table.columns.length >= 2, p.id);
      assert.ok(Array.isArray(p.table.rows) && p.table.rows.length >= 1, p.id);
    }
    for (const item of p.items) {
      assert.equal(item.noHint, true, item.id);
      if (item.responseKind === 'choice') {
        choiceItems++;
        assert.ok(item.options.length >= 3 && item.answer >= 0 && item.answer < item.options.length, item.id);
      } else {
        openItems++;
        assert.ok(Array.isArray(item.acceptance.notAccepted), `${item.id} notAccepted must be array`);
        assert.ok(item.acceptance.requiredMeaning.length > 0, item.id);
        if (item.responseKind === 'writing') {
          writingItems++;
          assert.ok(Array.isArray(item.rubric) && item.rubric.length >= 2, item.id);
        }
      }
    }
  }
  assert.ok(withTable > 0, 'check passages include structured tables');
  assert.ok(writingItems >= 60, 'check passages include writing tasks');
  assert.ok(openItems > 0 && choiceItems > 0);
});

test('supplementaryChecks gates unpublished drafts by default and covers all 36 grade x course cells when previewing drafts', () => {
  for (let grade = 1; grade <= 6; grade++) {
    for (const course of courseOrder) {
      assert.deepEqual(supplementaryChecks(grade, course), [], `live default excludes unpublished drafts (${grade}:${course})`);
      const drafts = supplementaryChecks(grade, course, { includeUnpublished: true });
      assert.ok(drafts.length >= 2, `${grade}:${course} should have at least B and C passages`);
      const b = supplementaryCheckPool(grade, course, { purpose: 'independent_check', includeUnpublished: true });
      const c = supplementaryCheckPool(grade, course, { purpose: 'transfer_check', includeUnpublished: true });
      assert.ok(b.length >= 1 && c.length >= 1, `${grade}:${course} needs both B and C`);
    }
  }
});

test('publicCheckPassage strips answer keys, optionReasons, acceptance criteria, rubrics, evidence and feedback', () => {
  const sample = loadCheckPassages().find(p => p.items.some(i => i.responseKind === 'choice') && p.items.some(i => i.responseKind !== 'choice'));
  assert.ok(sample);
  const pub = publicCheckPassage(sample);
  assert.equal(pub.noHint, true);
  for (const item of pub.items) {
    for (const secret of ['answer', 'optionReasons', 'acceptance', 'rubric', 'evidence', 'feedback']) {
      assert.equal(secret in item, false, `public view leaked ${secret}`);
    }
  }
});

test('raw JSON files store acceptance.notAccepted as an array across all 192 passages', () => {
  for (let g = 1; g <= 6; g++) {
    for (const pack of ['reading_a', 'reading_b_writing']) {
      const raw = JSON.parse(readFileSync(new URL(`../../data/curriculum_2022/check_passages/g${g}_${pack}.json`, import.meta.url), 'utf8'));
      for (const p of raw.passages) {
        for (const item of p.items) {
          if (item.acceptance) {
            assert.ok(Array.isArray(item.acceptance.notAccepted), `${item.id}: notAccepted must be an array`);
          }
        }
      }
    }
  }
});
