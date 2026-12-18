import { progressivePassage, type ProgressiveLesson } from "../data/progressiveReading";
import { includesRequiredEvidence } from "../../shared/report-metrics.mjs";
import type { ReadingLevel } from "../data/readingPolicy";
import type { JourneyAnnotation } from "./learningJourney";
import type { JourneyPassage } from "../data/learningJourney";
import type { ModelLog } from "../../shared/thinking-model.mjs";
import { cleanClues, cleanWhy, isWorkedQuestion, type Clue, type SelfCheck, type SelfCheckAnswer, type SelfChecks, type WhyLines } from "../../shared/guided-practice.mjs";

export type ProgressiveSubmission = {
  id: string; at: string; choice: number | null; evidence: string[]; reason: string; hintLevel: number;
  /** evidenceMatch가 null이면 근거 문단을 선생님이 짚어 준 제출이다(반쯤 푼 문제). 근거를 찾은 것으로 세지 않는다. */
  choiceMatch: boolean | null; evidenceMatch: boolean | null; explanationReview: "pending";
  evidenceGiven?: true;
  /** 반쯤 푼 문제에서 짚어 준 문단 안에서 고른 문장. */
  clues?: Clue[];
  /** 고른 근거 문단에 붙인 '왜 여기인가요?' 한 줄(비워도 되는 칸). */
  why?: WhyLines;
  support: "guided" | "independent"; revised: boolean; passageId: string; level: ReadingLevel;
  annotations: JourneyAnnotation[]; passageExposure: "practiced";
  passageSnapshot?: JourneyPassage;
  questionSnapshot?: ProgressiveLesson["questions"][number];
  /** 교사 검토. rubric은 설명 4기준 0~2점(선택)이고, 성취 확인과 같은 꼴이다. */
  review?: { outcome: "success" | "needs_support"; note: string; at: string; rubric?: number[] };
};
export type ProgressiveResponse = { choice: number | null; evidence: string[]; reason: string; hintLevel: number; revealed: boolean; submissions: ProgressiveSubmission[]; clues?: Clue[]; why?: WhyLines;
  /** 제출 뒤 스스로 점검의 답(제출 id → 답). 점수가 아니고, 제출을 바꾸지도 않는다. */
  selfChecks?: SelfChecks };
export type ProgressiveRun = {
  phase: "model" | "questions" | "complete"; modelStep: number; index: number; reached: number;
  responses: Record<string, ProgressiveResponse>; annotations: JourneyAnnotation[];
  annotationHistory?: JourneyAnnotation[][];
  archives: { responses: Record<string, ProgressiveResponse>; annotations: JourneyAnnotation[] }[];
  /** 시범에 끼어든 기록(예상하기·따라 하기·다시 보기). 점수가 아니다. */
  modelLog?: ModelLog;
};
export const blankProgressiveResponse = (): ProgressiveResponse => ({choice:null,evidence:[],reason:"",hintLevel:0,revealed:false,submissions:[]});
export const createProgressiveRun = (): ProgressiveRun => ({phase:"model",modelStep:0,index:0,reached:0,responses:{},annotations:[],archives:[]});
/** 방법 수업의 한 글을 여는 기록. 시범이 있는 글(첫 글)만 시범부터 열고, 나머지는 질문부터 연다. */
export const createPartRun = (lesson: Pick<ProgressiveLesson,"part">): ProgressiveRun => ({...createProgressiveRun(),phase:partHasModel(lesson)?"model":"questions"});
export const partHasModel = (lesson: Pick<ProgressiveLesson,"part">) => !lesson.part || lesson.part.kind==="model";
/** 반쯤 푼 문제로 여는 질문인지. 정규 수업은 1번, 방법 수업은 시범이 있는 글의 질문만이다. */
export const workedIn = (lesson: Pick<ProgressiveLesson,"part">, index: number) => isWorkedQuestion(index) && partHasModel(lesson);
/** 선생님과 함께 푸는 자리인지. 정규 수업은 1·2번, 방법 수업은 시범이 있는 글이다. */
export const guidedIn = (lesson: Pick<ProgressiveLesson,"part">, index: number) => lesson.part ? lesson.part.kind==="model" : index<2;
export function editProgressiveResponse(run: ProgressiveRun, questionId: string, update: Partial<Pick<ProgressiveResponse,"choice"|"evidence"|"reason"|"hintLevel"|"revealed"|"clues"|"why">>): ProgressiveRun {
  const current = run.responses[questionId] || blankProgressiveResponse();
  return {...run,responses:{...run.responses,[questionId]:{...current,...update,
    hintLevel:Math.max(current.hintLevel,Math.min(3,update.hintLevel??0)),
    revealed:current.revealed || (!!update.revealed && current.submissions.length>0),
  }}};
}
/** 제출에 실리는 한 줄: 고른 근거 문단에 붙은 것만, 앞뒤 빈칸을 떼고. */
const usedWhy = (why: WhyLines | undefined, evidence: string[]) =>
  cleanWhy(Object.fromEntries(Object.entries(why || {}).filter(([id]) => evidence.includes(id))), evidence, evidence).why;
/** 반쯤 푼 문제에서 선생님이 짚어 준 문단(질문 원고의 근거 문단)과 그 글. */
export const givenParagraphs = (passage: JourneyPassage, question: { evidence: string[] }) =>
  passage.paragraphs.filter(p=>question.evidence.includes(p.id)).map(p=>({id:p.id,text:p.sentences[0].text}));
/** 가장 최근 제출에 스스로 점검의 답을 남긴다. 낸 것이 없으면 아무 일도 하지 않는다. */
export function answerSelfCheck(run: ProgressiveRun, questionId: string, item: keyof SelfCheck, answer: SelfCheckAnswer): ProgressiveRun {
  const r = run.responses[questionId], last = r?.submissions.slice(-1)[0];
  if (!r || !last) return run;
  return {...run,responses:{...run.responses,[questionId]:{...r,selfChecks:{...r.selfChecks,[last.id]:{...r.selfChecks?.[last.id],[item]:answer}}}}};
}
export function progressiveResponseChanged(r: ProgressiveResponse, annotations: JourneyAnnotation[]) {
  const last = r.submissions.slice(-1)[0];
  return !last || last.choice !== r.choice || last.reason !== r.reason || last.hintLevel !== r.hintLevel
    || JSON.stringify(last.evidence)!==JSON.stringify(r.evidence) || JSON.stringify(last.annotations)!==JSON.stringify(annotations)
    || JSON.stringify(last.clues||[])!==JSON.stringify(r.clues||[]) || JSON.stringify(last.why||{})!==JSON.stringify(usedWhy(r.why,r.evidence)||{});
}
export function submitProgressiveResponse(run: ProgressiveRun, lesson: ProgressiveLesson, level: ReadingLevel, questionId: string, id: string, at: string): ProgressiveRun {
  const q = lesson.questions.find(q=>q.id===questionId);
  const r = run.responses[questionId];
  const passage = progressivePassage(lesson,level);
  const validEvidence = passage.paragraphs.map(p=>p.id);
  if (!q || !r) return run;
  const index = lesson.questions.indexOf(q);
  // 반쯤 푼 문제: 근거 문단은 선생님이 짚어 준 것이고, 학생은 그 안에서 문장을 고른다.
  const worked = workedIn(lesson,index);
  const evidence = worked ? [...q.evidence] : [...new Set(r.evidence)];
  const clues = worked ? cleanClues(r.clues, givenParagraphs(passage,q)).clues : [];
  const draft = {...r,evidence,...(worked?{clues}:{})};
  if ((q.responseKind !== "explanation" && (r.choice === null || !Number.isInteger(r.choice) || !q.options[r.choice])) || !r.reason.trim() || !evidence.length || (worked && !clues.length)
    || evidence.some(e=>!validEvidence.includes(e)) || !progressiveResponseChanged(draft,run.annotations) || r.submissions.some(s=>s.id===id)) return run;
  const why = usedWhy(r.why,evidence);
  const submission: ProgressiveSubmission = {
    id,at,choice:q.responseKind === "explanation" ? null : r.choice,evidence,reason:r.reason.trim(),hintLevel:r.hintLevel,
    choiceMatch:q.responseKind === "explanation" ? null : r.choice===q.answer,evidenceMatch:worked ? null : includesRequiredEvidence(q.evidence,evidence),explanationReview:"pending",
    ...(worked?{evidenceGiven:true as const,clues}:{}),...(why?{why}:{}),
    support:guidedIn(lesson,index) || level==="supported" || r.hintLevel>0 || r.revealed || r.submissions.length>0 ? "guided" : "independent",
    revised:r.submissions.length>0,passageId:passage.id,level,annotations:structuredClone(run.annotations),passageExposure:"practiced",passageSnapshot:structuredClone(passage),questionSnapshot:structuredClone(q),
  };
  return {...run,responses:{...run.responses,[questionId]:{...r,choice:submission.choice,evidence:submission.evidence,reason:submission.reason,...(worked?{clues}:{}),submissions:[...r.submissions,submission]}}};
}
export function canAdvanceProgressive(run: ProgressiveRun, lesson: ProgressiveLesson) {
  const r = run.responses[lesson.questions[run.index].id];
  const last = r?.submissions.slice(-1)[0];
  const open = lesson.questions[run.index].responseKind === "explanation";
  // For explanations, advancing records practice only; it never declares mastery or a correct answer.
  return !!last && !progressiveResponseChanged(r,run.annotations) && (((open || last.choiceMatch) && (last.evidenceGiven || last.evidenceMatch)) || r.revealed);
}
export function advanceProgressive(run: ProgressiveRun, lesson: ProgressiveLesson): ProgressiveRun {
  if (!canAdvanceProgressive(run,lesson)) return run;
  return run.index===lesson.questions.length-1 ? {...run,phase:"complete"} : {...run,index:run.index+1,reached:Math.max(run.reached,run.index+1)};
}
export function restartProgressive(run: ProgressiveRun, lesson: Pick<ProgressiveLesson,"part"> = {}): ProgressiveRun {
  return {...createPartRun(lesson),archives:[...run.archives,{responses:run.responses,annotations:run.annotations}]};
}
