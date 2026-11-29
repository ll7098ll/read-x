import React,{useEffect,useRef,useState} from 'react';
import {examApi} from '../../services/examApi';
import {TuitionReceiptList,type TuitionReceipt} from './TuitionReceiptList';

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
  return <details className="ex-card no-print" onToggle={event=>setOpen(event.currentTarget.open)}>
    <summary>보호자 수강료 확인</summary>
    {open&&<GuardianTuitionRecords/>}
  </details>;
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
  return <div aria-busy={busy}>
    <button type="button" onClick={()=>void load()} disabled={busy}>수강료 새로고침</button>
    {busy&&<p role="status">수강료 내역을 확인하고 있습니다.</p>}
    {error&&<p className="ex-error" role="alert">{error}</p>}
    {page&&!page.enabled&&<p>학원이 온라인 수강료 조회를 열기 전에는 학원에 문의해 주세요.</p>}
    {page?.enabled&&<>
      {!page.invoices.length&&<p>현재 확인할 수 있는 수강료가 없습니다.</p>}
      {page.invoices.map(invoice=><article key={invoice.id} className="ex-followup-row">
        <div><h3>{invoice.studentName} · {invoice.period} 수강료</h3>
          <dl className="ex-meta">
            <div><dt>청구액</dt><dd>{won(invoice.amount)}</dd></div>
            <div><dt>미납액</dt><dd>{won(invoice.balance)}</dd></div>
            <div><dt>수납 합계</dt><dd>{won(invoice.paid)}</dd></div>
            {invoice.refunded>0&&<div><dt>반환 합계</dt><dd>{won(invoice.refunded)}</dd></div>}
            {invoice.waived>0&&<div><dt>청구 취소액</dt><dd>{won(invoice.waived)}</dd></div>}
          </dl>
          {!!invoice.receiptCount&&<GuardianReceiptDetails invoiceId={invoice.id} count={invoice.receiptCount}/>}
          {invoice.onlinePayment&&<div className="ex-actions">
            {invoice.onlinePayment.status&&<p role="status">{paymentStatus[invoice.onlinePayment.status]}</p>}
            {invoice.onlinePayment.canStart&&<button type="button" disabled={busy}
              onClick={()=>void update(invoice,invoice.onlinePayment!)}>온라인 납부</button>}
            {!busy&&invoice.onlinePayment.url&&<a className="ex-primary" href={invoice.onlinePayment.url}
              target="_blank" rel="noopener noreferrer">결제사 결제창 열기</a>}
            {['open','preparing'].includes(invoice.onlinePayment.status??'')&&<button type="button" disabled={busy}
              onClick={()=>void update(invoice,invoice.onlinePayment!,true)}>결제창 닫기 요청</button>}
          </div>}
        </div>
      </article>)}
      {page.next&&<button type="button" onClick={()=>void load(page.next!)}>이전 월 내역</button>}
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
  return <details onToggle={event=>setOpen(event.currentTarget.open)}>
    <summary>영수증 발급 내역 {count}건</summary>
    {open&&(error?<p className="ex-error" role="alert">{error}</p>:items?
      <TuitionReceiptList items={items}/>:<p role="status">발급 내역을 확인하고 있습니다.</p>)}
  </details>;
}
