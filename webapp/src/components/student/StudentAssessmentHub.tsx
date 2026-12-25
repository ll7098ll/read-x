import { ExamEntryCard } from "../exam/ExamEntryCard";
import React, { useEffect, useState } from 'react';
import { ArrowLeft, ArrowRight, BookOpen, Check, CheckCircle2, Clock3, Compass, Download, Flag, History, ListChecks, Target, X } from 'lucide-react';
import { Button, Card, Chip, Dialog, Disclosure, EmptyState, Field, Meter, Notice, PageHeader, Segmented, Select, Stat, Tabs, TextInput, useImmersive } from '../../ui';
import { SceneShelf } from '../../ui/art';
import { miniExamForms, miniGoals, transferChecks } from '../../data/miniExams';
import { goalProgress, kstDay, miniHistory, miniItems, miniScore, transferSuccess } from '../../services/miniExam';
import { useStudentAssessment, useAssessmentStorageStatus } from '../../store/useStudentAssessment';
import { useCoursewareStore } from '../../store/useCoursewareStore';
import { LearningEvidenceReport } from '../common/LearningEvidenceReport';
import type { AssessmentView, MiniExamAttempt, MiniGrade, MiniQuestion } from '../../types/miniExam';
import '../../next/assessment.css';

/**
 * 학생 평가(초5·6 미니 모의고사) 화면. 채점, 시간, 저장, 목표 판정은 services/miniExam과 useStudentAssessment를 그대로 쓰고
 * 여기서는 보여 주는 방식만 정한다.
 */

const views: [AssessmentView, string][] = [['overview', '한눈에 보기'], ['exams', '미니 모의고사'], ['report', '결과 살펴보기'], ['goals', '나의 목표'], ['history', '지난 기록']];
const goalName = (key: string) => miniGoals.find(g => g.key === key)?.title || key;
const dateText = (at: number) => new Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul', month: 'long', day: 'numeric', hour: '2-digit', minute: '2-digit' }).format(at);
const dayText = (day: string) => `${Number(day.slice(5, 7))}월 ${Number(day.slice(8))}일`;
const clockText = (seconds: number) => `${Math.floor(Math.max(0, seconds) / 60).toString().padStart(2, '0')}:${Math.floor(Math.max(0, seconds) % 60).toString().padStart(2, '0')}`;
const finished = (attempts: MiniExamAttempt[], grade: MiniGrade) => attempts.filter(a => a.form.grade === grade && a.status !== 'in_progress').sort((a, b) => b.submittedAt! - a.submittedAt!);
const outcomeChip = (outcome: 'correct' | 'wrong' | 'unanswered') =>
  <Chip tone={outcome === 'correct' ? 'ok' : outcome === 'wrong' ? 'warn' : undefined}>{outcome === 'correct' ? '정답' : outcome === 'wrong' ? '오답' : '미응답'}</Chip>;

/* 카드 안의 작은 빈 자리 */
function None({ title, children }: { title: string; children: React.ReactNode }) {
  return <p className="ui-empty-note"><b>{title}</b>{children}</p>;
}
/** 읽기 출발점 확인(학년 첫 진단)으로 가는 줄. 평가 첫 화면과 혼자 풀어 보기 안내에서 함께 쓴다. */
export function StartCheckLink() {
  return <a className="as-linkrow" href="#/student/assessment/start">
    <span className="as-linkrow__icon" aria-hidden="true"><Compass size={22}/></span>
    <span className="as-linkrow__text"><b>읽기 출발점 확인</b><small>짧은 글 몇 편으로 지금 나에게 맞는 읽기 단계를 찾아요.</small></span>
    <ArrowRight size={20} aria-hidden="true"/>
  </a>;
}
function SkillBars({ attempt }: { attempt: MiniExamAttempt }) {
  return <ul className="as-bars">{miniScore(attempt).skills.map(s => <li key={s.skill}>
    <p><b>{s.skill}</b><span className="num">{s.total ? `${s.correct}/${s.total} · ${s.percent}%` : '출제되지 않음'}</span></p>
    <Meter value={s.correct} max={s.total} label={`${s.skill}: ${s.total}문항 중 ${s.correct}문항 정답`}/>
  </li>)}</ul>;
}

export function AssessmentEntryCards({ grade }: { grade: number }) {
  const { attempts, checks, remediations, setView } = useStudentAssessment();
  const { setStudentMode } = useCoursewareStore();
  const g: MiniGrade = grade === 6 ? 6 : 5;
  const latest = finished(attempts, g)[0];
  const achieved = miniGoals.filter(goal => goalProgress(goal.key, g, attempts, checks, remediations, Date.now()).achieved).length;
  const open = (view: AssessmentView) => { setView(view); setStudentMode('assessment'); };
  return <section className="as-entry" aria-label="미니 모의고사와 나의 성장">
    <header className="as-entry__head"><h2 className="ui-section-title">짧게 연습하고, 나의 기록을 살펴요</h2><Button variant="ghost" onClick={() => open('overview')}>개인 연습 기록 <ArrowRight size={18}/></Button></header>
    <div className="as-entry__grid">
      <button type="button" className="as-entry__card" data-main="" onClick={() => open('exams')}><BookOpen size={24} aria-hidden="true"/><span>초5·6 독서</span><strong>미니 모의고사</strong><small>3개 지문 · 12문항 · 25분</small></button>
      <button type="button" className="as-entry__card" onClick={() => open('report')}><ListChecks size={24} aria-hidden="true"/><span>최근 결과</span><strong>{latest ? `12문항 중 ${miniScore(latest).correct}문항 정답` : '첫 기록을 기다려요'}</strong><small>{latest ? `${g}학년 · 100점으로 바꾸면 ${miniScore(latest).percent}점` : '문제를 풀면 분석이 시작돼요'}</small></button>
      <button type="button" className="as-entry__card" onClick={() => open('goals')}><Target size={24} aria-hidden="true"/><span>현재 목표</span><strong>{achieved} / 3개 기준 충족</strong><small>비교 · 조건과 결과 · 자료 판단</small></button>
    </div>
  </section>;
}

/** 초1~4 학생 평가 화면: 보관된 구형 CBT 대신 학년별 문해력 모의고사(초1~6)와 출발점 확인으로 안내한다. */
export function ElementaryAssessmentHub({ grade }: { grade: number }) {
  return <>
    <PageHeader title="평가" sub={`초등 ${grade}학년 문해력 모의고사와 읽기 출발점 확인으로 지금의 읽기 힘을 살펴봐요.`} />
    <ExamEntryCard role="student" />
    <StartCheckLink />
    <Notice tone="sample">
      초등 1~4학년 정식 문해력 모의고사(학년별 2회차)와 시작 진단은 위 ‘나의 모의고사’ 화면에서 진행해요. 5~6학년용 독서 미니 모의고사는 학년을 5·6학년으로 바꾸면 체험할 수 있어요.
    </Notice>
  </>;
}

export function StudentAssessmentHub() {
  const store = useStudentAssessment();
  const { activeGradeIdx, setActiveGradeIdx } = useCoursewareStore();
  const grade: MiniGrade = activeGradeIdx === 5 ? 6 : 5;
  const error = useAssessmentStorageStatus(s => s.error);
  const [start, setStart] = useState(''), [end, setEnd] = useState('');
  useEffect(() => { store.expire(); const timer = setInterval(() => useStudentAssessment.getState().expire(), 1000); return () => clearInterval(timer); }, []);
  const screen = store.screen;
  const screenId = 'id' in screen ? screen.id : '';
  useEffect(() => { const main = document.getElementById('main-content'); main?.scrollIntoView({ block: 'start' }); main?.scrollTo?.({ top: 0 }); }, [screen.kind, screenId, store.view]);
  const currentAttempt = 'id' in screen ? store.attempts.find(a => a.id === screen.id) : undefined;
  const filtered = finished(store.attempts, grade).filter(a => (!start || kstDay(a.submittedAt!) >= start) && (!end || kstDay(a.submittedAt!) <= end));
  const badRange = !!(start && end && start > end);
  const exportRecords = () => {
    const blob = new Blob([JSON.stringify({ schemaVersion: 1, exportedAt: new Date().toISOString(), scope: 'local-practice', attempts: store.attempts, remediations: store.remediations, checks: store.checks }, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob), a = document.createElement('a'); a.href = url; a.download = `ReadX_개인학습기록_${kstDay(Date.now())}.json`; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  const back = () => store.setView(screen.kind === 'exam' ? 'exams' : screen.kind === 'result' ? 'report' : 'goals');
  const taking = (screen.kind === 'exam' || screen.kind === 'result') && currentAttempt?.status === 'in_progress';
  return <>
    {error && <Notice tone="danger" action={<Button variant="secondary" onClick={exportRecords}>기록 내보내기</Button>}>{error}</Notice>}
    {screen.kind !== 'dashboard' ? <>
      {!taking && <div className="as-back"><Button variant="ghost" onClick={back}><ArrowLeft size={18}/> 평가로 돌아가기</Button></div>}
      {(screen.kind === 'exam' || screen.kind === 'result') && currentAttempt && (currentAttempt.status === 'in_progress' ? <MiniExamPlayer attempt={currentAttempt} onExit={back}/> : <MiniExamResult attempt={currentAttempt}/>)}
      {screen.kind === 'remediation' && <RemediationPlayer id={screen.id}/>}
      {screen.kind === 'transfer' && <TransferPlayer id={screen.id}/>}
      {['exam', 'result'].includes(screen.kind) && !currentAttempt && <EmptyState art={<SceneShelf/>} title="응시 기록을 찾을 수 없어요">평가 화면에서 시험을 골라 주세요.</EmptyState>}
    </> : <>
      <PageHeader title="평가" sub="짧은 모의고사를 풀고, 내 답에서 다음에 읽을 것을 찾아요."
        aside={<Segmented label="모의고사 학년" value={String(grade)} onChange={v => setActiveGradeIdx(Number(v) - 1)} options={[{ value: '5', label: '5학년' }, { value: '6', label: '6학년' }]}/>}/>
      <Tabs label="평가 보기" value={store.view} onChange={store.setView} options={views.map(([value, label]) => ({ value, label }))}/>
      {['overview', 'report', 'history'].includes(store.view) && <div className="as-range">
        <Field label="시작일"><TextInput type="date" value={start} onChange={e => setStart(e.target.value)}/></Field>
        <Field label="종료일"><TextInput type="date" value={end} onChange={e => setEnd(e.target.value)}/></Field>
        <Button variant="soft" onClick={() => { setStart(`${kstDay(Date.now()).slice(0, 7)}-01`); setEnd(kstDay(Date.now())); }}>이번 달</Button>
        <Button variant="ghost" onClick={() => { setStart(''); setEnd(''); }}>전체 기간</Button>
      </div>}
      {badRange && <Notice tone="danger">종료일은 시작일 이후로 선택해 주세요.</Notice>}
      {store.view === 'overview' && <Overview grade={grade} attempts={badRange ? [] : filtered}/>}
      {store.view === 'exams' && <ExamList grade={grade}/>}
      {store.view === 'report' && <GrowthReport grade={grade} attempts={badRange ? [] : filtered}/>}
      {store.view === 'goals' && <GoalCards grade={grade}/>}
      {store.view === 'history' && <HistoryPanel grade={grade} start={start} end={end} badRange={badRange}/>}
      {store.view === 'overview' && <StartCheckLink/>}
      {['overview', 'exams'].includes(store.view) && <ExamEntryCard role="student"/>}
      <Notice tone="sample" action={<Button variant="ghost" onClick={exportRecords}><Download size={18}/> 내 학습 기록 내보내기</Button>}>
        개인 연습이에요. 기록은 이 브라우저에 저장돼요. 시범 문항으로 독서 수행을 확인하며, 교사 콘텐츠 검수 전입니다.
      </Notice>
    </>}
  </>;
}

function ExamList({ grade }: { grade: MiniGrade }) {
  const { attempts, start, open } = useStudentAssessment();
  const form = miniExamForms.find(f => f.grade === grade)!;
  const pending = attempts.find(a => a.form.grade === grade && a.status === 'in_progress');
  const count = finished(attempts, grade).length;
  return <Card className="as-intro">
    <Chip tone="action">독서 · 개인 연습</Chip>
    <h2 className="as-intro__title">{form.title}</h2>
    <p className="as-quiet">글의 단서를 찾고, 관계를 연결하고, 자료에 맞게 판단해 보세요.</p>
    <ul className="as-spec"><li><BookOpen size={18} aria-hidden="true"/> 지문 3개</li><li><ListChecks size={18} aria-hidden="true"/> 5지선다 12문항</li><li><Clock3 size={18} aria-hidden="true"/> 25분</li></ul>
    <ul className="as-topics">{form.passages.map(p => <li key={p.id}><small>{p.subject}</small><b>{p.title}</b><span>{p.questions.length}문항</span></li>)}</ul>
    <ul className="as-rules"><li>시험을 시작하면 시간이 흐르고, 다시 열어도 남은 시간부터 이어져요.</li><li>선택한 답과 다시 볼 문항은 이 기기에 자동 저장돼요.</li><li>제출하거나 시간이 끝나면 답이 잠기고 해설을 볼 수 있어요.</li>{count > 0 && <li>같은 시험을 다시 풀면 재응시로 기록돼요. 이미 본 글은 새로운 목표 확인 근거에 더하지 않아요.</li>}</ul>
    <Button size="lg" onClick={() => pending ? open({ kind: 'exam', id: pending.id }) : start(grade)}>{pending ? '이어서 풀기' : count ? '같은 시험 다시 풀기' : '미니 모의고사 시작'} <ArrowRight size={20}/></Button>
  </Card>;
}

function Overview({ grade, attempts }: { grade: MiniGrade; attempts: MiniExamAttempt[] }) {
  const { checks, remediations, attempts: all, setView, open, start } = useStudentAssessment();
  const latest = attempts[0];
  const active = all.find(a => a.form.grade === grade && a.status === 'in_progress');
  const progress = miniGoals.map(g => goalProgress(g.key, grade, all, checks, remediations, Date.now()));
  const history = miniHistory(all, remediations, checks, grade);
  return <>
    {active && <Notice tone="info" icon={<Clock3 size={20}/>} title="풀고 있는 미니 모의고사가 있어요" action={<Button onClick={() => open({ kind: 'exam', id: active.id })}>이어서 풀기</Button>}>{active.form.title} · {Object.keys(active.answers).length}/12 응답</Notice>}
    <div className="as-summary">
      <Card title="최근 미니 모의고사">
        {latest ? <p className="as-big num">{miniScore(latest).correct}<small> / {miniScore(latest).total}문항 정답</small></p> : <p className="as-big" data-empty="">아직 푼 시험이 없어요</p>}
        <p className="as-quiet">{latest ? `100점으로 바꾸면 ${miniScore(latest).percent}점 · ${dateText(latest.submittedAt!)}` : '첫 응시 후 내 강점과 다음 목표를 확인해요.'}</p>
        <Button variant={latest || active ? 'soft' : 'primary'} onClick={() => latest ? open({ kind: 'result', id: latest.id }) : start(grade)}>{latest ? '결과와 해설 보기' : '첫 시험 시작'} <ArrowRight size={18}/></Button>
      </Card>
      <Card title="현재 목표 · 전체 누적">
        <p className="as-big num">{progress.filter(g => g.achieved).length}<small> / 3개</small></p>
        <p className="as-quiet">선택형 수행 확인 기준 충족</p>
        <Button variant="soft" onClick={() => setView('goals')}><Target size={18}/> 근거와 남은 확인 보기</Button>
      </Card>
      <Card title="학습이력 · 전체 누적">
        <p className="as-big num">{history.length}<small>건</small></p>
        <p className="as-quiet">응시 · 보충학습 · 새 글 확인</p>
        <Button variant="soft" onClick={() => setView('history')}><History size={18}/> 내 기록 살펴보기</Button>
      </Card>
    </div>
    <ReviewQueue grade={grade}/>
    <div className="as-two">
      <Card>
        <header className="as-cardhead"><h2 className="ui-section-title">사고 수준별 수행</h2><Button variant="ghost" onClick={() => setView('report')}>자세히 <ArrowRight size={18}/></Button></header>
        {latest ? <><p className="as-quiet">최근 시험 · 정답 수 / 출제 문항 수</p><SkillBars attempt={latest}/></> : <None title="어떤 문제에 강할까요?">시험을 제출하면 실제 응답으로 분석해요.</None>}
      </Card>
      <Card><header className="as-cardhead"><h2 className="ui-section-title">최근 회차 기록</h2></header><AttemptChart attempts={attempts}/></Card>
    </div>
    <Card>
      <header className="as-cardhead"><h2 className="ui-section-title">현재 목표와 다음 한 걸음</h2><Button variant="ghost" onClick={() => setView('goals')}>전체 목표 <ArrowRight size={18}/></Button></header>
      <GoalCards grade={grade} compact/>
    </Card>
  </>;
}

/** 미니 모의고사 응시 화면. 응시하는 동안 메뉴를 숨긴다. onExit를 주면 맨 위에 나가기를 둔다(시간은 계속 흐른다). */
export function MiniExamPlayer({ attempt, onExit }: { attempt: MiniExamAttempt; onExit?: () => void }) {
  const { answer, flag, submit, activePassage, setPassage } = useStudentAssessment();
  const [now, setNow] = useState(Date.now()), [confirm, setConfirm] = useState(false), [large, setLarge] = useState(false);
  const [mobilePane, setMobilePane] = useState<'reading' | 'questions'>('reading');
  useEffect(() => { const timer = setInterval(() => { setNow(Date.now()); useStudentAssessment.getState().expire(); }, 1000); return () => clearInterval(timer); }, []);
  useImmersive(true);
  const items = miniItems(attempt.form), pIndex = Math.min(activePassage, attempt.form.passages.length - 1), passage = attempt.form.passages[pIndex];
  const remaining = Math.max(0, Math.ceil((attempt.deadlineAt - now) / 1000));
  const answered = Object.keys(attempt.answers).length;
  const jump = (index: number, id?: string) => { setPassage(index); setMobilePane(id ? 'questions' : 'reading'); requestAnimationFrame(() => (id ? document.getElementById(`mini-${id}`) : document.querySelector('.as-exam'))?.scrollIntoView({ block: 'start', behavior: 'smooth' })); };
  return <div className="as-exam" data-large={large || undefined}>
    <header className="as-exam__bar"><div className="as-exam__barin">
      <div className="as-exam__id">
        {onExit && <Button variant="ghost" onClick={onExit}><X size={20}/> 나가기</Button>}
        <div><h1>{attempt.form.title}</h1><p>초{attempt.form.grade} · 독서 미니</p></div>
      </div>
      <div className="as-exam__tools">
        <strong className="as-exam__time num" role="timer" aria-label="남은 시간"><Clock3 size={18} aria-hidden="true"/>{clockText(remaining)}</strong>
        <span className="as-exam__count num">{answered}/{items.length} 응답</span>
        <Button variant="ghost" aria-pressed={large} onClick={() => setLarge(!large)}>큰 글자</Button>
        <Button variant="secondary" onClick={() => setConfirm(true)}>답안 제출</Button>
      </div>
      <Meter value={answered} max={items.length} label={`응답한 문항 ${answered}/${items.length}`}/>
    </div></header>
    <p className="as-exam__save"><CheckCircle2 size={16} aria-hidden="true"/> 답안은 선택할 때마다 기기에 저장돼요. 시험이 끝나면 해설이 열려요.{onExit && ' 나가도 시간은 계속 흘러요.'}</p>
    <Dialog open={confirm} onClose={() => setConfirm(false)} title="답안을 제출할까요?"
      footer={<><Button variant="secondary" onClick={() => setConfirm(false)}>계속 풀기</Button><Button onClick={() => submit(attempt.id)}>제출 확정</Button></>}>
      <p>{items.length - answered ? `아직 답하지 않은 문제가 ${items.length - answered}개 있어요. 미응답은 0점으로 기록돼요.` : '모든 문항에 답했어요.'} 제출 후에는 답을 바꿀 수 없어요.</p>
    </Dialog>
    <Tabs label="지문 선택" value={String(pIndex)} onChange={v => jump(Number(v))} options={attempt.form.passages.map((p, i) => ({ value: String(i), label: `${i + 1}. ${p.title}` }))}/>
    <div className="as-exam__switch"><Segmented label="지문과 문제 전환" value={mobilePane} onChange={setMobilePane} options={[{ value: 'reading', label: '지문 보기' }, { value: 'questions', label: '문제 풀기' }]}/></div>
    <div className="as-cols" data-pane={mobilePane}>
      <article className="as-passage">
        <p className="as-passage__meta">지문 {pIndex + 1} / {attempt.form.passages.length}</p>
        <h2>{passage.title}</h2>
        {passage.paragraphs.map((p, i) => <p className="as-para" key={p.id}><span className="as-para__no num">{i + 1}</span><span>{p.text}</span></p>)}
        <div className="as-passage__next"><Button variant="soft" block onClick={() => { setMobilePane('questions'); requestAnimationFrame(() => document.querySelector('.as-exam__switch')?.scrollIntoView({ block: 'start' })); }}>이 지문 문제 풀기 <ArrowRight size={18}/></Button></div>
      </article>
      <div className="as-questions">
        <nav className="as-omr" aria-label="답안 현황">{items.map(({ question: q, passage: p }, i) => <button type="button" key={q.id} aria-label={`${i + 1}번 · ${attempt.answers[q.id] === undefined ? '미응답' : `${attempt.answers[q.id] + 1}번 선택`}${attempt.flagged.includes(q.id) ? ' · 다시 볼 문항' : ''}`} data-answered={attempt.answers[q.id] !== undefined} data-here={p === passage || undefined} onClick={() => jump(attempt.form.passages.indexOf(p), q.id)}>{i + 1}{attempt.flagged.includes(q.id) && <Flag size={12} aria-hidden="true"/>}</button>)}</nav>
        {passage.questions.map(q => <article id={`mini-${q.id}`} className="as-q" key={q.id}>
          <div className="as-q__top"><span>문항 {items.findIndex(i => i.question.id === q.id) + 1}</span><Button variant="ghost" aria-pressed={attempt.flagged.includes(q.id)} onClick={() => flag(attempt.id, q.id)}><Flag size={18}/>{attempt.flagged.includes(q.id) ? '표시됨' : '다시 보기'}</Button></div>
          <QuestionChoices question={q} selected={attempt.answers[q.id] ?? null} onChange={choice => answer(attempt.id, q.id, choice)} name={`${attempt.id}-${q.id}`}/>
        </article>)}
        <div className="as-exam__nav"><Button variant="secondary" disabled={pIndex === 0} onClick={() => jump(pIndex - 1)}>이전 지문</Button>{pIndex < attempt.form.passages.length - 1 ? <Button onClick={() => jump(pIndex + 1)}>다음 지문 <ArrowRight size={18}/></Button> : <Button onClick={() => setConfirm(true)}>답안 제출</Button>}</div>
      </div>
    </div>
  </div>;
}

function QuestionChoices({ question, selected, onChange, name, disabled = false }: { question: MiniQuestion; selected: number | null; onChange: (choice: number) => void; name: string; disabled?: boolean }) {
  return <fieldset className="as-choices" disabled={disabled}>
    <legend>{question.prompt}</legend>
    {question.scenario && <div className="as-scenario"><b>보기</b><p>{question.scenario}</p></div>}
    <div className="ui-options">{question.options.map((option, i) => <label key={i} className="ui-option" data-on={selected === i || undefined}>
      <input className="sr-only" type="radio" name={name} value={i} checked={selected === i} onChange={() => onChange(i)}/>
      <span className="ui-option__no num" aria-hidden="true">{i + 1}</span><span className="ui-option__text">{option}</span>
    </label>)}</div>
  </fieldset>;
}

export function MiniExamResult({ attempt }: { attempt: MiniExamAttempt }) {
  const score = miniScore(attempt), { beginRemediation, setView } = useStudentAssessment();
  return <>
    <PageHeader title="이번 읽기의 결과를 확인해요" sub={`${attempt.form.title} · ${dateText(attempt.submittedAt ?? attempt.startedAt)}${attempt.status === 'auto_submitted' ? ' · 시간 종료 제출' : ''}`}
      aside={<Button variant="secondary" onClick={() => setView('goals')}><Target size={18}/> 목표 현황</Button>}/>
    <div className="ui-stats">
      <Stat value={`${score.correct}/${score.total}`} label="정답" hint={`100점 환산 ${score.percent}점 · 문항당 1점`}/>
      <Stat value={`${score.wrong}개`} label="오답"/>
      <Stat value={`${score.unanswered}개`} label="미응답"/>
      <Stat value={clockText(score.elapsedSec)} label="경과 시간"/>
    </div>
    <p className="as-quiet">{attempt.freshFamilies.length ? '처음 응시한 글의 결과를 목표 확인 근거로 연결했어요.' : '이미 본 글의 재응시예요. 점수는 이력에 남고 새로운 독립 수행 증거에는 더하지 않아요.'} 해설을 읽은 뒤의 복습은 최초 성적을 바꾸지 않아요.</p>
    <ReviewQueue grade={attempt.form.grade} attempt={attempt}/>
    <div className="as-two">
      <Card><h2 className="ui-section-title">사고 수준별 수행</h2><SkillBars attempt={attempt}/></Card>
      <Card><h2 className="ui-section-title">지문별 정답 수</h2>
        <ul className="as-bars">{attempt.form.passages.map(p => { const rows = score.results.filter(r => r.passage.id === p.id), right = rows.filter(r => r.outcome === 'correct').length; return <li key={p.id}><p><b>{p.title}</b><span className="num">{right}/{rows.length}</span></p><Meter value={right} max={rows.length} label={`${p.title}: ${rows.length}문항 중 ${right}문항 정답`}/></li>; })}</ul>
        <p className="as-quiet">이번 미니판은 독서만 다뤄요. 문학·언어와 매체 성적은 산출하지 않아요.</p>
      </Card>
    </div>
    <Card><h2 className="ui-section-title">문항별 결과와 해설</h2>
      <div className="as-items">{score.results.map((r, index) => <Disclosure key={r.question.id}
        summary={<span className="as-item__sum">{outcomeChip(r.outcome)}<span>{index + 1}. {r.question.prompt}<small>{goalName(r.question.goal)} · {r.question.skill}</small></span></span>}
        aside={<b className="as-item__ans num">{r.choice === null ? '—' : `${r.choice + 1}번`} / 정답 {r.question.answer + 1}번</b>}>
        <div className="as-explain">
          <p>{r.question.explanation}</p>
          <p className="as-quiet num">내가 고른 답 {r.choice === null ? '없음' : `${r.choice + 1}번`} · 정답 {r.question.answer + 1}번</p>
          <h3>본문 근거</h3>{r.passage.paragraphs.filter(p => r.question.evidence.includes(p.id)).map(p => <blockquote className="as-quote" key={p.id}>{p.text}</blockquote>)}
          <h3>선지를 하나씩 확인해요</h3><ol>{r.question.options.map((option, i) => <li key={i} data-answer={i === r.question.answer || undefined}><strong>{i + 1}. {option}</strong><p>{r.question.optionReasons[i]}</p></li>)}</ol>
          <Button variant="soft" onClick={() => beginRemediation(attempt.id, r.question.id)}>이 문항 보충학습 <ArrowRight size={18}/></Button>
        </div>
      </Disclosure>)}</div>
    </Card>
  </>;
}

function AttemptChart({ attempts }: { attempts: MiniExamAttempt[] }) {
  if (!attempts.length) return <None title="첫 회차 기록을 기다려요">시험을 제출하면 회차별 결과를 살펴볼 수 있어요.</None>;
  const last = attempts.slice(0, 6).reverse();
  return <>
    <ol className="as-bars" aria-label="최근 응시 점수, 100점 만점">{last.map(a => { const s = miniScore(a); return <li key={a.id}>
      <p><b>{dayText(kstDay(a.submittedAt!))}</b><Chip>{a.freshFamilies.length ? '첫 응시' : '재응시'}</Chip><span className="num">{s.correct}/{s.total} · {s.percent}점</span></p>
      <Meter value={s.correct} max={s.total} label={`${dayText(kstDay(a.submittedAt!))} 응시: 100점 만점에 ${s.percent}점`}/>
    </li>; })}</ol>
    <p className="as-quiet">각 점수는 해당 응시의 기록이에요. 재응시와 시험지 난도의 차이를 실력 상승으로 계산하지 않아요.</p>
  </>;
}
function GrowthReport({ grade, attempts }: { grade: MiniGrade; attempts: MiniExamAttempt[] }) {
  const [id, setId] = useState('');
  const { open } = useStudentAssessment();
  const selected = attempts.find(a => a.id === id) || attempts[0];
  if (!selected) return <EmptyState art={<SceneShelf/>} title="선택한 기간에 제출한 시험이 없어요" action={<Button variant="soft" onClick={() => useStudentAssessment.getState().setView('exams')}>모의고사 살펴보기</Button>}>초{grade} 시험을 제출하거나 기간을 넓혀 보세요.</EmptyState>;
  const score = miniScore(selected);
  return <>
    <Card>
      <header className="as-cardhead"><h2 className="ui-section-title">응시별 결과</h2>
        <Field label="살펴볼 응시"><Select value={selected.id} onChange={e => setId(e.target.value)}>{attempts.map(a => <option value={a.id} key={a.id}>{dateText(a.submittedAt!)} · {miniScore(a).percent}점{a.freshFamilies.length ? '' : ' · 재응시'}</option>)}</Select></Field>
      </header>
      <p className="as-big num">{score.correct}<small> / {score.total}문항 정답 · 100점으로 바꾸면 {score.percent}점</small></p>
      <p className="as-quiet">오답 {score.wrong} · 미응답 {score.unanswered} · {selected.form.title}</p>
      <div className="as-actions"><Button onClick={() => open({ kind: 'result', id: selected.id })}>문항별 결과와 해설 <ArrowRight size={18}/></Button></div>
      <SkillBars attempt={selected}/>
    </Card>
    <ReviewQueue grade={grade} attempt={selected}/>
    <Card><h2 className="ui-section-title">최근 회차 기록</h2><AttemptChart attempts={attempts}/></Card>
  </>;
}

function GoalCards({ grade, compact = false }: { grade: MiniGrade; compact?: boolean }) {
  const { attempts, checks, remediations, beginCheck } = useStudentAssessment();
  const labels = { unobserved: '아직 확인하지 않았어요', collecting: '혼자 수행한 증거를 모으고 있어요', independent: '혼자 수행 기준을 충족했어요', transfer: '새 글에도 적용했어요', maintained: '시간이 지나도 할 수 있어요' };
  return <div className="as-goals">
    {!compact && <div><h2 className="ui-section-title">이번 학습의 목표 3개</h2><p className="as-quiet">전체 누적 · 선택형 독서 수행 기준으로 확인해요.</p></div>}
    <ul className="as-goals__grid">{miniGoals.map(goal => {
      const p = goalProgress(goal.key, grade, attempts, checks, remediations, Date.now());
      const bank = transferChecks.filter(c => c.grade === grade && c.goal === goal.key);
      const next = bank.find(c => !checks.some(a => a.check.id === c.id)) || bank.find(c => checks.some(a => a.check.id === c.id && !a.submittedAt));
      const hasExam = finished(attempts, grade).length > 0;
      return <li key={goal.key} className="as-goal" data-achieved={p.achieved || undefined}>
        <div className="as-goal__top"><span className="as-goal__icon" aria-hidden="true">{p.achieved ? <CheckCircle2 size={22}/> : <Target size={22}/>}</span><div><h3>{goal.title}</h3><p className="as-goal__state">{p.state === 'unobserved' && p.guided ? '도움받아 연습하고 있어요' : labels[p.state]}</p></div></div>
        {p.needsRecheck && <Chip tone="warn">최근 재확인 필요</Chip>}
        {!compact && <p className="as-quiet">{goal.criterion}</p>}
        {!compact && <dl className="as-facts"><div><dt>독립 확인 성공</dt><dd>{p.success}/{p.total}건</dd></div><div><dt>최근 확인 성공</dt><dd>{p.recentSuccess}/{p.recentTotal}건</dd></div><div><dt>최근 글 계열</dt><dd>{p.families}/3개</dd></div><div><dt>새 글 적용 성공</dt><dd>{p.transferFamilies}/2개</dd></div><div><dt>보충학습 완료</dt><dd>{p.guided}건</dd></div></dl>}
        <Meter value={Math.min(p.families, 3)} max={3} label={`목표 확인 진행: ${Math.min(p.families, 3)}/3개 글 계열`}/>
        <p className="as-goal__next">{!hasExam ? '미니 모의고사에서 첫 증거를 남겨요.' : next ? '다른 소재의 글에서 답과 근거를 함께 확인해요.' : '준비된 새 글 2편의 확인이 끝났어요. 기록을 살펴보세요.'}</p>
        {!hasExam ? <Button variant="soft" onClick={() => useStudentAssessment.getState().setView('exams')}>첫 확인 시작</Button> : next ? <Button variant="soft" onClick={() => beginCheck(next.id)}>{checks.some(a => a.check.id === next.id) ? '새 글 확인 이어서' : '새 글로 확인하기'} <ArrowRight size={18}/></Button> : <Button variant="ghost" onClick={() => { const c = checks.find(c => c.check.id === bank[0].id); if (c) useStudentAssessment.getState().open({ kind: 'transfer', id: c.id }); }}>확인 기록 보기 <ArrowRight size={18}/></Button>}
        {!compact && <Disclosure summary="확인 기준과 증거 보기"><p>최근 28일의 서로 다른 글 계열 3개·세션 2회에서 5건 이상 확인하고, 최근 5건 중 4건 이상 성공하며 마지막 확인도 성공하면 독립 수행 기준을 충족해요.</p><p>새 글 2편에서 답과 근거까지 성공하면 적용을 확인해요. 이 기준은 개인 연습용이며 설명·쓰기 능력과는 별도로 봐요.</p>{p.evidence.length ? <ul>{p.evidence.map(e => <li key={e.id}>{dateText(e.at)} · {e.transfer ? '새 글' : '모의고사'} · {e.success ? '성공' : '추가 확인'}</li>)}</ul> : <p>아직 유효한 첫 응답이 없어요.</p>}</Disclosure>}
      </li>;
    })}</ul>
    {!compact && <p className="as-quiet">기준을 충족한 기록은 한 번의 실수로 지우지 않아요. 도움을 받은 복습과 이미 본 글은 새 독립 수행 증거에 합치지 않아요. 장기 유지와 교사 설명 평가는 추가 확인이 필요해요.</p>}
  </div>;
}

function ReviewQueue({ grade, attempt }: { grade: MiniGrade; attempt?: MiniExamAttempt }) {
  const { attempts, remediations, beginRemediation, setView } = useStudentAssessment();
  const latest = attempt || finished(attempts, grade)[0];
  if (!latest) return null;
  const rows = miniScore(latest).results.filter(r => r.outcome !== 'correct');
  return <Card>
    <header className="as-cardhead"><h2 className="ui-section-title">결과에서 이어지는 보충학습</h2><Chip>선택한 시험 기준</Chip></header>
    {rows.length ? <ul className="as-list">{rows.map(r => { const review = remediations.find(a => a.attemptId === latest.id && a.questionId === r.question.id); return <li key={r.question.id}>
      {outcomeChip(r.outcome)}
      <div className="as-list__text"><b>{goalName(r.question.goal)}</b><span>{r.passage.title} · {r.question.prompt}</span><small>{review?.completedAt ? '보충학습 완료 · 새 글에서 확인해 보세요' : '단서 찾기 → 관계 연결 → 조건 점검'}</small></div>
      <Button variant="soft" onClick={() => beginRemediation(latest.id, r.question.id)}>{review?.completedAt ? '복습 기록' : review ? '이어서 복습' : '보충학습'}</Button>
    </li>; })}</ul>
      : <Notice tone="ok" icon={<CheckCircle2 size={20}/>} action={<Button variant="soft" onClick={() => setView('goals')}>새 글에서 목표 확인</Button>}>이번 시험에서 다시 볼 문항이 없어요. 다른 소재에서도 할 수 있는지 확인해 보세요.</Notice>}
  </Card>;
}

function RemediationPlayer({ id }: { id: string }) {
  const { remediations, attempts, advanceRemediation, answerRemediation, setView, beginCheck, checks } = useStudentAssessment();
  const r = remediations.find(r => r.id === id), a = r && attempts.find(a => a.id === r.attemptId);
  const item = a && miniItems(a.form).find(i => i.question.id === r?.questionId);
  if (!r || !item) return <EmptyState art={<SceneShelf/>} title="보충학습을 찾을 수 없어요">결과 화면에서 문항을 다시 선택해 주세요.</EmptyState>;
  const goal = miniGoals.find(g => g.key === r.goal)!;
  const next = transferChecks.find(c => c.grade === r.grade && c.goal === r.goal && !checks.some(a => a.check.id === c.id));
  return <>
    <PageHeader title={goal.title} sub={`${item.passage.title}의 단서를 다시 살펴봐요.`}/>
    <ol className="as-steps" aria-label="보충학습 단계">{goal.steps.map((s, i) => <li key={s} data-state={i < r.step || r.completedAt ? 'done' : i === r.step ? 'now' : 'todo'} aria-current={i === r.step && !r.completedAt ? 'step' : undefined}><i>{i < r.step || r.completedAt ? <Check size={14} strokeWidth={3}/> : i + 1}</i><span>{s}</span></li>)}</ol>
    <Card className="as-guide">
      <h2>{['단서를 찾아요', '관계를 연결해요', '조건을 점검해요'][r.step]}</h2>
      <p>{goal.steps[r.step]}</p>
      {item.passage.paragraphs.filter(p => item.question.evidence.includes(p.id)).map(p => <blockquote className="as-quote" key={p.id}>{p.text}</blockquote>)}
      {r.step >= 1 && <p className="as-model"><b>생각 시범</b>{item.question.explanation}</p>}
      {r.step < 2 && <Button onClick={() => advanceRemediation(id)}>읽고 다음 단계로 <ArrowRight size={18}/></Button>}
    </Card>
    {r.step === 2 && <>
      <Card className="as-guide"><h2>다시 골라 보세요</h2><QuestionChoices question={item.question} selected={r.choice} onChange={choice => answerRemediation(id, choice)} name={`review-${id}`} disabled={!!r.completedAt}/></Card>
      {r.tries > 0 && !r.completedAt && r.choice !== null && <div className="as-feedback" data-tone="retry" role="status"><p>{item.question.optionReasons[r.choice]} 본문 근거와 비교해 다시 골라 보세요.</p></div>}
      {r.completedAt && <div className="as-feedback" data-tone="ok" role="status"><h3>도움받아 복습했어요</h3><p>최초 시험 성적은 그대로 보관돼요. 다음에는 새 글에서 혼자 확인해 보세요.</p><Button onClick={() => next ? beginCheck(next.id) : setView('goals')}>{next ? '새 글로 확인하기' : '목표 현황 보기'}</Button></div>}
    </>}
  </>;
}

function TransferPlayer({ id }: { id: string }) {
  const { checks, editCheck, submitCheck, setView } = useStudentAssessment();
  const a = checks.find(c => c.id === id);
  if (!a) return <EmptyState art={<SceneShelf/>} title="새 글 확인을 찾을 수 없어요">목표 화면에서 글을 선택해 주세요.</EmptyState>;
  const q = a.check.question;
  return <>
    <PageHeader title={a.check.title} sub={`${goalName(a.check.goal)} · 답을 고르고 뒷받침하는 문단을 모두 선택해 주세요.`}/>
    {!a.fresh && <Notice tone="info">같은 글 계열을 이미 시작한 기록이 있어요. 이번 응답은 개인 연습으로 보관해요.</Notice>}
    <div className="as-cols">
      <article className="as-passage">{a.check.paragraphs.map((p, i) => <p className="as-para" key={p.id}><span className="as-para__no num">{i + 1}</span><span>{p.text}</span></p>)}</article>
      <div className="as-questions">
        <article className="as-q"><QuestionChoices question={q} selected={a.choice} onChange={choice => editCheck(id, { choice })} name={`transfer-${id}`} disabled={!!a.submittedAt}/></article>
        <fieldset className="as-evidence" disabled={!!a.submittedAt}><legend>답을 뒷받침하는 문단은? 필요한 문단을 모두 선택해요.</legend>
          <div className="as-picks">{a.check.paragraphs.map((p, i) => <label key={p.id} className="as-pick" data-on={a.evidence.includes(p.id) || undefined}><input className="sr-only" type="checkbox" checked={a.evidence.includes(p.id)} onChange={() => editCheck(id, { evidence: a.evidence.includes(p.id) ? a.evidence.filter(e => e !== p.id) : [...a.evidence, p.id] })}/>{i + 1}문단</label>)}</div>
        </fieldset>
        {!a.submittedAt ? <div className="as-exam__nav"><span className="as-quiet">답 하나와 문단을 하나 이상 골라야 제출할 수 있어요.</span><Button disabled={a.choice === null || !a.evidence.length} onClick={() => submitCheck(id)}>답과 근거 제출</Button></div>
          : <div className="as-feedback" data-tone={transferSuccess(a) ? 'ok' : 'retry'} role="status"><h2>{transferSuccess(a) ? '답과 근거를 함께 확인했어요' : '답과 근거를 다시 살펴봐요'}</h2><p>내 답 {a.choice! + 1}번 · 정답 {q.answer + 1}번 · 근거 예시 {q.evidence.map(e => a.check.paragraphs.findIndex(p => p.id === e) + 1).join(', ')}문단</p><p>{q.explanation}</p>{a.choice !== q.answer && a.choice !== null && <p>{q.optionReasons[a.choice]}</p>}<Button variant="soft" onClick={() => setView('goals')}>목표와 증거 확인 <ArrowRight size={18}/></Button></div>}
      </div>
    </div>
  </>;
}

function HistoryPanel({ grade, start, end, badRange }: { grade: MiniGrade; start: string; end: string; badRange: boolean }) {
  const { attempts, checks, remediations, open } = useStudentAssessment();
  const [kind, setKind] = useState('all');
  const all = miniHistory(attempts, remediations, checks, grade);
  const rows = badRange ? [] : all.filter(r => (!start || kstDay(r.at) >= start) && (!end || kstDay(r.at) <= end) && (kind === 'all' || r.kind.includes(kind)));
  const today = kstDay(Date.now()), date = new Date(`${today}T00:00:00Z`);
  const days = Array.from({ length: 28 }, (_, i) => { const d = new Date(date); d.setUTCDate(d.getUTCDate() - 27 + i); return d.toISOString().slice(0, 10); });
  return <>
    <Card>
      <div><h2 className="ui-section-title">최근 4주 학습 달력</h2><p className="as-quiet">초{grade}의 응시·보충학습·새 글 확인 날짜예요. 아래 목록의 기간 필터와 별개로 최근 28일을 보여 줘요.</p></div>
      <ol className="as-cal">{days.map((day, i) => { const count = all.filter(r => kstDay(r.at) === day).length; return <li key={day} data-on={count > 0 || undefined} aria-label={`${dayText(day)} · ${count}건`}><b className="num">{i === 0 || day.endsWith('-01') ? `${Number(day.slice(5, 7))}.${Number(day.slice(-2))}` : Number(day.slice(-2))}</b><span className="num">{count ? `${count}건` : '—'}</span></li>; })}</ol>
    </Card>
    <Card>
      <header className="as-cardhead"><h2 className="ui-section-title">나의 학습이력 <Chip>{rows.length}건</Chip></h2>
        <Field label="활동 종류"><Select value={kind} onChange={e => setKind(e.target.value)}><option value="all">모든 활동</option><option>모의고사</option><option>보충학습</option><option>새 글 확인</option></Select></Field>
      </header>
      {rows.length ? <ol className="as-list">{rows.map(r => <li key={`${r.screen}-${r.id}`}>
        <div className="as-list__text"><small>{dateText(r.at)} · {r.kind}</small><b>{r.title}</b><span>{r.detail}</span></div>
        <Button variant="soft" onClick={() => open({ kind: r.screen, id: r.id })}>{r.detail.includes('진행') || r.kind.includes('진행') ? '이어서' : '기록 보기'}</Button>
      </li>)}</ol> : <None title="선택한 기간의 활동이 없어요">기간을 넓히거나 첫 미니 모의고사를 시작해 보세요.</None>}
    </Card>
    <Card><Disclosure summary="읽기 수업의 생각·근거 기록도 살펴보기"><LearningEvidenceReport audience="student"/></Disclosure></Card>
  </>;
}
