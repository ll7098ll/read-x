import React from "react";
import test from "node:test";
import assert from "node:assert/strict";
import { renderToStaticMarkup } from "react-dom/server";
import { FractionBars, CellMap, DotRow, CourseStairs, WeekColumns, FourWayBar, OptionSpread, RoundDots } from "../src/ui/charts";
import { ratio } from "../shared/report-metrics.mjs";

const html = (el: React.ReactElement) => renderToStaticMarkup(el);
const skills = [{ key: "words", label: "어휘·문장" }, { key: "evidence", label: "정보 확인" }];

test("그림 부품: 모두 그림/표 전환과 읽어 주기 요약을 갖고, 숫자는 같은 말로 적는다", () => {
  const out = html(<FractionBars title="기능 프로필" rows={[
    { key: "words", label: "어휘·문장", numerator: 6, denominator: 8, status: "secure", previous: { numerator: 3, denominator: 8 } },
    { key: "evidence", label: "정보 확인", numerator: 3, denominator: 4, status: "check" },
    { key: "integrate", label: "자료 통합", numerator: 0, denominator: 0, status: "unseen" }]} />);
  assert.match(out, /<figure/);
  assert.match(out, /표로 보기/);
  assert.match(out, /class="sr-only">기능 프로필: 어휘·문장 6\/8 · 75% 확인됨, 정보 확인 3\/4 더 확인 필요, 자료 통합 기록 없음 아직 안 봄/);
  assert.match(out, /aria-label="어휘·문장 6\/8 · 75% · 지난 기간 3\/8 · 37.5%"/);
  assert.doesNotMatch(out, /3\/4 · 75%/, "분모가 5보다 작으면 %를 쓰지 않는다");
  for (const word of ["확인됨", "더 확인 필요", "아직 안 봄"]) assert.ok(out.includes(word));
});

test("칸 지도는 그림이 곧 표이고 기능별 연습 필요 인원을 센다", () => {
  const out = html(<CellMap title="반 진단 지도" columns={skills} rows={[
    { key: "a", label: "가", cells: { words: { numerator: 1, denominator: 4, status: "practice" }, evidence: null } },
    { key: "b", label: "나", cells: { words: { numerator: 4, denominator: 4, status: "secure" }, evidence: { numerator: 1, denominator: 4, status: "practice" } } }]} />);
  assert.match(out, /<table class="ui-table ui-cellmap">/);
  assert.doesNotMatch(out, /표로 보기/);
  assert.match(out, /<tfoot><tr><th scope="row">연습 필요<\/th><td class="num">1명<\/td><td class="num">1명<\/td>/);
  assert.match(out, /data-status="unseen"/);
});

test("점 줄·네 갈래·선지 분포는 색 없이도 모양과 글자로 읽힌다", () => {
  const dots = html(<DotRow title="확인 흐름" items={[{ key: "1", label: "독립 확인", outcome: "success" }, { key: "2", label: "독립 확인", outcome: "fail", helped: true }]} />);
  assert.match(dots, /2번 가운데 성공 1, 다시 확인 1, 검토 전 0. 도움 받은 확인 1번/);
  assert.match(dots, /<rect/, "도움 받은 확인은 네모");
  const four = html(<FourWayBar title="도움과 정답" value={{ aloneRight: 18, aloneWrong: 5, helpedRight: 1, helpedWrong: 0 }} />);
  assert.match(four, /aria-label="혼자 정답 18개"/);
  assert.doesNotMatch(four, /도움 뒤 오답 0개/, "0인 칸은 그리지 않는다");
  const spread = html(<OptionSpread title="문항 분석" items={[{ key: "q", label: "1번 문항", counts: [2, 14, 3, 1], answer: 1 }]} />);
  assert.match(spread, /정답 14\/20 · 70%/);
  assert.match(spread, /data-correct=""/);
});

test("코스 계단: 인원, 한 학생의 자리, 1·2학년은 지금 칸만", () => {
  const courses = [{ key: "words", label: "뜻 익히기" }, { key: "evidence", label: "단서 짚기" }];
  const counts = html(<CourseStairs title="코스 진행" courses={courses} counts={{ words: [2, 1, 0, 0], evidence: [0, 0, 0, 0] }} />);
  assert.match(counts, /뜻 익히기 · 학습 중 · 2명/);
  const place = html(<CourseStairs title="지금 자리" courses={courses} position={{ course: "evidence", stage: 1 }} />);
  assert.match(place, /지금 단서 짚기 코스의 혼자 확인 단계/);
  assert.equal((place.match(/data-state="done"/g) || []).length, 4 + 1, "앞 코스 4칸과 지금 코스의 앞 단계 1칸");
  const placed = html(<CourseStairs title="지금 자리" courses={courses} position={{ course: "evidence", stage: 1, completed: [] }} />);
  assert.equal((placed.match(/data-state="done"/g) || []).length, 1, "진단으로 건너뛴 앞 코스는 칠하지 않는다");
  const young = html(<CourseStairs title="지금 자리" courses={courses} position={{ course: "evidence", stage: 1 }} onlyNow />);
  assert.equal((young.match(/data-state="done"/g) || []).length, 0);
  assert.equal((young.match(/data-state="now"/g) || []).length, 1);
});

test("주차 기둥은 기록 없는 주를 비우고, 회차 점은 조건마다 따로 잇는다", () => {
  const weeks = html(<WeekColumns title="첫 근거" weeks={[{ start: "2026-11-02", value: ratio(6, 8) }, { start: "2026-11-09", value: null }, { start: "2026-11-16", value: ratio(3, 4) }]} />);
  assert.equal((weeks.match(/<i style="height/g) || []).length, 2);
  assert.match(weeks, /11\/9 주 기록 없음/);
  assert.match(weeks, /ui-weeks__value num" aria-hidden="true">3\/4</, "마지막 값만, 분모 5 미만은 개수");
  const rounds = html(<RoundDots title="모의고사" series={[
    { key: "a", label: "기본 시간", points: [{ key: "1", label: "1회", value: ratio(14, 24) }, { key: "2", label: "2회", value: ratio(19, 24) }] },
    { key: "b", label: "추가 시간", points: [{ key: "1", label: "1회", value: ratio(20, 24) }] }]} />);
  assert.equal((rounds.match(/class="ui-rounds__line"/g) || []).length, 1, "점이 하나뿐인 조건은 선이 없다");
  assert.equal((rounds.match(/<svg[^>]*role="group"/g) || []).length, 2);
});
