import React,{useState} from 'react';
import {examApi} from '../../services/examApi';
import type {ExamUser} from '../../types/exam';
import {Button,Card,Field,Notice,TextInput} from '../../ui';
import '../../next/account.css';
/** 백업을 복원한 뒤 계정을 다시 확인하는 화면. 로그인 카드와 같은 좁은 카드로 그린다. */
export function RestoreAccountPanel({user,onChanged}:{user:ExamUser;onChanged:()=>Promise<unknown>}){
 const [busy,setBusy]=useState(false),[error,setError]=useState('');
 return <Card className="ac-auth">
  <div className="ac-auth__head">
   <h1>복원 후 계정 확인이 필요합니다</h1>
   <p>이전 백업의 비밀번호·권한·보호자 연결로 학습 기록을 바로 열 수 없습니다. 학원에서 본인과 현재 이용 자격을 확인한 뒤 새 복구 코드를 받아 비밀번호를 재설정해 주세요. 교사·운영자의 인증앱과 법정대리인 확인·동의도 다시 확인합니다.</p>
  </div>
  {error&&<Notice tone="danger">{error}</Notice>}
  <form className="ui-form" onSubmit={async e=>{e.preventDefault();if(busy)return;const f=new FormData(e.currentTarget);setBusy(true);setError('');try{await examApi('/recover',{username:user.username,code:String(f.get('code')||'').trim(),newPassword:String(f.get('newPassword')||'')});await onChanged();}catch(e){setError(e.message);}finally{setBusy(false);}}}><fieldset className="ac-set" disabled={busy}>
   <Field label="계정 아이디"><TextInput value={user.username} readOnly autoComplete="username"/></Field>
   <Field label="본인 확인 후 받은 새 복구 코드"><TextInput name="code" required maxLength={128} autoComplete="off"/></Field>
   <Field label="새 비밀번호" hint="10자 이상"><TextInput name="newPassword" type="password" required minLength={10} maxLength={128} autoComplete="new-password"/></Field>
   <Button type="submit" block>확인한 계정의 비밀번호 재설정</Button>
  </fieldset></form>
  <div className="ac-links"><Button variant="ghost" disabled={busy} onClick={()=>void onChanged()}>현재 확인 상태 다시 불러오기</Button></div>
 </Card>;
}
