import React from "react";
import test from "node:test";
import assert from "node:assert/strict";
import { renderToStaticMarkup } from "react-dom/server";
import { childReport, classReport, examRounds, optionSpread, readingObservations } from "../src/services/cloudReport";
import { ChildReport, StaffReport } from "../src/components/auth/CloudReportView";

const sub = (over: Record<string, unknown>) => ({ id: "s", at: "2026-12-08T01:00:00.000Z", choice: 1, evidence: ["p1"], reason: "글에 나와서요.", hintLevel: 0,
  choiceMatch: true, evidenceMatch: true, questionSnapshot: { skill: "추론", prompt: "왜?" }, passageSnapshot: { title: "물의 여행" }, ...over });
// 학생 계정의 저장 글(zustand persist 모양): 글 하나, 문항 셋, 하나는 고쳐 씀. 다시 푼 기록 하나.
const body = JSON.stringify({ version: 0, state: { sessions: {
  "g3-water-standard": { "progressive-v1": {
    responses: {
      q1: { submissions: [sub({ id: "a" })] },
      q2: { submissions: [sub({ id: "b", evidenceMatch: false, hintLevel: 1, choiceMatch: false, questionSnapshot: { skill: "직접 확인" } }), sub({ id: "c", reason: "둘째 문단을 보니 까닭이 보였어요.", questionSnapshot: { skill: "직접 확인" } })] },
      q3: { submissions: [] },
    },
    archives: [{ responses: { q1: { submissions: [sub({ id: "d", at: "2026-12-01T01:00:00.000Z", evidenceMatch: false })] } } }],
  } },
  "other-tool": { notes: [] },
} } });

test("배포판 읽기 기록: 저장 글에서 첫 응답을 꺼내 서버와 같은 계산으로 센다", () => {
  const os = readingObservations(body);
  assert.equal(os.length, 3, "응답 없는 문항과 다른 도구 기록은 뺀다");
  assert.equal(os[0].date, "2026-12-01", "날짜순");
  const r = childReport(os);
  assert.equal(r.passages, 2, "같은 글을 다시 풀면 한 번 더");
  assert.equal(r.evidenceFound, 1);
  assert.deepEqual(r.changed, { title: "물의 여행", first: "글에 나와서요.", latest: "둘째 문단을 보니 까닭이 보였어요." });
  const interpret = r.skills.find(s => s.skill === "interpret")!;
  assert.deepEqual([interpret.firstEvidence.numerator, interpret.firstEvidence.denominator], [1, 2]);
  assert.deepEqual(readingObservations("{깨진 글"), []);
  assert.deepEqual(readingObservations(null), []);
});

test("배포판 모의고사: 선지 분포, 학생·보호자는 공개한 회차만", () => {
  const form = { id: "f", title: "1회", passages: [{ questions: [{ id: "q1", options: ["가", "나", "다", "라"], answer: 2 }, { id: "q2", options: ["가", "나", "다", "라"], answer: 0 }] }] };
  const at = (n: number) => ({ toMillis: () => n });
  const attempts = [
    { studentUid: "a", assignmentId: "x", status: "submitted", answers: { q1: 2, q2: 3 }, score: 1, maxScore: 2, submittedAt: at(2) },
    { studentUid: "b", assignmentId: "x", status: "submitted", answers: { q1: 1 }, score: 0, maxScore: 2, submittedAt: at(3) },
    { studentUid: "c", assignmentId: "x", status: "in_progress", answers: { q1: 2 }, score: null, maxScore: null },
  ];
  const s = optionSpread(form, attempts);
  assert.equal(s.takers, 2);
  assert.deepEqual(s.questions[0].counts, [0, 1, 1, 0]);
  assert.equal(s.questions[1].unanswered, 1);
  const assignments = [{ id: "x", title: "1회", contentId: "f", resultsReleased: false }, { id: "y", title: "2회", contentId: "f", resultsReleased: true }];
  const mine = [attempts[0], { ...attempts[0], assignmentId: "y", score: 2, submittedAt: at(5) }];
  assert.deepEqual(examRounds(assignments, mine, true)[0].points.map(p => p.key), ["y"]);
  assert.deepEqual(examRounds(assignments, mine, false)[0].points.map(p => p.key), ["x", "y"]);
  assert.deepEqual(examRounds(assignments, [], true), []);
});

test("배포판 리포트 화면: 교사는 학생별 표와 그림, 기록을 못 읽은 학생은 따로 말한다", () => {
  const os = readingObservations(body);
  const report = classReport([{ uid: "a", name: "가온" }, { uid: "b", name: "나래" }], new Map([["a", os], ["b", null]]));
  const out = renderToStaticMarkup(<StaffReport data={{ className: "반", report, exams: [], scores: [{ uid: "a", rounds: [] }] }} />);
  assert.match(out, /1명의 읽기 기록은 아직 볼 수 없습니다/);
  assert.match(out, /기록을 볼 수 없음/);
  assert.match(out, /가온<\/th><td class="num">2편/);
  assert.match(out, /진단 결과와 코스 단계는 학원 계정 서버에서만/);
  assert.match(out, /제출된 모의고사가 아직 없습니다/);
  const child = renderToStaticMarkup(<ChildReport child={{ uid: "a", name: "가온", readable: true, report: childReport(os), rounds: [] }} audience="parent" />);
  assert.match(child, /가온 · 이번까지의 읽기/);
  assert.match(child, /달라진 생각/);
  assert.doesNotMatch(child + out, /예시|순위|백분위/);
});
