import {createHash,timingSafeEqual} from 'node:crypto';
import {isIP} from 'node:net';
import {isDeepStrictEqual} from 'node:util';
import {currentPolicy,normalizePrivacyNotice} from '../shared/privacy.mjs';
import {activeAccount} from '../shared/organization.mjs';
import {peerAddress} from './access-context.mjs';
import {receiptPortalBase} from './tuition-receipts.mjs';
import {isOriginToken,privateDirectRoutes,publicDnsHostname} from './production-ingress.mjs';

export const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
export const isSha256 = value => typeof value==='string'&&/^[a-f0-9]{64}$/.test(value);

export function productionOrigin(value) {
  if(typeof value!=='string')return null;
  try {
    const url=new URL(value);
    return url.protocol==='https:'&&(value===url.origin||value===url.origin+'/')?url:null;
  } catch { return null; }
}

export function readProductionBinding(manifest) {
  const runtime=manifest?.runtime,operator=manifest?.operator;
  const publicOrigin=productionOrigin(runtime?.publicOrigin);
  const ingressMode=runtime?.ingressMode??'bridge';
  const assetsSha256=manifest?.assetsSha256;
  const hashes=runtime?.approvedPrivacyPolicySha256;
  const examHashes=runtime?.approvedExamCatalogSha256??[];
  const guardianSmsEnabled=runtime?.guardianSmsEnabled??false;
  const incidentControlRequired=runtime?.incidentControlRequired===undefined?false:runtime.incidentControlRequired;
  const guardianTuitionEnabled=runtime?.guardianTuitionEnabled??false;
  const guardianSmsRelayOrigin=runtime?.guardianSmsRelayOrigin==null?null:productionOrigin(runtime.guardianSmsRelayOrigin)?.origin;
  const tuitionPaymentRelayOrigin=runtime?.tuitionPaymentRelayOrigin==null?null:productionOrigin(runtime.tuitionPaymentRelayOrigin)?.origin;
  const tuitionCheckoutOrigin=runtime?.tuitionCheckoutOrigin==null?null:productionOrigin(runtime.tuitionCheckoutOrigin)?.origin;
  const tuitionProviderRefundEnabled=runtime?.tuitionProviderRefundEnabled??false;
  const tuitionSettlementEnabled=runtime?.tuitionSettlementEnabled??false;
  const tuitionReceiptRegistryEnabled=runtime?.tuitionReceiptRegistryEnabled??false;
  const receiptPortal=runtime?.tuitionReceiptPortalBase==null?null:receiptPortalBase(runtime.tuitionReceiptPortalBase);
  const previous=runtime?.previousPrivacyPolicy;
  const validDatabaseId=typeof runtime?.databaseId==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(runtime.databaseId);
  if(!validDatabaseId||!publicOrigin||!['direct','bridge'].includes(ingressMode)||
    ingressMode==='direct'&&(publicOrigin.port||!publicDnsHostname(publicOrigin.hostname)||!isSha256(assetsSha256))||
    assetsSha256!=null&&!isSha256(assetsSha256)||!Array.isArray(hashes)||hashes.length<1||
    !hashes.every(isSha256)||new Set(hashes).size!==hashes.length||!isSha256(manifest.bundleSha256)||
    !Array.isArray(examHashes)||!examHashes.every(isSha256)||new Set(examHashes).size!==examHashes.length||typeof guardianSmsEnabled!=='boolean'||
    typeof incidentControlRequired!=='boolean'||
    guardianSmsRelayOrigin===undefined||guardianSmsRelayOrigin&&!guardianSmsEnabled||tuitionPaymentRelayOrigin===undefined||
    typeof guardianTuitionEnabled!=='boolean'||tuitionCheckoutOrigin===undefined||
    tuitionCheckoutOrigin&&(!guardianTuitionEnabled||!tuitionPaymentRelayOrigin||tuitionCheckoutOrigin===publicOrigin.origin)||
    typeof tuitionProviderRefundEnabled!=='boolean'||tuitionProviderRefundEnabled&&!tuitionPaymentRelayOrigin||
    typeof tuitionSettlementEnabled!=='boolean'||tuitionSettlementEnabled&&!tuitionPaymentRelayOrigin||
    typeof tuitionReceiptRegistryEnabled!=='boolean'||runtime.tuitionReceiptPortalBase!=null&&!receiptPortal||
    receiptPortal&&(!tuitionReceiptRegistryEnabled||!guardianTuitionEnabled||receiptPortal.origin===publicOrigin.origin)||
    ![operator?.legalName,operator?.privacyContact,operator?.operationsContact].every(v=>typeof v==='string'&&v.trim())||
    (previous!=null&&(!isSha256(previous.sha256)||![previous.legalName,previous.privacyContact].every(v=>typeof v==='string'&&v.trim()))))return null;
  return {databaseId:runtime.databaseId,publicOrigin:publicOrigin.origin,ingressMode,
    privacyPolicyHashes:new Set(hashes),examCatalogHashes:new Set(examHashes),guardianSmsEnabled,guardianSmsRelayOrigin,incidentControlRequired,
    tuitionPaymentRelayOrigin,guardianTuitionEnabled,tuitionCheckoutOrigin,tuitionProviderRefundEnabled,tuitionSettlementEnabled,
    tuitionReceiptRegistryEnabled,tuitionReceiptPortalBase:receiptPortal?.href??null,
    legalName:operator.legalName.trim(),privacyContact:operator.privacyContact.trim(),
    bundleSha256:manifest.bundleSha256,assetsSha256:assetsSha256??null,
    previousPrivacyPolicy:previous?{sha256:previous.sha256,legalName:previous.legalName.trim(),privacyContact:previous.privacyContact.trim()}:null};
}

export function assertDeploymentPolicy(state,databaseId,binding,at,{publishing=false}={}) {
  const fail = message => {throw Object.assign(Error(message),{
    status:publishing?409:503,code:'DEPLOYMENT_POLICY_REQUIRED'
  });};
  if(databaseId!==binding.databaseId)fail('검토한 운영 DB 식별자와 현재 DB가 다릅니다.');
  const [organization]=state.organizations;
  if(state.organizations.length!==1||organization.privacyMode!=='enforced'||
    !state.users.some(u=>u.tenantId===organization.id&&u.role==='teacher'&&u.isOwner===true&&!u.deletedAt&&activeAccount(u,at)))
    fail('운영 DB에 학원 한 곳과 활성 운영자 계정이 필요합니다.');
  const policy=currentPolicy(state,organization.id);
  if(!policy)fail('운영 DB에 검토한 개인정보 안내문을 먼저 게시해 주세요.');
  let actual;
  try {
    const {id,tenantId,contentHash,publishedAt,publishedBy,...content}=policy;
    const normalized=normalizePrivacyNotice(content);
    if(isDeepStrictEqual(content,normalized))actual=sha256(JSON.stringify(normalized));
  } catch { /* malformed persisted notice */ }
  if(actual&&actual===policy.contentHash){
    if(policy.documents&&binding.privacyPolicyHashes.has(actual)&&policy.operatorLegalName===binding.legalName&&policy.privacyContact===binding.privacyContact)return;
    const previous=binding.previousPrivacyPolicy;
    if(!publishing&&actual===previous?.sha256&&policy.operatorLegalName===previous.legalName&&policy.privacyContact===previous.privacyContact)return;
  }
  fail('처리방침과 이용조건을 포함한 개인정보 안내문의 검토 해시·운영 명의·문의 연락처가 운영 준비 명세와 일치해야 합니다.');
}

export function readBoundDeploymentState(db,binding,at) {
  let state,identity;
  try{
    identity=db.prepare('SELECT database_id FROM access_log_identity WHERE id=1').get();
    state=JSON.parse(db.prepare('SELECT body FROM exam_state WHERE id=1').get()?.body);
    if(!Array.isArray(state?.organizations)||!Array.isArray(state.users))throw Error();
  }catch{throw Error('운영 DB에서 학원 상태를 확인하지 못했습니다.');}
  assertDeploymentPolicy(state,identity?.database_id,binding,at);
  return state;
}

export function productionRequestGuard(publicOrigin,trusted,{originToken}={}) {
  const {host,origin}=new URL(publicOrigin);
  if(originToken!==undefined&&!isOriginToken(originToken))throw Error('내부 접속 키 형식을 확인해 주세요.');
  const expected=originToken===undefined?null:Buffer.from(originToken,'ascii');
  return (req,res)=>{
    const source=req.headers.origin;
    const allowedOrigin=()=>{
      if(!expected)return true;
      const token=req.headers['x-readx-origin-token'],address=req.headers['x-forwarded-for'];
      return isOriginToken(token)&&timingSafeEqual(expected,Buffer.from(token,'ascii'))&&typeof address==='string'&&isIP(address)!==0;
    };
    if(trusted.has(peerAddress(req))&&req.headers.host===host&&req.headers['x-forwarded-proto']==='https'&&
      (source===undefined||source===origin)&&(req.method!=='POST'||source===origin)&&allowedOrigin()){
      if(expected&&privateDirectRoutes(new URL(req.url,'http://localhost').pathname)){
        res.writeHead(404,{'Cache-Control':'no-store'});res.end();return false;
      }
      return true;
    }
    res.writeHead(403,{'Cache-Control':'no-store','Content-Type':'text/plain; charset=utf-8'});
    res.end('승인된 HTTPS 운영 주소에서 접속해 주세요.');
    return false;
  };
}
