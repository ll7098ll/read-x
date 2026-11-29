import test from 'node:test';
import assert from 'node:assert/strict';
import { appendFile,mkdtemp,readFile,rm,writeFile } from 'node:fs/promises';
import { resolve,join } from 'node:path';
import { tmpdir } from 'node:os';
import { checkProductionReadiness } from '../scripts/check-production-readiness.mjs';
import { productionRequirements } from './production-requirements.mjs';
import { productionRequestGuard,readProductionBinding,sha256 } from './production-binding.mjs';
import { readDirectOriginToken } from './production-ingress.mjs';
import {changeIncidentControl,incidentStatusReader} from './incident-control.mjs';

const runtime={databaseId:'00000000-0000-0000-0000-000000000001',publicOrigin:'https://academy.example.test',approvedPrivacyPolicySha256:['b'.repeat(64)]};
const operator={legalName:'검사 전용',privacyContact:'검사 전용',operationsContact:'검사 전용'};

test('local incident control keeps reviewed transitions and fails closed on a missing or partial journal',async t=>{
  const dir=await mkdtemp(join(tmpdir(),'readx-incident-control-'));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  const path=join(dir,'academy.incident-control.ndjson');
  const status=incidentStatusReader(path);
  assert.equal(incidentStatusReader()(),'OK');
  assert.equal(status(),'INCIDENT_CONTROL_UNAVAILABLE');
  assert.throws(()=>incidentStatusReader('academy.incident-control.ndjson'),/절대 경로/);
  const change=(action,opts)=>changeIncidentControl({path,action,...opts});
  assert.equal(change('initialize').revision,0);
  assert.throws(()=>change('initialize'));
  assert.equal(status(),'OK');
  assert.throws(()=>change('isolate',{reference:'OPS-FIXTURE-1'}),/확인/);
  const isolation={reference:'OPS-FIXTURE-1',confirmed:true};
  const event=change('isolate',isolation);
  assert.deepEqual(change('isolate',isolation),event);
  assert.throws(()=>change('isolate',{...isolation,reference:'OPS-FIXTURE-2'}),/격리 상태/);
  assert.equal(incidentStatusReader(path)(),'INCIDENT_ISOLATED');
  const resume={reference:'REVIEW-RESUME-1',incidentId:event.incidentId,confirmed:true};
  assert.throws(()=>change('resume',{...resume,incidentId:'00000000-0000-0000-0000-000000000002'}),/사건 번호/);
  const reopened=change('resume',resume);
  assert.deepEqual(change('resume',resume),reopened);
  assert.equal(status(),'OK');
  const journal=(await readFile(path,'utf8')).trimEnd().split('\n').map(JSON.parse);
  assert.deepEqual(journal.map(({revision,action})=>[revision,action]),[[0,'initialize'],[1,'isolate'],[2,'resume']]);
  assert.equal(journal[1].incidentId,journal[2].incidentId);
  await appendFile(path,'{"kind":');
  assert.equal(status(),'INCIDENT_CONTROL_UNAVAILABLE');
  assert.throws(()=>change('isolate',isolation));
});

test('direct ingress binds the approved hostname to a local authenticated proxy',async t=>{
  const manifest={operator,runtime,bundleSha256:sha256('검사용 번들')};
  assert.equal(readProductionBinding(manifest).ingressMode,'bridge');
  assert.equal(readProductionBinding({...manifest,runtime:{...runtime,ingressMode:'direct'}}),null);
  const configured=(ingressMode,publicOrigin=runtime.publicOrigin)=>readProductionBinding({...manifest,assetsSha256:'c'.repeat(64),runtime:{...runtime,ingressMode,publicOrigin}});
  assert.equal(configured('direct').ingressMode,'direct');
  assert.equal(configured('direct').assetsSha256,'c'.repeat(64));
  assert.equal(configured('forwarded'),null);
  assert.equal(configured('direct','https://192.0.2.4'),null);
  assert.equal(configured('direct','https://academy.example.test:9443'),null);

  const dir=await mkdtemp(join(tmpdir(),'readx-ingress-'));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  const token='a'.repeat(64),path=join(dir,'origin-token');
  const env={CREDENTIALS_DIRECTORY:dir};
  assert.throws(()=>readDirectOriginToken(env),/origin-token/);
  await writeFile(path,token+'\n',{mode:0o600});
  assert.equal(readDirectOriginToken(env),token);
  await writeFile(path,'invalid',{mode:0o600});
  assert.throws(()=>readDirectOriginToken(env),/origin-token/);

  const trusted=new Set(['127.0.0.1']);
  const guard=productionRequestGuard(runtime.publicOrigin,trusted,{originToken:token});
  const forwarded={host:'academy.example.test','x-forwarded-proto':'https','x-forwarded-for':'192.0.2.42','x-readx-origin-token':token};
  function check({headers={},url='/api/exam/session',method='GET',peer='127.0.0.1'}={},allow=guard){
    let status=200;
    const result=allow({headers:{...forwarded,...headers},url,method,socket:{remoteAddress:peer}},{writeHead(value){status=value;},end(){}});
    assert.equal(result,status===200);
    return status;
  }
  assert.equal(check(),200);
  assert.equal(check({method:'POST',headers:{origin:runtime.publicOrigin}}),200);
  assert.equal(check({method:'POST'}),403);
  assert.equal(check({headers:{origin:'https://other.example.test'}}),403);
  assert.equal(check({headers:{'x-readx-origin-token':undefined}}),403);
  assert.equal(check({headers:{'x-readx-origin-token':'f'.repeat(64)}}),403);
  assert.equal(check({headers:{'x-forwarded-for':'192.0.2.42, 192.0.2.43'}}),403);
  assert.equal(check({peer:'192.0.2.42'}),403);
  assert.equal(check({url:'/api/exam/setup'}),404);
  assert.equal(check({url:'/api/exam/commission/setup'}),404);
  assert.equal(check({headers:{'x-readx-origin-token':undefined}},productionRequestGuard(runtime.publicOrigin,trusted)),200);
});

test('production guardian tuition requires an explicit boolean configuration',()=>{
  const manifest={operator,runtime,bundleSha256:sha256('검사용 번들')};
  assert.equal(readProductionBinding(manifest).incidentControlRequired,false);
  assert.equal(readProductionBinding({...manifest,runtime:{...runtime,incidentControlRequired:true}}).incidentControlRequired,true);
  assert.equal(readProductionBinding({...manifest,runtime:{...runtime,incidentControlRequired:'true'}}),null);
  assert.equal(readProductionBinding({...manifest,runtime:{...runtime,incidentControlRequired:null}}),null);
  assert.equal(readProductionBinding(manifest).guardianTuitionEnabled,false);
  assert.equal(readProductionBinding({...manifest,runtime:{...runtime,guardianTuitionEnabled:true}}).guardianTuitionEnabled,true);
  assert.equal(readProductionBinding({...manifest,runtime:{...runtime,guardianTuitionEnabled:'true'}}),null);
  const checkout={guardianTuitionEnabled:true,tuitionPaymentRelayOrigin:'https://relay.example.test',tuitionCheckoutOrigin:'https://checkout.example.test'};
  assert.equal(readProductionBinding({...manifest,runtime:{...runtime,...checkout}}).tuitionCheckoutOrigin,checkout.tuitionCheckoutOrigin);
  assert.equal(readProductionBinding({...manifest,runtime:{...runtime,...checkout,guardianTuitionEnabled:false}}),null);
  assert.equal(readProductionBinding({...manifest,runtime:{...runtime,...checkout,tuitionCheckoutOrigin:runtime.publicOrigin}}),null);
  assert.equal(readProductionBinding(manifest).tuitionProviderRefundEnabled,false);
  assert.equal(readProductionBinding({...manifest,runtime:{...runtime,tuitionProviderRefundEnabled:true}}),null);
  assert.equal(readProductionBinding({...manifest,runtime:{...runtime,...checkout,tuitionProviderRefundEnabled:true}}).tuitionProviderRefundEnabled,true);
  assert.equal(readProductionBinding(manifest).tuitionSettlementEnabled,false);
  assert.equal(readProductionBinding({...manifest,runtime:{...runtime,tuitionSettlementEnabled:true}}),null);
  assert.equal(readProductionBinding({...manifest,runtime:{...runtime,...checkout,tuitionSettlementEnabled:true}}).tuitionSettlementEnabled,true);
  const receipt={guardianTuitionEnabled:true,tuitionReceiptRegistryEnabled:true,tuitionReceiptPortalBase:'https://originals.example.test/receipts/'};
  assert.equal(readProductionBinding({...manifest,runtime:{...runtime,...receipt}}).tuitionReceiptPortalBase,receipt.tuitionReceiptPortalBase);
  assert.equal(readProductionBinding({...manifest,runtime:{...runtime,...receipt,tuitionReceiptPortalBase:'https://originals.example.test/?next='}}),null);
  assert.equal(readProductionBinding({...manifest,runtime:{...runtime,...receipt,guardianTuitionEnabled:false}}),null);
});

test('운영 준비 증거에서 필수 항목을 삭제해도 준비 완료로 처리되지 않는다',async t=>{
  const dir=await mkdtemp(join(tmpdir(),'readx-readiness-'));if(!resolve(dir).startsWith(resolve(tmpdir())))throw Error('Unexpected temp directory');
  t.after(()=>rm(dir,{recursive:true,force:true}));
  const path=join(dir,'manifest.json');await writeFile(path,JSON.stringify({schemaVersion:2,operator,runtime,bundleSha256:sha256('검사용 번들'),controls:[]}));
  const result=await checkProductionReadiness({manifestPath:path,bundlePath:join(dir,'not-built.html')});assert.equal(result.ready,false);
  for(const [id] of productionRequirements)assert.ok(result.issues.some(issue=>issue.includes(id)));
});
test('검토 완료라고 표시해도 증거와 배포 파일이 다르면 운영 준비 검사를 통과하지 못한다',async t=>{
  const dir=await mkdtemp(join(tmpdir(),'readx-evidence-'));if(!resolve(dir).startsWith(resolve(tmpdir())))throw Error('Unexpected temp directory');
  t.after(()=>rm(dir,{recursive:true,force:true}));
  const path=join(dir,'manifest.json'),bundle=join(dir,'index.html');await writeFile(bundle,'검사 전용 변경된 파일');
  await writeFile(path,JSON.stringify({schemaVersion:2,operator,runtime,bundleSha256:sha256('검토한 번들'),controls:productionRequirements.map(([id])=>({id,status:'reviewed',reviewer:'검사 전용',reviewedAt:'2026-01-01',evidence:[{path:'index.html',sha256:sha256('검토한 증거')}]}))}));
  const result=await checkProductionReadiness({manifestPath:path,bundlePath:bundle});assert.equal(result.ready,false);assert.ok(result.issues.some(i=>i.includes('배포 산출물')));assert.ok(result.issues.some(i=>i.includes('증거 파일')));
});
