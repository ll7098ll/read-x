import {activeAccount,hasAssignmentEnrollment} from '../shared/organization.mjs';
import {restrictionIds} from '../shared/processing-restrictions.mjs';
import {ACCESS_META} from '../shared/access-meta.mjs';

export const notificationWindow=30*86400000;
const pageSize=40;
const fail=(status,message)=>{throw Object.assign(Error(message),{status});};
const validId=id=>typeof id==='string'&&/^[0-9a-f]{64}$/.test(id);

export function createNotifications({learning,hash,assistance}){
  return ({user,state,path,method,body,query,at})=>{
    if(!['student','parent'].includes(user.role))fail(403,'학생과 보호자는 자신의 알림을 확인할 수 있습니다.');
    const blocked=restrictionIds(state,at);
    const isParent=user.role==='parent';
    const allowed=new Set(isParent?user.childIds:[user.id]);
    const students=new Map(state.users.filter(v=>allowed.has(v.id)&&v.tenantId===user.tenantId&&
      v.role==='student'&&activeAccount(v,at)&&!v.deletedAt&&!blocked.has(v.id)).map(v=>[v.id,v]));
    const byId=new Map();
    const add=(kind,recordId,studentId,when,title,target,version=0,identityKind=kind)=>{
      const student=students.get(studentId);
      if(!student||!Number.isSafeInteger(when)||when>at||when<=at-notificationWindow)return;
      const id=hash(JSON.stringify([user.id,identityKind,recordId,studentId,when,version]));
      byId.set(id,{id,kind,studentId,...(isParent?{studentName:student.name}:{}),at:when,title,target});
    };
    const exams=new Map(state.assignments.filter(a=>a.tenantId===user.tenantId).map(a=>[a.id,a]));
    const started=new Set(),completed=new Set();
    for(const attempt of state.attempts){
      if(attempt.tenantId!==user.tenantId||!students.has(attempt.studentId))continue;
      const exam=exams.get(attempt.assignmentId);
      if(!exam?.studentIds.includes(attempt.studentId))continue;
      started.add(exam.id);
      if(!attempt.submittedAt)continue;
      completed.add(exam.id);
      if(exam.studentPublishedAt&&(!isParent||attempt.parentPublishedAt)){
        const publishedAt=isParent?attempt.parentPublishedAt:exam.studentPublishedAt;
        const publishedVersion=isParent?attempt.parentPublishedGradingVersion:exam.studentPublishedGradingVersion;
        const target=`#/${user.role}/exams/${attempt.id}`;
        add('exam_result',attempt.id,attempt.studentId,publishedAt,exam.title,target,exam.publicationVersion??0);
        const correction=exam.gradingRevisions?.at(-1);
        if(correction&&(publishedVersion===undefined?correction.at>publishedAt:correction.version>publishedVersion)){
          add('exam_correction',attempt.id,attempt.studentId,correction.at,exam.title,target,correction.version);
        }
      }
    }
    if(!isParent)for(const exam of exams.values()){
      if(!exam.studentIds.includes(user.id)||!started.has(exam.id)&&!hasAssignmentEnrollment(state,exam,user))continue;
      if(exam.cancelledAt){
        add('exam_cancelled',exam.id,user.id,exam.cancelledAt,exam.title,'#/student/exams',exam.scheduleRevision);
      }else if(!exam.closedAt&&exam.closesAt>at&&!completed.has(exam.id)){
        add(exam.scheduleRevision?'exam_rescheduled':'exam_assignment',exam.id,user.id,exam.scheduleChangedAt??exam.createdAt,
          exam.title,'#/student/exams',exam.scheduleRevision??0);
      }
    }
    if(students.size){
      const reading=learning.route({user,state,path:'/learning/dashboard',method:'GET',body:{},at});
      const assignments=new Map(reading.assignments.map(a=>[a.id,a]));
      const runs=new Map(reading.runs.map(r=>[r.assignmentId,r]));
      if(!isParent)for(const assignment of assignments.values()){
        const run=runs.get(assignment.id);
        if((run||!assignment.newStartsPaused)&&!assignment.closedStudentIds?.includes(user.id)&&Math.max(assignment.dueAt,run?.dueAtOverride??0)>at&&
          (!run||run.status==='in_progress')){
          add(assignment.replacedEdition?'reading_replaced':'reading_assignment',assignment.id,user.id,assignment.createdAt,assignment.title,
            `#/student/classes?assignment=${encodeURIComponent(assignment.id)}`,0,'reading_assignment');
        }
      }
      for(const run of reading.runs){
        const assignment=assignments.get(run.assignmentId);
        if(run.publishedAt&&assignment?.studentIds.includes(run.studentId)){
          add('reading_result',run.id,run.studentId,run.publishedAt,assignment.title,`#/${user.role}/classes/${run.id}`);
        }
      }
    }
    if(!isParent){
      for(const {request,context} of assistance.views({user,state,at},'answered')){
        add(request.kind+'_help',request.id,user.id,request.resolvedAt,context.title,context.target+'?help=1');
      }
    }
    const receipts=(state.noticeReads??[]).filter(r=>r.recipientId===user.id);
    const readById=new Map(receipts.map(r=>[r.id,r.readAt]));
    if(path==='/notifications'&&method==='GET'){
      const items=[...byId.values()].sort((a,b)=>b.at-a.at||a.id.localeCompare(b.id));
      const before=query.get('before');
      if(before&&!validId(before))fail(400,'알림 목록의 다음 위치를 확인해 주세요.');
      const index=before?items.findIndex(item=>item.id===before):-1;
      if(before&&index<0)fail(409,'알림이 변경되었습니다. 최신 목록을 새로 불러와 주세요.');
      const page=items.slice(index+1,index+1+pageSize);
      return {items:page.map(item=>({...item,readAt:readById.get(item.id)??null})),
        unread:items.filter(item=>!readById.has(item.id)).length,
        next:index+1+page.length<items.length?page.at(-1).id:null};
    }
    if(path==='/notifications/read'&&method==='POST'){
      if(!Array.isArray(body.ids)||!body.ids.length||body.ids.length>pageSize||!body.ids.every(validId)){
        fail(400,'읽음으로 표시할 알림을 확인해 주세요.');
      }
      const ids=[...new Set(body.ids)];
      if(ids.some(id=>!byId.has(id)))fail(404,'현재 확인할 수 있는 알림만 읽음으로 표시할 수 있습니다.');
      state.noticeReads??=[];
      for(const id of ids){
        if(readById.has(id))continue;
        const {studentId,kind,at:notifiedAt}=byId.get(id);
        state.noticeReads.push({id,recipientId:user.id,studentId,kind,notifiedAt,readAt:at,expiresAt:notifiedAt+notificationWindow});
      }
      return {ok:true,[ACCESS_META]:{subjects:ids.map(id=>byId.get(id).studentId)}};
    }
    fail(404,'알림 요청을 찾을 수 없습니다.');
  };
}
