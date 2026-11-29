import {restrictionIds} from '../shared/processing-restrictions.mjs';
import {guardianRecipient,recordVerifiedTuitionPayment,tuitionAccountingHash,tuitionCheckoutOrderId,tuitionTotals} from './tuition-ledger.mjs';
import {tuitionCheckoutUrl} from './tuition-payment-relay.mjs';

const windowMs=10*60000;
const fail=(status,message)=>{throw Object.assign(Error(message),{status});};
const orderId=tuitionCheckoutOrderId;
export const tuitionCheckoutLinkKey=(invoice,id)=>({tenantId:invoice.tenantId,id:'tuition-checkout:'+invoice.id+':'+id});
const eventFor=(invoice,checkout,at)=>({tenantId:invoice.tenantId,subjectId:invoice.studentId,recordId:invoice.id,entryId:checkout.id,at});

export function createTuitionCheckout({relay,enabled,randomUUID,transact,recovery,vault,onError=()=>{}}){
 const client=relay?.checkout;
 const configured=!!(client&&enabled);
 const guardKey=(state,invoice,at)=>{
  if(!configured||invoice.retentionUntil<=at||!invoice.guardianRelease?.key)return null;
  const student=state.users.find(u=>u.id===invoice.studentId&&u.tenantId===invoice.tenantId&&u.role==='student');
  const recipient=guardianRecipient(state,student,at,restrictionIds(state,at));
  return recipient?.key===invoice.guardianRelease.key?recipient.key:null;
 };
 const ownerView=invoice=>invoice.checkout?{
  status:invoice.checkout.review||client?.binding!==invoice.checkout.binding?'review':invoice.checkout.phase,
  orderId:orderId(invoice.checkout.id)
 }:undefined;
 const eligible=(invoice,balance,at)=>balance>0&&invoice.entries.length<200&&invoice.retentionUntil>=at+windowMs&&
  invoice.paymentCheck?.status!=='waiting'&&!invoice.refund;
 const guardianView=(invoice,balance,at)=>{
  if(!configured)return {};
  const checkout=invoice.checkout;
  const result={revision:invoice.revision,canStart:!checkout&&eligible(invoice,balance,at)};
  if(!checkout)return {onlinePayment:result};
  if(checkout.binding!==client.binding||checkout.guardianKey!==invoice.guardianRelease?.key){
   return {onlinePayment:{...result,status:'closing'}};
  }
  const visible=!checkout.review&&checkout.phase==='open'&&checkout.link&&checkout.linkExpiresAt>at;
  const url=visible?tuitionCheckoutUrl(vault.open(checkout.link,tuitionCheckoutLinkKey(invoice,checkout.id)),client.origin):null;
  const expired=checkout.expiresAt<=at||checkout.linkExpiresAt&&checkout.linkExpiresAt<=at;
  return {onlinePayment:{...result,status:checkout.review?'review':expired?'closing':checkout.phase,...(url?{url}:{})}};
 };
 const closeLocally=(checkout,at)=>{
  checkout.phase='closing';
  checkout.nextAt=at;
  delete checkout.link;
  delete checkout.linkExpiresAt;
 };
 const request=(invoice,body,at,cancel)=>{
  if(!configured)fail(409,'학원의 온라인 결제 연결 상태를 확인해 주세요.');
  const previous=invoice.checkout;
  if(!cancel&&previous?.startedRevision===body.revision&&body.amount===previous.amount&&body.confirmed===true)return;
  if(body.revision!==invoice.revision)fail(409,'수강료 상태가 바뀌었습니다. 최신 내역을 다시 확인해 주세요.');
  if(cancel){
   if(previous&&previous.phase!=='closing')closeLocally(previous,at);
   return;
  }
  const balance=tuitionTotals(invoice.amount,invoice.entries).balance;
  if(previous||!eligible(invoice,balance,at))fail(409,'미납액과 기존 결제창 상태를 확인해 주세요.');
  if(body.confirmed!==true||body.amount!==balance)fail(409,'현재 미납액을 확인한 뒤 결제창을 요청해 주세요.');
  const checkout={id:randomUUID(),amount:balance,baseHash:tuitionAccountingHash(invoice),binding:client.binding,
   guardianKey:invoice.guardianRelease.key,startedRevision:invoice.revision,openedAt:at,expiresAt:at+windowMs,
   phase:'preparing',nextAt:at,attempt:0};
  invoice.checkout=checkout;
  invoice.revision++;
  recovery.queue({...eventFor(invoice,checkout,at),type:'tuition_checkout_opened',amount:checkout.amount,
   baseHash:checkout.baseHash,binding:checkout.binding,expiresAt:checkout.expiresAt});
 };
 const claim=(s,at)=>{
  const invoice=(s.tuitionInvoices??[]).filter(row=>row.checkout?.binding===client.binding&&row.checkout.nextAt<=at)
   .sort((a,b)=>a.checkout.nextAt-b.checkout.nextAt)[0];
  if(!invoice)return;
  const checkout=invoice.checkout;
  if(checkout.phase!=='closing'&&(checkout.expiresAt<=at||
     checkout.linkExpiresAt&&checkout.linkExpiresAt<=at||guardKey(s,invoice,at)!==checkout.guardianKey)){
   closeLocally(checkout,at);
  }
  checkout.attempt++;
  checkout.nextAt=at+15000;
  return {...eventFor(invoice,checkout,at),orderId:orderId(checkout.id),phase:checkout.phase,attempt:checkout.attempt,
   amount:checkout.amount,expiresAt:checkout.expiresAt};
 };
 const settle=(s,at,task,reply)=>{
  const invoice=s.tuitionInvoices?.find(row=>row.id===task.recordId&&row.tenantId===task.tenantId);
  const checkout=invoice?.checkout;
  if(checkout?.id!==task.entryId||checkout.attempt!==task.attempt)return;
  const audit=status=>({tenantId:invoice.tenantId,subjects:[invoice.studentId],resourceId:invoice.id,status});
  if(reply.status==='paid'||reply.status==='closed'){
   if(reply.status==='paid'){
    if(reply.amount!==checkout.amount||tuitionAccountingHash(invoice)!==checkout.baseHash||
       reply.occurredAt<checkout.openedAt||reply.occurredAt>at||
       s.tuitionInvoices.some(row=>row.entries.some(entry=>entry.providerPaymentHash===reply.providerPaymentHash))){
     closeLocally(checkout,at);checkout.review=true;checkout.nextAt=at+60000;
     return {audit:audit(409)};
    }
    const entry={id:checkout.id,kind:'receive',source:'payment_relay',reference:'RXC-'+checkout.id,
     amount:reply.amount,method:reply.method,occurredAt:reply.occurredAt,recordedAt:at,providerPaymentHash:reply.providerPaymentHash,
     providerOrderId:task.orderId,...(reply.occurredAt>checkout.expiresAt?{checkoutApprovedAfterExpiry:true}:{})};
    recordVerifiedTuitionPayment({invoice,entry,recovery,vault,at});
   }else{
    recovery.queue({...eventFor(invoice,checkout,at),type:'tuition_checkout_closed'});
    invoice.revision++;
   }
   delete invoice.checkout;
   return {audit:audit(200),syncRecovery:true};
  }
  if(task.phase!==checkout.phase)return;
  if(reply.status==='ready'&&task.phase==='preparing'&&reply.expiresAt>at&&guardKey(s,invoice,at)===checkout.guardianKey){
   checkout.link=vault.seal(reply.url,tuitionCheckoutLinkKey(invoice,checkout.id));
   checkout.linkExpiresAt=reply.expiresAt;
   checkout.phase='open';
   delete checkout.review;
   return {audit:audit(200)};
  }
  if(['unpaid','retry'].includes(reply.status)&&task.phase==='open')return;
  if(reply.status==='retry'&&task.phase==='preparing'&&checkout.attempt<3)return;
  if(checkout.phase!=='closing')closeLocally(checkout,at);
  checkout.review=['mismatch','failed'].includes(reply.status)||checkout.review;
  checkout.nextAt=at+(checkout.review?60000:15000);
  return {audit:audit(checkout.review?409:503)};
 };
 let working=false;
 const run=async()=>{
  if(!client||working)return;
  working=true;
  try{
   const task=transact(claim,'local/tuition.checkout-claim');
   if(!task)return;
   const reply=await (task.phase==='preparing'?client.open(task):task.phase==='closing'?client.close(task.orderId):relay.lookup(task.orderId));
   transact((s,at)=>settle(s,at,task,reply),'local/tuition.checkout-result');
  }catch{onError();}finally{working=false;}
 };
 const stop=(invoice,at)=>{if(invoice.checkout)closeLocally(invoice.checkout,at);};
 return {configured,request,ownerView,guardianView,run,stop};
}
