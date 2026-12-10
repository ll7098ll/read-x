import React from "react";
import { Meter } from "../../ui";
import "../../next/exam.css";

export function AnswerProgress({ answered, total, saved = false }: { answered: number; total: number; saved?: boolean }) {
  const label = saved ? "저장한 답안" : "응답한 문항";
  return <div className="xm-progress">
    <p><strong className="num">{label} {answered}/{total}</strong><span className="num">{saved ? "미저장" : "미응답"} {total - answered}문항</span></p>
    <Meter value={answered} max={total || 1} label={label}/>
  </div>;
}
