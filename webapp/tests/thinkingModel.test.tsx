import React from "react";
import test from "node:test";
import assert from "node:assert/strict";
import { renderToStaticMarkup } from "react-dom/server";
// 계획 문서 4.2절의 시안(교사 검수 전). 수업 원고가 아니라 틀을 시험하는 견본이다.
import sample from "../../tests/fixtures/thinking_model_sample.json";
import { cleanModelLog, modelEchoDone, modelEchoQuotes, modelHasEcho, modelMarkKinds, modelProblems, modelReviewLimit, modelViewCount, thinkingModel, type ModelLog, type ThinkingModelSource } from "../shared/thinking-model.mjs";
import { moveByMark, moveLabels, moveLabelsYoung, moveOrder } from "../shared/thinking-process.mjs";
import { corpusLessons } from "../src/data/corpusReading";
import { progressiveLessons, type ProgressiveLesson } from "../src/data/progressiveReading";
import { createProgressiveRun } from "../src/services/progressiveReading";
import { ProgressiveLessonView } from "../src/components/student/ProgressiveReadingStudio";
import { annotationKinds } from "../src/services/annotations";

const source = corpusLessons.find(l => l.id === sample.lessonId)!;
const withModel = (change?: (model: any) => void, grade = source.grade): ProgressiveLesson => {
  const model = structuredClone(sample.model) as ThinkingModelSource;
  change?.(model);
  return { ...source, grade, model };
};
// 옛 틀(장 3개)의 수업. 이미 배정된 수업은 원고를 다시 써도 이 꼴로 남으므로 계속 열려야 한다.
const para = (n: number) => source.layers.supported[n - 1].id;
const legacy: ProgressiveLesson = { ...source, model: [
  { paragraph: para(1), quote: "이렇게 용질이 용매에 녹아 고르게 섞인 물질을 용액이라고 합니다.", kind: "target", thought: "‘용액’이라는 낱말이 처음 나오는 문장에 밑줄을 쳤어." },
  { paragraph: para(5), quote: "나 컵은 가 컵 두 개를 한 그릇에 부은 것과 같기 때문입니다.", kind: "evidence", thought: "5문단은 물과 설탕을 함께 늘린 경우야." },
  { paragraph: para(4), quote: "설탕의 양이 같아도 물의 양이 다르면 진하기가 달라집니다.", kind: "link", thought: "설탕은 같고 물만 다른 두 컵이 나오면 이 문장을 붙잡을 거야." },
] };
const show = (lesson: ProgressiveLesson, modelStep: number, modelLog?: ModelLog) =>
  renderToStaticMarkup(<ProgressiveLessonView sourceLesson={lesson} level="supported" run={{ ...createProgressiveRun(), modelStep, ...(modelLog ? { modelLog } : {}) }} setRun={() => {}} serverManaged />);
// 견본에서 예상하기가 붙은 장과, 그 장을 이미 예상한 기록
const guessAt = sample.model.steps.findIndex(step => "predict" in step);
const guessed: ModelLog = { predict: { [guessAt]: 1 } };
const text = (value: string) => renderToStaticMarkup(<>{value}</>);
const disabled = (html: string, label: string) => new RegExp(`<button[^>]*disabled=""[^>]*>${label}`).test(html);

test("수업 300편의 시범은 어느 틀이든 꼴 문제가 없다", () => {
  const lessons = [...corpusLessons, ...progressiveLessons];
  assert.equal(lessons.length, 300);
  let rewritten = 0;
  for (const lesson of lessons) {
    assert.deepEqual(modelProblems(lesson), [], lesson.id);
    const model = thinkingModel(lesson.model);
    if (model.frame === "legacy") {
      // 옛 틀: 장 3개, 걸음은 장이 남긴 표시에서 나온다
      assert.equal(model.question, "");
      assert.equal(model.steps.length, 3);
      for (const step of model.steps) assert.equal(step.move, moveByMark[step.kind!], lesson.id);
    } else {
      // 새 틀: 질문·방법이 있고, 같이 해보기(1·2번)의 계단이며, 자기 설명 한 문장으로 끝난다
      rewritten++;
      assert.ok(model.question && model.strategy?.name && model.strategy.when, lesson.id);
      assert.ok(lesson.questions.slice(0, 2).some(q => q.skill === model.skill), lesson.id);
      assert.ok(lesson.questions.every(q => q.prompt.trim() !== model.question), lesson.id);
      assert.equal(model.steps.at(-1)!.move, "express", lesson.id);
    }
  }
  // 2026-12-18에 5학년 48편, 2026-12-19에 나머지 246편을 새 틀로 썼다(계획 3단계·순서 9). 옛 틀로 되돌아가면 안 된다.
  assert.equal(rewritten, 294, `새 틀 ${rewritten}편`);
  assert.equal(rewritten, corpusLessons.length);
  // 1·2학년 시범에는 '이렇게 읽으면 안 돼요'가 없고, 3학년부터는 하나씩 있다.
  for (const lesson of corpusLessons) assert.equal(!!thinkingModel(lesson.model).slip, lesson.grade >= 3, lesson.id);
  assert.deepEqual(modelProblems(legacy), []);
  assert.equal(thinkingModel(legacy.model).frame, "legacy");
});

test("새 틀의 견본은 질문·방법·걸음별 장을 같은 모양으로 돌려준다", () => {
  assert.ok(source, sample.lessonId);
  const lesson = withModel();
  assert.deepEqual(modelProblems(lesson), []);
  const model = thinkingModel(lesson.model);
  assert.equal(model.frame, "steps");
  assert.equal(model.question, sample.model.question);
  assert.equal(model.skill, source.questions[0].skill);
  assert.deepEqual(model.strategy, sample.model.strategy);
  assert.deepEqual(model.steps.map(step => step.move), moveOrder);
  assert.ok(model.slip?.fix);
  assert.ok(modelMarkKinds.every(kind => kind in annotationKinds));
  assert.deepEqual(thinkingModel(undefined).steps, []);
});

test("꼴이 어긋난 새 틀은 묶을 때 걸린다", () => {
  const broken: [string, (model: any) => void, number?][] = [
    ["시범 질문", model => { model.question = " "; }],
    ["계단", model => { delete model.skill; }],
    ["읽는 방법", model => { delete model.strategy; }],
    ["걸음(move)", model => { model.steps[1].move = "look"; }],
    ["본문 표시 없음", model => { model.steps[0] = { move: "notice", thought: "어디를 볼까." }; }],
    ["표시 종류", model => { model.steps[0].kind = "question"; }],
    ["인용이 해당 문단에 없음", model => { model.steps[2].quote = "글에 없는 말"; }],
    ["인용이 해당 문단에 없음", model => { model.steps[2].paragraph = "없는 문단"; }],
    ["생각이 비어", model => { model.steps[3].thought = ""; }],
    ["5장", model => { model.steps.splice(1, 0, model.steps[1]); }],
    ["2장", model => { model.steps.length = 2; }],
    ["예상하기", model => { model.steps[0].predict.answer = 2; }],
    ["예상하기", model => { model.steps[0].predict.options = ["하나"]; }],
    ["고치는 말", model => { model.slip.fix = ""; }],
    ["3학년부터", () => {}, 2],
  ];
  for (const [expected, change, grade] of broken) {
    const problems = modelProblems(withModel(change, grade));
    assert.ok(problems.some(problem => problem.includes(expected)), `${expected}: ${problems.join(" / ")}`);
  }
  assert.deepEqual(modelProblems({ ...source, model: undefined as any }), ["시범이 없음"]);
});

test("새 틀의 수업은 시범 질문과 읽는 방법을 보여 주고, 장의 제목을 걸음에서 가져온다", () => {
  const lesson = withModel();
  const steps = thinkingModel(lesson.model).steps;
  steps.forEach((step, i) => {
    const html = show(lesson, i, guessed);
    assert.ok(html.includes(`<h2>${moveLabels[step.move]}</h2>`), step.move);
    assert.ok(html.includes("시범 질문") && html.includes(sample.model.question));
    assert.ok(html.includes("오늘의 읽는 방법") && html.includes(sample.model.strategy.name) && html.includes(sample.model.strategy.when));
    assert.ok(html.includes(text(step.thought)), step.move);
    assert.ok(html.includes(`${i + 1}/5`), "단계 칸의 화면 수(네 장 + 따라 하기)");
    assert.equal(html.includes("문단 보기"), !!step.paragraph, step.move);
    if (step.kind) assert.ok(html.includes(`lj-mark-${step.kind}`), step.kind);
    else assert.ok(!html.includes("lj-mark-"));
    // 걸음 줄: 네 걸음이 모두 보이고 지금 걸음에만 불이 켜진다
    assert.ok(html.includes('aria-label="생각의 걸음"') && !html.includes('aria-label="시범 순서"'));
    for (const move of moveOrder) assert.ok(new RegExp(`<li class="ui-stage" data-state="${move === step.move ? "now" : moveOrder.indexOf(move) < moveOrder.indexOf(step.move) ? "done" : "todo"}"[^>]*><span[^>]*>.*?</span>${moveLabels[move]}`).test(html), `${step.move} 장의 ${move}`);
  });
  // 따라 하기가 없는 학년에서는 끝 장 너머의 저장 값을 마지막 장으로 읽는다
  const young = withModel(model => { delete model.slip; }, 2);
  assert.ok(show(young, 9, guessed).includes(`<h2>${moveLabelsYoung.express}</h2>`));
  assert.ok(!show(young, 9, guessed).includes("이번에는 내 말로"));
});

test("예상하기는 생각을 보여 주기 전에 한 번 묻고, 맞고 틀림을 말하지 않는다", () => {
  const lesson = withModel();
  const step = sample.model.steps[guessAt] as { thought: string; kind: string; predict: { ask: string; options: string[]; answer: number } };
  // 아직 고르지 않았다: 물음과 보기만 보이고, 선생님의 생각과 본문 표시는 가려진다
  const before = show(lesson, guessAt);
  assert.ok(before.includes("먼저 예상해 봐요") && before.includes(text(step.predict.ask)));
  for (const option of step.predict.options) assert.ok(before.includes(text(option)));
  assert.ok(before.includes("맞히는 문제가 아니에요") && before.includes("예상하지 않고 보기"));
  assert.ok(!before.includes(text(step.thought)) && !before.includes("lj-mark-") && !before.includes("문단 보기"));
  assert.ok(disabled(before, "다음 생각"), "고르기 전에는 다음으로 넘어가지 않는다");
  // 골랐다: 내 예상과 선생님이 한 일을 나란히 보여 주고 생각이 열린다
  for (const pick of [0, 1]) {
    const after = show(lesson, guessAt, { predict: { [guessAt]: pick } });
    assert.ok(after.includes("내 예상") && after.includes("선생님은") && after.includes(text(step.thought)) && after.includes(`lj-mark-${step.kind}`));
    assert.ok(!after.includes("먼저 예상해 봐요") && !disabled(after, "다음 생각"));
    assert.ok(!/정답|오답|틀렸|맞았|data-state="(right|wrong)"|data-mark=/.test(after), "맞고 틀림의 표시가 없다");
  }
  // 예상하기가 없는 장은 바로 열린다
  const plain = sample.model.steps.findIndex(s => !("predict" in s));
  assert.ok(!show(lesson, plain).includes("먼저 예상해 봐요"));
});

test("흔한 잘못 읽기는 바른 풀이를 다 본 마지막 장에서만 나온다", () => {
  const lesson = withModel();
  const last = sample.model.steps.length - 1;
  sample.model.steps.forEach((_, i) => {
    const html = show(lesson, i, guessed);
    assert.equal(html.includes("이렇게 읽기 쉬워요"), i === last, `${i + 1}장`);
    assert.equal(html.includes(text(sample.model.slip.thought)) && html.includes(text(sample.model.slip.fix)), i === last);
  });
  assert.ok(!show(withModel(model => { delete model.slip; }), last, guessed).includes("이렇게 읽기 쉬워요"));
});

test("따라 하기는 마지막 장 뒤의 한 화면이고, 표시 하나와 한 줄을 남기면 질문으로 간다", () => {
  const lesson = withModel();
  const model = thinkingModel(lesson.model);
  const quotes = modelEchoQuotes(model);
  assert.equal(modelViewCount(model, 5), 5);
  assert.equal(modelViewCount(model, 2), 4);
  assert.equal(modelViewCount(thinkingModel(legacy.model), 5), 3);
  assert.ok(modelHasEcho(model, 3) && !modelHasEcho(model, 2) && !modelHasEcho(thinkingModel(legacy.model), 6));
  // 마지막 장의 단추가 따라 하기로 이어진다. 따라 하기가 없는 수업은 바로 질문으로 간다
  assert.ok(show(lesson, 3, guessed).includes("이번에는 내 말로") && !show(lesson, 3, guessed).includes("같이 해보기 시작"));
  assert.ok(show(withModel(m => { delete m.slip; }, 2), 3, guessed).includes("같이 해보기 시작"));
  // 따라 하기 화면: 시범의 표시가 모두 보이고, 고를 말은 시범의 인용이다
  const open = show(lesson, 4, guessed);
  assert.ok(open.includes("<h2>이번에는 내 말로</h2>") && open.includes("시범 질문") && open.includes("5/5"));
  assert.ok(open.includes("선생님이 표시한 말 가운데 하나를 골라요") && open.includes("이 말이 무엇을 알려 주나요?") && open.includes("점수에 넣지 않아요"));
  for (const quote of quotes) assert.ok(open.includes(`<span>${text(quote)}</span>`), quote);
  for (const step of model.steps) if (step.kind) assert.ok(open.includes(`lj-mark-${step.kind}`), step.kind);
  assert.ok(!open.includes("선생님의 생각") && !open.includes("이렇게 읽기 쉬워요"));
  assert.ok(disabled(open, "같이 해보기 시작") && open.includes("건너뛰고 질문으로 가기"));
  // 반만 한 것은 한 것으로 치지 않는다
  assert.ok(disabled(show(lesson, 4, { ...guessed, echo: { quote: quotes[0], because: "  " } }), "같이 해보기 시작"));
  const done = show(lesson, 4, { ...guessed, echo: { quote: quotes[0], because: "낱말의 뜻" } });
  assert.ok(!disabled(done, "같이 해보기 시작") && !done.includes("건너뛰고 질문으로 가기") && done.includes('value="낱말의 뜻"'));
  assert.ok(modelEchoDone({ echo: { quote: quotes[0], because: "낱말의 뜻" } }) && !modelEchoDone({ echo: { quote: "", because: "낱말의 뜻" } }) && !modelEchoDone(undefined));
});

test("시범 참여 기록은 했는지만 남기고, 처음 고른 것과 이미 남긴 것을 지우지 않는다", () => {
  const model = thinkingModel(withModel().model);
  const quote = modelEchoQuotes(model)[0];
  const first = cleanModelLog({ predict: { [guessAt]: 1, 9: 0 }, echo: { quote, because: "뜻을 알려 준다" }, reviews: 2, score: 100 }, undefined, model, 5);
  assert.deepEqual(first, { log: { predict: { [guessAt]: 1 }, echo: { quote, because: "뜻을 알려 준다" }, reviews: 2 } });
  // 처음 고른 예상은 그대로, 다시 본 횟수는 줄지 않고, 빈 값으로 덮이지 않는다
  assert.deepEqual(cleanModelLog({ predict: { [guessAt]: 0 }, echo: { quote: "", because: "" }, reviews: 0 }, first.log, model, 5), first);
  // 고친 한 줄은 바뀐다
  assert.equal(cleanModelLog({ echo: { quote, because: "다시 쓴 말" } }, first.log, model, 5).log?.echo?.because, "다시 쓴 말");
  // 기록을 보내지 않는 화면이 저장해도 남는다
  assert.deepEqual(cleanModelLog(undefined, first.log, model, 5), first);
  assert.deepEqual(cleanModelLog({}, undefined, model, 5), { log: undefined });
  assert.equal(cleanModelLog({ reviews: 500 }, undefined, model, 5).log?.reviews, modelReviewLimit);
  // 받지 않는 것
  for (const bad of [[], "x", { predict: { [guessAt]: 2 } }, { predict: { [guessAt]: "1" } }, { echo: { quote: "본문에 없는 말", because: "x" } }, { echo: { quote, because: "가".repeat(201) } }, { echo: { quote } }, { reviews: -1 }, { reviews: 1.5 }])
    assert.ok(cleanModelLog(bad, undefined, model, 5).problem, JSON.stringify(bad));
  // 옛 틀과 따라 하기가 없는 학년은 다시 본 횟수만 남긴다
  assert.deepEqual(cleanModelLog({ predict: { 0: 1 }, echo: { quote, because: "x" }, reviews: 1 }, undefined, thinkingModel(legacy.model), 5), { log: { reviews: 1 } });
  assert.deepEqual(cleanModelLog({ echo: { quote, because: "x" } }, undefined, model, 2), { log: undefined });
});

test("옛 틀의 수업은 전과 같이 열리고 질문 칸을 만들지 않는다", () => {
  thinkingModel(legacy.model).steps.forEach((step, i) => {
    const html = show(legacy, i);
    assert.ok(html.includes(`<h2>${moveLabels[step.move]}</h2>`));
    assert.ok(html.includes(renderToStaticMarkup(<>{step.thought}</>)));
    assert.ok(html.includes(`${i + 1}/3`) && html.includes("문단 보기") && html.includes(`lj-mark-${step.kind}`));
    assert.ok(!html.includes("시범 질문") && !html.includes("오늘의 읽는 방법"));
    // 옛 틀에는 걸음 줄·예상하기·따라 하기가 없고, 마지막 장에서 바로 질문으로 간다
    assert.ok(html.includes('aria-label="시범 순서"') && !html.includes('aria-label="생각의 걸음"') && !html.includes("먼저 예상해 봐요"));
    assert.equal(html.includes("같이 해보기 시작"), i === 2);
    assert.ok(!html.includes("이번에는 내 말로"));
  });
});
