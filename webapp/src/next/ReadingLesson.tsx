import React from "react";
import { ArrowLeft, CloudAlert, CloudCheck } from "lucide-react";
import { Button, EmptyState, FocusShell, IconButton, bandOfGrade } from "../ui";
import { SceneShelf } from "../ui/art";
import { progressiveLessonAtLevel, type ProgressiveLesson } from "../data/progressiveReading";
import { createProgressiveRun, type ProgressiveRun } from "../services/progressiveReading";
import { usePracticeState, useReadingStorageStatus } from "../store/useReadingWorkspace";
import { LessonStages, ProgressiveLessonView } from "../components/student/ProgressiveReadingStudio";
import { TextSizeControl, type TextScale } from "../components/common/ReadingDisplay";
import { LEVEL, RUN_KEY, lessonById, slotOf } from "./data";
import "./reading.css";

/**
 * 학생 체험의 읽기 수업 화면(#/student/read/<글>). 글을 찾아 기존 저장 칸의 기록을 열고,
 * 집중 틀 안에 공용 읽기 수업(ProgressiveLessonView)을 가득 채워 보여 준다.
 * 수업의 모든 동작(시범, 근거 고르기, 생각 표시, 채점, 다음 단계)은 그 공용 화면에 있다.
 */

type Props = { lessonId: string; scale: TextScale; onScale: (s: TextScale) => void; onExit: () => void };

export function ReadingLesson(props: Props) {
  const source = lessonById(props.lessonId);
  if (!source) return <FocusShell left={<IconButton label="홈으로 나가기" onClick={props.onExit}><ArrowLeft size={22} /></IconButton>}>
    <EmptyState page art={<SceneShelf />} title="이 글을 찾지 못했어요" action={<Button onClick={props.onExit}>홈으로</Button>}>주소가 바뀌었거나 없는 글이에요.</EmptyState>
  </FocusShell>;
  return <Player key={source.id} source={source} {...props} />;
}

function Player({ source, scale, onScale, onExit }: Props & { source: ProgressiveLesson }) {
  const lesson = progressiveLessonAtLevel(source, LEVEL);
  const [run, setRun] = usePracticeState<ProgressiveRun>(slotOf(lesson.id), RUN_KEY, createProgressiveRun());
  const failed = useReadingStorageStatus(s => s.failed);
  return <FocusShell band={bandOfGrade(lesson.grade)}
    left={<>
      <IconButton label="홈으로 나가기" onClick={onExit}><ArrowLeft size={22} /></IconButton>
      <span className="ui-focus__title">{lesson.title}</span>
    </>}
    center={<div className="rd-bar-stages"><LessonStages lesson={lesson} run={run} /></div>}
    right={<>
      {run.phase !== "complete" && <TextSizeControl scale={scale} onScale={onScale} />}
      <span className="rd-save" data-failed={failed || undefined} role="status" title={failed ? "기기에 저장하지 못했어요" : "이 기기에 자동 저장돼요"}>
        {failed ? <CloudAlert size={20} aria-hidden="true" /> : <CloudCheck size={20} aria-hidden="true" />}
        <span>{failed ? "저장 못 함" : "저장됨"}</span>
      </span>
    </>}>
    <ProgressiveLessonView sourceLesson={source} level={LEVEL} run={run} setRun={setRun} fit="fill" scale={scale}
      onChooseAnother={onExit} chooseAnotherLabel="홈으로" />
  </FocusShell>;
}
