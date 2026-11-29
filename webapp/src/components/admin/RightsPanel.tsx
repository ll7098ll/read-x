import React,{useEffect,useRef,useState} from 'react';
import {ErasureControls,erasureLabels,residualLabels} from './ErasureControls';
import {RightsProof as Proof} from './RightsProof';
import {examApi} from '../../services/examApi';
import {useVisibleReportCheck} from '../../services/useVisibleReportCheck';
import type {ExamUser} from '../../types/exam';
const types={access:'개인정보 열람',correction:'개인정보 정정',deletion:'개인정보 삭제',restriction:'개인정보 처리정지'};
const statuses={submitted:'접수',verified:'본인·대리인 확인',provided:'검토 사본 준비',corrected:'표시 이름 정정 반영',action_required:'실제 조치 대기',denied:'거절 사유 안내',deferred:'연기 사유 안내',cancelled:'요청 취소',restricted:'일반 서비스 처리정지 적용',restriction_lifted:'일반 서비스 정지 해제',live_data_removed:'운영 자료 제거 · 매체·백업 검증 별도'};
const scopes={profile:'계정 정보',learning:'읽기 수업 기록',exams:'평가 응답',privacy:'동의·확인 이력',attendance:'출결',consultations:'상담 기록',placement:'시작 진단',course:'학습 코스',pilot:'수업 파일럿 관찰',tuition:'수강료 기록'};
const val=(f:FormData,k:string)=>String(f.get(k)||'').trim();
const when=(at:number)=>new Date(at).toLocaleString('ko-KR',{timeZone:'Asia/Seoul'});
const koreanDay=(at=Date.now())=>new Date(at+9*3600000).toISOString().slice(0,10);
const queueLabels={pending:'처리 대기',overdue:'내부 목표 초과',delivery:'직접 전달 대기',all:'전체 이력'};
const deliveryLabels={in_person:'대면 전달',written:'서면 전달'};
type ReviewQueue=keyof typeof queueLabels;
type PageCursor={beforeSeq?:number;after?:{receivedAt:number;seq:number}};

const download=(text:string,name:string)=>{const url=URL.createObjectURL(new Blob([text],{type:'application/json;charset=utf-8'}));const a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);};
export function RightsPanel({user,onChanged}:{user:ExamUser;onChanged:()=>Promise<unknown>}){
 const owner=user.role==='teacher'&&user.isOwner&&!user.processingRestricted;
 const [data,setData]=useState<any>(null),[busy,setBusy]=useState(false),[error,setError]=useState(''),[message,setMessage]=useState(''),[kind,setKind]=useState('access'),[selected,setSelected]=useState<any>(null);
 const [queue,setQueue]=useState<ReviewQueue>(owner?'pending':'all');
 const [page,setPage]=useState<PageCursor>({});
 const pending=useRef(new Map<string,string>());
 const listRequest=useRef(0);
 const refresh=async(cursor:PageCursor={},filter=queue)=>{
  const currentRequest=++listRequest.current;
  const args=filter==='all'?{beforeSeq:cursor.beforeSeq}:{queue:filter,after:cursor.after};
  const d=await examApi('/rights/query',{summary:true,...args});
  if(currentRequest!==listRequest.current)return;
  setData(d);setQueue(filter);setPage(cursor);
  setSelected(old=>old&&d.requests.some(r=>r.id===old.id)?old:null);
 };
 useEffect(()=>{
  void refresh({},owner?'pending':'all').catch(e=>setError(e.message));
  return()=>{listRequest.current++;pending.current.clear();};
 },[user.id,owner]);
 const selectPage=async(cursor:PageCursor,filter=queue)=>{
  if(busy)return;
  setBusy(true);setError('');setMessage('');
  try{await refresh(cursor,filter);}catch(e){setError(e.message);}
  finally{setBusy(false);}
 };
 const detailId=selected?.id;
 const readDetail=async(id:string)=>(await examApi('/rights/requests/'+id)).request;
 const showDetail=useVisibleReportCheck(detailId?user.id+':'+detailId:null,{
  load:()=>readDetail(detailId),
  onCurrent:r=>{
   setSelected(old=>old?.id===r.id&&r.revision>=old.revision?r:old);
   setData(old=>old?{...old,requests:old.requests.map(row=>row.id===r.id&&r.revision>=row.revision
     ?{...row,revision:r.revision,status:r.status,subjectName:r.subjectName,overdue:r.overdue,
       deliveryStatus:r.deliveryStatus,resultNoticeRequired:r.resultNoticeRequired}:row)}:old);
  },
  onUnavailable:reason=>{
   setSelected(null);setMessage('');
   setError(reason==='access'?'현재 계정에서 이 권리 요청을 확인할 수 없습니다. 학원에 문의해 주세요.':'권리 요청의 접근 상태를 확인하지 못했습니다. 연결 후 다시 열어 주세요.');
   if(reason==='access'&&!busy)void refresh(page).catch(()=>{});
  },
 });
 const openDetail=async(id:string)=>{
  if(busy)return;
  setBusy(true);setError('');setMessage('');setSelected(null);
  try{setSelected(await readDetail(id));}
  catch(e){setError(e.message);if(e.status===404)void refresh(page).catch(()=>{});}
  finally{setBusy(false);}
 };
 const act=async(path:string,body:any,f:FormData,success:string)=>{
  if(busy)return;
  setBusy(true);setError('');setMessage('');
  const preview=/\/(preview|restriction-preview|erasure-preview)$/.test(path);
  const download=path.endsWith('/download'),create=path==='/rights/requests';
  const key=path+JSON.stringify(body);
  if(!preview&&!download&&!pending.current.has(key))pending.current.set(key,crypto.randomUUID());
  try{
   const requestId=pending.current.get(key);
   const r=await examApi(path,{...body,...(requestId?{[create?'requestId':'mutationId']:requestId}:{}),
    currentPassword:String(f.get('currentPassword')||''),mfaCode:val(f,'mfaCode'),
    ...(download&&owner?{purpose:'data_subject_request',reference:'RIGHTS-'+body.requestReference}:{})});
   pending.current.delete(key);
   if(r.request)setSelected(old=>old?.id===r.request.id&&r.request.revision>=old.revision?r.request:old);
   if(!preview)await refresh(create?{}:page);
   setMessage(success);
   if(['corrected','restricted','restriction_lifted','live_data_removed'].includes(r.request?.status)&&
     !path.endsWith('/delivery'))await onChanged();
   return r;
  }catch(e){
   setError(e.message);
   if(detailId&&[401,403,404].includes(e.status)){setSelected(null);void refresh(page).catch(()=>{});}
  }finally{setBusy(false);}
 };
 return <section className="ex-card"><h2>개인정보 권리 요청</h2><p>본인 또는 확인된 법정대리인이 열람·정정·삭제·처리정지를 요청할 수 있습니다. 신분증·주민등록번호나 다른 사람의 기록을 입력하지 마세요. 계정 이용이 어려우면 학원의 개인정보 담당자에게 방문·서면으로 문의해 주세요.</p>{error&&<p className="ex-error" role="alert">{error}</p>}{message&&<p role="status">{message}</p>}
 {!data?<p>요청 이력을 확인하고 있습니다.</p>:<><p>{data.notice}</p><details><summary>{owner?'본인 요청·방문·서면 접수 기록':'새 권리 요청'}</summary><form onSubmit={async e=>{e.preventDefault();const f=new FormData(e.currentTarget);await act('/rights/requests',{subjectId:val(f,'subjectId'),type:kind,details:val(f,'details'),...(kind==='access'?{scopes:f.getAll('scope')}:{}),...(kind==='correction'?{correction:{field:val(f,'field'),value:val(f,'value')}}:{}),...(f.has('offline')?{origin:'offline',intakeReference:val(f,'intakeReference'),receivedOn:val(f,'receivedOn'),identityChecked:f.has('identityChecked')}:{})},f,'요청을 접수했습니다. 처리 상태와 결과를 이 화면에서 확인할 수 있습니다.');}}><fieldset disabled={busy}><label>대상<select name="subjectId" required><option value="">대상 선택</option>{data.subjects.map(s=><option key={s.id} value={s.id}>{s.name} · {s.id===user.id?'본인':s.role==='student'?'학생':'계정'}</option>)}</select></label><label>요청 종류<select value={kind} onChange={e=>setKind(e.target.value)}>{Object.entries(types).map(([id,name])=><option key={id} value={id}>{name}</option>)}</select></label>{kind==='access'&&<fieldset><legend>열람을 원하는 범위</legend>{Object.entries(scopes).map(([id,name])=><label className="ex-check" key={id}><input name="scope" type="checkbox" value={id} defaultChecked/>{name}</label>)}</fieldset>}{kind==='correction'&&<><label>정정 항목<select name="field"><option value="profile.name">계정 표시 이름</option><option value="other">그 외 개인정보</option></select></label><label>원하는 정정 내용<input name="value" required maxLength={2000}/></label></>}<label>요청 내용<textarea name="details" required maxLength={2000}/></label>{owner&&<details><summary>방문·서면으로 받은 요청을 대신 기록</summary><label className="ex-check"><input name="offline" type="checkbox"/> 본인·법정대리인이 외부에서 접수한 요청입니다.</label><label>실제 접수일<input name="receivedOn" type="date" defaultValue={koreanDay()} max={koreanDay()}/></label><label>접수·확인 문서 번호<input name="intakeReference" maxLength={100}/></label><label className="ex-check"><input name="identityChecked" type="checkbox"/> 실제 접수자와 대상·관계를 확인했습니다.</label></details>}<Proof user={user}/><button>요청 접수</button></fieldset></form></details>
 {owner&&<div role="group" aria-label="권리 요청 분류">
  {(Object.keys(queueLabels) as ReviewQueue[]).map(filter=><button key={filter} type="button" disabled={busy}
   aria-pressed={queue===filter} onClick={()=>void selectPage({},filter)}>{queueLabels[filter]}</button>)}
 </div>}
 <button type="button" disabled={busy} onClick={()=>void selectPage({})}>{owner?'권리 요청 새로고침':'최신 요청 확인'}</button>
 <div className="ov-table"><table><thead><tr><th>접수·대상</th><th>요청·상태</th><th>처리 목표</th><th>확인</th></tr></thead>
 <tbody>{data.requests.map(r=><tr key={r.id}>
  <td>{r.receivedOn?r.receivedOn+' · 방문·서면':when(r.receivedAt)}<small>{r.subjectName}</small></td>
  <td>{types[r.type]}<small>{statuses[r.status]}</small>
   {r.deliveryStatus==='pending'&&<small>직접 전달 확인 필요</small>}
   {r.deliveryStatus==='confirmed'&&<small>직접 전달 기록 완료</small>}
   {r.resultNoticeRequired&&<small>결과 안내 작성 필요</small>}
  </td>
  <td>{when(r.targetAt)}<small>{r.overdue?'내부 목표 초과':'내부 목표'} · 법정 기한 별도 확인</small></td>
  <td><button type="button" disabled={busy} onClick={()=>void openDetail(r.id)}>상세 보기</button></td>
 </tr>)}</tbody></table></div>
 {!data.requests.length&&<p>{data.nextAfter||data.nextBeforeSeq?'이 구간에는 해당하는 요청이 없습니다. 다음 구간을 확인하세요.':'확인할 권리 요청이 없습니다.'}</p>}
 {data.nextAfter&&<button type="button" disabled={busy} onClick={()=>void selectPage({after:data.nextAfter})}>다음 요청</button>}
 {data.nextBeforeSeq&&<button type="button" disabled={busy} onClick={()=>void selectPage({beforeSeq:data.nextBeforeSeq})}>이전 요청</button>}
 {selected&&<>{!showDetail&&<p role="status">권리 요청을 열 수 있는지 확인 중입니다.</p>}<div hidden={!showDetail}><RequestDetail key={selected.id+':'+selected.revision} r={selected} user={user} busy={busy||!showDetail} owner={owner} act={act}/></div></>}</>}
 </section>;
}
function RequestDetail({r,user,busy,owner,act}:any){
 const [chosen,setChosen]=useState<string[]>(r.scopes),[preview,setPreview]=useState<any>(null),[redactions,setRedactions]=useState<string[]>([]);
 const base='/rights/requests/'+r.id;
 const common={revision:r.revision};
 const readyToReview=['verified','action_required','deferred'].includes(r.status);
 const directDelivery=r.directDelivery;
 return <article className="ex-card"><h3>{r.subjectName} · {types[r.type]}</h3><p>{statuses[r.status]} · {r.id}</p><p style={{whiteSpace:'pre-wrap'}}>{r.details}</p>{r.correction&&<p>정정 요청: {r.correction.value}</p>}{r.response&&<p style={{whiteSpace:'pre-wrap'}}>학원 안내: {r.response}</p>}
 {owner&&r.accountReviewRequired&&<p>법정대리인 확인이 바뀌었거나 기존 요청의 확인 기록을 확인할 수 없습니다. 요청자의 현재 자격을 다시 확인한 뒤 아래에 기록해 주세요.</p>}
 {r.execution?.kind==='restriction'&&<p role="status">일반 서비스 처리정지 {r.execution.liftedAt?'해제':'적용'} · 영향 계정 {r.execution.affectedAccounts}개 · 개인정보 파기 완료와는 별개입니다.</p>}
 {r.execution?.kind==='live_erasure'&&<><p role="status">운영 자료를 제거하고 검토한 사본 {r.execution.archives}개를 별도 보존했습니다. 접속·권리·공동 기록과 디스크·백업 등의 파기 검증은 별도입니다.</p><details><summary>삭제·보존 결정 확인</summary><ul>{r.execution.groups.map(g=><li key={g.group}>{erasureLabels[g.group]} · {g.count}건 · {g.action==='retain'?'별도 사본 보존: '+when(g.until):'운영 자료 제거'}{r.execution.reviewDecisions?.[g.group]&&<p>{r.execution.reviewDecisions[g.group].reason} · {r.execution.reviewDecisions[g.group].reference}</p>}</li>)}</ul><p>남은 자료의 검토한 종료 시각 · 별도 만료 집행 필요</p><ul>{Object.entries(r.execution.remainingUntil||{}).map(([id,at])=><li key={id}>{residualLabels[id]} · {when(Number(at))}</li>)}</ul></details></>}
 {r.bundle&&<p>검토 사본 제공 기한: {when(r.bundle.expiresAt)} · {r.bundle.delivery==='offline'?'학원 직접 전달 절차':r.bundle.available?'다운로드 가능':'만료·제공 중지'}</p>}
 {r.bundle?.available&&<form onSubmit={async e=>{e.preventDefault();const f=new FormData(e.currentTarget),d=await act(base+'/download',{requestReference:r.id},f,
  r.bundle.delivery==='offline'?'검토 사본을 내려받았습니다. 요청자에게 전달한 뒤 전달 확인을 기록해 주세요.':'열람 사본을 내려받았습니다. 안전하게 보관해 주세요.');
  if(d)download(d.json,'ReadX-personal-'+r.id+'.json');}}><fieldset disabled={busy}><Proof user={user}/><button>검토한 개인정보 사본 내려받기</button></fieldset></form>}
 {owner&&directDelivery?.status==='pending'&&<form onSubmit={e=>{
  e.preventDefault();const f=new FormData(e.currentTarget);
  void act(base+'/delivery',{...common,deliveredOn:val(f,'deliveredOn'),channel:val(f,'channel'),
   reference:val(f,'reference'),confirmed:f.has('confirmed')},f,'직접 전달 확인을 기록했습니다.');
 }}><fieldset disabled={busy}><legend>결과 직접 전달 확인</legend>
  <label>실제 전달일<input name="deliveredOn" type="date" min={koreanDay(r.receivedAt)} max={koreanDay()} required/></label>
  <label>전달 방법<select name="channel" required><option value="">선택</option><option value="in_person">대면 전달</option><option value="written">서면 전달</option></select></label>
  <label>전달 확인 문서 번호<input name="reference" required maxLength={100}/></label>
  <label className="ex-check"><input name="confirmed" type="checkbox" required/> 확인한 요청자에게 현재 결과와 필요한 사본을 실제로 전달했습니다.</label>
  <Proof user={user}/><button>직접 전달 확인 기록</button></fieldset>
 </form>}
 {owner&&directDelivery?.status==='confirmed'&&<p>직접 전달 기록 완료 · {directDelivery.deliveredOn} · {deliveryLabels[directDelivery.channel]} · {directDelivery.reference}</p>}
 {owner&&r.type==='deletion'&&r.verification&&<ErasureControls r={r} user={user} busy={busy} act={act}/>}
 {owner&&r.type==='restriction'&&r.verification&&<RestrictionControls r={r} user={user} busy={busy} act={act}/>}
 {owner&&<><details><summary>본인·대리인 확인 기록</summary><form onSubmit={e=>{e.preventDefault();const f=new FormData(e.currentTarget);void act(base+'/verify',{...common,method:val(f,'method'),reference:val(f,'reference'),confirmed:f.has('confirmed'),offlineOnly:f.has('offlineOnly')},f,'실제 확인 내용을 기록했습니다.');}}><fieldset disabled={busy}>
  <label>확인 방법<select name="method"><option value="in_person">대면 확인</option><option value="signed_document">서면 문서 확인</option>{r.origin==='account'&&r.requesterId!==r.subjectId&&<option value="existing_guardian">유효한 기존 법정대리인 확인 기록 점검</option>}</select></label>
  <label>확인 문서 번호<input name="reference" required maxLength={100}/></label>
  <label className="ex-check"><input name="confirmed" type="checkbox" required/> 본인 또는 정당한 법정대리인임을 실제로 확인했습니다.</label>
  {r.origin==='offline'?<p>방문·서면 접수 결과는 확인한 요청자에게 학원에서 직접 전달합니다.</p>:<label className="ex-check"><input name="offlineOnly" type="checkbox" defaultChecked={r.verification?.offlineOnly===true}/> 결과와 사본을 학원에서 직접 전달합니다.</label>}
  <Proof user={user}/><button>확인 기록</button></fieldset></form>{r.verification&&<p>{when(r.verification.at)} · {r.verification.reference}</p>}</details>
 {r.type==='access'&&readyToReview&&<details open><summary>열람 사본 검토</summary><form onSubmit={async e=>{e.preventDefault();const f=new FormData(e.currentTarget),d=await act(base+'/preview',{scopes:chosen},f,'검토용 사본을 불러왔습니다.');if(d){setPreview(d);setRedactions([]);}}}><fieldset disabled={busy}><legend>제공할 범위</legend>{r.scopes.map(id=><label className="ex-check" key={id}><input type="checkbox" checked={chosen.includes(id)} onChange={e=>{setChosen(old=>e.target.checked?[...old,id]:old.filter(x=>x!==id));setPreview(null);}}/>{scopes[id]}</label>)}<Proof user={user}/><button>현재 자료로 사본 미리보기</button></fieldset></form>{preview&&<><details><summary>전체 검토용 사본 확인</summary><pre style={{whiteSpace:'pre-wrap',maxHeight:400,overflow:'auto'}}>{JSON.stringify(preview.bundle,null,2)}</pre></details><fieldset disabled={busy}><legend>제3자 정보 등 검토하여 제외할 문자열</legend>{preview.redactableFields.map(p=><label className="ex-check" key={p.path}><input type="checkbox" checked={redactions.includes(p.path)} onChange={e=>setRedactions(old=>e.target.checked?[...old,p.path]:old.filter(x=>x!==p.path))}/><span>{p.path}<small>{p.text}</small></span></label>)}</fieldset></>}</details>}
 {(readyToReview||r.resultNoticeRequired)&&<form onSubmit={e=>{e.preventDefault();const f=new FormData(e.currentTarget);void act(base+'/resolve',{...common,outcome:val(f,'outcome'),response:val(f,'response'),reviewReference:val(f,'reviewReference'),reviewed:f.has('reviewed'),nameBeforeHash:r.nameBeforeHash,...(preview?{scopes:chosen,sourceHash:preview.sourceHash,redactions,omissionReference:val(f,'omissionReference')}:{})},f,'검토 결과를 기록했습니다. 실제 조치가 남은 요청은 완료되지 않습니다.');}}><fieldset disabled={busy}><legend>검토 결과·실제 조치</legend><label>결과<select name="outcome">{r.resultNoticeRequired?<option value="record_result">이미 적용된 조치의 결과 안내 작성</option>:<><option value="needs_action">추가 실제 조치 대기</option>{r.type==='access'&&preview&&<option value="provide">검토한 사본 제공</option>}{r.type==='correction'&&r.correction?.field==='profile.name'&&<option value="apply_name">현재 계정 표시 이름에 정정 반영</option>}<option value="deferred">정당한 연기 사유 안내</option><option value="denied">정당한 거절 사유 안내</option></>}</select></label>{r.type==='correction'&&<p>현재 이름: {r.currentName} · 요청 내용: {r.correction?.value}</p>}<label>요청자에게 안내할 결과·이유<textarea name="response" required maxLength={2000}/></label><label>검토 근거·처리 문서 번호<input name="reviewReference" required maxLength={100}/></label>{preview&&<label>일부 제외 사유 검토 문서 번호<input name="omissionReference" maxLength={100}/></label>}<label className="ex-check"><input name="reviewed" type="checkbox" required/> 본인 확인, 요청 범위·제3자 정보·보존 근거·처리 결과를 실제로 검토했습니다.</label><Proof user={user}/><button>검토 결과 저장</button></fieldset></form>}
 </>}
 {r.requesterId===user.id&&['provided','corrected','denied','deferred','action_required','restricted','restriction_lifted','live_data_removed'].includes(r.status)&&<form onSubmit={e=>{e.preventDefault();const f=new FormData(e.currentTarget);void act(base+'/appeal',{...common,message:val(f,'message')},f,'이의 제기를 접수했습니다. 이전 사본 제공은 중지됩니다.');}}><fieldset disabled={busy}><legend>안내 결과에 이의 제기</legend><label>이의 내용<textarea name="message" required maxLength={2000}/></label><Proof user={user}/><button>이의 제기 접수</button></fieldset></form>}
 {r.requesterId===user.id&&!['provided','corrected','denied','cancelled','restricted','restriction_lifted','live_data_removed'].includes(r.status)&&(!r.execution||r.execution.liftedAt)&&<form onSubmit={e=>{e.preventDefault();const f=new FormData(e.currentTarget);void act(base+'/cancel',common,f,'권리 요청을 취소했습니다. 학습 동의나 계정 상태는 바뀌지 않습니다.');}}><fieldset disabled={busy}><Proof user={user}/><button>이 권리 요청 취소</button></fieldset></form>}
 <details><summary>처리 이력</summary>{r.history.map((h,i)=><p key={i}>{when(h.at)} · {h.delivery
  ?'직접 전달 기록 · '+h.delivery.deliveredOn+' · '+deliveryLabels[h.delivery.channel]+' · '+h.delivery.reference
  :h.action+(h.response?' · '+h.response:'')}</p>)}</details>
 </article>;
}

function RestrictionControls({r,user,busy,act}:any){
 const [impact,setImpact]=useState<any>(null),active=!!r.execution&&!r.execution.liftedAt,mode=active?'lift':'apply',base='/rights/requests/'+r.id;
 if(!active&&!['verified','action_required'].includes(r.status))return null;
 return <details className="ex-card"><summary>{active?'일반 서비스 정지 해제 검토':'일반 서비스 처리정지 실행 검토'}</summary><p>정지는 일반 조회·수업·평가·리포트를 제한합니다. 본인 권리 처리와 필요한 보안·보존 기록은 별도이며 파기 완료를 뜻하지 않습니다.</p><form onSubmit={async e=>{e.preventDefault();const f=new FormData(e.currentTarget),d=await act(base+'/restriction-preview',{mode},f,'최신 처리 영향 범위를 확인했습니다.');if(d)setImpact(d.impact);}}><fieldset disabled={busy}><Proof user={user}/><button>영향 계정·진행 기록 확인</button></fieldset></form>{impact&&<><p>대상: {impact.subjectName} · 정지 상태가 바뀌는 계정 {impact.changedAccounts.length}개 · 종료할 다른 로그인 {impact.activeSessions}개 · 시험 기록 {impact.examRecords}건 · 읽기 기록 {impact.readingRecords}건</p><ul>{impact.changedAccounts.map(v=><li key={v.id}>{v.name} · {v.role==='student'?'학생':v.role==='parent'?'보호자':'교사'}</li>)}</ul><p>{active?'정지 해제로 이전 보호자 공개본이 자동 복원되지는 않습니다. 다른 정지 근거가 있으면 해당 계정의 제한은 유지됩니다.':'보호자를 정지하면 확인된 연결 자녀의 학습도 제한됩니다. 진행 중 응시 시간은 보관하며, 공개된 보호자 결과는 별도 재검토 전까지 회수합니다.'}</p><form onSubmit={e=>{e.preventDefault();const f=new FormData(e.currentTarget);void act(base+(active?'/lift':'/resolve'),{revision:r.revision,...(!active?{outcome:'apply_restriction',reviewed:true,reviewReference:val(f,'retentionReference')}:{requesterReference:val(f,'requesterReference')}),impactHash:impact.impactHash,retentionReference:val(f,'retentionReference'),confirmed:f.has('confirmed'),response:val(f,'response')},f,active?'서비스 정지를 해제했습니다. 실제 공개 상태와 동의는 별도로 확인합니다.':'일반 서비스 처리정지를 반영했습니다. 보유·파기 검토는 별도입니다.');}}><fieldset disabled={busy}>{active&&<label>요청자의 해제 의사 확인 문서 번호<input name="requesterReference" required maxLength={100}/></label>}<label>보존·제한 범위 검토 문서 번호<input name="retentionReference" required maxLength={100}/></label><label>요청자에게 안내할 결과·범위<textarea name="response" required maxLength={2000}/></label><label className="ex-check"><input type="checkbox" name="confirmed" required/> 영향 계정, 권한·동의, 정지/해제 의사와 별도 보존 필요성을 실제로 검토했습니다.</label><Proof user={user}/><button>{active?'확인한 근거로 정지 해제':'확인한 범위의 서비스 처리정지 적용'}</button></fieldset></form></>}</details>;
}
