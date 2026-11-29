import { readFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { productionRequirements } from '../server/production-requirements.mjs';
import {readProductionBinding,sha256} from '../server/production-binding.mjs';
import {readExamCatalogSnapshot} from '../server/exam-catalog.mjs';
import {readPublicAssets} from '../server/public-assets.mjs';

export async function checkProductionReadiness({manifestPath=fileURLToPath(new URL('../../docs/PRODUCTION_READINESS_2026-11-14.json',import.meta.url)),bundlePath=fileURLToPath(new URL('../dist/index.html',import.meta.url)),examCatalogPath=process.env.READX_EXAM_CATALOG}={}) {
  const nonempty=v=>typeof v==='string'&&v.trim().length>0;
  const issues=[];let manifest;
  try { manifest=JSON.parse(await readFile(manifestPath,'utf8')); }
  catch { return {ready:false,issues:['운영 준비 증거 목록을 읽지 못했습니다.']}; }
  if(!manifest||typeof manifest!=='object'||Array.isArray(manifest))return {ready:false,issues:['운영 준비 증거 목록의 형식을 확인해 주세요.']};
  if(manifest.schemaVersion!==2)issues.push('운영 준비 증거 목록의 버전을 확인해 주세요.');
  const binding=readProductionBinding(manifest);
  if(!binding)issues.push('검토한 운영 DB 식별자·HTTPS 주소·개인정보 안내문·시험지 목록·배포 번들과 전체 자산 해시를 확인해 주세요.');
  if(binding&&examCatalogPath){
    try {readExamCatalogSnapshot(examCatalogPath,Date.now(),binding.examCatalogHashes);}
    catch(error){issues.push(error.message);}
  }
  if(!nonempty(manifest.operator?.legalName)||!nonempty(manifest.operator?.privacyContact)||!nonempty(manifest.operator?.operationsContact))issues.push('실제 운영 명의와 개인정보·운영 담당 연락처가 미정입니다.');
  const controls=Array.isArray(manifest.controls)?manifest.controls.filter(c=>c&&typeof c.id==='string'):[];
  if(controls.length!==manifest.controls?.length)issues.push('운영 준비 항목 형식을 확인해 주세요.');
  if(new Set(controls.map(c=>c.id)).size!==controls.length)issues.push('운영 준비 항목의 식별자가 중복되어 있습니다.');
  for(const [id,title] of productionRequirements){
    const c=controls.find(c=>c.id===id);
    if(!c||c.status!=='reviewed'||!nonempty(c.reviewer)||!c.reviewedAt||!Number.isFinite(Date.parse(c.reviewedAt))||Date.parse(c.reviewedAt)>Date.now()||!Array.isArray(c.evidence)||!c.evidence.length){issues.push(`${id}: ${title}의 검토 증거가 완료되지 않았습니다.`);continue;}
    for(const evidence of c.evidence){
      try {const bytes=await readFile(resolve(dirname(manifestPath),evidence.path));if(sha256(bytes)!==evidence.sha256)issues.push(`${id}: 검토한 증거 파일과 현재 파일이 다릅니다.`);}
      catch {issues.push(`${id}: 검토 증거 파일을 확인하지 못했습니다.`);}
    }
  }
  try {if(manifest.bundleSha256!==sha256(await readFile(bundlePath)))issues.push('검토 승인된 웹앱과 현재 배포 산출물이 다릅니다.');}
  catch {issues.push('배포할 웹앱 산출물이 없습니다.');}
  let approvedAssets;
  if(binding?.assetsSha256){
    try{
      const {files,digest}=await readPublicAssets(dirname(bundlePath));
      if(digest!==binding.assetsSha256||files.get('index.html')!==binding.bundleSha256){
        issues.push('검토한 전체 배포 자산과 현재 파일의 경로 또는 내용이 다릅니다.');
      }else approvedAssets=files;
    }catch{issues.push('검토한 전체 배포 자산의 일반 파일을 읽지 못했습니다.');}
  }
  return {ready:issues.length===0,issues,...(!issues.length?{binding,approvedAssets}:{}),controls:productionRequirements.length,notice:'이 검사는 검토 증거의 존재와 일치 여부를 확인합니다. 법률 검토·실측 보안 점검·현장 검증의 내용을 대신하지 않습니다.'};
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  const {binding,approvedAssets,...result}=await checkProductionReadiness({manifestPath:process.env.READX_READINESS_MANIFEST});console.log(JSON.stringify(result,null,2));if(!result.ready)process.exitCode=1;
}
