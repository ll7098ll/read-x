import {createHash} from 'node:crypto';
import {lstatSync,readdirSync} from 'node:fs';
import {join} from 'node:path';
import {opsError} from './operations-policy.mjs';
import {privateRuntimePath} from './maintenance-lock.mjs';
import {digestFile} from './encrypted-backup.mjs';

const sha=value=>createHash('sha256').update(value).digest('hex');
export const artifactKey=a=>a.kind+':'+a.file;
const suffixes={backup:'.readxbackup',audit:'.readxaudit'};
export const artifactExpired=(a,at)=>a.expiresAt<=at;

export function artifactPath(policy,a){
 if(!a||!Object.hasOwn(suffixes,a.kind)||typeof a.file!=='string'||!/^ops-[a-f0-9-]{36}(?:-drill)?\.(?:readxbackup|readxaudit)$/.test(a.file)||
    !a.file.endsWith(suffixes[a.kind])||!/^[a-f0-9]{64}$/.test(a.sha256)){
  throw opsError('OPS_LEDGER_INVALID','검증된 보관 파일의 식별자를 확인해 주세요.');
 }
 return privateRuntimePath(join(policy[a.kind==='backup'?'backupDirectory':'auditDirectory'],a.file));
}

export function artifactPresent(policy,a){
 try{
  const info=lstatSync(artifactPath(policy,a));
  return info.isFile()&&!info.isSymbolicLink()&&info.size===a.bytes;
 }catch{return false;}
}

export function reviewArtifactInventory({policy,policyHash,frames,events,now}){
 const known=new Map(),latestByJob=new Map();
 for(const {event} of frames){
  if(event.type!=='job_succeeded'||!event.receipt.artifacts)continue;
  latestByJob.set(event.job,event.receipt.artifacts);
  for(const a of event.receipt.artifacts){
   const key=artifactKey(a),previous=known.get(key);
   if(previous&&(previous.sha256!==a.sha256||previous.expiresAt!==a.expiresAt||previous.bytes!==a.bytes)){
    throw opsError('OPS_LEDGER_INVALID','같은 보관 파일의 서명 기록이 서로 다릅니다.');
   }
   known.set(key,a);
  }
 }
 const protectedKeys=new Set([...latestByJob.values()].flat().map(artifactKey));
 const completed=new Set(events.filter(event=>['backup_purged','access_archive_purged'].includes(event.type)).map(event=>event.operationId));
 const prepared=new Map(events.filter(event=>['backup_purge_prepared','access_archive_purge_prepared'].includes(event.type))
  .map(event=>[event.type+':'+event.pathHash+':'+event.sha256,event]));
 const counts={protected:0,retained:0,expired:0,pending:0,purged:0,missing:0,mismatched:0,resurfaced:0,untracked:0};
 const rows=[];
 for(const [key,a] of known){
  const path=artifactPath(policy,a),info=lstatSync(path,{throwIfNoEntry:false});
  const type=a.kind==='backup'?'backup_purge_prepared':'access_archive_purge_prepared';
  const receipt=prepared.get(type+':'+sha(path)+':'+a.sha256);
  const expired=artifactExpired(a,now),valid=info?.isFile()&&!info.isSymbolicLink()&&info.size===a.bytes;
  let status;
  if(protectedKeys.has(key))status='protected';
  else if(receipt&&completed.has(receipt.operationId))status=info?'resurfaced':'purged';
  else if(info&&!valid)status='mismatched';
  else if(receipt&&expired)status='pending';
  else if(!info)status='missing';
  else status=expired?'expired':'retained';
  counts[status]++;
  const reviewKey=sha(JSON.stringify([policyHash,a.kind,a.file,a.sha256,a.bytes,a.expiresAt]));
  rows.push({kind:a.kind,file:a.file,sha256:a.sha256,expiresAt:a.expiresAt,bytes:a.bytes,expired,
    status,reviewKey,path,present:!!info});
 }
 for(const [kind,dir] of [['backup',policy.backupDirectory],['audit',policy.auditDirectory]]){
  for(const entry of readdirSync(dir,{withFileTypes:true})){
   if(entry.name.endsWith(suffixes[kind])&&!known.has(kind+':'+entry.name))counts.untracked++;
  }
 }
 return {counts,rows:rows.sort((a,b)=>a.expiresAt-b.expiresAt||artifactKey(a).localeCompare(artifactKey(b)))};
}

export async function preflightExpirySelection(rows){
 for(const row of rows){
  if(!row.present||row.status==='purged')continue;
  const info=lstatSync(row.path,{throwIfNoEntry:false});
  if(!info?.isFile()||info.isSymbolicLink()||info.size!==row.bytes||await digestFile(row.path)!==row.sha256){
   throw opsError('OPS_EXPIRY_ARTIFACT_CHANGED','검토한 사본의 크기 또는 해시가 바뀌었습니다.');
  }
 }
}
