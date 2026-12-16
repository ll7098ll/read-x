import React, { useEffect, useRef, useState } from 'react';
import { ArrowUpRight } from 'lucide-react';
import { examApi } from '../../services/examApi';
import { examPath, learningPath, managementPath, teacherReviewPath } from '../../services/examNavigation';
import type { ExamUser } from '../../types/exam';
import { Busy, Button, Card, Chip, Disclosure, Field, Meter, Notice, PageHeader, SearchField, Segmented, Select, Stat, TableWrap, TextInput, type ChipTone } from '../../ui';
import '../../next/account.css';
import {examConditionLabel} from '../../../shared/exam-support.mjs';
import {ExportPurposeFields,exportPurpose} from '../exam/ExportPurpose';
import {TeacherOverview} from './TeacherOverview';
import {FamilyReports} from './FamilyReport';
import '../../ui/charts.css';

type Ratio = { numerator:number;denominator:number;percent:number|null };
const day = (at:number) => new Date(at+9*3600000).toISOString().slice(0,10);
const text = (r?:Ratio) => r?.percent == null ? '—' : `${r.percent}%`;
const count = (r?:Ratio) => !r?.denominator ? '확인할 기록 없음' : `${r.numerator} / ${r.denominator}`;
const examGrade = (r:{gradingVersion?:number; gradingPending?:boolean; metrics:{examAccuracy:Ratio}}) => r.gradingVersion == null ? null :
  `채점 v${r.gradingVersion} · ${r.gradingPending ? '채점 보류' : count(r.metrics.examAccuracy)}`;
const status = { not_started:'시작 전',in_progress:'학습 중',submitted:'제출·검토 대기',reviewed:'교사 검토',published:'보호자 공개',awaiting_release:'아직 공개된 결과 없음' };
const date = (at:number) => new Date(at).toLocaleString('ko-KR',{timeZone:'Asia/Seoul'});
const statusTone: Record<string, ChipTone | undefined> = { in_progress:'action',submitted:'warn',reviewed:'action',published:'ok' };
function Metric({label,value,description}:{label:string;value?:Ratio;description:string}) {
  return <article className="ac-metric"><h3>{label}</h3><strong className="num">{text(value)}</strong><span className="num">{count(value)}</span><details className="ac-basis"><summary>집계 기준</summary><p>{description}</p></details></article>;
}

function recordPath(role: ExamUser['role'], record: any) {
  const base = record.kind === 'lesson' ? learningPath(role) : examPath(role);
  if (record.runId) return base + '/' + encodeURIComponent(record.runId);
  return role === 'student' && record.kind === 'lesson' && record.assignmentId
    ? base + '?assignment=' + encodeURIComponent(record.assignmentId)
    : base;
}

function NextWork({data}:{data:any}) {
  const role = data.user.role;
  if (role === 'parent') {
    const latest = data.records.filter(r => r.status === 'published' && r.sample?.teacherNote)
      .sort((a,b) => (b.publishedAt || b.submittedAt || 0) - (a.publishedAt || a.submittedAt || 0))[0];
    if (!latest) return <Card title="아이의 읽기 기록"><p>이 기간에 선생님이 공개한 피드백이 아직 없습니다.</p></Card>;
    const sample = latest.sample;
    const studentWords = sample.latestReason || sample.writing;
    return <Card className="fr-print-skip" title="가장 최근에 도착한 피드백">
      <p className="ac-eyebrow">{latest.studentName} · {latest.title}</p>
      <div className="ac-pair">
        {studentWords && <div><h3>아이가 쓴 문장</h3>{sample.latestReason && sample.prompt && <p className="ac-quiet">{sample.prompt}</p>}<blockquote>{studentWords}</blockquote></div>}
        <div><h3>선생님의 종합 의견</h3><p>{sample.teacherNote}</p></div>
      </div>
      <a className="ac-cardlink" href={recordPath(role, latest)}>아이의 응답과 함께 보기 <ArrowUpRight size={18} aria-hidden="true"/></a>
    </Card>;
  }
  const teacher = role === 'teacher';
  const list = teacher
    ? data.records.filter(r => r.submittedAt && (r.kind === 'lesson' ? r.reviewedCount < r.questionCount : !r.publishedAt))
    : data.records.filter(r => !r.submittedAt && r.status !== 'awaiting_release')
        .sort((a,b) => Number(b.status === 'in_progress') - Number(a.status === 'in_progress') || a.dueAt - b.dueAt);
  return <Card title={teacher ? '먼저 살펴볼 응답' : '이어서 할 학습'}
    aside={teacher && <a className="ac-cardlink" href={teacherReviewPath}>검토할 기록 전체 <ArrowUpRight size={18} aria-hidden="true"/></a>}>
    {teacher && <p className="ac-quiet">읽기 수업 검토 대기 {data.totals.pendingReview}건</p>}
    {list.length ? <ul className="ac-todo">{list.slice(0,teacher ? 3 : 4).map(r =>
      <li key={r.id}><a href={recordPath(role,r)}>
        {teacher && <small>{r.studentName} · {r.className}</small>}<strong>{r.title}</strong>
        {teacher && r.sample?.latestReason && <span className="ac-todo__preview">{r.sample.latestReason}</span>}
      </a><span>{teacher ? (r.kind === 'lesson' ? '응답 검토' : '결과 확인') : status[r.status] + ' · 기한 ' + date(r.dueAt)}</span></li>)}</ul>
      : <p>{teacher ? '이 기간에 검토할 제출 기록이 없습니다.' : '이 기간에 남은 미제출 과제가 없습니다.'}</p>}
    {!teacher && list.length > 4 && <a className="ac-cardlink" href={learningPath(role)}>배정된 수업 전체 보기</a>}
  </Card>;
}
export function OverviewDashboard({ user }:{user:ExamUser}) {
  const [filters,setFilters]=useState({startDate:day(Date.now()-27*86400000),endDate:day(Date.now()),classId:'',studentId:''});
  const [data,setData]=useState<any>(null),[options,setOptions]=useState<any>({classes:[],students:[]});
  const [error,setError]=useState(''),[busy,setBusy]=useState(false),[refresh,setRefresh]=useState(0),[message,setMessage]=useState('');
  const generation=useRef(0);
  useEffect(()=>{
    const id=++generation.current;setBusy(true);setError('');setData(null);
    void examApi('/overview',filters).then(d=>{if(id===generation.current){setData(d);setOptions({classes:d.classes,students:d.students});}}).catch(e=>{if(id===generation.current)setError(e.message);}).finally(()=>{if(id===generation.current)setBusy(false);});
    return ()=>{generation.current++;};
  },[user.id,filters.startDate,filters.endDate,filters.classId,filters.studentId,refresh]);
  const recent=(days:number)=>({startDate:day(Date.now()-(days-1)*86400000),endDate:day(Date.now())});
  const preset=[7,28,90].find(days=>filters.startDate===recent(days).startDate&&filters.endDate===recent(days).endDate);
  return <div className="ac-stack">
    <PageHeader title={user.role==='student'?`${user.name}님, 오늘도 한 편 읽어 볼까요?`:user.role==='parent'?'우리 아이의 읽기':'수업과 응답 검토'}
      sub={user.role==='teacher'?'살펴볼 응답을 확인하고, 학생에게 필요한 다음 수업을 준비하세요.':user.role==='parent'?'아이가 남긴 생각과 선생님의 피드백을 함께 살펴보세요.':'하던 수업을 이어가고, 선생님의 피드백을 만나 보세요.'}
      aside={<nav aria-label="학습 바로가기" className="ac-toplinks no-print">
        <a className="ui-btn ui-btn--primary" href={learningPath(user.role)}>{user.role==='teacher'?'수업 준비·응답 검토':user.role==='parent'?'아이의 읽기 기록':'나의 읽기 수업'}<ArrowUpRight size={18} aria-hidden="true"/></a>
        <a className="ui-btn ui-btn--secondary" href={examPath(user.role)}>모의고사</a>
        {user.role==='teacher'&&<a className="ui-btn ui-btn--secondary" href={managementPath(user.role)}>반·학생 관리</a>}
      </nav>}/>
    {data && <NextWork data={data}/>}
    <div className="ac-period no-print">
      <div className="ac-period__quick"><span>살펴볼 기간</span>
        <Segmented label="살펴볼 기간" value={preset?String(preset):''} onChange={days=>setFilters({...filters,...recent(Number(days))})}
          options={[7,28,90].map(days=>({value:String(days),label:`최근 ${days===28?'4주':days===90?'3개월':'7일'}`}))}/>
      </div>
      <Disclosure summary="기간·학생 상세 설정" aside={<span className="ac-period__range num">{filters.startDate} ~ {filters.endDate}</span>}>
        <form className="ui-form" onSubmit={e=>{e.preventDefault();setRefresh(v=>v+1);}}>
          <div className="ui-form__row">
            <Field label="배정 시작일"><TextInput type="date" required value={filters.startDate} onChange={e=>setFilters({...filters,startDate:e.target.value})}/></Field>
            <Field label="배정 종료일"><TextInput type="date" required value={filters.endDate} onChange={e=>setFilters({...filters,endDate:e.target.value})}/></Field>
            {user.role==='teacher'&&<Field label="반"><Select value={filters.classId} onChange={e=>setFilters({...filters,classId:e.target.value,studentId:''})}><option value="">담당 범위 전체</option>{options.classes.map(c=><option key={c.id} value={c.id}>{c.name}{c.active?'':' · 종료'}</option>)}</Select></Field>}
            {user.role!=='student'&&<Field label={user.role==='parent'?'자녀':'학생'}><Select value={filters.studentId} onChange={e=>setFilters({...filters,studentId:e.target.value})}><option value="">전체</option>{options.students.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</Select></Field>}
          </div>
          <div className="ui-form__actions"><Button type="submit" variant="secondary" disabled={busy}>새로고침</Button></div>
        </form>
      </Disclosure>
    </div>
    {busy&&<Busy label="기록을 불러오는 중입니다."/>}{error&&<Notice tone="danger">{error}</Notice>}{message&&<Notice className="no-print" tone="ok" role="status">{message}</Notice>}
    {data&&<><OverviewReport data={data} includePriority={false}/><Card className="no-print" title="현재 조회 범위 내보내기"><form className="ui-form" onSubmit={async e=>{e.preventDefault();if(busy)return;const f=new FormData(e.currentTarget),kind=String(f.get('kind'));setBusy(true);setError('');try{const stamp=generation.current;const d=await examApi('/overview/'+kind,{...filters,...exportPurpose(f)});if(stamp!==generation.current)throw Error('조회 조건이 바뀌었습니다. 최신 범위를 확인한 뒤 다시 시도해 주세요.');if(kind==='export'){const url=URL.createObjectURL(new Blob([d.csv],{type:'text/csv;charset=utf-8'}));const a=document.createElement('a');a.href=url;a.download=`ReadX-${data.startDate}-${data.endDate}.csv`;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);setMessage(`${d.records}건의 CSV 전달을 기록했습니다. 파일은 안전하게 보관하세요.`);}else{setData(d);setTimeout(()=>window.print(),100);setMessage('현재 권한으로 인쇄 준비 요청을 기록했습니다.');}}catch(e){setError(e.message);}finally{setBusy(false);}}}><fieldset className="ac-set" disabled={busy}>
      <legend className="sr-only">현재 조회 범위 내보내기</legend>
      <div className="ui-form__row">
        {user.role==='teacher'&&<ExportPurposeFields/>}
        <Field label="형식"><Select name="kind"><option value="export">CSV 파일</option><option value="print">인쇄 / PDF</option></Select></Field>
      </div>
      <p className="ac-quiet">화면의 검색·상태 필터와 별개로 선택한 기간·반·학생의 전체 조회 범위를 사용합니다.</p>
      <div className="ui-form__actions"><Button type="submit" variant="secondary">범위 확인 후 내보내기</Button></div>
    </fieldset></form></Card></>}
  </div>;
}

export function OverviewReport({data:d,includePriority=true}:{data:any;includePriority?:boolean}) {
  const parent=d.user.role==='parent',teacher=d.user.role==='teacher';
  const [query,setQuery]=useState('');
  const [recordFilter,setRecordFilter]=useState('all');
  const visibleRecords=d.records.filter(r=>(`${r.studentName} ${r.className} ${r.title}`.toLowerCase().includes(query.trim().toLowerCase()))&&(recordFilter==='all'||r.status===recordFilter));
  const jump=(id:string)=>document.getElementById(id)?.scrollIntoView({behavior:'auto',block:'start'});
  // 보호자 리포트가 있으면 인쇄(A4)에는 리포트와 조회 기준만 남긴다. 화면에는 아래 기록이 그대로 있다.
  return <div className={'ac-stack'+(parent&&d.family?.length?' fr-has-report':'')}>
    {includePriority && <NextWork data={d}/>}
    <div className="ac-meta"><p>{d.organizationName} · {d.startDate} ~ {d.endDate}</p><details className="ac-basis"><summary>조회 기준 살펴보기</summary><p>{d.scope} · {d.basis}<br/>기준 시각 {date(d.asOf)}</p></details></div>
    <div className="ui-stats">
      <Stat value={`${d.totals.assigned}건`} label="배정"/>
      <Stat value={`${d.totals.readingAssigned}건`} label="읽기 수업"/>
      <Stat value={`${d.totals.examsAssigned}건`} label="모의고사"/>
      {!parent&&<Stat value={`${d.totals.overdue}건`} label="기한이 지난 미제출" tone={d.totals.overdue>0?'warn':undefined}/>}
    </div>
    <nav className="ac-jump no-print" aria-label="리포트 바로가기">
      {teacher&&d.teacher&&<Button variant="soft" size="sm" onClick={()=>jump('overview-teacher')}>반과 학생</Button>}
      {!teacher&&d.family?.length>0&&<Button variant="soft" size="sm" onClick={()=>jump('overview-family')}>{parent?'읽기 리포트':'나의 기록'}</Button>}
      <Button variant="soft" size="sm" onClick={()=>jump('overview-summary')}>배움 요약</Button>
      <Button variant="soft" size="sm" onClick={()=>jump('overview-observations')}>읽기 과정</Button>
      <Button variant="soft" size="sm" onClick={()=>jump('overview-records')}>과제별 기록 <span className="num">{d.records.length}</span></Button>
    </nav>
    {!teacher&&d.family?.length>0&&<div id="overview-family"><FamilyReports family={d.family} role={parent?'parent':'student'}/></div>}
    {teacher&&d.teacher&&<div id="overview-teacher"><TeacherOverview data={d.teacher} records={d.records}/></div>}
    <section id="overview-summary" className="ac-metrics" aria-label="학습 기록 요약">
      <Metric label={parent?'공개된 과제':'과제 제출'} value={parent?d.totals.published:d.totals.completion} description={parent?'공개된 결과 ÷ 기간 안에 배정한 과제':'제출한 과제 ÷ 기간 안에 배정한 과제'}/>
      <Metric label="읽기 첫 선택 답" value={d.totals.firstChoice} description="첫 선택 답 정답 ÷ 선택형 첫 응답. 서술형은 제외합니다."/>
      <Metric label="첫 근거 확인" value={d.totals.firstEvidence} description="필요한 근거를 포함한 첫 응답 ÷ 근거 확인이 가능한 첫 응답"/>
      <Metric label="도움 질문 사용" value={d.totals.hints} description="도움 질문을 사용한 첫 응답 ÷ 확인한 첫 응답. 수업 조건과 함께 봅니다."/>
      <Metric label="교사 설명 확인" value={d.totals.teacherExplanation} description="설명·근거가 적절하다고 검토한 활동 ÷ 교사가 검토한 활동. 미검토는 제외합니다."/>
      {d.totals.examGroups?.length>1
        ? d.totals.examGroups.map(group=><Metric key={group.key} label={examConditionLabel(group.conditions)} value={group.accuracy}
            description={`동일 응시 조건 ${group.count}건의 정답 수 ÷ 채점에 포함된 문항 수.`}/>)
        : <Metric label="모의고사 정답" value={d.totals.examAccuracy}
            description={d.totals.examGroups?.[0]?examConditionLabel(d.totals.examGroups[0].conditions):'공개되고 채점된 문항의 정답 수를 집계합니다.'}/>}
    </section>
    {!d.records.length&&<Notice>이 기간에 배정된 과제가 없습니다. 기간과 조회 범위를 확인해 주세요.</Notice>}
    <Card title="배정 주차별 수행 기록">
      <p className="ac-quiet">각 주에 배정한 과제의 현재 결과입니다. 지문과 도움 조건이 달라 정답률 차이를 실력의 증가·감소로 단정하지 않습니다.</p>
      <TableWrap label="배정 주차별 수행 기록"><table className="ui-table"><thead><tr><th scope="col">배정 주</th><th scope="col">과제</th><th scope="col">{parent?'공개':'제출'}</th><th scope="col">첫 선택 답</th><th scope="col">첫 근거</th><th scope="col">교사 설명 확인</th></tr></thead><tbody>{d.weekly.map(w=><tr key={w.start}><th scope="row" className="num">{w.start} 주</th><td className="num">{w.assigned}건</td><td className="num">{count(parent?w.published:w.completion)}</td><td className="num">{count(w.firstChoice)} · {text(w.firstChoice)}</td><td className="num">{count(w.firstEvidence)} · {text(w.firstEvidence)}</td><td className="num">{count(w.teacherExplanation)}</td></tr>)}</tbody></table></TableWrap>
    </Card>
    <section id="overview-observations" className="ac-two">
      {!(teacher&&d.teacher)&&<Card title="읽기 행동별 관찰">{d.skills.length?<ul className="ac-obs">{d.skills.map(s=><li key={s.id}><h3>{s.title}</h3><p>첫 근거 {count(s.firstEvidence)} · 교사 설명 확인 {count(s.teacherExplanation)}</p>{s.firstEvidence.denominator>0&&<Meter value={s.firstEvidence.numerator} max={s.firstEvidence.denominator} label={`${s.title} 첫 근거 포함 ${count(s.firstEvidence)}`}/>}</li>)}</ul>:<p className="ac-quiet">제출·공개된 읽기 활동이 없습니다.</p>}</Card>}
      <Card title="수업 목표별 관찰"><p className="ac-quiet">실제로 배정한 수업의 목표입니다. 전체 문해력 목표의 달성 판정은 아닙니다.</p>{d.goals.length?<ul className="ac-obs">{d.goals.map(g=><li key={g.id}><h3>{g.title}</h3><p>관찰한 응답 {g.responses}개 · 첫 근거 {count(g.firstEvidence)} · 설명 확인 {count(g.teacherExplanation)}</p></li>)}</ul>:<p className="ac-quiet">관찰한 목표가 없습니다.</p>}</Card>
    </section>
    <Card title="보충 학습과 새 글 확인">
      <p>평가 후 보충 배정 {d.followups.assigned}개 · 보충 확인 활동 완료 {d.followups.completed}개</p>
      <p>새 글에서 선택 답과 교사 근거 검토를 함께 확인한 수행: {count(d.followups.confirmedTransfer)}{d.followups.confirmedTransfer.denominator>0?' · '+text(d.followups.confirmedTransfer):''}</p>
      <p className="ac-quiet">이미 본 글과 교사 검토 전 응답은 새 글 확인 성공으로 집계하지 않습니다.</p>
    </Card>
    {teacher&&<Card title="학생별 수업과 지도"><TableWrap label="학생별 수업과 지도"><table className="ui-table"><thead><tr><th scope="col">학생</th><th scope="col">배정</th><th scope="col">제출</th><th scope="col">검토 대기</th><th scope="col">첫 선택 답</th><th scope="col">첫 근거</th></tr></thead><tbody>{d.byStudent.map(s=><tr key={s.id}><th scope="row">{s.name}</th><td className="num">{s.assigned}</td><td className="num">{count(s.completion)}</td><td className="num">{s.pendingReview}건</td><td className="num">{count(s.firstChoice)}</td><td className="num">{count(s.firstEvidence)}</td></tr>)}</tbody></table></TableWrap></Card>}
    <Card id="overview-records" title="과제별 기록" aside={<Chip><span role="status">{visibleRecords.length}건</span></Chip>}>
      <div className="ac-records__bar no-print">
        <SearchField label="학생 또는 과제 검색" placeholder="학생 이름, 반, 과제 이름 검색" value={query} onChange={setQuery}/>
        <Field label="진행 상태"><Select value={recordFilter} onChange={e=>setRecordFilter(e.target.value)}><option value="all">전체 상태</option>{Object.entries(status).filter(([key])=>d.records.some(r=>r.status===key)).map(([key,label])=><option key={key} value={key}>{label}</option>)}</Select></Field>
      </div>
      {!visibleRecords.length&&<p className="ac-quiet">조건에 맞는 기록이 없습니다. 검색어나 진행 상태를 바꿔 보세요.</p>}
      {!!visibleRecords.length&&<TableWrap label="과제별 기록"><table className="ui-table"><thead><tr><th scope="col">학생·반</th><th scope="col">과제</th><th scope="col">상태</th><th scope="col">기록</th></tr></thead><tbody>{visibleRecords.map(r=><tr key={r.id}><th scope="row">{r.studentName}<small className="ac-line">{r.className}</small></th><td>{r.kind==='lesson'?'읽기 수업':'모의고사'} · {r.title}<small className="ac-line num">{day(r.assignedAt)} 배정</small></td><td><Chip tone={statusTone[r.status]}>{status[r.status]}</Chip>{r.kind==='exam'&&examGrade(r)&&<small className="ac-line">{examGrade(r)}</small>}{r.conditions&&<small className="ac-line">{examConditionLabel(r.conditions)}</small>}</td><td>{r.runId?<a className="ac-tlink" href={recordPath(d.user.role,r)}>답안·피드백 보기</a>:parent?'공개 후 확인':<a className="ac-tlink" href={recordPath(d.user.role,r)}>배정 목록 보기</a>}</td></tr>)}</tbody></table></TableWrap>}
      {visibleRecords.filter(r=>r.sample).map(r=><Disclosure key={r.id} className="ac-sample" summary={<>{r.studentName} · {r.title} · 실제 응답과 의견</>}>{r.sample.prompt&&<><h3>{r.sample.prompt}</h3><p>첫 설명: {r.sample.firstReason}</p>{r.sample.latestReason!==r.sample.firstReason&&<p>고친 설명: {r.sample.latestReason}</p>}<p>내 말로 설명한 글: {r.sample.writing}</p></>}{r.sample.teacherNote&&<p>선생님 의견: {r.sample.teacherNote}</p>}</Disclosure>)}
    </Card>
    {parent&&<p className="ac-policy">공개되지 않은 결과와 수정 중인 교사 의견은 표시하지 않습니다. 공개 회수나 보호자 연결 변경은 다음 조회부터 반영됩니다.</p>}
  </div>;
}
