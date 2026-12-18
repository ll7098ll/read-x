import React from "react";
import { moveLabel, moveOrder, moveRecordName, reviewOutcomeLabels, reviewPendingLabel, type ThinkingMove } from "../../../shared/thinking-process.mjs";
import { moveEvidenceWords, moveStateLabels, type MoveCell, type MoveRecord } from "../../../shared/move-record.mjs";
import "../../next/reading.css";

/**
 * 생각의 네 걸음(걸음별 기록). 교사·학부모·학생 화면이 같은 칸을 같은 규칙(shared/move-record)으로 읽는다.
 * 수는 질문의 수다. 잘했는지가 아니라 그 걸음을 해 보았는지를 적는다.
 */
type Audience = "student" | "teacher" | "parent";

const notes: Record<Audience, string> = {
  student: "질문의 수예요. 점수가 아니라, 걸음마다 내가 해 본 것을 적은 기록이에요.",
  teacher: "질문의 수입니다. 걸음을 해 보았는지만 적고, 잘했는지는 자기 설명의 교사 검토에서만 봅니다.",
  parent: "질문의 수예요. 점수가 아니라, 아이가 걸음마다 해 본 것을 적은 기록이에요.",
};

/** 네 칸. period: "이번 주"처럼 수 앞에 붙일 기간 말. 학부모에게는 도움 없이·도움 받아 한 수만 보인다. */
export function MoveCells({ summary, audience, grade, period, empty }: {
  summary: MoveCell[]; audience: Audience; grade?: number; period?: string; empty?: string;
}) {
  const none = !summary.some(cell => cell.alone || cell.helped);
  return <section className="rd-moves" aria-label={moveRecordName}>
    <ol className="rd-moves__cells">
      {moveOrder.map(move => {
        const cell = summary.find(c => c.move === move) || { move, alone: 0, helped: 0 };
        // 자기 설명의 '아직'은 검토 전과 한 번 더로 나누어 보여 주므로 따로 적지 않는다.
        const shown = audience === "parent" ? [] : [
          move !== "express" && cell.none ? `${moveStateLabels.none} ${cell.none}` : "",
          move === "judge" && cell.revised ? `점검 뒤 고쳐 씀 ${cell.revised}` : "",
          move === "express" && cell.pending ? `${reviewPendingLabel} ${cell.pending}` : "",
          move === "express" && cell.again ? `${reviewOutcomeLabels.needs_support} ${cell.again}` : "",
        ].filter(Boolean);
        return <li key={move}>
          <b>{moveLabel(move, grade)}</b>
          <span className="rd-moves__how">{moveEvidenceWords[move]}</span>
          <p className="rd-moves__count">
            <span><span className="num">{cell.alone}</span>{moveStateLabels.alone}</span>
            <span><span className="num">{cell.helped}</span>{moveStateLabels.helped}</span>
          </p>
          {shown.length > 0 && <span className="rd-moves__more">{shown.join(" · ")}</span>}
        </li>;
      })}
    </ol>
    <p className="rd-quiet">{none && empty ? empty : `${period ? `${period} ` : ""}${notes[audience]}`}</p>
  </section>;
}

const expressWords = { confirmed: reviewOutcomeLabels.success, again: reviewOutcomeLabels.needs_support, pending: reviewPendingLabel };

/** 질문 하나의 네 걸음을 한 줄로. 교사에게는 4기준 점수(매겼을 때)를 걸음 옆에 붙인다. */
export function MoveLine({ record, grade, teacher }: { record: MoveRecord | null; grade?: number; teacher?: boolean }) {
  if (!record) return null;
  const word = (move: ThinkingMove) => move === "express" ? expressWords[record.express.review]
    : move === "notice" && record.notice.given && record.notice.state === "helped" ? "선생님이 짚어 준 문단에서"
    : `${moveStateLabels[record[move].state]}${move === "judge" && record.judge.revised ? " · 고쳐 씀" : ""}`;
  return <ul className="rd-moveline" aria-label={moveRecordName}>
    {moveOrder.map((move, i) => <li key={move} data-state={record[move].state}>
      <b>{moveLabel(move, grade)}</b>{word(move)}{teacher && record.express.rubric ? ` · ${record.express.rubric[i]}점` : ""}
    </li>)}
  </ul>;
}
