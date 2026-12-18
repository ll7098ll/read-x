import React from 'react';
import { Card, Stat } from '../../ui';
import { CourseStairs, DotRow, FractionBars, RoundDots, StatusMark, courseStages } from '../../ui/charts';
import { ratioText } from '../../../shared/report-metrics.mjs';
import { skillOrder, skillCourseNames } from '../../../shared/taxonomy.mjs';
import { moveRecordName } from '../../../shared/thinking-process.mjs';
import { MoveCells } from './MoveRecord';

/**
 * 학부모 리포트(계획 6-3)와 학생 리포트(6-4). 자료는 /overview의 family 묶음(server/overview-family.mjs).
 * 학부모: 교사가 공개한 기록과 승인한 시작점만. 학생: 학년군마다 보이는 것이 늘어난다. 다른 학생과 견주는 숫자는 없다.
 * 화면과 인쇄(A4)가 같은 숫자를 쓴다.
 */
const courses = skillOrder.map(key => ({ key, label: skillCourseNames[key] }));
const evidenceRows = (k: any, withPrevious: boolean) => k.skills.filter((s: any) => s.skill !== 'words').map((s: any) => ({
  key: s.skill, label: s.label, numerator: s.firstEvidence.numerator, denominator: s.firstEvidence.denominator,
  ...(withPrevious && s.previous ? { previous: s.previous } : {})
}));

export function FamilyReports({ family, role }: { family: any[]; role: 'parent' | 'student' }) {
  if (!family?.length) return null;
  return <div className="ac-stack fr-reports">
    {family.map(k => role === 'parent' ? <ParentReport key={k.studentId} k={k} single={family.length === 1} /> : <StudentReport key={k.studentId} k={k} />)}
  </div>;
}

function ParentReport({ k, single }: { k: any; single: boolean }) {
  const p = k.position;
  const sentence = p ? `${k.name} 학생은 지금 ${skillCourseNames[p.course]} 코스의 ${courseStages[p.stage]} 단계에서 배우고 있어요.`
    : k.start ? `${k.name} 학생은 ${k.start.courseName} 코스로 시작해요.` : `${k.name} 학생의 시작 코스는 선생님이 정하는 중이에요.`;
  return <section className="ac-stack fr-report" aria-label={`${k.name} 읽기 리포트`}>
    <Card title={single ? '이번 기간 한눈에' : `${k.name} · 이번 기간 한눈에`}>
      <p className="fr-lead">{sentence}</p>
      <div className="ui-stats">
        <Stat value={`${k.readCount}편`} label="선생님이 확인한 글" />
        <Stat value={k.independent.denominator ? `${k.independent.numerator}/${k.independent.denominator}` : '—'} label="혼자 해낸 확인" hint="선생님이 검토한 새 글 확인" />
        <Stat value={k.teacherExplanation.denominator ? `${k.teacherExplanation.numerator}/${k.teacherExplanation.denominator}` : '—'} label="설명이 적절했던 활동" hint="선생님 검토 기준" />
      </div>
    </Card>

    <Card title="시작점과 지금">
      {k.start ? <>
        <CourseStairs title="코스 계단" courses={courses} position={p ? { course: p.course, stage: p.stage, completed: p.completed } : { course: k.start.course, stage: 0, completed: [] }} />
        <ul className="fr-facts">
          <li>시작 코스: <b>{k.start.courseName}</b> (진단 뒤 선생님이 정함)</li>
          {p && <li>지금: <b>{skillCourseNames[p.course]} · {courseStages[p.stage]}</b></li>}
          {p && <li>다음 단계로 가려면: {p.next}</li>}
        </ul>
      </> : <p className="ac-quiet">진단 결과를 선생님이 확인하면 시작 코스가 여기에 보여요.</p>}
    </Card>

    <Card title="읽기 기능">
      {k.start && <>
        <p className="ac-quiet">진단에서 본 기능별 상태입니다. 점수가 아니라 다음 공부를 고르는 데 쓰는 말이에요.</p>
        <ul className="fr-status">{k.skills.map((s: any) => <li key={s.skill}><span>{s.label}</span><StatusMark status={s.status} withWord /></li>)}</ul>
      </>}
      <FractionBars title="필요한 근거를 찾은 첫 응답" previousLabel="지난 기간" rows={evidenceRows(k, true)} />
      <p className="ac-quiet">공개된 읽기 수업의 첫 응답만 셉니다. 글이 매번 달라 지난 기간과의 차이를 실력의 오르내림으로 단정하지 않아요.</p>
    </Card>

    {k.moves && <Card title={moveRecordName}>
      <MoveCells summary={k.moves} audience="parent" grade={k.grade} period="이번 기간에 걸음마다 해 본" empty="선생님이 공개한 읽기 수업이 아직 없어요. 공개되면 걸음마다 수가 보여요." />
      <p className="ac-quiet">공개된 읽기 수업의 질문만 셉니다. 같은 글에서 한 연습이라, 새 글에서 혼자 해낸 확인과는 따로 봐요.</p>
    </Card>}

    {k.changed && <Card title="달라진 생각">
      <p className="ac-quiet">{k.changed.title}{k.changed.prompt ? ` · ${k.changed.prompt}` : ''}</p>
      <div className="ac-pair">
        <div><h3>처음 설명</h3><blockquote>{k.changed.first}</blockquote></div>
        <div><h3>고친 설명</h3><blockquote>{k.changed.latest}</blockquote></div>
      </div>
      {k.changed.teacherNote && <p><b>선생님 말:</b> {k.changed.teacherNote}</p>}
    </Card>}

    {k.exams.latest && <Card title="모의고사">
      <RoundDots title="회차별 정답" series={k.exams.series} />
      <FractionBars title={`${k.exams.latest.title} · 영역별 맞힌 문항`} rows={k.exams.latest.domains.map((d: any) => ({ key: d.label, label: d.label, numerator: d.correct, denominator: d.total }))} countOnly />
    </Card>}

    {k.next && <Card title="다음 목표와 집에서 할 질문">
      <p>다음 목표: <b>{k.next.courseName}</b> · {k.next.goal}</p>
      <blockquote className="fr-question">{k.next.homeQuestion}</blockquote>
      <p className="ac-quiet">답을 맞혔는지보다, 글의 어디를 보고 그렇게 생각했는지 함께 이야기해 주세요.</p>
    </Card>}
  </section>;
}

function StudentReport({ k }: { k: any }) {
  const band = k.band || 'middle', p = k.position;
  return <section className="ac-stack fr-report" aria-label="나의 읽기 기록">
    <Card title="나의 읽기 기록">
      <div className="ui-stats">
        <Stat value={`${k.readCount}편`} label="읽은 글" />
        <Stat value={`${k.evidenceFound}개`} label="찾은 근거" />
        {band !== 'lower' && <Stat value={k.independent.denominator ? `${k.independent.numerator}/${k.independent.denominator}` : '—'} label="혼자 해낸 확인" />}
      </div>
      {p && <CourseStairs title={band === 'lower' ? '나의 계단' : '나의 코스 계단'} courses={courses} onlyNow={band === 'lower'}
        position={{ course: p.course, stage: p.stage, completed: p.completed }} />}
      {p && <p className="fr-lead">지금 <b>{skillCourseNames[p.course]}</b> · {courseStages[p.stage]}. {p.next}</p>}
    </Card>

    {k.moves && <Card title={moveRecordName}>
      <MoveCells summary={k.moves} audience="student" grade={k.grade} period="이번 기간에 걸음마다 해 본" empty="낸 읽기 수업이 아직 없어요. 수업을 내면 걸음마다 수가 보여요." />
    </Card>}

    {band !== 'lower' && <Card title="생각의 계단: 근거를 찾은 수">
      <FractionBars title="기능별로 필요한 근거를 찾은 첫 응답" rows={evidenceRows(k, false)} countOnly />
      {k.checks.length > 0 && <DotRow title={`새 글 확인 · 혼자 해낸 확인 ${ratioText(k.independent)}`} items={k.checks} />}
    </Card>}

    {band === 'upper' && k.exams.latest && <Card title="모의고사">
      <RoundDots title="회차별 정답" series={k.exams.series} />
      <div className="ac-two">
        <FractionBars title="영역별 맞힌 문항" rows={k.exams.latest.domains.map((d: any) => ({ key: d.label, label: d.label, numerator: d.correct, denominator: d.total }))} countOnly />
        <FractionBars title="읽기 행동별 맞힌 문항" rows={k.exams.latest.skills.map((d: any) => ({ key: d.label, label: d.label, numerator: d.correct, denominator: d.total }))} countOnly />
      </div>
      <p>다시 볼 오답 <b className="num">{k.exams.latest.wrong}개</b> · {k.exams.latest.title}</p>
    </Card>}
  </section>;
}
