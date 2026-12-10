import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useAcademy } from '../../store/useAcademy';
import { listClasses, listMembers, readMember, type Membership, type WithId } from '../../services/academy';
import {
  assignableExams, createAssignment, deleteAssignment, examForm, listAssignments, listAttemptsForAssignment, listAttemptsOfStudent,
  openAttempt, saveAnswers, saveFeedback, setResultsReleased, submitAttempt, type Answers,
} from '../../services/assignments';
import { miniItems } from '../../services/miniExam';
import type { AssignmentDoc, AttemptDoc, ClassDoc, MemberDoc } from '../../types/cloud';
import type { MiniExamForm } from '../../types/miniExam';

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
function ExamResult({ form, attempt }: { form: MiniExamForm; attempt: AttemptDoc }) {
  const answers = attempt.answers as Answers;
  return <div className="fa-result">
    <p className="fa-score"><strong>{attempt.score}</strong> / {attempt.maxScore}문항 정답</p>
    {attempt.feedback && <p className="ex-success"><strong>선생님 말씀</strong> {attempt.feedback}</p>}
    <ol>{miniItems(form).map(({ passage, question }) => { const choice = answers[question.id]; const correct = choice === question.answer; return <li key={question.id} data-correct={correct}>
      <p><span className="fa-mark">{correct ? '정답' : choice === undefined ? '답하지 않음' : '오답'}</span> <small>{passage.title}</small><br/>{question.prompt}</p>
      {!correct && choice !== undefined && <p className="ex-muted">내가 고른 답: {question.options[choice]}</p>}
      <p>정답: {question.options[question.answer]}</p>
      <p className="ex-muted">{question.explanation}</p>
    </li>; })}</ol>
  </div>;
}

function TakeExam({ academyId, assignment, form, initial, onDone }: { academyId: string; assignment: WithId<AssignmentDoc>; form: MiniExamForm; initial: Answers; onDone: () => void }) {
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
  const total = miniItems(form).length, answered = Object.keys(answers).length;
  const passage = form.passages[passageIndex];
  const [confirming, setConfirming] = useState(false);
  const submit = () => {
    if (timer.current) { clearTimeout(timer.current); timer.current = null; }
    void run(async () => { await submitAttempt(academyId, assignment.id, form, latest.current); onDone(); });
  };
  return <section className="fa-exam">
    <header className="fa-exam-bar">
      <div><h2>{assignment.title}</h2><p className="ex-muted">권장 시간 {Math.round(form.durationSec / 60)}분 · {answered}/{total}문항 답함 · <span role="status">{saved === 'saved' ? '답안 저장됨' : saved === 'saving' ? '저장 중…' : '저장하지 못했어요. 연결을 확인해 주세요.'}</span></p></div>
      <div className="ex-actions"><button type="button" disabled={busy} onClick={onDone}>나가기</button><button type="button" className="ex-primary" disabled={busy || confirming} onClick={() => setConfirming(true)}>제출하기</button></div>
    </header>
    {error && <p role="alert" className="ex-error">{error}</p>}
    {confirming && <div className="ex-card fa-confirm" role="alertdialog" aria-label="제출 확인">
      <p>{total - answered ? `아직 ${total - answered}문항에 답하지 않았어요. 그래도 제출할까요?` : '모든 문항에 답했어요. 제출할까요?'} 제출한 뒤에는 고칠 수 없어요.</p>
      <div className="ex-actions"><button type="button" className="ex-primary" disabled={busy} onClick={submit}>{busy ? '제출 중…' : '네, 제출할게요'}</button><button type="button" disabled={busy} onClick={() => setConfirming(false)}>계속 풀기</button></div>
    </div>}
    <nav className="fa-passages" aria-label="지문">{form.passages.map((p, i) => <button key={p.id} type="button" aria-current={i === passageIndex} onClick={() => setPassageIndex(i)}>지문 {i + 1}</button>)}</nav>
    <div className="fa-exam-grid">
      <article className="ex-card ex-passage"><h2>{passage.title}</h2>{passage.paragraphs.map(p => <p key={p.id}>{p.text}</p>)}</article>
      <div>{passage.questions.map((q, i) => <div className="ex-question" key={q.id}><fieldset disabled={busy}>
        <legend><h3>{i + 1}. {q.prompt}</h3></legend>
        {q.scenario && <p className="ex-muted">{q.scenario}</p>}
        {q.options.map((option, choice) => <label className="ex-option fa-option" key={choice}>
          <input type="radio" name={q.id} checked={answers[q.id] === choice} onChange={() => choose(q.id, choice)}/>{option}</label>)}
      </fieldset></div>)}
        <div className="ex-actions">
          {passageIndex > 0 && <button type="button" onClick={() => setPassageIndex(passageIndex - 1)}>이전 지문</button>}
          {passageIndex < form.passages.length - 1 && <button type="button" className="ex-primary" onClick={() => setPassageIndex(passageIndex + 1)}>다음 지문</button>}
        </div>
      </div>
    </div>
  </section>;
}

function StudentAssignments({ membership }: { membership: Membership }) {
  const { academyId, member } = membership;
  const [assignments, setAssignments] = useState<WithId<AssignmentDoc>[] | null>(null), [attempts, setAttempts] = useState<WithId<AttemptDoc>[]>([]);
  const [taking, setTaking] = useState<{ assignment: WithId<AssignmentDoc>; form: MiniExamForm; answers: Answers } | null>(null), [openResult, setOpenResult] = useState('');
  const { busy, error, run } = useAction();
  const reload = useCallback(async () => {
    const [a, t] = await Promise.all([listAssignments(membership), listAttemptsOfStudent(academyId, member.uid)]);
    setAssignments(a); setAttempts(t);
  }, [academyId, member.uid]);
  useEffect(() => { void run(reload); }, [reload]);
  if (taking) return <TakeExam academyId={academyId} assignment={taking.assignment} form={taking.form} initial={taking.answers} onDone={() => { setTaking(null); void run(reload); }}/>;
  return <>
    {error && <p role="alert" className="ex-error">{error}</p>}
    {assignments && !assignments.length && <p className="ex-muted">아직 받은 시험이 없습니다.</p>}
    {assignments?.map(a => { const form = examForm(a.contentId), attempt = attemptOf(attempts, a.id), submitted = attempt?.status === 'submitted'; return <section className="ex-card" key={a.id}>
      <h2>{a.title}</h2>
      <p className="ex-muted">{due(a)} · {submitted ? `제출함 (${moment.format(attempt.submittedAt!.toDate())})` : attempt ? '푸는 중' : '시작 전'}</p>
      {!form ? <p className="ex-error">이 시험지를 이 앱 버전에서 찾을 수 없습니다. 선생님께 알려 주세요.</p> :
        !submitted ? <div className="ex-actions"><button type="button" className="ex-primary" disabled={busy}
          onClick={() => void run(async () => { const opened = await openAttempt(academyId, a, attempt); if (opened.status === 'submitted') await reload(); else setTaking({ assignment: a, form, answers: opened.answers as Answers }); })}>{attempt ? '이어서 풀기' : '시작하기'}</button></div> :
        !a.resultsReleased ? <p>선생님이 결과를 공개하면 여기에서 볼 수 있어요.</p> :
        <><div className="ex-actions"><button type="button" onClick={() => setOpenResult(openResult === a.id ? '' : a.id)}>{openResult === a.id ? '결과 닫기' : '결과 보기'}</button></div>
          {openResult === a.id && <ExamResult form={form} attempt={attempt}/>}</>}
    </section>; })}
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
    {error && <p role="alert" className="ex-error">{error}</p>}
    {assignments && !children.length && <p className="ex-muted">연결된 자녀의 기록이 없습니다.</p>}
    {assignments && children.map(child => <section className="ex-card" key={child.uid}>
      <h2>{child.name}</h2>
      {!assignments.length && <p className="ex-muted">아직 받은 시험이 없습니다.</p>}
      {!!assignments.length && <table className="fa-table"><thead><tr><th>시험</th><th>기한</th><th>상태</th><th>결과</th></tr></thead><tbody>
        {assignments.map(a => { const attempt = attemptOf(child.attempts, a.id), submitted = attempt?.status === 'submitted', key = `${child.uid}:${a.id}`, form = examForm(a.contentId); return <React.Fragment key={a.id}><tr>
          <td>{a.title}</td><td>{due(a)}</td><td>{submitted ? '제출함' : attempt ? '푸는 중' : '시작 전'}</td>
          <td>{!submitted ? '—' : !a.resultsReleased ? '공개 전' : <button type="button" onClick={() => setOpenResult(openResult === key ? '' : key)}>{attempt.score} / {attempt.maxScore} · {openResult === key ? '닫기' : '자세히'}</button>}</td>
        </tr>{openResult === key && form && attempt && <tr><td colSpan={4}><ExamResult form={form} attempt={attempt}/></td></tr>}</React.Fragment>; })}
      </tbody></table>}
    </section>)}
  </>;
}

function AssignmentResults({ academyId, assignment, students }: { academyId: string; assignment: WithId<AssignmentDoc>; students: WithId<MemberDoc>[] }) {
  const [attempts, setAttempts] = useState<WithId<AttemptDoc>[] | null>(null);
  const { busy, error, run } = useAction();
  const reload = useCallback(async () => setAttempts(await listAttemptsForAssignment(academyId, assignment.id)), [academyId, assignment.id]);
  useEffect(() => { void run(reload); }, [reload]);
  const form = examForm(assignment.contentId), submitted = (attempts || []).filter(t => t.status === 'submitted');
  return <div className="fa-results">
    {error && <p role="alert" className="ex-error">{error}</p>}
    {!students.length && <p className="ex-muted">이 반에 아직 학생이 없습니다.</p>}
    {!!students.length && <table className="fa-table"><thead><tr><th>학생</th><th>상태</th><th>점수</th><th>피드백</th></tr></thead><tbody>
      {students.map(s => { const attempt = attempts?.find(t => t.studentUid === s.id), done = attempt?.status === 'submitted'; return <tr key={s.id}>
        <td>{s.name}</td><td>{done ? `제출 ${moment.format(attempt.submittedAt!.toDate())}` : attempt ? '푸는 중' : '시작 전'}</td>
        <td>{done ? `${attempt.score} / ${attempt.maxScore}` : '—'}</td>
        <td>{done && <form className="fa-feedback" onSubmit={e => { e.preventDefault(); const value = text(new FormData(e.currentTarget), 'feedback'); void run(async () => { await saveFeedback(academyId, attempt, value); await reload(); }); }}>
          <input name="feedback" maxLength={2000} defaultValue={attempt.feedback || ''} aria-label={`${s.name} 피드백`} placeholder="한마디 남기기"/><button type="submit" disabled={busy}>저장</button></form>}</td>
      </tr>; })}
    </tbody></table>}
    {form && !!submitted.length && <><h3>문항별 정답률 ({submitted.length}명 제출)</h3><ol className="fa-rates">
      {miniItems(form).map(({ question }) => { const right = submitted.filter(t => (t.answers as Answers)[question.id] === question.answer).length; return <li key={question.id}>
        <span>{question.prompt}</span><strong>{Math.round(right / submitted.length * 100)}%</strong></li>; })}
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
    {error && <p role="alert" className="ex-error">{error}</p>}
    <section className="ex-card">
      <h2>시험 배정하기</h2>
      {assignments && !classes.length ? <p className="ex-muted">먼저 <a href="#/academy">내 학원</a>에서 반을 만들어 주세요.</p> :
        <form className="fa-inline" onSubmit={e => { e.preventDefault(); const form = e.currentTarget, data = new FormData(form), exam = examForm(text(data, 'exam')), date = text(data, 'due');
          if (exam) void change(() => createAssignment(academyId, { classId: text(data, 'class'), contentId: exam.id, title: text(data, 'title') || exam.title,
            dueAt: date ? new Date(`${date}T23:59:59+09:00`) : null })).then(() => form.reset()); }}>
          <fieldset disabled={busy}>
            <label>반<select name="class" required defaultValue=""><option value="" disabled>선택</option>{classes.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
            <label>시험지<select name="exam" required defaultValue=""><option value="" disabled>선택</option>{assignableExams.map(f => <option key={f.id} value={f.id}>{f.title}</option>)}</select></label>
            <label>제목(비우면 시험지 이름)<input name="title" maxLength={100}/></label>
            <label>기한(선택)<input type="date" name="due"/></label>
            <button type="submit" className="ex-primary">배정하기</button>
          </fieldset>
        </form>}
      <p className="ex-muted">지금 배정할 수 있는 시험지는 초등 5·6학년용 {assignableExams.length}종입니다.</p>
    </section>
    {assignments && !assignments.length && <p className="ex-muted">아직 배정한 시험이 없습니다.</p>}
    {assignments?.map(a => <section className="ex-card" key={a.id}>
      <h2>{a.title}</h2>
      <p className="ex-muted">{className(a.classId)} · {due(a)} · 결과 {a.resultsReleased ? '공개됨' : '비공개'}</p>
      <div className="ex-actions">
        <button type="button" onClick={() => setOpen(open === a.id ? '' : a.id)}>{open === a.id ? '응시 현황 닫기' : '응시 현황 보기'}</button>
        <button type="button" disabled={busy} onClick={() => void change(() => setResultsReleased(academyId, a.id, !a.resultsReleased))}>{a.resultsReleased ? '결과 공개 취소' : '학생·보호자에게 결과 공개'}</button>
        <button type="button" disabled={busy} onClick={() => { if (window.confirm(`'${a.title}' 배정을 삭제할까요? 학생의 응시 기록은 남지만 목록에서는 사라집니다.`)) void change(() => deleteAssignment(academyId, a.id)); }}>삭제</button>
      </div>
      {open === a.id && <AssignmentResults academyId={academyId} assignment={a} students={members.filter(m => m.role === 'student' && m.classIds.includes(a.classId))}/>}
    </section>)}
  </>;
}

/** #/assignments — exams inside an academy: teachers assign and review, learners take them, guardians see results. */
export function AssignmentsPage() {
  const { status, membership } = useAcademy();
  const role = membership?.member.role;
  return <div className="rx-app" data-brand="read-x-v3"><main id="main-content" className="rx-workspace ex-app fa-academy">
    <a className="ex-back" href="#/">학습 화면으로 돌아가기</a>
    <h1>시험</h1>
    {status === 'loading' && <p role="status">학원 정보를 확인하고 있습니다…</p>}
    {status === 'error' && <p role="alert" className="ex-error">학원 정보를 불러오지 못했습니다. 새로고침해 주세요.</p>}
    {status === 'ready' && !membership && <section className="ex-card"><p>시험은 학원에 소속된 뒤에 주고받을 수 있습니다.</p>
      <div className="ex-actions"><a className="rx-button rx-button-primary" href="#/academy">내 학원으로 가기</a></div></section>}
    {membership && (role === 'teacher' || role === 'director' ? <StaffAssignments membership={membership}/>
      : role === 'parent' ? <ParentAssignments membership={membership}/> : <StudentAssignments membership={membership}/>)}
  </main></div>;
}
