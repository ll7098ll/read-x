import {RestoreAccountPanel} from './RestoreAccountPanel';
import { AnswerProgress } from './AnswerProgress';
import React, { useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, BookOpen, Check, CheckCircle2, ChevronDown, Clock3, Flag, GraduationCap, HeartHandshake, LayoutGrid, Printer, RefreshCw, ShieldCheck } from 'lucide-react';
import { examApi, examDemo } from '../../services/examApi';
import {useVisibleReportCheck} from '../../services/useVisibleReportCheck';
import { draftStore } from '../../services/draftCache';
import type { ExamDashboard, ExamDetail, ExamForm, ExamFollowup, ExamRole, ExamStatistics, ExamUser } from '../../types/exam';
import { Avatar, Busy, Button, Card, Checkbox, Chip, Dialog, Disclosure, Drawer, EmptyState, Field, FocusShell, IconButton, Meter, Notice, PageHeader, PublicShell, SampleMark, Segmented, Select, Stat, TableWrap, Tabs, TextArea, TextInput, bandOfGrade, cx, type ChipTone } from '../../ui';
import { SceneShelf } from '../../ui/art';
import { AccountShell } from '../../next/shell';
import '../../next/exam.css';
import { AccountForm, RosterForm } from './AccountForms';
import { IssuedActivationCodes, type ActivationInvite } from './IssuedActivationCodes';
import { NotificationInbox } from './NotificationInbox';
import { TeacherReviewQueue } from './TeacherReviewQueue';
import { ActivityAssistance } from './ActivityAssistance';
import { MfaPanel } from './MfaPanel';
import {ExamGradingPanel} from './ExamGradingPanel';
import {ExamSupportPanel,ReadingSupportReview} from './ExamSupportPanel';
import {ExamSchedulePanel} from './ExamSchedulePanel';
import {localDate,fromKst} from './examDate';
import {examConditionLabel} from '../../../shared/exam-support.mjs';
import {EvidenceReference,Passage} from './ExamPassageView';
import {RestrictedAccountPanel} from './RestrictedAccountPanel';
import {ExportPurposeFields,exportPurpose} from './ExportPurpose';
import { OverviewDashboard } from '../common/OverviewDashboard';
import { OrganizationPanel } from '../admin/OrganizationPanel';
import { PrivacyPanel } from '../admin/PrivacyPanel';
import { LearningPortal } from '../student/LearningPortal';
import { examPath, learningPath, isLearningRoute, managementPath, isManagementRoute, homePath, isHomeRoute, notificationPath, isNotificationsRoute,teacherReviewPath } from '../../services/examNavigation';

const examDuration = (seconds: number) => {
  const minutes = Math.floor(seconds / 60);
  const remainder = seconds % 60;
  if (!minutes) return remainder + '초';
  return remainder ? minutes + '분 ' + remainder + '초' : minutes + '분';
};
const date = (at?: number) => at ? new Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false }).format(at) : '—';
const outcomeLabels = {correct:'정답',wrong:'오답',unanswered:'미응답',excluded:'채점 제외'};
const outcomeTones: Record<string, ChipTone | undefined> = {correct:'ok',wrong:'danger',unanswered:'warn',excluded:undefined};
const roleNames = { teacher: '교사 수업실', student: '학생 시험실', parent: '학부모 리포트' };
const field = (data: FormData, key: string) => String(data.get(key) || '');
const status = (value: string) => value === 'in_progress' ? '응시 중' : value === 'auto_submitted' ? '시간 종료 제출' : '제출 완료';
const statusTone = (value: string): ChipTone => value === 'in_progress' ? 'action' : value === 'auto_submitted' ? 'warn' : 'ok';

function Quiet({ children }: { children: React.ReactNode }) { return <p className="xm-quiet">{children}</p>; }
function ErrorMessage({ message }: { message: string }) { return message ? <Notice tone="danger">{message}</Notice> : null; }
type ExamSession = { user: ExamUser | null; setupRequired: boolean; auth?: { stage: string }; commissioning?: boolean };
type CommissionStatus = { databaseId: string; policyVersion: string | null; policySha256: string | null; forms: Pick<ExamForm,'id'|'grade'|'title'|'version'>[] };
export function ExamPortal({ requestedRole = null }: { requestedRole?: ExamRole | null }) {
  const [session, setSession] = useState<ExamSession | null>(null);
  const [commissionStatus, setCommissionStatus] = useState<CommissionStatus | null>(null);
  const [dashboard, setDashboard] = useState<ExamDashboard | null>(null);
  const [detail, setDetail] = useState<ExamDetail | null>(null);
  const [error, setError] = useState(''), [busy, setBusy] = useState(false), [message, setMessage] = useState('');
  const [ready, setReady] = useState(false);
  const refresh = async () => { const d = await examApi<ExamDashboard>('/dashboard'); setDashboard(d); setSession({ user: d.user, setupRequired: false }); return d; };
  const init = async () => {
    try {
      const s = await examApi<ExamSession>('/session');
      setSession(s);
      const authenticated=s.user&&!s.user.processingRestricted&&!s.user.restoreCredentialHold&&(!s.auth||s.auth.stage==='full');
      if(s.commissioning) {
        setDashboard(null);
        setCommissionStatus(authenticated ? await examApi<CommissionStatus>('/commission/status') : null);
      } else if(authenticated) await refresh();
      else setDashboard(null);
      setError('');
    }
    /* 더 새로운 세션 확인에 밀려 취소된 요청은 그 새 요청이 화면을 채우므로 오류로 띄우지 않는다. */
    catch (e) { if (!e.stale) setError(e.message); } finally { setReady(true); }
  };
  useEffect(() => { init(); }, []);
  useEffect(()=>{const cleared=()=>{setSession(current=>({user:null,setupRequired:false,commissioning:current?.commissioning}));setCommissionStatus(null);setDashboard(null);setDetail(null);};window.addEventListener('readx-private-session-cleared',cleared);return()=>window.removeEventListener('readx-private-session-cleared',cleared);},[]);
  useEffect(()=>{const required=()=>{setDetail(null);void init();};window.addEventListener('readx-mfa-required',required);window.addEventListener('readx-processing-changed',required);window.addEventListener('readx-restore-required',required);return()=>{window.removeEventListener('readx-mfa-required',required);window.removeEventListener('readx-processing-changed',required);window.removeEventListener('readx-restore-required',required);};},[]);
  const mfaGate=!!session?.user&&!session.user.restoreCredentialHold&&!!session.auth&&session.auth.stage!=='full';
  useEffect(() => {
    if (!session?.user || session.commissioning || session.user.processingRestricted || session.user.restoreCredentialHold || detail || mfaGate) return;
    const timer = setInterval(() => { refresh().catch(e => { setError(e.message); if (e.status === 401) { setSession({ user: null, setupRequired: false }); setDashboard(null); } }); }, 15000);
    return () => clearInterval(timer);
  }, [session?.user?.id, session?.commissioning, !!detail,mfaGate,session?.user?.processingRestricted]);
  useEffect(()=>{if(examDemo||!session?.user||mfaGate)return;const timer=setInterval(()=>{void examApi('/session').then(s=>{if(!s.user||!!s.user.processingRestricted!==!!session.user.processingRestricted||!!s.user.restoreCredentialHold!==!!session.user.restoreCredentialHold||JSON.stringify(s.user.childIds)!==JSON.stringify(session.user.childIds)){setDetail(null);setDashboard(null);setSession(s);if(s.user&&!s.user.processingRestricted)void init();}}).catch(e=>setError(e.message));},15000);return()=>clearInterval(timer);},[session?.user?.id,session?.user?.processingRestricted,session?.user?.restoreCredentialHold,JSON.stringify(session?.user?.childIds),mfaGate]);
  const run = async (action: () => Promise<unknown>) => {
    if (busy) return; setBusy(true); setError(''); setMessage('');
    try { await action(); } catch (e) {
      if (['EXAM_SCHEDULE_CHANGED', 'EXAM_ASSIGNMENT_REMOVED', 'EXAM_PUBLICATION_CHANGED'].includes(e.code)) {
        await refresh().catch(() => {});
      }
      setError(e.message);
      if (e.status === 401) { setSession(current=>({user:null,setupRequired:false,commissioning:current?.commissioning})); setDashboard(null); setDetail(null); }
    } finally { setBusy(false); }
  };
  const resultRequestEpoch=useRef(0);
  const open = async (id: string, questionId?: string, checkedAnswers?: Record<string, number | null>) => {
    const epoch=resultRequestEpoch.current;
    try {
      const result = await examApi<ExamDetail>(`/attempts/${id}`);
      const localUnconfirmed=result.attempt.status!=='in_progress'&&checkedAnswers
        ?Object.keys(checkedAnswers).filter(question=>(result.attempt.answers?.[question]??null)!==checkedAnswers[question]):undefined;
      if(epoch===resultRequestEpoch.current){
        setDetail({...result,initialQuestionId:questionId,localUnconfirmed});
        window.scrollTo(0,0);
      }
      return result;
    } catch (e) {
      if(epoch===resultRequestEpoch.current&&(e.status===403||e.status===404))setDetail(current=>current?.attempt.id===id?null:current);
      throw e;
    }
  };
  const user = session?.user;
  const openedAttemptId = detail?.attempt.id;
  const viewingResult = !!detail && detail.attempt.status !== 'in_progress';
  const homeMode = !examDemo && isHomeRoute(window.location.hash);
  const [hashPath,query]=window.location.hash.split('?');
  const recordId = /\/(?:exams|classes)\/([a-z0-9-]+)$/i.exec(hashPath)?.[1] || '';
  const routeQuery=new URLSearchParams(query);
  const requestedAssignment=routeQuery.get('assignment')??'';
  const initialAssignmentId=user?.role==='student'&&!recordId&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(requestedAssignment)?requestedAssignment:'';
  const showAssistance = routeQuery.get('help')==='1';
  const managementMode = !examDemo && isManagementRoute(window.location.hash);
  const learningMode = !examDemo && isLearningRoute(window.location.hash);
  const noticesMode = !examDemo && isNotificationsRoute(window.location.hash) && user?.role!=='teacher';
  const reviewMode = !examDemo && user?.role==='teacher' && window.location.hash===teacherReviewPath;
  const checkResult=!examDemo&&user&&user.role!=='teacher'&&openedAttemptId&&viewingResult&&!mfaGate&&
    !user.processingRestricted&&!user.restoreCredentialHold&&!session?.commissioning&&
    !learningMode&&!noticesMode&&!homeMode&&!managementMode;
  const showResult=useVisibleReportCheck(checkResult?user.id+':'+openedAttemptId:null,{
    load:()=>examApi<ExamDetail>('/attempts/'+openedAttemptId),
    onCurrent:result=>setDetail(current=>current?.attempt.id===openedAttemptId&&(!busy||!result.report)
      ?{...result,initialQuestionId:current.initialQuestionId,localUnconfirmed:current.localUnconfirmed}:current),
    onUnavailable:reason=>{
      resultRequestEpoch.current++;
      setDetail(current=>current?.attempt.id===openedAttemptId?null:current);
      setError(reason==='access'?'현재 공개된 결과를 확인할 수 없습니다.':'연결을 확인한 뒤 모의고사 결과를 다시 열어 주세요.');
      void refresh().catch(()=>{});
    }
  });
  const examList = !examDemo && !homeMode && !managementMode && !learningMode && !noticesMode && !reviewMode && !recordId;
  const wasExamList = useRef(examList);
  useEffect(() => {
    const entered = examList && !wasExamList.current;
    wasExamList.current = examList;
    if(entered && user && user.role!=='teacher' && !user.processingRestricted && !user.restoreCredentialHold && !mfaGate){
      void refresh().catch(e=>setError(e.message));
    }
  }, [examList,user?.id,user?.role,user?.processingRestricted,user?.restoreCredentialHold,mfaGate]);
  useEffect(() => {
    if(session?.commissioning||!user)return;
    const path=homeMode?homePath(user.role):managementMode?managementPath(user.role):learningMode?learningPath(user.role):noticesMode?notificationPath(user.role):reviewMode?teacherReviewPath:examPath(user.role);
    if(hashPath!==path&&!hashPath.startsWith(path+'/')){
      window.history.replaceState(null,'',path);
      window.dispatchEvent(new Event('hashchange'));
    }
  }, [user?.role, requestedRole, session?.commissioning, learningMode, managementMode, homeMode, noticesMode,reviewMode,hashPath]);
  useEffect(()=>{if(noticesMode||reviewMode)setDetail(null);},[noticesMode,reviewMode]);
  useEffect(() => { const previous=document.title; document.title=session?.commissioning?'Read X · 운영 전 설정':homeMode?'Read X · 배움 기록':learningMode?'Read X · 읽기 수업':managementMode?'Read X · 학원 운영':noticesMode?'Read X · 알림':reviewMode?'Read X · 검토할 기록':'Read X · 모의고사 센터'; return ()=>{document.title=previous;}; },[session?.commissioning,homeMode,learningMode,managementMode,noticesMode,reviewMode]);
  useEffect(()=>{if(user && !session?.commissioning && !user.processingRestricted && !mfaGate && recordId && !homeMode && !learningMode && !managementMode) void run(()=>open(recordId));},[recordId,user?.id,session?.commissioning,homeMode,learningMode,managementMode,mfaGate]);
  const reading = user?.role === 'student' && detail?.attempt.status === 'in_progress';
  const [helpSlot, setHelpSlot] = useState<HTMLElement | null>(null);
  const alerts = <>{error && <Notice tone="danger">{error}</Notice>}{message && <Notice tone="ok" role="status">{message}</Notice>}</>;
  if(session?.commissioning) return <PublicShell narrow actions={user&&<Button variant="secondary" disabled={busy} onClick={()=>run(async()=>{await examApi('/logout',{});await init();})}>로그아웃</Button>}>
    <div className="xm-page">
      <PageHeader title="운영 전 설정" sub="첫 운영자 계정의 추가 인증을 설정하고 개인정보 안내문과 등록 시험지를 확인하세요."/>
      {alerts}
      {!user ? <AccountForm setup={false} commissioning busy={busy} onSubmit={body=>run(async()=>{await examApi('/login',body);await init();})}/>
        : mfaGate ? <MfaPanel user={user} onChanged={init} gate/> : <>
          <PrivacyPanel user={user} people={[]} onChanged={init} commissioning/>
          <Card title="운영 준비 정보">{commissionStatus ? <>
            <dl className="xm-facts-list">
              <div><dt>운영 자료 저장소 식별자</dt><dd><code>{commissionStatus.databaseId}</code></dd></div>
              <div><dt>개인정보 안내문</dt><dd>{commissionStatus.policyVersion ? `${commissionStatus.policyVersion} 게시 완료` : '게시 대기'}</dd></div>
              {commissionStatus.policySha256&&<div><dt>게시된 안내문 확인값</dt><dd><code>{commissionStatus.policySha256}</code></dd></div>}
            </dl>
            <h3 className="xm-h">등록 시험지</h3>
            {commissionStatus.forms.length ? <ul className="xm-bullets">{commissionStatus.forms.map(form=><li key={form.id}>초등 {form.grade}학년 · {form.title} ({form.version})</li>)}</ul> : <Quiet>현재 등록된 시험지가 없습니다. 검토·승인된 카탈로그를 서버에 연결한 뒤 다시 시작해 주세요.</Quiet>}
          </> : <Busy label="등록 상태를 확인하고 있습니다."/>}</Card>
        </>}
    </div>
  </PublicShell>;
  const logout = () => run(async () => { await examApi('/logout', {}); setSession({ user: null, setupRequired: false }); setDashboard(null); setDetail(null); });
  const overview = () => run(async () => { if (learningMode || managementMode || homeMode || noticesMode || reviewMode) window.location.hash = examPath(user.role); setDetail(null); if (user) await refresh(); });
  const demoBar = examDemo && <Notice tone="sample" className="no-print" title="계정 없이 모의고사 체험"
    action={<nav className="xm-roles" aria-label="모의고사 체험 역할">{(['student', 'teacher', 'parent'] as ExamRole[]).map(role => <a key={role} href={examPath(role)} aria-current={(user?.role || requestedRole || 'student') === role ? 'page' : undefined}>{role === 'student' ? '학생' : role === 'teacher' ? '교사' : '학부모'}</a>)}</nav>}>
    답안은 이 브라우저에 저장됩니다. 제출하면 결과가 바로 열려요.
  </Notice>;
  if (!ready) return <main id="main-content" className="xm-boot" tabIndex={-1}>{alerts}<Busy label="모의고사 센터를 여는 중입니다."/></main>;
  /* 로그인 전이거나 계정 확인이 남은 동안에는 메뉴가 없는 좁은 화면만 보여 준다. */
  if (!session || !user || user.restoreCredentialHold || mfaGate || user.processingRestricted) return <PublicShell narrow
    actions={user ? <><span className="xm-who">{user.name}</span><Button variant="secondary" disabled={busy} onClick={logout}>로그아웃</Button></> : <a className="ui-btn ui-btn--ghost" href="#/features">전체 기능</a>}>
    <div className="xm-page xm-gate" data-wide={user?.processingRestricted && !user.restoreCredentialHold && !mfaGate ? '' : undefined}>
      {demoBar}
      {alerts}
      {!session || !user ? <AccountForm setup={!!session?.setupRequired} busy={busy} onSubmit={(body) => run(async () => { await examApi(session?.setupRequired ? "/setup" : "/login", body); await init(); })}/> : user.restoreCredentialHold ? <RestoreAccountPanel user={user} onChanged={init}/> : mfaGate ? <MfaPanel user={user} onChanged={init} gate="page"/> : <RestrictedAccountPanel user={user} onChanged={init}/>}
    </div>
  </PublicShell>;
  const inDetail = !!dashboard && !reviewMode && !noticesMode && !homeMode && !managementMode && !learningMode && !!detail;
  const playing = inDetail && user.role === 'student' && detail.attempt.status === 'in_progress';
  const back = () => run(async () => { setDetail(null); await refresh(); });
  const method = <p className="xm-foot">모의고사 점수는 해당 회차에서 확인한 수행을 보여 줍니다.</p>;
  return <>
    {/* 도움 요청의 상태는 응시 화면과 결과 화면 사이에서도 이어지도록 틀 바깥의 같은 자리에 둔다. 버튼만 각 화면의 자리에 그린다. */}
    {inDetail&&!examDemo&&user.role==='student'&&<ActivityAssistance key={'help:'+detail.attempt.id} kind="exam" recordId={detail.attempt.id}
      active={detail.attempt.status==='in_progress'} openOnLoad={showAssistance} slot={helpSlot}/>}
    {playing ? <ExamPlayer key={detail.attempt.id} detail={detail} user={user} readServer={choices => open(detail.attempt.id,undefined,choices)}
        onExit={back} helpRef={setHelpSlot} notice={alerts}/>
      : <AccountShell user={user || null} role={requestedRole} busy={busy} demo={examDemo} onLogout={logout} onOverview={overview}>
        {demoBar}
        {alerts}
        {!examDemo&&user.role==='parent'&&!managementMode&&!inDetail&&<Notice className="no-print" action={<a className="ui-btn ui-btn--soft" href={managementPath('parent')}>계정 설정 열기</a>}>
          보호자 확인·동의와 연결 자녀 관리는 계정 설정에서 해요. 안내문 확인, 동의 선택, 철회를 진행할 수 있습니다.
        </Notice>}
        {!dashboard ? <Busy label="학급 정보를 불러오는 중입니다."/> : reviewMode ? <TeacherReviewQueue key={user.id}/> : noticesMode ? <NotificationInbox key={user.id}/> : homeMode ? <OverviewDashboard user={user}/> : managementMode ? <OrganizationPanel user={user} onChanged={init}/> : learningMode ? <LearningPortal key={user.id} user={user} users={dashboard.users} classes={dashboard.classes || []} initialRunId={recordId} initialAssignmentId={initialAssignmentId} showAssistance={showAssistance}/> : detail ? <>
            <div className="xm-toprow no-print"><Button variant="ghost" onClick={back}><ArrowLeft size={18} aria-hidden="true"/>모의고사 목록</Button><span className="xm-slot" ref={setHelpSlot}/></div>
            {!showResult&&<Busy label="모의고사 결과의 공개 상태를 확인하고 있어요."/>}
            <div className="xm-page" hidden={!showResult}>
              <ResultView key={detail.attempt.id+':'+!!detail.report} detail={detail} role={user.role} busy={busy}
                onAction={action=>run(async()=>{await action();await open(detail.attempt.id);await refresh();})}/>
            </div>
            {method}
          </> : <>
            <PageHeader title={user.role === 'teacher' ? '모의고사' : user.role === 'parent' ? '모의고사 리포트' : `${user.name}의 모의고사`}
              sub={`${user.className} · ${user.role === 'teacher' ? '시험 배정부터 문항 분석, 후속 지도까지 이어서 살펴요.' : user.role === 'parent' ? '아이가 제출한 결과와 다음 학습을 확인해요.' : '차분히 읽고, 생각하고, 나의 답을 남겨 보세요.'}`}
              aside={<><Chip><ShieldCheck size={14} aria-hidden="true"/>답안 자동 저장</Chip><Button variant="secondary" className="no-print" disabled={busy} onClick={() => run(async () => { await refresh(); setMessage('최신 기록을 불러왔습니다.'); })}><RefreshCw size={18} aria-hidden="true"/>새로고침</Button></>}/>
            {user.role === 'teacher' ? <TeacherDashboard dashboard={dashboard} busy={busy} onOpen={id => run(() => open(id))} onAction={action => run(async () => { await action(); await refresh(); })}/> :
              <LearnerDashboard dashboard={dashboard} busy={busy} onOpen={(id, questionId) => run(() => open(id, questionId))} onStart={(id,scheduleRevision=0) => run(async () => { const a = await examApi(`/assignments/${id}/start`, {scheduleRevision}); await open(a.attempt.id); await refresh(); })}/>}
            {method}
          </>}
      </AccountShell>}
  </>;
}

function TeacherDashboard({ dashboard: d, busy, onAction, onOpen }: { dashboard: ExamDashboard; busy: boolean; onAction: (a: () => Promise<void>) => void; onOpen: (id: string) => void }) {
  const [tab, setTab] = useState(d.assignments.length ? 'status' : 'exams'), [selected, setSelected] = useState<string[]>([]);
  const [invites,setInvites]=useState<ActivationInvite[]>([]);
  const [stats, setStats] = useState<ExamStatistics | null>(null), [statsId, setStatsId] = useState('');
  const [preview, setPreview] = useState<ExamForm | null>(null);
  const forms = d.forms ?? [d.form];
  const grades = [...new Set(forms.map(form=>form.grade))].sort((left,right)=>left-right);
  const [formId, setFormId] = useState(forms[0]?.id ?? '');
  const form = forms.find(item => item.id === formId);
  const currentPreview = preview?.id === form?.id && preview?.version === form?.version && preview?.contentHash === form?.contentHash ? preview : null;
  const [classId,setClassId] = useState(d.classes?.find(c=>c.active)?.id || '');
  const roster = d.users.filter(u => u.role === 'student' && (!classId || u.classId===classId));
  const pupils = roster.filter(u => u.active!==false && (!u.studentStatus || u.studentStatus==='enrolled') && (!u.validUntil || u.validUntil>d.serverNow) && (!u.consentStatus || ['granted','synthetic'].includes(u.consentStatus)));
  const name = (id: string) => d.users.find(u => u.id === id)?.name || '학생';
  const submitted = d.attempts.filter(a => a.status !== 'in_progress');
  const scheduled=d.assignments.filter(assignment=>!assignment.cancelledAt);
  const loadStats = (id: string, condition?:string) => onAction(async () => {
    if(!id){setStats(null);setStatsId('');return;}
    const query=condition?'?condition='+encodeURIComponent(condition):'';
    setStats(await examApi(`/assignments/${id}/statistics${query}`));
    setStatsId(id);
  });
  const changeTab = (key: string) => { if (busy) return; if(key!==tab)setInvites([]);setTab(key); setPreview(null); };
  return <>
    {!!d.classes?.length && <div className="xm-bar"><Field label="현재 반"><Select value={classId} onChange={e=>{setClassId(e.target.value);setSelected([]);setInvites([]);}}>{d.classes.filter(c=>c.active).map(c=><option value={c.id} key={c.id}>{c.name}</option>)}</Select></Field></div>}
    <div className="ui-stats">
      <Stat value={<>{pupils.length}<small>명</small></>} label="우리 반 학생"/>
      <Stat value={<>{scheduled.length}<small>회</small></>} label="배정 회차"/>
      <Stat value={<>{submitted.length}<small>건</small></>} label="제출된 응시"/>
      <Stat value={<>{submitted.filter(a => !a.parentPublishedAt).length}<small>건</small></>} label="보호자 공개 대기"/>
    </div>
    <div className="no-print"><Tabs label="교사 모의고사 메뉴" value={tab} onChange={changeTab} options={[
      { value: 'status', label: '응시 현황', count: d.assignments.length },
      { value: 'exams', label: '시험 배정' },
      { value: 'roster', label: '학생·보호자' },
      { value: 'analysis', label: '문항 분석' },
    ]}/></div>
    {tab === 'roster' && <Card>
      <h2 className="ui-section-title">학생과 보호자</h2>
      {!examDemo && <RosterForm key={`${roster.length}-${classId}`} classes={d.classes} initialClassId={classId} busy={busy} onSubmit={body => onAction(async () => {
        const result=await examApi<{invites?:ActivationInvite[]}>('/roster',body);
        setInvites(result.invites??[]);
      })}/>}
      <IssuedActivationCodes invites={invites} onClose={()=>setInvites([])}/>
      {roster.length ? <ul className="xm-people">{roster.map(p => <li key={p.id}><Avatar name={p.name} size="sm"/><span><b>{p.name}</b><small>보호자 · {d.users.filter(u => u.role === 'parent' && u.childIds.includes(p.id)).map(u => u.name).join(', ')||'확인·동의 대기'}</small></span>{p.onboardingPending&&<Chip tone="warn">첫 비밀번호 설정 대기</Chip>}</li>)}</ul>
        : <Quiet>이 반에 등록된 학생이 아직 없어요.</Quiet>}
    </Card>}
    {tab === 'exams' && <Card>
      <header className="xm-sec"><h2 className="ui-section-title">시험 배정</h2>{form && <Button variant="secondary" disabled={busy} onClick={() => { if (currentPreview) { setPreview(null); return; } onAction(async () => { const result = await examApi('/forms/' + form.id); setPreview(result.form); }); }}><BookOpen size={18} aria-hidden="true"/>시험지·해설 검토</Button>}</header>
      {forms.length ? <Field label="시험지"><Select value={form?.id ?? ''} onChange={e => { setFormId(e.target.value); setPreview(null); }}>
        <option value="">시험지 선택</option>
        {grades.map(grade=><optgroup key={grade} label={`초등 ${grade}학년`}>
          {forms.filter(item=>item.grade===grade).map(item=><option key={item.id} value={item.id}>{item.title} · {item.count}문항</option>)}
        </optgroup>)}
      </Select></Field> : <Quiet>배정 가능한 시험지가 없습니다. 검토한 시험지를 등록하면 여기에 표시됩니다.</Quiet>}
      <Dialog open={!!currentPreview} size="wide" title="시험지·해설 검토" onClose={() => setPreview(null)}>
        {currentPreview && <div className="xm-preview">{currentPreview.passages.map(p => <section key={p.id}><Passage passage={p}/>{p.questions.map((q: any) => <div className="xm-preview__q" key={q.id}><h3>{q.number}. {q.prompt}</h3>{q.scenario && <div className="xm-scenario"><b>보기</b><p>{q.scenario}</p></div>}<ol>{q.options.map((o, i) => <li key={i} data-answer={i === q.answer ? '' : undefined}><p><span className="xm-no" aria-hidden="true">{i + 1}</span><span>{o}</span>{i === q.answer && <Chip tone="ok"><Check size={14} aria-hidden="true"/>정답</Chip>}</p><small>{q.reasons[i]}</small></li>)}</ol><p className="xm-preview__why">{q.explanation}</p></div>)}</section>)}</div>}
      </Dialog>
      {form && <form className="ui-form" key={form.id + ':' + form.version} onSubmit={e => { e.preventDefault(); const f = new FormData(e.currentTarget); onAction(async () => { await examApi('/assignments', { title: field(f, 'title'), formId: form.id, formVersion: form.version, formHash: form.contentHash, classId: classId || undefined, opensAt: fromKst(field(f, 'opens')), closesAt: fromKst(field(f, 'closes')), studentIds: selected }); setSelected([]); setTab('status'); }); }}>
        <div className="ui-form__row"><Field label="회차 이름"><TextInput name="title" defaultValue={form.title} required maxLength={100}/></Field><Field label="응시 시작 (한국 시간)"><TextInput name="opens" type="datetime-local" defaultValue={localDate(d.serverNow - 60000)} required/></Field><Field label="응시 마감 (한국 시간)"><TextInput name="closes" type="datetime-local" defaultValue={localDate(d.serverNow + 7 * 86400000)} required/></Field></div>
        <fieldset className="xm-fieldset"><legend className="ui-field__label">배정 학생 <span className="num">{selected.length}명</span></legend>{pupils.length ? <><Checkbox label="전체 선택" checked={selected.length === pupils.length} onChange={e => setSelected(e.target.checked ? pupils.map(p => p.id) : [])}/><div className="xm-checks">{pupils.map(p => <Checkbox key={p.id} label={p.name} checked={selected.includes(p.id)} onChange={e => setSelected(e.target.checked ? [...selected, p.id] : selected.filter(id => id !== p.id))}/>)}</div></> : <Quiet>학생·보호자 메뉴에서 학생을 먼저 등록해 주세요.</Quiet>}</fieldset>
        <p className="xm-quiet">{form.count}문항 · {examDuration(form.durationSec)} · 버전 {form.version}. {form.editorialNotice}</p>
        <div className="ui-form__actions"><Button type="submit" disabled={busy || !selected.length}>선택한 학생에게 시험 배정<ArrowRight size={18} aria-hidden="true"/></Button></div>
      </form>}
    </Card>}
    {tab === 'status' && <>
      {!d.assignments.length && <EmptyState art={<SceneShelf/>} title="아직 배정한 시험이 없어요" action={<Button variant="soft" onClick={() => changeTab('exams')}>시험 배정하기</Button>}>학생을 선택하고 첫 시험을 배정해 주세요.</EmptyState>}
      {d.assignments.map(a => <Card key={a.id}>
        <header className="xm-sec"><div><h2 className="ui-section-title">{a.title}</h2><p className="xm-quiet num">{a.cancelledAt?`취소 시간 ${date(a.cancelledAt)}`:`${date(a.opensAt)} ~ ${date(a.closesAt)} · ${a.studentIds.length}명`}</p></div><Chip tone={a.cancelledAt ? 'danger' : a.studentPublishedAt ? 'ok' : undefined}>{a.cancelledAt?'배정 취소':a.studentPublishedAt ? '학생 결과 공개' : '결과 비공개'}</Chip></header>
        {!a.cancelledAt&&<>
        {a.canChangeSchedule&&<ExamSchedulePanel key={a.id+':'+a.scheduleRevision} assignment={a} classes={d.classes??[]}
          students={d.users} forms={forms} at={d.serverNow} busy={busy} onAction={onAction}/>}
        <TableWrap label={`${a.title} 응시 현황`}><table className="ui-table"><thead><tr><th scope="col">학생</th><th scope="col">상태</th><th scope="col">저장 답안</th><th scope="col">최근 저장</th><th scope="col">보호자</th><th scope="col">결과</th></tr></thead><tbody>{a.studentIds.map(id => { const attempt = d.attempts.find(v => v.assignmentId === a.id && v.studentId === id); const enrollmentEnded=a.endedEnrollmentStudentIds?.includes(id); return <tr key={id}><th scope="row" className="xm-rowhead">{name(id)}{!attempt&&!enrollmentEnded&&a.supportPlans?.filter(plan=>plan.studentId===id&&(plan.extraMinutes||plan.readAloud)).map(plan=><small key={id}>{plan.extraMinutes>0?`추가 ${plan.extraMinutes}분`:''}{plan.extraMinutes>0&&plan.readAloud?' · ':''}{plan.readAloud?'지문 읽기 승인':''}</small>)}</th><td>{attempt ? <Chip tone={statusTone(attempt.status)}>{status(attempt.status)}</Chip> : <Chip>{enrollmentEnded ? '재원 변경 · 시작 종료' : a.closedAt ? '미응시 · 종료' : '미응시'}</Chip>}</td><td className="num">{attempt ? `${attempt.answered}/${a.count}` : '—'}</td><td className="num">{date(attempt?.lastSavedAt)}</td><td>{attempt?.parentPublishedAt ? '공개' : '비공개'}</td><td>{attempt && <Button variant="soft" disabled={busy} onClick={() => onOpen(attempt.id)}>{attempt.status === 'in_progress' ? '진행 보기' : '개인 리포트'}</Button>}</td></tr>; })}</tbody></table></TableWrap>
        {!examDemo && d.user.isOwner && !a.closedAt && a.closesAt>d.serverNow && <ExamSupportPanel key={'support:'+a.scheduleRevision} assignment={a}
          students={d.users.filter(u=>u.role==='student'&&u.classId===a.classId&&u.active!==false&&
            (!u.studentStatus||u.studentStatus==='enrolled')&&(!u.validUntil||u.validUntil>d.serverNow)&&
            (!u.consentStatus||['granted','synthetic'].includes(u.consentStatus))&&a.studentIds.includes(u.id)&&
            !d.attempts.some(attempt=>attempt.assignmentId===a.id&&attempt.studentId===u.id))}
          owner={d.user} busy={busy} onAction={onAction}/>}
        {!examDemo && d.user.isOwner && <ExamGradingPanel key={'grading:'+a.scheduleRevision} assignment={a} user={d.user} busy={busy} onAction={onAction}/>}
        {!a.studentPublishedAt && <Notice tone="warn" className="no-print" action={<Button variant="secondary" disabled={busy} onClick={() => { if (window.confirm('이 회차를 종료하고 학생에게 정답·해설을 공개할까요? 미응시 학생은 이후 시작할 수 없습니다.')) onAction(async () => { await examApi(`/assignments/${a.id}/release`, {scheduleRevision:a.scheduleRevision??0,publicationVersion:a.publicationVersion??0,gradingVersion:a.gradingVersion??1}); }); }}>회차 종료하고 학생 결과 공개</Button>}>결과를 공개하면 이 회차는 종료되어 미응시 학생은 새로 시작할 수 없습니다. 응시 중인 학생이 있으면 공개되지 않습니다.</Notice>}
        </>}
      </Card>)}
    </>}
    {tab === 'analysis' && <Card>
      <header className="xm-sec"><h2 className="ui-section-title">실제 답안으로 보는 문항 분석</h2><div className="xm-sec__tools"><Select className="xm-select" aria-label="분석 회차" value={scheduled.some(a=>a.id===statsId)?statsId:''} onChange={e => loadStats(e.target.value)}><option value="">회차 선택</option>{scheduled.map(a => <option key={a.id} value={a.id}>{a.title}</option>)}</Select>{scheduled.some(a=>a.id===statsId) && <Button variant="secondary" disabled={busy} onClick={() => loadStats(statsId)}><RefreshCw size={18} aria-hidden="true"/>통계 새로고침</Button>}</div></header>
      {!stats||!scheduled.some(a=>a.id===statsId) ? <Quiet>분석할 회차를 선택하세요.</Quiet> : <>
        <p className="num">유효 제출 {stats.totalSubmitted}명 / 배정 {stats.assignedCount}명 · 채점 버전 {stats.version}</p>
        {!!stats.groups.length&&<Field label="비교할 응시 조건"><Select value={stats.condition??''} disabled={busy} onChange={e=>loadStats(statsId,e.target.value)}>
          {stats.groups.map(group=><option key={group.key} value={group.key}>{examConditionLabel(group.conditions)} · {group.count}명</option>)}
        </Select></Field>}
        {!!stats.count&&<p className="xm-quiet">선택한 조건의 제출자 {stats.count}명으로 계산합니다. 학생 이름을 누르면 그 학생의 문항별 리포트로 이동합니다.</p>}{!stats.count ? <Quiet>아직 제출된 답안이 없습니다.</Quiet> : stats.rows.map(q => <Disclosure key={q.id}
          summary={<span className="xm-statrow"><span className="xm-no num" aria-hidden="true">{String(q.number).padStart(2, '0')}</span><span>{q.prompt}</span></span>}
          aside={<Chip tone={q.excluded ? undefined : 'action'}><span className="num">{q.excluded ? '채점 제외' : `${q.correct}/${stats.count} 정답 · ${Math.round((q.correct ?? 0) / stats.count * 100)}%`}</span></Chip>}>
          <p className="xm-quiet">{q.goal}</p>
          {q.choices.map((c, i) => <div className="xm-dist" key={i}>
            <p><span className="xm-no" data-answer={q.acceptedAnswers.includes(i) ? '' : undefined}>{i + 1}</span><span>{c.label}{q.acceptedAnswers.includes(i) && <span className="sr-only"> (인정 답)</span>}</span><strong className="num">{c.count}명</strong></p>
            <Meter value={c.count} max={stats.count} label={`${i + 1}번을 고른 학생 ${c.count}명`}/>
            {!!c.studentIds.length && <div className="xm-names">{c.studentIds.map(id => <Button variant="soft" key={id} onClick={() => { const a = d.attempts.find(a => a.assignmentId === statsId && a.studentId === id); if (a) onOpen(a.id); }}>{name(id)}</Button>)}</div>}
          </div>)}
          <p className="xm-quiet">미응답 {q.unanswered.length}명 · {q.unanswered.map(name).join(', ') || '없음'}</p>
        </Disclosure>)}</>}
    </Card>}
  </>;
}

function LearnerDashboard({ dashboard: d, busy, onOpen, onStart }: { dashboard: ExamDashboard; busy: boolean; onOpen: (id: string, questionId?: string) => void; onStart: (id: string, scheduleRevision?:number) => void }) {
  const [retryError, setRetryError] = useState('');
  const [intro, setIntro] = useState<{id:string;revision:number}|null>(null), [child, setChild] = useState('');
  const parent = d.user.role === 'parent';
  const children = d.user.childIds ?? [];
  const studentId = parent ? children.includes(child) ? child : children[0] ?? '' : d.user.id;
  const assignments = d.assignments.filter(a => a.studentIds.includes(studentId));
  const attemptOf = (id: string) => d.attempts.find(v => v.assignmentId === id && v.studentId === studentId);
  const openNow = (a: ExamDashboard['assignments'][number]) => d.serverNow >= a.opensAt && d.serverNow < a.closesAt && !a.closedAt;
  /* 채운 파랑 버튼은 한 화면에 하나: 풀던 시험, 없으면 지금 시작할 수 있는 시험, 그것도 없으면 첫 리포트. */
  const main = assignments.find(a => attemptOf(a.id)?.status === 'in_progress') || (!parent && assignments.find(a => !attemptOf(a.id) && openNow(a))) || assignments.find(a => attemptOf(a.id));
  const followups = d.followups.filter(f => f.studentId === studentId);
  return <>{parent && <div className="xm-bar"><Field label="연결 자녀"><Select value={studentId} onChange={e => setChild(e.target.value)}>{!studentId&&<option value="">연결 자녀 없음</option>}{d.users.filter(u => children.includes(u.id)).map(u => <option key={u.id} value={u.id}>{u.name}</option>)}</Select></Field></div>}
    {!assignments.length && <EmptyState art={<SceneShelf/>} title={parent ? '아직 배정된 시험이 없어요' : '아직 배정된 시험이 없어요'}>{parent ? '연결 자녀에게 배정된 시험이 아직 없습니다.' : '선생님의 안내를 기다려 주세요.'}</EmptyState>}
    {!!assignments.length && <div className="xm-exams">{assignments.map(a => { const attempt = attemptOf(a.id); const available = openNow(a);
      const revision=a.scheduleRevision??0;
      const variant = main?.id === a.id ? 'primary' : 'secondary';
      return <Card className="xm-exam" key={a.id}>
        <p className="xm-exam__meta"><Chip>초{a.grade} · 버전 {a.formVersion}</Chip>{parent ? attempt && <Chip tone="ok">공개된 시험 결과</Chip> : attempt && <Chip tone={statusTone(attempt.status)}>{status(attempt.status)}</Chip>}</p>
        <h2>{a.title}</h2>
        <ul className="xm-facts num"><li>{a.passageCount}개 지문</li><li>{a.count}문항</li><li>{examDuration(a.durationSec)}</li><li>보기 {a.optionCounts.join("·")}개</li></ul>
        <p className="xm-quiet num">응시 기간 (한국 시간)<br/>{date(a.opensAt)} ~ {date(a.closesAt)}</p>
        <div className="xm-exam__go">
        {parent ? attempt ? <Button variant={variant} disabled={busy} onClick={() => onOpen(attempt.id)}>자녀 리포트 보기<ArrowRight size={18} aria-hidden="true"/></Button> : <Quiet>선생님이 결과를 공개하면 자녀 리포트가 여기에 연결됩니다.</Quiet> :
          attempt ? <Button variant={variant} disabled={busy} onClick={() => onOpen(attempt.id)}>{attempt.status === 'in_progress' ? '이어서 풀기' : a.studentPublishedAt ? '성적·문항 리포트' : '제출 확인·공개 대기'}<ArrowRight size={18} aria-hidden="true"/></Button> : <Button variant={variant} disabled={busy || !available} onClick={() => setIntro({id:a.id,revision})}>{available ? '응시 안내 보기' : a.closedAt || d.serverNow >= a.closesAt ? '응시 종료' : '시작 전'}</Button>}
        </div>
        <Dialog open={available&&intro?.id===a.id&&intro.revision===revision} title="시작 전에 확인해요" onClose={() => setIntro(null)}
          footer={<><Button variant="secondary" onClick={() => setIntro(null)}>나중에 시작</Button><Button disabled={busy} onClick={() => {setIntro(null);onStart(a.id,revision);}}>시험 시작</Button></>}>
          <ul className="xm-bullets"><li>{a.passageCount}개 지문과 {a.count}문항을 풀어요.</li><li>휴대전화에서는 지문 보기와 문제 보기를 오갈 수 있어요.</li>{a.hasIllustration&&<li>그림 아래에서 그림을 글로 볼 수 있어요.</li>}<li>답은 자동 저장되고, 제출 전에는 바꿀 수 있어요.</li><li>시작하면 시간이 흐르며 창을 닫아도 멈추지 않아요.</li>{!!a.support?.extraMinutes&&<li>승인된 추가 시간은 {a.support.extraMinutes}분이에요. 회차 마감까지만 사용할 수 있어요.</li>}
          {a.support?.readAloud&&<li>지문 읽기 지원을 받으려면 시작 전에 선생님과 함께 준비해요.</li>}
          <li>지금 시작하면 최대 {examDuration(Math.min(a.durationSec+(a.support?.extraMinutes??0)*60, Math.max(0, Math.floor((a.closesAt - d.serverNow) / 1000))))} 풀 수 있어요.</li><li>제출 후 선생님이 결과를 공개하면 정답·해설과 리포트를 볼 수 있어요.</li></ul>
        </Dialog>
      </Card>;
    })}</div>}
    {examDemo && !parent && <div className="xm-bar"><Button variant="secondary" disabled={busy} onClick={async () => { try { setRetryError(''); const next = await examApi('/demo/new', {}); onStart(next.assignment.id); } catch (e) { setRetryError(e.message); } }}><RefreshCw size={18} aria-hidden="true"/>새로 응시하기</Button></div>}
    <ErrorMessage message={retryError}/>
    <Card><h2 className="ui-section-title">다음 학습</h2>{!followups.length ? <Quiet>선생님이 문항에 맞는 보충학습을 배정하면 여기에 표시됩니다.</Quiet> : <ul className="xm-rows">{followups.map(f => <li key={f.id}><div><strong>{f.goal}</strong><p>{f.excluded ? '무효 문항의 보충 기록 · 집계 제외' : f.completedAt ? `새 글 확인 완료 · 선택 답 ${f.result?.correct ? '정답' : '오답'} · 작성 근거는 교사 확인 대상` : f.reviewedAt ? '원문 복습 완료 · 새 글 확인 대기' : '문항 근거 다시 보기'}</p></div><Button variant="soft" disabled={busy} onClick={() => onOpen(f.attemptId, f.questionId)}>{parent ? '학습 기록 보기' : '리포트에서 학습하기'}</Button></li>)}</ul>}</Card>
  </>;
}

type Pending = { id: string; choice: number | null; seq: number };
function ExamPlayer({ detail: d, user, readServer, onExit, helpRef, notice }: { detail: ExamDetail; user: ExamUser; readServer: (choices?:Record<string,number|null>) => Promise<ExamDetail>; onExit: () => void; helpRef: (element: HTMLElement | null) => void; notice: React.ReactNode }) {
  const key = `readx-exam-pending:${user.id}:${d.attempt.id}`;
  const store=draftStore(user.id);
  const pending = useRef<Record<string, Pending>>({}), sequences = useRef({ ...d.attempt.itemSeq });
  const [answers, setAnswers] = useState({ ...d.attempt.answers }), [flags, setFlags] = useState(d.attempt.flags || []);
  const answerRef=useRef(answers);
  const updateAnswers=(next:Record<string,number|null>)=>{answerRef.current=next;setAnswers(next);};
  const flagRef = useRef(flags), dirtyFlags = useRef(false), inFlight = useRef<Promise<boolean> | null>(null);
  const [pIndex, setPIndex] = useState(0), [pane, setPane] = useState('reading'), [large, setLarge] = useState(false);
  const [hydrated,setHydrated]=useState(false),hydratedRef=useRef(false),cacheVersion=useRef(0);
  const [cacheStatus,setCacheStatus]=useState(examDemo?'체험 초안 확인 중':'암호화 초안 확인 중'),[cacheError,setCacheError]=useState('');
  const position = useRef(pIndex);
  const [error, setError] = useState(''), [saveState, setSaveState] = useState(examDemo ? '브라우저 저장 완료' : '서버 저장 완료'), [confirm, setConfirm] = useState(false), [submitting, setSubmitting] = useState(false);
  const [recheck,setRecheck]=useState(false),[checking,setChecking]=useState(false),[closed,setClosed]=useState(false);
  const [remaining, setRemaining] = useState(Math.max(0, Math.ceil((d.attempt.deadlineAt - d.serverNow) / 1000)));
  const clockStart=useRef(performance.now()),closing=useRef(false),serverClosed=useRef(false),readingStatus=useRef(false),recheckRef=useRef(false),lastRead=useRef(0);
  const lastSubmission=useRef<Record<string,number|null>>();
  const passages = d.form.passages, items = passages.flatMap(p => p.questions), current = passages[pIndex];
  const timeLeft=()=>Math.max(0,Math.ceil((d.attempt.deadlineAt-d.serverNow-(performance.now()-clockStart.current))/1000));
  const visibleAnswers=()=>Object.fromEntries(items.map(q=>[q.id,answerRef.current[q.id]??null]));
  const pendingAnswers=()=>Object.fromEntries(Object.values(pending.current).map(v=>[v.id,v.choice]));
  const cache = () => {if(!hydratedRef.current)return;const version=++cacheVersion.current;setCacheStatus(examDemo?'체험 초안 저장 중':'기기 초안 암호화 중');void store.set(key,{pending:pending.current,flags:flagRef.current,dirtyFlags:dirtyFlags.current,position:position.current}).then(()=>{if(version===cacheVersion.current){setCacheStatus(examDemo?'이 브라우저에 체험 초안 보관':'암호화 기기 초안 · 복구 유효 12시간');setCacheError('');}}).catch(e=>{if(version===cacheVersion.current){setCacheStatus('기기 초안 보관 미확인 · 현재 화면에만 입력 유지');setCacheError(e.message);}});};
  useEffect(() => {
    let alive=true;
    void (async()=>{try {
      const saved = await store.get(key);if(!alive)return;
      if (saved) { const restored = { ...d.attempt.answers };
        const conflicts: number[] = [];
        for (const q of items) {
          const change = saved.pending?.[q.id] as Pending | undefined;
          if (change?.id !== q.id || !Number.isSafeInteger(change.seq) || change.seq < 1 ||
              (change.choice !== null && (!Number.isInteger(change.choice) || change.choice < 0 || change.choice >= q.options.length))) continue;
          const serverSeq = sequences.current[q.id] || 0;
          if (change.seq <= serverSeq) {
            if ((restored[q.id] ?? null) === change.choice) continue;
            conflicts.push(q.number);
          } else {
            sequences.current[q.id] = change.seq;
          }
          pending.current[q.id] = change;
          restored[q.id] = change.choice;
        }
        if (saved.dirtyFlags && Array.isArray(saved.flags) && saved.flags.every(id => items.some(q => q.id === id))) { flagRef.current = saved.flags; dirtyFlags.current = true; setFlags(saved.flags); }
        const n=saved.position;if(Number.isInteger(n)&&n>=0&&n<passages.length){position.current=n;setPIndex(n);}
        updateAnswers(restored);
        if (conflicts.length) {
          recheckRef.current = true;
          setRecheck(true);
          setError(`${conflicts.join(', ')}번은 기기 초안과 서버에 저장된 답안이 다릅니다. 지금 화면에는 기기 초안이 표시됩니다. 서버 답안을 불러온 뒤 해당 문항을 다시 확인해 주세요.`);
          setSaveState('서버 답안 확인 필요');
        } else if (Object.keys(pending.current).length || dirtyFlags.current) {
          setSaveState('기기 초안 복구 · 서버 저장 대기');
        }
      }
      setCacheStatus(saved?examDemo?'체험 초안 복구 완료':'암호화 기기 초안 복구 완료':'보관된 기기 초안 없음');
    } catch(e) {if(alive){setCacheError(e.message);setCacheStatus('기기 초안 복구 미확인 · 서버 기록 사용');}}
    finally{if(alive){hydratedRef.current=true;setHydrated(true);}}
    })();return()=>{alive=false;};
  }, [key]);
  useEffect(() => { position.current = pIndex; if(hydrated)cache(); }, [pIndex,hydrated]);
  const sync = (): Promise<boolean> => {
    if(!hydratedRef.current||closing.current||serverClosed.current||readingStatus.current||recheckRef.current||!timeLeft())return Promise.resolve(false);
    if (inFlight.current) return inFlight.current;
    const changes = Object.values(pending.current), sentFlags = [...flagRef.current], hadFlags = dirtyFlags.current;
    if (!changes.length && !hadFlags) return Promise.resolve(true);
    setSaveState('서버에 저장 중…');
    const job = (async () => {
      try {
        const r = await examApi(`/attempts/${d.attempt.id}/answers`, { changes, ...(hadFlags ? { flags: sentFlags } : {}) }, 'student');
        if(closing.current||serverClosed.current||recheckRef.current)return false;
        for (const c of changes) if (r.itemSeq[c.id] >= c.seq && pending.current[c.id]?.seq === c.seq) {
          if((r.answers[c.id]??null)!==c.choice){
            recheckRef.current=true;setRecheck(true);
            setError('다른 창에서 저장된 답안이 있습니다. 서버 답안을 불러와 선택을 확인해 주세요.');
            setSaveState('서버 답안 확인 필요');
            return false;
          }
          delete pending.current[c.id];sequences.current[c.id]=r.itemSeq[c.id];
        }
        if (hadFlags && JSON.stringify(sentFlags) === JSON.stringify(flagRef.current)) dirtyFlags.current = false;
        cache(); setError(''); setSaveState(Object.keys(pending.current).length || dirtyFlags.current ? '추가 답안 저장 대기' : `서버 저장 완료 · ${date(r.savedAt)}`); return true;
      } catch (e) { if(!closing.current&&!serverClosed.current){setError(e.message);setSaveState('현재 입력 유지 · 서버 저장 미확인');}return false; }
      finally { inFlight.current = null; }
    })();
    inFlight.current = job; return job;
  };
  const refreshAnswers=async (resolveConflict=false)=>{
    if(readingStatus.current||closing.current)return;
    readingStatus.current=true;setChecking(true);
    try{
      const previous=visibleAnswers(),fresh=await readServer(resolveConflict?previous:{...lastSubmission.current,...pendingAnswers()});
      if(fresh.attempt.status!=='in_progress')return;
      if(!resolveConflict){
        if(!recheckRef.current){
          setError('');
          if(lastSubmission.current){lastSubmission.current=undefined;setSaveState('서버 확인 · 아직 제출 전입니다.');}
        }
        return;
      }
      const baseline={...fresh.attempt.answers},serverSeq={...fresh.attempt.itemSeq};
      for(const change of Object.values(pending.current)){
        if(change.seq>(serverSeq[change.id]||0)){serverSeq[change.id]=change.seq;baseline[change.id]=change.choice;}
        else delete pending.current[change.id];
      }
      sequences.current=serverSeq;updateAnswers(baseline);
      if(!dirtyFlags.current){flagRef.current=fresh.attempt.flags||[];setFlags(flagRef.current);}
      recheckRef.current=false;setRecheck(false);cache();
      const changed=items.filter(q=>(baseline[q.id]??null)!==previous[q.id]).map(q=>q.number);
      setSaveState(changed.length?`서버에서 불러온 답안 · ${changed.join(', ')}번을 다시 확인하세요.`:'서버 답안을 확인했습니다.');
      setError('');
    }catch(e){setError(e.message);}
    finally{readingStatus.current=false;setChecking(false);}
  };
  const syncRef = useRef(sync); syncRef.current = sync;
  const refreshRef=useRef(refreshAnswers);refreshRef.current=refreshAnswers;
  useEffect(() => {
    const timer = setInterval(() => { void syncRef.current(); }, 1500);
    const beforeLeave = (e: BeforeUnloadEvent) => { if (Object.keys(pending.current).length || dirtyFlags.current) { e.preventDefault(); e.returnValue = ''; } };
    window.addEventListener('beforeunload', beforeLeave);
    const online = () => { if(lastSubmission.current||serverClosed.current)void refreshRef.current();else void syncRef.current(); };
    window.addEventListener('online', online);
    return () => { clearInterval(timer); window.removeEventListener('beforeunload', beforeLeave); window.removeEventListener('online', online); };
  }, []);
  useEffect(() => {
    clockStart.current=performance.now();
    const tick=()=>{
      const left=timeLeft();setRemaining(left);
      if(!left&&!serverClosed.current&&!closing.current&&performance.now()-lastRead.current>=5000){
        lastRead.current=performance.now();void refreshRef.current();
      }
    };
    lastRead.current=performance.now()-5000;
    tick();
    const timer=setInterval(tick,1000);return()=>clearInterval(timer);
  }, [d.attempt.deadlineAt,d.serverNow]);
  const choose = (id: string, choice: number | null) => {
    if (!timeLeft()||closing.current||serverClosed.current||readingStatus.current||recheckRef.current||!hydratedRef.current) return;
    const seq = (sequences.current[id] || 0) + 1; sequences.current[id] = seq;
    pending.current[id] = { id, choice, seq }; updateAnswers({...answerRef.current,[id]:choice}); setSaveState('현재 입력 보관 · 서버 저장 대기'); cache();
  };
  const flag = (id: string) => {
    if(!timeLeft()||closing.current||serverClosed.current||readingStatus.current||recheckRef.current)return;
    const next=flagRef.current.includes(id)?flagRef.current.filter(v=>v!==id):[...flagRef.current,id];
    flagRef.current=next;dirtyFlags.current=true;setFlags(next);cache();setSaveState('표시 저장 대기');
  };
  const submit = async () => {
    if(closing.current||serverClosed.current||readingStatus.current||recheckRef.current||!timeLeft())return;
    closing.current=true;setSubmitting(true);setError('');
    const expectedAnswers=visibleAnswers();
    lastSubmission.current=expectedAnswers;
    try {
      const result=await examApi(`/attempts/${d.attempt.id}/submit`,{expectedAnswers,changes:Object.values(pending.current),...(dirtyFlags.current?{flags:[...flagRef.current]}:{})});
      serverClosed.current=true;setClosed(true);setConfirm(false);
      if(result.answersAccepted===true){
        pending.current={};dirtyFlags.current=false;
        setSaveState('제출 완료 · 서버 확인');
        void store.remove(key).catch(()=>{ /* The submitted answers are already stored. */ });
      }else{
        setSaveState('마감 확인 · 서버에 남은 답안 확인');
      }
      await readServer(expectedAnswers);
    }catch(e){
      if(e.code==='ANSWER_STATE_CHANGED'){recheckRef.current=true;setRecheck(true);setConfirm(false);}
      if(!serverClosed.current)setSaveState('제출 확인 대기 · 답안 유지');
      setError(e.message);
    }finally{closing.current=false;setSubmitting(false);}
  };
  const editingPaused=!remaining||submitting||checking||recheck||closed;
  const answered = items.filter(q => answers[q.id] != null).length;
  /* 아래는 화면에만 쓰는 상태: 답안 현황 서랍과 두 칸의 스크롤 위치. */
  const [map, setMap] = useState(false);
  const passageBox = useRef<HTMLDivElement>(null), questionBox = useRef<HTMLDivElement>(null);
  const toPassage = (index: number) => { setPIndex(index); setPane('reading'); window.scrollTo(0, 0); passageBox.current?.scrollTo(0, 0); questionBox.current?.scrollTo(0, 0); };
  const toQuestion = (id: string) => { setPIndex(passages.findIndex(p => p.questions.some(v => v.id === id))); setPane('questions'); };
  const exit = <IconButton label="모의고사 목록으로 나가기" onClick={onExit}><ArrowLeft size={22}/></IconButton>;
  const title = <h1 className="ui-focus__title">{d.assignment.title}</h1>;
  if(!hydrated)return <FocusShell band={bandOfGrade(d.assignment.grade)} left={<>{exit}{title}</>} right={<span className="xm-slot" ref={helpRef}/>}>
    <div className="xm-play"><div className="xm-play__notes">{notice}<Busy label="서버 답안과 보관된 초안을 확인하고 있습니다. 제한 시간은 계속 흐릅니다."/></div></div>
  </FocusShell>;
  const shownSave = examDemo ? saveState.replace(/서버/g, "브라우저") : saveState;
  const retry = <Button variant="secondary" disabled={editingPaused} onClick={() => { void sync(); }}>저장 재시도</Button>;
  return <FocusShell band={bandOfGrade(d.assignment.grade)}
    left={<>{exit}{title}{examDemo && <SampleMark/>}</>}
    center={<div className="xm-timer num" role="timer" aria-label={`남은 시간 ${Math.floor(remaining / 60)}분 ${remaining % 60}초`}><Clock3 size={18} aria-hidden="true"/>{Math.floor(remaining / 60)}:{String(remaining % 60).padStart(2, '0')}</div>}
    right={<>
      <span className="xm-save" role="status" title={shownSave}><ShieldCheck size={18} aria-hidden="true"/><span>{shownSave}</span></span>
      <button type="button" className="xm-large" aria-pressed={large} onClick={() => setLarge(!large)}>큰 글자<span className="sr-only"> {large ? '켜짐' : '보기'}</span></button>
      <span className="xm-slot" ref={helpRef}/>
    </>}>
    <div className="xm-play" data-large={large ? '' : undefined} data-pane={pane}>
      <div className="xm-play__notes">
        {notice}
        {d.attempt.conditions&&(d.attempt.conditions.extraMinutes>0||d.attempt.conditions.readAloud)&&<Notice>응시 조건 · {examConditionLabel(d.attempt.conditions)}</Notice>}
        {error && <Notice tone="danger" action={retry}>{error}</Notice>}
        {(recheck||closed||lastSubmission.current||!remaining)&&<Notice tone="warn" title={recheck ? '서버에 저장된 답안을 불러와 확인해 주세요.' : !remaining ? '시간이 끝났어요. 제출 상태를 확인해 주세요.' : '제출 상태를 확인해 주세요.'}
          action={<Button variant="secondary" disabled={submitting||checking} onClick={()=>void refreshAnswers(recheck)}>{checking?'확인 중…':recheck?'서버 답안 불러오기':'제출 상태 확인'}</Button>}/>}
        {cacheError&&<Notice tone="danger">{cacheError} 서버 저장 완료를 확인하기 전에는 이 화면을 닫지 마세요.</Notice>}
        <div className="xm-play__panes"><Segmented label="보기 바꾸기" value={pane} onChange={setPane} options={[{ value: 'reading', label: '지문 보기' }, { value: 'questions', label: '문제 보기' }]}/></div>
      </div>
      <div className="xm-play__grid">
        <div className="xm-play__passage" ref={passageBox}><Passage passage={current}/></div>
        <div className="xm-play__questions" ref={questionBox}>
          {current.questions.map(q => <article className="xm-q" id={`question-${q.id}`} key={q.id}>
            <header className="xm-q__head"><span className="num">문항 {q.number}</span>
              <button type="button" className="xm-flag" disabled={editingPaused} aria-pressed={flags.includes(q.id)} onClick={() => flag(q.id)}><Flag size={18} aria-hidden="true"/>{flags.includes(q.id) ? '다시 보기 표시됨' : '다시 보기'}</button>
            </header>
            <h2>{q.prompt}</h2>
            {q.scenario && <div className="xm-scenario"><b>보기</b><p>{q.scenario}</p></div>}
            <fieldset className="xm-fieldset ui-options" disabled={editingPaused}><legend className="sr-only">{q.number}번 답 선택</legend>
              {q.options.map((o, i) => <label className="ui-option" data-on={answers[q.id] === i ? '' : undefined} key={i}><input className="sr-only" type="radio" name={q.id} checked={answers[q.id] === i} onChange={() => choose(q.id, i)}/><span className="ui-option__no">{i + 1}</span><span>{o}</span></label>)}
            </fieldset>
            <Button variant="ghost" className="xm-q__clear" disabled={answers[q.id] == null || editingPaused} onClick={() => choose(q.id, null)}>선택 지우기</Button>
          </article>)}
        </div>
      </div>
      <footer className="xm-play__foot">
        <div className="xm-play__nav">
          <Button variant="secondary" disabled={!pIndex} onClick={() => toPassage(pIndex - 1)}><ArrowLeft size={18} aria-hidden="true"/><span>이전 지문</span></Button>
          <span className="xm-play__where num">지문 {pIndex + 1}/{passages.length}</span>
          <Button variant="soft" disabled={pIndex === passages.length - 1} onClick={() => toPassage(pIndex + 1)}><span>다음 지문</span><ArrowRight size={18} aria-hidden="true"/></Button>
        </div>
        <p className="xm-play__cache" role="status">{cacheStatus}</p>
        <div className="xm-play__nav">
          <Button variant="secondary" aria-haspopup="dialog" onClick={() => setMap(true)}><LayoutGrid size={18} aria-hidden="true"/>답안 현황 <span className="num">{answered}/{items.length}</span></Button>
          <Button disabled={editingPaused} onClick={() => setConfirm(true)}>답안 제출</Button>
        </div>
      </footer>
    </div>
    <Drawer open={map} onClose={() => setMap(false)} title="답안 현황" footer={retry}>
      <AnswerProgress answered={answered} total={items.length}/>
      <div className="xm-numbers">{items.map(q => <button type="button" key={q.id} data-answered={answers[q.id] != null ? '' : undefined} data-current={current.questions.some(c => c.id === q.id) ? '' : undefined} aria-label={`${q.number}번 ${answers[q.id] == null ? '미응답' : '답 선택됨'} ${flags.includes(q.id) ? '다시 보기' : ''}`} onClick={() => { toQuestion(q.id); setMap(false); setTimeout(() => document.getElementById(`question-${q.id}`)?.scrollIntoView({ block: 'start' }), 30); }}>{q.number}{flags.includes(q.id) && <Flag size={12} aria-hidden="true"/>}</button>)}</div>
      <ul className="xm-legend"><li><i data-answered=""/>답을 고른 문항</li><li><i data-current=""/>지금 보는 지문의 문항</li><li><Flag size={14} aria-hidden="true"/>다시 보기 표시</li></ul>
      <p className="xm-quiet">초{d.assignment.grade} · 버전 {d.assignment.formVersion} · {shownSave}</p>
    </Drawer>
    <Dialog open={confirm} title="답안을 제출할까요?" onClose={() => { if (!submitting) setConfirm(false); }}
      footer={<><Button variant="secondary" autoFocus disabled={submitting} onClick={() => setConfirm(false)}>계속 풀기</Button>{lastSubmission.current&&error&&<Button variant="secondary" disabled={submitting||checking} onClick={()=>{setConfirm(false);void refreshAnswers();}}>제출 상태 확인</Button>}<Button disabled={editingPaused} onClick={submit}>{submitting ? '저장·제출 중…' : '최종 제출'}</Button></>}>
      <AnswerProgress answered={answered} total={items.length}/>
      {flags.length > 0 && <p>다시 보기 표시 {flags.length}개</p>}
      <p>미응답은 0점으로 처리됩니다. 제출한 답은 바꿀 수 없어요.</p>
      {items.length - answered > 0 && <div className="xm-numbers" role="group" aria-label="답하지 않은 문항">{items.filter(q => answers[q.id] == null).map(q => <button type="button" key={q.id} aria-label={`${q.number}번 문항으로 가기`} onClick={() => { toQuestion(q.id); setConfirm(false); }}>{q.number}</button>)}</div>}
      <ErrorMessage message={error}/>
    </Dialog>
  </FocusShell>;
}

function GuardianExamReview({ detail, busy, onAction }: { detail: ExamDetail; busy: boolean; onAction: (a: () => Promise<void>) => void }) {
  const { id, reviewState, note: saved = '', parentPublishedAt } = detail.attempt;
  const [draft, setDraft] = useState<{ base: string | undefined; text: string } | null>(null);
  const [rejectedState, setRejectedState] = useState<string | null>(null);
  const conflict = rejectedState !== null || (draft !== null && draft.base !== reviewState);
  const disabled = busy || !reviewState || conflict;
  const note = conflict ? saved : draft?.text ?? saved;

  const update = (operation: 'save' | 'publish' | 'revoke') => {
    if (disabled || !reviewState) return;
    onAction(async () => {
      try {
        const result = await examApi<{ reviewState: string }>(`/attempts/${id}/review`, {
          reviewState,
          ...(operation === 'revoke' ? { revoke: true } : { note, ...(operation === 'publish' ? { publish: true } : {}) }),
        });
        setDraft(operation === 'revoke' && draft ? { base: result.reviewState, text: draft.text } : null);
      } catch (e) {
        if (e.code !== 'EXAM_GUARDIAN_REVIEW_CHANGED') throw e;
        setRejectedState(reviewState);
      }
    });
  };
  const resume = (keepDraft: boolean) => {
    setRejectedState(null);
    setDraft(keepDraft && draft ? { base: reviewState, text: draft.text } : null);
  };
  return <>
    {conflict && <div className="ui-form no-print">
      <Notice tone="danger">지도 의견이나 공개 상태가 바뀌었습니다. 최신 상태와 저장된 의견을 확인해 주세요.</Notice>
      {draft && <details className="xm-source"><summary>내 초안 보기</summary><p className="xm-note">{draft.text}</p></details>}
      {reviewState && rejectedState !== reviewState && <div className="ui-form__actions">
        <Button variant="secondary" disabled={busy} onClick={() => resume(false)}>최신 의견으로 계속</Button>
        {draft && <Button variant="soft" disabled={busy} onClick={() => resume(true)}>내 초안 이어 쓰기</Button>}
      </div>}
    </div>}
    {(!reviewState || rejectedState === reviewState) && <Button variant="soft" className="no-print" disabled={busy} onClick={() => onAction(async () => {})}>최신 검토 상태 확인</Button>}
    <Field label={conflict ? '서버에 저장된 의견' : '학생·보호자에게 전할 관찰과 다음 활동'}>
      <TextArea rows={4} value={note} maxLength={2000} readOnly={disabled}
        onChange={e => setDraft(e.target.value === saved ? null : { base: reviewState, text: e.target.value })}
        placeholder="실제 응답 문항을 근거로 지도 의견을 적어 주세요."/>
    </Field>
    <div className="ui-form__actions no-print">
      <Button variant="secondary" disabled={disabled} onClick={() => update('save')}>의견 저장</Button>
      <Button disabled={disabled || !detail.assignment.studentPublishedAt || !note.trim()}
        onClick={() => update('publish')}>이 의견과 결과를 보호자에게 공개</Button>
      {parentPublishedAt && <Button variant="danger" disabled={disabled} onClick={() => update('revoke')}>보호자 공개 회수</Button>}
    </div>
    <p className="xm-quiet">{parentPublishedAt
      ? `보호자 공개 ${date(parentPublishedAt)}. 수정한 의견은 다시 공개해야 보호자에게 반영됩니다.`
      : '공개하면 연결된 보호자가 자신의 계정으로 리포트를 확인할 수 있습니다.'}</p>
  </>;
}

function ResultView({ detail: original, role, busy, onAction }: { detail: ExamDetail; role: ExamRole; busy: boolean; onAction: (a: () => Promise<void>) => void }) {
  const [printDetail,setPrintDetail]=useState<ExamDetail|null>(null),[printBusy,setPrintBusy]=useState(false),[printError,setPrintError]=useState('');const d=printDetail||original;
  const [filter, setFilter] = useState('all'), [selected, setSelected] = useState(d.initialQuestionId || '');
  const [printing, setPrinting] = useState(false);
  const [unsynced,setUnsynced] = useState<number[]>([]),[recoveryError,setRecoveryError]=useState('');
  useEffect(()=>{if(role!=='student')return;let alive=true;void draftStore(d.attempt.studentId).get(`readx-exam-pending:${d.attempt.studentId}:${d.attempt.id}`).then(saved=>{if(!alive)return;setUnsynced((Object.values(saved?.pending||{}) as Pending[]).filter(c=>(d.attempt.answers?.[c.id]??null)!==c.choice).map(c=>d.form.passages.flatMap(p=>p.questions).find(q=>q.id===c.id)?.number).filter(Boolean));}).catch(e=>{if(alive)setRecoveryError(e.message);});return()=>{alive=false;};},[d.attempt.id,role]);
  const unconfirmed=[...new Set([...unsynced,...(d.form?.passages??[]).flatMap(p=>p.questions).filter(q=>d.localUnconfirmed?.includes(q.id)).map(q=>q.number)])].sort((a,b)=>a-b);
  const recoveryNotice = <>{recoveryError&&<Notice tone="danger">기기 초안 복구는 확인하지 못했습니다. {recoveryError} 리포트에는 서버에 저장된 답안을 사용합니다.</Notice>}{!!unconfirmed.length&&<Notice tone="danger">{unconfirmed.join(', ')}번은 기기에서 확인한 답안과 서버에 확정된 답안이 다릅니다. 채점에는 서버가 확정한 답안이 사용됩니다. 이 화면을 선생님에게 보여 주세요.</Notice>}</>;
  useEffect(() => {
    const finish = () => {setPrinting(false);setPrintDetail(null);};
    window.addEventListener('afterprint', finish);
    return () => window.removeEventListener('afterprint', finish);
  }, []);
  useEffect(() => { if (printing) { const timer = setTimeout(() => window.print(), 100); return () => clearTimeout(timer); } }, [printing]);
  useEffect(() => { if (d.initialQuestionId) document.getElementById(`report-${d.initialQuestionId}`)?.scrollIntoView({ block: 'start' }); }, []);
  /* 교사가 인쇄할 때는 이용 목적을 먼저 묻는다. 묻는 창은 화면에만 쓰는 상태다. */
  const [printAsk, setPrintAsk] = useState(false);
  const report = d.report;
  if (!report) return <>
    {recoveryNotice}
    <PageHeader title={d.attempt.status === 'in_progress' ? '학생이 응시하고 있습니다' : d.attempt.status === 'auto_submitted' ? '제한 시간이 끝나 답안이 제출되었습니다' : '답안이 제출되었습니다'} sub={`${d.studentName} · ${d.assignment.title}`}/>
    <Card className="xm-wait">
      <CheckCircle2 size={40} aria-hidden="true"/>
      <p className="num"><b>{d.attempt.status === 'in_progress' ? `${d.attempt.answered}/${d.assignment.count}개 답안 저장 · 최근 저장 ${date(d.attempt.lastSavedAt)}` : `제출 시각 ${date(d.attempt.submittedAt)}`}</b></p>
      {d.attempt.conditions&&<p>{examConditionLabel(d.attempt.conditions)}</p>}
      {role==='teacher'&&d.attempt.status==='in_progress'&&d.attempt.conditions?.readAloud&&d.form&&<Disclosure className="xm-wait__source" summary="학생에게 읽어 줄 지문 열기">
        {d.form.passages.map(passage=><Passage key={passage.id} passage={passage}/>)}
      </Disclosure>}
      <p className="xm-quiet">선생님이 회차 결과를 공개하면 성적과 해설을 확인할 수 있습니다.</p>
      <Button variant="secondary" disabled={busy} onClick={() => onAction(async () => {})}><RefreshCw size={18} aria-hidden="true"/>최신 상태 확인</Button>
    </Card>
  </>;
  const rows = report.rows.filter(q => printing || filter === 'all' || filter === 'review' && (q.outcome === 'wrong' || q.outcome === 'unanswered') || q.outcome === filter);
  const askPurpose = role==='teacher'&&!examDemo;
  const printForm = <form className={cx('no-print', askPurpose ? 'ui-form' : 'xm-print')} onSubmit={e=>{e.preventDefault();const f=new FormData(e.currentTarget);if(printBusy)return;setPrintBusy(true);setPrintError('');void examApi(`/attempts/${d.attempt.id}/print`,exportPurpose(f)).then(fresh=>{if(!fresh.report)throw Error("현재 공개된 리포트가 없습니다.");setPrintDetail(fresh);setPrintAsk(false);setPrinting(true);}).catch(e=>setPrintError(e.message)).finally(()=>setPrintBusy(false));}}>
    {askPurpose&&<ExportPurposeFields/>}
    {printError&&<Notice tone="danger">{printError}</Notice>}
    <div className="ui-form__actions"><Button type="submit" variant="secondary" disabled={busy||printBusy}><Printer size={18} aria-hidden="true"/>인쇄 / PDF 준비</Button></div>
  </form>;
  return <>{recoveryNotice}
    <PageHeader title={`${d.studentName}의 모의고사 리포트`} sub={`${d.assignment.title} · ${date(d.attempt.submittedAt)} 제출 · ${roleNames[role]} · 채점 버전 ${report.version}`}
      aside={askPurpose ? <Button variant="secondary" className="no-print" disabled={busy||printBusy} onClick={() => setPrintAsk(true)}><Printer size={18} aria-hidden="true"/>인쇄 / PDF 준비</Button> : printForm}/>
    {askPurpose && <Dialog open={printAsk} title="인쇄하는 목적을 남겨 주세요" onClose={() => { if (!printBusy) setPrintAsk(false); }}>{printForm}</Dialog>}
    {report.correction && <Notice tone="warn" title="채점 정정 안내">{report.correction.notice} <span className="num">({date(report.correction.at)} · 채점 버전 {report.version})</span></Notice>}
    <section className="xm-score" aria-label="이번 시험의 결과">
      <div className="xm-score__main"><span>이번 시험의 결과</span><strong className="num">{report.percent === null ? '채점 보류' : <>{report.percent}<small>/ 100</small></>}</strong><p className="num">{report.total ? `${report.correct}/${report.total}문항 정답` : '채점할 유효 문항이 없습니다.'}</p></div>
      <div className="ui-stats"><Stat value={report.correct} label="정답"/><Stat value={report.wrong} label="오답"/><Stat value={report.unanswered} label="미응답"/>{!!report.excluded && <Stat value={report.excluded} label="무효"/>}<Stat value={<>{Math.floor(report.elapsedSec / 60)}<small>분</small> {report.elapsedSec % 60}<small>초</small></>} label="응시 시간"/></div>
    </section>
    <div className="xm-two">
      <Card><h2 className="ui-section-title">영역별로 살펴보기</h2>{report.domains.map(s => <div className="xm-skill" key={s.label}><p><strong>{s.label}</strong><span className="num">{s.correct}/{s.total} · {s.percent}%</span></p><Meter value={s.correct} max={s.total} label={`${s.label} ${s.total}문항 가운데 ${s.correct}문항 정답`}/></div>)}</Card>
      <Card><h2 className="ui-section-title">이번에 확인한 읽기 행동</h2>{report.skills.map(s => <div className="xm-skill" key={s.label}><p><strong>{s.label}</strong><span className="num">{s.correct}/{s.total}</span></p><Meter value={s.correct} max={s.total} label={`${s.label} ${s.total}문항 가운데 ${s.correct}문항 정답`}/></div>)}<p className="xm-quiet">이 시험에서 확인한 문항의 결과입니다. 확인하지 않은 능력까지 판정하지 않습니다.</p></Card>
    </div>
    <Card><h2 className="ui-section-title">{role === 'parent' ? '아이와 함께 살펴볼 점' : '확인한 목표와 다음 학습'}</h2><div className="xm-goals">{report.goals.map(g => <article key={g.label}><p><b>{g.label}</b><strong className="num">{g.correct}/{g.total}</strong></p><p className="xm-quiet">{g.correct === g.total ? '이번 문항에서 모두 정답을 골랐어요.' : '틀리거나 비운 문항의 근거를 다시 살펴봐요.'}</p><Button variant="soft" className="no-print" onClick={() => { const q = report.rows.find(q => q.goal === g.label && (q.outcome === 'wrong' || q.outcome === 'unanswered')) || report.rows.find(q => q.goal === g.label && q.outcome !== 'excluded'); setFilter('all'); setSelected(q.id); setTimeout(() => document.getElementById(`report-${q.id}`)?.scrollIntoView({ behavior: 'smooth' }), 30); }}>관련 문항 보기</Button></article>)}</div></Card>
    {d.attempt.conditions&&<Card><h2 className="ui-section-title">응시 조건</h2><p>{examConditionLabel(d.attempt.conditions)}</p></Card>}
    {!examDemo&&role==='teacher'&&<ReadingSupportReview attempt={d.attempt} busy={busy} onAction={onAction}/>}
    {(d.attempt.note || role === 'teacher') && <Card><h2 className="ui-section-title xm-icon-title"><GraduationCap size={22} aria-hidden="true"/>선생님의 지도 의견</h2>{role === 'teacher' ? <GuardianExamReview detail={original} busy={busy} onAction={onAction}/> : <p className="xm-note">{d.attempt.note}</p>}</Card>}
    <Card>
      <header className="xm-sec"><h2 className="ui-section-title">문항별 리포트</h2><Select className="xm-select no-print" aria-label="문항 필터" value={filter} onChange={e => setFilter(e.target.value)}><option value="all">모든 문항</option><option value="review">오답·미응답</option><option value="correct">정답</option><option value="wrong">오답</option><option value="unanswered">미응답</option>{!!report.excluded && <option value="excluded">채점 제외</option>}</Select></header>
      {!rows.length && <Quiet>이 조건에 해당하는 문항이 없습니다.</Quiet>}{rows.map(q => { const p = d.form.passages.find(p => p.id === q.passageId); const followup = d.followups.find(f => f.questionId === q.id); return <details className="xm-item" key={q.id} id={`report-${q.id}`} open={printing || selected === q.id} onToggle={e => { if (!printing && e.currentTarget.open && selected !== q.id) setSelected(q.id); }}>
        <summary onClick={e => { e.preventDefault(); setSelected(selected === q.id ? '' : q.id); }}><Chip tone={outcomeTones[q.outcome]}>{outcomeLabels[q.outcome]}</Chip><span className="xm-item__title"><b>{q.number}. {q.prompt}</b><small className="num">내 답 {q.choice === null ? '없음' : q.choice + 1} · {q.acceptedAnswers.length ? '인정 답 '+q.acceptedAnswers.map(i=>i+1).join(', ') : '채점 제외'}</small></span><ChevronDown className="xm-item__chev no-print" size={20} aria-hidden="true"/></summary>
        <div className="xm-item__body">
          <p className="xm-quiet">{q.domain} · {q.skill} · {q.goal}</p>
          {q.scenario && <div className="xm-scenario"><b>보기</b><p>{q.scenario}</p></div>}
          <div className="xm-two">
            <div className="xm-col"><h3 className="xm-h">선지마다 이유가 있어요</h3>{q.options.map((o, i) => <div key={i} className="xm-choice" data-answer={q.acceptedAnswers.includes(i) ? '' : undefined} data-mine={i === q.choice ? '' : undefined}><p><span className="xm-no">{i + 1}</span><strong>{o}</strong></p>{(q.acceptedAnswers.includes(i) || i === q.choice) && <p className="xm-choice__tags">{q.acceptedAnswers.includes(i) && <Chip tone="ok"><Check size={14} aria-hidden="true"/>인정 답</Chip>}{i === q.choice && <Chip tone="action">내 선택</Chip>}</p>}<p className="xm-choice__why">{q.reasons[i]}</p></div>)}</div>
            <div className="xm-col">{!q.correction&&<h3 className="xm-h">판단의 근거</h3>}{q.evidence.map(id => <EvidenceReference passage={p} id={id} key={id}/>)}<h3 className="xm-h">{q.correction?'변경된 채점 기준':'이렇게 생각해 보세요'}</h3><p>{q.explanation}</p>{!q.correction&&<p className="xm-observe">{q.outcome === 'correct' ? '이번 문항의 정답을 골랐습니다. 판단에 쓴 근거도 확인해 보세요.' : q.choice === null ? '답을 남기지 않았습니다. 내용을 이해하지 못했다고 단정하지 않고 추가로 확인합니다.' : `선택한 선지에서 확인할 점: ${q.reasons[q.choice]} 실제 생각은 후속 질문으로 확인합니다.`}</p>}{role === 'parent' && q.outcome !== 'excluded' && <div className="xm-family"><p><HeartHandshake size={18} aria-hidden="true"/><strong>함께 나눌 질문</strong></p><p>“어느 문장을 보면 이 답을 판단할 수 있을까? 다른 답 하나는 왜 고르지 않았는지 말해 줄래?”</p></div>}
            {role === 'teacher' && <Button variant="soft" className="no-print" disabled={busy || !!followup || !d.assignment.studentPublishedAt || q.outcome === 'excluded'} onClick={() => onAction(async () => { await examApi(`/attempts/${d.attempt.id}/followups`, { questionId: q.id }); })}>{followup ? '보충학습 배정됨' : '이 문항 보충·새 글 확인 배정'}</Button>}</div>
          </div>
          <Disclosure summary="전체 지문과 근거 위치 펼치기"><Passage passage={p} evidence={q.evidence}/></Disclosure>
          {followup && <Followup key={`${followup.id}:${followup.reviewedAt}:${followup.completedAt}`} followup={followup} role={role} busy={busy} onAction={onAction}/>}
        </div>
      </details>; })}
    </Card>
    <p className="xm-foot">{report.total ? `유효 문항당 1점 · 미응답 0점 · 환산점수 = 정답 수 ÷ ${report.total} × 100 (소수 첫째 자리).` : '모든 문항이 무효라 채점을 보류합니다.'} 새 글 확인은 별도 활동입니다.</p>
  </>;
}

function Followup({ followup: f, role, busy, onAction }: { followup: ExamFollowup; role: ExamRole; busy: boolean; onAction: (a: () => Promise<void>) => void }) {
  const [reflection, setReflection] = useState(f.reflection || ''), [choice, setChoice] = useState<number | null>(null), [evidence, setEvidence] = useState('');
  return <section className="xm-follow"><h3>다음 학습 · {f.goal}</h3>{f.excluded && <p>무효 문항에서 이어진 보충 기록입니다. 모의고사 기반 보충 학습 집계에서 제외됩니다.</p>}{f.reflection && <div className="xm-follow__box"><b>원문 복습에서 남긴 생각</b><p>{f.reflection}</p></div>}
    {role === 'student' && !f.reviewedAt && <><p>위의 본문 근거와 선지 해설을 보고, 다시 알게 된 점을 한 문장으로 적어요.</p><Field label="나의 복습 메모"><TextArea value={reflection} onChange={e => setReflection(e.target.value)} maxLength={1000} rows={3}/></Field><div className="ui-form__actions"><Button variant="soft" disabled={busy || !reflection.trim()} onClick={() => onAction(async () => { await examApi(`/followups/${f.id}/review`, { reflection }); })}>복습 기록하고 새 글 열기</Button></div></>}
    {f.reviewedAt && f.transfer && <><h4>{f.transfer.title} <Chip>{f.fresh ? '새 글 확인' : '이전에 열린 글 · 추가 연습'}</Chip></h4><p className="xm-follow__text">{f.transfer.text}</p>{f.transfer.table && <div className="xm-tablewrap" tabIndex={0} role="region" aria-label={f.transfer.table.caption}><table className="ui-table"><caption>{f.transfer.table.caption}</caption><thead><tr>{f.transfer.table.columns.map((column, index) => <th key={index} scope="col">{column}</th>)}</tr></thead><tbody>{f.transfer.table.rows.map((row, index) => <tr key={index}><th scope="row">{row[0]}</th>{row.slice(1).map((cell, i) => <td key={i}>{cell}</td>)}</tr>)}</tbody></table></div>}<strong>{f.transfer.prompt}</strong>{f.completedAt ? <><p className="num">선택 답 {f.result.choice + 1} · 정답 {f.result.answer + 1} · {f.result.correct ? '정답 확인' : '다시 살펴보기'}</p><p>작성한 근거: {f.result.evidence}</p><blockquote className="xm-quote xm-evidence">{f.result.expectedEvidence}</blockquote><p>{f.result.explanation}</p><small className="xm-quiet">작성 근거는 교사 검토 대상입니다. 선택 정답만으로 목표 달성을 확정하지 않습니다.</small></> : role === 'student' ? <><fieldset className="xm-fieldset ui-options"><legend className="ui-field__label">새 글의 답 선택</legend>{f.transfer.options.map((o, i) => <label className="ui-option" data-on={choice === i ? '' : undefined} key={i}><input className="sr-only" name={f.id} type="radio" checked={choice === i} onChange={() => setChoice(i)}/><span className="ui-option__no">{i + 1}</span><span>{o}</span></label>)}</fieldset><Field label="판단에 사용한 본문 근거"><TextArea rows={3} value={evidence} onChange={e => setEvidence(e.target.value)} maxLength={1000}/></Field><div className="ui-form__actions"><Button variant="soft" disabled={busy || choice === null || !evidence.trim()} onClick={() => onAction(async () => { await examApi(`/followups/${f.id}/complete`, { choice, evidence }); })}>답과 근거 제출</Button></div></> : <p>새 글 확인을 기다리고 있습니다.</p>}</>}
    {!f.reviewedAt && role !== 'student' && <p>학생이 원문 복습을 시작하면 수행 기록이 연결됩니다.</p>}
    {f.teacherReview && <div className="xm-follow__box"><strong>교사 근거 검토 · {f.teacherReview.outcome === 'supported' ? '적절한 근거 확인' : '추가 확인 필요'}</strong><p>{f.teacherReview.comment}</p><small className="num">{f.teacherReview.teacherName} · {date(f.teacherReview.at)}</small></div>}
    {f.completedAt && role === 'teacher' && <form className="ui-form no-print" onSubmit={e => { e.preventDefault(); const data = new FormData(e.currentTarget); onAction(async () => { await examApi(`/followups/${f.id}/feedback`, { outcome: field(data, 'outcome'), comment: field(data, 'comment') }); }); }}><h4>새 글의 작성 근거 검토</h4><Field label="판단"><Select name="outcome" defaultValue={f.teacherReview?.outcome || 'supported'}><option value="supported">적절한 근거 확인</option><option value="needs_review">추가 확인 필요</option></Select></Field><Field label="후속 지도 의견"><TextArea name="comment" required maxLength={1000} defaultValue={f.teacherReview?.comment || ''}/></Field><div className="ui-form__actions"><Button type="submit" variant="secondary" disabled={busy}>근거 검토 저장</Button></div></form>}
  </section>;
}
