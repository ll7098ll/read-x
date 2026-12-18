import React, { useEffect, useState } from 'react';
import { ArrowRight, RefreshCw } from 'lucide-react';
import { examApi } from '../../services/examApi';
import { CheckSelectionComparison,CalibrationContextSummary } from '../common/CalibrationComparison';
import {PlacementFitReview} from '../teacher/PlacementFitReview';
import { AssessmentGuide } from '../common/AssessmentGuide';
import { Busy, Button, Card, Checkbox, Chip, Disclosure, Field, Notice, Select, TextArea, type ChipTone } from '../../ui';
import { Choice, Fail, Group, Passage, Sub } from '../../next/learningParts';
import '../../next/learning.css';
import { LessonFigures } from '../common/LessonFigures';
import { thinkingModel } from '../../../shared/thinking-model.mjs';
import { useActiveTime } from '../../services/activeTime';
import { RubricInput, blankRubric, rubricReady, type RubricDraft } from '../common/RubricInput';
const purposes={independent:'새 글 독립 확인',transfer:'새 상황 적용',maintenance:'유지 확인'};
const names={words:'뜻 익히기',evidence:'단서 짚기',connect:'관계 엮기',interpret:'의미 풀기',evaluate:'근거 따지기',integrate:'새롭게 엮기'};
const levelNames={supported:'도움글',standard:'기준글',challenge:'도전글'};
const date=(at:number)=>new Date(at).toLocaleDateString('ko-KR',{timeZone:'Asia/Seoul',month:'short',day:'numeric'});
const trainingTone=(status:string):ChipTone|undefined=>status==='in_progress'?'action':status==='not_started'?undefined:'ok';
export function CourseJourney({user,studentId,onStart,onChanged,onReady,onOpenRun}:any){
 const [record,setRecord]=useState<any>(null),[loaded,setLoaded]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState(''),[preview,setPreview]=useState<any>(null),[note,setNote]=useState(''),[approved,setApproved]=useState(false),[active,setActive]=useState('');
 const teacher=user.role==='teacher';
 const refresh=async()=>{const d=await examApi('/learning/course');const r=teacher?d.courses.find(r=>r.studentId===studentId):d.course;setRecord(r);onReady?.(!!r?.plan);setLoaded(true);};
 useEffect(()=>{void refresh().catch(e=>setError(e.message));},[user.id,studentId]);
 const act=async(fn:()=>Promise<void>)=>{if(busy)return false;setBusy(true);setError('');try{await fn();return true;}catch(e){setError(e.message);return false;}finally{setBusy(false);}};
 const openPreview=(next:boolean)=>act(async()=>{setPreview(await examApi('/learning/course/preview',{studentId,next}));setNote('');setApproved(false);});
 const start=(planId:string,purpose:string)=>act(async()=>{const d=await examApi('/learning/course/check/start',{planId,purpose});setRecord(d.course);setActive(d.check.id);});
 const plan=record?.plan;
 const pendingCheck=plan?.checks.find(c=>c.status==='in_progress');
 const nextTraining=plan?.training.find(t=>t.status==='not_started'||t.status==='in_progress');
 const duePrevious=record?.history?.find(p=>p.status!=='reassigned'&&!p.attainment.maintained&&p.checks.some(c=>c.purpose==='transfer'&&c.status==='reviewed'&&c.review?.outcome==='success'&&c.submittedAt+7*86400000<=record.serverNow));
 const check=[...(plan?.checks||[]),...(record?.history||[]).flatMap(p=>p.checks)].find(a=>a.id===active);
 const playing=!!check&&!teacher; // 확인 활동을 푸는 동안에는 그 제출 버튼이 주요 버튼이다
 const todayVariant=playing?'secondary':'primary';
 const remediate=(a:any,label:string)=><Button variant="secondary" size="sm" disabled={busy} key={a.id} onClick={()=>void act(async()=>{await examApi("/learning/course/remediate",{studentId,checkId:a.id});await refresh();await onChanged();})}>{label}</Button>;
 const needsRemediation=(p:any)=>p.checks.filter(a=>a.status==="reviewed"&&(!a.choiceMatch||!a.evidenceMatch||a.review.outcome!=="success")&&!(p.remediations||[]).some(t=>t.checkId===a.id));
 return <section className="ln-panel" aria-label="4주 학습 계획">
 <Card className="ln-journey">
  <div className="ln-head">
   <div><h3 className="ln-title">나의 4주 학습 계획</h3>{plan&&<><p><b>{plan.name} · {date(plan.startedAt)}부터</b></p><p className="ln-quiet">일정은 권장 학습일이에요. 결석해도 하던 활동부터 이어갈 수 있어요.</p></>}</div>
   {plan&&<Button variant="secondary" size="sm" disabled={busy} onClick={()=>void act(refresh)}><RefreshCw size={18}/>학습 계획 새로고침</Button>}
  </div>
  <Fail message={error} action={<Button variant="secondary" size="sm" disabled={busy} onClick={()=>void act(refresh)}>계획 새로고침</Button>}/>
  {!loaded&&!error&&<Busy label="계획을 불러오는 중이에요."/>}
  {loaded&&!plan&&(teacher?<>
   <p>기존 첫 수업을 포함해 주 2회, 8회 계획을 준비합니다. 추가 수업과 확인 자료를 검토해 주세요.</p>
   <div className="ui-form__actions"><Button variant={preview?'secondary':'primary'} disabled={busy} onClick={()=>void openPreview(false)}>4주 계획 검토하기</Button></div>
  </>:<Notice>선생님이 추가 수업과 새 글 확인 자료를 검토하면 4주 계획이 열려요. 먼저 배정된 첫 수업을 진행할 수 있어요.</Notice>)}
  {preview&&<section className="ln-preview">
   <div><h4 className="ln-title">{preview.bundle.name} · {preview.next?'다음 단계':'4주 계획'} 검토</h4><p className="ln-quiet">학습 3회 · 독립 확인 5개 · 새 상황 적용 · 7일 이후 유지 확인을 배치합니다.</p></div>
   <CalibrationContextSummary context={preview.bundle.calibrationContext}/><CheckSelectionComparison comparisons={preview.bundle.selectionComparison}/>
   <Disclosure summary="학습 수업 3개와 수준별 본문·문항"><div className="ln-review">{preview.bundle.training.map(l=><article key={l.id}>
    <h4>{l.title}</h4>
    {Object.entries(l.layers).map(([level,paragraphs]:any)=><div key={level}><h5>{levelNames[level]||level}</h5>{paragraphs.map(p=><div key={p.id}><p>{p.text}</p><LessonFigures text={p.text}/></div>)}</div>)}
    {thinkingModel(l.model).steps.map((m,i)=><p key={i}>시범: {m.thought}</p>)}
    {Object.entries({standard:l.questions,...(l.levelQuestions||{})}).map(([level,qs]:any)=><div key={level}><h5>{levelNames[level]||level} 문항</h5>{qs.map(q=><p key={q.id}>{q.prompt} · {q.options.join(' / ')} · 정답: {q.options[q.answer]||'설명 검토'} · {q.explanation}</p>)}</div>)}
   </article>)}</div></Disclosure>
   <Disclosure summary="새 글 확인 자료 8개·정답·설명 준거"><div className="ln-review">{preview.bundle.checks.map(c=><article key={c.id}>
    <h4>{c.title}</h4>{c.paragraphs.map((p,i)=><p key={i}>{i+1}. {p}</p>)}<p>{c.prompt}</p><p>선택지: {c.options.join(' / ')}</p><p>정답: {c.options[c.answer]} · 근거: {c.evidence.map(i=>i+1).join(', ')}문단</p><p>{c.rubric}</p><AssessmentGuide item={c}/>
   </article>)}</div></Disclosure>
   <Field label="계획·이동 승인 의견"><TextArea maxLength={2000} value={note} onChange={e=>setNote(e.target.value)}/></Field>
   <Checkbox checked={approved} onChange={e=>setApproved(e.target.checked)} label="수업과 확인 자료의 적합성을 검토했습니다."/>
   <div className="ui-form__actions">
    <Button disabled={busy||!approved||!note.trim()} onClick={()=>void act(async()=>{await examApi('/learning/course/activate',{studentId,next:preview.next,previousPlanId:preview.next?plan.id:undefined,revision:preview.revision,contentHash:preview.bundle.hash,approved,note});setPreview(null);await refresh();await onChanged();})}>{preview.next?'다음 단계로 이동하고 새 계획 배정':'4주 계획 시작'}</Button>
    <Button variant="ghost" disabled={busy} onClick={()=>setPreview(null)}>검토 닫기</Button>
   </div>
  </section>}
  {plan&&<>
   {record.placementNotice&&<Notice role="status">{record.placementNotice.message}</Notice>}
   {!teacher&&<section className="ln-today" aria-label="오늘 이어 할 학습">
    <h4>오늘 이어 할 학습</h4>
    {pendingCheck?<Button size="lg" variant={todayVariant} disabled={busy} onClick={()=>setActive(pendingCheck.id)}>확인 활동 이어 풀기 <ArrowRight size={20}/></Button>
     :duePrevious?<Button size="lg" variant={todayVariant} disabled={busy} onClick={()=>void start(duePrevious.id,'maintenance')}>{duePrevious.name} 유지 확인 <ArrowRight size={20}/></Button>
     :nextTraining?<Button size="lg" variant={todayVariant} disabled={busy} onClick={()=>void act(()=>onStart(nextTraining.assignmentId))}>{nextTraining.title} · 학습 이어가기 <ArrowRight size={20}/></Button>
     :plan.attainment.pending?<p>제출한 설명을 선생님이 확인하면 다음 활동이 이어져요.</p>
     :!plan.attainment.independent?<Button size="lg" variant={todayVariant} disabled={busy} onClick={()=>void start(plan.id,'independent')}>새 글에서 독립 확인하기 <ArrowRight size={20}/></Button>
     :!plan.attainment.transfer?<Button size="lg" variant={todayVariant} disabled={busy} onClick={()=>void start(plan.id,'transfer')}>새 상황에 적용하기 <ArrowRight size={20}/></Button>
     :<p>다음 단계 검토와 유지 확인을 기다리고 있어요.</p>}
   </section>}
   <div className="ln-attain">
    <p>독립 확인: 최근 {plan.attainment.total}/5개 중 {plan.attainment.successes}개 성공 · {plan.attainment.days}일에 걸쳐 확인</p>
    <p>{plan.attainment.reason}</p>
    <p>새 상황 적용: {plan.attainment.transfer?'확인됨':'확인 전'} · 유지: {plan.attainment.maintained?'확인됨':plan.attainment.needsRecheck?'추가 지도 필요':'확인 전'}</p>
   </div>
   {teacher&&plan.attainment.ready&&record.nextCourse&&<div className="ui-form__actions"><Button variant="secondary" disabled={busy} onClick={()=>void openPreview(true)}>{names[record.nextCourse]} 단계 이동 검토 <ArrowRight size={18}/></Button></div>}
   {plan.attainment.ready&&!record.nextCourse&&<Notice tone="ok" role="status">준비된 여섯 단계의 마지막 코스를 확인했습니다. 선생님과 다음 학습 목표를 정해요.</Notice>}
   {!teacher&&plan.attainment.ready&&record.nextCourse&&<Notice tone="ok" role="status">다음 단계로 갈 준비가 됐어요. 선생님이 다음 수업을 검토하면 새 계획이 열려요.</Notice>}
  </>}
 </Card>
 {plan&&<>
  {check&&!teacher&&<CheckPlayer key={check.id+':'+check.revision} check={check} busy={busy} onClose={()=>setActive('')} onSave={(answer,submit)=>act(async()=>{const d=await examApi(`/learning/course/check/${submit?'submit':'save'}`,{checkId:check.id,revision:check.revision,answer});setRecord(d.course);})}/>}
  {teacher&&<Card className="ln-journey">
   <PlacementFitReview key={plan.id} plan={plan} studentId={studentId} onOpenRun={onOpenRun} onChanged={async()=>{setActive('');await refresh();await onChanged();}}/>
   <CheckSelectionComparison comparisons={plan.selectionComparison}/>
  </Card>}
  <Card title="회차별 계획">
   <ol className="ln-sessions">{plan.sessions.map(s=>{const t=s.kind==='training'?plan.training[s.trainingIndex]:null;return <li key={s.number} className="ln-session">
    <small>{s.week}주 · {s.number}회 · {date(s.scheduledAt)}</small>
    <h4>{t?t.title:purposes[s.kind]}</h4>
    {t?<>
     <p><Chip tone={trainingTone(t.status)}>{t.status==='not_started'?'시작 전':t.status==='in_progress'?'학습 중':'제출 완료 · 연습 기록'}</Chip></p>
     {!teacher&&<Button variant="soft" size="sm" disabled={busy} onClick={()=>void act(()=>onStart(t.assignmentId))}>{t.status==='in_progress'?'학습 이어 하기':t.status==='not_started'?'학습 시작':'학습 기록 보기'}</Button>}
    </>:<>
     <p>{s.kind==='independent'?`이 회차의 확인 자료 ${s.checkCount}개`:s.kind==='maintenance'?'새 상황 적용 성공 뒤 7일 이후':'처음 보는 소재에 적용해요'}</p>
     {!teacher&&<Button variant="soft" size="sm" disabled={busy} onClick={()=>void start(plan.id,s.kind)}>{purposes[s.kind]} 열기</Button>}
    </>}
   </li>;})}</ol>
  </Card>
  <Card title="보충 학습">
   {(plan.remediations||[]).length===0&&<p className="ln-quiet">확인 결과에 따라 선생님이 보충 수업을 배정해요.</p>}
   {!!(plan.remediations||[]).length&&<ul className="ln-rows">{(plan.remediations||[]).map(t=><li key={t.assignmentId} className="ln-row__head">
    <p className="ln-row__text"><b>{t.title}</b></p><Chip tone={trainingTone(t.status)}>{t.status==="not_started"?"시작 전":t.status==="in_progress"?"학습 중":"제출 완료"}</Chip>
    {!teacher&&<Button variant="soft" size="sm" disabled={busy} onClick={()=>void act(()=>onStart(t.assignmentId))}>보충 학습 열기</Button>}
   </li>)}</ul>}
   {teacher&&!!needsRemediation(plan).length&&<div className="ln-actions">{needsRemediation(plan).map(a=>remediate(a,`${a.content.title} 보충 수업 배정`))}</div>}
  </Card>
  <Card title="확인 활동 기록">
   {[plan,...record.history].map(p=><section key={p.id} className="ln-stack">
    <Sub as="h4">{p.name}{p.id===plan.id?' · 현재 코스':' · 이전 코스'}</Sub>
    {p.checks.length===0&&<p className="ln-quiet">아직 확인 기록이 없어요.</p>}
    {!!p.checks.length&&<div className="ln-rows">{p.checks.map(a=>{
     const passed=a.review?.outcome==='success'&&a.choiceMatch&&a.evidenceMatch&&(a.answer?.responseMode!=='oral_requested'||a.oralObservation?.support==='independent');
     return <article className="ln-row" id={`course-check-${a.id}`} key={a.id} tabIndex={-1}>
      <div className="ln-row__head">
       <p className="ln-row__text"><b>{a.content.title}</b><span className="ln-quiet">{purposes[a.purpose]}</span></p>
       <Chip tone={a.status==='in_progress'?'action':a.status==='submitted'?'warn':a.status==='closed'?undefined:passed?'ok':'warn'}>{a.status==='in_progress'?'작성 중':a.status==='submitted'?'선생님 검토 대기':a.status==='closed'?'재배치로 종료 · 응답 보존':passed?'성공 확인':'보충 후 새 글에서 재확인'}</Chip>
       {!teacher&&<Button variant="soft" size="sm" disabled={busy} onClick={()=>setActive(a.id)}>답안·의견 보기</Button>}
      </div>
      {teacher&&['submitted','reviewed'].includes(a.status)&&<CheckReview key={a.id+':'+a.revision} check={a} busy={busy} onReview={(outcome,note,oralObservation,rubric)=>act(async()=>{await examApi('/learning/course/check/review',{studentId,checkId:a.id,revision:a.revision,outcome,note,oralObservation,rubric});await refresh();})}/>}
     </article>;})}</div>}
    {p.id!==plan.id&&!!(p.remediations||[]).length&&<ul className="ln-rows">{(p.remediations||[]).map(t=><li key={t.assignmentId} className="ln-row__head"><p className="ln-row__text">{t.title}</p>{!teacher&&<Button variant="soft" size="sm" disabled={busy} onClick={()=>void act(()=>onStart(t.assignmentId))}>이전 코스 보충 학습</Button>}</li>)}</ul>}
    {p.id!==plan.id&&p.status!=='reassigned'&&teacher&&!!needsRemediation(p).length&&<div className="ln-actions">{needsRemediation(p).map(a=>remediate(a,`${p.name} 보충 수업 배정`))}</div>}
    {p.id!==plan.id&&p.status!=='reassigned'&&!p.attainment.maintained&&!teacher&&<div className="ln-actions"><Button variant="secondary" size="sm" disabled={busy} onClick={()=>void start(p.id,'maintenance')}>{p.name} 유지 확인</Button></div>}
   </section>)}
  </Card>
 </>}
 </section>;
}
function CheckPlayer({check:c,busy,onSave,onClose}:any){
 const [answer,setAnswer]=useState(c.answer||{choice:null,evidence:[],reason:''}),[dirty,setDirty]=useState(false);const locked=c.status!=='in_progress';const change=patch=>{setAnswer({...answer,...patch});setDirty(true);};
 const oral=c.grade<=2&&answer.responseMode==='oral_requested';const valid=Number.isInteger(answer.choice)&&(oral||answer.reason.trim())&&answer.evidence.length;
 useActiveTime(locked?null:'/learning/course/check/pulse',{checkId:c.id},[c.id,locked]);
 return <section className="ln-stack" aria-label="확인 활동">
  <div><h4 className="ln-title">{purposes[c.purpose]} · {c.content.title}</h4><p className="ln-quiet">힌트 없이 처음 보는 글에서 확인해요. 답은 저장한 뒤 이어서 작성할 수 있어요.</p></div>
  <div className="ln-read">
   <Passage paragraphs={c.content.paragraphs}/>
   <fieldset className="ln-ask" disabled={busy||locked}><legend>{c.content.prompt}</legend>
    <div className="ln-choices">{c.content.options.map((o,i)=><Choice key={i} name={c.id} checked={answer.choice===i} onChange={()=>change({choice:i})}>{o}</Choice>)}</div>
    <Group legend="판단의 근거 문단을 골라 주세요."><div className="ln-choices ln-choices--row">{c.content.paragraphs.map((_,i)=><Choice type="checkbox" key={i} checked={answer.evidence.includes(i)} onChange={e=>change({evidence:e.target.checked?[...answer.evidence,i]:answer.evidence.filter(v=>v!==i)})}>{i+1}문단</Choice>)}</div></Group>
    {c.grade<=2&&<Checkbox checked={oral} onChange={e=>change({responseMode:e.target.checked?"oral_requested":"written"})} label="말로 설명하고 선생님이 기록해요"/>}
    <Field label="근거와 연결한 내 설명"><TextArea disabled={oral} rows={c.grade<=2?2:4} maxLength={2000} value={answer.reason} onChange={e=>change({reason:e.target.value})}/></Field>
    {oral&&<p className="ln-quiet">선생님이 실제 설명과 도움 여부를 확인해야 성취 근거가 됩니다.</p>}
   </fieldset>
  </div>
  {locked?<>
   {c.feedback&&<AssessmentGuide item={{...c.content,...c.feedback}} teacher={false}/>}
   <Notice role="status" tone={c.status==='reviewed'?'ok':'info'}>{c.status==='submitted'?'선생님이 설명을 검토하고 있어요.':c.status==='closed'?'재배치 전 작성하던 응답을 보존했어요. 현재 계획에서 이어가요.':`선생님 의견: ${c.review?.note||''}`}</Notice>
   <div className="ln-actions"><Button variant="secondary" onClick={onClose}>계획으로 돌아가기</Button></div>
  </>:<>
   <div className="ln-actions">
    <Button variant="secondary" disabled={busy||!Number.isInteger(answer.choice)} onClick={()=>void onSave(answer,false)}>확인 답안 저장</Button>
    <Button disabled={busy||!valid} onClick={()=>void onSave(answer,true)}>확인 답안 제출</Button>
    <Button variant="ghost" disabled={busy||dirty} onClick={onClose}>계획으로 돌아가기</Button>
   </div>
   {dirty&&<p role="status" className="ln-quiet">현재 입력을 저장한 뒤 이동해 주세요.</p>}
  </>}
 </section>;
}
function CheckReview({check:c,busy,onReview}:any){
 const [rubric,setRubric]=useState<RubricDraft>(c.review?.rubric||blankRubric());
 const [outcome,setOutcome]=useState(c.review?.outcome||''),[note,setNote]=useState(c.review?.note||''),[transcript,setTranscript]=useState(c.oralObservation?.transcript||''),[support,setSupport]=useState(c.oralObservation?.support||'');const oral=c.answer.responseMode==='oral_requested';
 return <Disclosure summary="근거와 자기 설명 검토">
  <div className="ln-review">
   {c.content.paragraphs.map((p,i)=><p key={i}>{i+1}. {p}</p>)}
   <p><b>{c.content.prompt}</b></p>
   <p>학생: {c.content.options[c.answer.choice]} · 정답: {c.content.options[c.content.answer]} · 근거 일치: {c.evidenceMatch?'예':'아니요'}</p>
   <p>선택 문단: {c.answer.evidence.map(i=>i+1).join(', ')}</p>
   <blockquote>{c.oralObservation?.transcript||c.firstAnswer.reason||"말로 설명 관찰 대기"}</blockquote>
  </div>
  {oral&&<>
   <Field label="학생이 실제 말한 내용"><TextArea maxLength={2000} value={transcript} onChange={e=>setTranscript(e.target.value)}/></Field>
   <Field label="설명할 때의 도움" hint="힌트나 지문 대독을 받은 수행은 독립 성공으로 계산하지 않습니다."><Select value={support} onChange={e=>setSupport(e.target.value)}><option value="">선택</option><option value="independent">직접 읽고 설명 · 교사는 받아 적기만</option><option value="prompted">힌트나 질문 도움</option><option value="read_aloud">지문을 대신 읽어 줌</option></Select></Field>
  </>}
  <CheckSelectionComparison comparisons={c.selectionComparison?{[c.purpose]:c.selectionComparison}:null}/>
  <p className="ln-quiet">{c.content.rubric}</p>
  <AssessmentGuide item={c.content}/>
  <RubricInput value={rubric} onChange={setRubric}/>
  <div className="ui-form__row">
   <Field label="설명 검토"><Select aria-label="설명 검토" value={outcome} onChange={e=>setOutcome(e.target.value)}><option value="">선택</option><option value="success">설명 준거 충족</option><option value="needs_support">추가 지도 필요</option></Select></Field>
   <Field label="지도 의견"><TextArea maxLength={2000} value={note} onChange={e=>setNote(e.target.value)}/></Field>
  </div>
  <div className="ui-form__actions"><Button variant="secondary" disabled={busy||!outcome||!note.trim()||!rubricReady(rubric)||(oral&&(!transcript.trim()||!support))} onClick={()=>void onReview(outcome,note,oral?{transcript,support}:undefined,rubric)}>성취 확인 검토 저장</Button></div>
 </Disclosure>;
}
