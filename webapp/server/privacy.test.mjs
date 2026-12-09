import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtemp, rm,writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync,backup } from 'node:sqlite';
import { createExamService } from './exam-service.mjs';
import { upgradeOrganization } from '../shared/organization.mjs';
import { newState } from '../shared/exam-engine.mjs';
import { randomBytes,randomUUID } from 'node:crypto';
import { totp } from './totp.mjs';
import {createPrivacyVault} from './privacy-vault.mjs';
import {buildRightsBundle} from './rights-bundle.mjs';
import {verifyPersonalStore} from './verify-personal-store.mjs';
import {maintainDatabase} from './recovery-maintenance.mjs';
import {createSmsRelay,readSmsRelay} from './sms-relay.mjs';
import {createNhnSms,nhnSmsOrigin} from './nhn-sms.mjs';

const password='Synthetic-Consent-Test-2026!';
const newPassword='Guardian-Own-Test-Password-2026!';
const notice = (previousPolicyId=null, version='검증용 1') => ({ previousPolicyId, version, operatorLegalName:'가상 사업자', privacyContact:'검사 전용 연락처', purpose:'가상 자료 기능 검증', items:'가상 학생 별명·응답·근거·보호자 계정', retention:'검사 종료 시 가상 DB 삭제', refusal:'거부 가능, 학생 학습은 시작되지 않음', childNotice:'어른에게 물어보고 생각을 남겨요.', guardianNotice:'검사용 대면 확인 이력, 계정 설정에서 철회', enrollmentBasisReference:'TEST-BASIS-001 가상 자료 전용', reviewReference:'TEST-REVIEW-001 가상 자료 전용', reviewed:true,
  optional:[{id:'test_optional',title:'검사용 선택 수집',purpose:'선택 거부 검사',items:'가상 값',retention:'검사 종료까지',refusal:'동의하지 않아도 필수 학습 가능'}] });
async function fixture(t,options={}) {
  let at=Date.UTC(2026,10,14,1);const service=createExamService({dbPath:':memory:',timer:false,now:()=>at,...options});
  const server=createServer(service.handler);await new Promise(r=>server.listen(0,'127.0.0.1',r));
  let closed=false;const close=async()=>{if(closed)return;closed=true;server.closeAllConnections();await new Promise(r=>server.close(r));service.close();};t.after(close);
  const origin=`http://127.0.0.1:${server.address().port}`;
  const client=()=>{let cookie='';return async(path,body,expected=200)=>{const r=await fetch(origin+'/api/exam'+path,{method:body===undefined?'GET':'POST',headers:{Cookie:cookie,Origin:origin,'Content-Type':'application/json'},...(body===undefined?{}:{body:JSON.stringify(body)})});if(r.headers.get('set-cookie'))cookie=r.headers.get('set-cookie').split(';')[0];const d=await r.json();assert.equal(r.status,expected,path+': '+JSON.stringify(d));return d;};};
  const owner=client(),setup=await owner('/setup',{name:'가상 원장',username:'owner',password});
  const enrollStaff=async c=>{let currentPassword=password;if((await c('/session')).user.mustChangePassword){currentPassword=password+'-Own';await c('/account/password',{currentPassword:password,newPassword:currentPassword});}const e=await c('/auth/mfa/enroll',{currentPassword});await c('/auth/mfa/confirm',{enrollmentId:e.enrollmentId,code:totp(e.secret,at)});return e.secret;};
  const ownerSecret=await enrollStaff(owner);
  const proof=(secret=ownerSecret)=>{at+=30000;return {currentPassword:password,mfaCode:totp(secret,at)};};
  const classroom=(await owner('/org/dashboard')).classes[0];
  const publish=async(extra={})=>{const old=(await owner('/privacy/dashboard')).policy;return (await owner('/privacy/policies',{...notice(old?.id||null,old?'검증용 '+randomUUID():'검증용 1'),...extra,...proof()})).policy;};
  const register=async(suffix='1')=>owner('/roster',{registrationReference:'TEST-ENROLL-'+suffix,student:{name:'가상 학생'+suffix,username:'student'+suffix,password},parent:{name:'가상 보호자'+suffix,username:'parent'+suffix,password}});
  const verify=async(one,overrides={},expected=200)=>{const d=await owner('/privacy/dashboard');return (await owner('/privacy/verifications',{studentId:one.student.id,parentId:one.parent.id,method:'in_person',reference:'TEST-VERIFY-001',reason:'가상 자료 검증',confirmed:true,previousVerificationId:d.verifications.filter(v=>v.studentId===one.student.id&&!v.revokedAt).at(-1)?.id||null,...proof(),...overrides},expected)).verification;};
  const prepare=async()=>{const policy=await publish(),one=await register(),verification=await verify(one),parent=client(),student=client();await parent('/login',{username:'parent1',password});await parent('/account/password',{currentPassword:password,newPassword});return {policy,one,verification,parent,student};};
  const revision=async(p,id)=>(await p('/privacy/dashboard')).students.find(student=>student.id===id)?.consentRevision;
  const submitConsent=async(p,path,studentId,body,expected)=>{
    const consentRevision=Object.hasOwn(body,'consentRevision')?body.consentRevision:await revision(p,studentId);
    return p(path,{studentId,requestId:randomUUID(),...body,consentRevision},expected);
  };
  const grant=(p,policy,id,overrides={},expected=200)=>submitConsent(p,'/privacy/consents',id,{
    policyId:policy.id,policyHash:policy.contentHash,required:true,optional:{test_optional:false},...overrides,
  },expected);
  const withdraw=(p,id,overrides={},expected=200)=>submitConsent(p,'/privacy/withdraw',id,overrides,expected);
  const assign=(id,expected=200)=>owner('/assignments',{studentIds:[id],opensAt:at-1000,closesAt:at+3600000},expected);
  const review=async(path,body,expected=200)=>{
    const {attempt}=await owner(path.slice(0,-'/review'.length));
    return owner(path,{...body,reviewState:attempt.reviewState},expected);
  };
  return {owner,setup,classroom,client,publish,register,verify,prepare,grant,withdraw,revision,assign,review,close,enrollStaff,proof,deliver:service.runSmsDelivery,now:()=>at,setTime:value=>{at=value;}};
}

test('guardian tuition shows only released billing summaries under the current verified grant',async t=>{
  const f=await fixture(t),{policy,one,parent,student}=await f.prepare();
  const second=await f.register('2'),other=f.client();
  await f.verify(second);
  await other('/login',{username:'parent2',password});
  await other('/account/password',{currentPassword:password,newPassword});
  await f.grant(other,policy,second.student.id);
  const read='/tuition/guardian';
  const issue=async(target,period,expiry)=>(await f.owner('/tuition',{studentId:target.id,period,amount:150000,
    retentionUntil:expiry,reference:'PRIVATE-TUITION',retentionReference:'PRIVATE-HOLD',requestId:randomUUID(),confirmed:true,...f.proof()})).invoice;
  const first=await issue(one.student,'2026-11',f.now()+3600000);
  const secondInvoice=await issue(second.student,'2026-11',f.now()+3600000);
  const path='/tuition/'+first.id,share=path+'/guardian-release';
  assert.deepEqual(await parent(read),{enabled:true,invoices:[],next:null});
  assert.equal(first.guardianSharing.recipientKey,undefined);
  const requiredGrant=await f.grant(parent,policy,one.student.id);
  await student('/login',{username:'student1',password});
  await student(read,undefined,403);
  await f.owner(read,undefined,403);
  await parent(read,{},405);
  await parent(read+'?before=invalid',undefined,400);
  const change=async(invoice,publish=true,extra={},expected=200)=>f.owner('/tuition/'+invoice.id+'/guardian-release',
    {publish,revision:invoice.revision,recipientKey:invoice.guardianSharing.recipientKey,
      reference:'PRIVATE-SHARE',requestId:randomUUID(),confirmed:true,...f.proof(),...extra},expected);
  await change(secondInvoice);
  assert.deepEqual((await parent(read)).invoices,[]);
  assert.equal((await other(read)).invoices[0].id,secondInvoice.id);
  const detail=(await f.owner(path)).invoice;
  await change(detail,true,{recipientKey:'stale'},409);
  const requestId=randomUUID();
  const released=(await change(detail,true,{requestId})).invoice;
  assert.equal(released.guardianSharing.published,true);
  assert.equal((await change(detail,true,{requestId})).invoice.revision,released.revision);
  await parent(share,{publish:false},403);
  assert.deepEqual((await parent(read)).invoices,[{id:first.id,studentId:one.student.id,
    studentName:one.student.name,period:first.period,amount:150000,balance:150000,paid:0,refunded:0,waived:0}]);
  await parent('/privacy/consents',{studentId:one.student.id,policyId:policy.id,policyHash:policy.contentHash,
    baseConsentId:requiredGrant.consentId,optional:{test_optional:true},requestId:randomUUID()});
  assert.deepEqual((await parent(read)).invoices.map(row=>row.id),[first.id]);
  assert.equal((await f.owner(path)).invoice.guardianSharing.recipientKey,released.guardianSharing.recipientKey);
  assert.deepEqual((await other(read)).invoices.map(row=>row.id),[secondInvoice.id]);
  const cursor=encodeURIComponent(first.period+':'+first.id);
  assert.deepEqual((await parent(read+'?before='+cursor)).invoices,[]);
  const posted=(await f.owner(path+'/entry',{revision:released.revision,kind:'receive',reference:'PRIVATE-RECEIPT',
    method:'card',amount:50000,occurredAt:f.now(),requestId:randomUUID(),confirmed:true,...f.proof()})).invoice;
  assert.deepEqual((await parent(read)).invoices.map(row=>[row.paid,row.balance]),[[50000,100000]]);
  const withdrawn=(await change(posted,false)).invoice;
  assert.deepEqual((await parent(read)).invoices,[]);
  await change(withdrawn);
  await f.withdraw(parent,one.student.id);
  assert.deepEqual((await parent(read)).invoices,[]);
  await f.grant(parent,policy,one.student.id);
  assert.deepEqual((await parent(read)).invoices,[]);
  const granted=(await f.owner(path)).invoice;
  await change(granted,true,{recipientKey:released.guardianSharing.recipientKey},409);
  const republished=(await change(granted)).invoice;
  await f.owner(path+'/adjust',{revision:republished.revision,amount:160000,reference:'PRIVATE-ADJUST',
    requestId:randomUUID(),confirmed:true,...f.proof()});
  assert.deepEqual((await parent(read)).invoices,[]);
  await change((await f.owner(path)).invoice);
  f.setTime(first.retentionUntil+1);
  assert.deepEqual((await parent(read)).invoices,[]);
  const audit=(await f.owner('/audit/query',{})).entries;
  assert.ok(audit.some(row=>row.route===read&&row.records===1&&row.subjects.includes(one.student.id)));
  assert.ok(audit.some(row=>row.route==='/tuition/:id/guardian-release'&&row.status===200&&row.subjects.includes(one.parent.id)));
});

test('default mode requires reviewed notice, registration reference, guardian verification and fresh guardian password',async t=>{
  const f=await fixture(t);
  await f.owner('/roster',{student:{name:'가상 학생',username:'student1',password}},409);
  const p=await f.publish();await f.owner('/roster',{student:{name:'가상 학생',username:'student1',password}},409);
  const one=await f.register();assert.equal(one.student.consentStatus,'verification_pending');assert.deepEqual(one.parent.childIds,[]);
  const student=f.client(),parent=f.client();await student('/login',{username:'student1',password},401);await f.assign(one.student.id,400);
  await parent('/login',{username:'parent1',password});await f.grant(parent,p,one.student.id,{},403);
  await f.verify(one);await f.grant(parent,p,one.student.id,{},409);
  await parent('/account/password',{currentPassword:password,newPassword});
  await f.grant(parent,p,one.student.id,{required:false},400);await f.grant(parent,p,one.student.id,{optional:{}},400);await f.grant(parent,p,one.student.id,{policyHash:'stale'},409);
  await f.grant(parent,p,one.student.id);const login=await student('/login',{username:'student1',password});assert.equal(login.user.consentStatus,'granted');
  assert.deepEqual((await parent('/session')).user.childIds,[one.student.id]);await f.assign(one.student.id);
  const access=await f.owner('/audit/query',{});assert.ok(access.entries.some(r=>r.route==='/privacy/consents'&&r.status===200&&r.subjects.includes(one.student.id)));
  const pd=await parent('/privacy/dashboard');assert.equal(pd.consents[0].optional.test_optional,false);assert.equal(pd.consents[0].policy.version,p.version);assert.equal(pd.verifications[0].reference,undefined);assert.equal(pd.policy.reviewReference,undefined);
  const anon=f.client(),publicData=await anon('/privacy/notice');assert.equal(publicData.policies[0].version,p.version);assert.equal(JSON.stringify(publicData).includes('TEST-REVIEW'),false);assert.equal(JSON.stringify(publicData).includes(one.student.name),false);
});

test('withdrawal revokes live child access, parent reports and exports; replay cannot reactivate; optional refusal permits learning',async t=>{
  const f=await fixture(t),{policy,one,parent,student}=await f.prepare();
  const original={requestId:randomUUID(),consentRevision:await f.revision(parent,one.student.id)};
  const consent=await f.grant(parent,policy,one.student.id,original);
  await f.grant(parent,policy,one.student.id,original);
  assert.equal((await parent('/privacy/dashboard')).consents.length,1);
  await f.grant(parent,policy,one.student.id,{...original,optional:{test_optional:true}},409);
  await student('/login',{username:'student1',password});const a=(await f.assign(one.student.id)).assignment;
  assert.equal((await student('/notifications')).items[0].kind,'exam_assignment');
  assert.deepEqual((await parent('/notifications')).items,[]);
  const r=(await student(`/assignments/${a.id}/start`,{})).attempt;
  await student(`/attempts/${r.id}/submit`,{});await f.owner(`/assignments/${a.id}/release`,{});
  const reviewPath=`/attempts/${r.id}/review`;
  assert.equal((await f.owner(reviewPath,{note:'이전 요청 형식',publish:true},409)).code,'EXAM_GUARDIAN_REVIEW_CHANGED');
  await parent(`/attempts/${r.id}`,undefined,404);
  await f.review(reviewPath,{note:'가상 공개 의견',publish:true});
  assert.ok((await parent(`/attempts/${r.id}`)).report);assert.equal((await parent('/overview')).records.length,1);
  const notice=(await parent('/notifications')).items[0];
  assert.equal(notice.target,`#/parent/exams/${r.id}`);
  assert.equal(notice.studentId,one.student.id);
  await parent('/notifications/read',{ids:[notice.id]});
  assert.equal((await parent('/notifications')).unread,0);
  assert.notEqual((await student('/notifications')).items[0].id,notice.id);
  await f.withdraw(parent,one.student.id);
  await student('/dashboard',undefined,401);await student('/login',{username:'student1',password},401);await parent(`/attempts/${r.id}`,undefined,404);
  assert.equal((await parent('/overview/export',{})).records,0);assert.deepEqual((await parent('/session')).user.childIds,[]);await f.assign(one.student.id,400);
  assert.deepEqual((await parent('/notifications')).items,[]);
  await parent('/notifications/read',{ids:[notice.id]},404);
  const duplicate=await f.grant(parent,policy,one.student.id,original);assert.equal(duplicate.consentId,consent.consentId);await student('/login',{username:'student1',password},401);
  await f.grant(parent,policy,one.student.id);await student('/login',{username:'student1',password});assert.ok((await parent(`/attempts/${r.id}`)).report);
});

test('optional consent changes preserve the current grant, student session and draft key and cannot undo a withdrawal',async t=>{
  const f=await fixture(t),{policy,one,parent,student}=await f.prepare();
  const grant=await f.grant(parent,policy,one.student.id);
  await student('/login',{username:'student1',password});
  const key=await student('/account/device-key',{});
  const assignment=(await f.assign(one.student.id)).assignment;
  const attempt=(await student(`/assignments/${assignment.id}/start`,{})).attempt;
  const route='/privacy/consents';
  const change={studentId:one.student.id,policyId:policy.id,policyHash:policy.contentHash,
    baseConsentId:grant.consentId,optional:{test_optional:true},requestId:randomUUID()};
  await parent(route,{...change,required:true},400);
  const saved=await parent(route,change);
  assert.deepEqual(await parent(route,change),saved);
  await parent(route,{...change,optional:{test_optional:false}},409);
  await parent(route,{...change,requestId:randomUUID(),optional:{test_optional:false}},409);
  const next={...change,baseConsentId:saved.consentId,requestId:randomUUID(),optional:{test_optional:false}};
  const updated=await parent(route,next);
  const dashboard=await parent('/privacy/dashboard');
  assert.equal(dashboard.consents.length,3);
  assert.equal(dashboard.consents[2].previousConsentId,saved.consentId);
  assert.equal(dashboard.consents[2].requiredConsentId,grant.consentId);
  assert.equal(dashboard.consents[2].optional.test_optional,false);
  assert.equal(dashboard.students[0].consentStatus,'granted');
  assert.deepEqual(await student('/account/device-key',{}),key);
  assert.equal((await student(`/attempts/${attempt.id}/submit`,{})).attempt.status,'submitted');
  await f.owner(`/assignments/${assignment.id}/release`,{});
  const attemptPath=`/attempts/${attempt.id}`;
  await f.review(attemptPath+'/review',{note:'선택 변경 검증',publish:true});
  assert.ok((await parent(attemptPath)).report);
  await f.withdraw(parent,one.student.id);
  await parent(route,{...next,baseConsentId:updated.consentId,requestId:randomUUID()},409);
  assert.deepEqual(await parent(route,next),updated);
  assert.deepEqual((await parent('/session')).user.childIds,[]);
  await student('/dashboard',undefined,401);
  await parent(attemptPath,undefined,404);
});

test('required consent and withdrawal reject an out-of-date form without affecting a newer decision',async t=>{
  const f=await fixture(t),{policy,one,parent,student}=await f.prepare();
  const id=one.student.id;
  const firstRevision=await f.revision(parent,id);
  assert.match(firstRevision,/^[a-f0-9]{64}$/);
  assert.equal((await f.owner('/privacy/dashboard')).students[0].consentRevision,undefined);
  await f.grant(parent,policy,id,{consentRevision:undefined},409);
  const first=await f.grant(parent,policy,id);
  const withdrawalRevision=await f.revision(parent,id);
  assert.notEqual(withdrawalRevision,firstRevision);
  await f.grant(parent,policy,id,{consentRevision:firstRevision},409);

  await parent('/privacy/consents',{studentId:id,policyId:policy.id,policyHash:policy.contentHash,
    optional:{test_optional:true},baseConsentId:first.consentId,requestId:randomUUID()});
  assert.equal(await f.revision(parent,id),withdrawalRevision);
  const originalWithdrawal={consentRevision:withdrawalRevision,requestId:randomUUID()};
  const withdrawn=await f.withdraw(parent,id,originalWithdrawal);
  await f.grant(parent,policy,id,{consentRevision:firstRevision},409);
  await student('/login',{username:'student1',password},401);

  const priorVerification=await f.revision(parent,id);
  await f.verify(one);
  assert.notEqual(await f.revision(parent,id),priorVerification);
  await f.grant(parent,policy,id,{consentRevision:priorVerification},409);
  await f.grant(parent,policy,id);
  assert.deepEqual(await f.withdraw(parent,id,originalWithdrawal),withdrawn);
  await f.withdraw(parent,id,{consentRevision:withdrawalRevision},409);
  await f.withdraw(parent,id,{consentRevision:undefined},409);
  assert.deepEqual((await parent('/session')).user.childIds,[id]);
  assert.equal((await student('/login',{username:'student1',password})).user.consentStatus,'granted');
});

test('teachers issue one-time first-password codes without granting child access before verified consent',async t=>{
  const f=await fixture(t),policy=await f.publish();
  await f.owner('/org/teachers',{name:'가상 담임',username:'invite_teacher',password,classIds:[f.classroom.id],...f.proof()});
  const teacher=f.client();
  await teacher('/login',{username:'invite_teacher',password});
  await f.enrollStaff(teacher);
  const one=await teacher('/roster',{
    credentialMode:'invite',registrationReference:'TEST-ENROLL-INVITE',
    student:{name:'가상 학생',username:'invite_student'},
    parent:{name:'가상 보호자',username:'invite_parent'}
  });
  const [studentCode,parentCode]=one.invites;
  assert.equal(studentCode.role,'student');
  assert.equal(parentCode.role,'parent');
  assert.ok(one.student.onboardingPending&&one.parent.onboardingPending);
  assert.match(studentCode.code,/^[0-9a-f]{64}$/);
  assert.match(parentCode.code,/^[0-9a-f]{64}$/);
  assert.notEqual(studentCode.code,parentCode.code);
  assert.equal(studentCode.expiresAt,f.now()+15*60000);
  const listing=JSON.stringify(await f.owner('/org/dashboard'));
  assert.ok(!listing.includes(studentCode.code)&&!listing.includes(parentCode.code));

  const student=f.client(),parent=f.client();
  const credentials=invite=>({username:invite.username,code:invite.code,newPassword});
  await student('/login',{username:studentCode.username,password},401);
  await student('/recover',credentials(studentCode),400);
  await student('/activate',{...credentials(studentCode),code:parentCode.code},400);
  await student('/activate',credentials(studentCode));
  assert.equal((await student('/session')).user,null);
  await student('/activate',credentials(studentCode),400);
  await student('/login',{username:studentCode.username,password:newPassword},401);
  await parent('/activate',credentials(parentCode));
  const guardian=(await parent('/login',{username:parentCode.username,password:newPassword})).user;
  assert.equal(guardian.mustChangePassword,false);
  assert.deepEqual(guardian.childIds,[]);
  await f.grant(parent,policy,one.student.id,{},403);
  await f.verify(one);
  await student('/login',{username:studentCode.username,password:newPassword},401);
  await f.grant(parent,policy,one.student.id);
  assert.equal((await student('/login',{username:studentCode.username,password:newPassword})).user.consentStatus,'granted');
  assert.deepEqual((await parent('/session')).user.childIds,[one.student.id]);
});

test('initial codes expire, require owner reauthentication for replacement, and are revoked by account edits',async t=>{
  const f=await fixture(t);
  await f.publish();
  const {user,invite}=await f.owner('/org/parents',{
    credentialMode:'invite',registrationReference:'TEST-REG-PARENT-INVITE',name:'가상 별도 보호자',username:'invite_separate'
  });
  const guest=f.client(),reset='/org/accounts/'+user.id+'/reset';
  const redeem=(entry,expected=200)=>guest('/activate',{username:entry.username,code:entry.code,newPassword},expected);
  f.setTime(invite.expiresAt);
  await redeem(invite,400);
  await f.owner(reset,{reason:'가상 재발급 확인'},400);
  const second=await f.owner(reset,{reason:'가상 재발급 확인',...f.proof()});
  const third=await f.owner(reset,{reason:'가상 이전 코드 폐기',...f.proof()});
  assert.equal(third.purpose,'activation');
  await redeem(second,400);
  const edit='/org/accounts/'+user.id;
  const inactive=(await f.owner(edit,{revision:user.revision,name:user.name,active:false,reason:'가상 비활성 처리'})).user;
  await redeem(third,400);
  await f.owner(reset,{reason:'가상 비활성 계정 검사',...f.proof()},409);
  await f.owner(edit,{revision:inactive.revision,name:user.name,active:true,reason:'가상 활성 처리'});
  await redeem(third,400);
  const final=await f.owner(reset,{reason:'가상 본인확인 후 재발급',...f.proof()});
  await redeem(final);
  await guest('/login',{username:user.username,password:newPassword});
  const recovered=await f.owner(reset,{reason:'가상 복구 코드 분리 검사',...f.proof()});
  assert.equal(recovered.purpose,undefined);
  await redeem(recovered,400);
  const rows=(await f.owner('/audit/query',{})).entries;
  assert.ok(rows.some(row=>row.route==='/activate'&&row.category==='authentication'&&row.status===200&&row.subjects.includes(user.id)));
  assert.ok(!JSON.stringify(rows).includes(final.code));
});

test('posted document versions are public before login and guardian confirmation stays distinct from consent',async t=>{
  const f=await fixture(t),{policy:old,one,parent,student}=await f.prepare();
  const existing=await f.grant(parent,old,one.student.id);
  await student('/login',{username:'student1',password});
  const documents={privacyPolicy:'공개 검사용 처리방침',terms:'공개 검사용 이용조건 전문',importantTerms:'공개 검사용 중요 이용조건'};
  const p=await f.publish({documents});
  await student('/login',{username:'student1',password},401);
  await f.grant(parent,p,one.student.id,{},400);
  await f.grant(parent,p,one.student.id,{termsAcknowledged:true,required:false},400);
  const confirmedRequest={termsAcknowledged:true,requestId:randomUUID(),consentRevision:await f.revision(parent,one.student.id)};
  const recorded=await f.grant(parent,p,one.student.id,confirmedRequest);
  assert.deepEqual(await f.grant(parent,p,one.student.id,confirmedRequest),recorded);
  await f.grant(parent,p,one.student.id,{...confirmedRequest,termsAcknowledged:false},409);
  await student('/login',{username:'student1',password});
  const guest=f.client(),publicView=(await guest('/privacy/notice')).policies[0];
  assert.deepEqual(publicView.documents,documents);
  assert.equal(publicView.reviewReference,undefined);
  assert.equal(publicView.publishedBy,undefined);
  assert.equal(JSON.stringify(publicView).includes(one.student.name),false);
  const next=await f.publish({documents:{...documents,terms:'새 공개 검사용 이용조건'}});
  await f.grant(parent,p,one.student.id,{termsAcknowledged:true},409);
  const history=await parent('/privacy/dashboard');
  assert.equal(history.policy.id,next.id);
  assert.equal(history.consents.find(x=>x.id===existing.consentId).termsAcknowledged,undefined);
  const confirmed=history.consents.find(x=>x.id===recorded.consentId);
  assert.equal(confirmed.termsAcknowledged,true);
  assert.equal(confirmed.optional.test_optional,false);
  assert.equal(confirmed.policy.contentHash,p.contentHash);
  assert.deepEqual(history.policies.find(x=>x.id===p.id).documents,documents);
  assert.ok(history.policies.every(x=>x.reviewReference===undefined));
});

test('guardian SMS is separately requested, verified with fresh authority, encrypted and inactive after withdrawal or recovery',async t=>{
  const dir=await mkdtemp(join(tmpdir(),'readx-sms-'));
  let f;
  t.after(async()=>{await f?.close();await rm(dir,{recursive:true,force:true});});
  const dbPath=join(dir,'academy.sqlite'),ring=()=>({activeId:'synthetic',keys:{synthetic:randomBytes(32).toString('base64')}});
  const keys={dataKeyring:ring(),auditKeyring:ring(),recoveryKeyring:ring()};
  const provider='가상 수탁자',smsRelay={provider,binding:'fixture-sms-registration',submit:async()=>{assert.fail('이 테스트는 발송하지 않습니다.');}};
  f=await fixture(t,{dbPath,...keys,smsRelay});
  const {one,parent,student}=await f.prepare();
  assert.equal((await parent('/privacy/sms')).available,false);
  const documents={privacyPolicy:'가상 처리방침',terms:'가상 이용조건',importantTerms:'가상 중요 이용조건'};
  const smsNotice={purpose:'가상 리포트 공개 알림',items:'보호자 휴대전화 번호',retention:'신청일부터 30일',
    refusal:'동의하지 않아도 앱으로 리포트 확인',provider,retentionDays:30};
  const policy=await f.publish({documents,smsNotice});
  assert.deepEqual((await f.client()('/privacy/notice')).policies[0].smsNotice,smsNotice);
  const prefix='/privacy/sms',phone='010-0000-1234',normalized='+821000001234';
  const ask={policyHash:policy.contentHash,previousId:null,phone,consent:true,currentPassword:newPassword};
  await parent(prefix,ask,409);
  await f.grant(parent,policy,one.student.id,{termsAcknowledged:true});
  await student('/login',{username:'student1',password});
  await student(prefix,undefined,403);
  await parent(prefix+'/review',undefined,403);
  assert.equal((await parent(prefix)).notice.contentHash,policy.contentHash);
  assert.equal((await f.owner('/ops/integrations')).sms,'configured');
  await parent(prefix,{...ask,consent:false},409);
  await parent(prefix,{...ask,policyHash:'stale'},409);
  const submitted=(await parent(prefix,ask)).enrollment;
  assert.equal(submitted.status,'pending');assert.equal(submitted.phoneMasked,'010-****-1234');
  assert.equal((await parent('/overview')).records.length,0);
  const review=(await f.owner(prefix+'/review')).items[0];
  assert.equal(review.parentId,one.parent.id);assert.equal(review.enrollment.id,submitted.id);
  assert.ok(!JSON.stringify(review).includes(normalized));
  const approve={parentId:one.parent.id,enrollmentId:submitted.id,confirmed:true,method:'in_person',reference:'SYNTHETIC-PHONE-01',phone};
  await f.owner(prefix+'/verify',{...approve,...f.proof(),phone:'010-1111-1234'},409);
  await f.owner(prefix+'/verify',{...approve,...f.proof()});
  assert.equal((await parent(prefix)).enrollment.status,'verified');
  const db=new DatabaseSync(dbPath);
  try{
    const body=db.prepare('SELECT body FROM exam_state WHERE id=1').get().body,s=JSON.parse(body),guardian=s.users.find(u=>u.id===one.parent.id);
    assert.ok(guardian.smsEnrollment.payload.ciphertext);
    assert.ok(!body.includes(phone)&&!body.includes(normalized)&&!body.includes('SYNTHETIC-PHONE-01'));
    assert.ok(!JSON.stringify(db.prepare('SELECT body FROM access_log').all()).includes(phone));
    const vault=createPrivacyVault({dbPath,keyring:keys.dataKeyring,hasRecords:true});
    assert.equal(buildRightsBundle({db,state:s,subject:guardian,scopes:['privacy'],vault}).privacy.smsEnrollment.phone,normalized);
    assert.equal(buildRightsBundle({db,state:s,subject:s.users.find(u=>u.id===one.student.id),scopes:['privacy'],vault}).privacy.smsEnrollment,undefined);
    assert.equal(verifyPersonalStore({db,dbPath,dataKeyring:keys.dataKeyring}).smsEnrollments,1);
    await backup(db,join(dir,'older.sqlite'));
  }finally{db.close();}
  await parent(prefix+'/withdraw',{});assert.equal((await parent(prefix)).enrollment,null);
  assert.deepEqual((await parent('/session')).user.childIds,[one.student.id]);
  const clone=join(dir,'older.sqlite');
  maintainDatabase({dbPath:clone,journalPath:dbPath+'.recovery.ndjson',...keys,action:'replay',
    reviewReference:'SYNTHETIC-SMS-RESTORE',confirmed:true,now:f.now()});
  const recovered=new DatabaseSync(clone,{readOnly:true});
  try{assert.ok(JSON.parse(recovered.prepare('SELECT body FROM exam_state WHERE id=1').get().body).users.every(u=>!u.smsEnrollment));}
  finally{recovered.close();}
  await parent(prefix,ask);
  const changed=await f.publish({documents,smsNotice:{...smsNotice,retentionDays:1}});
  assert.equal((await parent(prefix)).enrollment,null);
  assert.equal((await f.owner(prefix+'/review')).items.length,0);
  await f.grant(parent,changed,one.student.id,{termsAcknowledged:true});
  const renewed=(await parent(prefix,{...ask,policyHash:changed.contentHash})).enrollment;
  f.setTime(renewed.expiresAt);
  await parent('/login',{username:'parent1',password:newPassword});
  assert.equal((await parent(prefix)).enrollment,null);
});

test('an unavailable or mismatched SMS setup does not accept numbers while learning and in-app notifications stay available',async t=>{
 const documents={privacyPolicy:'가상 처리방침',terms:'가상 이용조건',importantTerms:'가상 중요 이용조건'};
 const smsNotice={purpose:'가상 리포트 안내',items:'보호자 휴대전화 번호',retention:'신청일부터 30일',
  refusal:'앱 알림으로 확인',provider:'검토한 가상 수탁자',retentionDays:30};
 for(const [expected,smsRelay] of [['relay_missing',undefined],['provider_mismatch',{
  provider:'다른 수탁자',binding:'fixture-wrong-provider',submit:async()=>{assert.fail('발송하지 않습니다.');},
 }]]){
  const f=await fixture(t,{smsRelay}),{one,parent,student}=await f.prepare();
  assert.equal((await f.owner('/ops/integrations')).sms,'notice_missing');
  const policy=await f.publish({documents,smsNotice});
  await f.grant(parent,policy,one.student.id,{termsAcknowledged:true});
  const status=await parent('/privacy/sms');
  assert.deepEqual(status,{available:false,deliveryConfigured:false,notice:null,enrollment:null});
  await parent('/privacy/sms',{policyHash:policy.contentHash,previousId:null,phone:'010-0000-1234',consent:true,currentPassword:newPassword},409);
  await f.owner('/privacy/sms/verify',{...f.proof(),parentId:one.parent.id,phone:'010-0000-1234',confirmed:true},409);
  assert.deepEqual(await f.owner('/ops/integrations'),{production:false,sms:expected,tuition:{
   guardianSummary:true,paymentLookup:false,onlineCheckout:false,providerRefund:false,settlement:false,
   receiptRegistry:true,originalReceiptLink:false,
  }});
  assert.equal((await f.owner('/ops/sms-delivery')).configuration,expected);
  assert.deepEqual(await f.owner('/privacy/sms/review'),{configured:false,items:[],next:null});
  await parent('/ops/integrations',undefined,403);
  await student('/login',{username:'student1',password});
  await student('/notifications');
  await student('/ops/integrations',undefined,403);
  await parent('/privacy/sms/withdraw',{});
  await parent('/notifications');
 }
});

test('guardian report SMS rechecks consent and publication and retries over the wire with one idempotency key across restart',async t=>{
 const dir=await mkdtemp(join(tmpdir(),'readx-sms-relay-')),dbPath=join(dir,'academy.sqlite'),calls=[],accepted=new Set();
 const provider='가상 릴레이 업무',phone='010-0000-1234',key='synthetic-relay-test-token';
 let f,restarted;
 const receiver=createServer(async(req,res)=>{
  let raw='';for await(const data of req)raw+=data;
  const id=req.headers['idempotency-key'];
  calls.push({id,authorization:req.headers.authorization,body:JSON.parse(raw)});
  const existing=accepted.has(id);accepted.add(id);
  res.writeHead(existing?200:503,{'Content-Type':'application/json'});
  res.end(JSON.stringify(existing?{status:'accepted',idempotencyKey:id}:{status:'temporarily_unreachable'}));
 });
 t.after(async()=>{
  restarted?.close();await f?.close();
  receiver.closeAllConnections();await new Promise(resolve=>receiver.close(resolve));
  await rm(dir,{recursive:true,force:true});
 });
 await new Promise(r=>receiver.listen(0,'127.0.0.1',r));
 const publicOrigin='https://academy.example.test',relay=createSmsRelay({url:`http://127.0.0.1:${receiver.address().port}/test-relay`,
  token:key,provider,publicOrigin});
 const ring=()=>({activeId:'synthetic',keys:{synthetic:randomBytes(32).toString('base64')}}),keys={dataKeyring:ring(),auditKeyring:ring(),recoveryKeyring:ring(),mfaKeyring:ring()};
 f=await fixture(t,{dbPath,...keys,smsRelay:relay});
 const {parent,student,one}=await f.prepare();
 const policy=await f.publish({documents:{privacyPolicy:'가상 처리방침',terms:'가상 이용조건',importantTerms:'가상 중요 안내'},
  smsNotice:{purpose:'가상 리포트 알림',items:'가상 연락처',retention:'신청일부터 30일',refusal:'앱 이용 유지',provider,retentionDays:30}});
 await f.grant(parent,policy,one.student.id,{termsAcknowledged:true});
 await student('/login',{username:'student1',password});
 const queue=()=>f.owner('/ops/sms-delivery');
 assert.equal((await queue()).configured,true);
 await parent('/ops/sms-delivery',undefined,403);
 const enroll=async()=>{
  const {enrollment}=await parent('/privacy/sms',{phone,previousId:null,consent:true,policyHash:policy.contentHash,currentPassword:newPassword});
  await f.owner('/privacy/sms/verify',{parentId:one.parent.id,enrollmentId:enrollment.id,phone,confirmed:true,
   method:'in_person',reference:'SYNTHETIC-WIRE-01',...f.proof()});
 };
 const examReport=async()=>{
  const {assignment}=await f.assign(one.student.id);
  const {attempt}=await student(`/assignments/${assignment.id}/start`,{});
  await student(`/attempts/${attempt.id}/submit`,{});
  await f.owner(`/assignments/${assignment.id}/release`,{});
  return `/attempts/${attempt.id}/review`;
 };
 const beforeConsent=await examReport();
 await f.review(beforeConsent,{publish:true,note:'가상 결과'});
 await f.deliver();assert.equal(calls.length,0);
 await enroll();

 const catalog=await f.owner('/learning/catalog'),preview=await f.owner('/learning/catalog/'+catalog.lessons[0].id);
 await f.owner('/learning/approvals',{lessonId:preview.lesson.id,contentHash:preview.contentHash,note:'가상 승인',pilot:true});
 const {assignment}=await f.owner('/learning/assignments',{lessonId:preview.lesson.id,studentIds:[one.student.id],level:'standard',dueAt:f.now()+3600000});
 const reading=await student(`/learning/assignments/${assignment.id}/start`,{});
 const run=structuredClone(reading.run),qs=reading.lesson.levelQuestions?.standard||reading.lesson.questions;
 for(const q of qs){
  const answer={choice:q.responseKind==='explanation'?null:q.answer,evidence:q.evidence,reason:'가상의 근거와 설명을 연결했습니다.',hintLevel:1};
  run.responses[q.id]={...answer,revealed:false,submissions:[{id:'sub-'+q.id,...answer,choiceMatch:false,evidenceMatch:false,support:'independent'}]};
 }
 const saved=await student(`/learning/runs/${reading.id}/save`,{revision:0,mutationId:'save-sms-test',run,writing:'가상 학습 소감을 작성했습니다.'});
 const submitted=await student(`/learning/runs/${reading.id}/submit`,{revision:saved.revision});
 const reviews=Object.fromEntries(qs.map(q=>[q.id,{outcome:'success',note:'가상 검토 의견'}]));
 await f.owner(`/learning/runs/${reading.id}/review`,{revision:submitted.revision,reviews,note:'가상 공개 의견',publish:true});
 assert.equal((await queue()).counts.waiting,1);
 await parent('/privacy/sms/withdraw',{});
 await f.deliver();assert.equal((await queue()).counts.canceled,1);assert.equal(calls.length,0);
 assert.ok((await parent('/notifications')).items.some(item=>item.kind==='reading_result'));

 await enroll();
 const interrupted=await examReport(),gate=new DatabaseSync(dbPath);
 try{
  gate.exec("CREATE TRIGGER synthetic_sms_rollback BEFORE INSERT ON access_log WHEN json_extract(NEW.body,'$.route')='/attempts/:id/review' BEGIN SELECT RAISE(ABORT,'synthetic audit outage'); END");
  await f.review(interrupted,{publish:true,note:'가상 승인 실패'},500);
  gate.exec('DROP TRIGGER synthetic_sms_rollback');
 }finally{gate.close();}
 assert.equal((await queue()).counts.waiting,0);
 const action=await examReport(),canceled=await examReport();
 await f.review(canceled,{publish:true,note:'철회 예정 가상 결과'});
 await f.review(canceled,{revoke:true});
 await f.review(action,{publish:true,note:'가상 공개 문구'});
 f.setTime(f.now()+1);await f.review(action,{publish:true,note:'가상 의견 수정'});
 assert.equal((await queue()).counts.waiting,2);
 await f.deliver();
 assert.equal((await queue()).counts.waiting,1);
 assert.equal((await queue()).counts.canceled,2);
 assert.equal(calls.length,1);assert.match(calls[0].id,/^[a-f0-9]{64}$/);assert.equal(calls[0].authorization,'Bearer '+key);
 assert.deepEqual(calls[0].body,{kind:'readx-guardian-report-ready',template:'guardian_report_ready_v1',to:'+821000001234',
  link:publicOrigin+'/#/parent/notifications'});
 const clone=join(dir,'in-flight.sqlite'),source=new DatabaseSync(dbPath);
 try{await backup(source,clone);}finally{source.close();}
 await f.close();
 f.setTime(f.now()+15000);
 restarted=createExamService({dbPath,...keys,smsRelay:relay,now:f.now,timer:false});
 await restarted.runSmsDelivery();await restarted.runSmsDelivery();
 assert.equal(calls.length,2);assert.equal(calls[0].id,calls[1].id);assert.equal(accepted.size,1);
 const db=new DatabaseSync(dbPath,{readOnly:true});
 try{
  const serialized=db.prepare('SELECT body FROM exam_state WHERE id=1').get().body,s=JSON.parse(serialized);
  assert.deepEqual(s.smsOutbox.map(job=>job.status),['canceled','canceled','relay_accepted']);
  const logs=JSON.stringify(db.prepare("SELECT body FROM access_log WHERE json_extract(body,'$.route') LIKE 'local/sms.%'").all());
  assert.ok(logs.includes('local/sms.receipt')&&logs.includes('local/sms.claim'));
  for(const secret of [phone,'+821000001234',key])assert.ok(!serialized.includes(secret)&&!logs.includes(secret));
 }finally{db.close();}
 maintainDatabase({dbPath:clone,journalPath:dbPath+'.recovery.ndjson',...keys,action:'replay',
  reviewReference:'SYNTHETIC-RELAY-RESTORE',confirmed:true,now:f.now()});
 const recovered=new DatabaseSync(clone,{readOnly:true});
 try{assert.equal(JSON.parse(recovered.prepare('SELECT body FROM exam_state WHERE id=1').get().body).smsOutbox,undefined);}
 finally{recovered.close();}
});

test('SMS relay rejects unapproved origins and only accepts an exact receipt with the same key',async t=>{
 const dir=await mkdtemp(join(tmpdir(),'readx-sms-config-'));
 t.after(()=>rm(dir,{recursive:true,force:true}));
 const path=join(dir,'guardian-sms-relay.json'),settings={kind:'readx-guardian-sms-relay',url:'https://relay.example.test/submit',
  token:'synthetic-config-token-01',provider:'가상 검토 수탁자'};
 await writeFile(path,JSON.stringify(settings));
 const env={READX_SMS_RELAY_FILE:path},binding={guardianSmsEnabled:true,guardianSmsRelayOrigin:'https://relay.example.test',publicOrigin:'https://academy.example.test'};
 assert.ok(readSmsRelay(binding,env));
 assert.throws(()=>readSmsRelay({...binding,guardianSmsEnabled:false},env),/HTTPS/);
 assert.throws(()=>readSmsRelay({...binding,guardianSmsRelayOrigin:'https://other.example.test'},env),/HTTPS/);
 await writeFile(path,JSON.stringify({...settings,url:'http://relay.example.test/submit'}));
 assert.throws(()=>readSmsRelay(binding,env),/HTTPS/);
 let response;
 const relay=createSmsRelay({...settings,publicOrigin:binding.publicOrigin,request:async(_url,opts)=>{
  assert.equal(opts.redirect,'error');assert.equal(opts.headers['Idempotency-Key'],'message-id');return response;
 }});
 response=new Response(JSON.stringify({status:'accepted',idempotencyKey:'different-id'}),{headers:{'Content-Type':'application/json'}});
 assert.equal(await relay.submit({id:'message-id',phone:'+821000001234'}),'retry');
 response=new Response('rejected',{status:400});
 assert.equal(await relay.submit({id:'message-id',phone:'+821000001234'}),'rejected');
});

const nhnConfig={kind:'readx-guardian-sms-relay',transport:'nhn-cloud',appKey:'synthetic-app-key',
 secretKey:'synthetic-secret-key-01',sendNo:'0200000000',provider:'가상 NHN 문자 수탁자'};
const smsOrigin='https://academy.example.test';
const nhnReply=body=>Response.json({header:{isSuccessful:true,resultCode:0},body});

test('NHN Cloud SMS loads only the approved direct transport and binds the project and sender',async t=>{
 const dir=await mkdtemp(join(tmpdir(),'readx-nhn-sms-'));
 t.after(()=>rm(dir,{recursive:true,force:true}));
 const path=join(dir,'guardian-sms-relay.json'),env={READX_SMS_RELAY_FILE:path};
 const binding={guardianSmsEnabled:true,guardianSmsRelayOrigin:nhnSmsOrigin,publicOrigin:smsOrigin};
 await writeFile(path,JSON.stringify(nhnConfig));
 const direct=readSmsRelay(binding,env);
 assert.equal(direct.provider,nhnConfig.provider);
 assert.equal(direct.binding,createNhnSms({...nhnConfig,publicOrigin:smsOrigin}).binding);
 assert.notEqual(direct.binding,createNhnSms({...nhnConfig,sendNo:'0200000001',publicOrigin:smsOrigin}).binding);
 assert.throws(()=>readSmsRelay({...binding,guardianSmsEnabled:false},env),/HTTPS/);
 assert.throws(()=>readSmsRelay({...binding,guardianSmsRelayOrigin:'https://other.example.test'},env),/HTTPS/);
 for(const bad of [{url:'https://other.example.test'}, {appKey:'../other'}, {sendNo:'+82200000000'}, {secretKey:'line\nbreak'}]){
  await writeFile(path,JSON.stringify({...nhnConfig,...bad}));
  assert.throws(()=>readSmsRelay(binding,env),/HTTPS/);
 }
});

test('NHN Cloud accepts only the exact send or lookup receipt and uses the separate lookup after an ambiguous send',async ()=>{
 const id='a'.repeat(64),phone='+821000001234',recipientNo='01000001234';
 const createdAt=Date.UTC(2026,10,14,15,1),requestId='20261115000100abcd1234';
 const calls=[];
 let reply;
 const client=createNhnSms({...nhnConfig,publicOrigin:smsOrigin,request:async(url,options)=>{
  calls.push({url:new URL(url),options});
  return reply;
 }});
 const result={recipientNo,recipientGroupingKey:id,resultCode:0,recipientSeq:1};
 const data={requestId,statusCode:'2',senderGroupingKey:id,sendResultList:[result]};
 const submit=attempt=>client.submit({id,phone,attempt,createdAt,attemptedAt:createdAt+30_000});
 reply=nhnReply({data});
 assert.equal(await submit(1),'accepted');
 assert.equal(calls[0].url.href,nhnSmsOrigin+'/sms/v3.0/appKeys/synthetic-app-key/sender/mms');
 assert.equal(calls[0].options.headers['X-Secret-Key'],nhnConfig.secretKey);
 assert.equal(calls[0].options.redirect,'error');
 assert.deepEqual(JSON.parse(calls[0].options.body),{title:'ReadX 학습 알림',
  body:'학습 리포트가 공개되었습니다. 로그인 후 확인해 주세요.\n'+smsOrigin+'/#/parent/notifications',
  sendNo:nhnConfig.sendNo,senderGroupingKey:id,recipientList:[{recipientNo,recipientGroupingKey:id}]});
 reply=nhnReply({data:{...data,sendResultList:[{...result,recipientNo:'01000008765'}]}});
 assert.equal(await submit(1),'retry');
 const item={requestId,senderGroupingKey:id,recipientGroupingKey:id,recipientNo,sendNo:nhnConfig.sendNo,messageType:'LMS',msgStatus:'2'};
 const lookup=(value,totalCount=1)=>nhnReply({totalCount,pageNum:1,data:[value]});
 reply=lookup(item);
 assert.equal(await submit(2),'accepted');
 const {url,options}=calls.at(-1);
 assert.equal(options.method,'GET');
 assert.equal(options.body,undefined);
 assert.equal(url.searchParams.get('startCreateDate'),'2026-11-14 23:56:00');
 assert.equal(url.searchParams.get('endCreateDate'),'2026-11-15 00:06:30');
 assert.equal(url.searchParams.get('senderGroupingKey'),id);
 assert.equal(url.searchParams.get('recipientGroupingKey'),id);
 assert.equal(url.href.includes(recipientNo),false);
 for(const bad of [{senderGroupingKey:'b'.repeat(64)},{recipientNo:'01000008765'},{sendNo:'0200000001'},{messageType:'MMS'}]){
  reply=lookup({...item,...bad});
  assert.equal(await submit(2),'retry');
 }
 reply=lookup(item,2);
 assert.equal(await submit(2),'retry');
 reply=lookup({...item,msgStatus:'0'});
 assert.equal(await submit(2),'rejected');
});

test('a lost NHN Cloud reply checks the existing message without another send and operators see only limited issue data',async t=>{
 const calls=[];
 let firstGroup;
 const relay=createNhnSms({...nhnConfig,publicOrigin:smsOrigin,request:async(rawURL,options)=>{
  const url=new URL(rawURL);
  if(options.method==='POST'){
   const newDelivery=JSON.parse(options.body);
   firstGroup??=newDelivery.senderGroupingKey;
   calls.push({method:'POST',id:newDelivery.senderGroupingKey});
   throw Error('synthetic connection loss after submit');
  }
  const id=url.searchParams.get('senderGroupingKey');
  calls.push({method:'GET',id});
  const data=id===firstGroup?[{requestId:'nhnSynthetic01',senderGroupingKey:id,recipientGroupingKey:id,
   recipientNo:'01000001234',sendNo:nhnConfig.sendNo,messageType:'LMS',msgStatus:'2'}]:[];
  return nhnReply({totalCount:data.length,pageNum:1,data});
 }});
 const f=await fixture(t,{smsRelay:relay}),{one,parent,student}=await f.prepare();
 const policy=await f.publish({documents:{privacyPolicy:'가상 처리방침',terms:'가상 이용조건',importantTerms:'가상 중요 안내'},
  smsNotice:{purpose:'가상 리포트 알림',items:'가상 연락처',retention:'신청일부터 30일',refusal:'앱 이용 유지',
   provider:nhnConfig.provider,retentionDays:30}});
 await f.grant(parent,policy,one.student.id,{termsAcknowledged:true});
 const phone='01000001234';
 const {enrollment}=await parent('/privacy/sms',{phone,previousId:null,consent:true,policyHash:policy.contentHash,currentPassword:newPassword});
 await f.owner('/privacy/sms/verify',{parentId:one.parent.id,enrollmentId:enrollment.id,phone,confirmed:true,
  method:'in_person',reference:'SYNTHETIC-NHN-01',...f.proof()});
 await student('/login',{username:'student1',password});
 const publish=async()=>{
  const {assignment}=await f.assign(one.student.id);
  const {attempt}=await student('/assignments/'+assignment.id+'/start',{});
  await student('/attempts/'+attempt.id+'/submit',{});
  await f.owner('/assignments/'+assignment.id+'/release',{});
  await f.review('/attempts/'+attempt.id+'/review',{publish:true,note:'가상 공개 의견'});
 };
 await publish();
 await f.deliver();
 f.setTime(f.now()+15_000);
 await f.deliver();
 assert.deepEqual(calls,[{method:'POST',id:firstGroup},{method:'GET',id:firstGroup}]);
 assert.equal((await f.owner('/ops/sms-delivery')).counts.relay_accepted,1);
 await publish();
 const createdAt=f.now();
 for(const wait of [0,15_000,30_000,60_000,120_000]){
  f.setTime(f.now()+wait);
  await f.deliver();
 }
 const secondGroup=calls[2].id;
 assert.notEqual(secondGroup,firstGroup);
 assert.deepEqual(calls.slice(2).map(call=>call.method),['POST','GET','GET','GET','GET']);
 assert.ok(calls.slice(2).every(call=>call.id===secondGroup));
 const status=await f.owner('/ops/sms-delivery');
 assert.equal(status.counts.unconfirmed,1);
 assert.deepEqual(status.latestIssues,[{id:secondGroup,createdAt,status:'unconfirmed'}]);
 for(const value of [phone,nhnConfig.secretKey,one.student.id,one.parent.id])assert.ok(!JSON.stringify(status).includes(value));
 await parent('/ops/sms-delivery',undefined,403);
});

test('a new policy invalidates previous consent, keeps exact old notices and blocks reading assignment as well as exams',async t=>{
  const f=await fixture(t),{policy,one,parent,student}=await f.prepare();await f.grant(parent,policy,one.student.id);await student('/login',{username:'student1',password});
  const catalog=await f.owner('/learning/catalog'),l=await f.owner('/learning/catalog/'+catalog.lessons[0].id);await f.owner('/learning/approvals',{lessonId:l.lesson.id,contentHash:l.contentHash,note:'가상 자료 검증',pilot:true});
  const body={lessonId:l.lesson.id,studentIds:[one.student.id],level:'standard',dueAt:f.now()+3600000};
  const assignment=(await f.owner('/learning/assignments',body)).assignment,run=await student(`/learning/assignments/${assignment.id}/start`,{});
  const next=await f.publish();await student(`/learning/runs/${run.id}`,undefined,401);await f.owner('/learning/assignments',body,400);await f.assign(one.student.id,400);
  await f.grant(parent,policy,one.student.id,{},409);const d=await parent('/privacy/dashboard');assert.equal(d.students[0].consentStatus,'policy_changed');assert.equal(d.consents[0].policy.contentHash,policy.contentHash);assert.equal(d.policy.contentHash,next.contentHash);
  await f.owner('/privacy/policies',{...notice(policy.id,'stale write'),...f.proof()},409);
  await f.grant(parent,next,one.student.id);await student('/login',{username:'student1',password});assert.equal((await student(`/learning/runs/${run.id}`)).id,run.id);
});

test('guardian revocation, re-verification and expiry cannot inherit an old grant or be bypassed with account activation or old links API',async t=>{
  const f=await fixture(t),{policy,one,verification,parent,student}=await f.prepare();await f.grant(parent,policy,one.student.id);await student('/login',{username:'student1',password});
  await f.owner(`/privacy/verifications/${verification.id}/revoke`,{reason:'관계 재확인',...f.proof()});await student('/dashboard',undefined,401);
  await f.owner('/org/guardian-links',{parentId:one.parent.id,studentIds:[one.student.id],revision:0,reason:'우회 검사',...f.proof()},409);
  const profile=(await f.owner('/org/dashboard')).users.find(v=>v.id===one.student.id);await f.owner('/org/accounts/'+profile.id,{...profile,active:true,studentStatus:'enrolled',reason:'활성으로 동의 우회 검사'});
  await student('/login',{username:'student1',password},401);const next=await f.verify(one,{validUntil:f.now()+60000});await student('/login',{username:'student1',password},401);
  await f.grant(parent,policy,one.student.id);await student('/login',{username:'student1',password});f.setTime(f.now()+60000);await student('/dashboard',undefined,401);await f.grant(parent,policy,one.student.id,{},403);
  const another=await f.register('2');await f.verify(one,{parentId:another.parent.id});await f.grant(parent,policy,one.student.id,{},403);
  assert.notEqual(next.id,verification.id);
});

test('teacher and other guardian cannot forge verification or consent, and ordinary teacher sees only own class',async t=>{
  const f=await fixture(t),{policy,one,parent}=await f.prepare();
  const b=(await f.owner('/org/classes',{name:'가상 B반'})).class;await f.owner('/org/teachers',{name:'가상 다른반 교사',username:'teacher_b',password,classIds:[b.id],...f.proof()});const teacher=f.client();await teacher('/login',{username:'teacher_b',password});
  await f.enrollStaff(teacher);
  assert.deepEqual((await teacher('/privacy/dashboard')).students,[]);await teacher('/privacy/policies',notice(),403);await teacher('/privacy/verifications',{studentId:one.student.id,parentId:one.parent.id},403);await f.grant(teacher,policy,one.student.id,{},403);
  const two=await f.register('2'),other=f.client();await other('/login',{username:'parent2',password});await f.grant(other,policy,one.student.id,{},403);assert.deepEqual((await other('/privacy/dashboard')).students,[]);
  await f.verify(two);await f.verify(one,{parentId:two.parent.id},409);
  await f.grant(parent,policy,two.student.id,{},403);
  await teacher('/org/parents',{name:'가상 침입',username:'intruder_parent',password},403);
  await f.owner('/org/parents',{name:'가상 미근거 보호자',username:'no_reference',password},409);
  const later=(await f.owner('/org/parents',{name:'가상 나중 보호자',username:'later_parent',password,registrationReference:'TEST-PARENT-ENROLL',childIds:[one.student.id],isOwner:true})).user;
  assert.equal(later.role,'parent');assert.notEqual(later.isOwner,true);assert.equal(later.mustChangePassword,true);assert.deepEqual(later.childIds,[]);
});

test('ordinary teachers see current class consent status without guardian evidence or consent choices',async t=>{
  const f=await fixture(t),{policy,one,verification,parent,student}=await f.prepare();
  const grant=await f.grant(parent,policy,one.student.id,{optional:{test_optional:true}});
  const b=(await f.owner('/org/classes',{name:'가상 이동 반'})).class;
  const staff=async (username,classId)=>{
    await f.owner('/org/teachers',{name:username,username,password,classIds:[classId],...f.proof()});
    const teacher=f.client();
    await teacher('/login',{username,password});
    await f.enrollStaff(teacher);
    return teacher;
  };
  const before=await staff('status_teacher_a',f.classroom.id),after=await staff('status_teacher_b',b.id);
  const dashboard='/privacy/dashboard';
  const summary=consentStatus=>[{id:one.student.id,name:one.student.name,consentStatus}];
  const assertSummary=async(teacher,expected)=>{
    const data=await teacher(dashboard);
    assert.deepEqual(data.students,expected);
    for(const key of ['candidates','consents','verifications','policies'])assert.deepEqual(data[key],[]);
    assert.equal(data.policy.version,policy.version);
    assert.equal(data.policy.reviewReference,undefined);
  };
  await assertSummary(before,summary('granted'));
  await assertSummary(after,[]);
  await student('/login',{username:'student1',password});
  assert.deepEqual((await student(dashboard)).students,[]);
  const ownerView=await f.owner(dashboard);
  assert.equal(ownerView.students[0].registrationReference,'TEST-ENROLL-1');
  assert.equal(ownerView.verifications[0].reference,'TEST-VERIFY-001');
  assert.equal(ownerView.consents[0].optional.test_optional,true);

  const account=(await f.owner('/org/dashboard')).users.find(user=>user.id===one.student.id);
  await f.owner('/org/accounts/'+account.id,{...account,classId:b.id,reason:'가상 학생 전반',...f.proof()});
  await assertSummary(before,[]);
  await assertSummary(after,summary('granted'));
  await f.owner('/privacy/verifications/'+verification.id+'/revoke',{reason:'가상 확인 해제',...f.proof()});
  await assertSummary(after,summary('verification_pending'));
  const moved=(await f.owner('/org/dashboard')).users.find(user=>user.id===one.student.id);
  await f.owner('/org/accounts/'+moved.id,{...moved,studentStatus:'withdrawn',reason:'가상 학생 퇴원',...f.proof()});
  await assertSummary(after,[]);
  const receipt=await parent(dashboard);
  assert.deepEqual(receipt.students,[]);
  assert.equal(receipt.consents[0].id,grant.consentId);
  assert.equal(receipt.consents[0].optional.test_optional,true);
  assert.equal(receipt.consents[0].policy.version,policy.version);
  assert.equal(receipt.consents[0].requestId,undefined);
  assert.equal(receipt.consents[0].fingerprint,undefined);
});

test('consent and notices survive restart; production rejects a synthetic DB',async t=>{
  const dir=await mkdtemp(join(tmpdir(),'readx-consent-'));t.after(()=>rm(dir,{recursive:true,force:true}));const dbPath=join(dir,'test.sqlite');
  const f=await fixture(t,{dbPath}),{policy,one,parent}=await f.prepare();await f.grant(parent,policy,one.student.id);await f.close();
  const service=createExamService({dbPath,timer:false});service.close();const db=new DatabaseSync(dbPath);let state=JSON.parse(db.prepare('SELECT body FROM exam_state WHERE id=1').get().body);assert.equal(state.privacy.consents.length,1);assert.equal(state.privacy.policies[0].contentHash,policy.contentHash);assert.equal(state.privacy.consents[0].optional.test_optional,false);db.close();
  const oldRuntime=process.env.READX_RUNTIME;process.env.READX_RUNTIME='production';try {
    assert.throws(()=>createExamService({dbPath:':memory:',privacyMode:'synthetic',timer:false}),/강제/);
    const syntheticPath=join(dir,'synthetic.sqlite');process.env.READX_RUNTIME='test';const synthetic=await fixture(t,{dbPath:syntheticPath,privacyMode:'synthetic'});await synthetic.close();process.env.READX_RUNTIME='production';assert.throws(()=>createExamService({dbPath:syntheticPath,timer:false}),/검증 DB/);
  }finally{if(oldRuntime===undefined)delete process.env.READX_RUNTIME;else process.env.READX_RUNTIME=oldRuntime;}
});

test('migration retains old guardian links as unverified candidates, never invents consent',()=>{
  const s=newState();s.users=[{id:'t',tenantId:'org',role:'teacher',className:'반',childIds:[]},{id:'s',tenantId:'org',role:'student',className:'반',childIds:[]},{id:'p',tenantId:'org',role:'parent',childIds:['s']}];
  upgradeOrganization(s,randomUUID,Date.now());assert.equal(s.organizations[0].privacyMode,'enforced');assert.equal(s.users[1].consentStatus,'verification_pending');assert.deepEqual(s.users[2].childIds,[]);assert.equal(s.privacy.candidates[0].studentId,'s');assert.deepEqual(s.privacy.consents,[]);
  upgradeOrganization(s,randomUUID,Date.now());assert.equal(s.privacy.candidates.length,1);
});

test('draft keys belong only to the authenticated account, stay outside roster views and rotate after withdrawal or password change',async t=>{
  const f=await fixture(t),{policy,one,parent,student}=await f.prepare(),anonymous=f.client();
  await anonymous('/account/device-key',{},401);await student('/login',{username:'student1',password},401);
  const ownerKey=await f.owner('/account/device-key',{userId:one.student.id});assert.equal(ownerKey.userId,f.setup.user.id);assert.equal(Buffer.from(ownerKey.key,'base64').length,32);
  await anonymous('/logout',{});await anonymous('/logout',{});assert.equal((await anonymous('/session')).user,null);
  assert.equal((await f.owner('/logout',{expectedUserId:one.student.id})).alreadyChanged,true);assert.equal((await f.owner('/session')).user.id,f.setup.user.id);
  assert.equal(JSON.stringify(await f.owner('/org/dashboard')).includes(ownerKey.key),false);assert.equal(JSON.stringify(await f.owner('/session')).includes(ownerKey.key),false);
  await f.grant(parent,policy,one.student.id);await student('/login',{username:'student1',password});const old=await student('/account/device-key',{});assert.equal(old.userId,one.student.id);assert.equal((await student('/account/device-key',{})).keyId,old.keyId);
  const parentKey=await parent('/account/device-key',{userId:one.student.id});assert.equal(parentKey.userId,one.parent.id);assert.notEqual(parentKey.key,old.key);
  await f.withdraw(parent,one.student.id);await student('/account/device-key',{},401);
  await f.grant(parent,policy,one.student.id);await student('/login',{username:'student1',password});const fresh=await student('/account/device-key',{});assert.notEqual(fresh.key,old.key);
  await student('/account/password',{currentPassword:password,newPassword:'Draft-New-Password-2026!'});assert.notEqual((await student('/account/device-key',{})).key,fresh.key);
});

test('another tenant in the same database cannot read or change the first tenant guardian records',async t=>{
  const dir=await mkdtemp(join(tmpdir(),'readx-privacy-tenants-'));let f;t.after(async()=>{await f?.close();await rm(dir,{recursive:true,force:true});});const dbPath=join(dir,'test.sqlite');
  f=await fixture(t,{dbPath});const {policy,one,parent}=await f.prepare();await f.grant(parent,policy,one.student.id);
  const db=new DatabaseSync(dbPath),s=JSON.parse(db.prepare('SELECT body FROM exam_state WHERE id=1').get().body),tenantId=randomUUID();
  const original=s.users.find(v=>v.id===f.setup.user.id),otherOwner={id:randomUUID(),tenantId,username:'other_owner',name:'가상 타기관 원장',password:original.password,role:'teacher',isOwner:true,classIds:[],className:'',childIds:[],active:true,revision:0};s.users.push(otherOwner);s.organizations.push({id:tenantId,name:'가상 별도 기관',privacyMode:'enforced',revision:0,createdAt:f.now()});db.prepare('UPDATE exam_state SET body=? WHERE id=1').run(JSON.stringify(s));db.close();
  const foreign=f.client();await foreign('/login',{username:'other_owner',password});const foreignSecret=await f.enrollStaff(foreign);const data=await foreign('/privacy/dashboard');assert.deepEqual(data.consents,[]);assert.deepEqual(data.verifications,[]);assert.deepEqual(data.students,[]);assert.equal(data.policy,undefined);
  await foreign('/privacy/verifications',{studentId:one.student.id,parentId:one.parent.id,method:'in_person',reference:'forged',reason:'검사',confirmed:true,previousVerificationId:null,...f.proof(foreignSecret)},400);
  const verification=(await f.owner('/privacy/dashboard')).verifications[0];await foreign(`/privacy/verifications/${verification.id}/revoke`,{reason:'타기관 변경 시도',...f.proof(foreignSecret)},404);
  await foreign('/privacy/policies',{...notice(policy.id,'타기관 변경'),...f.proof(foreignSecret)},409);
  assert.deepEqual((await parent('/session')).user.childIds,[one.student.id]);assert.equal((await parent('/privacy/dashboard')).consents.length,1);
});
