import {restrictionIds} from './processing-restrictions.mjs';

const fail=(status,message)=>{throw Object.assign(Error(message),{status});};

export function usesActivation(body,required){
  if(body.credentialMode==='invite')return true;
  if(required||body.credentialMode!==undefined)fail(400,'학생과 보호자는 첫 비밀번호 설정 코드로 등록해 주세요.');
  return false;
}

export function canActivateAccount(state,user,at){
  return !!user&&['student','parent'].includes(user.role)&&user.active!==false&&!user.deletedAt&&
    !user.restoreCredentialHold&&!restrictionIds(state,at).has(user.id)&&
    (user.role!=='student'||user.studentStatus==='enrolled'&&(!user.validUntil||user.validUntil>at));
}

export function issueActivationCode({state,user,actor,at,token,hash,reason}){
  if(!user.onboardingPending||!canActivateAccount(state,user,at))fail(409,'현재 가입 가능한 계정의 설정 코드만 발급할 수 있습니다.');
  const code=token(),expiresAt=at+15*60000;
  state.recoveryCodes=state.recoveryCodes.filter(record=>record.userId!==user.id);
  state.recoveryCodes.push({userId:user.id,hash:hash(code),expiresAt,issuedBy:actor.id,purpose:'activation'});
  state.audit.push({at,actor:actor.id,tenantId:actor.tenantId,subjectId:user.id,action:'account.activation.issue',...(reason?{reason}:{})});
  return {purpose:'activation',role:user.role,username:user.username,code,expiresAt};
}
