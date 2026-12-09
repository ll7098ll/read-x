import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {mkdir,mkdtemp,readFile,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {setTimeout as pause} from 'node:timers/promises';
import {probeHealth} from './check-health.mjs';
import {createHealthDelivery,readMonitorConfig,runHealthMonitor} from './health-monitor.mjs';
import {readPublicAssets} from './public-assets.mjs';
import {createReadxServer} from './web-server.mjs';

async function fixture(t){
 const folder=await mkdtemp(join(tmpdir(),'readx-health-monitor-'));
 const codes={live:'OK',ready:'OK',operations:'OK'};
 const server=createServer((req,res)=>{
   const name=req.url?.slice('/health/'.length),code=codes[name];
   if(req.headers.host!==`localhost:${server.address().port}`||!code){res.writeHead(404).end();return;}
   res.writeHead(code==='OK'?200:503,{'Content-Type':'application/json'});
   res.end(JSON.stringify({check:name,ok:code==='OK',code,privateValue:'SYNTHETIC-DO-NOT-RELAY'}));
 });
 await new Promise(resolve=>server.listen(0,'localhost',resolve));
 t.after(async()=>{
  server.closeAllConnections();
  await new Promise(resolve=>server.close(resolve));
  await rm(folder,{recursive:true,force:true});
 });
 const config={port:server.address().port,label:'test-academy',path:join(folder,'test.ops-monitor.sqlite'),target:{kind:'log'}};
 const messages=[];
 let at=Date.UTC(2026,10,26);
 const poll=(opts={},wait=30000)=>{at+=wait;return runHealthMonitor({config,now:()=>at,deliver:async event=>messages.push(event),...opts});};
 return {folder,config,codes,poll,messages};
}

test('an unrequested deployment asset change opens a monitor incident and a verified restart resolves it',async t=>{
 const folder=await mkdtemp(join(tmpdir(),'readx-asset-monitor-'));
 const dist=join(folder,'dist'),workbooks=join(dist,'workbooks'),workbook=join(workbooks,'lesson.html');
 let server;
 const close=async()=>{
  if(!server?.listening)return;
  server.closeAllConnections();
  await new Promise(resolve=>server.close(resolve));
 };
 t.after(async()=>{await close();await rm(folder,{recursive:true,force:true});});
 await mkdir(workbooks,{recursive:true});
 await writeFile(join(dist,'index.html'),'<h1>Fixture</h1>');
 const contents='<p>Approved lesson</p>';
 await writeFile(workbook,contents);
 const {files}=await readPublicAssets(dist);
 const start=async port=>{
  server=await createReadxServer({service:{handler(_req,res){res.writeHead(204).end();}},dist,
   approvedIndexSha256:files.get('index.html'),approvedAssets:files,checkHealth:()=> 'OK',assetCheckIntervalMs:20});
  await new Promise((resolve,reject)=>{
   server.once('error',reject);
   server.listen(port,'localhost',()=>{server.off('error',reject);resolve();});
  });
 };
 await start(0);
 const port=server.address().port,messages=[];
 const config={port,label:'asset-watch-test',path:join(folder,'test.ops-monitor.sqlite'),target:{kind:'log'}};
 let at=Date.UTC(2026,10,29);
 const poll=()=>runHealthMonitor({config,now:()=>at+=30_000,deliver:async event=>messages.push(event)});
 const ready=async ()=>(await probeHealth(port,'ready')).checks[0].code;
 const waitForChange=async()=>{
  for(let step=0;step<80;step++){
   const code=await ready();
   if(code==='BUNDLE_ASSETS_CHANGED')return;
   assert.equal(code,'OK');
   await pause(25);
  }
  assert.fail('Approved assets changed without an alert');
 };
 assert.equal((await poll()).healthOk,true);
 // Use only health probes while the altered file is still unrequested.
 await writeFile(workbook,'changed lesson');
 await waitForChange();
 assert.equal((await probeHealth(port,'live')).ok,true);
 await poll();await poll();
 assert.deepEqual(messages.map(e=>[e.check,e.status,e.code]),[['ready','opened','BUNDLE_ASSETS_CHANGED']]);
 assert.ok(!JSON.stringify(messages).includes('lesson.html'));
 await writeFile(workbook,contents);
 assert.equal(await ready(),'BUNDLE_ASSETS_CHANGED');
 await close();
 await start(port);
 assert.equal(await ready(),'OK');
 await poll();await poll();
 assert.equal(messages.at(-1).status,'resolved');
 assert.equal(messages.at(-1).incidentId,messages[0].incidentId);
 await writeFile(join(workbooks,'unapproved.html'),'<p>Unexpected copy</p>');
 await waitForChange();
 assert.equal((await fetch('http://localhost:'+port+'/workbooks/unapproved.html')).status,404);
});

test('independent local probes signal a sustained failure, change and recovery without cascading alerts',async t=>{
 const f=await fixture(t);
 assert.equal((await f.poll()).healthOk,true);
 f.codes.live='SERVICE_CLOSED';f.codes.ready='DATABASE_UNAVAILABLE';f.codes.operations='OPS_JOB_FAILED';
 assert.equal((await f.poll()).queued,0);
 assert.equal((await f.poll()).delivered,1);
 await f.poll();
 assert.deepEqual(f.messages.map(e=>[e.check,e.status,e.code]),[['live','opened','SERVICE_CLOSED']]);
 f.codes.live='OK';f.codes.ready='OK';
 await f.poll();
 await f.poll();
 assert.deepEqual(f.messages.map(e=>[e.check,e.status,e.code]),[
  ['live','opened','SERVICE_CLOSED'],['live','resolved','OK'],['operations','opened','OPS_JOB_FAILED']
 ]);
 f.codes.operations='OPS_ARTIFACT_MISSING';
 await f.poll();await f.poll();
 f.codes.operations='OK';
 await f.poll();await f.poll();
 assert.deepEqual(f.messages.slice(2).map(e=>[e.status,e.code]),[
  ['opened','OPS_JOB_FAILED'],['changed','OPS_ARTIFACT_MISSING'],['resolved','OK']
 ]);
 assert.equal(new Set(f.messages.slice(2).map(e=>e.incidentId)).size,1);
 assert.equal(f.messages[0].incidentId,f.messages[1].incidentId);
 assert.ok(!JSON.stringify(f.messages).includes('SYNTHETIC-DO-NOT-RELAY'));
 f.codes.operations='SYNTHETIC_UNLISTED_CODE';
 await f.poll();await f.poll();
 assert.equal(f.messages.at(-1).code,'CHECK_FAILED');
 assert.ok(!JSON.stringify(f.messages).includes('SYNTHETIC_UNLISTED_CODE'));
 f.codes.ready='BUNDLE_ASSETS_CHANGED';
 await f.poll();await f.poll();
 assert.deepEqual(f.messages.slice(-1).map(e=>[e.check,e.status,e.code]),[['ready','opened','BUNDLE_ASSETS_CHANGED']]);
 for(const code of ['INCIDENT_ISOLATED','INCIDENT_CONTROL_UNAVAILABLE','OK']){
  f.codes.ready=code;
  await f.poll();await f.poll();
  assert.equal(f.messages.at(-1).code,code);
 }
 assert.deepEqual(f.messages.slice(-3).map(e=>e.status),['changed','changed','resolved']);
});

test('undelivered events survive restarting the monitor and retry in order with stable idempotency keys',async t=>{
 const f=await fixture(t),attempts=[];
 f.codes.ready='AUDIT_UNAVAILABLE';
 await f.poll();
 const faulty=async event=>{attempts.push(event);throw Error('SYNTHETIC-PRIVATE-ERROR');};
 const failed=await f.poll({deliver:faulty});
 assert.deepEqual([failed.ok,failed.code,failed.pending],[false,'MONITOR_DELIVERY_FAILED',1]);
 const waiting=await f.poll({deliver:faulty},10000);
 assert.equal(waiting.pending,1);assert.equal(attempts.length,1);
 f.codes.ready='OK';
 await f.poll({deliver:faulty},30000);
 assert.equal(attempts[0].id,attempts[1].id);
 let recovering=await f.poll({},30000);
 assert.equal(recovering.queued,1);assert.equal(recovering.pending,2);
 recovering=await f.poll({},30000);
 assert.equal(recovering.pending,0);
 assert.deepEqual(f.messages.map(e=>e.status),['opened','resolved']);
 assert.equal(f.messages[0].id,attempts[0].id);
 assert.equal(f.messages[1].incidentId,attempts[0].id);
 await assert.rejects(f.poll({config:{...f.config,label:'new-destination'}}),/MONITOR_STATE_BINDING_CHANGED/);
 assert.ok(!JSON.stringify(failed).includes('SYNTHETIC-PRIVATE-ERROR'));
});

test('the monitor refuses an application database and does not forward injected fields from its queue',async t=>{
 const f=await fixture(t),application=join(f.folder,'application.ops-monitor.sqlite');
 let db=new DatabaseSync(application);
 db.exec("CREATE TABLE exam_state(body TEXT); INSERT INTO exam_state VALUES('private app row')");
 db.close();
 await assert.rejects(f.poll({config:{...f.config,path:application}}),/MONITOR_STATE_INVALID/);
 db=new DatabaseSync(application,{readOnly:true});
 assert.equal(db.prepare('SELECT body FROM exam_state').get().body,'private app row');db.close();
 f.codes.operations='OPS_WORKER_STALE';
 await f.poll();
 await f.poll({deliver:async()=>{throw Error('simulated outage');}});
 db=new DatabaseSync(f.config.path);
 const row=db.prepare('SELECT seq,event FROM monitor_outbox').get();
 db.prepare('UPDATE monitor_outbox SET event=?,next_at=0 WHERE seq=?')
  .run(JSON.stringify({...JSON.parse(row.event),name:'SYNTHETIC-PERSONAL-TEXT'}),row.seq);
 db.close();
 await f.poll();
 assert.equal(f.messages.length,1);
 assert.equal(f.messages[0].name,undefined);
});

test('webhook transport uses HTTPS, a fixed event body and a stable request key without following redirects',async t=>{
 const f=await fixture(t),secretPath=join(f.folder,'destination.json');
 const env={READX_MONITOR_STATE:f.config.path,READX_MONITOR_SINK:'webhook',READX_MONITOR_WEBHOOK_FILE:secretPath};
 await writeFile(secretPath,JSON.stringify({kind:'readx-monitor-webhook',url:'http://relay.example.test/path'}));
 assert.throws(()=>readMonitorConfig(env),/MONITOR_CONFIG_INVALID/);
 await writeFile(secretPath,JSON.stringify({kind:'readx-monitor-webhook',url:'https://relay.example.test/path',token:'synthetic-token'}));
 const config=readMonitorConfig(env),seen=[];
 const event={id:'synthetic-stable-id',kind:'readx-health-event'};
 const send=createHealthDelivery(config.target,{request:async(url,options)=>{
  seen.push({url,...options});return new Response(null,{status:202});
 }});
 await send(event);
 assert.equal(seen[0].url,'https://relay.example.test/path');
 assert.equal(seen[0].redirect,'error');
 assert.equal(seen[0].headers.Authorization,'Bearer synthetic-token');
 assert.equal(seen[0].headers['Idempotency-Key'],event.id);
 assert.deepEqual(JSON.parse(seen[0].body),event);
 const reject=createHealthDelivery(config.target,{request:async()=>new Response(null,{status:503})});
 await assert.rejects(reject(event),/MONITOR_DELIVERY_FAILED/);
 assert.ok((await readFile(secretPath,'utf8')).includes('synthetic-token'));
});
