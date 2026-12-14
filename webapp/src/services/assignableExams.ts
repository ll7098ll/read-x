import { miniExamForms } from '../data/miniExams';
import { exam as grade5Round1 } from '../../shared/g5-01.mjs';
import { pilotForms } from '../../shared/exam-forms/index.mjs';

/** 배정 화면이 시험지에서 읽는 부분. 미니 시험과 학년별 모의고사(shared/exam-forms)가 모두 이 모양에 맞는다. */
export type AssignableExam = {
  id: string; title: string; grade: number; durationSec: number;
  passages: {
    id: string; title: string;
    paragraphs: { id: string; text: string; label?: string }[];
    table?: { caption: string; columns: string[]; rows: string[][] };
    questions: { id: string; prompt: string; scenario?: string; options: string[]; answer: number; explanation: string }[];
  }[];
};

/** 초1~6 학년별 모의고사. 학년, 회차 순서로 늘어놓는다. Firebase 빌드에만 실린다(vite.config.ts의 경계). */
export const gradeMockExams: AssignableExam[] = [grade5Round1, ...pilotForms]
  .sort((a, b) => a.grade - b.grade || a.id.localeCompare(b.id));

/** Exams a teacher can give out. They ship inside the app, so their answer keys are not secret. */
export const assignableExams: AssignableExam[] = [...gradeMockExams, ...miniExamForms];
export const examForm = (contentId: string) => assignableExams.find(form => form.id === contentId);
export const examItems = (form: AssignableExam) => form.passages.flatMap(passage => passage.questions.map(question => ({ passage, question })));

export type Answers = Record<string, number>;
/** Counts correct answers. Runs in the learner's browser, so the stored score is not tamper-proof. */
export function gradeExam(form: AssignableExam, answers: Answers) {
  const items = examItems(form);
  return { score: items.filter(({ question }) => answers[question.id] === question.answer).length, maxScore: items.length };
}
