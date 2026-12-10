import React, { useState } from "react";
import { Play, RotateCcw } from "lucide-react";
import { Button } from "../../ui";
import "../../next/reading.css";

const sentences = ["운동장에 비가 내렸어요.", "그래서 체육 수업을 교실에서 했어요."];

/** 원인과 결과가 '그래서'로 이어지는 짧은 예문. 읽기 수업의 시범 첫머리에서 펼쳐 본다. */
export function CauseAndResultExample() {
  const [play, setPlay] = useState(0);
  return <div className="rd-cause">
    <ol className="rd-cause__steps" aria-label="그래서로 연결한 두 문장">
      <li><span>원인</span><p>{sentences[0]}</p></li>
      <li><i key={play} data-play={play > 0} aria-hidden="true" /><span>결과</span><p><strong>그래서</strong> 체육 수업을 교실에서 했어요.</p></li>
    </ol>
    <Button variant="soft" className="no-print" onClick={() => setPlay(n => n + 1)}>
      {play ? <RotateCcw size={18} aria-hidden="true" /> : <Play size={18} aria-hidden="true" />}
      {play ? "연결 다시 보기" : "문장이 이어지는 시범 보기"}
    </Button>
  </div>;
}
