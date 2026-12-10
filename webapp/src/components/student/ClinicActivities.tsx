import React, { useState } from 'react';
import { Lightbulb } from 'lucide-react';
import { Notice, withBold } from '../../ui';
import type { PrescriptionClinic, VaccineItem, CommonRemedialSlot } from '../../types/courseware';
import { InlineClozeBuilder } from '../tei/InlineClozeBuilder';
import { GuidedResponse } from '../tei/GuidedResponse';
import '../../next/studio.css';

export function ChoicePractice({ question, choices, correct, feedback }: {
  question: string; choices: string[]; correct: string; feedback: string;
}) {
  const [picked, setPicked] = useState<string | null>(null);
  return <div className="st-choice">
    <h3 className="st-choice__q">{withBold(question)}</h3>
    <div className="st-choice__opts">{choices.map(choice => <button key={choice} type="button" className="st-pick" aria-pressed={picked === choice}
      onClick={() => setPicked(choice)}>{choice}</button>)}</div>
    {picked !== null && <p role="status" className="st-result" data-tone={picked === correct ? 'ok' : 'retry'}>
      <b>{picked === correct ? '맞았어요. ' : '근거를 다시 확인해 보세요. '}</b>{withBold(feedback)}</p>}
  </div>;
}

export function VaccinePractice({ items }: { items: VaccineItem[] }) {
  return <ul className="st-choices">{items.map((item, i) => <li key={i}><ChoicePractice question={item.statement}
    choices={['O','X']} correct={item.answer} feedback={item.reason} /></li>)}</ul>;
}

export function ClinicDrill({ drill, draftKey }: { drill: PrescriptionClinic['step1_2_drill']; draftKey?: string }) {
  return drill.activityType === 'guided_response'
    ? <GuidedResponse title="생각을 따라 연습하기" instruction={drill.task} draftKey={draftKey} />
    : <section className="st-widget"><p className="st-snippet">{drill.passage_snippet.replace(/<[^>]*>/g, '')}</p>
      <InlineClozeBuilder promptTitle={drill.think_aloud_prompt} sentences={drill.cloze_sentences} blanks={drill.blanks} /></section>;
}

export function CommonFoundationStudio({ data }: { data: CommonRemedialSlot }) {
  return <article className="st-sheet">
    <header className="st-head">
      <p className="st-eyebrow">기초 다지기 · {data.grade}</p>
      <h1>{data.title}</h1>
    </header>
    <Notice icon={<Lightbulb size={20} />}>{withBold(data.rule_box)}</Notice>
    <section className="st-step">
      <h2><i>1</i>글을 읽고 답해요</h2>
      <div className="st-widget">
        <p className="st-snippet">{data.passage_snippet}</p>
        <ChoicePractice question={data.mini_question} choices={data.choices} correct={data.correct} feedback={data.feedback} />
      </div>
    </section>
    <section className="st-step">
      <h2><i>2</i>맞으면 O, 틀리면 X를 골라요</h2>
      <div className="st-widget"><VaccinePractice items={data.ox_items} /></div>
    </section>
  </article>;
}
