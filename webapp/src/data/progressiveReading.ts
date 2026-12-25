import { readingLevels, thinkingLadder, type ReadingLevel } from "./readingPolicy";
export { thinkingLadder } from "./readingPolicy";
import type { JourneyPassage } from "./learningJourney";
import { progressiveTexts } from "./progressiveTexts";
import { progressiveQuestions } from "./progressiveQuestions";
import type { LessonModelSource } from "../../shared/thinking-model.mjs";
export type ReadingParagraph = { id: string; text: string };
export type ProgressiveQuestion = {
  id: string; skill: typeof thinkingLadder[number]; prompt: string; scenario?: string;
  responseKind?: "explanation";
  /** 대표 목표 행동을 묻는 문항, 실제로 글을 쓰는 과제. scripts/check_reading_lessons.py가 확인한다. */
  goalAction?: boolean; taskKind?: "writing"; rubric?: string[];
  options: string[]; answer: number; evidence: string[]; hints: [string, string, string];
  explanation: string; optionReasons: string[];
};
/** 방법 수업에서 이 글이 맡은 자리. 같은 읽는 방법을 글을 바꿔 가며 쓴다(data/methodLessons). */
export type LessonPart = { kind: "model" | "independent" | "transfer"; strategy: { name: string; when: string } };
export type ProgressiveLesson = {
  id: string; grade: number; title: string; concept: string;
  /** 방법 수업의 한 글일 때만 있다. 없으면 정규 수업이다. */
  part?: LessonPart;
  version?: number; sourcePassageId?: string; goalIds?: string[]; standardIds?: string[];
  layers: Record<ReadingLevel, ReadingParagraph[]>;
  vocabulary: { word: string; meaning: string; minLevel?: ReadingLevel }[];
  /** 시범. 옛 틀(장 3개)과 새 틀(질문·방법·걸음별 장)이 함께 있으므로 thinkingModel()로 읽는다. */
  model: LessonModelSource;
  questions: ProgressiveQuestion[];
  levelQuestions?: Partial<Record<ReadingLevel, ProgressiveQuestion[]>>;
};
export function progressiveLessonAtLevel(lesson: ProgressiveLesson, level: ReadingLevel): ProgressiveLesson {
  const questions = lesson.levelQuestions?.[level];
  return questions ? {...lesson, questions} : lesson;
}
export function progressivePassage(lesson: ProgressiveLesson, level: ReadingLevel): JourneyPassage {
  return { id: `${lesson.id}-${level}`, version: lesson.version || 1, title: lesson.title, subject: lesson.concept,
    paragraphs: readingLevels.slice(0, readingLevels.indexOf(level) + 1).flatMap(l => lesson.layers[l]).map(p => ({id:p.id, sentences:[{id:p.id,text:p.text}]})) };
}
export const progressiveLessons: ProgressiveLesson[] = progressiveTexts.map(text => ({...text,questions:progressiveQuestions[text.grade]}));
