import { upgradeOrganization,activeAccount } from '../shared/organization.mjs';
import { DatabaseSync } from 'node:sqlite';
import { existsSync,mkdirSync,readFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import {passwordHash,passwordOK} from './credentials.mjs';
import {createCredentialThrottle,isCredentialRequest} from './credential-throttle.mjs';
import {createNotifications} from './notifications.mjs';
import {createGuardianSms} from './guardian-sms.mjs';
import {createSmsOutbox} from './sms-outbox.mjs';
import {readSmsRelay} from './sms-relay.mjs';
import {createReviewQueue} from './review-queue.mjs';
import {createActivityAssistance} from './activity-assistance.mjs';
import {createTuitionLedger} from './tuition-ledger.mjs';
import {createTuitionPaymentCheck} from './tuition-payment-check.mjs';
import {createTuitionCheckout} from './tuition-checkout.mjs';
import {createTuitionRefunds} from './tuition-refunds.mjs';
import {createTuitionSettlement} from './tuition-settlement.mjs';
import {createTuitionReceipts,receiptPortalBase} from './tuition-receipts.mjs';
import {readTuitionPaymentRelay} from './tuition-payment-relay.mjs';
import { createLearningService } from './learning-service.mjs';
import { createMfaSecurity } from './mfa-security.mjs';
import { CREDENTIAL_REJECTED, RESPONSE_STATUS, EXPECTED_ACCOUNT_HEADER, SESSION_ACCOUNT_CHANGED } from '../shared/http-response.mjs';
import {ACCESS_META} from '../shared/access-meta.mjs';
import {createAccessLog} from './access-log.mjs';
import {readOperationsExpiryInventory,readOperationsStatus} from './operations.mjs';
import {createRightsService} from './rights-service.mjs';
import {createRecoveryJournal} from './recovery-journal.mjs';
import {assertNotMaintaining,acquireFileLease,privateRuntimePath,assertPlainFile} from './maintenance-lock.mjs';
import {createProcessingService} from './processing-service.mjs';
import {accessOperation,accessAddress,trustedProxies,collectSubjects,exportContext} from './access-context.mjs';
import {createExamEngine,examSessionToken,findExamSession,newState} from '../shared/exam-engine.mjs';
import {readExamCatalogSnapshot} from './exam-catalog.mjs';
import {assertFirstOwnerState,commissioningAllows} from './commissioning-boundary.mjs';
import {assertDeploymentPolicy,readBoundDeploymentState} from './production-binding.mjs';
import {isIncidentCode} from './incident-control.mjs';
export { scoreAttempt } from '../shared/exam-engine.mjs';

const fail = (status, message) => { throw Object.assign(new Error(message), { status }); };
const hash = value => createHash('sha256').update(value).digest('hex');

export function createExamService({ dbPath, now = Date.now, allowSetup = process.env.READX_RUNTIME!=='production', timer = true, privacyMode = 'enforced', mfaKeyring,auditKeyring,dataKeyring,proxyIps,recoveryKeyring,recoveryJournalPath,recoveryAnchor,auditAnchor,recoveryWriteHook,operationsPolicyPath,operationsAnchor,examCatalogPath=process.env.READX_EXAM_CATALOG,commissioning=false,productionBinding,smsRelay,tuitionPaymentRelay,tuitionReceiptPortal,incidentCheck=()=> 'OK' } = {}) {
  if(process.env.READX_RUNTIME==='production'&&allowSetup)fail(500,'운영 서버의 웹 초기 설정은 허용되지 않습니다. 서버의 첫 운영자 등록 도구를 사용해 주세요.');
  if (!['enforced','synthetic'].includes(privacyMode) || process.env.READX_RUNTIME === 'production' && privacyMode !== 'enforced') fail(500,'운영 서버에서는 보호자 확인·동의를 강제해야 합니다.');
  const production=process.env.READX_RUNTIME==='production';
  if(commissioning&&!production)fail(500,'사전 설정에는 운영 서버의 키가 필요합니다.');
  if(productionBinding&&(!production||commissioning))fail(500,'운영 승인 명세는 정식 운영 시작에 사용해 주세요.');
  const relay=commissioning?null:production?readSmsRelay(productionBinding):smsRelay;
  const paymentRelay=commissioning?null:production?readTuitionPaymentRelay(productionBinding):tuitionPaymentRelay;
  const catalog=readExamCatalogSnapshot(examCatalogPath,now(),productionBinding?(productionBinding.examCatalogHashes??new Set()):undefined);
  const examForms = catalog?.forms ?? (production ? [] : undefined);
  const readAnchor=(path,label)=>{try{const file=privateRuntimePath(path);assertPlainFile(file);return JSON.parse(readFileSync(file,'utf8'));}catch{throw Error(label+' 별도 기준점 파일을 확인해 주세요.');}};
  recoveryAnchor||=process.env.READX_RECOVERY_ANCHOR?readAnchor(process.env.READX_RECOVERY_ANCHOR,'삭제 원장'):undefined;auditAnchor||=process.env.READX_AUDIT_ANCHOR?readAnchor(process.env.READX_AUDIT_ANCHOR,'접속기록'):undefined;
  assertNotMaintaining(dbPath);
  if(productionBinding&&(dbPath===':memory:'||!existsSync(dbPath)))fail(503,'검토한 기존 운영 DB가 필요합니다.');
  if (dbPath !== ':memory:') mkdirSync(dirname(dbPath), { recursive: true });
  if(dbPath!==':memory:')dbPath=privateRuntimePath(dbPath);
  const db = new DatabaseSync(dbPath);
  if(productionBinding){
    try{readBoundDeploymentState(db,productionBinding,now());}
    catch(error){db.close();throw error;}
  }
  db.exec('PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000; PRAGMA secure_delete=ON; CREATE TABLE IF NOT EXISTS exam_state (id INTEGER PRIMARY KEY CHECK(id=1), body TEXT NOT NULL)');
  db.prepare('INSERT OR IGNORE INTO exam_state VALUES (1, ?)').run(JSON.stringify(newState()));
  const load = () => JSON.parse(db.prepare('SELECT body FROM exam_state WHERE id=1').get().body);
  const save = s => db.prepare('UPDATE exam_state SET body=? WHERE id=1').run(JSON.stringify(s));
  const learning = createLearningService({db,randomUUID,queueRecovery:event=>recovery.queue(event)});
  let security;
  db.exec('BEGIN IMMEDIATE');
  try { const state=load();if(commissioning)assertFirstOwnerState(state,now());upgradeOrganization(state,randomUUID,now(),privacyMode); if(process.env.READX_RUNTIME === 'production' && state.organizations.some(o=>o.privacyMode!=='enforced')) fail(500,'가상 자료 검증 DB를 운영 DB로 사용할 수 없습니다.');security=createMfaSecurity({dbPath,keyring:mfaKeyring,state}); learning.upgrade(state); save(state); db.exec('COMMIT'); } catch(error) { db.exec('ROLLBACK'); db.close(); throw error; }
  let access,credentialThrottle;
  try{
    access=createAccessLog({db,dbPath,keyring:auditKeyring});
    credentialThrottle=createCredentialThrottle(db);
  }catch(e){db.close();throw e;}
  const assertAnchors=s=>{if(production&&s.users.length&&(!recoveryAnchor||!auditAnchor))throw Object.assign(Error('운영 계정에 접근하기 전에 별도 보관한 삭제 원장·접속기록 기준점 구성이 필요합니다.'),{status:503,code:'RECOVERY_SYNC_REQUIRED'});};
  try{
    const state=load();
    assertAnchors(state);
    if(auditAnchor)access.verify(auditAnchor);
    if(productionBinding)assertDeploymentPolicy(state,access.databaseId,productionBinding,now());
  }catch(e){db.close();throw e;}
  let activeRelease=()=>{};let recovery;try{recovery=createRecoveryJournal({db,dbPath,keyring:recoveryKeyring,journalPath:recoveryJournalPath,anchor:recoveryAnchor,beforeAppend:recoveryWriteHook});recovery.sync();if(recovery.path)activeRelease=acquireFileLease(recovery.path+'.active.lock','active-server');}catch(e){db.close();throw e;}
  let proxies;try{proxies=trustedProxies(proxyIps);}catch(e){activeRelease();db.close();throw e;}
  const processing=createProcessingService({db});
  let rights;try{const current=load();rights=createRightsService({db,dbPath,keyring:dataKeyring,processing,recovery,
    hasEncryptedState:current.users.some(u=>u.smsEnrollment)||current.tuitionInvoices?.some(invoice=>invoice.checkout?.link||invoice.refund||invoice.receipts?.length)||
      current.tuitionSettlementJobs?.some(job=>job.results),
    confirmAccount:c=>security.confirmAccount({...c,passwordOK})});}catch(e){activeRelease();db.close();throw e;}
  let closed=false;
  const assertIncidentAvailable=()=>{
    const code=incidentCheck();
    if(code!=='OK')throw Object.assign(Error('학원 서비스 점검이 끝날 때까지 이용을 잠시 중지합니다.'),{status:503,code});
  };
  const transactOperationalState=(change,route)=>{
      if(closed||incidentCheck()!=='OK')return;
      assertNotMaintaining(dbPath);
      db.exec('BEGIN IMMEDIATE');
      let result;
      try{
        assertIncidentAvailable();assertNotMaintaining(dbPath);access.assertHead();recovery.assertSynced();
        const state=load(),at=now();
        assertAnchors(state);
        if(productionBinding)assertDeploymentPolicy(state,access.databaseId,productionBinding,at);
        const previous=JSON.stringify(state);
        result=change(state,at);
        if(result?.audit){
          access.append({requestId:randomUUID(),at,actorId:'local-server-admin',actorRole:'server-administrator',
            method:'LOCAL',route,category:'audit',bytes:0,address:null,addressSource:'local-server',records:1,...result.audit});
        }
        if(JSON.stringify(state)!==previous)save(state);
        assertIncidentAvailable();db.exec('COMMIT');
      }catch(e){db.exec('ROLLBACK');if(isIncidentCode(e.code))return;throw e;}
      if(result?.audit)access.committed();
      if(result?.syncRecovery)recovery.sync();
      return result;
  };
  const guardianSmsEnabled=!production||productionBinding?.guardianSmsEnabled===true;
  const smsOutbox=createSmsOutbox({db,dbId:access.databaseId,relay,enabled:guardianSmsEnabled,vault:rights.vault,transact:transactOperationalState,
    onError:()=>console.error('보호자 문자 발송 작업의 보안·저장 상태를 확인해 주세요.')});
  const guardianSms=createGuardianSms({vault:rights.vault,randomUUID,enabled:guardianSmsEnabled,
    deliveryConfigured:smsOutbox.configured,confirmAccount:c=>security.confirmAccount({...c,passwordOK})});
  const tuitionPayments=createTuitionPaymentCheck({relay:paymentRelay,transact:transactOperationalState,recovery,vault:rights.vault,
    onError:()=>console.error('수강료 결제 확인의 보안·저장 상태를 확인해 주세요.')});
  const guardianTuitionEnabled=!production||productionBinding?.guardianTuitionEnabled===true;
  const tuitionCheckout=createTuitionCheckout({relay:paymentRelay,enabled:guardianTuitionEnabled,randomUUID,
    transact:transactOperationalState,recovery,vault:rights.vault,
    onError:()=>console.error('온라인 결제 주문의 보안·저장 상태를 확인해 주세요.')});
  const tuitionRefunds=createTuitionRefunds({client:paymentRelay?.refund,randomUUID,
    transact:transactOperationalState,recovery,vault:rights.vault,
    onError:()=>console.error('결제사 환불의 보안·저장 상태를 확인해 주세요.')});
  const tuitionSettlement=createTuitionSettlement({client:paymentRelay?.settlement,randomUUID,transact:transactOperationalState,
    vault:rights.vault,confirmAccount:c=>security.confirmAccount({...c,passwordOK}),
    onError:()=>console.error('결제사 정산 조회의 보안·저장 상태를 확인해 주세요.')});
  const receiptRegistryEnabled=!commissioning&&(!production||productionBinding?.tuitionReceiptRegistryEnabled===true);
  const receiptPortal=production?productionBinding?.tuitionReceiptPortalBase:receiptPortalBase(tuitionReceiptPortal)?.href;
  const tuitionReceipts=createTuitionReceipts({enabled:receiptRegistryEnabled,portalBase:receiptPortal,
    legalName:productionBinding?.legalName,randomUUID,vault:rights.vault,recovery});
  const operationsStatus=at=>readOperationsStatus({policyPath:operationsPolicyPath,recoveryKeyring,opsAnchor:operationsAnchor,dbPath,databaseId:access.databaseId,now:at});
  const operationsRoute=c=>{
    if(c.user.role!=='teacher'||!c.user.isOwner)fail(403,'운영 상태는 학원 운영자만 확인할 수 있습니다.');
    if(c.method==='GET'&&c.path==='/ops/status')return operationsStatus(c.at);
    if(c.method==='GET'&&c.path==='/ops/sms-delivery')return smsOutbox.status(c.state,c.user.tenantId);
    if(c.method==='GET'&&c.path==='/ops/integrations')return {
      production:!!productionBinding,sms:smsOutbox.configuration(c.state,c.user.tenantId),
      tuition:{
        guardianSummary:guardianTuitionEnabled,paymentLookup:tuitionPayments.configured,
        onlineCheckout:tuitionCheckout.configured,providerRefund:!!paymentRelay?.refund,
        settlement:!!paymentRelay?.settlement,receiptRegistry:receiptRegistryEnabled,
        originalReceiptLink:guardianTuitionEnabled&&receiptRegistryEnabled&&!!receiptPortal,
      },
    };
    if(c.method==='GET'&&c.path==='/ops/expiry')return readOperationsExpiryInventory({policyPath:operationsPolicyPath,
      recoveryKeyring,opsAnchor:operationsAnchor,dbPath,databaseId:access.databaseId,now:c.at});
    if(c.method==='GET'&&c.path==='/ops/exam-catalog')return catalog?{
      configured:true,productionApproved:!!productionBinding,sha256:catalog.sha256,version:catalog.version,
      forms:catalog.forms.map((form,index)=>({id:form.id,title:form.title,grade:form.grade,version:form.version,
        sha256:form.contentHash,reviewedAt:catalog.reviewedAt[index]}))
    }:{configured:false,practiceForm:!production};
    fail(404,'운영 상태 요청을 찾을 수 없습니다.');
  };
  const assistance=createActivityAssistance({db,randomUUID});
  const notices=createNotifications({learning,hash,assistance});
  const reviewQueue=createReviewQueue({learning,hash,assistance});
  const tuition=createTuitionLedger({randomUUID,hash,recovery,payments:tuitionPayments,checkout:tuitionCheckout,refunds:tuitionRefunds,receipts:tuitionReceipts,
    guardianEnabled:guardianTuitionEnabled,
    confirmAccount:c=>security.confirmAccount({...c,passwordOK})});
  const extensionRoute=c=>{
    if(c.path==='/tuition/settlement')return tuitionSettlement.route(c);
    if(c.path==='/tuition'||c.path.startsWith('/tuition/'))return tuition(c);
    if(c.path==='/review-queue')return reviewQueue(c);
    if(c.path.startsWith('/assistance/'))return assistance.route(c);
    if(c.path==='/privacy/sms'||c.path.startsWith('/privacy/sms/'))return guardianSms.route(c);
    if(c.path.startsWith('/notifications'))return notices(c);
    if(c.path.startsWith('/ops/'))return operationsRoute(c);
    if(c.path.startsWith('/audit/'))return access.route(c);
    if(c.path.startsWith('/rights/'))return rights.route(c);
    if(c.path==='/learning/availability'&&c.method==='POST'&&c.user.role==='teacher'&&c.user.isOwner){
      const denied=security.confirmAccount({s:c.state,u:c.user,body:c.body,at:c.at,passwordOK});
      if(denied)return denied;
    }
    return learning.route(c);
  };
  const { route, expire } = createExamEngine({ extensionRoute, allowSetup, privacyMode, randomBytes, randomUUID, hash, passwordHash, passwordOK, secureCookie: commissioning||process.env.READX_COOKIE_SECURE === '1', security, examForms,commissioning,requireLegalDocuments:!!productionBinding||commissioning,requireLearnerActivation:!!productionBinding });
  const sweep=()=>{
    let transaction=false;
    try{
      assertIncidentAvailable();assertNotMaintaining(dbPath);
      recovery.sync();
      db.exec('BEGIN IMMEDIATE');
      transaction=true;
      assertIncidentAvailable();assertNotMaintaining(dbPath);
      const state=load(),at=now();
      expire(state,at);
      guardianSms.expire(state,at);
      smsOutbox.expire(state,at);
      tuitionSettlement.expire(state,at);
      credentialThrottle.expire(at);
      save(state);
      assertIncidentAvailable();db.exec('COMMIT');
    }catch{
      if(transaction)db.exec('ROLLBACK');
    }
  };
  const interval = timer ? setInterval(sweep, 15000) : null;
  interval?.unref();
  const smsInterval=timer&&relay?setInterval(()=>void smsOutbox.run(),5000):null;
  smsInterval?.unref();
  const paymentInterval=timer&&paymentRelay?setInterval(()=>void tuitionPayments.run(),5000):null;
  paymentInterval?.unref();
  const checkoutInterval=timer&&paymentRelay?.checkout?setInterval(()=>void tuitionCheckout.run(),5000):null;
  checkoutInterval?.unref();
  const refundInterval=timer&&paymentRelay?.refund?setInterval(()=>void tuitionRefunds.run(),5000):null;
  refundInterval?.unref();
  const settlementInterval=timer&&paymentRelay?.settlement?setInterval(()=>void tuitionSettlement.run(),5000):null;
  settlementInterval?.unref();
  const handler = async (req, res) => {
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store'); res.setHeader('X-Content-Type-Options', 'nosniff');
    let transaction = false,body={},context,at=now();const requestId=randomUUID();res.setHeader('X-Request-Id',requestId);
    const prepare=s=>{
      const path=new URL(req.url,'http://localhost').pathname.replace(/^\/api\/exam/,'');
      const session=findExamSession(s,examSessionToken(req.headers.cookie,commissioning),hash,commissioning);
      const user=session?.expiresAt>at?s.users.find(v=>v.id===session.userId&&activeAccount(v,at)):null;
      const username=isCredentialRequest(req.method,path)&&typeof body?.username==='string'?body.username.trim().toLowerCase():'';
      const target=username&&username.length<=40?s.users.find(v=>v.username===username):null;
      const attempted=!user&&target?{id:target.id,tenantId:target.tenantId}:null;
      return {user,session,attempted,credentialSubjectId:target?.id,path,...accessOperation(path,req.method),...accessAddress(req,proxies)};
    };
    const record=(s,result,status,bytes)=>{
      const u=context?.user||status<400&&result?.user,tenantId=u?.tenantId||context?.attempted?.tenantId||'system',meta=result?.[ACCESS_META],subjects=collectSubjects(status<400?result:{studentId:body?.studentId,parentId:body?.parentId,studentIds:body?.studentIds},s,tenantId);
      if(!subjects.length&&(u?.id||context?.attempted?.id))subjects.push(u?.id||context.attempted.id);
      if(u&&status<400&&['/privacy/consents','/privacy/withdraw','/privacy/verifications','/org/attendance','/org/consultations','/learning/placement/approve','/learning/placement/oral','/learning/course/preview','/learning/course/activate','/learning/course/check/review','/learning/course/remediate'].includes(context.path)){
        for(const id of collectSubjects({studentId:body?.studentId,parentId:body?.parentId},s,tenantId))if(!subjects.includes(id))subjects.push(id);
      }
      if(u&&context?.resourceId){
        const id=context.resourceId,object=s.attempts.find(v=>v.id===id&&v.tenantId===tenantId)||s.assignments.find(v=>v.id===id&&v.tenantId===tenantId)||s.followups.find(v=>v.id===id&&v.tenantId===tenantId)||s.privacy?.verifications.find(v=>v.id===id&&v.tenantId===tenantId)||s.users.find(v=>v.id===id&&v.tenantId===tenantId);
        for(const subject of collectSubjects(object,s,tenantId))if(!subjects.includes(subject))subjects.push(subject);
        for(const table of ['learning_runs','learning_assignments']){const row=db.prepare(`SELECT body FROM ${table} WHERE id=? AND tenant_id=?`).get(tenantId+':'+id,tenantId);if(row)for(const subject of collectSubjects(JSON.parse(row.body),s,tenantId))if(!subjects.includes(subject))subjects.push(subject);}
      }
      return {requestId,tenantId,at,actorId:u?.id||null,actorRole:u?.role||'anonymous',attemptedAccountId:context?.attempted?.id||null,method:['GET','POST','HEAD'].includes(req.method)?req.method:'OTHER',route:context?.route||'unknown',resourceId:context?.resourceId||null,category:context?.category||'write',status,bytes,address:context?.address||null,addressSource:context?.source||'unavailable',subjects:subjects.sort(),records:Number.isSafeInteger(meta?.records)?meta.records:null,...context?.export,...(meta?.review?{review:meta.review}:{})};
    };
    try {
      assertIncidentAvailable();assertNotMaintaining(dbPath);recovery.sync();
      if (!['GET', 'HEAD'].includes(req.method)) {
        const origin = req.headers.origin;
        if (origin) {
          let source; try { source = new URL(origin); } catch { fail(403, '같은 서비스 화면에서 요청해 주세요.'); }
          if (!['http:', 'https:'].includes(source.protocol) || source.host !== req.headers.host) fail(403, '같은 서비스 화면에서 요청해 주세요.');
        }
        if (!req.headers['content-type']?.startsWith('application/json')) fail(415, 'JSON 요청이 필요합니다.');
        const maxBody = /\/learning\/runs\/[^/]+\/save$/.test(req.url) ? 2097152
          : /\/privacy\/policies(?:\/preview)?$/.test(req.url) ? 524288 : 65536;
        let raw = ''; for await (const chunk of req) { raw += chunk; if (Buffer.byteLength(raw) > maxBody) fail(413, '요청이 너무 큽니다.'); }
        try { body = JSON.parse(raw || '{}'); } catch { fail(400, '올바른 JSON 요청이 아닙니다.'); }
        if (!body || Array.isArray(body) || typeof body !== 'object') fail(400, '요청 형식을 확인해 주세요.');
      }
      db.exec('BEGIN IMMEDIATE'); transaction = true;assertIncidentAvailable();assertNotMaintaining(dbPath);
      const s = load();assertAnchors(s);at=now();expire(s, at);guardianSms.expire(s,at);context=prepare(s);
      // Authorization and MFA still run inside the engine; purpose validation
      // never grants access or includes a download before its audit commit.
      access.assertHead();
      if(commissioning){
        assertFirstOwnerState(s,at);
        if(!commissioningAllows(context.path,req.method))fail(403,'사전 설정 화면에서 사용할 수 없는 기능입니다.');
      }
      if(productionBinding)assertDeploymentPolicy(s,access.databaseId,productionBinding,at);
      const expectedAccount = req.headers[EXPECTED_ACCOUNT_HEADER];
      if (context.user && expectedAccount !== undefined && expectedAccount !== context.user.id) {
        throw Object.assign(Error('이 브라우저의 로그인 계정이 바뀌었습니다. 사용하려는 계정으로 다시 로그인해 주세요.'), {
          status: 409, code: SESSION_ACCOUNT_CHANGED,
        });
      }
      const verified=!context.user||!security.guard(s,context.user,context.session,at);
      if(verified)processing.before({s,u:context.user,path:context.path,method:req.method,body,at});
      const working=verified?processing.stateForRead(s,context.user,context.path,req.method,at):s;
      const candidate=verified?smsOutbox.candidate({s,user:context.user,path:context.path,method:req.method,body}):null;
      const credentials=credentialThrottle.begin({method:req.method,path:context.path,address:context.address,username:body.username,subjectId:context.credentialSubjectId,at});
      const retryAfter=credentials?.retryAfter;
      const result=retryAfter
        ? {[RESPONSE_STATUS]:429,code:'AUTH_RATE_LIMITED',error:`인증 시도가 많습니다. 약 ${Math.ceil(retryAfter/60)}분 뒤 다시 시도해 주세요.`}
        : processing.sanitize(route(working,req,res,body,at),s,context.path,at);
      if(credentials&&!retryAfter){
        if(result[CREDENTIAL_REJECTED])credentials.reject();
        else if(!result[RESPONSE_STATUS])credentials.accept();
      }
      if(commissioning&&context.path==='/commission/status'&&req.method==='GET'&&!result[RESPONSE_STATUS]){
        result.databaseId=access.databaseId;
      }
      if(productionBinding&&context.path==='/privacy/policies'&&req.method==='POST'&&result.policy)
        assertDeploymentPolicy(s,access.databaseId,productionBinding,at,{publishing:true});
      guardianSms.expire(s,at);
      if(!result[RESPONSE_STATUS]||result[RESPONSE_STATUS]<400)smsOutbox.enqueue(s,candidate,at);
      if((result[RESPONSE_STATUS]||200)<400&&context.user&&['download','print'].includes(context.category))context.export=exportContext(context.user,body);
      const status=result[RESPONSE_STATUS]||200,encoded=JSON.stringify(result);access.append(record(s,result,status,Buffer.byteLength(encoded)));
      save(s); assertIncidentAvailable(); db.exec('COMMIT');transaction=false;access.committed();
      try{recovery.sync();}catch(e){e.committed=true;throw e;}
      if(retryAfter)res.setHeader('Retry-After',String(retryAfter));
      res.statusCode=status;res.end(encoded);
    } catch (e) {
      if (transaction) db.exec('ROLLBACK');
      if(isIncidentCode(e.code)){
        res.removeHeader('Set-Cookie');
        res.statusCode=503;
        res.end(JSON.stringify({error:e.message,code:e.code}));
        return;
      }
      let status=e.status||500;
      if(e.code!=='MAINTENANCE_REQUIRED'&&(e.code!=='RECOVERY_SYNC_REQUIRED'||e.committed))try{db.exec('BEGIN IMMEDIATE');const s=load();context||=prepare(s);access.assertHead();access.append(record(s,null,status,0));db.exec('COMMIT');access.committed();}catch{try{db.exec('ROLLBACK');}catch{}status=500;console.error('Access log could not be committed.');}
      res.statusCode = status;
      if (!e.status) console.error('Exam service failed:', e instanceof SyntaxError?'저장 자료의 형식 검사 실패':e.message);
      const opsFailure=typeof e.code==='string'&&/^OPS_[A-Z_]+$/.test(e.code);
      res.end(JSON.stringify({ error: opsFailure?'운영 정책·실행 기록 검증이 필요합니다. 서버 관리 담당자가 확인해 주세요.':e.code==='RECOVERY_SYNC_REQUIRED'?(e.committed?'변경은 DB에 저장되었지만 별도 삭제 원장 동기화를 확인하지 못했습니다. 서비스 복구 후 같은 요청 상태를 다시 확인해 주세요.':'별도 삭제 원장 동기화·복원 검증이 필요해 서비스 이용을 중지했습니다.'):e.code==='MAINTENANCE_REQUIRED'?'복구·정리 작업을 확인하는 동안 서비스 이용이 일시 중지됩니다.':status<500 ? e.message : '서버 저장에 실패했습니다. 잠시 후 다시 시도해 주세요.',...(opsFailure||['RECOVERY_SYNC_REQUIRED','MAINTENANCE_REQUIRED','RESTORE_CREDENTIALS_REQUIRED','ANSWER_STATE_CHANGED','EXAM_SCHEDULE_CHANGED','EXAM_ASSIGNMENT_REMOVED','EXAM_PUBLICATION_CHANGED','EXAM_GUARDIAN_REVIEW_CHANGED',SESSION_ACCOUNT_CHANGED].includes(e.code)?{code:e.code}:status===423?{code:'PROCESSING_RESTRICTED'}:{}) }));
    }
  };
  function checkHealth(name){
    if(closed)return 'SERVICE_CLOSED';
    if(name==='live')return 'OK';
    if(name==='operations'){
      try{
        const result=operationsStatus(now());
        if(!result.configured)return 'OPS_NOT_CONFIGURED';
        if(result.custody?.errorCode)return result.custody.errorCode;
        if(result.workerStale)return 'OPS_WORKER_STALE';
        if(result.jobs.some(job=>!job.artifactsPresent))return 'OPS_ARTIFACT_MISSING';
        if(result.jobs.some(job=>job.artifactsExpired))return 'OPS_ARTIFACT_EXPIRED';
        if(result.jobs.some(job=>['job_failed','job_interrupted'].includes(job.outcome)))return 'OPS_JOB_FAILED';
        return result.operationalChecksPassed?'OK':'OPS_CHECKS_PENDING';
      }catch(error){return /^OPS_[A-Z_]+$/.test(error.code??'')?error.code:'OPS_UNAVAILABLE';}
    }
    let stage='DATABASE_UNAVAILABLE',transaction=false;
    try{
      assertIncidentAvailable();assertNotMaintaining(dbPath);
      if(dbPath!==':memory:'){
        if(!existsSync(dbPath))return stage;
        assertPlainFile(dbPath);
      }
      db.exec('PRAGMA busy_timeout=0');
      try{db.exec('BEGIN IMMEDIATE; ROLLBACK');}
      finally{db.exec('PRAGMA busy_timeout=5000');}
      db.exec('BEGIN');transaction=true;
      const state=load();
      assertAnchors(state);
      if(productionBinding)assertDeploymentPolicy(state,access.databaseId,productionBinding,now());
      stage='AUDIT_UNAVAILABLE';
      access.assertHead();
      recovery.assertSynced();
      assertIncidentAvailable();assertNotMaintaining(dbPath);
      return 'OK';
    }catch(error){
      return isIncidentCode(error.code)||['MAINTENANCE_REQUIRED','DEPLOYMENT_POLICY_REQUIRED','RECOVERY_SYNC_REQUIRED'].includes(error.code)?error.code:stage;
    }finally{
      if(transaction)db.exec('ROLLBACK');
    }
  }
  return { handler, checkHealth, ...(relay&&!production?{runSmsDelivery:smsOutbox.run}:{}),
    ...(paymentRelay&&!production?{runTuitionPaymentCheck:tuitionPayments.run}:{}),
    ...(paymentRelay?.checkout&&!production?{runTuitionCheckout:tuitionCheckout.run}:{}),
    ...(paymentRelay?.refund&&!production?{runTuitionRefund:tuitionRefunds.run}:{}),
    ...(paymentRelay?.settlement&&!production?{runTuitionSettlement:tuitionSettlement.run}:{}),
    close() { if(closed)return;closed=true;for(const handle of [interval,smsInterval,paymentInterval,checkoutInterval,refundInterval,settlementInterval])if(handle)clearInterval(handle);db.close();activeRelease(); } };
}
