import {createServer} from 'node:http';
import {lstatSync,readFileSync} from 'node:fs';
import {isAbsolute,join} from 'node:path';
import {assertPlainFile,privateRuntimePath} from './maintenance-lock.mjs';
import {productionOrigin} from './production-binding.mjs';
import {publicDnsHostname} from './production-ingress.mjs';
import {createPrivacyVault} from './privacy-vault.mjs';
import {createTossCheckoutStore,initializeTossCheckoutDatabase} from './toss-checkout.mjs';
import {createTossCheckoutHandler} from './toss-checkout-http.mjs';
import {isTossSettlementCycle} from './toss-checkout-settlement.mjs';
import {incidentStatusReader} from './incident-control.mjs';

function loadSettings(env){
 const configPath=env.READX_TOSS_CHECKOUT_FILE||
  (env.CREDENTIALS_DIRECTORY&&join(env.CREDENTIALS_DIRECTORY,'checkout.toss-checkout.json'));
 const databasePath=env.READX_TOSS_CHECKOUT_DB;
 if(!configPath||!databasePath||!isAbsolute(configPath)||!isAbsolute(databasePath))throw Error();
 const file=privateRuntimePath(configPath),dbPath=privateRuntimePath(databasePath);
 assertPlainFile(file);assertPlainFile(dbPath);
 if(lstatSync(file).size>8192||file===dbPath)throw Error();
 const data=JSON.parse(readFileSync(file,'utf8'));
 const academy=productionOrigin(data.academyOrigin),checkout=productionOrigin(data.checkoutOrigin);
 const token=value=>typeof value==='string'&&/^[0-9a-f]{64}$/.test(value);
 const variant=value=>typeof value==='string'&&/^[A-Za-z0-9_-]{1,80}$/.test(value);
 if(data.kind!=='readx-toss-checkout'||!checkout||!academy||checkout.port||academy.port||checkout.origin===academy.origin||
    !publicDnsHostname(checkout.hostname)||!publicDnsHostname(academy.hostname)||
    typeof data.merchantId!=='string'||!/^[A-Za-z0-9][A-Za-z0-9_-]{2,79}$/.test(data.merchantId)||
    !/^live_gck_[a-zA-Z0-9_-]{16,200}$/.test(data.clientKey)||!/^live_gsk_[a-zA-Z0-9_-]{16,200}$/.test(data.secretKey)||
    !token(data.relayToken)||!token(data.proxyToken)||data.relayToken===data.proxyToken||
    !variant(data.paymentVariant)||!variant(data.agreementVariant)||!['none','full'].includes(data.taxMode)||!data.vaultKeys||
    data.refundEnabled!==undefined&&typeof data.refundEnabled!=='boolean'||
    data.incidentControlRequired!==undefined&&typeof data.incidentControlRequired!=='boolean'||
    data.incidentControlRequired&&env.READX_INCIDENT_FILE===undefined||
    data.settlementCycle!==undefined&&!isTossSettlementCycle(data.settlementCycle))throw Error();
 createPrivacyVault({dbPath,keyring:data.vaultKeys,production:true});
 return {dbPath,incidentCheck:incidentStatusReader(env.READX_INCIDENT_FILE),settings:{...data,academyOrigin:academy.origin,checkoutOrigin:checkout.origin,
  returnUrl:academy.origin+'/#/parent/account',mode:'live'}};
}

async function main(){
 const config=loadSettings(process.env);
 const args=process.argv.slice(2);
 if(args.length===1&&args[0]==='--initialize'){
  initializeTossCheckoutDatabase(config);
  console.log('결제창 저장소를 초기화했습니다.');
  return;
 }
 if(args.length===2&&args[0]==='--link-payment-key'&&!process.stdin.isTTY){
  let key='';
  process.stdin.setEncoding('utf8');
  for await(const chunk of process.stdin){
   key+=chunk;
   if(key.length>205)throw Error();
  }
  const store=createTossCheckoutStore(config);
  try{
   if(!await store.linkPaymentKey(args[1],key.replace(/\r?\n$/,'')))throw Error();
   console.log('승인 거래의 결제 키를 확인해 암호화했습니다.');
  }finally{store.stop();}
  return;
 }
 if(args.length)throw Error();
 const port=Number(process.env.READX_TOSS_CHECKOUT_PORT||5196);
 if(!Number.isSafeInteger(port)||port<1024||port>65535)throw Error();
 const store=createTossCheckoutStore(config);
 const onError=()=>console.error('결제창의 저장 또는 요청 상태를 확인해 주세요.');
 const server=createServer({requestTimeout:15000,headersTimeout:10000},
  createTossCheckoutHandler({settings:config.settings,store,onError,incidentCheck:config.incidentCheck}));
 const stop=()=>{
  server.close(()=>{store.stop();});
  server.closeIdleConnections();
 };
 process.once('SIGTERM',stop);process.once('SIGINT',stop);
 server.once('error',()=>{store.stop();onError();process.exitCode=1;});
 server.listen(port,'127.0.0.1',()=>console.log('결제창 서비스가 루프백에서 시작되었습니다.'));
}

try{await main();}catch{console.error('검토한 결제창 비공개 설정과 저장소를 확인해 주세요.');process.exitCode=1;}
