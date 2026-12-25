import { figuresForText, type LessonFigure } from '../../data/lessonFigures';
import { TableWrap } from '../../ui';
import './lessonFigures.css';

const W = 340, LEFT = 40, RIGHT = 14, TOP = 30, PLOT = 170, H = TOP + PLOT + 30;

function Axis({ unit, ticks, y }: { unit: string; ticks: number[]; y: (v: number) => number }) {
  return <>
    {unit && <text x={LEFT - 8} y={14} className="lf-tick" textAnchor="start" dx={-30}>({unit})</text>}
    {ticks.map(t => <g key={t}><line x1={LEFT} x2={W - RIGHT} y1={y(t)} y2={y(t)} className="lf-grid" />
      <text x={LEFT - 8} y={y(t) + 4} textAnchor="end" className="lf-tick">{t}</text></g>)}
  </>;
}

function Chart({ f }: { f: Extract<LessonFigure, { kind: 'bars' | 'line' }> }) {
  const low = f.ticks[0], high = f.ticks[f.ticks.length - 1];
  const y = (v: number) => TOP + PLOT - (v - low) / (high - low) * PLOT;
  const names = f.kind === 'bars' ? f.rows.map(r => r[0]) : f.xs;
  const band = (W - LEFT - RIGHT) / names.length;
  const x = (i: number) => LEFT + band * (i + 0.5);
  const spoken = f.kind === 'bars'
    ? f.rows.map(([n, v]) => `${n} ${v}${f.unit}`).join(', ')
    : f.series.map(s => `${s.name} ${s.values.map((v, i) => `${f.xs[i]} ${v}${f.unit}`).join(', ')}`.trim()).join('. ');
  return <>
    <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${f.caption}. 세로 눈금은 ${low}에서 시작. ${spoken}`}>
      <Axis unit={f.unit} ticks={f.ticks} y={y} />
      {f.kind === 'bars'
        ? f.rows.map(([name, v], i) => <path key={name} className="lf-bar"
          d={`M${x(i) - 12} ${y(low)}V${y(v) + 4}q0 -4 4 -4h16q4 0 4 4V${y(low)}z`}><title>{name}</title></path>)
        : f.series.map((s, k) => <g key={s.name} data-series={k + 1}>
          <polyline className="lf-line" points={s.values.map((v, i) => `${x(i)},${y(v)}`).join(' ')} />
          {s.values.map((v, i) => k
            ? <rect key={i} className="lf-dot" x={x(i) - 5} y={y(v) - 5} width={10} height={10} />
            : <circle key={i} className="lf-dot" cx={x(i)} cy={y(v)} r={5} />)}
        </g>)}
      <line x1={LEFT} x2={W - RIGHT} y1={y(low)} y2={y(low)} className="lf-base" />
      {names.map((n, i) => <text key={n} x={x(i)} y={TOP + PLOT + 20} textAnchor="middle" className="lf-name">{n}</text>)}
    </svg>
    {f.kind === 'line' && f.series.length > 1 && <p className="lf-legend" aria-hidden="true">
      {f.series.map((s, k) => <span key={s.name} data-series={k + 1}>{s.name}</span>)}</p>}
  </>;
}

function Body({ f }: { f: LessonFigure }) {
  if (f.kind === 'bars' || f.kind === 'line') return <Chart f={f} />;
  if (f.kind === 'table') return <TableWrap label={f.caption}><table className="ui-table">
    <thead><tr>{f.headers.map(h => <th key={h} scope="col">{h}</th>)}</tr></thead>
    <tbody>{f.rows.map((r, i) => <tr key={i}>{r.map((c, j) => <td key={j}>{c}</td>)}</tr>)}</tbody>
  </table></TableWrap>;
  if (f.kind === 'picto') return <>
    <table className="ui-table lf-picto"><tbody>{f.rows.map(([name, n]) => <tr key={name}><th scope="row">{name}</th>
      <td><span role="img" aria-label={`${f.icon} ${n}개`}>{Array.from({ length: n }, (_, i) => <i key={i}>{f.icon}</i>)}</span></td></tr>)}</tbody></table>
    {f.note && <p className="lf-note">{f.note}</p>}
  </>;
  if (f.kind === 'range') {
    const x = (v: number) => 30 + (v - f.at + 3) * 35;
    return <svg viewBox="0 0 340 64" role="img" aria-label={`수직선 ${f.at}에 ${f.included ? '●' : '○'}, 오른쪽으로 이어진 선`}>
      <line x1={10} x2={330} y1={34} y2={34} className="lf-base" />
      {Array.from({ length: 9 }, (_, i) => f.at - 3 + i).map(v => <g key={v}><line x1={x(v)} x2={x(v)} y1={30} y2={38} className="lf-base" />
        <text x={x(v)} y={58} textAnchor="middle" className="lf-tick">{v}</text></g>)}
      <path d={`M${x(f.at)} 34V16H322m-8 -6l8 6l-8 6`} className="lf-line" />
      <circle cx={x(f.at)} cy={34} r={6} className="lf-point" data-open={f.included ? undefined : ''} />
    </svg>;
  }
  if (f.kind === 'cylinders') {
    return <svg viewBox="0 0 340 130" role="img" aria-label="그림 가: 평평한 부분이 바닥에 닿아 서 있는 둥근기둥 블록. 그림 나: 둥근 부분이 바닥에 닿아 누워 있는 둥근기둥 블록.">
      <g>
        <line x1="22" x2="152" y1="98" y2="98" className="lf-base" />
        <ellipse cx="87" cy="90" rx="26" ry="8" className="lf-room" />
        <rect x="61" y="34" width="52" height="56" className="lf-room" stroke="none" />
        <line x1="61" x2="61" y1="34" y2="90" className="lf-line" />
        <line x1="113" x2="113" y1="34" y2="90" className="lf-line" />
        <ellipse cx="87" cy="34" rx="26" ry="8" className="lf-room" />
        <text x="87" y="120" textAnchor="middle" className="lf-name">그림 ㉮ (서 있어요)</text>
      </g>
      <g>
        <line x1="188" x2="318" y1="98" y2="98" className="lf-base" />
        <ellipse cx="282" cy="74" rx="8" ry="22" className="lf-room" />
        <rect x="220" y="52" width="62" height="44" className="lf-room" stroke="none" />
        <line x1="220" x2="282" y1="52" y2="52" className="lf-line" />
        <line x1="220" x2="282" y1="96" y2="96" className="lf-line" />
        <ellipse cx="220" cy="74" rx="8" ry="22" className="lf-room" />
        <text x="253" y="120" textAnchor="middle" className="lf-name">그림 ㉯ (누워 있어요)</text>
      </g>
    </svg>;
  }
  if (f.kind === 'parallelogram') {
    return <svg viewBox="0 0 340 165" role="img" aria-label={`평행사변형 ㄱㄴㄷㄹ. 밑변 ㄴㄷ ${f.base}, 옆변 ㄱㄴ ${f.side}, 높이 ${f.height}`}>
      <polygon points="100,32 280,32 230,126 50,126" className="lf-room" />
      <line x1="100" x2="100" y1="32" y2="126" className="lf-line" strokeDasharray="5 4" />
      <polyline points="100,114 112,114 112,126" fill="none" className="lf-base" />
      <text x="92" y="24" textAnchor="end" className="lf-name">ㄱ</text>
      <text x="42" y="138" textAnchor="end" className="lf-name">ㄴ</text>
      <text x="238" y="138" textAnchor="start" className="lf-name">ㄷ</text>
      <text x="288" y="24" textAnchor="start" className="lf-name">ㄹ</text>
      <text x="64" y="76" textAnchor="end" className="lf-tick">{f.side}</text>
      <text x="108" y="84" textAnchor="start" className="lf-tick">높이 {f.height}</text>
      <text x="145" y="150" textAnchor="middle" className="lf-tick">밑변 {f.base}</text>
    </svg>;
  }
  return <svg viewBox="0 0 320 220" role="img" aria-label={f.edges.map(([a, b]) => `${f.nodes[a].name}와(과) ${f.nodes[b].name}이(가) 이어짐`).join(', ')}>
    {f.edges.map(([a, b]) => <line key={`${a}-${b}`} x1={f.nodes[a].x} y1={f.nodes[a].y} x2={f.nodes[b].x} y2={f.nodes[b].y} className="lf-path" />)}
    {f.nodes.map(n => <g key={n.name}><rect x={n.x - 56} y={n.y - 22} width={112} height={44} rx={22} className="lf-room" />
      <text x={n.x} y={n.y + 6} textAnchor="middle" className="lf-roomname">{n.name}</text></g>)}
  </svg>;
}

/** 본문 문단이 말하는 표·그래프·그림. 해당하는 자료가 없으면 아무것도 그리지 않는다. */
export function LessonFigures({ text }: { text: string }) {
  const figures = figuresForText(text);
  if (!figures.length) return null;
  return <div className="lf-set">{figures.map(f => <figure key={f.match} className="lf"><figcaption>{f.caption}</figcaption><Body f={f} /></figure>)}</div>;
}
