import {ACCESS_META} from '../shared/access-meta.mjs';
import {createHash} from 'node:crypto';
import {processingBlocked,restrictionIds} from '../shared/processing-restrictions.mjs';
import {activeAccount} from '../shared/organization.mjs';
import {currentGuardianDecision} from '../shared/privacy.mjs';

const fail=(status,message)=>{throw Object.assign(Error(message),{status});};
const identifier=value=>typeof value==='string'&&/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(value);
const reference=value=>typeof value==='string'&&/^[A-Za-z][A-Za-z0-9._-]{2,59}$/.test(value);
const month=value=>typeof value==='string'&&/^[1-9]\d{3}-(?:0[1-9]|1[0-2])$/.test(value);
const methods=new Set(['bank','card','cash','other']);
const positive=value=>Number.isSafeInteger(value)&&value>0&&value<=1_000_000_000;
const safeDate=value=>Number.isSafeInteger(value)&&value>0&&value<8.64e15;
const digest=value=>typeof value==='string'&&/^[a-f0-9]{64}$/.test(value);
const canUse=(person,at,blocked)=>activeAccount(person,at)&&!person.deletedAt&&!person.restoreCredentialHold&&
  !person.onboardingPending&&!person.mustChangePassword&&!blocked.has(person.id);

export function tuitionTotals(charge,entries){
  const reversed=new Set(entries.filter(entry=>entry.kind==='reverse').map(entry=>entry.targetId));
  let paid=0,refunded=0,waived=0;
  for(const entry of entries){
    if(reversed.has(entry.id))continue;
    if(entry.kind==='receive')paid+=entry.amount;
    if(entry.kind==='refund')refunded+=entry.amount;
    if(entry.kind==='waive')waived+=entry.amount;
    if(paid+waived>charge||refunded>paid)fail(409,'청구 잔액과 실제 수납·반환 기록을 확인해 주세요.');
  }
  return {paid,refunded,waived,balance:charge-paid-waived,net:paid-refunded};
}
const totals=tuitionTotals;
export const tuitionOrderId=invoice=>'RX-'+invoice.id.replaceAll('-','');
export const tuitionAccountingHash=invoice=>createHash('sha256').update(JSON.stringify([invoice.amount,invoice.entries])).digest('hex');
export const tuitionEntryHash=entry=>createHash('sha256').update(JSON.stringify(entry)).digest('hex');
export const tuitionPaymentKey=(tenantId,invoiceId,entryId)=>({tenantId,id:'tuition-payment:'+invoiceId+':'+entryId});
export const tuitionRefundKey=(tenantId,invoiceId,entryId)=>({tenantId,id:'tuition-refund-request:'+invoiceId+':'+entryId});
export const tuitionCheckoutOrderId=id=>'RXC-'+id.replaceAll('-','');
export const tuitionProviderOrderId=(invoice,entry)=>entry.providerOrderId??
  (entry.reference==='RXC-'+entry.id?tuitionCheckoutOrderId(entry.id):tuitionOrderId(invoice));
export function tuitionRefundLimit(invoice,payment){
  if(payment?.source!=='payment_relay'||payment.kind!=='receive'||!['card','bank'].includes(payment.method)||
     !positive(payment.amount)||!digest(payment.providerPaymentHash))return {allowed:0,providerRemaining:0};
  const reversed=new Set(invoice.entries.filter(entry=>entry.kind==='reverse').map(entry=>entry.targetId));
  if(reversed.has(payment.id))return {allowed:0,providerRemaining:0};
  let providerRemaining=payment.amount,unallocated=0;
  for(const entry of invoice.entries){
    if(entry.kind!=='refund'||reversed.has(entry.id))continue;
    if(entry.source!=='payment_relay')unallocated+=entry.amount;
    else if(entry.targetId===payment.id)providerRemaining-=entry.amount;
  }
  return {providerRemaining,allowed:Math.max(0,Math.min(providerRemaining-unallocated,totals(invoice.amount,invoice.entries).net))};
}
export function addVerifiedTuitionPayment(invoice,entry){
  const refund=entry.kind==='refund',payment=refund?invoice.entries.find(row=>row.id===entry.targetId):null;
  if(entry.source!=='payment_relay'||!['receive','refund'].includes(entry.kind)||!identifier(entry.id)||!positive(entry.amount)||
     !['card','bank'].includes(entry.method)||
     (refund?(!digest(entry.providerRefundHash)||!identifier(entry.providerRefundRequestId)||payment?.method!==entry.method||
       entry.occurredAt<payment.occurredAt||entry.amount>tuitionRefundLimit(invoice,payment).allowed):!digest(entry.providerPaymentHash))||
     !safeDate(entry.occurredAt)||!safeDate(entry.recordedAt)||entry.occurredAt<invoice.issuedAt||entry.occurredAt>entry.recordedAt||
     (entry.checkoutApprovedAfterExpiry!==undefined&&
       (entry.checkoutApprovedAfterExpiry!==true||refund||entry.reference!=='RXC-'+entry.id||entry.providerOrderId!==tuitionCheckoutOrderId(entry.id)))||
     !reference(entry.reference)||invoice.entries.length>=200||invoice.entries.some(row=>row.id===entry.id)){
    fail(409,'결제사 거래와 기존 수납 기록의 정합성을 확인해 주세요.');
  }
  totals(invoice.amount,[...invoice.entries,entry]);
  invoice.entries.push(entry);
  invoice.revision++;
}

export function recordVerifiedTuitionPayment({invoice,entry,recovery,vault,at}){
  const baseHash=tuitionAccountingHash(invoice);
  addVerifiedTuitionPayment(invoice,entry);
  recovery.queue({type:entry.kind==='refund'?'tuition_refund_posted':'tuition_payment_posted',tenantId:invoice.tenantId,subjectId:invoice.studentId,
    recordId:invoice.id,baseHash,entryHash:tuitionEntryHash(entry),entryId:entry.id,
    payload:vault.seal(entry,tuitionPaymentKey(invoice.tenantId,invoice.id,entry.id)),at});
}

export const publicTuitionEntry=({providerPaymentHash,providerRefundHash,providerRefundRequestId,providerOrderId,...entry})=>entry;

function entryData(body,at){
  if(!reference(body.reference)||!['receive','refund','waive','reverse'].includes(body.kind)){
    fail(400,'작업 종류와 내부 증빙 문서 번호를 확인해 주세요.');
  }
  const base={kind:body.kind,reference:body.reference};
  if(body.kind==='reverse'){
    if(!identifier(body.targetId))fail(400,'정정할 기존 기록을 선택해 주세요.');
    return {...base,targetId:body.targetId};
  }
  if(!positive(body.amount)||!safeDate(body.occurredAt)||body.occurredAt>at){
    fail(400,'금액은 원 단위 양수, 거래일은 오늘까지 입력해 주세요.');
  }
  if(body.kind!=='waive'&&!methods.has(body.method))fail(400,'확인한 거래 수단을 선택해 주세요.');
  return {...base,amount:body.amount,occurredAt:body.occurredAt,
    ...(body.kind!=='waive'?{method:body.method}:{})};
}

export function tuitionView(invoice,student,at,detail=false){
  const {id,studentId,period,revision,retentionUntil}=invoice;
  const common={id,studentId,period,revision,retentionUntil};
  if(retentionUntil<=at)return {...common,expired:true};
  const {amount,reference,retentionReference,entries,issuedAt}=invoice;
  return {...common,studentName:student?.name,amount,issuedAt,...totals(amount,entries),
    ...(detail?{reference,retentionReference,entries:entries.map(publicTuitionEntry),chargeHistory:invoice.chargeHistory??[]}: {})};
}

export function guardianRecipient(state,student,at,blocked){
  if(!canUse(student,at,blocked))return;
  const synthetic=state.organizations.some(org=>org.id===student.tenantId&&org.privacyMode==='synthetic');
  const decision=synthetic?null:currentGuardianDecision(state,student,at);
  const candidates=state.users.filter(parent=>parent.tenantId===student.tenantId&&parent.role==='parent'&&
    canUse(parent,at,blocked)&&(synthetic?parent.childIds.includes(student.id):decision?.parentId===parent.id));
  if(candidates.length!==1)return;
  const [parent]=candidates;
  const key=createHash('sha256').update(JSON.stringify([student.id,student.revision,parent.id,
    decision?.requiredConsentId??decision?.id??parent.revision,parent.restrictionHistory?.at(-1)?.id??null])).digest('hex');
  return {parent,key};
}

function guardianPage({user,state,query,at,enabled,invoices,students,blocked,checkout,receipts}){
  if(user.role!=='parent')fail(403,'보호자 계정에서 수강료를 확인해 주세요.');
  if(!enabled)return {enabled:false,invoices:[],next:null};
  const before=query.get('before');
  const [period,id]=before?.split(':')??[];
  if(before&&(!month(period)||!identifier(id)||before!==period+':'+id))fail(400,'수강료 목록 위치를 확인해 주세요.');
  const pageKey=invoice=>invoice.period+':'+invoice.id;
  const recipients=new Map();
  const records=invoices.filter(invoice=>{
    if(!students.has(invoice.studentId)||!invoice.guardianRelease?.key||invoice.retentionUntil<=at||
       (before&&pageKey(invoice)>=before))return false;
    if(!recipients.has(invoice.studentId)){
      recipients.set(invoice.studentId,guardianRecipient(state,students.get(invoice.studentId),at,blocked));
    }
    const recipient=recipients.get(invoice.studentId);
    return recipient?.parent.id===user.id&&recipient.key===invoice.guardianRelease.key;
  }).sort((a,b)=>pageKey(b).localeCompare(pageKey(a))).slice(0,31);
  const rows=records.slice(0,30);
  return {enabled:true,invoices:rows.map(invoice=>{
    const {id,studentId,period,amount,entries}=invoice;
    const {balance,paid,refunded,waived}=totals(amount,entries);
    const receiptCount=receipts?.guardianCount(invoice)??0;
    return {id,studentId,studentName:students.get(studentId).name,period,amount,balance,paid,refunded,waived,
      ...(receiptCount?{receiptCount}:{}),
      ...checkout?.guardianView(invoice,balance,at)};
  }),next:records.length>30?pageKey(rows.at(-1)):null,[ACCESS_META]:{records:rows.length}};
}

export function createTuitionLedger({randomUUID,hash,confirmAccount,recovery,payments,checkout,refunds,receipts,guardianEnabled=false}){
  return ({user,state,path,method,body,query,at})=>{
    const invoices=state.tuitionInvoices??[];
    const blocked=restrictionIds(state,at);
    const students=new Map(state.users.filter(person=>person.tenantId===user.tenantId&&person.role==='student'&&!person.deletedAt)
      .map(person=>[person.id,person]));
    const owned=invoices.filter(invoice=>invoice.tenantId===user.tenantId&&students.has(invoice.studentId));
    const enabled=guardianEnabled&&state.organizations.some(org=>org.id===user.tenantId);
    if(path==='/tuition/guardian'){
      if(method!=='GET')fail(405,'보호자 수강료 조회 방식을 확인해 주세요.');
      return guardianPage({user,state,query,at,enabled,invoices:owned,students,blocked,checkout,receipts});
    }
    const guardianPath=/^\/tuition\/guardian\/([^/]+)\/(checkout|checkout\/cancel|receipts)$/.exec(path);
    if(guardianPath){
      const action=guardianPath[2];
      if(user.role!=='parent')fail(403,'보호자 계정에서 이용해 주세요.');
      if(method!==(action==='receipts'?'GET':'POST'))fail(405,'보호자 수강료 요청 방식을 확인해 주세요.');
      const invoice=enabled&&owned.find(row=>row.id===guardianPath[1]&&row.retentionUntil>at&&row.guardianRelease?.key);
      const recipient=invoice&&guardianRecipient(state,students.get(invoice.studentId),at,blocked);
      if(!invoice||recipient?.parent.id!==user.id||recipient.key!==invoice.guardianRelease.key){
        fail(404,'현재 확인할 수 있는 수강료 기록을 찾을 수 없습니다.');
      }
      if(action==='receipts'){
        const result=receipts.guardian(invoice);
        return {...result,[ACCESS_META]:{subjects:[invoice.studentId],records:result.receipts.length}};
      }
      checkout.request(invoice,body,at,action==='checkout/cancel');
      return {ok:true,...checkout.guardianView(invoice,totals(invoice.amount,invoice.entries).balance,at),
        [ACCESS_META]:{subjects:[invoice.studentId],records:1}};
    }
    if(user.role!=='teacher'||!user.isOwner)fail(403,'수강료 기록은 학원 운영자만 열 수 있습니다.');
    const recipientFor=invoice=>enabled?guardianRecipient(state,students.get(invoice.studentId),at,blocked):undefined;
    const reply=(invoice,detail=true)=>{
      const view=tuitionView(invoice,students.get(invoice.studentId),at,detail);
      if(!detail)return {invoice:view};
      const onlineCheckout=checkout?.ownerView(invoice);
      const refundView=refunds?.view(invoice);
      if(view.expired)return {invoice:{...view,onlineCheckout,...(invoice.refund?refundView:{})}};
      const recipient=recipientFor(invoice);
      const key=invoice.guardianRelease?.key;
      return {invoice:{...view,...payments?.view(invoice),onlineCheckout,...refundView,...receipts?.view(invoice),guardianSharing:{
        published:!!recipient&&key===recipient.key,canWithdraw:!!key,
        ...(recipient?{name:recipient.parent.name,recipientKey:recipient.key}:{})
      }}};
    };
    const authenticate=()=>confirmAccount({s:state,u:user,body,at});
    const audit=(invoice,action,reviewReference,recipient)=>({[ACCESS_META]:{subjects:[invoice.studentId,...(recipient?[recipient]:[])],records:1,
      review:{operation:'tuition.'+action,reference:reviewReference,id:invoice.id}}});
    if(path==='/tuition'&&method==='GET'){
      const period=query.get('period'),before=query.get('before'),expired=query.get('expired')==='1';
      if((!expired&&!month(period))||(before&&!identifier(before)))fail(400,'조회할 수강료 월과 목록 위치를 확인해 주세요.');
      const rows=owned.filter(invoice=>(expired?invoice.retentionUntil<=at:invoice.period===period)&&
        (!before||invoice.id>before)&&!blocked.has(invoice.studentId))
        .sort((a,b)=>a.id.localeCompare(b.id)).slice(0,31);
      const page=rows.slice(0,30);
      return {invoices:page.map(invoice=>reply(invoice,false).invoice),next:rows.length>30?page.at(-1).id:null};
    }
    if(path==='/tuition'&&method==='POST'){
      const {studentId,period,amount,reference:chargeReference,retentionReference,retentionUntil,requestId}=body;
      if(!students.has(studentId))fail(404,'등록된 대상 학생을 찾을 수 없습니다.');
      if(blocked.has(studentId))throw processingBlocked();
      if(!month(period)||!positive(amount)||!reference(chargeReference)||!reference(retentionReference)||
         !safeDate(retentionUntil)||retentionUntil<=at||!identifier(requestId)||body.confirmed!==true){
        fail(400,'청구 금액·대상 월·확인한 보유 종료일과 검토 문서를 입력해 주세요.');
      }
      const data={studentId,period,amount,reference:chargeReference,retentionReference,retentionUntil};
      const fingerprint=hash(JSON.stringify(data));
      const prior=owned.find(invoice=>invoice.requestId===requestId);
      if(prior){
        if(prior.fingerprint!==fingerprint)fail(409,'이미 다른 청구에 사용된 요청입니다.');
        return reply(prior);
      }
      if(students.get(studentId).studentStatus!=='enrolled'||students.get(studentId).active===false){
        fail(409,'새 월 청구는 재원 중인 활성 학생에게 만들 수 있습니다.');
      }
      if(owned.some(invoice=>invoice.studentId===studentId&&invoice.period===period))fail(409,'이 학생의 해당 월 청구가 이미 있습니다.');
      const denied=authenticate();
      if(denied)return denied;
      const invoice={...data,id:randomUUID(),tenantId:user.tenantId,requestId,fingerprint,issuedAt:at,revision:0,entries:[]};
      state.tuitionInvoices??=[];
      state.tuitionInvoices.push(invoice);
      return {...reply(invoice),...audit(invoice,'issue',chargeReference)};
    }
    const match=/^\/tuition\/([^/]+)(?:\/(entry|adjust|extend|purge|payment-check|guardian-release|refund-request|refund-stop|receipt-register|receipt-void))?$/.exec(path);
    const invoice=match&&owned.find(row=>row.id===match[1]);
    if(!invoice)fail(404,'확인할 수강료 기록을 찾을 수 없습니다.');
    const action=match[2],expired=invoice.retentionUntil<=at;
    if(blocked.has(invoice.studentId)&&action!=='purge')throw processingBlocked();
    if(!action&&method==='GET')return reply(invoice);
    if(method!=='POST'||!action)fail(405,'수강료 기록 요청 방식을 확인해 주세요.');
    if(!reference(body.reference)||body.confirmed!==true||!identifier(body.requestId)){
      fail(400,'검토 문서 번호와 처리 확인이 필요합니다.');
    }
    if(action==='receipt-register'||action==='receipt-void'){
      if(action==='receipt-register'){
        const plan=receipts.register(state,invoice,body,at);
        if(!plan)return reply(invoice);
        const denied=authenticate();if(denied)return denied;
        receipts.issue(invoice,body,at,plan);
      }else{
        const record=receipts.validateVoid(invoice,body,at);
        if(!record)return reply(invoice);
        const denied=authenticate();if(denied)return denied;
        receipts.withdraw(invoice,body,at,record);
      }
      return {...reply(invoice),...audit(invoice,action,body.reference)};
    }
    if((invoice.checkout||invoice.refund)&&['entry','adjust','purge','payment-check'].includes(action)){
      fail(409,'온라인 결제 또는 환불 결과를 확인한 뒤 기존 청구·수납 기록을 변경할 수 있습니다.');
    }
    if(action==='refund-request'){
      if(!refunds)fail(409,'결제사 환불 설정이 필요합니다.');
      const plan=refunds.validateRequest(invoice,body,at);
      if(!plan)return reply(invoice);
      const denied=authenticate();if(denied)return denied;
      refunds.request(invoice,user,body,at,plan);
      return {...reply(invoice),...audit(invoice,'refund-request',body.reference)};
    }
    if(action==='refund-stop'){
      if(!refunds)fail(409,'결제사 환불 설정이 필요합니다.');
      if(!refunds.validateStop(invoice,body))return reply(invoice);
      const denied=authenticate();if(denied)return denied;
      refunds.stop(invoice,at);
      return {...reply(invoice),...audit(invoice,'refund-stop',body.reference)};
    }
    if(action==='guardian-release'){
      if(typeof body.publish!=='boolean')fail(400,'공개 또는 공개 회수를 선택해 주세요.');
      const prior=invoice.guardianRelease;
      if(prior?.requestId===body.requestId){
        if(prior.publish!==body.publish||prior.key!==(body.publish?body.recipientKey:undefined)){
          fail(409,'이미 다른 공개 처리에 사용된 요청입니다.');
        }
        return reply(invoice);
      }
      if(expired||invoice.revision!==body.revision)fail(409,'수강료 보유기간과 최신 내역을 다시 확인해 주세요.');
      const recipient=recipientFor(invoice);
      if(body.publish?(!recipient||recipient.key!==body.recipientKey):!prior?.key){
        fail(409,'현재 보호자 연결과 공개 상태를 확인해 주세요.');
      }
      const denied=authenticate();if(denied)return denied;
      invoice.guardianRelease={requestId:body.requestId,publish:body.publish,...(body.publish?{key:recipient.key}:{})};
      if(!body.publish)checkout?.stop(invoice,at);
      invoice.revision++;
      return {...reply(invoice),...audit(invoice,body.publish?'guardian-release':'guardian-withdraw',body.reference,
        body.publish?recipient.parent.id:undefined)};
    }
    if(action==='payment-check'){
      if(expired||!payments?.configured)fail(409,'결제사 조회 설정과 청구 보유기간을 확인해 주세요.');
      if(payments.validateRequest(invoice,body,at)==='existing')return reply(invoice);
      const denied=authenticate();if(denied)return denied;
      payments.request(invoice,user,body,at);
      return {...reply(invoice),...audit(invoice,'payment-check',body.reference)};
    }
    if(action==='adjust'){
      if(expired)fail(409,'보유기간이 종료된 기록은 변경할 수 없습니다.');
      if(!positive(body.amount))fail(400,'정정할 청구 금액을 원 단위로 입력해 주세요.');
      const history=invoice.chargeHistory??[];
      const prior=history.find(change=>change.id===body.requestId);
      if(prior){
        if(prior.amount!==body.amount||prior.reference!==body.reference)fail(409,'이미 다른 청구 정정에 사용된 요청입니다.');
        return reply(invoice);
      }
      if(body.amount===invoice.amount||history.length>=50)fail(409,'변경할 청구 금액과 이전 정정을 확인해 주세요.');
      if(body.revision!==invoice.revision)fail(409,'수강료 기록이 바뀌었습니다. 최신 내역을 다시 확인해 주세요.');
      totals(body.amount,invoice.entries);
      const denied=authenticate();
      if(denied)return denied;
      invoice.chargeHistory=[...history,{id:body.requestId,at,before:invoice.amount,amount:body.amount,reference:body.reference}];
      invoice.amount=body.amount;
      delete invoice.guardianRelease;
      invoice.revision++;
      return {...reply(invoice),...audit(invoice,'adjust',body.reference)};
    }
    if(action==='entry'){
      if(expired)fail(409,'보유기간이 종료된 기록은 변경할 수 없습니다.');
      const data=entryData(body,at);
      const prior=invoice.entries.find(entry=>entry.id===body.requestId);
      if(prior){
        const {id,recordedAt,...saved}=prior;
        if(JSON.stringify(saved)!==JSON.stringify(data))fail(409,'이미 다른 거래에 사용된 요청입니다.');
        return reply(invoice);
      }
      const entry={id:body.requestId,recordedAt:at,...data};
      const reversals=new Set(invoice.entries.filter(previous=>previous.kind==='reverse').map(previous=>previous.targetId));
      if(invoice.entries.some(previous=>previous.kind===entry.kind&&!reversals.has(previous.id)&&
        previous.reference.toLowerCase()===entry.reference.toLowerCase())){
        fail(409,'같은 증빙 번호로 기록한 작업이 있습니다. 기존 내역을 확인해 주세요.');
      }
      if(entry.kind==='reverse'){
        const target=invoice.entries.find(previous=>previous.id===entry.targetId);
        if(!target||target.kind==='reverse'||target.source==='payment_relay'||reversals.has(target.id)||
           invoice.receipts?.some(record=>record.paymentId===target.id&&!record.voidedAt)){
          fail(409,'정정할 수 있는 거래 기록을 선택해 주세요.');
        }
      }
      if(invoice.entries.length>=200)fail(409,'이 월 청구는 별도 운영 검토가 필요합니다.');
      totals(invoice.amount,[...invoice.entries,entry]);
      if(body.revision!==invoice.revision)fail(409,'수강료 기록이 바뀌었습니다. 최신 내역을 다시 확인해 주세요.');
      const denied=authenticate();
      if(denied)return denied;
      invoice.entries.push(entry);
      invoice.revision++;
      return {...reply(invoice),...audit(invoice,entry.kind,entry.reference)};
    }
    if(action==='extend'&&invoice.lastExtension?.requestId===body.requestId){
      if(invoice.retentionUntil!==body.retentionUntil||invoice.retentionReference!==body.reference)fail(409,'이미 사용된 보유기간 검토 요청입니다.');
      return reply(invoice);
    }
    if(body.revision!==invoice.revision)fail(409,'수강료 기록이 바뀌었습니다. 최신 내역을 다시 확인해 주세요.');
    if(action==='extend'&&(!safeDate(body.retentionUntil)||body.retentionUntil<=Math.max(at,invoice.retentionUntil))){
      fail(400,'기존 보유기간보다 늦은 종료일을 확인해 주세요.');
    }
    if(action==='purge'&&!expired)fail(409,'보유기간이 남은 수강료 기록입니다.');
    const denied=authenticate();
    if(denied)return denied;
    if(action==='extend'){
      invoice.lastExtension={requestId:body.requestId};
      invoice.retentionUntil=body.retentionUntil;
      invoice.retentionReference=body.reference;
      invoice.revision++;
      recovery.queue({type:'tuition_retention_extended',tenantId:invoice.tenantId,subjectId:invoice.studentId,
        recordId:invoice.id,retentionUntil:invoice.retentionUntil,revision:invoice.revision,at});
      return {...reply(invoice),...audit(invoice,'extend',body.reference)};
    }
    state.tuitionInvoices=invoices.filter(row=>row!==invoice);
    if(state.tuitionSettlementJobs)state.tuitionSettlementJobs=state.tuitionSettlementJobs.filter(row=>row.tenantId!==invoice.tenantId);
    recovery.queue({type:'tuition_purged',tenantId:invoice.tenantId,subjectId:invoice.studentId,recordId:invoice.id,at});
    return {purged:true,...audit(invoice,'purge',body.reference)};
  };
}
