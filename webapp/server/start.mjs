import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createExamService} from './exam-service.mjs';
import {trustedProxies} from './access-context.mjs';
import {productionRequestGuard} from './production-binding.mjs';
import {createReadxServer} from './web-server.mjs';
import {isOriginToken} from './production-ingress.mjs';
import {incidentStatusReader} from './incident-control.mjs';

const root=fileURLToPath(new URL('..',import.meta.url));
export function examStartupOptions({productionBinding,originToken,approvedAssets}={}) {
  const productionConfigured=process.env.READX_RUNTIME==='production'||process.env.READX_PUBLIC_ORIGIN||process.env.READX_READINESS_MANIFEST;
  if(productionConfigured&&!productionBinding)throw Error('운영 설정은 npm run start:production으로 실행해 주세요.');
  const port=Number(process.env.READX_EXAM_PORT||5186),host=process.env.READX_EXAM_HOST||'127.0.0.1';
  if(!Number.isInteger(port)||port<0||port>65535)throw Error('READX_EXAM_PORT를 확인해 주세요.');
  const proxies=trustedProxies();
  if(productionBinding&&!proxies.size)throw Error('HTTPS 운영에 실제 신뢰 프록시 IP가 필요합니다.');
  const direct=productionBinding?.ingressMode==='direct';
  if(direct&&(host!=='127.0.0.1'||port===0||proxies.size!==1||!proxies.has('127.0.0.1')||!isOriginToken(originToken))){
    throw Error('국내 서버 직접 연결에는 루프백 원본·신뢰 프록시와 내부 접속 키가 필요합니다.');
  }
  if((direct||productionBinding?.assetsSha256)&&!approvedAssets)throw Error('운영에 검토한 전체 배포 자산이 필요합니다.');
  if(productionBinding?.incidentControlRequired&&process.env.READX_INCIDENT_FILE===undefined){
    throw Error('검토한 운영 격리 설정에 READX_INCIDENT_FILE이 필요합니다.');
  }
  const incidentCheck=productionBinding?incidentStatusReader(process.env.READX_INCIDENT_FILE):undefined;
  return {port,host,proxies,direct,incidentCheck};
}

export async function startExamServer({productionBinding,dist=resolve(root,'dist'),now,originToken,approvedAssets}={}) {
  const {port,host,proxies,direct,incidentCheck}=examStartupOptions({productionBinding,originToken,approvedAssets});
  let service;
  const server=await createReadxServer({
    service:{handler:(req,res)=>service.handler(req,res)},dist,
    ...(productionBinding?{allowRequest:productionRequestGuard(productionBinding.publicOrigin,proxies,direct?{originToken}:undefined),
      approvedIndexSha256:productionBinding.bundleSha256,approvedAssets,checkHealth:name=>service.checkHealth(name)}:{})
  });
  service=createExamService({dbPath:process.env.READX_EXAM_DB||resolve(root,'.exam-data','readx.sqlite'),
    proxyIps:[...proxies],productionBinding,incidentCheck,now});
  try {
    await new Promise((ready,reject)=>{
      server.once('error',reject);
      server.listen(port,host,()=>{server.removeListener('error',reject);ready();});
    });
  }catch(error){service.close();throw error;}
  server.once('close',()=>service.close());
  return server;
}

export function watchShutdown(server){
  for(const signal of ['SIGINT','SIGTERM'])process.once(signal,()=>{server.close(()=>process.exit(0));});
}

if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  try{
    const server=await startExamServer();
    const {address,port,family}=server.address();
    console.log(`ReadX 모의고사: http://${family==='IPv6'?'['+address+']':address}:${port}/#/exams`);
    watchShutdown(server);
  }catch(error){console.error(error.message);process.exitCode=1;}
}
