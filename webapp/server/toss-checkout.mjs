import {createHash,randomBytes,timingSafeEqual} from 'node:crypto';
import {closeSync,existsSync,openSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import {acquireFileLease,assertPlainFile} from './maintenance-lock.mjs';
import {createPrivacyVault} from './privacy-vault.mjs';
import {readRelayJson} from './relay-json.mjs';
import {tossOrigin,tossPaidReceipt} from './tuition-payment-relay.mjs';
import {createTossCheckoutRefunds} from './toss-checkout-refunds.mjs';
import {createTossCheckoutSettlement} from './toss-checkout-settlement.mjs';

const orderIdPattern=/^RXC-[a-f0-9]{32}$/;
const tokenPattern=/^[a-f0-9]{64}$/;
const paymentKeyPattern=/^[\x21-\x7e]{1,200}$/;
const maxLifetime=10*60_000;
const maxAttempts=3;
const sha=value=>createHash('sha256').update(value).digest('hex');
const identity=settings=>sha(JSON.stringify([settings.merchantId,settings.checkoutOrigin,settings.returnUrl,settings.mode]));
const commonError=()=>Error('결제창 저장소를 확인해 주세요.');
export const isCheckoutOrderId=value=>typeof value==='string'&&orderIdPattern.test(value);
export const isCheckoutToken=value=>typeof value==='string'&&tokenPattern.test(value);
export const isCheckoutPaymentKey=value=>typeof value==='string'&&paymentKeyPattern.test(value);
const validAmount=value=>Number.isSafeInteger(value)&&value>0&&value<=1_000_000_000;

export function initializeTossCheckoutDatabase({dbPath,settings}){
 closeSync(openSync(dbPath,'wx',0o600));
 const db=new DatabaseSync(dbPath);
 try{
  db.exec("PRAGMA synchronous=FULL; BEGIN IMMEDIATE;"+
   "CREATE TABLE checkout_identity(value TEXT NOT NULL);"+
   "CREATE TABLE checkout_orders(id TEXT PRIMARY KEY, amount INTEGER, expires INTEGER, created INTEGER NOT NULL,"+
   " state TEXT NOT NULL CHECK(state IN ('ready','armed','verifying','closing','closed','paid')),"+
   " token_hash TEXT, secret TEXT, attempts INTEGER NOT NULL DEFAULT 0, last_attempt INTEGER);");
  db.prepare('INSERT INTO checkout_identity VALUES(?)').run(identity(settings));
  db.exec('COMMIT');
 }finally{db.close();}
}

async function talkToToss({row,paymentKey,confirm,settings,request,now}){
 const url=confirm?tossOrigin+'/v1/payments/confirm':tossOrigin+'/v1/payments/'+encodeURIComponent(paymentKey);
 try{
  const authorization='Basic '+Buffer.from(settings.secretKey+':','utf8').toString('base64');
  const response=await request(url,{method:confirm?'POST':'GET',redirect:'error',cache:'no-store',signal:AbortSignal.timeout(8000),
   headers:{Authorization:authorization,Accept:'application/json',...(confirm?{
    'Idempotency-Key':'readx-confirm-'+row.id,'Content-Type':'application/json'}:{})},
   ...(confirm?{body:JSON.stringify({paymentKey,orderId:row.id,amount:row.amount})}:{})});
  const body=await readRelayJson(response,32_768);
  if(!response.ok){
   if(confirm&&!row.attempts&&response.status===403&&
      ['REJECT_CARD_PAYMENT','REJECT_CARD_COMPANY','REJECT_ACCOUNT_PAYMENT'].includes(body?.code))return {status:'closed'};
   return {status:'pending'};
  }
  if(body?.mId!==settings.merchantId||body.orderId!==row.id||body.paymentKey!==paymentKey||
     body.currency!=='KRW'||body.totalAmount!==row.amount)return {status:'mismatch'};
  if(['ABORTED','EXPIRED'].includes(body.status)&&!body.approvedAt)return {status:'closed'};
  if(['READY','IN_PROGRESS','WAITING_FOR_DEPOSIT'].includes(body.status))return {status:body.status==='WAITING_FOR_DEPOSIT'?'waiting-deposit':'pending'};
  const receipt=tossPaidReceipt(body);
  if(!receipt||receipt.paidAt<row.created||receipt.paidAt>now())return {status:'mismatch'};
  return {status:'paid',receipt};
 }catch{return {status:'pending'};}
}

export function createTossCheckoutStore({dbPath,settings,now=Date.now,request:fetchProvider=fetch,incidentCheck=()=> 'OK'}){
 if(!existsSync(dbPath))throw commonError();
 assertPlainFile(dbPath);
 const release=acquireFileLease(dbPath+'.active.lock','readx-toss-checkout');
 let db,vault;
 try{
  db=new DatabaseSync(dbPath);
  if(db.prepare('SELECT value FROM checkout_identity').get()?.value!==identity(settings))throw commonError();
  db.exec('PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL; PRAGMA busy_timeout=5000;');
  vault=createPrivacyVault({production:true,dbPath,keyring:settings.vaultKeys});
 }catch(error){db?.close();release();throw error;}
 const seal=(id,value)=>JSON.stringify(vault.seal(value,{tenantId:'toss-checkout:'+settings.merchantId,id}));
 const unseal=row=>vault.open(JSON.parse(row.secret),{tenantId:'toss-checkout:'+settings.merchantId,id:row.id});
 const request=(...args)=>{
  if(incidentCheck()!=='OK')throw commonError();
  return fetchProvider(...args);
 };
 try{for(const row of db.prepare('SELECT id,secret FROM checkout_orders WHERE secret IS NOT NULL').iterate())unseal(row);}
 catch(error){db.close();release();throw error;}

 const get=db.prepare('SELECT * FROM checkout_orders WHERE id=?');
 const paidOrder=id=>{
  const row=get.get(id);
  if(row?.state!=='paid')return null;
  const stored=unseal(row);
  return {receipt:stored.receipt??stored,paymentKey:stored.paymentKey};
 };
 let refund;
 try{refund=createTossCheckoutRefunds({db,settings,now,request,seal,unseal,paidOrder,incidentCheck});}
 catch(error){db.close();release();throw error;}
 const settlement=createTossCheckoutSettlement({settings,now,request});
 const status=(orderId,state,details={})=>({kind:'readx-tuition-order-status',orderId,merchantId:settings.merchantId,status:state,...details});
 const inFlight=new Set();
 const closed=row=>{
  db.prepare("UPDATE checkout_orders SET state='closed',secret=NULL,token_hash=NULL WHERE id=?").run(row.id);
  return status(row.id,'closed');
 };
 const report=row=>row?.state==='paid'?status(row.id,'paid',{currency:'KRW',...paidOrder(row.id).receipt}):
  status(row?.id,row?.state==='closed'?'closed':'unpaid');

 const linkPaymentKey=async(id,paymentKey)=>{
  if(!isCheckoutOrderId(id)||!isCheckoutPaymentKey(paymentKey))return false;
  const existing=paidOrder(id);
  if(!existing)return false;
  if(existing.paymentKey)return existing.paymentKey===paymentKey;
  const row=get.get(id);
  const result=await talkToToss({row,paymentKey,confirm:false,settings,request,now});
  if(result.status!=='paid'||result.receipt.transactionId!==existing.receipt.transactionId||
     result.receipt.paidAt!==existing.receipt.paidAt||result.receipt.method!==existing.receipt.method||
     result.receipt.amount!==existing.receipt.amount)return false;
  db.prepare("UPDATE checkout_orders SET secret=? WHERE id=? AND state='paid'")
   .run(seal(id,{receipt:existing.receipt,paymentKey}),id);
  return true;
 };

 const open=body=>{
  const {orderId,amount,expiresAt,returnUrl,currency}=body;
  const at=now();
  if(!isCheckoutOrderId(orderId)||!validAmount(amount)||currency!=='KRW'||returnUrl!==settings.returnUrl||
     !Number.isSafeInteger(expiresAt)||expiresAt>at+maxLifetime)return null;
  let row=get.get(orderId);
  if(row?.state==='closed')return report(row);
  if(row&&(row.amount!==amount||row.expires!==expiresAt))return status(orderId,'mismatch');
  if(row?.state==='paid')return report(row);
  if(expiresAt<=at)return status(orderId,'unpaid');
  if(!row){
   const token=randomBytes(32).toString('hex');
   db.prepare("INSERT INTO checkout_orders(id,amount,expires,created,state,token_hash,secret) VALUES(?,?,?,?,'ready',?,?)")
    .run(orderId,amount,expiresAt,at,sha(token),seal(orderId,{token}));
   row=get.get(orderId);
  }
  if(!['ready','armed'].includes(row.state))return report(row);
  return {kind:'readx-tuition-checkout-session',orderId,merchantId:settings.merchantId,amount,currency:'KRW',expiresAt,
   checkoutUrl:settings.checkoutOrigin+'/pay/'+orderId+'/'+unseal(row).token};
 };

 const browser=(id,token)=>{
  if(!isCheckoutOrderId(id)||!isCheckoutToken(token))return null;
  const row=get.get(id);
  if(!isCheckoutToken(row?.token_hash)||row.expires<=now()||
     !timingSafeEqual(Buffer.from(row.token_hash,'hex'),Buffer.from(sha(token),'hex')))return null;
  return row;
 };
 const view=(id,token)=>{
  const row=browser(id,token);
  return row?{state:row.state,amount:row.amount}:null;
 };
 const arm=(id,token,{paymentKey,orderId,amount})=>{
  const row=browser(id,token);
  if(!row||!isCheckoutPaymentKey(paymentKey)||orderId!==row.id||amount!==String(row.amount))return false;
  if(['armed','verifying'].includes(row.state))return unseal(row).paymentKey===paymentKey;
  if(row.state!=='ready')return false;
  db.prepare("UPDATE checkout_orders SET state='armed',secret=? WHERE id=?")
   .run(seal(id,{token,paymentKey}),id);
  return true;
 };

 const settle=(row,result)=>{
  if(result.status==='paid'){
   const saved={receipt:result.receipt,...(settings.refundEnabled?{paymentKey:unseal(row).paymentKey}:{})};
   db.prepare("UPDATE checkout_orders SET state='paid',secret=? WHERE id=?").run(seal(row.id,saved),row.id);
   return status(row.id,'paid',{currency:'KRW',...result.receipt});
  }
  if(result.status==='closed')return closed(row);
  if(['mismatch','waiting-deposit'].includes(result.status)){
   db.prepare("UPDATE checkout_orders SET state='closing' WHERE id=?").run(row.id);
   return status(row.id,'mismatch');
  }
  return status(row.id,'unpaid');
 };
 const reconcile=async(orderId,mayApprove)=>{
  let row=get.get(orderId);
  if(!row)return status(orderId,'unpaid');
  if(row.state==='paid'||row.state==='closed')return report(row);
  if(inFlight.has(orderId)||row.state==='ready')return status(orderId,'unpaid');
  if(row.state==='armed'&&(!mayApprove||row.expires<=now()))return status(orderId,'unpaid');
  inFlight.add(orderId);
  try{
   const {paymentKey}=unseal(row);
   if(!isCheckoutPaymentKey(paymentKey))throw commonError();
   if(row.attempts){
    const read=await talkToToss({row,paymentKey,confirm:false,settings,request,now});
    if(read.status!=='pending')return settle(row,read);
    row=get.get(orderId);
   }
   const at=now();
   if(!mayApprove||incidentCheck()!=='OK'||!['armed','verifying'].includes(row.state)||row.expires<=at||
      row.attempts>=maxAttempts||row.last_attempt!==null&&row.last_attempt+10_000>at)return status(orderId,'unpaid');
   // The network call is made only after the durable boundary below.
   db.prepare("UPDATE checkout_orders SET state='verifying', attempts=attempts+1,last_attempt=? WHERE id=?").run(at,orderId);
   const result=await talkToToss({row,paymentKey,confirm:true,settings,request,now});
   return settle(row,result);
  }finally{inFlight.delete(orderId);}
 };

 const close=orderId=>{
  const row=get.get(orderId);
  if(!row){
   db.prepare("INSERT INTO checkout_orders(id,created,state) VALUES(?,?,'closed')").run(orderId,now());
   return status(orderId,'closed');
  }
  if(['paid','closed'].includes(row.state))return report(row);
  if(!row.attempts)return closed(row);
  db.prepare("UPDATE checkout_orders SET state='closing' WHERE id=?").run(orderId);
  return reconcile(orderId,false);
 };
 return {open,lookup:orderId=>reconcile(orderId,true),close,view,arm,refund,linkPaymentKey,settlement:settlement.query,
  stop(){settlement.stop();db.close();release();}};
}
