import React from 'react';
import type {ExamUser} from '../../types/exam';
import {Field,TextInput} from '../../ui';
import '../../next/manage.css';
export function RightsProof({user}:{user:ExamUser}){return <fieldset className="mg-proof"><legend>본인 확인</legend><Field label="본인의 현재 비밀번호"><TextInput name="currentPassword" type="password" required maxLength={128} autoComplete="current-password"/></Field>{user.mfaEnabled&&<Field label="인증앱의 새 코드" hint="방금 사용한 코드는 다음 코드로 바뀐 뒤 입력하세요."><TextInput name="mfaCode" pattern="[0-9]{6}" inputMode="numeric" required minLength={6} maxLength={6} autoComplete="one-time-code"/></Field>}</fieldset>;}
