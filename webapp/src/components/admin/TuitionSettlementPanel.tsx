import React,{useEffect,useRef,useState} from 'react';
import type {ExamUser} from '../../types/exam';
import {examApi} from '../../services/examApi';
import {sensitiveProof} from '../exam/SensitiveActionFields';
import {RightsProof} from './RightsProof';

const statuses={matched:'장부 일치',amount_mismatch:'금액 차이',details_mismatch:'거래 정보 차이',
  provider_only:'결제사 자료에만 있음',ledger_only:'정산 자료 미확인'};
const jobStatus={waiting:'결제사 정산 자료 조회 중',ready:'정산 대사 준비 완료',
  invalid:'결제사 자료의 기간, 거래 또는 합계를 확인해 주세요.',unavailable:'정산 자료를 가져오지 못했습니다. 다시 조회해 주세요.'};
const money=new Intl.NumberFormat('ko-KR');
const won=(amount?:number)=>amount===undefined?'—':money.format(amount)+'원';
const today=()=>new Date(Date.now()+9*3600000).toISOString().slice(0,10);
type Item={status:keyof typeof statuses;code:string;kind:'receive'|'refund';day:string;invoiceId?:string;reference?:string;
  ledgerAmount?:number;providerAmount?:number;fee?:number;payoutAmount?:number;payoutDay?:string|null};
type Report={counts:Record<keyof typeof statuses,number>;providerTotals:{receive:number;refund:number;fees:number;payout:number};
  withheld:number;items:Item[];nextOffset:number|null};
type View={configured:boolean;scope?:'checkout';job?:{id:string;from:string;through:string;status:keyof typeof jobStatus};report?:Report};

export function TuitionSettlementPanel({user,onInvoice}:{user:ExamUser;onInvoice:(id:string)=>void}){
  const [open,setOpen]=useState(false);
  return <details className="ex-card no-print" onToggle={event=>setOpen(event.currentTarget.open)}>
    <summary>결제사 정산 대사</summary>
    {open&&<SettlementWorkspace user={user} onInvoice={onInvoice}/>}
  </details>;
}

function SettlementWorkspace({user,onInvoice}:{user:ExamUser;onInvoice:(id:string)=>void}){
  const [view,setView]=useState<View|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState('');
  const [offset,setOffset]=useState(0);
  const lock=useRef(false);
  const pending=useRef<{key:string;id:string}|null>(null);
  async function read(position=0,job?:string){
    const query=job?'?'+new URLSearchParams({job,offset:String(position)}):'';
    const data=await examApi<View>('/tuition/settlement'+query);
    setView(data);setOffset(position);
  }
  async function run(work:()=>Promise<void>){
    if(lock.current)return;
    lock.current=true;setBusy(true);setError('');
    try{await work();}catch(error){setError(error.message);setView(null);}
    finally{lock.current=false;setBusy(false);}
  }
  useEffect(()=>{void run(()=>read());},[]);
  useEffect(()=>{
    if(busy||view?.job?.status!=='waiting')return;
    const timer=window.setTimeout(()=>void run(()=>read()),5000);
    return ()=>window.clearTimeout(timer);
  },[view,busy]);
  const report=view?.report,job=view?.job;
  return <>
    <button type="button" onClick={()=>void run(()=>read())} disabled={busy}>정산 결과 새로고침</button>
    {error&&<p role="alert" className="ex-error">{error}</p>}
    {view&&!view.configured&&<p>검토한 결제사 정산 조회를 설정하면 장부와 대조할 수 있습니다.</p>}
    {view?.configured&&<>
      {view.scope==='checkout'&&<p>ReadX 결제창을 통해 처리한 결제와 환불을 비교합니다.</p>}
      <form onSubmit={event=>{
        event.preventDefault();const form=event.currentTarget,fields=new FormData(form);
        const body={from:String(fields.get('from')),through:String(fields.get('through')),reference:String(fields.get('reference')).trim()};
        const key=JSON.stringify(body);
        if(pending.current?.key!==key)pending.current={key,id:crypto.randomUUID()};
        const requestId=pending.current.id;
        void run(async()=>{
          await examApi('/tuition/settlement',{...body,...sensitiveProof(fields),requestId,confirmed:fields.has('confirmed')});
          pending.current=null;form.reset();await read();
        });
      }}>
        <fieldset disabled={busy||job?.status==='waiting'}>
          <legend>거래일 기준 조회 (한국 시간, 최대 31일)</legend>
          <div className="ex-fields">
            <label>거래 시작일<input name="from" type="date" required defaultValue={today()} max={today()}/></label>
            <label>거래 종료일<input name="through" type="date" required defaultValue={today()} max={today()}/></label>
            <label>정산 검토 문서 번호<input name="reference" required maxLength={60} pattern={'[A-Za-z][A-Za-z0-9._\\-]{2,59}'}/></label>
          </div>
          <label className="ex-check"><input type="checkbox" name="confirmed" required/> 거래 기간과 대사 목적을 확인했습니다.</label>
          <RightsProof user={user}/>
          <button>정산 대사 요청</button>
        </fieldset>
      </form>
    </>}
    {job&&<p role="status">{jobStatus[job.status]} · {job.from} ~ {job.through}</p>}
    {report&&job&&<>
      <dl className="ex-meta">
        <div><dt>결제사 수납</dt><dd>{won(report.providerTotals.receive)}</dd></div>
        <div><dt>결제사 반환</dt><dd>{won(report.providerTotals.refund)}</dd></div>
        <div><dt>순수수료</dt><dd>{won(report.providerTotals.fees)}</dd></div>
        <div><dt>결제사 계산 지급액</dt><dd>{won(report.providerTotals.payout)}</dd></div>
        {(Object.keys(statuses) as (keyof typeof statuses)[]).map(key=><div key={key}>
          <dt>{statuses[key]}</dt><dd>{report.counts[key]}건</dd></div>)}
      </dl>
      {report.withheld>0&&<p>보유기간 종료 또는 접근이 제한된 거래 {report.withheld}건은 표시 범위에서 제외했습니다.</p>}
      <p>지급액과 지급일은 결제사 자료 기준입니다. 실제 입금은 학원 계좌에서 확인하세요.</p>
      {report.items.length>0?<div className="ex-table-wrap"><table>
        <thead><tr><th>거래일·구분</th><th>대사 결과</th><th>장부 금액</th><th>결제사 금액</th><th>수수료</th><th>지급액·지급일</th><th>증빙</th></tr></thead>
        <tbody>{report.items.map(row=><tr key={row.code}>
          <td>{row.day} · {row.kind==='receive'?'수납':'반환'}</td><td>{statuses[row.status]}</td>
          <td>{won(row.ledgerAmount)}</td><td>{won(row.providerAmount)}</td><td>{won(row.fee)}</td>
          <td>{won(row.payoutAmount)}{row.payoutDay&&<><br/>{row.payoutDay}</>}</td>
          <td>{row.reference??row.code}{row.invoiceId&&<><br/><button type="button" onClick={()=>onInvoice(row.invoiceId!)}>청구 내역 보기</button></>}</td>
        </tr>)}</tbody>
      </table></div>:<p>선택한 기간에 대조할 거래가 없습니다.</p>}
      {offset>0&&<button type="button" disabled={busy} onClick={()=>void run(()=>read(Math.max(0,offset-30),job.id))}>이전 거래</button>}
      {report.nextOffset!==null&&<button type="button" disabled={busy} onClick={()=>void run(()=>read(report.nextOffset!,job.id))}>다음 거래</button>}
    </>}
  </>;
}
