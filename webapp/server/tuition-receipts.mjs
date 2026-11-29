import {createHash} from 'node:crypto';
import {tuitionEntryHash} from './tuition-ledger.mjs';

const fail=(status,message)=>{throw Object.assign(Error(message),{status});};
const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const dayAt=at=>new Date(at+9*3600000).toISOString().slice(0,10);
const day=value=>{
 if(typeof value!=='string'||!/^20\d{2}-\d{2}-\d{2}$/.test(value))return false;
 const at=Date.parse(value+'T00:00:00+09:00');
 return Number.isFinite(at)&&dayAt(at)===value;
};
const serial=value=>typeof value==='string'&&/^[A-Z0-9][A-Z0-9._-]{1,59}$/.test(value);
const locator=value=>typeof value==='string'&&/^[A-Za-z0-9_-]{16,120}$/.test(value);
const format=value=>['academy_form','card_slip','cash_receipt'].includes(value);
const plain=(value,max)=>typeof value==='string'&&value.length>0&&value.length<=max&&value.trim()===value&&
 !/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/u.test(value);
const receiptKey=(invoice,id)=>({tenantId:invoice.tenantId,id:'tuition-receipt:'+invoice.id+':'+id});

export function receiptPortalBase(value){
 if(typeof value!=='string'||value.length>250)return null;
 try{
  const url=new URL(value);
  if(url.protocol!=='https:'||value!==url.origin+url.pathname||!/^\/[a-zA-Z0-9_-]+(?:\/[a-zA-Z0-9_-]+)*\/$/.test(url.pathname))return null;
  return url;
 }catch{return null;}
}

export function readTuitionReceipt(invoice,record,vault){
 const {id,paymentId,entryHash,serialHash,voidedAt=null,payload}=record;
 const data=vault.open(payload,receiptKey(invoice,id));
 const payment=invoice.entries.find(entry=>entry.id===paymentId&&entry.kind==='receive');
 if(!data||!payment||tuitionEntryHash(payment)!==entryHash||data.id!==id||data.paymentId!==paymentId||data.amount!==payment.amount||
    hash([data.issuerName,data.format,data.issueDate?.slice(0,4),data.serial])!==serialHash||
    data.voidedAt!==voidedAt||!serial(data.serial)||!format(data.format)||!plain(data.issuerName,160)||!plain(data.subject,100)||
    !day(data.issueDate)||!day(data.periodStart)||!day(data.periodEnd)||data.periodStart>data.periodEnd||
    (data.originalLocator!=null&&(!locator(data.originalLocator)||!receiptPortalBase(data.originalBase)))||
    (data.originalLocator==null&&data.originalBase!=null))fail(503,'영수증 발급 기록의 무결성을 확인해 주세요.');
 return data;
}

export function replayTuitionReceipt(invoice,event,vault){
 const {record}=event;
 const rows=invoice.receipts??=[];
 const index=rows.findIndex(row=>row.id===record.id);
 readTuitionReceipt(invoice,record,vault);
 if(event.type==='tuition_receipt_registered'){
  if(index!==-1||record.voidedAt||rows.some(row=>row.paymentId===record.paymentId&&!row.voidedAt))throw Error();
  rows.push(record);
 }else{
  if(index<0||rows[index].voidedAt||record.voidedAt!==event.at||hash(rows[index])!==event.priorHash)throw Error();
  rows[index]=record;
 }
}

export function tuitionReceiptView(invoice,record,vault,{owner=false,portalBase}={}){
 const {serial,format,issuerName,subject,periodStart,periodEnd,issueDate,amount,voidedAt,originalBase,originalLocator,
  issueReference,voidReference}=readTuitionReceipt(invoice,record,vault);
 const canOpen=!voidedAt&&originalLocator&&originalBase===portalBase&&receiptPortalBase(portalBase);
 return {id:record.id,paymentId:record.paymentId,serial,format,issuerName,subject,periodStart,periodEnd,issueDate,amount,voidedAt,
  ...(canOpen?{originalUrl:new URL(originalLocator,portalBase).href}:{}),
  ...(owner?{issueReference,voidReference}:{})};
}

export function createTuitionReceipts({enabled,portalBase,legalName,randomUUID,vault,recovery}){
 const view=invoice=>({
  ...(enabled?{receiptRegistryEnabled:true,receiptPortalConfigured:!!portalBase}:{}),
  ...((invoice.receipts?.length??0)>0?{receipts:invoice.receipts.map(record=>tuitionReceiptView(invoice,record,vault,{owner:true,portalBase}))}:{})
 });
 const guardianCount=invoice=>enabled?(invoice.receipts??[]).filter(r=>!r.voidedAt).length:0;
 const guardian=(invoice)=>({receipts:enabled?(invoice.receipts??[]).filter(r=>!r.voidedAt)
  .map(record=>{
   const {paymentId,...safe}=tuitionReceiptView(invoice,record,vault,{portalBase});
   return safe;
  }):[]});
 const register=(s,invoice,body,at)=>{
  if(!enabled)fail(409,'검토한 교습비 영수증 등록 설정이 필요합니다.');
  const values={paymentId:body.paymentId,serial:typeof body.serial==='string'?body.serial.trim().toUpperCase():null,format:body.format,
   subject:typeof body.subject==='string'?body.subject.trim():null,issueDate:body.issueDate,periodStart:body.periodStart,periodEnd:body.periodEnd,
   originalLocator:body.originalLocator||null,issueReference:body.reference};
  if(!serial(values.serial)||!format(values.format)||!plain(values.subject,100)||!day(values.issueDate)||values.issueDate>dayAt(at)||
     !day(values.periodStart)||!day(values.periodEnd)||values.periodStart>values.periodEnd||
     (values.originalLocator&&(!portalBase||!locator(values.originalLocator))))fail(400,'원본 번호·교습과목·기간·발급일과 원본 보관처를 확인해 주세요.');
  const fingerprint=hash(values);
  const prior=invoice.receipts?.find(row=>row.requestId===body.requestId);
  if(prior){
   if(prior.fingerprint!==fingerprint)fail(409,'이미 다른 원본 확인에 사용된 등록 요청입니다.');
   return;
  }
  const payment=invoice.entries.find(row=>row.id===values.paymentId&&row.kind==='receive');
  if(!payment||invoice.entries.some(row=>row.kind==='reverse'&&row.targetId===payment.id)||
     values.format==='card_slip'&&payment.method!=='card'||values.format==='cash_receipt'&&!['cash','bank'].includes(payment.method)||
     values.issueDate<dayAt(payment.occurredAt)||invoice.revision!==body.revision||invoice.retentionUntil<=at||
     invoice.receipts?.some(row=>row.paymentId===payment.id&&!row.voidedAt)||(invoice.receipts?.length??0)>=200){
   fail(409,'현재 수납 기록과 기존 영수증·보유기간을 확인해 주세요.');
  }
  const issuerName=legalName??s.organizations.find(o=>o.id===invoice.tenantId)?.name;
  if(!plain(issuerName,160))fail(409,'검토한 발급자 이름을 확인해 주세요.');
  const serialHash=hash([issuerName,values.format,values.issueDate.slice(0,4),values.serial]);
  if(s.tuitionInvoices.some(row=>row.tenantId===invoice.tenantId&&row.receipts?.some(receipt=>receipt.serialHash===serialHash))){
   fail(409,'같은 발급자의 영수증 번호가 이미 등록되어 있습니다.');
  }
  return {values,issuerName,payment,fingerprint,serialHash};
 };
 const save=(invoice,record,type,at,priorHash)=>{
  recovery.queue({type,tenantId:invoice.tenantId,subjectId:invoice.studentId,recordId:invoice.id,
   receiptId:record.id,record,at,...(priorHash?{priorHash}:{})});
 };
 const issue=(invoice,body,at,{values,issuerName,payment,fingerprint,serialHash})=>{
  const id=randomUUID();
  const data={...values,id,amount:payment.amount,issuerName,originalBase:values.originalLocator?portalBase:null,voidedAt:null};
  const record={id,paymentId:payment.id,entryHash:tuitionEntryHash(payment),serialHash,fingerprint,requestId:body.requestId,
   payload:vault.seal(data,receiptKey(invoice,id))};
  invoice.receipts??=[];invoice.receipts.push(record);invoice.revision++;
  save(invoice,record,'tuition_receipt_registered',at);
 };
 const validateVoid=(invoice,body,at)=>{
  const record=invoice.receipts?.find(row=>row.id===body.receiptId);
  if(record?.voidRequestId===body.requestId){
   if(readTuitionReceipt(invoice,record,vault).voidReference!==body.reference)fail(409,'이미 다른 원본 회수에 사용된 요청입니다.');
   return;
  }
  if(!record||record.voidedAt||invoice.revision!==body.revision||invoice.retentionUntil<=at){
   fail(409,'회수할 영수증과 현재 청구 내역을 확인해 주세요.');
  }
  return record;
 };
 const withdraw=(invoice,body,at,record)=>{
  const priorHash=hash(record),data=readTuitionReceipt(invoice,record,vault);
  Object.assign(record,{voidedAt:at,voidRequestId:body.requestId,
   payload:vault.seal({...data,voidedAt:at,voidReference:body.reference},receiptKey(invoice,record.id))});
  invoice.revision++;
  save(invoice,record,'tuition_receipt_voided',at,priorHash);
 };
 return {view,guardianCount,guardian,register,issue,validateVoid,withdraw};
}
