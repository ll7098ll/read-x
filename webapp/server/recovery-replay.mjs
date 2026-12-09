import {createHash,randomUUID} from 'node:crypto';
import {eraseOwned} from './erase-owned.mjs';
import {createPrivacyVault} from './privacy-vault.mjs';
import {addVerifiedTuitionPayment,tuitionAccountingHash,tuitionEntryHash,tuitionPaymentKey,tuitionRefundKey,tuitionTotals} from './tuition-ledger.mjs';
import {refundReservationMatches} from './tuition-refunds.mjs';
import {replayTuitionReceipt} from './tuition-receipts.mjs';
import {replayLearningHold,validLearningHold} from './learning-content-hold.mjs';
import {readRightsRecoveryRow,replayRightsDelivery,rightsDeliveryEventType,rightsRequestsAfterErasure,validRightsDeliveryEvent} from './rights-delivery-recovery.mjs';
const hash=s=>createHash('sha256').update(s).digest('hex');
const fail=message=>{throw Object.assign(Error(message),{code:'RECOVERY_REPLAY_REQUIRED'});};
const reference=v=>typeof v==='string'&&/^[a-zA-Z0-9][a-zA-Z0-9._:/-]{2,99}$/.test(v);
const digest=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const uuid=v=>typeof v==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(v);

function withholdRestoredReports(db,state,at){
 let examAssignments=0,guardianExamReports=0;
 for(const assignment of state.assignments){
  if(!assignment.studentPublishedAt)continue;
  delete assignment.studentPublishedAt;
  delete assignment.studentPublishedGradingVersion;
  assignment.publicationVersion=(assignment.publicationVersion??0)+1;
  examAssignments++;
 }
 for(const attempt of state.attempts){
  if(!attempt.parentPublishedAt)continue;
  delete attempt.parentPublishedAt;
  delete attempt.parentPublishedGradingVersion;
  attempt.guardianReviewRevision=(attempt.guardianReviewRevision??0)+1;
  guardianExamReports++;
 }
 // Keep the reviewed reading snapshot as history while removing its live grant.
 const readingReports=db.prepare(`UPDATE learning_releases
  SET body=json_set(body,'$.processingWithheld',json('true'),'$.withheldAt',?)
  WHERE COALESCE(json_extract(body,'$.processingWithheld'),0)=0`).run(at).changes;
 const readingRuns=db.prepare(`UPDATE learning_runs
  SET body=json_set(json_remove(body,'$.publishedAt'),'$.revision',COALESCE(json_extract(body,'$.revision'),0)+1)
  WHERE json_extract(body,'$.publishedAt') IS NOT NULL`).run().changes;
 return {examAssignments,guardianExamReports,readingReports,readingRuns};
}

export function replayRecovery({db,dbPath,journal,dataKeyring,at=Date.now(),reviewReference}){
 if(!reference(reviewReference))fail('실제 복원·삭제 재처리 검토 문서 번호가 필요합니다.');
 const frames=journal.verify(),events=frames.slice(1).map(f=>f.event),head=frames.at(-1),pending=db.prepare('SELECT COUNT(*) n FROM recovery_events').get().n;
 if(pending>head.seq)fail('별도 원장에 전달되지 않은 DB 사건이 있습니다. 원본의 전달 상태를 먼저 복구해 주세요.');
 const vault=createPrivacyVault({dbPath,keyring:dataKeyring,hasRecords:events.some(e=>['tuition_payment_posted','tuition_refund_posted','tuition_refund_opened',
  'tuition_receipt_registered','tuition_receipt_voided',rightsDeliveryEventType].includes(e.type))||
  !!db.prepare('SELECT 1 FROM privacy_requests LIMIT 1').get()||!!db.prepare('SELECT 1 FROM retained_personal_records LIMIT 1').get()});
 db.exec('BEGIN IMMEDIATE');
 try{
  const s=JSON.parse(db.prepare('SELECT body FROM exam_state WHERE id=1').get().body),holds=new Map(),tuitionHolds=new Map(),payments=[],receipts=[];
  if(new Set(s.users.map(u=>u.id)).size!==s.users.length)fail('복원 계정의 식별자가 중복되었습니다.');
  const retiredInvoices=new Set(),erasedTuitionSubjects=new Set(),reservations=new Map();
  const invoiceKey=e=>JSON.stringify([e.tenantId,e.subjectId,e.recordId]);
  const subjectKey=e=>JSON.stringify([e.tenantId,e.subjectId]);
  const learningHolds=new Map(),rightsDeliveryStates=new Map(),rightsErasures=new Map();
  for(const [order,event] of events.entries()){
   if(['backup_purge_prepared','backup_purged','access_archive_purge_prepared','access_archive_purged'].includes(event.type))continue;
   if(event.type===rightsDeliveryEventType){
    const key=JSON.stringify([event.tenantId,event.requestId]),previous=rightsDeliveryStates.get(key)?.event;
    if(!validRightsDeliveryEvent(event)||previous&&(previous.subjectId!==event.subjectId||previous.revision>=event.revision)){
     fail('직접 전달 증거의 대상이나 검토 순서를 확인해 주세요.');
    }
    rightsDeliveryStates.set(key,{event,order});
    continue;
   }
   if(event.type==='learning_content_hold'){
    const key=JSON.stringify([event.tenantId,event.lessonId]),previous=learningHolds.get(key);
    if(!s.organizations.some(org=>org.id===event.tenantId)||!validLearningHold(event)||
       (previous?.revision??0)+1!==event.revision||!!previous?.paused===event.paused)fail('복원 수업 중지 기록의 범위나 순서가 올바르지 않습니다.');
    learningHolds.set(key,event);
    continue;
   }
   if(!['erase_owned','retained_purged','retained_extended','tuition_purged','tuition_retention_extended','tuition_payment_posted',
       'tuition_checkout_opened','tuition_checkout_closed','tuition_refund_opened','tuition_refund_closed','tuition_refund_posted',
       'tuition_receipt_registered','tuition_receipt_voided']
       .includes(event.type)||!event.tenantId||!event.subjectId)fail('삭제 원장의 사건 범위가 올바르지 않습니다.');
   const key=invoiceKey(event);
   if(['tuition_checkout_opened','tuition_refund_opened'].includes(event.type)){
    const valid=event.type==='tuition_refund_opened'?!!event.payload:
      digest(event.binding)&&Number.isSafeInteger(event.amount)&&event.amount>0&&Number.isSafeInteger(event.expiresAt)&&event.expiresAt>event.at;
    if(reservations.has(key)||retiredInvoices.has(key)||erasedTuitionSubjects.has(subjectKey(event))||
       !uuid(event.entryId)||!uuid(event.recordId)||!digest(event.baseHash)||!valid){
     fail('진행 중인 결제·환불의 서명 기록이 일치하지 않습니다.');
    }
    reservations.set(key,event);
   }else if(['tuition_checkout_closed','tuition_refund_closed'].includes(event.type)){
    const open=reservations.get(key);
    if(open?.entryId!==event.entryId||open?.type!==event.type.replace('_closed','_opened'))fail('완료된 결제·환불과 대응하는 기록을 확인해 주세요.');
    reservations.delete(key);
   }else if(['tuition_payment_posted','tuition_refund_posted'].includes(event.type)){
    if(!event.payload||!event.recordId||!event.entryId||!digest(event.entryHash)||!digest(event.baseHash)){
     fail('결제·환불 확인 기록의 무결성이 맞지 않습니다.');
    }
    const refund=event.type==='tuition_refund_posted',open=reservations.get(key);
    if(refund||open){
     if(open?.type!==(refund?'tuition_refund_opened':'tuition_checkout_opened')||open.entryId!==event.entryId||
        open.baseHash!==event.baseHash)fail('확정 거래와 진행 중인 주문·환불의 기록이 다릅니다.');
     reservations.delete(key);
    }
    payments.push(event);
   }else if(['tuition_receipt_registered','tuition_receipt_voided'].includes(event.type)){
    if(!uuid(event.recordId)||!uuid(event.receiptId)||event.record?.id!==event.receiptId||!event.record?.payload){
     fail('영수증 발급 기록을 확인할 수 없습니다.');
    }
    receipts.push(event);
   }else if(event.type==='tuition_retention_extended'){
    if(!event.recordId||!Number.isSafeInteger(event.retentionUntil)||event.retentionUntil<=event.at||!Number.isSafeInteger(event.revision))fail('수강료 기록의 보유 연장을 확인할 수 없습니다.');
    tuitionHolds.set(event.recordId,event);
   }else if(event.type==='tuition_purged'){
    if(!event.recordId||reservations.has(key))fail('수강료 기록 파기에 필요한 복원 정보가 없습니다.');
    tuitionHolds.delete(event.recordId);
    retiredInvoices.add(invoiceKey(event));
    if(s.tuitionInvoices)s.tuitionInvoices=s.tuitionInvoices.filter(r=>r.id!==event.recordId||r.tenantId!==event.tenantId||r.studentId!==event.subjectId);
   }else if(event.type==='erase_owned'){
    if([...reservations.values()].some(order=>subjectKey(order)===subjectKey(event)))fail('삭제 전 온라인 결제·환불 종료 기록을 확인해 주세요.');
    erasedTuitionSubjects.add(subjectKey(event));
    if(!['teacher','student','parent'].includes(event.role)||!event.requestId||!event.jobId||event.execution?.kind!=='live_erasure'||!Array.isArray(event.required))fail('삭제 원장에 필요한 복원 정보가 없습니다.');
    const u=s.users.find(u=>u.id===event.subjectId&&u.tenantId===event.tenantId),tombstone={id:event.subjectId,tenantId:event.tenantId,role:event.role,name:'삭제된 계정',username:'deleted.'+event.subjectId,active:false,childIds:[],classIds:[],isOwner:false,revision:(u?.revision||0)+1,deletedAt:event.at,erasureId:event.jobId,processingRestriction:{id:'recovery-'+event.eventId,requestId:event.requestId,at:event.at,by:'recovery',scope:'ordinary_service'}};
    const keepRequestIds=rightsRequestsAfterErasure(db,vault,event,u);
    eraseOwned({db,state:s,tenantId:event.tenantId,subjectId:event.subjectId,tombstone,keepRequestId:event.requestId,keepRequestIds});
    rightsErasures.set(subjectKey(event),{requestId:event.requestId,order});
    for(const [id,held] of tuitionHolds)if(held.tenantId===event.tenantId&&held.subjectId===event.subjectId)tuitionHolds.delete(id);
    const row=db.prepare('SELECT * FROM privacy_requests WHERE id=? AND tenant_id=?').get(event.requestId,event.tenantId);
    let r;if(row){r=readRightsRecoveryRow(row,vault);if(r.subjectId!==event.subjectId||r.type!=='deletion')fail('복원할 삭제 요청의 색인이 일치하지 않습니다.');}
    else r={id:event.requestId,tenantId:event.tenantId,subjectId:event.subjectId,requesterId:event.requesterId||null,submittedBy:'recovery',origin:'recovery',clientKey:hash('recovery:'+event.requestId),fingerprint:hash(event.eventId),type:'deletion',details:'별도 삭제 원장에 따라 격리 복원 중 운영 자료를 다시 제거했습니다. 이전 원본 확인·안내 증거는 별도 보관 자료로 점검해야 합니다.',scopes:[],correction:null,revision:0,receivedAt:event.at,targetAt:at,history:[],mutations:[]};
    if(r.execution?.jobId!==event.jobId){r.status='live_data_removed';r.execution=event.execution;r.revision++;r.response='운영 자료 삭제 재적용. 매체·백업·원본 통지 증거는 별도 검토 대상입니다.';r.history.push({at,action:'recovery.reapplied',actorId:'local-server-admin',reference:reviewReference});}
    db.prepare('INSERT INTO privacy_requests(id,tenant_id,subject_id,requester_id,client_key,status,revision,received_at,payload) VALUES(?,?,?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET status=excluded.status,revision=excluded.revision,payload=excluded.payload').run(r.id,r.tenantId,r.subjectId,r.requesterId,r.clientKey,r.status,r.revision,r.receivedAt,JSON.stringify(vault.seal(r,{tenantId:r.tenantId,id:r.id})));
    for(const required of event.required)holds.set(required.id,{...required,tenantId:event.tenantId,subjectId:event.subjectId});
   }else if(event.type==='retained_extended')holds.set(event.recordId,{...event.required,tenantId:event.tenantId,subjectId:event.subjectId});
   else{holds.delete(event.recordId);db.prepare('DELETE FROM retained_personal_bodies WHERE id=? AND tenant_id=?').run(event.recordId,event.tenantId);db.prepare('DELETE FROM retained_personal_records WHERE id=? AND tenant_id=?').run(event.recordId,event.tenantId);}
  }
  let rightsDeliveryChecked=0,rightsDeliveryReapplied=0;
  for(const {event,order} of rightsDeliveryStates.values()){
   const erasure=rightsErasures.get(subjectKey(event));
   if(erasure&&erasure.order>order&&erasure.requestId!==event.requestId)continue;
   if(replayRightsDelivery({db,vault,event}))rightsDeliveryReapplied++;
   rightsDeliveryChecked++;
  }
  for(const hold of learningHolds.values())replayLearningHold(db,hold);
  for(const payment of payments){
   if(retiredInvoices.has(invoiceKey(payment))||erasedTuitionSubjects.has(subjectKey(payment)))continue;
   const invoice=s.tuitionInvoices?.find(r=>r.id===payment.recordId&&r.tenantId===payment.tenantId&&r.studentId===payment.subjectId);
   if(!invoice)fail('결제 확인에 대응하는 청구가 포함된 백업을 선택해 주세요.');
   const saved=invoice.entries.find(entry=>entry.id===payment.entryId);
   if(saved){
    if(tuitionEntryHash(saved)!==payment.entryHash)fail('복원 사본의 결제 확인 기록이 원장과 다릅니다.');
    continue;
   }
   let entry;
   try{entry=vault.open(payment.payload,tuitionPaymentKey(payment.tenantId,payment.recordId,payment.entryId));}
   catch{fail('결제 원장 내용을 복호화할 수 없습니다. 이전 개인정보 키를 확인해 주세요.');}
   const refund=payment.type==='tuition_refund_posted',identity=refund?'providerRefundHash':'providerPaymentHash';
   if(entry.id!==payment.entryId||entry.kind!==(refund?'refund':'receive')||tuitionEntryHash(entry)!==payment.entryHash){
    fail('서명된 결제 원장 내용과 복원 거래가 다릅니다.');
   }
   if(tuitionAccountingHash(invoice)!==payment.baseHash||
      s.tuitionInvoices.some(row=>row.entries.some(savedEntry=>savedEntry[identity]===entry[identity]))){
    fail('결제 전후 청구·수납 기록이 맞지 않습니다. 최신 백업으로 다시 검토해 주세요.');
   }
   try{addVerifiedTuitionPayment(invoice,entry);}
   catch{fail('검증된 결제를 복원 청구에 다시 기록할 수 없습니다.');}
  }
  for(const invoice of s.tuitionInvoices??[]){
   if(invoice.paymentCheck?.status==='waiting')delete invoice.paymentCheck;
   delete invoice.guardianRelease;
   delete invoice.checkout;
   delete invoice.refund;
   delete invoice.lastRefund;
   delete invoice.receipts;
  }
  for(const receipt of receipts){
   if(retiredInvoices.has(invoiceKey(receipt))||erasedTuitionSubjects.has(subjectKey(receipt)))continue;
   const invoice=s.tuitionInvoices?.find(r=>r.id===receipt.recordId&&r.tenantId===receipt.tenantId&&r.studentId===receipt.subjectId);
   if(!invoice)fail('영수증에 대응하는 청구와 수납이 포함된 백업을 선택해 주세요.');
   try{replayTuitionReceipt(invoice,receipt,vault);}
   catch{fail('영수증의 서명 기록·복호화 키와 복원 수납 내역을 확인해 주세요.');}
  }
  for(const open of reservations.values()){
   const invoice=s.tuitionInvoices?.find(r=>r.id===open.recordId&&r.tenantId===open.tenantId&&r.studentId===open.subjectId);
   if(!invoice||tuitionAccountingHash(invoice)!==open.baseHash){
    fail('진행 중인 결제·환불과 같은 청구·수납 내역이 들어 있는 백업을 선택해 주세요.');
   }
   if(open.type==='tuition_refund_opened'){
    let r;
    try{r=vault.open(open.payload,tuitionRefundKey(open.tenantId,open.recordId,open.entryId));}
    catch{fail('환불 요청의 복호화 키가 필요합니다.');}
    if(!r||r.id!==open.entryId||!uuid(r.requestId)||!digest(r.binding)||r.approvedAt!==open.at||
       r.baseHash!==open.baseHash||!refundReservationMatches(invoice,r)){
     fail('복원할 환불 요청과 청구·원거래 기록이 일치하지 않습니다.');
    }
    invoice.refund={...r,phase:'closing',nextAt:at,attempt:0};
   }else{
    if(tuitionTotals(invoice.amount,invoice.entries).balance!==open.amount)fail('복원할 결제 주문과 청구 잔액이 일치하지 않습니다.');
    invoice.checkout={id:open.entryId,amount:open.amount,baseHash:open.baseHash,binding:open.binding,
     openedAt:open.at,expiresAt:open.expiresAt,phase:'closing',nextAt:at,attempt:0};
   }
  }
  for(const held of tuitionHolds.values()){
   const invoice=s.tuitionInvoices?.find(r=>r.id===held.recordId&&r.tenantId===held.tenantId&&r.studentId===held.subjectId);
   if(!invoice||invoice.retentionUntil!==held.retentionUntil||invoice.revision<held.revision)fail('최신 수강료 보유 검토가 반영된 백업을 선택해 주세요.');
  }
  for(const required of holds.values()){
   const meta=db.prepare('SELECT * FROM retained_personal_records WHERE id=? AND tenant_id=?').get(required.id,required.tenantId),body=db.prepare('SELECT payload FROM retained_personal_bodies WHERE id=? AND tenant_id=?').get(required.id,required.tenantId);
   if(!meta||!body||meta.subject_id!==required.subjectId||hash(meta.payload)!==required.metadataHash||hash(body.payload)!==required.bodyHash)fail('필요한 최신 별도 보존 자료가 백업에 없습니다. 해당 자료가 포함된 검증 백업을 복원하기 전에는 재개할 수 없습니다.');
   const m=vault.open(JSON.parse(meta.payload),{tenantId:required.tenantId,id:'retained:'+required.id}),b=vault.open(JSON.parse(body.payload),{tenantId:required.tenantId,id:'retained-body:'+required.id+':1'});
   if(m.id!==required.id||m.subjectId!==required.subjectId||m.tenantId!==required.tenantId||m.expiresAt!==meta.expires_at||m.revision!==meta.revision||m.dataHash!==hash(JSON.stringify(b.data))||m.records!==b.data.length||b.id!==m.id||b.group!==m.group||b.jobId!==m.jobId)fail('별도 보존 자료의 본문 검증이 실패했습니다.');
  }
  // Restored sessions, passwords, authenticator generations and guardian grants
  // must never silently reactivate permissions from an old backup.
  s.sessions={};s.recoveryCodes=[];s.mfaRecoveries=[];delete s.smsOutbox;delete s.smsQueueCapacityDrops;
  delete s.tuitionSettlementJobs;
  for(const u of s.users){delete u.deviceDraftKey;delete u.pendingMfa;delete u.smsEnrollment;if(u.deletedAt)continue;u.restoreCredentialHold={at,reference:reviewReference};u.mustChangePassword=true;u.revision++;if(u.role==='parent')u.childIds=[];if(u.mfa){u.mfa.recoveryRequired=true;u.mfa.version=randomUUID();u.mfa.backups=[];}}
  for(const v of s.privacy.verifications)if(!v.revokedAt){v.revokedAt=at;v.revokedBy='recovery';v.revokeReason='복원 후 실제 법정대리인 재확인 필요';}
  const withheldReportPublications=withholdRestoredReports(db,s,at);
  db.prepare('UPDATE exam_state SET body=? WHERE id=1').run(JSON.stringify(s));
  db.exec('DELETE FROM recovery_events');for(const f of frames.slice(1))db.prepare('INSERT INTO recovery_events(seq,event_id,event) VALUES(?,?,?)').run(f.seq,f.event.eventId,JSON.stringify(f.event));
  db.prepare('UPDATE recovery_state SET seq=?,hash=?,database_id=? WHERE id=1').run(head.seq,head.hash,journal.databaseId);db.exec('COMMIT');
  return {ok:true,databaseId:journal.databaseId,journalSeq:head.seq,eraseEvents:events.filter(e=>e.type==='erase_owned').length,requiredRetainedRecords:holds.size,
   rightsDeliveryChecked,rightsDeliveryReapplied,withheldReportPublications,credentialsHeld:true,guardianReverificationRequired:true};
 }catch(e){db.exec('ROLLBACK');throw e;}
}
