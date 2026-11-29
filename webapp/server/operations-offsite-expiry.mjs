import {lstatSync,readdirSync,rmdirSync,unlinkSync} from 'node:fs';
import {join} from 'node:path';
import {assertOperationsCustodyFrame,readPrivateCustodyJson,syncCustodyDirectory,writeCustodyRecord} from './operations-custody.mjs';
import {offsiteBundleNames,offsitePurgePath} from './operations-offsite.mjs';
import {digestFile} from './encrypted-backup.mjs';
import {opsError,policyHash,validTime} from './operations-policy.mjs';
import {recoverySigner} from './recovery-keys.mjs';

const invalid=()=>opsError('OPS_CUSTODY_PURGE_INVALID','외부 파기 기록과 서명된 복원 파일을 확인해 주세요.');
const changed=()=>opsError('OPS_CUSTODY_PURGE_CHANGED','검토한 외부 파일의 크기·해시 또는 디렉터리 내용이 바뀌었습니다.');
const hex=value=>typeof value==='string'&&/^[a-f0-9]{64}$/.test(value);
const files=Object.entries(offsiteBundleNames),names=new Set(Object.values(offsiteBundleNames));
const wire=body=>'readx-offsite-purge-v1:'+policyHash(body);

function custodyAction(path,phase,receipt,signer,now){
 if(!lstatSync(path,{throwIfNoEntry:false}))return null;
 try{
  const record=readPrivateCustodyJson(path),{signature,...body}=record;
  if(body.kind!=='readx-offsite-purge'||body.v!==1||body.phase!==phase||
     body.volumeId!==receipt.volumeId||body.bundleId!==receipt.bundle.id||
     body.receiptSignature!==receipt.signature||!validTime(body.at)||body.at>now||body.at<receipt.bundle.expiresAt||
     !hex(body.approvalHash)||typeof body.reviewReference!=='string'||
     (phase==='prepared'?body.preparedSignature!==null:!hex(body.preparedSignature))||
     !signer.verify(wire(body),signature,body.keyId))throw invalid();
  return record;
 }catch{throw invalid();}
}

function purgeEvidence(directory,receipt,signer,now){
 const {id}=receipt.bundle;
 const prepared=custodyAction(offsitePurgePath(directory,id,'prepared'),'prepared',receipt,signer,now);
 const completed=custodyAction(offsitePurgePath(directory,id,'completed'),'completed',receipt,signer,now);
 if(completed&&(!prepared||completed.preparedSignature!==prepared.signature||completed.approvalHash!==prepared.approvalHash||
    completed.reviewReference!==prepared.reviewReference||completed.at<prepared.at))throw invalid();
 return {prepared,completed};
}

function inspectFiles(directory,receipt){
 const folder=join(directory,`bundle-${receipt.bundle.id}`),info=lstatSync(folder,{throwIfNoEntry:false});
 if(!info)return {folder,exists:false,files:[],mismatched:false};
 if(!info.isDirectory()||info.isSymbolicLink())return {folder,exists:true,files:[],mismatched:true};
 const entries=readdirSync(folder);
 const found=files.map(([kind,name])=>{
  const path=join(folder,name),info=lstatSync(path,{throwIfNoEntry:false}),expected=receipt.bundle.files[kind];
  return {path,kind,present:!!info,valid:info?.isFile()&&!info.isSymbolicLink()&&info.size===expected.bytes,expected};
 });
 const mismatched=entries.some(name=>!names.has(name))||found.some(file=>file.present&&!file.valid);
 return {folder,exists:true,files:found,mismatched};
}

export function reviewOffsiteExpiry({history,frames,policy,hash,recoveryKeyring,now}){
 const {directory,entries,receipts,latest}=history,nodes=new Map();
 const signer=recoverySigner({dbPath:policy.dbPath,keyring:recoveryKeyring,hasRecords:true});
 for(const {name,receipt} of receipts){
  assertOperationsCustodyFrame(receipt,frames);
  const id=receipt.bundle?.id;
  if(!id)continue;
  if(nodes.has(id))throw invalid();
  nodes.set(id,{name,receipt});
 }
 const newest=[...nodes.values()].at(-1)?.receipt;
 const rows=[],counts={protected:0,retained:0,expired:0,pending:0,purged:0,missing:0,mismatched:0,resurfaced:0,untracked:0};
 for(const {name,receipt} of nodes.values()){
  const {bundle}=receipt,{prepared,completed}=purgeEvidence(directory,receipt,signer,now);
  const disk=inspectFiles(directory,receipt),expired=bundle.expiresAt<=now;
  let status;
  if(receipt.signature===newest?.signature)status='protected';
  else if(completed)status=disk.exists?'resurfaced':'purged';
  else if(disk.mismatched)status='mismatched';
  else if(prepared)status='pending';
  else if(disk.files.filter(file=>file.present).length!==files.length)status='missing';
  else status=expired?'expired':'retained';
  counts[status]++;
  const reviewKey=policyHash(['readx-offsite-expiry-v1',hash,receipt.signature,bundle.id]);
  rows.push({receiptFile:name,expiresAt:bundle.expiresAt,status,reviewKey,receipt,disk,prepared,completed});
 }
 counts.untracked=entries.filter(entry=>/^bundle-[a-f0-9-]{36}$/.test(entry)&&!nodes.has(entry.slice(7))).length;
 return {rows,counts,latest,signer,directory};
}

async function verifyFiles(disk,{allowMissing=false}={}){
 if(disk.mismatched||!allowMissing&&disk.files.filter(file=>file.present).length!==files.length)throw changed();
 for(const file of disk.files){
  if(file.present&&(!file.valid||await digestFile(file.path)!==file.expected.sha256))throw changed();
 }
}

function recordPurge(inventory,row,phase,review,now,preparedSignature){
 const {directory,signer}=inventory,{receipt}=row;
 const body={v:1,kind:'readx-offsite-purge',phase,at:now,volumeId:receipt.volumeId,bundleId:receipt.bundle.id,
  receiptSignature:receipt.signature,approvalHash:policyHash(review),reviewReference:review.reviewReference,
  preparedSignature,keyId:signer.activeId};
 const record={...body,signature:signer.sign(wire(body))};
 writeCustodyRecord(directory,offsitePurgePath(directory,receipt.bundle.id,phase),record);
 return record;
}

export async function applyOffsiteExpiry({inventory,selected,review,now,assertCurrent,beforeUnlink}){
 const {directory,latest}=inventory;
 const pending=selected.filter(row=>row.status!=='purged');
 if(pending.length){
  if(!latest?.bundle)throw invalid();
  await verifyFiles(inspectFiles(directory,latest));
 }
 for(const row of pending){
  if(row.prepared&&row.prepared.approvalHash!==policyHash(review))throw invalid();
  await verifyFiles(row.disk,{allowMissing:!!row.prepared});
 }
 const results=[];
 for(const row of selected){
  const {reviewKey}=row;
  if(row.status==='purged'){results.push({reviewKey,status:'already_purged'});continue;}
  try{
   assertCurrent();
   const prepared=row.prepared||recordPurge(inventory,row,'prepared',review,now,null);
   syncCustodyDirectory(directory);
   const disk=inspectFiles(directory,row.receipt);
   if(disk.mismatched)throw changed();
   for(const file of disk.files){
    if(!file.present)continue;
    if(!file.valid||await digestFile(file.path)!==file.expected.sha256)throw changed();
    assertCurrent();
    beforeUnlink?.(file.kind);
    unlinkSync(file.path);
   }
   if(disk.exists){
    syncCustodyDirectory(disk.folder);
    rmdirSync(disk.folder);
   }
   syncCustodyDirectory(directory);
   assertCurrent();
   recordPurge(inventory,row,'completed',review,now,prepared.signature);
   results.push({reviewKey,status:'purged'});
  }catch(e){
   return {ok:false,errorCode:e.code?.startsWith('OPS_')?e.code:'OPS_CUSTODY_PURGE_INTERRUPTED',
    failedKey:reviewKey,results,configuredVolumeOnly:true};
  }
 }
 return {ok:true,results,configuredVolumeOnly:true};
}
