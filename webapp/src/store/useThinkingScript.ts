import { useMemo } from "react";
import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import type { MethodLesson } from "../data/methodLessons";
import { thinkingModel, type LessonModelSource, type ThinkingModel } from "../../shared/thinking-model.mjs";
import { practiceStorage } from "./useReadingWorkspace";

/**
 * 관리자 '생각 시범' 편집실이 이 기기에 남기는 시범 대본. 방법 수업(생각 과정 수업)의 첫 글 시범에만 덧입힌다.
 * 고칠 수 있는 것은 장마다의 생각 문장과 '이렇게 읽기 쉬워요'의 두 문장이다. 질문·읽는 방법·본문 표시·예상하기는
 * 원고 검사(scripts/check_reading_lessons.py)에 걸려 있어 여기서 바꾸지 않는다. 정식 게시가 아니다.
 * 옛 대표 수업의 대본(readx_thinking_script_v1)은 꼴이 달라 읽지 않고, 지우지도 않는다.
 */
export type ScriptEdit = { steps: string[]; slip?: { thought: string; fix: string } };
type Applied = ScriptEdit & { at: string };
type ScriptState = {
  drafts: Record<string, ScriptEdit>; applied: Record<string, Applied>;
  edit: (lessonId: string, draft: ScriptEdit) => void;
  apply: (lessonId: string, model: ThinkingModel, at: string) => void;
  reset: (lessonId: string) => void;
};

export const scriptOf = (model: ThinkingModel): ScriptEdit => ({ steps: model.steps.map(s => s.thought), ...(model.slip ? { slip: { ...model.slip } } : {}) });
/** 대본이 그 시범에 그대로 들어갈 수 있는지: 장 수가 같고 빈 문장이 없어야 한다. */
export const scriptFits = (model: ThinkingModel, edit?: ScriptEdit): edit is ScriptEdit =>
  !!edit && Array.isArray(edit.steps) && edit.steps.length === model.steps.length && edit.steps.every(t => typeof t === "string" && !!t.trim())
  && (!model.slip || (!!edit.slip && !!edit.slip.thought?.trim() && !!edit.slip.fix?.trim()));
/** 새 틀의 시범에 대본을 덧입힌다. 맞지 않는 대본이나 옛 틀의 시범은 원고 그대로 둔다. */
export function applyScript(source: LessonModelSource, edit?: ScriptEdit): LessonModelSource {
  const model = thinkingModel(source);
  if (Array.isArray(source) || model.frame !== "steps" || !scriptFits(model, edit)) return source;
  return {
    ...source, steps: source.steps.map((step, i) => ({ ...step, thought: edit.steps[i].trim() })),
    ...(source.slip && edit.slip ? { slip: { thought: edit.slip.thought.trim(), fix: edit.slip.fix.trim() } } : {}),
  };
}

export const useThinkingScript = create<ScriptState>()(persist(set => ({
  drafts: {}, applied: {},
  edit: (lessonId, draft) => set(s => ({ drafts: { ...s.drafts, [lessonId]: draft } })),
  apply: (lessonId, model, at) => set(s => {
    const draft = s.drafts[lessonId] || scriptOf(model);
    return scriptFits(model, draft) ? { applied: { ...s.applied, [lessonId]: { ...draft, at } } } : s;
  }),
  reset: lessonId => set(s => {
    const drafts = { ...s.drafts }, applied = { ...s.applied };
    delete drafts[lessonId]; delete applied[lessonId];
    return { drafts, applied };
  }),
}), { name: "readx_thinking_script_v2", storage: createJSONStorage(() => practiceStorage) }));

/** 이 기기에 반영해 둔 대본이 있으면 방법 수업 첫 글의 시범에 덧입혀 돌려준다. */
export function useScriptedMethod(lesson: MethodLesson): MethodLesson {
  const applied = useThinkingScript(s => s.applied[lesson.id]);
  return useMemo(() => {
    if (!applied) return lesson;
    const [first, ...rest] = lesson.parts;
    return { ...lesson, parts: [{ ...first, lesson: { ...first.lesson, model: applyScript(first.lesson.model, applied) } }, ...rest] };
  }, [lesson, applied]);
}
