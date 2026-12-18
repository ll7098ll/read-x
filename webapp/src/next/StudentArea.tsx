import React from "react";
import { ChartNoAxesColumn, ClipboardCheck, House, LibraryBig, WholeWord } from "lucide-react";
import { Button, Notice, bandOfGrade, type NavItem } from "../ui";
import { masterData } from "../data/lessonCatalog";
import { revisedLessonForSlot } from "../data/corpusReading";
import { resolveActiveGradeAndSlotData } from "../services/firebaseDbService";
import { useCoursewareStore } from "../store/useCoursewareStore";
import { AdaptiveClinicStudio } from "../components/student/AdaptiveClinicStudio";
import { CommonFoundationStudio } from "../components/student/ClinicActivities";
import { CbtMockExamStudio } from "../components/student/CbtMockExamStudio";
import { CorpusReadingStudio } from "../components/student/CorpusReadingStudio";
import { ProgressiveReadingStudio } from "../components/student/ProgressiveReadingStudio";
import { SplitScreenStudio } from "../components/student/SplitScreenStudio";
import { StudentAssessmentHub } from "../components/student/StudentAssessmentHub";
import { NotFound, RoleShell, StudioFrame, demoStudentName, go, useDemoGrade, usePrefs, type Route } from "./shell";
import { StudentHome } from "./StudentHome";
import { useCloudAccount } from "./cloudAccount";
import { ReadingLesson } from "./ReadingLesson";
import { MethodLessonPage } from "./MethodLesson";
import { StudentLibrary, StudentRecord, StudentWords, type LibraryTab, type RecordTab, type WordsTab } from "./StudentPages";
import { GalaxyExpeditionMap } from "../components/student/GalaxyExpeditionMap";
import { OnboardingCatModal } from "../components/student/OnboardingCatModal";

/** 학생 체험 영역: 메뉴가 있는 화면(홈·서재·낱말·평가·기록)과 메뉴 없이 집중하는 수업 화면. */

const nav: NavItem[] = [
  { id: "home", label: "홈", icon: <House size={24} />, href: "#/student" },
  { id: "library", label: "서재", icon: <LibraryBig size={24} />, href: "#/student/library" },
  { id: "words", label: "낱말", icon: <WholeWord size={24} />, href: "#/student/words" },
  { id: "assessment", label: "평가", icon: <ClipboardCheck size={24} />, href: "#/student/assessment" },
  { id: "record", label: "기록", icon: <ChartNoAxesColumn size={24} />, href: "#/student/record" },
];
/* 화면 안 탭의 주소: #/student/<화면>/<탭>. 없는 탭 이름은 첫 탭으로 본다. */
const libraryTabs: LibraryTab[] = ["books", "practice", "lessons", "all"];
const wordsTabs: WordsTab[] = ["met", "saved", "game"];
const recordTabs: RecordTab[] = ["reads", "feedback", "drafts"];
const tabOf = <T extends string>(tabs: T[], sub: string) => (tabs.includes(sub as T) ? sub as T : tabs[0]);
/* 옛 주소가 가리키던 화면: ?view=...는 옛 배움터의 탭, ?activity=...는 옛 배움터가 띄우던 활동 창이다. */
const oldViews: Record<string, [string, string]> = {
  today: ["home", ""], practice: ["library", "practice"], curriculum: ["library", "all"], records: ["record", "feedback"], vocab: ["words", "saved"],
};
const oldActivities: Record<string, [string, string]> = { duel: ["words", "game"], galaxy: ["library", "map"], diagnostic: ["assessment", "start"] };
function menuScreen({ page, args, query }: Route): [string, string] {
  if (page === "cbt_exam") return ["assessment", ""];
  if (page === "assessment") return ["assessment", args[0] || ""];
  return oldActivities[query.get("activity") || ""] || oldViews[query.get("view") || ""] || [page === "portal" ? "home" : page || "home", args[0] || ""];
}
const exit = () => useCoursewareStore.getState().setStudentMode("portal");
const toPractice = () => go("student/library/practice");

export function StudentArea({ route }: { route: Route }) {
  const { page, args, query } = route;
  const [grade] = useDemoGrade();
  const account = useCloudAccount();
  const [prefs, update] = usePrefs();
  const { activeGradeIdx, activeSlotId, customSlotsById, dynamicSubskillScores } = useCoursewareStore();
  const { activeGradeData, gradeSlots16, gradeCommon6, activeCommonSlot, resolutionError } =
    resolveActiveGradeAndSlotData(masterData, activeGradeIdx, activeSlotId, customSlotsById, dynamicSubskillScores);
  const band = bandOfGrade(grade);

  if (page === "read" && args[0])
    return <ReadingLesson lessonId={args[0]} scale={prefs.scale} onScale={scale => update({ scale })} onExit={() => go("student")} />;
  if (page === "progressive")
    return <StudioFrame band={band} title="읽는 방법 연습" onExit={exit}><ProgressiveReadingStudio /></StudioFrame>;
  if (page === "journey")
    // 뒤에 붙은 것이 방법 수업 번호가 아니면(옛 주소의 수업 번호 등) 마지막으로 하던 수업을 연다.
    return <MethodLessonPage grade={grade} lessonId={args[0]} choosing={query.get("choose") === "1"} scale={prefs.scale} onScale={scale => update({ scale })} onExit={exit} />;
  if (["clinic", "studio", "common"].includes(page)) {
    const revised = !customSlotsById[activeGradeData.slot_id] ? revisedLessonForSlot(activeGradeData.slot_id) : undefined;
    return <StudioFrame band={band} title={page === "clinic" ? "맞춤 보충 연습" : page === "common" ? "기초 연습" : "읽기 수업"} onExit={exit}>
      {resolutionError
        ? <Notice tone="danger" title="수업을 열 수 없어요" action={<Button variant="secondary" onClick={exit}>학습 목록으로</Button>}>{resolutionError}</Notice>
        : activeCommonSlot ? <CommonFoundationStudio key={activeCommonSlot.code} data={activeCommonSlot} />
          : page === "clinic" ? <AdaptiveClinicStudio key={activeGradeData.slot_id} gradeData={activeGradeData} />
            : revised ? <CorpusReadingStudio key={revised.id} lesson={revised} />
              : <SplitScreenStudio key={activeGradeData.slot_id} gradeData={activeGradeData} />}
    </StudioFrame>;
  }

  const [current, sub] = menuScreen(route);
  return <RoleShell role="student" items={nav} current={current}>
    {current === "home" ? <StudentHome grade={grade} name={account?.name || demoStudentName} />
      : current === "library" ? (sub === "map"
        ? <GalaxyExpeditionMap onClose={toPractice} />
        : <StudentLibrary key={`${grade}-${sub}`} grade={grade} tab={tabOf(libraryTabs, sub)} slots={gradeSlots16} commons={gradeCommon6} />)
        : current === "words" ? <StudentWords grade={grade} tab={tabOf(wordsTabs, sub)} autoStart={query.get("activity") === "duel"} />
          : current === "record" ? <StudentRecord grade={grade} tab={tabOf(recordTabs, sub)} />
            : current === "assessment" ? (sub === "start"
              ? <OnboardingCatModal key={grade} gradeData={activeGradeData} onClose={toPractice} />
              : grade >= 5
                ? <StudentAssessmentHub key={window.location.hash} />
                : <CbtMockExamStudio gradeData={activeGradeData} gradeSlots16={gradeSlots16} />)
              : <NotFound home="student" />}
  </RoleShell>;
}
