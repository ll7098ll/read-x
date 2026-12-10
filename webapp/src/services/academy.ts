import {
  Timestamp, collection, collectionGroup, deleteDoc, doc, getDoc, getDocs, limit, query, serverTimestamp, setDoc, updateDoc, where, writeBatch,
} from 'firebase/firestore';
import { auth, db } from './firebase';
import type { AcademyDoc, ClassDoc, InviteDoc, MemberDoc } from '../types/cloud';
import type { UserProfile } from '../store/useAuth';

export interface Membership { academyId: string; academy: AcademyDoc; member: MemberDoc }
export type WithId<T> = T & { id: string };
export const INVITE_DAYS = 14;

/** Failure with a message that is safe to show as-is. */
export class AcademyError extends Error {}
const fail = (message: string): never => { throw new AcademyError(message); };
const myUid = () => auth.currentUser?.uid || fail('다시 로그인해 주세요.');
const withIds = <T,>(docs: { id: string; data: () => unknown }[]) => docs.map(d => ({ id: d.id, ...(d.data() as T) }));

// Codes are typed by hand, so letters and digits that look alike (0/O, 1/I/L) are left out.
const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const newCode = () => Array.from(crypto.getRandomValues(new Uint8Array(12)), b => CODE_ALPHABET[b % CODE_ALPHABET.length]).join('');
export const normalizeCode = (typed: string) => typed.toUpperCase().replace(/[^A-Z0-9]/g, '');
export const formatCode = (code: string) => code.replace(/(.{4})(?=.)/g, '$1-');

/** The academy this account belongs to. One account joins at most one academy in this version. */
export async function loadMembership(): Promise<Membership | null> {
  const uid = myUid();
  const found = await getDocs(query(collectionGroup(db, 'members'), where('uid', '==', uid), limit(1)));
  const memberDoc = found.docs[0];
  const academyRef = memberDoc?.ref.parent.parent;
  if (!memberDoc || !academyRef) return null;
  const academy = await getDoc(academyRef);
  if (!academy.exists()) return null;
  return { academyId: academyRef.id, academy: academy.data() as AcademyDoc, member: memberDoc.data() as MemberDoc };
}

export async function createAcademy(name: string, profile: UserProfile): Promise<void> {
  const uid = myUid(), academyRef = doc(collection(db, 'academies'));
  const batch = writeBatch(db);
  batch.set(academyRef, { name, ownerUid: uid, createdAt: serverTimestamp() });
  batch.set(doc(academyRef, 'members', uid), {
    uid, name: profile.name, role: profile.role, grade: null, classIds: [], childUids: [], inviteCode: null, joinedAt: serverTimestamp(),
  });
  await batch.commit();
}

const roleNames: Record<InviteDoc['role'], string> = { student: '학생', parent: '보호자', teacher: '교사' };
/** Opens a typed code and says what it is for, or why it cannot be used. */
export async function readInvite(typed: string, profile: UserProfile): Promise<WithId<InviteDoc>> {
  if (profile.role === 'director') fail('원장 계정은 학원을 직접 만들어 주세요.');
  const code = normalizeCode(typed);
  if (code.length < 10) fail('초대 코드를 끝까지 입력해 주세요.');
  const snapshot = await getDoc(doc(db, 'invites', code));
  if (!snapshot.exists()) fail('초대 코드를 찾을 수 없습니다. 다시 확인해 주세요.');
  const invite = { id: code, ...(snapshot.data() as InviteDoc) };
  if (!invite.active) fail('사용이 중지된 초대 코드입니다. 선생님께 새 코드를 받아 주세요.');
  if (invite.expiresAt.toMillis() <= Date.now()) fail('기간이 지난 초대 코드입니다. 선생님께 새 코드를 받아 주세요.');
  if (invite.role !== profile.role) fail(`이 코드는 ${roleNames[invite.role]}용입니다. 받은 코드를 다시 확인해 주세요.`);
  return invite;
}

export async function joinWithInvite(invite: WithId<InviteDoc>, profile: UserProfile): Promise<void> {
  const uid = myUid();
  await setDoc(doc(db, 'academies', invite.academyId, 'members', uid), {
    uid, name: profile.name, role: profile.role, grade: profile.grade,
    classIds: invite.classIds, childUids: invite.childUids, inviteCode: invite.id, joinedAt: serverTimestamp(),
  });
}

export const leaveAcademy = (academyId: string) => deleteDoc(doc(db, 'academies', academyId, 'members', myUid()));
export const removeMember = (academyId: string, memberUid: string) => deleteDoc(doc(db, 'academies', academyId, 'members', memberUid));

export const listClasses = async (academyId: string) =>
  withIds<ClassDoc>((await getDocs(collection(db, 'academies', academyId, 'classes'))).docs);
export const listMembers = async (academyId: string) =>
  withIds<MemberDoc>((await getDocs(collection(db, 'academies', academyId, 'members'))).docs);
export const readMember = async (academyId: string, memberUid: string) =>
  (await getDoc(doc(db, 'academies', academyId, 'members', memberUid))).data() as MemberDoc | undefined;
/** Invites this account issued for the academy. Other teachers' codes are not visible. */
export const listMyInvites = async (academyId: string) =>
  withIds<InviteDoc>((await getDocs(query(collection(db, 'invites'), where('createdBy', '==', myUid())))).docs)
    .filter(invite => invite.academyId === academyId)
    .sort((a, b) => b.expiresAt.toMillis() - a.expiresAt.toMillis());

export const createClass = (academyId: string, name: string, grade: number) =>
  setDoc(doc(collection(db, 'academies', academyId, 'classes')), { name, grade, teacherUid: myUid(), createdAt: serverTimestamp() });

interface InviteTarget { role: InviteDoc['role']; classInfo?: WithId<ClassDoc>; childUid?: string }
export async function createInvite(membership: Membership, target: InviteTarget): Promise<string> {
  const code = newCode();
  await setDoc(doc(db, 'invites', code), {
    academyId: membership.academyId, academyName: membership.academy.name, className: target.classInfo?.name ?? null,
    role: target.role, classIds: target.classInfo ? [target.classInfo.id] : [], childUids: target.childUid ? [target.childUid] : [],
    createdBy: myUid(), createdAt: serverTimestamp(), expiresAt: Timestamp.fromMillis(Date.now() + INVITE_DAYS * 86400000), active: true,
  });
  return code;
}
export const setInviteActive = (code: string, active: boolean) => updateDoc(doc(db, 'invites', code), { active });
