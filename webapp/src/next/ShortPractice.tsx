import React, { useEffect, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, ChevronRight } from "lucide-react";
import { Busy, Button, Chip, FilterChips, Notice } from "../ui";
import { useReadingWorkspace } from "../store/useReadingWorkspace";
import "./shortPractice.css";

/** 국어 원고 은행에서 고른 짧은 글 연습. 자료는 scripts/build_short_practice.py가 만든다. */

type Question = {
  id: string; prompt: string; options?: string[]; answer?: number; why?: string; example?: string;
  evidence?: string[]; rubric?: string[];
};
export type ShortPracticeSet = {
  id: string; grade: number; track: "language" | "literature"; skill: string; title: string;
  poem?: { title: string; lines: string[] }; paragraphs: string[]; notes?: string[]; questions: Question[];
};
type Saved = { answers: Record<string, string>; checked: string[] };

const trackName = { language: "낱말과 문장", literature: "이야기와 시" };
const FIRST_SHOWN = 6;
const slotOf = (id: string) => `short-practice:${id}`;
const savedOf = (session?: Record<string, unknown>): Saved => (session?.work as Saved | undefined) || { answers: {}, checked: [] };

function interleaveByTrack(items: ShortPracticeSet[]): ShortPracticeSet[] {
  const lang = items.filter(s => s.track === "language");
  const lit = items.filter(s => s.track === "literature");
  const out: ShortPracticeSet[] = [];
  for (let i = 0; i < Math.max(lang.length, lit.length); i++) {
    if (lang[i]) out.push(lang[i]);
    if (lit[i]) out.push(lit[i]);
  }
  return out;
}

function useShortPractice(grade: number) {
  const [sets, setSets] = useState<ShortPracticeSet[] | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let live = true;
    import("../data/shortPractice.json")
      .then(m => { if (live) setSets((m.default.sets as ShortPracticeSet[]).filter(s => s.grade === grade)); })
      .catch(() => { if (live) setFailed(true); });
    return () => { live = false; };
  }, [grade]);
  return { sets, failed };
}

export function ShortPractice({ grade }: { grade: number }) {
  const { sets, failed } = useShortPractice(grade);
  const sessions = useReadingWorkspace(s => s.sessions);
  const [track, setTrack] = useState<"all" | ShortPracticeSet["track"]>("all");
  const [all, setAll] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const section = useRef<HTMLElement>(null);
  useEffect(() => {
    setOpenId(null);
    setTrack("all");
    setAll(false);
  }, [grade]);
  const move = (id: string | null) => {
    setOpenId(id);
    requestAnimationFrame(() => { section.current?.scrollIntoView?.({ block: "start" }); section.current?.focus({ preventScroll: true }); });
  };

  const list = track === "all" ? interleaveByTrack(sets || []) : (sets || []).filter(s => s.track === track);
  const shown = all ? list : list.slice(0, FIRST_SHOWN);
  const at = list.findIndex(s => s.id === openId);
  return <section className="spr" aria-labelledby="practice-short" ref={section} tabIndex={-1}>
    <div className="sp-head">
      <h2 id="practice-short" className="ui-section-title">국어 짧은 연습</h2>
      <Chip tone="sample">선생님 검토 전</Chip>
    </div>
    {failed && <Notice tone="danger" title="연습을 불러오지 못했어요.">페이지를 새로고침해 주세요.</Notice>}
    {!sets && !failed && <Busy label="연습을 불러오고 있어요." />}
    {at >= 0 ? <PracticeSet key={list[at].id} set={list[at]} onBack={() => move(null)} onNext={list[at + 1] ? () => move(list[at + 1].id) : undefined} />
      : sets && <>
        <p className="spr-lead">짧은 글을 읽고 답을 쓴 뒤, 예시 답과 견주어 봐요. 점수는 매기지 않아요.</p>
        <FilterChips label="연습 종류" value={track} onChange={setTrack} options={[
          { value: "all", label: "모두", count: sets.length },
          ...(["language", "literature"] as const).map(t => ({ value: t, label: trackName[t], count: sets.filter(s => s.track === t).length })),
        ]} />
        <ul className="sp-basics">
          {shown.map(s => {
            const done = savedOf(sessions[slotOf(s.id)]).checked.length;
            return <li key={s.id}><button type="button" className="sp-basic" onClick={() => move(s.id)}>
              <span className="spr-name"><strong>{s.title}</strong><small>{s.skill}</small></span>
              {done > 0 && <Chip tone="action">{done >= s.questions.length ? "다 했어요" : "하는 중"}</Chip>}
              <ChevronRight size={20} aria-hidden="true" />
            </button></li>;
          })}
        </ul>
        {list.length > FIRST_SHOWN && <Button variant="secondary" aria-expanded={all} onClick={() => setAll(v => !v)}>
          {all ? "조금만 보기" : `연습 ${list.length - FIRST_SHOWN}개 더 보기`}</Button>}
      </>}
  </section>;
}

export function PracticeSet({ set, onBack, onNext }: { set: ShortPracticeSet; onBack: () => void; onNext?: () => void }) {
  const work = savedOf(useReadingWorkspace(s => s.sessions[slotOf(set.id)]));
  const save = (next: Partial<Saved>) => useReadingWorkspace.getState().save(slotOf(set.id), "work", { ...work, ...next });
  return <div className="spr-set">
    <Button variant="ghost" onClick={onBack}><ArrowLeft size={18} aria-hidden="true" />연습 목록</Button>
    <article className="spr-text" aria-labelledby="spr-title">
      <p className="spr-skill">{trackName[set.track]} · {set.skill}</p>
      <h3 id="spr-title">{set.title}</h3>
      {set.poem && <div className="spr-poem">
        {set.poem.title !== set.title && <p className="spr-poem__title">{set.poem.title}</p>}
        <ol className="spr-poem__lines">
          {set.poem.lines.map((line, i) => <li key={i} className="spr-poem__line">
            <span className="spr-poem__num" aria-hidden="true">{i + 1}</span>
            <span>{line}</span>
          </li>)}
        </ol>
      </div>}
      {set.paragraphs.map((p, i) => <p key={i}>{p}</p>)}
      {set.notes && set.notes.length > 0 && <aside className="spr-notes" aria-label={set.poem ? "시와 함께 보는 메모" : "함께 볼 의견"}>
        <p className="spr-notes__label">{set.poem ? "시와 함께 보는 메모" : "함께 볼 의견"}</p>
        {set.notes.map((note, i) => <p key={i} className="spr-notes__item">{note}</p>)}
      </aside>}
    </article>
    <ol className="spr-questions">
      {set.questions.map((q, i) => <QuestionCard key={q.id} no={i + 1} q={q} value={work.answers[q.id] || ""} checked={work.checked.includes(q.id)}
        onAnswer={v => save({ answers: { ...work.answers, [q.id]: v } })}
        onCheck={on => save({ checked: on ? [...work.checked, q.id] : work.checked.filter(id => id !== q.id) })} />)}
    </ol>
    <div className="spr-foot">
      <Button variant="secondary" onClick={onBack}>연습 목록</Button>
      {onNext && <Button onClick={onNext}>다음 연습<ArrowRight size={18} aria-hidden="true" /></Button>}
    </div>
  </div>;
}

function FeedbackDetails({ evidence, rubric }: { evidence?: string[]; rubric?: string[] }) {
  if (!evidence?.length && !rubric?.length) return null;
  return <div className="spr-details">
    {evidence && evidence.length > 0 && <div className="spr-evidence">
      <p className="spr-details__label">글에서 찾은 근거</p>
      <ul className="spr-evidence__list">
        {evidence.map((quote, i) => <li key={i} className="spr-evidence__quote">“{quote}”</li>)}
      </ul>
    </div>}
    {rubric && rubric.length > 0 && <div className="spr-rubric">
      <p className="spr-details__label">내 답 점검하기</p>
      <ul className="spr-rubric__list">
        {rubric.map((item, i) => <li key={i}>{item}</li>)}
      </ul>
    </div>}
  </div>;
}

export function QuestionCard({ no, q, value, checked, onAnswer, onCheck }: { no: number; q: Question; value: string; checked: boolean; onAnswer: (v: string) => void; onCheck: (on: boolean) => void }) {
  const label = `${q.id}-prompt`;
  const right = q.options && value === String(q.answer);
  return <li className="spr-q">
    <p id={label} className="spr-q__prompt"><b className="num">{no}</b><span>{q.prompt}</span></p>
    {q.options
      ? <div className="spr-options" role="radiogroup" aria-labelledby={label}>
        {q.options.map((o, i) => <label key={i} data-picked={value === String(i) || undefined}>
          <input type="radio" name={q.id} checked={value === String(i)} disabled={checked} onChange={() => onAnswer(String(i))} /><span>{o}</span>
        </label>)}
      </div>
      : <textarea className="ui-textarea" aria-labelledby={label} placeholder="내 답을 써요" value={value} readOnly={checked} onChange={e => onAnswer(e.target.value)} />}
    <Button variant="secondary" disabled={!value.trim()} onClick={() => onCheck(!checked)}>
      {checked ? "답 고치기" : q.options ? "답 확인하기" : "예시 답과 견주기"}</Button>
    <div role="status" className="spr-feedback">
      {checked && <>
        {q.options
          ? <Notice tone={right ? "ok" : "warn"} title={right ? "맞았어요." : `알맞은 답: ${q.options[q.answer!]}`}>{q.why}</Notice>
          : <Notice className="spr-example" title="예시 답 (말이 달라도 글에서 근거를 찾았다면 괜찮아요)">{q.example}</Notice>}
        <FeedbackDetails evidence={q.evidence} rubric={q.options ? undefined : q.rubric} />
      </>}
    </div>
  </li>;
}
