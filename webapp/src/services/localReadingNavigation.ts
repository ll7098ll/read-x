import type { ProgressiveLesson } from "../data/progressiveReading";
import { readingLevels, type ReadingLevel } from "../data/readingPolicy";
import { useCoursewareStore } from "../store/useCoursewareStore";
import { useReadingWorkspace } from "../store/useReadingWorkspace";

export function openLocalReading(lesson: ProgressiveLesson, level?: ReadingLevel) {
  const { save } = useReadingWorkspace.getState();
  save("progressive-preferences", "grade", lesson.grade);
  save("progressive-preferences", "lesson-id", lesson.id);
  if (level && readingLevels.includes(level)) save("progressive-preferences", "level", level);
  const course = useCoursewareStore.getState();
  const slot = lesson.goalIds?.[0];
  if (slot) course.selectGradeAndSlot(lesson.grade, slot, "progressive");
  else {
    course.setActiveGradeIdx(lesson.grade - 1);
    course.setStudentMode("progressive");
    course.setActiveRole("student");
  }
  window.scrollTo(0, 0);
}
