import type { ThinkingMove } from './thinking-process.mjs';

/** 시범이 본문에 그리는 표시. */
export type ModelMarkKind = 'target' | 'evidence' | 'link' | 'condition';
/** 옛 틀의 한 장. */
export type LegacyModelStep = { paragraph: string; quote: string; kind: 'target' | 'evidence' | 'link'; thought: string };
/** 생각을 보여 주기 전에 묻는 한 가지. */
export type ModelPredict = { ask: string; options: string[]; answer: number };
/** 새 틀의 한 장. 자기 설명(express) 장만 본문 표시를 생략할 수 있다. */
export type ModelStep = {
  move: ThinkingMove; thought: string;
  paragraph?: string; quote?: string; kind?: ModelMarkKind;
  predict?: ModelPredict;
};
export type ModelStrategy = { name: string; when: string };
export type ModelSlip = { thought: string; fix: string };
/** 새 틀의 원고. skill은 질문의 다섯 계단 가운데 하나다. */
export type ThinkingModelSource = { question: string; skill: string; strategy: ModelStrategy; steps: ModelStep[]; slip?: ModelSlip };
/** 원고에 있는 그대로의 시범. */
export type LessonModelSource = LegacyModelStep[] | ThinkingModelSource;
/** 화면·서버가 읽는 한 모양. */
export type ThinkingModel = {
  frame: 'legacy' | 'steps';
  question: string; skill: string;
  strategy: ModelStrategy | null; slip: ModelSlip | null;
  steps: ModelStep[];
};

/** 시범에 학생이 끼어든 기록. 점수가 아니다. */
export type ModelLog = {
  /** 장 번호(0부터) → 예상하기에서 처음 고른 보기 번호. */
  predict?: Record<number, number>;
  /** 따라 하기: 고른 표시(시범의 인용)와 학생이 쓴 한 줄. */
  echo?: { quote: string; because: string };
  /** 질문을 풀다가 시범을 다시 본 횟수. */
  reviews?: number;
};

export const modelMarkKinds: readonly ModelMarkKind[];
export const modelStepRange: readonly [number, number];
export const modelSlipFromGrade: number;
export const modelEchoFromGrade: number;
export const modelEchoLimit: number;
export const modelReviewLimit: number;
export function modelHasEcho(model: ThinkingModel, grade: number): boolean;
export function modelViewCount(model: ThinkingModel, grade: number): number;
export function modelEchoQuotes(model: ThinkingModel): string[];
export function modelEchoDone(log: ModelLog | null | undefined): boolean;
export function cleanModelLog(input: unknown, previous: ModelLog | null | undefined, model: ThinkingModel, grade: number): { log?: ModelLog; problem?: string };
export function thinkingModel(model: LessonModelSource | null | undefined): ThinkingModel;
export function modelProblems(lesson: { grade: number; model?: unknown; layers: { supported: { id: string; text: string }[] } }): string[];
