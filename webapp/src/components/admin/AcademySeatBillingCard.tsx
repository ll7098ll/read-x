import React, { useState } from 'react';
import { FileText, Upload } from 'lucide-react';
import {
  Avatar, Button, Card, Chip, Dialog, EmptyState, Field, FilterChips, Meter, Notice, SampleMark, SearchField, Stat, TableWrap, TextArea, useToast,
} from '../../ui';
import { SceneShelf } from '../../ui/art';
import type { CommercialMasterData } from '../../types/courseware';
import '../../next/admin.css';

interface AcademySeatBillingCardProps {
  data: CommercialMasterData;
  onOpenReportModal?: () => void;
}

interface EnrolledStudentRow {
  id: string;
  name: string;
  grade: string;
  parentPhone: string;
  enrolledAt: string;
  progressPercent: number;
  readingStage: string;
  seatActive: boolean;
}

const stageLabel = (score: number) => score >= 85 ? '도전글' : score >= 70 ? '기준글' : '도움글';

/** 학원 좌석과 원생 명단 예시. 계약·연락처·진도는 모두 지어낸 값이고, 바꾼 내용은 화면을 떠나면 사라진다. */
export const AcademySeatBillingCard: React.FC<AcademySeatBillingCardProps> = ({
  data,
  onOpenReportModal,
}) => {
  // Seat Billing Quota
  const totalSeats = 50;
  const initialRoster = (data.teacher_class_roster || []).map((st, idx) => ({
    id: st.student_id,
    name: st.name,
    grade: st.grade,
    parentPhone: `010-${(1234 + idx * 77).toString().padStart(4, '0')}-${(5678 + idx * 33).toString().padStart(4, '0')}`,
    enrolledAt: `2026.0${(idx % 9) + 1}.15`,
    progressPercent: Math.min(100, Math.floor(st.smart_score * 0.9 + (idx % 15))),
    readingStage: stageLabel(st.smart_score),
    seatActive: true,
  }));

  const [students, setStudents] = useState<EnrolledStudentRow[]>(initialRoster);
  const [filterGrade, setFilterGrade] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [showBulkModal, setShowBulkModal] = useState<boolean>(false);
  const [bulkInputText, setBulkInputText] = useState<string>('');
  const [toast, showToast] = useToast();

  const activeSeatCount = students.filter((s) => s.seatActive).length;
  const availableSeats = totalSeats - activeSeatCount;
  const seatUsagePercent = Math.round((activeSeatCount / totalSeats) * 100);

  const handleToggleSeat = (id: string) => {
    setStudents((prev) =>
      prev.map((s) => (s.id === id ? { ...s, seatActive: !s.seatActive } : s))
    );
  };

  const handleApplyBulkImport = () => {
    const lines = bulkInputText
      .split('\n')
      .map((l) => l.trim())
      .filter((l) => l.length > 0);

    if (lines.length === 0) return;

    const newRows: EnrolledStudentRow[] = [];
    lines.forEach((line, idx) => {
      const parts = line.split(/[,;\t]/).map((p) => p.trim());
      if (parts.length >= 2) {
        newRows.push({
          id: `STU-NEW-${Date.now()}-${idx}`,
          name: parts[0] || `신규원생${idx + 1}`,
          grade: parts[1] || '초등 5학년',
          parentPhone: parts[2] || '010-0000-0000',
          enrolledAt: '2026.10.13',
          progressPercent: 0,
          readingStage: '진단 전',
          seatActive: true,
        });
      }
    });

    const over = newRows.length > availableSeats;
    if (over) newRows.splice(Math.max(0, availableSeats));

    setStudents((prev) => [...newRows, ...prev]);
    setShowBulkModal(false);
    setBulkInputText('');
    showToast(over
      ? `남은 좌석(${Math.max(0, availableSeats)}석)보다 많아 ${newRows.length}명만 등록하고 좌석을 배정했어요.`
      : `원생 ${newRows.length}명을 등록하고 좌석을 배정했어요.`);
  };

  const filteredStudents = students.filter((s) => {
    if (filterGrade !== 'ALL' && !s.grade.includes(filterGrade)) return false;
    if (searchQuery.trim()) {
      const q = searchQuery.trim().toLowerCase();
      if (!s.name.toLowerCase().includes(q) && !s.parentPhone.includes(q)) return false;
    }
    return true;
  });

  return (
    <>
      <Notice tone="sample" title="예시 자료예요">
        계약, 좌석 수, 원생 이름과 연락처는 모두 지어낸 값이에요. 결제나 실제 등록은 일어나지 않고, 바꾼 내용은 이 화면을 떠나면 사라져요.
      </Notice>

      <Card className="am-plan">
        <div className="am-plan__text">
          <p className="am-plan__name"><b>Read X 학원 이용권</b><Chip tone="ok">이용 중</Chip><SampleMark /></p>
          <p>계약 기관 서울 대치 리드엑스 수능문해력 학원 본원 · 만료 예정일 2026.12.31</p>
        </div>
        <div className="am-plan__actions">
          {onOpenReportModal && (
            <Button variant="secondary" onClick={onOpenReportModal}><FileText size={18} aria-hidden="true" />상담 보고서 예시</Button>
          )}
          <Button onClick={() => setShowBulkModal(true)}><Upload size={18} aria-hidden="true" />원생 한꺼번에 등록</Button>
        </div>
      </Card>

      <div className="ui-stats">
        <Stat value={`${totalSeats}석`} label="계약한 좌석" />
        <Stat value={`${activeSeatCount}명`} label="좌석을 쓰는 원생" />
        <Stat value={`${availableSeats}석`} label="남은 좌석" tone={availableSeats <= 0 ? 'warn' : undefined} />
        <div className="ui-stat am-seat-rate" data-tone={seatUsagePercent > 90 ? 'warn' : undefined}>
          <b className="num">{seatUsagePercent}%</b>좌석 사용률
          <Meter value={activeSeatCount} max={totalSeats} label={`좌석 사용률 ${seatUsagePercent}퍼센트`} />
        </div>
      </div>

      <Card className="am-roster" title={`원생 명단과 좌석 (${filteredStudents.length}명)`} aside={<SampleMark />}>
        <div className="am-bar">
          <FilterChips label="학년" value={filterGrade} onChange={setFilterGrade}
            options={['ALL', '1학년', '2학년', '3학년', '4학년', '5학년', '6학년'].map((g) => ({ value: g, label: g === 'ALL' ? '모든 학년' : g }))} />
          <SearchField label="원생 이름이나 연락처 찾기" value={searchQuery} onChange={setSearchQuery} />
        </div>

        {filteredStudents.length ? (
          <TableWrap label="원생 명단과 좌석">
            <table className="ui-table am-roster__table">
              <thead>
                <tr>
                  <th scope="col">원생</th>
                  <th scope="col">학년</th>
                  <th scope="col">보호자 연락처</th>
                  <th scope="col">등록일</th>
                  <th scope="col">읽기 단계</th>
                  <th scope="col">수업 진도</th>
                  <th scope="col">좌석</th>
                  {onOpenReportModal && <th scope="col" className="no-print"><span className="sr-only">상담 보고서</span></th>}
                </tr>
              </thead>
              <tbody>
                {filteredStudents.map((st) => (
                  <tr key={st.id}>
                    <th scope="row"><span className="am-roster__who"><Avatar name={st.name} size="sm" />{st.name}</span></th>
                    <td className="num">{st.grade}</td>
                    <td className="num">{st.parentPhone}</td>
                    <td className="num">{st.enrolledAt}</td>
                    <td>{st.readingStage}</td>
                    <td>
                      <span className="am-roster__progress">
                        <Meter value={st.progressPercent} max={100} label={`${st.name} 수업 진도 ${st.progressPercent}퍼센트`} />
                        <span className="num">{st.progressPercent}%</span>
                      </span>
                    </td>
                    <td>
                      <Button variant={st.seatActive ? 'soft' : 'secondary'} aria-pressed={st.seatActive}
                        aria-label={`${st.name} 좌석 ${st.seatActive ? '사용 중, 눌러서 회수' : '회수함, 눌러서 다시 배정'}`}
                        onClick={() => handleToggleSeat(st.id)}>
                        {st.seatActive ? '사용 중' : '회수함'}
                      </Button>
                    </td>
                    {onOpenReportModal && (
                      <td className="no-print">
                        <Button variant="ghost" aria-label={`${st.name} 상담 보고서 예시 열기`} onClick={onOpenReportModal}>보고서</Button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </TableWrap>
        ) : (
          <EmptyState art={<SceneShelf />} title="여기에 맞는 원생이 없어요"
            action={<Button variant="soft" onClick={() => { setFilterGrade('ALL'); setSearchQuery(''); }}>모든 원생 보기</Button>} />
        )}
      </Card>

      <Dialog open={showBulkModal} onClose={() => setShowBulkModal(false)} title="원생 한꺼번에 등록"
        footer={<>
          <Button variant="ghost" onClick={() => setShowBulkModal(false)}>취소</Button>
          <Button onClick={handleApplyBulkImport}>좌석 배정하기</Button>
        </>}>
        <Field label="원생 명단"
          hint="한 줄에 한 명씩, 이름·학년·보호자 연락처를 쉼표(,)나 탭으로 나눠 적어요. 예: 박지훈, 초등 5학년, 010-8888-9999">
          <TextArea rows={6} value={bulkInputText} onChange={(e) => setBulkInputText(e.target.value)} spellCheck={false}
            placeholder={'김서연, 초등 4학년, 010-1111-2222\n이도현, 초등 5학년, 010-3333-4444\n최수아, 초등 6학년, 010-5555-6666'} />
        </Field>
        <div className="am-bulk__row">
          <Button variant="soft"
            onClick={() =>
              setBulkInputText(
                `윤민우, 초등 4학년, 010-2345-6789\n송예은, 초등 5학년, 010-3456-7890\n배준호, 초등 6학년, 010-4567-8901`
              )
            }>
            예시 3명 채우기
          </Button>
          <span className="am-fine num">남은 좌석 {availableSeats}석</span>
        </div>
        <Notice tone="sample">예시 화면이에요. 실제 이름과 연락처는 넣지 마세요.</Notice>
      </Dialog>
      {toast}
    </>
  );
};
