import React from "react";
import test from "node:test";
import assert from "node:assert/strict";
import { renderToStaticMarkup } from "react-dom/server";
import { cleanClues, cleanSelfChecks, cleanWhy, clueLimit, isWorkedQuestion, paragraphSentences, selfCheckItems, selfCheckState, whyLimit } from "../shared/guided-practice.mjs";
import { moveLabels, moveLabelsYoung } from "../shared/thinking-process.mjs";
import { firstResponseMetrics } from "../shared/report-metrics.mjs";
import { corpusLessons } from "../src/data/corpusReading";
import { progressivePassage, type ProgressiveLesson } from "../src/data/progressiveReading";
import { advanceProgressive, answerSelfCheck, canAdvanceProgressive, createProgressiveRun, editProgressiveResponse, givenParagraphs, progressiveResponseChanged, submitProgressiveResponse, type ProgressiveRun } from "../src/services/progressiveReading";
import { ProgressiveLessonView, SelfCheckLine } from "../src/components/student/ProgressiveReadingStudio";
import { AnnotationEditor } from "../src/components/student/ReadingAnnotations";
import { StudentEvidenceReflection } from "../src/components/student/StudentEvidenceReflection";
import { readingObservations } from "../src/services/cloudReport";
import { annotationKinds, makeTextAnchor } from "../src/services/annotations";
import { thinkingModel } from "../shared/thinking-model.mjs";

// 계획 문서 4.4절: 같이 해보기의 첫 질문은 반쯤 푼 문제, 근거에는 '왜 여기인가요?' 한 줄, 글 상자는 질문마다 하나.
const byId = (id: string) => corpusLessons.find(l => l.id === id)!;
const choiceLesson = byId("corpus-v2:passage:G5-EXP-V1-1:001");   // 1번이 고르는 질문, 근거 문단 하나
const openLesson = byId("corpus-v2:P22-G5-S1-01");                // 1번이 쓰는 질문
const youngLesson = byId("corpus-v2:P22-G2-S1-01");
const twoLesson = byId("corpus-v2:passage:G2-EXP-V1-3:001");      // 1번의 근거 문단이 둘
const at = "2026-12-18T03:00:00Z";
const text = (value: string) => renderToStaticMarkup(<>{value}</>);
const started = (index: number): ProgressiveRun => ({ ...createProgressiveRun(), phase: "questions", index, reached: index });
const show = (lesson: ProgressiveLesson, run: ProgressiveRun) =>
  renderToStaticMarkup(<ProgressiveLessonView sourceLesson={lesson} level="standard" run={run} setRun={() => {}} serverManaged />);
const firstClue = (lesson: ProgressiveLesson, pick = 0) => {
  const given = givenParagraphs(progressivePassage(lesson, "standard"), lesson.questions[0]);
  return { paragraph: given[0].id, quote: paragraphSentences(given[0].text)[pick].text };
};

test("문단은 마침표 뒤의 빈칸에서만 문장으로 나뉘고, 조각의 자리가 원문과 맞는다", () => {
  const sample = "물 100g에 설탕 3.5g을 넣었다. \"정말 달까?\" 민수가 물었다. 1. 첫째로 젓는다.\n[자료 ㉠] 벽화 설명";
  const parts = paragraphSentences(sample);
  assert.deepEqual(parts.map(p => p.text), ["물 100g에 설탕 3.5g을 넣었다.", "\"정말 달까?\"", "민수가 물었다.", "1. 첫째로 젓는다.", "[자료 ㉠] 벽화 설명"]);
  for (const p of parts) assert.equal(sample.slice(p.start, p.end), p.text);
  assert.deepEqual(paragraphSentences(""), []);
  // 수업 294편의 첫 질문 근거 문단이 모두 나뉘고, 한 문단 안에 같은 문장이 두 번 나오지 않는다(고른 문장을 글로 가릴 수 있다)
  for (const lesson of corpusLessons) for (const p of givenParagraphs(progressivePassage(lesson, "supported"), lesson.questions[0])) {
    const sentences = paragraphSentences(p.text);
    assert.ok(sentences.length >= 1 && sentences.every(s => p.text.slice(s.start, s.end) === s.text && s.text.trim() === s.text), lesson.id);
    assert.equal(new Set(sentences.map(s => s.text)).size, sentences.length, lesson.id);
    assert.equal(sentences.map(s => s.text).join("").replace(/\s/g, ""), p.text.replace(/\s/g, ""), lesson.id);
  }
});

test("고른 문장은 짚어 준 문단의 문장만 받고, 한 줄은 정해 둔 문단과 길이만 받는다", () => {
  const given = [{ id: "p1", text: "첫 문장이다. 둘째 문장이다. 셋째 문장이다." }, { id: "p2", text: "다른 문단의 문장이다." }];
  assert.ok(isWorkedQuestion(0) && !isWorkedQuestion(1));
  // 글에 나온 순서로 두고, 같은 것을 두 번 세지 않는다
  assert.deepEqual(cleanClues([{ paragraph: "p2", quote: "다른 문단의 문장이다." }, { paragraph: "p1", quote: "둘째 문장이다." }, { paragraph: "p1", quote: "첫 문장이다." }, { paragraph: "p1", quote: "첫 문장이다." }], given),
    { clues: [{ paragraph: "p1", quote: "첫 문장이다." }, { paragraph: "p1", quote: "둘째 문장이다." }, { paragraph: "p2", quote: "다른 문단의 문장이다." }] });
  assert.deepEqual(cleanClues(undefined, given), { clues: [] });
  for (const bad of ["x", [{ paragraph: "p3", quote: "첫 문장이다." }], [{ paragraph: "p1", quote: "첫 문장" }], [{ paragraph: "p1" }], Array(clueLimit + 1).fill({ paragraph: "p1", quote: "첫 문장이다." })])
    assert.ok(cleanClues(bad, given).problem, JSON.stringify(bad));
  // 한 줄: 쓰는 동안에는 그대로, 제출에는 고른 문단의 것만 빈칸을 떼고
  assert.deepEqual(cleanWhy({ p1: " 까닭 ", p2: "" }, ["p1", "p2"]), { why: { p1: " 까닭 " } });
  assert.deepEqual(cleanWhy({ p1: " 까닭 ", p2: "다른 줄" }, ["p1", "p2"], ["p1"]), { why: { p1: "까닭" } });
  assert.deepEqual(cleanWhy({ p1: "   " }, ["p1"], ["p1"]), {});
  assert.deepEqual(cleanWhy(undefined, ["p1"]), {});
  for (const bad of [[], "x", { p9: "없는 문단" }, { p1: 3 }, { p1: "가".repeat(whyLimit + 1) }]) assert.ok(cleanWhy(bad, ["p1"]).problem, JSON.stringify(bad));
});

test("첫 질문은 근거를 짚어 준 제출로 남고, 근거를 찾은 것으로 세지 않는다", () => {
  const q = choiceLesson.questions[0], other = progressivePassage(choiceLesson, "standard").paragraphs.find(p => !q.evidence.includes(p.id))!;
  // 학생이 다른 문단을 골라 두었더라도(옛 진행 기록) 제출에는 짚어 준 문단이 남는다
  let run = editProgressiveResponse(started(0), q.id, { choice: q.answer, evidence: [other.id], reason: "고른 문장이 답을 그대로 말한다." });
  assert.equal(submitProgressiveResponse(run, choiceLesson, "standard", q.id, "no-sentence", at), run, "문장을 고르지 않으면 제출되지 않는다");
  run = editProgressiveResponse(run, q.id, { clues: [firstClue(choiceLesson)] });
  run = submitProgressiveResponse(run, choiceLesson, "standard", q.id, "one", at);
  const first = run.responses[q.id].submissions[0];
  assert.deepEqual(first.evidence, q.evidence);
  assert.equal(first.evidenceMatch, null);
  assert.equal(first.evidenceGiven, true);
  assert.deepEqual(first.clues, [firstClue(choiceLesson)]);
  assert.equal(first.choiceMatch, true);
  assert.equal(first.support, "guided");
  assert.ok(!progressiveResponseChanged(run.responses[q.id], run.annotations) && canAdvanceProgressive(run, choiceLesson));
  // 문장을 바꾸면 고친 답으로 다시 낼 수 있다
  run = editProgressiveResponse(run, q.id, { clues: [firstClue(choiceLesson, 1)] });
  assert.ok(progressiveResponseChanged(run.responses[q.id], run.annotations));
  run = submitProgressiveResponse(run, choiceLesson, "standard", q.id, "two", at);
  assert.equal(run.responses[q.id].submissions.length, 2);
  assert.ok(run.responses[q.id].submissions[1].revised);
  assert.equal(advanceProgressive(run, choiceLesson).index, 1);
  // 지표: 짚어 준 제출은 근거 지표의 분모에서 빠지고, 선택 지표에는 남는다
  const metrics = firstResponseMetrics([{ first, submissions: 2, review: null }, { first: { choiceMatch: true, evidenceMatch: false, hintLevel: 0 }, submissions: 1, review: null }]);
  assert.equal(metrics.firstEvidence.denominator, 1);
  assert.equal(metrics.firstChoice.denominator, 2);
  // 기기 리포트도 그 응답을 버리지 않고 근거만 비워 둔다
  const stored = JSON.stringify({ state: { sessions: { [`${choiceLesson.id}-standard`]: { "progressive-v1": run } } } });
  const seen = readingObservations(stored);
  assert.equal(seen.length, 1);
  assert.deepEqual(seen[0].first, { choiceMatch: true, evidenceMatch: null, hintLevel: 0 });
});

test("둘째 질문부터는 학생이 근거를 고르고, 고른 문단에 붙인 한 줄만 제출에 실린다", () => {
  const q = choiceLesson.questions[1], passage = progressivePassage(choiceLesson, "standard");
  const other = passage.paragraphs.find(p => !q.evidence.includes(p.id))!;
  let run = editProgressiveResponse(started(1), q.id, { choice: q.responseKind === "explanation" ? null : q.answer, evidence: q.evidence, reason: "두 문장을 이어 보았다.", why: { [q.evidence[0]]: "  두 낱말이 함께 나온다  ", [other.id]: "고르지 않은 문단의 줄" } });
  run = submitProgressiveResponse(run, choiceLesson, "standard", q.id, "one", at);
  const first = run.responses[q.id].submissions[0];
  assert.equal(first.evidenceMatch, true);
  assert.equal(first.evidenceGiven, undefined);
  assert.equal(first.clues, undefined);
  assert.deepEqual(first.why, { [q.evidence[0]]: "두 낱말이 함께 나온다" });
  assert.ok(!progressiveResponseChanged(run.responses[q.id], run.annotations));
  // 한 줄은 비워도 되고, 고치면 다시 확인할 수 있다
  run = editProgressiveResponse(run, q.id, { why: { [q.evidence[0]]: "" } });
  assert.ok(progressiveResponseChanged(run.responses[q.id], run.annotations));
  run = submitProgressiveResponse(run, choiceLesson, "standard", q.id, "two", at);
  assert.equal(run.responses[q.id].submissions[1].why, undefined);
});

test("예전에 낸 첫 질문 기록(학생이 근거를 고른 것)은 그대로 읽힌다", () => {
  const q = choiceLesson.questions[0], passage = progressivePassage(choiceLesson, "standard");
  const old = { id: "old", at, choice: q.answer, evidence: q.evidence, reason: "예전 방식의 설명", hintLevel: 0, choiceMatch: true, evidenceMatch: true, explanationReview: "pending" as const,
    support: "guided" as const, revised: false, passageId: passage.id, level: "standard" as const, annotations: [], passageExposure: "practiced" as const };
  const run: ProgressiveRun = { ...started(0), responses: { [q.id]: { choice: q.answer, evidence: q.evidence, reason: old.reason, hintLevel: 0, revealed: false, submissions: [old] } } };
  assert.ok(canAdvanceProgressive(run, choiceLesson));
  const html = show(choiceLesson, run);
  assert.ok(html.includes("선택과 필요한 근거가 맞게 연결됐어요.") && html.includes("다음 질문"));
  const record = renderToStaticMarkup(<StudentEvidenceReflection submission={old} fallbackPassage={passage} />);
  assert.ok(record.includes("내가 고른 근거") && !record.includes("선생님이 짚어 준 문단") && !record.includes("고른 문장"));
});

test("첫 질문 화면은 짚어 준 문단과 그 안의 문장 고르기로 열리고, 근거 문단 고르기는 없다", () => {
  for (const lesson of [choiceLesson, openLesson, youngLesson, twoLesson]) {
    const q = lesson.questions[0], passage = progressivePassage(lesson, "standard"), given = givenParagraphs(passage, q);
    const html = show(lesson, started(0));
    assert.ok(html.includes("첫 질문은 선생님이 근거 문단을 먼저 짚어 줬어요."), lesson.id);
    assert.ok(html.includes(`선생님이 짚어 준 ${given.map(p => `${passage.paragraphs.findIndex(x => x.id === p.id) + 1}문단`).join("·")}에서 답이 보이는 문장을 골라요`), lesson.id);
    for (const p of given) for (const s of paragraphSentences(p.text)) assert.ok(html.includes(`<span>${text(s.text)}</span>`), s.text);
    assert.equal(html.split('type="checkbox"').length - 1, given.reduce((n, p) => n + paragraphSentences(p.text).length, 0));
    assert.equal(html.split("data-given").length - 1, given.length, "짚어 준 문단의 표시");
    assert.ok(html.includes("선생님이 짚어 준 곳") && !html.includes("문단 근거 선택") && !html.includes("글에서 근거 문단을 골라요") && !html.includes("왜 여기인가요?"));
    assert.ok(html.includes("남은 것:") && html.includes("답이 보이는 문장") && !html.includes("근거 문단 ·"));
  }
  // 고른 문장은 글에서 밑줄로 보이고, 고르고 쓰면 확인할 수 있다
  const q = choiceLesson.questions[0], clue = firstClue(choiceLesson);
  const picked = show(choiceLesson, editProgressiveResponse(started(0), q.id, { choice: q.answer, clues: [clue], reason: "문장이 답을 말한다." }));
  assert.ok(picked.includes(`<mark class="lj-mark-evidence"`) && picked.includes("밑줄은 내가 고른 문장") && picked.includes('checked=""'));
  assert.ok(!picked.includes("남은 것:") && /<button(?![^>]*disabled)[^>]*>확인하기/.test(picked));
  assert.ok(show(choiceLesson, started(0)).includes("고른 문장이 내 답을 어떻게 알려 주나요? 한 줄로 써요"));
  assert.ok(show(openLesson, started(0)).includes("고른 문장을 보고 내 답을 써요"));
  // 낸 뒤: 근거를 찾았다고 말하지 않는다
  const sent = show(choiceLesson, submitProgressiveResponse(editProgressiveResponse(started(0), q.id, { choice: q.answer, clues: [clue], reason: "문장이 답을 말한다." }), choiceLesson, "standard", q.id, "one", at));
  assert.ok(sent.includes("답을 맞게 골랐어요.") && sent.includes("선생님과 함께 확인해요") && !sent.includes("필요한 근거가 맞게") && sent.includes("다음 질문"));
});

test("둘째 질문부터는 문단을 한 번 누르면 근거가 되고, 그 아래에 비워도 되는 한 줄이 열린다", () => {
  const q = choiceLesson.questions[1], passage = progressivePassage(choiceLesson, "standard");
  const empty = show(choiceLesson, started(1));
  assert.ok(empty.includes("글에서 근거 문단을 골라요") && empty.includes("문단 근거 선택") && !empty.includes("data-given") && !empty.includes("답이 보이는 문장"));
  assert.ok(!empty.includes('class="rd-why '), "고르기 전에는 한 줄이 없다");
  const run = editProgressiveResponse(started(1), q.id, { evidence: q.evidence, why: { [q.evidence[0]]: "두 낱말이 함께 나온다" } });
  const html = show(choiceLesson, run);
  assert.equal(html.split('class="rd-why ').length - 1, q.evidence.length, "고른 문단마다 한 줄");
  assert.ok(html.includes("왜 여기인가요?") && html.includes("비워도 돼요") && html.includes('value="두 낱말이 함께 나온다"'));
  // 설명 칸 위에 재료로 놓인다
  const no = passage.paragraphs.findIndex(p => p.id === q.evidence[0]) + 1;
  assert.ok(html.includes(`<li><b>${no}문단</b>두 낱말이 함께 나온다</li>`));
  // 한 줄이 비어 있어도 남은 것에 들지 않는다
  const ready = show(choiceLesson, editProgressiveResponse(started(1), q.id, { choice: q.responseKind === "explanation" ? null : q.answer, evidence: q.evidence, reason: "설명" }));
  assert.ok(!ready.includes("남은 것:"));
});

test("질문마다 글 상자는 하나이고, 1·2학년에는 문장 틀을 보여 준다", () => {
  for (const lesson of [choiceLesson, openLesson, youngLesson]) for (let index = 0; index < lesson.questions.length; index++) {
    const q = lesson.questions[index];
    const html = show(lesson, editProgressiveResponse(started(index), q.id, { evidence: q.evidence }));
    assert.equal(html.split("<textarea").length - 1, 1, `${lesson.id} ${index + 1}번`);
    assert.equal(html.includes("이렇게 써 볼 수 있어요"), lesson.grade <= 2 && q.taskKind !== "writing", `${lesson.id} ${index + 1}번`);
  }
});

test("표시 편집은 범위 목록을 접어 두고, 표시 종류는 수업이 쓰는 것만 보여 준다", () => {
  const passage = progressivePassage(choiceLesson, "standard"), sentence = passage.paragraphs[0].sentences[0];
  const editor = (props: Partial<React.ComponentProps<typeof AnnotationEditor>>) =>
    renderToStaticMarkup(<AnnotationEditor passage={passage} sentenceId={sentence.id} guided onSave={() => {}} onClose={() => {}} {...props} />);
  const label = (kind: keyof typeof annotationKinds) => text(`${annotationKinds[kind].symbol} ${annotationKinds[kind].label}`);
  const html = editor({ kinds: ["target", "link"] });
  assert.ok(html.includes("범위 고치기") && !html.includes("시작 어절") && !html.includes("끝 어절") && !html.includes("다른 표시"));
  assert.ok(html.includes(label("target")) && html.includes(label("link")));
  for (const kind of ["evidence", "condition", "question"] as const) assert.ok(!html.includes(label(kind)), kind);
  // 종류를 정해 주지 않은 화면(대표 수업)은 기본 세 가지
  const basic = editor({});
  for (const kind of ["target", "evidence", "link"] as const) assert.ok(basic.includes(label(kind)), kind);
  assert.ok(!basic.includes(label("question")) && !basic.includes("다른 표시"));
  // 예전에 다른 종류로 남긴 표시는 고칠 때 그 종류가 함께 보인다
  const anchor = makeTextAnchor(sentence.id, sentence.text, 0, 4)!;
  const old = { id: "a", passageId: passage.id, sentenceId: sentence.id, quote: anchor.quote, kind: "question" as const, note: "다시 볼 곳", anchor };
  assert.ok(editor({ kinds: ["target", "link"], annotation: old }).includes(label("question")));
  // 수업 화면은 시범이 쓴 종류를 넘긴다
  const used = new Set(thinkingModel(choiceLesson.model).steps.flatMap(step => step.kind ? [step.kind] : []));
  assert.ok(used.size >= 2 && used.size <= 3);
});

test("돌아보기는 짚어 준 문단, 고른 문장, 한 줄을 구분해 보여 준다", () => {
  const passage = progressivePassage(choiceLesson, "standard"), q = choiceLesson.questions[0], clue = firstClue(choiceLesson);
  const given = renderToStaticMarkup(<StudentEvidenceReflection reader="teacher" fallbackPassage={passage}
    submission={{ passageId: passage.id, evidence: q.evidence, reason: "문장이 답을 말한다.", evidenceGiven: true, clues: [clue] }} />);
  assert.ok(given.includes("선생님이 짚어 준 문단") && given.includes("학생이 고른 문장") && given.includes(text(clue.quote)) && !given.includes("학생이 고른 근거"));
  const second = choiceLesson.questions[1];
  const chosen = renderToStaticMarkup(<StudentEvidenceReflection fallbackPassage={passage}
    submission={{ passageId: passage.id, evidence: second.evidence, reason: "설명", why: { [second.evidence[0]]: "두 낱말이 함께 나온다" } }} />);
  assert.ok(chosen.includes("내가 고른 근거") && chosen.includes("왜 여기인가요?") && chosen.includes("두 낱말이 함께 나온다") && !chosen.includes("고른 문장"));
});

// 계획 문서 4.5절: 제출 뒤 예시 설명과 나란히 보고, 스스로 점검 두 물음에 답한다. '아직'이면 고쳐 쓰기로 이어진다.
const openQ = openLesson.questions[0];
const sentOpen = (reason = "분모는 전체를 나눈 수이다.") => {
  const run = editProgressiveResponse(started(0), openQ.id, { clues: [firstClue(openLesson)], reason });
  return submitProgressiveResponse(run, openLesson, "standard", openQ.id, "first", at);
};
const pressed = (html: string, label: string) => new RegExp(`aria-pressed="true"[^>]*>${label}<`).test(html);

test("스스로 점검의 답은 낸 제출에만 붙고, 고쳐 낸 뒤에는 앞 제출의 답이 바뀌지 않는다", () => {
  assert.deepEqual(selfCheckItems.map(item => [item.id, item.move]), [["covers", "judge"], ["faithful", "express"]]);
  assert.deepEqual(selfCheckState(undefined), { done: false, notyet: false });
  assert.deepEqual(selfCheckState({ covers: "yes" }), { done: false, notyet: false });
  assert.deepEqual(selfCheckState({ covers: "yes", faithful: "notyet" }), { done: true, notyet: true });
  // 마지막 제출의 답은 바꿀 수 있다
  assert.deepEqual(cleanSelfChecks({ a: { covers: "yes" } }, { a: { covers: "notyet", faithful: "yes" } }, ["a"]), { checks: { a: { covers: "yes", faithful: "yes" } } });
  // 고쳐 낸 뒤(a 다음에 b가 있음)에는 a의 답이 처음 남긴 것으로 지켜지고, 비어 있던 물음만 채울 수 있다
  assert.deepEqual(cleanSelfChecks({ a: { covers: "yes", faithful: "notyet" }, b: { covers: "yes" } }, { a: { covers: "notyet" } }, ["a", "b"]),
    { checks: { a: { covers: "notyet", faithful: "notyet" }, b: { covers: "yes" } } });
  // 보내지 않아도 지워지지 않는다
  assert.deepEqual(cleanSelfChecks(undefined, { a: { covers: "yes" } }, ["a"]), { checks: { a: { covers: "yes" } } });
  assert.deepEqual(cleanSelfChecks({}, undefined, ["a"]), {});
  for (const bad of ["x", [], { z: { covers: "yes" } }, { a: "yes" }, { a: { covers: "maybe" } }, { a: { covers: true } }]) assert.ok(cleanSelfChecks(bad, undefined, ["a"]).problem, JSON.stringify(bad));
  // 서비스: 낸 것이 없으면 아무 일도 하지 않고, 답은 가장 최근 제출에 붙으며 제출 자체는 그대로다
  const blank = editProgressiveResponse(started(0), openQ.id, { reason: "아직 내지 않음" });
  assert.equal(answerSelfCheck(blank, openQ.id, "covers", "yes"), blank);
  const sent = sentOpen(), before = structuredClone(sent.responses[openQ.id].submissions);
  const answered = answerSelfCheck(answerSelfCheck(sent, openQ.id, "covers", "notyet"), openQ.id, "faithful", "yes");
  assert.deepEqual(answered.responses[openQ.id].selfChecks, { first: { covers: "notyet", faithful: "yes" } });
  assert.deepEqual(answered.responses[openQ.id].submissions, before);
  assert.ok(!progressiveResponseChanged(answered.responses[openQ.id], answered.annotations), "점검의 답은 '고친 답'으로 치지 않는다");
});

test("제출 뒤에는 내 설명과 예시 설명이 나란히 나오고, 스스로 점검 두 물음이 그 아래에 놓인다", () => {
  const sent = sentOpen();
  // 예시를 열기 전: 예시 설명도 점검도 없다
  const closed = show(openLesson, sent);
  assert.ok(closed.includes("예시 설명과 내 생각 비교하기") && !closed.includes("rd-compare") && !closed.includes("스스로 점검") && !closed.includes(text(openQ.explanation)));
  const opened = editProgressiveResponse(sent, openQ.id, { revealed: true });
  const html = show(openLesson, opened);
  assert.ok(html.includes('aria-label="내 설명과 예시 설명 견주기"') && html.includes("<h4>내 설명</h4><p>분모는 전체를 나눈 수이다.</p>"));
  assert.ok(html.includes("예시 설명 · 다른 표현도 가능해요") && html.includes(`<p>${text(openQ.explanation)}</p>`));
  assert.ok(html.indexOf("rd-compare") < html.indexOf("rd-selfcheck"));
  for (const item of selfCheckItems) assert.ok(html.includes(text(item.ask)) && html.includes(`>${moveLabels[item.move]}<`), item.id);
  assert.equal(html.split('aria-pressed="false"').length - 1 - closed.split('aria-pressed="false"').length + 1, 4, "예/아직 단추 넷이 모두 눌리지 않은 채로");
  assert.ok(!html.includes("내 설명 고쳐 쓰기") && !html.includes("스스로 살펴봤어요"));
  // 화면이 설명을 판정하지 않는다
  assert.ok(!/정답입니다|맞았어요|틀렸어요|data-tone="ok"/.test(html));
  // 둘 다 '예': 스스로 살펴본 것이고, 판정은 선생님 몫이라고 말한다
  const yes = show(openLesson, answerSelfCheck(answerSelfCheck(opened, openQ.id, "covers", "yes"), openQ.id, "faithful", "yes"));
  assert.ok(yes.includes("스스로 살펴봤어요. 설명이 맞는지는 선생님이 함께 봐요.") && !yes.includes("내 설명 고쳐 쓰기") && pressed(yes, "예"));
  // 하나라도 '아직': 고쳐 쓰기로 이어진다
  const notyet = answerSelfCheck(opened, openQ.id, "covers", "notyet");
  const again = show(openLesson, notyet);
  assert.ok(again.includes("‘아직’이라고 답한 곳을 내 설명에 고쳐 써 봐요.") && again.includes("내 설명 고쳐 쓰기") && pressed(again, "아직") && !again.includes("스스로 살펴봤어요"));
  // 고쳐 내면 새 제출에 대한 점검이 다시 비어서 나오고, 앞의 답은 남는다
  let revised = editProgressiveResponse(notyet, openQ.id, { reason: "분모는 전체를 나눈 수, 분자는 그 가운데 고른 수이다." });
  revised = submitProgressiveResponse(revised, openLesson, "standard", openQ.id, "second", at);
  const after = show(openLesson, revised);
  assert.ok(after.includes("<h4>내 설명</h4><p>분모는 전체를 나눈 수, 분자는 그 가운데 고른 수이다.</p>") && after.includes("스스로 점검") && !pressed(after, "아직") && !after.includes("내 설명 고쳐 쓰기"));
  assert.deepEqual(revised.responses[openQ.id].selfChecks, { first: { covers: "notyet" } });
  // 기록 화면: 답한 것과, '아직' 뒤에 고쳐 썼다는 사실
  const line = renderToStaticMarkup(<SelfCheckLine check={revised.responses[openQ.id].selfChecks!.first} revised grade={5} />);
  assert.ok(line.includes("스스로 점검") && line.includes(`${moveLabels.judge} · 아직`) && line.includes("‘아직’ 뒤에 고쳐 씀") && !line.includes(moveLabels.express));
  assert.equal(renderToStaticMarkup(<SelfCheckLine check={undefined} revised={false} grade={5} />), "");
  assert.ok(!renderToStaticMarkup(<SelfCheckLine check={{ covers: "yes", faithful: "yes" }} revised grade={5} />).includes("고쳐 씀"));
});

test("고르는 질문도 같은 자리에서 견주고, 1·2학년은 쉬운 말로 묻는다", () => {
  const q = choiceLesson.questions[0];
  let run = editProgressiveResponse(started(0), q.id, { choice: q.answer, clues: [firstClue(choiceLesson)], reason: "문장이 답을 말한다." });
  run = editProgressiveResponse(submitProgressiveResponse(run, choiceLesson, "standard", q.id, "first", at), q.id, { revealed: true });
  const html = show(choiceLesson, run);
  assert.ok(html.includes("<h4>내 설명</h4><p>문장이 답을 말한다.</p>") && html.includes(text(q.explanation)) && html.includes(`정답 ${q.answer + 1}`) && html.includes("스스로 점검"));
  const yq = youngLesson.questions[0];
  let young = editProgressiveResponse(started(0), yq.id, { choice: yq.responseKind === "explanation" ? null : yq.answer, clues: [firstClue(youngLesson)], reason: "글에 그렇게 나와요." });
  young = editProgressiveResponse(submitProgressiveResponse(young, youngLesson, "standard", yq.id, "first", at), yq.id, { revealed: true });
  const easy = show(youngLesson, young);
  for (const item of selfCheckItems) assert.ok(easy.includes(text(item.askYoung)) && !easy.includes(text(item.ask)) && easy.includes(`>${moveLabelsYoung[item.move]}<`), item.id);
});
