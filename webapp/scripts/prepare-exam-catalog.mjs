import {createHash,randomUUID} from 'node:crypto';
import {closeSync,fsyncSync,linkSync,lstatSync,openSync,readFileSync,readdirSync,realpathSync,unlinkSync,writeFileSync} from 'node:fs';
import {dirname,isAbsolute,join,relative,resolve,sep} from 'node:path';
import {fileURLToPath} from 'node:url';
import {examCatalogLimit,examReviewChecks,formDigest,validateExamCatalog,validateExamForm} from '../server/exam-catalog.mjs';
import {privateRuntimePath} from '../server/maintenance-lock.mjs';

const ledgerKind='readx-exam-review-ledger';
const formSuffix='.exam-form.json';
const ledgerSuffix='.exam-review-ledger.json';
const catalogSuffix='.exam-catalog.json';
const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
const check=(ok,message)=>{if(!ok)throw Error(message);};
const permitted=(path,suffix)=>{
  check(typeof path==='string'&&isAbsolute(path)&&path.toLowerCase().endsWith(suffix),
    `비공개 ${suffix} 파일의 절대 경로를 확인해 주세요.`);
  return privateRuntimePath(path);
};
const input=(path,limit=examCatalogLimit)=>{
  const info=lstatSync(path);
  check(info.isFile()&&!info.isSymbolicLink()&&info.size>0&&info.size<=limit,'검토 파일은 크기 제한 내의 일반 파일이어야 합니다.');
  const bytes=readFileSync(path);
  check(bytes.length>0&&bytes.length<=limit,'검토 파일 크기를 확인해 주세요.');
  return bytes;
};
const json=path=>{
  const bytes=input(path);
  try {return JSON.parse(bytes.toString('utf8'));}
  catch {throw Error('검토 목록 또는 시험지의 JSON 형식을 확인해 주세요.');}
};

function writeNew(path,value){
  const bytes=Buffer.from(JSON.stringify(value,null,2)+'\n');
  check(bytes.length<=examCatalogLimit,'검토 산출물이 최대 파일 크기를 넘습니다.');
  const temp=join(dirname(path),'.readx-exam-'+randomUUID()+'.tmp');
  let created=false,fd;
  try{
    fd=openSync(temp,'wx',0o600);
    created=true;
    try{writeFileSync(fd,bytes);fsyncSync(fd);}finally{closeSync(fd);}
    linkSync(temp,path);
  }catch(error){
    if(error.code==='EEXIST')throw Error('기존 파일이 있습니다. 새 파일 이름을 선택해 주세요.');
    throw error;
  }finally{if(created)unlinkSync(temp);}
  return digest(bytes);
}

function loadForms(directory){
  check(typeof directory==='string'&&isAbsolute(directory),'원고 폴더는 절대 경로로 지정해 주세요.');
  const root=realpathSync(directory);
  const names=readdirSync(root).filter(name=>name.endsWith(formSuffix)).sort();
  check(names.length>0&&names.length<=60,'검토할 원고 파일을 1~60개 준비해 주세요.');
  return new Map(names.map(name=>{
    const form=validateExamForm(json(permitted(join(root,name),formSuffix)));
    check(name===form.id+formSuffix,'원고 파일 이름과 회차 ID를 맞춰 주세요.');
    return [form.id,form];
  }));
}

export function makeReviewLedger({formsDirectory,output}){
  const destination=permitted(output,ledgerSuffix);
  const entries=[...loadForms(formsDirectory).values()].map(form=>({id:form.id,version:form.version,
    sha256:formDigest(form),decision:'pending',content:null,rights:null,pilot:null}));
  writeNew(destination,{kind:ledgerKind,version:1,entries});
  return {planned:entries.length,approved:0};
}

function evidenceRecord(record,root){
  check(record&&typeof record.path==='string'&&record.path.trim()&&!isAbsolute(record.path),
    '내용·사용 권리·학생 파일럿의 검토 증거 파일을 모두 지정해 주세요.');
  const path=privateRuntimePath(resolve(root,record.path));
  const local=relative(root,path);
  check(local&&local!=='..'&&!local.startsWith('..'+sep)&&!isAbsolute(local),
    '검토 증거는 검토 목록과 같은 폴더 또는 그 하위에 보관해 주세요.');
  check(digest(input(path))===record.sha256,'검토한 증거 파일 해시와 현재 파일이 일치하지 않습니다.');
  const {reviewer,reference,reviewedAt,sha256}=record;
  return {reviewer,reference,reviewedAt,sha256};
}

export function prepareApprovedCatalog({formsDirectory,ledgerPath,output,now=Date.now()}){
  const destination=permitted(output,catalogSuffix);
  const ledgerFile=permitted(ledgerPath,ledgerSuffix);
  const ledger=json(ledgerFile);
  check(ledger?.kind===ledgerKind&&ledger.version===1&&Array.isArray(ledger.entries)&&ledger.entries.length<=60,
    '시험지 검토 목록의 형식을 확인해 주세요.');
  const forms=loadForms(formsDirectory),ids=new Set(),entries=[];
  for(const row of ledger.entries){
    check(row&&['pending','revise','approved'].includes(row.decision)&&forms.has(row.id)&&!ids.has(row.id),
      '검토 목록의 회차 ID 또는 결정 상태가 올바르지 않습니다.');
    ids.add(row.id);
    if(row.decision!=='approved')continue;
    const form=forms.get(row.id),sha256=formDigest(form);
    check(row.version===form.version&&row.sha256===sha256,'검토 후 원고가 변경되었습니다. 새 해시로 다시 확인해 주세요.');
    const checks=Object.fromEntries(examReviewChecks.map(type=>[type,evidenceRecord(row[type],dirname(ledgerFile))]));
    const lastReview=Math.max(...Object.values(checks).map(check=>Date.parse(check.reviewedAt)));
    check(Number.isFinite(lastReview)&&lastReview<=now,'실제로 검토한 일시를 확인해 주세요.');
    entries.push({form,approval:{reviewer:checks.content.reviewer,reference:checks.content.reference,
      reviewedAt:new Date(lastReview).toISOString(),sha256,checks}});
  }
  check(entries.length>0,'세 검토가 완료되어 승인된 회차가 없습니다.');
  const catalog={kind:'readx-exam-catalog',version:2,entries};
  const approved=validateExamCatalog(catalog,now);
  const sha256=writeNew(destination,catalog);
  return {approved:approved.length,notSelected:forms.size-approved.length,approvedExamCatalogSha256:sha256,
    forms:approved.map(form=>({id:form.id,version:form.version,sha256:form.contentHash}))};
}

if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  try{
    const [command,formsDirectory,ledgerPath,output,...extra]=process.argv.slice(2);
    let result;
    if(command==='plan'&&!output)result=makeReviewLedger({formsDirectory,output:ledgerPath});
    else if(command==='build'&&output&&!extra.length)result=prepareApprovedCatalog({formsDirectory,ledgerPath,output});
    else throw Error('사용법: plan 원고폴더 검토목록 또는 build 원고폴더 검토목록 출력카탈로그');
    console.log(JSON.stringify(result,null,2));
  }catch(error){
    console.error(error.code?'검토 파일의 경로·접근 권한과 입력 형식을 확인해 주세요.':error.message);
    process.exitCode=1;
  }
}
