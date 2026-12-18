import React, { useState } from "react";
import { ArrowRight, CalendarDays, Check, MessageCircle, Printer } from "lucide-react";
import { Avatar, Button, Card, Chip, Disclosure, Meter, Notice, PageHeader, SampleMark, Select, Stat, Tabs } from "../../ui";
import { Cover } from "../../ui/art";
import { QuantifiedReport } from "../common/QuantifiedReport";
import { DemoEvidence } from "../common/AcademyDemo";
import { demoReportRecords, reportPeriods } from "../../data/demoReportRecords";
import { percentText, summarizeReport } from "../../services/reportMetrics";
import { examPath } from "../../services/examNavigation";
import { readDemoOption } from "../../services/demoView";
import {
  DEMO_DATE,
  demoAcademy,
  demoStudents,
  demoStudent,
  demoClasses,
  demoConsultations,
  demoLesson,
} from "../../data/demoAcademy";
import { useDemoAcademy } from "../../store/useDemoAcademy";
import "../../next/parent.css";
import { moveSummaryForParent } from "../../../shared/move-record.mjs";
import { MoveCells } from "../common/MoveRecord";
import { useThinkingMoves } from "../common/ThinkingPortfolio";

/** 학부모 체험 화면. 가상 자녀 한 명의 한 주를 네 화면(이번 주, 생각 기록, 리포트, 대화)으로 나눠 보여 준다. */

export type ParentView = "summary" | "notes" | "report" | "talk";
const dots = (date: string) => date.slice(5).replace("-", ".");

export function ParentDemoDashboard({
  practice,
  practiceHint,
  view,
}: {
  /** 이 기기에서 직접 해본 연습 기록(생각 기록 화면의 둘째 탭). */
  practice: React.ReactNode;
  /** 이 기기에 연습 기록이 있을 때 첫 화면에 보여 줄 안내. */
  practiceHint?: React.ReactNode;
  /** 보여 줄 화면. 주지 않으면 네 화면을 이어서 그린다. */
  view?: ParentView;
}) {
  const { selectedStudentId, selectStudent, reviews, releases } =
    useDemoAcademy();
  const student = demoStudent(selectedStudentId),
    cls = demoClasses.find((c) => c.id === student.classId)!,
    lesson = demoLesson(student);
  const [noteTab, setNoteTab] = useState(() => readDemoOption("tab", ["class", "device"] as const, "class")),
    [talked, setTalked] = useState(false);
  // 이 기기에 남은 읽기 기록 가운데 최근 7일의 걸음별 기록(학생·교사 화면과 같은 규칙).
  const weekMoves = useThinkingMoves(7);
  const currentShared = student.published || releases[student.id];
  const feedback = currentShared
    ? reviews[student.id]?.note || student.teacherNote
    : "근거를 찾은 뒤 설명을 다시 읽는 습관이 생기고 있어요. 익숙한 글에서 배운 방법을 다른 글에서도 사용해 보겠습니다.";
  const next = currentShared
    ? reviews[student.id]?.next || student.focus
    : student.focus;
  const recentPeriod = reportPeriods[0];
  const recent = summarizeReport(
    demoReportRecords([student], reviews, releases, "parent"),
    recentPeriod.start,
    recentPeriod.end,
  );
  const consultation = demoConsultations.find((c) => c.studentId === student.id);
  const show = (v: ParentView) => !view || view === v;
  const printButton = (
    <Button variant="secondary" className="no-print" onClick={() => window.print()}>
      <Printer size={18} aria-hidden="true" />리포트 인쇄
    </Button>
  );
  const heads: Record<ParentView, { title: string; sub: string; aside?: React.ReactNode }> = {
    summary: { title: `${student.name}의 생각이 자라는 한 주`, sub: "아이가 고른 근거, 달라진 설명, 다음 배움을 함께 만나세요.", aside: printButton },
    notes: { title: "생각 기록", sub: "글을 읽으며 고른 근거와 직접 쓴 설명을 그대로 보여 드려요." },
    report: { title: "학습 리포트", sub: "읽기 활동의 과정을 숫자로 살펴봐요. 다른 아이와 견주는 순위는 만들지 않아요.", aside: printButton },
    talk: { title: "집에서 나누는 대화", sub: "정답을 묻기보다 아이의 생각을 들어주세요." },
  };
  const head = heads[view || "summary"];
  const schedule = (
    <ul className="pa-schedule">
      <li>
        <CalendarDays size={22} aria-hidden="true" />
        <div>
          <b>다음 읽기 시간 · 10월 16일 {cls.time}</b>
          <p>
            {cls.name}에서 {next}를 이어갑니다.
          </p>
        </div>
      </li>
      <li>
        <MessageCircle size={22} aria-hidden="true" />
        {consultation ? (
          <div>
            <b>상담 일정 · {consultation.date} {consultation.time}</b>
            <p>{consultation.topic}</p>
          </div>
        ) : (
          <div>
            <b>상담 일정</b>
            <p>지금 잡힌 상담이 없어요.</p>
          </div>
        )}
      </li>
    </ul>
  );
  const talks = [
    ["글을 다시 만나요", `“${lesson.title}”에서 기억에 남는 문장은 무엇이니?`, "아이가 고른 문장을 함께 읽어주세요."],
    ["생각의 이유를 들어요", "그 문장이 네 답을 설명하는 데 왜 도움이 되었어?", "바로 고쳐주기보다, 이유를 끝까지 들어주세요."],
    ["생활로 이어가요", "다른 글에서도 같은 방법을 써볼 수 있을까?", "읽은 방법을 아이의 말로 들려달라고 해보세요."],
  ];
  const anyDay = [
    ["발견을 물어요", "어느 부분이 가장 기억에 남니?", "아이가 고른 문장을 함께 읽어주세요."],
    ["이유를 이어요", "그 문장이 왜 중요하다고 생각했어?", "글에 나온 표현을 가리키며 말할 시간을 주세요."],
    ["새롭게 설명해요", "친구에게 알려준다면 어떻게 말할까?", "아이의 말을 먼저 듣고, 이어서 한 가지만 물어보세요."],
  ];

  return (
    <>
      <PageHeader title={head.title} sub={head.sub} aside={head.aside} />
      <section className="pa-child" aria-label="예시 자녀">
        <Avatar name={student.name} />
        <p className="pa-child__who">
          <b>{student.name}</b>
          <small>
            {cls.name} · 초등 {student.grade}학년 · {cls.teacher} 선생님
          </small>
        </p>
        <p className="pa-child__sample">
          <SampleMark />
          <span>예시 데이터 · {demoAcademy.name} · {DEMO_DATE} 기준</span>
        </p>
        <Select
          className="no-print"
          aria-label="예시 자녀 선택"
          value={student.id}
          onChange={(e) => {
            selectStudent(e.target.value);
            setTalked(false);
          }}
        >
          {demoStudents.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name} · {s.grade}학년
            </option>
          ))}
        </Select>
      </section>

      {show("summary") && (
        <>
          {practiceHint}
          <div className="pa-grid">
            <Card>
              <div className="pa-read">
                <Cover text={`과학 ${lesson.title}`} className="pa-read__cover" />
                <div>
                  <p className="pa-kicker num">
                    이번 주 읽은 글 · {dots(recentPeriod.start)} — {dots(recentPeriod.end)}
                  </p>
                  <h2>{lesson.title}</h2>
                </div>
              </div>
              <p>
                {student.name} 학생은 최근 7일 동안 {recent.submitted}개의 읽기
                활동을 마쳤어요. 배정된 {recent.assigned}개 활동의 첫 응답과 설명
                평가를 함께 살펴보세요.
              </p>
              <Meter value={recent.submitted} max={recent.assigned} label="최근 7일 동안 마친 읽기 활동" />
              <div className="pa-goal">
                <b>이 글에서 연습한 목표</b>
                <p>{lesson.goal}</p>
              </div>
              <div className="pa-actions no-print">
                <a className="ui-btn ui-btn--primary" href="#/parent/notes">
                  아이의 생각 기록 보기<ArrowRight size={18} aria-hidden="true" />
                </a>
              </div>
            </Card>
            <Card
              title={`${cls.teacher} 선생님의 한마디`}
              aside={<Chip tone={currentShared ? "ok" : undefined}>{currentShared ? "오늘 수업까지 반영" : "지난주 리포트"}</Chip>}
            >
              <div className="pa-letter">
                <Avatar name={cls.teacher} size="sm" />
                <p>{feedback}</p>
              </div>
              <div className="pa-goal">
                <b>다음 읽기 목표</b>
                <p>{next}</p>
              </div>
              <p className="pa-fine">
                {currentShared
                  ? "10.14 수업 피드백까지 반영된 예시입니다."
                  : "지난주 주간 리포트입니다. 오늘 수업 피드백은 교사 검토 후 이어집니다."}
              </p>
            </Card>
          </div>
          <Card
            title="최근 7일을 숫자로 보면"
            aside={<a className="ui-btn ui-btn--ghost no-print" href="#/parent/report">리포트 자세히 보기<ArrowRight size={16} aria-hidden="true" /></a>}
          >
            <div className="ui-stats pa-stats">
              <Stat value={`${recent.submitted} / ${recent.assigned}`} label="마친 읽기 활동" />
              <Stat value={percentText(recent.evidence)} label="첫 응답에서 근거를 맞게 찾음"
                hint={`${recent.evidence.numerator} / ${recent.evidence.denominator}응답`} />
              <Stat value={recent.rubricAverage === null ? "—" : recent.rubricAverage.toFixed(1)} label="근거를 갖춘 설명 · 8점 만점"
                hint={`채점 ${recent.reviewed}건 평균`} />
            </div>
            <p className="pa-fine">
              아이의 지난 기록과만 견줘요. 다른 아이와 비교한 순위나 백분위는 만들지 않아요.
            </p>
          </Card>
          <div className="pa-grid">
            <Card title="일정">{schedule}</Card>
            <Card title="오늘 저녁, 이런 이야기를 나눠 보세요">
              <blockquote className="pa-ask">{talks[0][1]}</blockquote>
              <div className="pa-actions no-print">
                <a className="ui-btn ui-btn--soft" href="#/parent/talk">
                  질문 더 보기<ArrowRight size={18} aria-hidden="true" />
                </a>
              </div>
            </Card>
          </div>
        </>
      )}

      {show("notes") && (
        <>
          <Tabs
            label="생각 기록 종류"
            value={noteTab}
            onChange={setNoteTab}
            options={[
              { value: "class", label: "수업에서 남긴 생각" },
              { value: "device", label: "이 기기에서 한 연습" },
            ]}
          />
          {noteTab === "class" ? (
            <div className="pa-grid pa-grid--lead">
              <Card title="생각은 이렇게 달라졌어요" aside={<Chip>지난주 연습 예시</Chip>}>
                <DemoEvidence student={student} />
              </Card>
              <div className="pa-side">
                <Card title={`${cls.teacher} 선생님의 피드백`}>
                  {currentShared ? (
                    <>
                      <div className="pa-letter">
                        <Avatar name={cls.teacher} size="sm" />
                        <p>{feedback}</p>
                      </div>
                      <div className="pa-goal">
                        <b>다음 읽기 목표</b>
                        <p>{next}</p>
                      </div>
                    </>
                  ) : (
                    <p className="pa-fine">
                      오늘 수업의 피드백은 선생님 검토가 끝나고 리포트에 반영되면 여기에 보여요.
                    </p>
                  )}
                </Card>
                <Card>
                  <h2 className="pa-h">“왜 그렇게 생각했어?”</h2>
                  <p>
                    처음 설명에서 빠졌던 내용을 본문과 비교한 뒤 다시 썼어요. 도움을
                    받은 연습과 혼자 설명한 기록을 구분해서 봐 주세요.
                  </p>
                  <div className="pa-goal">
                    <b>이 글에서 연습한 목표</b>
                    <p>{lesson.goal}</p>
                  </div>
                  <div className="pa-actions no-print">
                    <a className="ui-btn ui-btn--primary" href="#/parent/talk">
                      집에서 나눌 질문 보기<ArrowRight size={18} aria-hidden="true" />
                    </a>
                  </div>
                </Card>
              </div>
            </div>
          ) : (
            practice
          )}
        </>
      )}

      {show("report") && (
        <>
          <QuantifiedReport students={[student]} audience="parent" />
          <Notice
            className="no-print"
            title="모의고사 리포트"
            action={<a className="ui-btn ui-btn--soft" href={examPath("parent")}>모의고사 리포트 열기<ArrowRight size={18} aria-hidden="true" /></a>}
          >
            문항별 결과와 지도 의견, 보충 학습은 모의고사 화면에서 확인해요.
          </Notice>
        </>
      )}

      {show("talk") && (
        <>
          <Card>
            <h2 className="pa-h">오늘은 한 가지 질문이면 충분해요</h2>
            <ol className="pa-talk">
              {talks.map(([title, q, help], i) => (
                <li key={title}>
                  <span className="pa-talk__num num" aria-hidden="true">{i + 1}</span>
                  <h3>{title}</h3>
                  <blockquote>{q}</blockquote>
                  <p>{help}</p>
                </li>
              ))}
            </ol>
            <div className="pa-actions no-print">
              <Button variant={talked ? "soft" : "primary"} onClick={() => setTalked(true)}>
                <Check size={18} aria-hidden="true" />
                {talked ? "함께 나눈 대화를 표시했어요" : "오늘 대화를 나눴어요"}
              </Button>
            </div>
            {talked && (
              <Notice tone="ok" role="status">
                이 화면에서 대화를 표시했어요. 선생님에게 알림이 전송되지는
                않습니다.
              </Notice>
            )}
          </Card>
          <div className="pa-grid">
            <Card title="일정">{schedule}</Card>
            <Card title="아이가 배우는 읽기 과정">
              <MoveCells summary={moveSummaryForParent(weekMoves)} audience="parent" period="이번 주에 걸음마다 해 본"
                empty="이번 주에 이 기기에서 글을 읽고 쓴 기록이 아직 없어요. 아이가 글을 읽고 설명을 쓰면 걸음마다 수가 보여요." />
              <Disclosure summary="다른 글을 읽은 날에 쓸 수 있는 질문">
                <ul className="pa-any">
                  {anyDay.map(([title, q, help]) => (
                    <li key={title}>
                      <small>{title}</small>
                      <b>“{q}”</b>
                      <p>{help}</p>
                    </li>
                  ))}
                </ul>
              </Disclosure>
            </Card>
          </div>
        </>
      )}
    </>
  );
}
