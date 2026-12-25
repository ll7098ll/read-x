import React, { useEffect, useState } from 'react';
import { ArrowRight, RefreshCw } from 'lucide-react';
import { examApi } from '../../services/examApi';
import { useActiveTime } from '../../services/activeTime';
import { RecommendationComparison,CalibrationContextSummary } from '../common/CalibrationComparison';
import { AssessmentGuide } from '../common/AssessmentGuide';
import { CourseJourney } from './CourseJourney';
import { thinkingModel } from '../../../shared/thinking-model.mjs';
import { ReadingDisplay } from '../common/ReadingDisplay';
import { AnswerProgress } from '../exam/AnswerProgress';
import { courseNames as courses, placementProfiles, learningGrades } from '../../../shared/learning-config.mjs';
import { Busy, Button, Card, Checkbox, Chip, Disclosure, Field, Notice, Select, TextArea } from '../../ui';
import { Choice, Fail, Group, Passage, Sub } from '../../next/learningParts';
import '../../next/learning.css';
import { LessonFigures } from '../common/LessonFigures';
import { RubricInput, blankRubric, rubricReady, type RubricDraft } from '../common/RubricInput';
const levels={supported:'도움글',standard:'기준글',challenge:'도전글'};
// 판본 6의 기능 상태(오답 수 기준). 색만으로 구분하지 않도록 칩 글자에 상태 말을 함께 적는다.
const statusTone:Record<string,'ok'|'warn'|'danger'|undefined>={secure:'ok',check:'warn',practice:'danger'};
/** onLead: 이 카드가 지금 화면의 주요 버튼을 쓰고 있는지 바깥 목록에 알려 준다(학생 화면에서 파랑 버튼을 하나로 두기 위한 값). */
export function PlacementJourney({user,onStart,onChanged,onOpenRun,onLead}:any){
 const [data,setData]=useState<any>(null),[busy,setBusy]=useState(false),[error,setError]=useState(''),[grade,setGrade]=useState(3),[student,setStudent]=useState(''),[practice,setPractice]=useState('');
 const [hasPlan,setHasPlan]=useState(false);
 const refresh=async()=>setData(await examApi('/learning/placement'));
 useEffect(()=>{if(user.role!=='parent')void refresh().catch(e=>setError(e.message));},[user.id]);
 const act=async(fn:()=>Promise<void>)=>{if(busy)return false;setBusy(true);setError('');try{await fn();return true;}catch(e){setError(e.message);return false;}finally{setBusy(false);}};
 const r=user.role==='student'?data?.placement:data?.placements?.find(p=>p.studentId===student);
 const lead=user.role==='student'&&!!data&&(r?r.status==='in_progress'||!!r.assignmentId:practice==='연필');
 useEffect(()=>{onLead?.(lead);},[lead]);
 if(user.role==='parent')return null;
 const profile=placementProfiles[grade];
 const teacher=user.role==='teacher';
 return <section className="ln-panel" aria-label="진단과 학습 계획">
 <Card className="ln-journey">
  <div className="ln-head">
   <div><p className="ln-journey__eyebrow">시작 진단 → 코스 배치 → 첫 학습</p><h2 className="ln-title">{teacher?'진단에서 첫 수업까지':hasPlan?'나의 학습을 이어가요':'내게 맞는 시작점을 찾아요'}</h2></div>
   {teacher&&<Button variant="secondary" size="sm" disabled={busy} onClick={()=>void act(refresh)}><RefreshCw size={18}/>진단 현황 새로고침</Button>}
  </div>
  <Fail message={error} action={<Button variant="secondary" size="sm" disabled={busy} onClick={()=>void act(refresh)}>최신 기록 불러오기</Button>}/>
  {!data&&!error&&<Busy label="진단 기록을 불러오는 중이에요."/>}
  {teacher?<>
   <Field label="진단 학생" className="ln-narrow ln-narrow--wide"><Select aria-label="진단 학생" value={student} onChange={e=>setStudent(e.target.value)}><option value="">학생 선택</option>{data?.placements?.map(p=><option key={p.id} value={p.studentId}>{p.studentName} · 초{p.grade} · {p.assignmentId?'첫 수업 배정됨':p.recommendation?'배치 검토 대기':'진단 중'}</option>)}</Select></Field>
   {!data?.placements?.length&&<p className="ln-quiet">학생이 읽기 수업 화면에서 시작 진단을 진행하면 여기에 나타납니다.</p>}
   {r?.recommendation?<Review key={r.id+':'+r.revision} record={r} busy={busy} act={act} onApproved={async()=>{await refresh();await onChanged();}}/>:r&&<Notice>학생이 진단 중입니다. 저장된 답 {Object.keys(r.answers).length}개</Notice>}
  </>:data&&!r?<>
   <p>공통 {profile.commonCount}문항 뒤에 추가 {profile.branchCount}문항과 짧은 설명 2개가 이어져요. 약 {profile.estimatedMinutes}분이며 저장된 답부터 이어 할 수 있어요. {profile.oralAllowed?"설명은 짧게 쓰거나 선생님에게 말할 수 있어요.":""}</p>
   <Field label="재학 학년" className="ln-narrow"><Select disabled={busy} value={grade} onChange={e=>setGrade(+e.target.value)}>{learningGrades.map(g=><option value={g} key={g}>초등 {g}학년</option>)}</Select></Field>
   <Group legend="먼저 조작 연습: “준비물은 연필입니다.” 준비물은?">
    <div className="ln-choices ln-choices--row">{['연필','공'].map(v=><Choice key={v} name="practice" checked={practice===v} onChange={()=>setPractice(v)}>{v}</Choice>)}</div>
    {practice&&<Notice tone={practice==='연필'?'ok':'warn'} role="status">{practice==='연필'?'맞아요. 실제 문제에서는 답을 저장한 뒤 다음으로 이동해요.':'문장에서 준비물을 다시 찾아보세요.'}</Notice>}
   </Group>
   <div className="ui-form__actions"><Button size="lg" variant={lead?'primary':'secondary'} disabled={busy||practice!=='연필'} onClick={()=>void act(async()=>setData(await examApi('/learning/placement/start',{grade})))}>시작 진단</Button></div>
  </>:r?.status==='in_progress'?null:r&&<>
   {!hasPlan&&<Result r={r}/>}
   {r.assignmentId?(hasPlan?<p className="ln-quiet">아래 4주 계획에서 오늘의 학습을 이어가요.</p>:<div className="ui-form__actions"><Button size="lg" disabled={busy} onClick={()=>void act(()=>onStart(r.assignmentId))}>첫 수업 시작·이어 하기 <ArrowRight size={20}/></Button></div>):<>
    <Notice role="status">선생님이 자기 설명과 추천 코스를 확인하고 첫 수업을 준비하고 있어요.</Notice>
    <div className="ui-form__actions"><Button variant="secondary" disabled={busy} onClick={()=>void act(refresh)}>배치 결과 확인하기</Button></div>
   </>}
  </>}
 </Card>
 {!teacher&&r?.status==='in_progress'&&<Player key={r.id+':'+(r.branch||'common')} r={r} busy={busy} save={body=>act(async()=>setData(await examApi('/learning/placement/answer',body)))} submit={()=>act(async()=>setData(await examApi('/learning/placement/submit',{revision:r.revision})))}/>}
 {r?.assignmentId&&<CourseJourney key={r.studentId} user={user} studentId={r.studentId} onStart={onStart} onChanged={async()=>{await refresh();await onChanged();}} onReady={setHasPlan} onOpenRun={onOpenRun}/>}
 </section>;
}
function Player({r,busy,save,submit}:any){
 const [index,setIndex]=useState(()=>Math.max(0,r.form.questions.findIndex(q=>!r.answers[q.id]))),[draft,setDraft]=useState<any>(null);
 const q=r.form.questions[index],p=r.form.passages.find(p=>p.id===q.passageId),saved=r.answers[q.id],a=draft||saved||{choice:null,text:'',evidence:[]};
 const change=patch=>setDraft({...a,...patch});const go=i=>{setIndex(i);setDraft(null);};const oral=r.grade<=2&&a.responseMode==='oral_requested';const valid=q.options.length?Number.isInteger(a.choice):(oral||a.text?.trim())&&a.evidence?.length;
 const firstExplainIdx=r.form.questions.findIndex((item:any)=>!item.options.length);
 const inExplainStage=firstExplainIdx>=0&&index>=firstExplainIdx;
 const canGoPrev=index>0&&(!inExplainStage||index>firstExplainIdx);
 const unanswered=r.form.questions.some(q=>!r.answers[q.id]),finish=!unanswered&&!draft; // 주요 버튼은 하나: 다 저장했으면 제출, 아니면 저장
 useActiveTime('/learning/placement/pulse',{questionId:q.id},[q.id]);
 return <ReadingDisplay>
  <div className="ln-stack">
   <h3 className="ln-title">{r.branch?'추가 진단':'공통 진단'} · 문항 {index+1}/{r.form.questions.length}</h3>
   <AnswerProgress answered={Object.keys(r.answers).length} total={r.form.questions.length} saved/>
   <div className="ln-read">
    <Passage title={p.title} paragraphs={p.paragraphs}/>
    <fieldset className="ln-ask" disabled={busy}><legend>{q.prompt}</legend>
     {q.options.length?<div className="ln-choices">{q.options.map((option,i)=><Choice key={i} name={q.id} checked={a.choice===i} onChange={()=>change({choice:i})}>{option}</Choice>)}</div>:<>
      {r.grade<=2&&<Checkbox checked={oral} onChange={e=>change({responseMode:e.target.checked?"oral_requested":"written"})} label="말로 설명하고 선생님이 기록해요"/>}
      <Field label="내 설명"><TextArea disabled={oral} rows={r.grade<=2?2:4} maxLength={2000} value={a.text||''} onChange={e=>change({text:e.target.value})}/></Field>
      {oral&&<p className="ln-quiet">글을 보고 선생님에게 설명해 주세요. 실제로 말한 내용과 도움 여부를 선생님이 기록합니다.</p>}
      <Group legend="근거 문단을 골라 주세요."><div className="ln-choices ln-choices--row">{p.paragraphs.map((_,i)=><Choice type="checkbox" key={i} checked={(a.evidence||[]).includes(i)} onChange={e=>change({evidence:e.target.checked?[...(a.evidence||[]),i]:(a.evidence||[]).filter(v=>v!==i)})}>{i+1}문단</Choice>)}</div></Group>
     </>}
     <div className="ui-form__actions">
      <Button variant={finish?'secondary':'primary'} disabled={busy||!valid} onClick={async()=>{if(await save({revision:r.revision,questionId:q.id,...(q.options.length?{choice:a.choice}:{text:a.text,evidence:a.evidence,...(oral?{responseMode:"oral_requested"}:{})})}))setDraft(null);}}>이 답 저장</Button>
      {draft&&<Button variant="ghost" disabled={busy} onClick={()=>setDraft(null)}>현재 변경 취소</Button>}
     </div>
     <p role="status" className="ln-quiet">{draft?'현재 입력은 저장 버튼을 눌러 주세요.':saved?'서버에 저장된 답이에요.':'아직 저장하지 않았어요.'}</p>
    </fieldset>
   </div>
   {inExplainStage&&index===firstExplainIdx&&<p className="ln-quiet">설명 문항에 들어온 뒤에는 앞의 선택형 문항으로 돌아갈 수 없어요.</p>}
   <div className="ln-actions ln-actions--bar">
    <Button variant="secondary" disabled={busy||!!draft||!canGoPrev} onClick={()=>go(index-1)}>이전 문제</Button>
    <Button variant="secondary" disabled={busy||!!draft||!saved||index===r.form.questions.length-1} onClick={()=>go(index+1)}>다음 문제</Button>
    <Button variant={finish?'primary':'secondary'} disabled={busy||!!draft||unanswered} onClick={submit}>{r.branch?'진단 제출하고 코스 추천받기':'추가 진단으로'}</Button>
   </div>
  </div>
 </ReadingDisplay>;
}
function Result({r}:any){const rec=r.recommendation;return <div className="ln-result">
 {r.priorPilotExposure&&<Notice tone="warn" role="status">파일럿에서 이미 본 진단 자료가 있습니다. 새 글에서의 독립 수행과 구분해 배치를 검토해 주세요.</Notice>}
 <h3 className="ln-title">{courses[r.decision?.course||rec.course]} 코스 · 첫 단원</h3>
 <p>{rec.reason}</p>
 {!r.decision&&rec.candidates?.length>1&&<p>후보 코스: {rec.candidates.map(c=>c.courseName).join(' · ')}</p>}
 <p className="ln-quiet">초{r.grade} 자료 · {levels[r.decision?.level||rec.level]}{!r.decision&&rec.levelReason?` (${rec.levelReason})`:''} · 첫 2회 수업에서 적합성을 확인해요.</p>
 <ul className="ln-profile">{rec.profile.map(p=><li key={p.skill}><Chip tone={statusTone[p.status]}>{p.label}: {p.correct}/{p.total} 정답{p.statusLabel?` · ${p.statusLabel}`:''}</Chip></li>)}
  {rec.unmeasured?.map(p=><li key={p.skill}><Chip>{p.label}: {p.statusLabel}</Chip></li>)}</ul>
 {!!rec.supplements.length&&<p>함께 연습할 기능: {rec.supplements.join(', ')}</p>}
 <p className="ln-quiet">표집한 선택형 기능의 결과이며, 자기 설명과 수업 수행을 함께 확인합니다.</p>
 {r.decision&&<p className="ln-teacher-note">선생님 배치 의견: {r.decision.note}</p>}
 {r.decision?.readingObservation&&<p className="ln-quiet">읽기 관찰: {r.decision.readingObservation.state==="observed"?"직접 관찰함":"첫 수업에서 추가 관찰"} · {r.decision.readingObservation.note}</p>}
</div>;}
function PlacementOral({record:r,question:q,busy,act,onSaved}:any){
 const [transcript,setTranscript]=useState(r.oralObservations?.[q.id]?.transcript||''),[support,setSupport]=useState(r.oralObservations?.[q.id]?.support||'');
 return <Group className="ln-group--box" legend={`${q.id==='explain-0'?'첫 번째':'두 번째'} 말로 설명 관찰`}>
  <p className="ln-quiet">{r.form.passages.find(p=>p.id===q.passageId)?.title} · {q.prompt}</p>
  <Field label="학생이 실제 말한 내용"><TextArea maxLength={2000} value={transcript} onChange={e=>setTranscript(e.target.value)}/></Field>
  <Field label="설명할 때의 도움"><Select value={support} onChange={e=>setSupport(e.target.value)}><option value="">선택</option><option value="independent">학생이 직접 읽고 설명 · 교사는 받아 적기만</option><option value="prompted">힌트나 질문 도움</option><option value="read_aloud">지문을 대신 읽어 줌</option></Select></Field>
  <div className="ui-form__actions"><Button variant="secondary" disabled={busy||!transcript.trim()||!support} onClick={()=>void act(async()=>{await examApi('/learning/placement/oral',{studentId:r.studentId,questionId:q.id,revision:r.revision,transcript,support});await onSaved();})}>말로 설명 관찰 저장</Button></div>
 </Group>;
}
function Review({record:r,busy,act,onApproved}:any){
 const [course,setCourse]=useState(r.recommendation.course),[level,setLevel]=useState(r.recommendation.level),[preview,setPreview]=useState<any>(null),[note,setNote]=useState(''),[reviews,setReviews]=useState(['','']),[rubrics,setRubrics]=useState<RubricDraft[]>([blankRubric(),blankRubric()]),[checked,setChecked]=useState(false),[readingState,setReadingState]=useState(''),[readingNote,setReadingNote]=useState('');
 return <div className="ln-stack"><Result r={r}/><CalibrationContextSummary context={r.calibrationContext} snapshot/><RecommendationComparison comparison={r.applicationComparison}/>{r.assignmentId?<Notice tone="ok" role="status">첫 수업이 배정됐습니다. 수업 목록에서 수행을 확인하세요.</Notice>:<>
 <Disclosure summary="진단 답안·근거·설명 검토"><div className="ln-review">{r.form.questions.map(q=><article key={q.id}>
  <h4>{q.prompt}</h4><p>{r.form.passages.find(p=>p.id===q.passageId).paragraphs.join('\n')}</p>
  {q.options.length?<p>학생: {q.options[r.answers[q.id]?.choice]} / 정답: {q.options[q.answer]}</p>:<><blockquote>{r.oralObservations?.[q.id]?.transcript||r.answers[q.id]?.text||"말로 설명 관찰 대기"}</blockquote><p>선택 근거: {r.answers[q.id]?.evidence.map(i=>`${i+1}문단`).join(', ')}</p><p>{q.rubric}</p></>}
  <AssessmentGuide item={q}/>
 </article>)}</div></Disclosure>
 {r.grade<=2&&r.form.questions.filter(q=>r.answers[q.id]?.responseMode==="oral_requested").map(q=><PlacementOral key={q.id} record={r} question={q} busy={busy} act={act} onSaved={onApproved}/>)}
 {r.grade<=2&&<>
  <Field label="실제 읽기 관찰" className="ln-narrow ln-narrow--wide"><Select aria-label="실제 읽기 관찰" value={readingState} onChange={e=>setReadingState(e.target.value)}><option value="">상태 선택</option><option value="observed">직접 읽는 모습을 관찰함</option><option value="follow_up">첫 수업에서 추가 관찰 필요</option></Select></Field>
  <Field label="읽기 관찰 내용 또는 추가 관찰 계획" hint="이해 문제의 정답만으로 해독·유창성을 확인했다고 판정하지 않습니다."><TextArea maxLength={2000} value={readingNote} onChange={e=>setReadingNote(e.target.value)}/></Field>
 </>}
 <div className="ui-form__row">
  {[0,1].map(i=><Field key={i} label={`자기 설명 ${i+1} 검토`}><Select value={reviews[i]} onChange={e=>setReviews(reviews.map((v,j)=>j===i?e.target.value:v))}><option value="">검토 결과 선택</option><option value="success">정보와 관계 설명 충족</option><option value="needs_support">추가 지도 필요</option></Select></Field>)}
 </div>
 {[0,1].map(i=><RubricInput key={i} label={`자기 설명 ${i+1} · 4기준`} value={rubrics[i]} onChange={v=>setRubrics(rubrics.map((x,j)=>j===i?v:x))}/>)}
 <div className="ui-form__row">
  <Field label="시작 코스"><Select value={course} onChange={e=>{setCourse(e.target.value);setPreview(null);setChecked(false);}}>{Object.entries(courses as Record<string,string>).map(([id,name])=><option key={id} value={id}>{name}</option>)}</Select></Field>
  <Field label="글 수준"><Select value={level} onChange={e=>{setLevel(e.target.value);setChecked(false);}}>{Object.entries(levels).map(([id,name])=><option key={id} value={id}>{name}</option>)}</Select></Field>
  <Field label="첫 수업"><Select aria-label="첫 수업" disabled={busy} value={preview?.lesson.id||''} onChange={e=>{const id=e.target.value;setPreview(null);setChecked(false);if(id)void act(async()=>setPreview(await examApi(`/learning/catalog/${id}`)));}}><option value="">추천 기능에 맞는 수업 선택</option>{r.candidates.filter(l=>l.course===course).map(l=><option key={l.id} value={l.id}>{l.title}</option>)}</Select></Field>
 </div>
 {preview&&<Disclosure open summary="첫 수업 본문·시범·문항 검토"><div className="ln-review">
  {['supported','standard','challenge'].slice(0,['supported','standard','challenge'].indexOf(level)+1).flatMap(l=>preview.lesson.layers[l]).map(p=><div key={p.id}><p>{p.text}</p><LessonFigures text={p.text}/></div>)}
  {thinkingModel(preview.lesson.model).steps.map((m,i)=><p key={i}>생각 시범: {m.thought}</p>)}
  {(preview.lesson.levelQuestions?.[level]||preview.lesson.questions).map(q=><article key={q.id}><h4>{q.prompt}</h4><ol>{q.options.map((o,i)=><li key={i} data-answer={i===q.answer||undefined}>{o}{i===q.answer?' ✓':''}</li>)}</ol><p>{q.explanation}</p><p>근거: {q.evidence.join(', ')}</p></article>)}
 </div></Disclosure>}
 {preview?.paused&&<Notice tone="warn" role="status">배정이 중지된 자료입니다. 다른 수업을 선택해 주세요.</Notice>}
 <Field label="배치 이유와 첫 2회 확인할 것"><TextArea maxLength={2000} value={note} onChange={e=>setNote(e.target.value)}/></Field>
 <Checkbox checked={checked} disabled={!preview||preview.paused} onChange={e=>setChecked(e.target.checked)} label="본문·문항·근거와 학년 적합성을 검토했고 시범 수업을 승인합니다."/>
 <div className="ui-form__actions"><Button disabled={busy||preview?.paused||!checked||!note.trim()||reviews.some(v=>!v)||!rubrics.every(rubricReady)||(r.grade<=2&&(!readingState||!readingNote.trim()||r.form.questions.some(q=>r.answers[q.id]?.responseMode==="oral_requested"&&!r.oralObservations?.[q.id])))} onClick={()=>void act(async()=>{await examApi('/learning/approvals',{lessonId:preview.lesson.id,contentHash:preview.contentHash,holdRevision:preview.holdRevision,note,pilot:true});await examApi('/learning/placement/approve',{studentId:r.studentId,revision:r.revision,course,level,lessonId:preview.lesson.id,note,explanationReviews:reviews,explanationRubrics:rubrics,...(r.grade<=2?{readingObservation:{state:readingState,note:readingNote}}:{})});await onApproved();})}>배치 확정하고 첫 수업 배정</Button></div>
 </>}</div>;
}
