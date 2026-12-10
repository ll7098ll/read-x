import React,{useState} from 'react';
import {examApi} from '../../services/examApi';
import type {ExamUser} from '../../types/exam';
import {SensitiveActionFields,sensitiveProof} from '../exam/SensitiveActionFields';
import {Button,Checkbox,Chip,Field,Notice,Select,TextInput} from '../../ui';
import {Fold,FormSet,Messages} from './manageParts';

export const smsNoticeLabels={purpose:'수집·이용 목적',items:'수집하는 항목',retention:'보유기간과 파기',refusal:'동의를 거부할 권리와 영향',provider:'문자 발송 수탁자와 위탁 업무'};
type Notice=Record<keyof typeof smsNoticeLabels,string>&{retentionDays:number;version:string;contentHash:string;operatorLegalName:string};
type Enrollment={id:string;phoneMasked:string;status:'pending'|'verified';expiresAt:number;verifiedAt:number|null};
type ParentStatus={available:boolean;notice:Notice|null;enrollment:Enrollment|null;deliveryConfigured:boolean};
type Queue={configured:boolean;items:{parentId:string;name:string;username:string;enrollment:Enrollment}[];next:string|null};
const deliveryLabels={waiting:'발송 대기',relay_accepted:'발송 서비스 접수',canceled:'발송 전 취소',failed:'접수 실패',unconfirmed:'접수 여부 미확인'};
export const smsConfigurationLabels={
 disabled:'발송 미승인',notice_missing:'문자 수신 안내 게시 필요',relay_missing:'발송 서비스 설정 필요',
 provider_mismatch:'안내문의 수탁자와 발송 설정이 다름',configured:'안내문과 발송 설정 일치',
};
type DeliveryIssue={id:string;status:'failed'|'unconfirmed';createdAt:number};
type DeliveryStatus={configured:boolean;configuration:keyof typeof smsConfigurationLabels;counts:Record<keyof typeof deliveryLabels,number>;capacityDrops:number;latestIssues?:DeliveryIssue[]};
const date=(at:number)=>new Date(at).toLocaleString('ko-KR',{timeZone:'Asia/Seoul'});
const base='/privacy/sms';

export function GuardianSmsPanel({user}:{user:ExamUser}){
 const owner=user.role==='teacher'&&user.isOwner;
 const [parent,setParent]=useState<ParentStatus|null>(null),[queue,setQueue]=useState<Queue|null>(null);
 const [delivery,setDelivery]=useState<DeliveryStatus|null>(null);
 const [busy,setBusy]=useState(false),[error,setError]=useState(''),[message,setMessage]=useState(''),[after,setAfter]=useState<string|null>(null);
 const refresh=async(cursor:string|null)=>{
  if(owner){
   const [items,state]=await Promise.all([examApi<Queue>(base+'/review'+(cursor?'?after='+encodeURIComponent(cursor):'')),
    examApi<DeliveryStatus>('/ops/sms-delivery')]);
   setQueue(items);setDelivery(state);setAfter(cursor);
  }
  else setParent(await examApi<ParentStatus>(base));
 };
 const run=async(work:()=>Promise<void>)=>{
  if(busy)return;
  setBusy(true);setError('');setMessage('');
  try{await work();}catch(e){setError(e.message);}finally{setBusy(false);}
 };
 const submit=(e:React.FormEvent<HTMLFormElement>,path:string,body:(f:FormData)=>object,success:string)=>{
  e.preventDefault();const form=e.currentTarget,f=new FormData(form);
  void run(async()=>{await examApi(path,{...body(f),...sensitiveProof(f)});form.reset();await refresh(after);setMessage(success);});
 };
 const notice=parent?.notice;
 return <Fold card title={owner?'보호자 문자 번호 확인':'보호자 문자 수신 설정'}>
  <div className="mg-actions"><Button variant="soft" disabled={busy} onClick={()=>void run(()=>refresh(after))}>문자 설정 확인</Button></div>
  <Messages error={error} message={message}/>
  {owner&&queue&&<>
   {delivery&&<Notice tone={delivery.configuration==='configured'?'ok':'warn'} role="status">{smsConfigurationLabels[delivery.configuration]??(delivery.configured?'발송 설정 연결됨':'발송 서비스 설정 필요')}</Notice>}
   {delivery&&(delivery.configured||Object.values(delivery.counts).some(count=>count>0))&&<ul className="mg-checks" aria-label="문자 발송 상태">{Object.entries(deliveryLabels).map(([kind,label])=>
     <li key={kind}><Chip>{label} {delivery.counts[kind]}건</Chip></li>)}</ul>}
   {!!delivery?.latestIssues?.length&&<Fold title="최근 접수 확인이 필요한 문자">
    <p className="mg-note">발송 서비스에서 등록 시각과 조회 번호를 대조하세요. 접수 여부를 확인하기 전에는 같은 안내를 다시 보내지 마세요.</p>
    <ul className="mg-list">{delivery.latestIssues.map(issue=><li key={issue.id}>
     <span>{date(issue.createdAt)} · {deliveryLabels[issue.status]}</span><code className="mg-code">{issue.id}</code>
    </li>)}</ul>
   </Fold>}
   {delivery&&delivery.capacityDrops>0&&<Notice tone="danger">대기열이 가득 차 문자로 등록되지 않은 알림 {delivery.capacityDrops}건이 있습니다.</Notice>}
   {!queue.configured&&<Notice tone="warn">설정 확인이 끝날 때까지 신규 번호 신청과 확인을 일시 중지합니다.</Notice>}
   {(queue.configured||queue.items.length>0)&&<>
    {queue.items.length===0&&<p className="mg-note">확인할 신청이 없습니다.</p>}
    {queue.items.map(({parentId,name,username,enrollment})=><Fold key={enrollment.id} title={<>{name} · {username} · {enrollment.phoneMasked}</>}
      aside={<Chip tone={enrollment.status==='pending'?'warn':'ok'}>{enrollment.status==='pending'?'확인 대기':'번호 확인 완료'}</Chip>}>
     <p className="mg-note">보유 종료 {date(enrollment.expiresAt)}</p>
     {queue.configured&&enrollment.status==='pending'&&<form className="ui-form" onSubmit={e=>submit(e,base+'/verify',f=>({parentId,enrollmentId:enrollment.id,phone:f.get('phone'),
      method:f.get('method'),reference:f.get('reference'),confirmed:f.has('confirmed')}),'보호자 번호 확인을 기록했습니다.')}>
      <FormSet disabled={busy}><div className="ui-form__row"><Field label="학원에서 별도로 확인한 휴대전화 번호"><TextInput name="phone" type="tel" required maxLength={25} /></Field>
       <Field label="확인 방법"><Select name="method"><option value="in_person">대면 확인</option><option value="known_number_callback">학원이 보유한 번호로 본인 확인</option></Select></Field>
       <Field label="확인 문서 관리 번호"><TextInput name="reference" required maxLength={100}/></Field></div>
       <Checkbox name="confirmed" required label="보호자 본인과 이 번호의 소유를 확인했습니다."/>
       <SensitiveActionFields user={user} alwaysPassword/><div className="ui-form__actions"><Button type="submit" variant="secondary">번호 확인 기록</Button></div>
      </FormSet>
     </form>}
    </Fold>)}
    {(after||queue.next)&&<div className="mg-actions">
     {after&&<Button variant="soft" size="sm" disabled={busy} onClick={()=>void run(()=>refresh(null))}>처음 목록</Button>}
     {queue.next&&<Button variant="soft" size="sm" disabled={busy} onClick={()=>void run(()=>refresh(queue.next))}>다음 목록</Button>}
    </div>}
   </>}
  </>}
  {!owner&&parent&&<>
   {parent.enrollment&&<div className="mg-item"><div className="mg-item__head"><b className="num">{parent.enrollment.phoneMasked}</b><Chip tone={parent.enrollment.status==='pending'?'warn':'ok'}>{parent.enrollment.status==='pending'?'학원 확인 대기':'번호 확인 완료'}</Chip></div>
    <p className="mg-note">보유 종료 {date(parent.enrollment.expiresAt)}</p>
    <div className="mg-actions"><Button variant="danger" disabled={busy} onClick={()=>void run(async()=>{await examApi(base+'/withdraw',{});await refresh(null);setMessage('문자 수신을 철회하고 등록한 번호를 운영 자료에서 제거했습니다.');})}>수신 동의 철회</Button></div></div>}
   {notice?<><p className="mg-h4">{notice.operatorLegalName} · 안내문 {notice.version}</p>
    <dl className="mg-dl">{Object.entries(smsNoticeLabels).map(([key,label])=><React.Fragment key={key}><dt>{label}</dt><dd>{notice[key]}</dd></React.Fragment>)}</dl>
    <p className="mg-note">번호 확인을 마치지 않으면 신청일부터 최대 7일 뒤 삭제합니다. 문자에는 리포트 공개 안내와 로그인 주소가 표시됩니다.</p>
    <form className="ui-form mg-divide" key={parent.enrollment?.id||notice.contentHash} onSubmit={e=>submit(e,base,f=>({phone:f.get('phone'),consent:f.has('consent'),previousId:parent.enrollment?.id??null,
       policyHash:notice.contentHash}),'문자 수신을 신청했습니다. 학원에서 번호 소유를 확인합니다.')}>
     <FormSet disabled={busy}><Field label={parent.enrollment?'다시 확인받을 휴대전화 번호':'본인 휴대전화 번호'}><TextInput name="phone" type="tel" required maxLength={25} autoComplete="tel"/></Field>
      <Checkbox name="consent" required label="안내를 확인했고 학습 리포트 공개 알림을 위해 휴대전화 번호를 수집·이용하는 데 동의합니다."/>
      <SensitiveActionFields user={user} alwaysPassword/><div className="ui-form__actions"><Button type="submit" variant="secondary">{parent.enrollment?'번호 변경 또는 재신청':'문자 수신 신청'}</Button></div>
     </FormSet>
    </form></>:<Notice>{parent.deliveryConfigured?'자녀 연결과 최신 동의가 완료되면 신청할 수 있습니다.':'학원의 문자 발송 설정이 준비되면 신청할 수 있습니다.'} 앱 알림은 계정에서 확인할 수 있습니다.</Notice>}
  </>}
 </Fold>;
}
