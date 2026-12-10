import React, { useEffect, useId, useState } from "react";
import { ArrowDown, ArrowRight, Check, Lightbulb, RotateCcw } from "lucide-react";
import { Brand, Button, Chip, Disclosure, PublicShell, Segmented } from "../ui";
import { ObjectArt, type ObjectKey } from "../ui/art";
import { masterData } from "../data/lessonCatalog";
import { examApi, examDemo } from "../services/examApi";
import { homePath, managementPath } from "../services/examNavigation";
import type { ExamRole } from "../types/exam";
import { useGradeLessons } from "./data";
import { LessonTile } from "./parts";
import { go, useDemoGrade, type DemoRole } from "./shell";
import "./public.css";
import "./landing.css";

/**
 * 첫 화면(로그인 전). 처음 온 어른(학원 원장·학부모·선생님)에게 Read X 전체를 소개한다.
 * 페이지 글은 어른 말투(~합니다), 학생 말투(~해요)는 "아이가 보는 화면" 안에서만 쓴다.
 * 계획: docs/MAIN_PAGE_INTRO_PLAN_2026-12-10.md
 */

/* 실제 계정 서버가 있을 때는 로그인 화면으로, 체험판에서는 체험 화면으로 들어간다. */
function enter(role: DemoRole) {
  if (!examDemo && role === "director") { window.location.hash = managementPath("teacher"); return; }
  if (!examDemo && (role === "student" || role === "teacher" || role === "parent")) { window.location.hash = homePath(role as ExamRole); return; }
  go(role);
}

/* 로그인한 사람은 소개를 거치지 않고 각자 홈으로 간다(실서버만). */
function useSignedInRedirect() {
  useEffect(() => {
    if (examDemo) return;
    let current = true;
    examApi<{ user?: { role?: string } | null }>("/session").then(s => {
      const role = s?.user?.role;
      const atRoot = window.location.hash === "" || window.location.hash === "#" || window.location.hash === "#/";
      if (current && atRoot && (role === "student" || role === "teacher" || role === "parent")) window.location.replace(homePath(role));
    }).catch(() => { /* 로그인 전이거나 서버가 없으면 소개를 그대로 보여 준다. */ });
    return () => { current = false; };
  }, []);
}

/* 구역 바로가기. 주소창의 #/ 경로를 건드리지 않도록 링크 대신 버튼으로 스크롤한다. */
const sections = [
  { id: "facts", label: "소개" },
  { id: "journey", label: "배우는 방법" },
  { id: "people", label: "함께하는 사람" },
  { id: "library", label: "수업 자료" },
] as const;
type SectionId = typeof sections[number]["id"];
const scrollToSection = (id: SectionId) => {
  const target = document.getElementById(id);
  if (!target) return;
  const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  target.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
  target.querySelector<HTMLElement>("h2")?.focus({ preventScroll: true });
};
function useActiveSection() {
  const [active, setActive] = useState<SectionId | null>(null);
  useEffect(() => {
    if (typeof IntersectionObserver === "undefined") return;
    const seen = new Map<string, boolean>();
    const io = new IntersectionObserver(entries => {
      entries.forEach(e => seen.set(e.target.id, e.isIntersecting));
      setActive(sections.find(s => seen.get(s.id))?.id ?? null);
    }, { rootMargin: "-30% 0px -60% 0px" });
    sections.forEach(s => { const el = document.getElementById(s.id); if (el) io.observe(el); });
    return () => io.disconnect();
  }, []);
  return active;
}
function SectionNav({ active }: { active: SectionId | null }) {
  return <nav className="lp-nav" aria-label="첫 화면 구역">
    {sections.map(s => <button key={s.id} type="button" aria-current={active === s.id ? "true" : undefined} onClick={() => scrollToSection(s.id)}>{s.label}</button>)}
  </nav>;
}

/* ── 1. 첫 화면 ── */
const demoSentences = ["운동장에 비가 내렸어요.", "그래서 체육 수업을 교실에서 했어요."];

/** 아이가 보는 화면의 작은 체험: 시범을 보고, 까닭이 되는 문장을 직접 골라 본다. 점수는 없다. */
function MethodDemo() {
  const hintId = useId();
  const [mode, setMode] = useState<"model" | "practice">("model");
  const [picked, setPicked] = useState<number | null>(null);
  const [hint, setHint] = useState(false);
  return <div className="pb-demo">
    <p className="pb-demo__top"><Chip tone="ink">오늘의 읽는 방법</Chip><span>원인과 결과</span></p>
    <h3>‘그래서’ 앞뒤를 연결해 봐요.</h3>
    <Segmented label="읽기 시범과 연습 전환" value={mode} onChange={setMode}
      options={[{ value: "model", label: "1. 시범 보기" }, { value: "practice", label: "2. 직접 해 보기" }]} />
    {mode === "model" ? <ol className="pb-demo__model" aria-label="그래서로 연결한 두 문장">
      <li><Chip tone="warn">원인</Chip><p>{demoSentences[0]}</p></li>
      <li><Chip tone="action">결과</Chip><p><mark>그래서</mark> 체육 수업을 교실에서 했어요.</p></li>
    </ol> : <div className="pb-demo__practice" aria-label="연습 지문">
      {demoSentences.map((sentence, i) => <button key={sentence} type="button" aria-pressed={picked === i} onClick={() => setPicked(i)}>
        <span className="num">{i + 1}</span><span>{sentence}</span>{picked === i && <Check size={18} strokeWidth={3} aria-hidden="true" />}
      </button>)}
    </div>}
    <div className="pb-demo__thought" aria-live="polite">
      <Lightbulb size={20} aria-hidden="true" />
      <div>
        <b>{mode === "model" ? "이렇게 생각해요" : "체육 수업을 교실에서 한 까닭은 무엇일까요?"}</b>
        <p>{mode === "model" ? "‘그래서’ 뒤에는 일어난 일이 있어요. 앞 문장으로 돌아가니, 비가 내린 것이 까닭이네요."
          : picked === 0 ? "맞아요. 비가 내린 것이 까닭이에요. 앞의 까닭과 뒤의 결과를 연결했어요."
            : picked === 1 ? "이 문장은 일어난 결과예요. ‘그래서’ 앞 문장에서 까닭을 찾아볼까요?" : "까닭을 알려 주는 문장 하나를 눌러 보세요."}</p>
      </div>
    </div>
    <div className="pb-demo__foot">
      {mode === "model" ? <Button variant="soft" onClick={() => setMode("practice")}>나도 단서 찾아보기<ArrowRight size={18} /></Button> : <>
        <Button variant="soft" aria-expanded={hint} aria-controls={hintId} onClick={() => setHint(v => !v)}>{hint ? "힌트 접기" : "어디를 볼까요?"}</Button>
        <Button variant="ghost" onClick={() => { setPicked(null); setHint(false); }}><RotateCcw size={18} aria-hidden="true" />처음부터</Button>
      </>}
    </div>
    {mode === "practice" && hint && <p className="pb-demo__hint" id={hintId}>‘그래서’의 앞 문장에 “왜?”의 답이 있어요.</p>}
  </div>;
}

function Hero() {
  return <section className="pb-hero lp-hero" aria-labelledby="hero-title">
    <div className="pb-hero__text">
      <p className="pb-kicker">초등 1–6학년 문해력 코스웨어</p>
      <h1 id="hero-title">읽으라고 하기 전에,<br /><em>읽는 방법부터.</em></h1>
      <p className="pb-hero__lead">글을 읽어도 무슨 말인지 모르겠다는 아이에게 필요한 것은 더 많은 글이 아니라 읽는 방법입니다. Read X는 단서를 찾고 생각을 잇는 방법을 시범부터 차근차근 가르칩니다.</p>
      <div className="pb-hero__actions">
        <Button size="lg" onClick={() => enter("student")}>직접 체험해 보기<ArrowRight size={22} /></Button>
        <Button size="lg" variant="ghost" onClick={() => scrollToSection("journey")}>어떻게 배우나요?<ArrowDown size={20} aria-hidden="true" /></Button>
      </div>
      <ul className="lp-hero__points" aria-label="Read X의 특징">
        <li><Check size={18} strokeWidth={3} aria-hidden="true" />교과 개념을 담은 설명문으로 수업</li>
        <li><Check size={18} strokeWidth={3} aria-hidden="true" />선생님 검토와 피드백</li>
        <li><Check size={18} strokeWidth={3} aria-hidden="true" />가정에 보내는 배움 리포트</li>
      </ul>
    </div>
    <figure className="lp-hero__screen">
      <figcaption><Chip tone="sample">아이가 보는 화면</Chip><span>눌러서 직접 해 보세요</span></figcaption>
      <MethodDemo />
    </figure>
  </section>;
}

/* ── 2. 한눈에: 서로 다른 자산을 합산하지 않는다(docs/CONTENT.md, docs/PROJECT_STATUS.md 기준). ── */
const facts = [
  { value: "1–6학년", label: "초등 전 학년", hint: "학년군에 맞춰 글자 크기와 화면 밀도가 달라집니다" },
  { value: "144편", label: "개정 교과 읽기 지문", hint: "지문마다 수준별 글 3가지, 모두 432개" },
  { value: "4주 8회", label: "출발점에 맞춘 학습 코스", hint: "진단 뒤 오늘 할 수업이 정해집니다" },
  { value: "172 · 288", label: "진단 · 성취 확인 과제", hint: "편집 검수를 거친 평가 과제" },
];
function Facts() {
  return <section className="pb-section lp-facts" id="facts" aria-labelledby="facts-title">
    <h2 id="facts-title" className="lp-sr" tabIndex={-1}>Read X 한눈에 보기</h2>
    <dl className="lp-facts__list">
      {facts.map(f => <div key={f.label} className="lp-fact">
        <dt>{f.label}</dt>
        <dd className="lp-fact__value num">{f.value}</dd>
        <dd className="lp-fact__hint">{f.hint}</dd>
      </div>)}
    </dl>
  </section>;
}

/* ── 배우는 방법(2단계에서 '배움의 여정'으로 확장) ── */
const steps = [
  { title: "시범 보기", description: "어디를 보고 어떻게 생각하는지, 생각하는 과정을 먼저 보여 줍니다." },
  { title: "함께 읽기", description: "질문을 따라 단서를 찾고 이유를 연결합니다." },
  { title: "혼자 읽기", description: "새로운 글에 같은 읽기 방법을 스스로 적용합니다." },
  { title: "돌아보기", description: "쓴 방법과 다음에 해 볼 일을 기록으로 남깁니다." },
];
function Journey() {
  return <section className="pb-section" id="journey" aria-labelledby="journey-title">
    <div className="pb-section__head"><div>
      <h2 id="journey-title" tabIndex={-1}>시범에서 혼자 읽기까지</h2>
      <p>한 편의 수업은 네 단계로 진행됩니다. 처음에는 생각하는 과정을 보여 주고, 도움을 점점 줄여 아이가 스스로 읽게 합니다.</p>
    </div></div>
    <ol className="pb-steps">
      {steps.map((s, i) => <li key={s.title}><span className="num">{i + 1}</span><h3>{s.title}</h3><p>{s.description}</p></li>)}
    </ol>
  </section>;
}

/* ── 함께하는 사람들(3단계에서 탭과 화면 미리보기로 확장). 어른 독자 순서: 학원 → 선생님 → 학부모 → 학생 ── */
const people: { role: DemoRole; name: string; title: string; description: string; art: ObjectKey; subject: string }[] = [
  { role: "director", name: "학원", title: "학원 운영실", description: "반·학생 현황, 상담과 리포트를 한곳에서", art: "landmark", subject: "social" },
  { role: "teacher", name: "선생님", title: "선생님 수업실", description: "오늘 할 일, 응답 검토, 반 리포트", art: "bars", subject: "math" },
  { role: "parent", name: "학부모", title: "우리 아이의 배움", description: "이번 주 요약과 집에서 나눌 질문", art: "sprout", subject: "art" },
  { role: "student", name: "학생", title: "나의 배움터", description: "오늘 할 수업 하나, 막힐 때는 힌트", art: "book", subject: "lang" },
];
function People() {
  return <section className="pb-section" id="people" aria-labelledby="people-title">
    <div className="pb-section__head"><div>
      <h2 id="people-title" tabIndex={-1}>함께하는 사람들</h2>
      <p>학생의 읽기, 선생님의 지도, 가정의 대화가 하나의 기록으로 이어집니다. 각자의 공간을 둘러보세요.</p>
    </div></div>
    <ul className="pb-roles lp-roles">
      {people.map(e => <li key={e.role}>
        <button type="button" className="pb-role" onClick={() => enter(e.role)}>
          <span className="ui-cover pb-role__art" data-subject={e.subject}><ObjectArt name={e.art} /></span>
          <span className="pb-role__text"><small>{e.name}</small><strong>{e.title}</strong><span>{e.description}</span></span>
          <ArrowRight size={22} aria-hidden="true" />
        </button>
      </li>)}
    </ul>
  </section>;
}

/* ── 수업 자료(4단계에서 학년×교과 지도로 확장) ── */
function Library() {
  const [grade, setGrade] = useState(3);
  const [, setDemoGrade] = useDemoGrade();
  const cards = useGradeLessons(grade).slice(0, 4);
  return <section className="pb-section" id="library" aria-labelledby="library-title">
    <div className="pb-section__head">
      <div><h2 id="library-title" tabIndex={-1}>한 편의 글, 하나의 읽는 방법</h2><p>학년을 골라 실제 수업을 열어 보세요. 수업마다 그 글에서 연습할 읽기 방법이 하나씩 정해져 있습니다.</p></div>
      <Segmented label="미리 볼 수업 학년" value={String(grade)} onChange={v => setGrade(Number(v))}
        options={[1, 2, 3, 4, 5, 6].map(g => ({ value: String(g), label: `${g}학년` }))} />
    </div>
    <ul className="pb-shelf" aria-live="polite">
      {cards.map(card => <li key={card.id}><LessonTile card={card} onOpen={() => { setDemoGrade(grade); window.location.hash = card.href; }} /></li>)}
    </ul>
    <p className="pb-quiet">체험 기록은 이 기기에만 저장됩니다. <a href="#/features">전체 기능과 수업 자료 모두 보기</a></p>
  </section>;
}

export function Landing() {
  useSignedInRedirect();
  const active = useActiveSection();
  const total = (masterData.expository_slots_96?.length || 0) + (masterData.common_slots_36?.length || 0);
  return <PublicShell
    nav={<SectionNav active={active} />}
    actions={<Button variant="secondary" onClick={() => enter("student")}>{examDemo ? "체험 시작" : "로그인"}</Button>}
    footer={<div className="pb-foot">
      <div className="pb-foot__top">
        <Brand reverse />
        <p>읽는 방법을 알면, 읽는 힘이 자랍니다.</p>
      </div>
      <nav aria-label="운영 및 자료 메뉴">
        {!examDemo && <a href="#/legal">개인정보 처리방침·이용조건</a>}
        <a href="#/features">전체 기능 · 수업 자료</a>
        <a href="#/brand">디자인 가이드</a>
        <button type="button" onClick={() => enter("director")}>학원 운영실</button>
        <button type="button" onClick={() => enter("admin")}>콘텐츠 자료실 체험</button>
      </nav>
      <p className="pb-foot__small">Read X · 리드엑스 · 초등 1–6학년 · 기존 수업 자료 {total}개 기반</p>
    </div>}>
    {examDemo && <Disclosure className="pb-notice" summary="공개 체험판 · 가상 자료로 둘러보세요" aside={<span className="pb-quiet">이용 안내</span>}>
      <p>실명·연락처·실제 학생 기록은 입력하지 마세요. 체험 기록은 이 브라우저에 남을 수 있습니다.</p>
      <p>학생·보호자 계정, 교사 배정, 제출, 검토와 보호자 리포트를 서버에 구현하고 검증하고 있습니다. 안내문 버전별 동의·철회, 학생 이용 제어, 교사·운영자 인증앱 2단계 인증, 개인정보 조회·내보내기 기록과 권리 요청·검토 사본 제공, 일반 서비스 처리정지·해제, 운영 자료 삭제·별도 보존, 암호화 백업과 복원 후 삭제 재처리도 개발에 반영했습니다.</p>
      <p>이 공개 체험판은 실제 학원 계정과 연결되지 않습니다. 국내 운영 서버와 개인정보·보안·법률·운영 검토가 준비된 뒤 실제 이용 기능을 열 예정입니다.</p>
    </Disclosure>}

    <Hero />
    <Facts />
    <Journey />
    <People />
    <Library />

    <section className="pb-closing" aria-labelledby="closing-title">
      <div>
        <h2 id="closing-title">오늘도 한 편, 생각이 깊어지는 시간</h2>
        <p>학생의 읽기, 선생님의 지도, 가정의 대화. 하나의 배움으로 이어집니다.</p>
      </div>
      <div className="pb-closing__actions">
        <Button variant="secondary" size="lg" onClick={() => enter("student")}>직접 체험해 보기<ArrowRight size={20} /></Button>
        <a className="ui-btn ui-btn--ghost ui-btn--lg" href="#/exams">문해력 모의고사</a>
      </div>
    </section>
  </PublicShell>;
}
