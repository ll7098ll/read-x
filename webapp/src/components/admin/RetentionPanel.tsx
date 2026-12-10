import React,{useEffect,useState} from 'react';
import {examApi} from '../../services/examApi';
import {RightsProof} from './RightsProof';
import {erasureLabels} from './ErasureControls';
import type {ExamUser} from '../../types/exam';
import {Button,Card,Checkbox,Chip,Field,Select,TextArea,TextInput} from '../../ui';
import {FormSet,Messages} from './manageParts';
const val=(f:FormData,k:string)=>String(f.get(k)||'').trim();
const when=(at:number)=>new Date(at).toLocaleString('ko-KR',{timeZone:'Asia/Seoul'});
export function RetentionPanel({user}:{user:ExamUser}){
 const [data,setData]=useState<any>(null),[busy,setBusy]=useState(false),[error,setError]=useState(''),[message,setMessage]=useState('');
 useEffect(()=>{setData(null);},[user.id]);
 if(user.role!=='teacher'||!user.isOwner||user.processingRestricted)return null;
 const run=async(action:()=>Promise<void>)=>{if(busy)return;setBusy(true);setError('');setMessage('');try{await action();}catch(e){setError(e.message);}finally{setBusy(false);}};
 const proof=(f:FormData)=>({currentPassword:String(f.get('currentPassword')||''),mfaCode:val(f,'mfaCode')});
 return <Card title="삭제 후 별도 보존 자료"><p className="mg-note">일반 수업·리포트에서 분리한 검토 사본입니다. 원장이 현재 비밀번호와 등록된 추가 인증으로 확인합니다. 만료 후 제공은 차단하며, 파기는 원장의 별도 검토 후 운영 행을 제거합니다. 디스크·백업·공동 기록의 파기 완료와는 별개입니다.</p><Messages error={error} message={message}/>
  <form className="ui-form" onSubmit={e=>{e.preventDefault();const f=new FormData(e.currentTarget);void run(async()=>setData(await examApi('/rights/retention/query',proof(f))));}}><FormSet disabled={busy}><RightsProof user={user}/><div className="ui-form__actions"><Button type="submit" variant="secondary">최신 별도 보존 목록 확인</Button></div></FormSet></form>
  {data&&<><p className="mg-h">현재 목록 {data.records.length}건</p>{data.records.map(r=><article className="mg-item" key={r.id+':'+r.revision}>
   <div className="mg-item__head"><h3 className="mg-h">{erasureLabels[r.group]} · {r.records}건</h3><Chip tone={r.expired?'warn':'ok'}>{r.expired?'만료 · 제공 차단':'보존 중'}</Chip></div>
   <p className="mg-note">{r.subjectId} · 삭제 작업 {r.jobId}</p><p>보존 종료: {when(r.expiresAt)}</p><p className="mg-note">{r.reason} · {r.reference}</p>
   <form className="ui-form mg-divide" onSubmit={e=>{e.preventDefault();const f=new FormData(e.currentTarget),action=val(f,'action');void run(async()=>{const out=await examApi('/rights/retention/'+r.id+'/'+action,{...proof(f),revision:r.revision,reviewed:f.has('reviewed'),reviewReference:val(f,'reviewReference'),reason:val(f,'reason'),until:f.get('until')?Date.parse(val(f,'until')+':00+09:00'):undefined,purpose:'data_subject_request',reference:val(f,'reviewReference')});if(action==='download'){const url=URL.createObjectURL(new Blob([out.json],{type:'application/json;charset=utf-8'})),a=document.createElement('a');a.href=url;a.download='ReadX-retained-'+r.id+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);setMessage('별도 보존 자료 전달을 기록했습니다. 실제 외부 전달·수령은 별도 절차입니다.');}else{setData(null);setMessage(action==='purge'?'만료된 별도 보존 운영 행을 제거했습니다. 디스크·백업 검증은 별도입니다.':'실제 검토한 보존 연장을 기록했습니다. 목록을 다시 확인해 주세요.');}});}}><FormSet disabled={busy}>
    <div className="ui-form__row"><Field label="검토할 작업"><Select name="action" required><option value="">작업 선택</option>{!r.expired&&<option value="download">보존 목적 검토 사본 내려받기</option>}<option value="extend">새 근거에 따른 보존 연장</option>{r.expired&&<option value="purge">만료 자료의 운영 행 제거</option>}</Select></Field><Field label="실제 검토 문서 번호"><TextInput name="reviewReference" required maxLength={100}/></Field></div>
    <Field label="연장할 때: 새 보존 근거"><TextArea name="reason" maxLength={1000}/></Field><Field label="연장할 때: 새 종료 시각 (한국 시간)"><TextInput name="until" type="datetime-local"/></Field>
    <Checkbox name="reviewed" required label="현재 보존 목적·권한·종료일 또는 실제 만료 파기 범위를 확인했습니다."/><RightsProof user={user}/><div className="ui-form__actions"><Button type="submit" variant="secondary">선택한 검토 작업 실행</Button></div></FormSet></form></article>)}
   {data.next&&<form className="ui-form" onSubmit={e=>{e.preventDefault();const f=new FormData(e.currentTarget);void run(async()=>setData(await examApi('/rights/retention/query',{...proof(f),before:data.next})));}}><FormSet disabled={busy}><RightsProof user={user}/><div className="ui-form__actions"><Button type="submit" variant="soft">다음 보존 자료</Button></div></FormSet></form>}</>}</Card>;
}
