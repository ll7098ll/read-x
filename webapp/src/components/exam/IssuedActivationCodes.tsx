import React from 'react';
import {Button,Chip,Field,Notice,TextArea} from '../../ui';
import '../../next/account.css';

export type ActivationInvite = {
  purpose: 'activation';
  role: 'student'|'parent';
  username: string;
  code: string;
  expiresAt: number;
};

/** 방금 발급한 첫 비밀번호 설정 코드. 닫으면 다시 볼 수 없다. */
export function IssuedActivationCodes({invites,onClose}: {invites:ActivationInvite[];onClose:()=>void}) {
  if(!invites.length)return null;
  return <section className="ac-codes" aria-label="발급된 첫 비밀번호 설정 코드">
    <h2 className="ac-codes__title">첫 비밀번호 설정 코드</h2>
    <Notice tone="ok" role="status">설정 코드를 발급했습니다. 학원에서 본인을 확인한 뒤 전달해 주세요.</Notice>
    {invites.map(invite=><div key={invite.username} className="ac-step">
      <p className="ac-codes__who"><Chip>{invite.role==='student'?'학생':'보호자'}</Chip>{invite.username} · {new Date(invite.expiresAt).toLocaleString('ko-KR',{timeZone:'Asia/Seoul'})}까지 유효</p>
      <Field label={`${invite.username} 설정 코드`}><TextArea className="ac-code" readOnly value={invite.code} autoComplete="off" spellCheck={false} rows={2}/></Field>
    </div>)}
    <p className="ac-quiet">로그인 화면의 ‘처음 접속 · 비밀번호 설정’에서 사용하세요. 만료되면 운영자가 학원 운영 메뉴에서 새 코드를 발급할 수 있습니다.</p>
    <div className="ac-actions"><Button variant="secondary" onClick={onClose}>설정 코드 닫기</Button></div>
  </section>;
}
