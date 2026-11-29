import {existsSync,readFileSync} from 'node:fs';
import {isAbsolute,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {DatabaseSync} from 'node:sqlite';
import {checkProductionReadiness} from '../scripts/check-production-readiness.mjs';
import {verifyProductionExamBundle} from '../scripts/verify-built-exam.mjs';
import {verifyPrivateArtifacts} from '../scripts/verify-private-artifacts.mjs';
import {assertNotMaintaining,assertPlainFile,privateRuntimePath} from './maintenance-lock.mjs';
import {productionOrigin,readBoundDeploymentState,sha256} from './production-binding.mjs';
import {backupCrypto} from './backup-crypto.mjs';
import {readDirectOriginToken} from './production-ingress.mjs';
import {createAccessLog} from './access-log.mjs';
import {createRecoveryJournal} from './recovery-journal.mjs';
import {createMfaSecurity} from './mfa-security.mjs';
import {verifyPersonalStore} from './verify-personal-store.mjs';
import {readSmsRelay} from './sms-relay.mjs';
import {readTuitionPaymentRelay} from './tuition-payment-relay.mjs';

const defaultDist=fileURLToPath(new URL('../dist',import.meta.url));
const productionKeys=['READX_MFA_KEYS','READX_AUDIT_KEYS','READX_DATA_KEYS','READX_RECOVERY_KEYS','READX_BACKUP_KEYS'];
function existingPrivatePath(key) {
  const supplied=process.env[key];
  if(!supplied||!isAbsolute(supplied)||!existsSync(supplied))throw Error(key+'에 기존 비공개 파일의 절대 경로가 필요합니다.');
  const path=privateRuntimePath(supplied);
  assertPlainFile(path);
  return path;
}

async function verifyProductionConfiguration(dist) {
  const issues=[];
  const paths={};
  for(const key of ['READX_READINESS_MANIFEST','READX_EXAM_DB','READX_RECOVERY_JOURNAL','READX_RECOVERY_ANCHOR','READX_AUDIT_ANCHOR']){
    try {
      paths[key]=existingPrivatePath(key);
    }catch{issues.push(key+'에 검토한 비공개 일반 파일의 절대 경로를 지정해 주세요.');}
  }
  const bundlePath=resolve(dist,'index.html');
  const result=await checkProductionReadiness({manifestPath:paths.READX_READINESS_MANIFEST,bundlePath});
  issues.push(...result.issues);
  const origin=productionOrigin(process.env.READX_PUBLIC_ORIGIN)?.origin;
  if(!origin)issues.push('운영 접속 주소 READX_PUBLIC_ORIGIN은 HTTPS 원점이어야 합니다.');
  else if(result.binding&&result.binding.publicOrigin!==origin)issues.push('검토한 HTTPS 주소와 운영 접속 주소가 일치해야 합니다.');
  const ingressMode=process.env.READX_INGRESS_MODE||'bridge';
  if(!['bridge','direct'].includes(ingressMode)||result.binding&&result.binding.ingressMode!==ingressMode){
    issues.push('검토한 운영 접속 방식과 READX_INGRESS_MODE를 일치시켜 주세요.');
  }
  let originToken;
  if(ingressMode==='direct'){
    try{originToken=readDirectOriginToken();}
    catch(error){issues.push(error.message);}
  }
  if(process.env.READX_COOKIE_SECURE!=='1')issues.push('운영 세션의 Secure 쿠키 설정이 필요합니다.');
  const keyPurposes=new Map();
  for(const name of productionKeys){
    try {
      const config=JSON.parse(process.env[name]);
      const keys=Object.values(config.keys);
      if(!Object.hasOwn(config.keys,config.activeId)||!keys.length||keys.some(v=>typeof v!=='string'||!/^[a-zA-Z0-9+/]{43}=$/.test(v)))
        throw Error();
      for(const key of keys){
        const fingerprint=sha256(Buffer.from(key,'base64'));
        const prior=keyPurposes.get(fingerprint);
        if(prior&&prior!==name)issues.push('용도가 다른 운영 키 구성에 같은 키가 있습니다. '+prior+' / '+name);
        keyPurposes.set(fingerprint,name);
      }
    }catch{issues.push(name+'에 분리 보관한 운영 키 구성이 필요합니다.');}
  }
  if(issues.length)throw Error('실제 개인정보 운영 준비가 완료되지 않았습니다.\n'+issues.join('\n'));
  backupCrypto({production:true});
  await verifyProductionExamBundle(bundlePath);
  verifyPrivateArtifacts(dist);
  return {paths,options:{productionBinding:result.binding,dist,originToken,approvedAssets:result.approvedAssets}};
}

function readReleaseAnchor(file,label){
  try{
    const anchor=JSON.parse(readFileSync(file,'utf8'));
    if(!anchor||anchor.v!==1)throw Error();
    return anchor;
  }catch{throw Error(label+'의 별도 기준점 파일을 확인해 주세요.');}
}

export async function checkProductionRelease({dist=defaultDist,now=Date.now}={}) {
  const {paths,options}=await verifyProductionConfiguration(dist);
  readSmsRelay(options.productionBinding);
  readTuitionPaymentRelay(options.productionBinding);
  const {examStartupOptions}=await import('./start.mjs');
  const {incidentCheck}=examStartupOptions(options);
  const incident=incidentCheck();
  if(incident==='INCIDENT_CONTROL_UNAVAILABLE')throw Error('운영 격리 상태를 확인할 수 없습니다.');
  const dbPath=paths.READX_EXAM_DB;
  assertNotMaintaining(dbPath);
  const auditAnchor=readReleaseAnchor(paths.READX_AUDIT_ANCHOR,'접속기록');
  const recoveryAnchor=readReleaseAnchor(paths.READX_RECOVERY_ANCHOR,'삭제 원장');
  const db=new DatabaseSync(dbPath,{readOnly:true,timeout:5000});
  try{
    // One SQLite snapshot binds the policy and all local records to the same point in time.
    db.exec('BEGIN');
    const state=readBoundDeploymentState(db,options.productionBinding,now());
    const checks=db.prepare('PRAGMA quick_check').all();
    if(checks.length!==1||checks[0].quick_check!=='ok')throw Error('운영 DB 무결성 검사에 실패했습니다.');
    createAccessLog({db,dbPath,readOnly:true}).verify(auditAnchor);
    createRecoveryJournal({db,dbPath,journalPath:paths.READX_RECOVERY_JOURNAL,anchor:recoveryAnchor,production:true,readOnly:true}).assertSynced();
    createMfaSecurity({dbPath,state});
    verifyPersonalStore({db,dbPath});
    assertNotMaintaining(dbPath);
    return {checked:true,incident,bundleSha256:options.productionBinding.bundleSha256,
      assetsSha256:options.productionBinding.assetsSha256,serverStarted:false};
  }finally{db.close();}
}

export async function startProduction({dist=defaultDist,now}={}) {
  const {options}=await verifyProductionConfiguration(dist);
  process.env.READX_RUNTIME='production';
  const {startExamServer}=await import('./start.mjs');
  return startExamServer({...options,now});
}

if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  try {
    const args=process.argv.slice(2);
    if(args.length===1&&args[0]==='--check-release')console.log(JSON.stringify(await checkProductionRelease()));
    else if(args.length)throw Error('운영 시작 또는 --check-release 명령을 확인해 주세요.');
    else{
      const server=await startProduction();
      const {watchShutdown}=await import('./start.mjs');
      console.log('ReadX 운영 서버 '+productionOrigin(process.env.READX_PUBLIC_ORIGIN).origin+'/#/exams');
      watchShutdown(server);
    }
  }catch(error){console.error(error.message);process.exitCode=1;}
}
