import React, {useEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {LifeBuoy} from 'lucide-react';
import {assistanceOptions} from '../../../shared/assistance-options.mjs';
import {examApi} from '../../services/examApi';
import {Busy,Button,Chip,Dialog,Field,Notice,Select,TextArea} from '../../ui';
import '../../next/exam.css';

export type AssistanceKind='exam'|'reading';
export type HelpItem={id:string;revision:number;kind:AssistanceKind;topic:string};
type Request = HelpItem & {status:'open'|'answered'|'cancelled';reply?:string;note?:string};
type Activity = {canRequest:boolean;requests:Request[]};
type Choices = {topics:Record<string,string>;replies:Record<string,string>};
const statuses={open:'선생님 확인 대기',answered:'선생님 답변',cancelled:'취소됨'};
const statusTones={open:'warn',answered:'ok',cancelled:undefined} as const;

/**
 * 학생이 선생님에게 도움을 요청하는 버튼과 대화창.
 * slot을 주면 버튼만 그 자리(집중 화면의 위 막대 등)에 그리고, 대화창의 상태는 이 부품이 계속 갖는다.
 */
export function ActivityAssistance({kind,recordId,active,openOnLoad=false,slot}: {
  kind:AssistanceKind;recordId:string;active:boolean;openOnLoad?:boolean;slot?:HTMLElement|null;
}){
  const options:Choices=assistanceOptions[kind];
  const [open,setOpen]=useState(openOnLoad),[data,setData]=useState<Activity|null>(null);
  const [busy,setBusy]=useState(false),[error,setError]=useState(''),[message,setMessage]=useState('');
  const pending=useRef<{topic:string;id:string}|null>(null);
  useEffect(()=>{if(openOnLoad)setOpen(true);},[openOnLoad]);
  useEffect(()=>{
    if(!open||busy)return;
    let current=true,loading=false;
    const refresh=async()=>{
      if(loading)return;
      loading=true;
      try{
        const response=await examApi<Activity>('/assistance/activity',{kind,recordId});
        if(current)setData(response);
      }catch(e){
        if(current)setError(e.message);
      }finally{loading=false;}
    };
    void refresh();
    const timer=setInterval(refresh,10000);
    return ()=>{current=false;clearInterval(timer);};
  },[open,busy,kind,recordId]);
  const act=async(path:string,body:object,success:string)=>{
    setBusy(true);setError('');setMessage('');
    try{
      const {request}=await examApi<{request:Request}>(path,body);
      setData(previous=>previous?{...previous,requests:[...previous.requests.filter(r=>r.id!==request.id),request]}:previous);
      if(path==='/assistance/request')pending.current=null;
      setMessage(success);
    }
    catch(e){setError(e.message);}
    finally{setBusy(false);}
  };
  const awaiting=data?.requests.find(request=>request.status==='open');
  const trigger=<Button variant="secondary" className="no-print" onClick={()=>setOpen(true)}><LifeBuoy size={18} aria-hidden="true"/>{active?'도움 요청':'도움 안내'}</Button>;
  return <>
    {slot===undefined?<div className="no-print">{trigger}</div>:slot?createPortal(trigger,slot):null}
    <Dialog open={open} title="선생님에게 도움 요청" onClose={()=>{if(!busy)setOpen(false);}}>
      {error&&<Notice tone="danger">{error}</Notice>}
      {message&&<Notice tone="ok" role="status">{message}</Notice>}
      {!data&&!error&&<Busy label="도움 요청을 확인하고 있어요."/>}
      {data?.canRequest&&!awaiting&&<form onSubmit={event=>{
        event.preventDefault();
        const topic=String(new FormData(event.currentTarget).get('topic')??'');
        if(pending.current?.topic!==topic)pending.current={topic,id:crypto.randomUUID()};
        void act('/assistance/request',{kind,recordId,topic,requestId:pending.current.id},'도움을 요청했어요.');
      }}>
        <fieldset className="xm-fieldset ui-form" disabled={busy}>
          <Field label="어떤 도움이 필요한가요?"><Select name="topic" required defaultValue="">
            <option value="">도움 종류 선택</option>
            {Object.entries(options.topics).map(([key,label])=><option key={key} value={key}>{label}</option>)}
          </Select></Field>
          <div className="ui-form__actions"><Button type="submit">선생님에게 요청</Button></div>
        </fieldset>
      </form>}
      {!!data?.requests.length&&<ul className="xm-help">{[...data.requests].reverse().map(request=><li key={request.id}>
        <p><strong>{options.topics[request.topic]}</strong><Chip tone={statusTones[request.status]}>{statuses[request.status]}</Chip></p>
        {request.reply&&<p>{request.note??options.replies[request.reply]}</p>}
        {request.status==='open'&&<Button variant="secondary" disabled={busy} onClick={()=>{
          void act('/assistance/cancel',{id:request.id,revision:request.revision},'도움 요청을 취소했어요.');
        }}>요청 취소</Button>}
      </li>)}</ul>}
      {data&&!data.canRequest&&!data.requests.length&&<p className="xm-quiet">남아 있는 도움 요청이 없어요.</p>}
    </Dialog>
  </>;
}

export function TeacherAssistanceReply({item,title,studentName,onClose,onAnswered}: {
  item:HelpItem;title:string;studentName?:string;onClose:()=>void;onAnswered:()=>Promise<void>;
}){
  const options:Choices=assistanceOptions[item.kind];
  const [reply,setReply]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState('');
  return <Dialog open title="학생에게 도움 안내" onClose={()=>{if(!busy)onClose();}}>
    <div className="xm-help__who"><p><strong>{studentName}</strong> · {title}</p><p>{options.topics[item.topic]}</p></div>
    {error&&<Notice tone="danger">{error}</Notice>}
    <form onSubmit={async event=>{
      event.preventDefault();
      const data=new FormData(event.currentTarget);
      setBusy(true);setError('');
      try{
        await examApi('/assistance/reply',{id:item.id,revision:item.revision,reply,
          ...(reply==='guidance'?{note:String(data.get('note')??'')}:{})});
        await onAnswered();
      }catch(e){setError(e.message);}finally{setBusy(false);}
    }}>
      <fieldset className="xm-fieldset ui-form" disabled={busy}>
        <Field label="안내 선택"><Select value={reply} required onChange={event=>setReply(event.target.value)}>
          <option value="">선택</option>
          {Object.entries(options.replies).map(([key,label])=><option key={key} value={key}>{label}</option>)}
        </Select></Field>
        {reply==='guidance'&&<Field label="수업을 이어가는 데 필요한 안내"><TextArea name="note" rows={3} maxLength={400} required/></Field>}
        <div className="ui-form__actions"><Button type="submit">학생에게 안내 보내기</Button></div>
      </fieldset>
    </form>
  </Dialog>;
}
