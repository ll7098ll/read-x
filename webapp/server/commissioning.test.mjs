import test from 'node:test';
import assert from 'node:assert/strict';
import {execFile,execFileSync} from 'node:child_process';
import {randomBytes} from 'node:crypto';
import {copyFile,cp,mkdir,mkdtemp,readFile,rm,writeFile} from 'node:fs/promises';
import {createServer,request} from 'node:http';
import {tmpdir} from 'node:os';
import {join,sep} from 'node:path';
import {fileURLToPath} from 'node:url';
import {promisify} from 'node:util';
import {DatabaseSync} from 'node:sqlite';
import {allowLocalCommissioning} from './commissioning-start.mjs';
import {createExamService} from './exam-service.mjs';
import {maintainDatabase} from './recovery-maintenance.mjs';
import {totp} from './totp.mjs';
import {formDigest} from './exam-catalog.mjs';
import {createReadxServer} from './web-server.mjs';
import {checkProductionRelease,startProduction} from './production-start.mjs';
import {productionRequirements} from './production-requirements.mjs';
import {sha256} from './production-binding.mjs';
import {acquireFileLease} from './maintenance-lock.mjs';
import {readPublicAssets} from './public-assets.mjs';
import {changeIncidentControl} from './incident-control.mjs';

const password='Commissioning-Synthetic-2026!';
const credentials={username:'synthetic_owner',password};
const keyring=()=>({activeId:'test',keys:{test:randomBytes(32).toString('base64')}});
const notice={
  previousPolicyId:null,version:'검증용 1',operatorLegalName:'가상 학원',
  privacyContact:'검사 전용 연락처',purpose:'가상 자료 기능 검증',items:'가상 별명·응답',
  retention:'검사 종료 시 가상 DB 삭제',refusal:'거부 가능, 학생 학습은 시작되지 않음',
  childNotice:'어른과 함께 안내를 읽어요.',guardianNotice:'학원 검사용 대면 확인',
  documents:{privacyPolicy:'가상 학원의 개인정보 처리방침',terms:'가상 학원의 이용조건 전문',importantTerms:'가상 자료로만 이용하는 기능 검사'},
  enrollmentBasisReference:'FIXTURE-BASIS-01',reviewReference:'FIXTURE-REVIEW-01',reviewed:true,optional:[]
};
const form={
  id:'g1-synthetic',grade:1,title:'초1 가상 시험지',version:1,durationSec:1000,editorialNotice:'가상 회차 검증',
  passages:[{id:'notice',familyId:'books',title:'반납 안내',domain:'독서',goal:'정보 찾기',
    paragraphs:[{id:'p1',text:'월요일에 책을 돌려주세요.'}],
    questions:[{id:'q1',number:1,prompt:'언제 책을 반납하나요?',skill:'시간 찾기',
      options:['월요일','화요일','수요일'],answer:0,evidence:['p1'],reasons:['안내와 같아요.','안내와 달라요.','안내에 없어요.'],
      explanation:'검증용 비공개 해설입니다.'}]}],
  transfers:[{id:'transfer',familyId:'plants',title:'화분 안내',goal:'정보 찾기',text:'금요일에 물을 주세요.',
    prompt:'언제 물을 주나요?',options:['금요일','월요일','화요일'],answer:0,evidence:'금요일에 물을 주세요.',
    explanation:'팻말에서 정보를 찾아요.'}]
};

function localClient(port,publicOrigin){
  const origin=publicOrigin||'http://localhost:'+port,host=new URL(origin).host;
  let cookie='';
  return {
    port,
    cookie:()=>cookie,
    send(path,{body,headers={},method=body===undefined?'GET':'POST'}={}){
      return new Promise((resolve,reject)=>{
        const req=request({hostname:'127.0.0.1',port,path,method,headers:{
          Host:host,Cookie:cookie,...(publicOrigin?{'X-Forwarded-Proto':'https'}:{}),
          ...(body===undefined?{}:{Origin:origin,'Content-Type':'application/json'}),...headers
        }},res=>{
          if(res.headers['set-cookie'])cookie=res.headers['set-cookie'][0].split(';')[0];
          let raw='';
          res.setEncoding('utf8');
          res.on('data',chunk=>raw+=chunk);
          res.on('end',()=>resolve({status:res.statusCode,headers:res.headers,raw}));
          res.on('error',reject);
        });
        req.on('error',reject);
        req.end(body===undefined?undefined:JSON.stringify(body));
      });
    },
    async api(path,body,status=200,headers){
      const result=await this.send('/api/exam'+path,{body,headers});
      assert.equal(result.status,status,path+' '+result.raw);
      return JSON.parse(result.raw);
    }
  };
}

const executeCli=promisify(execFile);
const healthCli=(port,...args)=>executeCli(process.execPath,[fileURLToPath(new URL('./check-health.mjs',import.meta.url)),...args],
  {env:{...process.env,READX_EXAM_PORT:String(port)},encoding:'utf8'});

test('first-owner setup, reviewed production launch and policy transition preserve their authority boundaries',async t=>{
  const prior=Object.fromEntries(Object.entries(process.env).filter(([key])=>key.startsWith('READX_')));
  for(const key of Object.keys(prior))delete process.env[key];
  process.env.READX_RUNTIME='production';
  t.after(()=>{
    for(const key of Object.keys(process.env))if(key.startsWith('READX_'))delete process.env[key];
    Object.assign(process.env,prior);
  });
  const prefix=join(tmpdir(),'readx-commissioning-'),folder=await mkdtemp(prefix);
  assert.ok(folder.startsWith(prefix)&&!folder.slice(prefix.length).includes(sep));
  let stop=async()=>{};
  t.after(async()=>{await stop();await rm(folder,{recursive:true,force:true});});
  const dbPath=join(folder,'db','test.sqlite'),journalDir=join(folder,'journal'),dist=join(folder,'dist');
  await Promise.all([mkdir(journalDir),mkdir(dist)]);
  const journalPath=join(journalDir,'recovery.ndjson'),examCatalogPath=join(folder,'approved.exam-catalog.json');
  let at=Date.now();
  const auditKeyring=keyring(),recoveryKeyring=keyring(),dataKeyring=keyring(),mfaKeyring=keyring();
  execFileSync(process.execPath,[fileURLToPath(new URL('./bootstrap-owner.mjs',import.meta.url)),'--db',dbPath],{
    env:{...process.env,READX_AUDIT_KEYS:JSON.stringify(auditKeyring)},
    input:JSON.stringify({...credentials,name:'가상 운영자'})+'\n',stdio:['pipe','pipe','pipe']
  });
  at=Date.now();
  const baseline=maintainDatabase({dbPath,journalPath,auditKeyring,recoveryKeyring,dataKeyring,action:'adopt',
    initializeAnchorBaseline:true,reviewReference:'SYNTHETIC-COMMISSION-01',confirmed:true,now:at});
  const contentHash=formDigest(form),index='<title>ReadX fixture</title>';
  const cssPath=join(dist,'approved.css'),css='body{color:navy}';
  const audioPath=join(dist,'approved.wav'),audio='RIFFfixtureWAVEaudio';
  await Promise.all([
    writeFile(join(dist,'index.html'),index),
    writeFile(cssPath,css),
    writeFile(audioPath,audio),
    writeFile(examCatalogPath,JSON.stringify({kind:'readx-exam-catalog',version:1,entries:[{form,approval:{
      reviewer:'가상 검토자',reference:'SYNTHETIC-FORM-01',reviewedAt:new Date(at).toISOString(),sha256:contentHash
    }}]}))
  ]);
  const options={dbPath,timer:false,now:()=>at,auditKeyring,recoveryKeyring,dataKeyring,mfaKeyring,
    recoveryJournalPath:journalPath,examCatalogPath,recoveryAnchor:baseline.recoveryCheckpoint,auditAnchor:baseline.accessCheckpoint};
  const setupService=createExamService({...options,commissioning:true});
  const setupServer=await createReadxServer({service:setupService,dist,allowRequest:allowLocalCommissioning,cacheControl:'no-store'});
  await new Promise((resolve,reject)=>{setupServer.once('error',reject);setupServer.listen(0,'127.0.0.1',resolve);});
  stop=async()=>{await new Promise(resolve=>setupServer.close(resolve));setupService.close();stop=async()=>{};};
  assert.equal(setupServer.address().address,'127.0.0.1');
  const local=localClient(setupServer.address().port);
  assert.equal((await local.send('/health/live')).status,404);
  const page=await local.send('/');
  assert.match(page.raw,/ReadX fixture/);
  assert.equal(page.headers['cache-control'],'no-store');
  assert.equal(page.headers['x-frame-options'],'DENY');
  assert.equal((await local.send('/',{method:'HEAD'})).raw,'');
  for(const headers of [{Host:'external.invalid'},{Origin:'https://external.invalid'},
    {Forwarded:'for=127.0.0.1'},{'X-Forwarded-Host':'localhost'}]){
    assert.equal((await local.send('/',{headers})).status,403);
  }
  assert.equal((await local.send('/api/exam/login',{body:credentials,headers:{Origin:''}})).status,403);
  const guest=await local.api('/session');
  assert.equal(guest.commissioning,true);
  assert.equal(guest.user,null);
  assert.equal(guest.setupRequired,false);
  await local.api('/commission/status',undefined,401);
  await local.api('/privacy/notice',undefined,403);
  const login=await local.send('/api/exam/login',{body:credentials});
  assert.equal(login.status,200);
  assert.equal(JSON.parse(login.raw).auth.stage,'enroll');
  assert.match(login.headers['set-cookie'][0],/^readx_commissioning=[a-f0-9]{64};.*HttpOnly; SameSite=Strict;.*Secure/);
  assert.equal((await local.api('/commission/status',undefined,403)).code,'MFA_REQUIRED');
  const enrolled=await local.api('/auth/mfa/enroll',{currentPassword:password});
  const completed=await local.api('/auth/mfa/confirm',{enrollmentId:enrolled.enrollmentId,code:totp(enrolled.secret,at)});
  assert.equal(completed.recoveryCodes.length,10);
  assert.equal((await local.api('/session')).auth.stage,'full');
  assert.deepEqual(await local.api('/commission/status'),{
    databaseId:baseline.databaseId,policyVersion:null,policySha256:null,forms:[{id:form.id,grade:1,title:form.title,version:1,contentHash}]
  });
  assert.equal((await local.api('/privacy/dashboard')).policy,undefined);
  for(const path of ['/dashboard','/forms/'+form.id,'/overview','/learning/dashboard','/audit/recent'])
    await local.api(path,undefined,403);
  for(const path of ['/setup','/roster','/org/parents','/assignments','/privacy/verifications'])
    await local.api(path,{},403);
  await local.api('/privacy/policies',notice,400);
  const proof=()=>{at+=30000;return {currentPassword:password,mfaCode:totp(enrolled.secret,at)};};
  await local.api('/privacy/policies/preview',{...notice,documents:undefined,reviewed:false},400);
  const candidate=await local.api('/privacy/policies/preview',{...notice,reviewed:false});
  assert.equal((await local.api('/privacy/notice',undefined,403)).error,'사전 설정 화면에서 사용할 수 없는 기능입니다.');
  const published=await local.api('/privacy/policies',{...notice,...proof()});
  assert.equal(published.policy.version,notice.version);
  assert.equal(published.policy.contentHash,candidate.contentHash);
  assert.equal((await local.api('/commission/status')).policyVersion,notice.version);
  assert.equal((await local.api('/commission/status')).policySha256,candidate.contentHash);
  const setupCookie=local.cookie();
  await stop();

  const privateFiles=join(folder,'evidence');
  await mkdir(privateFiles);
  const manifestPath=join(privateFiles,'reviewed.json'),origin='https://academy.example.test';
  const incidentPath=join(privateFiles,'academy.incident-control.ndjson');
  const incident=(action,opts)=>changeIncidentControl({path:incidentPath,action,...opts});
  incident('initialize');
  const deploymentEnv={READX_READINESS_MANIFEST:manifestPath,READX_EXAM_DB:dbPath,READX_PUBLIC_ORIGIN:origin,READX_INCIDENT_FILE:incidentPath,
    READX_EXAM_CATALOG:examCatalogPath,READX_COOKIE_SECURE:'1',READX_EXAM_PORT:'0',READX_EXAM_HOST:'127.0.0.1',
    READX_TRUSTED_PROXY_IPS:'127.0.0.1',READX_RECOVERY_JOURNAL:journalPath,
    READX_RECOVERY_ANCHOR:join(privateFiles,'recovery-anchor.json'),READX_AUDIT_ANCHOR:join(privateFiles,'audit-anchor.json'),
    ...Object.fromEntries(Object.entries({AUDIT:auditKeyring,RECOVERY:recoveryKeyring,DATA:dataKeyring,MFA:mfaKeyring,BACKUP:keyring()})
      .map(([kind,keys])=>['READX_'+kind+'_KEYS',JSON.stringify(keys)]))};
  const evidence='운영 승인 검사 전용 가상 증거';
  await Promise.all([
    writeFile(deploymentEnv.READX_RECOVERY_ANCHOR,JSON.stringify(baseline.recoveryCheckpoint)),
    writeFile(deploymentEnv.READX_AUDIT_ANCHOR,JSON.stringify(baseline.accessCheckpoint)),
    writeFile(join(privateFiles,'evidence.txt'),evidence)
  ]);
  Object.assign(process.env,deploymentEnv);
  const catalogBytes=await readFile(examCatalogPath);
  const catalogHash=sha256(catalogBytes);
  const manifest={schemaVersion:2,operator:{legalName:notice.operatorLegalName,privacyContact:notice.privacyContact,operationsContact:'가상 운영 연락처'},
    bundleSha256:sha256(index),assetsSha256:(await readPublicAssets(dist)).digest,
    runtime:{databaseId:baseline.databaseId,publicOrigin:origin,approvedPrivacyPolicySha256:[candidate.contentHash],approvedExamCatalogSha256:[catalogHash],incidentControlRequired:true},
    controls:productionRequirements.map(([id])=>({id,status:'reviewed',reviewer:'가상 검토자',reviewedAt:'2026-01-01',
      evidence:[{path:'evidence.txt',sha256:sha256(evidence)}]}))};
  const saveManifest=(runtime={},operator={})=>writeFile(manifestPath,JSON.stringify({
    ...manifest,runtime:{...manifest.runtime,...runtime},operator:{...manifest.operator,...operator}
  }));
  const launch=()=>startProduction({dist,now:()=>at});
  const checkRelease=(folder=dist)=>checkProductionRelease({dist:folder,now:()=>at});
  await saveManifest();
  assert.deepEqual(await checkRelease(),{checked:true,incident:'OK',bundleSha256:manifest.bundleSha256,
    assetsSha256:manifest.assetsSha256,serverStarted:false});
  const nextDist=join(folder,'candidate-release'),nextIndex='<title>ReadX candidate</title>';
  await mkdir(nextDist);
  await writeFile(join(nextDist,'index.html'),nextIndex);
  const nextManifest={...manifest,bundleSha256:sha256(nextIndex),assetsSha256:(await readPublicAssets(nextDist)).digest};
  await assert.rejects(checkRelease(nextDist),/검토 승인된 웹앱과 현재 배포 산출물/);
  await writeFile(manifestPath,JSON.stringify(nextManifest));
  assert.equal((await checkRelease(nextDist)).bundleSha256,nextManifest.bundleSha256);
  const candidateApp=join(folder,'candidate-app');
  await mkdir(join(candidateApp,'src','data'),{recursive:true});
  await Promise.all([
    cp(nextDist,join(candidateApp,'dist'),{recursive:true}),
    copyFile(new URL('../src/data/corpusLessons.generated.json',import.meta.url),
      join(candidateApp,'src','data','corpusLessons.generated.json')),
    ...['server','shared','scripts'].map(directory=>cp(
      fileURLToPath(new URL('../'+directory,import.meta.url)),join(candidateApp,directory),{
        recursive:true,filter:path=>!path.endsWith('.test.mjs'),
      }))
  ]);
  const {stdout}=await promisify(execFile)(process.execPath,[join(candidateApp,'server','production-start.mjs'),'--check-release'],{
    env:process.env,cwd:candidateApp,timeout:30000,
  });
  assert.deepEqual(JSON.parse(stdout),{checked:true,incident:'OK',bundleSha256:nextManifest.bundleSha256,
    assetsSha256:nextManifest.assetsSha256,serverStarted:false});
  await assert.rejects(checkRelease(),/검토 승인된 웹앱과 현재 배포 산출물/);
  await saveManifest();
  assert.equal((await checkRelease()).bundleSha256,manifest.bundleSha256);
  await saveManifest({ingressMode:'direct'});
  process.env.READX_INGRESS_MODE='direct';
  process.env.READX_EXAM_PORT='5186';
  await assert.rejects(checkRelease(),/origin-token/);
  const directTokenPath=join(privateFiles,'origin-token');
  await writeFile(directTokenPath,randomBytes(32).toString('hex'));
  process.env.READX_ORIGIN_TOKEN_FILE=directTokenPath;
  assert.equal((await checkRelease()).serverStarted,false);
  delete process.env.READX_ORIGIN_TOKEN_FILE;
  delete process.env.READX_INGRESS_MODE;
  process.env.READX_EXAM_PORT=deploymentEnv.READX_EXAM_PORT;
  await saveManifest();
  delete process.env.READX_INCIDENT_FILE;
  await assert.rejects(launch,/READX_INCIDENT_FILE/);
  await assert.rejects(checkRelease(),/READX_INCIDENT_FILE/);
  process.env.READX_INCIDENT_FILE=incidentPath;
  await writeFile(cssPath,'body{color:tomato}');
  await assert.rejects(launch,/전체 배포 자산과 현재 파일/);
  await writeFile(cssPath,css);
  await saveManifest({approvedExamCatalogSha256:[]});
  await assert.rejects(launch,/운영 승인 명세의 시험지 목록 해시/);
  await saveManifest();
  await writeFile(examCatalogPath,Buffer.concat([catalogBytes,Buffer.from('\n')]));
  await assert.rejects(launch,/운영 승인 명세의 시험지 목록 해시/);
  await writeFile(examCatalogPath,catalogBytes);
  // A rejected startup must leave even an otherwise valid, noncanonical encoding untouched.
  const stored=new DatabaseSync(dbPath);
  try{
    const body=stored.prepare('SELECT body FROM exam_state WHERE id=1').get().body;
    stored.prepare('UPDATE exam_state SET body=? WHERE id=1').run(JSON.stringify(JSON.parse(body),null,2));
  }finally{stored.close();}
  const [originalDb,originalJournal]=await Promise.all([readFile(dbPath),readFile(journalPath)]);
  await saveManifest({databaseId:'00000000-0000-0000-0000-000000000000'});
  await assert.rejects(launch,/DB 식별자와 현재 DB가 다릅니다/);
  await assert.rejects(checkRelease(),/DB 식별자와 현재 DB가 다릅니다/);
  await saveManifest({approvedPrivacyPolicySha256:['f'.repeat(64)]});
  await assert.rejects(launch,/검토 해시·운영 명의·문의 연락처/);
  await saveManifest({}, {privacyContact:'일치하지 않는 가상 연락처'});
  await assert.rejects(launch,/검토 해시·운영 명의·문의 연락처/);
  await saveManifest();
  await writeFile(deploymentEnv.READX_AUDIT_ANCHOR,JSON.stringify({...baseline.accessCheckpoint,signature:'0'.repeat(64)}));
  await assert.rejects(checkRelease(),/접속기록 외부 기준점/);
  await writeFile(deploymentEnv.READX_AUDIT_ANCHOR,JSON.stringify(baseline.accessCheckpoint));
  await writeFile(journalPath,Buffer.concat([originalJournal,Buffer.from('{"invalid":true}\n')]));
  await assert.rejects(checkRelease(),/별도 삭제 원장과 DB가 일치하지 않습니다/);
  await writeFile(journalPath,originalJournal);
  assert.equal((await checkRelease()).checked,true);
  assert.deepEqual(await readFile(dbPath),originalDb);
  assert.deepEqual(await readFile(journalPath),originalJournal);
  process.env.READX_BACKUP_KEYS=process.env.READX_MFA_KEYS;
  await assert.rejects(launch,/용도가 다른 운영 키 구성에 같은 키/);
  process.env.READX_BACKUP_KEYS=deploymentEnv.READX_BACKUP_KEYS;
  process.env.READX_PUBLIC_ORIGIN='https://other.example.test';
  await assert.rejects(launch,/HTTPS 주소와 운영 접속 주소가 일치/);
  process.env.READX_PUBLIC_ORIGIN=origin;
  process.env.READX_TRUSTED_PROXY_IPS='';
  await assert.rejects(launch,/신뢰 프록시 IP/);
  process.env.READX_TRUSTED_PROXY_IPS='192.0.2.10';
  const openProduction=async()=>{
    const server=await launch();
    stop=async()=>{await new Promise(resolve=>server.close(resolve));stop=async()=>{};};
    return localClient(server.address().port,origin);
  };
  const direct=await openProduction();
  assert.equal((await direct.send('/')).status,403);
  await stop();
  await assert.rejects(healthCli(direct.port,'--check','live'),error=>error.code===1&&JSON.parse(error.stdout).checks[0].code==='PROBE_UNREACHABLE');
  process.env.READX_TRUSTED_PROXY_IPS='127.0.0.1';
  let production=await openProduction();
  const isolated=incident('isolate',{reference:'DRILL-CONTAINMENT-01',confirmed:true});
  const blocked=await production.send('/api/exam/login',{body:credentials});
  assert.equal(blocked.status,503);
  assert.equal(JSON.parse(blocked.raw).code,'INCIDENT_ISOLATED');
  assert.equal(blocked.headers['set-cookie'],undefined);
  assert.doesNotMatch(blocked.raw,/DRILL-CONTAINMENT|incident-control\.ndjson/);
  assert.equal((await localClient(production.port).send('/health/live')).status,200);
  assert.equal(JSON.parse((await localClient(production.port).send('/health/ready')).raw).code,'INCIDENT_ISOLATED');
  await stop();
  assert.equal((await checkRelease()).incident,'INCIDENT_ISOLATED');
  const heldDatabase=maintainDatabase({dbPath,journalPath,auditKeyring,recoveryKeyring,dataKeyring,
    anchor:baseline.recoveryCheckpoint,auditAnchor:baseline.accessCheckpoint,action:'verify',
    reviewReference:'DRILL-DATABASE-01',confirmed:true,now:at});
  assert.equal(heldDatabase.sqliteIntegrity,true);
  production=await openProduction();
  assert.equal((await production.api('/privacy/notice',undefined,503)).code,'INCIDENT_ISOLATED');
  incident('resume',{reference:'DRILL-REOPEN-01',incidentId:isolated.incidentId,confirmed:true});
  assert.equal((await localClient(production.port).send('/health/ready')).status,200);
  const savedIncidentJournal=await readFile(incidentPath);
  await rm(incidentPath);
  assert.equal((await production.api('/session',undefined,503)).code,'INCIDENT_CONTROL_UNAVAILABLE');
  await writeFile(incidentPath,savedIncidentJournal);
  assert.equal((await production.api('/session')).user,null);
  const localHealth=localClient(production.port);
  const check=async(name,code='OK')=>{
    const response=await localHealth.send('/health/'+name);
    assert.equal(response.headers['cache-control'],'no-store');
    assert.equal(response.headers['set-cookie'],undefined);
    assert.equal(response.status,code==='OK'?200:503);
    assert.deepEqual(JSON.parse(response.raw),{check:name,ok:code==='OK',code});
  };
  const db=new DatabaseSync(dbPath);
  try{
    const auditCount=()=>db.prepare('SELECT COUNT(*) AS count FROM access_log').get().count;
    const originalCount=auditCount(),journalBefore=await readFile(journalPath);
    await check('live');
    await check('ready');
    await check('operations','OPS_NOT_CONFIGURED');
    assert.equal((await localHealth.send('/health/ready',{method:'HEAD'})).raw,'');
    assert.equal((await localHealth.send('/health/ready',{method:'POST'})).status,405);
    assert.equal((await production.send('/health/ready')).status,404);
    for(const headers of [{Forwarded:'for=127.0.0.1'},{'X-Forwarded-For':'127.0.0.1'},{Origin:'http://localhost'},{'Sec-Fetch-Site':'cross-site'}]){
      assert.equal((await localHealth.send('/health/ready',{headers})).status,404);
    }
    assert.equal(auditCount(),originalCount);
    assert.deepEqual(await readFile(journalPath),journalBefore);
    const probe=(...args)=>healthCli(production.port,...args);
    assert.deepEqual(JSON.parse((await probe('--check','ready')).stdout),{ok:true,checks:[{check:'ready',ok:true,code:'OK'}]});
    await assert.rejects(probe(),error=>error.code===1&&JSON.parse(error.stdout).checks.some(check=>check.code==='OPS_NOT_CONFIGURED'));
    assert.equal(auditCount(),originalCount);
    db.exec('BEGIN IMMEDIATE');
    try{await check('ready','DATABASE_UNAVAILABLE');}finally{db.exec('ROLLBACK');}
    const release=acquireFileLease(dbPath+'.maintenance.lock','db-maintenance');
    try{await check('live');await check('ready','MAINTENANCE_REQUIRED');}
    finally{release();}
    await check('ready');
    const row=db.prepare('SELECT body FROM exam_state WHERE id=1').get();
    const tampered=JSON.parse(row.body);
    tampered.privacy.policies[0].privateField='synthetic-drift-marker';
    db.prepare('UPDATE exam_state SET body=? WHERE id=1').run(JSON.stringify(tampered));
    await check('ready','DEPLOYMENT_POLICY_REQUIRED');
    const denied=await production.send('/api/exam/privacy/notice');
    assert.equal(denied.status,503);
    assert.doesNotMatch(denied.raw,/synthetic-drift-marker/);
    db.prepare('UPDATE exam_state SET body=? WHERE id=1').run(row.body);
  }finally{db.close();}
  const indexPath=join(dist,'index.html');
  await writeFile(indexPath,'<title>Unapproved</title>');
  for(const path of ['/','/index.html'])assert.equal((await production.send(path)).raw,index);
  await writeFile(indexPath,index);
  const approved=await production.send('/approved.css');
  assert.equal(approved.status,200);
  assert.equal(approved.raw,css);
  const requestAudio=(range,options={})=>production.send('/approved.wav',{...options,headers:{
    ...(range===undefined?{}:{Range:range}),...options.headers
  }});
  const fullAudio=await requestAudio();
  assert.deepEqual([fullAudio.status,fullAudio.raw,fullAudio.headers['content-type'],fullAudio.headers['accept-ranges'],
    fullAudio.headers['content-length']],[200,audio,'audio/wav','bytes',String(audio.length)]);
  const headersOnly=await requestAudio('bytes=0-3',{method:'HEAD'});
  assert.deepEqual([headersOnly.status,headersOnly.raw,headersOnly.headers['content-length'],headersOnly.headers['content-range']],
    [200,'',String(audio.length),undefined]);
  for(const [range,start,end] of [['bytes=0-3',0,3],['bytes=4-',4,audio.length-1],
    ['bytes=-4',audio.length-4,audio.length-1],['bytes=3-9999',3,audio.length-1],['bytes=-9999',0,audio.length-1]]){
    const partial=await requestAudio(range);
    assert.deepEqual([partial.status,partial.raw,partial.headers['content-range'],partial.headers['content-length']],
      [206,audio.slice(start,end+1),`bytes ${start}-${end}/${audio.length}`,String(end-start+1)]);
  }
  for(const range of [`bytes=${audio.length}-`,'bytes=4-3','bytes=-0','bytes=99999999999999999999999999999-']){
    const invalid=await requestAudio(range);
    assert.deepEqual([invalid.status,invalid.raw,invalid.headers['content-range'],invalid.headers['content-length']],
      [416,'','bytes */'+audio.length,'0']);
  }
  for(const range of ['bytes=0-3,5-7','unknown=0-3','bytes=-']){
    assert.equal((await requestAudio(range)).raw,audio);
  }
  assert.equal((await requestAudio('bytes=0-3',{headers:{'If-Range':'"old"'}})).raw,audio);
  const newPath=join(dist,'unexpected.css');
  await writeFile(newPath,css);
  assert.equal((await production.send('/unexpected.css')).status,404);
  await rm(newPath);
  await writeFile(audioPath,'UNAPPROVED-AUDIO----');
  const tamperedAudio=await requestAudio('bytes=0-3');
  assert.equal(tamperedAudio.status,503);
  assert.equal(tamperedAudio.headers['content-range'],undefined);
  assert.doesNotMatch(tamperedAudio.raw,/UNAPPROVED/);
  await check('ready','BUNDLE_ASSETS_CHANGED');
  await writeFile(audioPath,audio);
  await writeFile(cssPath,'body{color:tomato}');
  const changed=await production.send('/approved.css');
  assert.equal(changed.status,503);
  assert.equal(changed.headers['cache-control'],'no-store');
  assert.doesNotMatch(changed.raw,/tomato/);
  assert.equal((await production.send('/approved.css',{method:'HEAD'})).status,503);
  await check('live');
  await check('ready','BUNDLE_ASSETS_CHANGED');
  await writeFile(cssPath,css);
  await check('ready','BUNDLE_ASSETS_CHANGED');
  for(const headers of [{Host:'other.example.test'},{'X-Forwarded-Proto':'http'},{'X-Forwarded-Proto':'https, http'},{Origin:'https://other.example.test'}]){
    assert.equal((await production.send('/',{headers})).status,403);
  }
  assert.equal((await production.send('/api/exam/login',{body:credentials,headers:{Origin:''}})).status,403);
  for(const cookie of [setupCookie,setupCookie.replace('readx_commissioning=','readx_exam=')]){
    assert.equal((await production.api('/session',undefined,200,{Cookie:cookie})).user,null);
    await production.api('/dashboard',undefined,401,{Cookie:cookie});
  }
  const policies=(await production.api('/privacy/notice')).policies;
  assert.equal(policies[0].version,notice.version);
  assert.deepEqual(policies[0].documents,notice.documents);
  assert.equal(policies[0].reviewReference,undefined);
  assert.equal((await production.api('/login',credentials)).auth.stage,'challenge');
  await production.api('/auth/mfa/challenge',{method:'totp',code:proof().mfaCode});
  const activeCatalog=await production.api('/ops/exam-catalog');
  assert.equal(activeCatalog.productionApproved,true);
  assert.equal(activeCatalog.sha256,catalogHash);
  assert.equal(activeCatalog.forms.length,1);
  const dashboard=await production.api('/org/dashboard');
  assert.equal(dashboard.user.isOwner,true);
  await production.api('/commission/status',undefined,404);
  const revision={...notice,previousPolicyId:published.policy.id,version:'검증용 2',privacyContact:'변경한 가상 문의 연락처'};
  const next=await production.api('/privacy/policies/preview',revision);
  await production.api('/privacy/policies',{...revision,...proof()},409);
  assert.equal((await production.api('/privacy/notice')).policies[0].version,notice.version);
  const publicCookie=production.cookie();
  await stop();

  await saveManifest({approvedPrivacyPolicySha256:[next.contentHash],previousPrivacyPolicy:{
    sha256:candidate.contentHash,legalName:notice.operatorLegalName,privacyContact:notice.privacyContact}
  },{privacyContact:revision.privacyContact});
  production=await openProduction();
  assert.equal((await localClient(production.port).send('/health/ready')).status,200);
  const earlier=(await production.api('/privacy/notice')).policies[0];
  assert.equal(earlier.version,notice.version);
  const updated=await production.api('/privacy/policies',{...revision,...proof()},200,{Cookie:publicCookie});
  assert.equal(updated.policy.contentHash,next.contentHash);
  await stop();

  await saveManifest({approvedPrivacyPolicySha256:[next.contentHash]},{privacyContact:revision.privacyContact});
  production=await openProduction();
  assert.equal((await production.api('/privacy/notice')).policies[0].privacyContact,revision.privacyContact);
  await production.api('/org/teachers',{name:'가상 교사',username:'synthetic_teacher',password,classIds:[dashboard.classes[0].id],...proof()},200,{Cookie:publicCookie});
  const roster={classId:dashboard.classes[0].id,registrationReference:'SYNTHETIC-ENROLL-01',student:{name:'가상 새 학생',username:'synthetic_learner'}};
  await production.api('/roster',{...roster,student:{...roster.student,password}},400,{Cookie:publicCookie});
  const registered=await production.api('/roster',{...roster,credentialMode:'invite'},200,{Cookie:publicCookie});
  assert.equal(registered.student.onboardingPending,true);
  assert.equal(registered.invites[0].purpose,'activation');
  const guardian={name:'가상 새 보호자',username:'synthetic_guardian',registrationReference:'SYNTHETIC-GUARDIAN-01'};
  await production.api('/org/parents',{...guardian,password},400,{Cookie:publicCookie});
  const parent=await production.api('/org/parents',{...guardian,credentialMode:'invite'},200,{Cookie:publicCookie});
  assert.equal(parent.invite.role,'parent');
  await stop();
  assert.throws(()=>createExamService({...options,commissioning:true}),/첫 운영자만 등록/);

  await saveManifest({ingressMode:'direct',approvedPrivacyPolicySha256:[next.contentHash]},{privacyContact:revision.privacyContact});
  await assert.rejects(launch,/검토한 운영 접속 방식/);
  process.env.READX_INGRESS_MODE='direct';
  await assert.rejects(launch,/origin-token/);
  const tokenPath=join(privateFiles,'origin-token'),token=randomBytes(32).toString('hex');
  await writeFile(tokenPath,token,{mode:0o600});
  process.env.READX_ORIGIN_TOKEN_FILE=tokenPath;
  const reserved=createServer();
  await new Promise((resolve,reject)=>{reserved.once('error',reject);reserved.listen(0,'127.0.0.1',resolve);});
  process.env.READX_EXAM_PORT=String(reserved.address().port);
  await new Promise(resolve=>reserved.close(resolve));
  await writeFile(newPath,css);
  await assert.rejects(launch,/전체 배포 자산과 현재 파일/);
  await rm(newPath);
  production=await openProduction();
  const forwarded={'X-Forwarded-For':'127.0.0.1','X-ReadX-Origin-Token':token};
  assert.equal((await production.send('/approved.css')).status,403);
  assert.equal((await production.send('/approved.css',{headers:forwarded})).raw,css);
  await rm(cssPath);
  assert.equal((await production.send('/approved.css',{headers:forwarded})).status,503);
  const directHealth=await localClient(production.port).send('/health/ready');
  assert.deepEqual(JSON.parse(directHealth.raw),{check:'ready',ok:false,code:'BUNDLE_ASSETS_CHANGED'});
  await stop();
});
