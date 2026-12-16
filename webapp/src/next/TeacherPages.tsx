import React, { useEffect, useMemo, useState } from "react";
import { ArrowLeft, ArrowRight, Check, Plus } from "lucide-react";
import { firebaseMode } from "../services/appMode";
import {
  Avatar, Button, Card, Chip, Drawer, EmptyState, Field, FilterChips, KeyValues, Meter, Notice, PageHeader, SampleMark, SearchField, Segmented,
  Select, Tabs, TextArea, useToast,
} from "../ui";
import { Cover, SceneShelf, subjectLabel, type Subject } from "../ui/art";
import { revisedLessonForSlot } from "../data/corpusReading";
import { demoClasses, demoConsultations, demoLesson, demoMetrics, demoStudents, type DemoStudent } from "../data/demoAcademy";
import { demoReportRecords, reportWeeks } from "../data/demoReportRecords";
import { findLesson } from "../data/lessonCatalog";
import type { ProgressiveLesson } from "../data/progressiveReading";
import { useCoursewareStore } from "../store/useCoursewareStore";
import { useDemoAcademy } from "../store/useDemoAcademy";
import { useLearningJourney } from "../store/useLearningJourney";
import { usePracticeState, useReadingWorkspace } from "../store/useReadingWorkspace";
import {
  DemoEvidence, DemoClassPicker, DemoStageProfile, DemoStatus, TeacherDemoReview, TeacherDemoRoster,
} from "../components/common/AcademyDemo";
import { CurriculumLibrary } from "../components/common/CurriculumLibrary";
import { TeacherQuantifiedReport } from "../components/common/QuantifiedReport";
import { ThinkingPortfolio, collectThinkingRecords, useThinkingPending } from "../components/common/ThinkingPortfolio";
import { lessonById, lessonHref, passageOf, questionsOf, useGradeLessons, type LessonCard } from "./data";
import { LessonTile } from "./parts";
import { go } from "./shell";
import "./teacher.css";

/** 교사 화면. 반·학생·활동 숫자는 가상 학원(demoAcademy)의 예시 자료이고, 글과 질문, 이 브라우저에서 쓴 기록은 실제다. */

const sampleNote = <p className="tt-sample"><SampleMark />실제 학급 기록이 아닌 예시 자료예요.</p>;
const useSelectedClass = () => {
  const { selectedClassId } = useDemoAcademy();
  const cls = demoClasses.find(c => c.id === selectedClassId)!;
  return { cls, students: demoStudents.filter(s => s.classId === selectedClassId) };
};
const dateLabel = (iso: string) => { const [, m, d] = iso.split("-"); return `${Number(m)}월 ${Number(d)}일`; };

/* ── 반·학생 ── */
export function TeacherClass({ studentId }: { studentId?: string }) {
  const { cls, students } = useSelectedClass();
  const { selectStudent } = useDemoAcademy();
  const student = studentId ? demoStudents.find(s => s.id === studentId) : undefined;
  // 주소로 바로 들어온 학생이 다른 반이면 반도 함께 맞춘다.
  useEffect(() => { if (student && student.classId !== cls.id) selectStudent(student.id); }, [student, cls.id, selectStudent]);
  const openStudent = (id: string, path: string) => { selectStudent(id); go(path); };

  return <>
    <PageHeader title="반·학생" sub={`${cls.name} · ${cls.grade}학년 · ${students.length}명 · ${cls.teacher} 선생님`} aside={<>
      {sampleNote}
      <a className="ui-btn ui-btn--secondary" href="#/teacher/reports">기간별 리포트<ArrowRight size={18} /></a>
    </>} />
    <TeacherDemoRoster onReview={() => go("teacher/responses/class")} onOpen={s => go(`teacher/class/${s.id}`)} />
    <Drawer open={!!student} onClose={() => go("teacher/class")} title={student ? `${student.name} 학생` : ""}
      footer={student && <>
        <Button variant="ghost" onClick={() => openStudent(student.id, "parent")}>학부모 화면</Button>
        <Button variant="secondary" onClick={() => openStudent(student.id, "teacher/reports")}>기간별 리포트</Button>
        <Button onClick={() => openStudent(student.id, "teacher/responses/class")}>{student.status === "submitted" ? "응답 검토하기" : "검토 화면 열기"}<ArrowRight size={18} /></Button>
      </>}>
      {student && <StudentDetail student={student} />}
    </Drawer>
  </>;
}

function StudentDetail({ student }: { student: DemoStudent }) {
  const { reviews, releases, consultationNotes } = useDemoAcademy();
  const cls = demoClasses.find(c => c.id === student.classId)!;
  const review = reviews[student.id];
  const reviewed = student.reviewed || !!review;
  const shared = student.published || !!releases[student.id];
  const consult = demoConsultations.find(c => c.studentId === student.id);
  return <>
    <div className="tp-who">
      <Avatar name={student.name} />
      <p><b>{student.name}</b><small>{cls.name} · {student.grade}학년 · {student.attendance === "present" ? "오늘 출석" : student.attendance === "late" ? "오늘 지각" : "아직 출석 전"}</small></p>
      <DemoStatus student={student} />
    </div>
    <Notice tone="sample">가상 학생의 예시 기록이에요. 검토와 리포트 반영은 이 브라우저에만 남아요.</Notice>
    <KeyValues items={[
      { k: "다음 수업 목표", v: review?.next || student.focus },
      { k: "오늘 받은 도움", v: student.help },
      { k: "학부모 리포트", v: shared ? "오늘 피드백까지 반영됨" : reviewed ? "검토 끝, 아직 반영 전" : "검토 뒤에 반영할 수 있어요" },
    ]} />
    <section>
      <h3 className="tp-h">기준별 설명 점수 · 최근 7일</h3>
      <DemoStageProfile student={student} />
    </section>
    <section>
      <h3 className="tp-h">오늘의 응답</h3>
      {student.status === "submitted" ? <DemoEvidence student={student} />
        : <p className="nx-quiet">{student.status === "learning" ? "지금 읽고 생각을 정리하고 있어요." : "아직 수업을 시작하기 전이에요."} 오늘 읽을 글은 ‘{demoLesson(student).title}’이에요.</p>}
    </section>
    {student.status === "submitted" && <section>
      <h3 className="tp-h">선생님 피드백</h3>
      {reviewed ? <p className="tp-feedback">{review?.note || student.teacherNote}
        <small>{review ? `${new Date(review.savedAt).toLocaleDateString("ko-KR", { month: "long", day: "numeric" })}에 이 브라우저에서 저장` : "예시로 들어 있는 피드백"}</small></p>
        : <p className="nx-quiet">아직 검토 전이에요. ‘응답 검토하기’에서 점수와 피드백을 남길 수 있어요.</p>}
    </section>}
    {consult && <section>
      <h3 className="tp-h">보호자 상담 예정</h3>
      <p className="tp-feedback"><b>{consult.date} {consult.time} · {consult.topic}</b>{consultationNotes[consult.id] || consult.note}
        <small>상담 메모는 <a href="#/director?view=consult">원장 화면의 상담 일정</a>에서 고쳐요.</small></p>
    </section>}
  </>;
}

/* ── 과제 ── */
/* 학생 체험 과제함(useCoursewareStore.assignments)에는 옛 수업 번호가 있으면 그 번호로, 없으면 글 번호로 넣는다. */
const slotOfLesson = (lesson?: ProgressiveLesson) => lesson?.sourcePassageId?.match(/^passage:(.+):001$/)?.[1];
const taskIdOf = (lesson: ProgressiveLesson) => slotOfLesson(lesson) || lesson.id;
const taskHref = (slotId: string) => {
  if (lessonById(slotId)) return lessonHref(slotId);
  const revised = revisedLessonForSlot(slotId);
  return revised ? lessonHref(revised.id) : `#/student/${slotId.includes("-COM-") ? "common" : "studio"}/${encodeURIComponent(slotId)}`;
};
const DEFAULT_GUIDE = "글에서 찾은 근거와 그 이유를 내 말로 설명해 보세요.";

export function TeacherAssign({ presetLessonId }: { presetLessonId?: string }) {
  const assignments = useCoursewareStore(s => s.assignments);
  const [tab, setTab] = useState<"box" | "class">("box");
  const [creating, setCreating] = useState(!!presetLessonId);
  // 글 서재에서 "과제로 내기"로 들어오면 그 글을 고른 채로 만들기 창을 연다.
  useEffect(() => { if (presetLessonId) setCreating(true); }, [presetLessonId]);
  const [freshId, setFreshId] = useState("");
  const [toast, showToast] = useToast();
  const close = () => { setCreating(false); if (presetLessonId) go("teacher/assign"); };
  const create = (lesson: ProgressiveLesson, guide: string) => {
    const ok = useCoursewareStore.getState().assignTaskToStudent({
      title: lesson.title, slotId: taskIdOf(lesson), type: "reading", assignedBy: "체험 선생님", dueDate: "체험 과제", trapWarning: guide,
    });
    if (ok) { setFreshId(useCoursewareStore.getState().assignments[0]?.id || ""); setTab("box"); }
    close();
    showToast(ok ? "이 기기의 학생 체험 과제함에 수업을 추가했습니다." : "이 자료를 추가할 수 없습니다. 게시 상태와 수업 코드를 확인해 주세요.");
  };

  return <>
    <PageHeader title="과제" sub="글을 골라 과제로 내고, 반의 활동 현황을 살펴봐요."
      aside={<Button onClick={() => setCreating(true)}><Plus size={18} />새 과제 만들기</Button>} />
    <Tabs label="과제 묶음" value={tab} onChange={setTab} options={[
      { value: "box", label: "학생 체험 과제함", count: assignments.length }, { value: "class", label: "예시 반 활동" },
    ]} />
    {tab === "box" ? <>
      <Notice>여기서 낸 과제는 이 기기의 학생 체험 과제함에만 들어가요. 실제 학생에게 배정하거나 전송하지 않습니다.</Notice>
      {assignments.length ? <ul className="tp-assign">
        {assignments.map(a => {
          // 학생이 실제로 열게 되는 새 읽기 수업의 제목을 먼저 보여 준다.
          const revised = revisedLessonForSlot(a.slotId) || lessonById(a.slotId);
          const title = revised?.title || a.title;
          return <li key={a.id} className="tp-assign__item">
          <Cover text={`${revised?.concept || ""} ${title}`} title={title} className="tp-assign__cover" />
          <div className="tp-assign__main">
            <p className="tp-assign__title"><b>{title}</b>{a.id === freshId && <Chip tone="ink">방금 만듦</Chip>}</p>
            <p className="tp-assign__meta">{a.slotId.includes("-COM-") ? "기초 생각 연습" : "교과 개념 읽기"} · {a.assignedBy} · {a.dueDate}</p>
            {a.trapWarning && <p className="tp-assign__guide">{a.trapWarning}</p>}
          </div>
          <Chip tone={a.status === "completed" ? "ok" : undefined}>{a.status === "completed" ? "끝냄" : "할 일"}</Chip>
          {(findLesson(a.slotId) || lessonById(a.slotId)) && <a className="ui-btn ui-btn--secondary" href={taskHref(a.slotId)}>학생 화면으로 열기</a>}
        </li>;
        })}
      </ul> : <EmptyState art={<SceneShelf />} title="과제함이 비어 있어요" action={<Button variant="soft" onClick={() => setCreating(true)}>새 과제 만들기</Button>} />}
    </> : <ClassActivities />}
    {creating && <NewAssignment key={presetLessonId || "new"} presetLessonId={presetLessonId} onClose={close} onCreate={create} />}
    {toast}
  </>;
}

/** 예시 반에 낸 활동과 제출 현황. 리포트와 같은 예시 활동 기록(demoReportRecords)에서 센다. */
function ClassActivities() {
  const { cls, students } = useSelectedClass();
  const { reviews, releases } = useDemoAcademy();
  const [when, setWhen] = useState<"week" | "past">("week");
  const [toast, showToast] = useToast();
  const thisWeek = reportWeeks[reportWeeks.length - 1];
  const activities = useMemo(() => {
    const byKey = new Map<string, { key: string; title: string; date: string; assigned: number; done: number }>();
    for (const r of demoReportRecords(students, reviews, releases)) {
      const key = r.id.split(":").slice(1).join(":");
      const item = byKey.get(key) || { key, title: r.title, date: r.date, assigned: 0, done: 0 };
      item.assigned += 1;
      if (r.initial) item.done += 1;
      byKey.set(key, item);
    }
    return [...byKey.values()].reverse();
  }, [cls.id, reviews, releases]);
  const today = activities[0];
  const shown = activities.filter(a => (a.date >= thisWeek.start) === (when === "week"));
  return <>
    <DemoClassPicker />
    <div className="tp-bar">
      <Segmented label="활동 기간" value={when} onChange={setWhen} options={[
        { value: "week", label: `이번 주 ${activities.filter(a => a.date >= thisWeek.start).length}` },
        { value: "past", label: `지난 3주 ${activities.filter(a => a.date < thisWeek.start).length}` },
      ]} />
      {sampleNote}
    </div>
    <ul className="tp-assign">
      {shown.map(a => {
        const left = a.assigned - a.done;
        return <li key={a.key} className="tp-assign__item">
          <Cover text={`${cls.grade}학년 ${a.title}`} className="tp-assign__cover" />
          <div className="tp-assign__main">
            <p className="tp-assign__title"><b>{a.title}</b>{a === today && <Chip tone="ink">오늘 수업</Chip>}</p>
            <p className="tp-assign__meta">{cls.name} 전체 · {dateLabel(a.date)}</p>
            <Meter value={a.done} max={a.assigned} label={`${a.title} 제출한 학생`} />
            <p className="tp-assign__meta num">{a.assigned}명 중 {a.done}명 제출</p>
          </div>
          {a === today ? <>
            {left > 0 && <Button variant="ghost" onClick={() => showToast(`예시 화면이라 실제 알림은 가지 않아요. (아직 제출 전인 학생 ${left}명)`)}>제출 전 {left}명에게 알림</Button>}
            <Button variant="secondary" onClick={() => go("teacher/responses/class")}>응답 검토</Button>
          </> : <Chip tone={left ? undefined : "ok"}>{left ? `${left}명 미제출` : "모두 제출"}</Chip>}
        </li>;
      })}
    </ul>
    {toast}
  </>;
}

function NewAssignment({ presetLessonId, onClose, onCreate }: { presetLessonId?: string; onClose: () => void; onCreate: (lesson: ProgressiveLesson, guide: string) => void }) {
  const { cls } = useSelectedClass();
  const preset = presetLessonId ? lessonById(presetLessonId) : undefined;
  const [grade, setGrade] = useState(preset?.grade || cls.grade);
  const cards = useGradeLessons(grade);
  const lessons = cards;
  const [lessonId, setLessonId] = useState(preset ? preset.id : "");
  const [guide, setGuide] = useState(DEFAULT_GUIDE);
  const [query, setQuery] = useState("");
  const shown = lessons.filter(c => !query.trim() || `${c.title} ${c.lesson.concept}`.includes(query.trim()));
  const picked = lessonId ? lessonById(lessonId) : undefined;

  return <Drawer open onClose={onClose} title="새 과제 만들기"
    footer={<>
      <Button variant="ghost" onClick={onClose}>취소</Button>
      <Button disabled={!picked} onClick={() => picked && onCreate(picked, guide)}>체험 과제함에 추가<ArrowRight size={18} /></Button>
    </>}>
    <section className="tp-field">
      <h3 className="tp-h"><i>1</i>읽을 글</h3>
      <div className="tp-pickbar">
        <Select aria-label="학년" value={grade} onChange={e => { setGrade(Number(e.target.value)); setLessonId(""); }}>
          {[1, 2, 3, 4, 5, 6].map(g => <option key={g} value={g}>{g}학년</option>)}
        </Select>
        <SearchField label="글 제목 찾기" value={query} onChange={setQuery} />
      </div>
      <div className="tp-pick" role="radiogroup" aria-label="읽을 글">
        {shown.map(card => <label key={card.id} className="tp-pick__item" data-on={lessonId === card.id ? "" : undefined}>
          <input type="radio" className="sr-only" name="assign-lesson" checked={lessonId === card.id} onChange={() => setLessonId(card.id)} />
          <Cover text={`${card.lesson.concept} ${card.title}`} title={card.title} className="tp-list__cover" />
          <span><b>{card.title}</b><small>{card.lesson.grade}학년 · {card.subjectName} · 문단 {card.paragraphs}개</small></span>
          {lessonId === card.id && <Check size={20} strokeWidth={3} aria-hidden="true" />}
        </label>)}
        {!shown.length && <p className="nx-quiet">{query.trim() ? `‘${query}’에 맞는 글이 없어요.` : "이 학년에는 과제로 낼 수 있는 글이 없어요."}</p>}
      </div>
    </section>
    <section className="tp-field">
      <h3 className="tp-h"><i>2</i>수업 안내</h3>
      <TextArea rows={3} value={guide} onChange={e => setGuide(e.target.value)} aria-label="수업 안내" spellCheck={false} />
    </section>
    <Notice>이 기기의 학생 체험 과제함에 추가됩니다. 실제 학생에게 배정하거나 전송하지 않습니다.</Notice>
  </Drawer>;
}

/* ── 글 서재 ── */
export function TeacherLibrary({ view }: { view?: string }) {
  const { cls } = useSelectedClass();
  const [grade, setGrade] = useState(String(cls.grade));
  const cards = useGradeLessons(Number(grade));
  const [subject, setSubject] = useState<"all" | Subject>("all");
  const [query, setQuery] = useState("");
  const [openId, setOpenId] = useState<string | null>(null);
  const subjects = (Object.keys(subjectLabel) as Subject[]).filter(s => cards.some(c => c.subject === s));
  const shown = cards.filter(c => (subject === "all" || c.subject === subject) && (!query.trim() || `${c.title} ${c.lesson.concept}`.includes(query.trim())));
  const opened = cards.find(c => c.id === openId);
  const tab = view === "curriculum" ? "curriculum" : "lessons";

  return <>
    <PageHeader title="글 서재" sub={tab === "lessons" ? `${grade}학년 글 ${cards.length}편` : "교과서 단원에 맞춘 지문을 찾아요."}
      aside={tab === "lessons" && <SearchField label="글 제목 찾기" value={query} onChange={setQuery} />} />
    <Tabs label="서재 묶음" value={tab} onChange={v => go(v === "curriculum" ? "teacher/library/curriculum" : "teacher/library")} options={[
      { value: "lessons", label: "읽기 수업 글" }, { value: "curriculum", label: "교과 지문 찾기" },
    ]} />
    {tab === "curriculum" ? <CurriculumLibrary /> : <>
      <div className="tp-bar">
        <Segmented label="학년" value={grade} onChange={v => { setGrade(v); setSubject("all"); }}
          options={[1, 2, 3, 4, 5, 6].map(g => ({ value: String(g), label: `${g}학년` }))} />
        <FilterChips label="교과" value={subject} onChange={setSubject}
          options={[{ value: "all" as const, label: "모든 교과" }, ...subjects.map(s => ({ value: s, label: subjectLabel[s] }))]} />
      </div>
      {shown.length
        ? <ul className="tp-grid">{shown.map(card => <li key={card.id}><LessonTile card={card} onOpen={() => setOpenId(card.id)} /></li>)}</ul>
        : <EmptyState art={<SceneShelf />} title="여기에 맞는 글이 없어요" action={<Button variant="soft" onClick={() => { setSubject("all"); setQuery(""); }}>모든 글 보기</Button>} />}
    </>}
    <Drawer open={!!opened} onClose={() => setOpenId(null)} title="글 미리 보기"
      footer={opened && <>
        <a className="ui-btn ui-btn--secondary" href={lessonHref(opened.id)}>학생 화면으로 열기</a>
        <Button onClick={() => go(`teacher/assign/new/${encodeURIComponent(opened.id)}`)}>과제로 내기<ArrowRight size={18} /></Button>
      </>}>
      {opened && <LessonPreview card={opened} />}
    </Drawer>
  </>;
}

function LessonPreview({ card }: { card: LessonCard }) {
  const first = passageOf(card.lesson).paragraphs[0]?.sentences[0].text || "";
  return <>
    <Cover text={`${card.lesson.concept} ${card.title}`} title={card.title} className="tp-preview__cover" />
    <div className="tp-preview__head">
      <Chip tone={card.subject}>{card.subjectName}</Chip>
      <h3>{card.title}</h3>
      <p>{card.lesson.grade}학년 · {card.topic || card.subjectName} · 문단 {card.paragraphs}개 · 질문 {card.questions}개</p>
    </div>
    <section>
      <h3 className="tp-h">첫 문단</h3>
      <p className="tp-excerpt">{first}</p>
    </section>
    <section>
      <h3 className="tp-h">질문 구성</h3>
      <ol className="tp-questions">
        {questionsOf(card.lesson).map((q, i) => <li key={q.id}><span className="num">{i + 1}</span><p><Chip>{q.skill}</Chip>{q.prompt}</p></li>)}
      </ol>
    </section>
    {!!card.lesson.vocabulary.length && <section>
      <h3 className="tp-h">낱말 풀이</h3>
      <ul className="tp-vocab">{card.lesson.vocabulary.map(v => <li key={v.word}><b>{v.word}</b>{v.meaning}</li>)}</ul>
    </section>}
  </>;
}

/* ── 검토 ── */
/* 예전 연습 화면에서 이 기기에 남긴 초안과 그에 대한 검토 메모. 저장 칸은 그대로 쓴다. */
function ReviewNote({ draftKey, text }: { draftKey: string; text: string }) {
  const lesson = findLesson(draftKey.split(":")[0]);
  const [comment, setComment] = usePracticeState(draftKey.split(":")[0], "review:" + draftKey, "");
  const [saved, setSaved] = useState(false);
  return <article className="tp-draft">
    <header><h3>{lesson && "real_csat_test" in lesson ? lesson.real_csat_test.passage_title : "생각 연습"}</h3><Chip>기기 내 초안</Chip></header>
    <blockquote>{text}</blockquote>
    <Field label="검토 메모" hint="메모는 이 기기에 자동 보관됩니다. 학생에게 전송되지 않습니다.">
      <TextArea rows={3} value={comment} onChange={e => { setComment(e.target.value); setSaved(false); }} placeholder="학생이 찾은 근거와 연결한 이유를 살펴보고 메모하세요." />
    </Field>
    <Button variant="secondary" onClick={() => setSaved(true)}><Check size={18} />{saved ? "메모를 보관했어요" : "기기에 메모 보관"}</Button>
  </article>;
}

export function TeacherReview({ tab }: { tab?: string }) {
  const { students } = useSelectedClass();
  const { reviews, teacherView } = useDemoAcademy();
  const pendingMine = useThinkingPending();
  const sessions = useReadingWorkspace(s => s.sessions);
  const hasJourney = useLearningJourney(s => s.attempts.some(a => Object.values(a.responses).some(r => r.submissions.length)));
  const hasMine = useMemo(() => collectThinkingRecords(sessions).length > 0, [sessions]) || hasJourney;
  const drafts = Object.entries(useCoursewareStore(s => s.responseDrafts)).filter(([, text]) => text.trim());
  // 주소에 묶음이 없으면: 원장 화면에서 학생을 골라 넘어왔을 때는 예시 반, 실제 기록이 있으면 실제 기록부터.
  const [fallback] = useState(() => (teacherView !== "review" && hasMine ? "mine" : "class"));
  const current = tab === "mine" || tab === "class" ? tab : fallback;

  return <>
    <PageHeader title="검토" sub="학생이 쓴 설명을 읽고 근거와 이어졌는지 확인해요." aside={current === "class" && sampleNote} />
    <Tabs label="검토할 기록" value={current} onChange={v => go(`teacher/responses/${v}`)} options={[
      { value: "mine", label: "내 브라우저의 실제 기록", count: pendingMine },
      { value: "class", label: "예시 반 기록", count: demoMetrics(students, reviews).pending },
    ]} />
    {current === "class" ? <TeacherDemoReview /> : <>
      <ThinkingPortfolio audience="teacher" />
      {!!drafts.length && <Card title="이 기기에서 직접 작성한 연습 기록" className="tp-drafts">
        {drafts.map(([key, text]) => <ReviewNote key={key} draftKey={key} text={text} />)}
      </Card>}
    </>}
  </>;
}

/* ── 리포트(반·학생 아래) ── */
export function TeacherReports() {
  return <>
    <PageHeader title="학습 리포트" sub="예시 반과 학생의 제출, 근거 찾기, 설명 점수를 기간별로 봐요." aside={<>
      {sampleNote}
      <a className="ui-btn ui-btn--ghost" href="#/teacher/class"><ArrowLeft size={18} />반·학생</a>
    </>} />
    {firebaseMode && <Notice tone="info" action={<a className="ui-btn ui-btn--primary" href="#/reports">실제 리포트 열기<ArrowRight size={18} /></a>}
      title="이 화면은 예시입니다">학원 학생들이 계정에 남긴 읽기 기록과 모의고사로 센 리포트는 따로 있어요.</Notice>}
    <TeacherQuantifiedReport />
    <Notice action={<a className="ui-btn ui-btn--soft" href="#/teacher/responses/mine">실제 기록 보기<ArrowRight size={18} /></a>}
      title="이 브라우저에서 직접 쓴 기록은 따로 있어요">학생 화면에서 읽고 쓴 실제 기록과 그 과정 리포트는 검토 화면에서 볼 수 있어요.</Notice>
  </>;
}
