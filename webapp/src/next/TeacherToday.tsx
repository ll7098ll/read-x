import React from "react";
import { ArrowRight, ChartNoAxesColumn, ClipboardCheck, ClipboardList } from "lucide-react";
import { Card, PageHeader, SampleMark } from "../ui";
import { DEMO_DATE, demoAcademy } from "../data/demoAcademy";
import { examPath } from "../services/examNavigation";
import { TeacherDemoOverview } from "../components/common/AcademyDemo";
import { JourneyEntryCard } from "../components/common/LearningEvidenceReport";
import { PracticeOverview } from "../components/common/ThinkingPortfolio";
import { go } from "./shell";
import "./teacher.css";

/* 가상 학원 화면(TeacherDemoOverview)이 부르는 옛 묶음 이름을 새 주소로 옮긴다. */
const tabTargets: Record<string, string> = { review: "teacher/responses/class", library: "teacher/assign", class: "teacher/class", reports: "teacher/reports", curriculum: "teacher/library/curriculum" };

/** 교사 홈: 이 브라우저의 실제 기록에서 검토할 것을 먼저, 그 아래에 예시 반의 오늘 수업을 보여 준다. */
export function TeacherToday() {
  return <>
    <PageHeader title="오늘 할 일" sub={`${DEMO_DATE} 기준 · ${demoAcademy.name} ${demoAcademy.branch}`}
      aside={<p className="tt-sample"><SampleMark />반과 학생은 실제 기록이 아닌 예시 자료예요.</p>} />

    <PracticeOverview onReview={() => go("teacher/responses/mine")} />

    <TeacherDemoOverview onTab={tab => go(tabTargets[tab] || "teacher")} />

    <Card title="이어서 할 일">
      <ul className="tt-links">
        <li><a href="#/teacher/reports"><ChartNoAxesColumn size={20} aria-hidden="true" /><span><b>기간별 학습 리포트</b><small>예시 반의 제출·근거·설명 점수를 기간별로 봐요.</small></span><ArrowRight size={18} aria-hidden="true" /></a></li>
        <li><a href="#/teacher/assign"><ClipboardList size={20} aria-hidden="true" /><span><b>과제 내기</b><small>글을 골라 이 기기의 학생 체험 과제함에 넣어요.</small></span><ArrowRight size={18} aria-hidden="true" /></a></li>
        <li><a href={examPath("teacher")}><ClipboardCheck size={20} aria-hidden="true" /><span><b>모의고사 운영</b><small>회차를 배정하고 문항별 응답을 살펴봐요.</small></span><ArrowRight size={18} aria-hidden="true" /></a></li>
      </ul>
    </Card>

    <JourneyEntryCard />
  </>;
}
