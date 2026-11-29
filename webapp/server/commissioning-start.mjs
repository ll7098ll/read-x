import {existsSync} from 'node:fs';
import {isAbsolute,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createExamService} from './exam-service.mjs';
import {assertPlainFile,privateRuntimePath} from './maintenance-lock.mjs';
import {createReadxServer} from './web-server.mjs';
import {verifyProductionExamBundle} from '../scripts/verify-built-exam.mjs';
import {verifyPrivateArtifacts} from '../scripts/verify-private-artifacts.mjs';

export function allowLocalCommissioning(req,res){
  const origin=new URL(`http://localhost:${req.socket.localPort}`);
  const forwarded=Object.keys(req.headers).some(key=>key==='forwarded'||key.startsWith('x-forwarded-'));
  const trusted=req.socket.remoteAddress==='127.0.0.1'&&req.headers.host?.toLowerCase()===origin.host&&!forwarded&&
    (!req.headers.origin||req.headers.origin===origin.origin)&&(req.method!=='POST'||req.headers.origin===origin.origin);
  if(!trusted){res.writeHead(403,{'Cache-Control':'no-store'});res.end('서버의 localhost에서 사전 설정을 열어 주세요.');return false;}
  res.setHeader('Referrer-Policy','no-referrer');
  res.setHeader('X-Frame-Options','DENY');
  res.setHeader('Cache-Control','no-store');
  return true;
}

async function start(){
  const db=process.env.READX_EXAM_DB;
  if(!db||!isAbsolute(db)||!existsSync(db))throw Error('첫 운영자를 등록한 비공개 운영 DB의 절대 경로를 지정해 주세요.');
  for(const key of ['READX_RECOVERY_JOURNAL','READX_AUDIT_ANCHOR','READX_RECOVERY_ANCHOR']){
    const path=process.env[key];
    if(!path||!isAbsolute(path)||!existsSync(path))throw Error(`${key}에 초기 검증을 마친 비공개 파일을 지정해 주세요.`);
    assertPlainFile(privateRuntimePath(path));
  }
  const dbPath=privateRuntimePath(db);assertPlainFile(dbPath);
  const port=Number(process.env.READX_COMMISSION_PORT??5191);
  if(!Number.isInteger(port)||port<0||port>65535)throw Error('READX_COMMISSION_PORT를 확인해 주세요.');
  const dist=fileURLToPath(new URL('../dist',import.meta.url));
  await verifyProductionExamBundle(resolve(dist,'index.html'));
  verifyPrivateArtifacts(dist);
  process.env.READX_RUNTIME='production';
  const service=createExamService({dbPath,allowSetup:false,commissioning:true,proxyIps:[]});
  try{
    const server=await createReadxServer({service,dist,allowRequest:allowLocalCommissioning,cacheControl:'no-store'});
    await new Promise((ready,reject)=>{server.once('error',reject);server.listen(port,'127.0.0.1',ready);});
    console.log(`ReadX 운영 전 설정 http://localhost:${server.address().port}/#/teacher/manage`);
    for(const signal of ['SIGINT','SIGTERM'])process.once(signal,()=>{server.close(()=>{service.close();process.exit(0);});});
  }catch(error){service.close();throw error;}
}

if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  try{await start();}catch(error){console.error('운영 전 설정을 시작할 수 없습니다. '+error.message);process.exitCode=1;}
}
