/**
 * 배포판(Firebase) 리포트의 숫자(2026-12-16 계획 7절·8단계). Firestore를 읽지 않는 순수 계산이다.
 * - 읽기 기록: 학생 계정의 학습 기록(users/{uid}/progress/readx_reading_workspace_v1)의 본문(저장된 JSON 글).
 * - 모의고사: 학원의 배정(assignments)과 응시(attempts). 점수는 학생 브라우저가 매긴 것이다.
 * 숫자는 계정 서버와 같은 shared/report-metrics로 센다. 첫 응답으로 세고, 순위·백분위는 없다.
 */
import { firstResponseMetrics, helpOutcome, ratio, type Ratio } from "../../shared/report-metrics.mjs";
import { skillOrder, skillLabels, skillByBehavior } from "../../shared/taxonomy.mjs";

export const READING_RECORD_KEY = "readx_reading_workspace_v1";

export type CloudObservation = {
  id: string; skill: string; title: string; date: string;
  /** evidenceMatch가 null이면 근거 문단을 선생님이 짚어 준 응답이다. 근거 지표의 분모에서 빠진다. */
  first: { choiceMatch: boolean | null; evidenceMatch: boolean | null; hintLevel: number };
  submissions: number; review: { outcome: string } | null;
  firstReason: string; latestReason: string;
};

type Submission = { id?: string; at?: string; choiceMatch?: boolean | null; evidenceMatch?: boolean | null; evidenceGiven?: boolean; hintLevel?: number; reason?: string;
  review?: { outcome: string }; questionSnapshot?: { skill?: string; prompt?: string }; passageSnapshot?: { title?: string } };
type Response = { submissions?: Submission[] };

/** 저장된 읽기 기록 글에서 문항마다 첫 응답 하나를 꺼낸다. 다시 푼 기록(archives)도 따로 센다. 읽을 수 없으면 빈 목록. */
export function readingObservations(body: string | null | undefined): CloudObservation[] {
  if (!body) return [];
  let sessions: Record<string, Record<string, unknown>>;
  try { sessions = JSON.parse(body)?.state?.sessions || {}; } catch { return []; }
  const out: CloudObservation[] = [];
  for (const [key, session] of Object.entries(sessions)) {
    const run = session?.["progressive-v1"] as { responses?: Record<string, Response>; archives?: { responses?: Record<string, Response> }[] } | undefined;
    if (!run?.responses) continue;
    const runs = [run.responses, ...(run.archives || []).map(a => a.responses || {})];
    runs.forEach((responses, round) => {
      for (const [questionId, response] of Object.entries(responses)) {
        const subs = response?.submissions || [];
        const first = subs[0], last = subs[subs.length - 1];
        if (!first || (typeof first.evidenceMatch !== "boolean" && !first.evidenceGiven)) continue;
        out.push({
          id: `${key}:${round}:${questionId}`, skill: last.questionSnapshot?.skill || "", title: last.passageSnapshot?.title || key,
          date: (first.at || "").slice(0, 10),
          first: { choiceMatch: typeof first.choiceMatch === "boolean" ? first.choiceMatch : null, evidenceMatch: first.evidenceGiven ? null : first.evidenceMatch ?? null, hintLevel: first.hintLevel || 0 },
          submissions: subs.length, review: last.review ? { outcome: last.review.outcome } : null,
          firstReason: first.reason || "", latestReason: last.reason || "",
        });
      }
    });
  }
  return out.sort((a, b) => a.date.localeCompare(b.date));
}

/** 읽은 글 수: 응답을 하나라도 남긴 글(같은 글을 다시 풀면 한 번 더). */
export const passagesRead = (os: CloudObservation[]) => new Set(os.map(o => o.id.split(":").slice(0, 2).join(":"))).size;

/** 기능별 첫 선택 정답·첫 근거 포함. 어휘·문장은 읽기 수업 문항으로 재지 않아 분모가 0이다. */
export function skillRows(os: CloudObservation[]) {
  return skillOrder.map(skill => {
    const m = firstResponseMetrics(os.filter(o => skillByBehavior[o.skill] === skill));
    return { skill, label: skillLabels[skill], firstChoice: m.firstChoice, firstEvidence: m.firstEvidence };
  });
}

const weekOf = (date: string) => { const d = new Date(date + "T00:00:00Z"); d.setUTCDate(d.getUTCDate() - (d.getUTCDay() + 6) % 7); return d.toISOString().slice(0, 10); };
/** 주마다 첫 근거 포함(응답한 날짜의 주). 기록 없는 주는 넣지 않는다(그림이 비운다). */
export function weeklyEvidence(os: CloudObservation[], weeks = 8, today = new Date().toISOString().slice(0, 10)) {
  const last = weekOf(today), starts: string[] = [];
  for (let i = weeks - 1; i >= 0; i--) { const d = new Date(last + "T00:00:00Z"); d.setUTCDate(d.getUTCDate() - 7 * i); starts.push(d.toISOString().slice(0, 10)); }
  return starts.map(start => { const m = firstResponseMetrics(os.filter(o => o.date && weekOf(o.date) === start)).firstEvidence; return { start, value: m.denominator ? m : null }; });
}

/** 처음 설명과 고친 설명이 다른 가장 최근 응답 하나. */
export function changedThinking(os: CloudObservation[]) {
  const o = [...os].reverse().find(o => o.submissions > 1 && o.firstReason && o.latestReason && o.firstReason !== o.latestReason);
  return o ? { title: o.title, first: o.firstReason, latest: o.latestReason } : null;
}

export type ExamForm = { id: string; title: string; passages: { questions: { id: string; options: string[]; answer: number }[] }[] };
export type CloudAttempt = { studentUid: string; assignmentId: string; status: string; answers: Record<string, unknown>; score: number | null; maxScore: number | null; submittedAt?: { toMillis(): number } | null };
export type CloudAssignment = { id: string; title: string; contentId: string; resultsReleased: boolean; createdAt?: { toMillis(): number } | null };

/** 회차 하나의 문항별 선지 선택 수(제출한 응시만). 답하지 않은 문항은 따로 센다. */
export function optionSpread(form: ExamForm, attempts: CloudAttempt[]) {
  const done = attempts.filter(a => a.status === "submitted");
  const questions = form.passages.flatMap(p => p.questions).map((q, i) => {
    const counts = q.options.map(() => 0); let unanswered = 0;
    for (const a of done) { const c = a.answers?.[q.id]; if (typeof c === "number" && Number.isInteger(c) && c >= 0 && c < counts.length) counts[c]++; else unanswered++; }
    return { key: q.id, label: `${i + 1}번 문항`, counts, answer: q.answer, unanswered };
  });
  return { takers: done.length, questions };
}

/** 한 학생의 모의고사 회차(제출한 것). onlyReleased면 결과를 공개한 회차만(학생·보호자). */
export function examRounds(assignments: CloudAssignment[], attempts: CloudAttempt[], onlyReleased: boolean) {
  const points = assignments
    .filter(a => !onlyReleased || a.resultsReleased)
    .map(a => ({ a, t: attempts.find(t => t.assignmentId === a.id && t.status === "submitted" && t.maxScore) }))
    .filter((v): v is { a: CloudAssignment; t: CloudAttempt } => !!v.t)
    .sort((x, y) => (x.t.submittedAt?.toMillis() ?? 0) - (y.t.submittedAt?.toMillis() ?? 0))
    .map(({ a, t }) => ({ key: a.id, label: a.title, value: ratio(t.score || 0, t.maxScore || 0) as Ratio }));
  // 배포판의 모의고사는 응시 조건(시간·읽기 지원) 기록이 없어 한 줄로 잇는다.
  return points.length ? [{ key: "all", label: "응시 조건 기록 없음", points }] : [];
}

/** 반 전체(교사·원장): 학생별 줄과 반 합계. readings에 없는 학생은 기록을 읽지 못한 학생이다. */
export function classReport(students: { uid: string; name: string }[], readings: Map<string, CloudObservation[] | null>) {
  const all = students.flatMap(s => readings.get(s.uid) || []);
  return {
    skills: skillRows(all), help: helpOutcome(all), weekly: weeklyEvidence(all),
    students: students.map(s => {
      const os = readings.get(s.uid);
      const m = os ? firstResponseMetrics(os) : null;
      return { uid: s.uid, name: s.name, readable: !!os, passages: os ? passagesRead(os) : 0, firstChoice: m?.firstChoice || ratio(0, 0), firstEvidence: m?.firstEvidence || ratio(0, 0), hints: m?.hints || ratio(0, 0),
        lastDate: os?.length ? os[os.length - 1].date : "" };
    })
  };
}

/** 한 아이(보호자·학생): 읽은 글, 찾은 근거, 기능별 근거, 달라진 생각. */
export function childReport(os: CloudObservation[]) {
  return { passages: passagesRead(os), evidenceFound: os.filter(o => o.first.evidenceMatch).length, skills: skillRows(os), changed: changedThinking(os), weekly: weeklyEvidence(os) };
}
