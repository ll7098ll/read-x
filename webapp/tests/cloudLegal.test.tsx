import React from 'react';
import test from 'node:test';
import assert from 'node:assert/strict';
import { renderToStaticMarkup } from 'react-dom/server';
import { CloudLegal } from '../src/next/CloudLegal';
import { cloudLegal } from '../src/data/cloudLegal';

test('Firebase 문서 화면은 확정 본문이 없으면 게시 전이라고 알린다', () => {
  const markup = renderToStaticMarkup(<CloudLegal documents={null}/>);
  assert.match(markup, /아직 게시 전입니다/);
  assert.equal(markup.match(/>게시 전</g)?.length, 2);
  assert.match(markup, /href="#\/">첫 화면으로/);
});

test('Firebase 문서 화면은 게시한 처리방침과 이용조건을 버전·시행일과 함께 그대로 보여 준다', () => {
  const markup = renderToStaticMarkup(<CloudLegal back={{ href: '#/', label: '프로필 만들기로' }} documents={{
    version: '검사 1', effectiveDate: '2099-01-01',
    privacyPolicy: '검사용 처리방침 <b>본문</b>\n둘째 줄', importantTerms: '검사용 중요 조건', terms: '검사용 이용조건 전문',
  }}/>);
  assert.doesNotMatch(markup, /게시 전/);
  assert.match(markup, /버전 검사 1 · 시행일 2099-01-01/);
  assert.match(markup, /검사용 처리방침 &lt;b&gt;본문&lt;\/b&gt;\n둘째 줄/);
  assert.match(markup, /검사용 중요 조건/);
  assert.match(markup, /검사용 이용조건 전문/);
  assert.match(markup, /프로필 만들기로/);
});

test('저장소의 Firebase 문서는 빈 본문으로 게시되지 않는다', () => {
  if (cloudLegal === null) return;
  for (const key of ['version', 'effectiveDate', 'privacyPolicy', 'terms'] as const) assert.ok(cloudLegal[key].trim(), key);
});
