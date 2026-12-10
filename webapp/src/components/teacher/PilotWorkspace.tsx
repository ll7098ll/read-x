import React,{useEffect,useRef,useState} from 'react';
import {Download,RefreshCw} from 'lucide-react';
import {examApi} from '../../services/examApi';
import {AssessmentGuide} from '../common/AssessmentGuide';
import {Busy,Button,Card,Checkbox,Chip,Disclosure,Field,Notice,Segmented,Select,TableWrap,TextArea,TextInput} from '../../ui';
import {Choice,Fail,Group,Passage,Sub} from '../../next/learningParts';
import '../../next/learning.css';
const help={unknown:'관찰 전·모름',independent:'도움 없이 직접 읽고 응답',prompted:'질문·힌트 도움',read_aloud:'지문을 대신 읽어 줌',answer_shown:'정답·해설을 봄'};
const pct=(n:any)=>n==null?'관찰 없음':`${Math.round(n*1000)/10}%`;
const duration=(ms:any)=>ms==null?'시간 관찰 없음':`${Math.round(ms/1000)}초`;
const names={words:'뜻 익히기',evidence:'단서 짚기',connect:'관계 엮기',interpret:'의미 풀기',evaluate:'근거 따지기',integrate:'새롭게 엮기'};
/** shown: 교사 화면의 탭 안에 놓였을 때 그 탭이 보이는지. 보이면 예전의 "열기" 버튼을 누른 것과 같이 자료를 불러온다. */
export function PilotWorkspace({user,shown}:any){
 const [open,setOpen]=useState(false),[data,setData]=useState<any>(null),[error,setError]=useState(''),[busy,setBusy]=useState(false),[grade,setGrade]=useState(3),[kind,setKind]=useState(''),[skill,setSkill]=useState('');
 const [keys,setKeys]=useState<string[]>([]),[students,setStudents]=useState<string[]>([]),[name,setName]=useState(''),[detail,setDetail]=useState<any>(null),[run,setRun]=useState<any>(null);
 const [part,setPart]=useState<'items'|'learners'>('items');
 const mutation=useRef(crypto.randomUUID());
 const teacher=user.role==='teacher';
 const refresh=async()=>{setData(await examApi('/learning/pilot'));if(teacher&&detail)setDetail(await examApi('/learning/pilot/item',{itemKey:detail.item.key}));};
 useEffect(()=>{if(user.role==='student')void refresh().catch(e=>setError(e.message));},[user.id]);
 const act=async(fn:()=>Promise<void>)=>{if(busy)return;setBusy(true);setError('');try{await fn();}catch(e){setError(e.message);}finally{setBusy(false);}};
 const inspect=async(key:string)=>setDetail(await examApi('/learning/pilot/item',{itemKey:key}));
 const toggle=()=>void act(async()=>{if(!open)await refresh();setOpen(!open);});
 useEffect(()=>{if(shown&&!open&&teacher)toggle();},[shown]);
 if(user.role==='parent')return null;
 if(!teacher&&!data?.runs?.length&&!error)return null;
 const shownItems=data?.catalog?.filter(i=>i.grade===grade&&(!kind||i.kind===kind)&&(!skill||i.skill===skill))||[];
 return <section className="ln-panel" aria-label="수업 파일럿">
  <Card className="ln-journey">
   <div className="ln-head">
    <div><h2 className="ln-title">{teacher?'검수하고, 관찰하고, 난도를 보정해요':'처음 읽는 글에서 함께 확인해요'}</h2><p className="ln-quiet">파일럿 기록은 정규 코스의 배치 점수·성취 통과 조건에 합산하지 않습니다.</p></div>
    <div className="ln-actions">
     {open&&data&&<Button variant="secondary" size="sm" disabled={busy} onClick={()=>void act(refresh)}><RefreshCw size={18}/>파일럿 새로고침</Button>}
     {(!teacher||!open)&&<Button variant={teacher?'secondary':'soft'} size="sm" aria-expanded={open} disabled={busy} onClick={toggle}>{teacher?'교사 검수·수업 파일럿':'배정된 수업 파일럿'} {open?'닫기':'열기'}</Button>}
    </div>
   </div>
   <Fail message={error}/>
   {!open&&busy&&<Busy/>}
   {open&&data&&teacher&&<>
    <p className="ln-quiet">문항 검수 → 학생 배정 → 첫 응답·활동 시간 기록 → 교사 도움·설명 관찰 → 첫 독립 수행 분석 → 난도 보정 승인</p>
    <Segmented label="파일럿 보기" value={part} onChange={setPart} options={[{value:'items',label:'문항 검수와 배정'},{value:'learners',label:`학생별 수행 기록 ${data.learners.length}`}]}/>
   </>}
   {open&&data&&!teacher&&<ul className="ln-rows">{data.runs.map(r=><li key={r.id} className="ln-row__head">
    <div className="ln-row__text"><h3>{r.name} · 초{r.grade}</h3><p className="ln-quiet">{r.total}과제 · {r.status==='assigned'?'시작 전':r.status==='in_progress'?'응답 중':'제출 완료'}</p></div>
    <Button variant="soft" disabled={busy} onClick={()=>void act(async()=>setRun((await examApi('/learning/pilot/start',{runId:r.id})).run))}>{r.status==='submitted'?'내 응답 보기':r.status==='assigned'?'파일럿 시작':'파일럿 이어 하기'}</Button>
   </li>)}</ul>}
  </Card>
  {open&&data&&teacher&&<>
   <div className="ln-panel" hidden={part!=='items'}>
    <Card title={`문항 목록 · ${keys.length}개 선택`}>
     <div className="ui-form__row">
      <Field label="파일럿 자료 학년"><Select aria-label="파일럿 자료 학년" value={grade} onChange={e=>{setGrade(+e.target.value);setKeys([]);setDetail(null);}}>{[1,2,3,4,5,6].map(g=><option key={g} value={g}>초{g}</option>)}</Select></Field>
      <Field label="파일럿 용도"><Select aria-label="파일럿 용도" value={kind} onChange={e=>setKind(e.target.value)}><option value="">전체</option><option value="diagnostic">레벨 테스트</option><option value="check">성취 확인</option></Select></Field>
      <Field label="파일럿 목표"><Select aria-label="파일럿 목표" value={skill} onChange={e=>setSkill(e.target.value)}><option value="">전체</option>{Object.entries(names).map(([v,n])=><option key={v} value={v}>{n}</option>)}</Select></Field>
     </div>
     {!shownItems.length&&<p className="ln-quiet">조건에 맞는 문항이 없습니다.</p>}
     <div className="ln-items">{shownItems.map(i=><article key={i.key} className="ln-item">
      <Checkbox aria-label={`수업에 넣기 ${i.key}`} checked={keys.includes(i.key)} onChange={e=>{setKeys(e.target.checked?[...keys,i.key]:keys.filter(k=>k!==i.key));mutation.current=crypto.randomUUID();}}
       label={<>{i.title} · {i.prompt}<small>{i.key} · {i.review?.status==='approved'?'교사 검수 승인':i.review?.status==='needs_revision'?'수정 필요':'검수 전'} · 독립 {i.statistics.independentN}/20명{ i.calibration?.current?` · 보정 ${i.calibration.band}`:''}</small></>}/>
      {i.review?.status==='approved'?<Chip tone="ok">검수 승인</Chip>:i.review?.status==='needs_revision'?<Chip tone="warn">수정 필요</Chip>:<Chip>검수 전</Chip>}
      <Button variant="soft" size="sm" disabled={busy} aria-label={`검수·분석 ${i.key}`} onClick={()=>void act(()=>inspect(i.key))}>검수·분석</Button>
     </article>)}</div>
    </Card>
    {detail&&<PilotItemReview key={detail.item.key+':'+(detail.review?.revision||0)+':'+(detail.calibration?.revision||0)} detail={detail} busy={busy} onReview={body=>act(async()=>{await examApi('/learning/pilot/review',body);await inspect(detail.item.key);await refresh();})} onCalibrate={body=>act(async()=>{await examApi('/learning/pilot/calibrate',body);await inspect(detail.item.key);await refresh();})}/>}
    <Card>
     <form className="ui-form" onSubmit={e=>{e.preventDefault();void act(async()=>{await examApi('/learning/pilot/create',{name,itemKeys:keys,studentIds:students,mutationId:mutation.current});mutation.current=crypto.randomUUID();setKeys([]);setStudents([]);setName('');await refresh();});}}>
      <Group legend="검수한 문항으로 파일럿 수업 배정" className="ln-group--form" disabled={busy}>
       <Field label="파일럿 수업 이름" className="ln-narrow"><TextInput value={name} onChange={e=>{setName(e.target.value);mutation.current=crypto.randomUUID();}} required maxLength={100}/></Field>
       <p className="ln-quiet">선택 문항 {keys.length}개. 같은 학년의 승인된 문항만 배정합니다.</p>
       <div className="ln-checks ln-checks--scroll" role="group" aria-label="배정 학생">{data.students.map(s=><Checkbox key={s.id} checked={students.includes(s.id)} onChange={e=>{setStudents(e.target.checked?[...students,s.id]:students.filter(id=>id!==s.id));mutation.current=crypto.randomUUID();}} label={s.name}/>)}</div>
       <div className="ui-form__actions"><Button type="submit" disabled={!keys.length||!students.length}>파일럿 수업 배정</Button></div>
      </Group>
     </form>
    </Card>
   </div>
   <div className="ln-panel" hidden={part!=='learners'}>
    <Card title="학생별 수행 기록" aside={<Button variant="secondary" size="sm" disabled={busy} onClick={()=>void act(async()=>{const d=await examApi('/learning/pilot/export',{purpose:'teaching'}),url=URL.createObjectURL(new Blob([JSON.stringify(d,null,2)],{type:'application/json'})),a=document.createElement('a');a.href=url;a.download='readx-pilot-observations.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);})}><Download size={18}/>파일럿 관찰·분석 JSON 내려받기</Button>}>
     <p className="ln-quiet">정답률은 제시된 선택형 문항 기준입니다. 미응답은 오답, 미도달은 별도입니다. 설명 과제는 교사 판단으로 구분합니다.</p>
     {!data.learners.length?<p className="ln-quiet">아직 배정한 파일럿 수업이 없습니다.</p>:
     <TableWrap label="학생별 파일럿 수행 기록"><table className="ui-table"><thead><tr><th scope="col">학생·수업</th><th scope="col">선택형 정답률</th><th scope="col">설명 성공</th><th scope="col">풀이 시간</th><th scope="col">도움·관찰 전</th><th scope="col">기록</th></tr></thead>
      <tbody>{data.learners.map(r=><tr key={r.runId}><th scope="row">{r.studentName}<small className="ln-small">{r.name}<br/>초{r.grade} · {r.status==='submitted'?'제출':r.status==='assigned'?'시작 전':'진행 중'}</small></th><td className="num">{pct(r.choiceAccuracy)} ({r.choiceCorrect}/{r.choiceTotal})<small className="ln-small">미도달 {r.notReached}</small></td><td className="num">{r.openSuccess}/{r.openReviewed}</td><td className="num">{duration(r.activeMs)}<small className="ln-small">시간 관찰 {r.timedItems}/{r.assigned}개</small></td><td>도움 {r.assisted} · 모름 {r.unknownHelp}<small className="ln-small">검토 대기 {r.pending}</small></td>
       <td><Button variant="soft" size="sm" disabled={busy} aria-label={`관찰 기록 ${r.studentName} ${r.name}`} onClick={()=>void act(async()=>setRun((await examApi('/learning/pilot/run',{runId:r.runId})).run))}>관찰 기록</Button></td></tr>)}</tbody></table></TableWrap>}
    </Card>
    {run&&<PilotTeacherRun key={run.id} run={run} busy={busy} onSave={body=>act(async()=>{setRun((await examApi('/learning/pilot/observe',body)).run);await refresh();if(detail)await inspect(detail.item.key);})}/>}
   </div>
  </>}
  {open&&data&&!teacher&&run&&<PilotPlayer key={run.id} initial={run} onSaved={setRun} onSubmitted={async()=>{await refresh();setRun(null);}}/>}
 </section>;
}
function PilotItemReview({detail:d,busy,onReview,onCalibrate}:any){
 const [checks,setChecks]=useState<any>(d.review?.checks||{}),[status,setStatus]=useState(d.review?.status||'approved'),[note,setNote]=useState(d.review?.note||''),[calNote,setCalNote]=useState(''),[confirmed,setConfirmed]=useState(false);
 const i=d.item,s=d.statistics,c=d.calibration;
 return <Card className="ln-journey">
  <div><h3 className="ln-title">문항 검수 · {i.title}</h3><p className="ln-quiet">{i.key} · 초{i.grade} · 편집 난도 {i.question.difficulty.band}</p></div>
  <Passage paragraphs={i.paragraphs}/>
  <div className="ln-review"><h4>{i.question.prompt}</h4>{!!i.question.options.length&&<ol>{i.question.options.map((o,n)=><li key={n}>{o}</li>)}</ol>}</div>
  <AssessmentGuide item={{...i.question,pilotCalibration:c?.current?c:undefined}}/>
  <form className="ui-form" onSubmit={e=>{e.preventDefault();onReview({itemKey:i.key,contentHash:i.contentHash,revision:d.review?.revision||0,status,checks,note});}}>
   <Group className="ln-group--box" legend="교사 실제 검수" disabled={busy}>
    <div className="ln-checks">{Object.entries({difficulty:'학년별 난이도',answer:'정답의 유일성',evidence:'본문 근거',explanation:'해설·채점 준거'}).map(([k,n])=><Checkbox key={k} checked={!!checks[k]} onChange={e=>setChecks({...checks,[k]:e.target.checked})} label={`${n} 확인`}/>)}</div>
    <Field label="검수 결과" className="ln-narrow"><Select aria-label="검수 결과" value={status} onChange={e=>setStatus(e.target.value)}><option value="approved">파일럿 사용 승인</option><option value="needs_revision">수정 필요 · 새 배정 보류</option></Select></Field>
    <Field label="문항 검수 의견"><TextArea value={note} onChange={e=>setNote(e.target.value)} required maxLength={2000}/></Field>
    <div className="ui-form__actions"><Button type="submit" variant="secondary">문항 검수 저장</Button></div>
   </Group>
  </form>
  <Sub as="h4">첫 독립 수행의 문항 분석</Sub>
  <div className="ln-attain">
   <p>제시 {s.presented}회 · 첫 응시 {s.firstStudents}명 · 독립 분석 {s.independentN}/20명 · 정답률 {pct(s.p)}</p>
   <p>95% 구간: {s.interval?`${pct(s.interval[0])} ~ ${pct(s.interval[1])}`:'표본 없음'} · 풀이 시간 중앙값 {duration(s.medianActiveMs)} ({s.timedN}명)</p>
   <p>분석 제외: 도움 {s.assisted}명 · 도움 모름 {s.unknownHelp}명 · 이전 노출 {s.repeat}명 · 노출 모름 {s.unknownExposure}명 · 검토 대기 {s.pending}명 · 관찰 불가 {s.unscorable}명(사유 중복 가능). 독립 표본 내 미응답 {s.omitted}명 · 미도달 {s.notReached}회.</p>
   {!!i.question.options.length&&<p>독립 표본의 선지별 선택 수: {s.choiceCounts.map((n,index)=>`${index+1}번 ${n}명`).join(' / ')}</p>}
  </div>
  <p className="ln-quiet">보정 제안: {s.suggestedBand||'표본 수집 중'}. 입문 ≥80%, 기본 ≥50%, 도전 &lt;50%는 이 파일럿의 운영 구간입니다. 정답률이 높을수록 쉬운 문항입니다. 시간에는 본문 읽기가 포함되므로 같은 글의 첫 문항과 뒤 문항을 단순 비교하지 않습니다.</p>
  {s.boundaryUncertain&&<Notice tone="warn">정답률 구간이 경계를 걸칩니다. 표본의 불확실성을 함께 검토하세요.</Notice>}
  {c&&<Notice tone={c.current?'ok':'warn'}>저장된 보정: {c.band} · {c.n}명 · {pct(c.p)} · {c.current?'현재 관찰 자료와 일치':'자료 변경 · 재검토 필요'}</Notice>}
  <form className="ui-form" onSubmit={e=>{e.preventDefault();onCalibrate({itemKey:i.key,datasetHash:s.datasetHash,revision:c?.revision||0,note:calNote,confirmed});}}>
   <Group className="ln-group--box" legend="문항 난도 보정 승인" disabled={busy||s.status!=='proposal'||d.review?.status!=='approved'}>
    <Field label="보정 판단과 수업 적용 의견"><TextArea value={calNote} onChange={e=>setCalNote(e.target.value)} required maxLength={2000}/></Field>
    <Checkbox checked={confirmed} onChange={e=>setConfirmed(e.target.checked)} required label="표본·도움·이전 노출·정답률 구간을 검토했습니다."/>
    <div className="ui-form__actions"><Button type="submit" variant="secondary">난도 보정 승인</Button></div>
   </Group>
  </form>
  <p className="ln-quiet">승인한 난도는 이 교사의 문항 분석과 이후 파일럿 배정본에 기록합니다. 전국 규준이나 IRT 점수가 아니며 정규 코스의 배치·통과 점수를 자동으로 바꾸지 않습니다.</p>
 </Card>;
}
function PilotTeacherRun({run:r,busy,onSave}:any){return <Card className="ln-journey">
 <h3 className="ln-title">{r.studentName} · {r.name} 관찰</h3>
 {r.status!=='submitted'&&<Notice>학생이 제출하면 관찰 판단을 저장할 수 있습니다.</Notice>}
 {r.items.map(i=>{const row=r.rows.find(x=>x.itemKey===i.key);return <Disclosure key={i.key} summary={<>{i.title} · {i.question.prompt}</>} aside={<Chip tone={row.answerState==='not_reached'||row.answerState==='omitted'?'warn':undefined}>{row.answerState==='not_reached'?'미도달':row.answerState==='omitted'?'미응답':'응답'}</Chip>}>
  <p>학생 답: {r.observations[i.key]?.transcript||i.question.options[r.answers[i.key]?.choice]||r.answers[i.key]?.text||(r.answers[i.key]?.responseMode==='oral_requested'?'말로 설명 관찰 대기':'응답 없음')}</p>
  <p>{i.question.options.length?`선택 답: ${row.complete?(row.correct?'정답':'오답'):'제출 전'}`:`설명 판단: ${row.reviewed?(row.correct?'준거 충족':'추가 확인'):'검토 전'}`}</p>
  <p>선택 문단: {r.answers[i.key]?.evidence.map(n=>n+1).join(', ')||'없음'}</p>
  <p>학생이 기록한 도움: {help[r.answers[i.key]?.support]||'기록 없음'} · 풀이 시간 {duration(row.activeMs)} ({row.timeSource==='teacher_observed'?'교사 관찰':row.timeSource==='active_heartbeat'?'활동 계측':'미관찰'})</p>
  <Passage paragraphs={i.paragraphs}/>
  <AssessmentGuide item={{...i.question,pilotCalibration:i.pilotCalibration}}/>
  {r.status==='submitted'&&row.presented&&<PilotObservation key={i.key+':'+(r.observations[i.key]?.revision||0)} run={r} item={i} busy={busy} onSave={onSave}/>}
 </Disclosure>;})}
</Card>;}
function PilotObservation({run:r,item:i,busy,onSave}:any){
 const o=r.observations[i.key],oral=r.answers[i.key]?.responseMode==='oral_requested';const [transcript,setTranscript]=useState(o?.transcript||'');const [assistance,setAssistance]=useState(o?.assistance||'unknown'),[exposure,setExposure]=useState(o?.priorExposure||'unknown'),[rubric,setRubric]=useState(o?.rubric||'success'),[note,setNote]=useState(o?.note||''),[seconds,setSeconds]=useState(o?.observedMs?String(o.observedMs/1000):'');
 return <form className="ui-form" onSubmit={e=>{e.preventDefault();onSave({runId:r.id,itemKey:i.key,revision:r.revision,assistance,priorExposure:exposure,rubric,note,transcript,observedMs:seconds?Math.round(+seconds*1000):null});}}>
  <Group className="ln-group--box" legend="이 문항의 실제 관찰" disabled={busy}>
   {oral&&<><Field label="학생이 실제로 말한 내용"><TextArea required maxLength={2000} value={transcript} onChange={e=>setTranscript(e.target.value)}/></Field><p className="ln-quiet">학생이 직접 읽고 설명하고 교사는 받아 적기만 했다면 도움 없음으로 구분합니다. 대독·질문 도움은 별도로 기록합니다.</p></>}
   <div className="ui-form__row">
    <Field label="관찰한 도움"><Select aria-label="관찰한 도움" value={assistance} onChange={e=>setAssistance(e.target.value)}>{Object.entries(help).map(([v,n])=><option key={v} value={v}>{n}</option>)}</Select></Field>
    <Field label="이전 자료 노출"><Select aria-label="이전 자료 노출" value={exposure} onChange={e=>setExposure(e.target.value)}><option value="unknown">확인 전·모름</option><option value="new">처음 보는 글·문항으로 확인</option><option value="repeat">이미 본 글·문항</option></Select></Field>
    <Field label="설명 준거 판단"><Select aria-label="설명 준거 판단" value={rubric} onChange={e=>setRubric(e.target.value)}><option value="success">준거 충족</option><option value="needs_support">추가 지도 필요</option><option value="unscorable">문항 오류·관찰 불가로 분석 제외</option></Select></Field>
    <Field label="교사가 별도 관찰한 풀이 시간(초, 선택)"><TextInput type="number" min="0.001" max="7200" step="0.001" value={seconds} onChange={e=>setSeconds(e.target.value)}/></Field>
   </div>
   <Field label="관찰 의견·시간 보완 이유"><TextArea required maxLength={2000} value={note} onChange={e=>setNote(e.target.value)}/></Field>
   <div className="ui-form__actions"><Button type="submit" variant="secondary">학생 관찰 저장</Button></div>
  </Group>
 </form>;
}
function PilotPlayer({initial,onSaved,onSubmitted}:any){
 const [r,setRun]=useState(initial),[index,setIndex]=useState(0),[dirty,setDirty]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState(''),[clockError,setClockError]=useState(''),[times,setTimes]=useState(initial.times),[end,setEnd]=useState(false);const lease=useRef('');if(!lease.current){try{const timerKey='readx:pilot-timer:'+r.id;lease.current=sessionStorage.getItem(timerKey)||crypto.randomUUID();sessionStorage.setItem(timerKey,lease.current);}catch{lease.current=crypto.randomUUID();}}const item=r.items[index],locked=r.status==='submitted';
 useEffect(()=>{if(locked)return;let live=true;const pulse=async(active:boolean)=>{try{const d=await examApi('/learning/pilot/pulse',{runId:r.id,itemKey:item.key,lease:lease.current,active});if(live){setTimes(d.times);setClockError(d.leaseBusy?'다른 화면에서 시간이 기록 중입니다. 한 화면에서 진행해 주세요.':'');}}catch{if(live)setClockError('시간 기록 연결을 확인해 주세요. 답안은 저장 버튼으로 따로 저장합니다.');}};
  const tick=()=>void pulse(document.visibilityState==='visible'&&document.hasFocus());tick();const timer=setInterval(tick,5000);document.addEventListener('visibilitychange',tick);window.addEventListener('focus',tick);window.addEventListener('blur',tick);
  return()=>{live=false;clearInterval(timer);document.removeEventListener('visibilitychange',tick);window.removeEventListener('focus',tick);window.removeEventListener('blur',tick);void pulse(false);};
 },[r.id,item.key,locked]);
 const act=async(fn:()=>Promise<void>)=>{if(busy)return;setBusy(true);setError('');try{await fn();}catch(e){setError(e.message);}finally{setBusy(false);}};
 return <section className="ln-stack" aria-label="파일럿 응답">
  <div><h3 className="ln-title">{r.name} · {index+1}/{r.items.length}</h3><p className="ln-quiet">활동 시간 {duration(times[item.key]||null)} · 열린 문항에서 화면을 보고 있는 시간을 기록해요. 창을 떠난 시간과 긴 연결 중단은 더하지 않아요.</p></div>
  {clockError&&<Notice tone="warn" role="status">{clockError}</Notice>}<Fail message={error}/>
  <nav className="ln-nav" aria-label="파일럿 문항 이동">{r.items.map((i,n)=><button type="button" disabled={busy||dirty} aria-pressed={index===n} key={i.key} onClick={()=>setIndex(n)}>{n+1}{r.answers[i.key]?' · 저장':''}</button>)}</nav>
  <PilotAnswer key={item.key+':'+r.revision} item={item} saved={r.answers[item.key]} locked={locked} busy={busy} onDirty={()=>setDirty(true)} onSave={answer=>act(async()=>{const d=await examApi('/learning/pilot/answer',{runId:r.id,itemKey:item.key,revision:r.revision,answer});setRun(d.run);onSaved(d.run);setDirty(false);})}/>
  {!locked&&<Card>
   <p className="ln-quiet">입력한 답은 저장하고 이동해요. 제출할 때 열었던 빈 답은 미응답, 열지 않은 문항은 미도달로 기록해요.</p>
   <Checkbox checked={end} onChange={e=>setEnd(e.target.checked)} label="저장한 응답으로 이번 파일럿을 마칠게요."/>
   <div className="ui-form__actions"><Button size="lg" disabled={busy||dirty||!end} onClick={()=>void act(async()=>{await examApi('/learning/pilot/submit',{runId:r.id,revision:r.revision});try{sessionStorage.removeItem('readx:pilot-timer:'+r.id);}catch{}await onSubmitted();})}>파일럿 제출</Button></div>
  </Card>}
 </section>;
}
function PilotAnswer({item:i,saved,locked,busy,onDirty,onSave}:any){
 const [a,setAnswer]=useState(saved||{choice:null,text:'',evidence:[],omitted:false,support:'independent'});const oral=i.grade<=2&&!i.options.length&&a.responseMode==='oral_requested';useEffect(()=>{if(saved)setAnswer(saved);},[saved]);const change=patch=>{setAnswer({...a,...patch});onDirty();};
 return <div className="ln-read">
  <Passage title={i.title} paragraphs={i.paragraphs}/>
  <fieldset className="ln-ask" disabled={busy||locked}><legend>{i.prompt}</legend>
   {!!i.options.length&&<div className="ln-choices">{i.options.map((o,n)=><Choice key={n} name={i.key} checked={a.choice===n} onChange={()=>change({choice:n,omitted:false})}>{o}</Choice>)}</div>}
   {!i.options.length&&<p className="ln-quiet">짧은 말이나 낱말로 써도 괜찮아요. 말로 설명했다면 선생님과 함께 기록해요.</p>}
   {i.grade<=2&&!i.options.length&&<Checkbox checked={oral} onChange={e=>change({responseMode:e.target.checked?'oral_requested':'written'})} label="말로 설명하고 선생님이 기록해요"/>}
   <Field label="내 설명"><TextArea disabled={oral} value={a.text} maxLength={2000} onChange={e=>change({text:e.target.value,omitted:false})}/></Field>
   <Group legend="근거 문단"><div className="ln-choices ln-choices--row">{i.paragraphs.map((_,n)=><Choice type="checkbox" key={n} checked={a.evidence.includes(n)} onChange={e=>change({evidence:e.target.checked?[...a.evidence,n]:a.evidence.filter(v=>v!==n)})}>{n+1}문단</Choice>)}</div></Group>
   <Field label="실제로 받은 도움"><Select aria-label="실제로 받은 도움" value={a.support} onChange={e=>change({support:e.target.value})}>{Object.entries(help).filter(([v])=>v!=='unknown').map(([v,n])=><option key={v} value={v}>{n}</option>)}</Select></Field>
   <Checkbox checked={a.omitted} onChange={e=>change({omitted:e.target.checked})} label="모르겠어요 · 미응답으로 남겨요"/>
   {!locked&&<div className="ui-form__actions"><Button variant="secondary" disabled={!a.omitted&&(i.options.length?!Number.isInteger(a.choice):!oral&&!a.text.trim())} onClick={()=>onSave(a)}>파일럿 답 저장</Button></div>}
  </fieldset>
 </div>;
}
