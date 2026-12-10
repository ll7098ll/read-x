import type { Timestamp } from 'firebase/firestore';

/**
 * Firestore document shapes for the firebase build. firestore.rules enforces these field sets,
 * so a field added here must be added to the matching rule as well.
 */
export type AccountRole = 'student' | 'parent' | 'teacher' | 'director';
export type StaffRole = 'teacher' | 'director';

/** users/{uid} */
export interface UserDoc {
  name: string; role: AccountRole; grade: number | null;
  guardianConsentAt?: Timestamp; termsAgreedAt: Timestamp; createdAt: Timestamp;
}
/** users/{uid}/progress/{key} — one saved learning store; body is its JSON text. */
export interface ProgressDoc { academyId: string | null; body: string; updatedAt: Timestamp }
/** subscriptions/{uid} — sample checkout result only. */
export interface SubscriptionDoc { plan: 'free' | 'basic' | 'academy'; status: 'sample'; updatedAt: Timestamp }

/** academies/{academyId} */
export interface AcademyDoc { name: string; ownerUid: string; createdAt: Timestamp }
/** academies/{academyId}/members/{uid} */
export interface MemberDoc {
  uid: string; name: string; role: AccountRole; grade: number | null;
  /** Classes whose assignments this member can see. */
  classIds: string[];
  /** For guardians: the learners whose records they can see. */
  childUids: string[];
  /** null only for the academy's founder. */
  inviteCode: string | null; joinedAt: Timestamp;
}
/** academies/{academyId}/classes/{classId} */
export interface ClassDoc { name: string; grade: number; teacherUid: string; createdAt: Timestamp }
/** academies/{academyId}/assignments/{assignmentId} */
export interface AssignmentDoc {
  classId: string; kind: 'exam' | 'lesson'; contentId: string; title: string;
  dueAt: Timestamp | null; createdBy: string; createdAt: Timestamp; resultsReleased: boolean;
}
/** academies/{academyId}/attempts/{assignmentId}_{studentUid} */
export interface AttemptDoc {
  studentUid: string; assignmentId: string; classId: string;
  status: 'in_progress' | 'submitted'; answers: Record<string, unknown>;
  score: number | null; maxScore: number | null;
  startedAt: Timestamp; submittedAt: Timestamp | null; feedback: string | null; updatedAt: Timestamp;
}
/** invites/{code} — the id is the code a person types to join. */
export interface InviteDoc {
  academyId: string; academyName: string; className: string | null;
  role: 'student' | 'parent' | 'teacher'; classIds: string[]; childUids: string[];
  createdBy: string; createdAt: Timestamp; expiresAt: Timestamp; active: boolean;
}

export const attemptId = (assignmentId: string, studentUid: string) => `${assignmentId}_${studentUid}`;
