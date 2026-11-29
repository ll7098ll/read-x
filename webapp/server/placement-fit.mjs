import {canTeachClass,activeAccount} from '../shared/organization.mjs';
import {restrictionIds} from '../shared/processing-restrictions.mjs';
import {pilotHash} from './pilot-content.mjs';
import {courseBundle,courseOrder} from './course-content.mjs';
export const fitPolicy='placement-fit-1';
const fail=(status,message)=>{throw Object.assign(Error(message),{status});};
const text=v=>typeof v==='string'&&v.trim().length>0&&v.length<=2000;
const submitted=r=>['submitted','reviewed'].includes(r?.status);
export function trainingEvidence(assignment,run,accessible=true){
 if(!accessible)return {assignmentId:assignment?.id,status:'restricted',restricted:true};
 const qs=assignment?.lesson.levelQuestions?.[assignment.level]||assignment?.lesson.questions||[];
 const rows=qs.map((q,index)=>{const response=run?.run?.responses?.[q.id],subs=response?.submissions||[],first=subs[0],last=subs.at(-1),scored=q.responseKind!=='explanation'&&q.options?.length>0;
  return {questionId:q.id,answered:!!first,scored,firstCorrect:scored&&first?first.choice===q.answer:null,latestCorrect:scored&&last?last.choice===q.answer:null,
   guidedByDesign:index<2||assignment.level==='supported',additionalHelp:!!(response?.hintLevel||response?.revealed||subs.some(s=>s.hintLevel>0)),revised:subs.length>1,
   review:run?.reviews?.[q.id]?{outcome:run.reviews[q.id].outcome,note:run.reviews[q.id].note}:null};});
 const scored=rows.filter(q=>q.scored&&q.answered),start=run?.createdAt,end=run?.submittedAt;
 return {assignmentId:assignment?.id,title:assignment?.title,runId:run?.id,status:run?.status||'not_started',revision:run?.revision??null,total:qs.length,answered:rows.filter(q=>q.answered).length,
  scored:scored.length,firstCorrect:scored.filter(q=>q.firstCorrect).length,latestCorrect:scored.filter(q=>q.latestCorrect).length,
  reviewed:rows.filter(q=>q.review).length,success:rows.filter(q=>q.review?.outcome==='success').length,needsSupport:rows.filter(q=>q.review?.outcome==='needs_support').length,
  helpCount:rows.filter(q=>q.additionalHelp).length,guidedCount:rows.filter(q=>q.guidedByDesign).length,revisedCount:rows.filter(q=>q.revised).length,
  elapsedMs:submitted(run)&&Number.isFinite(start)&&Number.isFinite(end)&&end>=start?end-start:null,
  complete:submitted(run)&&qs.length>0&&rows.every(q=>q.review),rows};
}
export function fitEvidence({plan,record,placement,assignments,runs,teacher}){
 const training=plan.training.slice(0,2).map(t=>{const a=assignments.find(a=>a.id===t.assignmentId);return {...trainingEvidence(a,runs.find(r=>r.assignmentId===t.assignmentId),!!a&&canTeachClass(teacher,a.classId)),assignmentId:t.assignmentId};});
 const checks=plan.checks.map(c=>({id:c.id,title:c.content.title,purpose:c.purpose,status:c.status,revision:c.revision,submittedAt:c.submittedAt,
  choiceMatch:c.status==='submitted'||c.status==='reviewed'?c.choiceMatch:null,evidenceMatch:c.status==='submitted'||c.status==='reviewed'?c.evidenceMatch:null,
  responseMode:c.answer?.responseMode||'written',support:c.answer?.responseMode==='oral_requested'?c.oralObservation?.support||'unobserved':'not_observed',
  review:c.review?{outcome:c.review.outcome,note:c.review.note}:null,
  passed:c.status==='reviewed'&&c.choiceMatch===true&&c.evidenceMatch===true&&c.review?.outcome==='success'&&(c.answer?.responseMode!=='oral_requested'||c.oralObservation?.support==='independent')}));
 const missing=training.flatMap((t,i)=>t.restricted?[`${i+1}회 수업은 현재 교사의 담당 반 자료가 아닙니다.`]:!submitted(t)?[`${i+1}회 학습 제출 필요`]:!t.complete?[`${i+1}회 문항별 교사 검토 필요`]:[]);
 if(!checks.some(c=>c.purpose==='independent'&&c.status==='reviewed'))missing.push('새 글 독립 확인 1개 이상 교사 검토 필요');
 const evidence={policyVersion:fitPolicy,planId:plan.id,revision:record.revision,grade:plan.grade,course:plan.course,level:plan.level,startedAt:plan.startedAt,
  calibration:{applied:plan.checkBank.some(q=>q.pilotCalibration),digest:plan.calibrationContext?.digest||null,itemCount:plan.checkBank.filter(q=>q.pilotCalibration).length},
  originalPlacement:placement.initialDecision||placement.decision,comparison:placement.applicationComparison||null,hold:placement.calibrationHold?{active:placement.calibrationHold.active,revision:placement.calibrationHold.revision}:null,
  training,checks,ready:missing.length===0,missing};
 // Also bind the proof to immutable assignment snapshots and all current work, never to wall-clock time.
 return {...evidence,evidenceHash:pilotHash({evidence,placementRevision:placement.revision,assignments:plan.training.map(t=>{const a=assignments.find(a=>a.id===t.assignmentId);return [t.assignmentId,a?.contentHash,a?.studentClosures];}),runs:runs.map(r=>[r.id,r.revision,r.status]),exposures:record.exposures})};
}
export function unseenAvailability(bundle,seen){
 const pools=[[0,1,2,3,4,7],[5,7],[6,7]].map(indices=>indices.map(i=>bundle.checks[i].familyId).filter(f=>!seen.has(f)));
 const feasible=pools[1].some(t=>pools[2].some(m=>t!==m&&pools[0].filter(f=>f!==t&&f!==m).length>=5));
 return {independent:pools[0].length,transfer:pools[1].length,maintenance:pools[2].length,feasible};
}
export function createPlacementFitService({db,lessons,delegate,randomUUID,calibration,makePlan,view}){
 const all=(table,tenant)=>db.prepare(`SELECT body FROM ${table} WHERE tenant_id=?`).all(tenant).map(r=>JSON.parse(r.body));
 const get=(table,id,tenant)=>{const r=db.prepare(`SELECT body FROM ${table} WHERE id=? AND tenant_id=?`).get(`${tenant}:${id}`,tenant);return r?JSON.parse(r.body):null;};
 const put=(table,id,u,r)=>db.prepare(`INSERT INTO ${table} VALUES(?,?,?) ON CONFLICT(id) DO UPDATE SET body=excluded.body`).run(`${u.tenantId}:${id}`,u.tenantId,JSON.stringify(r));
 return ({user:u,state,path,method,body,at})=>{
  if(u.role!=='teacher')fail(403,'담당 교사만 배치 적합성을 판단할 수 있습니다.');
  const s=state.users.find(s=>s.id===body.studentId&&s.tenantId===u.tenantId&&s.role==='student');
  if(!s||!activeAccount(s,at)||restrictionIds(state,at).has(s.id)||!canTeachClass(u,s.classId))fail(404,'담당 재원 학생을 확인해 주세요.');
  const r=get('learning_courses',s.id,u.tenantId),p=get('learning_placements',s.id,u.tenantId);
  if(!r?.plan||!p?.decision)fail(409,'승인된 학습 계획이 필요합니다.');
  const assignments=all('learning_assignments',u.tenantId),runs=all('learning_runs',u.tenantId).filter(run=>run.studentId===s.id);
  const evidence=fitEvidence({plan:r.plan,record:r,placement:p,assignments,runs,teacher:u});
  const decisions=[...r.history,r.plan].flatMap(plan=>(plan.fitReview?.decisions||[]).filter(d=>!d.classId||canTeachClass(u,d.classId)).map(d=>({...d,sourcePlanName:plan.name})));
  if(path==='/learning/course/fit'&&method==='POST')return {evidence,decisions,hold:p.calibrationHold||null};
  const request={planId:body.planId,evidenceHash:body.evidenceHash,action:body.action,judgment:body.judgment,note:typeof body.note==='string'?body.note.trim():null,early:body.early===true,earlyReason:typeof body.earlyReason==='string'?body.earlyReason.trim():'',readingObservation:body.readingObservation||null,course:body.course,level:body.level,suspendCalibration:body.suspendCalibration===true,previewHash:body.previewHash,approved:body.approved};
  if(path.endsWith('/decide')){
   if(!text(body.mutationId)||body.mutationId.length>150)fail(400,'결정 요청 식별자가 필요합니다.');
   const old=decisions.find(d=>d.mutationId===body.mutationId&&d.by===u.id);
   if(old){if(old.requestHash!==pilotHash(request))fail(409,'같은 요청 식별자로 다른 결정을 저장할 수 없습니다.');return {course:view(s,r,at,true),decision:old,replayed:true};}
  }
  if(body.planId!==r.plan.id||body.evidenceHash!==evidence.evidenceHash)fail(409,'학습·검토 기록이 바뀌었습니다. 배치 적합성을 새로 불러와 주세요.');
  const preview=()=>{
   if(!courseOrder.includes(body.course)||!['supported','standard','challenge'].includes(body.level))fail(400,'새 코스와 글 수준을 선택해 주세요.');
   const override=body.suspendCalibration===true?{active:true,revision:(p.calibrationHold?.revision||0)+1}:undefined;
   const context=calibration?.resolve({...s,grade:p.grade},state,at,{holdOverride:override}),base=courseBundle(p.grade,body.course,lessons);
   const bundle=context?calibration.applyBundle(base,context,body.level):base;
   const seen=new Set(r.exposures.map(e=>e.familyId));
   for(const run of all('pilot_runs',u.tenantId).filter(run=>run.studentId===s.id))for(const item of run.items||[])if(run.presented?.[item.key]!=null)seen.add(item.familyId);
   const availability=unseenAvailability(bundle,seen);
   return {bundle,availability,previewHash:pilotHash({evidenceHash:evidence.evidenceHash,course:body.course,level:body.level,suspend:body.suspendCalibration===true,bundle:bundle.hash,seen:[...seen].sort()})};
  };
  if(path==='/learning/course/fit/preview'&&method==='POST')return preview();
  if(path!=='/learning/course/fit/decide'||method!=='POST')fail(404,'배치 검토 요청을 확인해 주세요.');
  if(!['maintain','reassign','stop_calibration','resume_calibration'].includes(body.action)||!['appropriate','too_hard','too_easy','unclear'].includes(body.judgment)||!text(body.note))fail(400,'배치 판단·조치·교사 의견을 작성해 주세요.');
  if(!evidence.ready&&(!body.early||!text(body.earlyReason)))fail(400,'자료가 부족합니다. 조기 판단 사유를 별도로 남겨 주세요.');
  const reading=body.readingObservation?{state:body.readingObservation.state,note:typeof body.readingObservation.note==='string'?body.readingObservation.note.trim():null}:null;
  if(p.grade<=2&&(!reading||!['observed','follow_up'].includes(reading.state)||!text(reading.note)))fail(400,'저학년의 실제 읽기 관찰 여부와 의견을 남겨 주세요.');
  let prepared;
  if(body.action==='reassign'){
   prepared=preview();if(body.approved!==true||body.previewHash!==prepared.previewHash)fail(409,'새 수업·정답·성취 확인 자료를 검토하고 최신 미리보기를 승인해 주세요.');
   if(!prepared.availability.feasible)fail(409,'미노출 자료가 부족해 독립 확인 5개·적용·유지 확인을 구성할 수 없습니다. 다른 코스 또는 새 자료가 필요합니다.');
  }
  if(body.action==='stop_calibration'&&p.calibrationHold?.active)fail(409,'이미 이 학생의 이후 보정 적용이 중지되어 있습니다.');
  if(body.action==='resume_calibration'&&!p.calibrationHold?.active)fail(409,'중지된 보정이 없습니다.');
  const decision={id:randomUUID(),mutationId:body.mutationId,requestHash:pilotHash(request),action:body.action,judgment:body.judgment,note:body.note.trim(),early:!evidence.ready,earlyReason:!evidence.ready?body.earlyReason.trim():null,readingObservation:reading||null,at,by:u.id,classId:s.classId,sourcePlanId:r.plan.id,evidence};
  const hold=active=>{const previous=p.calibrationHold; p.calibrationHold={active,revision:(previous?.revision||0)+1,at,by:u.id,note:body.note.trim(),history:[...(previous?.history||[]),...(previous?[{active:previous.active,revision:previous.revision,at:previous.at,by:previous.by,note:previous.note}]:[])]};};
  if(body.action==='stop_calibration'||body.action==='resume_calibration'||body.action==='reassign'&&body.suspendCalibration===true)hold(body.action!=='resume_calibration');
  r.plan.fitReview||={decisions:[]};r.plan.fitReview.decisions.push(decision);
  if(body.action==='reassign'){
   for(const lesson of prepared.bundle.training)delegate({user:u,state,path:'/learning/approvals',method:'POST',body:{lessonId:lesson.id,contentHash:delegate({user:u,state,path:`/learning/catalog/${lesson.id}`,method:'GET',body:{},at}).contentHash,note:body.note,pilot:true},at});
   const next=makePlan({...s,teacher:u,state},body.course,body.level,at,prepared.bundle,null);
   const old=r.plan;old.status='reassigned';old.endedAt=at;decision.targetPlanId=next.id;
   for(const t of [...old.training,...old.remediations||[]]){
    const a=assignments.find(a=>a.id===t.assignmentId);if(!a)continue;
    a.studentClosures||={};a.studentClosures[s.id]={at,decisionId:decision.id};put('learning_assignments',a.id,s,a);
    const run=runs.find(run=>run.assignmentId===a.id);if(run?.status==='in_progress'){run.status='stopped';run.stoppedAt=at;run.updatedAt=at;run.revision++;put('learning_runs',run.id,s,run);}
   }
   for(const c of old.checks)if(c.status==='in_progress'){c.status='closed';c.closedAt=at;c.revision++;}
   r.history.push(old);r.plan=next;
   p.initialDecision||=structuredClone(p.decision);p.decisionHistory||=[];p.decisionHistory.push(p.decision);
   p.decision={course:body.course,level:body.level,lessonId:next.training[0].lessonId,note:'첫 학습 결과에 따른 교사 재배치',at,by:u.id,policyVersion:fitPolicy};p.assignmentId=next.training[0].assignmentId;p.status='provisional';
  }else if(body.action==='maintain')p.status=evidence.ready&&body.judgment==='appropriate'&&(p.grade>2||reading.state==='observed')?'confirmed':'provisional';
  p.revision++;p.updatedAt=at;r.revision++;
  r.placementNotice={action:body.action,at,message:body.action==='reassign'?'선생님이 학습 코스를 조정했어요. 새 계획의 첫 수업부터 시작해요.':body.action==='maintain'?'선생님과 지금 코스로 학습을 이어가요.':body.action==='stop_calibration'?'선생님이 이후 새 계획에 사용할 기준을 조정했어요. 지금 수업은 이어갈 수 있어요.':'선생님이 이후 새 계획의 기준을 다시 확인했어요.'};
  put('learning_placements',s.id,s,p);put('learning_courses',s.id,s,r);state.audit.push({at,actor:u.id,action:'course.fit.'+body.action,id:decision.id});
  return {course:view(s,r,at,true),decision};
 };
}
