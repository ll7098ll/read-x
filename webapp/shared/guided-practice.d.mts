/** 반쯤 푼 문제에서 학생이 고른 문장. paragraph는 선생님이 짚어 준 문단의 id. */
export type Clue = { paragraph: string; quote: string };
/** 근거 문단 id → '왜 여기인가요?' 한 줄. */
export type WhyLines = Record<string, string>;
export const whyLimit: number;
export const clueLimit: number;
export function isWorkedQuestion(index: number): boolean;
export function paragraphSentences(text: string): { text: string; start: number; end: number }[];
export function cleanClues(input: unknown, given: { id: string; text: string }[]): { clues: Clue[]; problem?: string };
export function cleanWhy(input: unknown, allowed: string[], used?: string[]): { why?: WhyLines; problem?: string };

export type SelfCheckAnswer = "yes" | "notyet";
/** 한 제출에 대한 스스로 점검의 답. */
export type SelfCheck = { covers?: SelfCheckAnswer; faithful?: SelfCheckAnswer };
/** 제출 id → 스스로 점검. */
export type SelfChecks = Record<string, SelfCheck>;
export const selfCheckItems: { id: keyof SelfCheck; move: "judge" | "express"; ask: string; askYoung: string }[];
export const selfCheckAnswers: SelfCheckAnswer[];
export const selfCheckAnswerLabels: Record<SelfCheckAnswer, string>;
export function selfCheckState(check: SelfCheck | undefined): { done: boolean; notyet: boolean };
export function cleanSelfChecks(input: unknown, previous: SelfChecks | undefined, submissionIds: string[]): { checks?: SelfChecks; problem?: string };
