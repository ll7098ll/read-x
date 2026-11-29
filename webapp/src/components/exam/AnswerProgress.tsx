import React from "react";
import "./answer-progress.css";

export function AnswerProgress({ answered, total, saved = false }: { answered: number; total: number; saved?: boolean }) {
  const label = saved ? "저장한 답안" : "응답한 문항";
  return <div className="rx-answer-progress">
    <div><strong>{label} {answered}/{total}</strong><span>{saved ? "미저장" : "미응답"} {total - answered}문항</span></div>
    <progress aria-label={label} value={answered} max={total || 1}/>
  </div>;
}
