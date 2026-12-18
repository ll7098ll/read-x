import React, { useState } from "react";
import { ArrowRight, Check } from "lucide-react";
import { Avatar, Button, Card, Chip, Notice, SampleMark, Stages, bandOfGrade, type StageState } from "../ui";
import { ObjectArt, SceneDone } from "../ui/art";
import { openSlot, useAssignedWork, useGradeLessons, useMyRecord, type AssignedTask, type LessonCard } from "./data";
import { LessonTile, TaskRows } from "./parts";
import { useTeacherFeedback } from "./StudentPages";
import "./home.css";
import { lessonStageLabels } from "../../shared/thinking-process.mjs";

const stageNames = lessonStageLabels;
const stagesOf = (card: LessonCard) => stageNames.map((label, i) => ({
  label, state: (card.stage > i ? "done" : card.stage === i && card.state === "doing" ? "now" : "todo") as StageState,
}));
const stateLabel = { new: "", doing: "읽는 중", done: "다 읽음" } as const;

/** 학생 홈: 오늘 읽을 글 하나를 가장 크게, 선생님이 내 준 수업과 선생님의 말은 그 아래에 조용하게. */
export function StudentHome({ grade, name }: { grade: number; name: string }) {
  const cards = useGradeLessons(grade);
  const record = useMyRecord();
  const young = bandOfGrade(grade) === "12";
  const today = cards.find(c => c.state === "doing") || cards.find(c => c.state === "new");
  const next = cards.filter(c => c.state === "new" && c !== today).slice(0, 4);
  const open = (card: LessonCard) => { window.location.hash = card.href; };
  // 선생님이 내 준 수업 가운데 내 학년 것, 그리고 과제가 아니어도 마지막으로 하던 수업
  const { tasks, resume } = useAssignedWork();
  const [error, setError] = useState("");
  const work: AssignedTask[] = [
    ...(resume && resume.grade === grade && !tasks.some(t => t.slotId === resume.slotId)
      ? [{ id: "resume", slotId: resume.slotId, type: "reading", title: resume.title, kind: "교과 읽기", grade, opened: true, from: "" }] : []),
    ...tasks.filter(t => t.grade === grade),
  ];
  const feedback = useTeacherFeedback()[0];

  return <>
    <header className="nx-top">
      <div className="nx-hello">
        <h1>안녕, {name}!</h1>
        <p>{!today ? "이 학년의 글을 모두 읽었어요." : today.state === "doing" ? "읽던 글을 이어서 읽어 볼까요?" : "오늘은 글 한 편만 읽으면 돼요."}</p>
      </div>
      <ul className="nx-tally" aria-label="내 읽기 기록">
        <li><b className="num">{record.finished}</b>편 읽음</li>
        <li><b className="num">{record.evidence}</b>개 근거 찾음</li>
      </ul>
    </header>

    <div className="nx-home">
      {today ? <section className="nx-today" aria-labelledby="today-title">
        <div className="nx-today__text">
          <p className="nx-today__chips"><Chip tone="ink">오늘의 읽기</Chip><span>{today.subjectName}</span></p>
          <h2 id="today-title">{today.title}</h2>
          <p className="nx-today__meta">문단 {today.paragraphs}개 · 질문 {today.questions}개</p>
          <Stages steps={stagesOf(today)} on="today" />
          <Button size="lg" onClick={() => open(today)}>{today.state === "doing" ? "이어서 읽기" : "읽기 시작"}<ArrowRight size={22} /></Button>
        </div>
        <div className="nx-today__art"><ObjectArt name={today.object} /></div>
      </section> : <section className="nx-today nx-today--rest">
        <div className="nx-today__text">
          <p className="nx-today__chips"><Chip tone="ink">모두 읽음</Chip></p>
          <h2>{grade}학년 글 {cards.length}편을 끝까지 읽었어요</h2>
          <p className="nx-today__meta">다시 읽고 싶은 글은 서재에서 고를 수 있어요.</p>
        </div>
        <div className="nx-today__art nx-today__art--scene"><SceneDone /></div>
      </section>}

      <div className="nx-side">
        {feedback ? <Card title="선생님이 남긴 말">
          <div className="nx-note">
            <Avatar name="선생님" size="sm" tone="lilac" />
            <p>{feedback.note}</p>
          </div>
          <a className="nx-more" href="#/student/record/feedback">내 생각과 함께 보기<ArrowRight size={18} aria-hidden="true" /></a>
        </Card> : <Card title="선생님 한마디" aside={<SampleMark />}>
          <div className="nx-note">
            <Avatar name="김서현" size="sm" tone="lilac" />
            <p>근거 문단을 고른 다음, <b>왜 그 문단인지</b> 한 문장으로 써 보면 더 좋아요.</p>
          </div>
        </Card>}
        <Card title="모은 낱말" aside={record.words.length ? <span className="nx-count num">{record.words.length}개</span> : undefined}>
          {record.words.length ? <>
            <ul className="nx-words">{record.words.slice(-4).reverse().map(w => <li key={w.word}>{w.word}</li>)}</ul>
            <p className="nx-quiet"><b>{record.words.slice(-1)[0].word}</b> {record.words.slice(-1)[0].meaning}</p>
          </> : <p className="nx-quiet">글을 읽으면 새로 만난 낱말이 여기에 모여요.</p>}
        </Card>
      </div>
    </div>

    {!!work.length && <section aria-labelledby="work-title">
      <div className="nx-row">
        <h2 id="work-title" className="ui-section-title">선생님이 내 준 수업</h2>
        <Chip tone="sample">체험 과제</Chip>
      </div>
      {error && <Notice tone="danger" title={error} />}
      <TaskRows tasks={work} grade={grade} onOpen={t => setError(openSlot(t.slotId, t.type) ? "" : "수업을 찾을 수 없어요. 다른 수업을 선택해 주세요.")} />
    </section>}

    {young ? <section aria-labelledby="path-title">
      <h2 id="path-title" className="ui-section-title">읽기 길</h2>
      <PathMap cards={cards.slice(0, 6)} current={today} />
    </section> : !!next.length && <section aria-labelledby="next-title">
      <div className="nx-row">
        <h2 id="next-title" className="ui-section-title">이어서 읽을 글</h2>
        <Button variant="ghost" onClick={() => { window.location.hash = "#/student/library"; }}>서재에서 모두 보기<ArrowRight size={18} /></Button>
      </div>
      <ul className="nx-shelf">
        {next.map(card => <li key={card.id}>
          <LessonTile card={card} />
        </li>)}
      </ul>
    </section>}
  </>;
}

/** 1~2학년 홈의 길 지도: 읽은 글, 지금 글, 앞으로 읽을 글이 한 줄로 이어진다. */
function PathMap({ cards, current }: { cards: LessonCard[]; current?: LessonCard }) {
  const n = cards.length;
  const y = (i: number) => (i % 2 ? 54 : 24);
  const d = cards.map((_, i) => {
    const x = 50 + i * 100;
    return i === 0 ? `M${x} ${y(i)}` : `C${x - 50} ${y(i - 1)} ${x - 50} ${y(i)} ${x} ${y(i)}`;
  }).join(" ");
  return <div className="nx-path" style={{ "--n": n } as React.CSSProperties}>
    <svg className="nx-path__line" viewBox={`0 0 ${n * 100} 100`} preserveAspectRatio="none" aria-hidden="true">
      <path d={d} fill="none" stroke="var(--ink-200)" strokeWidth="10" strokeLinecap="round" strokeDasharray="1 18" vectorEffect="non-scaling-stroke" />
    </svg>
    <ol className="nx-path__stops">
      {cards.map((card, i) => {
        const now = card === current;
        return <li key={card.id} data-low={i % 2 ? "" : undefined}>
          <a className="nx-stop" href={card.href} data-state={now ? "now" : card.state} aria-current={now ? "step" : undefined}>
            {now && <span className="nx-stop__flag">지금</span>}
            <span className="nx-stop__disc" data-subject={card.subject}>
              <ObjectArt name={card.object} />
              {card.state === "done" && <span className="nx-stop__check"><Check size={18} strokeWidth={3.5} /></span>}
            </span>
            <strong>{card.title}</strong>
            {stateLabel[card.state] && !now && <small>{stateLabel[card.state]}</small>}
          </a>
        </li>;
      })}
    </ol>
  </div>;
}
