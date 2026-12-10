import { RubricProfile } from "./QuantifiedReport";
import {
  demoReportRecords,
  reportPeriods,
  reportWeeks,
  baselineRubric,
} from "../../data/demoReportRecords";
import {
  summarizeReport,
  rubricCriteria,
  validRubric,
  type Rubric,
} from "../../services/reportMetrics";
import React, { useMemo, useState } from "react";
import { ArrowRight, Check, ChevronRight } from "lucide-react";
import {
  Avatar, Button, Card, Checkbox, Chip, Disclosure, EmptyState, Field, FilterChips, IconButton, Notice, SampleMark,
  SearchField, Select, Sparkline, Stat, TextArea,
} from "../../ui";
import { Cover, SceneShelf } from "../../ui/art";
import {
  demoAcademy,
  demoClasses,
  demoStudents,
  demoLesson,
  demoMetrics,
  DEMO_DATE,
  type DemoStudent,
} from "../../data/demoAcademy";
import { useDemoAcademy } from "../../store/useDemoAcademy";
import { useCoursewareStore } from "../../store/useCoursewareStore";
import { useReadingStorageStatus } from "../../store/useReadingWorkspace";
import type { RoleType } from "../../types/courseware";
import "../../next/academy.css";

/** 가상 학원(학생 24명, 반 4개)의 수업·검토·리포트 흐름. 모두 예시 자료이고, 저장은 이 브라우저에만 남는다. */

export function DemoContext({
  role,
}: {
  role: "director" | "teacher" | "parent";
}) {
  const setRole = useCoursewareStore((s) => s.setActiveRole);
  return (
    <Notice tone="sample" className="ad-context no-print" title={<>운영 체험 · 예시 데이터 <span className="ad-context__name">{demoAcademy.name}</span></>}
      action={<label className="ad-context__role">
        <span>다른 역할로 보기</span>
        <Select aria-label="운영 체험 역할" value={role} onChange={(e) => setRole(e.target.value as RoleType)}>
          <option value="director">학원 원장</option>
          <option value="teacher">담당 교사</option>
          <option value="parent">학부모</option>
        </Select>
      </label>}>
      가상 학생 24명의 수업·피드백·리포트가 연결되어 있어요. {DEMO_DATE} 기준
    </Notice>
  );
}

export function DemoClassPicker() {
  const { selectedClassId, selectClass } = useDemoAcademy();
  const cls = demoClasses.find((c) => c.id === selectedClassId)!;
  return (
    <div className="ad-picker no-print">
      <FilterChips label="예시 반 선택" value={selectedClassId} onChange={selectClass}
        options={demoClasses.map((c) => ({ value: c.id, label: `${c.name} · ${c.grade}학년` }))} />
      <p className="ad-picker__meta"><SampleMark />{cls.teacher} 선생님 · {cls.time} · {cls.room}</p>
    </div>
  );
}

export function DemoStatus({ student: s }: { student: DemoStudent }) {
  const reviews = useDemoAcademy((x) => x.reviews);
  const reviewed = s.reviewed || !!reviews[s.id];
  return (
    <Chip tone={s.status === "submitted" ? (reviewed ? "ok" : "warn") : s.status === "learning" ? "action" : undefined}>
      {s.status === "submitted"
        ? reviewed
          ? "검토 완료"
          : "검토 필요"
        : s.status === "learning"
          ? "학습 중"
          : "수업 예정"}
    </Chip>
  );
}

export function DemoMetrics({
  students = demoStudents,
}: {
  students?: DemoStudent[];
}) {
  const { reviews, releases } = useDemoAcademy();
  const m = demoMetrics(students, reviews, releases);
  return (
    <div className="ui-stats ad-metrics">
      <Stat value={`${m.present} / ${m.total}`} label="오늘의 출석" hint="예시 출석부 · 지각 포함" />
      <Stat value={`${m.completed} / ${m.total}`} label="응답 제출" hint="오늘 배정된 수업 기준" />
      <Stat value={`${m.pending}명`} label="교사 검토 대기" hint="답과 근거를 함께 확인해요" tone={m.pending ? "warn" : undefined} />
      <Stat value={`${m.shared}명`} label="리포트 공개" hint="학부모 체험 화면에 연결" />
    </div>
  );
}

export function DemoStudentList({
  students,
  onSelect,
  selectedId,
}: {
  students: DemoStudent[];
  onSelect: (s: DemoStudent) => void;
  selectedId?: string;
}) {
  return (
    <ul className="ad-students">
      {students.map((s) => (
        <li key={s.id}>
          <button type="button" className="ad-student" onClick={() => onSelect(s)} aria-pressed={selectedId === s.id}>
            <Avatar name={s.name} size="sm" />
            <span className="ad-student__name">
              <b>{s.name}</b>
              <small>
                {s.grade}학년 · {s.focus}
              </small>
            </span>
            <DemoStatus student={s} />
            <ChevronRight size={18} aria-hidden="true" />
          </button>
        </li>
      ))}
    </ul>
  );
}

export function DemoStageProfile({ student: s }: { student: DemoStudent }) {
  const { reviews, releases } = useDemoAcademy();
  const p = reportPeriods[0];
  return (
    <RubricProfile
      summary={summarizeReport(
        demoReportRecords([s], reviews, releases),
        p.start,
        p.end,
      )}
    />
  );
}

export function DemoEvidence({ student: s }: { student: DemoStudent }) {
  const lesson = demoLesson(s);
  return (
    <div className="ad-evidence">
      <p className="ad-evidence__src">
        {lesson.title} · 본문 v{lesson.version}
      </p>
      <h3>{lesson.question}</h3>
      <Disclosure summary="함께 읽은 글 펼쳐보기">
        {lesson.paragraphs.map((paragraph, index) => (
          <p key={index} className="ad-evidence__para">
            <b>{index + 1}문단</b> {paragraph}
          </p>
        ))}
      </Disclosure>
      <div className="ad-evidence__step" data-kind="before">
        <span>처음 쓴 설명</span>
        <p>{s.initialAnswer}</p>
      </div>
      <div className="ad-evidence__step" data-kind="quote">
        <span>다시 살펴본 본문 근거</span>
        <blockquote>“{lesson.evidence}”</blockquote>
      </div>
      <div className="ad-evidence__step" data-kind="after">
        <span>연습 후 내 말로 설명</span>
        <p>{s.revisedAnswer}</p>
      </div>
      <p className="ad-evidence__help">
        연습 과정 예시 · {s.help} · 처음 응답과 수정한 응답을 구분합니다.
      </p>
    </div>
  );
}

export function TeacherDemoOverview({
  onTab,
}: {
  onTab: (tab: string) => void;
}) {
  const { selectedClassId, selectStudent } = useDemoAcademy();
  const cls = demoClasses.find((c) => c.id === selectedClassId)!;
  const students = demoStudents.filter((s) => s.classId === selectedClassId);
  const lesson = demoLesson(students[0]);
  return (
    <>
      <DemoClassPicker />
      <DemoMetrics students={students} />
      <div className="ad-columns">
        <Card title={`${cls.name}의 읽기 시간`} aside={<Chip>{cls.time} · {cls.room}</Chip>}>
          <div className="ad-lesson">
            <Cover text={`과학 ${lesson.title}`} className="ad-lesson__cover" />
            <div>
              <small>
                {cls.grade}학년 과학 · {cls.teacher} 선생님
              </small>
              <h3>{lesson.title}</h3>
              <p>{cls.goal}</p>
            </div>
          </div>
          <DemoStudentList
            students={students}
            onSelect={(s) => {
              selectStudent(s.id);
              onTab("review");
            }}
          />
        </Card>
        <Card title="오늘은 이 생각을 함께 살펴보세요" className="ad-next">
          <p>
            근거 문장을 찾았더라도, 그 문장이 답과 어떻게 연결되는지 설명했는지
            확인해 주세요.
          </p>
          <div className="ad-tasknote">
            <b>검토할 때 세 가지</b>
            <ol>
              <li>처음 쓴 답과 고친 답 비교</li>
              <li>본문 근거와 받은 도움 확인</li>
              <li>다음 글에서 연습할 한 가지 선택</li>
            </ol>
          </div>
          <Button variant="soft" block onClick={() => onTab("review")}>
            학생 응답 검토하기 <ArrowRight size={18} />
          </Button>
          <Button variant="secondary" block onClick={() => onTab("library")}>
            다음 수업 준비하기 <ArrowRight size={18} />
          </Button>
        </Card>
      </div>
    </>
  );
}

export function ReviewEditor({ student: s }: { student: DemoStudent }) {
  const { reviews, releases, saveReview, releaseReport } = useDemoAcademy();
  const [note, setNote] = useState(reviews[s.id]?.note || s.teacherNote),
    [next, setNext] = useState(reviews[s.id]?.next || s.focus),
    [message, setMessage] = useState("");
  const [ratings, setRatings] = useState<(number | "")[]>(
    reviews[s.id]?.rubric || baselineRubric(s) || ["", "", "", ""],
  );
  const rubricReady = validRubric(ratings);
  const partialRubric = ratings.some((v) => v !== "") && !rubricReady;
  const failed = useReadingStorageStatus((s) => s.failed);
  const reviewed = !!reviews[s.id] || s.reviewed,
    shared = !!releases[s.id] || s.published;
  const openParent = () => {
    useDemoAcademy.getState().selectStudent(s.id);
    useCoursewareStore.getState().setActiveRole("parent");
  };
  const rubricDirty =
    JSON.stringify(ratings) !==
    JSON.stringify(
      reviews[s.id]?.rubric || baselineRubric(s) || ["", "", "", ""],
    );
  const dirty =
    rubricDirty ||
    note !== (reviews[s.id]?.note || s.teacherNote) ||
    next !== (reviews[s.id]?.next || s.focus);
  return (
    <Card className="ad-editor" title={`${s.name}의 생각을 살펴봐요`} aside={<DemoStatus student={s} />}>
      {s.status !== "submitted" ? (
        <EmptyState art={<SceneShelf />}
          title={s.status === "learning"
            ? "지금 읽고 생각을 정리하고 있어요"
            : "아직 수업을 시작하기 전이에요"}>
          제출된 예시 학생을 선택하면 답·근거·피드백 흐름을 체험할 수
          있습니다.
        </EmptyState>
      ) : (
        <>
          <DemoEvidence student={s} />
          <fieldset className="ad-rubric">
            <legend>수정 응답의 기준별 채점 · 각 0~2점</legend>
            <p>
              본문과 학생의 설명을 대조해 판단해 주세요. 네 항목을 모두 선택하면
              설명 점수에 반영됩니다.
            </p>
            <div className="ad-rubric__grid">
              {rubricCriteria.map((c, i) => (
                <Field key={c.name} label={c.name}>
                  <Select
                    aria-label={`${c.name} 점수`}
                    value={ratings[i]}
                    onChange={(e) => {
                      setRatings((old) =>
                        old.map((v, j) =>
                          i === j
                            ? e.target.value === ""
                              ? ""
                              : Number(e.target.value)
                            : v,
                        ),
                      );
                      setMessage("");
                    }}
                  >
                    <option value="">미채점</option>
                    {c.levels.map((l, n) => (
                      <option key={n} value={n}>
                        {n}점 · {l}
                      </option>
                    ))}
                  </Select>
                </Field>
              ))}
            </div>
            <strong className="ad-rubric__total num">
              {rubricReady
                ? `${ratings.reduce<number>((n, v) => n + Number(v), 0)} / 8점`
                : "기준별 채점 대기"}
            </strong>
            {partialRubric && <p className="ad-rubric__warn" role="status">채점하려면 네 항목을 모두 선택해 주세요.</p>}
          </fieldset>
          <div className="ui-form">
            <Field label="학생에게 남길 피드백">
              <TextArea
                rows={4}
                value={note}
                onChange={(e) => {
                  setNote(e.target.value);
                  setMessage("");
                }}
              />
            </Field>
            <Field label="다음 수업의 한 가지 목표">
              <Select
                value={next}
                onChange={(e) => {
                  setNext(e.target.value);
                  setMessage("");
                }}
              >
                <option>근거와 설명을 이어 말하기</option>
                <option>새 글에서 스스로 적용하기</option>
                <option>질문의 조건을 다시 확인하기</option>
              </Select>
            </Field>
            <div className="ui-form__actions">
              <Button
                disabled={!note.trim() || partialRubric}
                onClick={() => {
                  if (
                    saveReview(
                      s.id,
                      note,
                      next,
                      rubricReady ? (ratings as Rubric) : undefined,
                    )
                  )
                    setMessage(
                      "검토를 저장했어요. 이 브라우저의 예시 현황에 반영됩니다.",
                    );
                }}
              >
                <Check size={18} strokeWidth={3} /> 검토 저장
              </Button>
              <Button
                variant="secondary"
                disabled={!reviewed || dirty || shared}
                onClick={() => {
                  if (releaseReport(s.id))
                    setMessage(
                      "학부모 체험 리포트에 반영했어요. 실제 알림은 발송되지 않습니다.",
                    );
                }}
              >
                {shared ? "리포트 반영됨" : "학부모 리포트에 반영"}
              </Button>
              <Button variant="ghost" onClick={openParent}>
                이 학생의 학부모 화면 <ArrowRight size={16} />
              </Button>
            </div>
          </div>
          {message && (
            <Notice tone="ok" role="status">
              {message}
            </Notice>
          )}
          {failed && (
            <Notice tone="danger">
              기기 저장을 사용할 수 없습니다. 창을 닫기 전에 메모를 복사해
              주세요.
            </Notice>
          )}
          <p className="ad-fine">
            체험용 피드백입니다. 변경 내용은 이 브라우저에서만 보관되며, 실제
            학생·학부모에게 전송되지 않습니다.
          </p>
        </>
      )}
    </Card>
  );
}

export function TeacherDemoReview() {
  const { selectedClassId, selectedStudentId, selectStudent, reviews } =
    useDemoAcademy();
  const [pendingOnly, setPendingOnly] = useState(false);
  const students = demoStudents.filter((s) => s.classId === selectedClassId);
  const selected =
    students.find((s) => s.id === selectedStudentId) || students[0];
  const visible = pendingOnly
    ? students.filter(
        (s) => s.status === "submitted" && !s.reviewed && !reviews[s.id],
      )
    : students;
  /* 좁은 화면에서는 목록 아래에 검토 칸이 놓인다. 학생을 고르면 검토 칸으로 내려 준다. */
  const select = (s: DemoStudent) => {
    selectStudent(s.id);
    const list = document.getElementById("ad-review-list"), editor = document.getElementById("ad-review-editor");
    if (list && editor && editor.offsetTop > list.offsetTop + 8)
      requestAnimationFrame(() => editor.scrollIntoView({ block: "start", behavior: "smooth" }));
  };
  return (
    <>
      <DemoClassPicker />
      <div className="ad-review">
        <Card className="ad-review__list" id="ad-review-list" title="학생 응답" aside={<span className="ad-count num">{visible.length}명</span>}>
          <Checkbox
            label="검토가 필요한 학생만"
            checked={pendingOnly}
            onChange={(e) => {
              setPendingOnly(e.target.checked);
              if (e.target.checked) {
                const firstPending = students.find(
                  (s) =>
                    s.status === "submitted" && !s.reviewed && !reviews[s.id],
                );
                if (firstPending) selectStudent(firstPending.id);
              }
            }}
          />
          <DemoStudentList
            students={visible}
            selectedId={selected.id}
            onSelect={select}
          />
          {!visible.length && <p className="ad-fine">이 반의 검토를 모두 마쳤어요.</p>}
        </Card>
        <div id="ad-review-editor" className="ad-review__editor">
          <ReviewEditor key={selected.id} student={selected} />
        </div>
      </div>
    </>
  );
}

type RosterFilter = "all" | "pending" | "reviewed" | "waiting";
const attendanceLabel = { present: "출석", late: "지각", expected: "출석 전" } as const;

/** 반 학생 표. 한 줄을 누르면 onOpen(없으면 onReview)을 부른다. */
export function TeacherDemoRoster({ onReview, onOpen }: { onReview: () => void; onOpen?: (s: DemoStudent) => void }) {
  const { selectedClassId, selectStudent, reviews, releases } = useDemoAcademy();
  const [filter, setFilter] = useState<RosterFilter>("all");
  const [query, setQuery] = useState("");
  const students = demoStudents.filter((s) => s.classId === selectedClassId);
  const reviewed = (s: DemoStudent) => s.reviewed || !!reviews[s.id];
  const match = (s: DemoStudent, f: RosterFilter) => f === "all"
    || (f === "pending" ? s.status === "submitted" && !reviewed(s) : f === "reviewed" ? s.status === "submitted" && reviewed(s) : s.status !== "submitted");
  const shown = students.filter((s) => match(s, filter) && (!query.trim() || s.name.includes(query.trim())));
  /* 숫자는 리포트와 같은 예시 활동 기록에서 계산한다. */
  const numbers = useMemo(() => Object.fromEntries(students.map((s) => {
    const rows = demoReportRecords([s], reviews, releases);
    const recent = summarizeReport(rows, reportPeriods[0].start, reportPeriods[0].end);
    return [s.id, {
      trend: reportWeeks.map((w) => summarizeReport(rows, w.start, w.end).evidence.percent ?? 0),
      done: `${recent.submitted} / ${recent.assigned}`,
      rubric: recent.rubricAverage === null ? "—" : `${recent.rubricAverage.toFixed(1)} / 8`,
    }];
  })), [selectedClassId, reviews, releases]);
  const open = (s: DemoStudent) => {
    selectStudent(s.id);
    if (onOpen) onOpen(s); else onReview();
  };
  const count = (f: RosterFilter) => students.filter((s) => match(s, f)).length;
  return (
    <>
      <DemoClassPicker />
      <div className="ad-bar">
        <FilterChips label="학생 거르기" value={filter} onChange={setFilter} options={[
          { value: "all", label: "모든 학생", count: students.length },
          { value: "pending", label: "검토 필요", count: count("pending") },
          { value: "reviewed", label: "검토 완료", count: count("reviewed") },
          { value: "waiting", label: "아직 제출 전", count: count("waiting") },
        ]} />
        <SearchField label="학생 이름 찾기" value={query} onChange={setQuery} />
      </div>
      <Card className="ad-roster">
        {shown.length ? <table className="ui-table">
          <thead><tr>
            <th scope="col">학생</th><th scope="col">오늘 응답</th><th scope="col" className="ad-col-att">출석</th>
            <th scope="col" className="ad-col-done">최근 7일 제출</th>
            <th scope="col" className="ad-col-trend">최근 4주 근거 찾기</th><th scope="col" className="ad-col-score">설명 점수</th>
            <th scope="col"><span className="sr-only">기록 열기</span></th>
          </tr></thead>
          <tbody>
            {shown.map((s) => {
              const n = numbers[s.id];
              return <tr key={s.id}>
                <th scope="row">
                  <button type="button" className="ad-rowbtn" onClick={() => open(s)}>
                    <Avatar name={s.name} size="sm" />
                    <span><b>{s.name}</b><small>{s.focus}</small></span>
                  </button>
                </th>
                <td><DemoStatus student={s} /></td>
                <td className="ad-col-att">{attendanceLabel[s.attendance]}</td>
                <td className="ad-col-done num">{n.done}</td>
                <td className="ad-col-trend"><Sparkline values={n.trend} label={`주마다 첫 응답에서 근거를 맞게 찾은 비율 ${n.trend.join(", ")}퍼센트`} /></td>
                <td className="ad-col-score num">{n.rubric}</td>
                <td className="ad-col-open"><IconButton label={`${s.name} 기록 열기`} onClick={() => open(s)}><ChevronRight size={20} /></IconButton></td>
              </tr>;
            })}
          </tbody>
        </table> : <EmptyState art={<SceneShelf />} title="여기에 맞는 학생이 없어요"
          action={<Button variant="soft" onClick={() => { setFilter("all"); setQuery(""); }}>모든 학생 보기</Button>} />}
      </Card>
    </>
  );
}
