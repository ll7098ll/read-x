import { upgradeOrganization, canTeachClass, classForStudents, activeAccount, organizationRoute, assignmentEnrollments, hasAssignmentEnrollment } from './organization.mjs';
import { currentPolicy, publicPolicy, privacyRoute, refreshPrivacy } from './privacy.mjs';
import { exam, allItems, publicForm, transfers } from './g5-01.mjs';
import { pilotForms } from './exam-forms/index.mjs';
import {restrictionIds} from './processing-restrictions.mjs';
import {scoreAttempt,gradingState,examItemRules,planCorrection,correctionImpact} from './exam-grading.mjs';
import {ACCESS_META} from './access-meta.mjs';
import {conditionKey,examConditions,supportPlan} from './exam-support.mjs';
import {canActivateAccount,issueActivationCode,usesActivation} from './account-activation.mjs';
import {CREDENTIAL_REJECTED,RESPONSE_STATUS} from './http-response.mjs';
import {examReleasePreview} from './exam-release-preview.mjs';
import {changeExamSchedule,scheduleLocked,validateScheduleWindow} from './exam-assignment-planning.mjs';
export {scoreAttempt} from './exam-grading.mjs';

const fail = (status, message, code) => { throw Object.assign(new Error(message), { status, code }); };
const credentialRejected = (status,error) => ({[RESPONSE_STATUS]:status,[CREDENTIAL_REJECTED]:true,error});
const safeUser = ({ id, name, username, role, tenantId, className, childIds, isOwner, classId, classIds, active, studentStatus, validUntil, revision, consentStatus, mustChangePassword, restoreCredentialHold, mfa,onboardingPending }) => ({ id, name, username, role, tenantId, className, childIds, isOwner, classId, classIds, active, studentStatus, validUntil, revision, consentStatus, mustChangePassword, restoreCredentialHold:!!restoreCredentialHold, mfaEnabled:!!mfa?.secret,...(onboardingPending?{onboardingPending:true}:{}) });
const text = (value, max = 100) => typeof value === 'string' && value.trim().length <= max ? value.trim() : '';
const reviewReference = value => /^[A-Za-z0-9][A-Za-z0-9._:/-]{2,99}$/.test(text(value));
export const examSessionToken = (cookie,commissioning=false) => (commissioning
  ? /(?:^|;\s*)readx_commissioning=([a-f0-9]{64})(?:;|$)/ : /(?:^|;\s*)readx_exam=([a-f0-9]{64})(?:;|$)/).exec(cookie||'')?.[1];
export function findExamSession(state,token,hash,commissioning=false){
  const session=token&&state.sessions[hash(token)];
  return session&&!!session.commissioning===commissioning?session:undefined;
}
export const newState = () => ({ schema: 1, users: [], sessions: {}, assignments: [], attempts: [], followups: [], audit: [] });
const transferBank = form => form.transfers ?? transfers;
const normalizedReading = value => value.normalize('NFC').trim().replace(/\s+/g, ' ');
const formSummary = form => ({
  id: form.id, version: form.version, grade: form.grade, title: form.title,
  durationSec: form.durationSec, passageCount: form.passages.length,
  count: allItems(form).length, editorialNotice: form.editorialNotice, contentHash:form.contentHash,
  optionCounts: [...new Set(allItems(form).map(item => item.options.length))].sort((a,b)=>a-b)
});

const validChoice=(item,choice)=>choice===null||Number.isInteger(choice)&&choice>=0&&choice<item.options.length;
function applyAnswerChanges(attempt,items,body,at){
  const changes=body.changes;
  if(!Array.isArray(changes)||changes.length>100)fail(400,'답안 저장 요청을 확인해 주세요.');
  for(const change of changes){
    const item=change&&items.get(change.id);
    if(!item||!validChoice(item,change.choice)||!Number.isSafeInteger(change.seq)||change.seq<1)fail(400,'문항·선택지·저장 순서가 올바르지 않습니다.');
  }
  if(body.flags!==undefined&&(!Array.isArray(body.flags)||body.flags.some(id=>!items.has(id))))fail(400,'다시 보기 표시를 확인해 주세요.');
  for(const {id,choice,seq} of changes){
    if(seq<=(attempt.itemSeq[id]||0))continue;
    if(attempt.firstAnswers[id]===undefined&&choice!==null)attempt.firstAnswers[id]=choice;
    attempt.answers[id]=choice;
    attempt.itemSeq[id]=seq;
  }
  if(body.flags!==undefined)attempt.flags=[...new Set(body.flags)];
  attempt.lastSavedAt=at;
}

function verifyExpectedAnswers(items,expected){
  if(!expected||typeof expected!=='object'||Array.isArray(expected)||Object.keys(expected).length!==items.size)
    fail(400,'마지막으로 확인한 답안을 다시 보내 주세요.');
  for(const [id,item] of items)
    if(!Object.hasOwn(expected,id)||!validChoice(item,expected[id]))fail(400,'마지막으로 확인한 문항과 선택지를 다시 확인해 주세요.');
}

export function createExamEngine({ demo = false, allowSetup = true, privacyMode = 'enforced', randomBytes, randomUUID, hash, passwordHash, passwordOK, secureCookie = false, extensionRoute, security, examForms = [exam, ...pilotForms],commissioning=false,requireLegalDocuments=false,requireLearnerActivation=false } = {}) {
  const forms = new Map(examForms.map(form => [form.id, form]));
  const cookieName=commissioning?'readx_commissioning':'readx_exam';
  const findForm = (id, version, contentHash) => {
    const form = forms.get(id);
    if (!form) fail(404, '배정할 수 있는 시험지를 찾을 수 없습니다.');
    if (form.contentHash && (version !== form.version || contentHash !== form.contentHash)) {
      fail(409, '시험지가 변경되었습니다. 시험 목록을 새로고침한 후 다시 확인해 주세요.');
    }
    return form;
  };
  const authUser=(s,u,session,at)=>{const view={...safeUser(u),processingRestricted:restrictionIds(s,at).has(u.id)};return u.restoreCredentialHold||security&&security.status(s,u,session,at).stage!=='full'?{...view,childIds:[],className:'',classId:undefined,classIds:undefined}:view;};
  const releaseDemo = (s, a, at) => {
    if (!demo) return;
    const assignment = s.assignments.find(v => v.id === a.assignmentId);
    assignment.studentPublishedAt ||= at; assignment.closedAt ||= at;
    a.parentPublishedAt ||= at;
  };
  const expire = (s, at) => {
    security?.expire(s,at);
    const blocked=restrictionIds(s,at);
    for (const a of s.attempts) if (!blocked.has(a.studentId)&&a.status === 'in_progress' && a.deadlineAt <= at) {
      a.status = 'auto_submitted'; a.submittedAt = a.deadlineAt;
      releaseDemo(s, a, a.deadlineAt);
    }
    for (const [id, session] of Object.entries(s.sessions)) if (session.expiresAt <= at) delete s.sessions[id];
    if(s.recoveryCodes)s.recoveryCodes=s.recoveryCodes.filter(record=>record.expiresAt>at);
    if(s.noticeReads)s.noticeReads=s.noticeReads.filter(record=>record.expiresAt>at);
    if(s.helpRequests)s.helpRequests=s.helpRequests.filter(record=>record.expiresAt>at);
  };
  const unusedPasswordHash = demo?null:passwordHash(randomBytes(32).toString('hex'));
  const makeUser = (s, values, role, tenantId, className, childIds = [],onboardingPending=false) => {
    const name = text(values.name, 40), username = text(values.username, 40).toLowerCase(), password = values.password;
    if (!name || !/^[a-z0-9._-]{3,40}$/.test(username))fail(400,'이름과 영문·숫자 아이디(3~40자)를 확인해 주세요.');
    if (!onboardingPending&&(typeof password !== 'string' || password.length < 10 || password.length > 128))fail(400,'비밀번호는 10~128자여야 합니다.');
    if (s.users.some(u => u.username === username)) fail(409, '이미 사용 중인 아이디입니다.');
    const user = { id: randomUUID(), name, username, role, tenantId, className, childIds, active: true, revision: 0,
      ...(onboardingPending?{onboardingPending:true}:{password:passwordHash(password)}) };
    s.users.push(user); return user;
  };
  const tokenForCode=()=>randomBytes(32).toString('hex');
  const issueSession = (s, user, res, at, proof) => {
    const options=security?.options(s,user,at,proof)||{expiresAt:at+12*3600000};
    // An incomplete second factor cannot terminate a previously verified session.
    // Once login is complete, retain the single-device editing policy.
    for (const [id, session] of Object.entries(s.sessions)) if (session.userId===user.id&&!!session.commissioning===commissioning&&(!options.mfaPending||session.mfaPending&&!Number.isFinite(session.recoveryVerifiedAt))) delete s.sessions[id];
    const token = randomBytes(32).toString('hex'),issued={userId:user.id,...options,...(commissioning?{commissioning:true}:{})};s.sessions[hash(token)] = issued;
    res.setHeader('Set-Cookie', `${cookieName}=${token}; Path=/api/exam; HttpOnly; SameSite=Strict; Max-Age=${Math.floor((options.expiresAt-at)/1000)}${secureCookie ? '; Secure' : ''}`);
    return issued;
  };
  const canRead = (u, a, s) => u.tenantId === a.tenantId && (u.role === 'teacher' && (demo || canTeachClass(u, a.classId)) || u.role === 'student' && u.id === a.studentId || u.role === 'parent' && u.childIds.includes(a.studentId) && a.parentPublishedAt && s.assignments.some(v => v.id === a.assignmentId && v.studentPublishedAt));
  const assignmentView = (a, viewer) => ({ id: a.id, title: a.title, formId: a.form.id, formVersion: a.form.version, count: allItems(a.form).length,
    grade:a.form.grade, passageCount:a.form.passages.length, optionCounts:formSummary(a.form).optionCounts,
    hasIllustration:a.form.passages.some(p=>!!p.illustration),
    classId:viewer?.role==='teacher'?a.classId:undefined,
    scheduleRevision:a.scheduleRevision??0,
    ...(viewer?.role==='teacher'?{formHash:a.form.contentHash,cancelledAt:a.cancelledAt}:{}),
    support: viewer?.role === 'student' ? supportPlan(a.examSupports?.[viewer.id]) : undefined,
    supportPlans: viewer?.role === 'teacher' ? a.studentIds.flatMap(studentId=>{
      const plan=a.examSupports?.[studentId];
      return plan ? [{studentId,...supportPlan(plan),...(viewer.isOwner?{revision:plan.revision,reference:plan.reference}: {})}] : [];
    }) : undefined,
    gradingVersion: !viewer || viewer.role === 'teacher' || a.studentPublishedAt ? a.gradingRevisions?.at(-1)?.version ?? 1 : undefined,
    durationSec: a.form.durationSec, opensAt: a.opensAt, closesAt: a.closesAt, studentIds: !viewer || viewer.role === 'teacher' ? a.studentIds : a.studentIds.filter(id => viewer.role === 'student' ? id === viewer.id : viewer.childIds.includes(id)), studentPublishedAt: a.studentPublishedAt, publicationVersion: !viewer || viewer.role === 'teacher' ? a.publicationVersion ?? 0 : undefined, closedAt: a.closedAt });
  const attemptView = a => ({ id: a.id, assignmentId: a.assignmentId, studentId: a.studentId, status: a.status, startedAt: a.startedAt,
    deadlineAt: a.deadlineAt, submittedAt: a.submittedAt, answered: Object.values(a.answers).filter(v => v !== null).length,
    lastSavedAt: a.lastSavedAt, parentPublishedAt: a.parentPublishedAt, conditions:examConditions(a),
    readingReviewRevision:a.examSupport?.readAloud?(a.examSupport.readingRevision??0):undefined });
  const guardianReviewState = (attempt, assignment) => hash(JSON.stringify([
    attempt.id, attempt.guardianReviewRevision ?? 0, attempt.parentPublishedAt ?? null,
    assignment.publicationVersion ?? 0, assignment.gradingRevisions?.at(-1)?.version ?? 1
  ]));
  const followupMaterial = (s, f) => {
    const attempt = s.attempts.find(a => a.id === f.attemptId);
    const assignment = attempt && s.assignments.find(a => a.id === attempt.assignmentId);
    const material = assignment && transferBank(assignment.form).find(t => t.id === f.transferId);
    if (!material) fail(409, '배정 당시의 보충학습 자료를 확인할 수 없습니다.');
    return material;
  };
  const followupView = (s, f, u) => {
    const t = followupMaterial(s, f);
    const assignment = s.assignments.find(a=>a.id===s.attempts.find(r=>r.id===f.attemptId)?.assignmentId);
    const excluded = gradingState(assignment.gradingRevisions).overrides.get(f.questionId)?.kind === 'void';
    return { id: f.id, attemptId: f.attemptId, studentId: f.studentId, questionId: f.questionId, goal: f.goal, assignedAt: f.assignedAt,
      excluded, reviewedAt: f.reviewedAt, completedAt: f.completedAt, reflection: f.reflection, result: f.completedAt ? { choice: f.choice, evidence: f.evidence, correct: f.correct, answer: t.answer, explanation: t.explanation, expectedEvidence: t.evidence } : null,
      transfer: f.reviewedAt || u.role === 'teacher' ? { id: t.id, title: t.title, text: t.text, prompt: t.prompt, options: t.options, ...(t.table ? { table: t.table } : {}) } : undefined, fresh: f.fresh, teacherReview: f.teacherReview };
  };
  // 체험에서는 학년마다 첫 회차를 하나씩 미리 배정한다. 나머지 회차는 체험 선생님 화면에서 배정해 볼 수 있다.
  const demoForms = [...forms.values()].filter((form, i, all) => all.findIndex(other => other.grade === form.grade) === i).sort((a, b) => a.grade - b.grade);
  const demoAssignments = (s, guest, at) => {
    const people = s.users.filter(u => u.tenantId === guest.tenantId);
    // 학년별 시험지가 생기기 전에 만든 체험 기록에는 초5 1회만 배정되어 있다.
    guest.demoForms ??= s.assignments.some(a => a.tenantId === guest.tenantId) ? [exam.id] : [];
    for (const form of demoForms) {
      if (guest.demoForms.includes(form.id)) continue;
      s.assignments.push({ id: randomUUID(), tenantId: guest.tenantId, createdBy: people.find(u => u.role === 'teacher').id,
        title: `초${form.grade} 1회차 · 모의고사 체험`, form: structuredClone(form),
        studentIds: [people.find(u => u.role === 'student').id], opensAt: at - 60000, closesAt: at + 90 * 86400000, createdAt: at });
      guest.demoForms.push(form.id);
    }
  };
  const demoUser = (s, req, res, path, method, at) => {
    const role = req.headers['x-readx-demo-role'] || 'student';
    if (!['student', 'teacher', 'parent'].includes(role)) fail(400, '체험할 화면을 선택해 주세요.');
    const token = /(?:^|;\s*)readx_exam_demo=([a-f0-9]{64})(?:;|$)/.exec(req.headers.cookie || '')?.[1];
    let guest = token && s.sessions[hash(token)];
    if (!guest) {
      if (path !== '/session' || method !== 'GET') fail(401, '체험 연결이 만료되었습니다. 화면을 새로고침해 주세요.');
      const tenantId = randomUUID(), studentId = randomUUID();
      for (const [r, name] of [['student', '체험 학생'], ['teacher', '체험 선생님'], ['parent', '체험 보호자']]) {
        s.users.push({ id: r === 'student' ? studentId : randomUUID(), role: r, name, username: '', tenantId, className: '리드엑스 체험반', childIds: r === 'parent' ? [studentId] : [] });
      }
      const next = randomBytes(32).toString('hex'); guest = { tenantId, expiresAt: at + 30 * 86400000 };
      s.sessions[hash(next)] = guest;
      res.setHeader('Set-Cookie', `readx_exam_demo=${next}; Path=/api/exam-demo; HttpOnly; SameSite=Strict; Max-Age=2592000${secureCookie ? '; Secure' : ''}`);
    }
    demoAssignments(s, guest, at);
    return s.users.find(u => u.tenantId === guest.tenantId && u.role === role);
  };
  const route = (s, req, res, body, at) => {
    const url = new URL(req.url, 'http://localhost');
    const path = url.pathname.replace(demo ? /^\/api\/exam-demo/ : /^\/api\/exam/, '') || '/';
    const method = req.method;
    if (!demo) upgradeOrganization(s, randomUUID, at, privacyMode);
    const token = examSessionToken(req.headers.cookie,commissioning);
    const session = findExamSession(s,token,hash,commissioning);
    const u = demo ? demoUser(s, req, res, path, method, at) : session && s.users.find(u => u.id === session.userId && activeAccount(u, at));
    const teacher = () => { if (!u || u.role !== 'teacher') fail(403, '교사 권한이 필요합니다.'); };
    if (path === '/session' && method === 'GET') return { user: u ? authUser(s,u,session,at) : null, setupRequired: !demo && allowSetup && !s.users.length, demo, serverNow: at, ...(commissioning?{commissioning:true}:{}), ...(u&&security?{auth:security.status(s,u,session,at)}:{}) };
    if (!demo && path === '/privacy/notice' && method === 'GET') return { policies: s.organizations.map(o=>publicPolicy(currentPolicy(s,o.id))).filter(Boolean) };
    if (demo && ['/setup', '/login', '/logout', '/roster','/activate'].includes(path)) fail(404, '계정 없이 이용하는 체험 화면입니다.');
    if (demo && path === '/demo/new' && method === 'POST') {
      if (u.role !== 'student') fail(403, '학생 화면에서 새 응시를 시작해 주세요.');
      const available = s.assignments.find(a => a.tenantId === u.tenantId && !a.closedAt && a.opensAt <= at && a.closesAt > at);
      return { assignment: assignmentView(available || demoAssignment(s, u.tenantId, at)) };
    }
    if (path === '/setup' && method === 'POST') {
      if (!allowSetup || s.users.length) fail(409, '초기 설정이 이미 완료되었거나 허용되지 않습니다.');
      if (!['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress)) fail(403, '초기 교사 계정은 서버 컴퓨터에서 만들어 주세요.');
      let setupHost;try{setupHost=new URL('http://'+(req.headers.host||'')).hostname;}catch{fail(403,'초기 설정 주소를 확인해 주세요.');}
      if(!['localhost','127.0.0.1','[::1]'].includes(setupHost))fail(403,'초기 설정은 서버 컴퓨터의 localhost 주소에서 진행해 주세요.');
      const user = makeUser(s, body, 'teacher', randomUUID(), text(body.className, 60) || '초5 우리 반');
      user.isOwner = true; upgradeOrganization(s, randomUUID, at, privacyMode);
      const issued=issueSession(s, user, res, at); return { user: authUser(s,user,issued,at),...(security?{auth:security.status(s,user,issued,at)}:{}) };
    }
    if (path === '/login' && method === 'POST') {
      const username = text(body.username, 40).toLowerCase();
      const user = s.users.find(u => u.username === username);
      const eligible=activeAccount(user,at)&&!user.onboardingPending;
      const matched=passwordOK(body.password,eligible?user.password??unusedPasswordHash:unusedPasswordHash);
      if(!eligible||!user.password||!matched)return credentialRejected(401,'아이디 또는 비밀번호를 확인해 주세요.');
      if(session&&session.userId!==user.id)delete s.sessions[hash(token)];
      const issued=issueSession(s, user, res, at); return { user: authUser(s,user,issued,at),...(security?{auth:security.status(s,user,issued,at)}:{}) };
    }
    if (!demo && ['/recover','/activate'].includes(path) && method === 'POST') {
      const activation=path==='/activate';
      const username = text(body.username, 40).toLowerCase();
      const account = s.users.find(v => v.username === username);
      const recovery = account && s.recoveryCodes.find(r => r.userId === account.id && r.expiresAt > at && (r.purpose==='activation')===activation);
      const eligible=activation?account?.onboardingPending&&canActivateAccount(s,account,at):!account?.onboardingPending||account?.restoreCredentialHold;
      if (!eligible||!recovery || typeof body.code !== 'string' || body.code.length > 128 || recovery.hash !== hash(body.code.trim())) {
        return credentialRejected(400,activation?'첫 비밀번호 설정 코드와 아이디를 확인해 주세요.':'복구 코드와 아이디를 확인해 주세요.');
      }
      if (typeof body.newPassword !== 'string' || body.newPassword.length < 10 || body.newPassword.length > 128) fail(400,'새 비밀번호는 10~128자여야 합니다.');
      if(account.restoreCredentialHold&&recovery.restoreVerified!==true)fail(400,'복원 후 본인·현재 권한을 확인한 새 복구 코드가 필요합니다.');
      if(account.restoreCredentialHold&&passwordOK(body.newPassword,account.password))fail(400,'복원 전 비밀번호와 다른 새 비밀번호를 선택해 주세요.');
      const restored=!!account.restoreCredentialHold;delete account.restoreCredentialHold;delete account.onboardingPending;
      if(restored||activation)account.mustChangePassword=false;
      account.password = passwordHash(body.newPassword); account.revision++;
      delete account.deviceDraftKey;delete account.pendingMfa;
      if (!restored&&!activation&&account.role==='parent'&&s.organizations.find(o=>o.id===account.tenantId).privacyMode!=='synthetic')account.mustChangePassword=true;
      s.recoveryCodes = s.recoveryCodes.filter(r => r.userId !== account.id);
      s.mfaRecoveries=(s.mfaRecoveries||[]).filter(r=>r.userId!==account.id);
      for (const [id, session] of Object.entries(s.sessions)) if (session.userId === account.id) delete s.sessions[id];
      s.audit.push({at, actor: account.id,tenantId:account.tenantId,subjectId:account.id,action:activation?'account.activated':'account.recovered'}); return {ok:true};
    }
    if (!demo && path === '/logout' && method === 'POST') {
      if(body.expectedUserId && u && body.expectedUserId!==u.id)return {ok:true,alreadyChanged:true};
      if(session)delete s.sessions[hash(token)];
      res.setHeader('Set-Cookie',`${cookieName}=; Path=/api/exam; HttpOnly; SameSite=Strict; Max-Age=0${secureCookie?'; Secure':''}`);return {ok:true};
    }
    if (!u) fail(401, '로그인이 필요합니다. 다른 기기에 로그인했다면 다시 로그인해 주세요.');
    if(u.restoreCredentialHold&&!path.startsWith('/auth/mfa/'))throw Object.assign(Error('백업 복원 후 본인·현재 권한 확인과 새 복구 코드로 비밀번호 재설정이 필요합니다.'),{status:403,code:'RESTORE_CREDENTIALS_REQUIRED'});
    if(security&&path.startsWith('/auth/mfa/'))return security.route({s,u,session,sessionKey:hash(token),path,method,body,at,res,issueSession,passwordOK});
    if(security&&path==='/account/password'&&method==='POST'&&u.mustChangePassword&&security.status(s,u,session,at).stage==='enroll')return security.changePassword({s,u,body,at,res,issueSession,passwordOK,passwordHash});
    if(security){const denied=security.guard(s,u,session,at);if(denied)return denied;}
    if(security&&path==='/account/password'&&method==='POST')return security.changePassword({s,u,body,at,res,issueSession,passwordOK,passwordHash});
    if(security&&method==='POST'&&security.needsStepUp(s,u,path,body)){const denied=security.stepUp({s,u,body,at,passwordOK});if(denied)return denied;}
    if(commissioning&&path==='/commission/status'&&method==='GET'){
      if(u.role!=='teacher'||!u.isOwner)fail(403,'첫 운영자 설정 권한이 필요합니다.');
      const policy=currentPolicy(s,u.tenantId);
      return {policyVersion:policy?.version??null,policySha256:policy?.contentHash??null,
        forms:[...forms.values()].map(({id,grade,title,version,contentHash})=>({id,grade,title,version,contentHash}))};
    }
    if (!demo && path === '/account/device-key' && method === 'POST') {
      if (!u.deviceDraftKey) { u.deviceDraftKey={id:randomUUID(),key:randomBytes(32).toString('base64'),createdAt:at};s.audit.push({at,actor:u.id,action:'device.key.create'}); }
      return {userId:u.id,keyId:u.deviceDraftKey.id,key:u.deviceDraftKey.key};
    }
    if (!demo && extensionRoute && (path==='/privacy/sms'||path.startsWith('/privacy/sms/')))return extensionRoute({user:u,state:s,path,method,body,query:url.searchParams,at});
    if (!demo && path.startsWith('/privacy/')) return privacyRoute({s,u,path,method,body,at,uuid:randomUUID,hash,requireLegalDocuments});
    if (!demo && (path.startsWith('/org/') || path === '/account/password')) return organizationRoute({s,u,path,method,body,at,uuid:randomUUID,makeUser,safeUser,passwordHash,passwordOK,issueSession:(...args)=>issueSession(...args,{verified:security?.isVerified(s,u,session,at)}),hash,token:tokenForCode,res,requireLearnerActivation});
    if (extensionRoute && (path.startsWith('/learning/') || path.startsWith('/overview')||path.startsWith('/audit/')||path.startsWith('/rights/')||path.startsWith('/ops/')||path.startsWith('/assistance/')||path.startsWith('/tuition/')||['/notifications','/notifications/read','/review-queue','/tuition'].includes(path))) {
      return extensionRoute({user:u,state:s,path,method,body,query:url.searchParams,at});
    }
    if (path === '/dashboard' && method === 'GET') {
      const tenantAttempts=s.attempts.filter(a=>a.tenantId===u.tenantId);
      const startedStudents=new Set(tenantAttempts.map(a=>a.assignmentId+':'+a.studentId));
      const learners=new Map(s.users.filter(v=>v.tenantId===u.tenantId&&v.role==='student').map(v=>[v.id,v]));
      const assignments=s.assignments.flatMap(a=>{
        if(a.tenantId!==u.tenantId)return [];
        if(u.role==='teacher')return demo||canTeachClass(u,a.classId)?[a]:[];
        if(a.cancelledAt)return [];
        const studentIds=a.studentIds.filter(id=>(u.role==='student'?id===u.id:u.childIds.includes(id))&&
          (demo||startedStudents.has(a.id+':'+id)||hasAssignmentEnrollment(s,a,learners.get(id))));
        return studentIds.length?[{...a,studentIds}]:[];
      });
      const attempts = s.attempts.filter(a => canRead(u, a, s));
      const historicalIds=new Set(assignments.flatMap(a=>a.studentIds));
      const users = s.users.filter(v => v.tenantId === u.tenantId && (u.role === 'teacher' && (demo || u.isOwner || v.id === u.id || v.role === 'student' && (canTeachClass(u,v.classId)||historicalIds.has(v.id)) || v.role === 'parent' && v.childIds.some(id=>s.users.some(st=>st.id===id&&canTeachClass(u,st.classId)))) || v.id === u.id || u.role === 'parent' && u.childIds.includes(v.id)));
      const started=new Set(tenantAttempts.map(a=>a.assignmentId));
      return { user: safeUser(u), serverNow: at, classes: demo ? [] : s.classes.filter(c=>c.tenantId===u.tenantId&&u.role==='teacher'&&canTeachClass(u,c.id)), users: users.map(v=>({...safeUser(v),...(!demo && u.role==='teacher' && !u.isOwner && v.role==='student' && !canTeachClass(u,v.classId)?{username:'',classId:undefined,className:'이전 반',active:false,studentStatus:'transferred',validUntil:undefined}:{}),childIds:v.childIds.filter(id=>u.role!=='teacher'||u.isOwner||users.some(st=>st.id===id&&st.role==='student'))})), assignments: assignments.map(a => ({
        ...assignmentView(a,u),...(u.role==='teacher'?{canChangeSchedule:!demo&&!scheduleLocked(a,started.has(a.id)),
          endedEnrollmentStudentIds:demo?[]:a.studentIds.filter(id=>!startedStudents.has(a.id+':'+id)&&!hasAssignmentEnrollment(s,a,learners.get(id)))}:{})
      })), attempts: attempts.map(attemptView),
        followups: s.followups.filter(f => attempts.some(a => a.id === f.attemptId && (u.role !== 'student' || assignments.some(v => v.id === a.assignmentId && v.studentPublishedAt)))).map(f => followupView(s, f, u)),
        ...(u.role === 'teacher' ? { forms: [...forms.values()].map(formSummary) } : {}),
        form: formSummary(exam) };
    }
    if (path === '/roster' && method === 'POST') {
      teacher();
      const classId = body.classId || u.classIds?.[0];
      const classroom = s.classes?.find(c=>c.id===classId&&c.tenantId===u.tenantId&&c.active);
      if (!demo && (!classroom || !canTeachClass(u,classId))) fail(403,'담당하는 운영 중인 반을 선택해 주세요.');
      const enforced = !demo && s.organizations.find(o=>o.id===u.tenantId).privacyMode !== 'synthetic';
      if (enforced && (!currentPolicy(s,u.tenantId) || !text(body.registrationReference,300))) fail(409,'운영자가 개인정보 안내문과 사전 등록 근거를 검토·게시한 뒤, 학생 등록 근거의 문서 참조를 입력해 주세요.');
      const invited=usesActivation(body,requireLearnerActivation);
      const student = makeUser(s, body.student || {}, 'student', u.tenantId, classroom?.name || u.className,[],invited);
      student.classId=classId; student.studentStatus='enrolled';
      if (!demo) s.enrollments.push({id:randomUUID(),tenantId:u.tenantId,studentId:student.id,classId,startedAt:at,actor:u.id});
      const parent = body.parent ? makeUser(s, body.parent, 'parent', u.tenantId, classroom?.name || u.className, enforced ? [] : [student.id],invited) : null;
      if (enforced) {
        student.registrationReference = body.registrationReference.trim(); student.registrationAt = at;
        if (parent) { parent.mustChangePassword = !invited; s.privacy.candidates.push({id:randomUUID(),tenantId:u.tenantId,studentId:student.id,parentId:parent.id,at,actor:u.id}); }
        refreshPrivacy(s,at);
      }
      s.audit.push({ at, actor: u.id, action: 'roster.create', studentId: student.id });
      const result={student:safeUser(student),parent:parent?safeUser(parent):null};
      if(invited)result.invites=[student,parent].filter(Boolean).map(user=>issueActivationCode({state:s,user,actor:u,at,token:tokenForCode,hash}));
      return result;
    }
    if ((path === '/form' || /^\/forms\/[a-z0-9_-]+$/.test(path)) && method === 'GET') {
      teacher();
      const form = forms.get(path === '/form' ? exam.id : path.slice('/forms/'.length));
      if (!form) fail(404, '배정할 수 있는 시험지를 찾을 수 없습니다.');
      return { form };
    }
    if (path === '/assignments' && method === 'POST') {
      teacher();
      const ids = [...new Set(Array.isArray(body.studentIds) ? body.studentIds : [])];
      const opensAt = Number(body.opensAt), closesAt = Number(body.closesAt);
      const classId = demo ? undefined : classForStudents(s,u,ids,body.classId,at);
      if (!ids.length || ids.some(id => !s.users.some(v => v.id === id && v.tenantId === u.tenantId && v.role === 'student'))) fail(400, '담당 반의 학생을 선택해 주세요.');
      validateScheduleWindow(opensAt,closesAt,at);
      if (body.formId != null && typeof body.formId !== 'string') fail(400, '시험지를 선택해 주세요.');
      const form = findForm(body.formId ?? exam.id, body.formVersion, body.formHash);
      const a = { id: randomUUID(), tenantId: u.tenantId, classId, createdBy: u.id, title: text(body.title, 100) || form.title, form: structuredClone(form), studentIds: ids, opensAt, closesAt, createdAt: at,
        ...(!demo?{enrollmentIds:assignmentEnrollments(s,u.tenantId,ids)}:{}) };
      s.assignments.push(a);
      s.audit.push({ at, actor: u.id, action: 'assignment.create', assignmentId:a.id, formId:form.id, formVersion:form.version, formHash:form.contentHash });
      return { assignment: assignmentView(a) };
    }
    const am = /^\/assignments\/([^/]+)\/(start|release|withdraw-results|statistics|grading|grading-preview|exam-support|reschedule|cancel)$/.exec(path);
    if (am) {
      const a = s.assignments.find(a => a.id === am[1] && a.tenantId === u.tenantId);
      if (!a || (u.role === 'teacher' && !demo && !canTeachClass(u,a.classId))) fail(404, '배정된 시험을 찾을 수 없습니다.');
      if (am[2] === 'start' && method === 'POST') {
        if (u.role !== 'student') fail(403, '배정받은 학생만 응시할 수 있습니다.');
        if (!a.studentIds.includes(u.id)) fail(403, '배정받은 학생만 응시할 수 있습니다.', 'EXAM_ASSIGNMENT_REMOVED');
        const old = s.attempts.find(v => v.assignmentId === a.id && v.studentId === u.id);
        if (old) return { attempt: attemptView(old) };
        if(!demo&&!hasAssignmentEnrollment(s,a,u))fail(403,'이전 재원 기간의 시험은 지금 시작할 수 없습니다.','EXAM_ASSIGNMENT_REMOVED');
        if(a.cancelledAt)fail(409,'선생님이 배정을 취소한 회차입니다.', 'EXAM_SCHEDULE_CHANGED');
        if((body.scheduleRevision??0)!==(a.scheduleRevision??0))fail(409,'시험 배정이 변경되었습니다. 최신 일정과 응시 안내를 다시 확인해 주세요.', 'EXAM_SCHEDULE_CHANGED');
        if (at < a.opensAt || at >= a.closesAt || a.closedAt) fail(409, '현재 응시 가능한 시간이 아닙니다.');
        const support=supportPlan(a.examSupports?.[u.id]);
        const deadlineAt=Math.min(a.closesAt,at+(a.form.durationSec+support.extraMinutes*60)*1000);
        const attempt = { id: randomUUID(), assignmentId: a.id, classId:a.classId, tenantId: u.tenantId, studentId: u.id,
          startedAt:at,deadlineAt,examSupport:{...support,timeLimitSec:Math.ceil((deadlineAt-at)/1000)},
          status:'in_progress',answers:{},firstAnswers:{},itemSeq:{},flags:[],lastSavedAt:at };
        a.hasStarted=true;
        s.attempts.push(attempt); return { attempt: attemptView(attempt) };
      }
      teacher();
      if(['reschedule','cancel'].includes(am[2])){
        if(demo||method!=='POST')fail(405,'계정 서버의 시험 배정에서 변경해 주세요.');
        const meta=changeExamSchedule({state:s,user:u,assignment:a,body,cancel:am[2]==='cancel',at,findForm,hash});
        return {assignment:assignmentView(a,u),...meta};
      }
      if(a.cancelledAt)fail(409,'취소한 회차입니다.');
      if (am[2] === 'exam-support' && method === 'POST') {
        if (demo || !u.isOwner) fail(403,'학원 운영자가 응시 지원을 승인합니다.');
        if((body.scheduleRevision??0)!==(a.scheduleRevision??0))fail(409,'변경된 배정과 시험지를 확인한 뒤 지원 조건을 승인해 주세요.');
        const {studentId,extraMinutes,readAloud,revision}=body;
        if (!a.studentIds.includes(studentId)) fail(404,'해당 회차에 배정된 학생이 아닙니다.');
        classForStudents(s,u,[studentId],a.classId,at);
        if(!hasAssignmentEnrollment(s,a,s.users.find(v=>v.id===studentId&&v.tenantId===u.tenantId))){
          fail(409,'현재 재원 기간의 시험으로 다시 배정한 뒤 응시 지원을 승인해 주세요.');
        }
        if (a.closedAt || a.closesAt<=at || s.attempts.some(v=>v.assignmentId===a.id&&v.studentId===studentId)) {
          fail(409,'응시 시작 또는 회차 마감 전에 지원 조건을 승인해 주세요.');
        }
        const previous=a.examSupports?.[studentId];
        if (revision!==(previous?.revision??0)) fail(409,'현재 응시 지원 조건을 다시 확인해 주세요.');
        if (!Number.isInteger(extraMinutes)||extraMinutes<0||extraMinutes>120||typeof readAloud!=='boolean'||
          !reviewReference(body.reference)||body.confirmed!==true) fail(400,'추가 시간과 읽기 지원, 검토 문서 번호를 확인해 주세요.');
        const denied=security?.confirmAccount({s,u,body,at,passwordOK});
        if (denied)return denied;
        const reference=body.reference.trim();
        a.examSupports??={};
        a.examSupports[studentId]={extraMinutes,readAloud,reference,revision:revision+1,approvedAt:at};
        s.audit.push({at,tenantId:a.tenantId,actor:u.id,assignmentId:a.id,action:'exam.support.approved'});
        return {studentId,revision:revision+1,[ACCESS_META]:{subjects:[studentId],review:{reference,revision:revision+1}}};
      }
      const submitted = () => {
        const blocked = restrictionIds(s,at);
        return s.attempts.filter(v => v.assignmentId === a.id && v.status !== 'in_progress' && !blocked.has(v.studentId));
      };
      if (['grading','grading-preview','withdraw-results'].includes(am[2])) {
        if (demo || !u.isOwner) fail(403,'채점 정정과 학생 결과 공개 회수는 학원 운영자가 진행합니다.');
        if (am[2] === 'grading' && method === 'GET') {
          const grading = gradingState(a.gradingRevisions);
          return {
            version:grading.version, ready:!!a.closedAt || at >= a.closesAt,
            rows:examItemRules(a.form,grading).map(({item,accepted,excluded,correction}) => ({
              id:item.id,number:item.number,prompt:item.prompt,options:item.options,originalAnswer:item.answer,
              accepted,excluded,correction
            })),
            history:(a.gradingRevisions ?? []).map(({version,at,notice,reference,changes})=>({version,at,notice,reference,changes}))
          };
        }
        if (method !== 'POST') fail(405,'작업 요청 방식을 확인해 주세요.');
        if (am[2] === 'withdraw-results') {
          const reference = text(body.reference,100);
          if (!/^[A-Za-z0-9][A-Za-z0-9._:/-]{2,99}$/.test(reference) || body.confirmed !== true) {
            fail(400,'공개 회수의 검토 문서 번호를 입력하고 확인해 주세요.');
          }
          if (!a.studentPublishedAt || body.publishedAt !== a.studentPublishedAt || body.publicationVersion !== (a.publicationVersion ?? 0)) {
            fail(409,'현재 공개 상태가 바뀌었습니다. 최신 상태를 확인해 주세요.');
          }
          const denied = security?.confirmAccount({s,u,body,at,passwordOK});
          if (denied) return denied;
          const publishedAt = a.studentPublishedAt;
          delete a.studentPublishedAt;
          delete a.studentPublishedGradingVersion;
          a.publicationVersion = (a.publicationVersion ?? 0) + 1;
          let guardianGrants = 0;
          for (const attempt of s.attempts.filter(v=>v.assignmentId === a.id && v.parentPublishedAt)) {
            delete attempt.parentPublishedAt;
            delete attempt.parentPublishedGradingVersion;
            guardianGrants++;
          }
          s.audit.push({at,actor:u.id,action:'assignment.results-withdrawn',assignmentId:a.id,publishedAt,guardianGrants,reference});
          return {assignment:assignmentView(a,u),[ACCESS_META]:{review:{reference,guardianGrants}}};
        }
        if (!a.closedAt && at < a.closesAt) fail(409,'응시가 마감된 회차의 채점 기준을 정정할 수 있습니다.');
        const correction = planCorrection(a,body);
        const impact = correctionImpact(a,correction,submitted());
        const previewHash = hash(JSON.stringify([a.id,a.scheduleRevision??0,correction,impact]));
        if (am[2] === 'grading-preview') return {version:correction.version,impact,previewHash};
        if (body.confirmed !== true || body.previewHash !== previewHash) fail(409,'최신 정정 미리보기를 확인한 뒤 적용해 주세요.');
        const denied = security?.confirmAccount({s,u,body,at,passwordOK});
        if (denied) return denied;
        a.gradingRevisions ??= [];
        a.gradingRevisions.push({...correction,at,actorId:u.id});
        s.audit.push({at,actor:u.id,action:'assignment.grading.corrected',assignmentId:a.id,version:correction.version,reference:correction.reference});
        return {version:correction.version,impact,[ACCESS_META]:{review:{reference:correction.reference,gradingVersion:correction.version,items:correction.changes.length}}};
      }
      if (am[2] === 'release' && method === 'POST') {
        if(!Object.hasOwn(body,'reviewQueueHash')&&(body.scheduleRevision??0)!==(a.scheduleRevision??0)){
          fail(409,'변경된 시험 배정을 확인한 뒤 결과를 공개해 주세요.', 'EXAM_SCHEDULE_CHANGED');
        }
        if(Object.hasOwn(body,'reviewQueueHash')&&body.reviewQueueHash!==examReleasePreview(s,a,at,hash).hash){
          fail(409,'응시 또는 공개 상태가 바뀌었습니다. 검토 목록을 새로 불러와 주세요.');
        }
        if(!Object.hasOwn(body,'reviewQueueHash')&&((body.publicationVersion??0)!==(a.publicationVersion??0)||
          Object.hasOwn(body,'gradingVersion')&&body.gradingVersion!==(a.gradingRevisions?.at(-1)?.version??1))){
          fail(409,'공개 상태나 채점 기준이 바뀌었습니다. 최신 내용을 확인한 뒤 학생 결과를 공개해 주세요.', 'EXAM_PUBLICATION_CHANGED');
        }
        if (s.attempts.some(v => v.assignmentId === a.id && !restrictionIds(s,at).has(v.studentId)&&v.status === 'in_progress')) fail(409, '응시 중인 학생이 있습니다. 제출 또는 마감 후 공개해 주세요.');
        a.closedAt ||= at;
        if (!a.studentPublishedAt) {
          a.studentPublishedAt = at;
          a.studentPublishedGradingVersion = a.gradingRevisions?.at(-1)?.version ?? 1;
          a.publicationVersion = (a.publicationVersion ?? 0) + 1;
        }
        s.audit.push({ at, actor: u.id, action: 'assignment.release', assignmentId: a.id }); return { assignment: assignmentView(a) };
      }
      if (am[2] === 'statistics' && method === 'GET') {
        const all=submitted(), grouped=new Map(), grading=gradingState(a.gradingRevisions);
        for (const attempt of all) {
          const conditions=examConditions(attempt), key=conditionKey(conditions);
          if (!grouped.has(key)) grouped.set(key,{conditions,attempts:[]});
          grouped.get(key).attempts.push(attempt);
        }
        const groups=[...grouped].map(([key,group])=>({key,conditions:group.conditions,count:group.attempts.length}));
        const key=url.searchParams.get('condition')??groups[0]?.key??null;
        if (key!==null&&!grouped.has(key)) fail(409,'응시 조건이 바뀌었습니다. 회차 통계를 다시 열어 주세요.');
        const attempts = grouped.get(key)?.attempts??[];
        return { count: attempts.length, totalSubmitted:all.length, groups, condition:key, assignedCount:a.studentIds.length, version:grading.version,
          rows: examItemRules(a.form,grading).map(({item:q,accepted,excluded}) => ({ id: q.id, number: q.number, prompt: q.prompt, goal: q.goal,
            answer:accepted[0] ?? null, acceptedAnswers:accepted, excluded,
            correct: excluded ? null : attempts.filter(v => accepted.includes(v.answers[q.id])).length,
            choices: q.options.map((label, i) => ({ label, count: attempts.filter(v => v.answers[q.id] === i).length, studentIds: attempts.filter(v => v.answers[q.id] === i).map(v => v.studentId) })),
            unanswered: attempts.filter(v => v.answers[q.id] == null).map(v => v.studentId) })) };
      }
    }
    const match = /^\/attempts\/([^/]+)(?:\/(answers|submit|review|followups|print|exam-support))?$/.exec(path);
    if (match) {
      const a = s.attempts.find(a => a.id === match[1]);
      if (!a || !canRead(u, a, s)) fail(404, '조회할 수 있는 응시 기록이 없습니다.');
      const assignment = s.assignments.find(v => v.id === a.assignmentId);
      const own = () => { if (u.role !== 'student' || u.id !== a.studentId) fail(403, '응시한 학생만 답안을 제출할 수 있습니다.'); };
      if (match[2]==='exam-support'&&method==='POST') {
        teacher();
        if (demo||!a.examSupport?.readAloud||a.status==='in_progress') fail(409,'사전 승인한 지문 읽기 지원은 제출 후 확인할 수 있습니다.');
        if (typeof body.readingDelivered!=='boolean') fail(400,'지문 읽기 지원의 실시 여부를 선택해 주세요.');
        const revision=a.examSupport.readingRevision??0;
        if (revision!==body.revision) fail(409,'실시 여부가 바뀌었습니다. 최신 결과를 확인해 주세요.');
        a.examSupport.readingDelivered=body.readingDelivered;
        a.examSupport.reviewedAt=at;
        a.examSupport.readingRevision=revision+1;
        s.audit.push({at,tenantId:a.tenantId,actor:u.id,attemptId:a.id,action:'exam.support.reading-confirmed'});
        return {attempt:attemptView(a),[ACCESS_META]:{subjects:[a.studentId],review:{readingDelivered:body.readingDelivered}}};
      }
      if (!match[2] && method === 'GET'||match[2]==='print'&&method==='POST') {
        const released = u.role === 'teacher' || (assignment.studentPublishedAt && (u.role === 'student' || a.parentPublishedAt));
        const result = released && a.status !== 'in_progress' ? scoreAttempt(a, assignment.form, assignment.gradingRevisions) : null;
        const supervising=u.role==='teacher'&&a.status==='in_progress'&&a.examSupport?.readAloud&&method==='GET';
        const reviewState = u.role === 'teacher' && method === 'GET' && result ? guardianReviewState(a, assignment) : undefined;
        return { attempt: { ...attemptView(a), ...(u.role === 'student' ? { answers: a.answers, itemSeq: a.itemSeq, flags: a.flags } : {}), note: !released ? undefined : u.role === 'parent' ? a.publishedNote : a.note, reviewState },
          assignment: assignmentView(assignment, u), serverNow: at, studentName: s.users.find(v => v.id === a.studentId)?.name,
          form: u.role === 'student' || result || supervising ? publicForm(assignment.form) : null, report: result,
          followups: released ? s.followups.filter(f => f.attemptId === a.id).map(f => followupView(s, f, u)) : [] };
      }
      if (match[2] === 'answers' && method === 'POST') {
        own();
        if (a.status !== 'in_progress') fail(409, '제출되었거나 제한 시간이 끝난 시험입니다.');
        const items = new Map(allItems(assignment.form).map(q => [q.id, q]));
        applyAnswerChanges(a,items,body,at);
        return { answers: a.answers, itemSeq: a.itemSeq, flags: a.flags, savedAt: at };
      }
      if (match[2] === 'submit' && method === 'POST') {
        own();
        if(body.expectedAnswers!==undefined||body.changes!==undefined||body.flags!==undefined){
          const items=new Map(allItems(assignment.form).map(q=>[q.id,q]));
          verifyExpectedAnswers(items,body.expectedAnswers);
          const matches=attempt=>[...items.keys()].every(id=>(attempt.answers[id]??null)===body.expectedAnswers[id]);
          if(a.status!=='in_progress')return {attempt:attemptView(a),answersAccepted:matches(a)};
          const next={...a,answers:{...a.answers},firstAnswers:{...a.firstAnswers},itemSeq:{...a.itemSeq}};
          applyAnswerChanges(next,items,body,at);
          if(!matches(next))throw Object.assign(Error('다른 창에서 저장된 답안이 있습니다. 서버 기록을 불러와 선택을 확인해 주세요.'),{status:409,code:'ANSWER_STATE_CHANGED'});
          Object.assign(a,next);
          a.status='submitted';a.submittedAt=at;releaseDemo(s,a,at);
          return {attempt:attemptView(a),answersAccepted:true};
        }
        if (a.status === 'in_progress') { a.status = 'submitted'; a.submittedAt = at; releaseDemo(s, a, at); }
        return { attempt: attemptView(a) };
      }
      if (match[2] === 'review' && method === 'POST') {
        teacher(); if (a.status === 'in_progress') fail(409, '제출 후 검토해 주세요.');
        const current = guardianReviewState(a, assignment);
        const legacyFixture = body.reviewState === undefined && (demo ||
          s.organizations.some(org => org.id === u.tenantId && org.privacyMode === 'synthetic'));
        if (!legacyFixture && body.reviewState !== current) {
          fail(409, '지도 의견이나 공개 상태가 바뀌었습니다. 최신 결과를 다시 확인해 주세요.', 'EXAM_GUARDIAN_REVIEW_CHANGED');
        }
        if ((body.publish !== undefined && typeof body.publish !== 'boolean') ||
            (body.revoke !== undefined && typeof body.revoke !== 'boolean') || (body.publish && body.revoke)) {
          fail(400, '보호자 공개 또는 회수 중 한 작업을 선택해 주세요.');
        }
        const note = text(body.note, 2000);
        if (body.publish) {
          if (!assignment.studentPublishedAt) fail(409, '회차의 학생 결과를 먼저 공개해 주세요.');
          if (!note) fail(400, '보호자에게 전달할 지도 의견을 입력해 주세요.');
          a.parentPublishedAt = at; a.publishedNote = note;
          a.parentPublishedGradingVersion = assignment.gradingRevisions?.at(-1)?.version ?? 1;
        }
        if (body.revoke) {
          delete a.parentPublishedAt;
          delete a.parentPublishedGradingVersion;
        } else {
          a.note = note;
        }
        a.guardianReviewRevision = (a.guardianReviewRevision ?? 0) + 1;
        s.audit.push({ at, actor: u.id, action: 'attempt.review', attemptId: a.id, publish: !!body.publish, revoke: !!body.revoke });
        return { ok: true, reviewState: guardianReviewState(a, assignment) };
      }
      if (match[2] === 'followups' && method === 'POST') {
        teacher();
        if (a.status === 'in_progress' || !assignment.studentPublishedAt) fail(409, '회차 결과 공개 후 보충학습을 배정해 주세요.');
        const q = allItems(assignment.form).find(q => q.id === body.questionId);
        if (!q) fail(400, '문항을 찾을 수 없습니다.');
        const old = s.followups.find(f => f.attemptId === a.id && f.questionId === q.id);
        if (old) return { followup: followupView(s, old, u) };
        if (gradingState(assignment.gradingRevisions).overrides.get(q.id)?.kind === 'void') fail(409,'무효 문항은 새 보충학습의 근거로 사용할 수 없습니다.');
        const transfer = transferBank(assignment.form).find(t => t.goal === q.goal);
        if (!transfer) fail(409, '이 목표의 보충학습 자료가 준비되지 않았습니다.');
        const f = { id: randomUUID(), attemptId: a.id, studentId: a.studentId, questionId: q.id, goal: q.goal, transferId: transfer.id, assignedAt: at };
        s.followups.push(f); return { followup: followupView(s, f, u) };
      }
    }
    const fm = /^\/followups\/([^/]+)\/(review|complete|feedback)$/.exec(path);
    if (fm && method === 'POST') {
      if (fm[2] === 'feedback') {
        teacher();
        const f = s.followups.find(f => f.id === fm[1]);
        const a = f && s.attempts.find(a => a.id === f.attemptId);
        if (!a || !canRead(u, a, s)) fail(404, '검토할 수행 기록이 없습니다.');
        if (!f.completedAt || !['supported', 'needs_review'].includes(body.outcome) || !text(body.comment, 1000)) fail(400, '완료된 새 글의 근거 판단과 지도 의견을 입력해 주세요.');
        f.teacherReview = { at, outcome: body.outcome, comment: text(body.comment, 1000), teacherName: u.name };
        s.audit.push({ at, actor: u.id, action: 'followup.feedback', followupId: f.id });
        return { followup: followupView(s, f, u) };
      }
      const f = s.followups.find(f => f.id === fm[1] && f.studentId === u.id);
      const attempt = f && s.attempts.find(a => a.id === f.attemptId && a.tenantId === u.tenantId);
      if (!attempt || u.role !== 'student' || !s.assignments.some(a => a.id === attempt.assignmentId && a.studentPublishedAt)) {
        fail(404, '공개된 보충학습을 찾을 수 없습니다.');
      }
      if (fm[2] === 'review') {
        const reflection = text(body.reflection, 1000);
        if (!reflection) fail(400, '근거를 보고 다시 알게 된 점을 적어 주세요.');
        if(f.completedAt && f.reflection!==reflection) fail(409,'제출한 보충학습 기록은 바꿀 수 없습니다. 선생님에게 문의해 주세요.');
        f.reflection = reflection; f.reviewedAt ||= at;
        // Mark exposure when the transfer is opened, not just when it is submitted.
        if (f.fresh === undefined) {
          const material = followupMaterial(s, f);
          const reading = normalizedReading(material.text);
          const seenTransfer = s.followups.some(v => {
            if (v.id === f.id || v.studentId !== f.studentId || !v.reviewedAt) return false;
            const previous = followupMaterial(s, v);
            return previous.familyId === material.familyId || normalizedReading(previous.text) === reading;
          });
          const seenPassage = s.attempts.some(v => v.studentId === f.studentId &&
            s.assignments.find(a => a.id === v.assignmentId)?.form.passages.some(p =>
              p.familyId === material.familyId || normalizedReading(p.paragraphs.map(row => row.text).join(' ')) === reading));
          f.fresh = !seenTransfer && !seenPassage;
        }
      } else {
        if (!f.reviewedAt) fail(409, '원래 문항을 먼저 복습해 주세요.');
        const t = followupMaterial(s, f);
        if (!Number.isInteger(body.choice) || body.choice < 0 || body.choice >= t.options.length || !text(body.evidence, 1000)) fail(400, '답과 본문 근거를 모두 입력해 주세요.');
        if(f.completedAt){ if(f.choice===body.choice&&f.evidence===text(body.evidence,1000))return {followup:followupView(s,f,u)}; fail(409,'제출한 답과 근거는 바꿀 수 없습니다. 선생님에게 문의해 주세요.'); }
        f.choice = body.choice; f.evidence = text(body.evidence, 1000); f.completedAt = at;
        f.correct = f.choice === t.answer;
        // Written evidence is preserved for teacher review, not automatically marked as mastery.
      }
      return { followup: followupView(s, f, u) };
    }
    fail(404, '요청한 기능을 찾을 수 없습니다.');
  };
  return { route, expire };
}
