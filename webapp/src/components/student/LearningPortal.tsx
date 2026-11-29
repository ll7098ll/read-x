import React, { useEffect, useRef, useState } from 'react';
import { ArrowRight, ArrowLeft, Plus, Search, RefreshCw, BookOpen } from 'lucide-react';
import { examApi,examDemo } from '../../services/examApi';
import {useVisibleReportCheck} from '../../services/useVisibleReportCheck';
import {ActivityAssistance} from '../exam/ActivityAssistance';
import {SensitiveActionFields,sensitiveProof} from '../exam/SensitiveActionFields';
import type { ExamUser } from '../../types/exam';
import { progressivePassage, type ProgressiveLesson } from '../../data/progressiveReading';
import { StudentEvidenceReflection } from './StudentEvidenceReflection';
import type { ProgressiveRun } from '../../services/progressiveReading';
import type { ReadingLevel } from '../../data/readingPolicy';
import { draftStore } from '../../services/draftCache';
import { ProgressiveLessonView } from './ProgressiveReadingStudio';
import { EditorialLessonCover } from './EditorialLessonCover';
import { PlacementJourney } from './PlacementJourney';
import { CalibrationApplicationPanel } from '../teacher/CalibrationApplicationPanel';
import { PilotWorkspace } from '../teacher/PilotWorkspace';

const levelNames = { supported: '도움글', standard: '기준글', challenge: '도전글' };
const when = (at: number) => new Date(at).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul' });
const availabilityLabels={paused:'배정 중지',review_required:'재승인 대기',previous_version:'이전 판본 교체 필요',unavailable:'현재 목록에 없음'};
type AvailabilityLesson={
  id:string;title:string;grade:number|null;status:keyof typeof availabilityLabels;
  hold:{reason:string;reference:string;at:number}|null;waiting:number;
  assignments:{id:string;title:string;className:string;dueAt:number;waiting:number;started:number}[];
};

function ReadingAvailability({lessons,busy,onReview,onAssignment}:{lessons:AvailabilityLesson[];busy:boolean;
  onReview:(lesson:AvailabilityLesson)=>void;onAssignment:(id:string)=>void}){
  return <section id="reading-availability" className="ex-card" aria-labelledby="reading-availability-title">
    <h2 id="reading-availability-title">자료 중지 현황</h2>
    {!lessons.length?<p role="status">중지·재승인 대기 자료와 교체가 필요한 배정이 없습니다.</p>:<ul>
      {lessons.map(lesson=><li key={lesson.id}>
        <h3>{lesson.title}</h3>
        <p>{lesson.grade&&`초${lesson.grade} · `}{availabilityLabels[lesson.status]} · 미시작 배정 {lesson.waiting}건</p>
        {lesson.hold&&<p>검토 기록 {lesson.hold.reference} · {when(lesson.hold.at)}</p>}
        {lesson.status==='unavailable'?<p>현재 자료가 없는 배정은 담당 반에서 대체 수업을 배정해 주세요.</p>:
          <button disabled={busy} onClick={()=>onReview(lesson)}>자료 검토 열기</button>}
        {lesson.status==='previous_version'&&<p>현재 승인 판본으로 새 수업을 배정해 주세요.</p>}
        {!!lesson.assignments.length&&<details><summary>영향받은 배정 {lesson.assignments.length}개</summary>
          <ul>{lesson.assignments.map(assignment=><li key={assignment.id}>
            <p>{assignment.className} · {assignment.title} · 기한 {when(assignment.dueAt)} · 미시작 {assignment.waiting}건{assignment.started>0&&` · 시작 기록 ${assignment.started}건`}</p>
            <button disabled={busy} onClick={()=>onAssignment(assignment.id)}>이 배정 보기</button>
          </li>)}</ul>
        </details>}
      </li>)}
    </ul>}
  </section>;
}

type ReplacementRequest={requestId:string;contentHash:string;dueAt:number;confirmed:true};

function ReadingReplacement({replacement,dueAt,busy,onReplace}:{replacement:{contentHash:string;count:number};dueAt:number;
  busy:boolean;onReplace:(body:ReplacementRequest)=>void}){
  const request=useRef<{deadline:string;body:ReplacementRequest}>();
  const currentDeadlineAvailable=dueAt>Date.now();
  return <details>
    <summary>현재 승인 판본으로 교체</summary>
    <p>미시작 학생 {replacement.count}명에게 새 판본을 배정합니다. 이미 시작한 학생의 수업은 기존 판본에서 이어집니다.</p>
    <form onSubmit={event=>{
      event.preventDefault();
      const deadline=String(new FormData(event.currentTarget).get('deadline'));
      if(request.current?.deadline!==deadline||request.current?.body.contentHash!==replacement.contentHash){
        request.current={deadline,body:{requestId:crypto.randomUUID(),contentHash:replacement.contentHash,
          dueAt:deadline==='same'?dueAt:Date.now()+Number(deadline)*86400000,confirmed:true}};
      }
      onReplace(request.current.body);
    }}>
      <label>새 판본 제출 기한<select name="deadline" defaultValue={currentDeadlineAvailable?'same':'7'}>
        {currentDeadlineAvailable&&<option value="same">기존 기한 · {when(dueAt)}</option>}
        <option value="7">오늘부터 7일</option><option value="14">오늘부터 14일</option>
      </select></label>
      <label><input type="checkbox" required/> 미시작 학생의 배정을 교체합니다.</label>
      <button disabled={busy}>미시작 배정 교체</button>
    </form>
  </details>;
}

export function LearningPortal({user,users,classes=[],initialRunId='',initialAssignmentId='',showAssistance=false}:{
  user:ExamUser;users:ExamUser[];classes?:any[];initialRunId?:string;initialAssignmentId?:string;showAssistance?:boolean}){
  const [classId,setClassId]=useState(classes.find(c=>c.active)?.id || '');
  const [data, setData] = useState<any>({ assignments: [], runs: [] });
  const [catalog, setCatalog] = useState<any[]>([]), [detail, setDetail] = useState<any>(null);
  const [preview, setPreview] = useState<any>(null), [grade, setGrade] = useState(5);
  const [error, setError] = useState(''), [busy, setBusy] = useState(false);
  const [query,setQuery]=useState(''),[view,setView]=useState('all'),[showComposer,setShowComposer]=useState(false);
  const [assignmentFilter,setAssignmentFilter]=useState('');
  const [replacementNotice,setReplacementNotice]=useState('');
  const [assignmentNotice,setAssignmentNotice]=useState('');
  const listToolbar=useRef<HTMLDivElement>(null);
  const [availabilityView,setAvailabilityView]=useState<{userId:string;lessons:AvailabilityLesson[]}|null>(null);
  const availability=availabilityView?.userId===user.id?availabilityView.lessons:null;
  const assignmentRuns=(id:string)=>data.runs.filter(r=>r.assignmentId===id);
  const needsReview=(id:string)=>assignmentRuns(id).some(r=>r.status==='submitted');
  const unfinished=(a:any)=>a.studentIds.some(id=>{const r=assignmentRuns(a.id).find(r=>r.studentId===id);return !a.closedStudentIds?.includes(id)&&(r?r.status==='in_progress':!a.newStartsPaused);});
  const selectedLesson=preview&&catalog.find(l=>l.id===preview.lesson.id);
  const visibleAssignments=data.assignments.filter(a=>assignmentFilter?a.id===assignmentFilter:
    a.title.toLowerCase().includes(query.trim().toLowerCase())&&(view==='all'||(view==='active'?unfinished(a):user.role==='teacher'?needsReview(a.id):!unfinished(a))));
  const openAssignment=(id:string)=>{
    setAssignmentFilter(id);setQuery('');setView('all');
    listToolbar.current?.scrollIntoView({block:'start'});
  };
  const clearAssignmentFocus=()=>{
    setAssignmentFilter('');setAssignmentNotice('');
    if(initialAssignmentId)window.location.hash='#/student/classes';
  };
  const refresh = async (isCurrent=()=>true) => {
    const data=await examApi('/learning/dashboard'+(initialAssignmentId?'?assignment='+encodeURIComponent(initialAssignmentId):''));
    if(!isCurrent())return;
    setData(data);
    if(initialAssignmentId){
      const focused=data.focusedAssignmentId;
      setAssignmentFilter(focused??'');
      setQuery('');setView('all');
      setAssignmentNotice(!focused?'현재 열 수 없는 배정입니다. 수업 목록에서 과제를 확인해 주세요.':
        focused!==initialAssignmentId?'이전에 배정된 자료가 교체되어 새 배정을 열었습니다.':'');
      listToolbar.current?.scrollIntoView({block:'start'});
    }
    if (user.role === 'teacher') setCatalog((await examApi('/learning/catalog')).lessons);
    if(availability&&user.isOwner)await refreshAvailability();
  };
  const refreshAvailability=async()=>{
    const result=await examApi<{lessons:AvailabilityLesson[]}>('/learning/availability');
    setAvailabilityView({userId:user.id,lessons:result.lessons});
  };
  useEffect(()=>{
    let current=true;
    if(user.role==='student'){setAssignmentFilter('');setAssignmentNotice('');}
    if(initialAssignmentId)setDetail(null);
    void (async()=>{
      await refresh(()=>current);
      if(current&&initialRunId)await open(initialRunId,()=>current);
    })().catch(e=>{if(current)setError(e.message);});
    return ()=>{current=false;};
  },[user.id,initialRunId,initialAssignmentId]);
  const act = async (fn: () => Promise<void>) => { if (busy) return; setBusy(true); setError(''); try { await fn(); } catch (e) { setError(e.message); } finally { setBusy(false); } };
  const open=async(id:string,isCurrent=()=>true)=>{
    const result=await examApi(`/learning/runs/${id}`);
    if(!isCurrent())return;
    setDetail(result);window.scrollTo(0,0);
  };
  const returnToAssignments = (chooseAnother = false) => act(async () => {
    setDetail(null);
    if (chooseAnother) {
      clearAssignmentFocus();
      setQuery('');
      setView('all');
    }
    if (!chooseAnother || !initialAssignmentId) await refresh();
    if (chooseAnother) requestAnimationFrame(() => {
      listToolbar.current?.focus({preventScroll: true});
      listToolbar.current?.scrollIntoView({block: 'start'});
    });
    else window.scrollTo({top: 0, behavior: 'instant'});
  });
  return <section className="ex-app workspace-learning">
    {error && <p className="ex-error" role="alert">{error}</p>}
    {detail ? <><button className="ex-back" disabled={busy} onClick={() => returnToAssignments()}><ArrowLeft size={16}/> 수업 목록으로</button>
      {!examDemo&&user.role==='student'&&<ActivityAssistance key={detail.id} kind="reading" recordId={detail.id}
        active={detail.status==='in_progress'} openOnLoad={showAssistance}/>}
      {user.role==='parent'?<GuardianReadingReport key={detail.id} initial={detail} user={user} onUnavailable={message=>{
        setDetail(current=>current?.id===detail.id?null:current);
        setError(message);
        void refresh().catch(()=>{});
      }}/>:user.role==='student'&&detail.status==='in_progress'?<LearningPlayer key={detail.id} initial={detail} user={user} onSubmitted={setDetail}/>:
        <LearningReport key={detail.id} detail={detail} user={user} busy={busy}
          onChooseAnother={user.role === 'student' ? () => returnToAssignments(true) : undefined}
          onReview={body=>act(async()=>setDetail(await examApi(`/learning/runs/${detail.id}/review`,body)))}
          onRevoke={()=>act(async()=>{await examApi(`/learning/runs/${detail.id}/revoke`,{revision:detail.revision});await open(detail.id);})}/>}
    </> : <>
      <PilotWorkspace key={user.id} user={user}/>
      <CalibrationApplicationPanel key={user.id} user={user}/>
      <PlacementJourney user={user} onOpenRun={open} onChanged={refresh} onStart={async (id:string)=>{setDetail(await examApi(`/learning/assignments/${id}/start`,{}));window.scrollTo(0,0);}}/>
      <header className="workspace-heading"><div><p className="rx-eyebrow">{user.role==='teacher'?'선생님 수업실':user.role==='parent'?'우리 아이의 배움':'나의 배움터'}</p><h1>{user.role === 'teacher' ? '한 편의 글, 깊어지는 수업.' : user.role === 'parent' ? '아이의 읽기를 함께 따라가요.' : '오늘의 읽기를 시작해요.'}</h1><p>{user.role==='teacher'?'수업을 배정하고, 학생이 남긴 근거와 설명을 살펴보세요.':user.role==='parent'?'선생님이 공개한 아이의 응답과 지도 의견을 확인하세요.':'내게 도착한 수업을 고르고, 하던 읽기를 이어가요.'}</p></div><div className="ex-actions">{user.role==='teacher'&&<button className="ex-primary" onClick={()=>setShowComposer(!showComposer)} aria-expanded={showComposer} aria-controls="lesson-composer"><Plus size={17}/>{showComposer?'수업 준비 닫기':'새 수업 준비'}</button>}<button disabled={busy} aria-label="수업 목록 새로고침" onClick={() => act(refresh)}><RefreshCw size={17}/><span>새로고침</span></button></div></header>
      <div className="workspace-summary-strip"><span><b>{data.assignments.length}</b> {user.role==='parent'?'배정된 수업':'전체 수업'}</span>{user.role!=='parent'&&<span><b>{data.assignments.filter(unfinished).length}</b> 진행할 수업</span>}<span><b>{user.role==='teacher'?data.runs.filter(r=>r.status==='submitted').length:data.runs.filter(r=>r.status!=='in_progress').length}</b> {user.role==='teacher'?'검토 대기 응답':user.role==='parent'?'공개된 기록':'제출한 기록'}</span></div>
      {user.role==='teacher'&&user.isOwner&&!examDemo&&<>
        <button disabled={busy} aria-expanded={!!availability} aria-controls="reading-availability" onClick={()=>availability?setAvailabilityView(null):void act(refreshAvailability)}>
          {availability?'자료 중지 현황 닫기':'자료 중지 현황 보기'}
        </button>
        {availability&&<ReadingAvailability lessons={availability} busy={busy} onAssignment={openAssignment} onReview={lesson=>void act(async()=>{
          const detail=await examApi(`/learning/catalog/${lesson.id}`);
          setGrade(detail.lesson.grade);setPreview(detail);setShowComposer(true);
        })}/>}
      </>}
      {user.role === 'teacher' && showComposer && <section id="lesson-composer" className="ex-card workspace-composer"><h2>지문 검토와 수업 배정</h2>{!!classes.length&&<label>배정할 반<select value={classId} onChange={e=>setClassId(e.target.value)}>{classes.filter(c=>c.active).map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label>}<label>학년<select value={grade} onChange={e => { setGrade(Number(e.target.value)); setPreview(null); }}>{[1,2,3,4,5,6].map(g => <option key={g} value={g}>{g}학년</option>)}</select></label>
        <label>수업<select value={preview?.lesson.id || ''} onChange={e => { const id = e.target.value; if (id) void act(async () => setPreview(await examApi(`/learning/catalog/${id}`))); else setPreview(null); }}><option value="">검토할 수업 선택</option>{catalog.filter(l => l.grade === grade).map(l => <option key={l.id} value={l.id}>{l.title} · {l.paused?'배정 중지':l.approved?'시범 승인':'검토 대기'}</option>)}</select></label>
        {preview && <TeacherLesson key={preview.lesson.id+':'+preview.holdRevision} preview={preview} user={user}
          approved={!!selectedLesson?.approved} paused={!!selectedLesson?.paused}
          students={users.filter(u => u.role === 'student' && (!classId || u.classId===classId) && u.active!==false && (!u.studentStatus || u.studentStatus==='enrolled') && (!u.consentStatus||['granted','synthetic'].includes(u.consentStatus)))} busy={busy}
          onApprove={body => act(async () => { await examApi('/learning/approvals', body); await refresh(); })}
          onAssign={body => act(async () => { await examApi('/learning/assignments', body); setPreview(null); await refresh(); })}
          onAvailability={body=>act(async()=>{await examApi('/learning/availability',body);setPreview(await examApi(`/learning/catalog/${preview.lesson.id}`));await refresh();})}
          onReload={()=>act(async()=>{setPreview(await examApi(`/learning/catalog/${preview.lesson.id}`));await refresh();})}/>}
      </section>}
      <div className="workspace-list-toolbar" ref={listToolbar} tabIndex={-1} role="region" aria-label="배정 수업 목록"><nav className="workspace-list-tabs" aria-label="수업 보기">{(user.role==='parent'?[['all','모든 수업']]:[['all','전체'],['active','진행할 수업'],['done',user.role==='teacher'?'검토 대기':'제출한 수업']]).map(([id,label])=><button key={id} aria-pressed={!assignmentFilter&&view===id} onClick={()=>{clearAssignmentFocus();setView(id);}}>{label}</button>)}</nav><label className="workspace-search"><Search size={18}/><input aria-label="배정된 수업 검색" placeholder="수업 이름으로 찾기" value={query} onChange={e=>{clearAssignmentFocus();setQuery(e.target.value);}}/></label></div>
      {assignmentFilter&&<button onClick={clearAssignmentFocus}>모든 배정 보기</button>}
      {assignmentNotice&&<p role="status">{assignmentNotice}</p>}
      {replacementNotice&&<p role="status">{replacementNotice}</p>}
      {!visibleAssignments.length && <div className="ex-empty"><BookOpen size={28}/><h2>{data.assignments.length?'조건에 맞는 수업이 없어요':'아직 배정된 수업이 없어요'}</h2><p>{data.assignments.length?'검색어나 보기 조건을 바꿔 보세요.':user.role==='teacher'?'새 수업 준비에서 지문을 고르고 학생에게 배정하세요.':'수업이 배정되면 이곳에서 확인할 수 있어요.'}</p></div>}
      {visibleAssignments.map(a => <section className="ex-card workspace-assignment" key={a.id}><div className="workspace-assignment-heading">
        <EditorialLessonCover lessonId={a.lessonId} variant="shelf" fallback={<span className="workspace-course-index"><BookOpen size={22}/></span>}/>
        <div><span className="rx-eyebrow">교과 읽기 · {a.grade}학년</span><h2>{a.title}</h2></div></div><p className="workspace-assignment-meta">{a.grade}학년 · {levelNames[a.level]} · 제출 기한 {when(a.dueAt)}</p>
        {user.role === 'teacher' && <button disabled={busy} onClick={() => act(async () => { await examApi(`/learning/assignments/${a.id}/extend`, { dueAt:Math.max(Date.now(),a.dueAt)+7*86400000, reason:'추가 학습 시간 제공' }); await refresh(); })}>제출 기한 7일 연장</button>}
        {user.role==='teacher'&&a.replacement&&<ReadingReplacement replacement={a.replacement} dueAt={a.dueAt} busy={busy} onReplace={body=>void act(async()=>{
          const result=await examApi<{assignmentId:string;moved:number}>(`/learning/assignments/${a.id}/replace`,body);
          setReplacementNotice(`미시작 학생 ${result.moved}명의 배정을 교체했습니다.`);
          openAssignment(result.assignmentId);
          await refresh();
        })}/>}
        {user.role === 'student' ? a.newStartsPaused&&!assignmentRuns(a.id).length?<p>선생님이 이 수업을 다시 검토하고 있어요.</p>:<button className="ex-primary" disabled={busy} onClick={() => act(async () => {setDetail(await examApi(`/learning/assignments/${a.id}/start`, {}));window.scrollTo({top:0,behavior:"instant" as ScrollBehavior});})}>{assignmentRuns(a.id).some(r=>r.status==='in_progress')?'이어서 읽기':assignmentRuns(a.id).length?'수업 기록 보기':'읽기 시작하기'} <ArrowRight size={17}/></button> : <>
          {a.studentIds.map(id => { const r = data.runs.find(r => r.assignmentId === a.id && r.studentId === id); return <div className="ex-followup-row" key={id}><b>{users.find(u => u.id === id)?.name || '학생'}</b><span className="workspace-status" data-status={r?.status || 'not_started'}>{!r ? a.closedStudentIds?.includes(id)?'재배치로 종료':user.role === 'parent' ? '아직 공개된 기록이 없습니다.' : a.newStartsPaused?'자료 재검토 대기':'시작 전' : r.status === 'in_progress' ? '학습 중' : r.status === 'submitted' ? '교사 검토 대기' : r.status==='stopped'?'재배치로 중단 · 기록 보존':'검토·공개 기록'}</span>{r && <button disabled={busy} onClick={() => act(() => open(r.id))}>수업 기록 보기</button>}</div>; })}
        </>}
      </section>)}
    </>}
  </section>;
}

function TeacherLesson({preview,user,approved,paused,students,busy,onApprove,onAssign,onAvailability,onReload}:any) {
  const lesson: ProgressiveLesson = preview.lesson;
  const [level, setLevel] = useState<ReadingLevel>('standard');
  const ps = ['supported','standard','challenge'].slice(0, ['supported','standard','challenge'].indexOf(level)+1).flatMap(l => lesson.layers[l]);
  return <>
    <label>글 수준<select value={level} onChange={e => setLevel(e.target.value as ReadingLevel)}>{Object.entries(levelNames).map(([v,n]) => <option key={v} value={v}>{n}</option>)}</select></label>
    <details><summary>전체 지문과 문항·해설 검토</summary><h3>{lesson.title}</h3>{ps.map(p => <p key={p.id}>{p.text}</p>)}{(lesson.levelQuestions?.[level] || lesson.questions).map(q => <article key={q.id}><h4>{q.prompt}</h4>{q.scenario && <p>{q.scenario}</p>}<ol>{q.options.map((o,i) => <li key={i}>{o}{i === q.answer ? ' · 정답' : ''}<p>{q.optionReasons[i]}</p></li>)}</ol><p>{q.explanation}</p></article>)}</details>
    {paused?<p role="status">배정이 중지된 자료입니다. 이미 시작한 수업의 기록은 열 수 있습니다.</p>:!approved ? <form onSubmit={e => { e.preventDefault(); const f = new FormData(e.currentTarget); onApprove({ lessonId: lesson.id, contentHash: preview.contentHash,holdRevision:preview.holdRevision,note: String(f.get('note')), pilot: true }); }}><p>교사 검토 대기 콘텐츠입니다. 학년·정답·근거·설명을 확인한 후 시범 수업으로 승인해 주세요.</p><label>검토 의견<textarea name="note" required maxLength={2000}/></label><label><input type="checkbox" required/> 지문과 문항을 검토했고 시범 수업 배정에 동의합니다.</label><button disabled={busy}>검토 기록과 시범 승인</button></form> : <form onSubmit={e => { e.preventDefault(); const f = new FormData(e.currentTarget); onAssign({ lessonId: lesson.id, level, title: String(f.get('title')), dueAt: Date.now()+Number(f.get('days'))*86400000, studentIds: f.getAll('student') }); }}><label>과제 이름<input name="title" defaultValue={lesson.title} required maxLength={100}/></label><label>제출 기간<select name="days"><option value="7">7일</option><option value="14">14일</option><option value="1">1일</option></select></label><fieldset><legend>배정 학생</legend>{students.map(s => <label className="ex-check" key={s.id}><input type="checkbox" name="student" value={s.id}/>{s.name}</label>)}</fieldset><button className="ex-primary" disabled={busy}>선택한 학생에게 수업 배정</button></form>}
    {user.isOwner&&!examDemo&&<details><summary>{paused?'배정 중지 해제':'새 배정과 미시작 수업 중지'}</summary>
      <p>{paused?'해제한 뒤 현재 자료를 다시 검토하고 승인해야 합니다.':'새 배정과 아직 시작하지 않은 학생의 수업을 중지합니다.'}</p>
      <p>기한 내 미시작 배정 {preview.waitingStarts??0}건</p>
      {preview.hold&&<p>중지 기록 {preview.hold.reference} · {when(preview.hold.at)}</p>}
      <button type="button" disabled={busy} onClick={onReload}>자료 상태 다시 확인</button>
      <form onSubmit={e=>{e.preventDefault();const form=new FormData(e.currentTarget);onAvailability({
        lessonId:lesson.id,contentHash:preview.contentHash,holdRevision:preview.holdRevision,paused:!paused,
        reason:String(form.get('reason')),reference:String(form.get('reference')).trim(),confirmed:true,...sensitiveProof(form)
      });}}>
        <label>{paused?'해제 검토 항목':'중지 사유'}<select name="reason" defaultValue="" required><option value="">선택</option><option value="accuracy">지문·정답·설명 오류</option><option value="rights">자료 사용 권리</option><option value="accessibility">학년 적합성·접근성</option><option value="other">그 밖의 검토</option></select></label>
        <label>검토 문서 번호<input name="reference" required minLength={3} maxLength={100}/></label>
        <SensitiveActionFields user={user} alwaysPassword/>
        <label><input type="checkbox" required/> 적용 범위와 검토 기록을 확인했습니다.</label>
        <button disabled={busy}>{paused?'확인 후 배정 중지 해제':'확인 후 새 배정 중지'}</button>
      </form>
    </details>}
  </>;
}

function LearningPlayer({ initial, user, onSubmitted }: any) {
  const key = `readx-learning:${user.id}:${initial.id}`;
  const store=draftStore(user.id);
  const [current, setCurrent] = useState<any>({ run: initial.run, writing: initial.writing, revision: initial.revision, dirty: false, request: null, editVersion: 0 });
  const latest = useRef(current), inFlight = useRef<Promise<boolean> | null>(null);
  const [status, setStatus] = useState('서버 저장 완료'),[hydrated,setHydrated]=useState(false),hydratedRef=useRef(false);
  const [cacheStatus,setCacheStatus]=useState('암호화 초안 확인 중'),[cacheError,setCacheError]=useState('');
  const cacheVersion=useRef(0);
  const [error, setError] = useState(''), [submitting, setSubmitting] = useState(false);
  const conflict = useRef(false);
  const [conflictDraft, setConflictDraft] = useState<any>(null);
  const cache=(name:string,next:any)=>{const version=++cacheVersion.current;setCacheStatus('기기 초안 암호화 중');void store.set(name,next).then(()=>{if(version===cacheVersion.current){setCacheStatus('암호화 기기 초안 · 복구 유효 12시간');setCacheError('');}}).catch(e=>{if(version===cacheVersion.current){setCacheStatus('기기 초안 보관 미확인 · 현재 화면에만 입력 유지');setCacheError(e.message);}});};
  const update = (next: any) => { latest.current = next; setCurrent(next); cache(key,next); };
  useEffect(()=>{let alive=true;void (async()=>{
    try{const [saved,backup]=await Promise.all([store.get(key),store.get(key+':conflict')]);if(!alive)return;setConflictDraft(backup);
      if(saved&&(saved.revision===initial.revision||saved.request?.mutationId===initial.lastMutationId)){const restored={...saved,revision:initial.revision,request:saved.request?.mutationId===initial.lastMutationId?null:saved.request};latest.current=restored;setCurrent(restored);setStatus(restored.dirty?'기기 초안 복구 · 서버 저장 대기':'서버 저장 완료');setCacheStatus('암호화 기기 초안 복구 완료');}
      else if(saved){setConflictDraft(saved);cache(key+':conflict',saved);}
      else setCacheStatus('현재 입력은 서버에 자동 저장합니다. 기기 초안은 암호화하여 보관합니다.');
    }catch(e){if(alive){setCacheError(e.message);setCacheStatus('기기 초안 복구 미확인 · 서버 기록 사용');}}
    finally{if(alive){hydratedRef.current=true;setHydrated(true);}}
  })();return()=>{alive=false;};},[key]);
  const setRun: React.Dispatch<React.SetStateAction<ProgressiveRun>> = action => { const old = latest.current; update({ ...old, run: typeof action === 'function' ? action(old.run) : action, dirty: true, editVersion: (old.editVersion || 0)+1 }); setStatus('현재 입력 보관 · 서버 저장 대기'); };
  const save = (): Promise<boolean> => {
    if(!hydratedRef.current)return Promise.resolve(false);
    if (conflict.current) return Promise.resolve(false);
    if (inFlight.current) return inFlight.current;
    if (!latest.current.dirty) return Promise.resolve(true);
    const before = latest.current;
    const request = before.request || { editVersion: before.editVersion || 0, revision: before.revision, mutationId: crypto.randomUUID(), run: JSON.parse(JSON.stringify(before.run, (key,value) => ['passageSnapshot','questionSnapshot','annotationHistory','archives'].includes(key) ? undefined : value)), writing: before.writing };
    update({ ...before, request }); setStatus('서버 저장 중…');
    const job = (async () => {
      try {
        const saved = await examApi(`/learning/runs/${initial.id}/save`, request);
        const newer = (latest.current.editVersion || 0) !== request.editVersion;
        update({ ...latest.current, run: newer ? latest.current.run : { ...saved.run, annotationHistory: latest.current.run.annotationHistory }, revision: saved.revision, request: null, dirty: newer });
        setStatus(newer ? '추가 입력 저장 대기' : '서버 저장 완료'); setError(''); return true;
      } catch (e) { if (e.status === 409) { conflict.current = true; setConflictDraft(structuredClone(latest.current)); cache(key+':conflict',latest.current); } setStatus('현재 입력 유지 · 서버 저장 미확인'); setError(e.message); return false; }
      finally { inFlight.current = null; }
    })();
    inFlight.current = job; return job;
  };
  const saveRef = useRef(save); saveRef.current = save;
  useEffect(() => {
    const timer = setInterval(() => { void saveRef.current(); }, 1800);
    const unload = (e: BeforeUnloadEvent) => { if (latest.current.dirty) { e.preventDefault(); e.returnValue = ''; } };
    window.addEventListener('beforeunload', unload);
    return () => { clearInterval(timer); window.removeEventListener('beforeunload', unload); };
  }, []);
  return <div className="workspace-player">
    <header className="pr-heading"><h1>{initial.assignment.title}</h1>{initial.lesson.grade<=2&&<p>짧은 낱말이나 한 문장으로 내 생각을 적어도 괜찮아요. 시범을 보고 선생님과 함께 연습해요.</p>}<p>{levelNames[initial.assignment.level]} · 제출 기한 {when(initial.assignment.dueAt)}</p><div className="workspace-save-status"><p role="status">{status}</p><details><summary>저장 안내</summary><p>{cacheStatus}</p></details><button onClick={() => void save()} disabled={submitting||!hydrated}>{error?"저장 재시도":"지금 저장"}</button></div></header>
    {error && <p role="alert" className="ex-error">{error}</p>}
    {cacheError&&<p role="alert" className="ex-error">{cacheError} 서버 저장 완료를 확인하기 전에는 이 화면을 닫지 마세요.</p>}
    {!hydrated&&<p role="status">보관된 초안을 확인하고 있습니다.</p>}
    {conflictDraft && <section className="ex-card"><h2>다른 화면에서 수업 기록이 바뀌었습니다</h2><p>현재 입력을 아래에 보관했습니다. 서버 기록을 다시 불러온 뒤 필요한 내용을 비교해 옮겨 주세요.</p><details><summary>보관한 내 설명과 답</summary><p>{conflictDraft.writing}</p>{Object.entries(conflictDraft.run.responses).map(([id,r]: any) => <p key={id}>{r.reason}</p>)}</details><button disabled={submitting || !conflict.current} onClick={async () => { try { const fresh = await examApi(`/learning/runs/${initial.id}`); if (fresh.status !== 'in_progress') { onSubmitted(fresh); return; } conflict.current = false; update({ run:fresh.run, writing:fresh.writing, revision:fresh.revision, dirty:false, request:null, editVersion:0 }); setStatus('최신 서버 기록을 불러왔습니다.'); setError(''); } catch (e) { setError(e.message); } }}>최신 서버 기록 불러오기</button></section>}
    {hydrated&&<fieldset className="workspace-player-content" disabled={submitting || conflict.current}><ProgressiveLessonView sourceLesson={initial.lesson} level={initial.assignment.level} run={current.run} setRun={setRun} serverManaged/>
      <section className="ex-card workspace-final-writing"><p className="rx-eyebrow">마지막으로 정리해요</p><h2>오늘의 읽기를 나의 말로.</h2><label>내 말로 설명하기<textarea rows={initial.lesson.grade<=2?2:5} value={current.writing} maxLength={10000} placeholder={initial.lesson.grade<=2?"오늘 배운 것을 짧게 적어요.":"오늘 배운 관계나 판단 방법을 내 말로 설명해요."} onChange={e => { update({ ...latest.current, writing: e.target.value, dirty: true, editVersion: (latest.current.editVersion || 0)+1 }); setStatus('현재 입력 보관 · 서버 저장 대기'); }}/></label>
        <p>제출 후에는 선생님이 답과 근거, 설명을 함께 검토합니다.</p>
        <button className="ex-primary" disabled={submitting||!hydrated} onClick={async () => { setSubmitting(true); try { for (let i=0; i<3 && latest.current.dirty; i++) if (!await save()) return; if (latest.current.dirty) return; const submitted = await examApi(`/learning/runs/${initial.id}/submit`, { revision: latest.current.revision }); try { await Promise.all([store.remove(key),store.remove(key+':conflict')]); } catch {} onSubmitted(submitted); } catch (e) { setError(e.message); } finally { setSubmitting(false); } }}>{submitting ? '저장·제출 중…' : '수업 제출'}</button>
      </section>
    </fieldset>}
  </div>;
}

function GuardianReadingReport({initial,user,onUnavailable}:{
  initial:{id:string;revision:number};user:ExamUser;onUnavailable:(message:string)=>void
}){
  const [record,setRecord]=useState(initial);
  const path='/learning/runs/'+initial.id;
  const show=useVisibleReportCheck(initial.id,{
    load:async({current,conceal})=>{
      const publication=await examApi<{revision:number}>(path+'/publication');
      if(!current()||publication.revision===record.revision)return;
      conceal();
      return examApi<typeof initial>(path);
    },
    onCurrent:setRecord,
    onUnavailable:reason=>onUnavailable(reason==='access'?
      '현재 공개된 읽기 기록을 확인할 수 없습니다.':'연결을 확인한 뒤 읽기 기록을 다시 열어 주세요.')
  });
  return show?<LearningReport detail={record} user={user}/>:<p role="status">읽기 기록의 공개 상태를 확인하고 있어요.</p>;
}

function LearningReport({ detail: d, user, busy, onReview, onRevoke, onChooseAnother }: any) {
  const [reviews, setReviews] = useState(d.reviews || {}), [note, setNote] = useState(d.note || '');
  const reportRef = useRef<HTMLElement>(null);
  useEffect(() => {
    let previous: Array<{ element: HTMLDetailsElement; open: boolean }> = [];
    const expandForPrint = () => {
      if (previous.length) return;
      previous = Array.from(reportRef.current?.querySelectorAll<HTMLDetailsElement>('.workspace-response-record, .workspace-response-record details') || []).map(element => ({ element, open: element.open }));
      previous.forEach(({element}) => { element.open = true; });
    };
    const restore = () => { previous.forEach(({element,open}) => { element.open = open; }); previous = []; };
    window.addEventListener('beforeprint', expandForPrint);
    window.addEventListener('afterprint', restore);
    return () => { window.removeEventListener('beforeprint', expandForPrint); window.removeEventListener('afterprint', restore); restore(); };
  }, []);
  const teacher = user.role === 'teacher', submitted = ['submitted','reviewed'].includes(d.status);
  const fallbackPassage = progressivePassage(d.lesson, d.assignment.level);
  const rows = d.report.rows;
  const completeReviews = rows.filter(row => {
    const review = reviews[row.questionId];
    return Boolean(review?.outcome && review.note?.trim());
  }).length;
  const incompleteEdits = Object.values(reviews).some((review: any) =>
    !(review?.outcome && review.note?.trim()));
  const canPublish = completeReviews === rows.length && Boolean(note.trim());
  const firstPending = d.report.rows.find(row => !row.review && row.submissions.length);
  const firstAnswer = d.report.rows.find(row => row.submissions.length);
  const studentWords = d.writing || firstAnswer?.submissions.at(-1)?.reason;
  return <section ref={reportRef} className="ex-report workspace-learning-report"><h1>{d.studentName}의 읽기 수업 기록</h1><p>{d.assignment.title} · {levelNames[d.assignment.level]} · {d.report.submitted}/{d.report.total}개 활동 응답</p>{d.status==='stopped'&&<p role="status">재배치 전 작성하던 기록입니다. 응답을 보존하고 현재 계획에서 새로 시작합니다.</p>}<p>처음 답·도움·수정 답을 함께 확인합니다. 같은 글의 연습을 새 글 독립 수행으로 집계하지 않습니다.</p>
    {!teacher && <section className="ex-card workspace-report-note">
      <div className="reading-feedback-pair">
        {studentWords && <div><h2>{user.role === 'parent' ? '아이가 쓴 글' : d.writing ? '내 말로 설명한 글' : '내가 쓴 설명'}</h2><blockquote>{studentWords}</blockquote></div>}
        <div><h2>선생님의 종합 의견</h2><p>{d.note || '선생님이 검토하면 피드백이 표시됩니다.'}</p></div>
      </div>
    </section>}
    {teacher && <nav className="report-review-links no-print" aria-label="검토할 기록">
      <a href="#/teacher/review">검토 목록으로</a>
      <span>활동 검토 작성 {completeReviews} / {rows.length}</span>
    </nav>}
    {d.report.rows.map((row,index) => <details className="ex-card workspace-response-record" open={(teacher && row.questionId === (firstPending || firstAnswer)?.questionId) || undefined} key={row.questionId}><summary><span>{String(index+1).padStart(2,'0')}</span><b>{row.skill}</b><span>{row.review?'피드백 있음':'설명 검토 전'}</span></summary><h3>{row.prompt}</h3>{row.submissions.map((s,i) => <article className="pr-record" key={s.id}><b>{i === 0 ? '첫 응답' : `${i}번째 수정`} · 도움 {s.hintLevel}단계</b><p>선택 답: {s.choice === null ? '서술 응답' : s.choice+1} · 선택 확인: {s.choiceMatch === null ? '교사 검토 대상' : s.choiceMatch ? '맞음' : '다시 확인'} · 필요 근거 {s.evidenceMatch ? '포함' : '추가 확인'}</p><StudentEvidenceReflection submission={s} fallbackPassage={fallbackPassage} reader={user.role}/>{s.annotations?.map(a => <p key={a.id}>생각 표시: {a.quote} · {a.note}</p>)}</article>)}
      {teacher && submitted ? <><label>설명과 근거 판단<select value={reviews[row.questionId]?.outcome || ''} onChange={e => setReviews({ ...reviews, [row.questionId]: { ...reviews[row.questionId], outcome: e.target.value } })}><option value="">판단 선택</option><option value="success">적절한 설명과 근거 확인</option><option value="needs_support">다음 지도가 필요함</option></select></label><label>지도 의견<textarea maxLength={2000} value={reviews[row.questionId]?.note || ''} onChange={e => setReviews({ ...reviews, [row.questionId]: { ...reviews[row.questionId], note: e.target.value } })}/></label></> : row.review ? <p className="ex-success">선생님 의견: {row.review.note}</p> : <p>교사 검토 전</p>}
    </details>)}
    {teacher && <section className="ex-card"><h2>학생이 마무리하며 쓴 글</h2><p className="ex-note-text">{d.writing || '작성 전'}</p><details><summary>글 수정 기록 {d.writingHistory?.length || 0}개</summary>{d.writingHistory?.map((w,i) => <p key={i}>{when(w.at)} · {w.text}</p>)}</details></section>}
    {teacher && submitted && <section className="ex-card">
      <h2>종합 의견과 공개 상태</h2>
      <p role="status">{d.publishedAt ? `보호자에게 공개됨 · ${when(d.publishedAt)}` : '보호자 공개 전'}</p>
      <label>종합 지도 의견<textarea value={note} maxLength={2000} onChange={e => setNote(e.target.value)}/></label>
      {!canPublish && <p>모든 활동의 판단과 지도 의견, 종합 의견을 작성하면 공개할 수 있습니다.</p>}
      <div className="ex-actions no-print">
        <button disabled={busy || incompleteEdits} onClick={() => onReview({ reviews, note, revision: d.revision })}>검토 저장</button>
        <button className="ex-primary" disabled={busy || !canPublish} onClick={() => onReview({ reviews, note, publish: true, revision: d.revision })}>검토 결과를 보호자에게 공개</button>
        {d.publishedAt && <button disabled={busy} onClick={onRevoke}>보호자 공개 회수</button>}
      </div>
    </section>}
    {onChooseAnother && <div className="ex-actions no-print">
      <button className="ex-primary" type="button" disabled={busy} onClick={onChooseAnother}>
        다른 읽기 수업 보기 <ArrowRight size={16}/>
      </button>
    </div>}
  </section>;
}
