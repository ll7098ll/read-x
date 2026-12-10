import React, { useEffect, useState } from 'react';
import { Building2, ClipboardList, CreditCard, LogOut } from 'lucide-react';
import { ACCOUNT_ROLES, authMessage, useAuth, type AccountRole } from '../../store/useAuth';
import { useCoursewareStore } from '../../store/useCoursewareStore';
import { useAcademy } from '../../store/useAcademy';
import { AcademyPage } from './AcademyPage';
import { AssignmentsPage } from './AssignmentsPage';
import { BillingPage } from './BillingPage';
import { readExamRoute } from '../../services/examNavigation';
import { startCloudSync, stopCloudSync, useCloudSyncStatus } from '../../services/cloudSync';
import './firebase-auth.css';

const ACADEMY_HASH = '#/academy';
const atAcademy = () => window.location.hash === ACADEMY_HASH;
const BILLING_HASH = '#/billing';
const atBilling = () => window.location.hash === BILLING_HASH;
const ASSIGNMENTS_HASH = '#/assignments';
// The older exam screens need the local account server, so their links open the academy's exams instead.
const atAssignments = () => window.location.hash === ASSIGNMENTS_HASH || readExamRoute(window.location.hash).active;

const roleLabels: Record<AccountRole, string> = { student: '학생', parent: '보호자', teacher: '교사', director: '원장' };
const roleHints: Record<AccountRole, string> = {
  student: '읽기 수업을 듣고 기록을 남겨요.',
  parent: '자녀의 배움 기록을 확인해요.',
  teacher: '반을 만들고 수업과 평가를 배정해요.',
  director: '학원 전체 운영을 살펴봐요.',
};
const text = (data: FormData, key: string) => String(data.get(key) || '').trim();

function Shell({ children }: { children: React.ReactNode }) {
  return <div className="rx-app" data-brand="read-x-v3">
    <main id="main-content" className="rx-workspace ex-app">
      <div className="garden-account">
        <aside className="garden-account-art" aria-label="ReadX 배움 안내">
          <div><p className="garden-eyebrow">ReadX 배움터</p><h2>반가워요.<br/>생각이 자라는 시간에<br/>함께해요.</h2>
            <p>하나의 계정으로 읽기 수업부터<br/>배움의 기록까지 이어 갑니다.</p></div>
          <img src={`${import.meta.env.BASE_URL}brand/editorial/reading.webp`} width="1536" height="1024" alt=""/>
        </aside>
        {children}
      </div>
    </main>
  </div>;
}

/** Runs one auth request, keeping the form disabled and showing a translated failure. */
function useRequest() {
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  const run = async (action: () => Promise<void>) => {
    setBusy(true); setError('');
    try { await action(); return true; }
    catch (e) { setError(authMessage(e)); return false; }
    finally { setBusy(false); }
  };
  return { busy, error, run, clear: () => setError('') };
}

function SignInScreen() {
  const { signIn, signUp, signInWithGoogle, resetPassword } = useAuth();
  const [view, setView] = useState<'login' | 'signup' | 'reset'>('login');
  const [sent, setSent] = useState(false);
  const { busy, error, run, clear } = useRequest();
  const go = (next: typeof view) => { setView(next); setSent(false); clear(); };
  const heading = { login: '로그인', signup: '회원가입', reset: '비밀번호 재설정' }[view];
  return <Shell><section className="ex-card">
    <h1>{heading}</h1>
    <p>{view === 'reset' ? '가입한 이메일로 재설정 안내를 보냅니다.' : view === 'signup' ? '이메일과 비밀번호를 정한 뒤 역할을 고릅니다.' : 'ReadX 계정으로 로그인해 주세요.'}</p>
    {error && <p role="alert" className="ex-error">{error}</p>}
    {sent ? <p role="status" className="ex-success">가입된 이메일이라면 재설정 안내를 보냈습니다. 메일함을 확인해 주세요.</p> :
      <form onSubmit={e => {
        e.preventDefault();
        const data = new FormData(e.currentTarget), email = text(data, 'email'), password = String(data.get('password') || '');
        if (view === 'signup' && password !== String(data.get('confirm') || '')) { void run(async () => { throw { code: 'mismatch' }; }); return; }
        void run(async () => {
          if (view === 'reset') { await resetPassword(email); setSent(true); }
          else if (view === 'signup') await signUp(email, password);
          else await signIn(email, password);
        });
      }}>
        <fieldset disabled={busy}><div className="ex-fields">
          <label>이메일<input type="email" name="email" required maxLength={254} autoComplete="email" autoCapitalize="none"/></label>
          {view !== 'reset' && <label>비밀번호<input type="password" name="password" required minLength={8} maxLength={128} autoComplete={view === 'signup' ? 'new-password' : 'current-password'}/>
            {view === 'signup' && <small>8자 이상</small>}</label>}
          {view === 'signup' && <label>비밀번호 확인<input type="password" name="confirm" required minLength={8} maxLength={128} autoComplete="new-password"/></label>}
        </div>
        <button className="ex-primary" type="submit">{busy ? '확인 중…' : view === 'reset' ? '재설정 메일 보내기' : heading}</button></fieldset>
      </form>}
    {view !== 'reset' && <button type="button" className="fa-google" disabled={busy} onClick={() => void run(signInWithGoogle)}>Google 계정으로 계속하기</button>}
    <div className="ex-actions">
      {view !== 'login' && <button type="button" disabled={busy} onClick={() => go('login')}>로그인으로 돌아가기</button>}
      {view === 'login' && <button type="button" disabled={busy} onClick={() => go('signup')}>처음이에요 · 회원가입</button>}
      {view === 'login' && <button type="button" disabled={busy} onClick={() => go('reset')}>비밀번호를 잊었어요</button>}
    </div>
  </section></Shell>;
}

function ProfileScreen() {
  const { user, saveProfile, signOut } = useAuth();
  const [role, setRole] = useState<AccountRole>('student');
  const { busy, error, run } = useRequest();
  return <Shell><section className="ex-card">
    <h1>프로필 만들기</h1>
    <p>{user?.email} 계정에서 사용할 이름과 역할을 정해 주세요. 역할은 나중에 바꿀 수 없습니다.</p>
    {error && <p role="alert" className="ex-error">{error}</p>}
    <form onSubmit={e => {
      e.preventDefault();
      const data = new FormData(e.currentTarget);
      void run(() => saveProfile({ name: text(data, 'name'), role, grade: role === 'student' ? Number(data.get('grade')) : null, guardianConsent: data.get('guardian') === 'on' }));
    }}>
      <fieldset disabled={busy}>
        <div className="ex-fields"><label>이름<input name="name" required maxLength={40} defaultValue={user?.displayName || ''} autoComplete="name"/></label></div>
        <div className="fa-roles" role="radiogroup" aria-label="역할">
          {ACCOUNT_ROLES.map(r => <label key={r} data-selected={role === r}>
            <input type="radio" name="role" value={r} checked={role === r} onChange={() => setRole(r)}/>
            <strong>{roleLabels[r]}</strong><span>{roleHints[r]}</span>
          </label>)}
        </div>
        {role === 'student' && <>
          <div className="ex-fields"><label>학년<select name="grade" required defaultValue="">
            <option value="" disabled>학년 선택</option>
            {[1, 2, 3, 4, 5, 6].map(g => <option key={g} value={g}>초등 {g}학년</option>)}
          </select></label></div>
          <label className="ex-check fa-check"><input type="checkbox" name="guardian" required/>보호자(법정대리인)의 동의를 받았습니다.</label>
        </>}
        <label className="ex-check fa-check"><input type="checkbox" name="terms" required/>서비스 이용조건과 개인정보 처리방침에 동의합니다.</label>
        <button className="ex-primary" type="submit">{busy ? '저장 중…' : '시작하기'}</button>
      </fieldset>
    </form>
    <div className="ex-actions"><button type="button" disabled={busy} onClick={() => void signOut()}>다른 계정으로 로그인</button></div>
  </section></Shell>;
}

/** Shows the product only to a signed-in account with a profile, in that profile's role. */
export default function FirebaseAuthGate({ children }: { children: React.ReactNode }) {
  const { status, profile, error, retry, signOut } = useAuth();
  const uid = useAuth(s => s.user?.uid);
  const academy = useAcademy();
  const [academyRoute, setAcademyRoute] = useState(atAcademy);
  const [assignmentsRoute, setAssignmentsRoute] = useState(atAssignments);
  const [billingRoute, setBillingRoute] = useState(atBilling);
  useEffect(() => {
    const update = () => { setAcademyRoute(atAcademy()); setAssignmentsRoute(atAssignments()); setBillingRoute(atBilling()); };
    window.addEventListener('hashchange', update);
    window.addEventListener('popstate', update);
    return () => { window.removeEventListener('hashchange', update); window.removeEventListener('popstate', update); };
  }, []);
  useEffect(() => {
    // Membership belongs to one account; drop it before reading the next account's.
    useAcademy.getState().clear();
    if (status === 'ready' && uid) void useAcademy.getState().refresh();
  }, [status, uid]);
  // Learning screens wait for the account's records; showing them earlier could overwrite the cloud copy.
  const [records, setRecords] = useState<'loading' | 'ready' | 'error'>('loading');
  const [recordsTry, setRecordsTry] = useState(0);
  const sync = useCloudSyncStatus();
  useEffect(() => {
    if (status !== 'ready' || !uid) return;
    let current = true;
    setRecords('loading');
    startCloudSync(uid).then(() => { if (current) setRecords('ready'); }, () => { if (current) setRecords('error'); });
    return () => { current = false; void stopCloudSync(); };
  }, [status, uid, recordsTry]);
  const staff = profile?.role === 'teacher' || profile?.role === 'director';
  useEffect(() => {
    // Staff can do nothing useful until they have an academy, so start them there.
    if (status === 'ready' && staff && academy.status === 'ready' && !academy.membership && !atAcademy()) window.location.hash = ACADEMY_HASH;
  }, [status, staff, academy.status, academy.membership]);
  useEffect(() => {
    if (status !== 'ready' || !profile || academyRoute || records !== 'ready') return;
    // The demo role switcher must not move a real account into another role's screens.
    const apply = () => {
      const s = useCoursewareStore.getState();
      if (s.activeRole !== profile.role) s.setActiveRole(profile.role);
    };
    const s = useCoursewareStore.getState();
    if (profile.role === 'student' && profile.grade && s.activeGradeIdx !== profile.grade - 1) s.setActiveGradeIdx(profile.grade - 1);
    apply();
    return useCoursewareStore.subscribe(apply);
  }, [status, profile, academyRoute, records]);
  if (status === 'signedOut') return <SignInScreen/>;
  if (status === 'needsProfile') return <ProfileScreen/>;
  if (status !== 'ready' || !profile) return <Shell><section className="ex-card">
    {error ? <><h1>계정 정보를 불러오지 못했습니다</h1><p role="alert" className="ex-error">{error}</p>
      <div className="ex-actions"><button type="button" className="ex-primary" onClick={() => void retry()}>다시 시도</button><button type="button" onClick={() => void signOut()}>로그아웃</button></div></> :
      <p role="status">계정을 확인하고 있습니다…</p>}
  </section></Shell>;
  return <>
    <div className="fa-account no-print" aria-label="로그인한 계정">
      <span><strong>{profile.name}</strong> · {roleLabels[profile.role]}{profile.role === 'student' && profile.grade ? ` ${profile.grade}학년` : ''}</span>
      {records === 'ready' && sync.state !== 'idle' && <span className="fa-sync" data-state={sync.state} role="status" title={sync.message}>{sync.state === 'saved' ? '저장됨' : sync.state === 'saving' ? '저장 중…' : '저장 실패'}</span>}
      <a href={BILLING_HASH}><CreditCard size={14}/>요금제</a>
      <a href={ASSIGNMENTS_HASH}><ClipboardList size={14}/>시험</a>
      <a href={ACADEMY_HASH}><Building2 size={14}/>{academy.membership ? academy.membership.academy.name : academy.status === 'ready' ? '학원 연결하기' : '내 학원'}</a>
      <button type="button" onClick={() => void signOut()}><LogOut size={14}/>로그아웃</button>
    </div>
    {academyRoute ? <AcademyPage/> : assignmentsRoute ? <AssignmentsPage/> : billingRoute ? <BillingPage key={uid}/> : records === 'ready' ? children : <Shell><section className="ex-card">
      {records === 'error' ? <><h1>학습 기록을 불러오지 못했습니다</h1><p role="alert" className="ex-error">연결을 확인한 뒤 다시 시도해 주세요. 기록을 불러오기 전에는 학습 화면을 열지 않습니다.</p>
        <div className="ex-actions"><button type="button" className="ex-primary" onClick={() => setRecordsTry(n => n + 1)}>다시 시도</button></div></> :
        <p role="status">학습 기록을 불러오고 있습니다…</p>}
    </section></Shell>}
  </>;
}
