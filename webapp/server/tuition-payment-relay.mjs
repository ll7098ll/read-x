import {createHash} from 'node:crypto';
import {lstatSync,readFileSync} from 'node:fs';
import {isAbsolute,join} from 'node:path';
import {assertPlainFile,privateRuntimePath} from './maintenance-lock.mjs';
import {readRelayJson} from './relay-json.mjs';
import {validateSettlementRows} from './tuition-settlement.mjs';

const bad=()=>Error('검토한 결제 조회 HTTPS 주소와 비공개 자격 증명을 확인해 주세요.');
const digest=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const transactionId=value=>typeof value==='string'&&/^[A-Za-z0-9._:-]{6,150}$/.test(value);
const pageToken=value=>typeof value==='string'&&/^[A-Za-z0-9._-]{6,160}$/.test(value);
export const tossOrigin='https://api.tosspayments.com';
const tossPaymentMethods=new Map([['카드','card'],['계좌이체','bank']]);
const tossUnpaid=new Set(['READY','IN_PROGRESS','WAITING_FOR_DEPOSIT','ABORTED','EXPIRED']);
const providerDate=/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,3})?(?:Z|[+-]\d\d:\d\d)$/;

export function providerTime(value){
 if(typeof value!=='string'||!providerDate.test(value))return NaN;
 const localClock=value.slice(0,19),wall=Date.parse(localClock+'Z');
 if(!Number.isFinite(wall)||new Date(wall).toISOString().slice(0,19)!==localClock)return NaN;
 return Date.parse(value);
}

export function tossPaidReceipt(value){
 const method=tossPaymentMethods.get(value?.method);
 const paidAt=providerTime(value?.approvedAt);
 const transactionIdValue=value?.lastTransactionKey??value?.transactionKey;
 const amount=value?.totalAmount;
 if(value?.status!=='DONE'||!method||!Number.isSafeInteger(amount)||amount<=0||value.balanceAmount!==amount||
    !(value.cancels===null||Array.isArray(value.cancels)&&value.cancels.length===0)||
    !Number.isSafeInteger(paidAt)||paidAt<=0||!transactionId(transactionIdValue))return null;
 return {amount,method,paidAt,transactionId:transactionIdValue};
}

export function createTossTuitionLookup({merchantId,secretKey,request=fetch}){
 const authorization='Basic '+Buffer.from(secretKey+':','utf8').toString('base64');
 return {provider:'toss-payments',binding:digest([tossOrigin,merchantId,'order-lookup-v1']),async lookup(orderId){
  if(typeof orderId!=='string'||!/^[a-zA-Z0-9_=-]{6,64}$/.test(orderId))return {status:'mismatch'};
  try{
   const response=await request(tossOrigin+'/v1/payments/orders/'+encodeURIComponent(orderId),{
    method:'GET',redirect:'error',cache:'no-store',signal:AbortSignal.timeout(8000),
    headers:{Authorization:authorization,Accept:'application/json'}
   });
   const value=await readRelayJson(response,32_768);
   if(!response.ok){
    if(response.status===404&&value?.code==='NOT_FOUND_PAYMENT')return {status:'not_found'};
    if(response.status>=500||[408,429].includes(response.status)||
       response.status===403&&value?.code==='FORBIDDEN_CONSECUTIVE_REQUEST')return {status:'retry'};
    return {status:'failed'};
   }
   if(value?.mId!==merchantId||value.orderId!==orderId||value.currency!=='KRW')return {status:'mismatch'};
   if(tossUnpaid.has(value.status))return {status:'unpaid'};
   if(value.status==='CANCELED')return {status:'canceled'};
   const receipt=tossPaidReceipt(value);
   if(!receipt)return {status:'mismatch'};
   return {status:'paid',method:receipt.method,amount:receipt.amount,occurredAt:receipt.paidAt,
    providerPaymentHash:digest([merchantId,receipt.transactionId])};
  }catch{return {status:'retry'};}
 }};
}

export function tuitionCheckoutUrl(value,origin){
 if(typeof value!=='string'||value.length>2048)return null;
 try{
  const url=new URL(value);
  return url.protocol==='https:'&&url.origin===origin&&!url.username&&!url.password&&!url.hash?url.href:null;
 }catch{return null;}
}

export function createTuitionPaymentRelay({url,token,merchantId,checkoutOrigin,returnUrl,refundEnabled=false,settlementEnabled=false,checkoutOnly=false,request=fetch}){
 const binding=digest([url,merchantId]);
 const send=async(body,orderId,maxBytes)=>{
  try{
   const response=await request(url,{method:'POST',redirect:'error',signal:AbortSignal.timeout(8000),
    headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},
    body:JSON.stringify(body)});
   if(maxBytes&&response.status===202){
    await response.body?.cancel().catch(()=>{});
    return {error:'retry'};
   }
   if(!response.ok){
    await response.body?.cancel().catch(()=>{});
    return {error:response.status>=500||[408,429].includes(response.status)?'retry':'failed'};
   }
   const value=await readRelayJson(response,maxBytes);
   return value?.merchantId===merchantId&&(orderId===undefined||value.orderId===orderId)?{value}:{error:'mismatch'};
  }catch{return {error:'retry'};}
 };
 const status=value=>{
   if(value.kind!=='readx-tuition-order-status')return {status:'mismatch'};
   if(['unpaid','canceled','closed'].includes(value.status))return {status:value.status};
   if(value.status!=='paid'||value.currency!=='KRW'||value.amount<=0||!Number.isSafeInteger(value.amount)||
      !['card','bank'].includes(value.method)||!Number.isSafeInteger(value.paidAt)||
      !transactionId(value.transactionId))return {status:'mismatch'};
   return {status:'paid',amount:value.amount,occurredAt:value.paidAt,method:value.method,providerPaymentHash:digest([merchantId,value.transactionId])};
 };
 const lookup=async orderId=>{
  const {value,error}=await send({kind:'readx-tuition-order-lookup',orderId},orderId);
  return error?{status:error}:status(value);
 };
 const checkout=checkoutOrigin&&returnUrl?{
  binding:digest([binding,checkoutOrigin,returnUrl]),origin:checkoutOrigin,
  async open({orderId,amount,expiresAt}){
   const {value,error}=await send({kind:'readx-tuition-checkout-open',orderId,amount,currency:'KRW',expiresAt,returnUrl},orderId);
   if(error)return {status:error};
   if(value.kind==='readx-tuition-order-status')return status(value);
   const checkoutUrl=tuitionCheckoutUrl(value.checkoutUrl,checkoutOrigin);
   if(value.kind!=='readx-tuition-checkout-session'||value.amount!==amount||value.currency!=='KRW'||!checkoutUrl||
      !Number.isSafeInteger(value.expiresAt)||value.expiresAt>expiresAt)return {status:'mismatch'};
   return {status:'ready',url:checkoutUrl,expiresAt:value.expiresAt};
  },
  async close(orderId){
   const {value,error}=await send({kind:'readx-tuition-checkout-close',orderId},orderId);
   return error?{status:error}:status(value);
  }
 }:null;
 const refund=refundEnabled?{
  binding:digest([binding,'refund-v1']),
  hostedOrdersOnly:checkoutOnly,
  async request({orderId,refundId,paymentHash,amount,remaining,phase,expiresAt}){
   const operation=phase==='requested'?'apply':phase==='closing'?'close':'status';
   const {value,error}=await send({kind:'readx-tuition-refund-'+operation,orderId,refundId,paymentHash,amount,
    currency:'KRW',...(operation==='apply'?{expectedRefundable:remaining,expiresAt}:{})},orderId);
   if(error)return {status:error};
   if(value.kind!=='readx-tuition-refund-status'||value.refundId!==refundId||value.amount!==amount||value.currency!=='KRW'||
      !transactionId(value.paymentTransactionId)||digest([merchantId,value.paymentTransactionId])!==paymentHash)return {status:'mismatch'};
   if(['closed','pending'].includes(value.status))return {status:value.status};
   if(value.status!=='refunded'||value.destination!=='original'||!Number.isSafeInteger(value.refundedAt)||
      !transactionId(value.refundTransactionId)||value.refundTransactionId===value.paymentTransactionId)return {status:'mismatch'};
   return {status:'refunded',occurredAt:value.refundedAt,providerRefundHash:digest(['refund-v1',merchantId,value.refundTransactionId])};
  }
 }:null;
 const settlement=settlementEnabled?{
  binding:digest([binding,checkoutOnly?'settlement-checkout-v1':'settlement-v1']),
  hostedOrdersOnly:checkoutOnly,
  async query({from,through,id}){
   const rows=[],seen=new Set();
   let snapshot,total,cursor=null;
   for(let page=1;page<=10;page++){
    const {value,error}=await send({kind:'readx-tuition-settlement-query',queryId:id,currency:'KRW',basis:'transaction_day',
     from,through,page,limit:50,...(snapshot?{snapshot,cursor}:{})},undefined,32768);
    if(error)return {status:error};
    if(value.kind!=='readx-tuition-settlement-page'||value.queryId!==id||value.currency!=='KRW'||value.basis!=='transaction_day'||
       value.from!==from||value.through!==through||value.page!==page||!pageToken(value.snapshot)||
       snapshot&&(value.snapshot!==snapshot||value.total!==total)||!Number.isSafeInteger(value.total)||value.total<0||value.total>500||
       !Array.isArray(value.rows)||value.rows.length>50||
       typeof value.complete!=='boolean'||(value.complete?value.next!==null:!pageToken(value.next)||seen.has(value.next))){
     return {status:'mismatch'};
    }
    for(const row of value.rows){
     if(!transactionId(row?.transactionId)||checkoutOnly&&(typeof row.orderId!=='string'||!/^RXC-[a-f0-9]{32}$/.test(row.orderId))){
      return {status:'mismatch'};
     }
     rows.push({kind:row.kind,hash:digest(row.kind==='receive'?[merchantId,row.transactionId]:['refund-v1',merchantId,row.transactionId]),
      orderId:row.orderId,occurredAt:row.occurredAt,amount:row.amount,fee:row.fee,payoutAmount:row.payoutAmount,payoutDay:row.payoutDay});
    }
    if(!validateSettlementRows(rows,from,through)||(value.complete?rows.length!==value.total:
       !value.rows.length||rows.length>=value.total))return {status:'mismatch'};
    if(value.complete)return {status:'ready',rows};
    snapshot=value.snapshot;total=value.total;cursor=value.next;seen.add(cursor);
   }
   return {status:'mismatch'};
  }
 }:null;
 return {binding,lookup,checkout,refund,settlement,...(checkoutOnly?{manualLookupEnabled:false}:{})};
}

export function readTuitionPaymentRelay(binding,env=process.env){
 const path=env.READX_TUITION_PAYMENT_FILE||(env.CREDENTIALS_DIRECTORY&&env.READX_TUITION_PAYMENT_CREDENTIAL==='1'&&
  join(env.CREDENTIALS_DIRECTORY,'tuition-payment-relay.json'));
 if(!path){
  if(binding?.tuitionPaymentRelayOrigin||binding?.tuitionCheckoutOrigin||binding?.tuitionProviderRefundEnabled||
     binding?.tuitionSettlementEnabled||env.READX_TUITION_PAYMENT_CREDENTIAL==='1')throw bad();
  return null;
 }
 if(!binding?.tuitionPaymentRelayOrigin||!isAbsolute(path))throw bad();
 try{
  const file=privateRuntimePath(path);assertPlainFile(file);
  if(lstatSync(file).size>8192)throw bad();
  const settings=JSON.parse(readFileSync(file,'utf8'));
  if(settings.kind!=='readx-tuition-payment-relay'||typeof settings.merchantId!=='string'||
     !/^[A-Za-z0-9][A-Za-z0-9_-]{2,79}$/.test(settings.merchantId))throw bad();
  if(settings.transport==='toss-payments-lookup'){
   if(binding.tuitionPaymentRelayOrigin!==tossOrigin||binding.tuitionCheckoutOrigin||binding.tuitionProviderRefundEnabled||
      binding.tuitionSettlementEnabled||'url' in settings||'token' in settings||'checkoutOnly' in settings||typeof settings.secretKey!=='string'||
      !/^live_sk_[a-zA-Z0-9_-]{16,200}$/.test(settings.secretKey))throw bad();
   return createTossTuitionLookup({merchantId:settings.merchantId,secretKey:settings.secretKey});
  }
  const url=new URL(settings.url);
  if(settings.transport!==undefined||binding.tuitionPaymentRelayOrigin===tossOrigin||url.protocol!=='https:'||url.origin!==binding.tuitionPaymentRelayOrigin||
     url.username||url.password||url.search||url.hash||typeof settings.token!=='string'||
     !/^[\x21-\x7e]{16,4096}$/.test(settings.token)||settings.checkoutOnly!==undefined&&typeof settings.checkoutOnly!=='boolean'||
     settings.checkoutOnly&&!binding.tuitionCheckoutOrigin)throw bad();
  return createTuitionPaymentRelay({url:url.href,merchantId:settings.merchantId,token:settings.token,
    checkoutOrigin:binding.tuitionCheckoutOrigin,returnUrl:binding.tuitionCheckoutOrigin?binding.publicOrigin+'/#/parent/account':undefined,
    refundEnabled:binding.tuitionProviderRefundEnabled,settlementEnabled:binding.tuitionSettlementEnabled,checkoutOnly:settings.checkoutOnly});
 }catch{throw bad();}
}
