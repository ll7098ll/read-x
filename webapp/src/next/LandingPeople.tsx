import React, { useState } from "react";
import { ArrowRight, Check, MessageCircle } from "lucide-react";
import { Avatar, Button, Card, Chip, Meter, ScreenPreview, Stat, TabPanel, Tabs } from "../ui";
import type { DemoRole } from "./shell";
import { CoursePreview } from "./LandingJourney";

/**
 * 첫 화면의 '함께하는 사람들': 학원·선생님·학부모·학생 탭.
 * 탭마다 받는 것 세 가지, 그 역할 첫 화면의 축소판(가상 자료), 그 공간으로 들어가는 버튼.
 */

function DirectorPreview() {
  return <div className="lp-pv" data-tone="adult">
    <div className="lp-pv__hello"><b>학원 현황</b><span>12월 2주 · 예시 학원</span></div>
    <div className="ui-stats">
      <Stat value="4" label="운영 반" />
      <Stat value="38" label="학생" />
      <Stat value="5" label="이번 주 상담" />
    </div>
    <Card title="반별 이번 주">
      <table className="ui-table">
        <thead><tr><th scope="col">반</th><th scope="col">수업 완료</th><th scope="col">검토 대기</th></tr></thead>
        <tbody>
          <tr><td>초3 읽기 A</td><td className="num">9 / 10명</td><td className="num">2건</td></tr>
          <tr><td>초4 읽기 B</td><td className="num">8 / 9명</td><td className="num">1건</td></tr>
          <tr><td>초5 독해 A</td><td className="num">10 / 11명</td><td className="num">3건</td></tr>
        </tbody>
      </table>
    </Card>
  </div>;
}

function TeacherPreview() {
  return <div className="lp-pv" data-tone="adult">
    <div className="lp-pv__hello"><b>오늘 할 일</b><span>초3 읽기 A · 예시 반</span></div>
    <Card title="검토할 응답" aside={<Chip tone="action">3건</Chip>}>
      <ul className="lp-pv__rows">
        <li><Avatar name="하늘" size="sm" /><span><b>물의 여행</b> · 근거 2문단, 설명 2문장</span><Chip>검토 전</Chip></li>
        <li><Avatar name="도윤" size="sm" tone="lilac" /><span><b>물의 여행</b> · 근거 1문단, 설명 1문장</span><Chip>검토 전</Chip></li>
        <li><Avatar name="서아" size="sm" /><span><b>꿀벌의 춤</b> · 근거 2문단, 설명 3문장</span><Chip tone="ok">피드백 보냄</Chip></li>
      </ul>
    </Card>
    <Card title="반 리포트 · 이번 주">
      <p className="lp-pv__quiet">근거를 찾아 설명한 학생 7 / 10명</p>
      <Meter value={7} max={10} label="근거를 찾아 설명한 학생 10명 중 7명" />
    </Card>
  </div>;
}

function ParentPreview() {
  return <div className="lp-pv" data-tone="adult">
    <div className="lp-pv__hello"><b>이번 주</b><span>12월 2주 · 예시 자료</span></div>
    <Card title="한 줄 요약">
      <p className="lp-pv__big">원인과 결과를 잇는 읽기를 두 편 연습했습니다.</p>
    </Card>
    <Card title="아이가 쓴 문장">
      <p className="lp-pv__top"><MessageCircle size={18} aria-hidden="true" /><b>물의 여행</b><Chip tone="ok">선생님 확인</Chip></p>
      <blockquote className="lp-pv__quote">수증기가 높은 곳에서 차가워져 물방울이 되었기 때문에 구름이 생겨요.</blockquote>
    </Card>
    <p className="lp-pv__ask"><b>집에서 이렇게 물어보세요</b>“구름이 생기는 까닭을 글에서 어떻게 찾았니?”</p>
  </div>;
}

type Person = { role: DemoRole; label: string; title: string; gets: string[]; caption: string; preview: React.ReactNode };
/* 어른 독자 순서: 학원 → 선생님 → 학부모 → 학생 */
const people: Person[] = [
  { role: "director", label: "학원", title: "학원 운영실", gets: ["반과 학생 현황을 한 화면에서 봅니다", "상담 기록과 학부모 리포트를 준비합니다", "좌석과 안내 같은 운영 일을 함께 관리합니다"],
    caption: "예시 화면: 학원 운영실의 학원 현황", preview: <DirectorPreview /> },
  { role: "teacher", label: "선생님", title: "선생님 수업실", gets: ["오늘 할 일이 목록으로 정리됩니다", "아이가 표시한 근거와 설명을 읽고 피드백을 남깁니다", "반 리포트로 이번 주 흐름을 확인합니다"],
    caption: "예시 화면: 선생님 수업실의 오늘 할 일", preview: <TeacherPreview /> },
  { role: "parent", label: "학부모", title: "우리 아이의 배움", gets: ["이번 주 배움을 한 줄 요약으로 받습니다", "아이가 실제로 쓴 문장을 그대로 봅니다", "집에서 나눌 질문을 함께 받습니다"],
    caption: "예시 화면: 학부모 화면의 이번 주 요약", preview: <ParentPreview /> },
  { role: "student", label: "학생", title: "나의 배움터", gets: ["오늘 할 수업 하나만 보입니다", "막히면 힌트로 다시 생각합니다", "모은 읽기 기록과 단어장이 쌓입니다"],
    caption: "예시 화면: 학생 홈의 오늘의 읽기와 4주 코스", preview: <CoursePreview /> },
];

export function People({ onEnter }: { onEnter: (role: DemoRole) => void }) {
  const [tab, setTab] = useState<DemoRole>("director");
  const p = people.find(x => x.role === tab) || people[0];
  return <section className="pb-section lp-people" id="people" aria-labelledby="people-title">
    <div className="pb-section__head"><div>
      <h2 id="people-title" tabIndex={-1}>함께하는 사람들</h2>
      <p>같은 배움의 기록을 학원, 선생님, 학부모, 학생이 각자 필요한 모습으로 받습니다. 탭을 고르면 그 공간의 첫 화면을 볼 수 있습니다.</p>
    </div></div>
    <Tabs label="함께하는 사람" idBase="lp-people" value={tab} onChange={v => setTab(v as DemoRole)}
      options={people.map(x => ({ value: x.role, label: x.label }))} />
    <TabPanel idBase="lp-people" value={tab} className="lp-people__panel">
      <div className="lp-people__text">
        <h3>{p.title}</h3>
        <ul className="lp-people__gets">
          {p.gets.map(g => <li key={g}><Check size={20} strokeWidth={3} aria-hidden="true" />{g}</li>)}
        </ul>
        <Button variant="secondary" onClick={() => onEnter(p.role)}>이 공간 둘러보기<ArrowRight size={20} /></Button>
      </div>
      <ScreenPreview key={p.role} description={p.caption} width={720} height={560}>{p.preview}</ScreenPreview>
    </TabPanel>
  </section>;
}
