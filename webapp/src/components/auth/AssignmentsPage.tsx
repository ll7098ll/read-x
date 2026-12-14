import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useAcademy } from '../../store/useAcademy';
import { listClasses, listMembers, readMember, type Membership, type WithId } from '../../services/academy';
import {
  assignableExams, createAssignment, deleteAssignment, examForm, examItems, gradeMockExams, listAssignments, listAttemptsForAssignment, listAttemptsOfStudent,
  openAttempt, saveAnswers, saveFeedback, setResultsReleased, submitAttempt, type Answers, type AssignableExam,
} from '../../services/assignments';
import type { AssignmentDoc, AttemptDoc, ClassDoc, MemberDoc } from '../../types/cloud';
import { Busy, Button, Card, Chip, Dialog, Field, Notice, PageHeader, Select, TableWrap, TextInput, useImmersive } from '../../ui';
import { CloudShell } from '../../next/shell';
import '../../next/account.css';
import '../../next/cloud.css';

const day = new Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul', dateStyle: 'medium' });
const moment = new Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul', dateStyle: 'medium', timeStyle: 'short' });
const message = (e: unknown) => (e as { code?: string })?.code === 'permission-denied'
  ? '권한이 없거나 더 이상 바꿀 수 없는 기록입니다.' : '요청을 처리하지 못했습니다. 잠시 뒤 다시 시도해 주세요.';
const text = (data: FormData, key: string) => String(data.get(key) || '').trim();
const due = (a: AssignmentDoc) => a.dueAt ? `${day.format(a.dueAt.toDate())}까지` : '기한 없음';
const attemptOf = (attempts: WithId<AttemptDoc>[], assignmentId: string) => attempts.find(t => t.assignmentId === assignmentId);

function useAction() {
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  const run = async (action: () => Promise<void>) => {
    setBusy(true); setError('');
    try { await action(); } catch (e) { setError(message(e)); } finally { setBusy(false); }
  };
  return { busy, error, run };
}

/** Answers checked against the key, with explanations. Shown only after the teacher releases results. */
function ExamResult({ form, attempt }: { form: AssignableExam; attempt: AttemptDoc }) {
  const answers = attempt.answers as Answers;
  return <div className="cl-result">
    <p className="cl-score"><strong className="num">{attempt.score}</strong> / {attempt.maxScore}문항 정답</p>
    {attempt.feedback && <Notice tone="ok" title="선생님 말씀">{attempt.feedback}</Notice>}
    <ol>{examItems(form).map(({ passage, question }) => { const choice = answers[question.id]; const correct = choice === question.answer; return <li key={question.id}>
      <p><Chip tone={correct ? 'ok' : choice === undefined ? 'warn' : 'danger'}>{correct ? '정답' : choice === undefined ? '답하지 않음' : '오답'}</Chip> <small>{passage.title}</small></p>
      <p className="cl-result__prompt">{question.prompt}</p>
      {!correct && choice !== undefined && <p className="ac-quiet">내가 고른 답: {question.options[choice]}</p>}
      <p>정답: {question.options[question.answer]}</p>
      <p className="ac-quiet">{question.explanation}</p>
    </li>; })}</ol>
  </div>;
}

function TakeExam({ academyId, assignment, form, initial, onDone }: { academyId: string; assignment: WithId<AssignmentDoc>; form: AssignableExam; initial: Answers; onDone: () => void }) {
  const [answers, setAnswers] = useState<Answers>(initial), [passageIndex, setPassageIndex] = useState(0);
  const [saved, setSaved] = useState<'saved' | 'saving' | 'error'>('saved');
  const { busy, error, run } = useAction();
  const latest = useRef(answers), timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const save = useCallback(async () => {
    timer.current = null;
    const sending = latest.current;
    try { await saveAnswers(academyId, assignment.id, sending); if (latest.current === sending) setSaved('saved'); }
    catch { setSaved('error'); }
  }, [academyId, assignment.id]);
  // Leaving the screen sends the last answers instead of dropping them.
  useEffect(() => () => { if (timer.current) { clearTimeout(timer.current); void save(); } }, [save]);
  const choose = (questionId: string, choice: number) => {
    const next = { ...latest.current, [questionId]: choice };
    latest.current = next; setAnswers(next); setSaved('saving');
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => void save(), 1500);
  };
  const total = examItems(form).length, answered = Object.keys(answers).length;
  const passage = form.passages[passageIndex];
  // 문항 번호는 지문이 바뀌어도 시험지 전체에서 이어진다.
  const firstNumber = form.passages.slice(0, passageIndex).reduce((count, p) => count + p.questions.length, 0);
  const [confirming, setConfirming] = useState(false);
  // 푸는 동안에는 메뉴를 숨겨 지문과 문항만 보이게 한다.
  useImmersive(true);
  const submit = () => {
    if (timer.current) { clearTimeout(timer.current); timer.current = null; }
    void run(async () => { await submitAttempt(academyId, assignment.id, form, latest.current); onDone(); });
  };
  return <section className="cl-exam">
    <header className="cl-exam__bar">
      <div><h2 className="ui-section-title">{assignment.title}</h2>
        <p className="ac-quiet">권장 시간 {Math.round(form.durationSec / 60)}분 · {answered}/{total}문항 답함 · <span role="status">{saved === 'saved' ? '답안 저장됨' : saved === 'saving' ? '저장 중…' : '저장하지 못했어요. 연결을 확인해 주세요.'}</span></p></div>
      <div className="ui-form__actions"><Button variant="ghost" disabled={busy} onClick={onDone}>나가기</Button><Button disabled={busy || confirming} onClick={() => setConfirming(true)}>제출하기</Button></div>
    </header>
    {error && <Notice tone="danger">{error}</Notice>}
    <Dialog open={confirming} title="제출 확인" onClose={busy ? undefined : () => setConfirming(false)}
      footer={<><Button variant="ghost" disabled={busy} onClick={() => setConfirming(false)}>계속 풀기</Button><Button disabled={busy} onClick={submit}>{busy ? '제출 중…' : '네, 제출할게요'}</Button></>}>
      <p>{total - answered ? `아직 ${total - answered}문항에 답하지 않았어요. 그래도 제출할까요?` : '모든 문항에 답했어요. 제출할까요?'} 제출한 뒤에는 고칠 수 없어요.</p>
    </Dialog>
    <nav className="cl-passages" aria-label="지문">{form.passages.map((p, i) => <Button key={p.id} variant={i === passageIndex ? 'secondary' : 'soft'} aria-current={i === passageIndex} onClick={() => setPassageIndex(i)}>지문 {i + 1}</Button>)}</nav>
    <div className="cl-exam__grid">
      <Card className="cl-passage" title={passage.title}>
        {passage.paragraphs.map(p => <p key={p.id}>{p.label && <strong className="cl-passage__label">{p.label}</strong>}{p.text}</p>)}
        {passage.table && <TableWrap label={passage.table.caption}><table className="ui-table"><caption>{passage.table.caption}</caption>
          <thead><tr>{passage.table.columns.map((column, i) => <th key={i} scope="col">{column}</th>)}</tr></thead>
          <tbody>{passage.table.rows.map((row, i) => <tr key={i}><th scope="row">{row[0]}</th>{row.slice(1).map((cell, j) => <td key={j}>{cell}</td>)}</tr>)}</tbody>
        </table></TableWrap>}
      </Card>
      <div className="cl-questions">{passage.questions.map((q, i) => <Card key={q.id}><fieldset className="cl-question" disabled={busy}>
        <legend>{firstNumber + i + 1}. {q.prompt}</legend>
        {q.scenario && <div className="cl-scenario"><b>보기</b><p>{q.scenario}</p></div>}
        {q.options.map((option, choice) => <label className="cl-option" key={choice}>
          <input type="radio" name={q.id} checked={answers[q.id] === choice} onChange={() => choose(q.id, choice)}/><span>{option}</span></label>)}
      </fieldset></Card>)}
        <div className="ui-form__actions">
          {passageIndex > 0 && <Button variant="soft" onClick={() => setPassageIndex(passageIndex - 1)}>이전 지문</Button>}
          {passageIndex < form.passages.length - 1 && <Button variant="secondary" onClick={() => setPassageIndex(passageIndex + 1)}>다음 지문</Button>}
        </div>
      </div>
    </div>
  </section>;
}

function StudentAssignments({ membership }: { membership: Membership }) {
  const { academyId, member } = membership;
  const [assignments, setAssignments] = useState<WithId<AssignmentDoc>[] | null>(null), [attempts, setAttempts] = useState<WithId<AttemptDoc>[]>([]);
  const [taking, setTaking] = useState<{ assignment: WithId<AssignmentDoc>; form: AssignableExam; answers: Answers } | null>(null), [openResult, setOpenResult] = useState('');
  const { busy, error, run } = useAction();
  const reload = useCallback(async () => {
    const [a, t] = await Promise.all([listAssignments(membership), listAttemptsOfStudent(academyId, member.uid)]);
    setAssignments(a); setAttempts(t);
  }, [academyId, member.uid]);
  useEffect(() => { void run(reload); }, [reload]);
  if (taking) return <TakeExam academyId={academyId} assignment={taking.assignment} form={taking.form} initial={taking.answers} onDone={() => { setTaking(null); void run(reload); }}/>;
  return <>
    {error && <Notice tone="danger">{error}</Notice>}
    {!assignments && !error && <Busy label="받은 시험을 불러오고 있습니다…"/>}
    {assignments && !assignments.length && <Notice>아직 받은 시험이 없습니다.</Notice>}
    {assignments?.map(a => { const form = examForm(a.contentId), attempt = attemptOf(attempts, a.id), submitted = attempt?.status === 'submitted'; return <Card key={a.id} title={a.title}
      aside={<Chip tone={submitted ? 'ok' : attempt ? 'action' : undefined}>{submitted ? '제출함' : attempt ? '푸는 중' : '시작 전'}</Chip>}>
      <p className="ac-quiet">{due(a)}{submitted ? ` · ${moment.format(attempt.submittedAt!.toDate())} 제출` : ''}</p>
      {!form ? <Notice tone="danger">이 시험지를 이 앱 버전에서 찾을 수 없습니다. 선생님께 알려 주세요.</Notice> :
        !submitted ? <div className="ui-form__actions"><Button disabled={busy}
          onClick={() => void run(async () => { const opened = await openAttempt(academyId, a, attempt); if (opened.status === 'submitted') await reload(); else setTaking({ assignment: a, form, answers: opened.answers as Answers }); })}>{attempt ? '이어서 풀기' : '시작하기'}</Button></div> :
        !a.resultsReleased ? <p>선생님이 결과를 공개하면 여기에서 볼 수 있어요.</p> :
        <><div className="ui-form__actions"><Button variant="secondary" aria-expanded={openResult === a.id} onClick={() => setOpenResult(openResult === a.id ? '' : a.id)}>{openResult === a.id ? '결과 닫기' : '결과 보기'}</Button></div>
          {openResult === a.id && <ExamResult form={form} attempt={attempt}/>}</>}
    </Card>; })}
  </>;
}

function ParentAssignments({ membership }: { membership: Membership }) {
  const { academyId, member } = membership;
  const [assignments, setAssignments] = useState<WithId<AssignmentDoc>[] | null>(null);
  const [children, setChildren] = useState<{ uid: string; name: string; attempts: WithId<AttemptDoc>[] }[]>([]), [openResult, setOpenResult] = useState('');
  const { error, run } = useAction();
  useEffect(() => { void run(async () => {
    const [a, rows] = await Promise.all([listAssignments(membership), Promise.all(member.childUids.map(async uid => {
      // A child who left the academy can no longer be read and is left out.
      const child = await readMember(academyId, uid).catch(() => undefined);
      return child ? [{ uid, name: child.name, attempts: await listAttemptsOfStudent(academyId, uid) }] : [];
    }))]);
    setAssignments(a); setChildren(rows.flat());
  }); }, [academyId]);
  return <>
    {error && <Notice tone="danger">{error}</Notice>}
    {!assignments && !error && <Busy label="자녀의 시험 기록을 불러오고 있습니다…"/>}
    {assignments && !children.length && <Notice>연결된 자녀의 기록이 없습니다.</Notice>}
    {assignments && children.map(child => <Card key={child.uid} title={child.name}>
      {!assignments.length && <p className="ac-quiet">아직 받은 시험이 없습니다.</p>}
      {!!assignments.length && <TableWrap label={`${child.name}의 시험`}><table className="ui-table"><thead><tr><th scope="col">시험</th><th scope="col">기한</th><th scope="col">상태</th><th scope="col">결과</th></tr></thead><tbody>
        {assignments.map(a => { const attempt = attemptOf(child.attempts, a.id), submitted = attempt?.status === 'submitted', key = `${child.uid}:${a.id}`, form = examForm(a.contentId); return <React.Fragment key={a.id}><tr>
          <th scope="row">{a.title}</th><td className="num">{due(a)}</td><td>{submitted ? '제출함' : attempt ? '푸는 중' : '시작 전'}</td>
          <td>{!submitted ? '—' : !a.resultsReleased ? '공개 전' : <Button variant="soft" aria-expanded={openResult === key} onClick={() => setOpenResult(openResult === key ? '' : key)}>{attempt.score} / {attempt.maxScore} · {openResult === key ? '닫기' : '자세히'}</Button>}</td>
        </tr>{openResult === key && form && attempt && <tr><td colSpan={4}><ExamResult form={form} attempt={attempt}/></td></tr>}</React.Fragment>; })}
      </tbody></table></TableWrap>}
    </Card>)}
  </>;
}

function AssignmentResults({ academyId, assignment, students }: { academyId: string; assignment: WithId<AssignmentDoc>; students: WithId<MemberDoc>[] }) {
  const [attempts, setAttempts] = useState<WithId<AttemptDoc>[] | null>(null);
  const { busy, error, run } = useAction();
  const reload = useCallback(async () => setAttempts(await listAttemptsForAssignment(academyId, assignment.id)), [academyId, assignment.id]);
  useEffect(() => { void run(reload); }, [reload]);
  const form = examForm(assignment.contentId), submitted = (attempts || []).filter(t => t.status === 'submitted');
  return <div className="cl-results">
    {error && <Notice tone="danger">{error}</Notice>}
    {!students.length && <p className="ac-quiet">이 반에 아직 학생이 없습니다.</p>}
    {!!students.length && <TableWrap label={`${assignment.title} 응시 현황`}><table className="ui-table"><thead><tr><th scope="col">학생</th><th scope="col">상태</th><th scope="col">점수</th><th scope="col">피드백</th></tr></thead><tbody>
      {students.map(s => { const attempt = attempts?.find(t => t.studentUid === s.id), done = attempt?.status === 'submitted'; return <tr key={s.id}>
        <th scope="row">{s.name}</th><td>{done ? `제출 ${moment.format(attempt.submittedAt!.toDate())}` : attempt ? '푸는 중' : '시작 전'}</td>
        <td className="num">{done ? `${attempt.score} / ${attempt.maxScore}` : '—'}</td>
        <td>{done && <form className="cl-feedback" onSubmit={e => { e.preventDefault(); const value = text(new FormData(e.currentTarget), 'feedback'); void run(async () => { await saveFeedback(academyId, attempt, value); await reload(); }); }}>
          <TextInput name="feedback" maxLength={2000} defaultValue={attempt.feedback || ''} aria-label={`${s.name} 피드백`} placeholder="한마디 남기기"/><Button type="submit" variant="soft" disabled={busy}>저장</Button></form>}</td>
      </tr>; })}
    </tbody></table></TableWrap>}
    {form && !!submitted.length && <><h3 className="ac-h">문항별 정답률 ({submitted.length}명 제출)</h3><ol className="cl-rates">
      {examItems(form).map(({ question }) => { const right = submitted.filter(t => (t.answers as Answers)[question.id] === question.answer).length; return <li key={question.id}>
        <span>{question.prompt}</span><strong className="num">{Math.round(right / submitted.length * 100)}%</strong></li>; })}
    </ol></>}
  </div>;
}

function StaffAssignments({ membership }: { membership: Membership }) {
  const { academyId } = membership;
  const [classes, setClasses] = useState<WithId<ClassDoc>[]>([]), [members, setMembers] = useState<WithId<MemberDoc>[]>([]);
  const [assignments, setAssignments] = useState<WithId<AssignmentDoc>[] | null>(null), [open, setOpen] = useState('');
  const { busy, error, run } = useAction();
  const reload = useCallback(async () => {
    const [c, m, a] = await Promise.all([listClasses(academyId), listMembers(academyId), listAssignments(membership)]);
    setClasses(c); setMembers(m); setAssignments(a);
  }, [academyId]);
  useEffect(() => { void run(reload); }, [reload]);
  const change = (action: () => Promise<unknown>) => run(async () => { await action(); await reload(); });
  const className = (id: string) => classes.find(c => c.id === id)?.name || '삭제된 반';
  return <>
    {error && <Notice tone="danger">{error}</Notice>}
    <Card title="시험 배정하기">
      {assignments && !classes.length ? <Notice action={<a className="ui-btn ui-btn--soft" href="#/academy">내 학원</a>}>먼저 내 학원에서 반을 만들어 주세요.</Notice> :
        <form className="ui-form" onSubmit={e => { e.preventDefault(); const form = e.currentTarget, data = new FormData(form), exam = examForm(text(data, 'exam')), date = text(data, 'due');
          if (exam) void change(() => createAssignment(academyId, { classId: text(data, 'class'), contentId: exam.id, title: text(data, 'title') || exam.title,
            dueAt: date ? new Date(`${date}T23:59:59+09:00`) : null })).then(() => form.reset()); }}>
          <fieldset className="ac-set" disabled={busy}>
            <div className="ui-form__row">
              <Field label="반"><Select name="class" required defaultValue=""><option value="" disabled>선택</option>{classes.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</Select></Field>
              <Field label="시험지"><Select name="exam" required defaultValue=""><option value="" disabled>선택</option>
                {[...new Set(assignableExams.map(f => f.grade))].sort().map(grade => <optgroup key={grade} label={`초${grade}`}>{assignableExams.filter(f => f.grade === grade).map(f => <option key={f.id} value={f.id}>{f.title} · {examItems(f).length}문항</option>)}</optgroup>)}
              </Select></Field>
            </div>
            <div className="ui-form__row">
              <Field label="제목(비우면 시험지 이름)"><TextInput name="title" maxLength={100}/></Field>
              <Field label="기한(선택)"><TextInput type="date" name="due"/></Field>
            </div>
            <div className="ui-form__actions"><Button type="submit">배정하기</Button></div>
          </fieldset>
        </form>}
      <p className="ac-quiet">{gradeMockExams.length
        ? `배정할 수 있는 시험지는 초1~6 수능형 모의고사 ${gradeMockExams.length}종(학년마다 1·2회)과 초5·6 미니 모의고사 ${assignableExams.length - gradeMockExams.length}종입니다. 모두 교사 검토 전 시범 자료이니, 배정하기 전에 내용을 살펴봐 주세요.`
        : `지금 배정할 수 있는 시험지는 초등 5·6학년용 ${assignableExams.length}종입니다.`}</p>
    </Card>
    {!assignments && !error && <Busy label="배정한 시험을 불러오고 있습니다…"/>}
    {assignments && !assignments.length && <Notice>아직 배정한 시험이 없습니다.</Notice>}
    {assignments?.map(a => <Card key={a.id} title={a.title} aside={<Chip tone={a.resultsReleased ? 'ok' : undefined}>결과 {a.resultsReleased ? '공개됨' : '비공개'}</Chip>}>
      <p className="ac-quiet">{className(a.classId)} · {due(a)}</p>
      <div className="ui-form__actions">
        <Button variant="secondary" aria-expanded={open === a.id} onClick={() => setOpen(open === a.id ? '' : a.id)}>{open === a.id ? '응시 현황 닫기' : '응시 현황 보기'}</Button>
        <Button variant="soft" disabled={busy} onClick={() => void change(() => setResultsReleased(academyId, a.id, !a.resultsReleased))}>{a.resultsReleased ? '결과 공개 취소' : '학생·보호자에게 결과 공개'}</Button>
        <Button variant="ghost" disabled={busy} onClick={() => { if (window.confirm(`'${a.title}' 배정을 삭제할까요? 학생의 응시 기록은 남지만 목록에서는 사라집니다.`)) void change(() => deleteAssignment(academyId, a.id)); }}>삭제</Button>
      </div>
      {open === a.id && <AssignmentResults academyId={academyId} assignment={a} students={members.filter(m => m.role === 'student' && m.classIds.includes(a.classId))}/>}
    </Card>)}
  </>;
}

/** #/assignments — exams inside an academy: teachers assign and review, learners take them, guardians see results. */
export function AssignmentsPage() {
  const { status, membership } = useAcademy();
  const role = membership?.member.role;
  return <CloudShell current="assignments">
    <PageHeader title="시험"/>
    {status === 'loading' && <Busy label="학원 정보를 확인하고 있습니다…"/>}
    {status === 'error' && <Notice tone="danger">학원 정보를 불러오지 못했습니다. 새로고침해 주세요.</Notice>}
    {status === 'ready' && !membership && <Notice action={<a className="ui-btn ui-btn--primary" href="#/academy">내 학원으로 가기</a>}>시험은 학원에 소속된 뒤에 주고받을 수 있습니다.</Notice>}
    {membership && (role === 'teacher' || role === 'director' ? <StaffAssignments membership={membership}/>
      : role === 'parent' ? <ParentAssignments membership={membership}/> : <StudentAssignments membership={membership}/>)}
  </CloudShell>;
}
