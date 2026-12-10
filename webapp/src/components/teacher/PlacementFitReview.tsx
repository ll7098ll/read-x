import React,{useState} from 'react';
import {RefreshCw} from 'lucide-react';
import {examApi} from '../../services/examApi';
import {CalibrationContextSummary,CheckSelectionComparison,RecommendationComparison} from '../common/CalibrationComparison';
import {AssessmentGuide} from '../common/AssessmentGuide';
import {Button,Checkbox,Chip,Disclosure,Field,KeyValues,Notice,Select,TableWrap,TextArea} from '../../ui';
import {Fail,Group,Sub} from '../../next/learningParts';
import '../../next/learning.css';
const courses={words:'뜻 익히기',evidence:'단서 짚기',connect:'관계 엮기',interpret:'의미 풀기',evaluate:'근거 따지기',integrate:'새롭게 엮기'};
const levels={supported:'도움글',standard:'기준글',challenge:'도전글'};
const actions={maintain:'배치 유지',reassign:'재배치',stop_calibration:'보정 중지',resume_calibration:'보정 재개'};
const judgments={appropriate:'현재 배치 적절',too_hard:'어려움',too_easy:'쉬움',unclear:'추가 관찰 필요'};
const status={not_started:'시작 전',in_progress:'학습 중',submitted:'검토 대기',reviewed:'검토 완료',stopped:'재배치로 중단',closed:'재배치로 종료',restricted:'담당 반 자료 아님'};
const ratio=(n,d)=>d?`${n}/${d} (${Math.round(n/d*100)}%)`:'응답 없음';
const date=at=>new Date(at).toLocaleString('ko-KR');
/* 같은 화면 아래쪽의 확인 활동 기록으로 옮겨 간다. 주소(#)를 바꾸지 않는다. */
const showCheck=(id:string)=>{const row=document.getElementById(`course-check-${id}`);row?.scrollIntoView({block:'center'});row?.focus({preventScroll:true});};
export function PlacementFitReview({studentId,plan,onChanged,onOpenRun}:any){
 const [data,setData]=useState<any>(null),[busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState('');
 const [action,setAction]=useState('maintain'),[judgment,setJudgment]=useState(''),[note,setNote]=useState(''),[early,setEarly]=useState(false),[earlyReason,setEarlyReason]=useState('');
 const [reading,setReading]=useState(''),[readingNote,setReadingNote]=useState(''),[course,setCourse]=useState(plan.course),[level,setLevel]=useState(plan.level),[suspend,setSuspend]=useState(false),[preview,setPreview]=useState<any>(null),[approved,setApproved]=useState(false);
 const [mutationId,setMutationId]=useState(()=>crypto.randomUUID());
 const act=async(fn)=>{if(busy)return;setBusy(true);setError('');try{await fn();}catch(e){setError(e.message);}finally{setBusy(false);}};
 const load=async()=>{setData(await examApi('/learning/course/fit',{studentId}));setPreview(null);setApproved(false);setMutationId(crypto.randomUUID());};
 const e=data?.evidence;
 const proof=()=>({studentId,planId:plan.id,evidenceHash:e.evidenceHash,course,level,suspendCalibration:suspend});
 const invalidate=()=>{setPreview(null);setApproved(false);setMutationId(crypto.randomUUID());};
 return <section className="ln-stack" aria-label="첫 학습 배치 확인">
  <div className="ln-head">
   <div><p className="ln-journey__eyebrow">첫 2회 학습 이후</p><h4 className="ln-title">배치 적합성 검토</h4><p className="ln-quiet">연습과 새 글 확인 결과를 함께 보고 교사가 다음 조치를 결정합니다.</p></div>
   <Button variant="secondary" size="sm" disabled={busy} onClick={()=>void act(load)}>{data&&<RefreshCw size={18}/>}{data?'배치 검토 자료 새로고침':'첫 2회 학습·배치 적합성 검토'}</Button>
  </div>
  <Fail message={error}/>{notice&&<Notice tone="ok" role="status">{notice}</Notice>}
  {e&&<>
   <p className="ln-profile"><Chip tone={e.ready?'ok':'warn'}>{e.ready?'판단 자료 수집 완료':'판단 자료 수집 중'}</Chip><Chip>{courses[e.course]} / {levels[e.level]}</Chip><Chip>현재 계획의 보정 문항 {e.calibration.itemCount}개</Chip></p>
   {!e.ready&&<ul className="ln-list">{e.missing.map(m=><li key={m}>{m}</li>)}</ul>}
   <p className="ln-quiet">최초 교사 배치: {courses[e.originalPlacement.course]} · {levels[e.originalPlacement.level]}. 현재 계획의 첫 두 수업만 집계합니다. 연습 정답률은 독립 성취로 계산하지 않습니다.</p>
   <RecommendationComparison comparison={e.comparison}/>
   <div className="ln-cards">{e.training.map((t,i)=><article key={t.assignmentId}>
    <div><h5 className="ln-title ln-title--sm">{i+1}회 · {t.title||'수업'}</h5><p className="ln-quiet">{t.complete?'제출 완료 · 문항 검토 완료':status[t.status]||t.status}</p></div>
    {!t.restricted&&<>
     <KeyValues items={[
      {k:'최초 선택 정답률',v:ratio(t.firstCorrect,t.scored)},
      {k:'마지막 선택 정답률',v:ratio(t.latestCorrect,t.scored)},
      {k:'문항별 교사 검토',v:<>{t.reviewed}/{t.total} · 준거 충족 {t.success} · 추가 지도 {t.needsSupport}</>},
      {k:'도움·재응답',v:<>추가 힌트·정답 열기 {t.helpCount}문항 · 재응답 {t.revisedCount}문항</>},
      {k:'기본 지도 활동',v:<>{t.guidedCount}문항 (설계상 도움 제공)</>},
      {k:'시작~제출 경과',v:t.elapsedMs==null?'제출 전 / 기록 없음':t.elapsedMs<60000?`${Math.round(t.elapsedMs/1000)}초`:`${Math.round(t.elapsedMs/60000*10)/10}분`},
     ]}/>
     {t.runId&&onOpenRun&&<Button variant="soft" size="sm" disabled={busy} onClick={()=>void act(()=>onOpenRun(t.runId))}>수업 {i+1} 답안·교사 검토 열기</Button>}
    </>}
   </article>)}</div>
   <p className="ln-quiet">선택형 응답만 정답률에 포함합니다. 미응답은 0점으로 계산하지 않습니다. 경과 시간에는 자리를 비운 시간이 포함되며 실제 풀이 시간과 다릅니다.</p>
   <Sub as="h4">현재 계획의 성취 확인</Sub>
   {!e.checks.length?<p className="ln-quiet">아직 새 글 확인 결과가 없습니다. 첫 두 수업 제출 후 새 글 독립 확인을 진행해 주세요.</p>:<TableWrap label="현재 계획의 성취 확인"><table className="ui-table"><thead><tr><th scope="col">활동</th><th scope="col">상태</th><th scope="col">선택·근거</th><th scope="col">도움 관찰</th><th scope="col">교사 판단</th></tr></thead>
    <tbody>{e.checks.map(c=><tr key={c.id}>
     <th scope="row"><button type="button" className="ln-link" onClick={()=>showCheck(c.id)}>{c.title}</button><small className="ln-small">{c.purpose==='independent'?'새 글 독립 확인':c.purpose==='transfer'?'새 상황 적용':'유지 확인'}</small></th>
     <td>{status[c.status]}</td>
     <td>{c.choiceMatch==null?'제출 전':`${c.choiceMatch?'선택 일치':'선택 불일치'} · ${c.evidenceMatch?'근거 일치':'근거 불일치'}`}</td>
     <td>{c.support==='not_observed'?'서면 · 별도 도움 관찰 없음':c.support==='unobserved'?'말로 설명 관찰 대기':c.support==='independent'?'직접 읽고 설명':c.support==='prompted'?'질문·힌트 도움':'대신 읽어 줌'}</td>
     <td>{c.status==='reviewed'?(c.passed?'성공 확인':'추가 지도·재확인'):c.status==='closed'?'재배치로 종료':'판단 전'}{c.review&&<small className="ln-small">{c.review.note}</small>}</td>
    </tr>)}</tbody></table></TableWrap>}
   <p className="ln-quiet">이 화면의 자료 충족은 첫 배치 점검용입니다. 다음 단계 이동에 필요한 독립 확인 5개·새 상황 적용 기준은 별도로 유지합니다.</p>
   <Group className="ln-group--box" legend="교사 결정" disabled={busy}>
    <div className="ui-form__row">
     <Field label="배치 판단"><Select aria-label="배치 판단" value={judgment} onChange={ev=>{setJudgment(ev.target.value);setMutationId(crypto.randomUUID());}}><option value="">선택</option>{Object.entries(judgments).map(([v,n])=><option key={v} value={v}>{n}</option>)}</Select></Field>
     <Field label="다음 조치"><Select aria-label="다음 조치" value={action} onChange={ev=>{setAction(ev.target.value);invalidate();}}>{Object.entries(actions).filter(([v])=>v!=='resume_calibration'||data.hold?.active).map(([v,n])=><option key={v} value={v} disabled={v==='stop_calibration'&&data.hold?.active}>{n}</option>)}</Select></Field>
    </div>
    <p className="ln-quiet">보정 중지·재개는 이 학생의 이후 새 계획에 적용합니다. 현재 계획의 문항·점수와 반 전체의 적용 설정은 유지됩니다.{data.hold?.active?' 현재 이 학생은 보정 중지 상태입니다.':''}</p>
    {!e.ready&&<><Checkbox checked={early} onChange={ev=>setEarly(ev.target.checked)} label="자료가 부족하지만 조기 개입이 필요합니다."/>{early&&<Field label="조기 판단 사유"><TextArea aria-label="조기 판단 사유" maxLength={2000} value={earlyReason} onChange={ev=>setEarlyReason(ev.target.value)}/></Field>}</>}
    {e.grade<=2&&<>
     <Field label="실제 읽기 관찰" className="ln-narrow"><Select aria-label="실제 읽기 관찰" value={reading} onChange={ev=>setReading(ev.target.value)}><option value="">선택</option><option value="observed">직접 읽기를 관찰함</option><option value="follow_up">추가 관찰 필요</option></Select></Field>
     <Field label="읽기 관찰 의견"><TextArea aria-label="읽기 관찰 의견" maxLength={2000} value={readingNote} onChange={ev=>setReadingNote(ev.target.value)}/></Field>
    </>}
    <Field label="판단 근거와 지도 의견"><TextArea aria-label="판단 근거와 지도 의견" maxLength={2000} value={note} onChange={ev=>{setNote(ev.target.value);setMutationId(crypto.randomUUID());}}/></Field>
    {action==='reassign'&&<div className="ln-stack">
     <div className="ui-form__row">
      <Field label="새 코스"><Select aria-label="새 코스" value={course} onChange={ev=>{setCourse(ev.target.value);invalidate();}}>{Object.entries(courses).map(([v,n])=><option key={v} value={v}>{n}</option>)}</Select></Field>
      <Field label="새 글 수준"><Select aria-label="새 글 수준" value={level} onChange={ev=>{setLevel(ev.target.value);invalidate();}}>{Object.entries(levels).map(([v,n])=><option key={v} value={v}>{n}</option>)}</Select></Field>
     </div>
     <Checkbox checked={suspend} onChange={ev=>{setSuspend(ev.target.checked);invalidate();}} label="보정을 중지하고 기존 기준으로 새 계획 배정"/>
     <div className="ui-form__actions"><Button variant="secondary" onClick={()=>void act(async()=>{setPreview(await examApi('/learning/course/fit/preview',proof()));setApproved(false);})}>재배치 자료 미리보기</Button></div>
     {preview&&<section className="ln-preview">
      <h4 className="ln-title ln-title--sm">{preview.bundle.name} · {levels[level]}</h4>
      <CalibrationContextSummary context={preview.bundle.calibrationContext}/><CheckSelectionComparison comparisons={preview.bundle.selectionComparison}/>
      <p>미노출 자료: 독립 {preview.availability.independent}개 · 적용 {preview.availability.transfer}개 · 유지 {preview.availability.maintenance}개</p>
      {!preview.availability.feasible&&<Notice tone="danger">독립 5개·적용·유지를 서로 다른 글로 구성할 수 없습니다. 다른 코스 또는 새 자료가 필요합니다.</Notice>}
      <Disclosure summary="새 학습 3회 본문·정답·해설 검토"><div className="ln-review">{preview.bundle.training.map(l=><article key={l.id}><h4>{l.title} · {levels[level]}</h4>{['supported','standard','challenge'].slice(0,['supported','standard','challenge'].indexOf(level)+1).flatMap(k=>l.layers[k]).map(p=><p key={p.id}>{p.text}</p>)}{(l.levelQuestions?.[level]||l.questions).map(q=><div key={q.id}><p><b>{q.prompt}</b></p><p>{q.options.join(' / ')}</p><p>정답: {q.options[q.answer]||'설명 준거 검토'} · {q.explanation}</p></div>)}</article>)}</div></Disclosure>
      <Disclosure summary="성취 확인 본문·정답·근거·해설 검토"><div className="ln-review">{preview.bundle.checks.map(c=><article key={c.id}><h4>{c.title}</h4>{c.paragraphs.map((p,i)=><p key={i}>{i+1}. {p}</p>)}<p>{c.prompt} · {c.options.join(' / ')}</p><p>정답: {c.options[c.answer]} · 근거 {c.evidence.map(i=>i+1).join(', ')}문단</p><AssessmentGuide item={c}/></article>)}</div></Disclosure>
      <Checkbox checked={approved} onChange={ev=>setApproved(ev.target.checked)} label="새 수업과 성취 확인 자료를 검토했습니다."/>
      <p className="ln-quiet">새 과제 3개를 배정합니다. 이전 응답·도움·문항 노출은 보존하고, 진행 중인 이전 활동은 종료합니다.</p>
     </section>}
    </div>}
    <div className="ui-form__actions"><Button disabled={!judgment||!note.trim()||(!e.ready&&(!early||!earlyReason.trim()))||(e.grade<=2&&(!reading||!readingNote.trim()))||(action==='reassign'&&(!approved||!preview?.availability.feasible))} onClick={()=>void act(async()=>{
     const result=await examApi('/learning/course/fit/decide',{...proof(),action,judgment,note,early,earlyReason,readingObservation:e.grade<=2?{state:reading,note:readingNote}:undefined,previewHash:preview?.previewHash,approved:action==='reassign'?approved:undefined,mutationId});
     setNotice(`${actions[action]} 결정을 저장했습니다.`);if(result.course.plan.id===plan.id)await load();await onChanged();
    })}>{actions[action]} 결정 저장</Button></div>
   </Group>
   <Disclosure summary={`이전 교사 결정 ${data.decisions.length}건`}>{data.decisions.slice().reverse().map(d=><article key={d.id} className="ln-row">
    <h4 className="ln-title ln-title--sm">{actions[d.action]} · {judgments[d.judgment]}</h4>
    <p className="ln-quiet">{date(d.at)} · {d.sourcePlanName} · {d.early?'자료 수집 중 조기 판단':'판단 자료 충족'}</p>
    <p>{d.note}</p>{d.earlyReason&&<p>조기 판단 사유: {d.earlyReason}</p>}
    <Disclosure summary="결정 당시 고정한 결과"><p>계획 {d.evidence.planId} · {courses[d.evidence.course]} / {levels[d.evidence.level]}</p>{d.evidence.training.map((t,i)=><p key={i}>{i+1}회: 최초 {ratio(t.firstCorrect,t.scored)} · 마지막 {ratio(t.latestCorrect,t.scored)} · 검토 {t.reviewed||0}/{t.total||0} · 추가 도움 {t.helpCount||0}</p>)}<p>성취 확인 {d.evidence.checks.length}개 · 성공 {d.evidence.checks.filter(c=>c.passed).length}개</p></Disclosure>
   </article>)}</Disclosure>
  </>}
 </section>;
}
