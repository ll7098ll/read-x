import { corpusLessons } from "./corpusReading";
import { progressiveLessonAtLevel, progressivePassage, type LessonPart, type ProgressiveLesson } from "./progressiveReading";
import { readingLevels, type ReadingLevel } from "./readingPolicy";
import { thinkingModel } from "../../shared/thinking-model.mjs";

/**
 * 방법 수업('생각 과정 수업'): 읽는 방법 하나를 글을 바꿔 가며 익힌다.
 * 글은 새로 쓰지 않는다. 같은 학년에서 같은 읽는 방법으로 시범을 쓴 정규 수업 글 2~3편을 잇고,
 * 글마다 그 방법을 쓰는 질문(시범 질문과 같은 계단의 질문) 하나만 연다.
 *   첫 글: 시범 보기 + 같이 해보기(반쯤 푼 문제) → 가운데 글(3편일 때): 스스로 → 마지막 글: 새 글에서 → 돌아보기
 * 계획 문서: docs/THINKING_PROCESS_REDESIGN_PLAN_2026-12-18.md 4.6절.
 */
export type MethodPart = { kind: LessonPart["kind"]; sourceId: string; lesson: ProgressiveLesson };
export type MethodLesson = { id: string; grade: number; strategy: { name: string; when: string }; skill: string; parts: MethodPart[] };

export const methodPartLimit = 3;
/** 방법 수업 안의 글은 정규 수업과 다른 저장 칸을 쓰도록 수업 번호에 꼬리를 붙인다. */
export const methodPartId = (lessonId: string) => `${lessonId}@method`;
const partKinds = (count: number): LessonPart["kind"][] => count >= 3 ? ["model", "independent", "transfer"] : ["model", "transfer"];
/** 목표의 기준글(passage:…)을 첫 글로 삼는다. 시범은 첫 글의 것만 쓴다. */
const isBaseText = (lesson: ProgressiveLesson) => /:passage:/.test(lesson.id);

/** 한 글에서 그 계단의 질문만 남긴다(목표 행동 문항 우선). 어느 수준에서든 그 질문의 근거 문단이 글에 있어야 쓴다. */
function partLesson(lesson: ProgressiveLesson, skill: string, part: LessonPart): ProgressiveLesson | null {
  const keep = <Q extends { skill: string; goalAction?: boolean }>(questions: Q[]) => {
    const matched = questions.filter(q => q.skill === skill);
    const goal = matched.find(q => q.goalAction);
    return goal ? [goal] : matched.slice(0, 1);
  };
  const cut: ProgressiveLesson = {
    ...lesson, id: methodPartId(lesson.id), part, questions: keep(lesson.questions),
    ...(lesson.levelQuestions ? { levelQuestions: Object.fromEntries(Object.entries(lesson.levelQuestions).map(([level, questions]) => [level, keep(questions || [])])) } : {}),
  };
  const usable = readingLevels.every((level: ReadingLevel) => {
    const [question] = progressiveLessonAtLevel(cut, level).questions;
    const paragraphs = progressivePassage(cut, level).paragraphs.map(p => p.id);
    return !!question && question.evidence.length > 0 && question.evidence.every(id => paragraphs.includes(id));
  });
  return usable ? cut : null;
}

/** 4편 이상 묶인 전략은 2~3편씩(예: 4→2+2, 5→3+2, 6→3+3) 나누어 버려지는 글이 없도록 한다. */
function chunkSources(items: ProgressiveLesson[]): ProgressiveLesson[][] {
  if (items.length < 2) return [];
  if (items.length <= methodPartLimit) return [items];
  const chunks: ProgressiveLesson[][] = [];
  let i = 0;
  while (i < items.length) {
    const remain = items.length - i;
    const take = remain === 4 ? 2 : Math.min(methodPartLimit, remain);
    if (take < 2) break;
    chunks.push(items.slice(i, i + take));
    i += take;
  }
  return chunks;
}

export function buildMethodLessons(lessons: ProgressiveLesson[]): MethodLesson[] {
  const groups = new Map<string, ProgressiveLesson[]>();
  for (const lesson of lessons) {
    const model = thinkingModel(lesson.model);
    // 새 틀로 쓴 시범에만 읽는 방법의 이름이 있다.
    if (model.frame !== "steps" || !model.strategy) continue;
    const key = [lesson.grade, model.strategy.name, model.skill].join("|");
    groups.set(key, [...(groups.get(key) || []), lesson]);
  }
  return [...groups.values()].flatMap(group => {
    const ordered = [...group.filter(isBaseText), ...group.filter(l => !isBaseText(l))];
    const head = thinkingModel(ordered[0].model);
    const strategy = head.strategy!;
    const usable = ordered.filter(lesson => partLesson(lesson, head.skill, { kind: "model", strategy }));
    return chunkSources(usable).map(sources => {
      const kinds = partKinds(sources.length);
      return {
        id: `method:${sources[0].id}`, grade: sources[0].grade, strategy, skill: head.skill,
        parts: sources.map((lesson, i) => ({ kind: kinds[i], sourceId: lesson.id, lesson: partLesson(lesson, head.skill, { kind: kinds[i], strategy })! })),
      };
    });
  });
}

export const methodLessons = buildMethodLessons(corpusLessons);
/** 방법 수업 안의 글들. 기록 화면이 저장 칸에서 수업을 찾을 때 쓴다. */
export const methodPartLessons = methodLessons.flatMap(m => m.parts.map(p => p.lesson));
export const methodLessonById = (id: string) => methodLessons.find(m => m.id === id);
/**
 * 먼저 보여 주는 수업: 글 3편이 서로 다른 소재(퇴적암 · 우리 땅의 지형 · 사람들이 모여 사는 곳)를 다루어
 * 시범 → 스스로 → 새 글에서가 모두 드러나는 '단서가 되는 말로 설명 방법 찾기'. 2026-12-18에 정했다.
 * (옛 대표 수업의 목표를 잇는 '뜻을 정해 주는 문장 찾기'는 두 글이 같은 내용을 다루어 고르기 화면에만 둔다.)
 */
export const FEATURED_METHOD_SOURCE = "corpus-v2:passage:G5-EXP-V1-3:001";
/**
 * 한 학년의 방법 수업. 2026-12-19부터 여섯 학년 모두 제 학년의 수업이 있다(없는 학년은 5학년 수업을 연다).
 * 차례: 5학년의 먼저 보여 주는 수업 → 글 3편짜리(시범 → 스스로 → 새 글에서가 다 드러난다) → 2편짜리.
 */
export const methodLessonsForGrade = (grade: number) => {
  const mine = methodLessons.filter(m => m.grade === grade);
  const list = mine.length ? mine : methodLessons.filter(m => m.grade === 5);
  const rank = (m: MethodLesson) => m.parts[0].sourceId === FEATURED_METHOD_SOURCE ? 0 : m.parts.length >= methodPartLimit ? 1 : 2;
  return [...list].sort((a, b) => rank(a) - rank(b));
};
