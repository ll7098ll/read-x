import React, { useEffect, useState } from 'react';
import { useAcademy } from '../../store/useAcademy';
import { listClasses, listMembers, readMember, type Membership } from '../../services/academy';
import { examForm, listAssignments, listAttemptsForAssignment, listAttemptsOfStudent, readProgressBody } from '../../services/assignments';
import { READING_RECORD_KEY, childReport, classReport, examRounds, optionSpread, readingObservations, type CloudAttempt } from '../../services/cloudReport';
import { Busy, Field, Notice, PageHeader, Select } from '../../ui';
import { CloudShell } from '../../next/shell';
import { ChildReport, StaffReport, type ChildData, type StaffData } from './CloudReportView';
import '../../ui/charts.css';
import '../../next/account.css';
import '../../next/cloud.css';

/**
 * #/reports — 배포판의 실제 숫자 리포트(계획 8단계).
 * 교사·원장: 반을 골라 학생들의 읽기 기록과 모의고사. 보호자: 자녀마다. 학생: 자기 기록.
 * 읽기 기록은 학생 계정의 학습 기록을, 모의고사는 학원의 응시를 읽는다. 보호자·학생은 결과를 공개한 회차만 본다.
 */
async function loadStaff(m: Membership, classId: string): Promise<StaffData> {
  const [members, classes, assignments] = await Promise.all([listMembers(m.academyId), listClasses(m.academyId), listAssignments(m)]);
  const students = members.filter(v => v.role === 'student' && (!classId || v.classIds.includes(classId)));
  const exams = assignments.filter(a => a.kind === 'exam' && (!classId || a.classId === classId));
  const [bodies, attempts] = await Promise.all([
    Promise.all(students.map(s => readProgressBody(s.uid, READING_RECORD_KEY))),
    Promise.all(exams.map(a => listAttemptsForAssignment(m.academyId, a.id))),
  ]);
  const readings = new Map(students.map((s, i) => [s.uid, bodies[i] == null ? null : readingObservations(bodies[i])]));
  const all = attempts.flat() as CloudAttempt[];
  return {
    className: classes.find(c => c.id === classId)?.name || '학원 전체',
    report: classReport(students.map(s => ({ uid: s.uid, name: s.name })), readings),
    exams: exams.map((a, i) => { const form = examForm(a.contentId); return form ? { key: a.id, title: a.title, spread: optionSpread(form, attempts[i] as CloudAttempt[]) } : null; }).filter(Boolean) as StaffData['exams'],
    scores: students.map(s => ({ uid: s.uid, rounds: examRounds(exams, all.filter(t => t.studentUid === s.uid), false) })),
  };
}

async function loadChildren(m: Membership): Promise<ChildData[]> {
  const uids = m.member.role === 'student' ? [m.member.uid] : m.member.childUids;
  const assignments = (await listAssignments(m)).filter(a => a.kind === 'exam');
  const rows = await Promise.all(uids.map(async uid => {
    const member = uid === m.member.uid ? m.member : await readMember(m.academyId, uid).catch(() => undefined);
    if (!member) return null; // 학원을 떠난 자녀
    const [body, attempts] = await Promise.all([readProgressBody(uid, READING_RECORD_KEY), listAttemptsOfStudent(m.academyId, uid).catch(() => [])]);
    const os = readingObservations(body);
    return { uid, name: member.name, readable: body != null && os.length > 0, report: childReport(os), rounds: examRounds(assignments, attempts as CloudAttempt[], true) };
  }));
  return rows.filter(Boolean) as ChildData[];
}

function StaffReports({ membership }: { membership: Membership }) {
  const [classes, setClasses] = useState<{ id: string; name: string }[]>([]), [classId, setClassId] = useState('');
  const [data, setData] = useState<StaffData | null>(null), [error, setError] = useState('');
  useEffect(() => { void listClasses(membership.academyId).then(setClasses).catch(() => setClasses([])); }, [membership.academyId]);
  useEffect(() => {
    let current = true; setData(null); setError('');
    loadStaff(membership, classId).then(d => { if (current) setData(d); }, () => { if (current) setError('기록을 불러오지 못했습니다. 잠시 뒤 다시 시도해 주세요.'); });
    return () => { current = false; };
  }, [membership, classId]);
  return <>
    {classes.length > 0 && <div className="no-print"><Field label="반"><Select value={classId} onChange={e => setClassId(e.target.value)}>
      <option value="">학원 전체</option>{classes.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</Select></Field></div>}
    {error && <Notice tone="danger">{error}</Notice>}
    {!data && !error && <Busy label="학생들의 기록을 모으고 있습니다…" />}
    {data && <StaffReport data={data} />}
  </>;
}

function FamilyReports({ membership }: { membership: Membership }) {
  const [children, setChildren] = useState<ChildData[] | null>(null), [error, setError] = useState('');
  useEffect(() => { loadChildren(membership).then(setChildren, () => setError('기록을 불러오지 못했습니다. 잠시 뒤 다시 시도해 주세요.')); }, [membership]);
  const role = membership.member.role === 'student' ? 'student' : 'parent';
  return <>
    {error && <Notice tone="danger">{error}</Notice>}
    {!children && !error && <Busy label="기록을 불러오고 있습니다…" />}
    {children && !children.length && <Notice>연결된 자녀의 기록이 없습니다.</Notice>}
    {children?.map(c => <ChildReport key={c.uid} child={c} audience={role} />)}
  </>;
}

export function ReportsPage() {
  const { status, membership } = useAcademy();
  const role = membership?.member.role;
  return <CloudShell current="reports">
    <PageHeader title="리포트" sub="계정에 저장된 실제 읽기 기록과 모의고사로 셉니다." />
    {status === 'loading' && <Busy label="학원 정보를 확인하고 있습니다…" />}
    {status === 'error' && <Notice tone="danger">학원 정보를 불러오지 못했습니다. 새로고침해 주세요.</Notice>}
    {status === 'ready' && !membership && <Notice action={<a className="ui-btn ui-btn--primary" href="#/academy">내 학원으로 가기</a>}>리포트는 학원에 소속된 뒤에 볼 수 있습니다.</Notice>}
    {membership && (role === 'teacher' || role === 'director' ? <StaffReports membership={membership} /> : <FamilyReports membership={membership} />)}
  </CloudShell>;
}
