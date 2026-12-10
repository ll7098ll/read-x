import {
  Timestamp, collection, deleteDoc, doc, getDoc, getDocs, query, serverTimestamp, setDoc, updateDoc, where,
} from 'firebase/firestore';
import { auth, db } from './firebase';
import { miniExamForms } from '../data/miniExams';
import { miniItems } from './miniExam';
import { attemptId, type AssignmentDoc, type AttemptDoc } from '../types/cloud';
import type { Membership, WithId } from './academy';
import type { MiniExamForm } from '../types/miniExam';

/** Exams a teacher can give out. They ship inside the app, so their answer keys are not secret. */
export const assignableExams = miniExamForms;
export const examForm = (contentId: string): MiniExamForm | undefined => miniExamForms.find(form => form.id === contentId);

export type Answers = Record<string, number>;
/** Counts correct answers. Runs in the learner's browser, so the stored score is not tamper-proof. */
export function gradeExam(form: MiniExamForm, answers: Answers) {
  const items = miniItems(form);
  return { score: items.filter(({ question }) => answers[question.id] === question.answer).length, maxScore: items.length };
}

const myUid = () => { const uid = auth.currentUser?.uid; if (!uid) throw new Error('signed out'); return uid; };
const withIds = <T,>(docs: { id: string; data: () => unknown }[]) => docs.map(d => ({ id: d.id, ...(d.data() as T) }));
const assignments = (academyId: string) => collection(db, 'academies', academyId, 'assignments');
const attempts = (academyId: string) => collection(db, 'academies', academyId, 'attempts');

/** Staff see every assignment; learners and guardians see those of their classes. Newest first. */
export async function listAssignments({ academyId, member }: Membership): Promise<WithId<AssignmentDoc>[]> {
  const staff = member.role === 'teacher' || member.role === 'director';
  if (!staff && !member.classIds.length) return [];
  const found = await getDocs(staff ? assignments(academyId) : query(assignments(academyId), where('classId', 'in', member.classIds.slice(0, 30))));
  return withIds<AssignmentDoc>(found.docs).sort((a, b) => (b.createdAt?.toMillis() ?? 0) - (a.createdAt?.toMillis() ?? 0));
}
export const createAssignment = (academyId: string, input: { classId: string; contentId: string; title: string; dueAt: Date | null }) =>
  setDoc(doc(assignments(academyId)), {
    classId: input.classId, kind: 'exam', contentId: input.contentId, title: input.title,
    dueAt: input.dueAt ? Timestamp.fromDate(input.dueAt) : null, createdBy: myUid(), createdAt: serverTimestamp(), resultsReleased: false,
  });
export const setResultsReleased = (academyId: string, assignmentId: string, resultsReleased: boolean) =>
  updateDoc(doc(assignments(academyId), assignmentId), { resultsReleased });
export const deleteAssignment = (academyId: string, assignmentId: string) => deleteDoc(doc(assignments(academyId), assignmentId));

export const listAttemptsForAssignment = async (academyId: string, assignmentId: string) =>
  withIds<AttemptDoc>((await getDocs(query(attempts(academyId), where('assignmentId', '==', assignmentId)))).docs);
/** A learner's own attempts, or a guardian's view of one child's. */
export const listAttemptsOfStudent = async (academyId: string, studentUid: string) =>
  withIds<AttemptDoc>((await getDocs(query(attempts(academyId), where('studentUid', '==', studentUid)))).docs);

/**
 * Opens the learner's attempt for an assignment, creating it on first entry.
 * `existing` comes from the learner's attempt list: a missing attempt cannot be looked up by id,
 * because the rules only allow reading attempts that exist and belong to the reader.
 */
export async function openAttempt(academyId: string, assignment: WithId<AssignmentDoc>, existing?: AttemptDoc): Promise<AttemptDoc> {
  if (existing) return existing;
  const ref = doc(attempts(academyId), attemptId(assignment.id, myUid()));
  await setDoc(ref, {
    studentUid: myUid(), assignmentId: assignment.id, classId: assignment.classId, status: 'in_progress', answers: {},
    score: null, maxScore: null, startedAt: serverTimestamp(), submittedAt: null, feedback: null, updatedAt: serverTimestamp(),
  });
  return (await getDoc(ref)).data() as AttemptDoc;
}
export const saveAnswers = (academyId: string, assignmentId: string, answers: Answers) =>
  updateDoc(doc(attempts(academyId), attemptId(assignmentId, myUid())), { answers, updatedAt: serverTimestamp() });
export const submitAttempt = (academyId: string, assignmentId: string, form: MiniExamForm, answers: Answers) =>
  updateDoc(doc(attempts(academyId), attemptId(assignmentId, myUid())), {
    answers, ...gradeExam(form, answers), status: 'submitted', submittedAt: serverTimestamp(), updatedAt: serverTimestamp(),
  });
export const saveFeedback = (academyId: string, attempt: WithId<AttemptDoc>, feedback: string) =>
  updateDoc(doc(attempts(academyId), attempt.id), { feedback: feedback || null, updatedAt: serverTimestamp() });
