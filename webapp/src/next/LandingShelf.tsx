import React, { useMemo, useState } from "react";
import { ArrowRight, ClipboardCheck, FileCheck2, KeyRound, LockKeyhole, Printer } from "lucide-react";
import { Chip, Disclosure, Segmented } from "../ui";
import { coverFor, subjectLabel, subjectOf, subjectsNamed, type Subject } from "../ui/art";
import { corpusLessons } from "../data/corpusReading";
import { examDemo } from "../services/examApi";
import { useGradeLessons } from "./data";
import { LessonTile } from "./parts";
import { useDemoGrade } from "./shell";

/** 첫 화면의 '서가'(학년×교과 수업 지도와 자료 카드)와 '안심하고 쓰기'. */

/*
 * 지도 숫자는 학생 서재의 '읽을 글'과 같은 원본(corpusLessons, 개정 읽기 지문)에서 센다.
 * 교과는 concept 앞의 교과 표기를 art.tsx의 대응표(subjectOf)로 바꾼 값이다. 서재 표지·교과 거르기와 같은 값이다.
 * 교과가 둘 이상 적힌 표기('음악 / 국어', '사회·과학')는 먼저 적힌 교과로 세고, 그 수는 지도 아래에 밝힌다.
 * 서재(#/student/library)에는 교과 거르기 주소가 없으므로, 칸을 누르면 그 학년으로 바꾼 뒤 학년 서재만 연다.
 */
const grades = [1, 2, 3, 4, 5, 6];
// 교과 표기는 " · " 앞까지다. 다만 '초4 과학 (…) · 초4 수학 (…)'처럼 학년 표시로 이어지는 교과는 표기에 넣는다.
const labelOf = (concept: string) => concept.split(/ · (?!초)/)[0];
function useLessonMap() {
  return useMemo(() => {
    const counts = new Map<string, number>();
    let mixed = 0;
    corpusLessons.forEach(l => {
      const subject = subjectOf(l.concept) || coverFor(`${l.concept} ${l.title}`, l.title).subject;
      counts.set(`${l.grade}:${subject}`, (counts.get(`${l.grade}:${subject}`) || 0) + 1);
      if (subjectsNamed(labelOf(l.concept)).length > 1) mixed++;
    });
    const subjects = (Object.keys(subjectLabel) as Subject[]).filter(s => grades.some(g => counts.get(`${g}:${s}`)));
    const rows = grades.map(g => {
      const lessons = corpusLessons.filter(l => l.grade === g);
      return { grade: g, cells: subjects.map(s => counts.get(`${g}:${s}`) || 0), lessons: lessons.length,
        questions: lessons.reduce((n, l) => n + (l.questions?.length || 0), 0) };
    });
    return { subjects, rows, mixed, total: corpusLessons.length };
  }, []);
}

export function Library() {
  const { subjects, rows, mixed, total } = useLessonMap();
  const [grade, setGrade] = useState(3);
  const [, setDemoGrade] = useDemoGrade();
  const cards = useGradeLessons(grade).slice(0, 4);
  const openGrade = (g: number) => { setDemoGrade(g); window.location.hash = "#/student/library"; };
  return <section className="pb-section lp-library" id="library" aria-labelledby="library-title">
    <div className="pb-section__head"><div>
      <h2 id="library-title" tabIndex={-1}>한 편의 글, 하나의 읽는 방법</h2>
      <p>초등 1–6학년 교과 내용을 담은 읽기 수업 {total}편이 학년과 교과별로 준비되어 있습니다. 칸을 누르면 그 학년의 서재가 열립니다.</p>
    </div></div>

    <div className="lp-library__grid">
      <div className="lp-map-box">
        <div className="lp-map-wrap">
          <table className="lp-map">
            <caption id="lp-map-caption" className="lp-sr">학년별·교과별 읽기 수업 수와 문항 수. 각 학년의 합계 칸을 누르면 그 학년의 서재가 열립니다.</caption>
            <thead><tr>
              <td />
              {subjects.map(s => <th key={s} scope="col"><Chip tone={s}>{subjectLabel[s]}</Chip></th>)}
              <th scope="col">합계</th>
              <th scope="col">문항</th>
            </tr></thead>
            <tbody>
              {rows.map(r => <tr key={r.grade}>
                <th scope="row">{r.grade}학년</th>
                {r.cells.map((n, i) => <td key={subjects[i]}>
                  {n ? <button type="button" className="num" tabIndex={-1} onClick={() => openGrade(r.grade)}
                    aria-label={`${r.grade}학년 ${subjectLabel[subjects[i]]} ${n}편, ${r.grade}학년 서재 열기`}>{n}</button>
                    : <span className="lp-map__none" aria-label="없음">–</span>}
                </td>)}
                <td><button type="button" className="num lp-map__sum" onClick={() => openGrade(r.grade)}
                  aria-label={`${r.grade}학년 모두 ${r.lessons}편, ${r.grade}학년 서재 열기`}>{r.lessons}</button></td>
                <td className="num lp-map__q">{r.questions}</td>
              </tr>)}
            </tbody>
          </table>
        </div>
        <p className="lp-map__note">교과가 둘 이상 적힌 수업 {mixed}편은 먼저 적힌 교과로 셌습니다.</p>
      </div>

      <ul className="lp-library__cards">
        <li><a className="lp-res" href="#/exams">
          <ClipboardCheck size={24} aria-hidden="true" />
          <span><strong>문해력 모의고사</strong><small>답안 저장과 제출, 성적, 문항별 근거와 해설까지 실전처럼 연습합니다.</small></span>
          <ArrowRight size={20} aria-hidden="true" />
        </a></li>
        <li><a className="lp-res" href="#/features?section=workbook-library">
          <Printer size={24} aria-hidden="true" />
          <span><strong>문제집 · 해설집 · 듣기 자료</strong><small>학년과 단계별로 골라 풀고, 인쇄하거나 듣기 자료를 재생합니다.</small></span>
          <ArrowRight size={20} aria-hidden="true" />
        </a></li>
      </ul>
    </div>

    <div className="lp-library__peek">
      <div className="pb-section__head">
        <div><h3 className="ui-section-title">{grade}학년 수업 미리보기</h3><p>표지를 누르면 실제 수업이 열립니다.</p></div>
        <Segmented label="미리 볼 수업 학년" value={String(grade)} onChange={v => setGrade(Number(v))}
          options={grades.map(g => ({ value: String(g), label: `${g}학년` }))} />
      </div>
      <ul className="pb-shelf" aria-live="polite">
        {cards.map(card => <li key={card.id}><LessonTile card={card} onOpen={() => { setDemoGrade(grade); window.location.hash = card.href; }} /></li>)}
      </ul>
    </div>
    <a className="lp-more" href="#/features">전체 기능 모두 보기<ArrowRight size={20} aria-hidden="true" /></a>
  </section>;
}

/*
 * '안심하고 쓰기' 문구는 첫 화면 체험판 안내와 docs/PROJECT_STATUS.md에 적힌 사실만 쓴다.
 * 기능은 "개발에 반영", 운영 준비 통제(23개)는 아직 미완료이므로 모든 칸에 "준비 중"을 단다.
 */
const trust = [
  { icon: LockKeyhole, title: "기록은 학원 안에서만", text: "학생·보호자 계정, 교사 배정, 제출과 검토 기록을 학원 계정 서버에서 관리하도록 개발했습니다. 개인정보를 조회하거나 내보내면 그 기록이 남습니다. 체험판 기록은 이 브라우저에만 남고 서버 기록과 섞이지 않습니다." },
  { icon: FileCheck2, title: "보호자 동의와 철회", text: "안내문 버전별 동의와 철회, 학생 이용 제어를 개발에 반영했습니다. 권리 요청과 검토 사본 제공, 일반 서비스 처리정지와 해제도 함께 다룹니다." },
  { icon: KeyRound, title: "선생님·운영자 2단계 인증", text: "선생님과 운영자는 인증앱으로 2단계 인증을 하도록 개발했습니다. 운영 자료의 삭제·별도 보존과 암호화 백업, 복원 후 삭제 재처리도 반영했습니다." },
];

export function Trust() {
  return <section className="pb-section lp-trust" id="trust" aria-labelledby="trust-title">
    <div className="pb-section__head"><div>
      <h2 id="trust-title" tabIndex={-1}>안심하고 쓰기</h2>
      <p>아이의 기록을 다루는 서비스이므로 지켜야 할 것을 먼저 만들고 있습니다. 아래 기능은 개발에 반영했고, 실제 운영을 위한 점검은 아직 진행 중입니다.</p>
    </div></div>
    <ul className="lp-trust__list">
      {trust.map(t => <li key={t.title} className="lp-trust__item">
        <span className="lp-trust__icon"><t.icon size={24} aria-hidden="true" /></span>
        <h3>{t.title}</h3>
        <p>{t.text}</p>
        <Chip tone="warn">운영 준비 중</Chip>
      </li>)}
    </ul>
    <p className="pb-quiet">국내 운영 서버와 개인정보·보안·법률·운영 검토가 준비된 뒤 실제 이용 기능을 열 예정입니다.</p>
    {examDemo && <Disclosure className="pb-notice" summary="공개 체험판 이용 안내" aside={<span className="pb-quiet">자세히</span>}>
      <p>실명·연락처·실제 학생 기록은 입력하지 마세요. 체험 기록은 이 브라우저에 남을 수 있습니다.</p>
      <p>학생·보호자 계정, 교사 배정, 제출, 검토와 보호자 리포트를 서버에 구현하고 검증하고 있습니다. 안내문 버전별 동의·철회, 학생 이용 제어, 교사·운영자 인증앱 2단계 인증, 개인정보 조회·내보내기 기록과 권리 요청·검토 사본 제공, 일반 서비스 처리정지·해제, 운영 자료 삭제·별도 보존, 암호화 백업과 복원 후 삭제 재처리도 개발에 반영했습니다.</p>
      <p>이 공개 체험판은 실제 학원 계정과 연결되지 않습니다. 국내 운영 서버와 개인정보·보안·법률·운영 검토가 준비된 뒤 실제 이용 기능을 열 예정입니다.</p>
    </Disclosure>}
  </section>;
}
