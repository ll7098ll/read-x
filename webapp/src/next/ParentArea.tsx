import React from "react";
import { ChartNoAxesColumn, HeartHandshake, MessageCircle, PenLine } from "lucide-react";
import type { NavItem } from "../ui";
import { masterData } from "../data/lessonCatalog";
import { resolveActiveGradeAndSlotData } from "../services/firebaseDbService";
import { useCoursewareStore } from "../store/useCoursewareStore";
import { ParentJourneyHub } from "../components/parent/ParentJourneyHub";
import type { ParentView } from "../components/parent/ParentDemoDashboard";
import { NotFound, RoleShell, type Route } from "./shell";

/** 학부모 체험 영역: 이번 주, 생각 기록, 리포트, 대화. */

const nav: NavItem[] = [
  { id: "summary", label: "이번 주", icon: <HeartHandshake size={22} />, href: "#/parent" },
  { id: "notes", label: "생각 기록", icon: <PenLine size={22} />, href: "#/parent/notes" },
  { id: "report", label: "리포트", icon: <ChartNoAxesColumn size={22} />, href: "#/parent/report" },
  { id: "talk", label: "대화", icon: <MessageCircle size={22} />, href: "#/parent/talk" },
];
const views: ParentView[] = ["summary", "notes", "report", "talk"];
/* 옛 주소(#/parent?view=...)가 가리키던 화면 */
const legacyViews: Record<string, ParentView> = { summary: "summary", notes: "notes", conversation: "talk" };

export function ParentArea({ route }: { route: Route }) {
  const { page, query } = route;
  const { activeGradeIdx, activeSlotId, customSlotsById, dynamicSubskillScores } = useCoursewareStore();
  const { activeGradeData } = resolveActiveGradeAndSlotData(masterData, activeGradeIdx, activeSlotId, customSlotsById, dynamicSubskillScores);
  const current = page || legacyViews[query.get("view") || ""] || "summary";
  const view = views.find(v => v === current);
  return <RoleShell role="parent" items={nav} current={current}>
    {view
      ? <ParentJourneyHub key={view} view={view} gradeData={activeGradeData} subskillMeta={masterData.subskill_16_meta} />
      : <NotFound home="parent" />}
  </RoleShell>;
}
