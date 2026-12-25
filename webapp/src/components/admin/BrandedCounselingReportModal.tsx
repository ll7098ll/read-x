import React, { useState } from 'react';
import { Printer } from 'lucide-react';
import { Brand, Button, Checkbox, Chip, Dialog, Field, Meter, Notice, Select, TextArea, TextInput } from '../../ui';
import type { CommercialMasterData } from '../../types/courseware';
import '../../next/admin.css';

interface BrandedCounselingReportModalProps {
  data: CommercialMasterData;
  onClose: () => void;
}

/** 학원 이름을 넣어 인쇄하는 상담 보고서 예시. 숫자와 문구는 예시 명단에서 만든 값이고 실제 진단이 아니다. */
export const BrandedCounselingReportModal: React.FC<BrandedCounselingReportModalProps> = ({
  data,
  onClose,
}) => {
  const roster = data.teacher_class_roster || [];
  const [selectedStudentId, setSelectedStudentId] = useState<string>(
    roster[0]?.student_id || 'STU-001'
  );

  // Academy Branding Customization State
  const [academyName, setAcademyName] = useState('서울 대치 리드엑스 수능문해력 학원');
  const [directorName, setDirectorName] = useState('체험 원장');
  const [phoneContact] = useState('연락처 입력');
  const [consultantName] = useState('수석 연구원 이은우');
  const [includeSeal, setIncludeSeal] = useState(true);
  const [reportSerial] = useState(`RX-A4-${Math.floor(100000 + Math.random() * 900000)}`);
  const [examDate] = useState('2026년 10월 13일');

  // Selected Student
  const currentStudent =
    roster.find((st) => st.student_id === selectedStudentId) || roster[0];

  // Presets for Director Opinion
  const opinionPresets = [
    {
      title: '낱말·개념 보충',
      text: `${currentStudent?.name || '학생'} 학생은 글 전체의 흐름은 잘 따라가지만, 학년 교과 낱말과 비슷한 낱말의 뜻을 가르는 데서 자주 멈춥니다. 글에 없는 내용을 사실처럼 받아들이는 선택지에 약하므로, 앞으로 12주 동안 기초 다지기 낱말 수업을 먼저 마치도록 권합니다.`,
    },
    {
      title: '추론 연습',
      text: `${currentStudent?.name || '학생'} 학생은 글에 적힌 사실을 빠르게 찾지만, 여러 단계를 건너뛰어 결론을 내리거나 원인과 결과를 자기 생각대로 잇는 모습이 보입니다. 지문에서 단서가 되는 문장을 먼저 표시하고, 답과 근거를 함께 고르는 연습을 6주 동안 이어 가도록 계획했습니다.`,
    },
    {
      title: '심화 읽기',
      text: `${currentStudent?.name || '학생'} 학생은 학년 기준글을 안정적으로 읽고 있습니다. 글의 구조를 그림으로 요약하고 반대 의견을 다시 써 보는 활동을 중심으로, 과학·사회 주제의 도전글 읽기로 넓혀 가도록 권합니다.`,
    },
  ];

  const [opinionText, setOpinionText] = useState(opinionPresets[1].text);
  const [isCopied, setIsCopied] = useState(false);

  const handlePrint = () => {
    window.print();
  };

  const handleCopyLink = () => {
    setIsCopied(true);
    setTimeout(() => setIsCopied(false), 3000);
  };

  const readingStage = (score = 75) => score >= 85 ? '도전글' : score >= 70 ? '기준글' : '도움글';

  // Domain radar scores approximation
  const domains = [
    { name: '낱말 뜻 알기', score: Math.min(100, (currentStudent?.smart_score || 75) + 4) },
    { name: '사실 확인', score: Math.min(100, (currentStudent?.smart_score || 75) + 12) },
    { name: '추론', score: Math.max(40, (currentStudent?.smart_score || 75) - 15) },
    { name: '글 구조 파악', score: Math.max(50, (currentStudent?.smart_score || 75) - 6) },
    { name: '비판·평가', score: Math.max(45, (currentStudent?.smart_score || 75) - 8) },
    { name: '스스로 점검', score: Math.max(40, (currentStudent?.smart_score || 75) - 18) },
  ];
  const domainChip = (score: number) => score >= 80 ? <Chip tone="ok">잘하고 있어요</Chip> : score >= 65 ? <Chip tone="action">자라는 중</Chip> : <Chip tone="warn">도움이 필요해요</Chip>;

  return (
    <Dialog open size="wide" onClose={onClose} title="학원 상담 보고서 미리보기"
      footer={<>
        <Button variant="ghost" className="no-print" onClick={handleCopyLink}>
          {isCopied ? '공유 기능은 아직 준비 중입니다' : '학부모 공유 준비 중'}
        </Button>
        <Button className="no-print" onClick={handlePrint}><Printer size={18} aria-hidden="true" />인쇄하거나 PDF로 저장</Button>
      </>}>
      <Notice tone="sample" className="no-print" title="체험용 상담 보고서 예시예요">
        학원 이름과 원장 이름을 넣어 A4 한 장으로 인쇄해 볼 수 있어요. 공인 평가 결과나 실제 학생의 학습 기록이 아니에요.
      </Notice>

      <div className="ui-form no-print">
        <div className="ui-form__row">
          <Field label="상담할 학생">
            <Select value={selectedStudentId} onChange={(e) => setSelectedStudentId(e.target.value)}>
              {roster.map((st) => (
                <option key={st.student_id} value={st.student_id}>
                  {st.name} ({st.grade} · {readingStage(st.smart_score)} · {st.triage_label})
                </option>
              ))}
            </Select>
          </Field>
          <Field label="학원 이름">
            <TextInput type="text" value={academyName} onChange={(e) => setAcademyName(e.target.value)} />
          </Field>
          <Field label="원장·대표 이름">
            <TextInput type="text" value={directorName} onChange={(e) => setDirectorName(e.target.value)} />
          </Field>
        </div>
        <div className="am-report__opts">
          <Checkbox label="원장 도장 그림 넣기" checked={includeSeal} onChange={(e) => setIncludeSeal(e.target.checked)} />
          <span className="am-fine num">문서번호 {reportSerial}</span>
        </div>
        <div className="am-report__presets" role="group" aria-label="상담 소견 예시 문구">
          <span className="am-h">상담 소견 예시 문구</span>
          {opinionPresets.map((preset, idx) => (
            <Button key={idx} variant="soft" size="sm" onClick={() => setOpinionText(preset.text)}>{preset.title}</Button>
          ))}
        </div>
      </div>

      <article className="am-report">
        <header className="am-report__head">
          <div>
            <p className="am-report__brand"><Brand height={24} /><span>학습 보고서 예시</span></p>
            <h3>[체험 예시 · 실제 진단 아님] {academyName}</h3>
            <p>학생 한 명의 읽기 기록을 정리해 상담에 쓰는 보고서 화면 예시</p>
          </div>
          <dl className="am-report__doc">
            <div><dt>문서번호</dt><dd className="num">{reportSerial}</dd></div>
            <div><dt>검사일자</dt><dd className="num">{examDate}</dd></div>
            <div><dt>상담담당</dt><dd>{consultantName}</dd></div>
          </dl>
        </header>

        <dl className="am-report__profile">
          <div><dt>학생 · 학년</dt><dd>{currentStudent?.name || '홍길동'} 학생 ({currentStudent?.grade || '초등 5학년'})</dd></div>
          <div><dt>읽기 단계</dt><dd>{readingStage(currentStudent?.smart_score)} <small>학년 기준 예시</small></dd></div>
          <div><dt>종합 점수</dt><dd className="num">{currentStudent?.smart_score || 82}점</dd></div>
          <div><dt>지금 상태</dt><dd>{currentStudent?.triage_label || '위태형 (주의)'}</dd></div>
        </dl>

        <section>
          <h4>1. 영역별 읽기 힘</h4>
          <ul className="am-report__domains">
            {domains.map((dom, idx) => (
              <li key={idx}>
                <p><b>{dom.name}</b><span className="num">{dom.score}점</span>{domainChip(dom.score)}</p>
                <Meter value={dom.score} max={100} label={`${dom.name} ${dom.score}점`} />
              </li>
            ))}
          </ul>
        </section>

        <section>
          <h4>2. 자주 틀리는 유형과 읽기 습관</h4>
          <dl className="am-report__traps">
            <div><dt>가장 자주 틀리는 유형</dt><dd>{currentStudent?.top_trap || 'D3 (전제 왜곡 및 비약)'}</dd></div>
            <div><dt>읽기 습관</dt><dd>{currentStudent?.reading_habit || '속독형 (2분 10초 · 재독률 낮음)'}</dd></div>
            <div><dt>배정한 보충 수업</dt><dd>{currentStudent?.assigned_clinic || '선수 공통기초 G5-COM-A5 구조도 요약'}</dd></div>
          </dl>
        </section>

        <section>
          <h4>3. 상담 소견과 앞으로의 지도 계획 <small className="no-print">눌러서 고칠 수 있어요</small></h4>
          <TextArea className="am-report__opinion" aria-label="상담 소견과 앞으로의 지도 계획" rows={4}
            value={opinionText} onChange={(e) => setOpinionText(e.target.value)} />
        </section>

        <section>
          <h4>4. 12주 지도 계획</h4>
          <div className="am-report__plan">
            <table className="ui-table">
              <thead>
                <tr><th scope="col">주차</th><th scope="col">단계</th><th scope="col">배울 내용</th><th scope="col">활동 방식</th></tr>
              </thead>
              <tbody>
                <tr>
                  <th scope="row" className="num">1~4주</th>
                  <td>부족한 기초 채우기</td>
                  <td>낱말 뜻 관계 익히기, 생각을 말로 풀어 빈칸 채우기</td>
                  <td>문장 속 빈칸 채우기, 낱말 겨루기</td>
                </tr>
                <tr>
                  <th scope="row" className="num">5~8주</th>
                  <td>글 구조 읽기</td>
                  <td>글 구조를 그림으로 정리하기, 답과 근거 함께 고르기</td>
                  <td>구조 그림 채우기, 근거 고르기</td>
                </tr>
                <tr>
                  <th scope="row" className="num">9~12주</th>
                  <td>긴 글 실전 읽기</td>
                  <td>여러 글을 견주어 읽기, 고쳐쓰기 기호로 글 다듬기</td>
                  <td>여러 글 함께 보기, 고쳐쓰기</td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>

        <footer className="am-report__foot">
          <div>
            <p><b>발행 기관</b> {academyName}</p>
            <p><b>문의·상담 예약</b> {phoneContact}</p>
            <p className="am-fine">Read X 상담 보고서 화면 예시입니다. 공인 평가 결과나 실제 학생의 학습 기록이 아닙니다.</p>
          </div>
          <div className="am-report__sign">
            <p><small>원장 · 검토</small><b>{directorName}</b></p>
            {includeSeal && <span className="am-seal" aria-label="도장 그림 예시"><span>문해력</span><b>印</b><span>예시</span></span>}
          </div>
        </footer>
      </article>
    </Dialog>
  );
};
