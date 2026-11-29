import {activeAccount} from '../shared/organization.mjs';
import {restrictionIds} from '../shared/processing-restrictions.mjs';
import {recordVerifiedTuitionPayment,tuitionAccountingHash,tuitionProviderOrderId,tuitionRefundKey,tuitionRefundLimit} from './tuition-ledger.mjs';

const approvalWindow=15*60000;
const fail=(status,message)=>{throw Object.assign(Error(message),{status});};
const publicId=id=>'RXF-'+id.replaceAll('-','');
const eventFor=(invoice,r,at)=>({tenantId:invoice.tenantId,subjectId:invoice.studentId,recordId:invoice.id,entryId:r.id,at});
const stop=(r,at)=>{r.phase='closing';r.nextAt=at;};

export function refundReservationMatches(invoice,r){
 const target=invoice.entries.find(row=>row.id===r.targetId);
 const limit=tuitionRefundLimit(invoice,target);
 return !!target&&r.paymentHash===target.providerPaymentHash&&r.orderId===tuitionProviderOrderId(invoice,target)&&
   r.baseHash===tuitionAccountingHash(invoice)&&Number.isSafeInteger(r.amount)&&r.amount>0&&r.amount<=limit.allowed&&
   r.remaining===limit.providerRemaining&&invoice.entries.length<200;
}

export function createTuitionRefunds({client,randomUUID,transact,recovery,vault,onError=()=>{}}){
 const supported=(invoice,entry)=>!!entry&&(!client?.hostedOrdersOnly||
  /^RXC-[a-f0-9]{32}$/.test(tuitionProviderOrderId(invoice,entry)));
 const resultView=r=>({refundId:publicId(r.id),amount:r.amount,status:r.status});
 const view=invoice=>{
  if(invoice.refund){
   const r=invoice.refund,connected=client?.binding===r.binding,status=r.review||!connected?'review':r.phase;
   return {providerRefund:{...resultView({...r,status}),canStop:connected&&r.phase!=='closing'}};
  }
  const canRequest=client&&!invoice.checkout&&invoice.paymentCheck?.status!=='waiting'&&invoice.entries.length<200;
  const options=canRequest?invoice.entries.filter(entry=>supported(invoice,entry)).map(entry=>({id:entry.id,reference:entry.reference,
   amount:tuitionRefundLimit(invoice,entry).allowed})).filter(row=>row.amount>0):[];
  return {...(invoice.lastRefund?{providerRefund:resultView(invoice.lastRefund)}:{}),...(options.length?{refundOptions:options}:{})};
 };
 const validateRequest=(invoice,body,at)=>{
  const previous=[invoice.refund,invoice.lastRefund].find(r=>r?.requestId===body.requestId)||
   invoice.entries.find(entry=>entry.providerRefundRequestId===body.requestId);
  if(previous){
   if(previous.targetId!==body.targetId||previous.amount!==body.amount||previous.reference!==body.reference){
    fail(409,'이미 다른 환불에 사용된 요청입니다.');
   }
   return;
  }
  if(!client||invoice.revision!==body.revision||invoice.retentionUntil<=at||invoice.refund||invoice.checkout||
     invoice.paymentCheck?.status==='waiting'||invoice.entries.length>=200){
   fail(409,'현재 청구와 결제사 환불 설정을 다시 확인해 주세요.');
  }
  const target=invoice.entries.find(row=>row.id===body.targetId);
  const limit=tuitionRefundLimit(invoice,target);
  if(!supported(invoice,target)||!Number.isSafeInteger(body.amount)||body.amount<=0||body.amount>limit.allowed){
   fail(409,'원래 결제 건과 환불 가능한 금액을 확인해 주세요.');
  }
  if(invoice.entries.some(row=>row.kind==='refund'&&row.reference.toLowerCase()===body.reference.toLowerCase())){
   fail(409,'이미 사용된 환불 증빙 번호입니다.');
  }
  return {target,limit};
 };
 const request=(invoice,user,body,at,{target,limit})=>{
  const r={id:randomUUID(),requestId:body.requestId,reference:body.reference,targetId:target.id,amount:body.amount,
   orderId:tuitionProviderOrderId(invoice,target),remaining:limit.providerRemaining,paymentHash:target.providerPaymentHash,
   baseHash:tuitionAccountingHash(invoice),binding:client.binding,ownerId:user.id,ownerRevision:user.revision,
   approvedAt:at,expiresAt:Math.min(at+approvalWindow,invoice.retentionUntil)};
  invoice.refund={...r,phase:'requested',attempt:0,nextAt:at};
  invoice.revision++;
  recovery.queue({...eventFor(invoice,r,at),type:'tuition_refund_opened',baseHash:r.baseHash,
   payload:vault.seal(r,tuitionRefundKey(invoice.tenantId,invoice.id,r.id))});
 };
 const validateStop=(invoice,body)=>{
  if(!client||invoice.refund?.binding!==client.binding||invoice.revision!==body.revision)fail(409,'현재 환불 요청 상태를 확인해 주세요.');
  return invoice.refund.phase!=='closing';
 };
 const authorized=(s,invoice,r,at)=>{
  const owner=s.users.find(u=>u.id===r.ownerId&&u.tenantId===invoice.tenantId);
  const blocked=restrictionIds(s,at);
  return owner?.role==='teacher'&&owner.isOwner&&!owner.deletedAt&&!owner.restoreCredentialHold&&!owner.mustChangePassword&&
   activeAccount(owner,at)&&owner.revision===r.ownerRevision&&!blocked.has(owner.id)&&!blocked.has(invoice.studentId)&&
   r.expiresAt>at&&refundReservationMatches(invoice,r);
 };
 const claim=(s,at)=>{
  const invoice=(s.tuitionInvoices??[]).filter(row=>row.refund?.binding===client.binding&&row.refund.nextAt<=at)
   .sort((a,b)=>a.refund.nextAt-b.refund.nextAt)[0];
  if(!invoice)return;
  const r=invoice.refund;
  if(r.phase!=='closing'&&!authorized(s,invoice,r,at))stop(r,at);
  r.attempt++;r.nextAt=at+15000;
  return {...eventFor(invoice,r,at),refundId:publicId(r.id),phase:r.phase,attempt:r.attempt,orderId:r.orderId,
   paymentHash:r.paymentHash,amount:r.amount,remaining:r.remaining,expiresAt:r.expiresAt};
 };
 const settle=(s,at,task,reply)=>{
  const invoice=s.tuitionInvoices?.find(row=>row.id===task.recordId&&row.tenantId===task.tenantId);
  const r=invoice?.refund;
  if(r?.id!==task.entryId||r.attempt!==task.attempt)return;
  const audit=status=>({tenantId:invoice.tenantId,subjects:[invoice.studentId],resourceId:invoice.id,status});
  if(reply.status==='refunded'||reply.status==='closed'){
   if(reply.status==='refunded'){
    if(!refundReservationMatches(invoice,r)||reply.occurredAt<Math.floor(r.approvedAt/1000)*1000||reply.occurredAt>at||
       s.tuitionInvoices.some(row=>row.entries.some(entry=>entry.providerRefundHash===reply.providerRefundHash))){
     stop(r,at);r.review=true;r.nextAt=at+60000;return {audit:audit(409)};
    }
    const target=invoice.entries.find(entry=>entry.id===r.targetId);
    const entry={id:r.id,kind:'refund',source:'payment_relay',targetId:target.id,reference:r.reference,amount:r.amount,
     method:target.method,occurredAt:reply.occurredAt,recordedAt:at,providerRefundHash:reply.providerRefundHash,
     providerRefundRequestId:r.requestId};
    recordVerifiedTuitionPayment({invoice,entry,recovery,vault,at});
   }else{
    recovery.queue({...eventFor(invoice,r,at),type:'tuition_refund_closed'});
    invoice.revision++;
   }
   invoice.lastRefund={id:r.id,targetId:r.targetId,reference:r.reference,requestId:r.requestId,amount:r.amount,status:reply.status};
   delete invoice.refund;
   return {audit:audit(200),syncRecovery:true};
  }
  if(task.phase!==r.phase)return;
  if(reply.status==='pending'){if(r.phase!=='closing')r.phase='poll';return;}
  if(reply.status==='retry'&&(r.phase==='poll'||r.phase==='requested'&&r.attempt<3))return;
  stop(r,at);
  r.review=true;r.nextAt=at+60000;
  return {audit:audit(reply.status==='retry'?503:409)};
 };
 let working=false;
 const run=async()=>{
  if(!client||working)return;
  working=true;
  try{
   const task=transact(claim,'local/tuition.refund-claim');
   if(!task)return;
   const reply=await client.request(task);
   transact((s,at)=>settle(s,at,task,reply),'local/tuition.refund-result');
  }catch{onError();}finally{working=false;}
 };
 return {view,validateRequest,request,validateStop,stop:(invoice,at)=>stop(invoice.refund,at),run};
}
