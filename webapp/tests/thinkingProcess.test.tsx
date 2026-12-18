import test from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import {
  lessonCloseLabel, lessonStageLabels, moveByMark, moveLabel, moveLabels, moveLabelsYoung, moveOrder, moveQuestions,
  questionLadderName, supportStageLabels, supportStageOrder, thinkingLessonName,
} from "../shared/thinking-process.mjs";
import { rubricCriteria } from "../shared/report-metrics.mjs";
import { behaviorOrder } from "../shared/taxonomy.mjs";
import { annotationKinds } from "../src/services/annotations";
import { summarizeProcessEvidence } from "../src/services/processEvidence";

test("생각의 네 걸음은 채점 4기준과 이름·차례가 같고 걸음마다 이름이 모두 있다", () => {
  assert.deepEqual(moveOrder, ["notice", "connect", "judge", "express"]);
  assert.deepEqual(rubricCriteria.map(c => c.name), moveOrder.map(m => moveLabels[m]));
  for (const move of moveOrder) {
    assert.ok(moveLabels[move] && moveLabelsYoung[move] && moveQuestions[move], move);
    assert.equal(moveLabel(move, 1), moveLabelsYoung[move]);
    assert.equal(moveLabel(move, 5), moveLabels[move]);
    assert.equal(moveLabel(move), moveLabels[move]);
  }
  assert.equal(new Set(Object.values(moveLabels)).size, 4);
  assert.equal(new Set(Object.values(moveLabelsYoung)).size, 4);
});

test("걸음 이름은 질문의 계단 이름과 겹치지 않는다", () => {
  const ladder = new Set<string>(behaviorOrder);
  for (const label of [...Object.values(moveLabels), ...Object.values(moveLabelsYoung)]) assert.ok(!ladder.has(label), label);
  assert.equal(questionLadderName, "질문의 다섯 계단");
});

test("표시 도구는 모두 걸음 하나에 이어지고, 관찰 요약은 사전의 차례로 나온다", () => {
  assert.deepEqual(Object.keys(moveByMark).sort(), Object.keys(annotationKinds).sort());
  for (const move of Object.values(moveByMark)) assert.ok(moveOrder.includes(move));
  assert.deepEqual(summarizeProcessEvidence([], "learner", "goal").map(row => row.stage), moveOrder);
});

test("도움의 네 단계 가운데 앞의 셋이 한 편의 수업에 보이는 칸이다", () => {
  assert.deepEqual(supportStageOrder, ["model", "guided", "independent", "transfer"]);
  assert.deepEqual(lessonStageLabels, ["시범 보기", "같이 해보기", "스스로"]);
  assert.equal(supportStageLabels.transfer, "새 글에서");
  assert.ok(lessonCloseLabel && !lessonStageLabels.includes(lessonCloseLabel));
  assert.equal(thinkingLessonName, "생각 과정 수업");
});

test("화면은 사전에서 내린 옛 이름을 다시 적지 않는다", () => {
  const retired = [
    "생각의 다섯 계단", "사고의 다섯 계단", "내 설명을 돌아봐요", "찾은 단서를 근거와 이어요", "먼저 단서를 찾아요",
    "세 단계 읽기", "함께 읽기, 혼자 읽기", "생각 수업 시작", "사고 과정 수업 ·", "생각을 배우는 수업",
    '"단서 찾기", "생각 연결"',
  ];
  const files: string[] = [];
  const walk = (dir: string) => {
    for (const name of readdirSync(dir)) {
      const full = path.join(dir, name);
      if (statSync(full).isDirectory()) walk(full);
      else if (/\.tsx?$/.test(name)) files.push(full);
    }
  };
  walk(path.join(process.cwd(), "src"));
  assert.ok(files.length > 100);
  for (const file of files) {
    const text = readFileSync(file, "utf8");
    for (const phrase of retired) assert.ok(!text.includes(phrase), `${path.relative(process.cwd(), file)}: ${phrase}`);
  }
});
