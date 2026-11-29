import {createHash} from 'node:crypto';
import {lstatSync,readFileSync} from 'node:fs';
import {isAbsolute,join} from 'node:path';
import {assertPlainFile,privateRuntimePath} from './maintenance-lock.mjs';
import {readRelayJson} from './relay-json.mjs';
import {createNhnSms,nhnSmsOrigin} from './nhn-sms.mjs';

const configError=()=>Error('검토한 문자 릴레이 HTTPS 주소와 비공개 자격 증명을 확인해 주세요.');

export function createSmsRelay({url,token,provider,publicOrigin,request=fetch}){
 const link=publicOrigin+'/#/parent/notifications';
 const binding=createHash('sha256').update(JSON.stringify([url,provider,link])).digest('hex');
 return {provider,binding,async submit({id,phone}){
  try{
   const response=await request(url,{method:'POST',redirect:'error',signal:AbortSignal.timeout(8000),
    headers:{'Content-Type':'application/json',Authorization:'Bearer '+token,'Idempotency-Key':id},
    body:JSON.stringify({kind:'readx-guardian-report-ready',template:'guardian_report_ready_v1',to:phone,link})});
   if(response.ok){
    const reply=await readRelayJson(response);
    return reply?.status==='accepted'&&reply.idempotencyKey===id?'accepted':'retry';
   }
   await response.body?.cancel().catch(()=>{});
   return response.status>=500||[408,409,425,429].includes(response.status)?'retry':'rejected';
  }catch{return 'retry';}
 }};
}

export function readSmsRelay(binding,env=process.env){
 const path=env.READX_SMS_RELAY_FILE||(env.CREDENTIALS_DIRECTORY&&env.READX_SMS_RELAY_CREDENTIAL==='1'&&join(env.CREDENTIALS_DIRECTORY,'guardian-sms-relay.json'));
 if(!path){
  if(binding?.guardianSmsRelayOrigin||env.READX_SMS_RELAY_CREDENTIAL==='1')throw configError();
  return null;
 }
 if(!binding?.guardianSmsEnabled||!binding.guardianSmsRelayOrigin||!isAbsolute(path))throw configError();
 try{
  const file=privateRuntimePath(path);assertPlainFile(file);
  if(lstatSync(file).size>8192)throw configError();
  const data=JSON.parse(readFileSync(file,'utf8'));
  if(data.kind!=='readx-guardian-sms-relay'||typeof data.provider!=='string'||!data.provider.trim()||data.provider.length>200)throw configError();
  const provider=data.provider.trim(),publicOrigin=binding.publicOrigin;
  if(data.transport==='nhn-cloud'){
   if(binding.guardianSmsRelayOrigin!==nhnSmsOrigin||typeof data.appKey!=='string'||!/^[a-zA-Z0-9_-]{8,128}$/.test(data.appKey)||
      typeof data.secretKey!=='string'||!/^[\x21-\x7e]{16,512}$/.test(data.secretKey)||
      typeof data.sendNo!=='string'||!/^[0-9]{8,13}$/.test(data.sendNo)||'url' in data||'token' in data)throw configError();
   return createNhnSms({appKey:data.appKey,secretKey:data.secretKey,sendNo:data.sendNo,provider,publicOrigin});
  }
  const url=new URL(data.url);
  if(data.transport!==undefined||url.protocol!=='https:'||url.origin!==binding.guardianSmsRelayOrigin||
      url.username||url.password||url.hash||url.search||
      typeof data.token!=='string'||!/^[\x21-\x7e]{16,4096}$/.test(data.token))throw configError();
  return createSmsRelay({url:url.href,token:data.token,provider,publicOrigin});
 }catch{throw configError();}
}
