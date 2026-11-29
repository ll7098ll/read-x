import {activeAccount,canTeachClass} from '../shared/organization.mjs';
import {restrictionIds,processingBlocked} from '../shared/processing-restrictions.mjs';
import {assistanceOptions} from '../shared/assistance-options.mjs';

const windowMs=30*86400000;
const fail=(status,message)=>{throw Object.assign(Error(message),{status});};
const validId=id=>typeof id==='string'&&/^[0-9a-f-]{36}$/i.test(id);
const tracked=['/assistance/activity','/assistance/request','/assistance/reply','/assistance/cancel'];
const isAssistancePath=path=>tracked.includes(path);

const visible=({nonce,tenantId,expiresAt,...request})=>request;

export function createActivityAssistance({db,randomUUID}){
  const getRun=db.prepare('SELECT body FROM learning_runs WHERE id=? AND tenant_id=?');
  const getAssignment=db.prepare('SELECT body FROM learning_assignments WHERE id=? AND tenant_id=?');
  const activity=(state,user,kind,recordId,at,blocked=restrictionIds(state,at))=>{
    if(typeof kind!=='string'||!Object.hasOwn(assistanceOptions,kind)||!validId(recordId))return;
    const tenant=user.tenantId;
    const read=statement=>{
      const row=statement.get(tenant+':'+recordId,tenant);
      return row?JSON.parse(row.body):undefined;
    };
    const record=kind==='exam'?state.attempts.find(a=>a.id===recordId&&a.tenantId===tenant):read(getRun);
    if(!record)return;
    const assignment=kind==='exam'
      ?state.assignments.find(a=>a.id===record.assignmentId&&a.tenantId===tenant)
      :JSON.parse(getAssignment.get(tenant+':'+record.assignmentId,tenant)?.body??'null');
    if(!assignment?.studentIds.includes(record.studentId))return;
    const classId=kind==='exam'?record.classId??assignment.classId:assignment.classId;
    if(!(user.role==='student'&&user.id===record.studentId)&&!canTeachClass(user,classId))return;
    const subject=state.users.find(v=>v.id===record.studentId&&v.tenantId===tenant);
    if(!subject||subject.deletedAt||!activeAccount(subject,at))return;
    if(blocked.has(subject.id))return {blocked:true};
    const deadline=kind==='exam'?record.deadlineAt:Math.max(record.dueAtOverride??0,assignment.dueAt);
    return {studentId:subject.id,classId,title:assignment.title,recordId,
      canRequest:record.status==='in_progress'&&deadline>at&&
        (kind==='exam'?!assignment.closedAt:!assignment.studentClosures?.[subject.id]),
      target:`#/${user.role}/${kind==='exam'?'exams':'classes'}/${recordId}`};
  };
  const scoped=(q,kind,recordId)=>{
    const result=activity(q.state,q.user,kind,recordId,q.at);
    if(result?.blocked)throw processingBlocked();
    if(!result)fail(404,'확인할 수 있는 본인 또는 담당 활동이 없습니다.');
    return result;
  };
  const rows=q=>(q.state.helpRequests??[]).filter(r=>r.tenantId===q.user.tenantId&&r.expiresAt>q.at);
  const views=(q,status)=>{
    const blocked=restrictionIds(q.state,q.at);
    return rows(q).filter(r=>r.status===status&&(q.user.role!=='student'||r.studentId===q.user.id)).flatMap(r=>{
      const context=activity(q.state,q.user,r.kind,r.recordId,q.at,blocked);
      return context&&!context.blocked?[{request:visible(r),context}]:[];
    });
  };
  const route=q=>{
    const {user,state,body,method,path,at}=q;
    if(method!=='POST'||!isAssistancePath(path))fail(404,'도움 요청을 찾을 수 없습니다.');
    if(!['student','teacher'].includes(user.role))fail(403,'학생과 담당 교사가 도움 요청을 사용할 수 있습니다.');
    const {kind,recordId}=body;
    if(path==='/assistance/activity'||path==='/assistance/request'){
      if(path==='/assistance/request'&&user.role!=='student')fail(403,'학생 본인만 도움을 요청할 수 있습니다.');
      const context=scoped(q,kind,recordId);
      const existing=rows(q).filter(r=>r.kind===kind&&r.recordId===recordId&&r.studentId===context.studentId);
      if(path==='/assistance/activity')return {canRequest:user.role==='student'&&context.canRequest,requests:existing.map(visible)};
      if(!validId(body.requestId)||typeof body.topic!=='string'||!Object.hasOwn(assistanceOptions[kind].topics,body.topic)){
        fail(400,'도움 요청 종류와 요청 번호를 확인해 주세요.');
      }
      const replay=rows(q).find(r=>r.studentId===user.id&&r.nonce===body.requestId);
      if(replay){
        if(replay.kind!==kind||replay.recordId!==recordId||replay.topic!==body.topic)fail(409,'이미 사용한 요청 번호입니다.');
        return {request:visible(replay)};
      }
      if(!context.canRequest)fail(409,'진행 중인 본인 활동에서 도움을 요청할 수 있습니다.');
      const open=existing.find(r=>r.status==='open');
      if(open)return {request:visible(open)};
      if(existing.length>=6)fail(409,'이 활동의 도움 요청 횟수를 모두 사용했습니다. 선생님에게 직접 알려 주세요.');
      const request={id:randomUUID(),nonce:body.requestId,tenantId:user.tenantId,studentId:user.id,kind,recordId,
        topic:body.topic,status:'open',revision:0,createdAt:at,expiresAt:at+windowMs};
      state.helpRequests??=[];
      state.helpRequests.push(request);
      return {request:visible(request)};
    }
    const replying=path==='/assistance/reply';
    if(user.role!==(replying?'teacher':'student'))fail(403,'요청을 수정할 권한이 없습니다.');
    const record=validId(body.id)&&rows(q).find(r=>r.id===body.id);
    if(!record)fail(404,'확인할 수 있는 도움 요청이 없습니다.');
    scoped(q,record.kind,record.recordId);
    const note=typeof body.note==='string'&&body.note.length<=400?body.note.trim():null;
    if(replying&&(typeof body.reply!=='string'||!Object.hasOwn(assistanceOptions[record.kind].replies,body.reply)||
      (body.reply==='guidance'?!note:body.note!==undefined&&body.note!==''))){
      fail(400,'활동에 맞는 안내를 선택하고 수업 안내는 400자 이내로 작성해 주세요.');
    }
    const status=replying?'answered':'cancelled';
    if(record.status===status&&body.revision===record.revision-1&&
      (!replying||record.reply===body.reply&&record.note===(note||undefined)))return {request:visible(record)};
    if(record.status!=='open'||body.revision!==record.revision)fail(409,'도움 요청이 변경되었습니다. 최신 상태를 확인해 주세요.');
    record.status=status;
    record.revision++;
    record.resolvedAt=at;
    if(replying){
      record.reply=body.reply;
      if(note)record.note=note;
    }
    return {request:visible(record)};
  };
  return {route,views};
}
