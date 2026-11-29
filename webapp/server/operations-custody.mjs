import {closeSync,fsyncSync,linkSync,lstatSync,openSync,readFileSync,readdirSync,realpathSync,renameSync,unlinkSync,writeFileSync} from 'node:fs';
import {randomUUID} from 'node:crypto';
import {basename,dirname,isAbsolute,join,relative,sep} from 'node:path';
import {assertPlainFile,privateRuntimePath} from './maintenance-lock.mjs';
import {opsError,policyHash,validTime} from './operations-policy.mjs';
import {recoverySigner} from './recovery-keys.mjs';
import {assertOffsiteBundle,hasOffsitePurgeEvidence} from './operations-offsite.mjs';

const markerName='readx-volume.ops-custody.json';
const receiptName=/^checkpoint-(\d{16})\.ops-custody\.json$/;
const unavailable=()=>opsError('OPS_CUSTODY_UNAVAILABLE','별도 기준점 보관 볼륨과 검토한 식별자를 확인해 주세요.');
const invalid=()=>opsError('OPS_CUSTODY_INVALID','외부 기준점의 서명과 원본 이력을 확인해 주세요.');
const hex=value=>typeof value==='string'&&/^[a-f0-9]{64}$/.test(value);
const under=(parent,child)=>{const suffix=relative(parent,child);return !isAbsolute(suffix)&&suffix!=='..'&&!suffix.startsWith('..'+sep);};
const sequence=n=>Number.isSafeInteger(n)&&n>=0;
const receiptFile=seq=>`checkpoint-${String(seq).padStart(16,'0')}.ops-custody.json`;
const signWire=body=>'readx-operations-custody-v1:'+policyHash(body);

export function readPrivateCustodyJson(path){
 assertPlainFile(path);
 if(lstatSync(path).size>16384)throw Error();
 return JSON.parse(readFileSync(path,'utf8'));
}
const readPrivateJson=readPrivateCustodyJson;

export function custodyVolume(policy){
 try{
  const {directory,volumeId}=policy.custody,info=lstatSync(directory),real=realpathSync(directory);
  if(!info.isDirectory()||info.isSymbolicLink())throw Error();
  const markerPath=privateRuntimePath(join(real,markerName));
  const local=[dirname(policy.dbPath),dirname(policy.journalPath),dirname(policy.ledgerPath),policy.backupDirectory,policy.auditDirectory,policy.drillDirectory];
  if(local.some(dir=>under(dir,real)||under(real,dir))||
     process.env.READX_RUNTIME==='production'&&local.some(dir=>lstatSync(dir).dev===info.dev))throw Error();
  const marker=readPrivateJson(markerPath);
  if(marker?.kind!=='readx-operations-custody-volume'||marker.v!==1||marker.volumeId!==volumeId)throw Error();
  return real;
 }catch{throw unavailable();}
}

function validateReceipt(value,{policy,recoveryKeyring,now,seq,detached=false}){
 try{
  const {signature,...body}=value,{checkpoints,keyId,createdAt}=body;
  if(body.kind!=='readx-operations-custody'||body.v!==1||body.volumeId!==policy.custody.volumeId||
     body.databaseId!==policy.databaseId||body.policyId!==policy.id||!Number.isSafeInteger(body.policyRevision)||
     body.policyRevision<1||body.policyRevision>policy.revision||!hex(body.policyHash)||!validTime(createdAt)||createdAt>now||
     checkpoints.operations.seq!==seq||checkpoints.audit.databaseId!==policy.databaseId||checkpoints.recovery.databaseId!==policy.databaseId||
     [checkpoints.operations,checkpoints.audit,checkpoints.recovery].some(c=>c.v!==1||!sequence(c.seq)||!hex(c.hash)||!hex(c.signature)||c.createdAt!==createdAt))throw Error();
  if(body.bundle!==undefined)assertOffsiteBundle(body.bundle,createdAt);
  const signer=recoverySigner({dbPath:policy.dbPath,keyring:recoveryKeyring,hasRecords:true,...(detached?{production:true}:{})});
  if(!signer.verify(signWire(body),signature,keyId))throw Error();
  return value;
 }catch{throw invalid();}
}

function custodyEntries(directory){
 let entries;
 try{entries=readdirSync(directory);}catch{throw unavailable();}
 if(entries.length>100000)throw opsError('OPS_CUSTODY_CAPACITY','별도 보관 볼륨의 기준점 목록과 보존 범위를 검토해 주세요.');
 return entries;
}
function receiptNames(entries){
 return entries.filter(entry=>receiptName.test(entry)).sort();
}
function latestReceiptName(directory){
 return receiptNames(custodyEntries(directory)).at(-1);
}
function readReceipt(directory,name,options){
 try{
  const value=readPrivateJson(join(directory,name));
  return validateReceipt(value,{...options,seq:Number(receiptName.exec(name)[1])});
 }catch{throw invalid();}
}

export function readOperationsCustody({policy,recoveryKeyring,now}){
 const directory=custodyVolume(policy),name=latestReceiptName(directory);
 if(!name)return {directory,latest:null};
 const latest=readReceipt(directory,name,{policy,recoveryKeyring,now});
 if(latest.bundle&&hasOffsitePurgeEvidence(directory,latest.bundle.id))throw invalid();
 return {directory,latest};
}

export function readOperationsCustodyHistory({policy,recoveryKeyring,now}){
 const directory=custodyVolume(policy),entries=custodyEntries(directory);
 const receipts=receiptNames(entries).map(name=>({name,receipt:readReceipt(directory,name,{policy,recoveryKeyring,now})}));
 const latest=receipts.at(-1)?.receipt??null;
 if(latest?.bundle&&hasOffsitePurgeEvidence(directory,latest.bundle.id))throw invalid();
 return {directory,entries,receipts,latest};
}

export function readDetachedCustody({receiptFile:file,expectedSignature,recoveryKeyring,now}){
 if(typeof file!=='string'||!isAbsolute(file)||!hex(expectedSignature)||!receiptName.test(basename(file)))throw invalid();
 try{
  const path=privateRuntimePath(file),directory=dirname(path),name=basename(path);
  if(latestReceiptName(directory)!==name)throw invalid();
  const value=readPrivateJson(path),marker=readPrivateJson(join(directory,markerName));
  if(value.signature!==expectedSignature||!value.bundle||marker?.v!==1||marker.kind!=='readx-operations-custody-volume'||
     marker.volumeId!==value.volumeId||hasOffsitePurgeEvidence(directory,value.bundle.id))throw invalid();
  const policy={databaseId:value.databaseId,id:value.policyId,revision:value.policyRevision,custody:{volumeId:value.volumeId}};
  return {directory,receipt:validateReceipt(value,{policy,recoveryKeyring,now,seq:Number(receiptName.exec(name)[1]),detached:true})};
 }catch{throw invalid();}
}

export function assertOperationsCustodyFrame(custody,frames){
 if(!custody)return;
 const anchor=custody.checkpoints.operations,frame=frames[anchor.seq];
 if(!frame||frame.hash!==anchor.hash||frame.ledgerId!==anchor.ledgerId)throw invalid();
}

const cacheFile=policy=>policy.ledgerPath+'.ops-custody.json';

export function readOperationsCustodyCache({policy,recoveryKeyring,now}){
 try{
  const path=cacheFile(policy);
  if(!lstatSync(path,{throwIfNoEntry:false}))return null;
  const value=readPrivateJson(path);
  return validateReceipt(value,{policy,recoveryKeyring,now,seq:value.checkpoints.operations.seq});
 }catch{throw invalid();}
}

export function cacheOperationsCustody({policy,receipt,now,recoveryKeyring}){
 const path=cacheFile(policy),temp=path+'.'+randomUUID()+'.ops-custody-partial';
 let cached;
 try{cached=readOperationsCustodyCache({policy,recoveryKeyring,now});}catch{}
 if(cached?.signature===receipt.signature)return;
 if(cached&&cached.checkpoints.operations.seq>receipt.checkpoints.operations.seq)throw invalid();
 let owned=false;
 try{
  assertPlainFile(path);
  const fd=openSync(temp,'wx',0o600);owned=true;
  try{writeFileSync(fd,JSON.stringify(receipt)+'\n');fsyncSync(fd);}finally{closeSync(fd);}
  renameSync(temp,path);owned=false;
  syncDirectory(dirname(path));
 }catch{throw unavailable();}
 finally{if(owned)try{unlinkSync(temp);}catch(e){if(e.code!=='ENOENT')throw unavailable();}}
}

export function syncCustodyDirectory(directory){
 if(process.platform==='win32')return;
 const fd=openSync(directory,'r');
 try{fsyncSync(fd);}finally{closeSync(fd);}
}
const syncDirectory=syncCustodyDirectory;

export function writeCustodyRecord(directory,path,value){
 const temp=join(directory,`.${randomUUID()}.ops-custody-partial`);
 let owned=false;
 try{
  const fd=openSync(temp,'wx',0o600);owned=true;
  try{writeFileSync(fd,JSON.stringify(value)+'\n');fsyncSync(fd);}finally{closeSync(fd);}
  linkSync(temp,path);
  syncDirectory(directory);
 }finally{if(owned)try{unlinkSync(temp);}catch(e){if(e.code!=='ENOENT')throw unavailable();}}
}

export function publishOperationsCustody({policy,directory,latest,checkpoints,bundle,recoveryKeyring,now}){
 const signer=recoverySigner({dbPath:policy.dbPath,keyring:recoveryKeyring,hasRecords:true});
 if(latest&&['operations','audit','recovery'].some(k=>checkpoints[k].seq<latest.checkpoints[k].seq||
    checkpoints[k].seq===latest.checkpoints[k].seq&&checkpoints[k].hash!==latest.checkpoints[k].hash))throw invalid();
 const body={v:1,kind:'readx-operations-custody',volumeId:policy.custody.volumeId,policyId:policy.id,policyRevision:policy.revision,
  policyHash:policyHash(policy),databaseId:policy.databaseId,createdAt:now,checkpoints,...(bundle?{bundle}:{}),keyId:signer.activeId};
 const receipt={...body,signature:signer.sign(signWire(body))},seq=checkpoints.operations.seq,name=receiptFile(seq);
 validateReceipt(receipt,{policy,recoveryKeyring,now,seq});
 if(custodyVolume(policy)!==directory)throw unavailable();
 try{
  writeCustodyRecord(directory,join(directory,name),receipt);
  return receipt;
 }catch(e){
  if(e.code!=='EEXIST')throw unavailable();
  const existing=readReceipt(directory,name,{policy,recoveryKeyring,now});
  if(existing.checkpoints.operations.hash!==checkpoints.operations.hash)throw invalid();
  syncDirectory(directory);
  return existing;
 }
}
