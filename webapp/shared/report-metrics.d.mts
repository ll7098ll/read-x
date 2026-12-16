// shared/report-metrics.mjs의 타입. 화면(TypeScript)이 같은 계산을 타입과 함께 쓰도록 둔다.
export type Ratio = { numerator: number; denominator: number; percent: number | null };
export type Status = 'secure' | 'check' | 'practice' | 'unseen';
export type Rubric = [number, number, number, number];
export type FirstResponse = { choiceMatch: boolean | null; evidenceMatch: boolean | null; hintLevel?: number };
export type Observation = { first: FirstResponse | null; submissions?: number; review?: { outcome: string } | null };
export type Audience = 'full' | 'words' | 'count' | null;

export declare const ratio: (numerator: number, denominator: number) => Ratio;
export declare const minDenominatorForPercent: number;
export declare const percentText: (r: Ratio | null | undefined) => string;
export declare function ratioText(r: Ratio | null | undefined, options?: { unit?: string }): string;
export declare const statusOrder: Status[];
export declare const statusWords: Record<Status, string>;
export declare const skillStatus: (wrong: number) => Exclude<Status, 'unseen'>;
export declare const includesRequiredEvidence: (required: readonly string[] | readonly number[], selected: readonly (string | number)[]) => boolean;
export declare function firstResponseMetrics(observations: Observation[]): {
  firstChoice: Ratio; firstEvidence: Ratio; hints: Ratio; teacherExplanation: Ratio; revisions: number;
};
export declare function helpOutcome(observations: Observation[]): { aloneRight: number; aloneWrong: number; helpedRight: number; helpedWrong: number };
export declare const rubricCriteria: { name: string; levels: [string, string, string] }[];
export declare const rubricMax: number;
export declare const validRubric: (value: unknown) => value is Rubric;
export declare const rubricTotal: (rubric: unknown) => number | null;
export declare function rubricSummary(rubrics: unknown[]): { reviewed: number; average: number | null; criterionAverages: (number | null)[] };
export declare const metricDictionary: { key: string; name: string; formula: string; source: string; teacher: Audience; parent: Audience; student: Audience }[];
