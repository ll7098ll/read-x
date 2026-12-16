import React, { useState } from 'react';
import { Card, Disclosure, Field, Notice, Select, Stat, TableWrap } from '../../ui';
import { FourWayBar, FractionBars, OptionSpread, RoundDots, WeekColumns } from '../../ui/charts';
import { ratioText } from '../../../shared/report-metrics.mjs';
import type { classReport, childReport, examRounds, optionSpread } from '../../services/cloudReport';

/**
 * 배포판 리포트 화면(계획 8단계). 자료를 읽는 일은 ReportsPage가 하고, 여기서는 그리기만 한다(시험에서 그대로 그린다).
 * 진단과 코스는 배포판에 없어 그 구역은 두지 않고, 없다고 적는다.
 */
export type StaffData = {
  className: string;
  report: ReturnType<typeof classReport>;
  exams: { key: string; title: string; spread: ReturnType<typeof optionSpread> }[];
  scores: { uid: string; rounds: ReturnType<typeof examRounds> }[];
};
export type ChildData = { uid: string; name: string; readable: boolean; report: ReturnType<typeof childReport>; rounds: ReturnType<typeof examRounds> };

const notInCloud = <p className="ac-quiet">진단 결과와 코스 단계는 학원 계정 서버에서만 기록되어 이 화면에는 없습니다.</p>;
const hardest = (qs: any[]) => [...qs].map((q, i) => ({ q, i, rate: q.counts[q.answer] / Math.max(1, q.counts.reduce((a: number, b: number) => a + b, 0)) }))
  .sort((a, b) => a.rate - b.rate || a.i - b.i).map(v => v.q);

export function StaffReport({ data }: { data: StaffData }) {
  const [examKey, setExamKey] = useState('');
  const { report } = data, exam = data.exams.find(e => e.key === examKey) || data.exams[0];
  const unreadable = report.students.filter(s => !s.readable).length;
  return <div className="ac-stack">
    <div className="ui-stats">
      <Stat value={`${report.students.length}명`} label="학생" />
      <Stat value={`${report.students.reduce((n, s) => n + s.passages, 0)}편`} label="학생들이 읽은 글" />
      <Stat value={`${data.exams.length}회`} label="모의고사 회차" />
    </div>
    {unreadable > 0 && <Notice>{unreadable}명의 읽기 기록은 아직 볼 수 없습니다. 학생이 학원에 들어온 뒤 한 번 이상 읽기 학습을 하면 보입니다.</Notice>}
    {notInCloud}
    <Card title="학생별 읽기 기록">
      <TableWrap label="학생별 읽기 기록"><table className="ui-table"><thead><tr><th scope="col">학생</th><th scope="col">읽은 글</th><th scope="col">첫 선택 정답</th><th scope="col">첫 근거 포함</th><th scope="col">도움 질문 사용</th><th scope="col">최근 기록</th><th scope="col">모의고사</th></tr></thead>
        <tbody>{report.students.map(s => { const r = data.scores.find(v => v.uid === s.uid)?.rounds[0]?.points; const last = r?.[r.length - 1];
          return <tr key={s.uid}><th scope="row">{s.name}</th>
            {s.readable ? <><td className="num">{s.passages}편</td><td className="num">{ratioText(s.firstChoice)}</td><td className="num">{ratioText(s.firstEvidence)}</td><td className="num">{ratioText(s.hints)}</td><td className="num">{s.lastDate || '—'}</td></>
              : <td colSpan={5} className="ac-quiet">기록을 볼 수 없음</td>}
            <td className="num">{last ? `${last.label} ${ratioText(last.value)}` : '—'}</td></tr>; })}</tbody></table></TableWrap>
    </Card>
    <section className="ac-two" aria-label="기능별 수행과 도움">
      <Card title="기능별 수업 수행">
        <p className="ac-quiet">학생들이 남긴 읽기 수업의 첫 응답입니다. 어휘·문장은 수업 문항으로 재지 않습니다.</p>
        <FractionBars title="첫 선택 정답" rows={report.skills.map(s => ({ key: s.skill, label: s.label, ...s.firstChoice }))} />
        <FractionBars title="첫 근거 포함" rows={report.skills.map(s => ({ key: s.skill, label: s.label, ...s.firstEvidence }))} />
      </Card>
      <Card title="도움과 정답">
        <FourWayBar title="혼자 / 도움 뒤" value={report.help} />
        <WeekColumns title="주차별 첫 근거 포함" weeks={report.weekly} />
      </Card>
    </section>
    <Card title="문항 분석" aside={data.exams.length > 1 && <Field label="모의고사"><Select value={exam.key} onChange={e => setExamKey(e.target.value)}>{data.exams.map(e => <option key={e.key} value={e.key}>{e.title}</option>)}</Select></Field>}>
      {exam && exam.spread.takers ? <>
        <p className="ac-quiet">{exam.title} · 제출 {exam.spread.takers}명. 점수는 학생 기기에서 매긴 것입니다.</p>
        <OptionSpread title="정답이 적은 문항 5개" items={hardest(exam.spread.questions).slice(0, 5)} />
        {exam.spread.questions.length > 5 && <Disclosure summary={`모든 문항 ${exam.spread.questions.length}개 보기`}><OptionSpread title="문항별 선지 선택" items={exam.spread.questions} /></Disclosure>}
      </> : <p className="ac-quiet">제출된 모의고사가 아직 없습니다.</p>}
    </Card>
  </div>;
}

export function ChildReport({ child, audience }: { child: ChildData; audience: 'parent' | 'student' }) {
  const r = child.report;
  return <section className="ac-stack fr-report" aria-label={`${child.name} 읽기 리포트`}>
    <Card title={audience === 'parent' ? `${child.name} · 이번까지의 읽기` : '나의 읽기 기록'}>
      {!child.readable ? <p className="ac-quiet">아직 볼 수 있는 읽기 기록이 없습니다. 학원에 들어온 뒤 읽기 학습을 하면 여기에 보여요.</p> : <div className="ui-stats">
        <Stat value={`${r.passages}편`} label="읽은 글" />
        <Stat value={`${r.evidenceFound}개`} label="찾은 근거" />
      </div>}
    </Card>
    {child.readable && <Card title="읽기 기능">
      <FractionBars title="필요한 근거를 찾은 첫 응답" rows={r.skills.filter(s => s.skill !== 'words').map(s => ({ key: s.skill, label: s.label, ...s.firstEvidence }))} countOnly={audience === 'student'} />
      <p className="ac-quiet">아이가 남긴 첫 응답으로 셉니다. 글이 매번 달라 차이를 실력의 오르내림으로 단정하지 않아요.</p>
    </Card>}
    {r.changed && <Card title="달라진 생각">
      <p className="ac-quiet">{r.changed.title}</p>
      <div className="ac-pair"><div><h3>처음 설명</h3><blockquote>{r.changed.first}</blockquote></div><div><h3>고친 설명</h3><blockquote>{r.changed.latest}</blockquote></div></div>
    </Card>}
    {child.rounds.length > 0 && <Card title="모의고사"><RoundDots title="회차별 정답(결과를 공개한 회차)" series={child.rounds} /></Card>}
    {notInCloud}
  </section>;
}
