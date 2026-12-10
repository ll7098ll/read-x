import React,{useState} from 'react';
import {examApi,examDemo} from '../../services/examApi';
import {smsConfigurationLabels} from './GuardianSmsPanel';
import {Button,Notice,TableWrap} from '../../ui';
import {Fold,Messages} from './manageParts';
const names={verify:'원본·보관 파일 검사',backup:'암호화 백업',audit:'접속기록 별도 보관',restore_drill:'별도 DB 복원 검사'};
const outcomes={not_run:'실행 기록 없음',job_started:'실행 중',job_succeeded:'최근 실행 성공',job_failed:'실행 실패',job_interrupted:'작업 중단 확인'};
const date=(v:number|null)=>v?new Date(v).toLocaleString('ko-KR',{timeZone:'Asia/Seoul'}):'기록 없음';
type ExpiryInventory={configured:false}|{configured:true;counts:Record<string,number>};
const expiryLabels={expired:'만료 · 파기 검토 가능',pending:'파기 재개 검토',protected:'최신 작업에 사용 중인 사본',missing:'확인되지 않은 누락',
 mismatched:'크기가 바뀐 사본',resurfaced:'파기 기록 뒤 다시 나타난 사본',untracked:'서명된 작업 기록에 없는 사본',purged:'로컬 파일 파기 확인'};
const tuitionLabels={guardianSummary:'보호자 수강료 요약',paymentLookup:'결제 거래 조회',onlineCheckout:'보호자 온라인 결제',
 providerRefund:'결제사 환불',settlement:'결제사 정산 대조',receiptRegistry:'영수증 등록',originalReceiptLink:'영수증 원본 연결'};
type IntegrationConfiguration={
 production:boolean;
 sms:keyof typeof smsConfigurationLabels;
 tuition:Record<keyof typeof tuitionLabels,boolean>;
};

function IntegrationSettings(){
 const [status,setStatus]=useState<IntegrationConfiguration|null>(null),[error,setError]=useState(''),[busy,setBusy]=useState(false);
 const refresh=async()=>{
  setBusy(true);setError('');setStatus(null);
  try{setStatus(await examApi<IntegrationConfiguration>('/ops/integrations'));}
  catch(error){setError(error.message);}
  finally{setBusy(false);}
 };
 return <Fold card title="결제·문자 연결 설정">
  <p className="mg-note">학원 서버의 설정을 확인합니다. 실제 거래와 휴대전화 수신 결과는 업체 기록에서 대조합니다.</p>
  <div className="mg-actions"><Button variant="soft" disabled={busy} onClick={()=>void refresh()}>{busy?'확인 중':'연결 설정 확인'}</Button></div>
  <Messages error={error}/>
  {status&&<><Notice role="status">{status.production?'운영 서버 설정':'검증 서버 설정'} 확인</Notice>
   <dl className="mg-dl"><dt>보호자 리포트 문자</dt><dd>{smsConfigurationLabels[status.sms]}</dd>
    {Object.entries(tuitionLabels).map(([kind,label])=><React.Fragment key={kind}><dt>{label}</dt>
     <dd>{status.tuition[kind]?'설정됨':'사용 설정 없음'}</dd></React.Fragment>)}
   </dl></>}
 </Fold>;
}

function ExpiredCopies(){
 const [data,setData]=useState<ExpiryInventory|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const load=async()=>{
  setBusy(true);setError('');setData(null);
  try{setData(await examApi<ExpiryInventory>('/ops/expiry'));}catch(error){setError(error.message);}
  finally{setBusy(false);}
 };
 return <Fold title="만료 사본 검토 상태">
  <p className="mg-note">서명된 작업 기록의 사본을 만료, 최신 작업에 사용 중, 별도 확인이 필요한 상태로 표시합니다.</p>
  <div className="mg-actions"><Button variant="soft" disabled={busy} onClick={()=>void load()}>만료 사본 상태 확인</Button></div>
  <Messages error={error}/>
  {data?.configured===false&&<Notice tone="warn" role="status">보존 상태를 확인하려면 운영 정책을 연결해 주세요.</Notice>}
  {data?.configured===true&&<ul className="mg-list" aria-label="사본 상태">{Object.entries(expiryLabels).filter(([kind])=>
   kind==='expired'||kind==='pending'||data.counts[kind]>0).map(([kind,label])=><li key={kind}><div className="mg-list__row"><span>{label}</span><b className="num">{data.counts[kind]??0}개</b></div></li>)}</ul>}
 </Fold>;
}
export function OperationsPanel(){
 const [data,setData]=useState<any>(null),[busy,setBusy]=useState(false),[error,setError]=useState(''),[checkedAt,setCheckedAt]=useState<number|null>(null);
 const refresh=async()=>{if(busy)return;setBusy(true);setError('');try{setData(await examApi('/ops/status'));setCheckedAt(Date.now());}catch(e){setError(e.message);}finally{setBusy(false);}};
 return <>{!examDemo&&<IntegrationSettings/>}<Fold card title="백업·복원 작업 상태">
  <p className="mg-note">서버 관리자가 검토한 주기에 따라 실제 실행한 작업의 기록입니다. 복원 검사는 별도 사본에서 수행하며 이전 계정·보호자 권한이 그대로 재개되지 않는지도 확인합니다.</p>
  <p className="mg-note">운영 화면에 로그인할 수 없으면 서버에서 <code className="mg-code">npm run check:health</code>를 실행해 접속, 서비스 준비, 백업 작업 상태를 확인하세요.</p>
  <div className="mg-actions"><Button variant="soft" disabled={busy} onClick={()=>void refresh()}>{busy?'확인 중':'작업 상태 확인'}</Button></div>
  <Messages error={error&&<>상태를 확인하지 못했습니다. {error} {checkedAt&&`아래는 ${date(checkedAt)}에 확인한 기록입니다.`}</>}/>
  {data&&!data.configured&&<Notice tone="warn" role="status">운영 정책·실행 기록이 아직 연결되지 않았습니다. 서버 관리 담당자가 보관 주기·보존기간·복원 점검과 감시를 설정해야 합니다.</Notice>}
  <ExpiredCopies/>
  {data?.configured&&<>
   <Notice tone={data.operationalChecksPassed?'ok':'warn'} role="status">실행 기록 기준: {data.operationalChecksPassed?'확인 범위 정상':'담당자 확인 필요'} · 마지막 확인 {date(checkedAt)}</Notice>
   <p>마지막 작업자 확인: {date(data.lastWorkerAt)}{data.workerStale?' · 실행 지연 확인 필요':''}</p>
   {data.custody&&<p>별도 기준점 보관 {date(data.custody.lastCollectedAt)}{data.custody.errorCode&&` · 담당자 확인 필요 (${data.custody.errorCode})`}</p>}
   {data.custody?.replicaExpiresAt&&<p>별도 복원 사본 보존 종료 {date(data.custody.replicaExpiresAt)}</p>}
   <TableWrap label="백업·복원 작업 목록"><table className="ui-table mg-table"><thead><tr><th scope="col">작업</th><th scope="col">최근 상태</th><th scope="col">마지막 성공</th><th scope="col">다음 실행 기준</th></tr></thead><tbody>{data.jobs.map(j=><tr key={j.kind}><td>{names[j.kind]||j.kind}</td><td>{outcomes[j.outcome]||'확인 필요'}{j.stale&&<small>성공 기록 기한 초과 또는 없음</small>}{j.runningOverdue&&<small>실행 시간 확인 필요</small>}{!j.artifactsPresent&&<small>보관 파일 부재·크기 변경 확인 필요</small>}{j.artifactsExpired&&<small>최근 사본의 보존기간 종료</small>}{j.errorCode&&<small>확인 코드: {j.errorCode} · 작업 번호 {j.lastAttemptId}</small>}</td><td className="num">{date(j.lastSucceededAt)}</td><td className="num">{date(j.nextDueAt)}</td></tr>)}</tbody></table></TableWrap>
   <p className="mg-note">파일 존재·크기는 현재 확인하며 내용·암호화 검사는 기록된 실행 시각을 기준으로 합니다. 현장 복구·모든 사본 파기·국내 외부 보관소와 법률 검토는 별도로 관리해야 합니다.</p>
   <p className="mg-note">장애 알림 전달과 담당자 수신 여부는 운영 서버의 별도 감시 기록에서 확인하세요.</p>
  </>}
 </Fold></>;
}
