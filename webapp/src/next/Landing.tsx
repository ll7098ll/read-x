import React, { useEffect, useId, useState } from "react";
import { ArrowDown, ArrowRight, Check, Lightbulb, RotateCcw } from "lucide-react";
import { Brand, Button, Chip, Disclosure, PublicShell, Segmented } from "../ui";
import { masterData } from "../data/lessonCatalog";
import { firebaseMode } from "../services/appMode";
import { examApi, examDemo } from "../services/examApi";
import { homePath, managementPath } from "../services/examNavigation";
import type { ExamRole } from "../types/exam";
import { go, type DemoRole } from "./shell";
import { Journey } from "./LandingJourney";
import { LessonAnatomy } from "./LandingLesson";
import { People } from "./LandingPeople";
import { Library, Trust } from "./LandingShelf";
import "./public.css";
import "./landing.css";

/**
 * 첫 화면(로그인 전). 처음 온 어른(학원 원장·학부모·선생님)에게 Read X 전체를 소개한다.
 * 페이지 글은 어른 말투(~합니다), 학생 말투(~해요)는 "아이가 보는 화면" 안에서만 쓴다.
 * 계획: docs/MAIN_PAGE_INTRO_PLAN_2026-12-10.md
 */

/* 실제 계정 서버가 있을 때는 로그인 화면으로, 체험판에서는 체험 화면으로 들어간다. Firebase 빌드는 자체 로그인 화면으로 간다. */
function enter(role: DemoRole) {
  if (firebaseMode) { go("login"); return; }
  if (!examDemo && role === "director") { window.location.hash = managementPath("teacher"); return; }
  if (!examDemo && (role === "student" || role === "teacher" || role === "parent")) { window.location.hash = homePath(role as ExamRole); return; }
  go(role);
}

/* 로그인한 사람은 소개를 거치지 않고 각자 홈으로 간다(실서버만). */
function useSignedInRedirect() {
  useEffect(() => {
    // Firebase 빌드에는 로컬 계정 서버가 없다. 로그인한 사람은 FirebaseAuthGate가 홈으로 보낸다.
    if (examDemo || firebaseMode) return;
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
  { id: "lesson", label: "수업 들여다보기" },
  { id: "people", label: "함께하는 사람" },
  { id: "library", label: "수업 자료" },
  { id: "trust", label: "안심하고 쓰기" },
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
    <p className="pb-demo__title">‘그래서’ 앞뒤를 연결해 봐요.</p>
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
      <figcaption><Chip tone="sample">아이가 보는 화면</Chip><span>눌러서 직접 해 볼 수 있습니다</span></figcaption>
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

/* ── 배움의 여정: LandingJourney.tsx ── */

/* ── 수업 들여다보기: LandingLesson.tsx, 함께하는 사람들: LandingPeople.tsx ── */

/* ── 서가·안심하고 쓰기: LandingShelf.tsx ── */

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
        {!examDemo && !firebaseMode && <a href="#/legal">개인정보 처리방침·이용조건</a>}
        <a href="#/features">전체 기능 · 수업 자료</a>
        <a href="#/brand">디자인 가이드</a>
        <button type="button" onClick={() => enter("director")}>학원 운영실</button>
        <button type="button" onClick={() => enter("admin")}>콘텐츠 자료실 체험</button>
      </nav>
      <p className="pb-foot__small">Read X · 리드엑스 · 초등 1–6학년 · 기존 수업 자료 {total}개 기반</p>
    </div>}>
    {examDemo && <Disclosure className="pb-notice" summary="공개 체험판 · 모든 자료는 가상 자료입니다" aside={<span className="pb-quiet">이용 안내</span>}>
      <p>실명·연락처·실제 학생 기록은 입력하지 마세요. 자세한 안내는 아래 <button type="button" className="lp-inline-link" onClick={() => scrollToSection("trust")}>안심하고 쓰기</button>에 있습니다.</p>
    </Disclosure>}

    <Hero />
    <Facts />
    <Journey />
    <LessonAnatomy />
    <People onEnter={enter} />
    <Library />
    <Trust />

    <section className="pb-closing" aria-labelledby="closing-title">
      <div>
        <h2 id="closing-title">오늘도 한 편, 생각이 깊어지는 시간</h2>
        <p>학생의 읽기, 선생님의 지도, 가정의 대화. 하나의 배움으로 이어집니다.</p>
      </div>
      <div className="pb-closing__actions">
        <Button variant="secondary" size="lg" onClick={() => enter("student")}>직접 체험해 보기<ArrowRight size={20} /></Button>
        <nav className="lp-closing__roles" aria-label="역할별 공간">
          <span aria-hidden="true">역할별로 둘러보기</span>
          <button type="button" onClick={() => enter("student")}>학생</button>
          <button type="button" onClick={() => enter("teacher")}>선생님</button>
          <button type="button" onClick={() => enter("parent")}>학부모</button>
        </nav>
      </div>
    </section>
  </PublicShell>;
}
