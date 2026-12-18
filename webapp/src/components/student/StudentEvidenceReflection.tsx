import React from "react";
import type { JourneyPassage } from "../../data/learningJourney";
import "../../next/reading.css";

type EvidenceResponse = {
  passageId?: string;
  passageSnapshot?: JourneyPassage;
  evidence: string[];
  reason: string;
  /** 근거 문단을 선생님이 짚어 준 제출(반쯤 푼 문제). */
  evidenceGiven?: boolean;
  clues?: { paragraph: string; quote: string }[];
  why?: Record<string, string>;
};

/** 고른 근거 문단과 쓴 설명을 나란히 보여 준다. 원문은 제출 당시의 글을 쓴다. */
export function StudentEvidenceReflection({ submission, fallbackPassage, reader = "student" }: {
  submission: EvidenceResponse;
  fallbackPassage?: JourneyPassage;
  reader?: "student" | "teacher" | "parent";
}) {
  const passage = submission.passageSnapshot ||
    (!submission.passageId || submission.passageId === fallbackPassage?.id ? fallbackPassage : undefined);
  const chosen = new Set(submission.evidence);
  const paragraphs = (passage?.paragraphs || []).map((p, i) => ({
    id: p.id, number: i + 1, text: p.sentences.map(sentence=>sentence.text).join(" "),
  }));
  const evidence = paragraphs.filter(p=>chosen.has(p.id));
  const subject = reader === "parent" ? "아이가" : reader === "teacher" ? "학생이" : "내가";
  return <div className="rd-reflect">
    <div className="rd-reflect__pair">
      <section aria-label="선택한 근거"><h4>{submission.evidenceGiven ? "선생님이 짚어 준 문단" : `${subject} 고른 근거`}</h4>
        {evidence.map(p=><blockquote key={p.id}><small>{p.number}문단</small>{p.text}
          {submission.why?.[p.id] && <span className="rd-reflect__why"><b>왜 여기인가요?</b>{submission.why[p.id]}</span>}
        </blockquote>)}
        {!!submission.clues?.length && <>
          <h4>{subject} 고른 문장</h4>
          {submission.clues.map(c=><blockquote key={c.paragraph+c.quote}><small>{paragraphs.find(p=>p.id===c.paragraph)?.number ?? "?"}문단</small>{c.quote}</blockquote>)}
        </>}
        {evidence.length < chosen.size && <p className="rd-quiet">당시 선택한 문단의 원문 일부를 확인할 수 없어요.</p>}
        {!chosen.size && <p className="rd-quiet">선택한 문단이 없어요.</p>}
      </section>
      <section aria-label="작성한 설명"><h4>{subject} 쓴 설명</h4><p className="rd-reflect__reason">{submission.reason || "아직 작성한 설명이 없어요."}</p></section>
    </div>
    {paragraphs.length > 0 && <details className="rd-reflect__source no-print"><summary>원문 다시 보기</summary>
      <h4>{passage.title}</h4>
      {paragraphs.map(p=><p key={p.id} data-chosen={chosen.has(p.id)}><b>{p.number}문단{chosen.has(p.id) ? submission.evidenceGiven ? " · 선생님이 짚어 준 문단" : ` · ${subject} 고른 근거` : ""}</b>{p.text}</p>)}
    </details>}
  </div>;
}
