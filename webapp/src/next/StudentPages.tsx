import React, { useMemo, useState } from "react";
import { ArrowRight, ChevronDown, ChevronRight, ClipboardCheck, Compass, Eye, EyeOff, Map as MapIcon, MessageCircle, Puzzle } from "lucide-react";
import { Button, Card, Chip, EmptyState, FilterChips, Meter, Notice, PageHeader, SampleMark, SearchField, Segmented, Stages, Tabs } from "../ui";
import { Cover, ObjectArt, SceneShelf, coverFor, subjectLabel, type Subject } from "../ui/art";
import { CurriculumLibrary } from "../components/common/CurriculumLibrary";
import { ThinkingPortfolio, collectThinkingRecords } from "../components/common/ThinkingPortfolio";
import { VocabDuelArena } from "../components/student/VocabDuelArena";
import { corpusLessons } from "../data/corpusReading";
import { JOURNEY_GOAL } from "../data/learningJourney";
import { methodLessonsForGrade } from "../data/methodLessons";
import { currentMethodLesson, lastMethodId, methodHref, methodProgress, methodReflections } from "../services/methodLesson";
import { useCoursewareStore } from "../store/useCoursewareStore";
import { useLearningJourney } from "../store/useLearningJourney";
import { useReadingWorkspace } from "../store/useReadingWorkspace";
import type { CommonRemedialSlot, SlotLessonPackage, VocabNote } from "../types/courseware";
import { openSlot, slotTitle, useAssignedWork, useGradeLessons, useMyDrafts, useMyRecord, type AssignedTask, type LessonCard, type LessonState } from "./data";
import { AnswerList, BookTile, LessonTile, TaskRows, stateChip } from "./parts";
import { ShortPractice } from "./ShortPractice";
import { go } from "./shell";
import "./student.css";
import { goalDisplayName } from "../data/goalNames";
import { lessonStageLabels, moveRecordName, questionLadderName, reviewOutcomeLabels, thinkingLessonName } from "../../shared/thinking-process.mjs";
import { MoveCells } from "../components/common/MoveRecord";
import { useThinkingMoves } from "../components/common/ThinkingPortfolio";

/** 학생의 서재·낱말·기록. 화면마다 탭으로 묶음을 나누고, 탭마다 주소가 있다(#/student/library/practice 등). */

const goHome = () => go("student");
const dayLabel = (iso: string) => (iso ? new Date(iso).toLocaleDateString("ko-KR", { month: "long", day: "numeric" }) : "");
const missingLesson = "수업을 찾을 수 없어요. 다른 수업을 선택해 주세요.";
const plainSubject = (subject: string) => subject.replace(/\(.*?\)/g, "").split("/")[0].trim();
const tabPath = (page: string, tab: string, first: string) => (tab === first ? `student/${page}` : `student/${page}/${tab}`);

/* ══════════ 서재 ══════════ */

export type LibraryTab = "books" | "practice" | "lessons" | "all";

/** 서재: 읽을 글, 연습, 교과 수업, 모든 교과 글. */
export function StudentLibrary({ grade, tab = "books", slots, commons }: { grade: number; tab?: LibraryTab; slots: SlotLessonPackage[]; commons: CommonRemedialSlot[] }) {
  const cards = useGradeLessons(grade);
  const [query, setQuery] = useState("");
  const sub = {
    books: `${grade}학년이 읽는 글 ${cards.length}편이 모여 있어요.`,
    practice: "읽는 방법을 익히고, 선생님이 내 준 수업을 이어서 해요.",
    lessons: `${grade}학년 교과 개념을 배우는 수업 ${slots.length}편이에요.`,
    all: "학년과 교과를 골라 다른 글도 찾아볼 수 있어요.",
  }[tab];
  return <>
    <PageHeader title="서재" sub={sub}
      aside={tab === "books" ? <SearchField label="글 제목 찾기" value={query} onChange={setQuery} />
        : tab === "lessons" ? <SearchField label="수업 찾기" value={query} onChange={setQuery} /> : undefined} />
    <Tabs label="서재 묶음" value={tab} onChange={v => go(tabPath("library", v, "books"))} options={[
      { value: "books", label: "읽을 글", count: cards.length }, { value: "practice", label: "연습" },
      { value: "lessons", label: "교과 수업", count: slots.length }, { value: "all", label: "교과 글 찾기" },
    ]} />
    {tab === "books" ? <LibraryBooks cards={cards} query={query} onClear={() => setQuery("")} />
      : tab === "practice" ? <LibraryPractice grade={grade} commons={commons} />
        : tab === "lessons" ? <LibraryLessons slots={slots} query={query} onClear={() => setQuery("")} />
          : <CurriculumLibrary />}
  </>;
}

/* 읽을 글: 내 학년의 모든 글. 읽은 정도와 교과로 거른다. */
function LibraryBooks({ cards, query, onClear }: { cards: LessonCard[]; query: string; onClear: () => void }) {
  const [state, setState] = useState<"all" | LessonState>("all");
  const [subject, setSubject] = useState<"all" | Subject>("all");
  const subjects = useMemo(() => (Object.keys(subjectLabel) as Subject[]).filter(s => cards.some(c => c.subject === s)), [cards]);
  const count = (s: LessonState) => cards.filter(c => c.state === s).length;
  const shown = cards.filter(c => (state === "all" || c.state === state) && (subject === "all" || c.subject === subject)
    && (!query.trim() || `${c.title} ${c.lesson.concept}`.includes(query.trim())));
  const reset = () => { setState("all"); setSubject("all"); onClear(); };

  return <>
    <div className="sp-filters">
      <FilterChips label="읽은 정도" value={state} onChange={setState} options={[
        { value: "all", label: "모든 글", count: cards.length }, { value: "doing", label: "읽는 중", count: count("doing") },
        { value: "new", label: "아직 안 읽음", count: count("new") }, { value: "done", label: "다 읽음", count: count("done") },
      ]} />
      {subjects.length > 1 && <FilterChips label="교과" value={subject} onChange={setSubject}
        options={[{ value: "all" as const, label: "모든 교과" }, ...subjects.map(s => ({ value: s, label: subjectLabel[s] }))]} />}
    </div>
    {shown.length
      ? <ul className="sp-grid">{shown.map(card => <li key={card.id}><LessonTile card={card} showState /></li>)}</ul>
      : <EmptyState art={<SceneShelf />} title="여기에 맞는 글이 없어요" action={<Button variant="soft" onClick={reset}>모든 글 보기</Button>}>
        고른 조건을 바꾸면 다른 글을 볼 수 있어요.
      </EmptyState>}
  </>;
}

/* 연습: 읽는 방법 연습, 생각 과정 수업, 선생님이 내 준 수업, 기초 연습, 다른 활동으로 가는 길. */
function LibraryPractice({ grade, commons }: { grade: number; commons: CommonRemedialSlot[] }) {
  const { tasks, resume } = useAssignedWork();
  const sessions = useReadingWorkspace(s => s.sessions);
  // 생각 과정 수업: 마지막으로 하던 방법 수업, 없으면 이 학년의 첫 수업.
  const method = currentMethodLesson(grade, undefined, lastMethodId(sessions));
  const methodState = method ? methodProgress(method, sessions) : undefined;
  const remembered = methodReflections(sessions, methodLessonsForGrade(grade)).find(r => r.state.reflection.method.trim());
  const [error, setError] = useState("");
  const open = (id: string, type?: string) => setError(openSlot(id, type) ? "" : missingLesson);
  const resumeTask: AssignedTask | undefined = resume && !tasks.some(t => t.slotId === resume.slotId)
    ? { id: "resume", slotId: resume.slotId, type: "reading", title: resume.title, kind: "교과 읽기", grade: resume.grade, opened: true, from: "" } : undefined;
  const startProgressive = () => {
    useReadingWorkspace.getState().save("progressive-preferences", "grade", grade);
    useCoursewareStore.getState().setStudentMode("progressive");
  };

  return <>
    {error && <Notice tone="danger" title={error} />}
    <div className="sp-ways">
      <section className="sp-way" aria-labelledby="way-method">
        <div className="sp-way__art" data-subject="lang"><ObjectArt name="book" /></div>
        <div className="sp-way__text">
          <h2 id="way-method">읽는 방법 연습</h2>
          <p>시범을 보고, 글에 생각을 표시하고, 내 판단을 근거와 이어 봐요. 1~6학년 글을 고를 수 있어요.</p>
          <Stages label="연습 순서" steps={lessonStageLabels.map(label => ({ label, state: "todo" as const }))} />
          <Button size="lg" onClick={startProgressive}>연습 시작<ArrowRight size={20} aria-hidden="true" /></Button>
        </div>
      </section>
      {method && methodState && <section className="sp-way" aria-labelledby="way-journey">
        <div className="sp-way__art" data-subject="science"><ObjectArt name="beaker" /></div>
        <div className="sp-way__text">
          <p className="sp-way__chips"><Chip>{method.grade}학년 글 {method.parts.length}편</Chip>{grade === method.grade && <Chip tone="action">내 학년 수업</Chip>}</p>
          <h2 id="way-journey">{thinkingLessonName}</h2>
          <p><b>{method.strategy.name}</b></p>
          <p>{methodState.state === "doing" ? `${methodState.stage || "하던 곳"}부터 이어갈 수 있어요.`
            : methodState.state === "done" ? "마친 수업이에요. 남긴 기록을 다시 보거나 다른 방법을 고를 수 있어요."
              : "읽는 방법 하나를 시범으로 보고, 글을 바꿔 가며 혼자 써 봐요."}</p>
          {remembered && <p className="nx-quiet">내가 적어 둔 읽는 방법: “{remembered.state.reflection.method.trim()}”</p>}
          <Button variant="secondary" onClick={() => go(methodHref())}>{methodState.state === "doing" ? "이어서 하기" : methodState.state === "done" ? "기록 보기" : "수업 시작"}<ArrowRight size={18} aria-hidden="true" /></Button>
        </div>
      </section>}
    </div>

    {(tasks.length > 0 || resumeTask) && <section aria-labelledby="practice-tasks">
      <div className="sp-head">
        <h2 id="practice-tasks" className="ui-section-title">선생님이 내 준 수업</h2>
        <Chip tone="sample">체험 과제 {tasks.length}개</Chip>
      </div>
      <TaskRows tasks={resumeTask ? [resumeTask, ...tasks] : tasks} grade={grade} onOpen={t => open(t.slotId, t.type)} />
    </section>}

    {commons.length > 0 && <section aria-labelledby="practice-basic">
      <div className="sp-head">
        <h2 id="practice-basic" className="ui-section-title">기초 연습</h2>
        <span className="nx-quiet">낱말과 문장을 읽는 힘을 짧게 연습해요.</span>
      </div>
      <ul className="sp-basics">
        {commons.map((c, i) => <li key={c.code}>
          <button type="button" className="sp-basic" onClick={() => open(c.code)}>
            <span className="sp-basic__no num">{i + 1}</span>
            <strong>{c.title}</strong>
            {sessions[c.code] && <Chip tone="action">해 본 연습</Chip>}
            <ChevronRight size={20} aria-hidden="true" />
          </button>
        </li>)}
      </ul>
    </section>}

    <ShortPractice grade={grade} />

    <section aria-labelledby="practice-more">
      <div className="sp-head"><h2 id="practice-more" className="ui-section-title">더 해 보기</h2></div>
      <ul className="sp-more">
        <li><a className="sp-link" href="#/student/words/game"><Puzzle size={24} aria-hidden="true" /><span><strong>낱말 맞히기</strong><small>뜻을 보고 낱말을 떠올려요</small></span><ChevronRight size={20} aria-hidden="true" /></a></li>
        <li><a className="sp-link" href="#/student/library/map"><MapIcon size={24} aria-hidden="true" /><span><strong>교과 지도</strong><small>여러 교과의 글을 한자리에서 골라요</small></span><ChevronRight size={20} aria-hidden="true" /></a></li>
        <li><a className="sp-link" href="#/student/assessment/start"><Compass size={24} aria-hidden="true" /><span><strong>읽기 출발점 확인 <SampleMark /></strong><small>짧은 글 세 편으로 살펴봐요</small></span><ChevronRight size={20} aria-hidden="true" /></a></li>
        <li><a className="sp-link" href={grade >= 5 ? "#/student/assessment?view=exams" : "#/student/assessment"}><ClipboardCheck size={24} aria-hidden="true" /><span><strong>혼자 확인하기</strong><small>도움 없이 읽고 문제를 풀어요</small></span><ChevronRight size={20} aria-hidden="true" /></a></li>
      </ul>
    </section>
  </>;
}

/* 교과 수업: 이 학년의 교과 개념 수업. 글 수준을 고르고 표시하며 읽는 수업으로 열린다. */
function LibraryLessons({ slots, query, onClear }: { slots: SlotLessonPackage[]; query: string; onClear: () => void }) {
  const custom = useCoursewareStore(s => s.customSlotsById);
  const sessions = useReadingWorkspace(s => s.sessions);
  const [error, setError] = useState("");
  const items = useMemo(() => slots.map(s => {
    const title = slotTitle(s.slot_id, s.real_csat_test.passage_title, custom);
    const coverText = `${s.curriculum_concept.subject} ${s.curriculum_concept.concept} ${title}`;
    return { id: s.slot_id, title, coverText, tone: coverFor(coverText).subject, subject: plainSubject(s.curriculum_concept.subject), skill: goalDisplayName(s.slot_id, s.sub_skill_name) };
  }), [slots, custom]);
  const shown = items.filter(i => (i.title + i.skill).includes(query.trim()));

  return <>
    {error && <Notice tone="danger" title={error} />}
    {shown.length
      ? <ul className="sp-grid">
        {shown.map(i => <li key={i.id}>
          <BookTile coverText={i.coverText} title={i.title} chip={<Chip tone={i.tone}>{i.subject}</Chip>} meta={i.skill.split(" (")[0]}
            state={sessions[i.id] ? <Chip tone="action">하던 수업</Chip> : undefined}
            onOpen={() => setError(openSlot(i.id) ? "" : missingLesson)} />
        </li>)}
      </ul>
      : <EmptyState art={<SceneShelf />} title="찾는 수업이 없어요" action={<Button variant="soft" onClick={onClear}>모든 수업 보기</Button>}>
        다른 낱말로 찾아보세요.
      </EmptyState>}
  </>;
}

/* ══════════ 낱말 ══════════ */

export type WordsTab = "met" | "saved" | "game";
const tierLabel = (tier: string) => (tier.includes("교과개념") ? "교과 낱말" : tier.includes("사고어휘") ? "생각 낱말" : "");

/** 낱말: 글에서 만난 낱말, 내가 담아 둔 단어장, 낱말 맞히기. */
export function StudentWords({ grade, tab = "met", autoStart }: { grade: number; tab?: WordsTab; autoStart?: boolean }) {
  const { words } = useMyRecord();
  const saved = useCoursewareStore(s => s.savedVocab);
  const [query, setQuery] = useState("");
  const sub = { met: `글에서 만난 낱말 ${words.length}개`, saved: "읽기 수업에서 단어장에 담은 낱말이에요.", game: "뜻을 보고 낱말을 떠올리는 연습이에요." }[tab];
  return <>
    <PageHeader title="낱말" sub={sub} aside={tab === "met" && words.length ? <SearchField label="낱말 찾기" value={query} onChange={setQuery} /> : undefined} />
    <Tabs label="낱말 묶음" value={tab} onChange={v => go(tabPath("words", v, "met"))} options={[
      { value: "met", label: "만난 낱말", count: words.length }, { value: "saved", label: "내 단어장", count: saved.length }, { value: "game", label: "낱말 맞히기" },
    ]} />
    {tab === "met" ? <WordsMet query={query} /> : tab === "saved" ? <WordsSaved /> : <WordGame grade={grade} autoStart={autoStart} />}
  </>;
}

/* 만난 낱말: 읽은 글에서 만난 낱말. 뜻을 가리고 떠올려 볼 수 있다. */
function WordsMet({ query }: { query: string }) {
  const { words } = useMyRecord();
  const [mode, setMode] = useState<"show" | "hide">("show");
  const [opened, setOpened] = useState<string[]>([]);
  const shown = words.filter(w => !query.trim() || w.word.includes(query.trim()) || w.meaning.includes(query.trim()));
  const toggle = (word: string) => setOpened(list => (list.includes(word) ? list.filter(w => w !== word) : [...list, word]));

  if (!words.length) return <EmptyState art={<SceneShelf />} title="아직 모은 낱말이 없어요" action={<Button onClick={goHome}>오늘의 글 읽으러 가기<ArrowRight size={18} /></Button>}>
    글을 읽으면 그 글에서 만난 낱말이 여기에 모여요.
  </EmptyState>;

  return <>
    <div className="sp-wordbar">
      <Segmented label="뜻 보이기" value={mode} onChange={v => { setMode(v); setOpened([]); }} options={[
        { value: "show", label: <span className="sp-seg"><Eye size={18} />뜻 보기</span> },
        { value: "hide", label: <span className="sp-seg"><EyeOff size={18} />뜻 가리기</span> },
      ]} />
      {mode === "hide" && <p className="sp-tip">낱말을 보고 뜻을 떠올린 다음, 카드를 눌러 확인해 보세요.</p>}
    </div>
    {shown.length ? <ul className="sp-words">
      {shown.map(w => {
        const open = mode === "show" || opened.includes(w.word);
        const [before, after] = w.sentence ? w.sentence.split(w.word, 2) : ["", ""];
        const body = <>
          <strong>{w.word}</strong>
          {open ? <span className="sp-word__meaning">{w.meaning}</span> : <span className="sp-word__hidden">눌러서 뜻 보기</span>}
          {open && w.sentence && <span className="sp-word__sentence">{before}<mark>{w.word}</mark>{after}</span>}
          <small>‘{w.from}’에서</small>
        </>;
        return <li key={w.word}>
          {mode === "hide"
            ? <button type="button" className="sp-word" aria-expanded={open} onClick={() => toggle(w.word)}>{body}</button>
            : <div className="sp-word">{body}</div>}
        </li>;
      })}
    </ul> : <p className="nx-quiet">‘{query}’에 맞는 낱말이 없어요.</p>}
  </>;
}

/* 내 단어장: 읽기 수업에서 '단어장에 담기'로 모은 낱말. 다 외운 낱말은 뺄 수 있다. */
function WordsSaved() {
  const saved = useCoursewareStore(s => s.savedVocab);
  const remove = useCoursewareStore(s => s.removeVocabWord);
  if (!saved.length) return <EmptyState art={<SceneShelf />} title="아직 저장한 낱말이 없어요" action={<a className="ui-btn ui-btn--soft" href="#/student/library/lessons">교과 수업 보러 가기<ArrowRight size={18} /></a>}>
    읽기 화면 아래의 핵심 낱말에서 ‘단어장에 담기’를 눌러 보세요.
  </EmptyState>;
  return <>
    <Notice tone="sample">처음에는 예시 낱말 세 개가 들어 있어요. 교과 수업에서 ‘단어장에 담기’를 누르면 내 낱말이 더해져요.</Notice>
    <ul className="sp-words">
      {saved.map(v => <li key={v.word}>
        <div className="sp-word">
          <strong>{v.word}</strong>
          <span className="sp-word__meaning">{v.desc}</span>
          <span className="sp-word__chips">{tierLabel(v.tier) && <Chip>{tierLabel(v.tier)}</Chip>}{v.grade && <Chip>{v.grade} 글</Chip>}</span>
          <Button variant="soft" className="sp-word__done" onClick={() => remove(v.word)}>다 외웠어요 · 단어장에서 빼기</Button>
        </div>
      </li>)}
    </ul>
  </>;
}

/* 낱말 맞히기: 내가 모은 낱말에서 문제를 낸다. 네 개가 안 되면 내 학년 글의 낱말로 채운다. */
function WordGame({ grade, autoStart }: { grade: number; autoStart?: boolean }) {
  const { words } = useMyRecord();
  const saved = useCoursewareStore(s => s.savedVocab);
  const mine = useMemo(() => {
    const list: VocabNote[] = [...words.map(w => ({ word: w.word, tier: "", desc: w.meaning })), ...saved.map(v => ({ word: v.word, tier: v.tier, desc: v.desc }))];
    return list.filter((v, i) => list.findIndex(o => o.word === v.word) === i);
  }, [words, saved]);
  const gradeWords = useMemo(() => {
    const list: VocabNote[] = corpusLessons.filter(l => l.grade === grade).flatMap(l => l.vocabulary.map(v => ({ word: v.word, tier: "", desc: v.meaning })));
    return list.filter((v, i) => list.findIndex(o => o.word === v.word) === i);
  }, [grade]);
  const own = mine.length >= 4;
  const draw = () => [...(own ? mine : gradeWords)].sort(() => Math.random() - 0.5);
  const [round, setRound] = useState<VocabNote[] | null>(() => (autoStart ? draw() : null));

  if (round) return <VocabDuelArena vocabList={round} onClose={() => setRound(null)} />;
  return <section className="pl-intro" aria-labelledby="game-title">
    <div className="pl-intro__text">
      <h2 id="game-title">뜻을 보고 낱말 맞히기</h2>
      <ul>
        <li>문제는 다섯 개, 한 문제에 10초예요.</li>
        <li>점수를 겨루지 않아요. 내 낱말을 다시 떠올려 보는 연습이에요.</li>
        <li>{own ? `내가 모은 낱말 ${mine.length}개에서 문제가 나와요.` : `모은 낱말이 네 개보다 적어서 ${grade}학년 글의 낱말로 연습해요.`}</li>
      </ul>
      <Button size="lg" onClick={() => setRound(draw())}>시작하기<ArrowRight size={20} aria-hidden="true" /></Button>
    </div>
    <div className="pl-intro__art"><ObjectArt name="blocks" /></div>
  </section>;
}

/* ══════════ 기록 ══════════ */

export type RecordTab = "reads" | "feedback" | "drafts";
export type TeacherFeedback = { id: string; at: string; note: string; ok: boolean; title: string; question?: string; reason: string };

/** 선생님이 내 설명에 남긴 말. 읽기 수업과 생각 과정 수업의 실제 기록에서 모은다(최근 것부터). */
export function useTeacherFeedback(): TeacherFeedback[] {
  const attempts = useLearningJourney(s => s.attempts);
  const sessions = useReadingWorkspace(s => s.sessions);
  return useMemo(() => [
    ...attempts.flatMap(a => Object.values(a.responses).flatMap(r => (r?.submissions || []).slice(-1).flatMap(s => (s.review
      ? [{ id: s.id, at: s.review.at, note: s.review.note, ok: s.review.outcome === "success", title: JOURNEY_GOAL, reason: s.reason }] : [])))),
    ...collectThinkingRecords(sessions).flatMap(r => (r.last.review
      ? [{ id: r.last.id, at: r.last.review.at, note: r.last.review.note, ok: r.last.review.outcome === "success", title: r.lesson.title, question: r.q.prompt, reason: r.last.reason }] : [])),
  ].sort((a, b) => b.at.localeCompare(a.at)), [attempts, sessions]);
}

/** 기록: 내가 읽은 글, 선생님과 주고받은 생각, 써 둔 글. 순위나 점수 비교는 두지 않는다. */
export function StudentRecord({ grade, tab = "reads" }: { grade: number; tab?: RecordTab }) {
  const feedback = useTeacherFeedback();
  const drafts = useMyDrafts();
  const sub = {
    reads: "내가 읽은 글과 쓴 설명을 다시 볼 수 있어요.",
    feedback: "내가 표시하고 설명한 생각과 선생님이 남긴 말을 함께 봐요.",
    drafts: "수업의 ‘내 말로 쓰기’에서 써 둔 글이에요. 선생님에게 낸 답과는 따로 보관해요.",
  }[tab];
  return <>
    <PageHeader title="기록" sub={sub} />
    <Tabs label="기록 묶음" value={tab} onChange={v => go(tabPath("record", v, "reads"))} options={[
      { value: "reads", label: "읽은 글" }, { value: "feedback", label: "생각과 피드백", count: feedback.length || undefined },
      { value: "drafts", label: "써 둔 글", count: drafts.length || undefined },
    ]} />
    {tab === "reads" ? <RecordReads grade={grade} /> : tab === "feedback" ? <RecordFeedback feedback={feedback} /> : <RecordDrafts />}
  </>;
}

function RecordReads({ grade }: { grade: number }) {
  const record = useMyRecord();
  const moves = useThinkingMoves();
  if (!record.lessons.length) return <>
    <EmptyState art={<SceneShelf />} title="아직 읽은 글이 없어요" action={<Button onClick={goHome}>오늘의 글 읽으러 가기<ArrowRight size={18} /></Button>}>
      글을 읽고 답을 쓰면 여기에서 다시 볼 수 있어요.
    </EmptyState>
    {grade >= 5 && <AssessmentLinks />}
  </>;

  return <>
    <ul className="ui-stats">
      <li className="ui-stat"><b className="num">{record.finished}</b>끝까지 읽은 글</li>
      <li className="ui-stat"><b className="num">{record.written}</b>내가 쓴 설명</li>
      <li className="ui-stat"><b className="num">{record.evidence}</b>찾은 근거 문단</li>
      <li className="ui-stat"><b className="num">{record.words.length}</b>모은 낱말</li>
    </ul>

    <div className="sp-record">
      <section aria-labelledby="rec-list">
        <h2 id="rec-list" className="ui-section-title">읽은 글</h2>
        <ul className="sp-reads">
          {record.lessons.map(({ card, lastAt }, i) => <li key={card.id}>
            <details open={i === 0 || undefined}>
              <summary>
                <Cover text={`${card.lesson.concept} ${card.title}`} title={card.title} className="sp-reads__cover" />
                <span className="sp-reads__text"><strong>{card.title}</strong><small>{card.subjectName}{lastAt && ` · ${dayLabel(lastAt)}`}</small></span>
                {stateChip(card)}
                <ChevronDown size={20} className="sp-reads__arrow" aria-hidden="true" />
              </summary>
              <div className="sp-reads__body">
                {card.run && <AnswerList lesson={card.lesson} run={card.run} />}
                <a className="ui-btn ui-btn--soft" href={card.href}>{card.state === "done" ? "글 다시 보기" : "이어서 읽기"}<ArrowRight size={18} /></a>
              </div>
            </details>
          </li>)}
        </ul>
      </section>

      <div className="sp-side">
        <Card title={questionLadderName} className="sp-ladder">
          <p className="nx-quiet">답한 질문 가운데 풀이에 필요한 근거 문단을 찾은 질문이에요. 설명이 맞았는지는 선생님과 함께 확인해요.</p>
          <ol>
            {record.skills.map((s, i) => <li key={s.skill}>
              <p><span className="sp-ladder__no num">{i + 1}</span><b>{s.skill}</b><span className="num">{s.answered ? `${s.evidenceFound} / ${s.answered}` : "아직 없음"}</span></p>
              <Meter value={s.evidenceFound} max={s.answered} label={`${s.skill}: 답한 질문 ${s.answered}개 중 근거를 찾은 질문 ${s.evidenceFound}개`} />
            </li>)}
          </ol>
        </Card>
        <Card title={moveRecordName} className="sp-moves">
          <MoveCells summary={moves} audience="student" grade={grade} period="지금까지 걸음마다 해 본"
            empty="글을 읽고 설명을 쓰면, 걸음마다 내가 해 본 것이 여기에 쌓여요." />
        </Card>
        {grade >= 5 && <AssessmentLinks />}
      </div>
    </div>
  </>;
}

/* 5·6학년: 평가에서 쌓인 기록으로 가는 길. */
function AssessmentLinks() {
  return <Card title="평가 기록" className="sp-jump">
    <p className="nx-quiet">미니 모의고사의 결과와 목표는 평가에서 볼 수 있어요.</p>
    <ul>
      <li><a href="#/student/assessment?view=goals">목표와 다음 확인<ChevronRight size={18} aria-hidden="true" /></a></li>
      <li><a href="#/student/assessment?view=report">평가 결과<ChevronRight size={18} aria-hidden="true" /></a></li>
      <li><a href="#/student/assessment?view=history">학습 이력<ChevronRight size={18} aria-hidden="true" /></a></li>
    </ul>
  </Card>;
}

function RecordFeedback({ feedback }: { feedback: TeacherFeedback[] }) {
  return <>
    <section aria-labelledby="fb-title">
      <div className="sp-head"><h2 id="fb-title" className="ui-section-title">선생님이 남긴 말</h2></div>
      {feedback.length ? <ul className="sp-notes">
        {feedback.map(f => <li key={f.id} className="sp-fb">
          <p className="sp-fb__from"><MessageCircle size={18} aria-hidden="true" /><b>{f.title}</b><span>{dayLabel(f.at)}</span><Chip tone={f.ok ? "ok" : "action"}>{f.ok ? reviewOutcomeLabels.success : reviewOutcomeLabels.needs_support}</Chip></p>
          {f.question && <p className="sp-fb__q">{f.question}</p>}
          <blockquote>{f.reason}</blockquote>
          <p className="sp-fb__note"><b>선생님 피드백</b>{f.note}</p>
        </li>)}
      </ul> : <p className="sp-blank">아직 선생님이 남긴 말이 없어요. 글을 읽고 설명을 쓰면 선생님이 확인한 뒤 여기에 보여요.</p>}
    </section>
    <ThinkingPortfolio audience="student" />
  </>;
}

function RecordDrafts() {
  const drafts = useMyDrafts();
  const [error, setError] = useState("");
  if (!drafts.length) return <EmptyState art={<SceneShelf />} title="첫 번째 생각을 기다리고 있어요" action={<Button variant="soft" onClick={goHome}>오늘의 학습으로</Button>}>
    수업의 ‘내 말로 쓰기’에서 글을 쓰면 여기에 보관돼요.
  </EmptyState>;
  return <>
    {error && <Notice tone="danger" title={error} />}
    <ul className="sp-notes">
      {drafts.map(d => <li key={d.key} className="sp-draft">
        <p className="sp-draft__top"><b>{d.title}</b><Chip>이 기기에 저장</Chip></p>
        <blockquote>{d.text}</blockquote>
        {d.slotId && <Button variant="soft" onClick={() => setError(openSlot(d.slotId!) ? "" : missingLesson)}>다시 읽고 고치기<ArrowRight size={18} aria-hidden="true" /></Button>}
      </li>)}
    </ul>
  </>;
}
