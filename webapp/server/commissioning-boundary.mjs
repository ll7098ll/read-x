import {activeAccount} from '../shared/organization.mjs';

const get=new Set(['/session','/auth/mfa/status','/commission/status','/privacy/dashboard']);
const post=new Set(['/login','/logout','/auth/mfa/enroll','/auth/mfa/confirm','/auth/mfa/cancel',
  '/auth/mfa/challenge','/auth/mfa/recovery-codes','/privacy/policies','/privacy/policies/preview']);

export const commissioningAllows=(path,method)=>method==='GET'?get.has(path):method==='POST'&&post.has(path);

export function assertFirstOwnerState(state,at) {
  const [owner]=state.users??[];
  const isFirstOwner=state.users?.length===1&&owner?.role==='teacher'&&owner.isOwner===true&&activeAccount(owner,at)&&
    !owner.mustChangePassword&&!owner.restoreCredentialHold&&!owner.processingRestriction&&state.organizations?.length===1&&
    state.organizations[0].id===owner.tenantId&&state.organizations[0].privacyMode==='enforced'&&
    state.audit?.some(row=>row.action==='account.bootstrap.local'&&row.subjectId===owner.id);
  const hasLearningData=['assignments','attempts','followups','enrollments','attendance','consultations','tuitionInvoices'].some(key=>state[key]?.length)||
    ['candidates','verifications','consents'].some(key=>state.privacy?.[key]?.length);
  if(!isFirstOwner||hasLearningData)throw Object.assign(Error('첫 운영자만 등록된 신규 운영 DB에서 사전 설정을 시작해 주세요.'),{status:409});
}
