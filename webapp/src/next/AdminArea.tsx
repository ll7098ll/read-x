import React, { useMemo, useState } from "react";
import { Armchair, ChevronRight, FilePenLine, LayoutDashboard, LibraryBig, MessageSquareQuote } from "lucide-react";
import { Card, Notice, PageHeader, SampleMark, Stat, type NavItem } from "../ui";
import { buildContentLibrary } from "../data/contentLibrary";
import { masterData } from "../data/lessonCatalog";
import { AcademySeatBillingCard } from "../components/admin/AcademySeatBillingCard";
import { BrandedCounselingReportModal } from "../components/admin/BrandedCounselingReportModal";
import { ItemBankAdminStudio } from "../components/admin/ItemBankAdminStudio";
import { ThinkingLessonWorkbench } from "../components/admin/ThinkingLessonWorkbench";
import { CurriculumLibrary } from "../components/common/CurriculumLibrary";
import { JourneyContentStatus } from "../components/common/LearningEvidenceReport";
import { useCoursewareStore } from "../store/useCoursewareStore";
import { NotFound, RoleShell, type Route } from "./shell";
import "./admin.css";

/** 콘텐츠 관리 체험 영역. 자료 현황, 교과 글 자료실, 문항 편집, 생각 시범 편집, 좌석 관리(예시). */

const nav: NavItem[] = [
  { id: "overview", label: "콘텐츠 현황", icon: <LayoutDashboard size={22} />, href: "#/admin" },
  { id: "curriculum", label: "교육과정·글", icon: <LibraryBig size={22} />, href: "#/admin/curriculum" },
  { id: "items", label: "문항 편집", icon: <FilePenLine size={22} />, href: "#/admin/items" },
  { id: "script", label: "생각 시범", icon: <MessageSquareQuote size={22} />, href: "#/admin/script" },
  { id: "billing", label: "좌석 관리", icon: <Armchair size={22} />, href: "#/admin/billing" },
];
/* 옛 주소(#/admin?view=...)가 가리키던 화면 */
const legacyViews: Record<string, string> = { item_bank: "items", seat_billing: "billing" };

const pages = [
  { href: "#/admin/curriculum", icon: <LibraryBig size={24} />, title: "교육과정·글", text: "학년과 교과로 글을 찾고 수준별 분량을 살펴요." },
  { href: "#/admin/items", icon: <FilePenLine size={24} />, title: "문항 편집", text: "수업 자료를 살펴보고 지문과 문항을 고쳐요." },
  { href: "#/admin/script", icon: <MessageSquareQuote size={24} />, title: "생각 시범", text: "생각 과정 수업의 시범 대본을 다듬고 미리 봐요." },
  { href: "#/admin/billing", icon: <Armchair size={24} />, title: "좌석 관리", text: "학원 좌석과 원생 명단 예시를 살펴요." },
];

function AdminOverview() {
  const library = useMemo(() => buildContentLibrary(masterData), []);
  const edited = useCoursewareStore(s => Object.keys(s.customSlotsById).length);
  const lessons = masterData.expository_slots_96 || [];
  const basics = masterData.common_slots_36 || [];
  return <>
    <PageHeader title="콘텐츠 현황" sub="수업에 쓰는 글과 문항이 얼마나 준비됐는지 살펴요." />
    <div className="ui-stats">
      <Stat value={`${lessons.length + basics.length}개`} label="등록 자료" hint={`설명문 수업 ${lessons.length} · 기초 다지기 ${basics.length}`} />
      <Stat value={`${lessons.reduce((n, s) => n + (s.real_csat_test?.questions?.length || 0), 0)}개`} label="객관식 문항" />
      <Stat value={`${library.goals.length}개`} label="세부목표" />
      <Stat value={`${library.concepts.length}개`} label="개념 후보" />
      <Stat value={`${edited}개`} label="이 기기에서 고친 수업" tone={edited ? "warn" : undefined} />
    </div>
    <Card className="am-summary" title="세부목표와 교과 개념으로 연결하는 지문 자료실">
      <div>
        <p className="am-summary__lead">{library.goals.length}개 세부목표 · {library.concepts.length}개 개념 후보 · {library.passages.length}개 기존 지문</p>
        <p>하나의 목표에 여러 소재와 난도의 지문을 연결합니다.</p>
      </div>
      <Notice tone="warn">현재 목록은 기존 자료에서 가져온 후보이며, 2022 개정 교육과정 전체 목록이 아닙니다. 공식 성취기준·출처·내용 검수가 필요합니다.</Notice>
    </Card>
    <JourneyContentStatus />
    <nav className="am-links" aria-label="콘텐츠 관리 화면">
      {pages.map(page => <a key={page.href} className="am-link" href={page.href}>
        <span className="am-link__icon" aria-hidden="true">{page.icon}</span>
        <span className="am-link__text"><b>{page.title}</b><small>{page.text}</small></span>
        <ChevronRight size={20} aria-hidden="true" />
      </a>)}
    </nav>
  </>;
}

function AdminBilling() {
  const [report, setReport] = useState(false);
  return <>
    <PageHeader title="좌석 관리" sub="학원이 계약한 좌석과 원생 명단을 살펴보는 화면이에요." aside={<SampleMark />} />
    <AcademySeatBillingCard data={masterData} onOpenReportModal={() => setReport(true)} />
    {report && <BrandedCounselingReportModal data={masterData} onClose={() => setReport(false)} />}
  </>;
}

export function AdminArea({ route }: { route: Route }) {
  const current = route.page || legacyViews[route.query.get("view") || ""] || "overview";
  return <RoleShell role="admin" items={nav} current={current}>
    {current === "overview" ? <AdminOverview />
      : current === "curriculum" ? <CurriculumLibrary pageTitle="교육과정·글" />
        : current === "items" ? <ItemBankAdminStudio data={masterData} />
          : current === "script" ? <><PageHeader title="생각 시범" sub="학생에게 보여 줄 선생님의 생각 시범 대본을 다듬어요." /><ThinkingLessonWorkbench /></>
            : current === "billing" ? <AdminBilling /> : <NotFound home="admin" />}
  </RoleShell>;
}
