import React,{useState} from 'react';
import {RightsProof} from './RightsProof';
import {Button,Checkbox,Field,Notice,Select,TextArea,TextInput} from '../../ui';
import {Fold,FormSet} from './manageParts';
export const erasureLabels={profile:'계정의 개인정보',learning:'읽기·시작 진단·학습 코스',pilot:'수업 파일럿 수행',exams:'시험·보충 수행',attendance:'출결',consultations:'상담',privacy:'대상 동의·보호자 확인',enrollment:'반 소속 이력',rights:'이전 권리 요청·검토 사본',tuition:'수강료 청구·수납 기록'};
export const residualLabels={access_log:'접속·보안 기록',rights_receipt:'이번 권리 처리·삭제 계정 식별 기록',authored_records:'다른 사람과 공동으로 사용하는 기록·자유 서술'};
const val=(f:FormData,k:string)=>String(f.get(k)||'').trim();
const when=(at:number)=>new Date(at).toLocaleString('ko-KR',{timeZone:'Asia/Seoul'});
function ReviewFields({id,retained=false}:{id:string;retained?:boolean}){const [action,setAction]=useState(retained?'retain':'');return <>
 {retained?<p><b>별도 보존 검토</b><span className="mg-sub">기존 기록의 별도 만료 집행 검토 필요</span></p>:<Field label="운영 자료 처리 결정"><Select name={id+'.action'} required value={action} onChange={e=>setAction(e.target.value)}><option value="">실제 검토 후 선택</option><option value="delete">운영 자료 제거 · 사본 보존 안 함</option><option value="retain">운영 자료 제거 · 별도 암호화 사본 보존</option></Select></Field>}
 <Field label="검토 문서 번호"><TextInput name={id+'.reference'} required pattern="[a-zA-Z0-9][a-zA-Z0-9._:/-]{2,99}" maxLength={100}/></Field>
 <Field label="구체적인 목적 종료·보존 근거"><TextArea name={id+'.reason'} required minLength={3} maxLength={1000}/></Field>
 {action==='retain'&&<Field label="검토한 보존 종료 시각 (한국 시간)"><TextInput name={id+'.until'} type="datetime-local" required/></Field>}</>;}
function decisions(f:FormData){const group=(labels:Record<string,string>,prefix:string,retained=false)=>Object.fromEntries(Object.keys(labels).map(id=>{const k=prefix+id,action=retained?'retain':val(f,k+'.action');return [id,{...(!retained?{action}:{}),reference:val(f,k+'.reference'),reason:val(f,k+'.reason'),...(action==='retain'?{until:Date.parse(val(f,k+'.until')+':00+09:00')}:{})}];}));return {policy:group(erasureLabels,'policy.'),residuals:group(residualLabels,'residual.',true)};}
export function ErasureControls({r,user,busy,act}:any){
 const [review,setReview]=useState<any>(null);if(!['verified','action_required','deferred'].includes(r.status))return null;const base='/rights/requests/'+r.id;
 return <Fold title="운영 자료 삭제·별도 보존 검토"><Notice tone="warn">대상 계정의 운영 자료와 인증 정보를 제거합니다. 다른 학생의 기록, 필요한 접속·권리 기록과 검토한 사본은 별도입니다. 디스크·백업·반출 자료까지 파기한 상태로 표시하지 않습니다. 실제 검토한 근거를 입력하며 신분증·개인정보 원문은 입력하지 마세요.</Notice>
  <form className="ui-form" onChange={()=>setReview(null)} onSubmit={async e=>{e.preventDefault();const f=new FormData(e.currentTarget),d=decisions(f),out=await act(base+'/erasure-preview',d,f,'현재 삭제 대상과 보존 결정을 확인했습니다.');if(out)setReview({...d,plan:out.plan});}}><FormSet disabled={busy}>
   {Object.entries(erasureLabels).map(([id,label])=><Fold key={id} open title={label}><ReviewFields id={'policy.'+id}/></Fold>)}
   <p className="mg-note">다음 자료는 이번 작업의 물리적 파기 완료 범위에 포함되지 않습니다. 별도 만료 절차와 근거를 실제로 검토해야 합니다.</p>
   {Object.entries(residualLabels).map(([id,label])=><Fold key={id} open title={label}><ReviewFields id={'residual.'+id} retained/></Fold>)}
   <RightsProof user={user}/><div className="ui-form__actions"><Button type="submit" variant="secondary">최신 삭제·보존 영향 확인</Button></div></FormSet></form>
  {review&&<><h4 className="mg-h">{review.plan.subjectName} · 현재 처리 범위</h4>
   <ul className="mg-list">{review.plan.groups.map(g=><li key={g.group}>{erasureLabels[g.group]}: {g.count}건 · {g.action==='retain'?'운영 자료 제거 후 별도 보존, '+when(g.until)+'까지':'운영 자료 제거'}</li>)}</ul>
   {review.plan.stop&&<p>함께 일반 이용이 제한될 계정 {review.plan.stop.changedAccounts.length}개 · 종료할 다른 로그인 {review.plan.stop.activeSessions}개</p>}<p className="mg-note">{review.plan.notice}</p>
   <form className="ui-form" onSubmit={e=>{e.preventDefault();const f=new FormData(e.currentTarget);void act(base+'/resolve',{revision:r.revision,outcome:'erase_live',reviewed:true,reviewReference:val(f,'reviewReference'),policy:review.policy,residuals:review.residuals,planHash:review.plan.planHash,confirmed:f.has('confirmed'),freeTextReviewed:f.has('freeTextReviewed'),freeTextReviewReference:val(f,'freeTextReviewReference'),backupReviewed:f.has('backupReviewed'),backupReviewReference:val(f,'backupReviewReference'),response:val(f,'response')},f,'운영 자료를 제거하고 검토한 사본을 별도 보존했습니다. 디스크·백업 등 파기 검증은 남아 있습니다.');}}><FormSet disabled={busy}>
    <Field label="전체 삭제 검토 문서 번호"><TextInput name="reviewReference" required maxLength={100}/></Field>
    <Field label="공동 기록·자유 서술·이미 반출된 자료 검토 문서 번호"><TextInput name="freeTextReviewReference" required maxLength={100}/></Field>
    <Checkbox name="freeTextReviewed" required label="공동 기록의 개인정보와 외부 사본을 확인하고 필요한 후속 조치를 별도로 관리합니다."/>
    <Field label="백업·복원 후 삭제 재적용 검토 문서 번호"><TextInput name="backupReviewReference" required maxLength={100}/></Field>
    <Checkbox name="backupReviewed" required label="백업 위치·만료·복원 시 재처리를 검토했습니다. 이 실행을 백업 파기 완료로 안내하지 않습니다."/>
    <Field label="요청자에게 안내할 처리 범위·별도 보존·남은 조치"><TextArea name="response" required maxLength={2000}/></Field>
    <Checkbox name="confirmed" required label="본인·대리인, 대상·보존 근거와 종료일을 실제로 확인했습니다. 운영 자료 삭제는 되돌릴 수 없습니다."/>
    <RightsProof user={user}/><div className="ui-form__actions"><Button type="submit" variant="danger">검토한 운영 자료 삭제 실행</Button></div></FormSet></form></>}</Fold>;
}
