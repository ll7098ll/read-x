import {createHash,randomUUID} from 'node:crypto';
import {readRelayJson} from './relay-json.mjs';
import {providerTime,tossOrigin} from './tuition-payment-relay.mjs';
import {koreaDay,parseSettlementDay,validateSettlementRows} from './tuition-settlement.mjs';

const day=86_400_000;
const lifetime=8*60_000;
const rowLimit=500,pageSize=50;
const idPattern=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const orderPattern=/^RXC-[a-f0-9]{32}$/;
const transactionPattern=/^[A-Za-z0-9._:-]{6,64}$/;
const digest=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');

export const isTossSettlementCycle=value=>['daily','weekly','monthly'].includes(value);

function saleDayLimit(last,through,cycle){
 if(cycle==='daily')return last;
 const [year,month]=through.split('-').map(Number);
 const date=new Date(through+'T00:00:00Z');
 if(cycle==='weekly')return last+(7-date.getUTCDay())%7*day;
 return Date.UTC(year,month,0)-9*3_600_000;
}

function parseRows(raw,merchantId,first,last,start,end){
 if(!Array.isArray(raw)||raw.length>rowLimit)return null;
 const rows=[];
 for(const item of raw){
  if(item?.mId!==merchantId||typeof item.orderId!=='string'||!/^[A-Za-z0-9_=-]{6,64}$/.test(item.orderId))return null;
  if(!orderPattern.test(item.orderId))continue;
  const sold=parseSettlementDay(item.soldDate);
  const cancel=item.cancel;
  const transactionId=item.transactionKey;
  const refund=cancel!=null;
  const occurredAt=providerTime(refund?cancel.canceledAt:item.approvedAt);
  if(item.currency!=='KRW'||!['카드','계좌이체'].includes(item.method)||sold===null||sold<first||sold>last||
     !Number.isSafeInteger(occurredAt)||koreaDay(occurredAt)>item.soldDate||
     typeof transactionId!=='string'||!transactionPattern.test(transactionId)||
     refund&&cancel.transactionKey!==transactionId)return null;
  if(occurredAt<start||occurredAt>=end)continue;
  const amount=refund?cancel.cancelAmount:item.amount;
  const payoutAmount=item.payOutAmount;
  if(!Number.isSafeInteger(item.amount)||!Number.isSafeInteger(amount)||amount<=0||
     Math.abs(item.amount)!==amount||!Number.isSafeInteger(payoutAmount))return null;
  const fee=(refund?-amount:amount)-payoutAmount;
  rows.push({kind:refund?'refund':'receive',transactionId,orderId:item.orderId,occurredAt,amount,fee,
   payoutAmount,payoutDay:item.paidOutDate});
 }
 return rows;
}

export function createTossCheckoutSettlement({settings,now,request}){
 const authorization='Basic '+Buffer.from(settings.secretKey+':','utf8').toString('base64');
 let current=null,timer;
 const stop=()=>{
  clearTimeout(timer);
  current?.abort.abort();
  current=null;
 };

 const collect=async job=>{
  const {start,last,from,through}=job;
  const final=Math.min(saleDayLimit(last,through,settings.settlementCycle),parseSettlementDay(koreaDay(now())));
  const rows=[];
  for(let first=start;first<=final;first+=31*day){
   const end=Math.min(final,first+30*day);
   const url=new URL('/v1/settlements',tossOrigin);
   url.search=new URLSearchParams({startDate:koreaDay(first),endDate:koreaDay(end),dateType:'soldDate',page:'1',size:String(rowLimit+1)});
   const response=await request(url.href,{method:'GET',redirect:'error',cache:'no-store',
    signal:AbortSignal.any([job.abort.signal,AbortSignal.timeout(65_000)]),headers:{Authorization:authorization,Accept:'application/json'}});
   if(!response.ok){
    await response.body?.cancel().catch(()=>{});
    return response.status>=500||[408,429].includes(response.status)?{retry:true}:null;
   }
   const page=parseRows(await readRelayJson(response,2_097_152),settings.merchantId,first,end,start,last+day);
   if(!page)return null;
   rows.push(...page);
  }
  if(new Set(rows.map(row=>row.transactionId)).size!==rows.length)return null;
  const normalized=rows.map(({transactionId,...row})=>({...row,
   hash:digest(row.kind==='refund'?['refund-v1',settings.merchantId,transactionId]:[settings.merchantId,transactionId])}));
  return validateSettlementRows(normalized,from,through)?{rows,snapshot:randomUUID()}:null;
 };

 const query=body=>{
  if(!isTossSettlementCycle(settings.settlementCycle))return null;
  const {queryId,from,through,page,limit,snapshot,cursor}=body;
  const start=parseSettlementDay(from),last=parseSettlementDay(through),at=now();
  if(typeof queryId!=='string'||!idPattern.test(queryId)||body.currency!=='KRW'||body.basis!=='transaction_day'||
     start===null||last===null||last<start||last-start>=31*day||through>koreaDay(at)||limit!==pageSize||
     !Number.isInteger(page)||page<1||page>10||page===1&&(snapshot!==undefined||cursor!==undefined))return null;
  if(current?.expires<=at)stop();
  if(current?.id===queryId&&(current.from!==from||current.through!==through))return null;
  const cursorFor=(token,index)=>token+'-'+index;
  if(page>1){
   if(typeof snapshot!=='string'||!idPattern.test(snapshot)||cursor!==cursorFor(snapshot,page))return null;
   if(current?.id!==queryId||!current.result?.rows)return {pending:true};
   if(snapshot!==current.result.snapshot)return null;
  }
  if(current&&current.id!==queryId&&current.result===undefined)return {pending:true};
  if(current?.id!==queryId||current.result?.retry){
   stop();
   const job={id:queryId,from,through,start,last,expires:at+lifetime,abort:new AbortController()};
   current=job;
   timer=setTimeout(stop,lifetime).unref();
   void collect(job).catch(()=>({retry:true})).then(result=>{job.result=result;});
  }
  if(current.result===undefined)return {pending:true};
  if(!current.result)return null;
  const {rows,snapshot:token}=current.result;
  const offset=(page-1)*pageSize;
  if(page>1&&offset>=rows.length)return null;
  const complete=offset+pageSize>=rows.length;
  return {kind:'readx-tuition-settlement-page',merchantId:settings.merchantId,queryId,currency:'KRW',basis:'transaction_day',
   from,through,page,snapshot:token,total:rows.length,complete,next:complete?null:cursorFor(token,page+1),
   rows:rows.slice(offset,offset+pageSize)};
 };
 return {query,stop};
}
