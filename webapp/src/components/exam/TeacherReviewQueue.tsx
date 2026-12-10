import React, {useEffect,useState} from 'react';
import {examApi} from '../../services/examApi';
import {Busy,Button,Card,Chip,Dialog,EmptyState,Field,Notice,PageHeader,Select} from '../../ui';
import '../../next/account.css';
import {assistanceOptions} from '../../../shared/assistance-options.mjs';
import {TeacherAssistanceReply,type HelpItem} from './ActivityAssistance';

const stages={
  exam_release:'학생 결과 공개 대기',
  exam_guardian:'보호자 공개 대기',
  exam_republish:'수정 의견 재공개 대기',
  reading_review:'읽기 응답 검토 대기',
  reading_release:'읽기 결과 공개 대기',
  reading_republish:'읽기 의견 재공개 대기',
  help_exam:'모의고사 도움 요청',
  help_reading:'읽기 도움 요청',
};
type Release = {hash:string;closesAt:number;submitted:number;inProgress:number;unstarted:number};
type QueueItem = {
  id:string;stage:keyof typeof stages;title:string;className:string;at:number;
  studentName?:string;guardianLinked?:boolean;target:string;assignmentId?:string;release?:Release;help?:HelpItem;
};
type QueuePage = {items:QueueItem[];classes:{id:string;name:string}[];total:number;next:string|null};
type Filter = {classId:string;kind:string};
const initialFilter={classId:'',kind:''};
const stageTone=(stage:QueueItem['stage'])=>stage.startsWith('help_')?'warn':stage.endsWith('_release')||stage==='exam_guardian'?'action':undefined;
const date=new Intl.DateTimeFormat('ko-KR',{timeZone:'Asia/Seoul',dateStyle:'medium',timeStyle:'short'});
const request=(filter:Filter,before='')=>examApi<QueuePage>('/review-queue',{...filter,before});

export function TeacherReviewQueue(){
  const [filter,setFilter]=useState(initialFilter),[page,setPage]=useState<QueuePage|null>(null);
  const [before,setBefore]=useState(''),[confirmation,setConfirmation]=useState<QueueItem|null>(null);
  const [assisting,setAssisting]=useState<QueueItem|null>(null);
  const [busy,setBusy]=useState(false),[error,setError]=useState(''),[message,setMessage]=useState('');
  useEffect(()=>{
    let current=true;
    void request(initialFilter).then(data=>{if(current)setPage(data);}).catch(e=>{if(current)setError(e.message);});
    return ()=>{current=false;};
  },[]);
  const load=async(nextFilter:Filter,cursor='')=>{
    const result=await request(nextFilter,cursor);
    setPage(result);setFilter(nextFilter);setBefore(cursor);
  };
  const act=async(action:()=>Promise<void>)=>{
    if(busy)return;
    setBusy(true);setError('');setMessage('');
    try{await action();}catch(e){setError(e.message);}finally{setBusy(false);}
  };
  const publish=async()=>{
    if(!confirmation?.release||!confirmation.assignmentId)return;
    const {assignmentId,release}=confirmation;
    try{
      await examApi(`/assignments/${assignmentId}/release`,{reviewQueueHash:release.hash});
    }catch(e){
      if(e.status===409){
        setConfirmation(null);
        await load(filter).catch(()=>undefined);
      }
      throw e;
    }
    setConfirmation(null);
    setMessage('학생 결과를 공개했습니다. 보호자 공개는 학생별 기록에서 진행해 주세요.');
    await load(filter);
  };
  return <div className="ac-stack">
    <PageHeader title="검토할 기록" sub={page?.total?`검토·공개 대기 ${page.total}건`:undefined}
      aside={<Button variant="secondary" disabled={busy} onClick={()=>void act(()=>load(filter))}>{before?'첫 페이지 보기':'새로고침'}</Button>}/>
    {error&&<Notice tone="danger">{error}</Notice>}
    {message&&<Notice tone="ok" role="status">{message}</Notice>}
    <div className="ac-bar">
      <Field label="담당 반"><Select value={filter.classId} disabled={busy||!page} onChange={event=>{
        const classId=event.target.value;
        void act(()=>load({...filter,classId}));
      }}><option value="">전체 담당 반</option>{page?.classes.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</Select></Field>
      <Field label="자료 유형"><Select value={filter.kind} disabled={busy||!page} onChange={event=>{
        const kind=event.target.value;
        void act(()=>load({...filter,kind}));
      }}><option value="">전체 자료</option><option value="exam">모의고사</option><option value="reading">읽기</option></Select></Field>
    </div>
    {!page&&!error&&<Busy label="검토 목록을 불러오는 중입니다."/>}
    {page?.items.length===0&&<Card><EmptyState title="검토할 기록이 없어요">이 조건에서 검토하거나 공개할 기록이 없습니다.</EmptyState></Card>}
    {!!page?.items.length&&<Card className="ac-list"><ul>{page.items.map(item=><li key={item.id} className="ac-row">
      <div className="ac-row__main">
        <p className="ac-row__meta"><Chip tone={stageTone(item.stage)}>{stages[item.stage]}</Chip>{item.className} · {date.format(item.at)}</p>
        <strong className="ac-row__title">{item.title}</strong>
        {item.studentName&&<p>{item.studentName}{!item.help&&item.guardianLinked===false?' · 연결된 보호자 없음':''}</p>}
        {item.help&&<p>{assistanceOptions[item.help.kind].topics[item.help.topic]}</p>}
        {item.release&&<p>제출 {item.release.submitted}명 · 응시 중 {item.release.inProgress}명 · 미응시 {item.release.unstarted}명</p>}
      </div>
      <div className="ac-row__actions">
        <a className="ui-btn ui-btn--ghost" href={item.target} aria-label={item.title+' 기록 확인'}>기록 확인</a>
        {item.help&&<Button variant="soft" disabled={busy} onClick={()=>setAssisting(item)}>도움 답변</Button>}
        {item.release&&<Button variant="soft" disabled={busy||item.release.inProgress>0} onClick={()=>setConfirmation(item)}>학생 결과 공개</Button>}
      </div>
    </li>)}</ul></Card>}
    {page?.next&&<Button className="ac-more" variant="secondary" disabled={busy} onClick={()=>void act(()=>load(filter,page.next!))}>다음 기록 보기</Button>}
    {assisting?.help&&<TeacherAssistanceReply item={assisting.help} title={assisting.title} studentName={assisting.studentName}
      onClose={()=>setAssisting(null)} onAnswered={async()=>{
        setAssisting(null);
        setMessage('학생에게 도움 안내를 보냈습니다.');
        try{await load(filter);}catch(e){setError(e.message);}
      }}/>}
    <Dialog open={!!confirmation?.release} title="회차를 종료하고 학생 결과 공개" onClose={()=>{if(!busy)setConfirmation(null);}}
      footer={<>
        <Button variant="secondary" disabled={busy} onClick={()=>setConfirmation(null)}>취소</Button>
        <Button disabled={busy} onClick={()=>void act(publish)}>회차 종료 및 공개</Button>
      </>}>
      {confirmation?.release&&<>
        <p><strong>{confirmation.title}</strong></p>
        <p>현재 제출 {confirmation.release.submitted}명 · 미응시 {confirmation.release.unstarted}명</p>
        <Notice tone="warn">응시 마감 {date.format(confirmation.release.closesAt)}. 공개하면 회차가 종료되어 미응시 학생은 시작할 수 없습니다.</Notice>
      </>}
    </Dialog>
  </div>;
}
