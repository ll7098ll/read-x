import { create } from 'zustand';
import {
  GoogleAuthProvider, createUserWithEmailAndPassword, onAuthStateChanged, sendPasswordResetEmail,
  signInWithEmailAndPassword, signInWithPopup, signOut, type User,
} from 'firebase/auth';
import { doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore';
import { auth, db } from '../services/firebase';
import { stopCloudSync } from '../services/cloudSync';

import type { AccountRole } from '../types/cloud';
export type { AccountRole };
export const ACCOUNT_ROLES: AccountRole[] = ['student', 'parent', 'teacher', 'director'];
export interface UserProfile { name: string; role: AccountRole; grade: number | null; email: string }
export interface ProfileInput { name: string; role: AccountRole; grade: number | null; guardianConsent: boolean }

type Status = 'loading' | 'signedOut' | 'needsProfile' | 'ready';
interface AuthState {
  status: Status; user: User | null; profile: UserProfile | null; error: string;
  signIn: (email: string, password: string) => Promise<void>;
  signUp: (email: string, password: string) => Promise<void>;
  signInWithGoogle: () => Promise<void>;
  resetPassword: (email: string) => Promise<void>;
  saveProfile: (input: ProfileInput) => Promise<void>;
  retry: () => Promise<void>;
  signOut: () => Promise<void>;
}

const messages: Record<string, string> = {
  'auth/invalid-credential': '이메일 또는 비밀번호가 맞지 않습니다.',
  'auth/wrong-password': '이메일 또는 비밀번호가 맞지 않습니다.',
  'auth/user-not-found': '이메일 또는 비밀번호가 맞지 않습니다.',
  'auth/invalid-email': '이메일 주소 형식을 확인해 주세요.',
  'auth/email-already-in-use': '이미 가입된 이메일입니다. 로그인해 주세요.',
  'auth/weak-password': '비밀번호는 8자 이상으로 정해 주세요.',
  'auth/too-many-requests': '시도가 너무 많습니다. 잠시 뒤 다시 시도해 주세요.',
  'auth/network-request-failed': '네트워크 연결을 확인해 주세요.',
  'auth/popup-blocked': '팝업이 차단되었습니다. 팝업을 허용한 뒤 다시 시도해 주세요.',
  'auth/operation-not-allowed': '이 로그인 방식이 아직 켜져 있지 않습니다.',
  'auth/user-disabled': '사용이 중지된 계정입니다.',
  'permission-denied': '저장 권한이 없습니다. 입력한 내용을 확인해 주세요.',
  mismatch: '비밀번호 확인이 일치하지 않습니다.',
  consent: '학생 계정은 보호자 동의가 필요합니다.',
  unavailable: '서버에 연결하지 못했습니다. 잠시 뒤 다시 시도해 주세요.',
};
/** Translates SDK failures; closing the Google popup is not an error. */
export const authMessage = (e: unknown) => {
  const code = (e as { code?: string })?.code || '';
  if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') return '';
  return messages[code] || '요청을 처리하지 못했습니다. 잠시 뒤 다시 시도해 주세요.';
};

const readProfile = async (user: User): Promise<UserProfile | null> => {
  const snapshot = await getDoc(doc(db, 'users', user.uid));
  const d = snapshot.data();
  if (!d || !ACCOUNT_ROLES.includes(d.role) || typeof d.name !== 'string') return null;
  return { name: d.name, role: d.role, grade: typeof d.grade === 'number' ? d.grade : null, email: user.email || '' };
};

export const useAuth = create<AuthState>()((set, get) => {
  const load = async (user: User) => {
    try {
      const profile = await readProfile(user);
      // A sign-out or account switch during the read must not publish this result.
      if (auth.currentUser?.uid !== user.uid) return;
      set({ user, profile, status: profile ? 'ready' : 'needsProfile', error: '' });
    } catch (e) {
      if (auth.currentUser?.uid !== user.uid) return;
      set({ user, profile: null, status: 'loading', error: authMessage(e) });
    }
  };
  onAuthStateChanged(auth, user => {
    if (!user) { set({ user: null, profile: null, status: 'signedOut', error: '' }); return; }
    set({ user, profile: null, status: 'loading', error: '' });
    void load(user);
  });
  return {
    status: 'loading', user: null, profile: null, error: '',
    signIn: async (email, password) => { await signInWithEmailAndPassword(auth, email, password); },
    signUp: async (email, password) => { await createUserWithEmailAndPassword(auth, email, password); },
    signInWithGoogle: async () => { await signInWithPopup(auth, new GoogleAuthProvider()); },
    resetPassword: email => sendPasswordResetEmail(auth, email),
    saveProfile: async input => {
      const user = get().user;
      if (!user) throw Object.assign(new Error(), { code: 'permission-denied' });
      const student = input.role === 'student';
      if (student && !input.guardianConsent) throw Object.assign(new Error(), { code: 'consent' });
      await setDoc(doc(db, 'users', user.uid), {
        name: input.name, role: input.role, grade: student ? input.grade : null,
        ...(student ? { guardianConsentAt: serverTimestamp() } : {}),
        termsAgreedAt: serverTimestamp(), createdAt: serverTimestamp(),
      });
      await load(user);
    },
    retry: async () => { const user = get().user; if (user) await load(user); },
    // Pending learning records are uploaded first; after sign-out the upload would be refused.
    signOut: async () => { await stopCloudSync(); await signOut(auth); },
  };
});
