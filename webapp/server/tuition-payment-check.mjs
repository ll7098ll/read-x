import {activeAccount} from '../shared/organization.mjs';
import {restrictionIds} from '../shared/processing-restrictions.mjs';
import {recordVerifiedTuitionPayment,tuitionOrderId,tuitionTotals} from './tuition-ledger.mjs';

const maxAttempts=4,deadline=900000;
const fail=(status,message)=>{throw Object.assign(Error(message),{status});};
const pending=check=>check?.status==='waiting';

export function createTuitionPaymentCheck({relay,transact,recovery,vault,onError=()=>{}}){
 const configured=!!relay&&relay.manualLookupEnabled!==false;
 const view=invoice=>({
  ...(configured?{paymentLookupConfigured:true,paymentOrderId:tuitionOrderId(invoice)}:{}),
  ...(relay?.provider==='toss-payments'?{paymentLookupProvider:relay.provider}:{}),
  ...(invoice.paymentCheck?{paymentCheck:{status:invoice.paymentCheck.status,requestedAt:invoice.paymentCheck.requestedAt,
   checkedAt:invoice.paymentCheck.checkedAt??null}}:{})
 });
 const validateRequest=(invoice,body,at)=>{
  const current=invoice.paymentCheck;
  if(current?.id===body.requestId){
   if(current.reference!==body.reference)fail(409,'이미 다른 결제 확인에 사용된 요청입니다.');
   return 'existing';
  }
  if(pending(current)&&current.requestedAt+deadline>at)fail(409,'이 청구의 이전 결제 조회 결과를 먼저 확인해 주세요.');
  if(invoice.revision!==body.revision)fail(409,'수강료 기록이 바뀌었습니다. 최신 내역을 다시 확인해 주세요.');
  const balance=tuitionTotals(invoice.amount,invoice.entries).balance;
  if(balance<=0||invoice.entries.length>=200)fail(409,'미납 금액과 수납 기록을 확인해 주세요.');
  if(invoice.entries.some(row=>row.kind==='receive'&&row.reference.toLowerCase()===body.reference.toLowerCase())){
   fail(409,'같은 수납 증빙 번호가 이미 있습니다.');
  }
 };
 const request=(invoice,user,body,at)=>{
  invoice.revision++;
  invoice.paymentCheck={id:body.requestId,reference:body.reference,ownerId:user.id,ownerRevision:user.revision,
   expectedRevision:invoice.revision,amount:tuitionTotals(invoice.amount,invoice.entries).balance,binding:relay.binding,
   status:'waiting',attempts:0,requestedAt:at,nextAt:at};
 };
 const allowed=(s,invoice,check,at,blocked)=>{
  const owner=s.users.find(u=>u.id===check.ownerId&&u.tenantId===invoice.tenantId);
  const student=s.users.find(u=>u.id===invoice.studentId&&u.tenantId===invoice.tenantId&&u.role==='student');
  return !!student&&!student.deletedAt&&!blocked.has(student.id)&&owner?.role==='teacher'&&owner.isOwner&&
   !owner.deletedAt&&!owner.restoreCredentialHold&&!owner.mustChangePassword&&activeAccount(owner,at)&&
   !blocked.has(owner.id)&&owner.revision===check.ownerRevision&&check.binding===relay.binding&&
   invoice.retentionUntil>at&&invoice.revision===check.expectedRevision&&at<check.requestedAt+deadline;
 };
 const claim=(s,at)=>{
  const blocked=restrictionIds(s,at);
  for(const invoice of s.tuitionInvoices??[]){
   const check=invoice.paymentCheck;
   if(!pending(check)||check.nextAt>at)continue;
   if(check.attempts>=maxAttempts||check.requestedAt+deadline<=at){check.status='unavailable';check.checkedAt=at;continue;}
   if(!allowed(s,invoice,check,at,blocked)){check.status='review_required';check.checkedAt=at;continue;}
   check.attempts++;check.nextAt=at+15000*2**(check.attempts-1);
   return {invoiceId:invoice.id,tenantId:invoice.tenantId,requestId:check.id,orderId:tuitionOrderId(invoice),attempt:check.attempts};
  }
 };
 const auditFor=(invoice,status)=>({tenantId:invoice.tenantId,subjects:[invoice.studentId],resourceId:invoice.id,status});
 const settle=(s,at,task,reply)=>{
  const invoice=s.tuitionInvoices?.find(row=>row.id===task.invoiceId&&row.tenantId===task.tenantId);
  const check=invoice?.paymentCheck;
  if(!pending(check)||check.id!==task.requestId||check.attempts!==task.attempt)return;
  let status=reply.status;
  if(!allowed(s,invoice,check,at,restrictionIds(s,at)))status='review_required';
  if(status==='paid'){
   const balance=tuitionTotals(invoice.amount,invoice.entries).balance;
   if(reply.amount!==check.amount||reply.amount!==balance||reply.occurredAt<invoice.issuedAt||reply.occurredAt>at||
      s.tuitionInvoices.some(row=>row.entries.some(entry=>entry.providerPaymentHash===reply.providerPaymentHash))){
    status='mismatch';
   }else{
    const entry={id:check.id,kind:'receive',source:'payment_relay',reference:check.reference,amount:reply.amount,
     method:reply.method,occurredAt:reply.occurredAt,recordedAt:at,providerPaymentHash:reply.providerPaymentHash,providerOrderId:task.orderId};
    recordVerifiedTuitionPayment({invoice,entry,recovery,vault,at});
    status='posted';
   }
  }
  check.checkedAt=at;
  check.status=status==='retry'?(check.attempts>=maxAttempts?'unavailable':'waiting'):status==='closed'?'canceled':status;
  return {audit:auditFor(invoice,status==='posted'?200:status==='retry'?503:409),syncRecovery:status==='posted'};
 };
 let working=false;
 const run=async()=>{
  if(!configured||working)return;
  working=true;
  try{
   const task=transact(claim,'local/tuition.payment-check');
   if(!task)return;
   const reply=await relay.lookup(task.orderId);
   transact((s,at)=>settle(s,at,task,reply),'local/tuition.payment-result');
  }catch{onError();}finally{working=false;}
 };
 return {configured,view,validateRequest,request,run};
}
