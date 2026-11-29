import {activeAccount,canTeachClass} from '../shared/organization.mjs';
import {restrictionIds} from '../shared/processing-restrictions.mjs';
import {examReleasePreview} from '../shared/exam-release-preview.mjs';

const pageSize=40;
const fail=(status,message)=>{throw Object.assign(Error(message),{status});};

export function createReviewQueue({learning,hash,assistance}){
  return ({user,state,path,method,body,at})=>{
    if(path!=='/review-queue'||method!=='POST')fail(404,'검토 목록 요청을 찾을 수 없습니다.');
    if(user.role!=='teacher')fail(403,'담당 교사만 검토 목록을 확인할 수 있습니다.');
    const classes=state.classes.filter(c=>c.tenantId===user.tenantId&&canTeachClass(user,c.id));
    const classNames=new Map(classes.map(c=>[c.id,c.name]));
    const {classId='',kind='',before=''}=body;
    if(classId&&!classNames.has(classId))fail(404,'담당 반을 찾을 수 없습니다.');
    if(!['','exam','reading'].includes(kind)||typeof before!=='string'||before.length>100)fail(400,'검토 목록 조건을 확인해 주세요.');
    const inScope=id=>classNames.has(id)&&(!classId||classId===id);
    const blocked=restrictionIds(state,at);
    const students=new Map(state.users.filter(v=>v.tenantId===user.tenantId&&v.role==='student'&&
      activeAccount(v,at)&&!v.deletedAt&&!blocked.has(v.id)).map(v=>[v.id,v]));
    const guardians=new Set(state.users.filter(v=>v.tenantId===user.tenantId&&v.role==='parent'&&
      activeAccount(v,at)&&!v.deletedAt&&!v.restoreCredentialHold&&!blocked.has(v.id)).flatMap(v=>v.childIds));
    const items=[];
    const push=(stage,a,when,student,extra={})=>items.push({
      id:stage+':'+(extra.help?.id??(student?extra.recordId:a.id)),stage,title:a.title,classId:a.classId,className:classNames.get(a.classId),
      at:when,...(student?{studentId:student.id,studentName:student.name,guardianLinked:guardians.has(student.id)}:{}),...extra
    });
    if(kind!=='reading'){
      const attemptsByExam=new Map();
      for(const attempt of state.attempts){
        if(attempt.tenantId!==user.tenantId||attempt.status==='in_progress'||!students.has(attempt.studentId))continue;
        if(!attemptsByExam.has(attempt.assignmentId))attemptsByExam.set(attempt.assignmentId,[]);
        attemptsByExam.get(attempt.assignmentId).push(attempt);
      }
      for(const exam of state.assignments){
        if(exam.tenantId!==user.tenantId||exam.cancelledAt||!inScope(exam.classId))continue;
        const attempts=(attemptsByExam.get(exam.id)??[]).filter(a=>exam.studentIds.includes(a.studentId));
        if(!attempts.length)continue;
        if(!exam.studentPublishedAt){
          const oldest=attempts.reduce((first,a)=>Math.min(first,a.submittedAt??at),at);
          push('exam_release',exam,oldest,null,{assignmentId:exam.id,release:examReleasePreview(state,exam,at,hash),target:`#/teacher/exams/${attempts[0].id}`});
          continue;
        }
        for(const attempt of attempts){
          const changed=(attempt.note??'')!==(attempt.publishedNote??'');
          if(attempt.parentPublishedAt&&!changed)continue;
          push(attempt.parentPublishedAt?'exam_republish':'exam_guardian',exam,attempt.submittedAt??at,students.get(attempt.studentId),
            {recordId:attempt.id,target:`#/teacher/exams/${attempt.id}`});
        }
      }
    }
    if(kind!=='exam'){
      for(const {assignment,run,complete,previouslyPublished} of learning.reviewWork({user,state,at})){
        const student=students.get(run.studentId);
        if(!student||!inScope(assignment.classId))continue;
        const stage=!complete?'reading_review':previouslyPublished?'reading_republish':'reading_release';
        push(stage,assignment,run.submittedAt??run.updatedAt??at,student,{recordId:run.id,target:`#/teacher/classes/${run.id}`});
      }
    }
    for(const {request,context} of assistance.views({user,state,at},'open')){
      if((kind&&kind!==request.kind)||!inScope(context.classId))continue;
      const student=students.get(context.studentId);
      if(!student)continue;
      const {id,revision,topic,kind:activityKind}=request;
      push('help_'+activityKind,context,request.createdAt,student,{
        recordId:request.recordId,target:context.target,help:{id,revision,topic,kind:activityKind}
      });
    }
    items.sort((a,b)=>Number(!!b.help)-Number(!!a.help)||a.at-b.at||a.id.localeCompare(b.id));
    const index=before?items.findIndex(item=>item.id===before):-1;
    if(before&&index<0)fail(409,'검토 목록이 바뀌었습니다. 첫 페이지를 다시 불러와 주세요.');
    const page=items.slice(index+1,index+1+pageSize);
    return {items:page,total:items.length,classes:classes.map(({id,name})=>({id,name})),
      next:index+1+page.length<items.length?page.at(-1).id:null};
  };
}
