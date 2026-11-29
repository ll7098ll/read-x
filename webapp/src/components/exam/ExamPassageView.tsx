import React from 'react';
import type {ExamIllustration,ExamPassage} from '../../types/exam';

function Illustration({ figure, highlighted }: { figure: ExamIllustration; highlighted: boolean }) {
  return <figure className={`ex-illustration${highlighted ? ' ex-evidence' : ''}`}>
    <img src={`data:image/png;base64,${figure.png}`} alt={figure.description}/>
    <figcaption>{figure.caption}</figcaption>
    <details><summary>그림을 글로 보기</summary><p>{figure.description}</p></details>
  </figure>;
}

function ReadingTable({ table, highlighted }: { table: NonNullable<ExamPassage['table']>; highlighted: boolean }) {
  return <div className={`ex-table-wrap ex-reading-table${highlighted?' ex-evidence':''}`} tabIndex={0} role="region" aria-label={table.caption}>
    <table><caption>{table.caption}</caption>
      <thead><tr>{table.columns.map((column,index)=><th key={index} scope="col">{column}</th>)}</tr></thead>
      <tbody>{table.rows.map((row,index)=><tr key={index}>
        <th scope="row">{row[0]}</th>{row.slice(1).map((cell,i)=><td key={i}>{cell}</td>)}
      </tr>)}</tbody>
    </table>
  </div>;
}

export function Passage({ passage: p, evidence = [] }: { passage: ExamPassage; evidence?: string[] }) {
  return <article className="ex-passage">
    <span className="ex-eyebrow">{p.domain} · {p.questions[0].number}–{p.questions[p.questions.length - 1].number}번</span>
    <h2>{p.title}</h2>
    {p.paragraphs.map((para, i) => <p key={para.id} id={`evidence-${para.id}`} className={evidence.includes(para.id) ? 'ex-evidence' : ''}>
      <span className="ex-paragraph-number">{i + 1}</span>{para.label&&<strong className="ex-source-label">{para.label}</strong>}{para.text}
    </p>)}
    {p.table && <ReadingTable table={p.table} highlighted={evidence.includes(p.table.id)}/>}
    {p.illustration && <Illustration figure={p.illustration} highlighted={evidence.includes(p.illustration.id)}/>}
  </article>;
}

export function EvidenceReference({ passage, id }: { passage: ExamPassage; id: string }) {
  if (passage.illustration?.id === id) return <Illustration figure={passage.illustration} highlighted/>;
  if (passage.table?.id === id) return <ReadingTable table={passage.table} highlighted/>;
  const paragraph = passage.paragraphs.find(item => item.id === id);
  return paragraph ? <blockquote className="ex-evidence">
    {paragraph.label&&<strong className="ex-source-label">{paragraph.label}</strong>}{paragraph.text}
  </blockquote> : null;
}
