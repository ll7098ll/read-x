import React from 'react';
import type {ExamIllustration,ExamPassage} from '../../types/exam';
import {cx} from '../../ui';
import '../../next/exam.css';

function Illustration({ figure, highlighted }: { figure: ExamIllustration; highlighted: boolean }) {
  return <figure className={cx('xm-figure',highlighted&&'xm-evidence')}>
    <img src={`data:image/png;base64,${figure.png}`} alt={figure.description}/>
    <figcaption>{figure.caption}</figcaption>
    <details><summary>그림을 글로 보기</summary><p>{figure.description}</p></details>
  </figure>;
}

function ReadingTable({ table, highlighted }: { table: NonNullable<ExamPassage['table']>; highlighted: boolean }) {
  return <div className={cx('xm-tablewrap',highlighted&&'xm-evidence')} tabIndex={0} role="region" aria-label={table.caption}>
    <table className="ui-table"><caption>{table.caption}</caption>
      <thead><tr>{table.columns.map((column,index)=><th key={index} scope="col">{column}</th>)}</tr></thead>
      <tbody>{table.rows.map((row,index)=><tr key={index}>
        <th scope="row">{row[0]}</th>{row.slice(1).map((cell,i)=><td key={i}>{cell}</td>)}
      </tr>)}</tbody>
    </table>
  </div>;
}

export function Passage({ passage: p, evidence = [] }: { passage: ExamPassage; evidence?: string[] }) {
  return <article className="xm-passage">
    <header className="xm-passage__head">
      <p>{p.domain} · <span className="num">{p.questions[0].number}–{p.questions[p.questions.length - 1].number}번</span></p>
      <h2>{p.title}</h2>
    </header>
    {p.paragraphs.map((para, i) => <p key={para.id} id={`evidence-${para.id}`} className={cx('xm-para',evidence.includes(para.id)&&'xm-evidence')}>
      <span className="xm-para__no num">{i + 1}</span><span>{para.label&&<strong className="xm-source">{para.label}</strong>}{para.text}</span>
    </p>)}
    {p.table && <ReadingTable table={p.table} highlighted={evidence.includes(p.table.id)}/>}
    {p.illustration && <Illustration figure={p.illustration} highlighted={evidence.includes(p.illustration.id)}/>}
  </article>;
}

export function EvidenceReference({ passage, id }: { passage: ExamPassage; id: string }) {
  if (passage.illustration?.id === id) return <Illustration figure={passage.illustration} highlighted/>;
  if (passage.table?.id === id) return <ReadingTable table={passage.table} highlighted/>;
  const paragraph = passage.paragraphs.find(item => item.id === id);
  return paragraph ? <blockquote className="xm-quote xm-evidence">
    {paragraph.label&&<strong className="xm-source">{paragraph.label}</strong>}{paragraph.text}
  </blockquote> : null;
}
