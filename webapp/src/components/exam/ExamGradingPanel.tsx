import React, {useState} from 'react';
import type {ExamAssignment, ExamUser} from '../../types/exam';
import {examApi} from '../../services/examApi';
import {SensitiveActionFields,sensitiveProof} from './SensitiveActionFields';
import {Button,Checkbox,Chip,Disclosure,Field,KeyValues,Notice,Select,TextArea,TextInput} from '../../ui';
import '../../next/account.css';

type Change = {
  questionId: string;
  kind: 'answers' | 'void' | 'original';
  answers?: number[];
  explanation?: string;
};
type Rule = {
  id: string;
  number: number;
  prompt: string;
  options: string[];
  originalAnswer: number;
  accepted: number[];
  excluded: boolean;
  correction: string | null;
};
type Grading = {
  version: number;
  ready: boolean;
  rows: Rule[];
  history: {version:number; at:number; notice:string; reference:string; changes:Change[]}[];
};
type Proposal = {version:number; notice:string; reference:string; changes:Change[]};
type Preview = {
  version:number;
  previewHash:string;
  impact:{submitted:number;percentChanged:number;previouslyScored:number;nextScored:number};
};
const read = (form:FormData, field:string) => String(form.get(field) ?? '').trim();
const referencePattern = String.raw`[A-Za-z0-9][A-Za-z0-9._:\/\-]{2,99}`;
const formatDate = (at:number) => new Intl.DateTimeFormat('ko-KR',{
  dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Seoul'
}).format(at);

function Proof({user}:{user:ExamUser}) {
  return user.mfaEnabled ? <SensitiveActionFields user={user}/> :
    <Field label="현재 비밀번호"><TextInput name="currentPassword" type="password" autoComplete="current-password" required maxLength={128}/></Field>;
}

export function ExamGradingPanel({assignment, user, busy, onAction}: {
  assignment:ExamAssignment; user:ExamUser; busy:boolean; onAction:(action:()=>Promise<void>)=>void;
}) {
  const base = '/assignments/' + assignment.id;
  const [grading,setGrading] = useState<Grading | null>(null);
  const [changes,setChanges] = useState<Record<string,Change>>({});
  const [notice,setNotice] = useState('');
  const [reference,setReference] = useState('');
  const [preview,setPreview] = useState<(Preview & {proposal:Proposal}) | null>(null);
  const [feedback,setFeedback] = useState('');

  const refresh = async () => {
    setGrading(await examApi<Grading>(base + '/grading'));
    setPreview(null);
    setChanges({});
  };
  const change = (row:Rule, value:Partial<Change> | null) => {
    setChanges(current => {
      const next = {...current};
      if (!value) delete next[row.id];
      else next[row.id] = {questionId:row.id,kind:'answers',answers:row.accepted,...current[row.id],...value};
      return next;
    });
  };
  return <Disclosure className="ac-panel no-print" summary="채점 정정과 공개 관리">
    {feedback && <Notice tone="ok" role="status">{feedback}</Notice>}
    <div className="ac-actions">
      <Button variant="secondary" disabled={busy} onClick={()=>onAction(refresh)}>{grading?'현재 채점 기준 새로고침':'현재 채점 기준 불러오기'}</Button>
      {grading && <Chip>채점 버전 {grading.version}</Chip>}
    </div>
    {grading && <>
      {!grading.ready && <Notice>응시가 끝나면 채점 기준을 정정할 수 있습니다.</Notice>}
      {grading.ready && !preview && <form className="ui-form" onSubmit={event=>{
        event.preventDefault();
        const proposal={version:grading.version,notice,reference,changes:Object.values(changes)};
        onAction(async()=>setPreview({...await examApi<Preview>(base + '/grading-preview',proposal),proposal}));
      }}>
        <fieldset className="ac-group" disabled={busy}>
          <legend>문항별 변경 기준</legend>
          {grading.rows.map(row=>{
            const edit=changes[row.id];
            return <Disclosure key={row.id} className="ac-sub"
              summary={<>{row.number}번 · {row.excluded?'무효':row.accepted.map(i=>i+1).join(', ')+'번 정답'}</>}
              aside={edit?<Chip tone="warn">변경 예정</Chip>:undefined}>
              <p>{row.prompt}</p>
              <Field label="변경"><Select value={edit?.kind ?? ''} onChange={event=>{
                const selected=event.target.value as Change['kind'] | '';
                change(row,selected?{kind:selected}:null);
              }}><option value="">현재 기준 유지</option><option value="answers">인정할 보기 변경</option><option value="void">문항 무효</option>
                {(row.excluded || row.correction) && <option value="original">최초 기준으로 복원</option>}
              </Select></Field>
              {edit?.kind==='answers' && <div>{row.options.map((option,index)=><Checkbox key={index}
                checked={edit.answers?.includes(index) ?? false} onChange={event=>change(row,{
                  answers:event.target.checked?[...edit.answers ?? [],index]:(edit.answers ?? []).filter(i=>i!==index)
                })} label={<>{index+1}번 {option}</>}/>)}</div>}
              {edit && edit.kind!=='original' && <Field label="문항 변경 설명"><TextArea required maxLength={1800} value={edit.explanation ?? ''}
                onChange={event=>change(row,{explanation:event.target.value})}/></Field>}
            </Disclosure>;
          })}
          <Field label="학생·보호자에게 공개할 정정 안내"><TextArea required maxLength={1000} value={notice} onChange={event=>setNotice(event.target.value)}/></Field>
          <Field label="검토 문서 번호"><TextInput required maxLength={100} pattern={referencePattern} value={reference}
            onChange={event=>setReference(event.target.value)}/></Field>
          <div className="ui-form__actions"><Button type="submit" variant="secondary" disabled={!Object.keys(changes).length}>재채점 영향 확인</Button></div>
        </fieldset>
      </form>}
      {preview && <form className="ui-form" onSubmit={event=>{
        event.preventDefault();
        const data=new FormData(event.currentTarget);
        onAction(async()=>{
          await examApi(base + '/grading',{...preview.proposal,previewHash:preview.previewHash,confirmed:true,...sensitiveProof(data)});
          setFeedback('채점 버전 '+preview.version+' 적용을 완료했습니다.');
          setNotice('');
          setReference('');
          await refresh();
        });
      }}>
        <fieldset className="ac-group" disabled={busy}>
          <legend>채점 버전 {preview.version} 적용 확인</legend>
          <div className="ac-impact">
            <KeyValues items={[
              {k:'점수가 바뀌는 제출',v:<>제출 {preview.impact.submitted}건 중 점수 변경 {preview.impact.percentChanged}건</>},
              {k:'채점 문항',v:<>채점 문항 {preview.impact.previouslyScored}개 → {preview.impact.nextScored}개{preview.impact.nextScored===0?' · 채점 보류':''}</>},
            ]}/>
            <p>{preview.proposal.notice}</p>
          </div>
          <Notice tone="warn">현재 공개된 결과가 갱신되고, 해당 학생과 결과를 볼 수 있는 보호자에게 앱 알림이 표시됩니다.</Notice>
          <Checkbox required label="변경 내용과 공개 안내를 확인했습니다."/>
          <Proof user={user}/>
          <div className="ui-form__actions">
            <Button variant="ghost" onClick={()=>setPreview(null)}>돌아가기</Button>
            <Button type="submit">재채점 적용</Button>
          </div>
        </fieldset>
      </form>}
      {!!grading.history.length && <Disclosure className="ac-sub" summary="이전 채점 변경 기록"><ul className="ac-history">{grading.history.map(h=>
        <li key={h.version}><b>버전 {h.version}</b> · {formatDate(h.at)} · {h.reference}<p>{h.notice} · {h.changes.length}문항</p></li>
      )}</ul></Disclosure>}
    </>}
    {assignment.studentPublishedAt && <Disclosure className="ac-sub" summary="학생·보호자 결과 공개 회수">
      <form className="ui-form" onSubmit={event=>{
        event.preventDefault();
        const form=event.currentTarget, data=new FormData(form);
        onAction(async()=>{
          await examApi(base + '/withdraw-results',{publishedAt:assignment.studentPublishedAt,publicationVersion:assignment.publicationVersion,reference:read(data,'reference'),confirmed:true,...sensitiveProof(data)});
          form.reset();
          setFeedback('학생·보호자 결과 공개를 회수했습니다.');
        });
      }}><fieldset className="ac-set" disabled={busy}>
        <p className="ac-quiet">공개를 다시 시작하려면 학생 결과를 연 뒤 보호자에게 개별 결과를 공개하세요.</p>
        <Field label="검토 문서 번호"><TextInput name="reference" required maxLength={100} pattern={referencePattern}/></Field>
        <Checkbox required label="학생과 보호자에게 공개한 결과를 회수합니다."/>
        <Proof user={user}/>
        <div className="ui-form__actions"><Button type="submit" variant="danger">결과 공개 회수</Button></div>
      </fieldset></form>
    </Disclosure>}
  </Disclosure>;
}
