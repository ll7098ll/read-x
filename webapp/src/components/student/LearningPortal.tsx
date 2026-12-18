import React, { useEffect, useRef, useState } from 'react';
import { ArrowRight, ArrowLeft, Plus, RefreshCw } from 'lucide-react';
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
import { ProgressiveLessonView, SelfCheckLine } from './ProgressiveReadingStudio';
import { MoveCells, MoveLine } from '../common/MoveRecord';
import { RubricInput, blankRubric, rubricReady } from '../common/RubricInput';
import { modelParticipation, moveRecord, moveSummary, moveSummaryForParent, processCounts } from '../../../shared/move-record.mjs';
import { thinkingModel } from '../../../shared/thinking-model.mjs';
import { moveRecordName, reviewLabel, reviewOutcomeLabels } from '../../../shared/thinking-process.mjs';
import { PlacementJourney } from './PlacementJourney';
import { CalibrationApplicationPanel } from '../teacher/CalibrationApplicationPanel';
import { PilotWorkspace } from '../teacher/PilotWorkspace';
import { Busy, Button, Card, Checkbox, Chip, Disclosure, EmptyState, Field, FilterChips, Notice, PageHeader, SearchField, Select, Stat, TableWrap, Tabs, TextArea, TextInput, useImmersive, type ChipTone } from '../../ui';
import { Cover, SceneShelf } from '../../ui/art';
import { Fail, Group, Sub, toTop } from '../../next/learningParts';
import '../../next/learning.css';
import { LessonFigures } from '../common/LessonFigures';

const levelNames = { supported: '도움글', standard: '기준글', challenge: '도전글' };
const when = (at: number) => new Date(at).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul' });
const availabilityLabels={paused:'배정 중지',review_required:'재승인 대기',previous_version:'이전 판본 교체 필요',unavailable:'현재 목록에 없음'};
type AvailabilityLesson={
  id:string;title:string;grade:number|null;status:keyof typeof availabilityLabels;
  hold:{reason:string;reference:string;at:number}|null;waiting:number;
  assignments:{id:string;title:string;className:string;dueAt:number;waiting:number;started:number}[];
};
type PortalTab='lessons'|'placement'|'pilot'|'calibration'|'availability';

function ReadingAvailability({lessons,busy,onReview,onAssignment}:{lessons:AvailabilityLesson[];busy:boolean;
  onReview:(lesson:AvailabilityLesson)=>void;onAssignment:(id:string)=>void}){
  return <Card id="reading-availability" title="자료 중지 현황">
    {!lessons.length?<p role="status" className="ln-quiet">중지·재승인 대기 자료와 교체가 필요한 배정이 없습니다.</p>:<ul className="ln-rows">
      {lessons.map(lesson=><li key={lesson.id} className="ln-row">
        <div className="ln-row__head">
          <div className="ln-row__text">
            <h3>{lesson.title}</h3>
            <p className="ln-quiet">{lesson.grade&&`초${lesson.grade} · `}{availabilityLabels[lesson.status]} · 미시작 배정 {lesson.waiting}건</p>
            {lesson.hold&&<p className="ln-quiet">검토 기록 {lesson.hold.reference} · {when(lesson.hold.at)}</p>}
          </div>
          <Chip tone="warn">{availabilityLabels[lesson.status]}</Chip>
          {lesson.status!=='unavailable'&&<Button variant="secondary" size="sm" disabled={busy} onClick={()=>onReview(lesson)}>자료 검토 열기</Button>}
        </div>
        {lesson.status==='unavailable'&&<p>현재 자료가 없는 배정은 담당 반에서 대체 수업을 배정해 주세요.</p>}
        {lesson.status==='previous_version'&&<p>현재 승인 판본으로 새 수업을 배정해 주세요.</p>}
        {!!lesson.assignments.length&&<Disclosure summary={`영향받은 배정 ${lesson.assignments.length}개`}>
          <ul className="ln-rows">{lesson.assignments.map(assignment=><li key={assignment.id} className="ln-row__head">
            <p className="ln-row__text">{assignment.className} · {assignment.title} · 기한 {when(assignment.dueAt)} · 미시작 {assignment.waiting}건{assignment.started>0&&` · 시작 기록 ${assignment.started}건`}</p>
            <Button variant="soft" size="sm" disabled={busy} onClick={()=>onAssignment(assignment.id)}>이 배정 보기</Button>
          </li>)}</ul>
        </Disclosure>}
      </li>)}
    </ul>}
  </Card>;
}

type ReplacementRequest={requestId:string;contentHash:string;dueAt:number;confirmed:true};

function ReadingReplacement({replacement,dueAt,busy,onReplace}:{replacement:{contentHash:string;count:number};dueAt:number;
  busy:boolean;onReplace:(body:ReplacementRequest)=>void}){
  const request=useRef<{deadline:string;body:ReplacementRequest}>();
  const currentDeadlineAvailable=dueAt>Date.now();
  return <Disclosure summary="현재 승인 판본으로 교체" aside={<Chip tone="warn">교체 필요</Chip>}>
    <p>미시작 학생 {replacement.count}명에게 새 판본을 배정합니다. 이미 시작한 학생의 수업은 기존 판본에서 이어집니다.</p>
    <form className="ui-form" onSubmit={event=>{
      event.preventDefault();
      const deadline=String(new FormData(event.currentTarget).get('deadline'));
      if(request.current?.deadline!==deadline||request.current?.body.contentHash!==replacement.contentHash){
        request.current={deadline,body:{requestId:crypto.randomUUID(),contentHash:replacement.contentHash,
          dueAt:deadline==='same'?dueAt:Date.now()+Number(deadline)*86400000,confirmed:true}};
      }
      onReplace(request.current.body);
    }}>
      <Field label="새 판본 제출 기한"><Select name="deadline" defaultValue={currentDeadlineAvailable?'same':'7'}>
        {currentDeadlineAvailable&&<option value="same">기존 기한 · {when(dueAt)}</option>}
        <option value="7">오늘부터 7일</option><option value="14">오늘부터 14일</option>
      </Select></Field>
      <Checkbox required label="미시작 학생의 배정을 교체합니다."/>
      <div className="ui-form__actions"><Button type="submit" variant="secondary" disabled={busy}>미시작 배정 교체</Button></div>
    </form>
  </Disclosure>;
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
  // 화면 나누기에만 쓰는 값: 교사 화면의 묶음(tab), 고른 수업(picked), 좁은 화면의 목록·상세(pane), 진단 카드가 주요 버튼을 쓰는지(journeyLead).
  const [tab,setTab]=useState<PortalTab>('lessons'),[picked,setPicked]=useState(''),[pane,setPane]=useState<'list'|'detail'>('list');
  const [journeyLead,setJourneyLead]=useState(false);
  const teacher=user.role==='teacher',parent=user.role==='parent',student=user.role==='student';
  const assignmentRuns=(id:string)=>data.runs.filter(r=>r.assignmentId===id);
  const needsReview=(id:string)=>assignmentRuns(id).some(r=>r.status==='submitted');
  const unfinished=(a:any)=>a.studentIds.some(id=>{const r=assignmentRuns(a.id).find(r=>r.studentId===id);return !a.closedStudentIds?.includes(id)&&(r?r.status==='in_progress':!a.newStartsPaused);});
  const selectedLesson=preview&&catalog.find(l=>l.id===preview.lesson.id);
  const visibleAssignments=data.assignments.filter(a=>assignmentFilter?a.id===assignmentFilter:
    a.title.toLowerCase().includes(query.trim().toLowerCase())&&(view==='all'||(view==='active'?unfinished(a):user.role==='teacher'?needsReview(a.id):!unfinished(a))));
  const openAssignment=(id:string)=>{
    setAssignmentFilter(id);setQuery('');setView('all');
    setTab('lessons');setPicked(id);setPane('detail');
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
    setDetail(result);toTop();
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
    else toTop();
  });
  // 자료 중지 현황은 그 묶음을 열 때 불러오고, 다른 묶음으로 가면 닫는다(예전의 열기·닫기 버튼과 같은 동작).
  const selectTab=(next:PortalTab)=>{
    if(next==='availability'&&!availability)void act(refreshAvailability);
    if(next!=='availability'&&availability)setAvailabilityView(null);
    setTab(next);
  };
  const statusOf=(a:any,id:string,r:any):{label:string;tone?:ChipTone}=>!r
    ? {label:a.closedStudentIds?.includes(id)?'재배치로 종료':user.role === 'parent' ? '아직 공개된 기록이 없습니다.' : a.newStartsPaused?'자료 재검토 대기':'시작 전'}
    : r.status === 'in_progress' ? {label:'학습 중',tone:'action'} : r.status === 'submitted' ? {label:'교사 검토 대기',tone:'warn'}
    : r.status==='stopped'?{label:'재배치로 중단 · 기록 보존'}:{label:'검토·공개 기록',tone:'ok'};
  const pendingCount=(id:string)=>assignmentRuns(id).filter(r=>r.status==='submitted').length;
  const current=visibleAssignments.find(a=>a.id===picked)||visibleAssignments[0];
  // 학생 화면에서 가장 먼저 할 수업 하나만 채운 파랑 버튼으로 보여 준다.
  const leadId=student?visibleAssignments.find(a=>{const runs=assignmentRuns(a.id);return runs.length?runs.some(r=>r.status==='in_progress'):!a.newStartsPaused;})?.id:'';
  const startAssignment=(id:string)=>act(async () => {setDetail(await examApi(`/learning/assignments/${id}/start`, {}));toTop();});

  /* 어른 화면: 수업 하나의 학생별 기록 */
  const assignmentCard=(a:any)=><Card key={a.id} className="ln-assign">
    {teacher&&<Button variant="ghost" size="sm" className="ui-ld__back" onClick={()=>setPane('list')}><ArrowLeft size={18}/>수업 목록</Button>}
    <header className="ln-assign__head">
      <Cover text={a.title} className="ln-assign__cover"/>
      <div className="ln-assign__text">
        <h2>{a.title}</h2>
        <p className="ln-quiet">{a.grade}학년 · {levelNames[a.level]} · 제출 기한 {when(a.dueAt)}</p>
      </div>
      {teacher && <Button variant="secondary" size="sm" disabled={busy} onClick={() => act(async () => { await examApi(`/learning/assignments/${a.id}/extend`, { dueAt:Math.max(Date.now(),a.dueAt)+7*86400000, reason:'추가 학습 시간 제공' }); await refresh(); })}>제출 기한 7일 연장</Button>}
    </header>
    {teacher&&a.replacement&&<ReadingReplacement replacement={a.replacement} dueAt={a.dueAt} busy={busy} onReplace={body=>void act(async()=>{
      const result=await examApi<{assignmentId:string;moved:number}>(`/learning/assignments/${a.id}/replace`,body);
      setReplacementNotice(`미시작 학생 ${result.moved}명의 배정을 교체했습니다.`);
      openAssignment(result.assignmentId);
      await refresh();
    })}/>}
    <TableWrap label={`${a.title} 학생별 기록`}><table className="ui-table ln-runs">
      <thead><tr><th scope="col">학생</th><th scope="col">상태</th><th scope="col"><span className="sr-only">기록 열기</span></th></tr></thead>
      <tbody>{a.studentIds.map(id => { const r = data.runs.find(r => r.assignmentId === a.id && r.studentId === id); const status=statusOf(a,id,r); return <tr key={id}>
        <th scope="row">{users.find(u => u.id === id)?.name || '학생'}</th>
        <td><Chip tone={status.tone}>{status.label}</Chip></td>
        <td className="ln-runs__open">{r && <Button variant="soft" size="sm" disabled={busy} onClick={() => act(() => open(r.id))}>수업 기록 보기</Button>}</td>
      </tr>; })}</tbody>
    </table></TableWrap>
  </Card>;

  const lessonsPanel=<>
    {teacher && showComposer && <Card id="lesson-composer" title="지문 검토와 수업 배정" className="ln-composer">
      <div className="ui-form__row">
        {!!classes.length&&<Field label="배정할 반"><Select value={classId} onChange={e=>setClassId(e.target.value)}>{classes.filter(c=>c.active).map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</Select></Field>}
        <Field label="학년"><Select value={grade} onChange={e => { setGrade(Number(e.target.value)); setPreview(null); }}>{[1,2,3,4,5,6].map(g => <option key={g} value={g}>{g}학년</option>)}</Select></Field>
        <Field label="수업"><Select value={preview?.lesson.id || ''} onChange={e => { const id = e.target.value; if (id) void act(async () => setPreview(await examApi(`/learning/catalog/${id}`))); else setPreview(null); }}><option value="">검토할 수업 선택</option>{catalog.filter(l => l.grade === grade).map(l => <option key={l.id} value={l.id}>{l.title} · {l.paused?'배정 중지':l.approved?'시범 승인':'검토 대기'}</option>)}</Select></Field>
      </div>
      {preview && <TeacherLesson key={preview.lesson.id+':'+preview.holdRevision} preview={preview} user={user}
        approved={!!selectedLesson?.approved} paused={!!selectedLesson?.paused}
        students={users.filter(u => u.role === 'student' && (!classId || u.classId===classId) && u.active!==false && (!u.studentStatus || u.studentStatus==='enrolled') && (!u.consentStatus||['granted','synthetic'].includes(u.consentStatus)))} busy={busy}
        onApprove={body => act(async () => { await examApi('/learning/approvals', body); await refresh(); })}
        onAssign={body => act(async () => { await examApi('/learning/assignments', body); setPreview(null); await refresh(); })}
        onAvailability={body=>act(async()=>{await examApi('/learning/availability',body);setPreview(await examApi(`/learning/catalog/${preview.lesson.id}`));await refresh();})}
        onReload={()=>act(async()=>{setPreview(await examApi(`/learning/catalog/${preview.lesson.id}`));await refresh();})}/>}
    </Card>}
    {student&&<h2 className="ui-section-title">선생님이 보낸 수업</h2>}
    <div className="ln-toolbar" ref={listToolbar} tabIndex={-1} role="region" aria-label="배정 수업 목록">
      {!parent&&<FilterChips label="수업 보기" value={assignmentFilter?'':view} onChange={id=>{clearAssignmentFocus();setView(id);}}
        options={[{value:'all',label:'전체'},{value:'active',label:'진행할 수업'},{value:'done',label:teacher?'검토 대기':'제출한 수업'}]}/>}
      <SearchField label="배정된 수업 검색" placeholder="수업 이름으로 찾기" value={query} onChange={value=>{clearAssignmentFocus();setQuery(value);}}/>
    </div>
    {assignmentFilter&&<Notice action={<Button variant="soft" size="sm" onClick={clearAssignmentFocus}>모든 배정 보기</Button>}>배정 하나만 보고 있어요.</Notice>}
    {assignmentNotice&&<Notice tone="warn" role="status">{assignmentNotice}</Notice>}
    {replacementNotice&&<Notice tone="ok" role="status">{replacementNotice}</Notice>}
    {!visibleAssignments.length && <EmptyState art={<SceneShelf/>} title={data.assignments.length?'조건에 맞는 수업이 없어요':'아직 배정된 수업이 없어요'}>
      {data.assignments.length?'검색어나 보기 조건을 바꿔 보세요.':teacher?'새 수업 준비에서 지문을 고르고 학생에게 배정하세요.':'수업이 배정되면 이곳에서 확인할 수 있어요.'}
    </EmptyState>}
    {student&&!!visibleAssignments.length&&<ul className="ln-lessons">{visibleAssignments.map(a => {
      const runs=assignmentRuns(a.id),going=runs.some(r=>r.status==='in_progress');
      return <li key={a.id} className="ln-lesson">
        <Cover text={a.title} className="ln-lesson__cover"/>
        <div className="ln-lesson__main">
          <p className="ln-lesson__chips"><Chip>교과 읽기 · {a.grade}학년</Chip>{going?<Chip tone="action">읽는 중</Chip>:!!runs.length&&<Chip tone="ok">제출함</Chip>}</p>
          <h3>{a.title}</h3>
          <p className="ln-quiet">{a.grade}학년 · {levelNames[a.level]} · 제출 기한 {when(a.dueAt)}</p>
        </div>
        {a.newStartsPaused&&!runs.length?<p className="ln-lesson__wait">선생님이 이 수업을 다시 검토하고 있어요.</p>:
          <Button size="lg" variant={a.id===leadId&&!journeyLead?'primary':runs.length&&!going?'secondary':'soft'} disabled={busy} onClick={() => startAssignment(a.id)}>{going?'이어서 읽기':runs.length?'수업 기록 보기':'읽기 시작하기'} <ArrowRight size={20}/></Button>}
      </li>;
    })}</ul>}
    {teacher&&!!visibleAssignments.length&&<div className="ui-ld ln-ld" data-view={pane}>
      <Card className="ui-ld__list ln-ld__list" title={`수업 ${visibleAssignments.length}개`}>
        <ul>{visibleAssignments.map(a=>{const waiting=pendingCount(a.id);return <li key={a.id}>
          <button type="button" className="ln-ld__item" aria-current={a.id===current.id?'true':undefined} onClick={()=>{setPicked(a.id);setPane('detail');}}>
            <span className="ln-ld__text"><b>{a.title}</b><small>{a.grade}학년 · {levelNames[a.level]} · 학생 {a.studentIds.length}명</small></span>
            {waiting>0?<Chip tone="warn">검토 대기 {waiting}</Chip>:a.replacement?<Chip tone="warn">교체 필요</Chip>:unfinished(a)?<Chip tone="action">진행 중</Chip>:null}
          </button>
        </li>;})}</ul>
      </Card>
      <section className="ui-ld__detail" aria-label="수업의 학생별 기록">{assignmentCard(current)}</section>
    </div>}
    {parent&&visibleAssignments.map(assignmentCard)}
  </>;

  return <div className="ln-root">
    <Fail message={error}/>
    {detail ? <><div className="ln-back no-print"><Button variant="ghost" disabled={busy} onClick={() => returnToAssignments()}><ArrowLeft size={18}/> 수업 목록으로</Button></div>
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
      <PageHeader title={teacher?'수업과 기록':parent?'배움 기록':'읽기 학습'}
        sub={teacher?'수업을 배정하고, 학생이 남긴 근거와 설명을 살펴보세요.':parent?'선생님이 공개한 아이의 응답과 지도 의견을 확인하세요.':'내게 도착한 수업을 고르고, 하던 읽기를 이어가요.'}
        aside={<>
          <Button variant="secondary" disabled={busy} aria-label="수업 목록 새로고침" onClick={() => act(refresh)}><RefreshCw size={18}/>새로고침</Button>
          {teacher&&<Button variant={showComposer||tab!=='lessons'?'secondary':'primary'} onClick={()=>{setShowComposer(!showComposer);setTab('lessons');if(availability)setAvailabilityView(null);}} aria-expanded={showComposer} aria-controls="lesson-composer"><Plus size={18}/>{showComposer?'수업 준비 닫기':'새 수업 준비'}</Button>}
        </>}/>
      <div className="ui-stats">
        <Stat value={data.assignments.length} label={parent?'배정된 수업':'전체 수업'}/>
        {!parent&&<Stat value={data.assignments.filter(unfinished).length} label="진행할 수업"/>}
        <Stat value={teacher?data.runs.filter(r=>r.status==='submitted').length:data.runs.filter(r=>r.status!=='in_progress').length} label={teacher?'검토 대기 응답':parent?'공개된 기록':'제출한 기록'}/>
      </div>
      {teacher?<>
        <Tabs label="수업실 묶음" value={tab} onChange={selectTab} options={[
          {value:'lessons',label:'배정한 수업',count:data.assignments.length},
          {value:'placement',label:'진단과 학습 계획'},
          {value:'pilot',label:'수업 파일럿'},
          {value:'calibration',label:'난도 보정 적용'},
          ...(user.isOwner&&!examDemo?[{value:'availability',label:'자료 중지 현황'}]:[]),
        ]}/>
        <div className="ln-panel" hidden={tab!=='lessons'}>{lessonsPanel}</div>
        <div className="ln-panel" hidden={tab!=='placement'}>
          <PlacementJourney user={user} onOpenRun={open} onChanged={refresh} onStart={async (id:string)=>{setDetail(await examApi(`/learning/assignments/${id}/start`,{}));toTop();}}/>
        </div>
        <div className="ln-panel" hidden={tab!=='pilot'}><PilotWorkspace key={user.id} user={user} shown={tab==='pilot'}/></div>
        <div className="ln-panel" hidden={tab!=='calibration'}><CalibrationApplicationPanel key={user.id} user={user} shown={tab==='calibration'}/></div>
        {user.isOwner&&!examDemo&&<div className="ln-panel" id="reading-availability-panel" hidden={tab!=='availability'}>
          {availability?<ReadingAvailability lessons={availability} busy={busy} onAssignment={openAssignment} onReview={lesson=>void act(async()=>{
            const detail=await examApi(`/learning/catalog/${lesson.id}`);
            setGrade(detail.lesson.grade);setPreview(detail);setShowComposer(true);setTab('lessons');setAvailabilityView(null);
          })}/>:busy?<Busy label="자료 중지 현황을 불러오는 중입니다"/>:
            <Card title="자료 중지 현황"><div className="ui-form__actions"><Button variant="secondary" onClick={()=>void act(refreshAvailability)}>자료 중지 현황 보기</Button></div></Card>}
        </div>}
      </>:<>
        <PilotWorkspace key={'pilot:'+user.id} user={user}/>
        <CalibrationApplicationPanel key={'calibration:'+user.id} user={user}/>
        <PlacementJourney user={user} onOpenRun={open} onChanged={refresh} onLead={setJourneyLead} onStart={async (id:string)=>{setDetail(await examApi(`/learning/assignments/${id}/start`,{}));toTop();}}/>
        {lessonsPanel}
      </>}
    </>}
  </div>;
}

/** 서술형과 쓰기 과제를 검토할 때 보는 기준. 교사 화면에만 쓴다. */
function RubricList({question}:{question?:ProgressiveLesson['questions'][number]}) {
  return question?.rubric?.length ? <><h5>채점 기준</h5><ul>{question.rubric.map(c => <li key={c}>{c}</li>)}</ul></> : null;
}

function TeacherLesson({preview,user,approved,paused,students,busy,onApprove,onAssign,onAvailability,onReload}:any) {
  const lesson: ProgressiveLesson = preview.lesson;
  const [level, setLevel] = useState<ReadingLevel>('standard');
  const ps = ['supported','standard','challenge'].slice(0, ['supported','standard','challenge'].indexOf(level)+1).flatMap(l => lesson.layers[l]);
  return <>
    <Field label="글 수준" className="ln-narrow"><Select value={level} onChange={e => setLevel(e.target.value as ReadingLevel)}>{Object.entries(levelNames).map(([v,n]) => <option key={v} value={v}>{n}</option>)}</Select></Field>
    <Disclosure summary="전체 지문과 문항·해설 검토">
      <div className="ln-review">
        <h3>{lesson.title}</h3>
        {ps.map(p => <div key={p.id}><p>{p.text}</p><LessonFigures text={p.text}/></div>)}
        {(lesson.levelQuestions?.[level] || lesson.questions).map(q => <article key={q.id} className="ln-review__q">
          <h4>{q.prompt}</h4>{q.scenario && <p>{q.scenario}</p>}
          <ol>{q.options.map((o,i) => <li key={i} data-answer={i === q.answer || undefined}>{o}{i === q.answer ? ' · 정답' : ''}<p>{q.optionReasons[i]}</p></li>)}</ol>
          <p>{q.explanation}</p>
          <RubricList question={q}/>
        </article>)}
      </div>
    </Disclosure>
    {paused?<Notice tone="warn" role="status">배정이 중지된 자료입니다. 이미 시작한 수업의 기록은 열 수 있습니다.</Notice>:!approved ? <form className="ui-form" onSubmit={e => { e.preventDefault(); const f = new FormData(e.currentTarget); onApprove({ lessonId: lesson.id, contentHash: preview.contentHash,holdRevision:preview.holdRevision,note: String(f.get('note')), pilot: true }); }}>
      <Notice tone="warn">교사 검토 대기 콘텐츠입니다. 학년·정답·근거·설명을 확인한 후 시범 수업으로 승인해 주세요.</Notice>
      <Field label="검토 의견"><TextArea name="note" required maxLength={2000}/></Field>
      <Checkbox required label="지문과 문항을 검토했고 시범 수업 배정에 동의합니다."/>
      <div className="ui-form__actions"><Button type="submit" disabled={busy}>검토 기록과 시범 승인</Button></div>
    </form> : <form className="ui-form" onSubmit={e => { e.preventDefault(); const f = new FormData(e.currentTarget); onAssign({ lessonId: lesson.id, level, title: String(f.get('title')), dueAt: Date.now()+Number(f.get('days'))*86400000, studentIds: f.getAll('student') }); }}>
      <div className="ui-form__row">
        <Field label="과제 이름"><TextInput name="title" defaultValue={lesson.title} required maxLength={100}/></Field>
        <Field label="제출 기간"><Select name="days"><option value="7">7일</option><option value="14">14일</option><option value="1">1일</option></Select></Field>
      </div>
      <Group legend="배정 학생" className="ln-checks">{students.map(s => <Checkbox key={s.id} name="student" value={s.id} label={s.name}/>)}</Group>
      <div className="ui-form__actions"><Button type="submit" disabled={busy}>선택한 학생에게 수업 배정</Button></div>
    </form>}
    {user.isOwner&&!examDemo&&<Disclosure summary={paused?'배정 중지 해제':'새 배정과 미시작 수업 중지'}>
      <p>{paused?'해제한 뒤 현재 자료를 다시 검토하고 승인해야 합니다.':'새 배정과 아직 시작하지 않은 학생의 수업을 중지합니다.'}</p>
      <p>기한 내 미시작 배정 {preview.waitingStarts??0}건</p>
      {preview.hold&&<p>중지 기록 {preview.hold.reference} · {when(preview.hold.at)}</p>}
      <div className="ui-form__actions"><Button variant="soft" size="sm" disabled={busy} onClick={onReload}>자료 상태 다시 확인</Button></div>
      <form className="ui-form" onSubmit={e=>{e.preventDefault();const form=new FormData(e.currentTarget);onAvailability({
        lessonId:lesson.id,contentHash:preview.contentHash,holdRevision:preview.holdRevision,paused:!paused,
        reason:String(form.get('reason')),reference:String(form.get('reference')).trim(),confirmed:true,...sensitiveProof(form)
      });}}>
        <div className="ui-form__row">
          <Field label={paused?'해제 검토 항목':'중지 사유'}><Select name="reason" defaultValue="" required><option value="">선택</option><option value="accuracy">지문·정답·설명 오류</option><option value="rights">자료 사용 권리</option><option value="accessibility">학년 적합성·접근성</option><option value="other">그 밖의 검토</option></Select></Field>
          <Field label="검토 문서 번호"><TextInput name="reference" required minLength={3} maxLength={100}/></Field>
        </div>
        <SensitiveActionFields user={user} alwaysPassword/>
        <Checkbox required label="적용 범위와 검토 기록을 확인했습니다."/>
        <div className="ui-form__actions"><Button type="submit" variant="danger" disabled={busy}>{paused?'확인 후 배정 중지 해제':'확인 후 새 배정 중지'}</Button></div>
      </form>
    </Disclosure>}
  </>;
}

function LearningPlayer({ initial, user, onSubmitted }: any) {
  useImmersive(true); // 읽는 동안에는 메뉴를 숨긴다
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
  return <div className="ln-player">
    <PageHeader title={initial.assignment.title} sub={`${levelNames[initial.assignment.level]} · 제출 기한 ${when(initial.assignment.dueAt)}`}
      aside={<div className="ln-save">
        <p role="status">{status}</p>
        <Button variant="secondary" size="sm" onClick={() => void save()} disabled={submitting||!hydrated}>{error?"저장 재시도":"지금 저장"}</Button>
      </div>}/>
    <details className="ln-save__more"><summary>저장 안내</summary><p>{cacheStatus}</p></details>
    {initial.lesson.grade<=2&&<Notice>짧은 낱말이나 한 문장으로 내 생각을 적어도 괜찮아요. 시범을 보고 선생님과 함께 연습해요.</Notice>}
    <Fail message={error}/>
    {cacheError&&<Notice tone="danger">{cacheError} 서버 저장 완료를 확인하기 전에는 이 화면을 닫지 마세요.</Notice>}
    {!hydrated&&<Busy label="보관된 초안을 확인하고 있습니다."/>}
    {conflictDraft && <Card className="ln-conflict">
      <h2 className="ui-section-title">다른 화면에서 수업 기록이 바뀌었습니다</h2>
      <p>현재 입력을 아래에 보관했습니다. 서버 기록을 다시 불러온 뒤 필요한 내용을 비교해 옮겨 주세요.</p>
      <Disclosure summary="보관한 내 설명과 답"><p>{conflictDraft.writing}</p>{Object.entries(conflictDraft.run.responses).map(([id,r]: any) => <p key={id}>{r.reason}</p>)}</Disclosure>
      <div className="ui-form__actions"><Button variant="secondary" disabled={submitting || !conflict.current} onClick={async () => { try { const fresh = await examApi(`/learning/runs/${initial.id}`); if (fresh.status !== 'in_progress') { onSubmitted(fresh); return; } conflict.current = false; update({ run:fresh.run, writing:fresh.writing, revision:fresh.revision, dirty:false, request:null, editVersion:0 }); setStatus('최신 서버 기록을 불러왔습니다.'); setError(''); } catch (e) { setError(e.message); } }}>최신 서버 기록 불러오기</Button></div>
    </Card>}
    {hydrated&&<fieldset className="ln-player__body" disabled={submitting || conflict.current}><ProgressiveLessonView sourceLesson={initial.lesson} level={initial.assignment.level} run={current.run} setRun={setRun} serverManaged/>
      <Card className="ln-final">
        <h2 className="ui-section-title">마지막으로 내 말로 정리해요</h2>
        <Field label="내 말로 설명하기"><TextArea rows={initial.lesson.grade<=2?2:5} value={current.writing} maxLength={10000} placeholder={initial.lesson.grade<=2?"오늘 배운 것을 짧게 적어요.":"오늘 배운 관계나 판단 방법을 내 말로 설명해요."} onChange={e => { update({ ...latest.current, writing: e.target.value, dirty: true, editVersion: (latest.current.editVersion || 0)+1 }); setStatus('현재 입력 보관 · 서버 저장 대기'); }}/></Field>
        <p className="ln-quiet">제출 후에는 선생님이 답과 근거, 설명을 함께 검토합니다.</p>
        <Fail message={error}/>
        <div className="ui-form__actions"><Button size="lg" variant={current.run.phase==='complete'?'primary':'secondary'} disabled={submitting||!hydrated} onClick={async () => { setSubmitting(true); try { for (let i=0; i<3 && latest.current.dirty; i++) if (!await save()) return; if (latest.current.dirty) return; const submitted = await examApi(`/learning/runs/${initial.id}/submit`, { revision: latest.current.revision }); try { await Promise.all([store.remove(key),store.remove(key+':conflict')]); } catch {} onSubmitted(submitted); } catch (e) { setError(e.message); } finally { setSubmitting(false); } }}>{submitting ? '저장·제출 중…' : '수업 제출'}</Button></div>
      </Card>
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
  return show?<LearningReport detail={record} user={user}/>:<Busy label="읽기 기록의 공개 상태를 확인하고 있어요."/>;
}

export function LearningReport({ detail: d, user, busy, onReview, onRevoke, onChooseAnother }: any) {
  const [reviews, setReviews] = useState(d.reviews || {}), [note, setNote] = useState(d.note || '');
  const reportRef = useRef<HTMLElement>(null);
  useEffect(() => {
    let previous: Array<{ element: HTMLDetailsElement; open: boolean }> = [];
    const expandForPrint = () => {
      if (previous.length) return;
      previous = Array.from(reportRef.current?.querySelectorAll<HTMLDetailsElement>('.ln-record, .ln-record details') || []).map(element => ({ element, open: element.open }));
      previous.forEach(({element}) => { element.open = true; });
    };
    const restore = () => { previous.forEach(({element,open}) => { element.open = open; }); previous = []; };
    window.addEventListener('beforeprint', expandForPrint);
    window.addEventListener('afterprint', restore);
    return () => { window.removeEventListener('beforeprint', expandForPrint); window.removeEventListener('afterprint', restore); restore(); };
  }, []);
  const teacher = user.role === 'teacher', parent = user.role === 'parent', submitted = ['submitted','reviewed'].includes(d.status);
  const guideFor = (id: string): ProgressiveLesson['questions'][number] | undefined =>
    [...(d.lesson?.questions || []), ...Object.values(d.lesson?.levelQuestions || {}).flat() as any[]].find(q => q.id === id);
  const fallbackPassage = progressivePassage(d.lesson, d.assignment.level);
  const rows = d.report.rows;
  const completeReviews = rows.filter(row => {
    const review = reviews[row.questionId];
    return Boolean(review?.outcome && review.note?.trim());
  }).length;
  // 설명 4기준은 선택이다. 네 기준을 다 매겼을 때만 보내고, 매기다 만 점수가 있으면 저장을 막는다.
  const rubricOf = (id: string) => (Array.isArray(reviews[id]?.rubric) ? reviews[id].rubric : blankRubric());
  const rubricPartial = (review: any) => Array.isArray(review?.rubric) && review.rubric.some((v: unknown) => v != null) && !rubricReady(review.rubric);
  // 4기준 칸을 열었다가 모두 비운 질문은 손대지 않은 것으로 본다.
  const untouched = (review: any) => !review?.outcome && !review?.note?.trim() && !(Array.isArray(review?.rubric) && review.rubric.some((v: unknown) => v != null));
  const incompleteEdits = Object.values(reviews).some((review: any) =>
    !untouched(review) && (!(review?.outcome && review.note?.trim()) || rubricPartial(review)));
  const outgoing = () => Object.fromEntries(Object.entries(reviews).filter(([, review]) => !untouched(review)).map(([id, review]: [string, any]) => {
    const { rubric, ...rest } = review;
    return [id, Array.isArray(rubric) && rubricReady(rubric) ? { ...rest, rubric } : rest];
  }));
  // 걸음별 기록: 저장된 제출·스스로 점검·교사 검토를 학생·학부모 화면과 같은 규칙으로 읽는다.
  const moves = rows.map((row: any) => moveRecord({ submissions: row.submissions, selfChecks: row.selfChecks, review: row.review }));
  const moveCells = moveSummary(moves);
  const model = d.lesson?.model ? modelParticipation(d.run, thinkingModel(d.lesson.model), d.lesson.grade) : null;
  const modelLine = model && [model.seen ? '시범을 끝까지 봄' : '시범을 보는 중', model.predictTotal ? `예상하기 ${model.predicted}/${model.predictTotal}` : '',
    model.echoed === null ? '' : `따라 하기 ${model.echoed ? '함' : '안 함'}`, `시범 다시 봄 ${model.reviews}번`].filter(Boolean).join(' · ');
  const canPublish = completeReviews === rows.length && Boolean(note.trim());
  const firstPending = d.report.rows.find(row => !row.review && row.submissions.length);
  const firstAnswer = d.report.rows.find(row => row.submissions.length);
  const studentWords = d.writing || firstAnswer?.submissions.at(-1)?.reason;
  return <section ref={reportRef} className="ln-report">
    <PageHeader title={`${d.studentName}의 읽기 수업 기록`} sub={`${d.assignment.title} · ${levelNames[d.assignment.level]} · ${d.report.submitted}/${d.report.total}개 활동 응답`}
      aside={teacher && <nav className="ln-reviewnav no-print" aria-label="검토할 기록">
        <a className="ui-btn ui-btn--soft ui-btn--sm" href="#/teacher/review">검토 목록으로</a>
        <Chip>활동 검토 작성 {completeReviews} / {rows.length}</Chip>
      </nav>}/>
    {d.status==='stopped'&&<Notice tone="warn" role="status">재배치 전 작성하던 기록입니다. 응답을 보존하고 현재 계획에서 새로 시작합니다.</Notice>}
    <p className="ln-quiet">처음 답·도움·수정 답을 함께 확인합니다. 같은 글의 연습을 새 글 독립 수행으로 집계하지 않습니다.</p>
    <Card title={moveRecordName}>
      <MoveCells summary={parent ? moveSummaryForParent(moveCells) : moveCells} audience={user.role} grade={d.lesson.grade} period="이 수업에서 걸음마다 해 본" empty="아직 낸 답이 없어요." />
      {teacher && <p className="ln-quiet">{modelLine}{modelLine ? ' · ' : ''}스스로 점검 뒤 고쳐 씀 {processCounts({ records: moves }).revisedAfterSelfCheck}개. 이 수들은 점수에 넣지 않습니다.</p>}
    </Card>
    {!teacher && <Card className="ln-feedback">
      {studentWords && <div><Sub as="h3">{user.role === 'parent' ? '아이가 쓴 글' : d.writing ? '내 말로 설명한 글' : '내가 쓴 설명'}</Sub><blockquote className="ln-quote">{studentWords}</blockquote></div>}
      <div><Sub as="h3">선생님의 종합 의견</Sub><p className="ln-teacher-note">{d.note || '선생님이 검토하면 피드백이 표시됩니다.'}</p></div>
    </Card>}
    {d.report.rows.map((row,index) => <Disclosure className="ln-record" open={(teacher && row.questionId === (firstPending || firstAnswer)?.questionId) || undefined} key={row.questionId}
      summary={<span className="ln-record__title"><span className="num">{String(index+1).padStart(2,'0')}</span><b>{row.skill}</b></span>}
      aside={<Chip tone={row.review?(row.review.outcome==='success'?'ok':'warn'):undefined}>{reviewLabel(row.review)}</Chip>}>
      <h3 className="ln-record__prompt">{row.prompt}</h3>
      {!parent && <MoveLine record={moves[index]} grade={d.lesson.grade} teacher={teacher}/>}
      {row.submissions.map((s,i) => <article className="ln-sub" key={s.id}>
        <p className="ln-sub__head"><b>{i === 0 ? '첫 응답' : `${i}번째 수정`} · 도움 {s.hintLevel}단계</b></p>
        <p className="ln-quiet">선택 답: {s.choice === null ? '서술 응답' : s.choice+1} · 선택 확인: {s.choiceMatch === null ? '교사 검토 대상' : s.choiceMatch ? '맞음' : '다시 확인'} · {s.evidenceGiven ? '근거 문단은 선생님이 짚어 줌' : `필요 근거 ${s.evidenceMatch ? '포함' : '추가 확인'}`}</p>
        <StudentEvidenceReflection submission={s} fallbackPassage={fallbackPassage} reader={user.role}/>
        {!parent && <SelfCheckLine check={row.selfChecks?.[s.id]} revised={i < row.submissions.length - 1} grade={d.lesson.grade}/>}
        {s.annotations?.map(a => <p key={a.id} className="ln-quiet">생각 표시: {a.quote} · {a.note}</p>)}
      </article>)}
      {teacher && guideFor(row.questionId)?.rubric?.length ? <Disclosure summary="예시 답과 채점 기준"><div className="ln-review"><p>{guideFor(row.questionId)!.explanation}</p><RubricList question={guideFor(row.questionId)}/></div></Disclosure> : null}
      {teacher && submitted ? <div className="ui-form__row ln-record__review">
        <Field label="설명과 근거 판단"><Select value={reviews[row.questionId]?.outcome || ''} onChange={e => setReviews({ ...reviews, [row.questionId]: { ...reviews[row.questionId], outcome: e.target.value } })}><option value="">판단 선택</option><option value="success">{reviewOutcomeLabels.success} · 적절한 설명과 근거</option><option value="needs_support">{reviewOutcomeLabels.needs_support} · 다음 지도가 필요함</option></Select></Field>
        <Field label="지도 의견"><TextArea maxLength={2000} value={reviews[row.questionId]?.note || ''} onChange={e => setReviews({ ...reviews, [row.questionId]: { ...reviews[row.questionId], note: e.target.value } })}/></Field>
      </div> : row.review ? <Notice tone="ok">선생님 의견: {row.review.note}</Notice> : <p className="ln-quiet">교사 검토 전</p>}
      {teacher && submitted && <Disclosure summary={`설명 4기준으로 매기기(선택)${rubricReady(rubricOf(row.questionId)) ? ` · ${rubricOf(row.questionId).reduce((a: number, b: number) => a + b, 0)}점` : ''}`}>
        <RubricInput label={`${index + 1}번 설명 4기준`} value={rubricOf(row.questionId)} onChange={rubric => setReviews({ ...reviews, [row.questionId]: { ...reviews[row.questionId], rubric } })}/>
        <p className="ln-quiet">{rubricPartial(reviews[row.questionId]) ? '네 기준을 모두 매기거나 모두 비워 주세요.' : '매기면 걸음마다 점수가 함께 남습니다. 같은 글의 연습이라 성취 확인의 설명 점수와 합치지 않습니다.'}</p>
      </Disclosure>}
    </Disclosure>)}
    {teacher && <Card title="학생이 마무리하며 쓴 글">
      <p className="ln-quote">{d.writing || '작성 전'}</p>
      <Disclosure summary={`글 수정 기록 ${d.writingHistory?.length || 0}개`}>{d.writingHistory?.map((w,i) => <p key={i}>{when(w.at)} · {w.text}</p>)}</Disclosure>
    </Card>}
    {teacher && submitted && <Card title="종합 의견과 공개 상태">
      <Notice tone={d.publishedAt?'ok':'info'} role="status">{d.publishedAt ? `보호자에게 공개됨 · ${when(d.publishedAt)}` : '보호자 공개 전'}</Notice>
      <Field label="종합 지도 의견" hint={!canPublish && '모든 활동의 판단과 지도 의견, 종합 의견을 작성하면 공개할 수 있습니다.'}><TextArea value={note} maxLength={2000} onChange={e => setNote(e.target.value)}/></Field>
      <div className="ui-form__actions no-print">
        <Button variant="secondary" disabled={busy || incompleteEdits} onClick={() => onReview({ reviews: outgoing(), note, revision: d.revision })}>검토 저장</Button>
        <Button disabled={busy || !canPublish} onClick={() => onReview({ reviews: outgoing(), note, publish: true, revision: d.revision })}>검토 결과를 보호자에게 공개</Button>
        {d.publishedAt && <Button variant="danger" disabled={busy} onClick={onRevoke}>보호자 공개 회수</Button>}
      </div>
    </Card>}
    {onChooseAnother && <div className="ui-form__actions no-print">
      <Button size="lg" disabled={busy} onClick={onChooseAnother}>
        다른 읽기 수업 보기 <ArrowRight size={20}/>
      </Button>
    </div>}
  </section>;
}
