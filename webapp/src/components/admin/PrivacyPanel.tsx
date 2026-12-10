import {IssuedActivationCodes,type ActivationInvite} from '../exam/IssuedActivationCodes';
import React, { useEffect, useRef, useState } from 'react';
import { Download } from 'lucide-react';
import { examApi } from '../../services/examApi';
import { useVisibleReportCheck } from '../../services/useVisibleReportCheck';
import type { ExamUser } from '../../types/exam';
import {SensitiveActionFields,sensitiveProof} from '../exam/SensitiveActionFields';
import {legalDocumentLimits,smsNoticeFields} from '../../../shared/privacy.mjs';
import {smsNoticeLabels} from './GuardianSmsPanel';
import {Busy,Button,Card,Checkbox,Chip,Field,Notice,Select,TextArea,TextInput,type ChipTone} from '../../ui';
import {Fold,FormSet,Messages} from './manageParts';

const labels: Record<string,string> = { verification_pending:'법정대리인 확인 대기', policy_pending:'안내문 게시 대기', consent_pending:'보호자 동의 대기', granted:'이용 동의 완료', policy_changed:'변경 안내문 동의 대기', withdrawn:'동의 철회', synthetic:'가상 자료 검증용' };
const fields: Record<string,string> = { version:'안내문 버전', operatorLegalName:'개인정보 처리 사업자명', privacyContact:'개인정보 담당자·문의 연락처', purpose:'필수 수집·이용 목적', items:'필수 수집 항목', retention:'보유기간과 파기 기준', refusal:'동의 거부 권리와 거부 시 영향', childNotice:'어린이가 이해할 수 있는 안내', guardianNotice:'법정대리인 확인 방법과 동의·철회 방법', enrollmentBasisReference:'동의 전 최소 등록의 처리 근거·검토 문서 참조', reviewReference:'안내문·확인 절차 검토 문서 참조' };
const documentLabels={privacyPolicy:'개인정보 처리방침',importantTerms:'중요 이용조건',terms:'이용조건 전문'};
const val = (f:FormData,k:string) => String(f.get(k)||'').trim();
const when = (at:number) => new Date(at).toLocaleString('ko-KR',{timeZone:'Asia/Seoul'});
const consentTone=(status:string):ChipTone|undefined=>status==='granted'?'ok':status==='withdrawn'?'danger':status==='synthetic'?'sample':'warn';
const ConsentChip=({status}:{status:string})=><Chip tone={consentTone(status)}>{labels[status]||'확인 필요'}</Chip>;

type ConsentPolicy = {
  id:string; version:string; contentHash:string; documents?:object;
  optional:{id:string;title:string}[];
};
type ConsentGrant = {id:string;optional:Record<string,boolean>};

function GuardianConsentForm({studentId,policy,grant,disabled,onSave}:
  {studentId:string;policy:ConsentPolicy;grant?:ConsentGrant;disabled:boolean;onSave:(body:object)=>void}) {
  const [choices,setChoices]=useState(()=>Object.fromEntries(policy.optional.map(({id})=>[
    id,grant?grant.optional?.[id]?'yes':'no':'',
  ])));
  if(grant&&!policy.optional.length)return <Notice tone="ok">필수 동의를 완료했습니다.</Notice>;
  const changed=grant&&policy.optional.some(({id})=>(choices[id]==='yes')!==grant.optional?.[id]);
  return <form className="ui-form" onSubmit={event=>{
    event.preventDefault();
    const form=new FormData(event.currentTarget);
    onSave({studentId,policyId:policy.id,policyHash:policy.contentHash,
      optional:Object.fromEntries(policy.optional.map(({id})=>[id,choices[id]==='yes'])),
      ...(grant?{baseConsentId:grant.id}:{required:form.has('required'),
        ...(policy.documents?{termsAcknowledged:form.has('termsAcknowledged')}:{})}),
    });
  }}><FormSet disabled={disabled} legend={grant?'선택 동의 설정':'개인정보 동의와 이용조건 확인'}>
    {grant?<p className="mg-note">선택 동의를 바꾼 뒤에도 자녀는 학습을 계속할 수 있습니다.</p>:<div>
      {policy.documents&&<Checkbox name="termsAcknowledged" required label={<>{policy.version} 이용조건과 중요 안내를 읽었습니다.</>}/>}
      <Checkbox name="required" required label="안내문을 확인했으며 자녀의 필수 개인정보 수집·이용에 동의합니다."/>
    </div>}
    {policy.optional.map(({id,title})=><Field key={id} label={<>선택 · {title}</>}>
      <Select name={'optional-'+id} required value={choices[id]} onChange={event=>setChoices({...choices,[id]:event.target.value})}>
        <option value="" disabled>동의 여부 선택</option><option value="no">동의하지 않음</option><option value="yes">동의함</option>
      </Select>
    </Field>)}
    <div className="ui-form__actions"><Button type="submit" variant={grant?'secondary':'primary'} disabled={!!grant&&!changed}>{grant?'선택 동의 변경 저장':'동의 선택 저장'}</Button></div>
  </FormSet></form>;
}

function downloadDocument(name:string,contents:string){
  const url=URL.createObjectURL(new Blob([contents],{type:'text/plain;charset=utf-8'}));
  const link=document.createElement('a');
  link.href=url;
  link.download=name;
  link.click();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
}

export function PolicyNotice({ policy:p, heading:Heading='h3' }: {policy:any;heading?:'h2'|'h3'}) {
  return <article className="mg-policy"><header className="mg-policy__head"><Heading className="mg-policy__title">개인정보 안내 · {p.version}</Heading>
    {Number.isFinite(p.publishedAt)&&<p className="mg-note">게시 시각 {when(p.publishedAt)}</p>}</header>
    {p.documents&&<>
      <Fold title="개인정보 처리방침">
        <p className="mg-doc">{p.documents.privacyPolicy}</p>
        <div className="mg-actions no-print"><Button variant="soft" size="sm" onClick={()=>downloadDocument('readx-privacy-policy.txt',`개인정보 처리방침 · ${p.version}\n\n${p.documents.privacyPolicy}`)}><Download size={18} aria-hidden="true"/>처리방침 사본 내려받기</Button></div>
      </Fold>
      <Fold title="이용조건">
        <h4 className="mg-h4">중요 이용조건</h4><p className="mg-doc"><strong>{p.documents.importantTerms}</strong></p>
        <h4 className="mg-h4">이용조건 전문</h4><p className="mg-doc">{p.documents.terms}</p>
        <div className="mg-actions no-print"><Button variant="soft" size="sm" onClick={()=>downloadDocument('readx-terms.txt',`이용조건 · ${p.version}\n\n중요 이용조건\n${p.documents.importantTerms}\n\n이용조건 전문\n${p.documents.terms}`)}><Download size={18} aria-hidden="true"/>이용조건 사본 내려받기</Button></div>
      </Fold>
    </>}
    {['operatorLegalName','privacyContact','purpose','items','retention','refusal','childNotice','guardianNotice'].map(k=><div className="mg-policy__part" key={k}><h4 className="mg-h4">{fields[k]}</h4><p className="mg-doc">{p[k]}</p></div>)}
    {p.optional.map((v:any)=><section className="mg-policy__part" key={v.id}><h4 className="mg-h4">선택 · {v.title}</h4><p>목적: {v.purpose}</p><p>항목: {v.items}</p><p>보유기간: {v.retention}</p><p>거부 권리와 영향: {v.refusal}</p></section>)}
    {p.smsNotice&&<section className="mg-policy__part"><h4 className="mg-h4">보호자 문자 수신 안내</h4><dl className="mg-dl">{Object.entries(smsNoticeLabels).map(([key,label])=>
      <React.Fragment key={key}><dt>{label}</dt><dd>{p.smsNotice[key]}</dd></React.Fragment>)}</dl></section>}
  </article>;
}

export function PublicPrivacyNotice({standalone=false}: {standalone?:boolean}={}) {
  const [policies,setPolicies]=useState<any[]|null>(null),[error,setError]=useState('');
  const [request,setRequest]=useState(standalone?1:0);
  useEffect(()=>{
    if(!request)return;
    let current=true;
    setError('');
    void examApi('/privacy/notice').then(d=>{if(current)setPolicies(d.policies);}).catch(e=>{if(current)setError(e.message);});
    return()=>{current=false;};
  },[request]);
  const content=<>{error?<Notice tone="danger" action={<Button variant="secondary" size="sm" onClick={()=>setRequest(n=>n+1)}>다시 불러오기</Button>}>{error}</Notice>
    : policies===null?<Busy label="문서를 불러오는 중입니다."/>:policies.length===0?<Notice>게시된 개인정보 문서가 없습니다.</Notice>
      :policies.map(p=>standalone?<Card key={p.id}><PolicyNotice policy={p} heading="h2"/></Card>:<PolicyNotice key={p.id} policy={p}/>)}</>;
  if(standalone)return content;
  return <Fold title="개인정보 안내문 확인 · 처리방침과 이용조건" onToggle={e=>{if(e.currentTarget.open&&!request)setRequest(1);}}>
    {!!request&&content}
  </Fold>;
}

export function PrivacyPanel({user,people,onChanged,commissioning=false}: {user:ExamUser;people:any[];onChanged:()=>Promise<unknown>;commissioning?:boolean}) {
  const [data,setData]=useState<any>(null),[busy,setBusy]=useState(false),[error,setError]=useState(''),[message,setMessage]=useState('');
  const [activationInvite,setActivationInvite]=useState<ActivationInvite|null>(null);
  const [optional,setOptional]=useState<string[]>([]);
  const [smsNoticeEnabled,setSmsNoticeEnabled]=useState(false);
  const [preview,setPreview]=useState<{version:string;contentHash:string}|null>(null);
  const pending=useRef(new Map<string,string>());
  const staffSummary=user.role==='teacher'&&!user.isOwner;
  const refresh=async()=>{setData(await examApi('/privacy/dashboard'));setError('');};
  const summaryVisible=useVisibleReportCheck(staffSummary&&data?user.id:null,{
    load:()=>examApi('/privacy/dashboard'),
    onCurrent:setData,
    onUnavailable:reason=>{
      setData(null);
      setError(reason==='access'?'학생 동의 상태를 볼 수 있는 권한을 확인하지 못했습니다.':'연결을 확인한 뒤 학생 동의 상태를 다시 불러와 주세요.');
    },
  });
  useEffect(()=>{void refresh().catch(e=>setError(e.message));},[user.id]);
  useEffect(()=>{setOptional(data?.policy?.optional.map(v=>v.id)||[]);},[data?.policy?.id]);
  useEffect(()=>{setSmsNoticeEnabled(!!data?.policy?.smsNotice);},[data?.policy?.id]);
  const act=async(path:string,body:any,success:string,proof?:FormData)=>{
    if(busy)return;
    setBusy(true);setError('');setMessage('');
    const key=path+JSON.stringify(body);
    if(['/privacy/consents','/privacy/withdraw'].includes(path)){
      if(!pending.current.has(key))pending.current.set(key,crypto.randomUUID());
      body={...body,requestId:pending.current.get(key)};
    }
    try{
      const result=await examApi(path,proof?{...body,...sensitiveProof(proof)}:body);
      if(result.invite)setActivationInvite(result.invite);
      pending.current.delete(key);
      await refresh();await onChanged();setMessage(success);
    }catch(e){
      if(['/privacy/consents','/privacy/withdraw'].includes(path)&&[403,409].includes(e.status)){
        pending.current.delete(key);
        await refresh().catch(()=>{});
      }
      setError(e.message);
    }finally{setBusy(false);}
  };
  const savePolicy=async(e:React.FormEvent<HTMLFormElement>)=>{
    e.preventDefault();
    const f=new FormData(e.currentTarget);
    const body={previousPolicyId:data.policy?.id||null,...Object.fromEntries(Object.keys(fields).map(k=>[k,val(f,k)])),
      optional:optional.map(id=>Object.fromEntries(['id','title','purpose','items','retention','refusal'].map(k=>[k,k==='id'?id:val(f,id+'-'+k)]))),
      documents:Object.fromEntries(Object.keys(documentLabels).map(key=>[key,val(f,'document-'+key)])),
      ...(f.has('smsNoticeEnabled')?{smsNotice:{...Object.fromEntries(Object.keys(smsNoticeLabels).map(key=>[key,val(f,'sms-'+key)])),
        retentionDays:Number(val(f,'sms-retention-days'))}}:{}),
      reviewed:f.has('reviewed')};
    const submitter=(e.nativeEvent as SubmitEvent).submitter;
    if(!(submitter instanceof HTMLButtonElement)||submitter.value!=='preview'){
      await act('/privacy/policies',body,'안내문을 게시했습니다. 기존 동의가 있으면 최신 버전의 동의를 다시 받아야 합니다.',f);
      return;
    }
    if(busy)return;
    setBusy(true);setError('');setMessage('');setPreview(null);
    try{setPreview(await examApi('/privacy/policies/preview',body));}
    catch(error){setError(error.message);}
    finally{setBusy(false);}
  };
  const heading=commissioning?'개인정보 안내문':'보호자 확인·동의';
  if(!data||!summaryVisible)return <Card title={heading}>{error?<><Notice tone="danger">{error}</Notice>
    <Button variant="secondary" onClick={()=>{setError('');void refresh().catch(e=>setError(e.message));}}>다시 불러오기</Button></>
    :<Busy label={staffSummary?'학생 동의 상태를 확인하고 있습니다.':'이력을 불러오는 중입니다.'}/>}</Card>;
  const students=people.filter(v=>v.role==='student'),parents=people.filter(v=>v.role==='parent');
  const policyVersions=new Map(data.policies.map(p=>[p.id,p]));
  return <Card title={heading}><Messages error={error} message={message}/>
    {data.mode==='synthetic'?<Notice tone="sample">가상 자료 검증 모드입니다. 이 자료와 계정으로 실제 개인정보 동의를 받을 수 없습니다.</Notice>:<>
      {!commissioning&&user.role==='teacher'&&<><p className="mg-note">학생 등록만으로 동의가 완료되지 않습니다. 법정대리인 확인과 보호자의 최신 안내문 동의가 완료되어야 학생이 이용할 수 있습니다.</p><ul className="mg-list" aria-label="학생별 동의 상태">{data.students.map(s=><li key={s.id}><div className="mg-list__row"><b>{s.name}</b><ConsentChip status={s.consentStatus}/></div></li>)}</ul></>}
      {user.isOwner&&<>
        {!commissioning&&<Fold title="나중에 연결할 보호자 계정 등록"><p className="mg-note">학생만 먼저 등록했거나 형제·자매를 연결할 보호자 계정이 없을 때 등록하세요. 계정 등록 후에도 법정대리인 확인과 동의가 필요합니다.</p><form className="ui-form" onSubmit={async e=>{e.preventDefault();const f=new FormData(e.currentTarget);await act('/org/parents',{name:val(f,'name'),username:val(f,'username'),credentialMode:'invite',registrationReference:val(f,'registrationReference')},'보호자 계정을 등록했습니다.');}}><FormSet disabled={busy}><div className="ui-form__row"><Field label="보호자 이름"><TextInput name="name" required maxLength={40}/></Field><Field label="보호자 아이디"><TextInput name="username" required pattern="[a-zA-Z0-9._\-]{3,40}" maxLength={40} autoComplete="off"/></Field><Field label="계정 등록 근거의 문서 관리 번호"><TextInput name="registrationReference" required maxLength={300}/></Field></div><div className="ui-form__actions"><Button type="submit" variant="secondary">보호자 계정 등록</Button></div></FormSet></form></Fold>}
        <IssuedActivationCodes invites={activationInvite?[activationInvite]:[]} onClose={()=>setActivationInvite(null)}/>
        <Fold open={commissioning||undefined} title="개인정보 안내문·이용조건 게시"><p className="mg-note">검토한 문서를 게시하세요. 새 버전을 게시하면 기존 보호자도 최신 이용조건을 확인하고 개인정보 동의를 다시 선택해야 합니다.</p>
          <form className="ui-form" key={data.policy?.id||'new'} onChange={()=>setPreview(null)} onSubmit={savePolicy}><FormSet disabled={busy}>
            {Object.entries(fields).map(([k,label])=><Field key={k} label={label}>{['version','operatorLegalName','privacyContact'].includes(k)?<TextInput name={k} required maxLength={200} defaultValue={k==='version'?'':data.policy?.[k]||''}/>:<TextArea name={k} required maxLength={3000} defaultValue={data.policy?.[k]||''}/>}</Field>)}
            <FormSet legend="로그인 전 공개할 문서">
              {Object.entries(documentLabels).map(([key,label])=><Field key={key} label={label}><TextArea name={'document-'+key} required rows={6} maxLength={legalDocumentLimits[key]} defaultValue={data.policy?.documents?.[key]||''}/></Field>)}
            </FormSet>
            <p className="mg-note">선택 동의는 필수 수집과 분리하여 작성하세요. 결제·문자·외부 AI 서비스는 별도 검토 후 연결합니다.</p>
            {optional.map(id=><div className="mg-item" key={id}><FormSet legend="선택 동의 항목">{['title','purpose','items','retention','refusal'].map(k=><Field key={k} label={{title:'제목',purpose:'목적',items:'항목',retention:'보유기간',refusal:'거부 권리와 영향'}[k]}><TextArea name={id+'-'+k} required maxLength={2000} defaultValue={data.policy?.optional.find(v=>v.id===id)?.[k]||''}/></Field>)}<div className="ui-form__actions"><Button variant="danger" size="sm" onClick={()=>{setPreview(null);setOptional(old=>old.filter(v=>v!==id));}}>선택 항목 제거</Button></div></FormSet></div>)}
            <div className="ui-form__actions"><Button variant="soft" disabled={optional.length>=10} onClick={()=>{setPreview(null);setOptional(old=>[...old,'option_'+crypto.randomUUID().slice(0,8)]);}}>선택 동의 항목 추가</Button></div>
            <Fold open={smsNoticeEnabled||undefined} title="보호자 문자 수신 안내">
              <Checkbox name="smsNoticeEnabled" checked={smsNoticeEnabled} onChange={e=>setSmsNoticeEnabled(e.currentTarget.checked)} label="검토한 문자 수신 안내를 게시합니다."/>
              {smsNoticeEnabled&&<>
                {Object.entries(smsNoticeLabels).map(([key,label])=><Field key={key} label={label}><TextArea name={'sms-'+key} required maxLength={smsNoticeFields[key]} defaultValue={data.policy?.smsNotice?.[key]||''}/></Field>)}
                <Field label="신청일부터 휴대전화 번호를 보유할 일수"><TextInput name="sms-retention-days" type="number" min={1} max={365} required defaultValue={data.policy?.smsNotice?.retentionDays||''}/></Field>
              </>}
            </Fold>
            <Checkbox name="reviewed" required label="공개 문서와 실제 운영 내용, 사전 등록 근거 및 법정대리인 확인 절차를 검토했습니다."/><SensitiveActionFields user={user}/>
            <div className="ui-form__actions"><Button type="submit" variant="secondary">새 버전 게시</Button>
            <Button type="submit" variant="soft" value="preview" formNoValidate>검토용 해시 확인</Button></div>
            {preview&&<Notice role="status">{preview.version} · 검토용 해시 <code className="mg-code">{preview.contentHash}</code></Notice>}
          </FormSet></form>
        </Fold>
        {data.policies.length>1&&<Fold title={<>이전 게시 버전 {data.policies.length-1}건</>}>
          {data.policies.slice(0,-1).reverse().map(p=><Fold key={p.id} title={<>{p.version} · {when(p.publishedAt)}</>}><PolicyNotice policy={p}/></Fold>)}
        </Fold>}
        {!commissioning&&<Fold title="법정대리인 확인 기록"><Notice tone="warn">학원에서 실제 확인을 마친 뒤 기록하세요. 신분증·주민등록번호·가족관계 서류를 이 화면에 입력하거나 붙여 넣지 마세요. 별도 보관 문서의 관리 번호만 기록합니다.</Notice>
          <form className="ui-form" onSubmit={e=>{e.preventDefault();const f=new FormData(e.currentTarget),studentId=val(f,'studentId');void act('/privacy/verifications',{studentId,parentId:val(f,'parentId'),method:val(f,'method'),reference:val(f,'reference'),reason:val(f,'reason'),previousVerificationId:data.verifications.filter(v=>v.studentId===studentId&&!v.revokedAt).at(-1)?.id||null,confirmed:f.has('confirmed')},'법정대리인 확인을 기록했습니다. 보호자는 비밀번호 변경 후 안내문에 동의할 수 있습니다.',f);}}><FormSet disabled={busy}><div className="ui-form__row"><Field label="학생"><Select name="studentId" required><option value="">학생 선택</option>{students.map(v=><option key={v.id} value={v.id}>{v.name}</option>)}</Select></Field><Field label="법정대리인 계정"><Select name="parentId" required><option value="">보호자 선택</option>{parents.map(v=><option key={v.id} value={v.id}>{v.name} · {v.username}</option>)}</Select></Field><Field label="실제 확인 방법"><Select name="method"><option value="in_person">대면 확인</option><option value="signed_document">서면 문서 확인</option></Select></Field></div><div className="ui-form__row"><Field label="별도 보관 확인 문서 관리 번호"><TextInput name="reference" required maxLength={300}/></Field><Field label="확인 사유"><TextInput name="reason" required maxLength={500}/></Field></div><Checkbox name="confirmed" required label="본인과 법정대리인 관계를 학원의 검토된 절차로 확인했습니다."/><SensitiveActionFields user={user}/><div className="ui-form__actions"><Button type="submit" variant="secondary">확인 기록 저장</Button></div></FormSet></form>
          {data.verifications.filter(v=>!v.revokedAt).map(v=><form className="ui-form mg-item" key={v.id} onSubmit={e=>{e.preventDefault();const f=new FormData(e.currentTarget);void act(`/privacy/verifications/${v.id}/revoke`,{reason:val(f,'reason')},'확인을 해제했습니다. 학생 이용과 보호자의 학습정보 접근이 중지됩니다.',f);}}><p><b>{students.find(s=>s.id===v.studentId)?.name} · {parents.find(p=>p.id===v.parentId)?.name}</b> · {when(v.at)}</p><Field label="연결 해제 사유"><TextInput name="reason" required maxLength={500}/></Field><SensitiveActionFields user={user}/><div className="ui-form__actions"><Button type="submit" variant="danger" disabled={busy}>확인·연결 해제</Button></div></form>)}
        </Fold>}
      </>}
      {data.policy?<div className="mg-divide"><PolicyNotice policy={data.policy}/></div>:<Notice>{commissioning?'게시된 안내문이 없습니다.':'학원에서 개인정보 안내문을 게시한 뒤 동의를 진행할 수 있습니다.'}</Notice>}
      {user.role==='parent'&&<>
        {data.mustChangePassword&&<Notice tone="warn" role="status">동의 전에 초기 비밀번호를 본인 비밀번호로 변경해 주세요.</Notice>}
        {!data.students.length&&<Notice>법정대리인 확인이 완료된 자녀가 없습니다. 학원에 확인 절차를 문의해 주세요.</Notice>}
        {data.students.map(s=>{
          const latest=data.consents.filter(c=>c.studentId===s.id).at(-1);
          const grant=s.consentStatus==='granted'&&latest?.action==='grant'&&latest.required===true?latest:undefined;
          return <section className="mg-item" key={s.id}><div className="mg-item__head"><h3 className="mg-h">{s.name}</h3><ConsentChip status={s.consentStatus}/></div>
          {data.policy&&<GuardianConsentForm key={data.policy.id+':'+(grant?.id||s.consentRevision||s.consentStatus)} studentId={s.id}
            policy={data.policy} grant={grant} disabled={busy||data.mustChangePassword||!s.consentRevision}
            onSave={body=>void act('/privacy/consents',grant?body:{...body,consentRevision:s.consentRevision},
              grant?'선택 동의를 변경했습니다.':'확인과 동의 선택을 저장했습니다.')}/>}
          <form className="mg-divide" onSubmit={e=>{
            e.preventDefault();
            if(window.confirm('필수 수집·이용 동의를 철회하면 학생의 이용과 자녀 리포트 접근이 중지됩니다. 철회할까요?')){
              void act('/privacy/withdraw',{studentId:s.id,consentRevision:s.consentRevision},'동의를 철회했습니다. 학생 이용과 학습정보 접근을 중지했습니다. 기록 삭제·보관은 학원에 문의해 주세요.');
            }
          }}><Button type="submit" variant="danger" disabled={busy||!s.consentRevision}>필수 동의 철회·이용 중지</Button></form>
        </section>;})}
      </>}
      {!commissioning&&!staffSummary&&<Fold title={<>기록된 동의·철회 이력 {data.consents.length}건</>}>{data.consents.slice().reverse().map(c=><article className="mg-item" key={c.id}><p>{c.studentName} · {when(c.at)} · {c.action==='withdraw'?'필수 동의 철회':c.previousConsentId?'선택 동의 변경':'동의 선택 저장'} · 안내문 {c.policy?.version||'미게시'}{c.termsAcknowledged===true&&!c.previousConsentId&&' · 이용조건 확인'}</p>{c.action==='grant'&&<ul className="mg-list mg-list--plain">{Object.entries(c.optional).map(([key,v])=><li key={key}>{c.policy?.optional.find(item=>item.id===key)?.title||key} · {v?'동의':'동의하지 않음'}</li>)}</ul>}{c.policy&&<Fold title="당시 안내문"><PolicyNotice policy={policyVersions.get(c.policyId)||c.policy}/></Fold>}</article>)}</Fold>}
    </>}
  </Card>;
}
