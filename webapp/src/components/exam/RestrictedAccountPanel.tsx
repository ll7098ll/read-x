import React,{useState} from 'react';
import type {ExamUser} from '../../types/exam';
import {RightsPanel} from '../admin/RightsPanel';
import {PrivacyPanel} from '../admin/PrivacyPanel';
import {MfaPanel} from './MfaPanel';
import {examApi} from '../../services/examApi';
import {Button,Card,Field,Notice,PageHeader,TextInput} from '../../ui';
import '../../next/account.css';
/** 일반 서비스 처리가 정지된 계정의 화면. 권리 요청과 계정 보안 설정만 남긴다. */
export function RestrictedAccountPanel({user,onChanged}:{user:ExamUser;onChanged:()=>Promise<unknown>}){
 const [busy,setBusy]=useState(false),[error,setError]=useState('');
 return <div className="ac-stack">
  <PageHeader title="일반 서비스 처리가 정지되어 있습니다"
   aside={<Button variant="secondary" disabled={busy} onClick={()=>void onChanged()}>현재 상태 다시 확인</Button>}/>
  <Notice tone="warn">수업·평가·일반 리포트 이용이 제한됩니다. 본인의 권리 요청과 필요한 계정 보안 설정은 계속 이용할 수 있습니다. 해제는 학원에서 요청 의사와 처리 근거를 확인한 뒤 진행합니다.</Notice>
  <RightsPanel user={user} onChanged={onChanged}/>
  {user.role==='parent'&&<PrivacyPanel user={user} people={[]} onChanged={onChanged}/>}
  <Card title="본인 비밀번호 변경">
   {error&&<Notice tone="danger">{error}</Notice>}
   <form className="ui-form" onSubmit={async e=>{e.preventDefault();if(busy)return;const f=new FormData(e.currentTarget);setBusy(true);setError('');try{await examApi('/account/password',{currentPassword:String(f.get('currentPassword')),newPassword:String(f.get('newPassword')),code:String(f.get('code')||'')});await onChanged();}catch(e){setError(e.message);}finally{setBusy(false);}}}><fieldset className="ac-set" disabled={busy}>
    <div className="ui-form__row">
     <Field label="현재 비밀번호"><TextInput name="currentPassword" type="password" required maxLength={128} autoComplete="current-password"/></Field>
     <Field label="새 비밀번호" hint="10자 이상"><TextInput name="newPassword" type="password" required minLength={10} maxLength={128} autoComplete="new-password"/></Field>
     {user.mfaEnabled&&<Field label="인증앱의 새 코드"><TextInput name="code" required pattern="[0-9]{6}" maxLength={6} inputMode="numeric" autoComplete="one-time-code"/></Field>}
    </div>
    <div className="ui-form__actions"><Button type="submit" variant="secondary">비밀번호 변경</Button></div>
   </fieldset></form>
  </Card>
  <MfaPanel user={user} onChanged={onChanged}/>
 </div>;
}
