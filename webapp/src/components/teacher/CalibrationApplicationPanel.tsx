import React,{useEffect,useState} from 'react';
import {RefreshCw} from 'lucide-react';
import {examApi} from '../../services/examApi';
import {CalibrationContextSummary,RecommendationComparison,CheckSelectionComparison} from '../common/CalibrationComparison';
import {Busy,Button,Card,Checkbox,Chip,Disclosure,Field,Select,TextArea} from '../../ui';
import {Fail,Group,Sub} from '../../next/learningParts';
import '../../next/learning.css';
/** shown: 탭 안에 놓였을 때 그 탭이 보이는지. 보이면 예전의 "열기" 버튼을 누른 것과 같이 자료를 불러온다. */
export function CalibrationApplicationPanel({user,shown}:any){
 const [open,setOpen]=useState(false),[data,setData]=useState<any>(null),[classId,setClassId]=useState(''),[studentId,setStudentId]=useState(''),[grade,setGrade]=useState(3),[enabled,setEnabled]=useState(false),[note,setNote]=useState(''),[preview,setPreview]=useState<any>(null),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const cls=data?.classes.find(c=>c.id===classId);
 useEffect(()=>{setEnabled(!!cls?.setting?.enabled);setNote('');setPreview(null);},[classId,cls?.setting?.revision]);
 const refresh=async()=>{const d=await examApi('/learning/calibration');setData(d);if(!classId){const id=d.classes[0]?.id||'';setClassId(id);setStudentId(d.students.find(s=>s.classId===id)?.id||'');}};
 const act=async(fn:()=>Promise<void>)=>{if(busy)return;setBusy(true);setError('');try{await fn();}catch(e){setError(e.message);}finally{setBusy(false);}};
 const load=()=>void act(async()=>{await refresh();setOpen(true);});
 useEffect(()=>{if(shown&&!open&&user.role==='teacher')load();},[shown]);
 if(user.role!=='teacher')return null;
 return <Card className="ln-journey" aria-label="보정 난도 실제 적용">
  <div className="ln-head">
   <div><h2 className="ln-title">반별 승인 보정을 실제 수업에 연결해요</h2><p className="ln-quiet">새로 시작하는 진단과 새로 승인하는 코스에 적용합니다. 이미 시작한 응시와 승인된 계획은 당시 기준을 유지합니다.</p></div>
   {open?<Button variant="secondary" size="sm" disabled={busy} onClick={()=>void act(refresh)}><RefreshCw size={18}/>보정 자료 새로고침</Button>
    :<Button variant="secondary" size="sm" aria-expanded={open} disabled={busy} onClick={load}>보정 난도 적용·전후 비교 열기</Button>}
  </div>
  <Fail message={error}/>
  {!open&&busy&&<Busy/>}
  {open&&data&&<>
   <Field label="적용할 반" className="ln-narrow"><Select aria-label="적용할 반" value={classId} onChange={e=>{setClassId(e.target.value);setStudentId(data.students.find(s=>s.classId===e.target.value)?.id||'');}}>{data.classes.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</Select></Field>
   {cls&&<>
    <p className="ln-profile"><Chip tone={cls.setting?.enabled?'ok':undefined}>현재 설정: {cls.setting?.enabled?'보정 사용':'기존 기준'}</Chip><Chip>담당 {cls.sourceName||'미지정'}</Chip></p>
    <div className="ui-form__row">
     <Field label="비교할 학생"><Select aria-label="비교할 학생" value={studentId} onChange={e=>{setStudentId(e.target.value);setPreview(null);}}><option value="">학생 선택</option>{data.students.filter(s=>s.classId===classId).map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</Select></Field>
     <Field label="비교할 자료 학년"><Select aria-label="비교할 자료 학년" value={grade} onChange={e=>{setGrade(+e.target.value);setPreview(null);}}>{[1,2,3,4,5,6].map(g=><option key={g} value={g}>초{g}</option>)}</Select></Field>
     <div className="ui-form__actions"><Button variant="secondary" disabled={busy||!studentId} onClick={()=>void act(async()=>setPreview(await examApi('/learning/calibration/preview',{studentId,grade})))}>적용 전후 미리보기</Button></div>
    </div>
    {preview&&<div className="ln-fit">
     <Sub>내 승인 자료를 사용한 미리보기</Sub>
     <CalibrationContextSummary context={preview.context}/>
     <p className="ln-quiet">학생의 기존 응답·배치·계획을 변경하지 않는 비교입니다.</p>
     <Disclosure summary="공통 진단 문항 순서 비교"><div className="ln-compare">{[['기존',preview.diagnostic.baselineOrder],['보정 적용',preview.diagnostic.appliedOrder]].map(([label,ids]:any)=><div key={label}><b>{label}</b><ol>{ids.map(id=><li key={id}>{preview.diagnostic.items?.find(q=>q.id===id)?.label||id}</li>)}</ol></div>)}</div></Disclosure>
     {preview.recommendation?<RecommendationComparison comparison={{result:preview.recommendation}}/>:<p className="ln-quiet">{preview.comparisonUnavailable==='older_version'?'이전 문항 버전의 응답은 새 문항의 응답으로 대체해 계산하지 않습니다.':'같은 버전의 선택형 응답을 모두 제출하면 추천 결과까지 비교할 수 있습니다.'}</p>}
     <Sub as="h4">{preview.course.name} · 확인 자료 후보</Sub>
     <CheckSelectionComparison comparisons={preview.course.selectionComparison}/>
    </div>}
    <form className="ui-form" onSubmit={e=>{e.preventDefault();void act(async()=>{await examApi('/learning/calibration/configure',{classId,revision:cls.setting?.revision||0,enabled,note});await refresh();});}}>
     <Group className="ln-group--box" legend="이 반의 새 수업 적용 설정" disabled={busy||!cls.canConfigure}>
      <Checkbox checked={enabled} onChange={e=>setEnabled(e.target.checked)} label="이 반의 새 진단·코스에 내 승인 보정 사용"/>
      <Field label="적용·중지 운영 의견"><TextArea required maxLength={2000} value={note} onChange={e=>setNote(e.target.value)}/></Field>
      <div className="ui-form__actions"><Button type="submit">보정 적용 설정 저장</Button></div>
     </Group>
    </form>
   </>}
  </>}
 </Card>;
}
