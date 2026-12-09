import {activeAccount,hasAssignmentEnrollment} from './organization.mjs';
import {restrictionIds} from './processing-restrictions.mjs';

export function examReleasePreview(state,assignment,at,hash){
  const blocked=restrictionIds(state,at);
  const assigned=assignment.studentIds.filter(id=>!blocked.has(id));
  const attempts=state.attempts.filter(a=>a.assignmentId===assignment.id&&a.tenantId===assignment.tenantId&&!blocked.has(a.studentId));
  const started=new Set(attempts.map(a=>a.studentId));
  const waiting=state.users.filter(u=>u.tenantId===assignment.tenantId&&assigned.includes(u.id)&&
    !started.has(u.id)&&activeAccount(u,at)&&hasAssignmentEnrollment(state,assignment,u)).map(u=>u.id).sort();
  return {
    submitted:attempts.filter(a=>a.status!=='in_progress').length,
    inProgress:attempts.filter(a=>a.status==='in_progress').length,
    unstarted:waiting.length,
    closesAt:assignment.closesAt,
    hash:hash(JSON.stringify([assignment.id,assignment.scheduleRevision??0,assignment.closesAt,assignment.closedAt??null,
      assignment.studentPublishedAt??null,assignment.publicationVersion??0,assignment.gradingRevisions?.at(-1)?.version??1,
      waiting,attempts.map(a=>[a.id,a.status]).sort()]))
  };
}
