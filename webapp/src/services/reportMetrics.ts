import type { JourneyAttempt } from "./learningJourney";
import { journeyTasks, type TaskId } from "../data/learningJourney";
// 계산은 계정 서버의 /overview와 같은 모듈(shared/report-metrics)로 한다. 이 파일은 체험 기록을 그 모듈의 입력으로 바꾼다.
import {
  ratio,
  percentText,
  rubricCriteria,
  validRubric,
  rubricSummary,
  firstResponseMetrics,
  type Ratio,
  type Rubric,
} from "../../shared/report-metrics.mjs";
export { ratio, percentText, rubricCriteria, validRubric };
export type { Ratio, Rubric };
export type ReportRecord = {
  id: string;
  learnerId: string;
  date: string;
  title: string;
  goal: string;
  initial: null | {
    choiceCorrect: boolean | null;
    evidenceCorrect: boolean | null;
    hints: number;
    independent: boolean;
    fresh: boolean;
    transfer: boolean;
    confirmed: boolean | null;
  };
  rubric: Rubric | null;
  revised: boolean;
};
export function summarizeReport(
  input: ReportRecord[],
  start = "",
  end = "9999-12-31",
) {
  const seen = new Set<string>();
  const rows = input.filter((r) => {
    const key = `${r.learnerId}:${r.id}`;
    if (r.date < start || r.date > end || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  const submitted = rows.filter((r) => r.initial);
  const first = firstResponseMetrics(
    submitted.map((r) => ({
      first: {
        choiceMatch: r.initial!.choiceCorrect,
        evidenceMatch: r.initial!.evidenceCorrect,
        hintLevel: r.initial!.hints,
      },
      submissions: r.revised ? 2 : 1,
      review: null,
    })),
  );
  const transfer = submitted.filter(
    (r) =>
      r.initial!.transfer &&
      r.initial!.fresh &&
      r.initial!.independent &&
      r.initial!.hints === 0,
  );
  const transferReviewed = transfer.filter(
    (r) => typeof r.initial!.confirmed === "boolean",
  );
  const rubric = rubricSummary(submitted.map((r) => r.rubric));
  return {
    rows,
    submitted: submitted.length,
    assigned: rows.length,
    learners: new Set(rows.map((r) => r.learnerId)).size,
    completion: ratio(submitted.length, rows.length),
    answer: first.firstChoice,
    evidence: first.firstEvidence,
    help: first.hints,
    independent: ratio(
      submitted.filter((r) => r.initial!.independent && r.initial!.hints === 0)
        .length,
      submitted.length,
    ),
    transfer: ratio(
      transferReviewed.filter((r) => r.initial!.confirmed).length,
      transferReviewed.length,
    ),
    transferPending: transfer.length - transferReviewed.length,
    reviewed: rubric.reviewed,
    pending: submitted.length - rubric.reviewed,
    rubricAverage: rubric.average,
    criterionAverages: rubric.criterionAverages,
    corrections: submitted.filter((r) => r.revised).length,
  };
}
export type ReportSummary = ReturnType<typeof summarizeReport>;
/** Historical first submissions remain the unit of initial accuracy and transfer, even after correction. */
export function journeyReportRecords(attempt: JourneyAttempt): ReportRecord[] {
  return (Object.keys(journeyTasks) as TaskId[]).map((task) => {
    const submissions = attempt.responses[task]?.submissions || [],
      first = submissions[0];
    return {
      id: `${attempt.id}:${task}`,
      learnerId: "local-practice",
      date: (first?.at || attempt.createdAt).slice(0, 10),
      title: journeyTasks[task].target,
      goal: task,
      initial: first
        ? {
            choiceCorrect: null,
            evidenceCorrect: first.evidenceMatch,
            hints: first.helpLevel,
            independent: first.support === "independent",
            fresh: first.exposure === "new",
            transfer: task === "transfer",
            confirmed: first.review ? first.review.outcome === "success" : null,
          }
        : null,
      rubric: null,
      revised: submissions.length > 1,
    };
  });
}

export function reportCsv(
  rows: ReportRecord[],
  names: Record<string, string> = {},
) {
  const cell = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const yes = (v: boolean | null | undefined) =>
    typeof v === "boolean" ? (v ? "1" : "0") : "";
  return (
    "\uFEFF" +
    [
      [
        "자료구분",
        "활동ID",
        "학생",
        "날짜",
        "활동",
        "목표",
        "제출",
        "첫 선택 정답",
        "첫 근거 일치",
        "첫 응답 도움 수",
        "처음 보는 글",
        "독립 조건",
        "전이 확인",
        "첫 수행 교사 확인",
        "수정 있음",
        ...rubricCriteria.map((c) => c.name + "(0~2)"),
      ],
      ...rows.map((r) => [
        "가상 예시",
        r.id,
        names[r.learnerId] || r.learnerId,
        r.date,
        r.title,
        r.goal,
        r.initial ? 1 : 0,
        yes(r.initial?.choiceCorrect),
        yes(r.initial?.evidenceCorrect),
        r.initial?.hints,
        yes(r.initial?.fresh),
        yes(r.initial?.independent),
        yes(r.initial?.transfer),
        yes(r.initial?.confirmed),
        r.revised ? 1 : 0,
        ...(r.rubric || ["", "", "", ""]),
      ]),
    ]
      .map((row) => row.map(cell).join(","))
      .join("\r\n")
  );
}
