import {assignmentEnrollments,classForStudents,hasAssignmentEnrollment} from './organization.mjs';
import {ACCESS_META} from './access-meta.mjs';

const fail=(status,message)=>{throw Object.assign(Error(message),{status});};
const uuid=value=>typeof value==='string'&&/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(value);

export function validateScheduleWindow(opensAt,closesAt,at){
  if(!Number.isSafeInteger(opensAt)||!Number.isSafeInteger(closesAt)||Math.abs(opensAt)>8.64e15||
     Math.abs(closesAt)>8.64e15||closesAt<=Math.max(opensAt,at)||closesAt-opensAt>90*86400000){
    fail(400,'시작·마감 시각을 확인해 주세요. 응시 기간은 최대 90일입니다.');
  }
}

export function scheduleLocked(assignment,started){
  return !!(assignment.hasStarted||started||assignment.cancelledAt||assignment.closedAt||
    assignment.studentPublishedAt||assignment.gradingRevisions?.length);
}

export function changeExamSchedule({state,user,assignment,body,cancel,at,findForm,hash}){
  if(!uuid(body.requestId)||!Number.isSafeInteger(body.revision)||body.revision<0||body.confirmed!==true){
    fail(400,'배정 변경 내용과 확인 상태를 확인해 주세요.');
  }
  const studentIds=Array.isArray(body.studentIds)&&body.studentIds.every(uuid)?[...new Set(body.studentIds)].sort():null;
  const requestHash=hash(JSON.stringify([cancel,body.revision,body.title,body.opensAt,body.closesAt,body.classId,
    studentIds,body.formId,body.formVersion,body.formHash]));
  if(assignment.scheduleMutation?.id===body.requestId){
    if(requestHash!==assignment.scheduleMutation.hash)fail(409,'같은 요청 번호로 다른 변경을 적용할 수 없습니다.');
    return;
  }
  const revision=assignment.scheduleRevision??0;
  if(body.revision!==revision)fail(409,'배정이 변경되었습니다. 새로고침한 뒤 다시 확인해 주세요.');
  const started=state.attempts.some(attempt=>attempt.assignmentId===assignment.id&&attempt.tenantId===assignment.tenantId);
  if(scheduleLocked(assignment,started))fail(409,'응시가 시작되거나 종료된 회차는 배정을 변경할 수 없습니다.');
  const previousStudents=assignment.studentIds;
  const beforeForm=assignment.form;
  let supportReviewsCleared=0;
  if(cancel){
    assignment.cancelledAt=at;
    assignment.closedAt=at;
    supportReviewsCleared=Object.keys(assignment.examSupports??{}).length;
    delete assignment.examSupports;
  }else{
    const title=typeof body.title==='string'&&body.title.trim();
    if(!title||title.length>100||!studentIds?.length||
       typeof body.classId!=='string'||body.formId!==undefined&&typeof body.formId!=='string'){
      fail(400,'배정할 반·학생·회차 이름과 시험지를 확인해 주세요.');
    }
    const classId=classForStudents(state,user,studentIds,body.classId,at);
    validateScheduleWindow(body.opensAt,body.closesAt,at);
    const form=body.formId===undefined?beforeForm:findForm(body.formId,body.formVersion,body.formHash);
    const formChanged=form.id!==beforeForm.id||form.version!==beforeForm.version||form.contentHash!==beforeForm.contentHash;
    const retained=new Set(studentIds);
    const students=new Map(state.users.filter(v=>v.tenantId===user.tenantId&&retained.has(v.id)).map(v=>[v.id,v]));
    const sameStudents=studentIds.length===previousStudents.length&&previousStudents.every(id=>retained.has(id));
    const sameEnrollment=id=>hasAssignmentEnrollment(state,assignment,students.get(id));
    if(!formChanged&&sameStudents&&studentIds.every(sameEnrollment)&&title===assignment.title&&classId===assignment.classId&&
       body.opensAt===assignment.opensAt&&body.closesAt===assignment.closesAt){
      fail(400,'변경할 배정 내용을 선택해 주세요.');
    }
    for(const id of Object.keys(assignment.examSupports??{})){
      if(formChanged||!sameEnrollment(id)){delete assignment.examSupports[id];supportReviewsCleared++;}
    }
    Object.assign(assignment,{title,classId,studentIds,opensAt:body.opensAt,closesAt:body.closesAt,
      enrollmentIds:assignmentEnrollments(state,user.tenantId,studentIds),
      ...(formChanged?{form:structuredClone(form)}:{})});
  }
  assignment.scheduleRevision=revision+1;
  assignment.scheduleChangedAt=at;
  assignment.scheduleMutation={id:body.requestId,hash:requestHash};
  const action=cancel?'assignment.cancel':'assignment.reschedule';
  state.audit.push({at,tenantId:user.tenantId,actor:user.id,action,assignmentId:assignment.id,revision:assignment.scheduleRevision});
  return {[ACCESS_META]:{subjects:[...new Set([...previousStudents,...assignment.studentIds])],
    review:{operation:action,revision:assignment.scheduleRevision,previousCount:previousStudents.length,
      scheduledCount:cancel?0:assignment.studentIds.length,supportReviewsCleared,formId:assignment.form.id,
      formVersion:assignment.form.version,formHash:assignment.form.contentHash}}};
}
