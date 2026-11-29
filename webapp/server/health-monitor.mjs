import {createHash,randomUUID} from 'node:crypto';
import {closeSync,lstatSync,openSync,readFileSync} from 'node:fs';
import {isAbsolute,join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {DatabaseSync} from 'node:sqlite';
import {setTimeout as pause} from 'node:timers/promises';
import {privateRuntimePath,assertPlainFile,acquireFileLease} from './maintenance-lock.mjs';
import {healthChecks} from './health-probe.mjs';
import {probeHealth} from './check-health.mjs';

const allowedCodes=new Set(['OK','PROBE_UNREACHABLE','PROBE_RESPONSE_INVALID','PROBE_CHECK_FAILED','SERVICE_CLOSED',
 'DATABASE_UNAVAILABLE','DEPLOYMENT_POLICY_REQUIRED','BUNDLE_ASSETS_CHANGED','AUDIT_UNAVAILABLE','RECOVERY_SYNC_REQUIRED','MAINTENANCE_REQUIRED',
 'INCIDENT_ISOLATED','INCIDENT_CONTROL_UNAVAILABLE',
 'OPS_NOT_CONFIGURED','OPS_WORKER_STALE','OPS_ARTIFACT_MISSING','OPS_ARTIFACT_EXPIRED','OPS_JOB_FAILED','OPS_CHECKS_PENDING','OPS_UNAVAILABLE',
 'OPS_CUSTODY_REQUIRED','OPS_CUSTODY_PENDING','OPS_CUSTODY_UNAVAILABLE','OPS_CUSTODY_INVALID','OPS_CUSTODY_STALE',
 'OPS_CUSTODY_CAPACITY','OPS_CUSTODY_BUNDLE_PENDING','OPS_CUSTODY_BUNDLE_INVALID','OPS_CUSTODY_BUNDLE_EXPIRED',
 'OPS_LEDGER_INVALID','OPS_CLOCK_INVALID','OPS_POLICY_MISMATCH','OPS_DATABASE_MISMATCH']);
const fail=code=>{throw Object.assign(Error(code),{code});};
const envelopeKind='readx-health-event';
const queueLimit=300,batchSize=8,intervalMs=30000;
const safeCode=code=>allowedCodes.has(code)?code:'CHECK_FAILED';
const validId=value=>typeof value==='string'&&/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(value);
const publicStatus=status=>Object.fromEntries(healthChecks.map(check=>[check,
  safeCode(status.find(row=>row.check_name===check)?.code??'OK')]));

function targetFor(env){
 const sink=env.READX_MONITOR_SINK??'log';
 if(sink==='log')return {kind:'log'};
 if(sink!=='webhook')fail('MONITOR_CONFIG_INVALID');
 const path=env.READX_MONITOR_WEBHOOK_FILE||(env.CREDENTIALS_DIRECTORY&&join(env.CREDENTIALS_DIRECTORY,'monitor-webhook.json'));
 if(!path||!isAbsolute(path))fail('MONITOR_CONFIG_INVALID');
 let settings,url;
 try{
  assertPlainFile(path);
  const info=lstatSync(path);if(info.size>8192)fail('MONITOR_CONFIG_INVALID');
  settings=JSON.parse(readFileSync(path,'utf8'));url=new URL(settings.url);
 }catch{fail('MONITOR_CONFIG_INVALID');}
 if(settings.kind!=='readx-monitor-webhook'||url.protocol!=='https:'||url.username||url.password||url.hash||
   (settings.token!==undefined&&(typeof settings.token!=='string'||!/^[\x21-\x7e]{1,4096}$/.test(settings.token)))){
  fail('MONITOR_CONFIG_INVALID');
 }
 return {kind:'webhook',url:url.href,token:settings.token};
}

export function readMonitorConfig(env=process.env){
 const port=Number(env.READX_EXAM_PORT||5186),label=env.READX_MONITOR_LABEL??'readx-academy';
 const path=env.READX_MONITOR_STATE,spacing=Number(env.READX_MONITOR_INTERVAL_MS||intervalMs);
 if(!path||!isAbsolute(path)||!path.toLowerCase().endsWith('.ops-monitor.sqlite')||
   !Number.isInteger(port)||port<1||port>65535||!Number.isInteger(spacing)||spacing<10000||spacing>300000||
   !/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,62}$/.test(label)){
  fail('MONITOR_CONFIG_INVALID');
 }
 return {port,label,path:privateRuntimePath(path),intervalMs:spacing,target:targetFor(env)};
}

export function createHealthDelivery(target,{request=fetch,print=value=>console.log(JSON.stringify(value))}={}){
 if(target.kind==='log')return async event=>{await print(event);};
 return async event=>{
  const response=await request(target.url,{method:'POST',redirect:'error',signal:AbortSignal.timeout(8000),
    headers:{'Content-Type':'application/json','Idempotency-Key':event.id,
      ...(target.token?{Authorization:'Bearer '+target.token}:{})},body:JSON.stringify(event)});
  void response.body?.cancel().catch(()=>{});
  if(!response.ok)fail('MONITOR_DELIVERY_FAILED');
 };
}

function openState(config){
 const path=privateRuntimePath(config.path);
 assertPlainFile(path);
 if(!lstatSync(path,{throwIfNoEntry:false}))closeSync(openSync(path,'wx',0o600));
 if(lstatSync(path).nlink!==1)fail('MONITOR_STATE_INVALID');
 const db=new DatabaseSync(path);
 try{
  const tables=db.prepare("SELECT name FROM sqlite_schema WHERE name NOT LIKE 'sqlite_%'").all();
  if(tables.some(row=>!['monitor_config','monitor_checks','monitor_outbox'].includes(row.name)))fail('MONITOR_STATE_INVALID');
  db.exec(`PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL; PRAGMA secure_delete=ON;
   CREATE TABLE IF NOT EXISTS monitor_config (id INTEGER PRIMARY KEY CHECK(id=1), fingerprint TEXT NOT NULL);
   CREATE TABLE IF NOT EXISTS monitor_checks (
    check_name TEXT PRIMARY KEY, code TEXT NOT NULL, observed_code TEXT NOT NULL, streak INTEGER NOT NULL,
    incident_id TEXT, observed_at INTEGER NOT NULL);
   CREATE TABLE IF NOT EXISTS monitor_outbox (
    seq INTEGER PRIMARY KEY AUTOINCREMENT,event TEXT NOT NULL,attempts INTEGER NOT NULL,next_at INTEGER NOT NULL);
  `);
  const fingerprint=createHash('sha256').update(JSON.stringify([config.port,config.label,config.target.kind,config.target.url??null])).digest('hex');
  db.prepare('INSERT OR IGNORE INTO monitor_config VALUES(1,?)').run(fingerprint);
  if(db.prepare('SELECT fingerprint FROM monitor_config WHERE id=1').get().fingerprint!==fingerprint){
   fail('MONITOR_STATE_BINDING_CHANGED');
  }
  return db;
 }catch(e){db.close();throw e;}
}

function observe(db,report,at,label){
 if(!Array.isArray(report?.checks)||report.checks.length!==healthChecks.length||
    !healthChecks.every(check=>report.checks.some(item=>item?.check===check&&typeof item.ok==='boolean'&&
      typeof item.code==='string'&&item.ok===(item.code==='OK')))||report.ok!==report.checks.every(check=>check.ok)||
    !Number.isSafeInteger(at)||at<1)fail('MONITOR_PROBE_INVALID');
 const live=report.checks.find(item=>item.check==='live');
 const samples=healthChecks.filter(check=>check==='live'||live.ok).map(check=>report.checks.find(item=>item.check===check));
 const get=db.prepare('SELECT * FROM monitor_checks WHERE check_name=?');
 const put=db.prepare(`INSERT INTO monitor_checks VALUES(?,?,?,?,?,?) ON CONFLICT(check_name) DO UPDATE SET
  code=excluded.code,observed_code=excluded.observed_code,streak=excluded.streak,incident_id=excluded.incident_id,observed_at=excluded.observed_at`);
 const enqueue=db.prepare('INSERT INTO monitor_outbox(event,attempts,next_at) VALUES(?,0,?)');
 let added=0;
 db.exec('BEGIN IMMEDIATE');
 try{
  if(!live.ok)db.prepare("UPDATE monitor_checks SET streak=0 WHERE check_name<>'live'").run();
  let count=db.prepare('SELECT count(*) n FROM monitor_outbox').get().n;
  for(const sample of samples){
   const name=sample.check;
   const code=safeCode(sample.code);
   const previous=get.get(name);
   if(previous&&at<previous.observed_at)fail('MONITOR_CLOCK_INVALID');
   if(previous&&at===previous.observed_at)continue;
   const streak=previous?.observed_code===code?Math.min(previous.streak+1,2):1;
   let known=previous?.code??'OK',incidentId=previous?.incident_id??null;
   if(streak>=2&&code!==known){
    if(count>=queueLimit)fail('MONITOR_OUTBOX_FULL');
    const id=randomUUID(),status=code==='OK'?'resolved':known==='OK'?'opened':'changed';
    if(status==='opened')incidentId=id;
    enqueue.run(JSON.stringify({kind:envelopeKind,id,incidentId,label,check:name,status,code,at}),at);
    if(code==='OK')incidentId=null;
    known=code;count++;added++;
   }
   put.run(name,known,code,streak,incidentId,at);
  }
  db.exec('COMMIT');
 }catch(e){db.exec('ROLLBACK');throw e;}
 return added;
}

async function flush(db,at,label,deliver){
 let delivered=0,failed=false;
 for(const row of db.prepare('SELECT * FROM monitor_outbox ORDER BY seq LIMIT ?').all(batchSize)){
  if(row.next_at>at)break;
  let saved;
  try{saved=JSON.parse(row.event);}catch{fail('MONITOR_STATE_INVALID');}
  const {kind,id,incidentId,check,status,code,at:observedAt}=saved??{};
  if(kind!==envelopeKind||saved.label!==label||!validId(id)||!validId(incidentId)||!healthChecks.includes(check)||
    !['opened','changed','resolved'].includes(status)||!Number.isSafeInteger(observedAt)||observedAt<1||
    (code!=='CHECK_FAILED'&&!allowedCodes.has(code))||(code==='OK')!==(status==='resolved')){
   fail('MONITOR_STATE_INVALID');
  }
  try{await deliver({kind,id,incidentId,label,check,status,code,at:observedAt});}
  catch{
   const attempts=Math.min(row.attempts+1,10);
   db.prepare('UPDATE monitor_outbox SET attempts=?,next_at=? WHERE seq=?').run(attempts,at+Math.min(900000,30000*2**(attempts-1)),row.seq);
   failed=true;
   break;
  }
  db.prepare('DELETE FROM monitor_outbox WHERE seq=?').run(row.seq);
  delivered++;
 }
 return {delivered,failed};
}

export async function runHealthMonitor({config,probe=probeHealth,deliver=createHealthDelivery(config.target),now=Date.now}){
 const path=privateRuntimePath(config.path);
 const release=acquireFileLease(path+'.run.lock','readx-health-monitor');
 let db;
 try{
  db=openState(config);
  const report=await probe(config.port),at=now();
  let queued=0,full=false;
  try{queued=observe(db,report,at,config.label);}catch(e){if(e.code!=='MONITOR_OUTBOX_FULL')throw e;full=true;}
  const delivery=await flush(db,at,config.label,deliver);
  const pending=db.prepare('SELECT count(*) n FROM monitor_outbox').get().n;
  return {ok:!delivery.failed&&!full,healthOk:report.ok,code:full?'MONITOR_OUTBOX_FULL':delivery.failed?'MONITOR_DELIVERY_FAILED':'OK',
    sink:config.target.kind,queued,delivered:delivery.delivered,pending,checks:publicStatus(db.prepare('SELECT check_name,code FROM monitor_checks').all())};
 }finally{try{db?.close();}finally{release();}}
}

if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const args=process.argv.slice(2);
 try{
  if(args.length>1||args.length===1&&args[0]!=='--watch')fail('MONITOR_CONFIG_INVALID');
  const config=readMonitorConfig(),watch=args[0]==='--watch',controller=new AbortController();
  const stop=()=>controller.abort();
  for(const signal of ['SIGINT','SIGTERM'])process.once(signal,stop);
  try{
   do{
    const report=await runHealthMonitor({config});
    if(!watch||!report.ok||report.queued||report.delivered)console.log(JSON.stringify(report));
    if(!watch){if(!report.ok||!report.healthOk||report.pending)process.exitCode=1;break;}
    await pause(config.intervalMs,undefined,{signal:controller.signal}).catch(error=>{if(error.name!=='AbortError')throw error;});
   }while(!controller.signal.aborted);
  }finally{for(const signal of ['SIGINT','SIGTERM'])process.removeListener(signal,stop);}
 }catch(error){
  console.error(JSON.stringify({ok:false,code:/^MONITOR_[A-Z_]+$/.test(error.code??'')?error.code:'MONITOR_RUNTIME_FAILED'}));
  process.exitCode=1;
 }
}
