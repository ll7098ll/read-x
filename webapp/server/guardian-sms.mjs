import {currentPolicy} from '../shared/privacy.mjs';
import {activeAccount} from '../shared/organization.mjs';
import {restrictionIds} from '../shared/processing-restrictions.mjs';
import {ACCESS_META} from '../shared/access-meta.mjs';
import {RESPONSE_STATUS} from '../shared/http-response.mjs';

const day=86400000,pendingDays=7,pageSize=50;
const idPattern=/^[a-f0-9-]{36}$/i;
const phonePattern=/^\+8210[0-9]{8}$/;
const hex=/^[a-f0-9]{64}$/;
const reference=value=>typeof value==='string'&&/^[a-zA-Z0-9][a-zA-Z0-9._:/-]{2,99}$/.test(value);
const safeTime=value=>Number.isSafeInteger(value)&&value>=0;
const fail=(status,message)=>{throw Object.assign(Error(message),{status});};
const integrity=()=>Object.assign(Error('문자 설정의 암호화 정보와 보유 기한을 확인해 주세요.'),{status:503,code:'SMS_ENROLLMENT_INVALID'});

function normalizePhone(input){
 if(typeof input!=='string'||input.length>25||!/^[+0-9 -]+$/.test(input))return null;
 const number=input.replace(/[ -]/g,'').replace(/^010/,'+8210');
 return phonePattern.test(number)?number:null;
}
const mask=phone=>'010-****-'+phone.slice(-4);
const envelopeContext=(u,id)=>({tenantId:u.tenantId,id:'guardian-sms:'+u.id+':'+id});

export function readGuardianSmsEnrollment(u,vault){
 const outer=u.smsEnrollment;
 if(!outer)return null;
 try{
  const {id,expiresAt,policyHash,payload}=outer;
  if(u.role!=='parent'||typeof id!=='string'||!idPattern.test(id)||!safeTime(expiresAt)||
     typeof policyHash!=='string'||!hex.test(policyHash))throw integrity();
  const value=vault.open(payload,envelopeContext(u,id));
  if(value.id!==id||value.expiresAt!==expiresAt||value.policyHash!==policyHash||typeof value.phone!=='string'||!phonePattern.test(value.phone)||
     !safeTime(value.consentedAt)||expiresAt<=value.consentedAt||typeof value.policyVersion!=='string'||
     !['pending','verified'].includes(value.status)||value.status==='verified'&&
      (!safeTime(value.verification?.at)||value.verification.at<value.consentedAt||value.verification.at>=expiresAt||
       !['in_person','known_number_callback'].includes(value.verification.method)||!reference(value.verification.reference)||
       typeof value.verification.by!=='string'))throw integrity();
  return value;
 }catch{throw integrity();}
}

const settingsPolicy=(s,tenant)=>s.organizations.find(o=>o.id===tenant)?.privacyMode==='enforced'?currentPolicy(s,tenant):null;
function eligible(s,u,at,blocked=restrictionIds(s,at),studentId){
 return !!u&&!u.deletedAt&&u.role==='parent'&&activeAccount(u,at)&&!u.onboardingPending&&!u.mustChangePassword&&!u.restoreCredentialHold&&
  !blocked.has(u.id)&&s.users.some(child=>(!studentId||child.id===studentId)&&child.tenantId===u.tenantId&&child.role==='student'&&u.childIds.includes(child.id)&&
   !child.deletedAt&&!blocked.has(child.id)&&activeAccount(child,at)&&child.consentStatus==='granted'&&
   s.privacy.verifications.some(v=>v.tenantId===u.tenantId&&v.parentId===u.id&&v.studentId===child.id&&
    !v.revokedAt&&(!v.validUntil||v.validUntil>at)));
}

export function verifiedSmsRecipient(s,u,studentId,at,vault,provider,blocked){
 const policy=u&&settingsPolicy(s,u.tenantId),outer=u?.smsEnrollment;
 if(!policy?.smsNotice||policy.smsNotice.provider!==provider||!outer||outer.expiresAt<=at||
    outer.policyHash!==policy.contentHash||!eligible(s,u,at,blocked,studentId))return null;
 const value=readGuardianSmsEnrollment(u,vault);
 return value.status==='verified'&&value.verification.at<=at?value:null;
}

export function createGuardianSms({vault,randomUUID,confirmAccount,enabled,deliveryConfigured}){
 const policyFor=(s,tenant)=>enabled?settingsPolicy(s,tenant):null;
 const save=(u,value)=>{
  const {id,policyHash,expiresAt}=value;
  u.smsEnrollment={id,policyHash,expiresAt,payload:vault.seal(value,envelopeContext(u,id))};
 };
 const expire=(s,at)=>{
  const enrolled=s.users.filter(u=>u.smsEnrollment);
  if(!enrolled.length)return;
  const blocked=restrictionIds(s,at),policies=new Map(s.organizations.map(o=>[o.id,policyFor(s,o.id)]));
  for(const u of enrolled){
   const policy=policies.get(u.tenantId);
   if(u.smsEnrollment.expiresAt<=at||!policy?.smsNotice||u.smsEnrollment.policyHash!==policy.contentHash||!eligible(s,u,at,blocked))delete u.smsEnrollment;
  }
 };
 const view=value=>value?{id:value.id,status:value.status,phoneMasked:mask(value.phone),expiresAt:value.expiresAt,
   consentedAt:value.consentedAt,verifiedAt:value.verification?.at??null}:null;
 const audit=(s,u,subject,at,action)=>s.audit.push({at,actor:u.id,tenantId:u.tenantId,subjectId:subject.id,action});
 const route=({user:u,state:s,path,method,body,query,at})=>{
  const policy=policyFor(s,u.tenantId);
  if(path==='/privacy/sms'||path==='/privacy/sms/withdraw'){
   if(u.role!=='parent')fail(403,'보호자 본인의 문자 수신 설정입니다.');
   if(path==='/privacy/sms/withdraw'&&method==='POST'){
    if(u.smsEnrollment){delete u.smsEnrollment;audit(s,u,u,at,'sms.consent.withdrawn');}
    return {ok:true};
   }
   const deliveryReady=deliveryConfigured(s,u.tenantId);
   const canApply=deliveryReady&&eligible(s,u,at);
   const value=readGuardianSmsEnrollment(u,vault);
   if(path==='/privacy/sms'&&method==='GET'){
    return {available:canApply,deliveryConfigured:deliveryReady,enrollment:view(value),notice:canApply?{...policy.smsNotice,version:policy.version,
     contentHash:policy.contentHash,operatorLegalName:policy.operatorLegalName}:null};
   }
   if(path!=='/privacy/sms'||method!=='POST')fail(404,'문자 수신 설정을 찾을 수 없습니다.');
   if(!deliveryReady)fail(409,'학원의 문자 발송 설정이 준비된 뒤 신청할 수 있습니다.');
   if(!canApply)fail(409,'최신 안내문과 보호자 연결이 준비된 뒤 신청할 수 있습니다.');
   if(body.consent!==true||body.policyHash!==policy.contentHash||(body.previousId??null)!==(value?.id??null))fail(409,'현재 안내문과 문자 수신 선택을 확인해 주세요.');
   const phone=normalizePhone(body.phone);
   if(!phone)fail(400,'국내 휴대전화 번호를 확인해 주세요.');
   const denied=confirmAccount({s,u,body,at});if(denied)return denied;
   const enrollment={id:randomUUID(),status:'pending',phone,policyHash:policy.contentHash,policyVersion:policy.version,
    consentedAt:at,expiresAt:at+Math.min(pendingDays,policy.smsNotice.retentionDays)*day};
   save(u,enrollment);audit(s,u,u,at,'sms.consent.requested');
   return {ok:true,enrollment:view(enrollment)};
  }
  if(u.role!=='teacher'||!u.isOwner)fail(403,'학원 운영 권한이 필요합니다.');
  const blocked=restrictionIds(s,at);
  if(path==='/privacy/sms/review'&&method==='GET'){
   const before=query.get('after');
   if(before&&!idPattern.test(before))fail(400,'다음 확인 목록 위치를 확인해 주세요.');
   if(!policy?.smsNotice)return {configured:false,items:[],next:null};
   const matching=s.users.filter(v=>v.tenantId===u.tenantId&&v.smsEnrollment&&(!before||v.id>before)&&eligible(s,v,at,blocked))
    .sort((a,b)=>a.id.localeCompare(b.id)).slice(0,pageSize+1);
   const items=matching.slice(0,pageSize).map(parent=>({parentId:parent.id,name:parent.name,username:parent.username,
    enrollment:view(readGuardianSmsEnrollment(parent,vault))}));
   return {configured:deliveryConfigured(s,u.tenantId),items,next:matching.length>pageSize?items.at(-1).parentId:null};
  }
  if(path==='/privacy/sms/verify'&&method==='POST'){
   if(!deliveryConfigured(s,u.tenantId))fail(409,'학원의 문자 발송 설정이 준비된 뒤 확인할 수 있습니다.');
   if(body.confirmed!==true||!['in_person','known_number_callback'].includes(body.method)||!reference(body.reference))fail(400,'번호 소유 확인 방법과 문서 번호가 필요합니다.');
   const parent=s.users.find(v=>v.id===body.parentId&&v.tenantId===u.tenantId&&v.role==='parent');
   if(!eligible(s,parent,at,blocked))fail(404,'확인 가능한 보호자 신청을 찾을 수 없습니다.');
   const value=readGuardianSmsEnrollment(parent,vault);
   if(!value||value.id!==body.enrollmentId||value.status!=='pending'||value.expiresAt<=at)fail(409,'보호자의 최신 확인 대기 신청을 선택해 주세요.');
   const denied=confirmAccount({s,u,body,at});if(denied)return denied;
   if(normalizePhone(body.phone)!==value.phone)return {[RESPONSE_STATUS]:409,error:'보호자가 신청한 번호와 학원에서 확인한 번호가 다릅니다.',
    [ACCESS_META]:{subjects:[parent.id]}};
   save(parent,{...value,status:'verified',expiresAt:value.consentedAt+policy.smsNotice.retentionDays*day,
    verification:{at,method:body.method,reference:body.reference,by:u.id}});
   audit(s,u,parent,at,'sms.number.verified');
   return {ok:true,[ACCESS_META]:{subjects:[parent.id]}};
  }
  fail(404,'문자 수신 설정을 찾을 수 없습니다.');
 };
 return {route,expire};
}
