import React from "react";
import { ChevronRight } from "lucide-react";
import { Chip } from "../ui";
import { Cover } from "../ui/art";
import type { ProgressiveLesson } from "../data/progressiveReading";
import type { ProgressiveRun } from "../services/progressiveReading";
import { passageOf, questionsOf, type AssignedTask, type LessonCard } from "./data";
import "./parts.css";
import { lessonStageLabels, reviewLabel } from "../../shared/thinking-process.mjs";

/** 여러 화면이 함께 쓰는 조각. */

const stageNames = lessonStageLabels;
export const stateChip = (card: LessonCard) =>
  card.state === "done" ? <Chip tone="ok">다 읽음</Chip> : card.state === "doing" ? <Chip tone="action">{stageNames[card.stage]} 중</Chip> : null;

/** 표지 카드의 틀. 글이 아닌 수업(교과 개념 수업 등)도 같은 모양으로 보여 준다. onOpen을 주면 버튼, href를 주면 링크다. */
export function BookTile({ coverText, chip, title, meta, state, href, onOpen }: {
  coverText: string; chip?: React.ReactNode; title: string; meta?: React.ReactNode; state?: React.ReactNode; href?: string; onOpen?: () => void;
}) {
  const inner = <>
    <Cover text={coverText} title={title} className="nx-book__cover" />
    {state && <span className="nx-book__state">{state}</span>}
    <span className="nx-book__body">
      {chip}
      <strong>{title}</strong>
      {meta && <small>{meta}</small>}
    </span>
  </>;
  return onOpen
    ? <button type="button" className="nx-book" onClick={onOpen}>{inner}</button>
    : <a className="nx-book" href={href}>{inner}</a>;
}

/** 글 한 편의 표지 카드. onOpen을 주면 버튼, 아니면 읽기 수업으로 가는 링크다. */
export function LessonTile({ card, showState, onOpen }: { card: LessonCard; showState?: boolean; onOpen?: () => void }) {
  return <BookTile coverText={`${card.lesson.concept} ${card.title}`} title={card.title}
    chip={<Chip tone={card.subject}>{card.subjectName}</Chip>}
    meta={<>문단 {card.paragraphs}개 · 질문 {card.questions}개</>}
    state={showState && card.state !== "new" ? stateChip(card) : undefined}
    href={card.href} onOpen={onOpen} />;
}

/** 선생님이 내 준 수업 목록. 한 줄을 누르면 그 수업이 열린다. grade와 다른 학년의 수업에는 학년을 표시한다. */
export function TaskRows({ tasks, grade, onOpen }: { tasks: AssignedTask[]; grade?: number; onOpen: (task: AssignedTask) => void }) {
  return <ul className="nx-tasks">
    {tasks.map(task => <li key={task.id}>
      <button type="button" className="nx-task" onClick={() => onOpen(task)}>
        <Cover text={task.title} className="nx-task__cover" />
        <span className="nx-task__text">
          <strong>{task.title}</strong>
          <small>{task.kind} · {task.opened ? "하던 수업이에요. 이어서 할 수 있어요" : `${task.from}이 내 준 수업`}</small>
        </span>
        {!!task.grade && grade !== undefined && task.grade !== grade && <Chip>{task.grade}학년</Chip>}
        <ChevronRight size={22} className="nx-task__arrow" aria-hidden="true" />
      </button>
    </li>)}
  </ul>;
}

/** 한 글에서 내가 쓴 답과 설명. 채점 표시는 기존 기록의 값을 그대로 보여 준다. */
export function AnswerList({ lesson, run }: { lesson: ProgressiveLesson; run: ProgressiveRun }) {
  const paragraphs = passageOf(lesson).paragraphs;
  const paraNo = (id: string) => paragraphs.findIndex(p => p.id === id) + 1;
  return <ol className="nx-answers">
    {questionsOf(lesson).map((q, i) => {
      const latest = run.responses[q.id]?.submissions.slice(-1)[0];
      return <li key={q.id}>
        <p className="nx-answers__q"><span className="num">{i + 1}</span>{latest?.questionSnapshot?.prompt || q.prompt}</p>
        {latest ? <>
          {latest.choice !== null && <p className="nx-answers__pick">고른 답: {(latest.questionSnapshot || q).options[latest.choice]}</p>}
          <blockquote>{latest.reason}</blockquote>
          {latest.review && <p className="nx-answers__teacher"><b>선생님 피드백</b>{latest.review.note}</p>}
          <p className="nx-answers__meta">
            <Chip>{latest.evidence.map(id => `${paraNo(id)}문단`).join(" · ")}</Chip>
            {q.responseKind === "explanation"
              ? <Chip tone="action">{reviewLabel(latest.review)}</Chip>
              : latest.choiceMatch && latest.evidenceMatch ? <Chip tone="ok">선택·필요 근거 확인</Chip> : <Chip tone="warn">다시 연습할 부분</Chip>}
          </p>
        </> : <p className="nx-quiet">아직 답하지 않았어요.</p>}
      </li>;
    })}
  </ol>;
}
