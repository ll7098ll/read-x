import {IssuedActivationCodes} from '../exam/IssuedActivationCodes';
import React, { useEffect, useState } from 'react';
import { examApi,examDemo } from '../../services/examApi';
import type { ExamUser } from '../../types/exam';
import { PrivacyPanel } from './PrivacyPanel';
import {AccessLogPanel} from './AccessLogPanel';
import {OperationsPanel} from './OperationsPanel';
import {ExamCatalogStatus} from './ExamCatalogStatus';
import {RetentionPanel} from './RetentionPanel';
import {TuitionPanel} from './TuitionPanel';
import {GuardianTuitionPanel} from './GuardianTuitionPanel';
import {RightsPanel} from './RightsPanel';
import {GuardianSmsPanel} from './GuardianSmsPanel';
import { MfaPanel } from '../exam/MfaPanel';
import {SensitiveActionFields,sensitiveProof} from '../exam/SensitiveActionFields';
import {learningPath, teacherReviewPath} from '../../services/examNavigation';

const value = (f: FormData, key: string) => String(f.get(key) || '').trim();
const today = () => new Date(Date.now()+9*3600000).toISOString().slice(0,10);
const statuses = { enrolled:'재원', leave:'휴원', withdrawn:'퇴원' };
type AttendanceRecord = {id:string;studentId:string;studentName:string;classId:string;date:string;status:string;note:string;revision:number};
export function OrganizationPanel({ user, onChanged }: {user:ExamUser;onChanged:()=>Promise<unknown>}) {
  const [data,setData]=useState<any>(null),[busy,setBusy]=useState(false),[error,setError]=useState(''),[message,setMessage]=useState('');
  const [accountSearch, setAccountSearch] = useState('');
  const [code,setCode]=useState<any>(null),[date,setDate]=useState(today),[classId,setClassId]=useState('');
  const refresh=async()=>{if(user.role==='teacher'){const d=await examApi('/org/dashboard');setData(d);setClassId(old=>d.classes.some(c=>c.id===old)?old:d.classes.find(c=>c.active)?.id||'');}};
  useEffect(()=>{void refresh().catch(e=>setError(e.message));},[user.id]);
  const act=async(path:string,body:unknown,success='저장했습니다.',proof?:FormData)=>{if(busy)return;setBusy(true);setError('');setMessage('');try{const r=await examApi(path,proof?{...(body as object),...sensitiveProof(proof)}:body);if(r.code)setCode(r);await refresh();await onChanged();setMessage(success);return r;}catch(e){if(path==='/org/attendance'&&[404,409,423].includes(e.status))await refresh().catch(()=>{});setError(e.message);}finally{setBusy(false);}};
  const people=data?.users||[],students=people.filter(u=>u.role==='student'),classes=data?.classes||[];
  const attendanceRows=((data?.attendance||[]) as AttendanceRecord[]).filter(r=>r.classId===classId&&r.date===date);
  const currentStudents:ExamUser[]=date&&classes.some(c=>c.id===classId&&c.active)
    ? students.filter(s=>s.classId===classId&&s.active!==false&&s.studentStatus!=='withdrawn'&&!s.processingRestricted) : [];
  const currentIds=new Set(currentStudents.map(s=>s.id));
  const historicalRows=attendanceRows.filter(r=>!currentIds.has(r.studentId));
  const saveAttendance=(studentId:string,record:AttendanceRecord|undefined,form:FormData)=>act('/org/attendance',{
    studentId,classId,date,status:value(form,'status'),note:value(form,'note'),revision:record?.revision??0,recordId:record?.id,
  },'출석을 저장했습니다.');
  const teacher = user.role === 'teacher';
  const query = accountSearch.trim().toLocaleLowerCase('ko-KR');
  const accountMatches = (account: any) => {
    const rooms = classes.filter(room => room.id === account.classId || account.classIds?.includes(room.id));
    return [account.name, ...rooms.map(room => room.name)].some(name => name.toLocaleLowerCase('ko-KR').includes(query));
  };
  function showSection(id: string) {
    const section = document.getElementById(id);
    section?.focus({preventScroll: true});
    section?.scrollIntoView({block: 'start'});
  }
  return <section className="ex-app organization-workspace">
    <header className="organization-heading">
      <h1>{teacher ? user.isOwner ? '학원 운영' : '담당 반 운영' : '계정 설정'}</h1>
      {teacher && <nav aria-label="수업 관리"><a href={learningPath('teacher')}>수업·배정</a><a href={teacherReviewPath}>검토할 기록</a></nav>}
    </header>
    {teacher && data && <>
      <dl className="organization-counts">
        <div><dt>운영 반</dt><dd>{classes.filter(c=>c.active).length}개</dd></div>
        <div><dt>재원 학생</dt><dd>{students.filter(s=>s.active&&s.studentStatus==='enrolled').length}명</dd></div>
        <div><dt>휴원 학생</dt><dd>{students.filter(s=>s.studentStatus==='leave').length}명</dd></div>
      </dl>
      <nav aria-label="운영 메뉴" className="organization-shortcuts">
        {user.isOwner && <button type="button" onClick={()=>showSection('organization-classes')}>반 관리</button>}
        {user.isOwner && <button type="button" onClick={()=>showSection('organization-people')}>계정·재원 상태</button>}
        <button type="button" onClick={()=>showSection('organization-attendance')}>출석</button>
        <button type="button" onClick={()=>showSection('organization-consultations')}>상담 메모</button>
        <button type="button" onClick={()=>showSection('organization-account')}>계정 보안</button>
      </nav>
    </>}
    {error&&<p className="ex-error" role="alert">{error}</p>}{message&&<p className="ex-success" role="status">{message}</p>}
    {user.role==='teacher'&&data&&<>
      {user.isOwner&&<>
        <section className="ex-card" id="organization-classes" tabIndex={-1} aria-labelledby="organization-classes-title"><h2 id="organization-classes-title">반 관리</h2><form onSubmit={async e=>{e.preventDefault();const form=e.currentTarget,f=new FormData(form);const r=await act('/org/classes',{name:value(f,'name')},'반을 만들었습니다.');if(r)form.reset();}}><label>새 반 이름<input name="name" required maxLength={60}/></label><button disabled={busy}>반 만들기</button></form>
          {classes.map(c=><form key={c.id+':'+c.revision} onSubmit={e=>{e.preventDefault();const f=new FormData(e.currentTarget);void act(`/org/classes/${c.id}`,{name:value(f,'name'),active:f.has('active'),revision:c.revision},'반 정보를 저장했습니다.');}}><div className="ex-fields"><label>반 이름<input name="name" defaultValue={c.name} required maxLength={60}/></label><label className="ex-check"><input type="checkbox" name="active" defaultChecked={c.active}/> 운영 중</label><button disabled={busy}>반 수정</button></div></form>)}
        </section>
        <section className="ex-card"><h2>교사 등록</h2><form onSubmit={async e=>{e.preventDefault();const form=e.currentTarget,f=new FormData(form);const r=await act('/org/teachers',{name:value(f,'name'),username:value(f,'username'),password:String(f.get('password')),classIds:f.getAll('classId'),isOwner:f.has('owner')},'교사 계정을 등록했습니다.',f);if(r)form.reset();}}><fieldset disabled={busy}><div className="ex-fields"><label>교사 이름<input name="name" required maxLength={40}/></label><label>아이디<input name="username" required pattern="[a-zA-Z0-9._-]{3,40}"/></label><label>초기 비밀번호<input name="password" type="password" required minLength={10} maxLength={128} autoComplete="new-password"/></label></div><fieldset><legend>담당 반</legend>{classes.filter(c=>c.active).map(c=><label className="ex-check" key={c.id}><input type="checkbox" name="classId" value={c.id}/>{c.name}</label>)}</fieldset><label className="ex-check"><input type="checkbox" name="owner"/> 학원 운영 권한 부여</label><SensitiveActionFields user={user}/><button>교사 등록</button></fieldset></form></section>
        <section className="ex-card" id="organization-people" tabIndex={-1} aria-labelledby="organization-people-title"><h2 id="organization-people-title">계정·재원 상태와 반 이동</h2>
          <label>이름·반 검색<input type="search" value={accountSearch} onChange={event => setAccountSearch(event.target.value)}/></label>
          {query && !people.some(accountMatches) && <p role="status">일치하는 계정이 없습니다.</p>}
          {people.map(v=><details key={v.id} hidden={!accountMatches(v)}><summary>{v.name} · {v.role==='teacher'?v.isOwner?'운영자':'교사':v.role==='student'?statuses[v.studentStatus]||'학생':'보호자'} · {v.active?'활성':'비활성'}{v.onboardingPending&&!v.restoreCredentialHold?' · 첫 비밀번호 설정 대기':''}</summary><AccountEditor key={v.id+':'+v.revision} user={v} actor={user} classes={classes} busy={busy} onSave={body=>act(`/org/accounts/${v.id}`,body,'계정 정보를 변경했습니다. 해당 계정은 다시 로그인해야 합니다.')}/><form onSubmit={e=>{e.preventDefault();const f=new FormData(e.currentTarget);void act(`/org/accounts/${v.id}/reset`,{reason:value(f,'reason'),restoreReviewed:f.has('restoreReviewed'),restoreReference:value(f,'restoreReference')},v.onboardingPending&&!v.restoreCredentialHold?'첫 비밀번호 설정 코드를 발급했습니다.':'일회용 복구 코드를 발급했습니다.',f);}}><p>본인 확인을 마친 계정에만 코드를 전달하세요.</p><label>코드 발급 사유<input name="reason" required maxLength={1000}/></label>{v.restoreCredentialHold&&<><label>복원 후 본인·현재 권한 검토 문서 번호<input name="restoreReference" required maxLength={100}/></label><label className="ex-check"><input name="restoreReviewed" type="checkbox" required/> 본인·현재 재직·담당 범위·보호자 관계 등 이용 자격을 실제 확인했습니다.</label></>}<SensitiveActionFields user={user}/><button disabled={busy}>{v.onboardingPending&&!v.restoreCredentialHold?'설정 코드 재발급':'일회용 복구 코드 발급'}</button></form></details>)}</section>
        {data.organization.privacyMode==='synthetic'&&<section className="ex-card"><h2>가상 자료 보호자 연결 변경</h2>{people.filter(v=>v.role==='parent').map(v=><form key={v.id+':'+v.revision} onSubmit={e=>{e.preventDefault();const f=new FormData(e.currentTarget);void act('/org/guardian-links',{parentId:v.id,revision:v.revision,studentIds:f.getAll('child'),reason:value(f,'reason')},'자녀 연결을 변경했습니다. 보호자가 다시 로그인해야 합니다.',f);}}><h3>{v.name}</h3><fieldset><legend>가상 자료의 연결 자녀</legend>{students.map(s=><label className="ex-check" key={s.id}><input type="checkbox" name="child" value={s.id} defaultChecked={v.childIds.includes(s.id)}/>{s.name}</label>)}</fieldset><label>연결 변경 사유<input name="reason" required maxLength={1000}/></label><SensitiveActionFields user={user}/><button disabled={busy}>자녀 연결 저장</button></form>)}</section>}
      </>}
      <section className="ex-card" id="organization-attendance" tabIndex={-1} aria-labelledby="organization-attendance-title"><h2 id="organization-attendance-title">출석</h2><label>반<select value={classId} onChange={e=>setClassId(e.target.value)}><option value="">반 선택</option>{classes.map(c=><option value={c.id} key={c.id}>{c.name}</option>)}</select></label><label>출석 일자<input type="date" value={date} onChange={e=>setDate(e.target.value)}/></label>
        {currentStudents.map(student=>{
          const record=attendanceRows.find(row=>row.studentId===student.id);
          return <AttendanceEditor key={`${classId}:${date}:${student.id}:${record?.revision??0}`} name={student.name} record={record}
            busy={busy} onSave={form=>saveAttendance(student.id,record,form)}/>;
        })}
        {!!historicalRows.length&&<section aria-label="기존 출석 기록"><h3>기존 출석 기록</h3>
          {historicalRows.map(record=><AttendanceEditor key={`${record.id}:${record.revision}`} name={record.studentName} record={record}
            busy={busy} onSave={form=>saveAttendance(record.studentId,record,form)}/>)}
        </section>}
        {!!classId&&!!date&&!currentStudents.length&&!historicalRows.length&&<p>이 반에서 표시할 출석 기록이 없습니다.</p>}
      </section>
      <section className="ex-card" id="organization-consultations" tabIndex={-1} aria-labelledby="organization-consultations-title"><h2 id="organization-consultations-title">상담 메모</h2><p>운영자와 담당 교사만 확인하는 기록입니다.</p><form onSubmit={async e=>{e.preventDefault();const form=e.currentTarget,f=new FormData(form);const r=await act('/org/consultations',{studentId:value(f,'student'),note:value(f,'note'),revision:0},'상담 메모를 저장했습니다.');if(r)form.reset();}}><label>학생<select name="student" required><option value="">학생 선택</option>{students.map(s=><option value={s.id} key={s.id}>{s.name}</option>)}</select></label><label>상담 내용<textarea name="note" required maxLength={5000}/></label><button disabled={busy}>상담 메모 저장</button></form>{data.consultations.map(r=><form key={r.id+':'+r.revision} onSubmit={e=>{e.preventDefault();const f=new FormData(e.currentTarget);void act('/org/consultations',{id:r.id,revision:r.revision,note:value(f,'note')},'상담 메모를 수정했습니다.');}}><h3>{people.find(v=>v.id===r.studentId)?.name||'이전 반 학생'}</h3><label>기록된 상담 내용<textarea name="note" defaultValue={r.note} maxLength={5000} required/></label><button disabled={busy}>상담 수정</button></form>)}</section>
      {user.isOwner && <>
        <TuitionPanel key={user.id} user={user} students={students}/>
        <section className="ex-card"><h2>학원 설정</h2><form onSubmit={e=>{e.preventDefault();const f=new FormData(e.currentTarget);void act('/org/settings',{name:value(f,'name'),revision:data.organization.revision},'학원 이름을 저장했습니다.');}}><label>학원 이름<input key={data.organization.revision} name="name" required maxLength={80} defaultValue={data.organization.name}/></label><button disabled={busy}>학원 이름 저장</button></form></section>
      </>}
      {user.isOwner&&<AccessLogPanel user={user}/>}
      {user.isOwner&&<OperationsPanel/>}
      {user.isOwner&&<ExamCatalogStatus/>}
      {user.isOwner&&<details className="ex-card"><summary>최근 운영 변경 기록</summary>{data.audit.map((a,i)=><p key={i}>{new Date(a.at).toLocaleString('ko-KR',{timeZone:'Asia/Seoul'})} · {a.actor==='local-server-admin'?'서버 관리자':people.find(v=>v.id===a.actor)?.name||'운영자'} · {a.action}{a.reason?' · '+a.reason:''}</p>)}</details>}
    </>}
    {!examDemo&&user.role==='parent'&&<GuardianTuitionPanel key={'guardian-tuition:'+user.id}/>}
    <section id="organization-account" tabIndex={-1} className="ex-card" aria-labelledby="organization-account-title"><h2 id="organization-account-title">비밀번호 변경</h2><form onSubmit={async e=>{e.preventDefault();const form=e.currentTarget,f=new FormData(form);const r=await act('/account/password',{currentPassword:String(f.get('currentPassword')),newPassword:String(f.get('newPassword')),code:String(f.get('code')||'')},'비밀번호를 변경했습니다. 다른 로그인은 해제되었습니다.');if(r)form.reset();}}><fieldset disabled={busy}><label>현재 비밀번호<input name="currentPassword" type="password" required maxLength={128} autoComplete="current-password"/></label><label>새 비밀번호<input name="newPassword" type="password" required minLength={10} maxLength={128} autoComplete="new-password"/></label>{user.mfaEnabled&&<label>인증앱의 새 6자리 코드<input name="code" required pattern="[0-9]{6}" inputMode="numeric" minLength={6} maxLength={6} autoComplete="one-time-code"/></label>}<button>비밀번호 변경</button></fieldset></form></section>
    <MfaPanel user={user} onChanged={async()=>{await refresh();await onChanged();}}/>
    <RightsPanel key={'rights:'+user.id} user={user} onChanged={async()=>{await refresh();await onChanged();}}/>
    <RetentionPanel user={user}/>
    {user.role!=='student'&&<PrivacyPanel key={user.id+':'+!!user.mustChangePassword} user={user} people={people} onChanged={async()=>{await refresh();await onChanged();}}/>}
    {!examDemo&&(user.role==='parent'||user.isOwner)&&<GuardianSmsPanel key={'guardian-sms:'+user.id} user={user}/>}
    {code?.purpose==='activation'&&<IssuedActivationCodes invites={[code]} onClose={()=>setCode(null)}/>}
    {code&&code.purpose!=='activation'&&<section className="ex-card" role="status"><h2>일회용 복구 코드</h2><p>{code.username} · {new Date(code.expiresAt).toLocaleString('ko-KR',{timeZone:'Asia/Seoul'})}까지 유효</p><label>본인 확인 후 전달할 코드<textarea readOnly value={code.code} rows={3}/></label><p>코드는 한 번만 사용할 수 있습니다. 이 화면을 닫은 뒤에는 다시 표시되지 않습니다.</p><button onClick={()=>setCode(null)}>복구 코드 닫기</button></section>}
  </section>;
}

function AttendanceEditor({name,record,busy,onSave}: {name:string;record?:AttendanceRecord;busy:boolean;onSave:(form:FormData)=>Promise<unknown>}) {
  return <form aria-label={name+' 출석'} onSubmit={event=>{event.preventDefault();void onSave(new FormData(event.currentTarget));}}>
    <h3>{name}</h3>
    <div className="ex-fields">
      <label>출석 상태<select name="status" defaultValue={record?.status||'present'}>
        <option value="present">출석</option><option value="absent">결석</option><option value="late">지각</option><option value="excused">사유 인정</option>
      </select></label>
      <label>메모<input name="note" maxLength={1000} defaultValue={record?.note||''}/></label>
      <button disabled={busy}>출석 저장</button>
    </div>
  </form>;
}

function AccountEditor({user:v,actor,classes,busy,onSave}:any) {
  if(v.processingRestricted)return <p>일반 서비스 처리가 정지되어 있습니다. 권리 요청 검토에서 정지 이력·해제 근거를 확인해 주세요.</p>;
  return <form onSubmit={e=>{e.preventDefault();const f=new FormData(e.currentTarget);onSave({...sensitiveProof(f),revision:v.revision,name:value(f,'name'),active:f.has('active'),reason:value(f,'reason'),...(v.role==='student'?{classId:value(f,'classId'),studentStatus:value(f,'status'),validUntil:value(f,'until')?new Date(value(f,'until')+'T23:59:59+09:00').getTime():null}:{}),...(v.role==='teacher'?{classIds:f.getAll('classId'),isOwner:f.has('owner')}:{})});}}><label>이름<input name="name" defaultValue={v.name} required maxLength={40}/></label><label className="ex-check"><input type="checkbox" name="active" defaultChecked={v.active}/> 계정 활성</label>
    {v.role==='student'&&<><label>현재 반<select name="classId" defaultValue={v.classId}>{classes.filter(c=>c.active).map(c=><option value={c.id} key={c.id}>{c.name}</option>)}</select></label><label>재원 상태<select name="status" defaultValue={v.studentStatus||'enrolled'}>{Object.entries(statuses).map(([id,label])=><option key={id} value={id}>{label}</option>)}</select></label><label>이용 종료일 · 비우면 제한 없음<input type="date" name="until" defaultValue={v.validUntil?new Date(v.validUntil+9*3600000).toISOString().slice(0,10):''}/></label></>}
    {v.role==='teacher'&&<><fieldset><legend>담당 반</legend>{classes.filter(c=>c.active).map(c=><label className="ex-check" key={c.id}><input type="checkbox" name="classId" value={c.id} defaultChecked={v.classIds?.includes(c.id)}/>{c.name}</label>)}</fieldset><label className="ex-check"><input type="checkbox" name="owner" defaultChecked={v.isOwner}/> 학원 운영 권한</label></>}
    <label>변경 사유<input name="reason" required maxLength={1000}/></label><SensitiveActionFields user={actor} required={false}/><button disabled={busy}>계정·소속 변경</button>
  </form>;
}
