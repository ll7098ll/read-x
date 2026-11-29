import React,{useRef,useState} from 'react';
import type {ExamAssignment,ExamDashboard,ExamFormSummary,ExamUser} from '../../types/exam';
import {examApi} from '../../services/examApi';
import {fromKst,localDate} from './examDate';

const value=(form:FormData,key:string)=>String(form.get(key)??'').trim();
const formLabel=(form:ExamFormSummary)=>`초${form.grade} · ${form.title} · 버전 ${form.version}`;
const formKey=(form:ExamFormSummary)=>`${form.id}:${form.version}:${form.contentHash??''}`;
const dateValue=(form:FormData,key:string,original:number)=>{
  const input=value(form,key);
  return input===localDate(original)?original:fromKst(input);
};

export function ExamSchedulePanel({assignment,classes,students,forms,at,busy,onAction}:{
  assignment:ExamAssignment;classes:NonNullable<ExamDashboard['classes']>;students:ExamUser[];
  forms:ExamFormSummary[];at:number;busy:boolean;onAction:(action:()=>Promise<void>)=>void;
}){
  const [classId,setClassId]=useState(assignment.classId??'');
  const [studentsSelected,setStudentsSelected]=useState(assignment.studentIds);
  const [formId,setFormId]=useState('');
  const [cancel,setCancel]=useState(false);
  const pending=useRef<{body:string;id:string}|null>(null);
  const form=forms.find(item=>formKey(item)===formId);
  const assigned=new Set(studentsSelected);
  const classrooms=classes.filter(item=>item.active);
  const available=students.filter(student=>student.role==='student'&&student.classId===classId&&student.active!==false&&
    (!student.studentStatus||student.studentStatus==='enrolled')&&(!student.validUntil||student.validUntil>at)&&
    !student.processingRestricted&&(!student.consentStatus||['granted','synthetic'].includes(student.consentStatus)));
  const eligible=available.filter(student=>assigned.has(student.id)).map(student=>student.id);
  const missing=studentsSelected.length-eligible.length;
  const alternatives=forms.filter(item=>item.id!==assignment.formId||item.version!==assignment.formVersion||item.contentHash!==assignment.formHash);
  const save=async(operation:'reschedule'|'cancel',data:object)=>{
    const body=JSON.stringify([operation,assignment.scheduleRevision??0,data]);
    if(pending.current?.body!==body)pending.current={body,id:crypto.randomUUID()};
    await examApi(`/assignments/${assignment.id}/${operation}`,{
      ...data,revision:assignment.scheduleRevision??0,confirmed:true,requestId:pending.current.id
    });
    pending.current=null;
  };
  return <details className="ex-card no-print">
    <summary>응시 전 배정 변경</summary>
    <form onSubmit={event=>{
      event.preventDefault();const fields=new FormData(event.currentTarget);
      onAction(()=>save('reschedule',{classId,studentIds:eligible,title:value(fields,'title'),
        opensAt:dateValue(fields,'opensAt',assignment.opensAt),closesAt:dateValue(fields,'closesAt',assignment.closesAt),
        ...(form?{formId:form.id,formVersion:form.version,formHash:form.contentHash}:{})
      }));
    }}><fieldset disabled={busy||cancel}>
      <legend>배정 내용</legend>
      <div className="ex-fields">
        <label>회차 이름<input name="title" required maxLength={100} defaultValue={assignment.title}/></label>
        <label>응시 시작 (한국 시간)<input name="opensAt" type="datetime-local" required defaultValue={localDate(assignment.opensAt)}/></label>
        <label>응시 마감 (한국 시간)<input name="closesAt" type="datetime-local" required defaultValue={localDate(assignment.closesAt)}/></label>
      </div>
      <label>시험지<select value={formId} onChange={event=>setFormId(event.target.value)}>
        <option value="">현재 시험지 유지 · 초{assignment.grade} · 버전 {assignment.formVersion}</option>
        {alternatives.map(item=><option key={formKey(item)} value={formKey(item)}>{formLabel(item)}</option>)}
      </select></label>
      {form&&!!assignment.supportPlans?.length&&<p role="status">시험지를 바꾸면 기존 추가 시간·읽기 지원을 다시 승인해야 합니다.</p>}
      <label>배정할 반<select required value={classId} onChange={event=>{setClassId(event.target.value);setStudentsSelected([]);}}>
        {!classrooms.some(item=>item.id===classId)&&<option value="">운영 중인 반 선택</option>}
        {classrooms.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}
      </select></label>
      <fieldset><legend>배정 학생 {eligible.length}명</legend>
        {missing>0&&<p>현재 이용할 수 없는 이전 배정 학생 {missing}명은 저장 시 제외됩니다.</p>}
        {available.map(student=><label key={student.id} className="ex-check"><input type="checkbox" checked={assigned.has(student.id)} onChange={event=>{
          const checked=event.target.checked;
          setStudentsSelected(current=>checked?[...current,student.id]:current.filter(id=>id!==student.id));
        }}/>{student.name}</label>)}
        {!available.length&&<p>현재 선택한 반에 배정할 수 있는 학생이 없습니다.</p>}
      </fieldset>
      <button disabled={!eligible.length}>변경한 배정 저장</button>
    </fieldset></form>
    {cancel?<form onSubmit={event=>{
      event.preventDefault();
      onAction(()=>save('cancel',{}));
    }}><fieldset disabled={busy}><legend>배정 취소 확인</legend>
      <p>학생의 응시 목록에서 회차를 내리고 취소를 알립니다. 교사 화면에는 취소 기록이 남습니다.</p>
      <label className="ex-check"><input type="checkbox" required/>이 회차의 배정을 취소합니다.</label>
      <button>배정 취소 확정</button>
      <button type="button" onClick={()=>setCancel(false)}>돌아가기</button>
    </fieldset></form>:<button type="button" disabled={busy} onClick={()=>setCancel(true)}>배정 취소</button>}
  </details>;
}
