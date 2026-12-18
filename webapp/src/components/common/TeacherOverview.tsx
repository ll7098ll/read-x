import React, { useState } from 'react';
import { ArrowUpRight } from 'lucide-react';
import { Card, Disclosure, Field, Select, Stat, TableWrap } from '../../ui';
import { CellMap, CourseStairs, DotRow, FourWayBar, FractionBars, OptionSpread, WeekColumns, courseStages } from '../../ui/charts';
import { ratioText, rubricCriteria, rubricMax } from '../../../shared/report-metrics.mjs';
import { skillOrder, skillLabels, skillCourseNames } from '../../../shared/taxonomy.mjs';
import { learningPath, teacherReviewPath } from '../../services/examNavigation';
import { moveRecordName } from '../../../shared/thinking-process.mjs';
import { MoveCells } from './MoveRecord';

/**
 * 교사 대시보드 구역(2026-12-16 계획 6-2). 질문 순서대로 놓는다:
 * 오늘 누구를 먼저 볼까 → 반은 어디가 약한가 → 이 학생은 어떻게 가고 있나 → 이 문항은 괜찮은가.
 * 자료는 /overview의 teacher 묶음(server/overview-teacher.mjs). 숫자는 분자/분모로, 순위는 없다.
 */
type R = { numerator: number; denominator: number; percent: number | null };
const skills = skillOrder.map(key => ({ key, label: skillLabels[key] }));
const courses = skillOrder.map(key => ({ key, label: skillCourseNames[key] }));
/** 맞힌 비율이 낮은 문항부터(같으면 문항 번호 순). 순위가 아니라 해설할 문항을 고르는 순서다. */
const hardest = (qs: any[]) => [...qs].map((q, i) => ({ q, i, rate: q.counts[q.answer] / Math.max(1, q.counts.reduce((a: number, b: number) => a + b, 0)) }))
  .sort((a, b) => a.rate - b.rate || a.i - b.i).map(v => v.q);

export function TeacherOverview({ data, records }: { data: any; records: any[] }) {
  const [studentId, setStudentId] = useState('');
  const [examKey, setExamKey] = useState('');
  const t = data;
  const names = new Map<string, string>([...t.diagnosis, ...t.courses.positions, ...t.checks].map((v: any) => [v.studentId, v.name]));
  const pick = (id: string) => { setStudentId(id); requestAnimationFrame(() => document.getElementById('teacher-student')?.scrollIntoView({ block: 'start' })); };
  const exam = t.items.find((e: any) => e.key === examKey) || t.items[0];
  const weekly = (key: 'completion' | 'firstEvidence' | 'independentChecks') =>
    t.weekly.map((w: any) => ({ start: w.start, value: w[key]?.denominator ? w[key] : null }));
  return <div className="ac-stack" aria-label="교사 대시보드">
    <section aria-labelledby="teacher-todo-title">
      <h2 id="teacher-todo-title" className="sr-only">오늘 할 일</h2>
      <div className="ui-stats">
        <a className="ac-statlink" href={teacherReviewPath}><Stat value={`${t.todo.reviewWaiting}건`} label="검토 대기" hint="읽기 수업·성취 확인" tone={t.todo.reviewWaiting ? 'warn' : undefined} /></a>
        <a className="ac-statlink" href={learningPath('teacher')}><Stat value={`${t.todo.placementWaiting}명`} label="배치 승인 대기" tone={t.todo.placementWaiting ? 'warn' : undefined} /></a>
        <Stat value={`${t.todo.overdue}건`} label="기한 지난 미제출" tone={t.todo.overdue ? 'warn' : undefined} />
        <Stat value={`${t.todo.recheck}명`} label="다시 확인할 학생" hint="최근 확인이 성공하지 못함" tone={t.todo.recheck ? 'warn' : undefined} />
      </div>
    </section>

    <Card title="반 진단 지도">
      <p className="ac-quiet">진단에서 기능마다 맞힌 수/문항 수입니다. 이름을 누르면 아래에 학생 상세가 열립니다. 조회 기간과 상관없는 지금 기록입니다.</p>
      {t.diagnosis.length
        ? <CellMap title="학생 × 기능" columns={skills} onRow={pick}
            rows={t.diagnosis.map((r: any) => ({ key: r.studentId, label: r.name, cells: r.cells }))} />
        : <p className="ac-quiet">제출된 진단이 아직 없습니다.</p>}
    </Card>

    <Card title="코스 진행">
      {t.courses.positions.length ? <>
        <CourseStairs title="코스 × 단계 인원" courses={courses} counts={t.courses.counts} />
        <Disclosure summary="단계별 학생 보기">
          <TableWrap label="단계별 학생"><table className="ui-table"><thead><tr><th scope="col">학생</th><th scope="col">코스</th><th scope="col">단계</th><th scope="col">혼자 확인</th><th scope="col">다음</th></tr></thead>
            <tbody>{[...t.courses.positions].sort((a: any, b: any) => skillOrder.indexOf(a.course) - skillOrder.indexOf(b.course) || a.stage - b.stage).map((p: any) =>
              <tr key={p.studentId}><th scope="row"><button type="button" className="ui-cellmap__name" onClick={() => pick(p.studentId)}>{p.name}</button></th>
                <td>{skillCourseNames[p.course]}</td><td>{courseStages[p.stage]}</td><td className="num">{p.independent.total ? `${p.independent.successes}/${p.independent.total}` : '—'} <small className="ac-quiet">(5번 중 4번)</small></td><td>{p.next}</td></tr>)}</tbody></table></TableWrap>
        </Disclosure>
      </> : <p className="ac-quiet">시작한 코스 계획이 아직 없습니다.</p>}
    </Card>

    <section className="ac-two" aria-label="기능별 수업 수행과 도움">
      <Card title="기능별 수업 수행">
        <p className="ac-quiet">조회 기간에 제출한 읽기 수업의 첫 응답입니다. 어휘·문장은 수업 문항으로 재지 않습니다.</p>
        <FractionBars title="첫 선택 정답" rows={t.skillPerformance.map((s: any) => ({ key: s.skill, label: s.label, ...s.firstChoice }))} />
        <FractionBars title="첫 근거 포함" rows={t.skillPerformance.map((s: any) => ({ key: s.skill, label: s.label, ...s.firstEvidence }))} />
      </Card>
      <Card title="도움과 정답">
        <p className="ac-quiet">선택형 첫 응답을 도움 질문을 쓰기 전과 쓴 뒤로 나누어 셉니다.</p>
        <FourWayBar title="혼자 / 도움 뒤" value={t.help} />
      </Card>
    </section>

    {t.moves && <Card title={moveRecordName}>
      <MoveCells summary={t.moves} audience="teacher" period="조회 기간에 제출한 읽기 수업의" empty="조회 기간에 제출한 읽기 수업이 없습니다." />
      {t.process && <p className="ac-quiet">시범 다시 봄 {t.process.modelReview}번 · 스스로 점검 뒤 고쳐 씀 {t.process.revisedAfterSelfCheck}개. 두 수는 점수에 넣지 않습니다.</p>}
    </Card>}

    <Card title="주차별 흐름">
      <p className="ac-quiet">제출과 첫 근거는 배정한 주, 혼자 해낸 확인은 제출한 주로 셉니다. 글이 매주 달라 오르내림을 실력 변화로 단정하지 않습니다.</p>
      <div className="ac-charts3">
        <WeekColumns title="제출" weeks={weekly('completion')} />
        <WeekColumns title="첫 근거 포함" weeks={weekly('firstEvidence')} />
        <WeekColumns title="혼자 해낸 확인" weeks={weekly('independentChecks')} />
      </div>
    </Card>

    <Card title="문항 분석" aside={t.items.length > 1 && <Field label="모의고사"><Select value={exam.key} onChange={e => setExamKey(e.target.value)}>{t.items.map((e: any) => <option key={e.key} value={e.key}>{e.title}</option>)}</Select></Field>}>
      {exam ? <>
        <p className="ac-quiet">{exam.title} · 채점한 응시 {exam.takers}명. 고른 사람 수가 많은 오답 선지는 해설 시간에 함께 살펴볼 만합니다.</p>
        <OptionSpread title="정답이 적은 문항 5개" items={hardest(exam.questions).slice(0, 5)} />
        {exam.questions.length > 5 && <Disclosure summary={`모든 문항 ${exam.questions.length}개 보기`}>
          <OptionSpread title="문항별 선지 선택" items={exam.questions} />
        </Disclosure>}
        {exam.questions.some((q: any) => q.unanswered) && <p className="ac-quiet">답하지 않은 응답은 선지 분포에 넣지 않았습니다.</p>}
      </> : <p className="ac-quiet">조회 기간에 채점한 모의고사가 없습니다.</p>}
    </Card>

    {t.errorTypes && <ErrorTypes value={t.errorTypes} title="고른 오답의 유형(안)" />}

    <StudentDetail id="teacher-student" t={t} studentId={studentId} names={names} onPick={setStudentId} records={records} />
  </div>;
}

function StudentDetail({ id, t, studentId, names, onPick, records }: { id: string; t: any; studentId: string; names: Map<string, string>; onPick: (id: string) => void; records: any[] }) {
  const options = [...names.entries()];
  const diagnosis = t.diagnosis.find((r: any) => r.studentId === studentId);
  const position = t.courses.positions.find((p: any) => p.studentId === studentId);
  const flow = t.checks.find((c: any) => c.studentId === studentId);
  const sample = records.filter(r => r.studentId === studentId && r.sample?.latestReason).sort((a, b) => (b.submittedAt || 0) - (a.submittedAt || 0))[0];
  return <Card id={id} title="학생 상세" aside={options.length > 0 && <Field label="학생"><Select value={studentId} onChange={e => onPick(e.target.value)}>
    <option value="">학생 고르기</option>{options.map(([v, name]) => <option key={v} value={v}>{name}</option>)}</Select></Field>}>
    {!studentId ? <p className="ac-quiet">반 진단 지도나 단계별 학생에서 이름을 누르거나, 위에서 학생을 고르세요.</p> : <div className="ac-stack">
      {diagnosis ? <FractionBars title={`${names.get(studentId)} · 기능 프로필(진단)`}
        rows={skills.map(s => { const c = diagnosis.cells[s.key]; return { key: s.key, label: s.label, numerator: c?.numerator || 0, denominator: c?.denominator || 0, status: c?.status || 'unseen' }; })} />
        : <p className="ac-quiet">제출한 진단이 없습니다.</p>}
      {position && <div>
        <CourseStairs title="지금 자리" courses={courses} position={{ course: position.course, stage: position.stage, completed: position.completed }} />
        <p className="ac-quiet">{skillCourseNames[position.course]} · {courseStages[position.stage]} · 다음: {position.next}</p>
      </div>}
      {flow ? <div>
        <DotRow title={`성취 확인 흐름 · 혼자 해낸 확인 ${ratioText(flow.independent as R)}`} items={flow.items} />
      </div> : <p className="ac-quiet">제출한 성취 확인이 없습니다.</p>}
      {sample && <div className="ac-pair">
        <div><h3>최근 설명 · {sample.title}</h3>{sample.sample.prompt && <p className="ac-quiet">{sample.sample.prompt}</p>}<blockquote>{sample.sample.latestReason}</blockquote>
          {sample.sample.firstReason && sample.sample.firstReason !== sample.sample.latestReason && <p className="ac-quiet">처음 설명: {sample.sample.firstReason}</p>}</div>
        <div><h3>응답 검토</h3><a className="ac-cardlink" href={teacherReviewPath}>검토할 기록 열기 <ArrowUpRight size={18} aria-hidden="true" /></a></div>
      </div>}
      <Rubric value={t.explanations?.find((v: any) => v.studentId === studentId)} />
      <ActiveTime value={t.activeTime?.find((v: any) => v.studentId === studentId)} />
      {t.errorTypes?.students?.find((v: any) => v.studentId === studentId) && <ErrorTypes bare value={t.errorTypes.students.find((v: any) => v.studentId === studentId)} title={`${names.get(studentId)} · 고른 오답의 유형(안)`} />}
    </div>}
  </Card>;
}

const fixed = (n: number | null) => n == null ? '—' : (Math.round(n * 10) / 10).toFixed(1);
/** 설명 4기준 평균(계획 4-4). 교사가 매긴 점수만 센다. */
export function Rubric({ value }: { value?: { reviewed: number; average: number | null; criterionAverages: (number | null)[] } }) {
  if (!value?.reviewed) return <p className="ac-quiet">설명 4기준으로 채점한 기록이 아직 없습니다. 진단 배치와 성취 확인 검토에서 매깁니다.</p>;
  return <div>
    <h3 className="ac-subhead">설명 4기준 · 채점 {value.reviewed}건 · 평균 {fixed(value.average)}/{rubricMax}점</h3>
    <TableWrap label="설명 4기준 평균"><table className="ui-table"><thead><tr><th scope="col">기준</th><th scope="col">평균(0~2점)</th><th scope="col">2점의 뜻</th></tr></thead>
      <tbody>{rubricCriteria.map((c, i) => <tr key={c.name}><th scope="row">{c.name}</th><td className="num">{fixed(value.criterionAverages[i])}</td><td>{c.levels[2]}</td></tr>)}</tbody></table></TableWrap>
  </div>;
}

/** 고른 오답의 유형. 꼬리표가 교사 확인 전이라 '안'으로 밝히고, 원인을 단정하는 문장을 붙이지 않는다. */
export function ErrorTypes({ value, title, bare }: { value: { total: number; untagged: number; types: any[] }; title: string; bare?: boolean }) {
  const body = !value.total ? <p className="ac-quiet">진단과 성취 확인에서 고른 오답이 아직 없습니다.</p> : <>
    <FractionBars title={title} countOnly={value.total < 5} rows={value.types.filter((r: any) => r.numerator).map((r: any) => ({ key: r.type, label: r.label, numerator: r.numerator, denominator: r.denominator }))} />
    <p className="ac-quiet">진단 응답과 성취 확인의 첫 답에서 고른 오답 {value.total}개입니다.{value.untagged ? ` 유형이 없는 오답 ${value.untagged}개는 뺐습니다.` : ''} 유형은 원고의 오답 이유로 붙인 안이고 교사 확인 전입니다.</p>
  </>;
  return bare ? <div>{body}</div> : <Card title="오답 유형">{body}</Card>;
}

const minutes = (ms: number | null) => ms == null ? '—' : ms < 60000 ? `${Math.round(ms / 1000)}초` : `${(Math.round(ms / 6000) / 10).toFixed(1)}분`;
/** 머문 시간의 가운데값(계획 4-6). 화면을 보고 있던 시간만 센다. 읽기 속도·집중력으로 부르지 않는다. */
export function ActiveTime({ value }: { value?: { placement: { medianMs: number | null; groups: number }; checks: { medianMs: number | null; groups: number } } }) {
  if (!value) return null;
  return <p className="ac-quiet">머문 시간(화면을 보고 있던 시간의 가운데값):
    {value.placement.groups ? ` 진단 글 한 편 ${minutes(value.placement.medianMs)}(${value.placement.groups}편)` : ''}
    {value.placement.groups && value.checks.groups ? ' ·' : ''}
    {value.checks.groups ? ` 성취 확인 한 번 ${minutes(value.checks.medianMs)}(${value.checks.groups}번)` : ''}</p>;
}
