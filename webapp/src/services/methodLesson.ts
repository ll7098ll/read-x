import { methodLessonById, methodLessonsForGrade, type MethodLesson, type MethodPart } from "../data/methodLessons";
import type { ReadingLevel } from "../data/readingPolicy";
import { createPartRun, restartProgressive, type ProgressiveRun } from "./progressiveReading";
import { lessonCloseLabel, supportStageLabels } from "../../shared/thinking-process.mjs";

/**
 * 방법 수업의 진행 기록. 글마다의 답은 정규 수업과 같은 꼴(ProgressiveRun)로 그 글의 저장 칸에 남고,
 * 여기에는 어느 글까지 왔는지와 돌아보기에 쓴 두 줄만 둔다. 점수가 아니다.
 */
export type MethodState = {
  stage: "start" | "parts" | "reflect";
  part: number;
  reflection: { method: string; summary: string };
  /** 돌아보기를 마친 때. 없으면 아직 하는 중이다. */
  finishedAt?: string;
};
export const METHOD_KEY = "method-v1";
/** 글마다의 기록은 정규 수업과 같은 열쇠로, 그 글만의 저장 칸에 둔다(기록 화면이 같은 방법으로 읽는다). */
export const METHOD_LEVEL: ReadingLevel = "standard";
export const METHOD_RUN_KEY = "progressive-v1";
export const partSlot = (partLessonId: string) => `${partLessonId}-${METHOD_LEVEL}`;
export const METHOD_PREFS = "method-preferences";
export const methodHref = (id?: string) => `student/journey${id ? `/${encodeURIComponent(id)}` : ""}`;
/** 주소에 수업이 없으면 마지막으로 하던 수업을, 그것도 없으면 그 학년의 첫 수업을 연다. */
export function currentMethodLesson(grade: number, wanted?: string, last?: string): MethodLesson | undefined {
  const list = methodLessonsForGrade(grade);
  return (wanted ? methodLessonById(wanted) : undefined) || list.find(m => m.id === last) || list[0];
}
export const methodLineLimit = 200;
export const methodSummaryLimit = 400;
export const createMethodState = (): MethodState => ({ stage: "start", part: 0, reflection: { method: "", summary: "" } });

/** 저장된 값이 지금 수업의 꼴과 맞지 않으면 맞는 데까지만 읽는다(글 수가 바뀐 경우 등). */
export function readMethodState(saved: unknown, lesson: MethodLesson): MethodState {
  const s = saved as Partial<MethodState> | undefined;
  if (!s || typeof s !== "object" || !["start", "parts", "reflect"].includes(s.stage as string)) return createMethodState();
  const text = (value: unknown, limit: number) => (typeof value === "string" ? value.slice(0, limit) : "");
  return {
    stage: s.stage!, part: Number.isInteger(s.part) ? Math.max(0, Math.min(lesson.parts.length - 1, s.part!)) : 0,
    reflection: { method: text(s.reflection?.method, methodLineLimit), summary: text(s.reflection?.summary, methodSummaryLimit) },
    ...(typeof s.finishedAt === "string" ? { finishedAt: s.finishedAt } : {}),
  };
}

export type MethodStage = { id: "model" | "guided" | "independent" | "transfer" | "close"; label: string; part?: number };
/** 위쪽 진행 줄: 도움의 네 단계 이름을 그대로 쓰고, 끝에 돌아보기를 둔다. 글이 2편이면 '스스로'가 빠진다. */
export function methodStages(lesson: MethodLesson): MethodStage[] {
  return [
    { id: "model", label: supportStageLabels.model, part: 0 },
    { id: "guided", label: supportStageLabels.guided, part: 0 },
    ...lesson.parts.slice(1).map((p, i) => ({ id: p.kind as "independent" | "transfer", label: supportStageLabels[p.kind], part: i + 1 })),
    { id: "close", label: lessonCloseLabel },
  ];
}
/** 지금 서 있는 칸. 시작 화면에서는 -1. */
export function methodStageIndex(lesson: MethodLesson, state: MethodState, run?: Pick<ProgressiveRun, "phase">): number {
  if (state.stage === "start") return -1;
  if (state.stage === "reflect") return lesson.parts.length + 1;
  return state.part === 0 ? (run?.phase === "model" ? 0 : 1) : state.part + 1;
}

export const startMethod = (state: MethodState): MethodState => (state.stage === "start" ? { ...state, stage: "parts" } : state);
/** 글 하나를 마친 뒤: 다음 글로, 마지막 글이었으면 돌아보기로. 그 글의 기록이 끝나 있어야 넘어간다. */
export function nextMethodPart(state: MethodState, lesson: MethodLesson, run: Pick<ProgressiveRun, "phase">): MethodState {
  if (state.stage !== "parts" || run.phase !== "complete") return state;
  return state.part >= lesson.parts.length - 1 ? { ...state, stage: "reflect" } : { ...state, part: state.part + 1 };
}
export const writeMethodReflection = (state: MethodState, update: Partial<MethodState["reflection"]>): MethodState => ({
  ...state, reflection: {
    method: (update.method ?? state.reflection.method).slice(0, methodLineLimit),
    summary: (update.summary ?? state.reflection.summary).slice(0, methodSummaryLimit),
  },
});
export const finishMethod = (state: MethodState, at: string): MethodState => (state.stage === "reflect" ? { ...state, finishedAt: state.finishedAt || at } : state);
/** 다시 하기: 글마다의 기록은 지우지 않고 보관한 뒤 새로 연다. 적어 둔 방법 한 줄은 남겨 다음 시작 화면에 보여 준다. */
export const restartMethod = (state: MethodState): MethodState => ({ ...createMethodState(), reflection: { method: state.reflection.method, summary: "" } });
export const restartPartRun = (run: ProgressiveRun | undefined, lesson: MethodLesson["parts"][number]["lesson"]): ProgressiveRun =>
  (run ? restartProgressive(run, lesson) : createPartRun(lesson));

type Sessions = Record<string, Record<string, unknown>>;
export const lastMethodId = (sessions: Sessions) => sessions[METHOD_PREFS]?.last as string | undefined;
export const partRun = (sessions: Sessions, part: MethodPart) => sessions[partSlot(part.lesson.id)]?.[METHOD_RUN_KEY] as ProgressiveRun | undefined;
/** 연습 카드에 쓰는 진행 상태: 아직 / 하는 중(어느 칸) / 마침. */
export function methodProgress(lesson: MethodLesson, sessions: Sessions): { state: "new" | "doing" | "done"; stage?: string } {
  const saved = sessions[lesson.id]?.[METHOD_KEY];
  const state = saved ? readMethodState(saved, lesson) : createMethodState();
  if (state.stage === "start") return { state: "new" };
  if (state.finishedAt) return { state: "done" };
  const run = state.stage === "parts" ? partRun(sessions, lesson.parts[state.part]) : undefined;
  return { state: "doing", stage: methodStages(lesson)[methodStageIndex(lesson, state, run || { phase: state.part === 0 ? "model" : "questions" })]?.label };
}
/** 돌아보기의 '내 말로 정리' 한 칸에 써 둔 글. 기록 › 써 둔 글이 읽는다. */
export const methodDrafts = (sessions: Sessions, lessons: MethodLesson[]) =>
  methodReflections(sessions, lessons).filter(r => r.state.reflection.summary.trim()).map(r => ({ key: `${r.lesson.id}:summary`, title: r.lesson.strategy.name, text: r.state.reflection.summary }));
/** 이 기기에 남은 방법 수업의 돌아보기(최근에 마친 것부터). 시작 화면과 연습 카드가 적어 둔 방법을 다시 보여 줄 때 쓴다. */
export function methodReflections(sessions: Sessions, lessons: MethodLesson[]) {
  return lessons.flatMap(lesson => {
    const saved = sessions[lesson.id]?.[METHOD_KEY];
    if (!saved) return [];
    const state = readMethodState(saved, lesson);
    return state.reflection.method.trim() || state.reflection.summary.trim() ? [{ lesson, state }] : [];
  }).sort((a, b) => (b.state.finishedAt || "").localeCompare(a.state.finishedAt || ""));
}
