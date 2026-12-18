import React, { useMemo, useState } from "react";
import { ArrowLeft, ArrowRight, Check, MessageCircle } from "lucide-react";
import { Button, Checkbox, Chip, Disclosure, EmptyState, Field, Notice, Select, TextArea, cx } from "../../ui";
import { SceneShelf } from "../../ui/art";
import { useLearningJourney } from "../../store/useLearningJourney";
import { useReadingWorkspace, useReadingStorageStatus } from "../../store/useReadingWorkspace";
import { useCoursewareStore } from "../../store/useCoursewareStore";
import { progressiveLessons, progressiveLessonAtLevel, progressivePassage } from "../../data/progressiveReading";
import { corpusLessons } from "../../data/corpusReading";
import { methodPartLessons } from "../../data/methodLessons";
import { readingLevels, readingLevelLabels } from "../../data/readingPolicy";
import type { ProgressiveRun, ProgressiveSubmission } from "../../services/progressiveReading";
import { AnnotationNotes, MarkedSentence } from "../student/ReadingAnnotations";
import { LearningEvidenceReport } from "./LearningEvidenceReport";
import { MoveCells, MoveLine } from "./MoveRecord";
import { RubricInput, blankRubric, rubricReady, type RubricDraft } from "./RubricInput";
import { moveRecord, moveSummary, moveSummaryForParent } from "../../../shared/move-record.mjs";
import { moveRecordName, reviewLabel, reviewOutcomeLabels } from "../../../shared/thinking-process.mjs";
import "../../next/academy.css";

/** 이 브라우저에 남은 실제 읽기 기록(학생이 표시하고 쓴 설명)을 모아 보여 준다. 예시 자료가 아니다. */

export function collectThinkingRecords(sessions: Record<string, Record<string, unknown>>) {
  return Object.entries(sessions).flatMap(([key, session]) => {
    const run = session["progressive-v1"] as ProgressiveRun | undefined;
    if (!run?.responses || !Array.isArray(run.annotations)) return [];
    // 생각 과정 수업(방법 수업) 안의 글도 정규 수업과 같은 꼴로 남으므로 함께 읽는다.
    const source = [...corpusLessons, ...methodPartLessons, ...progressiveLessons].find(l => readingLevels.some(level => key === `${l.id}-${level}`));
    const level = readingLevels.find(l => key.endsWith(`-${l}`));
    if (!source || !level) return [];
    const lesson = progressiveLessonAtLevel(source, level);
    const runs = [{ responses: run.responses, archiveIndex: -1 }, ...(run.archives || []).map((a, archiveIndex) => ({ responses: a.responses, archiveIndex }))];
    return runs.flatMap(({ responses, archiveIndex }) => Object.entries(responses).flatMap(([questionId, response]) => {
      const last = response?.submissions?.slice(-1)[0];
      const q = last?.questionSnapshot || lesson.questions.find(q => q.id === questionId);
      return last && q ? [{ key, archiveIndex, lesson, level, q, response, last, passage: last.passageSnapshot || progressivePassage(lesson, level) }] : [];
    }));
  }).sort((a,b) => b.last.at.localeCompare(a.last.at));
}
type ThinkingRecord = ReturnType<typeof collectThinkingRecords>[number];

/** 기록 하나(질문 하나)의 걸음별 기록. */
export const thinkingMoves = (r: ThinkingRecord) => moveRecord({ submissions: r.response.submissions, selfChecks: r.response.selfChecks, review: r.last.review });
/** 지금 기록(보관한 연습은 빼고)의 네 칸. days를 주면 그 날수 안에 낸 답만 센다. */
export const thinkingMoveSummary = (records: ThinkingRecord[], days?: number, now = Date.now()) => {
  const since = days ? new Date(now - days * 86400000).toISOString() : "";
  return moveSummary(records.filter(r => r.archiveIndex < 0 && r.last.at >= since).map(thinkingMoves));
};
/** 이 기기에 남은 읽기 기록의 네 칸. 학생 기록, 학부모 화면, 교사 검토가 함께 쓴다. */
export function useThinkingMoves(days?: number) {
  const sessions = useReadingWorkspace(s => s.sessions);
  return useMemo(() => thinkingMoveSummary(collectThinkingRecords(sessions), days), [sessions, days]);
}

function reviewRecord(key: string, archiveIndex: number, questionId: string, submissionId: string, review: NonNullable<ProgressiveSubmission["review"]>) {
  const current=useReadingWorkspace.getState().sessions[key]?.["progressive-v1"] as ProgressiveRun | undefined;
  if(!current)return;
  const responses=archiveIndex<0?current.responses:current.archives[archiveIndex]?.responses;
  const response=responses?.[questionId];
  if(!response)return;
  const updated={...responses,[questionId]:{...response,submissions:response.submissions.map(s=>s.id===submissionId?{...s,review}:s)}};
  useReadingWorkspace.getState().save(key,"progressive-v1",archiveIndex<0?{...current,responses:updated}:{...current,archives:current.archives.map((a,i)=>i===archiveIndex?{...a,responses:updated}:a)});
}

export function useThinkingPending() {
  const attempts=useLearningJourney(s=>s.attempts);
  const sessions=useReadingWorkspace(s=>s.sessions);
  return attempts.flatMap(a=>Object.values(a.responses)).filter(r=>r.submissions.length&&!r.submissions[r.submissions.length-1].review).length+collectThinkingRecords(sessions).filter(r=>!r.last.review).length;
}

/** 실제 기록의 요약: 검토할 응답, 기록된 활동, 고쳐 쓴 응답. */
export function PracticeOverview({ onReview }: { onReview: () => void }) {
  const attempts = useLearningJourney(s => s.attempts);
  const sessions = useReadingWorkspace(s => s.sessions);
  const progressive = useMemo(() => collectThinkingRecords(sessions), [sessions]);
  const latest = attempts.flatMap(a => Object.values(a.responses).flatMap(r => r.submissions.length ? [r.submissions[r.submissions.length - 1]] : []));
  const pending = latest.filter(s => !s.review).length + progressive.filter(r => !r.last.review).length;
  const revisions = latest.filter(s => s.exposure === "practiced").length + progressive.filter(r => r.response.submissions.length > 1).length;
  return <section className="tk-overview" data-pending={pending > 0 ? "" : undefined} aria-label="이 브라우저의 실제 읽기 기록">
    <div className="tk-overview__text">
      <p className="tk-overview__eyebrow">학생이 남긴 생각에서 시작하는 지도</p>
      <h2>어느 구절에서 생각이 갈렸을까요?</h2>
      <p>이 기기에 작성한 실제 연습의 표시·이유·수정을 함께 확인해요.</p>
    </div>
    <dl className="tk-overview__counts">
      <div><dd className="num">{pending}</dd><dt>검토할 응답</dt></div>
      <div><dd className="num">{latest.length + progressive.length}</dd><dt>기록된 활동</dt></div>
      <div><dd className="num">{revisions}</dd><dt>다시 살필 응답</dt></div>
    </dl>
    <Button variant={pending > 0 ? "primary" : "secondary"} onClick={onReview}>생각 살펴보기<ArrowRight size={18} /></Button>
  </section>;
}

export function RecentThinkingFeedback({ onOpen }: { onOpen: () => void }) {
  const attempts=useLearningJourney(s=>s.attempts);
  const sessions=useReadingWorkspace(s=>s.sessions);
  const feedback=[...attempts.flatMap(a=>Object.values(a.responses).flatMap(r=>r.submissions.slice(-1).flatMap(s=>s.review?[s.review]:[]))),...collectThinkingRecords(sessions).flatMap(r=>r.last.review?[r.last.review]:[])].sort((a,b)=>b.at.localeCompare(a.at))[0];
  if(!feedback)return null;
  return <Notice className="tk-recent" icon={<MessageCircle size={22} />} title="선생님과 이어가는 생각"
    action={<Button variant="ghost" onClick={onOpen}>내 생각과 함께 보기<ArrowRight size={16} /></Button>}>{feedback.note}</Notice>;
}

const quickNotes = ["근거와 설명이 잘 이어졌어요.", "어느 문단에서 알았는지 한 번 더 써 볼까요?", "빠진 조건이 있어요. 근거 문단을 다시 읽어 봐요."];

/* 저장하면 기록의 review 값이 바뀌어 이 칸이 새로 그려진다. 방금 저장했다는 알림은 justSaved로 이어 받는다. */
function ProgressiveReview({ submission, onSave, justSaved }: { submission: ProgressiveSubmission; onSave: (review: NonNullable<ProgressiveSubmission["review"]>) => void; justSaved?: boolean }) {
  const [outcome,setOutcome] = useState(submission.review?.outcome || "");
  const [note,setNote] = useState(submission.review?.note || "");
  // 설명 4기준은 선택이다. 매기다 만 점수는 저장하지 않는다.
  const [rubric,setRubric] = useState<RubricDraft>(submission.review?.rubric?.length === blankRubric().length ? submission.review.rubric : blankRubric());
  const rubricPartial = rubric.some(v => v != null) && !rubricReady(rubric);
  const failed = useReadingStorageStatus(s => s.failed);
  const [saved,setSaved] = useState(!!justSaved);
  return <section className="tk-review">
    <div>
      <h4 className="tk-h">이 응답에서 확인한 읽기 방법</h4>
      <p className="tk-quiet">고른 구절과 설명이 연결되는지, 조건과 관계를 적절히 살폈는지 확인해 주세요.</p>
    </div>
    <Field label="수행 확인">
      <Select value={outcome} onChange={e=>{setOutcome(e.target.value);setSaved(false);}}>
        <option value="">검토 전</option>
        <option value="success">{reviewOutcomeLabels.success} · 이번 설명과 근거가 이어짐</option>
        <option value="needs_support">{reviewOutcomeLabels.needs_support} · 다음 지도가 필요함</option>
      </Select>
    </Field>
    <div className="tk-quick" role="group" aria-label="자주 쓰는 피드백">
      {quickNotes.map(text => <button key={text} type="button" onClick={() => { setNote(note ? `${note} ${text}` : text); setSaved(false); }}>{text}</button>)}
    </div>
    <Field label="구절·이유에 대한 피드백과 다음 질문">
      <TextArea rows={3} value={note} onChange={e=>{setNote(e.target.value);setSaved(false);}} placeholder="어느 구절을 다시 보면 좋을지 구체적으로 남겨요." />
    </Field>
    <Disclosure summary={`설명 4기준으로 매기기(선택)${rubricReady(rubric) ? ` · ${rubric.reduce((a, b) => a + b, 0)}점` : ""}`}>
      <RubricInput value={rubric} onChange={next => { setRubric(next); setSaved(false); }} />
      <p className="tk-quiet">{rubricPartial ? "네 기준을 모두 매기거나 모두 비워 주세요." : "매기면 걸음마다 점수가 함께 남아요. 같은 글의 연습이라 성취 확인의 점수와 합치지 않습니다."}</p>
    </Disclosure>
    <div className="ui-form__actions tk-review__actions">
      <Button disabled={!outcome || !note.trim() || rubricPartial} onClick={()=>{onSave({outcome:outcome as "success" | "needs_support",note:note.trim(),at:new Date().toISOString(),...(rubricReady(rubric)?{rubric:[...rubric]}:{})});setSaved(true);}}><Check size={18} strokeWidth={3} />검토와 피드백 남기기</Button>
    </div>
    {saved && <Notice tone={failed ? "danger" : "ok"} role={failed ? "alert" : "status"}>{failed?"기기에 저장하지 못했습니다. 피드백을 복사해 주세요.":"이 기기의 학생·학부모 기록에 피드백을 반영했어요."}</Notice>}
  </section>;
}

const statusOf = (r: ThinkingRecord) => r.last.review
  ? <Chip tone={r.last.review.outcome === "success" ? "ok" : "warn"}>{reviewLabel(r.last.review)}</Chip>
  : <Chip tone="action">{reviewLabel(null)}</Chip>;
const contextOf = (r: ThinkingRecord) =>
  `${r.lesson.grade}학년 · ${readingLevelLabels[r.level]} · ${r.last.support === "guided" ? "도움과 함께" : "질문 도움 없이"} · 같은 글의 연습 · ${new Date(r.last.at).toLocaleDateString("ko-KR", { timeZone: "Asia/Seoul" })}`;

function CaseSource({ record }: { record: ThinkingRecord }) {
  const { last, passage } = record;
  return <section className="tk-source">
    <h4 className="tk-h">살펴본 본문</h4>
    {last.passageSnapshot
      ? passage.paragraphs.filter(p=>last.evidence.includes(p.id)||p.sentences.some(s=>last.annotations.some(a=>a.sentenceId===s.id))).map(p=><p key={p.id} className="tk-para">{p.sentences.map(s=><MarkedSentence key={s.id} text={s.text} marks={last.annotations.filter(a=>a.sentenceId===s.id)}/>)}</p>)
      : <p className="tk-quiet">이전 형식의 기록입니다. 저장한 원문이 없어 당시 표시한 인용문을 보여드려요.</p>}
    <AnnotationNotes annotations={last.annotations} passage={last.passageSnapshot||{...passage,paragraphs:[]}}/>
  </section>;
}

function CaseThought({ record, teacher }: { record: ThinkingRecord; teacher?: boolean }) {
  const { response, last } = record;
  const first = response.submissions[0];
  const revised = response.submissions.length > 1;
  return <section className="tk-thought">
    <h4 className="tk-h">{revised ? "생각은 이렇게 달라졌어요" : teacher ? "학생의 설명" : "내 설명"}</h4>
    {revised && <blockquote className="tk-quote" data-kind="first"><small>처음 생각</small><p>{first.reason}</p></blockquote>}
    <blockquote className="tk-quote"><small>{revised ? "고친 생각" : "직접 남긴 생각"}</small><p>{last.reason}</p></blockquote>
    {last.review && <div className="tk-feedback"><MessageCircle size={18} aria-hidden="true" /><div><b>선생님 피드백</b><p>{last.review.note}</p></div></div>}
  </section>;
}

/* 교사: 왼쪽 목록에서 고르고 오른쪽에서 읽고 피드백을 남긴다. 좁은 화면에서는 목록과 상세를 번갈아 본다. */
function TeacherRecords({ records, onlyPending }: { records: ThinkingRecord[]; onlyPending: boolean }) {
  const [showAll, setShowAll] = useState(false);
  const [selectedId, setSelectedId] = useState(() => (records.find(r => !r.last.review) || records[0])?.last.id);
  const [view, setView] = useState<"list" | "detail">("list");
  const [savedId, setSavedId] = useState("");
  const visible = showAll ? records : records.slice(0, 6);
  const record = visible.find(r => r.last.id === selectedId) || visible[0];
  if (!record) return <EmptyState art={<SceneShelf />} title={onlyPending ? "검토 대기 응답이 없어요" : "아직 남긴 생각이 없어요"}
    action={!onlyPending && <a className="ui-btn ui-btn--soft" href="#/student/library">학생 화면에서 글 읽어 보기<ArrowRight size={18} /></a>}>
    {onlyPending ? "모든 응답을 보려면 ‘검토 전만 보기’를 꺼 주세요." : "학생 화면에서 글을 읽고 설명을 쓰면 이곳에서 처음 생각과 고친 생각을 검토할 수 있어요."}
  </EmptyState>;
  const { q, last, response, passage } = record;
  const numberOf = (id: string) => passage.paragraphs.findIndex(p => p.id === id) + 1;
  const missing = q.evidence.filter(id => !last.evidence.includes(id)).map(numberOf).filter(n => n > 0);
  return <div className="tk-rv" data-view={view}>
    <div className="tk-rv__list">
      <ul>
        {visible.map(r => <li key={r.last.id}>
          <button type="button" className="tk-rv__item" aria-current={r === record ? "true" : undefined} onClick={() => { setSelectedId(r.last.id); setSavedId(""); setView("detail"); }}>
            <span className="tk-rv__text"><b>{r.lesson.title}</b><small>{r.q.skill} · {new Date(r.last.at).toLocaleDateString("ko-KR", { timeZone: "Asia/Seoul", month: "long", day: "numeric" })}</small></span>
            {statusOf(r)}
          </button>
        </li>)}
      </ul>
      {records.length > 6 && <Button variant="ghost" onClick={()=>setShowAll(!showAll)}>{showAll?"최근 기록만 보기":`기록 ${records.length}개 모두 보기`}</Button>}
    </div>
    <article className="tk-rv__detail" aria-label="설명 검토">
      <button type="button" className="ui-btn ui-btn--ghost tk-rv__back" onClick={() => setView("list")}><ArrowLeft size={18} />목록</button>
      <header className="tk-case__head">
        <p className="tk-case__context">{record.lesson.title} · {contextOf(record)}</p>
        <div className="tk-case__question"><Chip>{q.skill}</Chip>{statusOf(record)}</div>
        <h3>{q.prompt}</h3>
        <MoveLine record={thinkingMoves(record)} grade={record.lesson.grade} teacher />
      </header>
      <div className="tk-case__cols">
        <div className="tk-case__col">
          <CaseThought record={record} teacher />
          <p className="tk-case__meta">
            {last.choice !== null && <Chip>고른 답: {q.options[last.choice]}</Chip>}
            <Chip>힌트 {last.hintLevel}번</Chip>
            <Chip>{response.submissions.length === 1 ? "처음 낸 답" : `${response.submissions.length}번째 고친 답`}</Chip>
          </p>
          <div>
            <h4 className="tk-h">비교할 예시 설명</h4>
            <p className="tk-example">{q.explanation}<small>다른 표현으로 써도 괜찮아요.</small></p>
          </div>
        </div>
        <div className="tk-case__col">
          <CaseSource record={record} />
          <p className={cx("tk-check", missing.length ? "tk-check--warn" : "tk-check--ok")}>
            {missing.length ? `풀이에 필요한 ${missing.join("·")}문단은 고르지 않았어요.` : "풀이에 필요한 문단을 모두 골랐어요."}
          </p>
        </div>
      </div>
      <ProgressiveReview key={`${last.id}-${last.review?.at||"new"}`} submission={last} justSaved={savedId === last.id}
        onSave={review=>{setSelectedId(last.id);setSavedId(last.id);reviewRecord(record.key,record.archiveIndex,q.id,last.id,review);}}/>
    </article>
  </div>;
}

export function ThinkingPortfolio({ audience }: { audience: "student" | "teacher" | "parent" }) {
  const hasJourney=useLearningJourney(s=>s.attempts.some(a=>Object.values(a.responses).some(r=>r.submissions.length)));
  const sessions = useReadingWorkspace(s => s.sessions);
  const records = useMemo(()=>collectThinkingRecords(sessions),[sessions]);
  const [onlyPending,setOnlyPending] = useState(false);
  const [showAll,setShowAll] = useState(false);
  const filtered = onlyPending ? records.filter(r=>!r.last.review) : records;
  const visible = showAll ? filtered : filtered.slice(0,6);
  return <div className="tk-portfolio">
    {hasJourney&&<LearningEvidenceReport audience={audience}/>}
    {(records.length>0||!hasJourney)&&<section className="tk-section">
      <header className="tk-section__head">
        <div>
          <h2 className="ui-section-title">{audience === "teacher" ? "교과 읽기에서 남긴 생각" : audience === "parent" ? "글을 읽으며 남긴 아이의 생각" : "내가 표시하고 연결한 생각"}</h2>
          <p className="tk-quiet">같은 글에서의 연습과 도움 조건을 함께 보아요. 이 기기에 직접 작성한 기록입니다.</p>
        </div>
        {audience === "teacher" && records.length > 0 && <Checkbox label="검토 전만 보기" checked={onlyPending} onChange={e=>setOnlyPending(e.target.checked)} />}
      </header>
      {records.length > 0 && <div className="tk-moves">
        <h3 className="tk-h">{moveRecordName}</h3>
        <MoveCells summary={audience === "parent" ? moveSummaryForParent(thinkingMoveSummary(records)) : thinkingMoveSummary(records)} audience={audience} period="이 기기에 남은 기록에서 센" />
      </div>}
      {audience === "teacher"
        ? <TeacherRecords key={onlyPending ? "pending" : "all"} records={filtered} onlyPending={onlyPending} />
        : <>
          {!visible.length && <EmptyState art={<SceneShelf />} title="아직 남긴 생각이 없어요"
            action={audience === "student" && <Button variant="soft" onClick={()=>useCoursewareStore.getState().setStudentMode("progressive")}>읽기 연습 시작<ArrowRight size={18} /></Button>}>
            글에 표시하고 내 생각을 설명하면 이곳에서 처음 생각과 수정한 생각을 만날 수 있어요.
          </EmptyState>}
          {visible.map(record => <Disclosure key={record.last.id} className="tk-case"
            summary={<span className="tk-case__sum"><b>{record.lesson.title}</b><small>{record.q.skill}</small></span>} aside={statusOf(record)}>
            <p className="tk-case__context">{contextOf(record)}</p>
            <h3 className="tk-case__prompt">{record.q.prompt}</h3>
            {audience === "student" && <MoveLine record={thinkingMoves(record)} grade={record.lesson.grade} />}
            <div className="tk-case__cols">
              <CaseSource record={record} />
              <CaseThought record={record} />
            </div>
          </Disclosure>)}
          {filtered.length>6&&<Button variant="secondary" onClick={()=>setShowAll(!showAll)}>{showAll?"최근 기록만 보기":`기록 ${filtered.length}개 모두 보기`}</Button>}
        </>}
    </section>}
  </div>;
}
