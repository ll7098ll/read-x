import React,{useEffect,useState} from 'react';
import {examApi} from '../../services/examApi';
import type {ExamUser} from '../../types/exam';
import {Busy,Button,Card,Disclosure,Field,KeyValues,Notice,Select,TextArea,TextInput} from '../../ui';
import '../../next/account.css';

const value=(f:FormData,k:string)=>String(f.get(k)||'');
/** 추가 인증(인증앱) 설정과 로그인 뒤 확인. gate이면 로그인 직후 가운데에 놓이는 확인 카드로 그린다. */
export function MfaPanel({user,onChanged,gate=false}:{user:ExamUser;onChanged:()=>Promise<unknown>;gate?:boolean|"page"}) {
  const [status,setStatus]=useState<any>(null),[enrollment,setEnrollment]=useState<any>(null),[codes,setCodes]=useState<string[]|null>(null);
  const [busy,setBusy]=useState(false),[error,setError]=useState(''),[message,setMessage]=useState('');
  const refresh=async()=>setStatus(await examApi('/auth/mfa/status'));
  useEffect(()=>{void refresh().catch(e=>setError(e.message));},[user.id]);
  const act=async(path:string,body:any)=>{if(busy)return;setBusy(true);setError('');setMessage('');try{
    const r=await examApi(path,body);
    if(r.recoveryCodes){setCodes(r.recoveryCodes);setEnrollment(null);}
    else if(r.secret)setEnrollment(r);
    else if(path.endsWith('/cancel'))setEnrollment(null);
    else if(path.endsWith('/challenge')||path.endsWith('/disable')||path==='/account/password')await onChanged();
    await refresh();return r;
  }catch(e){setError(e.message);}finally{setBusy(false);}};
  /* 로그인 직후 확인은 가운데 좁은 카드에 큰 제목으로, 설정 화면 안에서는 여느 카드처럼 그린다. */
  const frame=(title:string,body:React.ReactNode)=>gate
    ?<Card className="ac-auth"><div className="ac-auth__head">{gate==='page'?<h1>{title}</h1>:<h2>{title}</h2>}</div>{body}</Card>
    :<Card title={title}>{body}</Card>;
  if(codes)return frame('일회용 복구 코드를 보관하세요',<>
    <p>인증앱을 잃어버리면 비밀번호와 이 코드 한 개로 새 인증앱을 등록할 수 있습니다. 사용한 코드는 다시 쓸 수 없습니다.</p>
    <Notice tone="warn">이 화면을 닫으면 다시 표시되지 않습니다. 휴대전화와 분리된 안전한 곳에 보관하세요.</Notice>
    <ol className="ac-codelist">{codes.map(c=><li key={c}><code>{c}</code></li>)}</ol>
    <div className="ui-form__actions"><Button disabled={busy} onClick={async()=>{setCodes(null);await onChanged();}}>안전한 곳에 보관했습니다 · 계속하기</Button></div>
  </>);
  if(!status)return frame('추가 인증',error?<Notice tone="danger">{error}</Notice>:<Busy label="추가 인증 상태를 확인하고 있습니다."/>);
  return frame(gate?'계정을 확인해 주세요':'추가 인증 설정',<>
    {error&&<Notice tone="danger">{error}</Notice>}{message&&<Notice tone="ok" role="status">{message}</Notice>}
    {status.stage==='challenge'?<>
      <p>비밀번호가 확인되었습니다. 학생 정보에 접근하려면 추가 인증을 완료해 주세요.</p>
      <form className="ui-form" onSubmit={e=>{e.preventDefault();const f=new FormData(e.currentTarget);void act('/auth/mfa/challenge',{method:value(f,'method'),code:value(f,'code').trim()});}}><fieldset className="ac-set" disabled={busy}>
        <Field label="인증 방법"><Select name="method"><option value="totp">인증앱의 6자리 코드</option><option value="backup">보관한 일회용 복구 코드</option><option value="server-recovery">본인 확인 후 발급받은 서버 복구 코드</option></Select></Field>
        <Field label="인증 또는 복구 코드" hint="코드를 이미 사용했다면 다음 코드로 시도하세요. 휴대전화 시간은 자동 설정을 사용해 주세요."><TextInput name="code" required maxLength={128} autoComplete="one-time-code" spellCheck={false}/></Field>
        <Button type="submit" block={!!gate}>추가 인증</Button>
      </fieldset></form>
    </>:enrollment?<>
      <div className="ac-step">
        <h3 className="ac-h">인증앱에 계정을 추가하세요</h3>
        <p>수동 등록에서 시간 기반 코드, 6자리, 30초 간격을 선택해 주세요.</p>
        <KeyValues items={[{k:'발급자',v:enrollment.issuer},{k:'계정',v:enrollment.account}]}/>
        <Field label="인증앱 수동 등록용 설정키" hint={<>설정키를 다른 사람에게 전달하거나 공용 기기에 저장하지 마세요. 등록은 {new Date(enrollment.expiresAt).toLocaleTimeString('ko-KR',{timeZone:'Asia/Seoul'})}까지 유효합니다.</>}>
          <TextArea className="ac-code" readOnly value={enrollment.secret} autoComplete="off" spellCheck={false} rows={3}/>
        </Field>
      </div>
      <form className="ui-form" onSubmit={e=>{e.preventDefault();const f=new FormData(e.currentTarget);void act('/auth/mfa/confirm',{enrollmentId:enrollment.enrollmentId,code:value(f,'code')});}}><fieldset className="ac-set" disabled={busy}>
        <Field label="앱에 표시된 6자리 코드"><TextInput name="code" inputMode="numeric" pattern="[0-9]{6}" required minLength={6} maxLength={6} autoComplete="one-time-code"/></Field>
        <div className="ui-form__actions">
          <Button type="submit">인증앱 등록 완료</Button>
          <Button variant="ghost" disabled={busy} onClick={()=>void act('/auth/mfa/cancel',{enrollmentId:enrollment.enrollmentId})}>등록 취소</Button>
        </div>
      </fieldset></form>
    </>:<>
      <p>{status.stage==='recovery-enroll'?'복구가 확인되었습니다. 학생 정보에 접근하기 전에 새 인증앱을 등록해 주세요.':status.enrolled?`인증앱이 등록되어 있습니다. 남은 복구 코드 ${status.recoveryRemaining}개`:'인증앱을 등록하면 비밀번호에 더해 추가 코드를 확인합니다.'}</p>
      {status.mandatory&&<Notice>교사·운영자는 추가 인증이 필수입니다.</Notice>}
      {gate&&user.mustChangePassword&&<form className="ui-form" onSubmit={e=>{e.preventDefault();const f=new FormData(e.currentTarget);void act('/account/password',{currentPassword:value(f,'currentPassword'),newPassword:value(f,'newPassword')});}}><fieldset className="ac-group" disabled={busy}>
        <legend>먼저 초기 비밀번호를 변경하세요</legend>
        <Field label="현재 비밀번호"><TextInput name="currentPassword" type="password" required maxLength={128} autoComplete="current-password"/></Field>
        <Field label="본인이 사용할 새 비밀번호" hint="10자 이상"><TextInput name="newPassword" type="password" required minLength={10} maxLength={128} autoComplete="new-password"/></Field>
        <div className="ui-form__actions"><Button type="submit">초기 비밀번호 변경</Button></div>
      </fieldset></form>}
      <Disclosure className="ac-panel" open={!status.enrolled||status.stage==='recovery-enroll'} summary={status.enrolled?'새 인증앱으로 변경':'인증앱 등록 시작'}>
        <form className="ui-form" onSubmit={e=>{e.preventDefault();const f=new FormData(e.currentTarget);void act('/auth/mfa/enroll',{currentPassword:value(f,'password'),code:value(f,'code')});}}><fieldset className="ac-set" disabled={busy}>
          <Field label="현재 비밀번호"><TextInput name="password" type="password" required maxLength={128} autoComplete="current-password"/></Field>
          {status.enrolled&&status.stage!=='recovery-enroll'&&<FactorField/>}
          <div className="ui-form__actions"><Button type="submit" variant="secondary">인증앱 등록 시작</Button></div>
        </fieldset></form>
      </Disclosure>
      {status.enrolled&&status.stage==='full'&&<>
        <Disclosure className="ac-panel" summary="복구 코드 다시 발급">
          <p className="ac-quiet">다시 발급하면 이전 복구 코드는 모두 무효가 됩니다.</p>
          <form className="ui-form" onSubmit={e=>{e.preventDefault();const f=new FormData(e.currentTarget);void act('/auth/mfa/recovery-codes',{currentPassword:value(f,'password'),code:value(f,'code')});}}><fieldset className="ac-set" disabled={busy}>
            <Field label="현재 비밀번호"><TextInput name="password" type="password" required maxLength={128} autoComplete="current-password"/></Field>
            <FactorField/>
            <div className="ui-form__actions"><Button type="submit" variant="secondary">복구 코드 새로 발급</Button></div>
          </fieldset></form>
        </Disclosure>
        {!status.mandatory&&<Disclosure className="ac-panel" summary="추가 인증 해제">
          <form className="ui-form" onSubmit={e=>{e.preventDefault();if(!window.confirm('추가 인증을 해제할까요? 이후에는 비밀번호만으로 로그인합니다.'))return;const f=new FormData(e.currentTarget);void act('/auth/mfa/disable',{currentPassword:value(f,'password'),code:value(f,'code')});}}><fieldset className="ac-set" disabled={busy}>
            <Field label="현재 비밀번호"><TextInput name="password" type="password" required maxLength={128} autoComplete="current-password"/></Field>
            <FactorField/>
            <div className="ui-form__actions"><Button type="submit" variant="danger">추가 인증 해제</Button></div>
          </fieldset></form>
        </Disclosure>}
      </>}
      {user.mustChangePassword&&<Notice role="status">위에서 초기 비밀번호를 본인 비밀번호로 변경한 뒤 인증앱을 등록해 주세요.</Notice>}
    </>}
  </>);
}
function FactorField(){return <Field label="인증앱의 새 6자리 코드" hint="방금 사용한 코드는 다음 코드로 바뀐 뒤 입력하세요."><TextInput name="code" inputMode="numeric" pattern="[0-9]{6}" required minLength={6} maxLength={6} autoComplete="one-time-code"/></Field>;}
