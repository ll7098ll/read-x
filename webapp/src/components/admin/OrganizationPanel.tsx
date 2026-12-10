import {IssuedActivationCodes} from '../exam/IssuedActivationCodes';
import React, { useEffect, useRef, useState } from 'react';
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
import {Busy,Button,Card,Checkbox,Chip,Dialog,Field,Notice,PageHeader,SearchField,Select,Stat,Tabs,TextArea,TextInput} from '../../ui';
import {CheckGroup,Fold,FormSet,Messages} from './manageParts';

const value = (f: FormData, key: string) => String(f.get(key) || '').trim();
const today = () => new Date(Date.now()+9*3600000).toISOString().slice(0,10);
const statuses = { enrolled:'재원', leave:'휴원', withdrawn:'퇴원' };
type AttendanceRecord = {id:string;studentId:string;studentName:string;classId:string;date:string;status:string;note:string;revision:number};
type TabId = 'people'|'daily'|'tuition'|'privacy'|'ops'|'account';
export function OrganizationPanel({ user, onChanged }: {user:ExamUser;onChanged:()=>Promise<unknown>}) {
  const [data,setData]=useState<any>(null),[busy,setBusy]=useState(false),[error,setError]=useState(''),[message,setMessage]=useState('');
  const [accountSearch, setAccountSearch] = useState('');
  const [code,setCode]=useState<any>(null),[date,setDate]=useState(today),[classId,setClassId]=useState('');
  const [picked,setPicked]=useState<TabId|null>(null);
  const issued=useRef<HTMLDivElement>(null);
  const refresh=async()=>{if(user.role==='teacher'){const d=await examApi('/org/dashboard');setData(d);setClassId(old=>d.classes.some(c=>c.id===old)?old:d.classes.find(c=>c.active)?.id||'');}};
  useEffect(()=>{void refresh().catch(e=>setError(e.message));},[user.id]);
  // 새로 발급한 설정 코드는 한 번만 보이므로 바로 눈에 띄게 한다.
  useEffect(()=>{if(code?.purpose==='activation')issued.current?.scrollIntoView({block:'center'});},[code]);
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
  const ready=teacher&&!!data;
  const guardianTuition=!examDemo&&user.role==='parent';
  // 학생은 묶음이 적어 한 화면에 모두 보여 준다.
  const tabs:{value:TabId;label:string}[]=user.role==='student'?[]:[
    ...(ready&&user.isOwner?[{value:'people' as const,label:'반·계정'}]:[]),
    ...(ready?[{value:'daily' as const,label:'출석·상담'}]:[]),
    ...(user.role==='parent'?[{value:'privacy' as const,label:'개인정보·동의'}]:[]),
    ...(ready&&user.isOwner||guardianTuition?[{value:'tuition' as const,label:'수강료'}]:[]),
    ...(teacher?[{value:'privacy' as const,label:'개인정보'}]:[]),
    ...(ready&&user.isOwner?[{value:'ops' as const,label:'운영 점검'}]:[]),
    {value:'account',label:'내 계정'},
  ];
  const tab=tabs.some(item=>item.value===picked)?picked:tabs[0]?.value;
  const off=(id:TabId)=>tabs.length>0&&tab!==id;
  const roleLabel=(v:any)=>v.role==='teacher'?v.isOwner?'운영자':'교사':v.role==='student'?statuses[v.studentStatus]||'학생':'보호자';
  return <div className="mg-page">
    <PageHeader title={teacher ? user.isOwner ? '학원 운영' : '담당 반 운영' : '계정 설정'}
      aside={teacher && <nav className="mg-headlinks" aria-label="수업 관리"><a className="ui-btn ui-btn--ghost" href={learningPath('teacher')}>수업·배정</a><a className="ui-btn ui-btn--ghost" href={teacherReviewPath}>검토할 기록</a></nav>}/>
    {teacher && data && <div className="ui-stats">
      <Stat value={`${classes.filter(c=>c.active).length}개`} label="운영 반"/>
      <Stat value={`${students.filter(s=>s.active&&s.studentStatus==='enrolled').length}명`} label="재원 학생"/>
      <Stat value={`${students.filter(s=>s.studentStatus==='leave').length}명`} label="휴원 학생"/>
    </div>}
    {tabs.length>1&&<Tabs label="운영 메뉴" options={tabs} value={tab!} onChange={setPicked}/>}
    <Messages error={error} message={message}/>
    {teacher&&!data&&!error&&<Busy label="학원 정보를 불러오는 중이에요"/>}
    {code?.purpose==='activation'&&<div ref={issued}><IssuedActivationCodes invites={[code]} onClose={()=>setCode(null)}/></div>}
    <Dialog open={!!code&&code.purpose!=='activation'} title="일회용 복구 코드" footer={<Button onClick={()=>setCode(null)}>복구 코드 닫기</Button>}>
      {code&&code.purpose!=='activation'&&<>
        <p role="status">{code.username} · {new Date(code.expiresAt).toLocaleString('ko-KR',{timeZone:'Asia/Seoul'})}까지 유효</p>
        <Field label="본인 확인 후 전달할 코드"><TextArea className="mg-codebox" readOnly value={code.code} rows={3}/></Field>
        <Notice tone="warn">코드는 한 번만 사용할 수 있습니다. 이 화면을 닫은 뒤에는 다시 표시되지 않습니다.</Notice>
      </>}
    </Dialog>
    {user.role==='teacher'&&data&&<>
      {user.isOwner&&<div className="mg-tab" hidden={off('people')}>
        <Card title="반 관리">
          <form className="mg-rowform" onSubmit={async e=>{e.preventDefault();const form=e.currentTarget,f=new FormData(form);const r=await act('/org/classes',{name:value(f,'name')},'반을 만들었습니다.');if(r)form.reset();}}><Field label="새 반 이름"><TextInput name="name" required maxLength={60}/></Field><Button type="submit" variant="secondary" disabled={busy}>반 만들기</Button></form>
          {classes.map(c=><form className="mg-rowform mg-divide" key={c.id+':'+c.revision} onSubmit={e=>{e.preventDefault();const f=new FormData(e.currentTarget);void act(`/org/classes/${c.id}`,{name:value(f,'name'),active:f.has('active'),revision:c.revision},'반 정보를 저장했습니다.');}}><Field label="반 이름"><TextInput name="name" defaultValue={c.name} required maxLength={60}/></Field><Checkbox name="active" defaultChecked={c.active} label="운영 중"/><Button type="submit" variant="soft" disabled={busy}>반 수정</Button></form>)}
        </Card>
        <Card title="계정·재원 상태와 반 이동" aside={<SearchField label="이름·반 검색" value={accountSearch} onChange={setAccountSearch}/>}>
          {query && !people.some(accountMatches) && <Notice role="status">일치하는 계정이 없습니다.</Notice>}
          {people.map(v=><Fold key={v.id} hidden={!accountMatches(v)} title={v.name}
            aside={<span className="mg-fold__chips"><Chip tone={v.role==='student'&&v.studentStatus!=='enrolled'?'warn':'action'}>{roleLabel(v)}</Chip>{v.active?<span className="sr-only">활성</span>:<Chip tone="danger">비활성</Chip>}{v.onboardingPending&&!v.restoreCredentialHold&&<Chip tone="warn">첫 비밀번호 설정 대기</Chip>}</span>}>
            <AccountEditor key={v.id+':'+v.revision} user={v} actor={user} classes={classes} busy={busy} onSave={body=>act(`/org/accounts/${v.id}`,body,'계정 정보를 변경했습니다. 해당 계정은 다시 로그인해야 합니다.')}/>
            <form className="ui-form mg-divide" onSubmit={e=>{e.preventDefault();const f=new FormData(e.currentTarget);void act(`/org/accounts/${v.id}/reset`,{reason:value(f,'reason'),restoreReviewed:f.has('restoreReviewed'),restoreReference:value(f,'restoreReference')},v.onboardingPending&&!v.restoreCredentialHold?'첫 비밀번호 설정 코드를 발급했습니다.':'일회용 복구 코드를 발급했습니다.',f);}}>
              <h3 className="mg-h">{v.onboardingPending&&!v.restoreCredentialHold?'설정 코드 발급':'복구 코드 발급'}</h3>
              <p className="mg-note">본인 확인을 마친 계정에만 코드를 전달하세요.</p>
              <Field label="코드 발급 사유"><TextInput name="reason" required maxLength={1000}/></Field>
              {v.restoreCredentialHold&&<><Field label="복원 후 본인·현재 권한 검토 문서 번호"><TextInput name="restoreReference" required maxLength={100}/></Field><Checkbox name="restoreReviewed" required label="본인·현재 재직·담당 범위·보호자 관계 등 이용 자격을 실제 확인했습니다."/></>}
              <SensitiveActionFields user={user}/>
              <div className="ui-form__actions"><Button type="submit" variant="secondary" disabled={busy}>{v.onboardingPending&&!v.restoreCredentialHold?'설정 코드 재발급':'일회용 복구 코드 발급'}</Button></div>
            </form>
          </Fold>)}
        </Card>
        <Fold card title="교사 등록"><form className="ui-form" onSubmit={async e=>{e.preventDefault();const form=e.currentTarget,f=new FormData(form);const r=await act('/org/teachers',{name:value(f,'name'),username:value(f,'username'),password:String(f.get('password')),classIds:f.getAll('classId'),isOwner:f.has('owner')},'교사 계정을 등록했습니다.',f);if(r)form.reset();}}><FormSet disabled={busy}>
          <div className="ui-form__row"><Field label="교사 이름"><TextInput name="name" required maxLength={40}/></Field><Field label="아이디"><TextInput name="username" required pattern="[a-zA-Z0-9._-]{3,40}"/></Field><Field label="초기 비밀번호"><TextInput name="password" type="password" required minLength={10} maxLength={128} autoComplete="new-password"/></Field></div>
          <CheckGroup legend="담당 반">{classes.filter(c=>c.active).map(c=><Checkbox key={c.id} name="classId" value={c.id} label={c.name}/>)}</CheckGroup>
          <Checkbox name="owner" label="학원 운영 권한 부여"/><SensitiveActionFields user={user}/>
          <div className="ui-form__actions"><Button type="submit" variant="secondary">교사 등록</Button></div></FormSet></form></Fold>
        {data.organization.privacyMode==='synthetic'&&<Fold card title="가상 자료 보호자 연결 변경">{people.filter(v=>v.role==='parent').map(v=><form className="ui-form mg-item" key={v.id+':'+v.revision} onSubmit={e=>{e.preventDefault();const f=new FormData(e.currentTarget);void act('/org/guardian-links',{parentId:v.id,revision:v.revision,studentIds:f.getAll('child'),reason:value(f,'reason')},'자녀 연결을 변경했습니다. 보호자가 다시 로그인해야 합니다.',f);}}><h3 className="mg-h">{v.name}</h3><CheckGroup legend="가상 자료의 연결 자녀">{students.map(s=><Checkbox key={s.id} name="child" value={s.id} defaultChecked={v.childIds.includes(s.id)} label={s.name}/>)}</CheckGroup><Field label="연결 변경 사유"><TextInput name="reason" required maxLength={1000}/></Field><SensitiveActionFields user={user}/><div className="ui-form__actions"><Button type="submit" variant="secondary" disabled={busy}>자녀 연결 저장</Button></div></form>)}</Fold>}
        <Card title="학원 설정"><form className="mg-rowform" onSubmit={e=>{e.preventDefault();const f=new FormData(e.currentTarget);void act('/org/settings',{name:value(f,'name'),revision:data.organization.revision},'학원 이름을 저장했습니다.');}}><Field label="학원 이름"><TextInput key={data.organization.revision} name="name" required maxLength={80} defaultValue={data.organization.name}/></Field><Button type="submit" variant="secondary" disabled={busy}>학원 이름 저장</Button></form></Card>
      </div>}
      <div className="mg-tab" hidden={off('daily')}>
        <Card title="출석"><div className="ui-form__row"><Field label="반"><Select value={classId} onChange={e=>setClassId(e.target.value)}><option value="">반 선택</option>{classes.map(c=><option value={c.id} key={c.id}>{c.name}</option>)}</Select></Field><Field label="출석 일자"><TextInput type="date" value={date} onChange={e=>setDate(e.target.value)}/></Field></div>
          {currentStudents.map(student=>{
            const record=attendanceRows.find(row=>row.studentId===student.id);
            return <AttendanceEditor key={`${classId}:${date}:${student.id}:${record?.revision??0}`} name={student.name} record={record}
              busy={busy} onSave={form=>saveAttendance(student.id,record,form)}/>;
          })}
          {!!historicalRows.length&&<section className="mg-divide" aria-label="기존 출석 기록"><h3 className="mg-h">기존 출석 기록</h3>
            {historicalRows.map(record=><AttendanceEditor key={`${record.id}:${record.revision}`} name={record.studentName} record={record}
              busy={busy} onSave={form=>saveAttendance(record.studentId,record,form)}/>)}
          </section>}
          {!!classId&&!!date&&!currentStudents.length&&!historicalRows.length&&<Notice>이 반에서 표시할 출석 기록이 없습니다.</Notice>}
        </Card>
        <Card title="상담 메모"><p className="mg-note">운영자와 담당 교사만 확인하는 기록입니다.</p>
          <form className="ui-form" onSubmit={async e=>{e.preventDefault();const form=e.currentTarget,f=new FormData(form);const r=await act('/org/consultations',{studentId:value(f,'student'),note:value(f,'note'),revision:0},'상담 메모를 저장했습니다.');if(r)form.reset();}}><Field label="학생"><Select name="student" required><option value="">학생 선택</option>{students.map(s=><option value={s.id} key={s.id}>{s.name}</option>)}</Select></Field><Field label="상담 내용"><TextArea name="note" required maxLength={5000}/></Field><div className="ui-form__actions"><Button type="submit" variant="secondary" disabled={busy}>상담 메모 저장</Button></div></form>
          {data.consultations.map(r=><form className="ui-form mg-item" key={r.id+':'+r.revision} onSubmit={e=>{e.preventDefault();const f=new FormData(e.currentTarget);void act('/org/consultations',{id:r.id,revision:r.revision,note:value(f,'note')},'상담 메모를 수정했습니다.');}}><h3 className="mg-h">{people.find(v=>v.id===r.studentId)?.name||'이전 반 학생'}</h3><Field label="기록된 상담 내용"><TextArea name="note" defaultValue={r.note} maxLength={5000} required/></Field><div className="ui-form__actions"><Button type="submit" variant="soft" disabled={busy}>상담 수정</Button></div></form>)}
        </Card>
      </div>
      {user.isOwner&&<div className="mg-tab" hidden={off('ops')}>
        <OperationsPanel/>
        <ExamCatalogStatus/>
        <Fold card title="최근 운영 변경 기록">{data.audit.length?<ul className="mg-list">{data.audit.map((a,i)=><li key={i}>{new Date(a.at).toLocaleString('ko-KR',{timeZone:'Asia/Seoul'})} · {a.actor==='local-server-admin'?'서버 관리자':people.find(v=>v.id===a.actor)?.name||'운영자'} · {a.action}{a.reason?' · '+a.reason:''}</li>)}</ul>:<p className="mg-note">아직 기록이 없습니다.</p>}</Fold>
      </div>}
    </>}
    {(user.role==='teacher'&&data&&user.isOwner||guardianTuition)&&<div className="mg-tab" hidden={off('tuition')}>
      {user.role==='teacher'&&data&&user.isOwner&&<TuitionPanel key={user.id} user={user} students={students}/>}
      {!examDemo&&user.role==='parent'&&<GuardianTuitionPanel key={'guardian-tuition:'+user.id}/>}
    </div>}
    <div className="mg-tab" hidden={off('account')}>
      <Card title="비밀번호 변경"><form className="ui-form" onSubmit={async e=>{e.preventDefault();const form=e.currentTarget,f=new FormData(form);const r=await act('/account/password',{currentPassword:String(f.get('currentPassword')),newPassword:String(f.get('newPassword')),code:String(f.get('code')||'')},'비밀번호를 변경했습니다. 다른 로그인은 해제되었습니다.');if(r)form.reset();}}><FormSet disabled={busy}><div className="ui-form__row"><Field label="현재 비밀번호"><TextInput name="currentPassword" type="password" required maxLength={128} autoComplete="current-password"/></Field><Field label="새 비밀번호" hint="10자 이상"><TextInput name="newPassword" type="password" required minLength={10} maxLength={128} autoComplete="new-password"/></Field>{user.mfaEnabled&&<Field label="인증앱의 새 6자리 코드"><TextInput name="code" required pattern="[0-9]{6}" inputMode="numeric" minLength={6} maxLength={6} autoComplete="one-time-code"/></Field>}</div><div className="ui-form__actions"><Button type="submit" variant="secondary">비밀번호 변경</Button></div></FormSet></form></Card>
      <MfaPanel user={user} onChanged={async()=>{await refresh();await onChanged();}}/>
    </div>
    <div className="mg-tab" hidden={off('privacy')}>
      {user.role!=='student'&&<PrivacyPanel key={user.id+':'+!!user.mustChangePassword} user={user} people={people} onChanged={async()=>{await refresh();await onChanged();}}/>}
      <RightsPanel key={'rights:'+user.id} user={user} onChanged={async()=>{await refresh();await onChanged();}}/>
      <RetentionPanel user={user}/>
      {!examDemo&&(user.role==='parent'||user.isOwner)&&<GuardianSmsPanel key={'guardian-sms:'+user.id} user={user}/>}
      {user.role==='teacher'&&data&&user.isOwner&&<AccessLogPanel user={user}/>}
    </div>
  </div>;
}

function AttendanceEditor({name,record,busy,onSave}: {name:string;record?:AttendanceRecord;busy:boolean;onSave:(form:FormData)=>Promise<unknown>}) {
  return <form className="mg-rowform mg-divide" aria-label={name+' 출석'} onSubmit={event=>{event.preventDefault();void onSave(new FormData(event.currentTarget));}}>
    <h3 className="mg-rowform__name">{name}</h3>
    <Field label="출석 상태"><Select name="status" defaultValue={record?.status||'present'}>
      <option value="present">출석</option><option value="absent">결석</option><option value="late">지각</option><option value="excused">사유 인정</option>
    </Select></Field>
    <Field label="메모"><TextInput name="note" maxLength={1000} defaultValue={record?.note||''}/></Field>
    <Button type="submit" variant="soft" disabled={busy}>출석 저장</Button>
  </form>;
}

function AccountEditor({user:v,actor,classes,busy,onSave}:any) {
  if(v.processingRestricted)return <Notice tone="warn">일반 서비스 처리가 정지되어 있습니다. 권리 요청 검토에서 정지 이력·해제 근거를 확인해 주세요.</Notice>;
  return <form className="ui-form" onSubmit={e=>{e.preventDefault();const f=new FormData(e.currentTarget);onSave({...sensitiveProof(f),revision:v.revision,name:value(f,'name'),active:f.has('active'),reason:value(f,'reason'),...(v.role==='student'?{classId:value(f,'classId'),studentStatus:value(f,'status'),validUntil:value(f,'until')?new Date(value(f,'until')+'T23:59:59+09:00').getTime():null}:{}),...(v.role==='teacher'?{classIds:f.getAll('classId'),isOwner:f.has('owner')}:{})});}}>
    <div className="ui-form__row"><Field label="이름"><TextInput name="name" defaultValue={v.name} required maxLength={40}/></Field>
    {v.role==='student'&&<><Field label="현재 반"><Select name="classId" defaultValue={v.classId}>{classes.filter(c=>c.active).map(c=><option value={c.id} key={c.id}>{c.name}</option>)}</Select></Field><Field label="재원 상태"><Select name="status" defaultValue={v.studentStatus||'enrolled'}>{Object.entries(statuses).map(([id,label])=><option key={id} value={id}>{label}</option>)}</Select></Field><Field label="이용 종료일 · 비우면 제한 없음"><TextInput type="date" name="until" defaultValue={v.validUntil?new Date(v.validUntil+9*3600000).toISOString().slice(0,10):''}/></Field></>}</div>
    <Checkbox name="active" defaultChecked={v.active} label="계정 활성"/>
    {v.role==='teacher'&&<><CheckGroup legend="담당 반">{classes.filter(c=>c.active).map(c=><Checkbox key={c.id} name="classId" value={c.id} defaultChecked={v.classIds?.includes(c.id)} label={c.name}/>)}</CheckGroup><Checkbox name="owner" defaultChecked={v.isOwner} label="학원 운영 권한"/></>}
    <Field label="변경 사유"><TextInput name="reason" required maxLength={1000}/></Field><SensitiveActionFields user={actor} required={false}/>
    <div className="ui-form__actions"><Button type="submit" variant="secondary" disabled={busy}>계정·소속 변경</Button></div>
  </form>;
}
