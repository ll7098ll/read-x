import React from 'react';
import { examApi, examDemo } from '../../services/examApi';
import { PublicPrivacyNotice } from '../admin/PrivacyPanel';
import { Button, Card, Checkbox, Field, Notice, Select, TextInput } from '../../ui';
import '../../next/account.css';

const value = (data: FormData, key: string) => String(data.get(key) || '').trim();
function Credentials({ prefix = '', title, withPassword = false }: { prefix?: string; title: string; withPassword?: boolean }) {
  return <fieldset className="ac-group"><legend>{title}</legend><div className="ui-form__row">
    <Field label="이름"><TextInput name={`${prefix}name`} required maxLength={40} autoComplete="off"/></Field>
    <Field label="아이디" hint="영문·숫자·점·밑줄·하이픈 3~40자"><TextInput name={`${prefix}username`} required pattern="[a-zA-Z0-9._\-]{3,40}" minLength={3} maxLength={40} autoCapitalize="none" autoComplete="off"/></Field>
    {withPassword&&<Field label="초기 비밀번호" hint="10자 이상"><TextInput type="password" name={`${prefix}password`} required minLength={10} maxLength={128} autoComplete="new-password"/></Field>}
  </div></fieldset>;
}
type AccountFormProps = { setup: boolean; busy: boolean; commissioning?: boolean; onSubmit: (body: Record<string, string>) => void };
/** 로그인, 첫 교사 계정 만들기, 첫 비밀번호 설정·복구. 가운데에 놓이는 좁은 카드 하나로 그린다. */
export function AccountForm({ setup, busy, commissioning=false, onSubmit }: AccountFormProps) {
  const [action,setAction]=React.useState<'activation'|'recovery'|null>(null);
  const [error,setError]=React.useState(''),[done,setDone]=React.useState(false),[working,setWorking]=React.useState(false);
  const activating=action==='activation';
  if(action)return <Card className="ac-auth">
    <div className="ac-auth__head">
      <h1>{activating?'첫 비밀번호 설정':'계정 비밀번호 복구'}</h1>
      <p>학원에서 본인 확인 후 받은 일회용 코드를 입력하세요. 코드는 발급 후 15분 동안 사용할 수 있습니다.</p>
    </div>
    {error&&<Notice tone="danger">{error}</Notice>}
    {done?<Notice tone="ok" role="status">{activating?'비밀번호를 설정했습니다. 설정한 비밀번호로 로그인해 주세요.':'비밀번호가 변경되었습니다. 새 비밀번호로 로그인해 주세요.'}</Notice>:<form className="ui-form" onSubmit={async e=>{
      e.preventDefault();
      const data=new FormData(e.currentTarget);
      setWorking(true);setError('');
      try{
        await examApi(activating?'/activate':'/recover',{username:value(data,'username'),code:value(data,'code'),newPassword:String(data.get('password')||'')});
        setDone(true);
      }catch(e){setError(e.message);}finally{setWorking(false);}
    }}>
      <fieldset className="ac-set" disabled={working}>
        <Field label="아이디"><TextInput name="username" required maxLength={40} autoComplete="username" autoCapitalize="none"/></Field>
        <Field label={activating?'첫 비밀번호 설정 코드':'복구 코드'}><TextInput name="code" required maxLength={128} autoComplete="one-time-code" autoCapitalize="none" spellCheck={false}/></Field>
        <Field label="새 비밀번호" hint="10자 이상"><TextInput type="password" name="password" required minLength={10} maxLength={128} autoComplete="new-password"/></Field>
        <Button type="submit" block>{activating?'비밀번호 설정':'비밀번호 복구'}</Button>
      </fieldset>
    </form>}
    <div className="ac-links"><Button variant="ghost" disabled={working} onClick={()=>{setAction(null);setDone(false);setError('');}}>로그인으로 돌아가기</Button></div>
  </Card>;
  const heading = commissioning ? '첫 운영자 로그인' : setup ? '첫 교사 계정 만들기' : '학원 계정 로그인';
  return <Card className="ac-auth">
    <div className="ac-auth__head">
      {commissioning ? <h2>{heading}</h2> : <h1>{heading}</h1>}
      <p>{commissioning ? '서버에서 등록한 운영자 계정으로 로그인해 주세요.' : setup ? '서버 컴퓨터에서 첫 교사 계정과 반을 등록해 주세요. 학생과 보호자는 로그인 후 등록합니다.' : '선생님에게 받은 계정으로 로그인해 주세요. 배정과 리포트는 계정에 따라 표시됩니다.'}</p>
    </div>
    <form className="ui-form" onSubmit={e => { e.preventDefault(); const data = new FormData(e.currentTarget); onSubmit({ username: value(data, 'username'), password: String(data.get('password') || ''), ...(setup ? { name: value(data, 'name'), className: value(data, 'className') } : {}) }); }}>
      <fieldset className="ac-set" disabled={busy}>
        {setup ? <>
          <Credentials title="교사 정보" withPassword/>
          <Field label="반 이름"><TextInput name="className" required maxLength={60}/></Field>
        </> : <>
          <Field label="아이디"><TextInput name="username" required autoComplete="username" autoCapitalize="none" maxLength={40}/></Field>
          <Field label="비밀번호"><TextInput name="password" type="password" required autoComplete="current-password" maxLength={128}/></Field>
        </>}
        <Button type="submit" block>{busy ? '확인 중…' : setup ? '교사 계정과 반 만들기' : '로그인'}</Button>
      </fieldset>
    </form>
    {!setup && !examDemo && !commissioning && <>
      <div className="ac-links">
        <Button variant="ghost" onClick={()=>setAction('activation')}>처음 접속 · 비밀번호 설정</Button>
        <Button variant="ghost" onClick={()=>setAction('recovery')}>비밀번호를 잊었어요</Button>
      </div>
      <p className="ac-quiet">학생은 학원의 보호자 확인과 최신 안내문 동의가 완료된 뒤 이용할 수 있습니다. 확인·동의를 진행할 보호자는 로그인 후 계정 설정을 열어 주세요.</p>
      <PublicPrivacyNotice/>
    </>}
  </Card>;
}
/** 학생과 연결 보호자를 등록하는 폼. 카드 안에 놓인다. */
export function RosterForm({ busy, onSubmit, classes=[], initialClassId='' }: { classes?: any[]; initialClassId?: string; busy: boolean; onSubmit: (body: unknown) => Promise<void> | void }) {
  const [parent, setParent] = React.useState(true);
  return <form className="ui-form" onSubmit={async e => { e.preventDefault(); const form = e.currentTarget; const data = new FormData(form);
    const person = (prefix: string) => ({ name: value(data, `${prefix}name`), username: value(data, `${prefix}username`) });
    await onSubmit({ credentialMode:'invite', classId:value(data,'classId') || undefined, registrationReference:value(data,'registrationReference'), student: person('student-'), ...(parent ? { parent: person('parent-') } : {}) });
  }}><fieldset className="ac-set" disabled={busy}>
    {!!classes.length && <Field label="등록 반"><Select name="classId" defaultValue={initialClassId}>{classes.filter(c=>c.active).map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</Select></Field>}
    <Credentials prefix="student-" title="학생 등록"/>
    <Checkbox label="연결 보호자 계정도 만들기" checked={parent} onChange={e => setParent(e.target.checked)}/>
    {parent && <Credentials prefix="parent-" title="연결 보호자"/>}
    <Field label="동의 전 등록 근거의 문서 관리 번호" hint="개인정보 안내문에서 검토한 최소 등록 근거에 해당하는 별도 문서 참조를 입력하세요. 실제 이용 모드에서는 필수입니다."><TextInput name="registrationReference" maxLength={300}/></Field>
    <p className="ac-quiet">계정마다 첫 비밀번호 설정 코드가 발급됩니다. 운영자가 확인한 법정대리인이 로그인해 최신 안내문에 동의하면 학생 계정을 이용할 수 있습니다.</p>
    <div className="ui-form__actions"><Button type="submit" variant="secondary">{busy ? '등록 중…' : '학생·보호자 등록'}</Button></div>
  </fieldset></form>;
}
