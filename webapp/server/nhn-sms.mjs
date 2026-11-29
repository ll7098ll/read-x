import {createHash} from 'node:crypto';
import {readRelayJson} from './relay-json.mjs';

export const nhnSmsOrigin='https://sms.api.nhncloudservice.com';
const minute=60_000;
const kst=at=>new Date(at+9*60*minute).toISOString().slice(0,19).replace('T',' ');
const success=reply=>reply?.header?.isSuccessful===true&&reply.header.resultCode===0;
const requestId=value=>typeof value==='string'&&/^[a-zA-Z0-9]{1,25}$/.test(value);
const finalClientError=status=>status>=400&&status<500&&![408,409,425,429].includes(status);

export function createNhnSms({appKey,secretKey,sendNo,provider,publicOrigin,request=fetch}){
 const endpoint=nhnSmsOrigin+'/sms/v3.0/appKeys/'+appKey+'/sender/mms';
 const link=publicOrigin+'/#/parent/notifications';
 const binding=createHash('sha256').update(JSON.stringify([endpoint,sendNo,provider,link,'v1'])).digest('hex');
 const headers={'X-Secret-Key':secretKey,'Content-Type':'application/json;charset=UTF-8'};
 const receive=async(url,method,body)=>{
  const response=await request(url,{method,headers,redirect:'error',signal:AbortSignal.timeout(8000),body});
  if(!response.ok){
   await response.body?.cancel().catch(()=>{});
   return {status:response.status,reply:null};
  }
  return {status:response.status,reply:await readRelayJson(response,16_384)};
 };
 const send=async(id,recipientNo)=>{
  const body=JSON.stringify({
   title:'ReadX 학습 알림',body:'학습 리포트가 공개되었습니다. 로그인 후 확인해 주세요.\n'+link,
   sendNo,senderGroupingKey:id,recipientList:[{recipientNo,recipientGroupingKey:id}],
  });
  const {status,reply}=await receive(endpoint,'POST',body);
  if(finalClientError(status))return 'rejected';
  const data=reply?.body?.data,list=data?.sendResultList;
  if(!success(reply)||data?.senderGroupingKey!==id||!requestId(data.requestId)||
     !Array.isArray(list)||list.length!==1)return 'retry';
  const [result]=list;
  if(result?.recipientNo!==recipientNo||result.recipientGroupingKey!==id||
     !Number.isSafeInteger(result.resultCode)||!Number.isSafeInteger(result.recipientSeq)||result.recipientSeq<1)return 'retry';
  if(data.statusCode==='3'||result.resultCode!==0)return 'rejected';
  return data.statusCode==='2'?'accepted':'retry';
 };
 const lookup=async(id,recipientNo,createdAt,attemptedAt)=>{
  const query=new URLSearchParams({startCreateDate:kst(createdAt-5*minute),endCreateDate:kst(attemptedAt+5*minute),
   senderGroupingKey:id,recipientGroupingKey:id,pageNum:'1',pageSize:'2'});
  const {reply}=await receive(endpoint+'?'+query,'GET');
  const page=reply?.body;
  if(!success(reply)||page?.totalCount!==1||page.pageNum!==1||!Array.isArray(page.data)||page.data.length!==1)return 'retry';
  const [item]=page.data;
  if(item?.senderGroupingKey!==id||item.recipientGroupingKey!==id||item.recipientNo!==recipientNo||
     item.sendNo!==sendNo||item.messageType!=='LMS'||!requestId(item.requestId))return 'retry';
  if(['1','2','3'].includes(item.msgStatus))return 'accepted';
  return ['0','4','5','6'].includes(item.msgStatus)?'rejected':'retry';
 };
 return {provider,binding,async submit({id,phone,attempt,createdAt,attemptedAt}){
  if(typeof id!=='string'||!/^[a-f0-9]{64}$/.test(id)||typeof phone!=='string'||!/^\+8210[0-9]{8}$/.test(phone)||
     !Number.isSafeInteger(attempt)||attempt<1||!Number.isSafeInteger(createdAt)||!Number.isSafeInteger(attemptedAt)||
     createdAt<=0||attemptedAt<createdAt)return 'rejected';
  const recipientNo='0'+phone.slice(3);
  try{
   // The outbox commits the attempt before sending. An uncertain POST is followed only by lookups.
   return attempt===1?await send(id,recipientNo):await lookup(id,recipientNo,createdAt,attemptedAt);
  }catch{return 'retry';}
 }};
}
