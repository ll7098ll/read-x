import {createHash} from 'node:crypto';
import {readRelayJson} from './relay-json.mjs';
import {providerTime,tossOrigin} from './tuition-payment-relay.mjs';

const refundIdPattern=/^RXF-[a-f0-9]{32}$/;
const transactionKey=/^[A-Za-z0-9._:-]{6,150}$/;
const activeStates=['ready','verifying','closing'];
const maxAge=15*60_000,maxAttempts=3;
const amountOK=amount=>Number.isSafeInteger(amount)&&amount>0&&amount<=1_000_000_000;
const paymentHashFor=(merchantId,transactionId)=>createHash('sha256')
 .update(JSON.stringify([merchantId,transactionId])).digest('hex');
const reasonFor=id=>'ReadX refund '+id;

export function createTossCheckoutRefunds({db,settings,now,request,seal,unseal,paidOrder,incidentCheck=()=> 'OK'}){
 db.exec("CREATE TABLE IF NOT EXISTS checkout_refunds(id TEXT PRIMARY KEY, order_id TEXT NOT NULL, amount INTEGER NOT NULL,"+
  " payment_hash TEXT NOT NULL, state TEXT NOT NULL CHECK(state IN ('ready','verifying','closing','closed','refunded')),"+
  " created INTEGER NOT NULL, expires INTEGER, remaining INTEGER, tax_free INTEGER, attempts INTEGER NOT NULL DEFAULT 0,"+
  " last_attempt INTEGER, secret TEXT);"+
  "CREATE UNIQUE INDEX IF NOT EXISTS one_active_checkout_refund ON checkout_refunds(order_id) WHERE state IN ('ready','verifying','closing');");
 for(const row of db.prepare('SELECT id,secret FROM checkout_refunds WHERE secret IS NOT NULL').iterate())unseal(row);
 const get=db.prepare('SELECT * FROM checkout_refunds WHERE id=?');
 const active=db.prepare("SELECT id FROM checkout_refunds WHERE order_id=? AND state IN ('ready','verifying','closing')");
 const inFlight=new Set();
 const auth='Basic '+Buffer.from(settings.secretKey+':','utf8').toString('base64');
 const outcome=(row,payment,status,details={})=>({
  kind:'readx-tuition-refund-status',merchantId:settings.merchantId,orderId:row.order_id,refundId:row.id,
  status,amount:row.amount,currency:'KRW',paymentTransactionId:payment.receipt.transactionId,...details,
 });
 const report=(row,payment)=>row.state==='refunded'?outcome(row,payment,'refunded',unseal(row)):
  outcome(row,payment,row.state==='closed'?'closed':'pending');
 const change=(id,state)=>db.prepare('UPDATE checkout_refunds SET state=? WHERE id=?').run(state,id);

 const provider=async(payment,row,writing=false)=>{
  const path='/v1/payments/'+encodeURIComponent(payment.paymentKey)+(writing?'/cancel':'');
  try{
   const response=await request(tossOrigin+path,{method:writing?'POST':'GET',redirect:'error',cache:'no-store',signal:AbortSignal.timeout(8000),
    headers:{Authorization:auth,Accept:'application/json',...(writing?{'Content-Type':'application/json','Idempotency-Key':'readx-refund-'+row.id}:{})},
    ...(writing?{body:JSON.stringify({cancelReason:reasonFor(row.id),cancelAmount:row.amount,currency:'KRW',
      refundableAmount:row.remaining,taxFreeAmount:row.tax_free})}:{})});
   const value=await readRelayJson(response,65_536);
   if(!response.ok)return {status:'retry'};
   const {receipt,paymentKey}=payment;
   const method=receipt.method==='card'?'카드':'계좌이체';
   if(value?.mId!==settings.merchantId||value.orderId!==row.order_id||value.paymentKey!==paymentKey||
      value.currency!=='KRW'||value.totalAmount!==receipt.amount||value.method!==method||
      providerTime(value.approvedAt)!==receipt.paidAt||
      !['DONE','PARTIAL_CANCELED','CANCELED'].includes(value.status)||
      !Number.isSafeInteger(value.balanceAmount)||value.balanceAmount<0||value.balanceAmount>receipt.amount||
      !(value.cancels===null||Array.isArray(value.cancels)))return {status:'mismatch'};
   const cancels=value.cancels??[],keys=new Set(),matches=[];
   let total=0,unresolved=false;
   for(const item of cancels){
    if(typeof item?.transactionKey!=='string'||!transactionKey.test(item.transactionKey)||
       item.transactionKey===receipt.transactionId||keys.has(item.transactionKey)||!amountOK(item.cancelAmount))return {status:'mismatch'};
    keys.add(item.transactionKey);
    if(item.cancelStatus==='DONE')total+=item.cancelAmount;
    else unresolved=true;
    if(item.cancelReason===reasonFor(row.id))matches.push(item);
   }
   if(total!==receipt.amount-value.balanceAmount||
      value.status==='DONE'&&(total>0||value.lastTransactionKey!==receipt.transactionId&&value.transactionKey!==receipt.transactionId)||
      value.status==='PARTIAL_CANCELED'&&(total<=0||value.balanceAmount<=0)||
      value.status==='CANCELED'&&value.balanceAmount!==0||matches.length>1)return {status:'mismatch'};
   if(matches.length){
    const [item]=matches,refundedAt=providerTime(item.canceledAt);
    if(item.cancelAmount!==row.amount||!row.attempts)return {status:'mismatch'};
    if(item.cancelStatus!=='DONE')return {status:'waiting'};
    if(!Number.isSafeInteger(refundedAt)||refundedAt<Math.max(Math.floor(row.created/1000)*1000,receipt.paidAt)||
       refundedAt>now()||item.taxFreeAmount!==row.tax_free)return {status:'mismatch'};
    return {status:'refunded',details:{destination:'original',refundedAt,refundTransactionId:item.transactionKey}};
   }
   if(unresolved)return {status:'waiting'};
   const balance=value.balanceAmount;
   const tax=value.taxFreeAmount;
   if(!Number.isSafeInteger(tax)||tax<0||tax!==0&&tax!==balance||(value.taxExemptionAmount??0)!==0)return {status:'mismatch'};
   return {status:'clear',balance,taxFree:tax===0?0:row.amount,partial:value.isPartialCancelable===true};
  }catch{return {status:'retry'};}
 };

 const resolve=(row,payment,result)=>{
  if(result.status==='refunded'){
   db.prepare("UPDATE checkout_refunds SET state='refunded',secret=? WHERE id=?").run(seal(row.id,result.details),row.id);
   return outcome(row,payment,'refunded',result.details);
  }
  if(result.status==='mismatch'){
   if(row.state!=='closed')change(row.id,'closing');
   return outcome(row,payment,'mismatch');
  }
 };
 const run=async(body,operation)=>{
  const {orderId,refundId,paymentHash,amount,currency}=body;
  if(settings.refundEnabled!==true||typeof refundId!=='string'||!refundIdPattern.test(refundId)||
     !amountOK(amount)||currency!=='KRW')return null;
  const payment=paidOrder(orderId);
  if(!payment||paymentHash!==paymentHashFor(settings.merchantId,payment.receipt.transactionId)||amount>payment.receipt.amount)return null;
  const applying=operation==='apply',closing=operation==='close',at=now();
  const {expiresAt,expectedRefundable}=body;
  if(applying&&(!Number.isSafeInteger(expiresAt)||expiresAt>at+maxAge||
     !amountOK(expectedRefundable)||expectedRefundable<amount||expectedRefundable>payment.receipt.amount))return null;
  let row=get.get(refundId);
  if(row&&(row.order_id!==orderId||row.amount!==amount||row.payment_hash!==paymentHash))return null;
  if(!payment.paymentKey&&(!closing||row?.attempts))return null;
  if(!row){
   if(operation==='status')return outcome({id:refundId,order_id:orderId,amount},payment,'pending');
   if(applying&&active.get(orderId))return null;
   db.prepare('INSERT INTO checkout_refunds(id,order_id,amount,payment_hash,created,state,expires,remaining) VALUES(?,?,?,?,?,?,?,?)')
    .run(refundId,orderId,amount,paymentHash,at,closing||expiresAt<=at?'closed':'ready',
     applying?expiresAt:null,applying?expectedRefundable:null);
   row=get.get(refundId);
  }
  if(activeStates.includes(row.state)&&applying&&(row.expires!==expiresAt||row.remaining!==expectedRefundable))return null;
  if(!activeStates.includes(row.state))return report(row,payment);
  if(closing){
   change(row.id,row.attempts?'closing':'closed');
   row=get.get(refundId);
   if(row.state==='closed')return report(row,payment);
  }
  if(inFlight.has(row.id))return applying?{retry:true}:report(row,payment);
  if(!applying&&!row.attempts)return report(row,payment);
  inFlight.add(row.id);
  try{
   const found=await provider(payment,row);
   row=get.get(refundId);
   if(row.state==='closed')return report(row,payment);
   const result=resolve(row,payment,found);
   if(result)return result;
   if(!applying||!['ready','verifying'].includes(row.state)||row.expires<=now()||row.attempts>=maxAttempts||
      found.status==='waiting')return report(row,payment);
   if(incidentCheck()!=='OK'||found.status==='retry'||row.last_attempt!==null&&row.last_attempt+10_000>now())return {retry:true};
   if(found.balance!==row.remaining||row.amount<found.balance&&!found.partial||row.attempts&&row.tax_free!==found.taxFree){
    change(row.id,'closing');
    return outcome(row,payment,'mismatch');
   }
   // A provider write is always preceded by a durable local attempt and uses the same key.
   db.prepare("UPDATE checkout_refunds SET state='verifying',tax_free=?,attempts=attempts+1,last_attempt=? WHERE id=?")
    .run(found.taxFree,now(),row.id);
   row=get.get(refundId);
   const posted=await provider(payment,row,true);
   return resolve(row,payment,posted)??(posted.status==='waiting'?report(row,payment):{retry:true});
  }finally{inFlight.delete(refundId);}
 };
 return run;
}
