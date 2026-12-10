import React,{useState} from 'react';
import type {ExamAssignment,ExamAttempt,ExamUser} from '../../types/exam';
import {examApi} from '../../services/examApi';
import {SensitiveActionFields,sensitiveProof} from './SensitiveActionFields';
import {Button,Card,Checkbox,Chip,Disclosure,Field,Select,TextInput} from '../../ui';
import '../../next/account.css';

type RunAction = (action:()=>Promise<void>)=>void;
const documentPattern=String.raw`[A-Za-z0-9][A-Za-z0-9._:\/\-]{2,99}`;

export function ExamSupportPanel({assignment,students,owner,busy,onAction}: {
  assignment:ExamAssignment;students:ExamUser[];owner:ExamUser;busy:boolean;onAction:RunAction;
}) {
  const [selection,setSelection]=useState('');
  const studentId=students.some(student=>student.id===selection)?selection:students[0]?.id;
  if(!studentId)return null;
  const approval=assignment.supportPlans?.find(plan=>plan.studentId===studentId);

  return <Disclosure className="ac-panel no-print" summary="응시 지원 사전 승인">
    <Field label="아직 응시하지 않은 학생" hint={approval?.reference?`현재 검토 문서 ${approval.reference}`:undefined}><Select value={studentId} onChange={event=>setSelection(event.target.value)}>
      {students.map(student=><option key={student.id} value={student.id}>{student.name}</option>)}
    </Select></Field>
    <form className="ui-form" key={`${studentId}:${approval?.revision??0}`} onSubmit={event=>{
      event.preventDefault();
      const fields=new FormData(event.currentTarget);
      onAction(async()=>{
        await examApi(`/assignments/${assignment.id}/exam-support`,{
          studentId,revision:approval?.revision??0,scheduleRevision:assignment.scheduleRevision??0,extraMinutes:Number(fields.get('extraMinutes')),
          readAloud:fields.has('readAloud'),reference:String(fields.get('reference')??'').trim(),
          confirmed:fields.has('confirmed'),...sensitiveProof(fields)
        });
      });
    }}>
      <fieldset className="ac-set" disabled={busy}>
        <legend className="sr-only">지원 조건</legend>
        <div className="ui-form__row">
          <Field label="추가 시간(분)" hint="회차 마감까지 남은 시간 안에서 추가 시간을 제공합니다."><TextInput name="extraMinutes" type="number" min={0} max={120} step={1} required defaultValue={approval?.extraMinutes??0}/></Field>
          <Field label="검토 문서 번호" hint="학생 이름, 건강 정보, 지원 사유는 입력하지 않습니다."><TextInput name="reference" required maxLength={100} pattern={documentPattern}/></Field>
        </div>
        <div>
          <Checkbox name="readAloud" defaultChecked={approval?.readAloud} label="교사가 지문을 읽어 주는 응시"/>
          <p className="ac-quiet">교사는 제출 후 지문 읽기 실시 여부를 기록합니다.</p>
        </div>
        <Checkbox name="confirmed" required label="선택한 학생의 지원 조건을 확인했습니다."/>
        <SensitiveActionFields user={owner} alwaysPassword/>
        <div className="ui-form__actions"><Button type="submit" variant="secondary">응시 지원 승인 저장</Button></div>
      </fieldset>
    </form>
  </Disclosure>;
}

export function ReadingSupportReview({attempt,busy,onAction}: {attempt:ExamAttempt;busy:boolean;onAction:RunAction}) {
  if(!attempt.conditions?.readAloud)return null;
  const status=attempt.conditions.readingStatus;
  const save=(readingDelivered:boolean)=>onAction(async()=>{
    await examApi(`/attempts/${attempt.id}/exam-support`,{readingDelivered,revision:attempt.readingReviewRevision??0});
  });
  return <Card className="no-print" title="지문 읽기 지원 기록"
    aside={status==='provided'?<Chip tone="ok">실시로 기록됨</Chip>:status==='not_provided'?<Chip>미실시로 기록됨</Chip>:<Chip tone="warn">기록 전</Chip>}>
    <div className="ac-actions">
      <Button variant="secondary" disabled={busy||status==='provided'} onClick={()=>save(true)}>읽기 지원 실시</Button>
      <Button variant="secondary" disabled={busy||status==='not_provided'} onClick={()=>save(false)}>읽기 지원 미실시</Button>
    </div>
  </Card>;
}
