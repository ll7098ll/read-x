import {constants,closeSync,fchmodSync,fstatSync,fsyncSync,lstatSync,openSync,readSync,writeFileSync} from 'node:fs';
import {randomUUID} from 'node:crypto';
import {dirname,isAbsolute,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {acquireFileLease,privateRuntimePath} from './maintenance-lock.mjs';

const kind='readx-incident-control';
const maxRecordBytes=1024;
const idPattern=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const referencePattern=/^[A-Za-z][A-Za-z0-9._-]{2,59}$/;
const actions=new Set(['initialize','isolate','resume','status']);
export const isIncidentCode=code=>code==='INCIDENT_ISOLATED'||code==='INCIDENT_CONTROL_UNAVAILABLE';
const configuredPath=value=>{
 if(typeof value!=='string'||!isAbsolute(value)||!value.endsWith('.incident-control.ndjson')){
  throw Error('READX_INCIDENT_FILE에 운영 제어 파일의 절대 경로를 지정해 주세요.');
 }
 return privateRuntimePath(value);
};

function assertRegular(file){
 const state=lstatSync(file);
 if(!state.isFile()||state.isSymbolicLink()||state.nlink!==1)throw Error('운영 제어 파일은 단일 일반 파일이어야 합니다.');
}

function latest(file){
 assertRegular(file);
 const fd=openSync(file,constants.O_RDONLY|(constants.O_NOFOLLOW??0)|(constants.O_NONBLOCK??0));
 try{
  const info=fstatSync(fd);
  if(!info.isFile()||info.nlink!==1||info.size<2)throw Error();
  const bytes=Buffer.alloc(Math.min(info.size,maxRecordBytes+1)),offset=info.size-bytes.length;
  if(readSync(fd,bytes,0,bytes.length,offset)!==bytes.length||bytes.at(-1)!==10)throw Error();
  const before=bytes.lastIndexOf(10,bytes.length-2);
  if(before<0&&offset!==0)throw Error();
  const event=JSON.parse(bytes.subarray(before+1,bytes.length-1).toString('utf8'));
  if(event?.kind!==kind||event.version!==1||!Number.isSafeInteger(event.revision)||event.revision<0||
     !Number.isSafeInteger(event.at)||event.at<=0)throw Error();
  if(event.revision===0){
   if(event.action!=='initialize'||event.incidentId!==null||event.reference!==null)throw Error();
  }else if(event.action!==(event.revision%2?'isolate':'resume')||
     typeof event.incidentId!=='string'||!idPattern.test(event.incidentId)||
     typeof event.reference!=='string'||!referencePattern.test(event.reference))throw Error();
  return event;
 }finally{closeSync(fd);}
}

export function incidentStatusReader(path){
 if(path===undefined)return ()=> 'OK';
 const file=configuredPath(path);
 return ()=>{
  try{return latest(file).action==='isolate'?'INCIDENT_ISOLATED':'OK';}
  catch{return 'INCIDENT_CONTROL_UNAVAILABLE';}
 };
}

export function changeIncidentControl({path,action,reference,incidentId,confirmed=false,now=Date.now}){
 const file=configuredPath(path);
 if(!actions.has(action))throw Error('운영 제어 작업을 확인해 주세요.');
 if(action==='status')return latest(file);
 const transition=action!=='initialize';
 if(transition&&(!confirmed||typeof reference!=='string'||!referencePattern.test(reference))||
    action==='resume'&&(typeof incidentId!=='string'||!idPattern.test(incidentId))||
    action!=='resume'&&incidentId!==undefined||!transition&&reference!==undefined){
  throw Error('검토 문서 번호, 사건 번호와 작업 확인을 확인해 주세요.');
 }
 const unlock=acquireFileLease(file+'.lock','incident-control');
 try{
  const previous=transition?latest(file):null;
  if(previous?.action===action&&previous.reference===reference&&(action==='isolate'||previous.incidentId===incidentId))return previous;
  if(previous&&(action==='isolate'&&previous.action==='isolate'||action==='resume'&&
      (previous.action!=='isolate'||previous.incidentId!==incidentId)))throw Error('현재 격리 상태와 사건 번호를 확인해 주세요.');
  const at=now(),revision=previous?previous.revision+1:0;
  if(!Number.isSafeInteger(at)||at<=0||at<(previous?.at??0)||!Number.isSafeInteger(revision))throw Error('운영 시각과 기록의 순번을 확인해 주세요.');
  const event={kind,version:1,revision,at,action,incidentId:action==='isolate'?randomUUID():incidentId??null,reference:reference??null};
  const mode=transition?constants.O_WRONLY|constants.O_APPEND:constants.O_WRONLY|constants.O_CREAT|constants.O_EXCL;
  const fd=openSync(file,mode|(constants.O_NOFOLLOW??0)|(constants.O_NONBLOCK??0),0o640);
  try{
   const info=fstatSync(fd);
   if(!info.isFile()||info.nlink!==1)throw Error('운영 제어 파일은 단일 일반 파일이어야 합니다.');
   if(!transition&&process.platform!=='win32')fchmodSync(fd,0o640);
   writeFileSync(fd,JSON.stringify(event)+'\n');
   fsyncSync(fd);
  }finally{closeSync(fd);}
  if(!transition&&process.platform!=='win32'){
   const parent=openSync(dirname(file),'r');
   try{fsyncSync(parent);}finally{closeSync(parent);}
  }
  return event;
 }finally{unlock();}
}

if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 try{
  const [action,...args]=process.argv.slice(2), options={};
  for(let index=0;index<args.length;index++){
   const option=args[index];
   if(option==='--confirmed'&&!options.confirmed)options.confirmed=true;
   else if(option==='--reference'&&!Object.hasOwn(options,'reference'))options.reference=args[++index]??'';
   else if(option==='--incident'&&!Object.hasOwn(options,'incidentId'))options.incidentId=args[++index]??'';
   else throw Error();
  }
  if((action==='initialize'||action==='status')&&args.length)throw Error();
  const result=changeIncidentControl({path:process.env.READX_INCIDENT_FILE,action,...options});
  console.log(JSON.stringify(result));
 }catch{
  console.error('운영 제어 파일과 명령, 현재 격리 상태 및 검토 문서 번호를 확인해 주세요.');
  process.exitCode=1;
 }
}
