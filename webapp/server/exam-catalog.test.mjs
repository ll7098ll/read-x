import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {createHash,randomUUID} from 'node:crypto';
import {mkdir,mkdtemp,readFile,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {dirname,join,sep} from 'node:path';
import {createExamService} from './exam-service.mjs';
import {formDigest,readExamCatalog,readExamCatalogSnapshot} from './exam-catalog.mjs';
import {makeReviewLedger,prepareApprovedCatalog} from '../scripts/prepare-exam-catalog.mjs';

const now = Date.UTC(2026, 10, 19);
const password = 'Catalog-Synthetic-2026!';
const figure = {
  id:'fig1', caption:'자료의 위치', description:'파란 표지가 하나 있습니다.',
  png:'iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAEklEQVR4nGN0SetgYGBgYgADAA4+ATbokKehAAAAAElFTkSuQmCC'
};
const initial = {
  id:'g1-trial', version:1, grade:1, title:'초1 검증 회차', durationSec:1100,
  editorialNotice:'가상 회차 검증',
  passages:[{
    id:'g1-p1', familyId:'g1-library', title:'반납함', domain:'독서', goal:'명시 정보 찾기',
    paragraphs:[{id:'p1', text:'토요일에는 도서실 문을 닫습니다. 빌린 책은 입구의 반납함에 넣으세요.'}],
    questions:[{
      id:'g1-question', number:1, prompt:'토요일에 책을 어디에 넣나요?', skill:'장소 찾기',
      options:['입구의 반납함','교실 책상','도서실 책장'], answer:0, evidence:['p1'],
      reasons:['안내문에 나온 장소입니다.','책상은 안내에 없습니다.','도서실 문이 닫힙니다.'],
      explanation:'쉬는 날에는 반납함에 돌려줍니다.'
    }]
  }],
  transfers:[{
    id:'g1-new-sign', familyId:'g1-plant', goal:'명시 정보 찾기', title:'화분 팻말',
    text:'파란 화분에는 씨앗이 있습니다. 물은 월요일에 주세요.', prompt:'언제 물을 주나요?',
    options:['월요일','토요일','일요일'], answer:0, evidence:'물은 월요일에 주세요.',
    explanation:'팻말에서 물을 주는 날을 찾습니다.'
  }]
};
const entry = form => ({
  form, approval:{reviewer:'가상 검토 교사', reference:'FIXTURE-REVIEW', reviewedAt:new Date(now).toISOString(), sha256:formDigest(form)}
});
const catalog = (...entries) => ({kind:'readx-exam-catalog',version:1,entries});

async function folder(t, beforeCleanup = () => {}) {
  const prefix = join(tmpdir(), 'readx-exam-catalog-');
  const dir = await mkdtemp(prefix);
  assert.ok(dir.startsWith(prefix) && !dir.slice(prefix.length).includes(sep));
  t.after(async () => {
    await beforeCleanup();
    await rm(dir,{recursive:true,force:true});
  });
  const path = join(dir,'approved.exam-catalog.json');
  return {path,dbPath:join(dir,'practice.sqlite'),save:async data=>writeFile(path,JSON.stringify(data))};
}

test('a catalog is assembled only from the exact final drafts and verified review evidence, without overwriting prior outputs',async t=>{
  const f=await folder(t),root=dirname(f.path),formsDirectory=join(root,'forms'),review=join(root,'review');
  await Promise.all([mkdir(formsDirectory),mkdir(review)]);
  const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
  const draftPath=join(formsDirectory,initial.id+'.exam-form.json');
  const pending={...initial,id:'g1-pending'};
  const ledgerPath=join(review,'first.exam-review-ledger.json'),output=f.path;
  await writeFile(draftPath,JSON.stringify(initial));
  await writeFile(join(formsDirectory,pending.id+'.exam-form.json'),JSON.stringify(pending));
  const args={formsDirectory,ledgerPath,output,now};
  assert.deepEqual(makeReviewLedger({formsDirectory,output:ledgerPath}),{planned:2,approved:0});
  assert.throws(()=>prepareApprovedCatalog(args),/승인된 회차가 없습니다/);
  const ledger=JSON.parse(await readFile(ledgerPath,'utf8')),row=ledger.entries.find(row=>row.id===initial.id);
  row.decision='approved';
  await writeFile(ledgerPath,JSON.stringify(ledger));
  assert.throws(()=>prepareApprovedCatalog(args),/검토 증거 파일을 모두/);
  for(const type of ['content','rights','pilot']){
    const bytes='가상 '+type+' 검토 증거';
    row[type]={path:type+'.txt',reviewer:'합성 검사 전용 교사',reference:'TEST-'+type,reviewedAt:new Date(now).toISOString(),sha256:digest(bytes)};
    await writeFile(join(review,row[type].path),bytes);
  }
  await writeFile(ledgerPath,JSON.stringify(ledger));
  await writeFile(draftPath,JSON.stringify({...initial,title:'검토 뒤 변경'}));
  assert.throws(()=>prepareApprovedCatalog(args),/검토 후 원고가 변경/);
  await writeFile(draftPath,JSON.stringify(initial));
  const rights=join(review,'rights.txt'),original=await readFile(rights);
  await writeFile(rights,'다른 증거');
  assert.throws(()=>prepareApprovedCatalog(args),/검토한 증거 파일 해시/);
  await writeFile(rights,original);
  const result=prepareApprovedCatalog(args);
  assert.deepEqual([result.approved,result.notSelected],[1,1]);
  const bytes=await readFile(output),snapshot=readExamCatalogSnapshot(output,now,new Set([result.approvedExamCatalogSha256]));
  assert.deepEqual(snapshot.forms.map(form=>form.id),[initial.id]);
  assert.equal(snapshot.version,2);assert.equal(snapshot.sha256,digest(bytes));
  const catalog=JSON.parse(bytes);
  assert.deepEqual(Object.keys(catalog.entries[0].approval.checks),['content','rights','pilot']);
  assert.equal(catalog.entries[0].approval.checks.rights.path,undefined);
  assert.throws(()=>prepareApprovedCatalog(args),/기존 파일이 있습니다/);
  assert.deepEqual(await readFile(output),bytes);
  await writeFile(output,Buffer.concat([bytes,Buffer.from('\n')]));
  assert.throws(()=>readExamCatalogSnapshot(output,now,new Set([result.approvedExamCatalogSha256])),/운영 승인 명세의 시험지 목록 해시/);
  delete catalog.entries[0].approval.checks.pilot;
  await f.save(catalog);
  assert.throws(()=>readExamCatalog(output,now),/학생 파일럿 검토 기록/);
});

test('approved form is required and cannot include ambiguous ids, invalid evidence or hidden fields in public paragraphs', async t => {
  const f = await folder(t);
  await f.save(catalog(entry(initial)));
  assert.equal(readExamCatalog(f.path,now)[0].contentHash,formDigest(initial));
  const stale = entry(structuredClone(initial));
  stale.form.passages[0].questions[0].answer=1;
  await f.save(catalog(stale));
  assert.throws(()=>readExamCatalog(f.path,now),/검토한 내용의 해시/);
  const future = entry(initial);
  future.approval.reviewedAt = new Date(now + 60_000).toISOString();
  await f.save(catalog(future));
  assert.throws(()=>readExamCatalog(f.path,now),/해시/);
  for (const edit of [
    form=>{form.passages[0].questions[0].id='constructor';},
    form=>{form.passages[0].questions[0].evidence=['missing'];},
    form=>{form.passages[0].paragraphs[0].answer=1;},
    form=>{form.passages[0].paragraphs[0].label=' ';},
    form=>{form.passages[0].paragraphs[0].label={answer:1};},
    form=>{form.transfers[0].text=form.passages[0].paragraphs[0].text;form.transfers[0].evidence='반납함';},
    form=>{form.transfers[0].familyId=form.passages[0].familyId;},
    form=>{form.passages[0].questions[0].answer=3;}
  ]) {
    const changed=structuredClone(initial);
    edit(changed);
    await f.save(catalog(entry(changed)));
    assert.throws(()=>readExamCatalog(f.path,now),/시험지 형식/);
  }
  await f.save(catalog(entry(initial),entry({...initial,version:2})));
  assert.throws(()=>readExamCatalog(f.path,now),/활성 회차 중복/);
});

test('illustrations require standalone bounded PNG, alternative text, and distinct evidence ids', async t => {
  const f=await folder(t);
  for (const invalid of [
    {...figure,png:'data:image/png;base64,'+figure.png},
    {...figure,png:Buffer.from('<svg></svg>').toString('base64')},
    {...figure,png:figure.png.slice(0,-4)+'AAAA'},
    {...figure,png:'A'.repeat(200_000)},
    {...figure,description:' '},
    {...figure,src:'https://example.invalid/remote.png'},
    {...figure,id:'p1'}
  ]) {
    const changed=structuredClone(initial);
    changed.passages[0].illustration=invalid;
    await f.save(catalog(entry(changed)));
    assert.throws(()=>readExamCatalog(f.path,now),/시험지 형식/);
  }
});

test('the approved catalog rejects shared exam and transfer material across otherwise valid rounds', async t => {
  const f=await folder(t);
  const second=structuredClone(initial);
  second.id='g1-trial-second';
  second.passages[0].familyId='g1-craft-sign';
  second.passages[0].paragraphs[0].text='칠판 옆에 파란 상자가 있습니다. 완성한 종이 모형은 그 상자에 넣으세요.';
  second.transfers[0].familyId='g1-tools';
  second.transfers[0].text='노란 바구니는 가위를 두는 곳입니다. 초록 바구니에는 자를 넣으세요.';
  second.transfers[0].evidence='노란 바구니는 가위를 두는 곳입니다.';
  await f.save(catalog(entry(initial),entry(second)));
  assert.deepEqual(readExamCatalog(f.path,now).map(form=>form.id),[initial.id,second.id]);
  for (const duplicate of [
    form=>{form.passages[0].familyId=initial.passages[0].familyId;},
    form=>{form.passages[0].paragraphs[0].text=initial.passages[0].paragraphs[0].text.replaceAll(' ','  ');},
    form=>{
      form.transfers[0].text=initial.passages[0].paragraphs[0].text;
      form.transfers[0].evidence='토요일에는 도서실 문을 닫습니다.';
    },
    form=>{form.transfers[0].familyId=initial.transfers[0].familyId;}
  ]) {
    const changed=structuredClone(second);
    duplicate(changed);
    await f.save(catalog(entry(initial),entry(changed)));
    assert.throws(()=>readExamCatalog(f.path,now),/회차 사이 글 계열 또는 원문 중복/);
  }
});

test('teacher selects reviewed form; restart with a replacement preserves the original attempt, grading and followup', async t => {
  let origin, server, service;
  const f=await folder(t, async () => close());
  const illustrated=structuredClone(initial);
  illustrated.passages[0].illustration=figure;
  illustrated.passages[0].paragraphs[0].label='자료 가 · 도서실 안내';
  illustrated.passages[0].questions[0].evidence.push(figure.id);
  await f.save(catalog(entry(illustrated)));
  const start = async () => {
    service=createExamService({dbPath:f.dbPath,examCatalogPath:f.path,now:()=>now,timer:false,privacyMode:'synthetic'});
    server=createServer(service.handler);
    await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
    origin='http://127.0.0.1:'+server.address().port;
  };
  const close = async () => {
    if(!server) return;
    server.closeAllConnections();
    await new Promise(resolve=>server.close(resolve));
    service.close();
    server=null;
  };
  await start();
  const client = () => {
    let cookie='';
    return async (path,body,expected=200) => {
      const response=await fetch(origin+'/api/exam'+path,{method:body===undefined?'GET':'POST',
        headers:{Cookie:cookie,Origin:origin,'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(body)});
      if(response.headers.get('set-cookie')) cookie=response.headers.get('set-cookie').split(';')[0];
      const data=await response.json();
      assert.equal(response.status,expected,JSON.stringify(data));
      return data;
    };
  };
  const teacher=client(), learner=client(), parent=client();
  await teacher('/setup',{name:'가상 교사',username:'teacher',password});
  const {student}=await teacher('/roster',{student:{name:'가상 학생',username:'student',password},parent:{name:'가상 보호자',username:'parent',password}});
  await learner('/login',{username:'student',password});
  await parent('/login',{username:'parent',password});
  await learner('/ops/exam-catalog',undefined,403);
  await parent('/ops/exam-catalog',undefined,403);
  const catalogStatus=await teacher('/ops/exam-catalog');
  assert.equal(catalogStatus.configured,true);
  assert.equal(catalogStatus.productionApproved,false);
  assert.equal(catalogStatus.forms[0].sha256,formDigest(illustrated));
  assert.equal(JSON.stringify(catalogStatus).includes(initial.passages[0].paragraphs[0].text),false);
  assert.equal((await learner('/dashboard')).forms,undefined);
  await learner('/forms/g1-trial',undefined,403);
  await parent('/forms/g1-trial',undefined,403);
  const {forms:[summary]}=await teacher('/dashboard');
  assert.deepEqual([summary.count,summary.grade,summary.optionCounts,summary.durationSec],[1,1,[3],1100]);
  assert.equal((await teacher('/forms/'+summary.id)).form.transfers[0].answer,0);
  const request={formId:summary.id,formVersion:summary.version,formHash:summary.contentHash,
    opensAt:now-1000,closesAt:now+3600000,studentIds:[student.id]};
  await teacher('/assignments',{...request,formHash:'old'},409);
  const {assignment}=await teacher('/assignments',request);
  const pending=(await teacher('/assignments',{...request,title:'응시 전 변경 검증'})).assignment;
  await teacher('/assignments/'+pending.id+'/exam-support',{studentId:student.id,extraMinutes:10,readAloud:true,
    revision:0,reference:'SYNTHETIC-SUPPORT',confirmed:true,currentPassword:password});
  assert.equal(assignment.hasIllustration,true);
  const {attempt}=await learner('/assignments/'+assignment.id+'/start',{});
  assert.equal(attempt.deadlineAt,now+1100000);
  const attemptPath='/attempts/'+attempt.id;
  const before=await learner(attemptPath);
  for(const field of ['answer','reasons','evidence','explanation','transfers']) assert.equal(JSON.stringify(before.form).includes('"'+field+'":'),false);
  assert.deepEqual(before.form.passages[0].illustration,figure);
  assert.equal(before.form.passages[0].paragraphs[0].label,'자료 가 · 도서실 안내');
  await learner(attemptPath+'/answers',{changes:[{id:'g1-question',choice:3,seq:1}]},400);
  await learner(attemptPath+'/answers',{changes:[{id:'g1-question',choice:0,seq:1}]});
  await close();
  const replacement=structuredClone(initial);
  replacement.version=2;
  replacement.passages[0].questions[0].answer=1;
  replacement.transfers[0].answer=2;
  await f.save(catalog(entry(replacement)));
  await start();
  await teacher('/assignments',request,409);
  const edit={classId:student.classId,studentIds:[student.id],title:'기존 원고의 일정 변경',
    opensAt:now-1000,closesAt:now+7200000,revision:0,requestId:randomUUID(),confirmed:true};
  const oldForm=(await teacher('/assignments/'+pending.id+'/reschedule',edit)).assignment;
  assert.equal(oldForm.formVersion,1);
  assert.equal(oldForm.supportPlans[0].extraMinutes,10);
  const {forms:[next]}=await teacher('/dashboard');
  const formChange={...edit,formId:next.id,formVersion:next.version,formHash:next.contentHash,
    revision:1,requestId:randomUUID()};
  await teacher('/assignments/'+pending.id+'/reschedule',{...formChange,formHash:summary.contentHash},409);
  const newForm=(await teacher('/assignments/'+pending.id+'/reschedule',formChange)).assignment;
  assert.equal(newForm.formVersion,2);
  assert.deepEqual(newForm.supportPlans,[]);
  await teacher('/assignments/'+pending.id+'/exam-support',{studentId:student.id,extraMinutes:10,readAloud:true,
    revision:0,scheduleRevision:1,reference:'STALE-EXAM-SUPPORT',confirmed:true,currentPassword:password},409);
  await learner('/assignments/'+pending.id+'/start',{scheduleRevision:1},409);
  const nextAttempt=(await learner('/assignments/'+pending.id+'/start',{scheduleRevision:2})).attempt;
  assert.equal((await learner('/attempts/'+nextAttempt.id)).form.version,2);
  await learner(attemptPath+'/submit',{});
  assert.equal((await learner(attemptPath)).report,null);
  await parent(attemptPath,undefined,404);
  await teacher('/assignments/'+assignment.id+'/release',{});
  const result=await learner(attemptPath);
  assert.deepEqual([result.form.version,result.report.percent,result.report.total],[1,100,1]);
  assert.deepEqual(result.form.passages[0].illustration,figure);
  assert.ok(result.report.rows[0].evidence.includes(figure.id));
  const stats=await teacher('/assignments/'+assignment.id+'/statistics');
  assert.equal(stats.rows[0].choices.length,3);
  await teacher(attemptPath+'/review',{note:'가상 지도 의견',publish:true});
  assert.equal((await parent(attemptPath)).report.rows[0].answer,0);
  assert.deepEqual((await parent(attemptPath+'/print',{})).form.passages[0].illustration,figure);
  assert.equal((await parent(attemptPath+'/print',{})).form.passages[0].paragraphs[0].label,'자료 가 · 도서실 안내');
  const {followup}=await teacher(attemptPath+'/followups',{questionId:'g1-question'});
  await learner('/followups/'+followup.id+'/review',{reflection:'안내문에서 장소를 찾았습니다.'});
  const done=await learner('/followups/'+followup.id+'/complete',{choice:0,evidence:'월요일'});
  assert.equal(done.followup.result.correct,true);
  assert.equal(done.followup.result.answer,0);
  await close();
  await f.save(catalog());
  await start();
  assert.deepEqual((await teacher('/dashboard')).forms,[]);
  await teacher('/assignments',request,404);
  assert.equal((await parent(attemptPath)).report.percent,100);
});
