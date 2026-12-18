import { MetricCards, ReportMethodology } from "./QuantifiedReport";
import {
  journeyReportRecords,
  summarizeReport,
} from "../../services/reportMetrics";
import React, { useState } from "react";
import { ArrowRight, Check, Link2, PenLine } from "lucide-react";
import { Button, Chip, Disclosure, Field, Notice, Select, Stat, TextArea } from "../../ui";
import { Cover } from "../../ui/art";
import {
  getSentence,
  JOURNEY_GOAL,
  journeyTasks,
  journeyStages,
  type TaskId,
} from "../../data/learningJourney";
import { useLearningJourney } from "../../store/useLearningJourney";
import { useReadingStorageStatus, useReadingWorkspace } from "../../store/useReadingWorkspace";
import { methodLessons } from "../../data/methodLessons";
import { currentMethodLesson, lastMethodId, methodHref, methodProgress } from "../../services/methodLesson";
import type { JourneySubmission } from "../../services/learningJourney";
import { annotationKinds } from "../../services/learningJourney";
import { readingLevelLabels } from "../../data/readingPolicy";
import "../../next/report.css";
import { reviewLabel, thinkingLessonName } from "../../../shared/thinking-process.mjs";

function LocalReview({
  attemptId,
  task,
  submission,
}: {
  attemptId: string;
  task: TaskId;
  submission: JourneySubmission;
}) {
  const [outcome, setOutcome] = useState(submission.review?.outcome || "");
  const [note, setNote] = useState(submission.review?.note || "");
  const [saved, setSaved] = useState(false);
  return (
    <div className="ui-form rp-review">
      <p className="rp-caption">
        검토 기준 · 낱말의 뜻을 왜곡하지 않고 설명했는가? 선택한 구절과 이유가
        설명을 뒷받침하는가?
      </p>
      <Field label="이번 응답 검토">
        <Select
          value={outcome}
          onChange={(e) => {
            setOutcome(e.target.value);
            setSaved(false);
          }}
        >
          <option value="">아직 판단하지 않음</option>
          <option value="success">이번 응답에서 목표 수행을 확인함</option>
          <option value="needs_support">추가 지도·확인이 필요함</option>
        </Select>
      </Field>
      <Field label="관찰 근거와 다음에 도울 점" hint="이 기기의 체험 기록에 반영됩니다. 실제 학생에게 전송되지 않습니다.">
        <TextArea
          rows={2}
          value={note}
          onChange={(e) => {
            setNote(e.target.value);
            setSaved(false);
          }}
          placeholder="실제 구절과 학생의 표현을 바탕으로 기록해 주세요."
        />
      </Field>
      <div className="ui-form__actions">
        <Button
          variant="secondary"
          disabled={!outcome || !note.trim()}
          onClick={() => {
            useLearningJourney.getState().review(attemptId, task, submission.id, {
              outcome: outcome as "success" | "needs_support",
              note,
              at: new Date().toISOString(),
            });
            setSaved(true);
          }}
        >
          <Check size={18} aria-hidden="true" />
          {saved ? "검토 기록 반영됨" : "기기에 검토 기록 남기기"}
        </Button>
      </div>
    </div>
  );
}

/** 교사 화면에서 학생의 생각 과정 수업(방법 수업)으로 가는 길. 이 기기의 5학년 수업을 연다. */
export function JourneyEntryCard() {
  const sessions = useReadingWorkspace((s) => s.sessions);
  const lesson = currentMethodLesson(5, undefined, lastMethodId(sessions));
  if (!lesson) return null;
  const progress = methodProgress(lesson, sessions);
  // 주소가 학생 화면으로 바뀌면 역할과 화면도 그에 맞춰진다.
  const open = () => { window.location.hash = `#/${methodHref()}`; };
  return (
    <section className="rp-entry">
      <Cover text="국어 도서관" className="rp-entry__cover" />
      <div className="rp-entry__text">
        <p className="rp-entry__kicker">{thinkingLessonName} · {lesson.grade}학년 글 {lesson.parts.length}편</p>
        <h2>{lesson.strategy.name}</h2>
        <p>
          {progress.state === "doing"
            ? `${progress.stage || "하던 곳"}부터 이어갈 수 있어요.`
            : "읽는 방법 하나를 시범으로 보고, 글을 바꿔 가며 혼자 써 봐요."}
        </p>
      </div>
      <Button onClick={open}>
        {progress.state === "doing" ? "학습 이어가기" : `${thinkingLessonName} 시작`} <ArrowRight size={18} aria-hidden="true" />
      </Button>
    </section>
  );
}

export function LearningEvidenceReport({
  audience,
  attemptId,
}: {
  audience: "student" | "teacher" | "parent";
  attemptId?: string;
}) {
  const { attempts } = useLearningJourney();
  const failed = useReadingStorageStatus((s) => s.failed);
  const [selected, setSelected] = useState("");
  const available = attempts.filter((a) =>
    Object.values(a.responses).some((r) => r.submissions.length),
  );
  const attempt =
    attempts.find((a) => a.id === (attemptId || selected)) ||
    available.slice(-1)[0];
  const rows = attempt
    ? (
        Object.entries(attempt.responses) as [
          TaskId,
          NonNullable<(typeof attempt.responses)[TaskId]>,
        ][]
      ).flatMap(([task, r]) =>
        r.submissions.length
          ? [{ task, r, last: r.submissions.slice(-1)[0]! }]
          : [],
      )
    : [];
  const independent = rows.filter(
    ({ last }) => last.support === "independent" && last.exposure === "new",
  );
  const helped = rows.filter(({ last }) => last.helpLevel > 0);
  const reviewed = rows.filter(({ last }) => last.review);
  const nextMessage = rows.some(
    ({ last }) => last.review?.outcome === "needs_support",
  )
    ? "검토 메모에서 도움이 필요한 부분을 확인하고 다시 연습해요."
    : helped.length
      ? "도움을 받은 질문을 살펴보고, 다음에는 같은 방법을 스스로 사용해 봐요."
      : rows.some(({ last }) => !last.evidenceMatch)
        ? "정의와 예시를 구별해 근거를 고르는 연습을 이어가요."
        : "내 설명이 근거와 맞는지 선생님과 확인한 뒤, 다른 글에서도 사용해 봐요.";
  return (
    <section className="ui-card rp-evidence">
      <header className="rp-head">
        <div>
          <h2>
            {audience === "teacher"
              ? "응답에서 다음 지도를 찾아요"
              : audience === "parent"
                ? "아이가 남긴 근거와 설명"
                : "내가 남긴 생각의 기록"}
          </h2>
          <p className="rp-sub">{JOURNEY_GOAL} · 이 기기의 체험 기록</p>
        </div>
        {!attemptId && available.length > 1 && (
          <div className="rp-tools no-print">
            <Field label="학습 기록">
              <Select
                aria-label="살펴볼 학습 기록"
                value={attempt?.id || ""}
                onChange={(e) => setSelected(e.target.value)}
              >
                {available.map((a, i) => (
                  <option key={a.id} value={a.id}>
                    {i + 1}번째 학습 ·{" "}
                    {new Date(a.createdAt).toLocaleDateString("ko-KR")}
                  </option>
                ))}
              </Select>
            </Field>
          </div>
        )}
      </header>
      {failed && (
        <Notice tone="danger" role="alert">
          기기 저장에 실패했어요. 필요한 기록을 복사한 뒤 저장 공간을 확인해
          주세요.
        </Notice>
      )}
      {!rows.length ? (
        <p className="ui-empty-note">
          {thinkingLessonName}에서 근거와 설명을 남기면, 도움과 수정 과정을 함께 볼 수
          있어요.
        </p>
      ) : (
        <>
          <div className="ui-stats">
            <Stat value={rows.length} label="설명을 남긴 활동" />
            <Stat value={independent.length} label="새 글 · 도움 없이 응답" />
            <Stat value={helped.length} label="도움을 펼친 활동" />
            <Stat value={`${reviewed.length} / ${rows.length}`} label="교사가 검토한 응답" />
          </div>
          <p className="rp-caption">
            활동별 최근 응답의 수와 수행 조건입니다. 숙련도나 능력 점수가
            아닙니다.
          </p>
          {rows.map(({ task, r, last }) => (
            <Disclosure
              className="rp-record"
              key={`${attempt!.id}-${task}`}
              open={
                (audience === "student" &&
                  task === rows[rows.length - 1].task) ||
                rows.length === 1 ||
                undefined
              }
              summary={
                <span className="rp-record__title">
                  <PenLine size={18} aria-hidden="true" />
                  {journeyStages.find((s) => s.id === task)?.label} ·{" "}
                  {journeyTasks[task].target}
                </span>
              }
              aside={
                <Chip tone={last.review ? (last.review.outcome === "success" ? "ok" : "warn") : undefined}>
                  {reviewLabel(last.review)}
                </Chip>
              }
            >
              <p className="rp-conditions">
                {last.readingLevel && (
                  <Chip>5학년 · {readingLevelLabels[last.readingLevel]}</Chip>
                )}
                <Chip>
                  {last.support === "guided"
                    ? "도움과 함께"
                    : last.support === "prompted"
                      ? "도움 줄이는 연습"
                      : "도움 없이 응답"}
                </Chip>
                <Chip>
                  {last.exposure === "new"
                    ? "처음 연 글의 첫 응답"
                    : "다시 연습한 응답"}
                </Chip>
                {last.helpLevel > 0 && (
                  <Chip>도움 질문 {last.helpLevel}개</Chip>
                )}
              </p>
              <h4 className="rp-h">선택한 근거</h4>
              {last.evidence.map((id) => (
                <blockquote className="rp-quote" key={id}>
                  <Link2 size={16} aria-hidden="true" />
                  {last.evidenceQuotes?.[id] || getSentence(id)?.text}
                </blockquote>
              ))}
              <h4 className="rp-h">나의 설명</h4>
              <p className="rp-answer">{last.answer}</p>
              <h4 className="rp-h">고른 이유</h4>
              <p>{last.reason}</p>
              {!!last.annotations?.length && (
                <>
                  <h4 className="rp-h">응답할 때 남긴 표시와 사고구술</h4>
                  {last.annotations.map((a) => (
                    <blockquote className="rp-mark" key={a.id}>
                      <b>
                        {annotationKinds[a.kind].symbol} {a.quote}
                      </b>
                      <p>{a.note}</p>
                      {a.linkedSentenceId && (
                        <p>
                          → {a.linkedAnchor?.quote || getSentence(a.linkedSentenceId, attempt)?.text}
                        </p>
                      )}
                      {!!a.revisions?.length && (
                        <Disclosure summary="표시와 생각이 바뀐 과정">
                          {a.revisions.map((revision, i) => (
                            <div key={`${revision.at}-${i}`}>
                              <small className="rp-caption">{i === 0 ? "처음 생각" : "고치기 전"} · {revision.quote}</small>
                              <p>{revision.note}</p>
                            </div>
                          ))}
                        </Disclosure>
                      )}
                    </blockquote>
                  ))}
                </>
              )}
              {last.helpLevel > 0 && (
                <Disclosure summary="사용한 도움 보기">
                  {journeyTasks[task].hints
                    .slice(0, last.helpLevel)
                    .map((h) => (
                      <p key={h}>{h}</p>
                    ))}
                </Disclosure>
              )}
              {r.submissions.length > 1 && (
                <Disclosure summary={`이전 응답 보기 · ${r.submissions.length - 1}개`}>
                  {r.submissions.slice(0, -1).map((s, i) => (
                    <article className="rp-prev" key={s.id}>
                      <small className="rp-caption">
                        {i + 1}번째 응답 ·{" "}
                        {s.support === "independent"
                          ? "도움 없이"
                          : "도움과 함께"}{" "}
                        · {s.exposure === "new" ? "처음 연 글" : "다시 연습"}
                      </small>
                      <p>{s.answer}</p>
                      <p>고른 이유: {s.reason}</p>
                      {s.evidence.map((id) => (
                        <blockquote className="rp-quote" key={id}>
                          {s.evidenceQuotes?.[id] || getSentence(id)?.text}
                        </blockquote>
                      ))}
                      {s.review && <p>당시 검토: {s.review.note}</p>}
                    </article>
                  ))}
                </Disclosure>
              )}
              {last.review && (
                <div className="rp-teacher">
                  <b>선생님의 검토 메모</b>
                  <p>{last.review.note}</p>
                  <small>이 기기에 남긴 체험 메모</small>
                </div>
              )}
              {audience === "teacher" && (
                <LocalReview
                  key={last.id}
                  attemptId={attempt!.id}
                  task={task}
                  submission={last}
                />
              )}
            </Disclosure>
          ))}
          {attempt!.revisions.length > 0 && (
            <Disclosure
              className="rp-record"
              summary={
                <span className="rp-record__title">
                  <PenLine size={18} aria-hidden="true" />
                  근거를 이어 쓴 나의 문장
                </span>
              }
              aside={<Chip>{attempt!.revisions.length}개 기록</Chip>}
            >
              {attempt!.revisions.map((r, i) => (
                <blockquote className="rp-answer" key={i}>
                  <small className="rp-caption">{i === 0 ? "처음 문장" : `${i}번째 수정`}</small>
                  <p>{r.text}</p>
                </blockquote>
              ))}
            </Disclosure>
          )}
          <Notice
            title={audience === "parent" ? "함께 나눌 이야기" : "다음에 도울 한 가지"}
          >
            {audience === "parent"
              ? "“뜻을 설명하는 문장과 예시를 어떻게 구별했니?” 아이가 고른 구절을 함께 보며 들어주세요."
              : nextMessage}{" "}
            <small className="rp-caption">다음 지도 제안 · 응답과 상황을 보고 조정해 주세요.</small>
          </Notice>
          <Disclosure summary="수행 조건과 관찰 지표 자세히 보기">
            <MetricCards
              summary={summarizeReport(journeyReportRecords(attempt!))}
            />
            <p className="rp-caption">
              이 기기의 실제 연습 기록 · 활동별 첫 제출 기준. 선택형 문항이 없는
              수업은 첫 선택 정답률을 표시하지 않습니다. 네 항목 채점표는 운영
              체험 리포트에서 사용할 수 있습니다.
            </p>
            <ReportMethodology />
          </Disclosure>
        </>
      )}
    </section>
  );
}

export function JourneyContentStatus() {
  return (
    <Disclosure
      className="rp-status"
      summary={`${thinkingLessonName} · 제작 상태`}
      aside={<Chip>읽는 방법 {methodLessons.length}가지 / 글 {methodLessons.reduce((n, m) => n + m.parts.length, 0)}편</Chip>}
    >
      <p>
        읽는 방법 하나를 글 2~3편에서 이어 쓰는 수업입니다. 글과 질문은 정규 읽기
        수업의 것을 그대로 쓰고, 같은 방법으로 시범을 쓴 글끼리 묶습니다. 목표 전체의
        성취나 교육과정 매핑을 인증하지 않습니다.
      </p>
      <p>
        첫 글: 걸음별 시범과 반쯤 푼 질문 · 다음 글: 시범 없이 같은 계단의 질문 ·
        마지막: 돌아보기. 응답은 정규 수업과 같은 꼴로 남습니다.
      </p>
      <p>
        시범은 새 틀로 쓴 초안(교사 검토 전)입니다. 정식 게시 전 교육·사실·학년
        적합성 검토가 필요합니다. 이전 대표 수업(지문 4편)의 기록은 읽기만 합니다.
      </p>
    </Disclosure>
  );
}
