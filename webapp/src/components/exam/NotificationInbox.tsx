import React, {useEffect,useState} from 'react';
import {examApi} from '../../services/examApi';
import {Busy,Button,Card,Chip,EmptyState,Notice,PageHeader} from '../../ui';
import '../../next/account.css';

const labels={
  exam_assignment:'새 모의고사 배정',exam_rescheduled:'모의고사 배정 변경',exam_cancelled:'모의고사 배정 취소',
  exam_result:'모의고사 결과 공개',exam_correction:'모의고사 채점 정정',
  reading_assignment:'새 읽기 과제',reading_replaced:'읽기 과제 판본 변경',reading_result:'읽기 결과 공개',
  exam_help:'모의고사 도움 답변',reading_help:'읽기 도움 답변'
};
type Notice = {
  id:string;
  kind:keyof typeof labels;
  studentName?:string;
  title:string;
  target:string;
  at:number;
  readAt:number|null;
};
type NoticePage = {items:Notice[];unread:number;next:string|null};
const assignmentLinks=new Set(['exam_assignment','reading_assignment','exam_rescheduled','exam_cancelled']);
const date=new Intl.DateTimeFormat('ko-KR',{timeZone:'Asia/Seoul',month:'long',day:'numeric',hour:'2-digit',minute:'2-digit'});
const getPage=(before:string)=>examApi<NoticePage>('/notifications'+(before?'?before='+encodeURIComponent(before):''));

export function NotificationInbox(){
  const [before,setBefore]=useState(''),[page,setPage]=useState<NoticePage|null>(null);
  const [busy,setBusy]=useState(false),[error,setError]=useState('');
  useEffect(()=>{
    let active=true;
    void getPage('').then(data=>{if(active)setPage(data);}).catch(e=>{if(active)setError(e.message);});
    return ()=>{active=false;};
  },[]);
  const act=async(action:()=>Promise<void>)=>{
    if(busy)return;
    setBusy(true);setError('');
    try{await action();}catch(e){setError(e.message);}finally{setBusy(false);}
  };
  const load=async(cursor:string)=>{
    setPage(await getPage(cursor));
    setBefore(cursor);
  };
  const mark=async(ids:string[])=>{
    try {
      await examApi('/notifications/read',{ids});
    } catch (error) {
      if (error.status===404) await load('');
      throw error;
    }
  };
  const unread=page?.items.filter(item=>item.readAt===null)??[];
  return <div className="ac-stack">
    <PageHeader title="알림" sub={page?<span role="status">최근 30일 · 읽지 않은 알림 {page.unread}개</span>:undefined}
      aside={<>
        {!!unread.length&&<Button variant="soft" disabled={busy} onClick={()=>void act(async()=>{await mark(unread.map(item=>item.id));await load(before);})}>이 페이지 모두 읽음</Button>}
        <Button variant="secondary" disabled={busy} onClick={()=>void act(()=>load(''))}>{before?'최신 알림 보기':'새로고침'}</Button>
      </>}/>
    {error&&<Notice tone="danger">{error}</Notice>}
    {!page&&!error&&<Busy label="알림을 불러오는 중입니다."/>}
    {page?.items.length===0&&<Card><EmptyState title="새 알림이 없어요">지금 확인할 알림이 없습니다.</EmptyState></Card>}
    {!!page?.items.length&&<Card className="ac-list"><ul>{page.items.map(item=><li key={item.id} className="ac-row">
      <div className="ac-row__main">
        <p className="ac-row__meta"><Chip tone={item.readAt===null?'action':undefined}>{labels[item.kind]}</Chip>{date.format(item.at)}{item.readAt===null?' · 읽지 않음':''}</p>
        <strong className="ac-row__title">{item.title}</strong>
        {item.studentName&&<p>{item.studentName}</p>}
      </div>
      <a className={item.readAt===null?'ui-btn ui-btn--soft':'ui-btn ui-btn--ghost'} href={item.target} aria-label={item.title+(item.kind==='exam_correction'?' 정정 결과 열기':' 열기')} onClick={event=>{
        if(busy){event.preventDefault();return;}
        if(item.readAt!==null||event.ctrlKey||event.metaKey||event.shiftKey||event.altKey)return;
        event.preventDefault();
        void act(async()=>{await mark([item.id]);window.location.hash=item.target;});
      }}>{item.kind==='reading_replaced'?'새 판본 보기':item.kind==='reading_assignment'&&item.target.includes('?assignment=')?'읽기 과제 보기':assignmentLinks.has(item.kind)?'과제 목록 보기':item.kind.endsWith('_help')?'도움 답변 보기':item.kind==='exam_correction'?'정정 결과 보기':'결과 보기'}</a>
    </li>)}</ul></Card>}
    {page?.next&&<Button className="ac-more" variant="secondary" disabled={busy} onClick={()=>void act(()=>load(page.next!))}>이전 알림 더 보기</Button>}
  </div>;
}
