import React from "react";
import { Building2, CalendarDays, ChartNoAxesColumn, FileCheck2, Users } from "lucide-react";
import type { NavItem } from "../ui";
import { DirectorDemoHub, type DirectorView } from "../components/admin/DirectorDemoHub";
import { NotFound, RoleShell, type Route } from "./shell";

/** 원장 체험 영역: 학원 현황, 반·학생, 리포트, 학습 분석, 상담. */

const nav: NavItem[] = [
  { id: "overview", label: "학원 현황", icon: <Building2 size={22} />, href: "#/director" },
  { id: "classes", label: "반·학생", icon: <Users size={22} />, href: "#/director/classes" },
  { id: "reports", label: "리포트", icon: <FileCheck2 size={22} />, href: "#/director/reports" },
  { id: "analytics", label: "학습 분석", icon: <ChartNoAxesColumn size={22} />, href: "#/director/analytics" },
  { id: "consult", label: "상담", icon: <CalendarDays size={22} />, href: "#/director/consult" },
];
const views: DirectorView[] = ["overview", "classes", "reports", "analytics", "consult"];

export function DirectorArea({ route }: { route: Route }) {
  const { page, query } = route;
  /* 옛 주소(#/director?view=...)도 같은 화면으로 연다. */
  const current = page || query.get("view") || "overview";
  const view = views.find(v => v === current);
  return <RoleShell role="director" items={nav} current={current}>
    {view
      ? <DirectorDemoHub key={`${view}:${query.get("class") || ""}`} view={view} />
      : <NotFound home="director" />}
  </RoleShell>;
}
