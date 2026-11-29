import {ACCESS_META} from '../shared/access-meta.mjs';
import {activeAccount} from '../shared/organization.mjs';
import {restrictionIds} from '../shared/processing-restrictions.mjs';
import {tuitionProviderOrderId} from './tuition-ledger.mjs';

const minute=60000,day=86400000;
const fail=(status,message)=>{throw Object.assign(Error(message),{status});};
const uuid=value=>typeof value==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(value);
const digest=value=>typeof value==='string'&&/^[a-f0-9]{64}$/.test(value);
const internalRef=value=>typeof value==='string'&&/^[A-Za-z][A-Za-z0-9._-]{2,59}$/.test(value);
export const koreaDay=at=>new Date(at+9*3600000).toISOString().slice(0,10);
export function parseSettlementDay(value){
 if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(value))return null;
 if(value<'2000-01-01'||value>'9998-12-31')return null;
 const at=Date.parse(value+'T00:00:00+09:00');
 return Number.isFinite(at)&&koreaDay(at)===value?at:null;
}
export const tuitionSettlementKey=(tenantId,jobId)=>({tenantId,id:'tuition-settlement:'+jobId});

export function validateSettlementRows(rows,from,through){
 const start=parseSettlementDay(from),last=parseSettlementDay(through);
 if(start===null||last===null||last<start||last-start>=31*day||!Array.isArray(rows)||rows.length>500)return false;
 const seen=new Set();
 for(const row of rows){
  if(!row||!['receive','refund'].includes(row.kind)||!digest(row.hash)||seen.has(row.hash)||
     typeof row.orderId!=='string'||!/^RXC?-[a-f0-9]{32}$/.test(row.orderId)||
     !Number.isSafeInteger(row.occurredAt)||row.occurredAt<start||row.occurredAt>=last+day||
     !Number.isSafeInteger(row.amount)||row.amount<=0||row.amount>1_000_000_000||
     !Number.isSafeInteger(row.fee)||Math.abs(row.fee)>row.amount||
     row.payoutAmount!==(row.kind==='receive'?row.amount:-row.amount)-row.fee||
     (row.payoutDay!==null&&(parseSettlementDay(row.payoutDay)===null||row.payoutDay<koreaDay(row.occurredAt))))return false;
  seen.add(row.hash);
 }
 return true;
}

function compare(state,tenantId,rows,job,at,offset,hostedOrdersOnly){
 const start=parseSettlementDay(job.from),end=parseSettlementDay(job.through)+day;
 const blocked=restrictionIds(state,at),students=new Set(state.users
  .filter(row=>row.tenantId===tenantId&&row.role==='student'&&!row.deletedAt&&!blocked.has(row.id)).map(row=>row.id));
 const ledger=new Map();
 for(const invoice of state.tuitionInvoices??[]){
  if(invoice.tenantId!==tenantId)continue;
  const visible=students.has(invoice.studentId)&&invoice.retentionUntil>at;
  for(const entry of invoice.entries){
   const key=entry.kind==='receive'?entry.providerPaymentHash:entry.providerRefundHash;
   if(entry.source!=='payment_relay'||!digest(key))continue;
   const original=entry.kind==='refund'?invoice.entries.find(row=>row.id===entry.targetId):entry;
   if(!visible||!original){ledger.set(key,null);continue;}
   const orderId=tuitionProviderOrderId(invoice,original);
   if(hostedOrdersOnly&&!orderId.startsWith('RXC-'))continue;
   ledger.set(key,{invoiceId:invoice.id,studentId:invoice.studentId,reference:entry.reference,amount:entry.amount,
    kind:entry.kind,occurredAt:entry.occurredAt,orderId});
  }
 }
 const counts={matched:0,amount_mismatch:0,details_mismatch:0,provider_only:0,ledger_only:0};
 const providerTotals={receive:0,refund:0,fees:0,payout:0};
 const display=[],subjects=new Set();
 let withheld=0;
 const add=(status,hash,record,row)=>{
  counts[status]++;
  display.push({status,code:hash.slice(0,12),kind:row?.kind??record.kind,day:koreaDay(row?.occurredAt??record.occurredAt),
    ...(record?{invoiceId:record.invoiceId,reference:record.reference,ledgerAmount:record.amount,subject:record.studentId}:{}),
    ...(row?{providerAmount:row.amount,fee:row.fee,payoutAmount:row.payoutAmount,payoutDay:row.payoutDay}:{})});
 };
 for(const row of rows){
  const record=ledger.get(row.hash);
  ledger.delete(row.hash);
  if(record===null){withheld++;continue;}
  providerTotals[row.kind]+=row.amount;providerTotals.fees+=row.fee;providerTotals.payout+=row.payoutAmount;
  const status=!record?'provider_only':
   record.kind!==row.kind||record.orderId!==row.orderId||koreaDay(record.occurredAt)!==koreaDay(row.occurredAt)?'details_mismatch':
   record.amount!==row.amount?'amount_mismatch':'matched';
  add(status,row.hash,record,row);
 }
 for(const [key,record] of ledger)if(record&&record.occurredAt>=start&&record.occurredAt<end)add('ledger_only',key,record,null);
 const ranked=['details_mismatch','amount_mismatch','provider_only','ledger_only','matched'];
 display.sort((a,b)=>ranked.indexOf(a.status)-ranked.indexOf(b.status)||b.day.localeCompare(a.day)||a.code.localeCompare(b.code));
 const items=display.slice(offset,offset+30).map(({subject,...item})=>{if(subject)subjects.add(subject);return item;});
 return {report:{counts,providerTotals,withheld,items,nextOffset:offset+30<display.length?offset+30:null},
  [ACCESS_META]:{records:items.length,subjects:[...subjects]}};
}

export function createTuitionSettlement({client,randomUUID,transact,vault,confirmAccount,onError=()=>{}}){
 const eligible=(s,job,at)=>{
  const owner=s.users.find(u=>u.id===job.ownerId&&u.tenantId===job.tenantId);
  return owner?.role==='teacher'&&owner.isOwner&&!owner.deletedAt&&!owner.restoreCredentialHold&&!owner.mustChangePassword&&
   activeAccount(owner,at)&&owner.revision===job.ownerRevision&&!restrictionIds(s,at).has(owner.id);
 };
 const find=(s,tenantId,at)=>s.tuitionSettlementJobs?.find(job=>job.tenantId===tenantId&&job.expiresAt>at);
 const expire=(s,at)=>{if(s.tuitionSettlementJobs)s.tuitionSettlementJobs=s.tuitionSettlementJobs.filter(job=>job.expiresAt>at);};
 const route=({user,state,method,body,query,at})=>{
  if(user.role!=='teacher'||!user.isOwner)fail(403,'결제사 정산 대사는 학원 운영자만 확인할 수 있습니다.');
  const previous=find(state,user.tenantId,at);
  const own=previous?.ownerId===user.id&&eligible(state,previous,at)&&previous.binding===client?.binding?previous:null;
  if(method==='GET'){
   if(!client)return {configured:false};
   const configured=client.hostedOrdersOnly?{configured:true,scope:'checkout'}:{configured:true};
   if(!own)return {...configured,job:null};
   const job={id:own.id,from:own.from,through:own.through,status:own.status,requestedAt:own.requestedAt,checkedAt:own.checkedAt??null};
   if(own.status!=='ready')return {...configured,job};
   const raw=query.get('offset')??'0',offset=Number(raw);
   if(!/^\d{1,5}$/.test(raw)||offset%30!==0||query.has('job')&&query.get('job')!==own.id)fail(409,'현재 정산 대사의 목록 위치를 확인해 주세요.');
   const rows=vault.open(own.results,tuitionSettlementKey(own.tenantId,own.id));
   if(!validateSettlementRows(rows,own.from,own.through))fail(503,'정산 자료의 검증 상태를 확인해 주세요.');
   return {...configured,job,...compare(state,own.tenantId,rows,own,at,offset,client.hostedOrdersOnly)};
  }
  if(method!=='POST')fail(405,'정산 요청 방식을 확인해 주세요.');
  if(!client)fail(409,'검토한 결제사 정산 조회 설정이 필요합니다.');
  const {from,through,reference,requestId}=body,start=parseSettlementDay(from),last=parseSettlementDay(through);
  if(start===null||last===null||last<start||last-start>=31*day||through>koreaDay(at)||!uuid(requestId)||
     !internalRef(reference)||body.confirmed!==true)fail(400,'최대 31일의 거래 기간과 내부 검토 문서 번호를 확인해 주세요.');
  if(own?.requestId===requestId){
   if(own.reference!==reference||own.from!==from||own.through!==through)fail(409,'이미 다른 정산 조회에 사용된 요청입니다.');
   return {id:own.id,status:own.status};
  }
  if(previous&&(previous.status==='waiting'&&eligible(state,previous,at)||previous.requestedAt+15000>at)){
   fail(409,'앞서 요청한 정산 조회가 진행 중입니다. 잠시 후 다시 확인해 주세요.');
  }
  const denied=confirmAccount({s:state,u:user,body,at});if(denied)return denied;
  const job={id:randomUUID(),tenantId:user.tenantId,ownerId:user.id,ownerRevision:user.revision,from,through,reference,requestId,
   status:'waiting',binding:client.binding,attempt:0,requestedAt:at,nextAt:at,expiresAt:at+30*minute};
  state.tuitionSettlementJobs=(state.tuitionSettlementJobs??[]).filter(row=>row.tenantId!==user.tenantId);
  state.tuitionSettlementJobs.push(job);
  return {id:job.id,status:job.status,[ACCESS_META]:{review:{operation:'tuition.settlement',reference,id:job.id}}};
 };
 const claim=(s,at)=>{
  expire(s,at);
  for(const job of s.tuitionSettlementJobs??[]){
   if(job.status!=='waiting'||job.nextAt>at)continue;
   if(job.binding!==client.binding||!eligible(s,job,at)){job.status='unavailable';job.checkedAt=at;continue;}
   if(job.attempt>=5||job.requestedAt+8*minute<=at){job.status='unavailable';job.checkedAt=at;continue;}
   job.attempt++;job.nextAt=at+Math.min(120000,15000*2**(job.attempt-1));
   return {id:job.id,tenantId:job.tenantId,from:job.from,through:job.through,attempt:job.attempt};
  }
 };
 const settle=(s,at,task,reply)=>{
  const job=find(s,task.tenantId,at);
  if(job?.id!==task.id||job.status!=='waiting'||job.attempt!==task.attempt)return;
  if(!eligible(s,job,at))job.status='unavailable';
  else if(reply.status==='ready'&&validateSettlementRows(reply.rows,job.from,job.through)){
   job.results=vault.seal(reply.rows,tuitionSettlementKey(job.tenantId,job.id));
   job.status='ready';
  }else if(reply.status==='retry'){if(job.attempt<5)return;job.status='unavailable';}
  else job.status='invalid';
  job.checkedAt=at;
  return {audit:{tenantId:job.tenantId,subjects:[job.ownerId],resourceId:job.id,status:job.status==='ready'?200:503,
   records:job.status==='ready'?reply.rows.length:0}};
 };
 let working=false;
 const run=async()=>{
  if(!client||working)return;
  working=true;
  try{
   const task=transact(claim,'local/tuition.settlement-claim');
   if(task){
    const reply=await client.query(task);
    transact((s,at)=>settle(s,at,task,reply),'local/tuition.settlement-result');
   }
  }catch{onError();}finally{working=false;}
 };
 return {route,run,expire};
}
