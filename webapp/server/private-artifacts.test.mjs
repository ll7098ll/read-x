import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync,writeFileSync,mkdirSync,readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createHash,randomBytes} from 'node:crypto';
import {verifyPrivateArtifacts} from '../scripts/verify-private-artifacts.mjs';
import {prepareWorkbooks} from '../scripts/prepare-workbooks.mjs';
test('public build gate rejects renamed databases, encrypted backups, keyrings and recovery state while allowing design tokens',t=>{
 const dir=mkdtempSync(join(tmpdir(),'readx-artifact-'));t.after(()=>rmSync(dir,{recursive:true,force:true}));writeFileSync(join(dir,'index.html'),'<!doctype html><title>가상 체험</title>');writeFileSync(join(dir,'tokens.json'),JSON.stringify({palette:{primary:'#116650'}}));assert.equal(verifyPrivateArtifacts(dir).privateArtifacts,0);
 for(const [name,bytes]of [['renamed.bin',Buffer.from('SQLite format 3\0private')],['renamed.bin',Buffer.from('READX-BACKUP-1\nprivate')],['renamed.bin',Buffer.from('READX-AUDIT-1\nprivate')],['runtime.readxaudit','{}'],['runtime.readxaudit.partial-test','{}'],['settings.JSON',JSON.stringify({activeId:'local',keys:{local:randomBytes(32).toString('base64')}})],['state.ndjson',JSON.stringify({databaseId:'private',event:{type:'identity'},keyId:'local'})],['anchor.json',JSON.stringify({databaseId:'private',signature:'signed',keyId:'local',seq:1})],['runtime.recovery-keys.json','{}'],['runtime.backup-keys.json','{}'],['runtime.restore.pending','{}'],['private.ops.ndjson','{}'],['private.ops-policy.json','{}'],['academy.readiness.json','{}'],['renamed.json',JSON.stringify({schemaVersion:2,controls:[],runtime:{approvedPrivacyPolicySha256:[]}})],['approved.exam-catalog.json','{}'],['draft.exam-form.json','{}'],['draft.teacher.exam-review.html','<!doctype html>'],['renamed.html','<!doctype html>\n<!-- readx-private-exam-review -->'],['draft.exam-figure.png',Buffer.from([137,80,78,71])],['renamed.bin',JSON.stringify({kind:'readx-exam-catalog',version:1,entries:[]})],['renamed.bin',JSON.stringify({kind:'readx-operations-frame',ledgerId:'private'})],['renamed.bin',JSON.stringify({kind:'readx-operations-policy',jobs:{}})],['renamed.bin',JSON.stringify({kind:'readx-operations-anchor',signature:'private'})]]){const path=join(dir,name);writeFileSync(path,bytes);assert.throws(()=>verifyPrivateArtifacts(dir));rmSync(path);}
 for(const [name,body] of [['academy.exam-review-ledger.json','{}'],['.readx-exam-synthetic.tmp','pending-write'],
  ['renamed.bin',JSON.stringify({kind:'readx-exam-review-ledger',version:1,entries:[]})],
  ['monitor-webhook.json','{}'],['renamed.bin',JSON.stringify({kind:'readx-monitor-webhook',url:'https://relay.example.test/path'})],
  ['origin-token','synthetic fixture'],['proxy-token','synthetic fixture'],
  ['guardian-sms-relay.json','{}'],['renamed.bin',JSON.stringify({kind:'readx-guardian-sms-relay',url:'https://relay.example.test/path'})],
  ['tuition-payment-relay.json','{}'],['renamed.bin',JSON.stringify({kind:'readx-tuition-payment-relay',url:'https://relay.example.test/path'})],
  ['checkout.toss-checkout.json','{}'],['renamed.bin',JSON.stringify({kind:'readx-toss-checkout',merchantId:'fixture'})],
  ['academy.ops-expiry-review.json','{}'],['renamed.bin',JSON.stringify({kind:'readx-operations-expiry-review',targets:[]})],
  ['source.ops-custody.json','{}'],['.source.ops-custody-partial','{}'],
  ['history.readxledger','{}'],['renamed.bin',Buffer.from('READX-LEDGERS-1\nciphertext')],
  ['renamed.bin',JSON.stringify({kind:'readx-offsite-purge',phase:'prepared'})],
  ['renamed.bin',JSON.stringify({kind:'readx-operations-custody',checkpoints:{}})],
  ['renamed.bin',JSON.stringify({kind:'readx-operations-custody-volume',volumeId:'synthetic-volume'})],
  ['academy.incident-control.ndjson','{}'],['academy.incident-control.ndjson.lock','{}'],
  ['renamed.bin',JSON.stringify({kind:'readx-incident-control',reference:'SYNTHETIC-INCIDENT'})+'\n']]){
  const path=join(dir,name);writeFileSync(path,body);assert.throws(()=>verifyPrivateArtifacts(dir));rmSync(path);
 }
 mkdirSync(join(dir,'.readx-backup-stage-private'));assert.throws(()=>verifyPrivateArtifacts(dir));
});

test('public workbook export pins the audio recovery script and keeps original clip and plain workbook bytes',async t=>{
 const root=mkdtempSync(join(tmpdir(),'readx-workbooks-'));
 t.after(()=>rmSync(root,{recursive:true,force:true}));
 const source='data/content_authoring/pilot_v2/sets.json',artifacts='output/pilot-v2';
 const app=join(root,'app'),manifest=join(root,'data/content_authoring/architecture_v2/authored_batches.json');
 mkdirSync(join(root,'data/content_authoring/architecture_v2'),{recursive:true});
 mkdirSync(join(root,'data/content_authoring/pilot_v2'));
 mkdirSync(join(root,artifacts,'section'),{recursive:true});
 writeFileSync(manifest,JSON.stringify({batches:[{id:'pilot-v2',source,artifacts}]}));
 writeFileSync(join(root,source),JSON.stringify({sets:[]}));
 writeFileSync(join(root,'data/content_authoring/pilot_v2/README.md'),'# Workbook fixture\n');
 const wave=Buffer.from('RIFF\0\0\0\0WAVE-fixture');
 const audio='<audio controls src="data:audio/wav;base64,'+wave.toString('base64')+'"></audio>';
 writeFileSync(join(root,artifacts,'section','audio.html'),'<!doctype html><html><title>음원</title>'+audio+'</html>');
 const plain='<!doctype html><title>읽기</title><p>승인된 읽기 교재 본문</p>';
 writeFileSync(join(root,artifacts,'plain.html'),plain);
 await prepareWorkbooks(root,app);
 const dist=join(app,'public/workbooks');
 const index=JSON.parse(readFileSync(join(dist,'index.json'),'utf8'));
 const waveName='assets/'+createHash('sha256').update(wave).digest('hex')+'.wav';
 assert.deepEqual(readFileSync(join(dist,waveName)),wave);
 assert.equal(readFileSync(join(dist,'pilot-v2/plain.html'),'utf8'),plain);
 assert.deepEqual([index.files,index.audioFiles,index.imageFiles],[2,1,0]);
 const script=Object.keys(index.integrity).find(path=>path.startsWith('listening-player-'));
 const scriptHash=createHash('sha256').update(readFileSync(join(dist,script))).digest('hex');
 assert.equal(index.integrity[script],scriptHash);
 assert.equal(script,'listening-player-'+scriptHash.slice(0,16)+'.js');
 const markup=readFileSync(join(dist,'pilot-v2/section/audio.html'),'utf8');
 assert.ok(markup.endsWith(`<script defer src="../../${script}" integrity="sha256-${Buffer.from(scriptHash,'hex').toString('base64')}"></script></html>`));
 assert.ok(markup.includes(`src="../../${waveName}"`));
 await prepareWorkbooks(join(root,'hosted'),app);
 writeFileSync(join(dist,script),'/* corrupted fixture */');
 await assert.rejects(prepareWorkbooks(join(root,'hosted'),app),/검증 목록/);
});
