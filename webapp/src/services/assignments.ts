import {
  Timestamp, collection, deleteDoc, doc, getDoc, getDocs, query, serverTimestamp, setDoc, updateDoc, where,
} from 'firebase/firestore';
import { auth, db } from './firebase';
import { gradeExam, type Answers, type AssignableExam } from './assignableExams';
import { attemptId, type AssignmentDoc, type AttemptDoc } from '../types/cloud';
import type { Membership, WithId } from './academy';

export { assignableExams, examForm, examItems, gradeExam, gradeMockExams, type Answers, type AssignableExam } from './assignableExams';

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
export const submitAttempt = (academyId: string, assignmentId: string, form: AssignableExam, answers: Answers) =>
  updateDoc(doc(attempts(academyId), attemptId(assignmentId, myUid())), {
    answers, ...gradeExam(form, answers), status: 'submitted', submittedAt: serverTimestamp(), updatedAt: serverTimestamp(),
  });
export const saveFeedback = (academyId: string, attempt: WithId<AttemptDoc>, feedback: string) =>
  updateDoc(doc(attempts(academyId), attempt.id), { feedback: feedback || null, updatedAt: serverTimestamp() });

/**
 * A learner's saved learning record (users/{uid}/progress/{key}) as text, for reports.
 * Staff of the academy the record names, and the learner's guardians, may read it. null when it does not exist
 * or cannot be read (for example, the learner has not saved anything since joining).
 */
export async function readProgressBody(studentUid: string, key: string): Promise<string | null> {
  try {
    const snapshot = await getDoc(doc(db, 'users', studentUid, 'progress', key));
    return snapshot.exists() ? String((snapshot.data() as { body?: unknown }).body ?? '') : null;
  } catch { return null; }
}
