import React,{useEffect,useRef,useState} from 'react';
import {ExternalLink} from 'lucide-react';
import {examApi} from '../../services/examApi';
import {TuitionReceiptList,type TuitionReceipt} from './TuitionReceiptList';
import {Busy,Button,Card,Chip,KeyValues,Notice} from '../../ui';
import {Fold,Messages} from './manageParts';

type OnlinePayment={revision:number;canStart:boolean;status?:'preparing'|'open'|'closing'|'review';url?:string};
type Invoice={id:string;studentName:string;period:string;amount:number;balance:number;paid:number;refunded:number;waived:number;
  onlinePayment?:OnlinePayment;receiptCount?:number};
type Page={enabled:boolean;invoices:Invoice[];next:string|null};
const amount=new Intl.NumberFormat('ko-KR');
const won=(value:number)=>amount.format(value)+'원';
const paymentStatus={preparing:'결제창을 준비하고 있습니다.',open:'결제사를 통해 납부해 주세요.',
  closing:'이전 결제 결과를 확인하고 있습니다.',review:'결제사 확인이 지연되고 있습니다. 학원에 문의해 주세요.'};

export function GuardianTuitionPanel(){
  const [open,setOpen]=useState(false);
  return <Card className="no-print" title="보호자 수강료 확인"
    aside={<Button variant="soft" size="sm" aria-expanded={open} onClick={()=>setOpen(value=>!value)}>{open?'수강료 내역 닫기':'수강료 내역 열기'}</Button>}>
    {open?<GuardianTuitionRecords/>:<p className="mg-note">학원이 공개한 월 수강료와 영수증 발급 내역을 확인합니다. 내역은 열 때마다 새로 불러옵니다.</p>}
  </Card>;
}

function GuardianTuitionRecords(){
  const [page,setPage]=useState<Page|null>(null);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const request=useRef(0);
  const cursor=useRef<string|undefined>(undefined),changing=useRef(false);
  async function load(before?:string,background=false){
    const current=++request.current;
    cursor.current=before;
    if(!background){setPage(null);setError('');setBusy(true);}
    try{
      const query=before?'?'+new URLSearchParams({before}):'';
      const result=await examApi<Page>('/tuition/guardian'+query);
      if(current===request.current){setPage(result);setError('');}
    }catch(error){
      if(current===request.current){setPage(null);setError(error.message);}
    }finally{
      if(current===request.current)setBusy(false);
    }
  }
  async function update(invoice:Invoice,payment:OnlinePayment,cancel=false){
    if(changing.current||busy)return;
    const question=cancel?'닫기 요청을 보내고 결제사 결과를 확인할까요?':
      `${invoice.period} 수강료 미납액 ${won(invoice.balance)}의 결제창을 준비할까요?`;
    if(!window.confirm(question))return;
    changing.current=true;setBusy(true);setError('');
    const current=++request.current;
    try{
      await examApi('/tuition/guardian/'+invoice.id+'/checkout'+(cancel?'/cancel':''),
        {revision:payment.revision,...(cancel?{}:{confirmed:true,amount:invoice.balance})});
      if(current===request.current)await load(cursor.current);
    }catch(error){
      if(current===request.current){setPage(null);setError(error.message);}
    }finally{
      changing.current=false;setBusy(false);
    }
  }
  useEffect(()=>{
    const refresh=()=>{
      if(document.hidden){request.current++;setPage(null);setBusy(false);}
      else void load();
    };
    refresh();
    document.addEventListener('visibilitychange',refresh);
    return ()=>{request.current++;document.removeEventListener('visibilitychange',refresh);};
  },[]);
  useEffect(()=>{
    if(busy||!page?.invoices.some(row=>row.onlinePayment?.status))return;
    const timer=window.setTimeout(()=>{if(!document.hidden&&!changing.current)void load(cursor.current,true);},5000);
    return ()=>window.clearTimeout(timer);
  },[page,busy]);
  return <div className="mg-col" aria-busy={busy}>
    <div className="mg-actions"><Button variant="soft" size="sm" onClick={()=>void load()} disabled={busy}>수강료 새로고침</Button></div>
    {busy&&<Busy label="수강료 내역을 확인하고 있습니다."/>}
    <Messages error={error}/>
    {page&&!page.enabled&&<Notice>학원이 온라인 수강료 조회를 열기 전에는 학원에 문의해 주세요.</Notice>}
    {page?.enabled&&<>
      {!page.invoices.length&&<Notice>현재 확인할 수 있는 수강료가 없습니다.</Notice>}
      {page.invoices.map(invoice=><article key={invoice.id} className="mg-item">
        <div className="mg-item__head"><h3 className="mg-h">{invoice.studentName} · {invoice.period} 수강료</h3>
          {invoice.balance>0?<Chip tone="warn">미납 {won(invoice.balance)}</Chip>:<Chip tone="ok">미납 없음</Chip>}</div>
        <KeyValues className="num" items={[
          {k:'청구액',v:won(invoice.amount)},
          {k:'미납액',v:won(invoice.balance)},
          {k:'수납 합계',v:won(invoice.paid)},
          ...(invoice.refunded>0?[{k:'반환 합계',v:won(invoice.refunded)}]:[]),
          ...(invoice.waived>0?[{k:'청구 취소액',v:won(invoice.waived)}]:[]),
        ]}/>
        {!!invoice.receiptCount&&<GuardianReceiptDetails invoiceId={invoice.id} count={invoice.receiptCount}/>}
        {invoice.onlinePayment&&<>
          {invoice.onlinePayment.status&&<Notice tone={invoice.onlinePayment.status==='review'?'warn':'info'} role="status">{paymentStatus[invoice.onlinePayment.status]}</Notice>}
          <div className="mg-actions">
            {invoice.onlinePayment.canStart&&<Button variant="secondary" disabled={busy}
              onClick={()=>void update(invoice,invoice.onlinePayment!)}>온라인 납부</Button>}
            {!busy&&invoice.onlinePayment.url&&<a className="ui-btn ui-btn--primary" href={invoice.onlinePayment.url}
              target="_blank" rel="noopener noreferrer">결제사 결제창 열기<ExternalLink size={18} aria-hidden="true"/></a>}
            {['open','preparing'].includes(invoice.onlinePayment.status??'')&&<Button variant="ghost" disabled={busy}
              onClick={()=>void update(invoice,invoice.onlinePayment!,true)}>결제창 닫기 요청</Button>}
          </div>
        </>}
      </article>)}
      {page.next&&<div className="mg-actions"><Button variant="soft" size="sm" onClick={()=>void load(page.next!)}>이전 월 내역</Button></div>}
    </>}
  </div>;
}

function GuardianReceiptDetails({invoiceId,count}:{invoiceId:string;count:number}){
  const [open,setOpen]=useState(false),[items,setItems]=useState<TuitionReceipt[]|null>(null),[error,setError]=useState('');
  useEffect(()=>{
    if(!open)return;
    let current=true;
    setItems(null);setError('');
    void examApi<{receipts:TuitionReceipt[]}>('/tuition/guardian/'+invoiceId+'/receipts')
      .then(result=>{if(current)setItems(result.receipts);})
      .catch(error=>{if(current)setError(error.message);});
    return ()=>{current=false;};
  },[open,invoiceId,count]);
  return <Fold title={<>영수증 발급 내역 {count}건</>} onToggle={event=>setOpen(event.currentTarget.open)}>
    {open&&(error?<Notice tone="danger">{error}</Notice>:items?
      <TuitionReceiptList items={items}/>:<p className="mg-note" role="status">발급 내역을 확인하고 있습니다.</p>)}
  </Fold>;
}
