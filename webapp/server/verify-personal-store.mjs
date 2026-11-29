import {createPrivacyVault} from './privacy-vault.mjs';
import {bundleHash} from './rights-bundle.mjs';
import {readGuardianSmsEnrollment} from './guardian-sms.mjs';
import {tuitionCheckoutLinkKey} from './tuition-checkout.mjs';
import {tuitionSettlementKey,validateSettlementRows} from './tuition-settlement.mjs';
import {readTuitionReceipt} from './tuition-receipts.mjs';
export function verifyPersonalStore({db,dbPath,dataKeyring}){
 try{
  const state=JSON.parse(db.prepare('SELECT body FROM exam_state WHERE id=1').get().body);
  const sms=state.users.filter(u=>u.smsEnrollment),checkoutLinks=(state.tuitionInvoices??[]).filter(row=>row.checkout?.link);
  const settlements=(state.tuitionSettlementJobs??[]).filter(job=>job.status==='ready');
  const receiptInvoices=(state.tuitionInvoices??[]).filter(row=>row.receipts?.length);
  const hasRecords=sms.length>0||checkoutLinks.length>0||settlements.length>0||receiptInvoices.length>0||
   ['privacy_requests','privacy_request_bundles','retained_personal_records','retained_personal_bodies'].some(t=>!!db.prepare(`SELECT 1 FROM ${t} LIMIT 1`).get());
  const vault=createPrivacyVault({dbPath,keyring:dataKeyring,hasRecords}),requests=new Map();let providedBundles=0,retainedRecords=0;
  for(const row of db.prepare('SELECT * FROM privacy_requests').iterate()){
   const r=vault.open(JSON.parse(row.payload),{tenantId:row.tenant_id,id:row.id});
   if(r.id!==row.id||r.tenantId!==row.tenant_id||r.subjectId!==row.subject_id||r.requesterId!==row.requester_id||r.clientKey!==row.client_key||r.status!==row.status||r.revision!==row.revision||r.receivedAt!==row.received_at)throw Error();
   requests.set(r.tenantId+':'+r.id,r);
   if(r.bundle?.data&&bundleHash(r.bundle.data)!==r.bundle.hash)throw Error();
   if(r.bundle&&!r.bundle.data&&!db.prepare('SELECT 1 FROM privacy_request_bundles WHERE request_id=? AND tenant_id=? AND version=?').get(r.id,r.tenantId,r.bundle.version))throw Error();
  }
  for(const row of db.prepare('SELECT * FROM privacy_request_bundles').iterate()){
   const r=requests.get(row.tenant_id+':'+row.request_id);if(!r?.bundle||r.bundle.version!==row.version)throw Error();
   const data=vault.open(JSON.parse(row.payload),{tenantId:row.tenant_id,id:row.request_id+':bundle:'+row.version});if(bundleHash(data)!==r.bundle.hash)throw Error();providedBundles++;
  }
  for(const row of db.prepare('SELECT * FROM retained_personal_records').iterate()){
   const r=vault.open(JSON.parse(row.payload),{tenantId:row.tenant_id,id:'retained:'+row.id}),body=db.prepare('SELECT * FROM retained_personal_bodies WHERE id=? AND tenant_id=?').get(row.id,row.tenant_id);if(!body)throw Error();
   const b=vault.open(JSON.parse(body.payload),{tenantId:row.tenant_id,id:'retained-body:'+row.id+':1'});
   if(r.id!==row.id||r.tenantId!==row.tenant_id||r.subjectId!==row.subject_id||r.jobId!==row.job_id||r.group!==row.group_id||r.expiresAt!==row.expires_at||r.revision!==row.revision||!Number.isSafeInteger(r.records)||r.records<1||b.id!==r.id||b.subjectId!==r.subjectId||b.jobId!==r.jobId||b.group!==r.group||!Array.isArray(b.data)||b.data.length!==r.records||bundleHash(b.data)!==r.dataHash)throw Error();retainedRecords++;
  }
  if(db.prepare('SELECT COUNT(*) n FROM retained_personal_bodies').get().n!==retainedRecords)throw Error();
  for(const u of sms)readGuardianSmsEnrollment(u,vault);
  for(const invoice of checkoutLinks){
   const {id,link}=invoice.checkout,url=new URL(vault.open(link,tuitionCheckoutLinkKey(invoice,id)));
   if(url.protocol!=='https:'||url.username||url.password||url.hash)throw Error();
  }
  for(const job of settlements){
   if(!validateSettlementRows(vault.open(job.results,tuitionSettlementKey(job.tenantId,job.id)),job.from,job.through))throw Error();
  }
  let receiptRecords=0;
  for(const invoice of receiptInvoices)for(const record of invoice.receipts){
   readTuitionReceipt(invoice,record,vault);receiptRecords++;
  }
  return {requests:requests.size,providedBundles,retainedRecords,...(sms.length?{smsEnrollments:sms.length}:{}),
   ...(checkoutLinks.length?{tuitionCheckoutLinks:checkoutLinks.length}:{}),
   ...(settlements.length?{tuitionSettlementStatements:settlements.length}:{}),
   ...(receiptRecords?{tuitionReceiptRecords:receiptRecords}:{})};
 }catch{throw Object.assign(Error('암호화 개인정보 자료의 키·색인·본문 검증이 필요합니다.'),{code:'OPS_PERSONAL_STORE_INVALID',status:503});}
}
