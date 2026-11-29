import {createHash} from 'node:crypto';
import {restrictionIds} from '../shared/processing-restrictions.mjs';
import {currentPolicy} from '../shared/privacy.mjs';
import {verifiedSmsRecipient} from './guardian-sms.mjs';

const hour=3600000,retention=7*24*hour,queueLifetime=24*hour,maxAttempts=5,limit=2000;
const publishedTime=at=>Number.isSafeInteger(at)&&at>0;
const key=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');

function reportBinding(path,method,body){
 if(method!=='POST'||body.publish!==true||body.revoke)return null;
 const exam=/^\/attempts\/([a-f0-9-]{36})\/review$/.exec(path);
 if(exam)return {kind:'exam_report',recordId:exam[1]};
 const reading=/^\/learning\/runs\/([a-f0-9-]{36})\/review$/.exec(path);
 return reading?{kind:'reading_report',recordId:reading[1]}:null;
}

export function createSmsOutbox({db,dbId,relay,enabled,vault,transact,onError=()=>{}}){
 const configuration=(s,tenantId)=>{
  if(!enabled||s.organizations.find(o=>o.id===tenantId)?.privacyMode!=='enforced')return 'disabled';
  const notice=currentPolicy(s,tenantId)?.smsNotice;
  if(!notice)return 'notice_missing';
  if(!relay)return 'relay_missing';
  return notice.provider===relay.provider?'configured':'provider_mismatch';
 };
 const configured=(s,tenantId)=>configuration(s,tenantId)==='configured';
 const deliveryId=(tenantId,parentId,kind,recordId)=>key([dbId,tenantId,parentId,kind,recordId]);
 const recipient=(s,u,studentId,at,blocked)=>{
  try{return verifiedSmsRecipient(s,u,studentId,at,vault,relay.provider,blocked);}
  catch(e){if(e.code!=='SMS_ENROLLMENT_INVALID')throw e;onError();return null;}
 };
 const auditMeta=(job,status)=>({tenantId:job.tenantId,subjects:[job.parentId,job.studentId].sort(),resourceId:job.id,status});
 const row=(table,tenant,id)=>{
  const result=db.prepare(`SELECT body FROM ${table} WHERE id=? AND tenant_id=?`).get(tenant+':'+id,tenant);
  return result?JSON.parse(result.body):null;
 };
 const publication=(s,tenantId,{kind,recordId})=>{
  if(kind==='exam_report'){
   const attempt=s.attempts.find(a=>a.id===recordId&&a.tenantId===tenantId);
   if(!attempt?.submittedAt||!publishedTime(attempt.parentPublishedAt))return null;
   const assignment=s.assignments.find(a=>a.id===attempt.assignmentId&&a.tenantId===tenantId);
   return assignment&&!assignment.cancelledAt&&assignment.studentPublishedAt&&assignment.studentIds.includes(attempt.studentId)?
    {studentId:attempt.studentId,publishedAt:attempt.parentPublishedAt}:null;
  }
  if(kind!=='reading_report')return null;
  const run=row('learning_runs',tenantId,recordId),release=row('learning_releases',tenantId,recordId);
  if(!run?.submittedAt||!publishedTime(run.publishedAt)||!release||release.processingWithheld||
     release.studentId!==run.studentId||release.assignmentId!==run.assignmentId||release.publishedAt!==run.publishedAt)return null;
  const assignment=row('learning_assignments',tenantId,run.assignmentId);
  return assignment?.studentIds.includes(run.studentId)?{studentId:run.studentId,publishedAt:run.publishedAt}:null;
 };
 const candidate=({s,user,path,method,body})=>{
  if(user?.role!=='teacher'||!configured(s,user.tenantId))return null;
  const report=reportBinding(path,method,body);
  return report?{...report,tenantId:user.tenantId,prior:publication(s,user.tenantId,report)}:null;
 };
 const enqueue=(s,event,at)=>{
  if(!event)return;
  const report=publication(s,event.tenantId,event);
  if(!report||report.publishedAt!==at)return;
  if(event.prior){
   for(const job of s.smsOutbox??[]){
    if(job.status==='waiting'&&job.tenantId===event.tenantId&&job.kind===event.kind&&job.recordId===event.recordId&&
       job.studentId===event.prior.studentId&&job.publishedAt===event.prior.publishedAt)job.publishedAt=at;
   }
   return;
  }
  const blocked=restrictionIds(s,at);
  for(const u of s.users){
   if(u.tenantId!==event.tenantId||u.role!=='parent')continue;
   const enrollment=recipient(s,u,report.studentId,at,blocked);
   if(!enrollment)continue;
   const id=deliveryId(u.tenantId,u.id,event.kind,event.recordId);
   s.smsOutbox??=[];
   if(s.smsOutbox.some(job=>job.id===id))continue;
   if(s.smsOutbox.length>=limit){
    s.smsQueueCapacityDrops??={};
    s.smsQueueCapacityDrops[u.tenantId]=(s.smsQueueCapacityDrops[u.tenantId]??0)+1;
    continue;
   }
   s.smsOutbox.push({id,tenantId:u.tenantId,parentId:u.id,enrollmentId:enrollment.id,studentId:report.studentId,
    recordId:event.recordId,kind:event.kind,publishedAt:report.publishedAt,binding:relay.binding,
    status:'waiting',attempts:0,createdAt:at,nextAt:at});
  }
 };
 const expire=(s,at)=>{
  if(!s.smsOutbox?.length)return;
  s.smsOutbox=s.smsOutbox.filter(job=>job.createdAt+retention>at);
  for(const job of s.smsOutbox){
   if(job.status==='waiting'&&job.createdAt+queueLifetime<=at)job.status=job.attempts?'unconfirmed':'canceled';
  }
 };
 const claim=(s,at)=>{
  expire(s,at);
  const jobs=(s.smsOutbox??[]).filter(job=>job.status==='waiting'&&job.nextAt<=at);
  for(const job of jobs){
   if(job.attempts>=maxAttempts){job.status='unconfirmed';continue;}
   const parent=s.users.find(u=>u.id===job.parentId&&u.tenantId===job.tenantId);
   const report=publication(s,job.tenantId,job);
   const enrollment=configured(s,job.tenantId)&&job.id===deliveryId(job.tenantId,job.parentId,job.kind,job.recordId)&&job.binding===relay.binding&&
    report?.studentId===job.studentId&&report.publishedAt===job.publishedAt?
    recipient(s,parent,job.studentId,at):null;
   if(!enrollment||enrollment.id!==job.enrollmentId){
    job.status=job.attempts?'unconfirmed':'canceled';continue;
   }
   job.attempts++;
   job.nextAt=at+15000*2**(job.attempts-1);
   return {id:job.id,phone:enrollment.phone,attempt:job.attempts,createdAt:job.createdAt,attemptedAt:at,audit:auditMeta(job,202)};
  }
 };
 let sending=false;
 const run=async()=>{
  if(!relay||sending)return;
  sending=true;
  try{
   const task=transact(claim,'local/sms.claim');
   if(!task)return;
   const {id,phone,attempt,createdAt,attemptedAt}=task;
   const result=await relay.submit({id,phone,attempt,createdAt,attemptedAt});
   transact((s,at)=>{
    const job=s.smsOutbox?.find(row=>row.id===task.id);
    if(!job||job.attempts!==task.attempt)return;
    if(result==='accepted'){job.status='relay_accepted';job.acceptedAt=at;}
    else if(result==='rejected')job.status='failed';
    else if(job.attempts>=maxAttempts)job.status='unconfirmed';
    return {audit:auditMeta(job,result==='accepted'?200:result==='rejected'?422:503)};
   },'local/sms.receipt');
  }catch{onError();}
  finally{sending=false;}
 };
 const status=(s,tenantId)=>{
  const counts={waiting:0,relay_accepted:0,canceled:0,failed:0,unconfirmed:0};
  const jobs=(s.smsOutbox??[]).filter(job=>job.tenantId===tenantId&&Object.hasOwn(counts,job.status));
  for(const job of jobs)counts[job.status]++;
  const latestIssues=jobs.filter(job=>job.status==='failed'||job.status==='unconfirmed')
   .slice(-20).reverse().map(({id,status,createdAt})=>({id,status,createdAt}));
  return {configured:configured(s,tenantId),configuration:configuration(s,tenantId),
   counts,latestIssues,capacityDrops:s.smsQueueCapacityDrops?.[tenantId]??0};
 };
 return {candidate,enqueue,expire,run,status,configured,configuration};
}
