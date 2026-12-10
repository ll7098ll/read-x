import React, { useEffect, useLayoutEffect, useState } from "react";
import { flushSync } from "react-dom";
import { Busy } from "./ui";
import { ArtDefs } from "./ui/art";
import { findLesson } from "./data/lessonCatalog";
import { ExamPortal } from "./components/exam/ExamPortal";
import { firebaseMode } from "./services/appMode";
import { readDemoOption } from "./services/demoView";
import { examDemo } from "./services/examApi";
import { readExamRoute } from "./services/examNavigation";
import { useCoursewareStore } from "./store/useCoursewareStore";
import { useDemoAcademy } from "./store/useDemoAcademy";
import { useStudentAssessment } from "./store/useStudentAssessment";
import type { RoleType, StudentModeType } from "./types/courseware";
import { AdminArea } from "./next/AdminArea";
import { DirectorArea } from "./next/DirectorArea";
import { ParentArea } from "./next/ParentArea";
import { DesignGuide, Features, Landing, Legal } from "./next/PublicPages";
import { StudentArea } from "./next/StudentArea";
import { TeacherArea } from "./next/TeacherArea";
import { useRoute } from "./next/shell";

/**
 * Read X의 진입점. 주소(#/...)가 어떤 화면을 보여 줄지 정한다.
 * - 공개 화면: #/, #/features, #/brand, #/legal
 * - 계정 화면: examNavigation이 정한 주소(#/exams, #/<역할>/exams|classes|manage|account|home|notifications|review)
 * - 체험 화면: #/student, #/teacher, #/parent, #/director, #/admin
 */

const demoRoles = ["student", "parent", "teacher", "director", "admin"];
/* 수업 하나를 여는 주소. 뒤에 수업 번호가 붙는다. */
const slotModes = ["studio", "clinic", "common", "cbt_exam"];
const plainModes = ["progressive", "journey", "assessment"];
// 이 안내문은 로컬 계정 서버가 게시한 것을 불러오므로 서버가 없는 체험판에서는 열지 않는다.
// Firebase 빌드의 #/legal은 FirebaseAuthGate가 자체 문서 화면(next/CloudLegal)으로 연다.
const atLegalNotice = () => !examDemo && !firebaseMode && window.location.hash === "#/legal";
const routeOf = (hash: string) => {
  const [role = "", page = "", id = ""] = hash.replace(/^#\/?/, "").split("?")[0].split("/");
  return { role, page, id };
};

/**
 * 주소와 기존 저장소(useCoursewareStore)를 서로 맞춘다. 기존 화면은 저장소의 역할·모드·수업 번호를 바꿔 이동하므로
 * 그 변화를 주소로 옮기고, 주소로 들어온 경우에는 저장소를 주소에 맞춘다. 화면 이동일 뿐 계정 권한과는 관계없다.
 */
function useDemoNavigation() {
  useEffect(() => {
    let restoring = false;
    const restore = () => {
      const hash = window.location.hash;
      if (readExamRoute(hash).active) return;
      const { role, page, id: encodedId } = routeOf(hash);
      if (!demoRoles.includes(role)) return;
      restoring = true;
      const s = useCoursewareStore.getState();
      if (role === "student") {
        if (slotModes.includes(page)) {
          let id = "";
          try { id = decodeURIComponent(encodedId || ""); } catch { /* 잘못된 주소는 홈으로 */ }
          const lesson = id ? findLesson(id) : null;
          if (lesson) s.selectGradeAndSlot(lesson.grade_num, id, page as StudentModeType);
          else { s.setStudentMode("portal"); window.history.replaceState(null, "", "#/student"); window.dispatchEvent(new HashChangeEvent("hashchange")); }
        } else if (plainModes.includes(page)) {
          if (page === "assessment") useStudentAssessment.getState().setView(readDemoOption("view", ["overview", "exams", "report", "goals", "history"] as const, "overview"));
          s.setStudentMode(page as StudentModeType);
        } else s.setStudentMode("portal");
      }
      s.setActiveRole(role as RoleType);
      restoring = false;
    };
    restore();
    const unsubscribe = useCoursewareStore.subscribe((s, prev) => {
      if (restoring || atLegalNotice() || readExamRoute(window.location.hash).active ||
        (s.activeRole === prev.activeRole && s.studentMode === prev.studentMode && s.activeSlotId === prev.activeSlotId)) return;
      const now = routeOf(window.location.hash);
      let hash: string;
      if (s.activeRole === "student") {
        if (s.studentMode === "portal") {
          // 홈·서재·낱말·기록처럼 메뉴가 있는 화면에 이미 있으면 그대로 둔다.
          if (now.role === "student" && ![...slotModes, ...plainModes].includes(now.page) && s.activeRole === prev.activeRole && s.studentMode === prev.studentMode) return;
          hash = "#/student";
        } else hash = `#/student/${s.studentMode}${s.activeSlotId ? `/${encodeURIComponent(s.activeSlotId)}` : ""}`;
      } else if (s.activeRole === "landing") hash = "#/";
      else if (s.activeRole === "teacher" && prev.activeRole !== "teacher" && useDemoAcademy.getState().teacherView === "review") hash = "#/teacher/responses";
      else {
        if (now.role === s.activeRole) return;
        hash = `#/${s.activeRole}`;
      }
      if (window.location.hash !== hash) {
        window.history.pushState(null, "", hash);
        window.dispatchEvent(new HashChangeEvent("hashchange"));
      }
      document.getElementById("main-content")?.scrollTo?.({ top: 0 });
      window.scrollTo({ top: 0, behavior: "instant" as ScrollBehavior });
    });
    window.addEventListener("popstate", restore);
    window.addEventListener("hashchange", restore);
    return () => {
      unsubscribe();
      window.removeEventListener("popstate", restore);
      window.removeEventListener("hashchange", restore);
    };
  }, []);
}

export const App: React.FC = () => {
  const route = useRoute();
  const hash = window.location.hash;
  const examRoute = readExamRoute(hash);
  const legalRoute = atLegalNotice();
  const [accountPageSuspended, setAccountPageSuspended] = useState(false);
  useLayoutEffect(() => {
    if (examDemo || !examRoute.active) return;
    let suspended = false;
    const suspend = () => {
      if (suspended) return;
      suspended = true;
      // Remove private screens and open dialogs before the browser can retain this document.
      flushSync(() => setAccountPageSuspended(true));
    };
    const resume = (event: PageTransitionEvent) => {
      if (!suspended && !event.persisted) return;
      suspend();
      // A new document checks the current session and permissions before rendering any account data.
      window.location.reload();
    };
    window.addEventListener("pagehide", suspend);
    window.addEventListener("pageshow", resume);
    return () => {
      window.removeEventListener("pagehide", suspend);
      window.removeEventListener("pageshow", resume);
    };
  }, [examRoute.active]);
  useDemoNavigation();
  // 다른 화면으로 옮기면 맨 위에서 시작한다. 같은 화면 안에서 보기만 바꾸는 주소(?view=)는 그대로 둔다.
  const screenPath = hash.split("?")[0];
  useEffect(() => {
    document.getElementById("main-content")?.scrollTo?.({ top: 0 });
    window.scrollTo?.({ top: 0, behavior: "instant" as ScrollBehavior });
  }, [screenPath]);

  if (accountPageSuspended) return <main id="main-content"><Busy label="계정 화면을 다시 열고 있습니다." /></main>;
  let screen: React.ReactNode;
  if (legalRoute) screen = <Legal />;
  else if (hash.startsWith("#/features")) screen = <Features />;
  else if (hash.startsWith("#/brand")) screen = <DesignGuide />;
  else if (examRoute.active) screen = <ExamPortal key={examRoute.role || "student"} requestedRole={examRoute.role} />;
  else if (route.role === "student") screen = <StudentArea route={route} />;
  else if (route.role === "teacher") screen = <TeacherArea route={route} />;
  else if (route.role === "parent") screen = <ParentArea route={route} />;
  else if (route.role === "director") screen = <DirectorArea route={route} />;
  else if (route.role === "admin") screen = <AdminArea route={route} />;
  else screen = <Landing />;
  return <>
    <a className="ui-skip" href="#main-content" onClick={e => { e.preventDefault(); document.getElementById("main-content")?.focus(); }}>본문으로 건너뛰기</a>
    <ArtDefs />
    {screen}
  </>;
};
export default App;
