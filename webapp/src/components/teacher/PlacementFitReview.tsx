import React,{useState} from 'react';
import {examApi} from '../../services/examApi';
import {CalibrationContextSummary,CheckSelectionComparison,RecommendationComparison} from '../common/CalibrationComparison';
import {AssessmentGuide} from '../common/AssessmentGuide';
import '../../placement-fit.css';
const courses={words:'뜻 익히기',evidence:'단서 짚기',connect:'관계 엮기',interpret:'의미 풀기',evaluate:'근거 따지기',integrate:'새롭게 엮기'};
const levels={supported:'도움글',standard:'기준글',challenge:'도전글'};
const actions={maintain:'배치 유지',reassign:'재배치',stop_calibration:'보정 중지',resume_calibration:'보정 재개'};
const judgments={appropriate:'현재 배치 적절',too_hard:'어려움',too_easy:'쉬움',unclear:'추가 관찰 필요'};
const status={not_started:'시작 전',in_progress:'학습 중',submitted:'검토 대기',reviewed:'검토 완료',stopped:'재배치로 중단',closed:'재배치로 종료',restricted:'담당 반 자료 아님'};
const ratio=(n,d)=>d?`${n}/${d} (${Math.round(n/d*100)}%)`:'응답 없음';
const date=at=>new Date(at).toLocaleString('ko-KR');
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
 return <section className="placement-fit" aria-label="첫 학습 배치 확인">
  <header><div><p className="rx-eyebrow">첫 2회 학습 이후</p><h4>배치 적합성 검토</h4><p>연습과 새 글 확인 결과를 함께 보고 교사가 다음 조치를 결정합니다.</p></div><button disabled={busy} onClick={()=>void act(load)}>{data?'배치 검토 자료 새로고침':'첫 2회 학습·배치 적합성 검토'}</button></header>
  {error&&<p role="alert" className="ex-error">{error}</p>}{notice&&<p role="status">{notice}</p>}
  {e&&<>
   <p><b>{e.ready?'판단 자료 수집 완료':'판단 자료 수집 중'}</b> · {courses[e.course]} / {levels[e.level]} · 현재 계획의 보정 문항 {e.calibration.itemCount}개</p>
   {!e.ready&&<ul>{e.missing.map(m=><li key={m}>{m}</li>)}</ul>}
   <p>최초 교사 배치: {courses[e.originalPlacement.course]} · {levels[e.originalPlacement.level]}. 현재 계획의 첫 두 수업만 집계합니다. 연습 정답률은 독립 성취로 계산하지 않습니다.</p>
   <RecommendationComparison comparison={e.comparison}/>
   <div className="fit-training">{e.training.map((t,i)=><article key={t.assignmentId}><h4>{i+1}회 · {t.title||'수업'}</h4><p>{t.complete?'제출 완료 · 문항 검토 완료':status[t.status]||t.status}</p>{!t.restricted&&<>
    <dl><dt>최초 선택 정답률</dt><dd>{ratio(t.firstCorrect,t.scored)}</dd><dt>마지막 선택 정답률</dt><dd>{ratio(t.latestCorrect,t.scored)}</dd><dt>문항별 교사 검토</dt><dd>{t.reviewed}/{t.total} · 준거 충족 {t.success} · 추가 지도 {t.needsSupport}</dd><dt>도움·재응답</dt><dd>추가 힌트·정답 열기 {t.helpCount}문항 · 재응답 {t.revisedCount}문항</dd><dt>기본 지도 활동</dt><dd>{t.guidedCount}문항 (설계상 도움 제공)</dd><dt>시작~제출 경과</dt><dd>{t.elapsedMs==null?'제출 전 / 기록 없음':t.elapsedMs<60000?`${Math.round(t.elapsedMs/1000)}초`:`${Math.round(t.elapsedMs/60000*10)/10}분`}</dd></dl>
    {t.runId&&onOpenRun&&<button disabled={busy} onClick={()=>void act(()=>onOpenRun(t.runId))}>수업 {i+1} 답안·교사 검토 열기</button>}
   </>}</article>)}</div>
   <p className="fit-caption">선택형 응답만 정답률에 포함합니다. 미응답은 0점으로 계산하지 않습니다. 경과 시간에는 자리를 비운 시간이 포함되며 실제 풀이 시간과 다릅니다.</p>
   <h4>현재 계획의 성취 확인</h4>{!e.checks.length?<p>아직 새 글 확인 결과가 없습니다. 첫 두 수업 제출 후 새 글 독립 확인을 진행해 주세요.</p>:<div className="pilot-table"><table><thead><tr><th>활동</th><th>상태</th><th>선택·근거</th><th>도움 관찰</th><th>교사 판단</th></tr></thead><tbody>{e.checks.map(c=><tr key={c.id}><td><a href={`#course-check-${c.id}`}>{c.title}</a><br/>{c.purpose==='independent'?'새 글 독립 확인':c.purpose==='transfer'?'새 상황 적용':'유지 확인'}</td><td>{status[c.status]}</td><td>{c.choiceMatch==null?'제출 전':`${c.choiceMatch?'선택 일치':'선택 불일치'} · ${c.evidenceMatch?'근거 일치':'근거 불일치'}`}</td><td>{c.support==='not_observed'?'서면 · 별도 도움 관찰 없음':c.support==='unobserved'?'말로 설명 관찰 대기':c.support==='independent'?'직접 읽고 설명':c.support==='prompted'?'질문·힌트 도움':'대신 읽어 줌'}</td><td>{c.status==='reviewed'?(c.passed?'성공 확인':'추가 지도·재확인'):c.status==='closed'?'재배치로 종료':'판단 전'}{c.review&&<p>{c.review.note}</p>}</td></tr>)}</tbody></table></div>}
   <p>이 화면의 자료 충족은 첫 배치 점검용입니다. 다음 단계 이동에 필요한 독립 확인 5개·새 상황 적용 기준은 별도로 유지합니다.</p>
   <fieldset disabled={busy} className="fit-decision"><legend>교사 결정</legend>
    <label>배치 판단<select aria-label="배치 판단" value={judgment} onChange={ev=>{setJudgment(ev.target.value);setMutationId(crypto.randomUUID());}}><option value="">선택</option>{Object.entries(judgments).map(([v,n])=><option key={v} value={v}>{n}</option>)}</select></label>
    <label>다음 조치<select aria-label="다음 조치" value={action} onChange={ev=>{setAction(ev.target.value);invalidate();}}>{Object.entries(actions).filter(([v])=>v!=='resume_calibration'||data.hold?.active).map(([v,n])=><option key={v} value={v} disabled={v==='stop_calibration'&&data.hold?.active}>{n}</option>)}</select></label>
    <p>보정 중지·재개는 이 학생의 이후 새 계획에 적용합니다. 현재 계획의 문항·점수와 반 전체의 적용 설정은 유지됩니다.{data.hold?.active?' 현재 이 학생은 보정 중지 상태입니다.':''}</p>
    {!e.ready&&<><label className="placement-option"><input type="checkbox" checked={early} onChange={ev=>setEarly(ev.target.checked)}/>자료가 부족하지만 조기 개입이 필요합니다.</label>{early&&<label>조기 판단 사유<textarea aria-label="조기 판단 사유" maxLength={2000} value={earlyReason} onChange={ev=>setEarlyReason(ev.target.value)}/></label>}</>}
    {e.grade<=2&&<><label>실제 읽기 관찰<select aria-label="실제 읽기 관찰" value={reading} onChange={ev=>setReading(ev.target.value)}><option value="">선택</option><option value="observed">직접 읽기를 관찰함</option><option value="follow_up">추가 관찰 필요</option></select></label><label>읽기 관찰 의견<textarea aria-label="읽기 관찰 의견" maxLength={2000} value={readingNote} onChange={ev=>setReadingNote(ev.target.value)}/></label></>}
    <label>판단 근거와 지도 의견<textarea aria-label="판단 근거와 지도 의견" maxLength={2000} value={note} onChange={ev=>{setNote(ev.target.value);setMutationId(crypto.randomUUID());}}/></label>
    {action==='reassign'&&<div><label>새 코스<select aria-label="새 코스" value={course} onChange={ev=>{setCourse(ev.target.value);invalidate();}}>{Object.entries(courses).map(([v,n])=><option key={v} value={v}>{n}</option>)}</select></label><label>새 글 수준<select aria-label="새 글 수준" value={level} onChange={ev=>{setLevel(ev.target.value);invalidate();}}>{Object.entries(levels).map(([v,n])=><option key={v} value={v}>{n}</option>)}</select></label><label className="placement-option"><input type="checkbox" checked={suspend} onChange={ev=>{setSuspend(ev.target.checked);invalidate();}}/>보정을 중지하고 기존 기준으로 새 계획 배정</label><button onClick={()=>void act(async()=>{setPreview(await examApi('/learning/course/fit/preview',proof()));setApproved(false);})}>재배치 자료 미리보기</button>
     {preview&&<section className="course-preview"><h4>{preview.bundle.name} · {levels[level]}</h4><CalibrationContextSummary context={preview.bundle.calibrationContext}/><CheckSelectionComparison comparisons={preview.bundle.selectionComparison}/><p>미노출 자료: 독립 {preview.availability.independent}개 · 적용 {preview.availability.transfer}개 · 유지 {preview.availability.maintenance}개</p>{!preview.availability.feasible&&<p role="alert">독립 5개·적용·유지를 서로 다른 글로 구성할 수 없습니다. 다른 코스 또는 새 자료가 필요합니다.</p>}
      <details><summary>새 학습 3회 본문·정답·해설 검토</summary>{preview.bundle.training.map(l=><article key={l.id}><h4>{l.title} · {levels[level]}</h4>{['supported','standard','challenge'].slice(0,['supported','standard','challenge'].indexOf(level)+1).flatMap(k=>l.layers[k]).map(p=><p key={p.id}>{p.text}</p>)}{(l.levelQuestions?.[level]||l.questions).map(q=><div key={q.id}><p>{q.prompt}</p><p>{q.options.join(' / ')}</p><p>정답: {q.options[q.answer]||'설명 준거 검토'} · {q.explanation}</p></div>)}</article>)}</details>
      <details><summary>성취 확인 본문·정답·근거·해설 검토</summary>{preview.bundle.checks.map(c=><article key={c.id}><h4>{c.title}</h4>{c.paragraphs.map((p,i)=><p key={i}>{i+1}. {p}</p>)}<p>{c.prompt} · {c.options.join(' / ')}</p><p>정답: {c.options[c.answer]} · 근거 {c.evidence.map(i=>i+1).join(', ')}문단</p><AssessmentGuide item={c}/></article>)}</details>
      <label className="placement-option"><input type="checkbox" checked={approved} onChange={ev=>setApproved(ev.target.checked)}/>새 수업과 성취 확인 자료를 검토했습니다.</label><p>새 과제 3개를 배정합니다. 이전 응답·도움·문항 노출은 보존하고, 진행 중인 이전 활동은 종료합니다.</p></section>}
    </div>}
    <button className="ex-primary" disabled={!judgment||!note.trim()||(!e.ready&&(!early||!earlyReason.trim()))||(e.grade<=2&&(!reading||!readingNote.trim()))||(action==='reassign'&&(!approved||!preview?.availability.feasible))} onClick={()=>void act(async()=>{
     const result=await examApi('/learning/course/fit/decide',{...proof(),action,judgment,note,early,earlyReason,readingObservation:e.grade<=2?{state:reading,note:readingNote}:undefined,previewHash:preview?.previewHash,approved:action==='reassign'?approved:undefined,mutationId});
     setNotice(`${actions[action]} 결정을 저장했습니다.`);if(result.course.plan.id===plan.id)await load();await onChanged();
    })}>{actions[action]} 결정 저장</button>
   </fieldset>
   <details><summary>이전 교사 결정 {data.decisions.length}건</summary>{data.decisions.slice().reverse().map(d=><article key={d.id}><h4>{actions[d.action]} · {judgments[d.judgment]}</h4><p>{date(d.at)} · {d.sourcePlanName} · {d.early?'자료 수집 중 조기 판단':'판단 자료 충족'}</p><p>{d.note}</p>{d.earlyReason&&<p>조기 판단 사유: {d.earlyReason}</p>}<details><summary>결정 당시 고정한 결과</summary><p>계획 {d.evidence.planId} · {courses[d.evidence.course]} / {levels[d.evidence.level]}</p>{d.evidence.training.map((t,i)=><p key={i}>{i+1}회: 최초 {ratio(t.firstCorrect,t.scored)} · 마지막 {ratio(t.latestCorrect,t.scored)} · 검토 {t.reviewed||0}/{t.total||0} · 추가 도움 {t.helpCount||0}</p>)}<p>성취 확인 {d.evidence.checks.length}개 · 성공 {d.evidence.checks.filter(c=>c.passed).length}개</p></details></article>)}</details>
  </>}
 </section>;
}
