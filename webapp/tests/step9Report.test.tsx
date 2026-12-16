import React from "react";
import test from "node:test";
import assert from "node:assert/strict";
import { renderToStaticMarkup } from "react-dom/server";
import { ActiveTime, ErrorTypes, Rubric } from "../src/components/common/TeacherOverview";
import { RubricInput, blankRubric, rubricReady } from "../src/components/common/RubricInput";
import { ratio } from "../shared/report-metrics.mjs";
import { errorTypeLabels, errorTypeOrder } from "../shared/taxonomy.mjs";

test("9단계 화면: 설명 4기준 입력은 네 기준이 모두 매겨져야 준비된다", () => {
  assert.equal(rubricReady(blankRubric()), false);
  assert.equal(rubricReady([2, 1, 0, null]), false);
  assert.equal(rubricReady([2, 1, 0, 1]), true);
  const out = renderToStaticMarkup(<RubricInput value={[2, 1, 0, 1]} onChange={() => {}} />);
  for (const name of ["단서 찾기", "관계 연결", "조건 확인", "자기 설명"]) assert.match(out, new RegExp(name));
  assert.match(out, /4\/8점/);
});

test("9단계 화면: 설명 4기준 평균, 머문 시간, 오답 유형(안)", () => {
  assert.match(renderToStaticMarkup(<Rubric value={{ reviewed: 0, average: null, criterionAverages: [null, null, null, null] }} />), /아직 없습니다/);
  const r = renderToStaticMarkup(<Rubric value={{ reviewed: 3, average: 5.333, criterionAverages: [2, 1.333, 1, 1] }} />);
  assert.match(r, /채점 3건 · 평균 5\.3\/8점/);assert.match(r, /1\.3/);
  const t = renderToStaticMarkup(<ActiveTime value={{ placement: { medianMs: 95000, groups: 4 }, checks: { medianMs: 40000, groups: 2 } }} />);
  assert.match(t, /진단 글 한 편 1\.6분\(4편\)/);assert.match(t, /성취 확인 한 번 40초\(2번\)/);
  const types = errorTypeOrder.map(type => ({ type, label: errorTypeLabels[type], ...ratio(type === "elsewhere" ? 3 : type === "contradicts" ? 2 : 0, 5) }));
  const e = renderToStaticMarkup(<ErrorTypes title="고른 오답의 유형(안)" value={{ total: 5, untagged: 1, types }} />);
  assert.match(e, /다른 곳의 정보/);assert.match(e, /글과 반대/);assert.doesNotMatch(e, /뒤바꿈/, "고르지 않은 유형은 그리지 않는다");
  assert.match(e, /교사 확인 전/);assert.match(e, /유형이 없는 오답 1개/);
  assert.doesNotMatch(e + t + r, /속도|집중력|순위/);
});
