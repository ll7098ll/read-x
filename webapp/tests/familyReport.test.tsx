import React from "react";
import test from "node:test";
import assert from "node:assert/strict";
import { renderToStaticMarkup } from "react-dom/server";
import { FamilyReports } from "../src/components/common/FamilyReport";
import { ratio } from "../shared/report-metrics.mjs";

const skills = ["words", "evidence", "connect", "interpret", "evaluate", "integrate"].map((skill, i) => ({
  skill, label: skill, firstEvidence: ratio(i, 6), status: i === 2 ? "practice" : "secure", statusWord: i === 2 ? "연습 필요" : "확인됨", ...(i === 1 ? { previous: ratio(2, 6) } : {}) }));
const kid = (grade: number, band: string) => ({
  studentId: "a", name: "가온", grade, band, readCount: 7, evidenceFound: 12, teacherExplanation: ratio(5, 6),
  start: { course: "connect", courseName: "관계 엮기", at: 0 }, position: { course: "connect", stage: 1, completed: [], next: "서로 다른 날과 새 글에서 독립 수행을 확인해요" },
  skills, independent: ratio(3, 4), checks: [{ key: "1", label: "혼자 확인", outcome: "success", helped: false }],
  changed: { title: "물의 여행", prompt: "왜 그렇게 생각했나요?", first: "처음 생각", latest: "고친 생각", teacherNote: "두 문단을 이었어요." },
  exams: { series: [{ key: "s", label: "기본 시간", points: [{ key: "1", label: "11/2 1회", value: ratio(14, 24) }, { key: "2", label: "12/1 2회", value: ratio(18, 24) }] }],
    latest: { title: "2회", correct: 18, total: 24, wrong: 6, domains: [{ label: "문학", correct: 8, total: 12 }], skills: [{ label: "추론", correct: 4, total: 6 }] } },
  next: { course: "connect", courseName: "관계 엮기", goal: "독립 수행", homeQuestion: "글에서 무엇 때문에 무슨 일이 일어났는지 이어서 말해 줄래?" }
});

test("학부모 리포트: 6-3 구역, 상태 말, 지난 기간, 집에서 할 질문, 진단 점수는 없다", () => {
  const out = renderToStaticMarkup(<FamilyReports family={[kid(3, "middle")]} role="parent" />);
  for (const t of ["이번 기간 한눈에", "시작점과 지금", "읽기 기능", "달라진 생각", "모의고사", "다음 목표와 집에서 할 질문"]) assert.ok(out.includes(`ui-card__title">${t}<`), t);
  assert.match(out, /관계 엮기 코스의 혼자 확인 단계/);
  assert.match(out, /연습 필요/);
  assert.match(out, /지난 기간/);
  assert.match(out, /3\/4/);
  assert.match(out, /8\/12</, "영역별은 개수만");
  assert.doesNotMatch(out, /8\/12 · /);
  assert.match(out, /무엇 때문에 무슨 일이/);
});

test("학생 리포트: 1·2학년은 큰 숫자와 지금 칸만, 3·4학년은 근거 개수와 확인 흐름, 5·6학년은 모의고사까지", () => {
  const lower = renderToStaticMarkup(<FamilyReports family={[kid(1, "lower")]} role="student" />);
  assert.match(lower, /12개/); assert.doesNotMatch(lower, /혼자 해낸 확인/); assert.equal((lower.match(/data-state="done"/g) || []).length, 0);
  assert.doesNotMatch(lower, /모의고사/);
  const middle = renderToStaticMarkup(<FamilyReports family={[kid(3, "middle")]} role="student" />);
  assert.match(middle, /생각의 계단/); assert.match(middle, /혼자 해낸 확인 3\/4/); assert.doesNotMatch(middle, /모의고사/);
  assert.doesNotMatch(middle, /\d+\/6 · /, "수업 기록은 %없이 개수");
  const upper = renderToStaticMarkup(<FamilyReports family={[kid(5, "upper")]} role="student" />);
  assert.match(upper, /다시 볼 오답 <b class="num">6개/); assert.match(upper, /읽기 행동별 맞힌 문항/);
  assert.doesNotMatch(upper + middle + lower, /순위|백분위|평균보다/);
});
