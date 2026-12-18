// shared/thinking-process.mjs의 타입.
export type ThinkingMove = 'notice' | 'connect' | 'judge' | 'express';
export type SupportStage = 'model' | 'guided' | 'independent' | 'transfer';
export type MarkKind = 'target' | 'evidence' | 'link' | 'condition' | 'question';

export declare const thinkingProcessVersion: string;
export declare const thinkingProcessStatus: string;
export declare const moveOrder: ThinkingMove[];
export declare const moveLabels: Record<ThinkingMove, string>;
export declare const moveLabelsYoung: Record<ThinkingMove, string>;
export declare const moveQuestions: Record<ThinkingMove, string>;
export declare const moveLabel: (move: ThinkingMove, grade?: number) => string;
export declare const moveByMark: Record<MarkKind, ThinkingMove>;
export declare const supportStageOrder: SupportStage[];
export declare const supportStageLabels: Record<SupportStage, string>;
export declare const lessonStageLabels: string[];
export declare const lessonCloseLabel: string;
export declare const reviewOutcomeLabels: { success: string; needs_support: string };
export declare const reviewPendingLabel: string;
export declare const reviewLabel: (review?: { outcome?: string } | null) => string;
export declare const moveRecordName: string;
export declare const questionLadderName: string;
export declare const thinkingLessonName: string;
