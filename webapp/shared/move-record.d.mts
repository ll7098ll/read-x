// shared/move-record.mjs의 타입.
import type { ThinkingMove } from './thinking-process.mjs';
import type { ThinkingModel, ModelLog } from './thinking-model.mjs';

export type MoveState = 'alone' | 'helped' | 'none';
export type ExpressReview = 'confirmed' | 'again' | 'pending';
export type MoveRecord = {
  notice: { state: MoveState; given: boolean };
  connect: { state: MoveState };
  judge: { state: MoveState; revised: boolean };
  express: { state: MoveState; review: ExpressReview; rubric?: number[] };
};
export type MoveCell = { move: ThinkingMove; alone: number; helped: number; none?: number; total?: number; revised?: number; pending?: number; again?: number };
export type MoveSubmission = {
  id: string; support?: string; evidenceGiven?: boolean; evidenceMatch?: boolean | null;
  why?: Record<string, string>; annotations?: { kind?: string }[];
};

export declare const moveStates: MoveState[];
export declare const moveStateLabels: Record<MoveState, string>;
export declare const moveEvidenceWords: Record<ThinkingMove, string>;
export declare function moveRecord(input?: {
  submissions?: readonly MoveSubmission[] | null;
  selfChecks?: Record<string, Record<string, string>> | null;
  review?: { outcome?: string; rubric?: unknown } | null;
}): MoveRecord | null;
export declare function moveSummary(records: readonly (MoveRecord | null | undefined)[]): MoveCell[];
export declare const moveSummaryForParent: (summary: MoveCell[]) => MoveCell[];
export declare const moveSummaryEmpty: (summary: MoveCell[] | null | undefined) => boolean;
export declare function modelParticipation(run: { phase?: string; modelLog?: ModelLog } | null | undefined, model: ThinkingModel | null | undefined, grade: number):
  { seen: boolean; predicted: number; predictTotal: number; echoed: boolean | null; reviews: number };
export declare const processCounts: (input?: { runs?: readonly ({ modelLog?: ModelLog } | null | undefined)[]; records?: readonly (MoveRecord | null | undefined)[] }) =>
  { modelReview: number; revisedAfterSelfCheck: number };
