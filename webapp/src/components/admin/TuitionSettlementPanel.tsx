import React,{useEffect,useRef,useState} from 'react';
import type {ExamUser} from '../../types/exam';
import {examApi} from '../../services/examApi';
import {sensitiveProof} from '../exam/SensitiveActionFields';
import {RightsProof} from './RightsProof';
import {Button,Checkbox,Chip,Field,KeyValues,Notice,TableWrap,TextInput} from '../../ui';
import {Fold,FormSet,Messages} from './manageParts';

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
  return <Fold card title="결제사 정산 대사" className="no-print" onToggle={event=>setOpen(event.currentTarget.open)}>
    {open&&<SettlementWorkspace user={user} onInvoice={onInvoice}/>}
  </Fold>;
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
    <div className="mg-actions"><Button variant="soft" onClick={()=>void run(()=>read())} disabled={busy}>정산 결과 새로고침</Button></div>
    <Messages error={error}/>
    {view&&!view.configured&&<Notice>검토한 결제사 정산 조회를 설정하면 장부와 대조할 수 있습니다.</Notice>}
    {view?.configured&&<>
      {view.scope==='checkout'&&<p className="mg-note">Read X 결제창을 통해 처리한 결제와 환불을 비교합니다.</p>}
      <form className="ui-form" onSubmit={event=>{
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
        <FormSet disabled={busy||job?.status==='waiting'} legend="거래일 기준 조회 (한국 시간, 최대 31일)">
          <div className="ui-form__row">
            <Field label="거래 시작일"><TextInput name="from" type="date" required defaultValue={today()} max={today()}/></Field>
            <Field label="거래 종료일"><TextInput name="through" type="date" required defaultValue={today()} max={today()}/></Field>
            <Field label="정산 검토 문서 번호"><TextInput name="reference" required maxLength={60} pattern={'[A-Za-z][A-Za-z0-9._\\-]{2,59}'}/></Field>
          </div>
          <Checkbox name="confirmed" required label="거래 기간과 대사 목적을 확인했습니다."/>
          <RightsProof user={user}/>
          <div className="ui-form__actions"><Button type="submit" variant="secondary">정산 대사 요청</Button></div>
        </FormSet>
      </form>
    </>}
    {job&&<Notice tone={job.status==='ready'?'ok':job.status==='waiting'?'info':'warn'} role="status">{jobStatus[job.status]} · {job.from} ~ {job.through}</Notice>}
    {report&&job&&<>
      <KeyValues className="num" items={[
        {k:'결제사 수납',v:won(report.providerTotals.receive)},
        {k:'결제사 반환',v:won(report.providerTotals.refund)},
        {k:'순수수료',v:won(report.providerTotals.fees)},
        {k:'결제사 계산 지급액',v:won(report.providerTotals.payout)},
        ...(Object.keys(statuses) as (keyof typeof statuses)[]).map(key=>({k:statuses[key],v:report.counts[key]+'건'})),
      ]}/>
      {report.withheld>0&&<p className="mg-note">보유기간 종료 또는 접근이 제한된 거래 {report.withheld}건은 표시 범위에서 제외했습니다.</p>}
      <p className="mg-note">지급액과 지급일은 결제사 자료 기준입니다. 실제 입금은 학원 계좌에서 확인하세요.</p>
      {report.items.length>0?<TableWrap label="정산 대사 결과"><table className="ui-table mg-table">
        <thead><tr><th scope="col">거래일·구분</th><th scope="col">대사 결과</th><th scope="col">장부 금액</th><th scope="col">결제사 금액</th><th scope="col">수수료</th><th scope="col">지급액·지급일</th><th scope="col">증빙</th></tr></thead>
        <tbody>{report.items.map(row=><tr key={row.code}>
          <td className="num">{row.day} · {row.kind==='receive'?'수납':'반환'}</td><td><Chip tone={row.status==='matched'?'ok':'warn'}>{statuses[row.status]}</Chip></td>
          <td className="num">{won(row.ledgerAmount)}</td><td className="num">{won(row.providerAmount)}</td><td className="num">{won(row.fee)}</td>
          <td className="num">{won(row.payoutAmount)}{row.payoutDay&&<><br/>{row.payoutDay}</>}</td>
          <td>{row.reference??row.code}{row.invoiceId&&<><br/><Button variant="ghost" size="sm" onClick={()=>onInvoice(row.invoiceId!)}>청구 내역 보기</Button></>}</td>
        </tr>)}</tbody>
      </table></TableWrap>:<p className="mg-note">선택한 기간에 대조할 거래가 없습니다.</p>}
      {(offset>0||report.nextOffset!==null)&&<div className="mg-actions">
        {offset>0&&<Button variant="soft" size="sm" disabled={busy} onClick={()=>void run(()=>read(Math.max(0,offset-30),job.id))}>이전 거래</Button>}
        {report.nextOffset!==null&&<Button variant="soft" size="sm" disabled={busy} onClick={()=>void run(()=>read(report.nextOffset!,job.id))}>다음 거래</Button>}
      </div>}
    </>}
  </>;
}
