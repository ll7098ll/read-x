import {createHash} from 'node:crypto';

export const rightsDeliveryEventType='rights_delivery_state';
const sha256=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const digest=value=>typeof value==='string'&&/^[a-f0-9]{64}$/.test(value);
const identifier=value=>typeof value==='string'&&value.length>0&&value.length<=150;
const uuid=value=>typeof value==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(value);
const context=event=>({tenantId:event.tenantId,id:'rights-delivery:'+event.requestId+':'+event.revision});
const fail=message=>{throw Object.assign(Error(message),{code:'RECOVERY_REPLAY_REQUIRED'});};
const mismatch=()=>fail('직접 전달 기록과 요청의 검토 상태가 다릅니다. 같은 결과 또는 최신 검토 이력이 포함된 백업을 확인해 주세요.');

export function rightsRequestHash({seq,...record}){
 return sha256(record);
}

export function readRightsRecoveryRow(row,vault){
 const r=vault.open(JSON.parse(row.payload),{tenantId:row.tenant_id,id:row.id});
 if(r.id!==row.id||r.tenantId!==row.tenant_id||r.subjectId!==row.subject_id||r.requesterId!==row.requester_id||
    r.clientKey!==row.client_key||r.status!==row.status||r.revision!==row.revision||r.receivedAt!==row.received_at){
  fail('복원할 권리 요청의 색인이 일치하지 않습니다.');
 }
 return r;
}

export function validRightsDeliveryEvent(event){
 return event.type===rightsDeliveryEventType&&identifier(event.tenantId)&&identifier(event.subjectId)&&
  uuid(event.requestId)&&Number.isSafeInteger(event.at)&&event.at>=0&&
  Number.isSafeInteger(event.revision)&&event.revision>0&&['confirmed','updated'].includes(event.kind)&&
  event.payload?.v===1;
}

export function rightsDeliveryEvent(r,vault,at,baseHash){
 const event={type:rightsDeliveryEventType,tenantId:r.tenantId,subjectId:r.subjectId,requestId:r.id,
  at,revision:r.revision,kind:baseHash?'confirmed':'updated'};
 const payload={stateHash:rightsRequestHash(r),...(baseHash?{baseHash,entry:r.history.at(-1),mutation:r.mutations.at(-1)}:{})};
 return {...event,payload:vault.seal(payload,context(event))};
}

function openEvent(event,vault){
 try{return vault.open(event.payload,context(event));}
 catch{fail('직접 전달 기록을 복호화할 수 없습니다. 이전 개인정보 키를 확인해 주세요.');}
}

function validConfirmation(event,evidence){
 const {entry,mutation,baseHash}=evidence??{};
 return digest(baseHash)&&entry?.action==='delivery'&&entry.at===event.at&&identifier(entry.actorId)&&
  ['in_person','written'].includes(entry.delivery?.channel)&&typeof entry.delivery.deliveredOn==='string'&&
  /^\d{4}-\d{2}-\d{2}$/.test(entry.delivery.deliveredOn)&&
  typeof entry.delivery.reference==='string'&&/^[a-zA-Z0-9][a-zA-Z0-9._:/-]{2,99}$/.test(entry.delivery.reference)&&
  typeof mutation?.id==='string'&&/^[a-zA-Z0-9-]{16,100}$/.test(mutation.id)&&digest(mutation.fingerprint);
}

export function replayRightsDelivery({db,vault,event}){
 const row=db.prepare('SELECT * FROM privacy_requests WHERE tenant_id=? AND id=?').get(event.tenantId,event.requestId);
 if(!row)fail('직접 전달 증거에 대응하는 권리 요청이 포함된 백업을 확인해 주세요.');
 const r=readRightsRecoveryRow(row,vault),evidence=openEvent(event,vault);
 if(r.subjectId!==event.subjectId||!digest(evidence?.stateHash)||
    (event.kind==='confirmed'&&!validConfirmation(event,evidence)))mismatch();
 if(r.revision===event.revision&&rightsRequestHash(r)===evidence.stateHash)return false;
 if(event.kind!=='confirmed'||r.revision+1!==event.revision||rightsRequestHash(r)!==evidence.baseHash)mismatch();
 r.history.push(evidence.entry);
 r.mutations.push(evidence.mutation);
 r.revision=event.revision;
 if(rightsRequestHash(r)!==evidence.stateHash)mismatch();
 db.prepare('UPDATE privacy_requests SET revision=?,payload=? WHERE tenant_id=? AND id=?')
  .run(r.revision,JSON.stringify(vault.seal(r,{tenantId:r.tenantId,id:r.id})),r.tenantId,r.id);
 return true;
}

export function rightsRequestsAfterErasure(db,vault,event,user){
 if(user?.erasureId!==event.jobId||user.deletedAt!==event.at)return new Set();
 const rows=db.prepare('SELECT * FROM privacy_requests WHERE tenant_id=? AND subject_id=? AND id<>?')
  .all(event.tenantId,event.subjectId,event.requestId);
 const keep=new Set();
 for(const row of rows){
  const r=readRightsRecoveryRow(row,vault),recorded=r.history[0];
  if(r.origin==='offline'&&recorded?.action==='submitted'&&recorded.at>=event.at)keep.add(r.id);
 }
 return keep;
}
