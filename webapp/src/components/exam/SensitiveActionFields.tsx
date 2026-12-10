import React from 'react';
import type {ExamUser} from '../../types/exam';
import {Field,TextInput} from '../../ui';
import '../../next/account.css';
export const sensitiveProof=(f:FormData)=>({currentPassword:String(f.get('currentPassword')||''),mfaCode:String(f.get('mfaCode')||'')});
/** 중요한 변경 전에 본인을 다시 확인하는 입력 칸. 다른 폼 안에 넣어 쓴다. */
export function SensitiveActionFields({user,required=true,alwaysPassword=false}:{user:Pick<ExamUser,'mfaEnabled'>;required?:boolean;alwaysPassword?:boolean}){
  if(!user.mfaEnabled)return alwaysPassword?<Field label="현재 비밀번호"><TextInput name="currentPassword" type="password" required={required} maxLength={128} autoComplete="current-password"/></Field>:null;
  return <fieldset className="ac-group"><legend>보안을 위해 다시 확인해 주세요</legend>
    <div className="ui-form__row">
      <Field label="본인의 현재 비밀번호"><TextInput name="currentPassword" type="password" required={required} maxLength={128} autoComplete="current-password"/></Field>
      <Field label="인증앱의 새 6자리 코드"><TextInput name="mfaCode" inputMode="numeric" pattern="[0-9]{6}" required={required} minLength={6} maxLength={6} autoComplete="one-time-code"/></Field>
    </div>
    <p className="ac-quiet">{required?'이 변경을 적용하기 전에 본인을 확인합니다.':'담당 반·권한·활성 상태를 변경할 때 입력해 주세요.'} 방금 사용한 코드는 다음 코드로 바뀐 뒤 입력하세요.</p>
  </fieldset>;
}
