import {DatabaseSync} from 'node:sqlite';
import {createHash,randomBytes,randomUUID} from 'node:crypto';
import {constants,closeSync,fsyncSync,linkSync,lstatSync,mkdirSync,mkdtempSync,openSync,readFileSync,readdirSync,rmdirSync,unlinkSync,writeFileSync} from 'node:fs';
import {copyFile} from 'node:fs/promises';
import {dirname,isAbsolute,join,relative,sep} from 'node:path';
import {backupCrypto} from './backup-crypto.mjs';
import {createEncryptedBackup,restoreEncryptedBackup} from './encrypted-backup.mjs';
import {createAccessArchive} from './access-archive.mjs';
import {createAccessLog} from './access-log.mjs';
import {createOperationsLedger} from './operations-ledger.mjs';
import {assertPlainFile,privateRuntimePath} from './maintenance-lock.mjs';
import {opsError,validTime} from './operations-policy.mjs';
import {verifyPersonalStore} from './verify-personal-store.mjs';

const magic=Buffer.from('READX-LEDGERS-1\n');
const maxLedgers=130*1024*1024;
export const offsiteBundleNames=Object.freeze({backup:'academy.readxbackup',audit:'access.readxaudit',ledgers:'history.readxledger'});
const names=offsiteBundleNames;
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
const hex=/^[a-f0-9]{64}$/;
const reviewRef=/^[A-Za-z0-9][A-Za-z0-9._:/-]{2,99}$/;
const invalid=()=>opsError('OPS_CUSTODY_BUNDLE_INVALID','복원 묶음의 암호화 파일과 기준점을 확인해 주세요.');
const versions=['backup','audit','ledgers'];
const frameData=frames=>frames.map(frame=>JSON.stringify(frame)).join('\n')+'\n';
const digest=bytes=>createHash('sha256').update(bytes).digest('hex');

export function assertOffsiteBundle(bundle,createdAt){
 if(!bundle||typeof bundle.id!=='string'||!uuid.test(bundle.id)||bundle.restoredAndChecked!==true||
    !validTime(bundle.expiresAt)||bundle.expiresAt<=createdAt||
    !bundle.files||Object.keys(bundle.files).length!==versions.length||
    versions.some(k=>{const f=bundle.files[k];return !f||!hex.test(f.sha256)||!Number.isSafeInteger(f.bytes)||f.bytes<=0;}))throw invalid();
}

export function offsitePurgePath(directory,id,phase){
 if(typeof id!=='string'||!uuid.test(id)||!['prepared','completed'].includes(phase))throw invalid();
 return join(directory,`bundle-${id}.purge-${phase}.ops-custody.json`);
}

export function hasOffsitePurgeEvidence(directory,id){
 return ['prepared','completed'].some(phase=>lstatSync(offsitePurgePath(directory,id,phase),{throwIfNoEntry:false}));
}

function syncFile(file){
 const fd=openSync(file,'r+');
 try{fsyncSync(fd);}finally{closeSync(fd);}
}
function syncDir(directory){
 if(process.platform==='win32')return;
 const fd=openSync(directory,'r');
 try{fsyncSync(fd);}finally{closeSync(fd);}
}
function writePrivate(file,bytes){
 writeFileSync(file,bytes,{flag:'wx',mode:0o600});
 syncFile(file);
}

function encodeLedgers(frames,keyring){
 const payload=Buffer.from(JSON.stringify(frames));
 if(payload.length>maxLedgers)throw invalid();
 const crypto=backupCrypto({keyring,restore:true}),iv=randomBytes(12);
 const header=Buffer.from(JSON.stringify({v:1,keyId:crypto.activeId,iv:iv.toString('base64')}));
 const size=Buffer.alloc(4);size.writeUInt32BE(header.length);
 const prefix=Buffer.concat([magic,size,header]),cipher=crypto.cipher(iv);
 cipher.setAAD(prefix);
 return Buffer.concat([prefix,cipher.update(payload),cipher.final(),cipher.getAuthTag()]);
}

function decodeLedgers(file,expected,keyring){
 assertPlainFile(file);
 const info=lstatSync(file);
 if(info.size!==expected.bytes||info.size>maxLedgers+1024||info.size<magic.length+4+16)throw invalid();
 try{
  const bytes=readFileSync(file);
  if(digest(bytes)!==expected.sha256||!bytes.subarray(0,magic.length).equals(magic))throw invalid();
  const size=bytes.readUInt32BE(magic.length),start=magic.length+4+size;
  if(size<2||size>512||start+16>=bytes.length)throw invalid();
  const header=JSON.parse(bytes.subarray(magic.length+4,start).toString('utf8'));
  if(header.v!==1||typeof header.iv!=='string'||!/^[A-Za-z0-9+/]{16}$/.test(header.iv))throw invalid();
  const decipher=backupCrypto({keyring,restore:true}).decipher(header.keyId,Buffer.from(header.iv,'base64'));
  decipher.setAAD(bytes.subarray(0,start));decipher.setAuthTag(bytes.subarray(-16));
  const frames=JSON.parse(Buffer.concat([decipher.update(bytes.subarray(start,-16)),decipher.final()]).toString('utf8'));
  if(!Array.isArray(frames.operations)||!Array.isArray(frames.recovery)||!frames.operations.length||!frames.recovery.length)throw invalid();
  return frames;
 }catch{throw invalid();}
}

function removeFiles(dir,allowed){
 if(lstatSync(dir).isSymbolicLink())throw invalid();
 for(const name of readdirSync(dir))if(!allowed.has(name))throw invalid();
 for(const name of readdirSync(dir)){const file=join(dir,name);assertPlainFile(file);unlinkSync(file);}
 rmdirSync(dir);
}
const stageFiles=new Set([...Object.values(names),'academy.sqlite','academy.sqlite-wal','academy.sqlite-shm','academy.sqlite.restore.pending','operations.ops.ndjson','academy.recovery.ndjson']);
function createStage(root){
 const directory=mkdtempSync(join(root,'.readx-ops-offsite-'));
 const journalDirectory=join(directory,'recovery');
 mkdirSync(journalDirectory,{mode:0o700});
 return {directory,journalDirectory};
}
function removeStage({directory,journalDirectory}){
 removeFiles(journalDirectory,stageFiles);
 removeFiles(directory,stageFiles);
}

export function verifyRestoredOperationsDatabase({dbPath,auditAnchor,keys}){
 const db=new DatabaseSync(dbPath,{readOnly:true});
 try{
  const state=JSON.parse(db.prepare('SELECT body FROM exam_state WHERE id=1').get().body);
  if(Object.keys(state.sessions).length||state.recoveryCodes.length||state.smsOutbox?.length||state.tuitionSettlementJobs?.length||
     state.users.some(u=>!u.deletedAt&&!u.restoreCredentialHold||u.deviceDraftKey||u.smsEnrollment||u.role==='parent'&&u.childIds.length)||
     state.tuitionInvoices?.some(row=>row.guardianRelease||row.checkout&&(row.checkout.link||row.checkout.phase!=='closing')||
      row.refund&&row.refund.phase!=='closing')||
     state.privacy.verifications.some(v=>!v.revokedAt))throw opsError('OPS_RESTORE_CHECK_FAILED','복원 계정·보호자 재확인 상태가 맞지 않습니다.');
  createAccessLog({db,dbPath,keyring:keys.auditKeyring,readOnly:true}).verify(auditAnchor);
  return verifyPersonalStore({db,dbPath,dataKeyring:keys.dataKeyring});
 }finally{db.close();}
}

async function checkedRestore({remote,receipt,stage,keys,reviewReference,now}){
 const {bundle,checkpoints,databaseId,policyId}=receipt;
 assertOffsiteBundle(bundle,receipt.createdAt);
 if(bundle.expiresAt<=now)throw opsError('OPS_CUSTODY_BUNDLE_EXPIRED','복원 묶음의 보존기간이 끝났습니다.');
 const folder=join(remote,`bundle-${bundle.id}`);
 let files;
 try{
  const info=lstatSync(folder);
  if(!info.isDirectory()||info.isSymbolicLink())throw invalid();
  files=Object.fromEntries(versions.map(k=>[k,privateRuntimePath(join(folder,names[k]))]));
  for(const k of versions){
   assertPlainFile(files[k]);if(lstatSync(files[k]).size!==bundle.files[k].bytes)throw invalid();
  }
 }catch{throw invalid();}
 const frames=decodeLedgers(files.ledgers,bundle.files.ledgers,keys.backupKeyring);
 const backup=join(stage.directory,names.backup),audit=join(stage.directory,names.audit);
 await copyFile(files.backup,backup,constants.COPYFILE_EXCL);
 await copyFile(files.audit,audit,constants.COPYFILE_EXCL);
 const dbPath=join(stage.directory,'academy.sqlite'),ledgerPath=join(stage.directory,'operations.ops.ndjson');
 const journalPath=join(stage.journalDirectory,'academy.recovery.ndjson');
 const head=frames.recovery.at(-1),opsHead=frames.operations.at(-1);
 if(head.seq!==checkpoints.recovery.seq||head.hash!==checkpoints.recovery.hash||
    opsHead.seq!==checkpoints.operations.seq||opsHead.hash!==checkpoints.operations.hash)throw invalid();
 writePrivate(journalPath,frameData(frames.recovery));
 writePrivate(ledgerPath,frameData(frames.operations));
 createOperationsLedger({policy:{dbPath,ledgerPath,id:policyId,databaseId},keyring:keys.recoveryKeyring,anchor:checkpoints.operations}).read();
 const restored=await restoreEncryptedBackup({...keys,archivePath:backup,targetDbPath:dbPath,expectedSha256:bundle.files.backup.sha256,
   journalPath,anchor:checkpoints.recovery,auditAnchor:checkpoints.audit,accessArchivePath:audit,
   accessArchiveSha256:bundle.files.audit.sha256,reviewReference,confirmed:true,now});
 if(restored.databaseId!==databaseId)throw invalid();
 verifyRestoredOperationsDatabase({dbPath,auditAnchor:checkpoints.audit,keys});
 return {dbPath,journalPath,ledgerPath,backupId:restored.backupId,
  recoveryAnchor:restored.recovery.recoveryCheckpoint,auditAnchor:restored.recovery.accessCheckpoint};
}

export async function prepareOffsiteReplica({policy,remote,source,capture,assertVolume,keys,now}){
 const stage=createStage(policy.drillDirectory),id=randomUUID(),destination=join(remote,`bundle-${id}`);
 let ownsRemote=false;
 try{
  const backupPath=join(stage.directory,names.backup),auditPath=join(stage.directory,names.audit),ledgersPath=join(stage.directory,names.ledgers);
  const backup=await createEncryptedBackup({...source,outPath:backupPath,expiresAt:now+policy.jobs.backup.retentionMs,now});
  const audit=createAccessArchive({...source,outPath:auditPath,expiresAt:now+policy.jobs.audit.retentionMs,now});
  const {checkpoints,frames}=capture(audit.checkpoint);
  const ciphertext=encodeLedgers(frames,keys.backupKeyring);writePrivate(ledgersPath,ciphertext);
  const expiresAt=Math.min(backup.expiresAt,audit.expiresAt),files={backup:{sha256:backup.sha256,bytes:backup.bytes},
   audit:{sha256:audit.sha256,bytes:audit.bytes},ledgers:{sha256:digest(ciphertext),bytes:ciphertext.length}};
  const bundle={id,expiresAt,files,restoredAndChecked:true};
  assertVolume();
  mkdirSync(destination,{mode:0o700});ownsRemote=true;
  for(const k of versions){
   const target=join(destination,names[k]);
   await copyFile(join(stage.directory,names[k]),target,constants.COPYFILE_EXCL);syncFile(target);
   unlinkSync(join(stage.directory,names[k]));
  }
  syncDir(destination);syncDir(remote);
  await checkedRestore({remote,receipt:{bundle,checkpoints,createdAt:now,databaseId:policy.databaseId,policyId:policy.id},
    stage,keys,reviewReference:policy.reviewReference,now});
  return {bundle,checkpoints};
 }catch(e){
  if(ownsRemote)removeFiles(destination,new Set(Object.values(names)));
  if(e.code?.startsWith('OPS_')||e.code==='RECOVERY_SYNC_REQUIRED')throw e;
  throw invalid();
 }finally{removeStage(stage);}
}

export async function restoreOffsiteReplica({remote,receipt,assertCurrent,targetDirectory,reviewReference,confirmed=false,now=Date.now(),...keys}){
 if(confirmed!==true||typeof reviewReference!=='string'||!reviewRef.test(reviewReference)||
    typeof targetDirectory!=='string'||!isAbsolute(targetDirectory))throw opsError('OPS_REVIEW_REQUIRED','새 복원 경로와 검토 문서 번호를 확인해 주세요.');
 const target=privateRuntimePath(targetDirectory),suffix=relative(remote,target);
 if(!isAbsolute(suffix)&&suffix!=='..'&&!suffix.startsWith('..'+sep)||lstatSync(target,{throwIfNoEntry:false}))throw invalid();
 const stage=createStage(dirname(target));
 try{
  const restored=await checkedRestore({remote,receipt,stage,keys,reviewReference,now});
  assertCurrent();
  mkdirSync(target,{mode:0o700});
  const dbDir=join(target,'db'),journalDir=join(target,'recovery'),anchors=join(target,'anchors');
  for(const dir of [dbDir,journalDir,anchors])mkdirSync(dir,{mode:0o700});
  const dbPath=join(dbDir,'academy.sqlite'),journalPath=join(journalDir,'academy.recovery.ndjson'),pending=dbPath+'.restore.pending';
  writePrivate(pending,JSON.stringify({v:1,kind:'restore-pending',reference:reviewReference}));
  linkSync(restored.journalPath,journalPath);
  linkSync(restored.ledgerPath,join(anchors,'operations.ops.ndjson'));
  for(const [name,value] of [['recovery-anchor.json',restored.recoveryAnchor],['audit-anchor.json',restored.auditAnchor],['operations.ops-anchor.json',receipt.checkpoints.operations]]){
   writePrivate(join(anchors,name),JSON.stringify(value)+'\n');
  }
  linkSync(restored.dbPath,dbPath);
  for(const dir of [dbDir,journalDir,anchors,target,dirname(target)])syncDir(dir);
  return {ok:true,backupId:restored.backupId,databaseId:receipt.databaseId,sourceCollectedAt:receipt.createdAt,
   quarantined:true,oldCredentialsRevoked:true,guardianReverificationRequired:true};
 }catch(e){
  if(e.code?.startsWith('OPS_')||e.code==='RECOVERY_SYNC_REQUIRED')throw e;
  throw invalid();
 }finally{removeStage(stage);}
}
