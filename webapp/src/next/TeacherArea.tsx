import React from "react";
import { BookOpenText, ClipboardList, LayoutDashboard, MessageSquareText, Users } from "lucide-react";
import type { NavItem } from "../ui";
import { useThinkingPending } from "../components/common/ThinkingPortfolio";
import { NotFound, RoleShell, type Route } from "./shell";
import { TeacherToday } from "./TeacherToday";
import { TeacherAssign, TeacherClass, TeacherLibrary, TeacherReports, TeacherReview } from "./TeacherPages";

/**
 * 선생님 체험 영역.
 * 오늘 #/teacher · 반·학생 #/teacher/class[/학생] (리포트 #/teacher/reports) · 과제 #/teacher/assign[/new/글]
 * · 검토 #/teacher/responses[/mine|/class] · 글 서재 #/teacher/library[/curriculum]
 */

const nav = (pending: number): NavItem[] => [
  { id: "today", label: "오늘", icon: <LayoutDashboard size={22} />, href: "#/teacher" },
  { id: "class", label: "반·학생", icon: <Users size={22} />, href: "#/teacher/class" },
  { id: "assign", label: "과제", icon: <ClipboardList size={22} />, href: "#/teacher/assign" },
  { id: "responses", label: "검토", icon: <MessageSquareText size={22} />, href: "#/teacher/responses", badge: pending || undefined },
  { id: "library", label: "글 서재", icon: <BookOpenText size={22} />, href: "#/teacher/library" },
];
/* 옛 주소(#/teacher?view=...)가 가리키던 화면 */
const legacyViews: Record<string, string> = { today: "today", library: "assign", review: "responses", reports: "reports", class: "class", curriculum: "curriculum" };

export function TeacherArea({ route }: { route: Route }) {
  const { page, args, query } = route;
  // 메뉴의 숫자는 이 브라우저에 남은 실제 기록 가운데 검토 전인 것만 센다.
  const pending = useThinkingPending();
  const legacy = page ? "" : legacyViews[query.get("view") || ""] || "today";
  const current = page || (legacy === "curriculum" ? "library" : legacy);
  const sub = page ? args[0] : legacy === "curriculum" ? "curriculum" : undefined;
  return <RoleShell role="teacher" items={nav(pending)} current={current === "reports" ? "class" : current}>
    {current === "today" ? <TeacherToday />
      : current === "class" ? <TeacherClass studentId={sub} />
        : current === "reports" ? <TeacherReports />
          : current === "assign" ? <TeacherAssign presetLessonId={args[0] === "new" && args[1] ? args[1] : undefined} />
            : current === "responses" ? <TeacherReview tab={sub} />
              : current === "library" ? <TeacherLibrary view={sub} /> : <NotFound home="teacher" />}
  </RoleShell>;
}
