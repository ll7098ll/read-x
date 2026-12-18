import React from "react";
import test from "node:test";
import assert from "node:assert/strict";
import { renderToStaticMarkup } from "react-dom/server";
import { corpusLessons } from "../src/data/corpusReading";
import { progressiveLessonAtLevel, progressivePassage } from "../src/data/progressiveReading";
import {
  advanceProgressive, answerSelfCheck, createProgressiveRun, editProgressiveResponse, givenParagraphs, submitProgressiveResponse, type ProgressiveRun,
} from "../src/services/progressiveReading";
import { useReadingWorkspace } from "../src/store/useReadingWorkspace";
import { useLearningJourney } from "../src/store/useLearningJourney";
import { ProgressiveLessonView } from "../src/components/student/ProgressiveReadingStudio";
import { LearningReport } from "../src/components/student/LearningPortal";
import { ThinkingPortfolio, collectThinkingRecords, thinkingMoveSummary, thinkingMoves } from "../src/components/common/ThinkingPortfolio";
import { MoveCells, MoveLine } from "../src/components/common/MoveRecord";
import { FamilyReports } from "../src/components/common/FamilyReport";
import { ParentDemoDashboard } from "../src/components/parent/ParentDemoDashboard";
import { StudentRecord } from "../src/next/StudentPages";
import { paragraphSentences } from "../shared/guided-practice.mjs";
import { modelParticipation, moveRecord, moveStateLabels, moveSummary, moveSummaryForParent, processCounts } from "../shared/move-record.mjs";
import { metricDictionary, ratio } from "../shared/report-metrics.mjs";
import { thinkingModel } from "../shared/thinking-model.mjs";
import { moveLabels, moveLabelsYoung, moveOrder, moveRecordName, reviewLabel, reviewOutcomeLabels, reviewPendingLabel } from "../shared/thinking-process.mjs";

// 계획 문서 5절: 제출마다 네 걸음의 관찰을 남기고, 교사·학부모·학생 화면이 같은 기록을 같은 규칙으로 읽는다.
const at = "2026-12-18T05:00:00Z";
const text = (value: string) => renderToStaticMarkup(<>{value}</>);
const lesson = corpusLessons.find(l => l.id === "corpus-v2:passage:G5-EXP-V1-1:001")!;
const level = "standard" as const;
const at3 = progressiveLessonAtLevel(lesson, level);
const slot = `${lesson.id}-${level}`;
const cell = (summary: ReturnType<typeof moveSummary>, move: string) => summary.find(c => c.move === move)!;

/** 1번(선생님이 문단을 짚어 줌)과 3번(혼자, '왜 여기인가요?' 한 줄, 스스로 점검)을 낸 수업 기록. */
function lessonRun(): ProgressiveRun {
  const [q1, , q3] = at3.questions;
  const passage = progressivePassage(lesson, level), given = givenParagraphs(passage, q1);
  let run: ProgressiveRun = { ...createProgressiveRun(), phase: "questions", reached: 4 };
  run = editProgressiveResponse(run, q1.id, { choice: q1.responseKind === "explanation" ? null : q1.answer, reason: "짚어 준 문단에서 찾은 설명",
    clues: [{ paragraph: given[0].id, quote: paragraphSentences(given[0].text)[0].text }] });
  run = submitProgressiveResponse(run, lesson, level, q1.id, "one", at);
  run = editProgressiveResponse(run, q3.id, { choice: q3.responseKind === "explanation" ? null : q3.answer, reason: "혼자 찾아 쓴 설명", evidence: q3.evidence,
    why: { [q3.evidence[0]]: "여기에 까닭이 나온다" } });
  run = submitProgressiveResponse(run, lesson, level, q3.id, "three", at);
  run = answerSelfCheck(answerSelfCheck(run, q3.id, "covers", "yes"), q3.id, "faithful", "yes");
  return run;
}
/** 서버 그리기는 저장소의 처음 값을 읽으므로, 시험이 넣은 값을 처음 값에도 비춘다. */
function withSessions<T>(sessions: Record<string, Record<string, unknown>>, run: () => T): T {
  const work = useReadingWorkspace.getInitialState(), journey = useLearningJourney.getInitialState();
  const before = [{ ...work }, { ...journey }, useReadingWorkspace.getState().sessions, useLearningJourney.getState().attempts] as const;
  try {
    useReadingWorkspace.setState({ sessions });
    useLearningJourney.setState({ attempts: [], activeId: null });
    Object.assign(work, useReadingWorkspace.getState());
    Object.assign(journey, useLearningJourney.getState());
    return run();
  } finally {
    useReadingWorkspace.setState({ sessions: before[2] });
    useLearningJourney.setState({ attempts: before[3] });
    Object.assign(work, before[0]);
    Object.assign(journey, before[1]);
  }
}

test("걸음별 기록은 했다·도움 받아 했다·아직까지만 말하고, 처음 해낸 제출의 도움 조건을 따른다", () => {
  assert.equal(moveRecord({}), null);
  assert.equal(moveRecord({ submissions: [] }), null);
  const alone = { id: "a", support: "independent", evidenceMatch: true };
  // 아무것도 남기지 않은 혼자 낸 답: 단서 찾기만 했다
  assert.deepEqual(moveRecord({ submissions: [alone] }), {
    notice: { state: "alone", given: false }, connect: { state: "none" }, judge: { state: "none", revised: false }, express: { state: "none", review: "pending" } });
  // 선생님이 짚어 준 문단은 혼자 찾은 것으로 세지 않는다
  assert.deepEqual(moveRecord({ submissions: [{ id: "a", support: "independent", evidenceGiven: true, evidenceMatch: null }] })!.notice, { state: "helped", given: true });
  // 처음에는 못 찾고 고쳐 내며 찾았으면 '도움 받아'
  const retried = moveRecord({ submissions: [{ id: "a", support: "independent", evidenceMatch: false }, { id: "b", support: "guided", evidenceMatch: true }] })!;
  assert.equal(retried.notice.state, "helped");
  assert.equal(moveRecord({ submissions: [{ id: "a", support: "independent", evidenceMatch: false }] })!.notice.state, "none");
  // 관계 연결: 한 줄이나 연결 표시가 있는가만 본다. 빈 줄과 다른 표시는 세지 않는다
  assert.equal(moveRecord({ submissions: [{ ...alone, why: { p1: "  " }, annotations: [{ kind: "evidence" }] }] })!.connect.state, "none");
  assert.equal(moveRecord({ submissions: [{ ...alone, why: { p1: "까닭" } }] })!.connect.state, "alone");
  assert.equal(moveRecord({ submissions: [{ ...alone, support: "guided", annotations: [{ kind: "link" }] }] })!.connect.state, "helped");
  // 조건 확인: 두 물음에 모두 답해야 한다. '아직' 뒤에 고쳐 내면 '고쳐 씀'이 남는다
  assert.equal(moveRecord({ submissions: [alone], selfChecks: { a: { covers: "yes" } } })!.judge.state, "none");
  assert.deepEqual(moveRecord({ submissions: [alone], selfChecks: { a: { covers: "notyet", faithful: "yes" } } })!.judge, { state: "alone", revised: false });
  assert.deepEqual(moveRecord({ submissions: [alone, { id: "b", support: "guided", evidenceMatch: true }], selfChecks: { a: { covers: "notyet", faithful: "yes" } } })!.judge, { state: "alone", revised: true });
  // 자기 설명: 교사 검토만 본다. 4기준은 꼴이 맞을 때만 싣는다
  assert.deepEqual(moveRecord({ submissions: [alone], review: { outcome: "success", rubric: [2, 1, 2, 1] } })!.express, { state: "alone", review: "confirmed", rubric: [2, 1, 2, 1] });
  assert.deepEqual(moveRecord({ submissions: [alone], review: { outcome: "needs_support", rubric: [3, 0, 0, 0] } })!.express, { state: "none", review: "again" });
  assert.deepEqual(moveRecord({ submissions: [{ ...alone, support: "guided" }], review: { outcome: "success" } })!.express, { state: "helped", review: "confirmed" });
});

test("네 칸은 질문 수를 세고, 학부모에게는 도움 없이·도움 받아 한 수만 간다", () => {
  const records = [
    moveRecord({ submissions: [{ id: "a", support: "independent", evidenceMatch: true, why: { p: "까닭" } }], selfChecks: { a: { covers: "yes", faithful: "yes" } }, review: { outcome: "success" } }),
    moveRecord({ submissions: [{ id: "a", support: "guided", evidenceGiven: true, evidenceMatch: null }], review: { outcome: "needs_support" } }),
    moveRecord({ submissions: [{ id: "a", support: "independent", evidenceMatch: false }, { id: "b", support: "guided", evidenceMatch: false }], selfChecks: { a: { covers: "notyet", faithful: "notyet" } } }),
    null,
  ];
  const summary = moveSummary(records);
  assert.deepEqual(summary.map(c => c.move), moveOrder);
  assert.deepEqual(cell(summary, "notice"), { move: "notice", alone: 1, helped: 1, none: 1, total: 3 });
  assert.deepEqual(cell(summary, "connect"), { move: "connect", alone: 1, helped: 0, none: 2, total: 3 });
  assert.deepEqual(cell(summary, "judge"), { move: "judge", alone: 2, helped: 0, none: 1, total: 3, revised: 1 });
  assert.deepEqual(cell(summary, "express"), { move: "express", alone: 1, helped: 0, none: 2, total: 3, pending: 1, again: 1 });
  assert.deepEqual(moveSummaryForParent(summary)[3], { move: "express", alone: 1, helped: 0 });
  // 숫자 사전에 새로 넣은 둘: 점수가 아니고, 학부모에게 보이지 않는다
  assert.deepEqual(processCounts({ runs: [{ modelLog: { reviews: 2 } }, {}, null, { modelLog: { reviews: 1 } }], records }), { modelReview: 3, revisedAfterSelfCheck: 1 });
  for (const key of ["modelReview", "revisedAfterSelfCheck"]) {
    const entry = metricDictionary.find(m => m.key === key)!;
    assert.ok(entry.formula.includes("점수에 넣지 않음") && entry.parent === null && entry.teacher === "full", key);
  }
  // 시범 참여 기록
  const model = thinkingModel(lesson.model), asked = model.steps.filter(s => s.predict).length;
  assert.ok(asked > 0);
  assert.deepEqual(modelParticipation({ phase: "model" }, model, 5), { seen: false, predicted: 0, predictTotal: asked, echoed: false, reviews: 0 });
  const guessAt = model.steps.findIndex(s => s.predict);
  assert.deepEqual(modelParticipation({ phase: "questions", modelLog: { predict: { [guessAt]: 0 }, echo: { quote: "말", because: "까닭" }, reviews: 2 } }, model, 5),
    { seen: true, predicted: 1, predictTotal: asked, echoed: true, reviews: 2 });
  assert.equal(modelParticipation({ phase: "questions" }, model, 1).echoed, null, "따라 하기가 없는 학년");
  // 검토 결과를 부르는 말은 한 벌이다
  assert.deepEqual([reviewLabel({ outcome: "success" }), reviewLabel({ outcome: "needs_support" }), reviewLabel(null), reviewLabel(undefined)],
    [reviewOutcomeLabels.success, reviewOutcomeLabels.needs_support, reviewPendingLabel, reviewPendingLabel]);
  assert.deepEqual([reviewOutcomeLabels.success, reviewOutcomeLabels.needs_support], ["확인함", "한 번 더"]);
});

test("네 칸 화면: 교사는 아직·검토 상태까지, 학부모는 두 수만, 1·2학년은 쉬운 말로 본다", () => {
  const summary = moveSummary([
    moveRecord({ submissions: [{ id: "a", support: "independent", evidenceMatch: true }], review: { outcome: "needs_support" } }),
    moveRecord({ submissions: [{ id: "a", support: "independent", evidenceMatch: false }, { id: "b", support: "guided", evidenceMatch: true }], selfChecks: { a: { covers: "notyet", faithful: "yes" } } }),
  ]);
  const teacher = renderToStaticMarkup(<MoveCells summary={summary} audience="teacher" period="조회 기간에" />);
  for (const move of moveOrder) assert.ok(teacher.includes(`<b>${moveLabels[move]}</b>`), move);
  assert.ok(teacher.includes(`aria-label="${moveRecordName}"`) && teacher.includes("조회 기간에 질문의 수입니다"));
  assert.ok(teacher.includes(`${moveStateLabels.none} 2`) && teacher.includes("점검 뒤 고쳐 씀 1") && teacher.includes(`${reviewPendingLabel} 1 · ${reviewOutcomeLabels.needs_support} 1`));
  const parent = renderToStaticMarkup(<MoveCells summary={moveSummaryForParent(summary)} audience="parent" period="이번 주" />);
  assert.ok(parent.includes(moveStateLabels.alone) && parent.includes(moveStateLabels.helped) && parent.includes("아이가 걸음마다 해 본 것"));
  assert.ok(!parent.includes("rd-moves__more") && !parent.includes(reviewPendingLabel) && !parent.includes("고쳐 씀"));
  const young = renderToStaticMarkup(<MoveCells summary={summary} audience="student" grade={2} />);
  for (const move of moveOrder) assert.ok(young.includes(`<b>${moveLabelsYoung[move]}</b>`), move);
  // 아무 기록도 없으면 수 대신 안내가 나온다
  assert.ok(renderToStaticMarkup(<MoveCells summary={moveSummary([])} audience="student" empty="아직 기록이 없어요." />).includes("아직 기록이 없어요."));
  // 질문 하나의 한 줄: 교사에게만 4기준 점수가 걸음 옆에 붙는다
  const record = moveRecord({ submissions: [{ id: "a", support: "guided", evidenceGiven: true, evidenceMatch: null }], review: { outcome: "success", rubric: [2, 1, 0, 2] } })!;
  const line = renderToStaticMarkup(<MoveLine record={record} teacher />);
  assert.ok(line.includes("선생님이 짚어 준 문단에서 · 2점") && line.includes(`${reviewOutcomeLabels.success} · 2점`) && line.includes(`${moveStateLabels.none} · 1점`));
  assert.ok(!renderToStaticMarkup(<MoveLine record={record} />).includes("점<"));
  assert.equal(renderToStaticMarkup(<MoveLine record={null} />), "");
});

test("이 기기의 기록: 학생 돌아보기·교사 검토·학부모 화면이 같은 기록에서 같은 수를 읽는다", () => {
  const run = lessonRun(), [q1, , q3] = at3.questions;
  const sessions = { [slot]: { "progressive-v1": run } };
  const records = collectThinkingRecords(sessions);
  assert.equal(records.length, 2);
  const all = thinkingMoveSummary(records);
  assert.deepEqual([cell(all, "notice").alone, cell(all, "notice").helped, cell(all, "connect").alone, cell(all, "judge").alone, cell(all, "express").pending], [1, 1, 1, 1, 2]);
  assert.deepEqual(thinkingMoves(records.find(r => r.q.id === q1.id)!)!.notice, { state: "helped", given: true });
  // 날수로 거르기: 오래된 기록은 '이번 주'에 들지 않고, 보관한 연습도 세지 않는다
  assert.equal(cell(thinkingMoveSummary(records, 7, Date.parse(at) + 86400000), "notice").alone, 1);
  assert.equal(cell(thinkingMoveSummary(records, 7, Date.parse(at) + 30 * 86400000), "notice").total, 0);
  const archived = collectThinkingRecords({ [slot]: { "progressive-v1": { ...createProgressiveRun(), archives: [{ responses: run.responses, annotations: [] }] } } });
  assert.equal(archived.length, 2);
  assert.equal(cell(thinkingMoveSummary(archived), "notice").total, 0);

  // 학생: 수업 끝 화면
  const done = renderToStaticMarkup(<ProgressiveLessonView sourceLesson={lesson} level={level} run={{ ...run, phase: "complete" }} setRun={() => {}} fit="fill" />);
  assert.ok(done.includes(`>${moveRecordName}</h`) && done.includes("이 수업에서 걸음마다 해 본") && done.includes("rd-moveline") && done.includes("선생님이 짚어 준 문단에서"));
  assert.ok(done.includes(`도움 0단계 · ${reviewPendingLabel}`) && !done.includes("교사 확인"));

  withSessions(sessions, () => {
    // 학생: 기록 화면의 질문의 다섯 계단 옆
    const mine = renderToStaticMarkup(<StudentRecord grade={5} />);
    assert.ok(mine.includes(moveRecordName) && mine.includes("지금까지 걸음마다 해 본"));
    // 교사: 검토 화면. 4기준은 선택이고, 판단의 말은 한 벌이다
    const teacher = renderToStaticMarkup(<ThinkingPortfolio audience="teacher" />);
    assert.ok(teacher.includes(moveRecordName) && teacher.includes("rd-moveline") && teacher.includes("설명 4기준으로 매기기(선택)"));
    assert.ok(teacher.includes(text(`${reviewOutcomeLabels.success} · 이번 설명과 근거가 이어짐`)) && teacher.includes(text(`${reviewOutcomeLabels.needs_support} · 다음 지도가 필요함`)));
    assert.ok(!teacher.includes("이번 수행에서 확인함") && !teacher.includes("다음 지도 있음"));
    // 학부모: 같은 기록, 두 수만
    const parent = renderToStaticMarkup(<ThinkingPortfolio audience="parent" />);
    assert.ok(parent.includes(moveRecordName) && !parent.includes("rd-moves__more") && !parent.includes("rd-moveline"));
  });
  // 교사가 4기준을 매겨 남긴 검토는 기록과 함께 읽힌다
  const reviewed: ProgressiveRun = { ...run, responses: { ...run.responses, [q3.id]: { ...run.responses[q3.id],
    submissions: run.responses[q3.id].submissions.map(s => ({ ...s, review: { outcome: "success" as const, note: "근거와 설명이 이어졌어요.", at, rubric: [2, 2, 1, 2] } })) } } };
  const after = collectThinkingRecords({ [slot]: { "progressive-v1": reviewed } });
  assert.deepEqual(thinkingMoves(after.find(r => r.q.id === q3.id)!)!.express, { state: "alone", review: "confirmed", rubric: [2, 2, 1, 2] });
  withSessions({ [slot]: { "progressive-v1": reviewed } }, () => {
    const teacher = renderToStaticMarkup(<ThinkingPortfolio audience="teacher" />);
    assert.ok(teacher.includes(`>${reviewOutcomeLabels.success}</span>`) || teacher.includes(`>${reviewOutcomeLabels.success}<`));
  });
});

test("학부모 체험 화면의 네 칸은 늘 '아직'이 아니라 이 기기의 이번 주 기록을 읽는다", () => {
  const recent = structuredClone(lessonRun());
  for (const r of Object.values(recent.responses)) for (const s of r.submissions) s.at = new Date().toISOString();
  const blank = withSessions({}, () => renderToStaticMarkup(<ParentDemoDashboard view="talk" practice={<p>연습</p>} />));
  assert.ok(blank.includes("이번 주에 이 기기에서 글을 읽고 쓴 기록이 아직 없어요") && blank.includes(moveLabels.notice));
  const filled = withSessions({ [slot]: { "progressive-v1": recent } }, () => renderToStaticMarkup(<ParentDemoDashboard view="talk" practice={<p>연습</p>} />));
  assert.ok(filled.includes("이번 주에 걸음마다 해 본") && filled.includes(`<span class="num">1</span>${moveStateLabels.alone}`) && !filled.includes("rd-moves__more"));
});

test("서버의 수업 기록 화면: 교사·학생·학부모가 같은 제출에서 네 칸을 읽고, 4기준은 선택이다", () => {
  const run = lessonRun(), [q1, , q3] = at3.questions;
  const rows = at3.questions.map(q => ({ questionId: q.id, prompt: q.prompt, skill: q.skill, submissions: run.responses[q.id]?.submissions || [], selfChecks: run.responses[q.id]?.selfChecks || {},
    review: q.id === q3.id ? { outcome: "success", note: "근거와 설명이 이어졌어요.", rubric: [2, 2, 1, 2] } : q.id === q1.id ? { outcome: "needs_support", note: "한 번 더 볼까요?" } : null }));
  const detail = { id: "run", status: "reviewed", studentName: "가온", revision: 3, note: "종합 의견", writing: "내 말로 쓴 글", writingHistory: [], reviews: Object.fromEntries(rows.filter(r => r.review).map(r => [r.questionId, r.review])),
    assignment: { title: "읽기 수업", level }, lesson, run: { ...run, modelLog: { reviews: 2 } }, report: { rows, submitted: 2, total: rows.length, reviewed: 2 } };
  const show = (role: string) => renderToStaticMarkup(<LearningReport detail={detail} user={{ role, name: "보는 사람" }} />);
  const teacher = show("teacher");
  assert.ok(teacher.includes(moveRecordName) && teacher.includes("이 수업에서 걸음마다 해 본") && teacher.includes("rd-moveline"));
  assert.ok(teacher.includes("시범 다시 봄 2번") && teacher.includes("스스로 점검 뒤 고쳐 씀 0개") && teacher.includes("이 수들은 점수에 넣지 않습니다"));
  assert.ok(teacher.includes("설명 4기준으로 매기기(선택) · 7점") && teacher.includes(`${reviewOutcomeLabels.success} · 2점`));
  assert.ok(teacher.includes(text(`${reviewOutcomeLabels.success} · 적절한 설명과 근거`)) && !teacher.includes("피드백 있음"));
  const student = show("student");
  assert.ok(student.includes(moveRecordName) && student.includes("rd-moveline") && student.includes("스스로 점검") && !student.includes("설명 4기준") && !student.includes("2점"));
  // 학부모: 네 칸의 두 수만. 질문마다의 한 줄과 스스로 점검의 답은 보이지 않는다
  const parent = show("parent");
  assert.ok(parent.includes(moveRecordName) && !parent.includes("rd-moveline") && !parent.includes("rd-moves__more") && !parent.includes("시범 다시 봄") && !parent.includes("설명 4기준"));
  assert.ok(parent.includes(`>${reviewOutcomeLabels.needs_support}<`) && parent.includes(`>${reviewPendingLabel}<`));
});

test("학부모·학생 리포트에 네 칸이 같은 이름으로 놓인다", () => {
  const moves = moveSummary([moveRecord({ submissions: [{ id: "a", support: "independent", evidenceMatch: true }], review: { outcome: "success" } })]);
  const kid = (extra: object) => ({ studentId: "a", name: "가온", grade: 3, band: "middle", readCount: 1, evidenceFound: 1, teacherExplanation: ratio(1, 1), start: null, position: null,
    skills: [], independent: ratio(0, 0), checks: [], changed: null, exams: { series: [], latest: null }, next: null, ...extra });
  const parent = renderToStaticMarkup(<FamilyReports family={[kid({ moves: moveSummaryForParent(moves) })]} role="parent" />);
  assert.ok(parent.includes(moveRecordName) && parent.includes("이번 기간에 걸음마다 해 본") && !parent.includes("rd-moves__more") && parent.includes("새 글에서 혼자 해낸 확인과는 따로 봐요"));
  const student = renderToStaticMarkup(<FamilyReports family={[kid({ moves })]} role="student" />);
  assert.ok(student.includes(moveRecordName) && student.includes(`${moveStateLabels.none} 1`));
  // 옛 서버 응답(네 칸 없음)도 그대로 그린다
  assert.ok(!renderToStaticMarkup(<FamilyReports family={[kid({})]} role="parent" />).includes(moveRecordName));
});
