import React from 'react';

export type ActivationInvite = {
  purpose: 'activation';
  role: 'student'|'parent';
  username: string;
  code: string;
  expiresAt: number;
};

export function IssuedActivationCodes({invites,onClose}: {invites:ActivationInvite[];onClose:()=>void}) {
  if(!invites.length)return null;
  return <section className="ex-card" aria-label="발급된 첫 비밀번호 설정 코드">
    <h2>첫 비밀번호 설정 코드</h2>
    <p role="status">설정 코드를 발급했습니다. 학원에서 본인을 확인한 뒤 전달해 주세요.</p>
    {invites.map(invite=><div key={invite.username}>
      <p>{invite.role==='student'?'학생':'보호자'} {invite.username} · {new Date(invite.expiresAt).toLocaleString('ko-KR',{timeZone:'Asia/Seoul'})}까지 유효</p>
      <label>{invite.username} 설정 코드<textarea readOnly value={invite.code} autoComplete="off" spellCheck={false} rows={2}/></label>
    </div>)}
    <p>로그인 화면의 ‘처음 접속 · 비밀번호 설정’에서 사용하세요. 만료되면 운영자가 학원 운영 메뉴에서 새 코드를 발급할 수 있습니다.</p>
    <button type="button" onClick={onClose}>설정 코드 닫기</button>
  </section>;
}
