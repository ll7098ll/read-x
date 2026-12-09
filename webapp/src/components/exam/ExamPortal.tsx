import {RestoreAccountPanel} from './RestoreAccountPanel';
import { AnswerProgress } from './AnswerProgress';
import React, { useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, BookOpen, CheckCircle2, Clock3, GraduationCap, HeartHandshake, Printer, RefreshCw, ShieldCheck, Users } from 'lucide-react';
import { examApi, examDemo } from '../../services/examApi';
import {useVisibleReportCheck} from '../../services/useVisibleReportCheck';
import { draftStore } from '../../services/draftCache';
import type { ExamDashboard, ExamDetail, ExamForm, ExamFollowup, ExamRole, ExamStatistics, ExamUser } from '../../types/exam';
import '../../exam.css';
import { BrandHeader } from '../layout/BrandHeader';
import { PageHeading, Dialog } from '../common/DesignSystem';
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
const roleNames = { teacher: '교사 수업실', student: '학생 시험실', parent: '학부모 리포트' };
const field = (data: FormData, key: string) => String(data.get(key) || '');
const status = (value: string) => value === 'in_progress' ? '응시 중' : value === 'auto_submitted' ? '시간 종료 제출' : '제출 완료';

function Empty({ children }: { children: React.ReactNode }) { return <div className="ex-empty"><BookOpen size={28}/><p>{children}</p></div>; }
function ErrorMessage({ message }: { message: string }) { return message ? <div className="ex-error" role="alert">{message}</div> : null; }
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
    catch (e) { setError(e.message); } finally { setReady(true); }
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
  useEffect(() => { const previous=document.title; document.title=session?.commissioning?'ReadX · 운영 전 설정':homeMode?'ReadX · 배움 기록':learningMode?'ReadX · 읽기 수업':managementMode?'ReadX · 학원 운영':noticesMode?'ReadX · 알림':reviewMode?'ReadX · 검토할 기록':'ReadX · 모의고사 센터'; return ()=>{document.title=previous;}; },[session?.commissioning,homeMode,learningMode,managementMode,noticesMode,reviewMode]);
  useEffect(()=>{if(user && !session?.commissioning && !user.processingRestricted && !mfaGate && recordId && !homeMode && !learningMode && !managementMode) void run(()=>open(recordId));},[recordId,user?.id,session?.commissioning,homeMode,learningMode,managementMode,mfaGate]);
  const reading = user?.role === 'student' && detail?.attempt.status === 'in_progress';
  if(session?.commissioning) return <main id="main-content" className="rx-workspace ex-app" tabIndex={-1}>
    <PageHeading eyebrow="학원 운영자" title="운영 전 설정" description="첫 운영자 계정의 추가 인증을 설정하고 개인정보 안내문과 등록 시험지를 확인하세요."
      action={user&&<button disabled={busy} onClick={()=>run(async()=>{await examApi('/logout',{});await init();})}>로그아웃</button>}/>
    <ErrorMessage message={error}/>
    {!user ? <AccountForm setup={false} commissioning busy={busy} onSubmit={body=>run(async()=>{await examApi('/login',body);await init();})}/>
      : mfaGate ? <MfaPanel user={user} onChanged={init} gate/> : <>
        <PrivacyPanel user={user} people={[]} onChanged={init} commissioning/>
        <section className="ex-card"><h2>운영 준비 정보</h2>{commissionStatus ? <>
          <p>운영 DB 식별자 <code>{commissionStatus.databaseId}</code></p>
          <p>개인정보 안내문 {commissionStatus.policyVersion ? `${commissionStatus.policyVersion} 게시 완료` : '게시 대기'}</p>
          {commissionStatus.policySha256&&<p>게시된 안내문 해시 <code style={{overflowWrap:'anywhere'}}>{commissionStatus.policySha256}</code></p>}
          <h3>등록 시험지</h3>
          {commissionStatus.forms.length ? <ul>{commissionStatus.forms.map(form=><li key={form.id}>초등 {form.grade}학년 · {form.title} ({form.version})</li>)}</ul> : <p>현재 등록된 시험지가 없습니다. 검토·승인된 카탈로그를 서버에 연결한 뒤 다시 시작해 주세요.</p>}
        </> : <p>등록 상태를 확인하고 있습니다.</p>}</section>
      </>}
  </main>;
  return <>
    <BrandHeader exam={{ user: user || null, role: requestedRole, reading, busy, demo: examDemo, onLogout: () => run(async () => { await examApi('/logout', {}); setSession({ user: null, setupRequired: false }); setDashboard(null); setDetail(null); }), onOverview: () => run(async () => { if (learningMode || managementMode || homeMode || noticesMode || reviewMode) window.location.hash = examPath(user.role); setDetail(null); if (user) await refresh(); }) }}/>
    <main id="main-content" className={`rx-workspace ex-app ${reading ? "rx-workspace-reading" : ""}`} tabIndex={-1}>
      {examDemo && <div className="ex-demo-bar no-print"><div><strong>계정 없이 모의고사 체험</strong><p>답안은 이 브라우저에 저장됩니다. 제출하면 결과가 바로 열려요.</p></div><nav aria-label="모의고사 체험 역할">{(['student', 'teacher', 'parent'] as ExamRole[]).map(role => <a key={role} href={examPath(role)} aria-current={(user?.role || requestedRole || 'student') === role ? 'page' : undefined}>{role === 'student' ? '학생' : role === 'teacher' ? '교사' : '학부모'}</a>)}</nav></div>}
      <ErrorMessage message={error}/>{message && <div className="ex-success" role="status">{message}</div>}
      {!examDemo&&user?.role==='parent'&&!managementMode&&<p className="workspace-account-note"><a href={managementPath('parent')}>보호자 확인·동의와 연결 자녀 관리</a> · 계정 설정에서 안내문 확인, 동의 선택, 철회를 진행할 수 있습니다.</p>}
      {!ready ? <Empty>모의고사 센터를 여는 중입니다.</Empty> : !session || !user ? <AccountForm setup={!!session?.setupRequired} busy={busy} onSubmit={(body) => run(async () => { await examApi(session?.setupRequired ? "/setup" : "/login", body); await init(); })}/> : user.restoreCredentialHold ? <RestoreAccountPanel user={user} onChanged={init}/> : mfaGate ? <MfaPanel user={user} onChanged={init} gate/> : user.processingRestricted ? <RestrictedAccountPanel user={user} onChanged={init}/> : !dashboard ? <Empty>학급 정보를 불러오는 중입니다.</Empty> : reviewMode ? <TeacherReviewQueue key={user.id}/> : noticesMode ? <NotificationInbox key={user.id}/> : homeMode ? <OverviewDashboard user={user}/> : managementMode ? <OrganizationPanel user={user} onChanged={init}/> : learningMode ? <LearningPortal key={user.id} user={user} users={dashboard.users} classes={dashboard.classes || []} initialRunId={recordId} initialAssignmentId={initialAssignmentId} showAssistance={showAssistance}/> : detail ? <>
          <button className="ex-back no-print" onClick={() => run(async () => { setDetail(null); await refresh(); })}><ArrowLeft size={16}/> 모의고사 목록</button>
          {!examDemo&&user.role==='student'&&<ActivityAssistance key={detail.attempt.id} kind="exam" recordId={detail.attempt.id}
            active={detail.attempt.status==='in_progress'} openOnLoad={showAssistance}/>}
          {user.role === 'student' && detail.attempt.status === 'in_progress' ? <ExamPlayer key={detail.attempt.id} detail={detail} user={user} readServer={choices => open(detail.attempt.id,undefined,choices)}/> :
            <>{!showResult&&<p role="status">모의고사 결과의 공개 상태를 확인하고 있어요.</p>}
              <div hidden={!showResult}>
                <ResultView key={detail.attempt.id+':'+!!detail.report} detail={detail} role={user.role} busy={busy}
                  onAction={action=>run(async()=>{await action();await open(detail.attempt.id);await refresh();})}/>
              </div>
            </>}
        </> : <>
          <PageHeading eyebrow={`${user.className} · READX ASSESSMENT`} title={user.role === 'teacher' ? '우리 반의 읽기를 살펴요' : user.role === 'parent' ? '아이의 답에서 시작하는 대화' : `${user.name}의 모의고사`} description={user.role === 'teacher' ? '시험 배정부터 문항 분석, 후속 지도까지 연결합니다.' : user.role === 'parent' ? '학생 화면에서 제출한 결과와 다음 학습을 확인하세요.' : '차분히 읽고, 생각하고, 나의 답을 남겨 보세요.'} action={<button disabled={busy} onClick={() => run(async () => { await refresh(); setMessage('최신 기록을 불러왔습니다.'); })}><RefreshCw size={16}/> 새로고침</button>}/>
          <div className="ex-meta"><span><ShieldCheck size={15}/> 답안 자동 저장</span></div>
          {user.role === 'teacher' ? <TeacherDashboard dashboard={dashboard} busy={busy} onOpen={id => run(() => open(id))} onAction={action => run(async () => { await action(); await refresh(); })}/> :
            <LearnerDashboard dashboard={dashboard} busy={busy} onOpen={(id, questionId) => run(() => open(id, questionId))} onStart={(id,scheduleRevision=0) => run(async () => { const a = await examApi(`/assignments/${id}/start`, {scheduleRevision}); await open(a.attempt.id); await refresh(); })}/>}
        </>}
      <p className="ex-report-method">모의고사 점수는 해당 회차에서 확인한 수행을 보여 줍니다.</p>
    </main>
  </>;
}

function TeacherDashboard({ dashboard: d, busy, onAction, onOpen }: { dashboard: ExamDashboard; busy: boolean; onAction: (a: () => Promise<void>) => void; onOpen: (id: string) => void }) {
  const [tab, setTab] = useState('exams'), [selected, setSelected] = useState<string[]>([]);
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
  return <>
    {!!d.classes?.length && <label>현재 반<select value={classId} onChange={e=>{setClassId(e.target.value);setSelected([]);setInvites([]);}}>{d.classes.filter(c=>c.active).map(c=><option value={c.id} key={c.id}>{c.name}</option>)}</select></label>}
    <div className="ex-summary"><div><span>우리 반 학생</span><strong>{pupils.length}<small>명</small></strong></div><div><span>배정 회차</span><strong>{scheduled.length}<small>회</small></strong></div><div><span>제출된 응시</span><strong>{submitted.length}<small>건</small></strong></div><div><span>보호자 공개 대기</span><strong>{submitted.filter(a => !a.parentPublishedAt).length}<small>건</small></strong></div></div>
    <nav className="ex-tabs no-print" aria-label="교사 모의고사 메뉴">{[['exams', '시험 운영'], ['roster', '학생·보호자'], ['analysis', '문항 분석']].map(([key, label]) => <button key={key} disabled={busy} aria-current={tab === key ? 'page' : undefined} onClick={() => { if(key!==tab)setInvites([]);setTab(key); setPreview(null); }}>{label}</button>)}</nav>
    {tab === 'roster' && <section className="ex-card"><h2><Users size={20}/> 학생과 보호자</h2>
      {!examDemo && <RosterForm key={`${roster.length}-${classId}`} classes={d.classes} initialClassId={classId} busy={busy} onSubmit={body => onAction(async () => {
        const result=await examApi<{invites?:ActivationInvite[]}>('/roster',body);
        setInvites(result.invites??[]);
      })}/>}
      <IssuedActivationCodes invites={invites} onClose={()=>setInvites([])}/>
      {roster.map(p => <article className="ex-person" key={p.id}><strong>{p.name}</strong>{p.onboardingPending&&<small>첫 비밀번호 설정 대기</small>}<small>보호자 · {d.users.filter(u => u.role === 'parent' && u.childIds.includes(p.id)).map(u => u.name).join(', ')||'확인·동의 대기'}</small></article>)}
    </section>}
    {tab === 'exams' && <>
      <section className="ex-card"><div className="ex-section-title"><h2>시험 배정</h2>{form && <button disabled={busy} onClick={() => { if (currentPreview) { setPreview(null); return; } onAction(async () => { const result = await examApi('/forms/' + form.id); setPreview(result.form); }); }}><BookOpen size={17}/>{currentPreview ? '미리보기 닫기' : '시험지·해설 검토'}</button>}</div>
        {forms.length ? <label>시험지<select value={form?.id ?? ''} onChange={e => { setFormId(e.target.value); setPreview(null); }}>
          <option value="">시험지 선택</option>
          {grades.map(grade=><optgroup key={grade} label={`초등 ${grade}학년`}>
            {forms.filter(item=>item.grade===grade).map(item=><option key={item.id} value={item.id}>{item.title} · {item.count}문항</option>)}
          </optgroup>)}
        </select></label> : <Empty>배정 가능한 시험지가 없습니다. 검토한 시험지를 등록하면 여기에 표시됩니다.</Empty>}
        {currentPreview && <div className="ex-preview">{currentPreview.passages.map(p => <section key={p.id}><Passage passage={p}/>{p.questions.map((q: any) => <div className="ex-preview-question" key={q.id}><strong>{q.number}. {q.prompt}</strong>{q.scenario && <blockquote>{q.scenario}</blockquote>}<ol>{q.options.map((o, i) => <li key={i}>{o}{i === q.answer && ' ✓ 정답'}<small>{q.reasons[i]}</small></li>)}</ol><p>{q.explanation}</p></div>)}</section>)}</div>}
        {form && <form key={form.id + ':' + form.version} onSubmit={e => { e.preventDefault(); const f = new FormData(e.currentTarget); onAction(async () => { await examApi('/assignments', { title: field(f, 'title'), formId: form.id, formVersion: form.version, formHash: form.contentHash, classId: classId || undefined, opensAt: fromKst(field(f, 'opens')), closesAt: fromKst(field(f, 'closes')), studentIds: selected }); setSelected([]); }); }}>
          <div className="ex-fields"><label>회차 이름<input name="title" defaultValue={form.title} required maxLength={100}/></label><label>응시 시작 (한국 시간)<input name="opens" type="datetime-local" defaultValue={localDate(d.serverNow - 60000)} required/></label><label>응시 마감 (한국 시간)<input name="closes" type="datetime-local" defaultValue={localDate(d.serverNow + 7 * 86400000)} required/></label></div>
          <fieldset><legend>배정 학생 {selected.length}명</legend>{pupils.length ? <><label className="ex-check"><input type="checkbox" checked={selected.length === pupils.length} onChange={e => setSelected(e.target.checked ? pupils.map(p => p.id) : [])}/> 전체 선택</label><div className="ex-student-checks">{pupils.map(p => <label className="ex-check" key={p.id}><input type="checkbox" checked={selected.includes(p.id)} onChange={e => setSelected(e.target.checked ? [...selected, p.id] : selected.filter(id => id !== p.id))}/>{p.name}</label>)}</div></> : <p>학생·보호자 메뉴에서 학생을 먼저 등록해 주세요.</p>}</fieldset>
          <p className="ex-muted">{form.count}문항 · {examDuration(form.durationSec)} · 버전 {form.version}. {form.editorialNotice}</p><button className="ex-primary" disabled={busy || !selected.length}>선택한 학생에게 시험 배정 <ArrowRight size={16}/></button>
        </form>}</section>
      <h2 className="ex-heading">배정한 시험과 응시 현황</h2>{!d.assignments.length && <Empty>학생을 선택하고 첫 시험을 배정해 주세요.</Empty>}
      {d.assignments.map(a => <section key={a.id} className="ex-card"><div className="ex-section-title"><div><h3>{a.title}</h3><p>{a.cancelledAt?`취소 시간 ${date(a.cancelledAt)}`:`${date(a.opensAt)} ~ ${date(a.closesAt)} · ${a.studentIds.length}명`}</p></div><span className="ex-badge">{a.cancelledAt?'배정 취소':a.studentPublishedAt ? '학생 결과 공개' : '결과 비공개'}</span></div>
        {!a.cancelledAt&&<>
        {a.canChangeSchedule&&<ExamSchedulePanel key={a.id+':'+a.scheduleRevision} assignment={a} classes={d.classes??[]}
          students={d.users} forms={forms} at={d.serverNow} busy={busy} onAction={onAction}/>}
        <div className="ex-table-wrap"><table><thead><tr><th>학생</th><th>상태</th><th>저장 답안</th><th>최근 저장</th><th>보호자</th><th>결과</th></tr></thead><tbody>{a.studentIds.map(id => { const attempt = d.attempts.find(v => v.assignmentId === a.id && v.studentId === id); const enrollmentEnded=a.endedEnrollmentStudentIds?.includes(id); return <tr key={id}><td>{name(id)}{!attempt&&!enrollmentEnded&&a.supportPlans?.filter(plan=>plan.studentId===id&&(plan.extraMinutes||plan.readAloud)).map(plan=><small className="ex-muted" key={id}><br/>{plan.extraMinutes>0?`추가 ${plan.extraMinutes}분`:''}{plan.extraMinutes>0&&plan.readAloud?' · ':''}{plan.readAloud?'지문 읽기 승인':''}</small>)}</td><td>{attempt ? status(attempt.status) : enrollmentEnded ? '재원 변경 · 시작 종료' : a.closedAt ? '미응시 · 종료' : '미응시'}</td><td>{attempt ? `${attempt.answered}/${a.count}` : '—'}</td><td>{date(attempt?.lastSavedAt)}</td><td>{attempt?.parentPublishedAt ? '공개' : '비공개'}</td><td>{attempt && <button disabled={busy} onClick={() => onOpen(attempt.id)}>{attempt.status === 'in_progress' ? '진행 보기' : '개인 리포트'}</button>}</td></tr>; })}</tbody></table></div>
        {!examDemo && d.user.isOwner && !a.closedAt && a.closesAt>d.serverNow && <ExamSupportPanel key={'support:'+a.scheduleRevision} assignment={a}
          students={d.users.filter(u=>u.role==='student'&&u.classId===a.classId&&u.active!==false&&
            (!u.studentStatus||u.studentStatus==='enrolled')&&(!u.validUntil||u.validUntil>d.serverNow)&&
            (!u.consentStatus||['granted','synthetic'].includes(u.consentStatus))&&a.studentIds.includes(u.id)&&
            !d.attempts.some(attempt=>attempt.assignmentId===a.id&&attempt.studentId===u.id))}
          owner={d.user} busy={busy} onAction={onAction}/>}
        {!examDemo && d.user.isOwner && <ExamGradingPanel key={'grading:'+a.scheduleRevision} assignment={a} user={d.user} busy={busy} onAction={onAction}/>}
        {!a.studentPublishedAt && <div className="ex-release"><p>결과를 공개하면 이 회차는 종료되어 미응시 학생은 새로 시작할 수 없습니다. 응시 중인 학생이 있으면 공개되지 않습니다.</p><button disabled={busy} onClick={() => { if (window.confirm('이 회차를 종료하고 학생에게 정답·해설을 공개할까요? 미응시 학생은 이후 시작할 수 없습니다.')) onAction(async () => { await examApi(`/assignments/${a.id}/release`, {scheduleRevision:a.scheduleRevision??0,publicationVersion:a.publicationVersion??0,gradingVersion:a.gradingVersion??1}); }); }}>회차 종료하고 학생 결과 공개</button></div>}
        </>}
      </section>)}
    </>}
    {tab === 'analysis' && <section className="ex-card"><div className="ex-section-title"><h2>실제 답안으로 보는 문항 분석</h2><select aria-label="분석 회차" value={scheduled.some(a=>a.id===statsId)?statsId:''} onChange={e => loadStats(e.target.value)}><option value="">회차 선택</option>{scheduled.map(a => <option key={a.id} value={a.id}>{a.title}</option>)}</select>{scheduled.some(a=>a.id===statsId) && <button disabled={busy} onClick={() => loadStats(statsId)}>통계 새로고침</button>}</div>
      {!stats||!scheduled.some(a=>a.id===statsId) ? <Empty>분석할 회차를 선택하세요.</Empty> : <>
        <p>유효 제출 {stats.totalSubmitted}명 / 배정 {stats.assignedCount}명 · 채점 버전 {stats.version}</p>
        {!!stats.groups.length&&<label>비교할 응시 조건<select value={stats.condition??''} disabled={busy} onChange={e=>loadStats(statsId,e.target.value)}>
          {stats.groups.map(group=><option key={group.key} value={group.key}>{examConditionLabel(group.conditions)} · {group.count}명</option>)}
        </select></label>}
        {!!stats.count&&<p>선택한 조건의 제출자 {stats.count}명으로 계산합니다.</p>}{!stats.count ? <Empty>아직 제출된 답안이 없습니다.</Empty> : stats.rows.map(q => <details className="ex-item-stat" key={q.id}><summary><span>{String(q.number).padStart(2, '0')}</span><b>{q.prompt}</b><em>{q.excluded ? '채점 제외' : `${q.correct}/${stats.count} 정답 · ${Math.round((q.correct ?? 0) / stats.count * 100)}%`}</em></summary><p className="ex-muted">{q.goal} · 학생 이름을 누르면 해당 응시의 문항별 리포트로 이동합니다.</p>{q.choices.map((c, i) => <div className="ex-distribution" key={i}><div><b>{i + 1} {q.acceptedAnswers.includes(i) && '✓'}</b><span>{c.label}</span><strong>{c.count}명</strong></div><progress value={c.count} max={stats.count}/><div className="ex-name-list">{c.studentIds.map(id => <button key={id} onClick={() => { const a = d.attempts.find(a => a.assignmentId === statsId && a.studentId === id); if (a) onOpen(a.id); }}>{name(id)}</button>)}</div></div>)}<p>미응답 {q.unanswered.length}명 · {q.unanswered.map(name).join(', ') || '없음'}</p></details>)}</>}
    </section>}
  </>;
}

function LearnerDashboard({ dashboard: d, busy, onOpen, onStart }: { dashboard: ExamDashboard; busy: boolean; onOpen: (id: string, questionId?: string) => void; onStart: (id: string, scheduleRevision?:number) => void }) {
  const [retryError, setRetryError] = useState('');
  const [intro, setIntro] = useState<{id:string;revision:number}|null>(null), [child, setChild] = useState('');
  const parent = d.user.role === 'parent';
  const children = d.user.childIds ?? [];
  const studentId = parent ? children.includes(child) ? child : children[0] ?? '' : d.user.id;
  const assignments = d.assignments.filter(a => a.studentIds.includes(studentId));
  return <>{parent && <label className="ex-child-select">연결 자녀<select value={studentId} onChange={e => setChild(e.target.value)}>{!studentId&&<option value="">연결 자녀 없음</option>}{d.users.filter(u => children.includes(u.id)).map(u => <option key={u.id} value={u.id}>{u.name}</option>)}</select></label>}
    {!assignments.length && <Empty>{parent ? '연결 자녀에게 배정된 시험이 아직 없습니다.' : '아직 배정된 시험이 없어요. 선생님의 안내를 기다려 주세요.'}</Empty>}
    <div className="ex-exam-cards">{assignments.map(a => { const attempt = d.attempts.find(v => v.assignmentId === a.id && v.studentId === studentId); const available = d.serverNow >= a.opensAt && d.serverNow < a.closesAt && !a.closedAt;
      const revision=a.scheduleRevision??0;
      return <section className="ex-card ex-exam-card" key={a.id}><span className="ex-eyebrow">초{a.grade} · 버전 {a.formVersion}</span><h2>{a.title}</h2><div className="ex-card-facts"><span>{a.passageCount}개 지문</span><span>{a.count}문항</span><span>{examDuration(a.durationSec)}</span><span>보기 {a.optionCounts.join("·")}개</span></div><p className="ex-muted">응시 기간 (한국 시간)<br/>{date(a.opensAt)} ~ {date(a.closesAt)}</p>
        {parent ? attempt ? <><span className="ex-badge">공개된 시험 결과</span><button className="ex-primary" disabled={busy} onClick={() => onOpen(attempt.id)}>자녀 리포트 보기 <ArrowRight size={16}/></button></> : <p className="ex-waiting">선생님이 결과를 공개하면 자녀 리포트가 여기에 연결됩니다.</p> :
          attempt ? <><span className="ex-badge">{status(attempt.status)}</span><button className="ex-primary" disabled={busy} onClick={() => onOpen(attempt.id)}>{attempt.status === 'in_progress' ? '이어서 풀기' : a.studentPublishedAt ? '성적·문항 리포트' : '제출 확인·공개 대기'}<ArrowRight size={16}/></button></> : <button className="ex-primary" disabled={busy || !available} onClick={() => setIntro({id:a.id,revision})}>{available ? '응시 안내 보기' : a.closedAt || d.serverNow >= a.closesAt ? '응시 종료' : '시작 전'}</button>}
        {available&&intro?.id===a.id&&intro.revision===revision && <div className="ex-intro"><h3>시작 전에 확인해요</h3><ul><li>{a.passageCount}개 지문과 {a.count}문항을 풀어요.</li><li>휴대전화에서는 지문 보기와 문제 보기를 오갈 수 있어요.</li>{a.hasIllustration&&<li>그림 아래에서 그림을 글로 볼 수 있어요.</li>}<li>답은 자동 저장되고, 제출 전에는 바꿀 수 있어요.</li><li>시작하면 시간이 흐르며 창을 닫아도 멈추지 않아요.</li>{!!a.support?.extraMinutes&&<li>승인된 추가 시간은 {a.support.extraMinutes}분이에요. 회차 마감까지만 사용할 수 있어요.</li>}
          {a.support?.readAloud&&<li>지문 읽기 지원을 받으려면 시작 전에 선생님과 함께 준비해요.</li>}
          <li>지금 시작하면 최대 {examDuration(Math.min(a.durationSec+(a.support?.extraMinutes??0)*60, Math.max(0, Math.floor((a.closesAt - d.serverNow) / 1000))))} 풀 수 있어요.</li><li>제출 후 선생님이 결과를 공개하면 정답·해설과 리포트를 볼 수 있어요.</li></ul><button className="ex-primary" disabled={busy} onClick={() => {setIntro(null);onStart(a.id,revision);}}>시험 시작</button><button onClick={() => setIntro(null)}>나중에 시작</button></div>}
      </section>;
    })}</div>
    {examDemo && !parent && <button className="ex-secondary" disabled={busy} onClick={async () => { try { setRetryError(''); const next = await examApi('/demo/new', {}); onStart(next.assignment.id); } catch (e) { setRetryError(e.message); } }}><RefreshCw size={16}/> 새로 응시하기</button>}
    <ErrorMessage message={retryError}/>
    <h2 className="ex-heading">다음 학습</h2>{!d.followups.some(f => f.studentId === studentId) ? <Empty>선생님이 문항에 맞는 보충학습을 배정하면 여기에 표시됩니다.</Empty> : d.followups.filter(f => f.studentId === studentId).map(f => <article className="ex-followup-row" key={f.id}><div><strong>{f.goal}</strong><p>{f.excluded ? '무효 문항의 보충 기록 · 집계 제외' : f.completedAt ? `새 글 확인 완료 · 선택 답 ${f.result?.correct ? '정답' : '오답'} · 작성 근거는 교사 확인 대상` : f.reviewedAt ? '원문 복습 완료 · 새 글 확인 대기' : '문항 근거 다시 보기'}</p></div><button disabled={busy} onClick={() => onOpen(f.attemptId, f.questionId)}>{parent ? '학습 기록 보기' : '리포트에서 학습하기'}</button></article>)}
  </>;
}

type Pending = { id: string; choice: number | null; seq: number };
function ExamPlayer({ detail: d, user, readServer }: { detail: ExamDetail; user: ExamUser; readServer: (choices?:Record<string,number|null>) => Promise<ExamDetail> }) {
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
  if(!hydrated)return <section className="ex-card" role="status">서버 답안과 보관된 초안을 확인하고 있습니다. 제한 시간은 계속 흐릅니다.</section>;
  return <section className={`ex-player ${large ? 'ex-large' : ''}`}>
    <div className="ex-exam-bar"><div><span className="ex-eyebrow">초{d.assignment.grade} · 버전 {d.assignment.formVersion}</span><h1>{d.assignment.title}</h1><small role="status">{examDemo ? saveState.replace(/서버/g, "브라우저") : saveState}</small></div><div className="ex-timer" role="timer" aria-label={`남은 시간 ${Math.floor(remaining / 60)}분 ${remaining % 60}초`}><Clock3 size={20}/>{Math.floor(remaining / 60)}:{String(remaining % 60).padStart(2, '0')}</div><button aria-pressed={large} onClick={() => setLarge(!large)}>큰 글자 {large ? '켜짐' : '보기'}</button><button disabled={editingPaused} onClick={() => { void sync(); }}>저장 재시도</button></div>
    {d.attempt.conditions&&(d.attempt.conditions.extraMinutes>0||d.attempt.conditions.readAloud)&&<p className="ex-card">응시 조건 · {examConditionLabel(d.attempt.conditions)}</p>}
    <ErrorMessage message={error}/>{(recheck||closed||lastSubmission.current||!remaining)&&<button disabled={submitting||checking} onClick={()=>void refreshAnswers(recheck)}>{checking?'확인 중…':recheck?'서버 답안 불러오기':'제출 상태 확인'}</button>}<p role="status">{cacheStatus}</p>{cacheError&&<p className="ex-error" role="alert">{cacheError} 서버 저장 완료를 확인하기 전에는 이 화면을 닫지 마세요.</p>}<div className="ex-mobile-tabs"><button aria-pressed={pane === 'reading'} onClick={() => setPane('reading')}>지문 보기</button><button aria-pressed={pane === 'questions'} onClick={() => setPane('questions')}>문제 보기</button></div>
    <div className="ex-player-grid"><div className={`ex-reading-column ${pane === 'reading' ? 'ex-mobile-active' : ''}`}><Passage passage={current}/></div><div className={`ex-questions-column ${pane === 'questions' ? 'ex-mobile-active' : ''}`}>{current.questions.map(q => <article className="ex-question" id={`question-${q.id}`} key={q.id}><div className="ex-question-heading"><span>문항 {q.number}</span><button disabled={editingPaused} aria-pressed={flags.includes(q.id)} onClick={() => flag(q.id)}>{flags.includes(q.id) ? '★ 다시 보기 표시됨' : '☆ 다시 보기'}</button></div><h3>{q.prompt}</h3>{q.scenario && <blockquote><b>보기</b>{q.scenario}</blockquote>}<fieldset disabled={editingPaused}><legend className="ex-sr">{q.number}번 답 선택</legend>{q.options.map((o, i) => <label className={`ex-option ${answers[q.id] === i ? 'selected' : ''}`} key={i}><input type="radio" name={q.id} checked={answers[q.id] === i} onChange={() => choose(q.id, i)}/><span>{i + 1}</span><b>{o}</b></label>)}</fieldset><button className="ex-clear" disabled={answers[q.id] == null || editingPaused} onClick={() => choose(q.id, null)}>선택 지우기</button></article>)}</div><aside className="ex-answer-map"><h3>답안 현황</h3><AnswerProgress answered={answered} total={items.length}/><div className="ex-number-grid">{items.map(q => <button key={q.id} className={`${answers[q.id] != null ? 'answered' : ''} ${current.questions.some(c => c.id === q.id) ? 'current' : ''}`} aria-label={`${q.number}번 ${answers[q.id] == null ? '미응답' : '답 선택됨'} ${flags.includes(q.id) ? '다시 보기' : ''}`} onClick={() => { setPIndex(passages.findIndex(p => p.questions.some(v => v.id === q.id))); setPane('questions'); setTimeout(() => document.getElementById(`question-${q.id}`)?.scrollIntoView({ block: 'start' }), 30); }}>{q.number}{flags.includes(q.id) && <sup>★</sup>}</button>)}</div><p>채운 칸: 답 선택<br/>★ 다시 보기 표시</p><div className="ex-passage-nav"><button disabled={!pIndex} onClick={() => { setPIndex(pIndex - 1); setPane('reading'); window.scrollTo(0, 0); }}>이전 지문</button><button disabled={pIndex === passages.length - 1} onClick={() => { setPIndex(pIndex + 1); setPane('reading'); window.scrollTo(0, 0); }}>다음 지문</button></div><button className="ex-primary" disabled={editingPaused} onClick={() => setConfirm(true)}>답안 제출</button></aside></div>
    {confirm && <Dialog title="답안을 제출할까요?" onClose={() => { if (!submitting) setConfirm(false); }}><section className="ex-app ex-submit-dialog"><AnswerProgress answered={answered} total={items.length}/>{flags.length > 0 && <p>다시 보기 표시 {flags.length}개</p>}<p>미응답은 0점으로 처리됩니다. 제출한 답은 바꿀 수 없어요.</p>{items.length - answered > 0 && <div className="ex-number-grid">{items.filter(q => answers[q.id] == null).map(q => <button key={q.id} onClick={() => { setPIndex(passages.findIndex(p => p.questions.some(v => v.id === q.id))); setPane('questions'); setConfirm(false); }}>{q.number}</button>)}</div>}<ErrorMessage message={error}/><div className="ex-actions"><button autoFocus disabled={submitting} onClick={() => setConfirm(false)}>계속 풀기</button>{lastSubmission.current&&error&&<button disabled={submitting||checking} onClick={()=>{setConfirm(false);void refreshAnswers();}}>제출 상태 확인</button>}<button className="ex-primary" disabled={editingPaused} onClick={submit}>{submitting ? '저장·제출 중…' : '최종 제출'}</button></div></section></Dialog>}
  </section>;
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
    {conflict && <div className="ex-error no-print">
      <p role="alert">지도 의견이나 공개 상태가 바뀌었습니다. 최신 상태와 저장된 의견을 확인해 주세요.</p>
      {draft && <details><summary>내 초안 보기</summary><p className="ex-note-text">{draft.text}</p></details>}
      {reviewState && rejectedState !== reviewState && <div className="ex-actions">
        <button disabled={busy} onClick={() => resume(false)}>최신 의견으로 계속</button>
        {draft && <button disabled={busy} onClick={() => resume(true)}>내 초안 이어 쓰기</button>}
      </div>}
    </div>}
    {(!reviewState || rejectedState === reviewState) && <button className="no-print" disabled={busy} onClick={() => onAction(async () => {})}>최신 검토 상태 확인</button>}
    <label>{conflict ? '서버에 저장된 의견' : '학생·보호자에게 전할 관찰과 다음 활동'}
      <textarea rows={4} value={note} maxLength={2000} readOnly={disabled}
        onChange={e => setDraft(e.target.value === saved ? null : { base: reviewState, text: e.target.value })}
        placeholder="실제 응답 문항을 근거로 지도 의견을 적어 주세요."/>
    </label>
    <div className="ex-actions no-print">
      <button disabled={disabled} onClick={() => update('save')}>의견 저장</button>
      <button className="ex-primary" disabled={disabled || !detail.assignment.studentPublishedAt || !note.trim()}
        onClick={() => update('publish')}>이 의견과 결과를 보호자에게 공개</button>
      {parentPublishedAt && <button disabled={disabled} onClick={() => update('revoke')}>보호자 공개 회수</button>}
    </div>
    <p className="ex-muted">{parentPublishedAt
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
  const recoveryNotice = <>{recoveryError&&<p className="ex-error" role="alert">기기 초안 복구는 확인하지 못했습니다. {recoveryError} 리포트에는 서버에 저장된 답안을 사용합니다.</p>}{!!unconfirmed.length&&<div className="ex-error" role="alert">{unconfirmed.join(', ')}번은 기기에서 확인한 답안과 서버에 확정된 답안이 다릅니다. 채점에는 서버가 확정한 답안이 사용됩니다. 이 화면을 선생님에게 보여 주세요.</div>}</>;
  useEffect(() => {
    const finish = () => {setPrinting(false);setPrintDetail(null);};
    window.addEventListener('afterprint', finish);
    return () => window.removeEventListener('afterprint', finish);
  }, []);
  useEffect(() => { if (printing) { const timer = setTimeout(() => window.print(), 100); return () => clearTimeout(timer); } }, [printing]);
  useEffect(() => { if (d.initialQuestionId) document.getElementById(`report-${d.initialQuestionId}`)?.scrollIntoView({ block: 'start' }); }, []);
  const report = d.report;
  if (!report) return <section className="ex-card ex-waiting-result">{recoveryNotice}<CheckCircle2 size={42}/><h1>{d.attempt.status === 'in_progress' ? '학생이 응시하고 있습니다' : d.attempt.status === 'auto_submitted' ? '제한 시간이 끝나 답안이 제출되었습니다' : '답안이 제출되었습니다'}</h1><p>{d.studentName} · {d.assignment.title}</p><p>{d.attempt.status === 'in_progress' ? `${d.attempt.answered}/${d.assignment.count}개 답안 저장 · 최근 저장 ${date(d.attempt.lastSavedAt)}` : `제출 시각 ${date(d.attempt.submittedAt)}`}</p>{d.attempt.conditions&&<p>{examConditionLabel(d.attempt.conditions)}</p>}
    {role==='teacher'&&d.attempt.status==='in_progress'&&d.attempt.conditions?.readAloud&&d.form&&<details className="ex-source-text">
      <summary>학생에게 읽어 줄 지문 열기</summary>
      {d.form.passages.map(passage=><Passage key={passage.id} passage={passage}/>)}
    </details>}
    <p>선생님이 회차 결과를 공개하면 성적과 해설을 확인할 수 있습니다.</p><button disabled={busy} onClick={() => onAction(async () => {})}>최신 상태 확인</button></section>;
  const rows = report.rows.filter(q => printing || filter === 'all' || filter === 'review' && (q.outcome === 'wrong' || q.outcome === 'unanswered') || q.outcome === filter);
  return <div className="ex-report">{recoveryNotice}<PageHeading eyebrow={`${roleNames[role]} · 채점 버전 ${report.version}`} title={`${d.studentName}의 모의고사 리포트`} description={`${d.assignment.title} · ${date(d.attempt.submittedAt)} 제출`} action={<form className="no-print" onSubmit={e=>{e.preventDefault();const f=new FormData(e.currentTarget);if(printBusy)return;setPrintBusy(true);setPrintError('');void examApi(`/attempts/${d.attempt.id}/print`,exportPurpose(f)).then(fresh=>{if(!fresh.report)throw Error("현재 공개된 리포트가 없습니다.");setPrintDetail(fresh);setPrinting(true);}).catch(e=>setPrintError(e.message)).finally(()=>setPrintBusy(false));}}>{role==='teacher'&&!examDemo&&<ExportPurposeFields/>}{printError&&<p className="ex-error" role="alert">{printError}</p>}<button disabled={busy||printBusy}><Printer size={16}/> 인쇄 / PDF 준비</button></form>}/>
    {report.correction && <section className="ex-card" aria-label="채점 정정 안내"><h2>채점 정정 안내</h2><p>{report.correction.notice}</p><p>{date(report.correction.at)} · 채점 버전 {report.version}</p></section>}
    <div className="ex-score-hero"><div><span>이번 시험의 결과</span><strong>{report.percent === null ? '채점 보류' : <>{report.percent}<small>/ 100</small></>}</strong><p>{report.total ? `${report.correct}/${report.total}문항 정답` : '채점할 유효 문항이 없습니다.'}</p></div><div className="ex-score-details"><span>정답 <b>{report.correct}</b></span><span>오답 <b>{report.wrong}</b></span><span>미응답 <b>{report.unanswered}</b></span>{!!report.excluded && <span>무효 <b>{report.excluded}</b></span>}<span>응시 시간 <b>{Math.floor(report.elapsedSec / 60)}분 {report.elapsedSec % 60}초</b></span></div></div>
    <div className="ex-two"><section className="ex-card"><h2>영역별로 살펴보기</h2>{report.domains.map(s => <div className="ex-skill" key={s.label}><div><strong>{s.label}</strong><span>{s.correct}/{s.total} · {s.percent}%</span></div><progress value={s.correct} max={s.total}/></div>)}</section><section className="ex-card"><h2>이번에 확인한 읽기 행동</h2>{report.skills.map(s => <div className="ex-skill" key={s.label}><div><strong>{s.label}</strong><span>{s.correct}/{s.total}</span></div><progress value={s.correct} max={s.total}/></div>)}<p className="ex-muted">이 시험에서 확인한 문항의 결과입니다. 확인하지 않은 능력까지 판정하지 않습니다.</p></section></div>
    <section className="ex-card"><h2>{role === 'parent' ? '아이와 함께 살펴볼 점' : '확인한 목표와 다음 학습'}</h2><div className="ex-goals">{report.goals.map(g => <article key={g.label}><b>{g.label}</b><strong>{g.correct}/{g.total}</strong><p>{g.correct === g.total ? '이번 문항에서 모두 정답을 골랐어요.' : '틀리거나 비운 문항의 근거를 다시 살펴봐요.'}</p><button className="no-print" onClick={() => { const q = report.rows.find(q => q.goal === g.label && (q.outcome === 'wrong' || q.outcome === 'unanswered')) || report.rows.find(q => q.goal === g.label && q.outcome !== 'excluded'); setFilter('all'); setSelected(q.id); setTimeout(() => document.getElementById(`report-${q.id}`)?.scrollIntoView({ behavior: 'smooth' }), 30); }}>관련 문항 보기</button></article>)}</div></section>
    {d.attempt.conditions&&<section className="ex-card"><h2>응시 조건</h2><p>{examConditionLabel(d.attempt.conditions)}</p></section>}
    {!examDemo&&role==='teacher'&&<ReadingSupportReview attempt={d.attempt} busy={busy} onAction={onAction}/>}
    {(d.attempt.note || role === 'teacher') && <section className="ex-card">
      <h2><GraduationCap size={21}/> 선생님의 지도 의견</h2>
      {role === 'teacher' ? <GuardianExamReview detail={original} busy={busy} onAction={onAction}/>
        : <p className="ex-note-text">{d.attempt.note}</p>}
    </section>}
    <section className="ex-card"><div className="ex-section-title"><div><span className="ex-eyebrow">ANSWER → EVIDENCE → NEXT STEP</span><h2>문항별 리포트</h2></div><select className="no-print" aria-label="문항 필터" value={filter} onChange={e => setFilter(e.target.value)}><option value="all">모든 문항</option><option value="review">오답·미응답</option><option value="correct">정답</option><option value="wrong">오답</option><option value="unanswered">미응답</option>{!!report.excluded && <option value="excluded">채점 제외</option>}</select></div>
      {!rows.length && <Empty>이 조건에 해당하는 문항이 없습니다.</Empty>}{rows.map(q => { const p = d.form.passages.find(p => p.id === q.passageId); const followup = d.followups.find(f => f.questionId === q.id); return <details className="ex-report-item" key={q.id} id={`report-${q.id}`} open={printing || selected === q.id} onToggle={e => { if (!printing && e.currentTarget.open && selected !== q.id) setSelected(q.id); }}><summary onClick={e => { e.preventDefault(); setSelected(selected === q.id ? '' : q.id); }}><span className={`ex-outcome ${q.outcome}`}>{outcomeLabels[q.outcome]}</span><b>{q.number}. {q.prompt}</b><small>내 답 {q.choice === null ? '없음' : q.choice + 1} · {q.acceptedAnswers.length ? '인정 답 '+q.acceptedAnswers.map(i=>i+1).join(', ') : '채점 제외'}</small></summary><div className="ex-item-body"><p className="ex-muted">{q.domain} · {q.skill} · {q.goal}</p>{q.scenario && <blockquote><b>보기</b>{q.scenario}</blockquote>}<div className="ex-two"><div><h3>선지마다 이유가 있어요</h3>{q.options.map((o, i) => <div key={i} className={`ex-choice-report ${q.acceptedAnswers.includes(i) ? 'is-answer' : ''} ${i === q.choice ? 'is-choice' : ''}`}><strong>{i + 1}. {o}</strong><span>{q.acceptedAnswers.includes(i) && '✓ 인정 답 '}{i === q.choice && '● 내 선택'}</span><p>{q.reasons[i]}</p></div>)}</div><div>{!q.correction&&<h3>판단의 근거</h3>}{q.evidence.map(id => <EvidenceReference passage={p} id={id} key={id}/>)}<h3>{q.correction?'변경된 채점 기준':'이렇게 생각해 보세요'}</h3><p>{q.explanation}</p>{!q.correction&&<p className="ex-observation">{q.outcome === 'correct' ? '이번 문항의 정답을 골랐습니다. 판단에 쓴 근거도 확인해 보세요.' : q.choice === null ? '답을 남기지 않았습니다. 내용을 이해하지 못했다고 단정하지 않고 추가로 확인합니다.' : `선택한 선지에서 확인할 점: ${q.reasons[q.choice]} 실제 생각은 후속 질문으로 확인합니다.`}</p>}{role === 'parent' && q.outcome !== 'excluded' && <div className="ex-family-question"><HeartHandshake size={18}/><strong>함께 나눌 질문</strong><p>“어느 문장을 보면 이 답을 판단할 수 있을까? 다른 답 하나는 왜 고르지 않았는지 말해 줄래?”</p></div>}
      {role === 'teacher' && <button className="no-print" disabled={busy || !!followup || !d.assignment.studentPublishedAt || q.outcome === 'excluded'} onClick={() => onAction(async () => { await examApi(`/attempts/${d.attempt.id}/followups`, { questionId: q.id }); })}>{followup ? '보충학습 배정됨' : '이 문항 보충·새 글 확인 배정'}</button>}</div></div><details className="ex-source-text"><summary>전체 지문과 근거 위치 펼치기</summary><Passage passage={p} evidence={q.evidence}/></details>{followup && <Followup key={`${followup.id}:${followup.reviewedAt}:${followup.completedAt}`} followup={followup} role={role} busy={busy} onAction={onAction}/>}</div></details>; })}
    </section>
    <p className="ex-report-method">{report.total ? `유효 문항당 1점 · 미응답 0점 · 환산점수 = 정답 수 ÷ ${report.total} × 100 (소수 첫째 자리).` : '모든 문항이 무효라 채점을 보류합니다.'} 새 글 확인은 별도 활동입니다.</p>
  </div>;
}

function Followup({ followup: f, role, busy, onAction }: { followup: ExamFollowup; role: ExamRole; busy: boolean; onAction: (a: () => Promise<void>) => void }) {
  const [reflection, setReflection] = useState(f.reflection || ''), [choice, setChoice] = useState<number | null>(null), [evidence, setEvidence] = useState('');
  return <section className="ex-followup"><h3>다음 학습 · {f.goal}</h3>{f.excluded && <p>무효 문항에서 이어진 보충 기록입니다. 모의고사 기반 보충 학습 집계에서 제외됩니다.</p>}{f.reflection && <div><b>원문 복습에서 남긴 생각</b><p>{f.reflection}</p></div>}
    {role === 'student' && !f.reviewedAt && <><p>위의 본문 근거와 선지 해설을 보고, 다시 알게 된 점을 한 문장으로 적어요.</p><label>나의 복습 메모<textarea value={reflection} onChange={e => setReflection(e.target.value)} maxLength={1000} rows={3}/></label><button className="ex-primary" disabled={busy || !reflection.trim()} onClick={() => onAction(async () => { await examApi(`/followups/${f.id}/review`, { reflection }); })}>복습 기록하고 새 글 열기</button></>}
    {f.reviewedAt && f.transfer && <><h4>{f.transfer.title} <span className="ex-badge">{f.fresh ? '새 글 확인' : '이전에 열린 글 · 추가 연습'}</span></h4><p className="ex-transfer-text">{f.transfer.text}</p><strong>{f.transfer.prompt}</strong>{f.completedAt ? <><p>선택 답 {f.result.choice + 1} · 정답 {f.result.answer + 1} · {f.result.correct ? '정답 확인' : '다시 살펴보기'}</p><p>작성한 근거: {f.result.evidence}</p><blockquote>{f.result.expectedEvidence}</blockquote><p>{f.result.explanation}</p><small>작성 근거는 교사 검토 대상입니다. 선택 정답만으로 목표 달성을 확정하지 않습니다.</small></> : role === 'student' ? <><fieldset><legend>새 글의 답 선택</legend>{f.transfer.options.map((o, i) => <label className="ex-option" key={i}><input name={f.id} type="radio" checked={choice === i} onChange={() => setChoice(i)}/><span>{i + 1}</span><b>{o}</b></label>)}</fieldset><label>판단에 사용한 본문 근거<textarea rows={3} value={evidence} onChange={e => setEvidence(e.target.value)} maxLength={1000}/></label><button className="ex-primary" disabled={busy || choice === null || !evidence.trim()} onClick={() => onAction(async () => { await examApi(`/followups/${f.id}/complete`, { choice, evidence }); })}>답과 근거 제출</button></> : <p>새 글 확인을 기다리고 있습니다.</p>}</>}
    {!f.reviewedAt && role !== 'student' && <p>학생이 원문 복습을 시작하면 수행 기록이 연결됩니다.</p>}
    {f.teacherReview && <div className="ex-teacher-feedback"><strong>교사 근거 검토 · {f.teacherReview.outcome === 'supported' ? '적절한 근거 확인' : '추가 확인 필요'}</strong><p>{f.teacherReview.comment}</p><small>{f.teacherReview.teacherName} · {date(f.teacherReview.at)}</small></div>}
    {f.completedAt && role === 'teacher' && <form className="no-print" onSubmit={e => { e.preventDefault(); const data = new FormData(e.currentTarget); onAction(async () => { await examApi(`/followups/${f.id}/feedback`, { outcome: field(data, 'outcome'), comment: field(data, 'comment') }); }); }}><h4>새 글의 작성 근거 검토</h4><label>판단<select name="outcome" defaultValue={f.teacherReview?.outcome || 'supported'}><option value="supported">적절한 근거 확인</option><option value="needs_review">추가 확인 필요</option></select></label><label>후속 지도 의견<textarea name="comment" required maxLength={1000} defaultValue={f.teacherReview?.comment || ''}/></label><button disabled={busy}>근거 검토 저장</button></form>}
  </section>;
}

