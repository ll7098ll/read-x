import { useMemo } from "react";
import { corpusLessons, revisedLessonForSlot } from "../data/corpusReading";
import { JOURNEY_GOAL, JOURNEY_SLOT } from "../data/learningJourney";
import { findLesson } from "../data/lessonCatalog";
import { progressiveLessonAtLevel, progressivePassage, type ProgressiveLesson } from "../data/progressiveReading";
import { thinkingLadder, type ReadingLevel } from "../data/readingPolicy";
import { thinkingLessonName } from "../../shared/thinking-process.mjs";
import type { ProgressiveRun } from "../services/progressiveReading";
import { useCoursewareStore } from "../store/useCoursewareStore";
import { useLearningJourney } from "../store/useLearningJourney";
import { methodLessons } from "../data/methodLessons";
import { methodDrafts } from "../services/methodLesson";
import { useReadingWorkspace } from "../store/useReadingWorkspace";
import { coverFor, type ObjectKey, type Subject } from "../ui/art";

/** 새 화면은 기존 수업 자료와 기존 저장 칸을 그대로 쓴다. 채점과 저장 규칙은 여기서 바꾸지 않는다. */
export const LEVEL: ReadingLevel = "standard";
export const RUN_KEY = "progressive-v1";
export const slotOf = (lessonId: string) => `${lessonId}-${LEVEL}`;
export const lessonById = (id: string) => corpusLessons.find(l => l.id === id);
export const lessonHref = (id: string) => `#/student/read/${encodeURIComponent(id)}`;
export const passageOf = (lesson: ProgressiveLesson) => progressivePassage(lesson, LEVEL);
export const questionsOf = (lesson: ProgressiveLesson) => progressiveLessonAtLevel(lesson, LEVEL).questions;

export type LessonState = "new" | "doing" | "done";
export type LessonCard = {
  id: string; lesson: ProgressiveLesson; title: string; subjectName: string; topic: string;
  subject: Subject; object: ObjectKey; paragraphs: number; questions: number;
  state: LessonState; stage: 0 | 1 | 2 | 3; href: string; run?: ProgressiveRun;
};

type Sessions = Record<string, Record<string, unknown>>;
const runOf = (sessions: Sessions, lessonId: string) => sessions[slotOf(lessonId)]?.[RUN_KEY] as ProgressiveRun | undefined;

/** 어디까지 읽었는지. 0 시범 보기, 1 같이 해보기, 2 스스로, 3 끝냄. */
export function progressOf(run?: ProgressiveRun): { state: LessonState; stage: 0 | 1 | 2 | 3 } {
  if (!run) return { state: "new", stage: 0 };
  if (run.phase === "complete") return { state: "done", stage: 3 };
  const untouched = run.phase === "model" && run.modelStep === 0 && !Object.keys(run.responses).length;
  if (untouched) return run.archives.length ? { state: "done", stage: 3 } : { state: "new", stage: 0 };
  return { state: "doing", stage: run.phase === "model" ? 0 : run.index < 2 ? 1 : 2 };
}

function toCard(lesson: ProgressiveLesson, sessions: Sessions): LessonCard {
  // 교과 표기와 개념은 " · "(띄어 쓴 가운뎃점)로 나뉜다. 표기 안의 '자연·계절'처럼 붙여 쓴 점은 나누지 않는다.
  const [head, ...rest] = lesson.concept.split(" · ");
  const run = runOf(sessions, lesson.id);
  return {
    id: lesson.id, lesson, title: lesson.title,
    subjectName: head.replace(/\(.*?\)/g, "").replace(/^초\d\s*/, "").trim(),
    topic: rest.join(" · ").trim(),
    ...coverFor(`${lesson.concept} ${lesson.title}`, lesson.title),
    paragraphs: passageOf(lesson).paragraphs.length,
    questions: questionsOf(lesson).length,
    ...progressOf(run), href: lessonHref(lesson.id), run,
  };
}

export function useGradeLessons(grade: number) {
  const sessions = useReadingWorkspace(s => s.sessions);
  return useMemo(() => corpusLessons.filter(l => l.grade === grade).map(l => toCard(l, sessions)), [grade, sessions]);
}

export type CollectedWord = { word: string; meaning: string; lessonId: string; from: string; sentence?: string };
export type SkillTally = { skill: string; answered: number; evidenceFound: number };

/** 낱말이 글에서 처음 나오는 문장. */
function sentenceWith(lesson: ProgressiveLesson, word: string) {
  for (const p of passageOf(lesson).paragraphs)
    for (const sentence of p.sentences[0].text.split(/(?<=[.?!])\s+/)) if (sentence.includes(word)) return sentence;
  return undefined;
}

/** 이 기기에 남은 실제 읽기 기록에서 센 값. 예시 자료가 아니다. */
export function useMyRecord() {
  const sessions = useReadingWorkspace(s => s.sessions);
  return useMemo(() => {
    let finished = 0, evidence = 0, written = 0, revised = 0;
    const words: CollectedWord[] = [];
    const lessons: { card: LessonCard; lastAt: string }[] = [];
    const skills: SkillTally[] = thinkingLadder.map(skill => ({ skill, answered: 0, evidenceFound: 0 }));
    for (const lesson of corpusLessons) {
      const run = runOf(sessions, lesson.id);
      const { state } = progressOf(run);
      if (state === "new" || !run) continue;
      if (state === "done") finished += 1;
      let lastAt = "";
      for (const [i, set] of [run.responses, ...run.archives.map(a => a.responses)].entries())
        for (const [qid, r] of Object.entries(set)) {
          const latest = r.submissions.slice(-1)[0];
          if (!latest) continue;
          const question = questionsOf(lesson).find(q => q.id === qid);
          // 고른 문단 가운데 질문에 실제로 필요한 문단만 센다. 전부 고른다고 숫자가 늘지 않는다.
          evidence += latest.evidence.filter(e => question?.evidence.includes(e)).length;
          revised += r.submissions.length - 1;
          if (latest.at > lastAt) lastAt = latest.at;
          if (i > 0) continue; // 아래 값은 지금 기록만 센다
          written += 1;
          const tally = skills.find(s => s.skill === question?.skill);
          if (tally) { tally.answered += 1; if (latest.evidenceMatch) tally.evidenceFound += 1; }
        }
      lessons.push({ card: toCard(lesson, sessions), lastAt });
      for (const v of lesson.vocabulary) if (!words.some(w => w.word === v.word))
        words.push({ ...v, lessonId: lesson.id, from: lesson.title, sentence: sentenceWith(lesson, v.word) });
    }
    lessons.sort((a, b) => b.lastAt.localeCompare(a.lastAt));
    return { finished, evidence, written, revised, words, lessons, skills };
  }, [sessions]);
}

/* ══ 수업 번호로 여는 수업: 교과 개념 수업, 기초 연습, 보충 연습 ══
   옛 배움터가 쓰던 저장 칸(과제, 마지막으로 연 수업, 써 둔 글)을 그대로 읽는다. */
const isCommonSlot = (id: string) => id.includes("-COM-");
/** 수업 제목. 다듬은 글이 있으면 그 제목을, 이 기기에서 고친 수업이면 원래 제목을 쓴다. */
export function slotTitle(id: string, fallback: string, custom: Record<string, unknown> = useCoursewareStore.getState().customSlotsById) {
  return custom[id] ? fallback : revisedLessonForSlot(id)?.title || lessonById(id)?.title || fallback;
}
/** 수업을 연다. 수업 화면이 저장소의 수업 번호를 읽으므로 저장소 함수로 옮겨 간다. 없는 수업이면 false. */
export function openSlot(id: string, type = "reading") {
  const lesson = findLesson(id);
  // 옛 수업 번호가 없는 새 읽기 글을 과제로 받은 경우에는 그 글의 읽기 수업을 연다.
  if (!lesson && lessonById(id)) { window.location.hash = lessonHref(id); return true; }
  if (!lesson) return false;
  useCoursewareStore.getState().selectGradeAndSlot(lesson.grade_num, id, isCommonSlot(id) ? "common" : type === "clinic" ? "clinic" : "studio");
  return true;
}

export type AssignedTask = { id: string; slotId: string; type: string; title: string; kind: string; grade: number; opened: boolean; from: string };
/** 선생님이 내 준 수업(아직 안 끝낸 것)과 마지막으로 하던 수업. */
export function useAssignedWork() {
  const assignments = useCoursewareStore(s => s.assignments);
  const custom = useCoursewareStore(s => s.customSlotsById);
  const sessions = useReadingWorkspace(s => s.sessions);
  const lastSlotId = useReadingWorkspace(s => s.lastSlotId);
  return useMemo(() => {
    const tasks: AssignedTask[] = assignments.filter(a => a.status === "pending").map(a => ({
      id: a.id, slotId: a.slotId, type: a.type,
      title: a.type === "clinic" ? a.title : slotTitle(a.slotId, a.title, custom),
      kind: isCommonSlot(a.slotId) ? "기초 연습" : a.type === "clinic" ? "보충 연습" : "교과 읽기",
      grade: findLesson(a.slotId)?.grade_num || lessonById(a.slotId)?.grade || 0, opened: !!sessions[a.slotId], from: a.assignedBy,
    }));
    const last = lastSlotId && sessions[lastSlotId] ? findLesson(lastSlotId) : null;
    const resume = last && "real_csat_test" in last
      ? { slotId: lastSlotId!, title: slotTitle(lastSlotId!, last.real_csat_test.passage_title, custom), grade: last.grade_num }
      : undefined;
    return { tasks, resume };
  }, [assignments, custom, sessions, lastSlotId]);
}

export type MyDraft = { key: string; title: string; text: string; slotId?: string };
/** 수업의 '내 말로 쓰기'에서 써 둔 글. 선생님에게 낸 답과는 따로 이 기기에 남아 있다. */
export function useMyDrafts() {
  const responseDrafts = useCoursewareStore(s => s.responseDrafts);
  const attempts = useLearningJourney(s => s.attempts);
  const sessions = useReadingWorkspace(s => s.sessions);
  // 생각 과정 수업의 돌아보기에 쓴 '내 말로 정리'는 방법 수업의 저장 칸에 있다.
  const fromMethod = useMemo(() => methodDrafts(sessions, methodLessons).map((d): MyDraft => ({ key: d.key, title: `${thinkingLessonName} · ${d.title}`, text: d.text })), [sessions]);
  const fromSlots = useMemo(() => [
    ...Object.entries(responseDrafts),
    ...attempts.filter(a => a.writing.trim()).map(a => [`${JOURNEY_SLOT}:journey-${a.id}`, a.writing] as [string, string]),
  ].filter(([, text]) => text.trim()).map(([key, text]): MyDraft => {
    const slotId = key.split(":")[0];
    const lesson = findLesson(slotId);
    return {
      key, text, slotId: lesson ? slotId : undefined,
      title: key.includes(":journey-") ? JOURNEY_GOAL : lesson && "real_csat_test" in lesson ? lesson.real_csat_test.passage_title : "나의 생각 연습",
    };
  }), [responseDrafts, attempts]);
  return useMemo(() => [...fromSlots, ...fromMethod], [fromSlots, fromMethod]);
}
