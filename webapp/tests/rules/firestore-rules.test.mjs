// Firestore security rules. Run with `npm run test:rules` (starts the emulator for the run).
import { test, before, after } from 'node:test';
import { readFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { assertFails, assertSucceeds, initializeTestEnvironment } from '@firebase/rules-unit-testing';
import {
  Timestamp, collection, collectionGroup, deleteDoc, doc, getDoc, getDocs, query, serverTimestamp, setDoc, updateDoc, where, writeBatch,
} from 'firebase/firestore';

let env;
before(async () => {
  env = await initializeTestEnvironment({
    projectId: 'read-x',
    firestore: { rules: readFileSync(new URL('../../../firestore.rules', import.meta.url), 'utf8'), host: '127.0.0.1', port: 8080 },
  });
});
after(() => env.cleanup());

const now = serverTimestamp;
const inDays = days => Timestamp.fromMillis(Date.now() + days * 86400000);
const as = uid => env.authenticatedContext(uid).firestore();
const profile = (role, grade = null) => ({ name: role, role, grade, ...(role === 'student' ? { guardianConsentAt: now() } : {}), termsAgreedAt: now(), createdAt: now() });
const member = (uid, role, extra = {}) => ({ uid, name: role, role, grade: role === 'student' ? 4 : null, classIds: [], childUids: [], inviteCode: null, joinedAt: now(), ...extra });

/**
 * One academy built only through the rules: a teacher founds it, makes a class and invites,
 * then a student, that student's guardian and an unrelated outsider sign up.
 */
async function academy() {
  const id = randomUUID().slice(0, 8);
  const a = { id: `a-${id}`, classId: `c-${id}`, teacher: `t-${id}`, student: `s-${id}`, parent: `p-${id}`, outsider: `o-${id}`,
    studentCode: `student-${id}`, parentCode: `parent-${id}` };
  for (const [uid, role] of [[a.teacher, 'teacher'], [a.student, 'student'], [a.parent, 'parent'], [a.outsider, 'student']])
    await assertSucceeds(setDoc(doc(as(uid), 'users', uid), profile(role, role === 'student' ? 4 : null)));
  const t = as(a.teacher);
  const batch = writeBatch(t);
  batch.set(doc(t, 'academies', a.id), { name: '가람', ownerUid: a.teacher, createdAt: now() });
  batch.set(doc(t, 'academies', a.id, 'members', a.teacher), member(a.teacher, 'teacher'));
  await assertSucceeds(batch.commit());
  await assertSucceeds(setDoc(doc(t, 'academies', a.id, 'classes', a.classId), { name: '4학년 A', grade: 4, teacherUid: a.teacher, createdAt: now() }));
  a.invite = (role, extra = {}) => ({ academyId: a.id, academyName: '가람', className: '4학년 A', role, classIds: [a.classId], childUids: [],
    createdBy: a.teacher, createdAt: now(), expiresAt: inDays(7), active: true, ...extra });
  await assertSucceeds(setDoc(doc(t, 'invites', a.studentCode), a.invite('student')));
  await assertSucceeds(setDoc(doc(as(a.student), 'academies', a.id, 'members', a.student),
    member(a.student, 'student', { classIds: [a.classId], inviteCode: a.studentCode })));
  await assertSucceeds(setDoc(doc(t, 'invites', a.parentCode), a.invite('parent', { childUids: [a.student] })));
  await assertSucceeds(setDoc(doc(as(a.parent), 'academies', a.id, 'members', a.parent),
    member(a.parent, 'parent', { classIds: [a.classId], childUids: [a.student], inviteCode: a.parentCode })));
  return a;
}
const assignment = a => ({ classId: a.classId, kind: 'exam', contentId: 'g4-01', title: '4학년 진단', dueAt: null, createdBy: a.teacher, createdAt: now(), resultsReleased: false });
const attempt = (a, assignmentId, extra = {}) => ({ studentUid: a.student, assignmentId, classId: a.classId, status: 'in_progress', answers: {}, score: null, maxScore: null,
  startedAt: now(), submittedAt: null, feedback: null, updatedAt: now(), ...extra });

test('signed-out visitors and unknown collections are denied', async () => {
  const anon = env.unauthenticatedContext().firestore();
  await assertFails(getDoc(doc(anon, 'users', 'x')));
  await assertFails(getDoc(doc(anon, 'invites', 'some-code-123')));
  await assertFails(getDoc(doc(as('u1'), 'student_profiles', 'x')));
  await assertFails(setDoc(doc(as('u1'), 'item_bank_common', 'x'), { a: 1 }));
});

test('profiles: own document only, fixed role', async () => {
  const uid = `u-${randomUUID()}`, db = as(uid), me = doc(db, 'users', uid);
  await assertFails(setDoc(me, { ...profile('teacher'), role: 'admin' }));
  await assertFails(setDoc(me, { name: 'x', role: 'student', grade: 3, termsAgreedAt: now(), createdAt: now() }));
  await assertFails(setDoc(doc(db, 'users', 'someone-else'), profile('teacher')));
  await assertSucceeds(setDoc(me, profile('student', 3)));
  await assertFails(updateDoc(me, { role: 'teacher' }));
  await assertSucceeds(updateDoc(me, { name: '새 이름' }));
  await assertFails(getDoc(doc(as('other'), 'users', uid)));
});

test('academies: only staff profiles can found one, and only as themselves', async () => {
  const a = await academy();
  const s = as(a.outsider);
  await assertFails(setDoc(doc(s, 'academies', `x-${a.id}`), { name: '몰래', ownerUid: a.outsider, createdAt: now() }));
  await assertFails(setDoc(doc(as(a.teacher), 'academies', `y-${a.id}`), { name: '남의 것', ownerUid: a.outsider, createdAt: now() }));
  // An existing academy cannot be joined by claiming to be its founder.
  await assertFails(setDoc(doc(s, 'academies', a.id, 'members', a.outsider), member(a.outsider, 'student')));
  await assertFails(updateDoc(doc(as(a.student), 'academies', a.id), { name: '바꿈' }));
  await assertSucceeds(updateDoc(doc(as(a.teacher), 'academies', a.id), { name: '가람 독서' }));
  await assertFails(updateDoc(doc(as(a.teacher), 'academies', a.id), { ownerUid: a.student }));
});

test('joining: the invite decides the academy, role, classes and children', async () => {
  const a = await academy();
  const o = as(a.outsider), path = doc(o, 'academies', a.id, 'members', a.outsider);
  const good = member(a.outsider, 'student', { classIds: [a.classId], inviteCode: a.studentCode });
  await assertFails(setDoc(path, { ...good, inviteCode: 'no-such-code-0000' }));
  await assertFails(setDoc(path, { ...good, role: 'teacher', grade: null }));
  await assertFails(setDoc(path, { ...good, classIds: [a.classId, 'another-class'] }));
  await assertFails(setDoc(path, { ...good, childUids: [a.student] }));
  await assertFails(setDoc(path, { ...good, inviteCode: a.parentCode }));
  await assertFails(setDoc(doc(o, 'academies', a.id, 'members', 'somebody'), { ...good, uid: 'somebody' }));
  await assertFails(setDoc(doc(o, 'academies', 'other-academy', 'members', a.outsider), good));
  await assertSucceeds(updateDoc(doc(as(a.teacher), 'invites', a.studentCode), { active: false }));
  await assertFails(setDoc(path, good));
  await assertSucceeds(updateDoc(doc(as(a.teacher), 'invites', a.studentCode), { active: true }));
  await assertSucceeds(setDoc(path, good));
});

test('invites: staff create them within limits; codes cannot be listed', async () => {
  const a = await academy();
  const t = as(a.teacher), s = as(a.student);
  await assertFails(setDoc(doc(s, 'invites', `mine-${a.id}-x`), a.invite('student', { createdBy: a.student })));
  await assertFails(setDoc(doc(t, 'invites', 'short'), a.invite('student')));
  await assertFails(setDoc(doc(t, 'invites', `long-${a.id}-1`), a.invite('student', { expiresAt: inDays(90) })));
  await assertFails(setDoc(doc(t, 'invites', `long-${a.id}-2`), a.invite('student', { classIds: ['no-such-class'] })));
  await assertFails(setDoc(doc(t, 'invites', `long-${a.id}-3`), a.invite('parent', { childUids: [a.parent] })));
  await assertFails(setDoc(doc(t, 'invites', `long-${a.id}-4`), a.invite('director', { classIds: [] })));
  await assertSucceeds(setDoc(doc(t, 'invites', `long-${a.id}-5`), a.invite('teacher', { classIds: [], className: null })));
  await assertSucceeds(getDoc(doc(as(a.outsider), 'invites', a.studentCode)));
  await assertFails(getDocs(collection(s, 'invites')));
  await assertFails(getDocs(query(collection(s, 'invites'), where('academyId', '==', a.id))));
  await assertSucceeds(getDocs(query(collection(t, 'invites'), where('createdBy', '==', a.teacher))));
  await assertFails(updateDoc(doc(s, 'invites', a.studentCode), { active: false }));
  await assertFails(updateDoc(doc(t, 'invites', a.studentCode), { role: 'teacher' }));
});

test('members: who can see and change whom', async () => {
  const a = await academy();
  const t = as(a.teacher), s = as(a.student), p = as(a.parent), o = as(a.outsider);
  const members = db => collection(db, 'academies', a.id, 'members');
  await assertSucceeds(getDocs(members(t)));
  await assertFails(getDocs(members(s)));
  await assertFails(getDocs(members(o)));
  await assertSucceeds(getDoc(doc(p, 'academies', a.id, 'members', a.student)));
  await assertFails(getDoc(doc(s, 'academies', a.id, 'members', a.parent)));
  await assertFails(getDoc(doc(o, 'academies', a.id, 'members', a.student)));
  await assertSucceeds(getDocs(query(collectionGroup(s, 'members'), where('uid', '==', a.student))));
  await assertFails(getDocs(query(collectionGroup(s, 'members'), where('uid', '==', a.teacher))));
  await assertSucceeds(getDoc(doc(s, 'academies', a.id)));
  await assertFails(getDoc(doc(o, 'academies', a.id)));
  await assertFails(updateDoc(doc(s, 'academies', a.id, 'members', a.student), { role: 'teacher' }));
  await assertFails(updateDoc(doc(s, 'academies', a.id, 'members', a.student), { classIds: [a.classId, 'x'] }));
  await assertFails(updateDoc(doc(p, 'academies', a.id, 'members', a.parent), { childUids: [a.student, a.outsider] }));
  await assertSucceeds(updateDoc(doc(t, 'academies', a.id, 'members', a.student), { classIds: [a.classId, 'x'] }));
  await assertFails(updateDoc(doc(t, 'academies', a.id, 'members', a.student), { role: 'teacher' }));
  await assertFails(deleteDoc(doc(t, 'academies', a.id, 'members', a.teacher)));
  await assertFails(deleteDoc(doc(s, 'academies', a.id, 'members', a.parent)));
  await assertSucceeds(deleteDoc(doc(p, 'academies', a.id, 'members', a.parent)));
  await assertSucceeds(deleteDoc(doc(t, 'academies', a.id, 'members', a.student)));
});

test('classes and assignments: staff write, class members read', async () => {
  const a = await academy();
  const t = as(a.teacher), s = as(a.student), p = as(a.parent), o = as(a.outsider);
  const base = ['academies', a.id];
  await assertFails(setDoc(doc(s, ...base, 'classes', 'mine'), { name: 'x', grade: 4, teacherUid: a.student, createdAt: now() }));
  await assertSucceeds(getDoc(doc(s, ...base, 'classes', a.classId)));
  await assertFails(getDoc(doc(o, ...base, 'classes', a.classId)));
  await assertSucceeds(setDoc(doc(t, ...base, 'classes', 'other'), { name: '5학년', grade: 5, teacherUid: a.teacher, createdAt: now() }));
  await assertSucceeds(setDoc(doc(t, ...base, 'assignments', 'w1'), assignment(a)));
  await assertSucceeds(setDoc(doc(t, ...base, 'assignments', 'w2'), { ...assignment(a), classId: 'other' }));
  await assertFails(setDoc(doc(t, ...base, 'assignments', 'w3'), { ...assignment(a), classId: 'no-such-class' }));
  await assertFails(setDoc(doc(s, ...base, 'assignments', 'w4'), { ...assignment(a), createdBy: a.student }));
  await assertSucceeds(getDoc(doc(s, ...base, 'assignments', 'w1')));
  await assertSucceeds(getDoc(doc(p, ...base, 'assignments', 'w1')));
  await assertFails(getDoc(doc(s, ...base, 'assignments', 'w2')));
  await assertFails(getDoc(doc(o, ...base, 'assignments', 'w1')));
  await assertSucceeds(getDocs(query(collection(s, ...base, 'assignments'), where('classId', 'in', [a.classId]))));
  await assertFails(getDocs(collection(s, ...base, 'assignments')));
  await assertFails(updateDoc(doc(s, ...base, 'assignments', 'w1'), { resultsReleased: true }));
  await assertSucceeds(updateDoc(doc(t, ...base, 'assignments', 'w1'), { resultsReleased: true }));
  await assertFails(updateDoc(doc(t, ...base, 'assignments', 'w1'), { classId: 'other' }));
});

test('attempts: the learner works until submitting; staff only add feedback', async () => {
  const a = await academy();
  const t = as(a.teacher), s = as(a.student), p = as(a.parent), o = as(a.outsider);
  const base = ['academies', a.id];
  await setDoc(doc(t, ...base, 'classes', 'other'), { name: '5학년', grade: 5, teacherUid: a.teacher, createdAt: now() });
  await setDoc(doc(t, ...base, 'assignments', 'w1'), assignment(a));
  await setDoc(doc(t, ...base, 'assignments', 'w2'), { ...assignment(a), classId: 'other' });
  const mine = doc(s, ...base, 'attempts', `w1_${a.student}`);
  await assertFails(setDoc(doc(s, ...base, 'attempts', 'free-id'), attempt(a, 'w1')));
  await assertFails(setDoc(mine, attempt(a, 'w1', { status: 'submitted', score: 100, maxScore: 100, submittedAt: now() })));
  await assertFails(setDoc(mine, attempt(a, 'w1', { feedback: '참 잘했어요' })));
  await assertFails(setDoc(doc(s, ...base, 'attempts', `w2_${a.student}`), attempt(a, 'w2', { classId: 'other' })));
  await assertFails(setDoc(doc(p, ...base, 'attempts', `w1_${a.parent}`), attempt(a, 'w1', { studentUid: a.parent })));
  await assertFails(setDoc(doc(t, ...base, 'attempts', `w1_${a.student}`), attempt(a, 'w1')));
  await assertSucceeds(setDoc(mine, attempt(a, 'w1')));
  await assertSucceeds(updateDoc(mine, { answers: { q1: 2 }, updatedAt: now() }));
  await assertFails(updateDoc(mine, { feedback: '내가 씀', updatedAt: now() }));
  await assertFails(updateDoc(mine, { studentUid: a.outsider, updatedAt: now() }));
  await assertFails(updateDoc(mine, { status: 'submitted', updatedAt: now() }));
  await assertSucceeds(updateDoc(mine, { status: 'submitted', score: 8, maxScore: 10, submittedAt: now(), updatedAt: now() }));
  await assertFails(updateDoc(mine, { answers: { q1: 3 }, updatedAt: now() }));
  await assertFails(updateDoc(mine, { score: 10, updatedAt: now() }));
  await assertSucceeds(getDoc(mine));
  await assertSucceeds(getDoc(doc(p, ...base, 'attempts', `w1_${a.student}`)));
  await assertSucceeds(getDocs(collection(t, ...base, 'attempts')));
  await assertSucceeds(getDocs(query(collection(s, ...base, 'attempts'), where('studentUid', '==', a.student))));
  await assertFails(getDocs(collection(s, ...base, 'attempts')));
  await assertSucceeds(getDocs(query(collection(p, ...base, 'attempts'), where('studentUid', '==', a.student))));
  await assertFails(getDocs(query(collection(p, ...base, 'attempts'), where('studentUid', '==', a.outsider))));
  await assertSucceeds(getDocs(query(collection(t, ...base, 'attempts'), where('assignmentId', '==', 'w1'))));
  await assertFails(getDoc(doc(o, ...base, 'attempts', `w1_${a.student}`)));
  const teacherCopy = doc(t, ...base, 'attempts', `w1_${a.student}`);
  await assertFails(updateDoc(teacherCopy, { score: 0, updatedAt: now() }));
  await assertSucceeds(updateDoc(teacherCopy, { feedback: '근거를 잘 찾았어요.', updatedAt: now() }));
  await assertFails(deleteDoc(teacherCopy));
});

test('progress: private unless shared with an academy the learner belongs to', async () => {
  const a = await academy();
  const s = as(a.student), record = (academyId, body = '{}') => ({ academyId, body, updatedAt: now() });
  const solo = doc(s, 'users', a.student, 'progress', 'journey'), shared = doc(s, 'users', a.student, 'progress', 'reading');
  await assertSucceeds(setDoc(solo, record(null)));
  await assertSucceeds(setDoc(shared, record(a.id)));
  await assertFails(setDoc(shared, record('not-my-academy')));
  await assertFails(setDoc(shared, record(a.id, 'x'.repeat(500001))));
  await assertFails(setDoc(doc(as(a.outsider), 'users', a.student, 'progress', 'reading'), record(null)));
  await assertSucceeds(getDoc(doc(as(a.teacher), 'users', a.student, 'progress', 'reading')));
  await assertSucceeds(getDoc(doc(as(a.parent), 'users', a.student, 'progress', 'reading')));
  await assertFails(getDoc(doc(as(a.teacher), 'users', a.student, 'progress', 'journey')));
  await assertFails(getDoc(doc(as(a.outsider), 'users', a.student, 'progress', 'reading')));
  await assertSucceeds(getDocs(collection(s, 'users', a.student, 'progress')));
});

test('subscriptions: only a sample record, only your own', async () => {
  const uid = `u-${randomUUID()}`, db = as(uid);
  await assertFails(setDoc(doc(db, 'subscriptions', uid), { plan: 'basic', status: 'active', updatedAt: now() }));
  await assertFails(setDoc(doc(db, 'subscriptions', uid), { plan: 'gold', status: 'sample', updatedAt: now() }));
  await assertFails(setDoc(doc(db, 'subscriptions', 'other'), { plan: 'basic', status: 'sample', updatedAt: now() }));
  await assertSucceeds(setDoc(doc(db, 'subscriptions', uid), { plan: 'basic', status: 'sample', updatedAt: now() }));
  await assertSucceeds(getDoc(doc(db, 'subscriptions', uid)));
  await assertFails(getDoc(doc(as('other'), 'subscriptions', uid)));
});
