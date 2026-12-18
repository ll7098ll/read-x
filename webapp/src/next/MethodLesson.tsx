import React from "react";
import { ArrowLeft, ArrowRight, CloudAlert, CloudCheck, RotateCcw } from "lucide-react";
import { Button, Card, Chip, Disclosure, EmptyState, Field, FocusShell, IconButton, Notice, Stages, TextArea, TextInput, bandOfGrade, type StageState } from "../ui";
import { SceneShelf } from "../ui/art";
import { methodLessonsForGrade, type MethodLesson, type MethodPart } from "../data/methodLessons";
import { progressiveLessonAtLevel } from "../data/progressiveReading";
import { createPartRun, type ProgressiveRun } from "../services/progressiveReading";
import {
  METHOD_KEY, METHOD_LEVEL as LEVEL, METHOD_PREFS, METHOD_RUN_KEY as RUN_KEY, createMethodState, currentMethodLesson, finishMethod, lastMethodId, methodHref,
  methodLineLimit, methodReflections, methodStageIndex, methodStages, methodSummaryLimit,
  nextMethodPart, partRun, partSlot as slotOf, readMethodState, restartMethod, restartPartRun, startMethod, writeMethodReflection, type MethodState,
} from "../services/methodLesson";
import { usePracticeState, useReadingStorageStatus, useReadingWorkspace } from "../store/useReadingWorkspace";
import { useLearningJourney } from "../store/useLearningJourney";
import { useScriptedMethod } from "../store/useThinkingScript";
import { ProgressiveLessonView, SelfCheckLine } from "../components/student/ProgressiveReadingStudio";
import { StudentEvidenceReflection } from "../components/student/StudentEvidenceReflection";
import { LearningEvidenceReport } from "../components/common/LearningEvidenceReport";
import { TextSizeControl, type TextScale } from "../components/common/ReadingDisplay";
import { lessonCloseLabel, moveRecordName, reviewLabel, supportStageLabels, thinkingLessonName } from "../../shared/thinking-process.mjs";
import { moveRecord, moveSummary } from "../../shared/move-record.mjs";
import { MoveCells, MoveLine } from "../components/common/MoveRecord";
import { lessonHref } from "./data";
import { go } from "./shell";
import "./reading.css";

/**
 * 생각 과정 수업(#/student/journey): 읽는 방법 하나를 글을 바꿔 가며 익히는 '방법 수업'.
 * 글마다의 화면은 정규 수업과 같은 공용 읽기 수업(ProgressiveLessonView)이고, 여기서는 글을 잇고 돌아보기를 붙인다.
 * 옛 대표 수업의 기록(readx_learning_journey_demo_v1)은 지우지 않고 시작 화면에서 읽기만 한다.
 */

const partLabel = (part: MethodPart) => (part.kind === "model" ? `${supportStageLabels.model} · ${supportStageLabels.guided}` : supportStageLabels[part.kind]);
const partDoes: Record<MethodPart["kind"], string> = {
  model: "선생님의 생각을 보고, 근거 문단을 짚어 준 질문을 함께 풀어요.",
  independent: "시범 없이, 근거 문단부터 스스로 찾아요. 읽는 방법의 이름은 화면에 남겨 둬요.",
  transfer: "새 글에서 같은 방법을 혼자 써 봐요.",
};

type Props = { grade: number; lessonId?: string; choosing?: boolean; scale: TextScale; onScale: (s: TextScale) => void; onExit: () => void };

export function MethodLessonPage(props: Props) {
  const last = useReadingWorkspace(s => lastMethodId(s.sessions));
  const lesson = currentMethodLesson(props.grade, props.lessonId, last);
  if (!lesson) return <Frame onExit={props.onExit}>
    <EmptyState page art={<SceneShelf />} title="아직 열 수 있는 수업이 없어요" action={<Button onClick={props.onExit}>홈으로</Button>}>읽는 방법을 이어 익힐 글이 준비되지 않았어요.</EmptyState>
  </Frame>;
  if (props.choosing) return <Frame onExit={props.onExit}><Chooser grade={props.grade} current={lesson.id} /></Frame>;
  return <Player key={lesson.id} {...props} base={lesson} />;
}

function Frame({ lesson, index = -1, band, scale, onScale, onExit, children }: {
  lesson?: MethodLesson; index?: number; band?: "12" | "34" | "56"; scale?: TextScale; onScale?: (s: TextScale) => void; onExit: () => void; children: React.ReactNode;
}) {
  const failed = useReadingStorageStatus(s => s.failed);
  const state = (i: number): StageState => (index > i ? "done" : index === i ? "now" : "todo");
  return <FocusShell band={band}
    left={<>
      <IconButton label="홈으로 나가기" onClick={onExit}><ArrowLeft size={22} /></IconButton>
      <span className="ui-focus__title rd-bar-title">{thinkingLessonName}{lesson && ` · ${lesson.strategy.name}`}</span>
    </>}
    center={lesson && <div className="rd-bar-stages" data-many=""><Stages label="수업 순서" steps={methodStages(lesson).map((s, i) => ({ label: s.label, state: state(i) }))} /></div>}
    right={<>
      {scale !== undefined && onScale && <TextSizeControl scale={scale} onScale={onScale} />}
      <span className="rd-save" data-failed={failed || undefined} role="status" title={failed ? "기기에 저장하지 못했어요" : "이 기기에 자동 저장돼요"}>
        {failed ? <CloudAlert size={20} aria-hidden="true" /> : <CloudCheck size={20} aria-hidden="true" />}
        <span>{failed ? "저장 못 함" : "저장됨"}</span>
      </span>
    </>}>{children}</FocusShell>;
}

function Player({ base, scale, onScale, onExit }: Props & { base: MethodLesson }) {
  const lesson = useScriptedMethod(base);
  const [saved, setSaved] = usePracticeState<MethodState>(lesson.id, METHOD_KEY, createMethodState());
  const state = readMethodState(saved, lesson);
  const setState = (update: (s: MethodState) => MethodState) => setSaved(s => update(readMethodState(s, lesson)));
  const band = bandOfGrade(lesson.grade);
  // 하는 중이거나 마친 수업을 '마지막으로 연 수업'으로 기억해, 주소에 수업이 없을 때 이어서 연다.
  React.useEffect(() => {
    if (state.stage !== "start") useReadingWorkspace.getState().save(METHOD_PREFS, "last", lesson.id);
  }, [lesson.id, state.stage]);
  const start = () => setState(startMethod);
  const finish = () => {
    // 이 화면이 바로 닫히므로 마친 때는 저장 칸에 곧바로 적는다.
    useReadingWorkspace.getState().save(lesson.id, METHOD_KEY, finishMethod(state, new Date().toISOString()));
    onExit();
  };
  const restart = () => {
    const { sessions, save } = useReadingWorkspace.getState();
    for (const part of lesson.parts) save(slotOf(part.lesson.id), RUN_KEY, restartPartRun(partRun(sessions, part), part.lesson));
    setState(restartMethod);
  };
  if (state.stage === "parts") {
    const part = lesson.parts[state.part];
    return <PartStage key={part.lesson.id} lesson={lesson} state={state} part={part} scale={scale} onScale={onScale} onExit={onExit}
      onNext={run => setState(s => nextMethodPart(s, lesson, run))} />;
  }
  return <Frame lesson={lesson} index={methodStageIndex(lesson, state)} band={band} onExit={onExit}>
    {state.stage === "start"
      ? <Start lesson={lesson} onStart={start} />
      : <Reflect lesson={lesson} state={state} onWrite={update => setState(s => writeMethodReflection(s, update))}
        onFinish={finish} onRestart={restart} />}
  </Frame>;
}

/* ══ 시작: 오늘의 읽는 방법과 이어 읽을 글 ══ */
function Start({ lesson, onStart }: { lesson: MethodLesson; onStart: () => void }) {
  const sessions = useReadingWorkspace(s => s.sessions);
  const remembered = methodReflections(sessions, methodLessonsForGrade(lesson.grade)).find(r => r.state.reflection.method.trim());
  const hadOld = useLearningJourney(s => s.attempts.some(a => Object.values(a.responses).some(r => r?.submissions.length)));
  const others = methodLessonsForGrade(lesson.grade).length - 1;
  return <div className="rd-done" data-fit="fill" data-band={bandOfGrade(lesson.grade)}>
    <div className="rd-done__in rd-method">
      <header className="rd-method__head">
        <p className="rd-method__chips"><Chip>{thinkingLessonName}</Chip><Chip>{lesson.grade}학년 글 {lesson.parts.length}편</Chip></p>
        <p className="rd-eyebrow">오늘의 읽는 방법</p>
        <h1>{lesson.strategy.name}</h1>
        <p><b>언제 쓰나요</b> {lesson.strategy.when}</p>
        <p>한 가지 읽는 방법을 글을 바꿔 가며 써 봐요. 처음에는 선생님과 함께, 뒤로 갈수록 혼자 해요.</p>
      </header>
      {remembered && <Notice tone="info" title="지난 수업에서 내가 적어 둔 읽는 방법">
        “{remembered.state.reflection.method.trim()}”{remembered.lesson.id !== lesson.id && ` (${remembered.lesson.strategy.name})`}
      </Notice>}
      <ol className="rd-method__parts" aria-label="수업 순서">
        {lesson.parts.map(part => <li key={part.lesson.id}>
          <Chip tone="action">{partLabel(part)}</Chip>
          <b>{part.lesson.title}</b>
          <span>{partDoes[part.kind]}</span>
        </li>)}
        <li><Chip>{lessonCloseLabel}</Chip><b>남긴 기록 보기</b><span>글마다 쓴 답을 다시 보고, 기억할 읽는 방법을 한 줄 적어요.</span></li>
      </ol>
      <div className="rd-done__actions">
        {others > 0 && <Button variant="secondary" onClick={() => go(`${methodHref()}?choose=1`)}>다른 읽는 방법 고르기</Button>}
        <Button size="lg" onClick={onStart}>수업 시작<ArrowRight size={22} aria-hidden="true" /></Button>
      </div>
      {hadOld && <Disclosure summary="이전 ‘생각 과정 수업’ 기록" aside={<Chip>읽기만 할 수 있어요</Chip>} className="rd-method__old">
        <p className="rd-quiet">수업이 바뀌기 전에 이 기기에 남긴 기록이에요. 지우지 않고 그대로 두었어요.</p>
        <LearningEvidenceReport audience="student" />
      </Disclosure>}
    </div>
  </div>;
}

/* ══ 글 하나: 공용 읽기 수업 화면을 그대로 쓰고, 끝나면 다음 글로 잇는다 ══ */
function PartStage({ lesson, state, part, scale, onScale, onExit, onNext }: {
  lesson: MethodLesson; state: MethodState; part: MethodPart; scale: TextScale; onScale: (s: TextScale) => void; onExit: () => void; onNext: (run: ProgressiveRun) => void;
}) {
  const [run, setRun] = usePracticeState<ProgressiveRun>(slotOf(part.lesson.id), RUN_KEY, createPartRun(part.lesson));
  const done = run.phase === "complete";
  const next = lesson.parts[state.part + 1];
  const question = progressiveLessonAtLevel(part.lesson, LEVEL).questions[0];
  const latest = run.responses[question.id]?.submissions.slice(-1)[0];
  return <Frame lesson={lesson} index={methodStageIndex(lesson, state, run)} band={bandOfGrade(lesson.grade)} scale={done ? undefined : scale} onScale={onScale} onExit={onExit}>
    {!done
      ? <ProgressiveLessonView sourceLesson={part.lesson} level={LEVEL} run={run} setRun={setRun} fit="fill" scale={scale} />
      : <div className="rd-done" data-fit="fill" data-band={bandOfGrade(lesson.grade)}>
        <div className="rd-done__in rd-method">
          <header className="rd-method__head">
            <p className="rd-method__chips"><Chip tone="ok">{partLabel(part)} 마침</Chip></p>
            <h1>{part.lesson.title}</h1>
            <p>글 {lesson.parts.length}편 가운데 {state.part + 1}편을 읽었어요.</p>
          </header>
          {latest && <Card title="이 글에서 내가 쓴 설명">
            <p className="rd-method__q">{question.prompt}</p>
            <p>{latest.reason}</p>
            <p className="rd-quiet">설명이 맞는지는 선생님과 함께 확인해요.</p>
          </Card>}
          {next
            ? <Card title="다음 글" aside={<Chip tone="action">{partLabel(next)}</Chip>}>
              <p><b>{next.lesson.title}</b></p>
              <p>{partDoes[next.kind]}</p>
              <p className="rd-quiet">읽는 방법은 그대로예요: {lesson.strategy.name}</p>
            </Card>
            : <Card title={lessonCloseLabel}><p>글마다 남긴 기록을 한자리에서 보고, 기억할 읽는 방법을 한 줄 적어요.</p></Card>}
          <div className="rd-done__actions">
            <Button variant="secondary" onClick={() => setRun(s => ({ ...s, phase: "questions" }))}><ArrowLeft size={18} aria-hidden="true" />이 글의 답 다시 보기</Button>
            <Button size="lg" onClick={() => onNext(run)}>{next ? "다음 글 읽기" : `${lessonCloseLabel}로`}<ArrowRight size={22} aria-hidden="true" /></Button>
          </div>
        </div>
      </div>}
  </Frame>;
}

/* ══ 돌아보기: 글마다 남긴 기록, 기억할 방법 한 줄, 내 말로 정리 한 칸 ══ */
function Reflect({ lesson, state, onWrite, onFinish, onRestart }: {
  lesson: MethodLesson; state: MethodState; onWrite: (update: Partial<MethodState["reflection"]>) => void; onFinish: () => void; onRestart: () => void;
}) {
  const sessions = useReadingWorkspace(s => s.sessions);
  const moves = lesson.parts.map(part => {
    const answer = partRun(sessions, part)?.responses[progressiveLessonAtLevel(part.lesson, LEVEL).questions[0].id];
    return moveRecord({ submissions: answer?.submissions, selfChecks: answer?.selfChecks, review: answer?.submissions.slice(-1)[0]?.review });
  });
  return <div className="rd-done" data-fit="fill" data-band={bandOfGrade(lesson.grade)}>
    <div className="rd-done__in rd-method">
      <header className="rd-method__head">
        <p className="rd-method__chips"><Chip>{lessonCloseLabel}</Chip></p>
        <h1>같은 방법을 글 {lesson.parts.length}편에서 써 봤어요</h1>
        <p><b>{lesson.strategy.name}</b> · {lesson.strategy.when}</p>
        <p>내가 쓴 설명을 차례로 다시 읽어 봐요. 점수가 아니라, 어디를 보고 어떻게 말했는지 남긴 기록이에요.</p>
      </header>
      <section className="rd-card" aria-label={`이 수업의 ${moveRecordName}`}>
        <h2 className="rd-done__title">{moveRecordName}</h2>
        <MoveCells summary={moveSummary(moves)} audience="student" grade={lesson.grade} period="글을 바꿔 가며 걸음마다 해 본" />
      </section>
      <section className="rd-card" aria-label="글마다 남긴 기록">
        {lesson.parts.map((part, i) => {
          const run = partRun(sessions, part);
          const question = progressiveLessonAtLevel(part.lesson, LEVEL).questions[0];
          const answer = run?.responses[question.id];
          const latest = answer?.submissions.slice(-1)[0];
          return <Disclosure key={part.lesson.id} open={i === 0 || undefined} summary={<>{i + 1}. {part.lesson.title}</>} aside={<Chip>{partLabel(part)}</Chip>}>
            <h3 className="rd-record__q">{latest?.questionSnapshot?.prompt || question.prompt}</h3>
            <MoveLine record={moves[i]} grade={lesson.grade} />
            {!latest || !answer ? <p className="rd-quiet">아직 답하지 않았어요.</p> : <article className="rd-record">
              <p className="rd-record__when"><b>{answer.submissions.length > 1 ? `${answer.submissions.length - 1}번 고쳐 쓴 답` : "처음 낸 답"}</b> · {latest.support === "guided" ? "도움과 함께" : "질문 도움 없이"}</p>
              {latest.choice !== null && <p>고른 답: {(latest.questionSnapshot || question).options[latest.choice]}</p>}
              <StudentEvidenceReflection submission={latest} />
              <SelfCheckLine check={answer.selfChecks?.[latest.id]} revised={false} grade={lesson.grade} />
              <p className="rd-quiet">도움 {latest.hintLevel}단계 · {reviewLabel(latest.review)}</p>
              {latest.review && <p className="rd-feedback__teacher"><b>선생님 의견</b>{latest.review.note}</p>}
            </article>}
            <p><a className="ui-btn ui-btn--soft" href={lessonHref(part.sourceId)}>이 글의 나머지 질문 풀기<ArrowRight size={18} aria-hidden="true" /></a></p>
          </Disclosure>;
        })}
      </section>
      <section className="rd-card rd-method__write" aria-label="돌아보며 쓰기">
        <Field label="다음에도 쓰고 싶은 읽는 방법을 내 말로 한 줄 적어요" hint="비워도 돼요. 적어 두면 다음 수업을 시작할 때 다시 보여 줘요.">
          <TextInput value={state.reflection.method} maxLength={methodLineLimit} spellCheck={false} placeholder="예: 낱말의 뜻을 물으면 …부터 찾는다."
            onChange={e => onWrite({ method: e.target.value })} />
        </Field>
        <Field label="오늘 읽은 글에서 알게 된 것을 친구에게 한두 문장으로 설명해요" hint="비워도 돼요. 쓴 글은 기록 › 써 둔 글에서 다시 볼 수 있어요.">
          <TextArea rows={3} value={state.reflection.summary} maxLength={methodSummaryLimit} spellCheck={false} onChange={e => onWrite({ summary: e.target.value })} />
        </Field>
      </section>
      <div className="rd-done__actions">
        <Button variant="secondary" onClick={onRestart}><RotateCcw size={18} aria-hidden="true" />기록을 보관하고 다시 하기</Button>
        <Button variant="secondary" onClick={() => go(`${methodHref()}?choose=1`)}>다른 읽는 방법 고르기</Button>
        <Button size="lg" onClick={onFinish}>마치고 홈으로<ArrowRight size={22} aria-hidden="true" /></Button>
      </div>
    </div>
  </div>;
}

/* ══ 고르기: 이 학년의 방법 수업 ══ */
function Chooser({ grade, current }: { grade: number; current: string }) {
  const sessions = useReadingWorkspace(s => s.sessions);
  const list = methodLessonsForGrade(grade);
  return <div className="rd-done" data-fit="fill" data-band={bandOfGrade(list[0]?.grade || grade)}>
    <div className="rd-done__in rd-method">
      <header className="rd-method__head">
        <p className="rd-method__chips"><Chip>{thinkingLessonName}</Chip>{list[0] && <Chip>{list[0].grade}학년 글</Chip>}</p>
        <h1>읽는 방법 고르기</h1>
        <p>방법 하나를 골라 글 2~3편에서 이어 써 봐요. 하던 수업은 그대로 남아 있어요.</p>
      </header>
      <ul className="rd-method__list">
        {list.map(lesson => {
          const state = sessions[lesson.id]?.[METHOD_KEY] ? readMethodState(sessions[lesson.id][METHOD_KEY], lesson) : undefined;
          const status = !state || state.stage === "start" ? "" : state.finishedAt ? "마침" : "하는 중";
          return <li key={lesson.id}>
            <a href={`#/${methodHref(lesson.id)}`} aria-current={lesson.id === current ? "true" : undefined}>
              <span className="rd-method__name"><b>{lesson.strategy.name}</b>{status && <Chip tone={status === "마침" ? "ok" : "action"}>{status}</Chip>}</span>
              <span>{lesson.strategy.when}</span>
              <small>글 {lesson.parts.length}편 · {lesson.parts.map(p => p.lesson.title).join(" → ")}</small>
            </a>
          </li>;
        })}
      </ul>
    </div>
  </div>;
}
