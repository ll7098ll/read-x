import React, { useMemo } from "react";
import { ArrowRight, BookOpen, MessageCircle, PenLine } from "lucide-react";
import { Card, Notice } from "../../ui";
import { ParentDemoDashboard, type ParentView } from "./ParentDemoDashboard";
import { useCoursewareStore } from "../../store/useCoursewareStore";
import { useReadingWorkspace } from "../../store/useReadingWorkspace";
import { findLesson } from "../../data/lessonCatalog";
import { ThinkingPortfolio, collectThinkingRecords } from "../common/ThinkingPortfolio";
import { useLearningJourney } from "../../store/useLearningJourney";
import { JOURNEY_SLOT, JOURNEY_GOAL } from "../../data/learningJourney";
import type { GradeData, SubskillMeta } from "../../types/courseware";
import "../../next/parent.css";
import { goalDisplayName } from '../../data/goalNames';

/* 이 기기의 학생 화면에서 직접 쓴 초안: 읽기 수업의 초안과 생각 과정 수업의 문장. */
function useDrafts() {
  const responseDrafts = useCoursewareStore((s) => s.responseDrafts);
  const journeyAttempts = useLearningJourney((s) => s.attempts);
  return [
    ...Object.entries(responseDrafts),
    ...journeyAttempts
      .filter((a) => a.writing.trim())
      .map(
        (a) =>
          [`${JOURNEY_SLOT}:journey-${a.id}`, a.writing] as [string, string],
      ),
  ].filter(([, value]) => value.trim());
}

/** 이 기기에서 직접 해본 연습 기록. 가상 자녀의 기록과 섞이지 않게 따로 보여 준다. */
function ParentPractice({ gradeData }: { gradeData: GradeData }) {
  const drafts = useDrafts();
  return (
    <>
      <Notice>
        이 기기의 학생 화면에서 직접 해본 연습 기록이에요. 위의 예시 자녀 기록과는 따로 저장돼요.
      </Notice>
      <div className="pa-three">
        <article className="pa-tile">
          <BookOpen size={22} aria-hidden="true" />
          <h3>지금 연습하는 것</h3>
          <p>{goalDisplayName(gradeData.slot_id, gradeData.sub_skill_name)}</p>
          <small>{gradeData.real_csat_test.passage_title}</small>
        </article>
        <article className="pa-tile">
          <PenLine size={22} aria-hidden="true" />
          <h3>직접 남긴 생각</h3>
          <p>
            {drafts.length ? (
              <>
                기기에 보관된 초안 <b className="num">{drafts.length}개</b>
              </>
            ) : (
              "아직 작성된 초안이 없어요"
            )}
          </p>
          <small>체험 기기의 기록이며 교사 제출 결과는 아닙니다.</small>
        </article>
        <article className="pa-tile">
          <MessageCircle size={22} aria-hidden="true" />
          <h3>다음에 도울 한 가지</h3>
          <p>“어느 문장에서 그렇게 생각했니?”</p>
          <small>답을 알려주기 전에 아이가 찾은 이유를 들어주세요.</small>
        </article>
      </div>
      <ThinkingPortfolio audience="parent" />
      <Card title="직접 쓴 문장을 모았어요">
        {drafts.length ? (
          <ul className="pa-drafts">
            {drafts.map(([key, text]) => {
              const lesson = findLesson(key.split(":")[0]);
              return (
                <li key={key}>
                  <h3>
                    {key.includes(":journey-")
                      ? JOURNEY_GOAL
                      : lesson && "real_csat_test" in lesson
                        ? lesson.real_csat_test.passage_title
                        : "생각 연습"}
                  </h3>
                  <p>{text}</p>
                  <small>교사 검토 전 · 기기 저장</small>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="ui-empty-note">
            <b>한 문장이 배움의 기록이 됩니다</b>
            학생 화면에서 ‘내 말로 쓰기’를 하면 작성한 초안이 이곳에도 나타납니다.
          </p>
        )}
        <p className="pa-fine">
          작성한 내용 그대로 보여주는 기기 내 체험 기록입니다. 공식 진단·성장 결과와 선생님 의견은 실제 학습 기록과 교사 검토가
          연결된 뒤 제공됩니다.
        </p>
      </Card>
    </>
  );
}

/* 이 기기에 연습 기록이 있으면 첫 화면에서 알려 준다. */
function PracticeHint() {
  const drafts = useDrafts();
  const sessions = useReadingWorkspace((s) => s.sessions);
  const records = useMemo(() => collectThinkingRecords(sessions), [sessions]);
  const hasJourney = useLearningJourney((s) => s.attempts.some((a) => Object.values(a.responses).some((r) => r.submissions.length)));
  if (!drafts.length && !records.length && !hasJourney) return null;
  return (
    <Notice
      className="no-print"
      title="이 기기에서 직접 해본 연습이 있어요"
      action={<a className="ui-btn ui-btn--soft" href="#/parent/notes?tab=device">연습 기록 보기<ArrowRight size={18} aria-hidden="true" /></a>}
    >
      학생 화면에서 남긴 표시와 설명을 예시 자녀 기록과 따로 볼 수 있어요.
    </Notice>
  );
}

export function ParentJourneyHub({ gradeData, subskillMeta, view = "summary" }: { gradeData: GradeData; subskillMeta: SubskillMeta[]; view?: ParentView }) {
  void subskillMeta;
  return <ParentDemoDashboard view={view} practice={<ParentPractice gradeData={gradeData} />} practiceHint={<PracticeHint />} />;
}
