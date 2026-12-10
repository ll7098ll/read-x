import React, { useEffect, useState } from "react";
import { BookOpenText, ClipboardCheck, Bell, House, Info, LayoutGrid, LogOut, MessageSquareText, Settings, X } from "lucide-react";
import { AppShell, Button, Chip, EmptyState, FocusShell, IconButton, Segmented, bandOfGrade, type NavItem } from "../ui";
import { SceneShelf } from "../ui/art";
import { examDemo } from "../services/examApi";
import { examPath, homePath, isHomeRoute, isLearningRoute, isManagementRoute, isNotificationsRoute, learningHomePath, learningPath, managementPath, notificationPath, teacherReviewPath } from "../services/examNavigation";
import { useCoursewareStore } from "../store/useCoursewareStore";
import { useReadingWorkspace } from "../store/useReadingWorkspace";
import type { ExamRole, ExamUser } from "../types/exam";
import "./shell.css";

/** 모든 역할이 함께 쓰는 틀과 주소 도구. 화면 영역은 이 파일의 틀 안에 자기 메뉴와 화면을 넣는다. */

export const go = (path: string) => { window.location.hash = `#/${path.replace(/^#?\/?/, "")}`; };

export type Route = { role: string; page: string; args: string[]; query: URLSearchParams };
function readRoute(): Route {
  const [path, search = ""] = (typeof window === "undefined" ? "" : window.location?.hash || "").replace(/^#\/?/, "").split("?");
  const [role = "", page = "", ...args] = path.split("/").filter(Boolean).map(part => { try { return decodeURIComponent(part); } catch { return part; } });
  return { role, page, args, query: new URLSearchParams(search) };
}
/** 지금 주소. `#/teacher/class?view=x` → { role: "teacher", page: "class", args: [], query }. */
export function useRoute(): Route {
  const [route, setRoute] = useState(readRoute);
  useEffect(() => {
    const onChange = () => setRoute(readRoute());
    window.addEventListener("hashchange", onChange);
    window.addEventListener("popstate", onChange);
    return () => { window.removeEventListener("hashchange", onChange); window.removeEventListener("popstate", onChange); };
  }, []);
  return route;
}

/* 지문 글자 크기처럼 이 기기에만 두는 화면 설정. */
type Prefs = { scale: 0 | 1 | 2 };
const PREFS_KEY = "readx_next_prefs";
function loadPrefs(): Prefs {
  try {
    const saved = JSON.parse(localStorage.getItem(PREFS_KEY) || "{}");
    return { scale: [0, 1, 2].includes(saved.scale) ? saved.scale : 0 };
  } catch { return { scale: 0 }; }
}
export function usePrefs() {
  const [prefs, setPrefs] = useState(loadPrefs);
  const update = (next: Partial<Prefs>) => setPrefs(p => {
    const merged = { ...p, ...next };
    try { localStorage.setItem(PREFS_KEY, JSON.stringify(merged)); } catch { /* 저장하지 못해도 화면은 그대로 쓴다 */ }
    return merged;
  });
  return [prefs, update] as const;
}

/** 체험 화면에서 쓰는 학년. 기존 저장 칸(activeGradeIdx)을 그대로 쓴다. */
export function useDemoGrade() {
  const idx = useCoursewareStore(s => s.activeGradeIdx);
  const setIdx = useCoursewareStore(s => s.setActiveGradeIdx);
  const setGrade = (grade: number) => {
    setIdx(grade - 1);
    useReadingWorkspace.getState().save("progressive-preferences", "grade", grade);
  };
  return [idx + 1, setGrade] as const;
}

export const demoNoticeText = examDemo
  ? "이 사이트는 가상 자료로 체험합니다. 실명·연락처·실제 학생 기록을 입력하지 마세요. 입력한 체험 기록은 이 브라우저에 남을 수 있습니다. 실제 학원 계정과 연결되지 않습니다."
  : "이 화면의 학생·학원 명단과 운영 현황은 예시입니다. 실제 읽기 수업과 모의고사는 학원 계정으로 로그인하여 이용해 주세요.";

/** 체험 화면 맨 위의 한 줄 안내. 눌러서 전체 안내를 편다. */
export function DemoBanner() {
  return <details className="sh-demo no-print">
    <summary><Info size={16} aria-hidden="true" /><b>체험 공간</b><span>가상 자료로 둘러보는 화면이에요. 실명과 실제 기록은 입력하지 마세요.</span><em>자세히</em></summary>
    <p>{demoNoticeText}</p>
  </details>;
}

export function NotFound({ home }: { home: string }) {
  return <EmptyState art={<SceneShelf />} title="이 화면을 찾지 못했어요"
    action={<Button variant="soft" onClick={() => go(home)}>처음 화면으로</Button>}>
    주소가 바뀌었거나 없는 화면이에요.
  </EmptyState>;
}

export type DemoRole = "student" | "teacher" | "parent" | "director" | "admin";
const demoRoles: { role: DemoRole; label: string; name: string; sub: string }[] = [
  { role: "student", label: "학생", name: "김하늘", sub: "체험 학생" },
  { role: "teacher", label: "선생님", name: "김서현", sub: "선생님 체험" },
  { role: "parent", label: "학부모", name: "보호자", sub: "학부모 체험" },
  { role: "director", label: "원장", name: "원장", sub: "학원 운영 체험" },
  { role: "admin", label: "콘텐츠", name: "콘텐츠", sub: "자료 관리 체험" },
];
export const demoStudentName = "하늘";

/** 체험 화면의 틀. 영역마다 자기 메뉴(items)와 지금 화면(current)을 넘긴다. */
export function RoleShell({ role, items, current, onNavigate, children }: {
  role: DemoRole; items: NavItem[]; current: string; onNavigate?: (id: string) => void; children: React.ReactNode;
}) {
  const [grade, setGrade] = useDemoGrade();
  const me = demoRoles.find(r => r.role === role)!;
  const withExam = role === "student" || role === "teacher" || role === "parent";
  return <AppShell tone={role === "student" ? "student" : "adult"} band={role === "student" ? bandOfGrade(grade) : undefined}
    items={items} current={current} onNavigate={onNavigate} home="#/"
    profile={{ name: me.name, sub: role === "student" ? `${grade}학년 체험` : me.sub }}
    banner={<DemoBanner />}
    menu={<>
      <p className="ui-pop__label">화면 바꾸기</p>
      <ul className="sh-roles">
        {demoRoles.map(r => <li key={r.role}><a href={`#/${r.role}`} aria-current={r.role === role ? "page" : undefined}>{r.label}</a></li>)}
      </ul>
      {role === "student" && <>
        <p className="ui-pop__label">학년</p>
        <Segmented label="학년" value={String(grade)} onChange={v => setGrade(Number(v))}
          options={[1, 2, 3, 4, 5, 6].map(g => ({ value: String(g), label: String(g) }))} />
      </>}
      <ul className="sh-links">
        {withExam && <li><a href={examPath(role as ExamRole)}><ClipboardCheck size={18} aria-hidden="true" />문해력 모의고사</a></li>}
        <li><a href="#/features"><LayoutGrid size={18} aria-hidden="true" />전체 기능</a></li>
        <li><a href="#/"><House size={18} aria-hidden="true" />Read X 첫 화면</a></li>
      </ul>
      <p className="sh-note">체험 기록은 이 기기에만 저장돼요.</p>
    </>}>
    {children}
  </AppShell>;
}

const roleNames: Record<ExamRole, string> = { student: "나의 배움터", teacher: "선생님 수업실", parent: "우리 아이의 배움" };

/**
 * 계정 화면(모의고사, 수업, 알림, 운영)의 틀. 메뉴의 주소는 examNavigation의 규칙을 그대로 쓴다.
 * 로그인한 계정의 역할이 주소보다 우선한다는 기존 규칙은 ExamPortal이 지킨다. 여기서는 그리기만 한다.
 */
export function AccountShell({ user, role, demo, busy, onLogout, onOverview, children }: {
  user: ExamUser | null; role: ExamRole | null; demo?: boolean; busy: boolean;
  onLogout?: () => void; onOverview: () => void; children: React.ReactNode;
}) {
  useRoute(); // 주소가 바뀌면 지금 메뉴 표시를 다시 계산한다
  const hash = typeof window === "undefined" ? "" : window.location?.hash || "";
  const as: ExamRole = user?.role || role || "student";
  const signedIn = !!user && !demo;
  const current = isHomeRoute(hash) ? "home" : isLearningRoute(hash) ? "classes" : isManagementRoute(hash) ? "manage"
    : isNotificationsRoute(hash) ? "notifications" : hash === teacherReviewPath ? "review" : "exams";
  const items: NavItem[] = [
    ...(signedIn ? [{ id: "home", label: "학습 현황", icon: <House size={22} />, href: homePath(as) }] : []),
    { id: "classes", label: as === "teacher" ? "수업과 기록" : as === "parent" ? "배움 기록" : "읽기 학습", icon: <BookOpenText size={22} />, href: demo ? learningHomePath(as) : learningPath(as) },
    { id: "exams", label: "모의고사", icon: <ClipboardCheck size={22} /> },
    ...(signedIn && as !== "teacher" ? [{ id: "notifications", label: "알림", icon: <Bell size={22} />, href: notificationPath(as) }] : []),
    ...(signedIn && as === "teacher" ? [{ id: "review", label: "검토할 기록", icon: <MessageSquareText size={22} />, href: teacherReviewPath }] : []),
    ...(signedIn ? [{ id: "manage", label: as === "teacher" ? (user!.isOwner ? "학원 운영" : "반 운영") : "계정 설정", icon: <Settings size={22} />, href: managementPath(as) }] : []),
  ];
  return <AppShell tone={as === "student" ? "student" : "adult"} items={items} current={current}
    onNavigate={id => { if (id === "exams" && !busy) onOverview(); }}
    home={signedIn ? homePath(as) : "#/"}
    profile={{ name: demo ? "체험" : user?.name || "Read X", sub: roleNames[as] }}
    banner={signedIn && onLogout ? <div className="sh-account no-print">
      <p><b>{user!.name}</b>{user!.className && <span>{user!.className}</span>}</p>
      <Button variant="ghost" disabled={busy} onClick={onLogout}><LogOut size={18} aria-hidden="true" />로그아웃</Button>
    </div> : undefined}
    menu={<>
      <p className="ui-pop__label">{roleNames[as]}</p>
      {demo ? <>
        <Chip tone="sample">계정 없이 체험</Chip>
        <ul className="sh-roles" aria-label="모의고사 체험 역할">
          {(["student", "teacher", "parent"] as ExamRole[]).map(r => <li key={r}><a href={examPath(r)} aria-current={as === r ? "page" : undefined}>{r === "student" ? "학생" : r === "teacher" ? "교사" : "학부모"}</a></li>)}
        </ul>
      </> : user && <p className="sh-me"><b>{user.name}</b>{user.className && <span>{user.className}</span>}</p>}
      <ul className="sh-links">
        <li><a href="#/features"><LayoutGrid size={18} aria-hidden="true" />전체 기능</a></li>
        {!examDemo && <li><a href="#/legal"><Info size={18} aria-hidden="true" />개인정보 처리방침·이용조건</a></li>}
        {!signedIn && <li><a href="#/"><House size={18} aria-hidden="true" />Read X 첫 화면</a></li>}
      </ul>
      {signedIn && onLogout && <Button variant="secondary" block disabled={busy} onClick={onLogout}><LogOut size={18} aria-hidden="true" />로그아웃</Button>}
    </>}>
    {children}
  </AppShell>;
}

/** 메뉴 없이 한 가지 활동에 집중하는 화면의 틀: 나가기, 제목, 오른쪽 도구. 본문은 세로로 스크롤된다. */
export function StudioFrame({ title, onExit, exitLabel = "나가기", right, band, children }: {
  title: string; onExit: () => void; exitLabel?: string; right?: React.ReactNode; band?: "12" | "34" | "56"; children: React.ReactNode;
}) {
  return <FocusShell band={band}
    left={<><IconButton label={exitLabel} onClick={onExit}><X size={22} /></IconButton><span className="ui-focus__title">{title}</span></>}
    right={right}>
    <div className="sh-studio"><div className="ui-page">{children}</div></div>
  </FocusShell>;
}
