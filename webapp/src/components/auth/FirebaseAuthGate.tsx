import React, { useEffect, useMemo, useState } from 'react';
import { ACCOUNT_ROLES, authMessage, useAuth, type AccountRole } from '../../store/useAuth';
import { useCoursewareStore } from '../../store/useCoursewareStore';
import { useAcademy } from '../../store/useAcademy';
import { AcademyPage } from './AcademyPage';
import { AssignmentsPage } from './AssignmentsPage';
import { ReportsPage } from './ReportsPage';
import { BillingPage } from './BillingPage';
import { readExamRoute } from '../../services/examNavigation';
import { startCloudSync, stopCloudSync, useCloudSyncStatus } from '../../services/cloudSync';
import { Busy, Button, Card, Checkbox, Field, Notice, PublicShell, Select, TextInput } from '../../ui';
import { CloudAccountProvider, cloudPaths, cloudRoleLabels, type CloudAccount } from '../../next/cloudAccount';
import { useRoute } from '../../next/shell';
import { CloudLegal } from '../../next/CloudLegal';
import '../../next/account.css';
import '../../next/cloud.css';

/** 계정이 있어야 여는 주소의 첫 마디. 그 밖의 주소(첫 화면, 전체 기능, 디자인 안내)는 로그인 없이 본다. */
const accountAreas = ['login', 'student', 'parent', 'teacher', 'director', 'admin', 'academy', 'assignments', 'reports', 'billing'];
/** 로그인한 뒤에도 그대로 볼 수 있는 공개 화면. */
const openPages = ['features', 'brand', 'legal'];
/** 개인정보 처리방침·이용조건. 동의를 받기 전에 읽는 문서라 계정이 어떤 상태든 연다. */
const legalPath = '#/legal';

const roleHints: Record<AccountRole, string> = {
  student: '읽기 수업을 듣고 기록을 남겨요.',
  parent: '자녀의 배움 기록을 확인해요.',
  teacher: '반을 만들고 수업과 평가를 배정해요.',
  director: '학원 전체 운영을 살펴봐요.',
};
const text = (data: FormData, key: string) => String(data.get(key) || '').trim();

/** 로그인·프로필·불러오는 중처럼 메뉴 없이 카드 하나만 보여 주는 화면. */
function AuthCard({ title, lead, home, children }: { title?: string; lead?: React.ReactNode; home?: boolean; children: React.ReactNode }) {
  return <PublicShell narrow actions={home ? <a className="ui-btn ui-btn--ghost" href="#/">첫 화면으로</a> : undefined}>
    <Card className="ac-auth">
      {title && <div className="ac-auth__head"><h1>{title}</h1>{lead && <p>{lead}</p>}</div>}
      {children}
    </Card>
  </PublicShell>;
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
  return <AuthCard home title={heading}
    lead={view === 'reset' ? '가입한 이메일로 재설정 안내를 보냅니다.' : view === 'signup' ? '이메일과 비밀번호를 정한 뒤 역할을 고릅니다.' : 'ReadX 계정으로 로그인해 주세요.'}>
    {error && <Notice tone="danger">{error}</Notice>}
    {sent ? <Notice tone="ok" role="status">가입된 이메일이라면 재설정 안내를 보냈습니다. 메일함을 확인해 주세요.</Notice> :
      <form className="ui-form" onSubmit={e => {
        e.preventDefault();
        const data = new FormData(e.currentTarget), email = text(data, 'email'), password = String(data.get('password') || '');
        if (view === 'signup' && password !== String(data.get('confirm') || '')) { void run(async () => { throw { code: 'mismatch' }; }); return; }
        void run(async () => {
          if (view === 'reset') { await resetPassword(email); setSent(true); }
          else if (view === 'signup') await signUp(email, password);
          else await signIn(email, password);
        });
      }}>
        <fieldset className="ac-set" disabled={busy}>
          <Field label="이메일"><TextInput type="email" name="email" required maxLength={254} autoComplete="email" autoCapitalize="none"/></Field>
          {view !== 'reset' && <Field label="비밀번호" hint={view === 'signup' ? '8자 이상' : undefined}>
            <TextInput type="password" name="password" required minLength={8} maxLength={128} autoComplete={view === 'signup' ? 'new-password' : 'current-password'}/>
          </Field>}
          {view === 'signup' && <Field label="비밀번호 확인"><TextInput type="password" name="confirm" required minLength={8} maxLength={128} autoComplete="new-password"/></Field>}
          <Button type="submit" block>{busy ? '확인 중…' : view === 'reset' ? '재설정 메일 보내기' : heading}</Button>
        </fieldset>
      </form>}
    {view !== 'reset' && <Button variant="secondary" block disabled={busy} onClick={() => void run(signInWithGoogle)}>Google 계정으로 계속하기</Button>}
    <div className="ac-links">
      {view !== 'login' && <Button variant="ghost" disabled={busy} onClick={() => go('login')}>로그인으로 돌아가기</Button>}
      {view === 'login' && <Button variant="ghost" disabled={busy} onClick={() => go('signup')}>처음이에요 · 회원가입</Button>}
      {view === 'login' && <Button variant="ghost" disabled={busy} onClick={() => go('reset')}>비밀번호를 잊었어요</Button>}
    </div>
  </AuthCard>;
}

function ProfileScreen() {
  const { user, saveProfile, signOut } = useAuth();
  const [role, setRole] = useState<AccountRole>('student');
  const { busy, error, run } = useRequest();
  return <AuthCard title="프로필 만들기" lead={<>{user?.email} 계정에서 사용할 이름과 역할을 정해 주세요. 역할은 나중에 바꿀 수 없습니다.</>}>
    {error && <Notice tone="danger">{error}</Notice>}
    <form className="ui-form" onSubmit={e => {
      e.preventDefault();
      const data = new FormData(e.currentTarget);
      void run(() => saveProfile({ name: text(data, 'name'), role, grade: role === 'student' ? Number(data.get('grade')) : null, guardianConsent: data.get('guardian') === 'on' }));
    }}>
      <fieldset className="ac-set" disabled={busy}>
        <Field label="이름"><TextInput name="name" required maxLength={40} defaultValue={user?.displayName || ''} autoComplete="name"/></Field>
        <div className="cl-roles" role="radiogroup" aria-label="역할">
          {ACCOUNT_ROLES.map(r => <label key={r} data-selected={role === r}>
            <input type="radio" name="role" value={r} checked={role === r} onChange={() => setRole(r)}/>
            <strong>{cloudRoleLabels[r]}</strong><span>{roleHints[r]}</span>
          </label>)}
        </div>
        {role === 'student' && <>
          <Field label="학년"><Select name="grade" required defaultValue="">
            <option value="" disabled>학년 선택</option>
            {[1, 2, 3, 4, 5, 6].map(g => <option key={g} value={g}>초등 {g}학년</option>)}
          </Select></Field>
          <Checkbox name="guardian" required label="보호자(법정대리인)의 동의를 받았습니다."/>
        </>}
        {/* 새 창으로 열어 적던 이름과 역할이 지워지지 않게 한다. */}
        <Checkbox name="terms" required label={<>서비스 <a className="cl-doclink" href={legalPath} target="_blank" rel="noopener">이용조건과 개인정보 처리방침<span className="sr-only"> (새 창)</span></a>에 동의합니다.</>}/>
        <Button type="submit" block>{busy ? '저장 중…' : '시작하기'}</Button>
      </fieldset>
    </form>
    <div className="ac-links"><Button variant="ghost" disabled={busy} onClick={() => void signOut()}>다른 계정으로 로그인</Button></div>
  </AuthCard>;
}

/**
 * Firebase 빌드의 문지기. 첫 화면과 소개 화면은 누구에게나 보여 주고,
 * 학습·학원·시험 화면은 프로필을 만든 계정에게 그 계정의 역할로만 보여 준다.
 */
export default function FirebaseAuthGate({ children }: { children: React.ReactNode }) {
  const { status, profile, error, retry, signOut } = useAuth();
  const uid = useAuth(s => s.user?.uid);
  const academy = useAcademy();
  const route = useRoute();
  const hash = window.location.hash;
  const area = route.role;
  // The older exam screens need the local account server, so their links open the academy's exams instead.
  const assignmentsRoute = area === 'assignments' || readExamRoute(hash).active;
  const legalRoute = area === 'legal';
  const academyRoute = area === 'academy' && !assignmentsRoute;
  const billingRoute = area === 'billing' && !assignmentsRoute;
  const reportsRoute = area === 'reports' && !assignmentsRoute;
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
    if (status === 'ready' && staff && academy.status === 'ready' && !academy.membership && !legalRoute && window.location.hash !== cloudPaths.academy) window.location.hash = cloudPaths.academy;
  }, [status, staff, academy.status, academy.membership, legalRoute]);
  useEffect(() => {
    if (status !== 'ready' || profile?.role !== 'student' || !profile.grade || records !== 'ready') return;
    const s = useCoursewareStore.getState();
    if (s.activeGradeIdx !== profile.grade - 1) s.setActiveGradeIdx(profile.grade - 1);
  }, [status, profile, records]);

  const ready = status === 'ready' && !!profile;
  const cloudPage = assignmentsRoute || academyRoute || billingRoute || reportsRoute;
  const ownArea = ready && area === profile.role && !cloudPage;
  const openPage = openPages.includes(area);
  // A real account sees only its own role's screens; the public first page and other roles' addresses lead home.
  const elsewhere = ready && !cloudPage && !ownArea && !openPage;
  useEffect(() => {
    if (elsewhere && profile) window.location.replace(`#/${profile.role}`);
  }, [elsewhere, profile, hash]);

  const account = useMemo<CloudAccount | null>(() => ready ? {
    name: profile.name, role: profile.role, grade: profile.grade,
    academyName: academy.membership?.academy.name ?? null, academyReady: academy.status === 'ready',
    sync: records === 'ready' ? sync : null,
    signOut: () => { void signOut(); },
  } : null, [ready, profile, academy.membership, academy.status, records, sync, signOut]);

  if (legalRoute) return <CloudLegal back={status === 'needsProfile' ? { href: '#/', label: '프로필 만들기로' }
    : ready ? { href: `#/${profile.role}`, label: '내 화면으로' } : undefined}/>;
  if (status === 'signedOut') return accountAreas.includes(area) || readExamRoute(hash).active ? <SignInScreen/> : <>{children}</>;
  if (status === 'needsProfile') return <ProfileScreen/>;
  if (!ready || !account) return <AuthCard>
    {error ? <><div className="ac-auth__head"><h1>계정 정보를 불러오지 못했습니다</h1></div><Notice tone="danger">{error}</Notice>
      <div className="ui-form__actions"><Button onClick={() => void retry()}>다시 시도</Button><Button variant="ghost" onClick={() => void signOut()}>로그아웃</Button></div></> :
      <Busy label="계정을 확인하고 있습니다…"/>}
  </AuthCard>;
  return <CloudAccountProvider value={account}>
    {academyRoute ? <AcademyPage/> : assignmentsRoute ? <AssignmentsPage/> : reportsRoute ? <ReportsPage/> : billingRoute ? <BillingPage key={uid}/>
      : openPage ? children
      : elsewhere ? <AuthCard><Busy label="내 화면으로 이동하고 있습니다…"/></AuthCard>
      : records === 'ready' ? children
      : <AuthCard>
        {records === 'error' ? <><div className="ac-auth__head"><h1>학습 기록을 불러오지 못했습니다</h1></div>
          <Notice tone="danger">연결을 확인한 뒤 다시 시도해 주세요. 기록을 불러오기 전에는 학습 화면을 열지 않습니다.</Notice>
          <div className="ui-form__actions"><Button onClick={() => setRecordsTry(n => n + 1)}>다시 시도</Button><Button variant="ghost" onClick={() => void signOut()}>로그아웃</Button></div></> :
          <Busy label="학습 기록을 불러오고 있습니다…"/>}
      </AuthCard>}
  </CloudAccountProvider>;
}
