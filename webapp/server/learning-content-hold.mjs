export const holdReasons=['accuracy','rights','accessibility','other'];
const identifier=value=>typeof value==='string'&&/^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,149}$/.test(value);
const reference=value=>typeof value==='string'&&/^[a-zA-Z0-9][a-zA-Z0-9._:/-]{2,99}$/.test(value);

export function validLearningHold(event){
  return identifier(event.lessonId)&&Number.isSafeInteger(event.revision)&&event.revision>0&&
    typeof event.paused==='boolean'&&holdReasons.includes(event.reason)&&reference(event.reference);
}

export function learningHoldState(event){
  return {id:event.lessonId,holdRevision:event.revision,contentHash:null,
    hold:event.paused?{reason:event.reason,reference:event.reference,at:event.at}:null};
}

export function replayLearningHold(db,event){
  const key=event.tenantId+':'+event.lessonId;
  const saved=db.prepare('SELECT body FROM learning_approvals WHERE id=? AND tenant_id=?').get(key,event.tenantId);
  const prior=saved&&JSON.parse(saved.body),revision=prior?.holdRevision??0;
  const next=learningHoldState(event);
  if(revision>event.revision)throw Error('복원 수업 중지 기록이 서명 원장보다 앞섭니다.');
  if(revision===event.revision){
    if(JSON.stringify(prior.hold??null)!==JSON.stringify(next.hold)||event.paused&&prior.contentHash)throw Error('복원 수업 중지 기록이 서명 원장과 다릅니다.');
    return;
  }
  db.prepare('INSERT INTO learning_approvals (id,tenant_id,body) VALUES (?,?,?) ON CONFLICT(id) DO UPDATE SET body=excluded.body').run(key,event.tenantId,JSON.stringify(next));
}
