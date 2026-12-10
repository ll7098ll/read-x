import React, { useEffect, useRef, useState } from "react";
import { ArrowLeft } from "lucide-react";
import { Button, Segmented } from "../../ui";
import type { ProgressiveLesson } from "../../data/progressiveReading";
import { readingLevels, readingLevelLabels, type ReadingLevel } from "../../data/readingPolicy";
import { useReadingWorkspace } from "../../store/useReadingWorkspace";
import { useCoursewareStore } from "../../store/useCoursewareStore";
import { ProgressiveLessonPlayer } from "./ProgressiveReadingStudio";
import "../../next/reading.css";

/** 교과 글 한 편의 읽기 수업. 글의 수준을 고르면 그 수준의 글과 기록을 연다(수준마다 따로 보관). */
export function CorpusReadingStudio({lesson,initialLevel,onBack}:{lesson:ProgressiveLesson;initialLevel?:ReadingLevel;onBack?:()=>void}) {
  const [level,setLevel]=useState<ReadingLevel>(()=>initialLevel || useReadingWorkspace.getState().sessions[lesson.id]?.["selected-level"] as ReadingLevel || "standard");
  const safeLevel=readingLevels.includes(level)?level:"standard";
  const backToList = onBack || (()=>useCoursewareStore.getState().setStudentMode("portal"));
  useEffect(()=>{
    useReadingWorkspace.getState().save(lesson.id,"selected-level",safeLevel);
    const match=lesson.sourcePassageId?.match(/^passage:(.+):001$/);
    if(match){
      useReadingWorkspace.getState().save(match[1],"revised-reading",{lessonId:lesson.id,level:safeLevel});
      useReadingWorkspace.getState().visit(match[1]);
    }
  },[lesson.id,lesson.sourcePassageId,safeLevel]);
  const top = useRef<HTMLDivElement>(null);
  // 목록에서 넘어왔을 때 화면 첫머리부터 보여 준다.
  useEffect(()=>{ top.current?.scrollIntoView({ block: "end" }); },[lesson.id]);
  return <>
    <div ref={top} className="rd-studiobar no-print">
      <Button variant="ghost" onClick={backToList}><ArrowLeft size={18} aria-hidden="true"/>학습 목록으로</Button>
      <Segmented label="읽을 글의 수준" value={safeLevel} onChange={setLevel} options={readingLevels.map(l=>({value:l,label:readingLevelLabels[l]}))}/>
      <p className="rd-quiet">도움글은 핵심 관계를, 기준글은 비교 사례를, 도전글은 반례와 판단의 한계까지 읽어요. 수준별로 응답을 따로 보관해요.</p>
    </div>
    <ProgressiveLessonPlayer key={`${lesson.id}-${safeLevel}`} lesson={lesson} level={safeLevel} onChooseAnother={backToList} heading={1}/>
  </>;
}
