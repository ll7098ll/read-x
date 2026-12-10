import React,{useRef,useState} from 'react';
import type {ExamUser} from '../../types/exam';
import {examApi} from '../../services/examApi';
import {RightsProof} from './RightsProof';
import {sensitiveProof} from '../exam/SensitiveActionFields';
import {TuitionSettlementPanel} from './TuitionSettlementPanel';
import {TuitionReceiptList,receiptFormats,type TuitionReceipt} from './TuitionReceiptList';
import {Button,Card,Checkbox,Chip,Field,KeyValues,Notice,Select,TextInput} from '../../ui';
import {Fold,FormSet,Messages} from './manageParts';

const number=new Intl.NumberFormat('ko-KR');
const date=new Intl.DateTimeFormat('ko-KR',{timeZone:'Asia/Seoul',dateStyle:'medium'});
const today=()=>new Date(Date.now()+9*3600000).toISOString().slice(0,10);
const value=(form:FormData,key:string)=>String(form.get(key)??'').trim();
const won=(amount:number)=>number.format(amount)+'원';
const until=(day:string)=>Date.parse(day+'T23:59:59.999+09:00')+1;
const labels={receive:'수납',refund:'반환',waive:'미수금 취소',reverse:'기록 취소'};
const methods={bank:'이체',card:'카드',cash:'현금',other:'기타'};
const paymentStatus={waiting:'결제사 조회 대기',posted:'검증한 결제 수납 반영',unpaid:'결제 완료 전',canceled:'결제 취소 확인',not_found:'결제사에서 해당 주문의 거래를 찾지 못했습니다.',
  mismatch:'금액 또는 거래 정보 불일치',review_required:'청구 또는 접근 권한 변경 · 재검토 필요',unavailable:'결제사 조회 지연',failed:'결제사 조회 실패'};
const checkoutStatus={preparing:'온라인 결제창 준비 중',open:'온라인 결제 확인 중',closing:'온라인 결제 종료 확인 중',review:'온라인 결제 결과 확인 필요'};
const refundStatus={requested:'결제사 환불 요청 대기',poll:'결제사 환불 결과 확인 중',closing:'환불 요청 종료 확인 중',
  review:'결제사 환불 결과 검토 필요',refunded:'검증한 환불 장부 반영',closed:'환불 요청 종료 확인'};
type EntryKind=keyof typeof labels;
type Entry={id:string;kind:EntryKind;reference:string;amount?:number;occurredAt?:number;recordedAt:number;method?:keyof typeof methods;targetId?:string;source?:'payment_relay';checkoutApprovedAfterExpiry?:true};
type Invoice={id:string;studentId:string;period:string;revision:number;retentionUntil:number;expired?:true;studentName?:string;amount?:number;paid?:number;balance?:number;refunded?:number;waived?:number;net?:number;reference?:string;retentionReference?:string;entries?:Entry[];chargeHistory?:{id:string;at:number;before:number;amount:number;reference:string}[];
  guardianSharing?:{published:boolean;canWithdraw:boolean;name?:string;recipientKey?:string};
  onlineCheckout?:{status:keyof typeof checkoutStatus;orderId:string};
  providerRefund?:{status:keyof typeof refundStatus;refundId:string;amount:number;canStop?:boolean};
  refundOptions?:{id:string;reference:string;amount:number}[];
  receiptRegistryEnabled?:true;receiptPortalConfigured?:boolean;receipts?:TuitionReceipt[];
  paymentLookupConfigured?:true;paymentLookupProvider?:'toss-payments';paymentOrderId?:string;paymentCheck?:{status:keyof typeof paymentStatus;requestedAt:number;checkedAt:number|null}};
type Page={invoices:Invoice[];next:string|null};
const referencePattern='[A-Za-z][A-Za-z0-9._\\-]{2,59}';
const held=(invoice?:Invoice)=>!!(invoice?.onlineCheckout||invoice?.providerRefund&&
  !['refunded','closed'].includes(invoice.providerRefund.status));
const initialAction=(invoice?:Invoice)=>held(invoice)?'extend':invoice?.expired?'purge':'receive';

function ReferenceField({label='내부 증빙 문서 번호',name='reference'}:{label?:string;name?:string}){
  return <Field label={label}><TextInput name={name} required maxLength={60} pattern={referencePattern}/></Field>;
}

function Totals({invoice}:{invoice:Invoice}){
  if(invoice.expired)return <p className="mg-note">보유기간 종료 · 금액과 내역 조회 중지</p>;
  return <KeyValues className="num" items={[
    {k:'청구액',v:won(invoice.amount!)},
    {k:'미수금',v:won(invoice.balance!)},
    {k:'수납 합계',v:won(invoice.paid!)},
    {k:'반환 합계',v:won(invoice.refunded!)},
    {k:'미수금 취소',v:won(invoice.waived!)},
    {k:'수납−반환',v:won(invoice.net!)},
  ]}/>;
}

export function TuitionPanel({user,students}:{user:ExamUser;students:ExamUser[]}){
  return <TuitionWorkspace user={user} students={students}/>;
}

function TuitionWorkspace({user,students}:{user:ExamUser;students:ExamUser[]}){
  const [period,setPeriod]=useState(today().slice(0,7)),[page,setPage]=useState<Page|null>(null);
  const [expiredList,setExpiredList]=useState(false);
  const [current,setCurrent]=useState<Invoice|null>(null),[action,setAction]=useState('receive');
  const [refundTarget,setRefundTarget]=useState('');
  const [busy,setBusy]=useState(false),[error,setError]=useState(''),[message,setMessage]=useState('');
  const pending=useRef<{key:string;requestId:string}|null>(null);
  const locked=useRef(false);
  const run=async(work:()=>Promise<void>)=>{
    if(locked.current)return;
    locked.current=true;setBusy(true);setError('');setMessage('');
    try{await work();}catch(error){setError(error.message);}finally{locked.current=false;setBusy(false);}
  };
  const load=async(before='',expired=expiredList)=>{
    setPage(await examApi<Page>('/tuition?'+new URLSearchParams({...expired?{expired:'1'}:{period},...(before?{before}:{})})));
    setExpiredList(expired);
  };
  const write=async(path:string,body:object,form:FormData)=>{
    const key=path+JSON.stringify(body);
    if(pending.current?.key!==key)pending.current={key,requestId:crypto.randomUUID()};
    const result=await examApi<{invoice?:Invoice;purged?:true}>(path,
      {...body,...sensitiveProof(form),requestId:pending.current.requestId,confirmed:form.has('confirmed')});
    pending.current=null;
    return result;
  };
  const open=async(id:string)=>{
    const result=await examApi<{invoice:Invoice}>('/tuition/'+id);
    setCurrent(result.invoice);
    setAction(initialAction(result.invoice));
    setRefundTarget('');
  };
  const revoked=new Set(current?.entries?.filter(entry=>entry.kind==='reverse').map(entry=>entry.targetId));
  const refundLimit=current?.refundOptions?.find(entry=>entry.id===refundTarget)?.amount;
  const visibleReceipts=current?.receipts?.filter(record=>!record.voidedAt)??[];
  const receiptPayments=current?.entries?.filter(entry=>entry.kind==='receive'&&!revoked.has(entry.id)&&
    !visibleReceipts.some(record=>record.paymentId===entry.id))??[];
  const eligible=students.filter(student=>student.active!==false&&student.studentStatus==='enrolled'&&!student.processingRestricted);
  return <div className="mg-stack">
    <Messages error={error} message={message}/>
    <Card title="월 수강료·수납 기록">
      <p className="mg-note">확인한 거래와 내부 증빙 번호를 기록합니다. 송금과 영수증 발급은 학원의 별도 절차에서 진행하세요. 카드번호·계좌번호는 입력하지 마세요.</p>
      <form className="mg-rowform" onSubmit={event=>{event.preventDefault();void run(async()=>{setCurrent(null);await load('',false);});}}>
        <Field label="수강료 월"><TextInput type="month" required value={period} disabled={busy}
          onChange={event=>{setPeriod(event.target.value);setPage(null);setCurrent(null);}}/></Field>
        <Button type="submit" variant="secondary" disabled={busy}>월 수강료 조회</Button>
        <Button variant="soft" disabled={busy} onClick={()=>void run(async()=>{setCurrent(null);await load('',true);})}>만료 검토할 기록</Button>
      </form>
      {page&&<>
        {!page.invoices.length&&<Notice>{expiredList?'보유기간이 끝난 수강료 기록이 없습니다.':'이 월에 등록한 수강료 기록이 없습니다.'}</Notice>}
        {page.invoices.map(invoice=><article className="mg-item" key={invoice.id}>
          <div className="mg-item__head"><strong className="mg-h">{invoice.studentName??invoice.period+' 보유기간 종료'}</strong>
            <Button variant="soft" size="sm" disabled={busy} onClick={()=>void run(()=>open(invoice.id))}>{invoice.expired?'만료 검토':'수강료 내역 보기'}</Button></div>
          <Totals invoice={invoice}/>
        </article>)}
        {page.next&&<div className="mg-actions"><Button variant="soft" size="sm" disabled={busy} onClick={()=>void run(async()=>{await load(page.next!);setCurrent(null);})}>다음 수강료 기록</Button></div>}
      </>}
    </Card>
    {current&&<Card id="tuition-invoice-detail" aria-label="선택한 수강료 내역">
      <div className="mg-item__head"><h3 className="mg-policy__title">{current.period} 수강료 · {current.studentName??'보유기간 종료'}</h3>
        <div className="mg-actions"><Button variant="soft" size="sm" disabled={busy} onClick={()=>void run(()=>open(current.id))}>내역 새로고침</Button>
          <Button variant="ghost" size="sm" disabled={busy} onClick={()=>setCurrent(null)}>내역 닫기</Button></div></div>
      <p className="mg-note">보유 종료일 {date.format(current.retentionUntil-1)}</p>
      <Totals invoice={current}/>
      {current.onlineCheckout&&<Notice tone="warn" role="status">{checkoutStatus[current.onlineCheckout.status]} · {current.onlineCheckout.orderId}. 결제사 결과를 확인한 뒤 청구와 수납을 변경할 수 있습니다.</Notice>}
      {current.providerRefund&&<Notice role="status">{refundStatus[current.providerRefund.status]} · {won(current.providerRefund.amount)} · {current.providerRefund.refundId}</Notice>}
      {!current.expired&&<>
        <p className="mg-note">청구 증빙 {current.reference} · 보유 검토 {current.retentionReference}</p>
        {current.paymentLookupConfigured&&<p className="mg-note">{current.paymentLookupProvider==='toss-payments'?'토스페이먼츠':'결제사'} 대조 주문번호 <code className="mg-code">{current.paymentOrderId}</code></p>}
        {current.paymentCheck&&<Notice role="status">{paymentStatus[current.paymentCheck.status]}</Notice>}
        {current.guardianSharing&&<div className="mg-actions"><Chip tone={current.guardianSharing.published?'ok':undefined}>{current.guardianSharing.published?
          current.guardianSharing.name+' 보호자에게 공개됨':
          current.guardianSharing.name?'보호자 수강료 비공개 · 공개 가능 대상 '+current.guardianSharing.name:'보호자 수강료 비공개'}</Chip></div>}
        {!!current.chargeHistory?.length&&<div className="mg-col"><h4 className="mg-h4">청구액 정정 이력</h4><ul className="mg-list num">{current.chargeHistory.map(change=>
          <li key={change.id}>{date.format(change.at)} · 청구액 {won(change.before)} → {won(change.amount)} · {change.reference}</li>)}</ul></div>}
        {!!current.entries?.length&&<div className="mg-col"><h4 className="mg-h4">수납·반환 이력</h4><ul className="mg-list num" aria-label="수납·반환 이력">{current.entries.map(entry=>{
          const target=current.entries?.find(old=>old.id===entry.targetId);
          return <li key={entry.id}><span>{date.format(entry.occurredAt??entry.recordedAt)} · {labels[entry.kind]}
            {entry.amount!==undefined?' '+won(entry.amount):''}{entry.method?' · '+methods[entry.method]:''}
            {' · '+entry.reference}{entry.source==='payment_relay'?' · 결제사 확인':''}{target?' · 대상 '+target.reference:''}{revoked.has(entry.id)?' · 기록 취소됨':''}</span>
            {entry.checkoutApprovedAfterExpiry&&<p className="mg-note">결제창 만료 뒤 승인된 수납입니다. 결제사 승인 시각과 내역을 확인하세요.</p>}</li>;
        })}</ul></div>}
        {!!current.receipts?.length&&<div className="mg-col"><h4 className="mg-h4">영수증 발급 내역</h4><TuitionReceiptList items={current.receipts} owner/></div>}
      </>}
      <form className="ui-form mg-divide" key={current.id+':'+current.revision} onSubmit={event=>{
        event.preventDefault();
        const form=event.currentTarget,fields=new FormData(form);
        const item={reference:value(fields,'reference'),revision:current.revision};
        const sharing=action==='guardian-publish'||action==='guardian-withdraw';
        const path=sharing?'guardian-release':
          ['adjust','extend','purge','payment-check','refund-request','refund-stop','receipt-register','receipt-void'].includes(action)?action:'entry';
        const body=path==='extend'?{...item,retentionUntil:until(value(fields,'retentionDate'))}:
          path==='adjust'?{...item,amount:Number(value(fields,'amount'))}:
          path==='refund-request'?{...item,amount:Number(value(fields,'amount')),targetId:value(fields,'refundTarget')}:
          path==='receipt-register'?{...item,paymentId:value(fields,'paymentId'),serial:value(fields,'serial'),format:value(fields,'format'),
            subject:value(fields,'subject'),issueDate:value(fields,'issueDate'),periodStart:value(fields,'periodStart'),periodEnd:value(fields,'periodEnd'),
            originalLocator:value(fields,'originalLocator')}:
          path==='receipt-void'?{...item,receiptId:value(fields,'receiptId')}:
          path==='purge'||path==='payment-check'||path==='refund-stop'?item:
          sharing?{...item,publish:action==='guardian-publish',recipientKey:action==='guardian-publish'?current.guardianSharing?.recipientKey:undefined}:
          action==='reverse'?{...item,kind:action,targetId:value(fields,'targetId')}:
          {...item,kind:action,amount:Number(value(fields,'amount')),method:value(fields,'method'),
            occurredAt:Date.parse(value(fields,'occurredAt')+'T00:00:00+09:00')};
        void run(async()=>{
          const result=await write('/tuition/'+current.id+'/'+path,body,fields);
          setCurrent(result.invoice??null);
          setAction(initialAction(result.invoice));
          setRefundTarget('');
          form.reset();
          setMessage(result.purged?'만료 기록을 운영 DB에서 삭제했습니다. 백업을 복원하면 이 삭제를 다시 적용합니다.':
            sharing?action==='guardian-publish'?'검토한 보호자에게 수강료를 공개했습니다.':'보호자 수강료 공개를 회수했습니다.':
            path==='refund-request'?'환불 요청을 기록했습니다. 내역을 새로고침해 결제사 처리 결과를 확인하세요.':
            path==='refund-stop'?'환불 종료 확인을 요청했습니다. 내역을 새로고침해 처리 결과를 확인하세요.':
            path==='receipt-register'?'확인한 영수증 발급 내역을 등록했습니다.':
            path==='receipt-void'?'영수증 회수 내역을 등록했습니다.':
            path==='payment-check'?'결제사 조회를 요청했습니다. 내역을 새로고침해 결과를 확인하세요.':'수강료 내역을 저장했습니다.');
          await load();
        });
      }}>
        <FormSet disabled={busy} legend="수강료 작업 기록">
          <div className="ui-form__row">
          <Field label="수강료 작업"><Select value={action} onChange={event=>{setAction(event.target.value);setRefundTarget('');}}>
            {!current.expired&&!held(current)&&<>
              <option value="receive">확인한 수납 기록</option><option value="refund">확인한 반환 기록</option>
              <option value="waive">미수금 취소 기록</option><option value="adjust">청구액 정정</option>
              <option value="reverse">잘못 입력한 거래 기록 취소</option>
              {current.paymentLookupConfigured&&(current.balance??0)>0&&current.paymentCheck?.status!=='waiting'&&
                <option value="payment-check">결제사 거래 확인</option>}
              {!!current.refundOptions?.length&&<option value="refund-request">결제사 환불 요청</option>}
            </>}
            {current.providerRefund?.canStop&&<option value="refund-stop">환불 요청 종료 확인</option>}
            {!current.expired&&current.receiptRegistryEnabled&&receiptPayments.length>0&&<option value="receipt-register">영수증 발급 내역 등록</option>}
            {!current.expired&&visibleReceipts.length>0&&<option value="receipt-void">영수증 회수 내역 등록</option>}
            {current.guardianSharing?.name&&!current.guardianSharing.published&&!held(current)&&<option value="guardian-publish">보호자에게 수강료 공개</option>}
            {current.guardianSharing?.canWithdraw&&<option value="guardian-withdraw">보호자 수강료 공개 회수</option>}
            <option value="extend">검토한 보유기간 연장</option>
            {current.expired&&!held(current)&&<option value="purge">만료 기록 삭제</option>}
          </Select></Field>
          <ReferenceField label={action.startsWith('guardian-')?'공개 검토 문서 번호':action==='extend'||action==='purge'?'보유·파기 검토 문서 번호':undefined}/>
          {['receive','refund','waive','adjust'].includes(action)&&<Field label="금액 (원)"><TextInput name="amount" type="number" required min={1} max={1000000000}/></Field>}
          {action==='refund-request'&&<>
            <Field label="원래 결제"><Select name="refundTarget" value={refundTarget} onChange={event=>setRefundTarget(event.target.value)} required>
              <option value="">결제 선택</option>
              {current.refundOptions?.map(payment=><option value={payment.id} key={payment.id}>{payment.reference} · 최대 {won(payment.amount)}</option>)}
            </Select></Field>
            <Field label="환불 금액 (원)"><TextInput name="amount" type="number" required min={1} max={refundLimit} disabled={!refundTarget}/></Field>
          </>}
          {action==='receipt-register'&&<>
            <Field label="영수증을 발급한 수납 기록"><Select name="paymentId" required><option value="">수납 선택</option>
              {receiptPayments.map(entry=><option key={entry.id} value={entry.id}>{entry.reference} · {won(entry.amount!)}</option>)}
            </Select></Field>
            <Field label="원본 종류"><Select name="format" required><option value="">종류 선택</option>
              {Object.entries(receiptFormats).map(([key,label])=><option key={key} value={key}>{label}</option>)}
            </Select></Field>
            <Field label="원본 영수증 번호"><TextInput name="serial" required minLength={2} maxLength={60}/></Field>
            <Field label="교습과목"><TextInput name="subject" required maxLength={100}/></Field>
            <Field label="원본 발급일"><TextInput name="issueDate" type="date" required max={today()}/></Field>
            <Field label="교습 시작일"><TextInput name="periodStart" type="date" required/></Field>
            <Field label="교습 종료일"><TextInput name="periodEnd" type="date" required/></Field>
            {current.receiptPortalConfigured&&<Field label="승인된 보관처의 문서 식별값 (선택)"><TextInput name="originalLocator" maxLength={120}
              pattern="[A-Za-z0-9_\-]{16,120}"/></Field>}
          </>}
          {action==='receipt-void'&&<Field label="회수한 영수증"><Select name="receiptId" required><option value="">영수증 선택</option>
            {visibleReceipts.map(record=><option key={record.id} value={record.id}>{record.serial} · {won(record.amount)}</option>)}
          </Select></Field>}
          {['receive','refund','waive'].includes(action)&&<Field label="거래일 (한국 시간)"><TextInput name="occurredAt" type="date" required defaultValue={today()} max={today()}/></Field>}
          {['receive','refund'].includes(action)&&<Field label="거래 수단"><Select name="method" required><option value="">수단 선택</option>
            {Object.entries(methods).map(([id,label])=><option value={id} key={id}>{label}</option>)}</Select></Field>}
          {action==='extend'&&<Field label="새 보유 종료일 (한국 시간)"><TextInput name="retentionDate" type="date" required/></Field>}
          {action==='reverse'&&<Field label="정정할 거래"><Select name="targetId" required><option value="">이전 기록 선택</option>
            {current.entries?.filter(entry=>entry.kind!=='reverse'&&entry.source!=='payment_relay'&&!revoked.has(entry.id)).map(entry=>
              <option value={entry.id} key={entry.id}>{labels[entry.kind]} · {won(entry.amount!)} · {entry.reference}</option>)}</Select></Field>}
          </div>
          {action==='refund-stop'&&<p className="mg-note">결제사가 이미 승인한 환불은 처리 결과를 확인해 장부에 반영합니다.</p>}
          <Checkbox name="confirmed" required label={action.startsWith('guardian-')?
            '연결 보호자와 공개할 월·금액 또는 회수 범위를 확인했습니다.':action==='refund-request'?
            '원래 결제 수단으로 환불할 금액과 증빙을 확인했습니다.':action==='receipt-register'?
            '실제 발급한 원본의 학습자·과목·기간·수납액을 확인했습니다.':action==='receipt-void'?
            '원본과 외부 보관처의 열람 권한 회수 절차를 확인했습니다.':'실제 증빙과 처리 내용을 확인했습니다.'}/>
          <RightsProof user={user}/>
          <div className="ui-form__actions"><Button type="submit" variant={action==='purge'?'danger':'secondary'}>{action==='purge'?'만료 기록 삭제':action==='payment-check'?'결제사 조회 요청':
            action==='refund-request'?'환불 요청 승인':action==='refund-stop'?'환불 종료 확인 요청':
            action==='receipt-register'?'발급 내역 등록':action==='receipt-void'?'회수 내역 등록':
            action==='guardian-publish'?'수강료 공개':action==='guardian-withdraw'?'수강료 공개 회수':'수강료 내역 저장'}</Button></div>
        </FormSet>
      </form>
    </Card>}
    <Fold card title="월 수강료 청구 기록 만들기">
      <form className="ui-form" onSubmit={event=>{
        event.preventDefault();
        const form=event.currentTarget,fields=new FormData(form);
        void run(async()=>{
          const result=await write('/tuition',{period,studentId:value(fields,'studentId'),amount:Number(value(fields,'amount')),
            reference:value(fields,'reference'),retentionReference:value(fields,'retentionReference'),
            retentionUntil:until(value(fields,'retentionDate'))},fields);
          form.reset();setCurrent(result.invoice??null);setAction('receive');setMessage('검토한 월 수강료 청구를 기록했습니다.');
          await load('',false);
        });
      }}><FormSet disabled={busy} legend={<>{period} 월 수강료</>}>
        <div className="ui-form__row">
        <Field label="청구 대상 학생"><Select name="studentId" required><option value="">학생 선택</option>
          {eligible.map(student=><option key={student.id} value={student.id}>{student.className} · {student.name}</option>)}</Select></Field>
        <Field label="청구액 (원)"><TextInput name="amount" type="number" min={1} max={1000000000} required/></Field>
        <ReferenceField label="청구 증빙 문서 번호"/>
        <ReferenceField name="retentionReference" label="보유 검토 문서 번호"/>
        <Field label="검토한 보유 종료일 (한국 시간)"><TextInput name="retentionDate" type="date" required min={today()}/></Field>
        </div>
        <Checkbox name="confirmed" required label="청구액과 개인정보 보유 기준을 확인했습니다."/>
        <RightsProof user={user}/>
        <div className="ui-form__actions"><Button type="submit" variant="secondary">월 청구 기록 저장</Button></div>
      </FormSet></form>
    </Fold>
    <TuitionSettlementPanel user={user} onInvoice={id=>void run(async()=>{
      await open(id);
      requestAnimationFrame(()=>document.getElementById('tuition-invoice-detail')?.scrollIntoView({block:'start'}));
    })}/>
  </div>;
}
