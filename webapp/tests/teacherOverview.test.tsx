import React from "react";
import test from "node:test";
import assert from "node:assert/strict";
import { renderToStaticMarkup } from "react-dom/server";
import { TeacherOverview } from "../src/components/common/TeacherOverview";
import { ratio } from "../shared/report-metrics.mjs";

const cell = (n: number, d: number, status: string) => ({ ...ratio(n, d), status });
const data = {
  todo: { reviewWaiting: 3, placementWaiting: 1, overdue: 0, recheck: 1 },
  diagnosis: [{ studentId: "a", name: "가온", grade: 5, status: "provisional", cells: { words: cell(4, 4, "secure"), evidence: cell(1, 4, "practice"), connect: null, interpret: cell(2, 4, "check"), evaluate: cell(3, 4, "secure"), integrate: cell(4, 4, "secure") } }],
  courses: { counts: { words: [0, 0, 0, 0], evidence: [0, 1, 0, 0], connect: [0, 0, 0, 0], interpret: [0, 0, 0, 0], evaluate: [0, 0, 0, 0], integrate: [0, 0, 0, 0] },
    positions: [{ studentId: "a", name: "가온", course: "evidence", stage: 1, completed: [], independent: { successes: 2, total: 3, needed: 5 }, next: "서로 다른 날과 새 글에서 독립 수행을 확인해요", recheck: true }] },
  checks: [{ studentId: "a", name: "가온", independent: ratio(2, 3), items: [{ key: "1", label: "독립", outcome: "success", helped: false }] }],
  skillPerformance: ["words", "evidence", "connect", "interpret", "evaluate", "integrate"].map(skill => ({ skill, label: skill, firstChoice: ratio(skill === "words" ? 0 : 6, skill === "words" ? 0 : 8), firstEvidence: ratio(3, 4) })),
  help: { aloneRight: 10, aloneWrong: 2, helpedRight: 3, helpedWrong: 1 },
  weekly: [{ start: "2026-12-07", completion: ratio(4, 5), firstEvidence: ratio(3, 6), independentChecks: null }],
  items: [{ key: "x", title: "12월 모의고사", takers: 6, questions: [{ key: "q1", label: "1번 문항", counts: [1, 4, 1, 0, 0], answer: 1, unanswered: 0 }] }]
};

test("교사 대시보드: 6-2의 구역이 질문 순서대로, 숫자는 분자/분모로", () => {
  const out = renderToStaticMarkup(<TeacherOverview data={data} records={[]} />);
  const order = ["검토 대기", "반 진단 지도", "코스 진행", "기능별 수업 수행", "도움과 정답", "주차별 흐름", "문항 분석", "학생 상세"].map(w => w === "검토 대기" ? out.indexOf(w) : out.indexOf(`ui-card__title">${w}<`));
  assert.ok(order.every(i => i >= 0), "구역이 모두 있다");
  assert.deepEqual([...order].sort((a, b) => a - b), order, "질문 순서");
  assert.match(out, /<tfoot><tr><th scope="row">연습 필요<\/th><td class="num">0명<\/td><td class="num">1명<\/td>/);
  assert.match(out, /정보 확인 · 혼자 확인 · 1명|evidence/);
  assert.match(out, /정답 4\/6 · 66.7%/);
  assert.match(out, /href="#\/teacher\/review"/);
  assert.doesNotMatch(out, /순위|백분위/);
  assert.match(out, /기록 없음/, "어휘·문장 첫 선택 정답은 분모 0");
});

test("교사 대시보드: 기록이 없으면 빈 안내만", () => {
  const empty = { ...data, diagnosis: [], courses: { counts: data.courses.counts, positions: [] }, checks: [], items: [], weekly: [] };
  const out = renderToStaticMarkup(<TeacherOverview data={empty} records={[]} />);
  assert.match(out, /제출된 진단이 아직 없습니다/);
  assert.match(out, /시작한 코스 계획이 아직 없습니다/);
  assert.match(out, /채점한 모의고사가 없습니다/);
});
