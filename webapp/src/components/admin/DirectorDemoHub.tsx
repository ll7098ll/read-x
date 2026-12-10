import React, { useMemo, useState } from "react";
import { ArrowRight, Check, ChevronRight, Clock3, Printer } from "lucide-react";
import {
  Avatar, Button, Card, Chip, Drawer, Field, FilterChips, IconButton, KeyValues, Meter, Notice, PageHeader, SearchField, Sparkline, Stat, TableWrap,
  TextArea, useToast,
} from "../../ui";
import { DirectorQuantifiedReport } from "../common/QuantifiedReport";
import { PracticeOverview } from "../common/ThinkingPortfolio";
import { DemoEvidence } from "../common/AcademyDemo";
import { readDemoOption } from "../../services/demoView";
import { percentText, summarizeReport } from "../../services/reportMetrics";
import { demoReportRecords, reportPeriods, reportWeeks } from "../../data/demoReportRecords";
import {
  DEMO_DATE,
  demoAcademy,
  demoClasses,
  demoStudents,
  demoStudent,
  demoLesson,
  demoMetrics,
  demoConsultations,
  type DemoReview,
  type DemoStudent,
} from "../../data/demoAcademy";
import { useDemoAcademy } from "../../store/useDemoAcademy";
import { useCoursewareStore } from "../../store/useCoursewareStore";
import { useReadingStorageStatus } from "../../store/useReadingWorkspace";
import "../../next/director.css";

/** 원장 체험 화면. 가상 학원(반 4개, 학생 24명)의 현황을 다섯 화면으로 나눠 보여 준다. 숫자는 모두 demoAcademy의 집계다. */

export type DirectorView = "overview" | "classes" | "reports" | "analytics" | "consult";
type ReportFilter = "pending" | "reviewed" | "shared";
const go = (path: string) => { window.location.hash = `#/${path}`; };
const classOf = (s: DemoStudent) => demoClasses.find((c) => c.id === s.classId)!;
const attendance = { present: "출석", late: "지각", expected: "출석 예정" };
const isReviewed = (s: DemoStudent, reviews: Record<string, DemoReview>) => s.reviewed || !!reviews[s.id];
const isShared = (s: DemoStudent, releases: Record<string, boolean>) => s.published || !!releases[s.id];

function StatusChip({ student: s }: { student: DemoStudent }) {
  const { reviews, releases } = useDemoAcademy();
  if (s.status !== "submitted") return <Chip tone={s.status === "learning" ? "action" : undefined}>{s.status === "learning" ? "학습 중" : "수업 예정"}</Chip>;
  if (isShared(s, releases)) return <Chip tone="ok">리포트 공개</Chip>;
  return isReviewed(s, reviews) ? <Chip tone="ok">검토 완료</Chip> : <Chip tone="warn">검토 필요</Chip>;
}

const sampleNotice = (
  <Notice tone="sample">
    예시 데이터 · {demoAcademy.name}의 가상 학생 24명으로 수업·피드백·리포트가 이어지는 모습을 보여 줘요. {DEMO_DATE} 기준
  </Notice>
);

function Metrics() {
  const { reviews, releases } = useDemoAcademy();
  const m = demoMetrics(demoStudents, reviews, releases);
  return (
    <div className="ui-stats">
      <Stat value={`${m.present} / ${m.total}`} label="오늘의 출석" hint="예시 출석부 · 지각 포함" />
      <Stat value={`${m.completed} / ${m.total}`} label="응답 제출" hint="오늘 배정된 수업 기준" />
      <Stat value={`${m.pending}명`} label="교사 검토 대기" hint="답과 근거를 함께 확인해요" tone={m.pending ? "warn" : undefined} />
      <Stat value={`${m.shared}명`} label="리포트 공개" hint="학부모 체험 화면에 연결" />
    </div>
  );
}

/* 학생 한 명의 오늘 기록. 검토가 끝난 학생은 여기서 학부모 리포트에 반영할 수 있다. */
function StudentDrawer({ id, onClose }: { id: string | null; onClose: () => void }) {
  const { reviews, releases, selectStudent, releaseReport } = useDemoAcademy();
  const setRole = useCoursewareStore((s) => s.setActiveRole);
  const failed = useReadingStorageStatus((s) => s.failed);
  const [toast, showToast] = useToast();
  const s = id ? demoStudent(id) : null;
  const cls = s && classOf(s);
  const reviewed = !!s && s.status === "submitted" && isReviewed(s, reviews);
  const shared = !!s && isShared(s, releases);
  const openTeacher = () => {
    selectStudent(s!.id);
    useDemoAcademy.getState().setTeacherView("review");
    setRole("teacher");
  };
  const openParent = () => {
    selectStudent(s!.id);
    setRole("parent");
  };
  return (
    <>
      <Drawer
        open={!!s}
        onClose={onClose}
        title={s ? `${s.name} 학생` : ""}
        footer={s && (
          <>
            <Button variant="ghost" onClick={openParent}>학부모 화면에서 보기</Button>
            <Button variant="secondary" onClick={openTeacher}>선생님 검토 화면</Button>
            {reviewed && !shared && (
              <Button
                onClick={() => {
                  if (releaseReport(s.id))
                    showToast(failed
                      ? "브라우저에 보관하지 못했습니다. 창을 닫으면 반영이 사라질 수 있어요."
                      : "학부모 체험 리포트에 반영했어요. 실제 알림은 발송되지 않습니다.");
                }}
              >
                학부모 리포트에 반영
              </Button>
            )}
          </>
        )}
      >
        {s && cls && (
          <>
            <div className="dr-who">
              <Avatar name={s.name} />
              <p>
                <b>{s.name}</b>
                <small>{cls.name} · {s.grade}학년 · {cls.teacher} 선생님</small>
              </p>
              <StatusChip student={s} />
            </div>
            <KeyValues
              items={[
                { k: "오늘 출석", v: attendance[s.attendance] },
                { k: "오늘 읽는 글", v: demoLesson(s).title },
                { k: "다음 목표", v: reviews[s.id]?.next || s.focus },
                { k: "받은 도움", v: s.help },
              ]}
            />
            {s.status === "submitted" ? (
              <DemoEvidence student={s} />
            ) : (
              <p className="dr-quiet">
                {s.status === "learning" ? "지금 읽고 생각을 정리하고 있어요." : "아직 수업을 시작하기 전이에요."} 제출하면 답과 근거를 여기서 볼 수 있어요.
              </p>
            )}
            {s.status === "submitted" && (
              <section>
                <h3 className="dr-h">선생님 피드백</h3>
                {reviewed ? (
                  <p className="dr-note">{reviews[s.id]?.note || s.teacherNote}</p>
                ) : (
                  <p className="dr-quiet">아직 선생님이 검토하기 전이에요. 검토가 끝나야 학부모 리포트에 반영할 수 있어요.</p>
                )}
                {shared && <p className="dr-quiet">학부모 체험 리포트에 반영된 기록이에요.</p>}
              </section>
            )}
          </>
        )}
      </Drawer>
      {toast}
    </>
  );
}

function StudentCell({ student: s, onOpen, sub }: { student: DemoStudent; onOpen: (id: string) => void; sub: React.ReactNode }) {
  return (
    <button type="button" className="dr-student" onClick={() => onOpen(s.id)}>
      <Avatar name={s.name} size="sm" />
      <span>
        <b>{s.name}</b>
        <small>{sub}</small>
      </span>
    </button>
  );
}

function ConsultationNote({ id }: { id: string }) {
  const c = demoConsultations.find((c) => c.id === id)!,
    student = demoStudent(c.studentId);
  const { consultationNotes, saveConsultation, selectStudent } =
    useDemoAcademy();
  const [note, setNote] = useState(consultationNotes[id] || c.note),
    [saved, setSaved] = useState(false);
  const failed = useReadingStorageStatus((s) => s.failed);
  const cls = classOf(student);
  return (
    <Card className="dr-consult__note">
      <div className="dr-who">
        <Avatar name={student.name} />
        <p>
          <b>{student.name} 보호자 상담</b>
          <small className="num">
            {c.date} {c.time} · {cls.name} · {cls.teacher} 선생님
          </small>
        </p>
      </div>
      <p className="dr-topic">{c.topic}</p>
      <Field label="상담 준비 메모" hint="예시 메모예요. 이 브라우저에만 보관되고 보호자에게 전송되지 않아요.">
        <TextArea
          value={note}
          rows={6}
          onChange={(e) => {
            setNote(e.target.value);
            setSaved(false);
          }}
        />
      </Field>
      <div className="ui-form__actions">
        <Button
          onClick={() => {
            saveConsultation(id, note);
            setSaved(true);
          }}
        >
          <Check size={18} aria-hidden="true" /> 상담 메모 보관
        </Button>
        <Button
          variant="secondary"
          onClick={() => {
            selectStudent(student.id);
            useCoursewareStore.getState().setActiveRole("parent");
          }}
        >
          학생 리포트 보기 <ArrowRight size={18} aria-hidden="true" />
        </Button>
      </div>
      {saved && (
        <Notice tone={failed ? "danger" : "ok"} role="status">
          {failed
            ? "브라우저에 보관하지 못했습니다. 메모를 따로 복사해 주세요."
            : "예시 상담 메모를 이 브라우저에 보관했어요."}
        </Notice>
      )}
    </Card>
  );
}

/* 반별 최근 흐름. 리포트 집계(reportMetrics)를 반마다 한 번씩 돌린 값이다. */
function ClassTrends() {
  const { reviews, releases } = useDemoAcademy();
  const period = reportPeriods[0];
  const rows = useMemo(() => demoClasses.map((c) => {
    const records = demoReportRecords(demoStudents.filter((s) => s.classId === c.id), reviews, releases);
    return {
      c,
      week: summarizeReport(records, period.start, period.end),
      trend: reportWeeks.map((w) => summarizeReport(records, w.start, w.end).evidence.percent ?? 0),
    };
  }), [reviews, releases, period]);
  return (
    <Card title={`반별 ${period.label}`}>
      <TableWrap label="반별 최근 7일 학습 지표">
        <table className="ui-table">
          <thead>
            <tr>
              <th scope="col">반</th>
              <th scope="col">활동 제출률</th>
              <th scope="col">첫 근거 일치율</th>
              <th scope="col">최근 4주 근거 일치율</th>
              <th scope="col">설명 평균 / 8</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(({ c, week, trend }) => (
              <tr key={c.id}>
                <th scope="row">
                  <span className="dr-two"><b>{c.name}</b><small>{c.grade}학년 · {c.teacher} 선생님</small></span>
                </th>
                <td className="num">
                  <span className="dr-two"><b>{percentText(week.completion)}</b><small>{week.completion.numerator} / {week.completion.denominator}활동</small></span>
                </td>
                <td className="num">
                  <span className="dr-two"><b>{percentText(week.evidence)}</b><small>{week.evidence.numerator} / {week.evidence.denominator}응답</small></span>
                </td>
                <td><Sparkline values={trend} label={`${c.name} 주별 첫 근거 일치율 ${trend.join(", ")}퍼센트`} /></td>
                <td className="num">
                  <span className="dr-two"><b>{week.rubricAverage === null ? "—" : week.rubricAverage.toFixed(1)}</b><small>채점 {week.reviewed}건</small></span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </TableWrap>
      <p className="dr-fine">
        반마다 학년과 읽는 글이 달라요. 반끼리 순위를 매기는 표가 아니라 각 반의 흐름을 보는 표예요.
      </p>
    </Card>
  );
}

export function DirectorDemoHub({ view }: { view?: DirectorView }) {
  const tab = view || readDemoOption("view", ["overview", "classes", "reports", "analytics", "consult"] as const, "overview");
  const [classId, setClassId] = useState(() => readDemoOption("class", ["all", ...demoClasses.map((c) => c.id)], "all")),
    [query, setQuery] = useState(""),
    [consult, setConsult] = useState(demoConsultations[0].id),
    [reportFilter, setReportFilter] = useState<ReportFilter>("pending"),
    [openId, setOpenId] = useState<string | null>(null);
  const { reviews, releases, selectClass } = useDemoAcademy();
  const setRole = useCoursewareStore((s) => s.setActiveRole);
  const submitted = demoStudents.filter((s) => s.status === "submitted");
  const pending = submitted.filter((s) => !isReviewed(s, reviews));
  const students = demoStudents.filter(
    (s) =>
      (classId === "all" || s.classId === classId) && s.name.includes(query.trim()),
  );
  const inFilter = (s: DemoStudent, f: ReportFilter) =>
    f === "pending" ? !isReviewed(s, reviews) : f === "shared" ? isShared(s, releases) : isReviewed(s, reviews);
  const reports = submitted.filter((s) => inFilter(s, reportFilter));
  const classMetrics = (id: string) => demoMetrics(demoStudents.filter((s) => s.classId === id), reviews, releases);

  return (
    <>
      {tab === "overview" && (
        <>
          <PageHeader title="학원 현황" sub={`${demoAcademy.name} ${demoAcademy.branch} · ${DEMO_DATE}`} />
          {sampleNotice}
          <section className="dr-today">
            <div>
              <h2>{`${demoStudents.length}개의 생각이, 각자의 속도로 자라고 있어요.`}</h2>
              <p>
                오늘은 {pending.length}명의 응답을 검토하면 다음 배움을 이어갈
                수 있어요.
              </p>
            </div>
            <a className="ui-btn ui-btn--primary" href="#/director/reports">
              검토 현황 살펴보기<ArrowRight size={18} aria-hidden="true" />
            </a>
          </section>
          <Metrics />
          <div className="dr-grid">
            <Card className="dr-timetable" title="오늘의 수업">
              <TableWrap label="오늘의 수업">
                <table className="ui-table">
                  <thead>
                    <tr>
                      <th scope="col">시간</th>
                      <th scope="col">반과 오늘 목표</th>
                      <th scope="col">제출</th>
                      <th scope="col">검토 대기</th>
                      <th scope="col"><span className="sr-only">반 열기</span></th>
                    </tr>
                  </thead>
                  <tbody>
                    {demoClasses.map((c) => {
                      const m = classMetrics(c.id);
                      const open = () => {
                        selectClass(c.id);
                        go(`director/classes?class=${c.id}`);
                      };
                      return (
                        <tr key={c.id}>
                          <td className="num"><b>{c.time}</b></td>
                          <th scope="row">
                            <button type="button" className="dr-student" onClick={open}>
                              <span>
                                <b>{c.name}</b>
                                <small>{c.teacher} 선생님 · {c.room} · {c.grade}학년</small>
                                <small>{c.goal}</small>
                              </span>
                            </button>
                          </th>
                          <td>
                            <span className="dr-meter">
                              <Meter value={m.completed} max={m.total} label={`${c.name} 응답 제출`} />
                              <small className="num">{m.completed} / {m.total}명</small>
                            </span>
                          </td>
                          <td>{m.pending ? <Chip tone="warn">검토 {m.pending}명</Chip> : <Chip tone="ok">검토 끝</Chip>}</td>
                          <td className="dr-col-open"><IconButton label={`${c.name} 학생 보기`} onClick={open}><ChevronRight size={20} /></IconButton></td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </TableWrap>
            </Card>
            <div className="dr-side">
              <Card title="상담 일정" aside={<a className="ui-btn ui-btn--ghost" href="#/director/consult">상담 메모 준비하기<ArrowRight size={16} aria-hidden="true" /></a>}>
                <ul className="dr-upcoming">
                  {demoConsultations.map((c) => (
                    <li key={c.id}>
                      <time className="num">{c.date} {c.time}</time>
                      <span><b>{demoStudent(c.studentId).name} 보호자</b><small>{c.topic}</small></span>
                    </li>
                  ))}
                </ul>
              </Card>
              <Card title="수업 다음의 연결">
                <p>
                  제출된 답을 읽고 다음 목표를 남기면 학부모가 아이의 배움을
                  이해하기 쉬워집니다.
                </p>
                <div className="ui-form__actions">
                  <a className="ui-btn ui-btn--soft" href="#/director/reports">피드백 현황<ArrowRight size={18} aria-hidden="true" /></a>
                </div>
              </Card>
            </div>
          </div>
          <PracticeOverview onReview={() => setRole("teacher")} />
        </>
      )}

      {tab === "classes" && (
        <>
          <PageHeader title="반·학생" sub={`반 ${demoClasses.length}개 · 학생 ${demoStudents.length}명`}
            aside={<SearchField label="예시 학생 이름 검색" placeholder="이름으로 찾기" value={query} onChange={setQuery} />} />
          {sampleNotice}
          <ul className="dr-classes" aria-label="원장 반 필터">
            {demoClasses.map((c) => {
              const m = classMetrics(c.id);
              return (
                <li key={c.id}>
                  <button
                    type="button"
                    className="dr-class"
                    onClick={() => setClassId(classId === c.id ? "all" : c.id)}
                    aria-pressed={classId === c.id}
                  >
                    <span className="dr-class__head">
                      <b>{c.name}</b>
                      <small className="num">{c.time} · {c.room}</small>
                    </span>
                    <small>{c.grade}학년 · {c.teacher} 선생님</small>
                    <strong className="num">
                      {m.completed}
                      <small> / {m.total}명 제출</small>
                    </strong>
                    <Meter value={m.completed} max={m.total} label={`${c.name} 응답 제출`} />
                    <small>피드백 완료 {m.reviewed}명</small>
                  </button>
                </li>
              );
            })}
          </ul>
          <Card
            className="dr-roster"
            title={classId === "all" ? "모든 반 학생" : `${demoClasses.find((c) => c.id === classId)!.name} 학생`}
            aside={classId !== "all" && <Button variant="ghost" onClick={() => setClassId("all")}>전체 반 보기</Button>}
          >
            {students.length ? (
              <TableWrap label="반별 학생">
                <table className="ui-table">
                  <thead>
                    <tr>
                      <th scope="col">학생</th>
                      <th scope="col">출석</th>
                      <th scope="col">오늘 수업</th>
                      <th scope="col" className="dr-col-goal">다음 목표</th>
                      <th scope="col"><span className="sr-only">기록 열기</span></th>
                    </tr>
                  </thead>
                  <tbody>
                    {students.map((s) => (
                      <tr key={s.id}>
                        <th scope="row">
                          <StudentCell student={s} onOpen={setOpenId} sub={`${classOf(s).name} · ${s.grade}학년`} />
                        </th>
                        <td>{attendance[s.attendance]}</td>
                        <td><StatusChip student={s} /></td>
                        <td className="dr-col-goal">{reviews[s.id]?.next || s.focus}</td>
                        <td className="dr-col-open"><IconButton label={`${s.name} 기록 열기`} onClick={() => setOpenId(s.id)}><ChevronRight size={20} /></IconButton></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </TableWrap>
            ) : (
              <p className="dr-quiet">조건에 맞는 예시 학생이 없습니다.</p>
            )}
            <p className="dr-fine">
              학생을 누르면 오늘 기록이 열리고, 거기서 선생님 검토 화면이나 학부모 화면으로 갈 수 있어요.
            </p>
          </Card>
        </>
      )}

      {tab === "reports" && (
        <>
          <PageHeader title="리포트" sub="학습 기록이 선생님 검토를 거쳐 학부모 리포트로 이어지는 흐름" />
          {sampleNotice}
          <Metrics />
          <Card className="dr-roster">
            <FilterChips
              label="리포트 현황 필터"
              value={reportFilter}
              onChange={setReportFilter}
              options={[
                { value: "pending", label: "검토 대기", count: submitted.filter((s) => inFilter(s, "pending")).length },
                { value: "reviewed", label: "검토 완료", count: submitted.filter((s) => inFilter(s, "reviewed")).length },
                { value: "shared", label: "리포트 공개", count: submitted.filter((s) => inFilter(s, "shared")).length },
              ]}
            />
            {reports.length ? (
              <TableWrap label="학습·리포트 현황">
                <table className="ui-table">
                  <thead>
                    <tr>
                      <th scope="col">학생</th>
                      <th scope="col" className="dr-col-goal">오늘 읽은 글</th>
                      <th scope="col">선생님 검토</th>
                      <th scope="col">학부모 리포트</th>
                      <th scope="col"><span className="sr-only">기록 열기</span></th>
                    </tr>
                  </thead>
                  <tbody>
                    {reports.map((s) => (
                      <tr key={s.id}>
                        <th scope="row">
                          <StudentCell student={s} onOpen={setOpenId} sub={`${classOf(s).name} · ${classOf(s).teacher} 선생님`} />
                        </th>
                        <td className="dr-col-goal">{demoLesson(s).title}</td>
                        <td>{isReviewed(s, reviews) ? <Chip tone="ok">검토 완료</Chip> : <Chip tone="warn">검토 필요</Chip>}</td>
                        <td>
                          {isShared(s, releases)
                            ? <Chip tone="ok">공개됨</Chip>
                            : isReviewed(s, reviews)
                              ? <Button variant="soft" onClick={() => setOpenId(s.id)}>반영하기</Button>
                              : <Chip>검토 뒤 반영</Chip>}
                        </td>
                        <td className="dr-col-open"><IconButton label={`${s.name} 기록 열기`} onClick={() => setOpenId(s.id)}><ChevronRight size={20} /></IconButton></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </TableWrap>
            ) : (
              <p className="dr-quiet">현재 선택한 상태의 학생이 없습니다.</p>
            )}
            <p className="dr-fine">
              이 화면의 수치는 가상 학생의 예시 제출·검토 상태에서 집계합니다.
            </p>
          </Card>
        </>
      )}

      {tab === "analytics" && (
        <>
          <PageHeader title="학습 분석" sub="반과 기간을 골라 학습 과정을 수치로 살펴봐요."
            aside={<Button variant="secondary" className="no-print" onClick={() => window.print()}><Printer size={18} aria-hidden="true" />인쇄</Button>} />
          {sampleNotice}
          <ClassTrends />
          <DirectorQuantifiedReport />
        </>
      )}

      {tab === "consult" && (
        <>
          <PageHeader title="상담 일정" sub={`다가오는 상담 ${demoConsultations.length}건`} />
          {sampleNotice}
          <div className="dr-consult">
            <Card className="dr-consult__list" title="다가오는 상담">
              <ul>
                {demoConsultations.map((c) => (
                  <li key={c.id}>
                    <button
                      type="button"
                      className="dr-consult__item"
                      onClick={() => setConsult(c.id)}
                      aria-pressed={consult === c.id}
                    >
                      <span className="dr-consult__when num">
                        <Clock3 size={16} aria-hidden="true" />
                        {c.date} {c.time}
                      </span>
                      <b>{demoStudent(c.studentId).name} 보호자</b>
                      <small>{c.topic}</small>
                    </button>
                  </li>
                ))}
              </ul>
            </Card>
            <ConsultationNote key={consult} id={consult} />
          </div>
        </>
      )}

      <StudentDrawer id={openId} onClose={() => setOpenId(null)} />
    </>
  );
}
