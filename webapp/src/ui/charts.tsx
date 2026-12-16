import React, { useEffect, useRef, useState } from "react";
import { Segmented, TableWrap, cx } from "./index";
import { ratio, ratioText, statusWords, type Ratio, type Status } from "../../shared/report-metrics.mjs";
import "./charts.css";

/**
 * 리포트 그림 부품 8종(2026-12-16 계획 6-1). 차트 라이브러리 없이 HTML·SVG로 그린다.
 * - 숫자는 shared/report-metrics로 만들고 같은 말로 적는다("6/8 · 75%", 분모 5 미만은 개수만).
 * - 색만으로 말하지 않는다: 상태는 모양과 말이 함께 가고, 모든 그림에 '표로 보기'가 있다.
 * - 색은 역할 이름만 쓴다: 값 하나는 파랑(--action), 나머지·오답은 회색, 상태는 --ok·--warn·--danger.
 * - 마우스를 올리거나 키보드로 고르면 값이 뜨지만, 같은 값이 표에 모두 있다(올려야만 보이는 정보 없음).
 */

export type { Ratio, Status };
type Tip = { text: string; x: number; y: number } | null;
/** 값 풍선과 읽어 주기 이름을 같은 글로 단다. 키보드로 고를 수 있게 한다. */
const tipProps = (text: string) => ({ "data-tip": text, "aria-label": text, tabIndex: 0 });

/** 그림 틀: 제목, 그림/표 전환, 읽어 주기 요약, 값 풍선. table이 없으면 그림 자체가 표인 부품이다. */
export function ChartFrame({ title, summary, table, legend, className, children }: {
  title: React.ReactNode; summary: string; table?: React.ReactNode; legend?: React.ReactNode; className?: string; children: React.ReactNode;
}) {
  const [view, setView] = useState<"chart" | "table">("chart");
  const [tip, setTip] = useState<Tip>(null);
  const plot = useRef<HTMLDivElement>(null);
  const show = (target: EventTarget | null) => {
    const el = (target as HTMLElement | null)?.closest?.("[data-tip]") as HTMLElement | null;
    if (!el || !plot.current) return setTip(null);
    const box = plot.current.getBoundingClientRect(), mark = el.getBoundingClientRect();
    setTip({ text: el.dataset.tip || "", x: mark.left - box.left + mark.width / 2, y: mark.top - box.top });
  };
  const label = typeof title === "string" ? title : "그림";
  return <figure className={cx("ui-chart", className)}>
    <figcaption className="ui-chart__head">
      <span className="ui-chart__title">{title}</span>
      {table && <span className="no-print"><Segmented label={`${label} 보는 방식`} value={view} onChange={setView}
        options={[{ value: "chart", label: "그림" }, { value: "table", label: "표로 보기" }]} /></span>}
    </figcaption>
    <p className="sr-only">{summary}</p>
    {view === "table" && table ? <TableWrap label={`${label} 표`}>{table}</TableWrap> : <>
      <div ref={plot} className="ui-chart__plot"
        onPointerOver={e => show(e.target)} onPointerLeave={() => setTip(null)}
        onFocus={e => show(e.target)} onBlur={() => setTip(null)}>
        {children}
        {tip && <div className="ui-chart__tip" role="tooltip" style={{ left: tip.x, top: tip.y }}>{tip.text}</div>}
      </div>
      {legend && <div className="ui-chart__legend">{legend}</div>}
    </>}
  </figure>;
}

/** 범례 한 칸. 모양은 그림의 표시와 같은 것을 쓴다. */
export const LegendItem = ({ mark, children }: { mark: React.ReactNode; children: React.ReactNode }) =>
  <span className="ui-chart__key">{mark}{children}</span>;
const Swatch = ({ tone }: { tone: "action" | "muted" | "soft" }) => <i className="ui-chart__swatch" data-tone={tone} aria-hidden="true" />;

/** 상태 모양: 확인됨 ●, 더 확인 필요 ▲, 연습 필요 ◆, 아직 안 봄 ○(점선). 색이 없어도 모양과 말로 읽힌다. */
export function StatusMark({ status, withWord = false }: { status: Status; withWord?: boolean }) {
  const shape = status === "secure" ? <circle cx="7" cy="7" r="5.5" />
    : status === "check" ? <path d="M7 1.5 L12.8 12 H1.2 Z" />
    : status === "practice" ? <path d="M7 1 L13 7 L7 13 L1 7 Z" />
    : <circle cx="7" cy="7" r="5" fill="none" strokeDasharray="2.5 2" strokeWidth="1.5" />;
  return <span className="ui-status" data-status={status}>
    <svg viewBox="0 0 14 14" width="14" height="14" aria-hidden="true">{shape}</svg>
    {withWord ? statusWords[status] : <span className="sr-only">{statusWords[status]}</span>}
  </span>;
}
export const StatusLegend = ({ statuses = ["secure", "check", "practice", "unseen"] as Status[] }) =>
  <>{statuses.map(s => <LegendItem key={s} mark={<StatusMark status={s} />}>{statusWords[s]}</LegendItem>)}</>;

const pct = (r: Ratio) => r.denominator ? Math.max(0, Math.min(1, r.numerator / r.denominator)) * 100 : 0;
const valueTextOf = (r: Ratio, unit = "", countOnly = false) => !r.denominator ? "기록 없음" : countOnly ? `${r.numerator}/${r.denominator}${unit}` : ratioText(r, { unit });
/** 그림 끝에 적는 숫자 하나: 분모가 5 이상이면 %, 아니면 개수. */
const endText = (r: Ratio) => r.denominator >= 5 && r.percent != null ? `${r.percent}%` : `${r.numerator}/${r.denominator}`;

/* ── 1. 분수 막대 ─────────────────────────────────────────── */
export type FractionRow = { key: string; label: string; numerator: number; denominator: number; status?: Status; previous?: { numerator: number; denominator: number } };
/** 분자/분모 가로 막대. previous가 있으면 지난 기간을 막대 아래 가는 선으로 겹쳐 보인다. countOnly면 %를 쓰지 않는다(학생 리포트의 수업 기록). */
export function FractionBars({ title, rows, unit = "", previousLabel = "지난 기간", countOnly = false }: { title: string; rows: FractionRow[]; unit?: string; previousLabel?: string; countOnly?: boolean }) {
  const valueText = (r: Ratio, u = "") => valueTextOf(r, u, countOnly);
  const hasPrev = rows.some(r => r.previous);
  const summary = `${title}: ` + rows.map(r => `${r.label} ${valueText(ratio(r.numerator, r.denominator), unit)}${r.status ? ` ${statusWords[r.status]}` : ""}`).join(", ");
  return <ChartFrame title={title} summary={summary}
    legend={<>{rows.some(r => r.status) && <StatusLegend statuses={[...new Set(rows.map(r => r.status).filter(Boolean))] as Status[]} />}
      {hasPrev && <LegendItem mark={<i className="ui-fbar__prevkey" aria-hidden="true" />}>{previousLabel}</LegendItem>}</>}
    table={<table className="ui-table"><thead><tr><th scope="col">항목</th><th scope="col">이번</th>{hasPrev && <th scope="col">{previousLabel}</th>}{rows.some(r => r.status) && <th scope="col">상태</th>}</tr></thead>
      <tbody>{rows.map(r => <tr key={r.key}><th scope="row">{r.label}</th><td className="num">{valueText(ratio(r.numerator, r.denominator), unit)}</td>
        {hasPrev && <td className="num">{r.previous ? valueText(ratio(r.previous.numerator, r.previous.denominator), unit) : "—"}</td>}
        {rows.some(x => x.status) && <td>{r.status ? statusWords[r.status] : "—"}</td>}</tr>)}</tbody></table>}>
    <ul className="ui-fbar">{rows.map(r => {
      const now = ratio(r.numerator, r.denominator), prev = r.previous && ratio(r.previous.numerator, r.previous.denominator);
      return <li key={r.key} className="ui-fbar__row">
        <span className="ui-fbar__label">{r.status && <StatusMark status={r.status} />}{r.label}</span>
        <span className="ui-fbar__track" role="img" {...tipProps(`${r.label} ${valueText(now, unit)}${prev ? ` · ${previousLabel} ${valueText(prev, unit)}` : ""}`)}>
          <i className="ui-fbar__fill" style={{ width: `${pct(now)}%` }} />
          {prev && prev.denominator > 0 && <i className="ui-fbar__prev" style={{ width: `${pct(prev)}%` }} />}
        </span>
        <span className="ui-fbar__value num">{valueText(now, unit)}</span>
      </li>;
    })}</ul>
  </ChartFrame>;
}

/* ── 2. 칸 지도 ───────────────────────────────────────────── */
export type Cell = { numerator: number; denominator: number; status: Status } | null;
/** 학생(또는 반) × 기능. 칸마다 개수와 상태 모양. 그림이 곧 표다. 아래 줄은 기능별 '연습 필요' 수. */
export function CellMap({ title, columns, rows, rowHeader = "학생", onRow }: {
  title: string; columns: { key: string; label: string }[]; rows: { key: string; label: string; cells: Record<string, Cell> }[];
  rowHeader?: string; onRow?: (key: string) => void;
}) {
  const practice = (col: string) => rows.filter(r => r.cells[col]?.status === "practice").length;
  const summary = `${title}: ${rows.length}명. ` + columns.map(c => `${c.label} 연습 필요 ${practice(c.key)}명`).join(", ");
  return <ChartFrame title={title} summary={summary} legend={<StatusLegend />}>
    <TableWrap label={`${title} 표`}><table className="ui-table ui-cellmap">
      <thead><tr><th scope="col">{rowHeader}</th>{columns.map(c => <th scope="col" key={c.key}>{c.label}</th>)}</tr></thead>
      <tbody>{rows.map(r => <tr key={r.key}>
        <th scope="row">{onRow ? <button type="button" className="ui-cellmap__name" onClick={() => onRow(r.key)}>{r.label}</button> : r.label}</th>
        {columns.map(c => { const cell = r.cells[c.key]; const status = cell?.status || "unseen";
          return <td key={c.key} data-status={status}><StatusMark status={status} />
            <span className="num">{cell && cell.denominator ? `${cell.numerator}/${cell.denominator}` : "—"}</span></td>; })}
      </tr>)}</tbody>
      <tfoot><tr><th scope="row">연습 필요</th>{columns.map(c => <td key={c.key} className="num">{practice(c.key)}명</td>)}</tr></tfoot>
    </table></TableWrap>
  </ChartFrame>;
}

/* ── 3. 점 줄 ─────────────────────────────────────────────── */
export type DotItem = { key: string; label: string; outcome: "success" | "fail" | "pending"; helped?: boolean };
const outcomeWord = { success: "성공", fail: "다시 확인", pending: "검토 전" } as const;
/** 확인 한 번이 점 하나. 채운 모양 = 성공, 빈 모양 = 다시 확인, 점선 = 검토 전. 동그라미 = 혼자, 네모 = 도움. */
export function DotRow({ title, items }: { title: string; items: DotItem[] }) {
  const n = (o: DotItem["outcome"]) => items.filter(i => i.outcome === o).length;
  const summary = `${title}: ${items.length}번 가운데 성공 ${n("success")}, 다시 확인 ${n("fail")}, 검토 전 ${n("pending")}. 도움 받은 확인 ${items.filter(i => i.helped).length}번.`;
  const mark = (i: Pick<DotItem, "outcome" | "helped">) => <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" className="ui-dots__mark" data-outcome={i.outcome}>
    {i.helped ? <rect x="2" y="2" width="12" height="12" rx="3" /> : <circle cx="8" cy="8" r="6" />}</svg>;
  return <ChartFrame title={title} summary={summary}
    legend={<><LegendItem mark={mark({ outcome: "success" })}>성공</LegendItem><LegendItem mark={mark({ outcome: "fail" })}>다시 확인</LegendItem>
      <LegendItem mark={mark({ outcome: "pending" })}>검토 전</LegendItem><LegendItem mark={mark({ outcome: "success", helped: true })}>네모: 도움 받음</LegendItem></>}
    table={<table className="ui-table"><thead><tr><th scope="col">차례</th><th scope="col">확인</th><th scope="col">결과</th><th scope="col">도움</th></tr></thead>
      <tbody>{items.map((i, k) => <tr key={i.key}><td className="num">{k + 1}</td><td>{i.label}</td><td>{outcomeWord[i.outcome]}</td><td>{i.helped ? "받음" : "혼자"}</td></tr>)}</tbody></table>}>
    {items.length ? <ol className="ui-dots">{items.map((i, k) => <li key={i.key} {...tipProps(`${k + 1}. ${i.label} · ${outcomeWord[i.outcome]} · ${i.helped ? "도움 받음" : "혼자"}`)}>{mark(i)}</li>)}</ol>
      : <p className="ui-chart__empty">아직 확인 기록이 없어요.</p>}
  </ChartFrame>;
}

/* ── 4. 코스 계단 ─────────────────────────────────────────── */
export const courseStages = ["학습 중", "혼자 확인", "새 상황 적용", "유지"];
/**
 * 코스 6칸 × 단계 4칸. counts를 주면 칸마다 인원(교사), position을 주면 한 학생의 자리(학생·학부모).
 * onlyNow면 지금 칸만 글자로 보인다(1·2학년).
 * position.completed를 주면 그 코스만 끝낸 것으로 칠한다(진단으로 건너뛴 앞 코스는 끝낸 것이 아니다). 주지 않으면 앞 코스를 모두 끝낸 것으로 본다.
 */
export function CourseStairs({ title, courses, stages = courseStages, counts, position, onlyNow = false }: {
  title: string; courses: { key: string; label: string }[]; stages?: string[];
  counts?: Record<string, number[]>; position?: { course: string; stage: number; completed?: string[] }; onlyNow?: boolean;
}) {
  const at = position ? courses.findIndex(c => c.key === position.course) : -1;
  const state = (ci: number, si: number) => !position ? null
    : (position.completed ? position.completed.includes(courses[ci].key) : ci < at) ? "done" : ci === at ? si < position.stage ? "done" : si === position.stage ? "now" : "todo" : "todo";
  const summary = position && at >= 0 ? `${title}: 지금 ${courses[at].label} 코스의 ${stages[position.stage]} 단계.`
    : `${title}: ` + courses.map(c => `${c.label} ` + stages.map((s, i) => `${s} ${counts?.[c.key]?.[i] ?? 0}명`).join(" ")).join(", ");
  const cellText = (ci: number, si: number) => counts ? `${counts[courses[ci].key]?.[si] ?? 0}명` : state(ci, si) === "done" ? "끝냄" : state(ci, si) === "now" ? "지금" : "";
  return <ChartFrame title={title} summary={summary}
    legend={position ? <>{!onlyNow && <LegendItem mark={<Swatch tone="soft" />}>끝낸 단계</LegendItem>}<LegendItem mark={<i className="ui-chart__swatch" data-tone="today" aria-hidden="true" />}>지금</LegendItem></> : undefined}
    table={<table className="ui-table"><thead><tr><th scope="col">코스</th>{stages.map(s => <th scope="col" key={s}>{s}</th>)}</tr></thead>
      <tbody>{courses.map((c, ci) => <tr key={c.key}><th scope="row">{c.label}</th>{stages.map((s, si) => <td key={s} className="num">{cellText(ci, si) || "—"}</td>)}</tr>)}</tbody></table>}>
    <div className="ui-stairs" style={{ gridTemplateColumns: `auto repeat(${courses.length}, minmax(0, 1fr))` }}>
      {[...stages].map((_, k) => stages.length - 1 - k).map(si => <React.Fragment key={si}>
        <span className="ui-stairs__stage">{stages[si]}</span>
        {courses.map((c, ci) => {
          const st = state(ci, si), count = counts?.[c.key]?.[si] ?? 0, hide = onlyNow && st !== "now";
          return <span key={c.key} className="ui-stairs__cell" data-state={hide ? "empty" : st || (count ? "count" : "empty")}
            {...(!hide && (st === "now" || count) ? tipProps(`${c.label} · ${stages[si]} · ${counts ? `${count}명` : "지금 여기"}`) : {})}>
            {!hide && (counts ? count ? <b className="num">{count}</b> : null : st === "now" ? "지금" : null)}
          </span>;
        })}
      </React.Fragment>)}
      <span />{courses.map(c => <span key={c.key} className="ui-stairs__course">{c.label}</span>)}
    </div>
  </ChartFrame>;
}

/* ── 5. 주차 기둥 ─────────────────────────────────────────── */
export type WeekPoint = { start: string; value: Ratio | null };
const md = (day: string) => { const [, m, d] = day.split("-"); return `${Number(m)}/${Number(d)}`; };
/** 주마다 기둥 하나(비율). 기록 없는 주는 기둥을 그리지 않고 비워 둔다. 마지막 기둥에만 값을 적는다. */
export function WeekColumns({ title, weeks, unit = "" }: { title: string; weeks: WeekPoint[]; unit?: string }) {
  const has = (w: WeekPoint) => !!w.value?.denominator;
  const last = weeks.map(has).lastIndexOf(true);
  const summary = `${title}: ` + weeks.map(w => `${md(w.start)} 주 ${has(w) ? ratioText(w.value!, { unit }) : "기록 없음"}`).join(", ");
  return <ChartFrame title={title} summary={summary}
    table={<table className="ui-table"><thead><tr><th scope="col">주 시작일</th><th scope="col">값</th></tr></thead>
      <tbody>{weeks.map(w => <tr key={w.start}><td className="num">{w.start}</td><td className="num">{has(w) ? ratioText(w.value!, { unit }) : "기록 없음"}</td></tr>)}</tbody></table>}>
    <div className="ui-weeks">
      <div className="ui-weeks__axis" aria-hidden="true"><span>100%</span><span>50%</span><span>0%</span></div>
      <ol className="ui-weeks__cols" style={{ gridTemplateColumns: `repeat(${Math.max(1, weeks.length)}, minmax(0, 1fr))` }}>
        {weeks.map((w, i) => <li key={w.start} {...tipProps(`${md(w.start)} 주 · ${has(w) ? ratioText(w.value!, { unit }) : "기록 없음"}`)}>
          <span className="ui-weeks__bar">{i === last && <b className="ui-weeks__value num" aria-hidden="true">{endText(w.value!)}</b>}
            {has(w) ? <i style={{ height: `${pct(w.value!)}%` }} /> : <em aria-hidden="true">–</em>}</span>
          <span className="ui-weeks__x num">{md(w.start)}</span>
        </li>)}
      </ol>
    </div>
  </ChartFrame>;
}

/* ── 6. 네 갈래 막대 ──────────────────────────────────────── */
export type HelpOutcome = { aloneRight: number; aloneWrong: number; helpedRight: number; helpedWrong: number };
/** 혼자/도움 뒤 두 줄, 줄마다 정답(파랑)과 오답(회색)을 한 막대로 나눈다. 좁아 글자가 안 들어가는 칸은 비우고 표에 둔다. */
export function FourWayBar({ title, value }: { title: string; value: HelpOutcome }) {
  const rows = [{ key: "alone", label: "혼자", right: value.aloneRight, wrong: value.aloneWrong }, { key: "helped", label: "도움 뒤", right: value.helpedRight, wrong: value.helpedWrong }];
  const max = Math.max(1, ...rows.map(r => r.right + r.wrong));
  const summary = `${title}: 혼자 정답 ${value.aloneRight}, 혼자 오답 ${value.aloneWrong}, 도움 뒤 정답 ${value.helpedRight}, 도움 뒤 오답 ${value.helpedWrong}.`;
  const part = (row: typeof rows[number], kind: "right" | "wrong") => {
    const n = row[kind], share = n / max * 100;
    return n ? <i className="ui-four__part" data-kind={kind} style={{ width: `${share}%` }} role="img"
      {...tipProps(`${row.label} ${kind === "right" ? "정답" : "오답"} ${n}개`)}>{share >= 12 && <span className="num" aria-hidden="true">{n}</span>}</i> : null;
  };
  return <ChartFrame title={title} summary={summary}
    legend={<><LegendItem mark={<Swatch tone="action" />}>정답</LegendItem><LegendItem mark={<Swatch tone="muted" />}>오답</LegendItem></>}
    table={<table className="ui-table"><thead><tr><th scope="col"></th><th scope="col">정답</th><th scope="col">오답</th></tr></thead>
      <tbody>{rows.map(r => <tr key={r.key}><th scope="row">{r.label}</th><td className="num">{r.right}</td><td className="num">{r.wrong}</td></tr>)}</tbody></table>}>
    <ul className="ui-four">{rows.map(r => <li key={r.key}><span className="ui-four__label">{r.label}</span>
      <span className="ui-four__bar">{part(r, "right")}{part(r, "wrong")}</span><span className="ui-four__total num">{r.right + r.wrong}개</span></li>)}</ul>
  </ChartFrame>;
}

/* ── 7. 선지 분포 ─────────────────────────────────────────── */
export type OptionItem = { key: string; label: string; counts: number[]; answer: number };
/** 문항마다 선지별 선택 수. 정답 선지는 파랑과 '정답' 글자, 나머지는 회색. */
export function OptionSpread({ title, items }: { title: string; items: OptionItem[] }) {
  const summary = `${title}: ` + items.map(it => { const total = it.counts.reduce((a, b) => a + b, 0);
    return `${it.label} 정답 ${it.answer + 1}번 ${ratioText(ratio(it.counts[it.answer] || 0, total))}`; }).join(", ");
  return <ChartFrame title={title} summary={summary}
    legend={<><LegendItem mark={<Swatch tone="action" />}>정답 선지</LegendItem><LegendItem mark={<Swatch tone="muted" />}>다른 선지</LegendItem></>}
    table={<table className="ui-table"><thead><tr><th scope="col">문항</th><th scope="col">정답</th>
      {Array.from({ length: Math.max(0, ...items.map(i => i.counts.length)) }, (_, k) => <th scope="col" key={k}>{k + 1}번</th>)}</tr></thead>
      <tbody>{items.map(it => <tr key={it.key}><th scope="row">{it.label}</th><td className="num">{it.answer + 1}번</td>{it.counts.map((n, k) => <td key={k} className="num">{n}</td>)}</tr>)}</tbody></table>}>
    <div className="ui-options">{items.map(it => {
      const total = it.counts.reduce((a, b) => a + b, 0), max = Math.max(1, ...it.counts);
      return <section key={it.key} className="ui-options__item">
        <p className="ui-options__head"><b>{it.label}</b><span className="num">정답 {ratioText(ratio(it.counts[it.answer] || 0, total))}</span></p>
        <ol>{it.counts.map((n, k) => <li key={k} data-correct={k === it.answer ? "" : undefined}>
          <span className="ui-options__opt num">{k + 1}번{k === it.answer && <span className="ui-options__answer">정답</span>}</span>
          <span className="ui-options__track" role="img" {...tipProps(`${it.label} ${k + 1}번${k === it.answer ? "(정답)" : ""} ${n}명`)}><i style={{ width: `${n / max * 100}%` }} /></span>
          <span className="num">{n}명</span></li>)}</ol>
      </section>;
    })}</div>
  </ChartFrame>;
}

/* ── 8. 회차 점 ───────────────────────────────────────────── */
export type RoundSeries = { key: string; label: string; points: { key: string; label: string; value: Ratio }[] };
function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [width, setWidth] = useState(480);
  useEffect(() => {
    if (!ref.current || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(([e]) => setWidth(Math.max(200, Math.round(e.contentRect.width))));
    ro.observe(ref.current);
    return () => ro.disconnect();
  }, []);
  return [ref, width] as const;
}
/** 모의고사 회차. 조건(시간·읽기 지원)이 같은 응시만 선으로 잇도록 조건마다 줄을 따로 그린다(작은 그림 여러 개). */
export function RoundDots({ title, series }: { title: string; series: RoundSeries[] }) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const h = 112, pad = { l: 36, r: 56, t: 12, b: 28 };
  const summary = `${title}: ` + series.map(s => `${s.label} ` + s.points.map(p => `${p.label} ${ratioText(p.value)}`).join(", ")).join(" / ");
  return <ChartFrame title={title} summary={summary}
    table={<table className="ui-table"><thead><tr><th scope="col">조건</th><th scope="col">회차</th><th scope="col">정답</th></tr></thead>
      <tbody>{series.flatMap(s => s.points.map(p => <tr key={s.key + p.key}><td>{s.label}</td><td>{p.label}</td><td className="num">{ratioText(p.value)}</td></tr>))}</tbody></table>}>
    <div ref={ref} className="ui-rounds">{series.map(s => {
      const pts = s.points.filter(p => p.value.denominator);
      const x = (i: number) => pad.l + (pts.length < 2 ? (width - pad.l - pad.r) / 2 : i * (width - pad.l - pad.r) / (pts.length - 1));
      const y = (p: Ratio) => pad.t + (1 - pct(p) / 100) * (h - pad.t - pad.b);
      const last = pts[pts.length - 1];
      return <section key={s.key} className="ui-rounds__row">
        <p className="ui-rounds__label">{s.label}</p>
        <svg width={width} height={h} viewBox={`0 0 ${width} ${h}`} role="group" aria-label={s.label}>
          {[0, 50, 100].map(v => <g key={v} aria-hidden="true"><line className="ui-rounds__grid" x1={pad.l} x2={width - pad.r} y1={y(ratio(v, 100))} y2={y(ratio(v, 100))} />
            <text className="ui-rounds__tick" x={pad.l - 6} y={y(ratio(v, 100)) + 4} textAnchor="end">{v}</text></g>)}
          {pts.length > 1 && <path className="ui-rounds__line" d={pts.map((p, i) => `${i ? "L" : "M"}${x(i)} ${y(p.value)}`).join(" ")} />}
          {pts.map((p, i) => <g key={p.key} role="img" {...tipProps(`${s.label} · ${p.label} · ${ratioText(p.value)}`)}>
            <circle className="ui-rounds__hit" cx={x(i)} cy={y(p.value)} r="12" />
            <circle className="ui-rounds__dot" cx={x(i)} cy={y(p.value)} r="4.5" />
            <text className="ui-rounds__x" x={x(i)} y={h - 8} textAnchor="middle" aria-hidden="true">{p.label}</text></g>)}
          {last && <text className="ui-rounds__end num" aria-hidden="true" x={x(pts.length - 1) + 10} y={y(last.value) + 4}>{endText(last.value)}</text>}
        </svg>
      </section>;
    })}</div>
  </ChartFrame>;
}
