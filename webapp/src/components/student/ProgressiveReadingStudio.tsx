import React, { useEffect, useId, useMemo, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { ArrowLeft, ArrowRight, BookOpen, Check, ChevronDown, ChevronUp, CloudAlert, CloudCheck, Lightbulb, PenLine, RotateCcw, X } from "lucide-react";
import { Button, Card, Chip, Disclosure, IconButton, Notice, PageHeader, Segmented, Stages, bandOfGrade, type StageState } from "../../ui";
import { SceneDone, coverFor } from "../../ui/art";
import { LessonTile } from "../../next/parts";
import { lessonHref, progressOf, type LessonCard } from "../../next/data";
import { usePrefs } from "../../next/shell";
import { TextSizeControl, textScales, type TextScale } from "../common/ReadingDisplay";
import { EditorialLessonCover } from "./EditorialLessonCover";
import { CauseAndResultExample } from "../brand/ReadingMethodDemo";
import { StudentEvidenceReflection } from "./StudentEvidenceReflection";
import { progressiveLessons, progressivePassage, progressiveLessonAtLevel, thinkingLadder, type ProgressiveLesson } from "../../data/progressiveReading";
import { corpusLessons } from "../../data/corpusReading";
import { readingLevels, readingLevelLabels, passageMetrics, type ReadingLevel } from "../../data/readingPolicy";
import { useCoursewareStore } from "../../store/useCoursewareStore";
import { usePracticeState, useReadingStorageStatus, useReadingWorkspace } from "../../store/useReadingWorkspace";
import { AnnotationEditor, AnnotationNotes, MarkedSentence, AnnotationUndo, selectedTextAnchor, type GlossWord } from "./ReadingAnnotations";
import { rememberAnnotations, undoAnnotations, updateAnnotationList, type TextAnchor } from "../../services/annotations";
import type { JourneyAnnotation } from "../../services/learningJourney";
import type { JourneyPassage } from "../../data/learningJourney";
import { createProgressiveRun, blankProgressiveResponse, editProgressiveResponse, submitProgressiveResponse, progressiveResponseChanged, advanceProgressive, canAdvanceProgressive, restartProgressive, type ProgressiveRun } from "../../services/progressiveReading";
import "../../next/reading.css";
import { LessonFigures } from '../common/LessonFigures';

/**
 * 읽기 수업. 글과 질문을 한 화면에 함께 둔다(시범 보기 → 같이 해보기 → 스스로).
 * 채점, 다음 단계 조건, 저장은 서비스 함수와 기존 저장 칸을 그대로 쓴다. 이 파일은 보여 주는 방식만 정한다.
 * 학생 체험의 읽기 화면(next/ReadingLesson), 연습 화면, 로그인한 수업 화면이 모두 ProgressiveLessonView 하나를 쓴다.
 */

const youngSkills = ["글에서 찾기", "이어 보기", "생각해 보기", "까닭 살피기", "새 상황에 쓰기"];
const modelTitles = { target: "먼저 단서를 찾아요", evidence: "찾은 단서를 근거와 이어요", link: "내 설명을 돌아봐요" } as const;
const levelOptions = readingLevels.map(l => ({ value: l, label: readingLevelLabels[l] }));
type Snap = "peek" | "half" | "full";

function useMedia(query: string) {
  const read = () => typeof window !== "undefined" && !!window.matchMedia && window.matchMedia(query).matches;
  const [matches, setMatches] = useState(read);
  useEffect(() => {
    const mq = window.matchMedia(query);
    const onChange = () => setMatches(mq.matches);
    mq.addEventListener("change", onChange);
    onChange();
    return () => mq.removeEventListener("change", onChange);
  }, [query]);
  return matches;
}

/** 어느 단계에 있는지 보여 주는 세 칸. 누르는 것이 아니라 표시다. */
export function LessonStages({ lesson, run }: { lesson: ProgressiveLesson; run: ProgressiveRun }) {
  const total = lesson.questions.length;
  const index = Math.min(run.index, total - 1);
  const stage = run.phase === "complete" ? 3 : run.phase === "model" ? 0 : index < 2 ? 1 : 2;
  const state = (i: number): StageState => (stage > i ? "done" : stage === i ? "now" : "todo");
  return <Stages steps={[
    { label: "시범 보기", state: state(0), detail: stage === 0 ? `${Math.min(run.modelStep, lesson.model.length - 1) + 1}/${lesson.model.length}` : undefined },
    { label: "같이 해보기", state: state(1), detail: stage === 1 ? `${index + 1}/2` : undefined },
    { label: "스스로", state: state(2), detail: stage === 2 ? `${index - 1}/${total - 2}` : undefined },
  ]} />;
}

export function ProgressiveReadingEntry() {
  return <Card title="찾는 읽기에서, 판단하는 읽기로" className="rd-entry">
    <p>시범을 보고, 구절에 생각을 남기고, 내 판단을 근거와 연결해요.</p>
    <p className="rd-quiet">글에서 찾기 → 관계 연결 → 내 말로 설명 → 새 보기 적용 · 1~6학년</p>
    <Button onClick={()=>{useReadingWorkspace.getState().save("progressive-preferences","grade",useCoursewareStore.getState().activeGradeIdx+1);useCoursewareStore.getState().setStudentMode("progressive");}}>읽는 방법 연습하기<ArrowRight size={18} aria-hidden="true"/></Button>
  </Card>;
}

/** 목록에 놓을 표지 카드. 읽은 정도는 고른 수준의 저장 기록에서 본다. */
function tileOf(lesson: ProgressiveLesson, level: ReadingLevel, sessions: Record<string, Record<string, unknown>>): LessonCard {
  const leveled = progressiveLessonAtLevel(lesson, level);
  const run = sessions[`${leveled.id}-${level}`]?.["progressive-v1"] as ProgressiveRun | undefined;
  const [head, ...rest] = lesson.concept.split("·");
  return {
    id: lesson.id, lesson, title: lesson.title,
    subjectName: head.replace(/\(.*?\)/g, "").replace(/^초\d\s*/, "").trim(), topic: rest.join("·").trim(),
    ...coverFor(`${lesson.concept} ${lesson.title}`, lesson.title),
    paragraphs: progressivePassage(leveled, level).paragraphs.length, questions: leveled.questions.length,
    ...progressOf(run), href: lessonHref(lesson.id), run,
  };
}

export function ProgressiveReadingStudio() {
  const activeGrade = useCoursewareStore(s=>s.activeGradeIdx+1);
  const [grade,setGrade] = usePracticeState("progressive-preferences","grade",activeGrade);
  const [level,setLevel] = usePracticeState<ReadingLevel>("progressive-preferences","level","standard");
  const [selectedId,setSelectedId] = usePracticeState("progressive-preferences","lesson-id","");
  const [reading,setReading] = useState(false);
  const sessions = useReadingWorkspace(s=>s.sessions);
  const safeGrade = [1,2,3,4,5,6].includes(grade) ? grade : 5;
  const available = [...corpusLessons,...progressiveLessons].filter(l=>l.grade===safeGrade);
  const lesson = available.find(l=>l.id===selectedId) || available[0];
  const safeLevel = readingLevels.includes(level) ? level : "standard";
  const tiles = useMemo(() => [...corpusLessons,...progressiveLessons].filter(l=>l.grade===safeGrade).map(l => tileOf(l, safeLevel, sessions)), [safeGrade, safeLevel, sessions]);
  const top = useRef<HTMLDivElement>(null);
  // 목록에서 글을 열거나 목록으로 돌아오면 화면 첫머리부터 보여 준다.
  const firstShow = useRef(true);
  useEffect(() => {
    if (firstShow.current) { firstShow.current = false; return; }
    top.current?.scrollIntoView({ block: "end" });
  }, [reading]);
  const chooseAnother = () => setReading(false);
  const open = (id: string) => { setSelectedId(id); setReading(true); };

  if (reading) return <>
    <div ref={top} className="rd-studiobar no-print">
      <Button variant="ghost" onClick={chooseAnother}><ArrowLeft size={18} aria-hidden="true"/>다른 글 고르기</Button>
      <p className="rd-quiet">{lesson.grade}학년 · {readingLevelLabels[safeLevel]}</p>
    </div>
    <ProgressiveLessonPlayer key={`${lesson.id}-${safeLevel}`} lesson={lesson} level={safeLevel} onChooseAnother={chooseAnother} heading={1}/>
  </>;

  const groups = [
    { title: "개정 교과 지문", cards: tiles.filter(c => c.lesson.sourcePassageId) },
    { title: "읽기 전략 연습", cards: tiles.filter(c => !c.lesson.sourcePassageId) },
  ];
  return <>
    <div ref={top} className="rd-anchor" aria-hidden="true"/>
    <PageHeader title="한 걸음씩, 깊이 읽기" sub="무엇을 찾았는지에서 왜 그렇게 판단했는지까지."
      aside={<Button variant="ghost" onClick={()=>useCoursewareStore.getState().setStudentMode("portal")}>학습 목록</Button>}/>
    <div className="rd-pick">
      <div className="rd-pick__row">
        <div className="rd-pick__field"><span>읽을 학년</span>
          <Segmented label="읽을 학년" value={String(safeGrade)} onChange={v=>setGrade(Number(v))} options={[1,2,3,4,5,6].map(g=>({value:String(g),label:`${g}학년`}))}/></div>
        <div className="rd-pick__field"><span>글의 수준</span>
          <Segmented label="글의 수준" value={safeLevel} onChange={setLevel} options={levelOptions}/></div>
      </div>
      <p className="rd-quiet">교과 읽기 지문 {corpusLessons.length}편을 학년과 수준에 맞춰 읽어요. 확인·연결에서 추론·근거 판단·새 보기 적용으로 이어져요.</p>
    </div>
    {groups.map(group => !!group.cards.length && <section key={group.title} className="rd-shelf" aria-label={group.title}>
      <h2>{group.title}<span className="num">{group.cards.length}</span></h2>
      <div className="rd-tiles">{group.cards.map(card => <LessonTile key={card.id} card={card} showState onOpen={()=>open(card.id)}/>)}</div>
    </section>)}
  </>;
}

export function ProgressiveLessonPlayer({lesson:sourceLesson,level,onChooseAnother,heading}:{lesson:ProgressiveLesson;level:ReadingLevel;onChooseAnother?:()=>void;heading?:1|2}) {
  const lesson = progressiveLessonAtLevel(sourceLesson,level);
  useEffect(() => {
    const workspace = useReadingWorkspace.getState();
    workspace.save(sourceLesson.id, "last-level", level);
    workspace.visit(sourceLesson.id);
  }, [sourceLesson.id, level]);
  const [run,setRun] = usePracticeState<ProgressiveRun>(`${lesson.id}-${level}`,"progressive-v1",createProgressiveRun());
  return <ProgressiveLessonView sourceLesson={sourceLesson} level={level} run={run} setRun={setRun} onChooseAnother={onChooseAnother} heading={heading}/>;
}

type LessonViewProps = {
  sourceLesson: ProgressiveLesson; level: ReadingLevel; run: ProgressiveRun; setRun: React.Dispatch<React.SetStateAction<ProgressiveRun>>;
  /** 서버가 저장을 맡는 수업 화면에서는 기기 저장 안내와 다시 연습 버튼을 감춘다. */
  serverManaged?: boolean;
  onChooseAnother?: () => void;
  /** 끝낸 뒤 onChooseAnother 버튼에 쓰는 말. */
  chooseAnotherLabel?: string;
  /** "page": 스크롤되는 화면 안에 놓인다(기본). "fill": 집중 틀의 남은 높이를 모두 쓰고 글과 질문을 따로 스크롤한다. */
  fit?: "page" | "fill";
  /** 글자 크기를 바깥 틀이 정할 때 준다. 없으면 이 화면이 조절 버튼을 보여 준다. */
  scale?: TextScale;
  /** 글 제목의 제목 단계. 화면 제목이 따로 없으면 1. */
  heading?: 1 | 2;
};

export function ProgressiveLessonView({sourceLesson,level,run,setRun,serverManaged=false,onChooseAnother,chooseAnotherLabel="다른 글 골라 읽기",fit="page",scale,heading}:LessonViewProps) {
  const lesson = progressiveLessonAtLevel(sourceLesson,level);
  const failed = useReadingStorageStatus(s=>s.failed);
  const [prefs,updatePrefs] = usePrefs();
  const fill = fit === "fill";
  const sheet = useMedia("(max-width: 959px)") && fill;
  const titleLevel = heading || (fill ? 1 : 2);
  const [pane,setPane] = useState<"text"|"activity">(run.phase === "questions" ? "activity" : "text");
  const [snap,setSnap] = useState<Snap>("half");
  const [dragHeight,setDragHeight] = useState<number | null>(null);
  const [word,setWord] = useState<GlossWord | null>(null);
  const [editing,setEditing] = useState("");
  const [editingNote,setEditingNote] = useState<JourneyAnnotation>();
  const [selectedAnchor,setSelectedAnchor] = useState<TextAnchor>();
  const frame = useRef<HTMLDivElement>(null);
  const feedback = useRef<HTMLDivElement>(null);
  const modelAnchor = useRef<HTMLElement>(null);
  const activity = useRef<HTMLElement>(null);
  const panelScroll = useRef<HTMLDivElement>(null);
  const textPanel = useRef<HTMLElement>(null);
  const paneTabs = useRef<HTMLDivElement>(null);
  const paneId = useId();
  const evidenceButton = useRef<HTMLButtonElement>(null);
  const reasonInput = useRef<HTMLTextAreaElement>(null);
  const lastAnswerInput = useRef<HTMLInputElement | HTMLTextAreaElement | null>(null);
  const answerPosition = useRef<{
    target: HTMLElement;
    top: number;
    questionId: string;
    selection: { start: number; end: number; direction: "forward" | "backward" | "none"; scrollTop: number } | null;
  } | null>(null);
  const passagePosition = useRef<{ questionId: string; top: number } | null>(null);
  const drag = useRef<{ y: number; moved: boolean } | null>(null);
  /** 좁은 화면에서 글과 답안을 번갈아 보는 배치인지. 전환 버튼이 보일 때만 그렇다. */
  const stacked = () => !!paneTabs.current?.getClientRects().length;
  /** 이 수업이 놓인 화면에서 실제로 스크롤되는 칸(틀의 본문). 없으면 문서 전체. */
  const scroller = (): HTMLElement => {
    for (let el = frame.current?.parentElement; el; el = el.parentElement) {
      const overflow = getComputedStyle(el).overflowY;
      if ((overflow === "auto" || overflow === "scroll") && el.scrollHeight > el.clientHeight) return el;
    }
    return (document.scrollingElement || document.documentElement) as HTMLElement;
  };
  const showModelPara = () => modelAnchor.current?.scrollIntoView({
    block: "center", behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth",
  });
  const view = `${run.phase}:${run.modelStep}:${run.index}`;
  const previousView = useRef<string | null>(null);
  useEffect(()=>{
    // 처음 들어왔을 때는 글 첫머리가 보이게 그대로 두고, 단계가 바뀔 때만 표시한 곳이나 질문으로 옮긴다.
    const entering = previousView.current === null;
    if (view === previousView.current) return;
    previousView.current = view;
    if (!entering) {
      lastAnswerInput.current = null;
      answerPosition.current = null;
      passagePosition.current = null;
      setSnap("half");
      setWord(null);
    }
    const handle = requestAnimationFrame(()=>{
      if (!entering) panelScroll.current?.scrollTo({top:0});
      if(run.phase === "model") { if (!entering || (fill && run.modelStep > 0)) showModelPara(); }
      else if(!entering && run.phase === "questions") activity.current?.scrollIntoView({block:stacked()?"start":"nearest"});
    });
    return ()=>cancelAnimationFrame(handle);
  },[view]); // eslint-disable-line react-hooks/exhaustive-deps
  const passage = progressivePassage(lesson,level);
  const total = lesson.questions.length;
  const index = Math.min(run.index,total-1);
  const q = lesson.questions[index];
  const openResponse = q.responseKind === "explanation";
  const writingTask = q.taskKind === "writing";
  const r = run.responses[q.id] || blankProgressiveResponse();
  const last = r.submissions.slice(-1)[0];
  const lastId = last?.id;
  const seenSubmission = useRef(lastId);
  useEffect(()=>{
    if (lastId && lastId !== seenSubmission.current) {
      feedback.current?.scrollIntoView({block:"nearest"});
      feedback.current?.focus({preventScroll:true});
    }
    seenSubmission.current = lastId;
  },[lastId]);
  const dirty = progressiveResponseChanged(r,run.annotations);
  const metrics = passageMetrics(passage.paragraphs.map(p=>p.sentences[0].text));
  const lastModel = lesson.model.length-1;
  const modelStep = Math.min(run.modelStep,lastModel);
  const model = lesson.model[modelStep];
  const modelPhase = run.phase==="model";
  const young = lesson.grade<=2;
  const stepLabels = young ? youngSkills : thinkingLadder;
  const guided = index<2 || level==="supported";
  const paraNo = (id:string) => passage.paragraphs.findIndex(p=>p.id===id)+1;
  /** 낱말 풀이는 시범과 같이 해보기에서만 돕는다. 글에서 처음 나온 자리에만 표시한다. */
  const wordsAt = useMemo(()=>{
    const map = new Map<string,GlossWord[]>();
    for (const v of lesson.vocabulary) for (const p of passage.paragraphs) {
      const start = p.sentences[0].text.indexOf(v.word);
      if (start < 0) continue;
      map.set(p.id,[...(map.get(p.id)||[]),{...v,start}]);
      break;
    }
    return map;
  },[sourceLesson,level]); // eslint-disable-line react-hooks/exhaustive-deps
  const rememberAnswerPosition = () => {
    if (modelPhase || pane !== "activity" || !stacked()) return;
    const input = reasonInput.current;
    const target = lastAnswerInput.current || evidenceButton.current;
    if (!target) return;
    answerPosition.current = {
      target,
      top: target.getBoundingClientRect().top,
      questionId: q.id,
      selection: input && target === input ? {
        start: input.selectionStart, end: input.selectionEnd,
        direction: input.selectionDirection, scrollTop: input.scrollTop,
      } : null,
    };
  };
  const showPassage = (event: React.MouseEvent<HTMLButtonElement>) => {
    if (sheet) { setSnap("peek"); return; }
    if (!stacked()) {
      setPane("text");
      textPanel.current?.scrollIntoView({ block: "nearest" });
      return;
    }
    if (pane === "text") return;
    // Pointer-down captures the position before the on-screen keyboard starts closing.
    // Keyboard and assistive-technology activation may dispatch only a click.
    if (!event.detail || answerPosition.current?.questionId !== q.id) rememberAnswerPosition();
    flushSync(() => setPane("text"));
    if (modelPhase) return;
    textPanel.current?.focus({ preventScroll: true });
    const previous = passagePosition.current;
    if (previous?.questionId === q.id) scroller().scrollTo({ top: previous.top, behavior: "instant" });
    else textPanel.current?.scrollIntoView({ block: "start" });
  };
  const showActivity = () => {
    if (pane === "activity") return;
    if (modelPhase || !stacked()) {
      setPane("activity");
      return;
    }
    passagePosition.current = { questionId: q.id, top: scroller().scrollTop };
    // Commit within the tap so mobile keyboards can restore an active writing field.
    flushSync(() => setPane("activity"));
    const saved = answerPosition.current;
    if (saved?.questionId !== q.id || !saved.target.isConnected) {
      activity.current?.focus({ preventScroll: true });
      activity.current?.scrollIntoView({ block: "start" });
      return;
    }
    saved.target.focus({ preventScroll: true });
    const input = reasonInput.current;
    if (input && saved.selection) {
      const { start, end, direction, scrollTop } = saved.selection;
      input.setSelectionRange(start, end, direction);
      input.scrollTop = scrollTop;
    }
    scroller().scrollBy({ top: saved.target.getBoundingClientRect().top - saved.top, behavior: "instant" });
    const viewport = window.visualViewport;
    const viewportTop = viewport?.offsetTop ?? 0;
    const viewportBottom = viewportTop + (viewport?.height ?? window.innerHeight);
    const tabs = paneTabs.current?.getBoundingClientRect();
    const visibleTop = tabs && tabs.top <= viewportTop + 1 ? Math.max(viewportTop, tabs.bottom) : viewportTop;
    const bounds = saved.target.getBoundingClientRect();
    if (bounds.bottom <= visibleTop || bounds.top >= viewportBottom) {
      const safeTop = viewportTop + (tabs?.height ?? 0) + 12;
      scroller().scrollBy({ top: bounds.top - safeTop, behavior: "instant" });
    }
  };
  const openNote = (id:string, note?:JourneyAnnotation, anchor?:TextAnchor) => {setEditing(id);setEditingNote(note);setSelectedAnchor(anchor);if(sheet)setSnap("peek");};
  const edit = (update:Parameters<typeof editProgressiveResponse>[2])=>setRun(s=>editProgressiveResponse(s,q.id,update));
  const bringNote = (a:JourneyAnnotation) => {const paragraph=passage.paragraphs.find(p=>p.sentences.some(s=>s.id===a.sentenceId));edit({reason:r.reason.includes(a.note)?r.reason:[r.reason,a.note].filter(Boolean).join("\n"),evidence:[...new Set([...r.evidence,...(paragraph?[paragraph.id]:[])])]});if(sheet)setSnap("half");showActivity();};
  const toggleEvidence = (id:string) => edit({evidence:r.evidence.includes(id)?r.evidence.filter(e=>e!==id):[...r.evidence,id]});
  const next = ()=>{setRun(s=>advanceProgressive(s,lesson));setEditing("");setPane("activity");};
  const submit = () => {
    const id = crypto.randomUUID(), at = new Date().toISOString();
    setRun(s=>submitProgressiveResponse(s,lesson,level,q.id,id,at));
  };
  const completed = Object.values(run.responses).filter(r=>r.submissions.length);
  const revealAvailable = !!last && (openResponse || r.submissions.length>=2 || r.hintLevel===3 || (!!last.choiceMatch&&last.evidenceMatch));
  const style = { "--passage-scale": textScales[scale ?? prefs.scale], ...(dragHeight ? { "--sheet-h": `${dragHeight}px` } : {}) } as React.CSSProperties;
  const Title = `h${titleLevel}` as "h1" | "h2";

  if(run.phase==="complete") return <LessonRecord lesson={lesson} passage={passage} run={run} fill={fill} titleLevel={titleLevel} style={style}
    actions={!serverManaged && <>
      <Button variant="secondary" onClick={()=>setRun(s=>restartProgressive(s))}><RotateCcw size={18} aria-hidden="true"/>기록을 보관하고 다시 연습</Button>
      {onChooseAnother && <Button size="lg" onClick={onChooseAnother}>{chooseAnotherLabel}<ArrowRight size={22} aria-hidden="true"/></Button>}
    </>}/>;

  /* 세로 화면의 아래 서랍(fill): 끌거나 화살표를 눌러 세 높이 중 하나로 맞춘다. */
  const gripDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest("button")) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { y: e.clientY, moved: false };
  };
  const gripMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const box = frame.current?.getBoundingClientRect();
    if (!drag.current || !box) return;
    if (Math.abs(e.clientY - drag.current.y) > 6) drag.current.moved = true;
    if (drag.current.moved) setDragHeight(Math.max(120, Math.min(box.height - 8, box.bottom - e.clientY + 20)));
  };
  const gripUp = () => {
    const box = frame.current?.getBoundingClientRect();
    if (drag.current?.moved && box && dragHeight) {
      const ratio = dragHeight / box.height;
      setSnap(ratio < 0.32 ? "peek" : ratio < 0.72 ? "half" : "full");
    }
    drag.current = null;
    setDragHeight(null);
  };

  const canNext = canAdvanceProgressive({...run,index},lesson);
  const missing = [!openResponse && r.choice === null && "판단", !r.evidence.length && "근거 문단", !r.reason.trim() && (writingTask ? "내 글" : "까닭")].filter(Boolean);
  const fieldNo = (n:number) => (openResponse ? n-1 : n);
  const picked = [...r.evidence].sort((a,b)=>paraNo(a)-paraNo(b));
  const helpWords = modelPhase || guided;
  const showsMarks = !modelPhase && (run.annotations.length>0 || !!run.annotationHistory?.length);

  return <div ref={frame} className="rd" data-fit={fit} data-pane={pane} data-phase={run.phase} data-snap={snap} data-dragging={dragHeight ? "" : undefined}
    data-band={bandOfGrade(lesson.grade)} style={style}>

    {!fill && <div className="rd-top no-print">
      <LessonStages lesson={lesson} run={run}/>
      <div className="rd-top__tools">
        {!serverManaged && <span className="rd-save" data-failed={failed || undefined} role="status" title={failed ? "기기에 저장하지 못했어요" : "학년·글 수준별로 이 기기에 자동 저장돼요"}>
          {failed ? <CloudAlert size={20} aria-hidden="true"/> : <CloudCheck size={20} aria-hidden="true"/>}
          <span>{failed ? "저장 못 함" : "저장됨"}</span>
        </span>}
        {scale === undefined && <TextSizeControl scale={prefs.scale} onScale={value=>updatePrefs({scale:value})}/>}
      </div>
    </div>}

    {!fill && <div ref={paneTabs} className="rd-panes no-print" role="group" aria-label="읽기 화면">
      <button type="button" aria-controls={paneId+"-passage"} aria-pressed={pane==="text"} onPointerDown={rememberAnswerPosition} onClick={showPassage}><BookOpen size={18} aria-hidden="true"/>지문과 표시</button>
      <button type="button" aria-controls={paneId+"-activity"} aria-pressed={pane==="activity"} onClick={showActivity}>{modelPhase?"시범 따라가기":pane==="text"?"답안으로 돌아가기":`${index+1}. ${stepLabels[index]}`}</button>
    </div>}

    <article ref={textPanel} id={paneId+"-passage"} tabIndex={-1} aria-label="읽을 지문" className="rd-passage">
      <div className="rd-paper">
        {!modelPhase && pane==="text" && <p className="rd-ask">{q.prompt}</p>}
        {modelPhase && run.modelStep === 0 && <EditorialLessonCover lessonId={sourceLesson.id}/>}
        <header className="rd-paper__head">
          <p>{lesson.grade}학년 · {readingLevelLabels[level]} · {lesson.concept}</p>
          <Title>{lesson.title}</Title>
          <p className="num">{metrics.chars.toLocaleString()}자 · {metrics.paragraphs}문단</p>
        </header>
        {!modelPhase && <div className="rd-guide">
          <p>문단 번호를 누르면 근거로 담겨요. 글을 끌어서 고르거나 연필을 누르면 내 생각을 남길 수 있어요.</p>
          {showsMarks && <AnnotationUndo available={!!run.annotationHistory?.length} onUndo={()=>setRun(undoAnnotations)}/>}
        </div>}
        {passage.paragraphs.map((p,i)=>{
          const s=p.sentences[0];
          const notes=run.annotations.filter(a=>a.sentenceId===s.id);
          const isModel=modelPhase&&model.paragraph===p.id;
          const isPicked=!modelPhase&&r.evidence.includes(p.id);
          const isKey=!modelPhase&&r.revealed&&q.evidence.includes(p.id);
          const select=(target:HTMLElement)=>{if(!modelPhase){const anchor=selectedTextAnchor(target,s.id,s.text);if(anchor)openNote(s.id,undefined,anchor);}};
          return <section ref={isModel?modelAnchor:undefined} key={p.id} className="rd-para"
            data-picked={isPicked?"":undefined} data-pickable={!modelPhase?"":undefined} data-model={isModel?"":undefined} data-key={isKey?"":undefined}>
            <div className="rd-para__side">
              {!modelPhase
                ? <button type="button" className="rd-para__no" aria-pressed={isPicked} aria-label={`${i+1}문단 근거 ${isPicked?"해제":"선택"}`} onClick={()=>toggleEvidence(p.id)}>
                  <span>{isPicked?<Check size={18} strokeWidth={3}/>:i+1}</span>
                </button>
                : <span className="rd-para__no" aria-hidden="true"><span>{i+1}</span></span>}
              {!modelPhase && <button type="button" className="rd-para__pen no-print" aria-label={`${i+1}문단에 생각 표시`} title="내 생각 남기기" onClick={()=>openNote(s.id)}><PenLine size={18}/></button>}
            </div>
            <div className="rd-para__body">
              <p>
                <span className="sr-only">{i+1}문단. </span>
                <span className="rd-para__text" onClick={!modelPhase?()=>{if(!window.getSelection()?.toString())toggleEvidence(p.id);}:undefined}
                  onMouseUp={e=>select(e.currentTarget)} onTouchEnd={e=>select(e.currentTarget)}>
                  <MarkedSentence text={s.text} marks={isModel?[model]:notes} words={helpWords?wordsAt.get(p.id):undefined}
                    onWord={w=>setWord(current=>current?.word===w.word?null:w)}/>
                </span>
              </p>
              <LessonFigures text={s.text}/>
              {isKey && <span className="rd-para__key">풀이에 필요한 근거</span>}
              {isModel && <aside className="rd-para__think"><b>선생님의 생각 · <span className="num">{modelStep+1}/{lesson.model.length}</span></b><p>“{model.thought}”</p></aside>}
              <AnnotationNotes annotations={notes} passage={passage} onRemove={!modelPhase?id=>setRun(s=>rememberAnnotations(s,s.annotations.filter(a=>a.id!==id))):undefined} onEdit={!modelPhase?a=>openNote(a.sentenceId,a):undefined} onUse={!modelPhase?bringNote:undefined}/>
              {editing===s.id&&!modelPhase&&<AnnotationEditor key={`${editing}-${editingNote?.id||selectedAnchor?.start||"new"}`} passage={passage} sentenceId={s.id} guided={guided} annotation={editingNote} initialAnchor={selectedAnchor} onClose={()=>setEditing("")} onSave={a=>{setRun(s=>rememberAnnotations(s,updateAnnotationList(s.annotations,a)));}}/>}
            </div>
          </section>;
        })}
        {helpWords && !!lesson.vocabulary.length && <Disclosure summary="낱말을 풀어 읽어요" className="rd-vocab">
          <dl>{lesson.vocabulary.map(v=><div key={v.word}><dt>{v.word}</dt><dd>{v.meaning}</dd></div>)}</dl>
        </Disclosure>}
        {!modelPhase && pane==="text" && <div className="rd-return no-print"><Button variant="secondary" aria-controls={paneId+"-activity"} onClick={showActivity}>답안 이어 쓰기<ArrowRight size={18} aria-hidden="true"/></Button></div>}
      </div>
      {word && <aside className="rd-wordcard" role="status">
        <p><b>{word.word}</b>{word.meaning}</p>
        <IconButton label="낱말 풀이 닫기" onClick={()=>setWord(null)}><X size={20}/></IconButton>
      </aside>}
    </article>

    <section ref={activity} id={paneId+"-activity"} tabIndex={-1} aria-label={modelPhase?"시범 따라가기":"문제와 답안"} className="rd-panel"
      onFocusCapture={e=>{
        const control = e.target;
        if (control === reasonInput.current || (control instanceof HTMLInputElement && control.type === "radio")) {
          lastAnswerInput.current = control as HTMLInputElement | HTMLTextAreaElement;
        } else if (control !== evidenceButton.current) {
          lastAnswerInput.current = null;
        }
      }}>
      {fill && <div className="rd-grip" onPointerDown={gripDown} onPointerMove={gripMove} onPointerUp={gripUp} onPointerCancel={gripUp}>
        <span className="rd-grip__info">{modelPhase ? "선생님 시범" : `고른 근거 ${r.evidence.length}개`}</span>
        <span className="rd-grip__bar" aria-hidden="true"/>
        <span className="rd-grip__btns">
          <IconButton label="답안 칸 줄이기" disabled={snap === "peek"} onClick={()=>setSnap(snap === "full" ? "half" : "peek")}><ChevronDown size={22}/></IconButton>
          <IconButton label="답안 칸 넓히기" disabled={snap === "full"} onClick={()=>setSnap(snap === "peek" ? "half" : "full")}><ChevronUp size={22}/></IconButton>
        </span>
      </div>}

      <div className="rd-panel__scroll" ref={panelScroll}>
        <div className="rd-work">
          {failed && !serverManaged && <Notice tone="danger" title="기기에 저장하지 못했어요">중요한 내용을 복사해 주세요.</Notice>}
          {(!modelPhase||completed.length>0) && <nav className="rd-jump no-print" aria-label="사고의 다섯 계단">
            <button type="button" aria-current={modelPhase?"step":undefined} onClick={()=>{setRun(s=>({...s,phase:"model"}));setPane("text");}}>시범</button>
            {stepLabels.map((skill,i)=><button type="button" key={skill} title={skill} aria-label={`${i+1}. ${skill}`} disabled={i>run.reached || (modelPhase&&completed.length===0&&run.modelStep<lastModel)} aria-current={!modelPhase&&i===index?"step":undefined} onClick={()=>{setRun(s=>({...s,phase:"questions",index:i}));setPane("activity");setEditing("");}}>{i+1}</button>)}
          </nav>}

          {modelPhase ? <>
            <p className="rd-eyebrow"><Lightbulb size={18} aria-hidden="true"/>시범 보기 <span className="num">{modelStep+1} / {lesson.model.length}</span></p>
            <h2>{modelTitles[model.kind]}</h2>
            <div className="rd-think">
              <p className="rd-think__who">선생님의 생각</p>
              <p className="rd-think__say">{model.thought}</p>
              <p className="rd-think__where">
                <Button variant="soft" onClick={()=>{ if (sheet) setSnap("half"); if (stacked()) flushSync(()=>setPane("text")); showModelPara(); }}>{paraNo(model.paragraph)}문단 보기</Button>
                글에서 파랗게 표시한 곳을 함께 읽어요.
              </p>
            </div>
            <p className="rd-quiet">단서가 생각으로 이어지는 과정을 소리 내어 따라 해 보세요.</p>
            <ol className="rd-dots" aria-label="시범 순서">
              {lesson.model.map((_,i)=><li key={i} data-on={i===modelStep?"":undefined} data-done={i<modelStep?"":undefined}><span className="sr-only">{i+1}번째 생각{i===modelStep?" (지금)":""}</span></li>)}
            </ol>
            {run.modelStep === 0 && /원인|인과|까닭/.test(lesson.concept+" "+lesson.title) &&
              <Disclosure summary="다른 예문으로 원인과 결과 살펴보기" className="rd-extra"><CauseAndResultExample/></Disclosure>}
          </> : <>
            <p className="rd-eyebrow">{index<2?"같이 해보기":"스스로"} · 질문 <span className="num">{index+1} / {total}</span><Chip>{stepLabels[index]}</Chip></p>
            <h2>{q.prompt}</h2>
            {writingTask?<p className="rd-quiet">{young?"배운 대로 직접 써 봐요.":"배운 방법으로 직접 글을 써 보기"}</p>:index===4&&<p className="rd-quiet">{young?"배운 방법을 다른 상황에도 써 봐요.":lesson.grade>=5?"수능형 사고 연습 · 새 보기에 원리 적용하기":"새 보기에 조건과 원리 적용하기"}</p>}
            {q.scenario&&<div className="rd-scenario"><b>보기</b><p>{q.scenario}</p></div>}

            <div className="rd-card">
              {!openResponse && <fieldset className="rd-field">
                <legend className="rd-field__label"><i>1</i>내 판단을 골라요</legend>
                <div className="ui-options">
                  {q.options.map((option,i)=><label key={option} className="ui-option" data-on={r.choice===i?"":undefined}>
                    <input type="radio" className="sr-only" name={q.id} checked={r.choice===i} onChange={()=>edit({choice:i})}/>
                    <span className="ui-option__no" aria-hidden="true">{i+1}</span><span>{option}</span>
                  </label>)}
                </div>
              </fieldset>}

              <div className="rd-field">
                <p className="rd-field__label"><i>{fieldNo(2)}</i>글에서 근거 문단을 골라요</p>
                {picked.length
                  ? <ul className="rd-picked">{picked.map(id=><li key={id}>
                    <button type="button" onClick={()=>toggleEvidence(id)} aria-label={`${paraNo(id)}문단을 근거에서 빼기`}>{paraNo(id)}문단<X size={16} aria-hidden="true"/></button>
                  </li>)}</ul>
                  : <p className="rd-quiet">글의 문단이나 문단 번호를 누르면 여기에 담겨요.</p>}
                <Button ref={evidenceButton} variant="soft" className="rd-field__goto" onPointerDown={rememberAnswerPosition} onClick={showPassage}>지문에서 근거 고르기</Button>
              </div>

              <label className="rd-field">
                <span className="rd-field__label"><i>{fieldNo(3)}</i>{writingTask ? "내 글을 써요" : openResponse ? "내 답과 그렇게 생각한 까닭을 써요" : young?"왜 이 답을 골랐나요?":"근거가 내 판단을 어떻게 뒷받침하나요?"}</span>
                <textarea ref={reasonInput} rows={writingTask?7:3} spellCheck={false} value={r.reason} onChange={e=>edit({reason:e.target.value})} onFocus={()=>{ if (sheet) setSnap("full"); }}
                  placeholder={writingTask?"질문에서 부탁한 내용을 빠짐없이 써요.":young?"내 생각을 짧게 적어요.":"고른 문단과 내 생각을 연결해 써요."}/>
              </label>
            </div>

            <div id={paneId+"-hints"} aria-live="polite">
              {r.hintLevel>0 && <ol className="rd-hints" aria-label="생각을 돕는 질문">
                {q.hints.slice(0,r.hintLevel).map((hint,i)=><li key={hint}><i>{i+1}</i>{hint}</li>)}
                {guided && <li className="rd-hints__say">{young?"먼저 말로 설명하고 짧게 적어도 괜찮아요.":"글에서 찾은 말이 내 답을 뒷받침하는 까닭을 소리 내어 말해 보세요."}</li>}
              </ol>}
            </div>

            {last&&<div className="rd-feedback" ref={feedback} tabIndex={-1} role="status"
              data-tone={openResponse ? "note" : last.choiceMatch&&last.evidenceMatch ? "ok" : "retry"}>
              <h3>{openResponse ? last.review ? "내 설명에 선생님 피드백이 도착했어요." : "내 설명을 기록했어요. 내용은 선생님과 검토해요." : last.choiceMatch&&last.evidenceMatch?"선택과 필요한 근거가 맞게 연결됐어요.":last.choiceMatch?"선택은 맞아요. 필요한 근거도 찾아볼까요?":"생각이 갈린 지점을 다시 살펴봐요."}</h3>
              <p>{openResponse ? last.evidenceMatch ? "풀이에 필요한 문단이 포함되어 있어요. 이 표시는 설명의 정답 판정이 아니에요." : "설명에 필요한 다른 문단도 찾아보세요. 예시 풀이와 내 생각을 비교할 수 있어요." : last.choiceMatch?q.evidence.every(e=>last.evidence.includes(e))?"필요한 문단이 포함되어 있어요. 내 설명이 그 근거와 맞는지는 선생님과 함께 확인해요.":"답이 맞아도 그 답을 뒷받침하는 문단이 빠질 수 있어요.":q.optionReasons[last.choice ?? -1]}</p>
              {last.review&&<p className="rd-feedback__teacher"><b>선생님 피드백</b>{last.review.note}</p>}
              {dirty&&<p>지금 고친 답은 아직 확인하지 않았어요.</p>}
              {!revealAvailable&&!last.choiceMatch&&<p>도움 질문을 따라 한 번 더 생각해 보세요. 다시 시도하거나 힌트 세 개를 살펴본 뒤 풀이를 열 수 있어요.</p>}
              {revealAvailable&&!r.revealed&&<Button variant="secondary" onClick={()=>edit({revealed:true})}>{openResponse ? "예시 설명과 내 생각 비교하기" : "풀이와 오답의 까닭 보기"}</Button>}
              {r.revealed&&<div className="rd-explain">
                <b>{openResponse ? "비교할 예시 설명 · 다른 표현도 가능해요" : `정답 ${q.answer+1} · ${q.options[q.answer]}`}</b>
                <p>{q.explanation}</p>
                {!!q.optionReasons.length && <ul>{q.options.map((option,i)=><li key={option}><i>{i+1}</i>{q.optionReasons[i]}</li>)}</ul>}
                <p className="rd-explain__need">필요한 근거: {q.evidence.map(id=>`${paraNo(id)}문단`).join(" + ")}</p>
              </div>}
              <small>정답 선택은 읽기 능력 전체의 판정이 아니에요. 처음 답과 도움·수정 기록을 함께 남겨요.</small>
            </div>}
          </>}

          {!!run.archives.length&&<Disclosure summary={`이전 연습 기록 ${run.archives.length}회`} className="rd-extra">
            {run.archives.map((archived,i)=><details key={i} className="rd-archive"><summary>{i+1}번째 연습</summary>
              {lesson.questions.map(question=><article key={question.id}><b>{question.skill}</b>
                {archived.responses[question.id]?.submissions.map((s,j)=><div key={s.id}><p>{j===0?"처음 답":"수정한 답"}: {s.choice === null ? "서술 응답" : question.options[s.choice]}</p><p>내 설명: {s.reason}</p><small>도움 {s.hintLevel}단계 · 설명 검토 전</small></div>)}
              </article>)}
            </details>)}
          </Disclosure>}
        </div>
      </div>

      <footer className="rd-panel__foot no-print">
        {modelPhase ? <>
          {modelStep>0 ? <Button variant="ghost" onClick={()=>{setRun(s=>({...s,modelStep:Math.max(0,s.modelStep-1)}));setPane("text");}}><ArrowLeft size={18} aria-hidden="true"/>이전 생각</Button> : <span/>}
          <Button size="lg" onClick={()=>{if(run.modelStep<lastModel){setRun(s=>({...s,modelStep:s.modelStep+1}));setPane("text");}else{setRun(s=>({...s,phase:"questions"}));setPane("activity");}}}>
            {run.modelStep<lastModel?"다음 생각":"같이 해보기 시작"}<ArrowRight size={22} aria-hidden="true"/>
          </Button>
        </> : <>
          <Button variant="soft" disabled={r.hintLevel>=3} aria-controls={paneId+"-hints"} onClick={()=>edit({hintLevel:r.hintLevel+1})}>
            <Lightbulb size={18} aria-hidden="true"/>힌트 <span className="num">{r.hintLevel}/3</span>
          </Button>
          <div className="rd-panel__go">
            {!canNext && <p className="rd-need">{missing.length ? `남은 것: ${missing.join(" · ")}` : !dirty ? "답을 고치면 다시 확인할 수 있어요." : ""}</p>}
            {canNext
              ? <Button size="lg" onClick={next}>{index===total-1?"내 생각 기록 보기":"다음 질문"}<ArrowRight size={22} aria-hidden="true"/></Button>
              : <Button size="lg" disabled={!!missing.length||!dirty} onClick={submit}>{last?"고쳐서 다시 확인":"확인하기"}</Button>}
          </div>
        </>}
      </footer>
    </section>
  </div>;
}

/** 수업을 끝낸 뒤의 기록: 질문마다 내가 고른 근거와 쓴 설명을 처음 답부터 고친 답까지 보여 준다. */
function LessonRecord({ lesson, passage, run, fill, titleLevel, style, actions }: {
  lesson: ProgressiveLesson; passage: JourneyPassage; run: ProgressiveRun; fill: boolean; titleLevel: 1 | 2; style: React.CSSProperties; actions: React.ReactNode;
}) {
  const Title = `h${titleLevel}` as "h1" | "h2";
  const Sub = `h${titleLevel + 1}` as "h2" | "h3";
  const Item = `h${titleLevel + 2}` as "h3" | "h4";
  const answers = lesson.questions.map(question => ({ question, answer: run.responses[question.id], latest: run.responses[question.id]?.submissions.slice(-1)[0] }));
  const completed = answers.filter(a => a.latest).length;
  const evidence = answers.reduce((n, a) => n + (a.latest?.evidence.length || 0), 0);
  return <div className="rd-done" data-fit={fill ? "fill" : "page"} data-band={bandOfGrade(lesson.grade)} style={style}>
    <div className="rd-done__in">
      <header className="rd-done__hero">
        <SceneDone/>
        <Title>끝까지 읽었어요</Title>
        <p><b>{lesson.title}</b></p>
        <p>내가 고른 문단을 다시 읽고, 내가 쓴 설명과 어떻게 이어지는지 살펴봐요.</p>
      </header>
      <ul className="rd-done__tally">
        <li><b className="num">{completed}</b>답한 질문</li>
        <li><b className="num">{evidence}</b>고른 근거 문단</li>
        <li><b className="num">{run.annotations.length}</b>내 생각 표시</li>
      </ul>
      {!!run.archives.length && <p className="rd-quiet">이전 연습 {run.archives.length}회 보관</p>}
      <section className="rd-card" aria-label="오늘의 생각 기록">
        <Sub className="rd-done__title">오늘의 생각 기록</Sub>
        {answers.map(({ question, answer, latest }, i) => <Disclosure key={question.id} open={i === 0 || undefined}
          summary={<>{i + 1}. {question.skill}</>}
          aside={question.responseKind === "explanation"
            ? <Chip tone={latest ? "action" : undefined}>{latest?.review ? "서술 응답 · 교사 확인" : "서술 응답 · 교사 검토 전"}</Chip>
            : latest?.choiceMatch && latest.evidenceMatch ? <Chip tone="ok">선택·필요 근거 확인</Chip> : <Chip tone="warn">다시 연습할 부분</Chip>}>
          <Item className="rd-record__q">{latest?.questionSnapshot?.prompt || question.prompt}</Item>
          {!answer?.submissions.length && <p className="rd-quiet">아직 답하지 않았어요.</p>}
          {answer?.submissions.map((s, j) => <article key={s.id} className="rd-record">
            <p className="rd-record__when"><b>{j === 0 ? "첫 응답" : `${j}번째 수정`}</b> · {s.support === "guided" ? "도움과 함께" : "질문 도움 없이"}</p>
            {s.choice !== null && <p>고른 답: {(s.questionSnapshot || question).options[s.choice]}</p>}
            <StudentEvidenceReflection submission={s} fallbackPassage={passage}/>
            <p className="rd-quiet">도움 {s.hintLevel}단계 · {s.review ? "교사 확인" : "설명 검토 전"}</p>
            {s.review && <p className="rd-feedback__teacher"><b>선생님 의견</b>{s.review.note}</p>}
          </article>)}
        </Disclosure>)}
        {!!run.annotations.length && <Disclosure summary={`내가 표시한 구절과 생각 ${run.annotations.length}개`}><AnnotationNotes annotations={run.annotations} passage={passage}/></Disclosure>}
      </section>
      {!!lesson.vocabulary.length && <section className="rd-card" aria-label="이 글에서 만난 낱말">
        <Sub className="rd-done__title">이 글에서 만난 낱말</Sub>
        <ul className="rd-done__words">{lesson.vocabulary.map(v => <li key={v.word}><b>{v.word}</b>{v.meaning}</li>)}</ul>
      </section>}
      {actions && <div className="rd-done__actions no-print">{actions}</div>}
    </div>
  </div>;
}
