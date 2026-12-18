import React from "react";
import test from "node:test";
import assert from "node:assert/strict";
import { renderToStaticMarkup } from "react-dom/server";
import { corpusLessons } from "../src/data/corpusReading";
import { FEATURED_METHOD_SOURCE, buildMethodLessons, methodLessons, methodLessonsForGrade, methodPartId, methodPartLessons, type MethodLesson } from "../src/data/methodLessons";
import { progressiveLessonAtLevel, progressivePassage, type ProgressiveLesson } from "../src/data/progressiveReading";
import { readingLevels } from "../src/data/readingPolicy";
import {
  advanceProgressive, createPartRun, createProgressiveRun, editProgressiveResponse, givenParagraphs, guidedIn, restartProgressive,
  submitProgressiveResponse, workedIn, type ProgressiveRun,
} from "../src/services/progressiveReading";
import {
  METHOD_KEY, METHOD_PREFS, METHOD_RUN_KEY, createMethodState, currentMethodLesson, finishMethod, methodDrafts, methodLineLimit, methodProgress,
  methodReflections, methodStageIndex, methodStages, nextMethodPart, partSlot, readMethodState, restartMethod, startMethod, writeMethodReflection,
} from "../src/services/methodLesson";
import { createJourneyAttempt, editJourneyResponse, enterJourneyStage, submitJourneyResponse } from "../src/services/learningJourney";
import { applyScript, scriptFits, scriptOf, useThinkingScript } from "../src/store/useThinkingScript";
import { useLearningJourney } from "../src/store/useLearningJourney";
import { useReadingWorkspace } from "../src/store/useReadingWorkspace";
import { ProgressiveLessonView } from "../src/components/student/ProgressiveReadingStudio";
import { collectThinkingRecords } from "../src/components/common/ThinkingPortfolio";
import { ThinkingLessonWorkbench } from "../src/components/admin/ThinkingLessonWorkbench";
import { MethodLessonPage } from "../src/next/MethodLesson";
import { paragraphSentences } from "../shared/guided-practice.mjs";
import { thinkingModel } from "../shared/thinking-model.mjs";
import { lessonCloseLabel, supportStageLabels } from "../shared/thinking-process.mjs";

// 계획 문서 4.6절(나 안): 대표 수업을 공통 수업 화면 위의 '방법 수업'으로. 읽는 방법 하나를 글 2~3편에서 잇는다.
const at = "2026-12-18T05:00:00Z";
const text = (value: string) => renderToStaticMarkup(<>{value}</>);
// 먼저 열리는 수업(글 3편)과, 흐름을 짧게 따라가 보는 데 쓰는 글 2편짜리 수업.
const featured = methodLessonsForGrade(5)[0];
const three = featured;
const pair = methodLessons.find(m => m.parts[0].sourceId === "corpus-v2:passage:G5-EXP-V1-1:001")!;
const question = (lesson: ProgressiveLesson) => progressiveLessonAtLevel(lesson, "standard").questions[0];
const show = (lesson: ProgressiveLesson, run: ProgressiveRun) =>
  renderToStaticMarkup(<ProgressiveLessonView sourceLesson={lesson} level="standard" run={run} setRun={() => {}} fit="fill" />);
/** 글 하나를 끝까지: 답을 내고(필요한 근거를 모두 고르고), 풀이를 연 뒤 넘어간다. */
function finished(lesson: ProgressiveLesson, extra: { hintLevel?: number } = {}): ProgressiveRun {
  const q = question(lesson), worked = workedIn(lesson, 0);
  const given = givenParagraphs(progressivePassage(lesson, "standard"), q);
  let run: ProgressiveRun = { ...createPartRun(lesson), phase: "questions" };
  run = editProgressiveResponse(run, q.id, {
    choice: q.responseKind === "explanation" ? null : q.answer, reason: `${lesson.title}에서 찾은 설명`, ...extra,
    ...(worked ? { clues: [{ paragraph: given[0].id, quote: paragraphSentences(given[0].text)[0].text }] } : { evidence: q.evidence }),
  });
  run = submitProgressiveResponse(run, lesson, "standard", q.id, `${lesson.id}-first`, at);
  return advanceProgressive(editProgressiveResponse(run, q.id, { revealed: true }), lesson);
}
/** 서버 그리기는 저장소의 처음 값을 읽으므로, 시험이 넣은 값을 처음 값에도 비춘다. */
function withStores<T>(sessions: Record<string, Record<string, unknown>>, attempts: unknown[], run: () => T): T {
  const work = useReadingWorkspace.getInitialState(), journey = useLearningJourney.getInitialState();
  const before = [{ ...work }, { ...journey }, useReadingWorkspace.getState().sessions, useLearningJourney.getState().attempts] as const;
  try {
    useReadingWorkspace.setState({ sessions });
    useLearningJourney.setState({ attempts: attempts as never, activeId: null });
    Object.assign(work, useReadingWorkspace.getState());
    Object.assign(journey, useLearningJourney.getState());
    return run();
  } finally {
    Object.assign(work, before[0]); Object.assign(journey, before[1]);
    useReadingWorkspace.setState({ sessions: before[2] });
    useLearningJourney.setState({ attempts: before[3], activeId: null });
  }
}
/** 옛 틀의 시범(장 3개의 배열). 2026-12-19부터 수업 글에는 없어서 시험에서 만든다. */
const legacyModel = (lesson: ProgressiveLesson) => {
  const [first, second = first] = lesson.layers.standard;
  return [
    { kind: "target", paragraph: first.id, quote: first.text.slice(0, 12), thought: "먼저 질문이 묻는 대상을 찾아요." },
    { kind: "evidence", paragraph: second.id, quote: second.text.slice(0, 12), thought: "답의 근거가 되는 문장을 찾아요." },
    { kind: "condition", paragraph: second.id, quote: second.text.slice(0, 12), thought: "조건에 맞는지 확인해요." },
  ] as unknown as ProgressiveLesson["model"];
};

const openPage = (sessions: Record<string, Record<string, unknown>>, props: { grade?: number; lessonId?: string; choosing?: boolean } = {}, attempts: unknown[] = []) =>
  withStores(sessions, attempts, () => renderToStaticMarkup(<MethodLessonPage grade={5} scale={0} onScale={() => {}} onExit={() => {}} {...props} />));

test("방법 수업은 같은 읽는 방법으로 시범을 쓴 글 2~3편을 잇고, 글마다 그 계단의 질문 하나만 연다", () => {
  assert.ok(methodLessons.length >= 10);
  const used = new Set<string>();
  for (const m of methodLessons) {
    assert.ok(m.parts.length >= 2 && m.parts.length <= 3, m.id);
    assert.deepEqual(m.parts.map(p => p.kind), m.parts.length === 3 ? ["model", "independent", "transfer"] : ["model", "transfer"]);
    assert.equal(m.id, `method:${m.parts[0].sourceId}`);
    for (const part of m.parts) {
      const source = corpusLessons.find(l => l.id === part.sourceId)!;
      assert.ok(source && !used.has(part.sourceId), `${part.sourceId}는 한 수업에만 들어간다`);
      used.add(part.sourceId);
      assert.equal(part.lesson.id, methodPartId(part.sourceId));
      assert.ok(!corpusLessons.some(l => l.id === part.lesson.id), "정규 수업과 저장 칸이 겹치지 않는다");
      assert.equal(part.lesson.grade, m.grade);
      assert.deepEqual(part.lesson.part, { kind: part.kind, strategy: m.strategy });
      // 글마다의 시범도 같은 읽는 방법, 같은 계단이다
      const model = thinkingModel(source.model);
      assert.equal(model.frame, "steps");
      assert.deepEqual([model.strategy?.name, model.skill], [m.strategy.name, m.skill]);
      for (const level of readingLevels) {
        const questions = progressiveLessonAtLevel(part.lesson, level).questions;
        const paragraphs = progressivePassage(part.lesson, level).paragraphs.map(p => p.id);
        assert.equal(questions.length, 1);
        assert.equal(questions[0].skill, m.skill);
        assert.ok(questions[0].evidence.length && questions[0].evidence.every(id => paragraphs.includes(id)));
        assert.ok(progressiveLessonAtLevel(source, level).questions.some(q => q.id === questions[0].id), "질문은 정규 수업의 것을 그대로 쓴다");
      }
    }
  }
  assert.deepEqual(methodPartLessons.map(l => l.id), methodLessons.flatMap(m => m.parts.map(p => p.lesson.id)));
  // 먼저 나오는 수업은 글 3편의 소재가 서로 다른 수업이다. 방법 수업이 없는 학년은 5학년 수업을 연다.
  assert.equal(featured.parts[0].sourceId, FEATURED_METHOD_SOURCE);
  assert.deepEqual([featured.parts.length, pair.parts.length], [3, 2]);
  assert.equal(new Set(featured.parts.map(p => p.lesson.concept)).size, 3, "세 글의 교과 개념이 서로 다르다");
  assert.deepEqual(methodLessonsForGrade(5).map(m => m.id).sort(), methodLessons.filter(m => m.grade === 5).map(m => m.id).sort());
  assert.ok(methodLessonsForGrade(5).every(m => m.grade === 5));
  // 2026-12-19: 여섯 학년 모두 제 학년의 방법 수업이 있고, 글 3편짜리가 먼저 나온다. 수업이 없는 학년만 5학년 수업을 연다.
  for (const grade of [1, 2, 3, 4, 5, 6]) {
    const list = methodLessonsForGrade(grade);
    assert.ok(list.length >= 5 && list.every(m => m.grade === grade), `${grade}학년 방법 수업 ${list.length}개`);
    assert.equal(list[0].parts.length, 3, `${grade}학년의 첫 수업은 글 3편`);
    const firstPair = list.findIndex(m => m.parts.length < 3);
    assert.ok(firstPair < 0 || list.slice(firstPair).every(m => m.parts.length < 3), `${grade}학년: 3편짜리가 2편짜리보다 먼저`);
  }
  assert.deepEqual(methodLessonsForGrade(7).map(m => m.id), methodLessonsForGrade(5).map(m => m.id));
  // 묶이지 않는 경우: 한 편뿐이거나, 옛 틀의 시범(읽는 방법 이름이 없음)
  assert.deepEqual(buildMethodLessons([corpusLessons.find(l => l.id === FEATURED_METHOD_SOURCE)!]), []);
  // 2026-12-19부터 수업 글의 시범은 모두 새 틀이라, 옛 틀은 시험 안에서 만들어 쓴다.
  const legacy = corpusLessons.filter(l => l.grade === 5).slice(0, 6).map(l => ({ ...l, model: legacyModel(l) }));
  assert.ok(legacy.length > 0 && legacy.every(l => thinkingModel(l.model).frame === "legacy"));
  assert.deepEqual(buildMethodLessons(legacy), []);
});

test("시범이 있는 글만 반쯤 푼 문제로 열고, 다음 글부터는 근거 문단을 스스로 찾으며 도움 없이 낸 답은 '도움 없이'로 남는다", () => {
  const [first, , last] = three.parts.map(p => p.lesson), middle = three.parts[1].lesson;
  assert.deepEqual([first, middle, last].map(l => createPartRun(l).phase), ["model", "questions", "questions"]);
  assert.deepEqual([first, middle, last].map(l => [workedIn(l, 0), guidedIn(l, 0)]), [[true, true], [false, false], [false, false]]);
  // 정규 수업의 규칙은 그대로다
  const regular = corpusLessons.find(l => l.id === three.parts[0].sourceId)!;
  assert.deepEqual([0, 1, 2].map(i => [workedIn(regular, i), guidedIn(regular, i)]), [[true, true], [false, true], [false, false]]);
  assert.equal(createPartRun(regular).phase, "model");
  const sub = (lesson: ProgressiveLesson, extra = {}) => { const run = finished(lesson, extra); return [run.phase, run.responses[question(lesson).id].submissions[0]] as const; };
  const [phaseA, a] = sub(first), [phaseB, b] = sub(middle), [, c] = sub(last), [, helped] = sub(last, { hintLevel: 1 });
  assert.deepEqual([phaseA, phaseB], ["complete", "complete"]);
  assert.deepEqual([a.evidenceGiven, a.evidenceMatch, a.support, a.clues?.length], [true, null, "guided", 1]);
  assert.deepEqual([b.evidenceGiven, b.evidenceMatch, b.support, b.clues], [undefined, true, "independent", undefined]);
  assert.deepEqual([c.evidenceMatch, c.support, helped.support], [true, "independent", "guided"]);
  // 다시 하기: 기록은 보관하고, 시범이 없는 글은 다시 질문부터 연다
  const again = restartProgressive(finished(last), last);
  assert.deepEqual([again.phase, again.archives.length, Object.keys(again.responses).length], ["questions", 1, 0]);
  assert.equal(restartProgressive(finished(first), first).phase, "model");
});

test("진행 기록은 글을 끝내야 다음으로 넘어가고, 저장된 값이 어긋나면 맞는 데까지만 읽는다", () => {
  assert.deepEqual(methodStages(pair).map(s => s.label), [supportStageLabels.model, supportStageLabels.guided, supportStageLabels.transfer, lessonCloseLabel]);
  assert.deepEqual(methodStages(three).map(s => s.label), [supportStageLabels.model, supportStageLabels.guided, supportStageLabels.independent, supportStageLabels.transfer, lessonCloseLabel]);
  let state = createMethodState();
  assert.equal(methodStageIndex(three, state), -1);
  assert.equal(nextMethodPart(state, three, { phase: "complete" }), state, "시작 전에는 넘어가지 않는다");
  state = startMethod(state);
  assert.deepEqual([state.stage, state.part], ["parts", 0]);
  assert.deepEqual([methodStageIndex(three, state, { phase: "model" }), methodStageIndex(three, state, { phase: "questions" })], [0, 1]);
  assert.equal(nextMethodPart(state, three, { phase: "questions" }), state, "글을 끝내지 않으면 그대로");
  state = nextMethodPart(state, three, { phase: "complete" });
  assert.deepEqual([state.part, methodStageIndex(three, state, { phase: "questions" })], [1, 2]);
  state = nextMethodPart(state, three, { phase: "complete" });
  assert.deepEqual([state.part, methodStageIndex(three, state, { phase: "questions" })], [2, 3]);
  state = nextMethodPart(state, three, { phase: "complete" });
  assert.deepEqual([state.stage, methodStageIndex(three, state)], ["reflect", 4]);
  // 돌아보기의 두 줄: 길이를 넘기지 않고, 마친 때는 한 번만 적힌다
  state = writeMethodReflection(state, { method: "가".repeat(methodLineLimit + 50) });
  state = writeMethodReflection(state, { summary: "용해는 고르게 섞이는 현상이야." });
  assert.deepEqual([state.reflection.method.length, state.reflection.summary], [methodLineLimit, "용해는 고르게 섞이는 현상이야."]);
  assert.equal(finishMethod(createMethodState(), at).finishedAt, undefined);
  state = finishMethod(state, at);
  assert.equal(finishMethod(state, "2027-01-01T00:00:00Z").finishedAt, at);
  // 다시 하기: 적어 둔 방법 한 줄만 남긴다
  assert.deepEqual(restartMethod(state), { stage: "start", part: 0, reflection: { method: state.reflection.method, summary: "" } });
  // 저장된 값 읽기
  for (const junk of [undefined, null, "x", 3, {}, { stage: "done" }]) assert.deepEqual(readMethodState(junk, pair), createMethodState());
  assert.deepEqual(readMethodState({ stage: "parts", part: 9, reflection: { method: 3 }, finishedAt: 5 }, pair), { stage: "parts", part: 1, reflection: { method: "", summary: "" } });
  assert.equal(readMethodState({ stage: "parts", part: -2 }, pair).part, 0);
});

test("글마다의 화면은 맡은 자리에 따라 달라진다: 시범과 짚어 준 문단 → 읽는 방법 이름만 → 아무 도움 없이", () => {
  const [first, middle, last] = three.parts.map(p => p.lesson);
  const name = text(three.strategy.name);
  // 첫 글의 시범: 정규 수업과 같은 시범 화면
  const model = show(first, createPartRun(first));
  assert.ok(model.includes("시범 질문") && model.includes("오늘의 읽는 방법") && model.includes(name));
  assert.ok(!model.includes("rd-jump"), "처음 시범을 볼 때는 건너뛰는 단추가 없다");
  // 첫 글의 질문: 반쯤 푼 문제. 질문의 다섯 계단 번호 대신 시범 ↔ 질문만 오간다
  const guided = show(first, { ...createPartRun(first), phase: "questions" });
  assert.ok(guided.includes(`rd-eyebrow">${supportStageLabels.guided}`) && guided.includes("이 질문은 선생님이 근거 문단을 먼저 짚어 줬어요") && guided.includes("data-given"));
  assert.ok(guided.includes('aria-label="시범과 질문 오가기"') && !guided.includes('aria-label="질문의 다섯 계단"') && !/질문 <span class="num">1 \/ 1/.test(guided));
  assert.ok(guided.includes(`>${text(question(first).skill)}<`), "계단 이름은 질문의 것을 쓴다");
  // 가운데 글: 시범도 짚어 준 문단도 없고, 읽는 방법의 이름은 남는다
  const alone = show(middle, createPartRun(middle));
  assert.ok(alone.includes(`rd-eyebrow">${supportStageLabels.independent}`) && alone.includes("오늘의 읽는 방법") && alone.includes(name) && alone.includes("이번에는 근거 문단도 스스로 찾아요"));
  assert.ok(!alone.includes("data-given") && !alone.includes("rd-jump") && !alone.includes("시범 질문") && alone.includes("근거 문단"));
  // 마지막 글: 읽는 방법의 이름도 내려놓는다
  const fresh = show(last, createPartRun(last));
  assert.ok(fresh.includes(`rd-eyebrow">${supportStageLabels.transfer}`) && fresh.includes("새 글이에요") && !fresh.includes("오늘의 읽는 방법") && !fresh.includes(name) && !fresh.includes("data-given"));
  // 답을 낸 뒤의 단추
  const q = question(last);
  let run = editProgressiveResponse(createPartRun(last), q.id, { choice: q.responseKind === "explanation" ? null : q.answer, evidence: q.evidence, reason: "글에서 찾은 설명" });
  run = submitProgressiveResponse(run, last, "standard", q.id, "one", at);
  assert.ok(show(last, run).includes("이 글 마치기") && !show(last, run).includes("내 생각 기록 보기"));
});

test("생각 과정 수업 화면: 시작 → 글 잇기 → 돌아보기, 그리고 옛 기록은 읽기만", () => {
  const [one, two] = pair.parts;
  const page = (s: Record<string, Record<string, unknown>>, props: Parameters<typeof openPage>[1] = {}, attempts: unknown[] = []) => openPage(s, { lessonId: pair.id, ...props }, attempts);
  // 주소에 수업이 없으면 먼저 열리는 수업의 시작 화면이 나온다
  const first = openPage({});
  assert.ok(first.includes(text(featured.strategy.name)) && first.includes("수업 시작") && first.includes(`>${supportStageLabels.independent}<`));
  for (const part of featured.parts) assert.ok(first.includes(text(part.lesson.title)));
  // 시작 화면
  const start = page({});
  assert.ok(start.includes(text(pair.strategy.name)) && start.includes(text(pair.strategy.when)) && start.includes("수업 시작") && start.includes("다른 읽는 방법 고르기"));
  for (const part of pair.parts) assert.ok(start.includes(text(part.lesson.title)));
  for (const stage of methodStages(pair)) assert.ok(start.includes(`>${stage.label}<`), stage.label);
  assert.ok(!start.includes("이전 ‘생각 과정 수업’ 기록") && !start.includes("내가 적어 둔"));
  // 글 1: 공용 읽기 수업 화면이 그대로 열린다
  const sessions = (state: unknown, runs: (ProgressiveRun | undefined)[] = []) => ({
    [pair.id]: { [METHOD_KEY]: state },
    ...Object.fromEntries(pair.parts.flatMap((p, i) => (runs[i] ? [[partSlot(p.lesson.id), { [METHOD_RUN_KEY]: runs[i] }]] : []))),
  });
  const reading = page(sessions({ stage: "parts", part: 0 }));
  assert.ok(reading.includes("시범 질문") && reading.includes(text(one.lesson.title)) && reading.includes("rd-passage"));
  // 글 1을 끝낸 뒤: 다음 글 안내
  const between = page(sessions({ stage: "parts", part: 0 }, [finished(one.lesson)]));
  assert.ok(between.includes("마침") && between.includes("다음 글 읽기") && between.includes(text(two.lesson.title)) && between.includes(`${text(one.lesson.title)}에서 찾은 설명`));
  assert.ok(between.includes("설명이 맞는지는 선생님과 함께 확인해요") && !/맞았어요|정답입니다/.test(between));
  // 글 2: 시범 없이 질문부터
  const second = page(sessions({ stage: "parts", part: 1 }, [finished(one.lesson)]));
  assert.ok(second.includes("새 글이에요") && second.includes(text(question(two.lesson).prompt)) && !second.includes("시범 질문"));
  const last = page(sessions({ stage: "parts", part: 1 }, [finished(one.lesson), finished(two.lesson)]));
  assert.ok(last.includes(`${lessonCloseLabel}로`) && !last.includes("다음 글 읽기"));
  // 돌아보기: 글마다의 기록, 나머지 질문으로 가는 길, 두 칸
  const done = sessions({ stage: "reflect", part: 1, reflection: { method: "뜻을 물으면 ‘~라고 합니다’ 문장부터 찾는다.", summary: "용해는 고르게 섞이는 현상이야." }, finishedAt: at }, [finished(one.lesson), finished(two.lesson)]);
  const reflect = page(done);
  assert.ok(reflect.includes(`같은 방법을 글 ${pair.parts.length}편에서 써 봤어요`) && reflect.includes(`${text(two.lesson.title)}에서 찾은 설명`) && reflect.includes("이 글의 나머지 질문 풀기"));
  assert.ok(reflect.includes(`#/student/read/${encodeURIComponent(one.sourceId)}`) && reflect.includes("다음에도 쓰고 싶은 읽는 방법을 내 말로 한 줄 적어요") && reflect.includes("뜻을 물으면"));
  assert.ok(reflect.includes("기록을 보관하고 다시 하기") && reflect.includes("마치고 홈으로") && !/맞았어요|정답입니다/.test(reflect));
  // 적어 둔 방법은 다음 시작 화면과 연습 카드의 재료로 다시 나온다
  assert.deepEqual(methodReflections(done, methodLessons).map(r => r.lesson.id), [pair.id]);
  assert.deepEqual(methodDrafts(done, methodLessons), [{ key: `${pair.id}:summary`, title: pair.strategy.name, text: "용해는 고르게 섞이는 현상이야." }]);
  const other = methodLessonsForGrade(5).find(m => m.id !== pair.id && m.id !== featured.id)!;
  const next = page(done, { lessonId: other.id });
  assert.ok(next.includes("지난 수업에서 내가 적어 둔 읽는 방법") && next.includes("뜻을 물으면") && next.includes(text(other.strategy.name)) && next.includes("수업 시작"));
  // 진행 상태(연습 카드)와 마지막으로 연 수업
  assert.deepEqual(methodProgress(pair, {}), { state: "new" });
  assert.deepEqual(methodProgress(pair, sessions({ stage: "parts", part: 0 })), { state: "doing", stage: supportStageLabels.model });
  assert.deepEqual(methodProgress(pair, sessions({ stage: "parts", part: 0 }, [{ ...createProgressiveRun(), phase: "questions" }])), { state: "doing", stage: supportStageLabels.guided });
  assert.deepEqual(methodProgress(pair, sessions({ stage: "parts", part: 1 })), { state: "doing", stage: supportStageLabels.transfer });
  assert.deepEqual(methodProgress(pair, sessions({ stage: "reflect", part: 1 })), { state: "doing", stage: lessonCloseLabel });
  assert.deepEqual(methodProgress(pair, done), { state: "done" });
  assert.equal(currentMethodLesson(5)!.id, featured.id);
  assert.equal(currentMethodLesson(5, undefined, other.id)!.id, other.id);
  assert.equal(currentMethodLesson(5, "G5-EXP-V1-1", other.id)!.id, other.id, "옛 주소에 붙던 수업 번호는 방법 수업 번호가 아니다");
  assert.equal(currentMethodLesson(5, pair.id, other.id)!.id, pair.id);
  assert.ok(openPage({ [METHOD_PREFS]: { last: other.id } }).includes(text(other.strategy.name)));
  // 고르기 화면: 이 학년의 방법 수업이 모두 나오고, 하던 수업의 상태가 붙는다
  const chooser = page(done, { choosing: true });
  for (const m of methodLessonsForGrade(5)) assert.ok(chooser.includes(text(m.strategy.name)) && chooser.includes(`#/student/journey/${encodeURIComponent(m.id)}`), m.id);
  assert.ok(chooser.includes("읽는 방법 고르기") && chooser.includes(">마침<"));
  assert.ok(openPage({}, { grade: 2 }).includes(text(methodLessonsForGrade(2)[0].strategy.name)), "다른 학년은 제 학년의 첫 방법 수업을 연다");
  assert.ok(openPage({}, { grade: 7 }).includes(text(featured.strategy.name)), "방법 수업이 없는 학년은 5학년 수업을 연다");
  // 옛 대표 수업의 기록: 지우지 않고 시작 화면에서 읽기만 한다
  let old = enterJourneyStage(createJourneyAttempt("old", at), "independent", []).attempt;
  old = editJourneyResponse(old, "independent", { evidence: ["library-2"], answer: "책을 구별하고 서가에서 찾도록 붙인 기호입니다.", reason: "기호의 역할을 설명하는 문장이라서" });
  old = submitJourneyResponse(old, "independent", "old-sub", at);
  const withOld = page({}, {}, [old]);
  assert.ok(withOld.includes("이전 ‘생각 과정 수업’ 기록") && withOld.includes("읽기만 할 수 있어요") && withOld.includes("책을 구별하고 서가에서 찾도록") && withOld.includes("수업 시작"));
  assert.ok(!withOld.includes("오늘의 목표") && !withOld.includes("혼자 먼저 해볼래요"), "옛 수업의 화면은 열리지 않는다");
  assert.ok(!page({}, {}, [createJourneyAttempt("empty", at)]).includes("이전 ‘생각 과정 수업’ 기록"), "남긴 답이 없으면 보여 주지 않는다");
});

test("방법 수업에서 낸 답은 정규 수업의 답과 같은 자리에서 모인다", () => {
  const part = pair.parts[1];
  const records = collectThinkingRecords({ [partSlot(part.lesson.id)]: { [METHOD_RUN_KEY]: finished(part.lesson) }, [pair.id]: { [METHOD_KEY]: { stage: "reflect", part: 1 } } });
  assert.equal(records.length, 1);
  assert.deepEqual([records[0].lesson.id, records[0].q.id, records[0].last.reason], [part.lesson.id, question(part.lesson).id, `${part.lesson.title}에서 찾은 설명`]);
});

test("편집실의 대본은 장마다의 생각 문장만 바꾸고, 맞지 않는 대본은 원고를 그대로 둔다", () => {
  const source = pair.parts[0].lesson.model;
  const model = thinkingModel(source);
  const edit = scriptOf(model);
  assert.ok(scriptFits(model, edit) && edit.steps.length === model.steps.length && !!edit.slip);
  assert.deepEqual(applyScript(source, edit), source);
  const changed = thinkingModel(applyScript(source, { steps: edit.steps.map((t, i) => (i === 0 ? "  새로 쓴 첫 생각  " : t)), slip: { thought: "잘못 읽은 말", fix: "바로잡는 말" } }));
  assert.equal(changed.steps[0].thought, "새로 쓴 첫 생각");
  assert.deepEqual(changed.slip, { thought: "잘못 읽은 말", fix: "바로잡는 말" });
  // 질문·읽는 방법·본문 표시·예상하기는 그대로다
  assert.deepEqual([changed.question, changed.strategy, changed.steps.map(s => [s.move, s.paragraph, s.quote, s.kind, s.predict])], [model.question, model.strategy, model.steps.map(s => [s.move, s.paragraph, s.quote, s.kind, s.predict])]);
  for (const bad of [undefined, { steps: edit.steps.slice(1), slip: edit.slip }, { steps: edit.steps.map(() => " "), slip: edit.slip }, { steps: edit.steps }]) {
    assert.ok(!scriptFits(model, bad as never));
    assert.equal(applyScript(source, bad as never), source);
  }
  const legacy = legacyModel(corpusLessons[0]);
  assert.equal(applyScript(legacy, { steps: ["가", "나", "다"] }), legacy);
  // 저장소: 반영한 대본만 학생 화면에 쓰이고, 되돌리면 원고로 돌아간다
  const store = () => useThinkingScript.getState();
  store().reset(pair.id);
  store().edit(pair.id, { ...edit, steps: edit.steps.map(() => "") });
  store().apply(pair.id, model, at);
  assert.equal(store().applied[pair.id], undefined, "빈 문장이 있으면 반영하지 않는다");
  store().edit(pair.id, { ...edit, steps: edit.steps.map((t, i) => (i === 1 ? "고친 둘째 생각" : t)) });
  store().apply(pair.id, model, at);
  assert.deepEqual([store().applied[pair.id].steps[1], store().applied[pair.id].at], ["고친 둘째 생각", at]);
  const html = renderToStaticMarkup(<ThinkingLessonWorkbench />);
  // 편집실은 학생에게 먼저 열리는 수업부터 연다
  assert.ok(html.includes("사고 시범 편집실") && html.includes(text(thinkingModel(featured.parts[0].lesson.model).question)) && html.includes(`${text(featured.strategy.name)} · ${text(featured.strategy.when)}`));
  assert.ok(html.includes("선생님의 생각") && html.includes(text(pair.strategy.name)), "다른 수업은 목록에서 고른다");
  store().reset(pair.id);
  assert.deepEqual([store().applied[pair.id], store().drafts[pair.id]], [undefined, undefined]);
});
