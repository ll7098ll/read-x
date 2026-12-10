import React,{useState} from 'react';
import {examApi} from '../../services/examApi';
import {Button,Notice,TableWrap} from '../../ui';
import {Fold,Messages} from './manageParts';

type FormStatus={id:string;title:string;grade:number;version:number;sha256:string;reviewedAt:string};
type Status= {configured:false;practiceForm:boolean}|{configured:true;productionApproved:boolean;sha256:string;version:number;forms:FormStatus[]};
const date=new Intl.DateTimeFormat('ko-KR',{timeZone:'Asia/Seoul',dateStyle:'medium'});

export function ExamCatalogStatus(){
  const [status,setStatus]=useState<Status|null>(null),[error,setError]=useState(''),[busy,setBusy]=useState(false);
  const refresh=async()=>{
    setBusy(true);setError('');setStatus(null);
    try{setStatus(await examApi<Status>('/ops/exam-catalog'));}catch(error){setError(error.message);}
    finally{setBusy(false);}
  };
  return <Fold card title="등록 시험지 확인">
    <p className="mg-note">현재 서버에서 배정할 수 있는 시험지 목록과 검토 파일의 해시를 확인합니다.</p>
    <div className="mg-actions"><Button variant="soft" disabled={busy} onClick={()=>void refresh()}>시험지 등록 상태 확인</Button></div>
    <Messages error={error}/>
    {status?.configured===false&&<Notice tone="warn" role="status">{status.practiceForm?'등록한 목록이 없습니다. 개발용 연습 시험지만 배정할 수 있습니다.':'등록한 목록이 없습니다. 새 시험 배정은 목록 등록 후 할 수 있습니다.'}</Notice>}
    {status?.configured===true&&<>
      <Notice tone={status.productionApproved?'ok':'info'} role="status">{status.productionApproved?'운영 승인 명세와 일치':'검증 서버에 등록한 목록'} · {status.forms.length}회분</Notice>
      <p className="mg-note">목록 형식 {status.version} · SHA-256 <code className="mg-code">{status.sha256}</code></p>
      {!!status.forms.length&&<TableWrap label="등록 시험지 목록"><table className="ui-table"><thead><tr><th scope="col">회차</th><th scope="col">학년</th><th scope="col">버전</th><th scope="col">검토 날짜</th></tr></thead>
        <tbody>{status.forms.map(form=><tr key={form.id}><td>{form.title}</td><td>초{form.grade}</td><td className="num">{form.version}</td><td className="num">{date.format(new Date(form.reviewedAt))}</td></tr>)}</tbody>
      </table></TableWrap>}
    </>}
  </Fold>;
}
