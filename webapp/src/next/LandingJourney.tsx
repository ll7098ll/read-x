import React, { useEffect, useRef, useState } from "react";
import { ArrowRight, Check, Lightbulb, MessageCircle } from "lucide-react";
import { Avatar, Button, Card, Chip, Meter, Notice, SampleMark, ScreenPreview, Stages, type StageState } from "../ui";
import { masterData } from "../data/lessonCatalog";
import { Choice, Group, Passage } from "./learningParts";
import { BookTile } from "./parts";
import { lessonCloseLabel, lessonStageLabels } from "../../shared/thinking-process.mjs";

/**
 * 첫 화면의 '배움의 여정': 출발점부터 기록까지 여섯 단계.
 * 넓은 화면은 왼쪽 단계 목록 + 오른쪽에 붙어 있는 미리보기(스크롤하면 단계가 바뀐다),
 * 좁은 화면과 세로 태블릿은 단계 카드마다 미리보기를 붙여 쌓는다.
 * 미리보기는 기존 부품을 가상 자료로 그린 것이다. 기록·저장소·서버는 읽지 않는다.
 */

/* ── 미리보기(가상 자료). 학생 화면 안의 글만 학생 말투. ── */
const stages = (labels: string[], now: number) => labels.map((label, i) => ({ label, state: (i < now ? "done" : i === now ? "now" : "todo") as StageState }));

function StartPreview() {
  return <div className="lp-pv lp-pv--split">
    <div className="lp-pv__col">
      <p className="lp-pv__top"><Chip tone="ink">출발점 확인</Chip><span className="num">2 / 3</span></p>
      <Passage title="꿀벌의 춤" paragraphs={["꿀벌은 꽃을 찾으면 벌집으로 돌아와 춤을 춰요. 춤의 방향은 꽃이 있는 쪽을 알려 줘요."]} />
      <Group legend="꿀벌이 춤을 추는 까닭은 무엇일까요?">
        <Choice name="lp-pv-start" defaultChecked>친구들에게 꽃이 있는 곳을 알려 주려고</Choice>
        <Choice name="lp-pv-start">벌집을 지키려고</Choice>
        <Choice name="lp-pv-start">날개 운동을 하려고</Choice>
      </Group>
    </div>
    <Card title="나의 출발점" aside={<SampleMark />}>
      <p className="lp-pv__big">단서 짚기</p>
      <p className="lp-pv__quiet">글에서 답의 단서를 찾아 표시하는 연습부터 시작해요.</p>
      <Stages label="출발점 확인 문제" steps={stages(["1번", "2번", "3번"], 3)} />
    </Card>
  </div>;
}

const course = ["꿀벌의 춤", "그림자의 길이", "물의 여행", "씨앗의 이동", "날씨와 옷차림", "소리의 전달", "자석의 힘", "새 글 확인"];
export function CoursePreview() {
  return <div className="lp-pv">
    <div className="lp-pv__hello"><b>안녕, 하늘!</b><span>오늘은 글 한 편만 읽으면 돼요.</span></div>
    <Card className="lp-pv__today">
      <div className="lp-pv__col">
        <p className="lp-pv__top"><Chip tone="ink">오늘의 읽기</Chip><span>과학 · 3회째</span></p>
        <strong className="lp-pv__title">물의 여행</strong>
        <Stages on="today" steps={stages(lessonStageLabels, 0)} />
      </div>
      <Button size="lg">읽기 시작<ArrowRight size={22} /></Button>
    </Card>
    <Card title="나의 4주 코스" aside={<span className="lp-pv__quiet num">8회 중 2회</span>}>
      <ol className="lp-pv__course">
        {course.map((title, i) => <li key={title} data-state={i < 2 ? "done" : i === 2 ? "now" : "todo"}>
          <span className="num">{i < 2 ? <Check size={16} strokeWidth={3} /> : i + 1}</span>{title}
        </li>)}
      </ol>
    </Card>
  </div>;
}

function LessonPreview() {
  return <div className="lp-pv">
    <Stages label="수업 네 단계" steps={stages([...lessonStageLabels, lessonCloseLabel], 1)} />
    <Passage title="물의 여행" paragraphs={[
      "햇볕을 받은 바닷물은 수증기가 되어 하늘로 올라가요.",
      "하늘 높이 올라간 수증기는 차가워져서 작은 물방울이 돼요. 그래서 구름이 생겨요.",
    ]} />
    <div className="pb-demo__thought">
      <Lightbulb size={20} aria-hidden="true" />
      <div><b>같이 찾아봐요</b><p>‘그래서’ 앞 문장에 구름이 생긴 까닭이 있어요. 그 문장을 눌러 표시해 보세요.</p></div>
    </div>
  </div>;
}

function ClinicPreview() {
  return <div className="lp-pv">
    <p className="lp-pv__top"><Chip tone="action">맞춤 보충</Chip><Chip>도움 글</Chip><span>지난 수업에서 어려웠던 질문을 다시 해 봐요</span></p>
    <Passage paragraphs={["씨앗은 바람을 타고 멀리 날아가요. 왜냐하면 솜털처럼 가벼운 날개가 있기 때문이에요."]} />
    <Group legend="민들레 씨앗이 멀리 날아갈 수 있는 까닭은?">
      <Choice name="lp-pv-clinic">땅에 깊이 묻히기 때문에</Choice>
      <Choice name="lp-pv-clinic">가벼운 솜털 날개가 있기 때문에</Choice>
    </Group>
    <Notice tone="warn" title="힌트" icon={<Lightbulb size={20} />}>‘왜냐하면’ 뒤를 다시 읽어 보세요. 거기에 까닭이 있어요.</Notice>
  </div>;
}

function CheckPreview() {
  return <div className="lp-pv lp-pv--split">
    <Card title="새 글 확인" aside={<Chip tone="ok">확인됨</Chip>}>
      <p className="lp-pv__big">혼자 해냈어요</p>
      <p className="lp-pv__quiet">처음 보는 글 5편 중 4편에서 단서를 찾고 까닭을 설명했어요.</p>
      <Meter value={4} max={5} label="새 글 확인 5편 중 4편" />
      <Stages label="확인 순서" steps={stages(["새 글 확인", "새 상황 적용", "유지 확인"], 1)} />
    </Card>
    <div className="lp-pv__col">
      <p className="lp-pv__top"><Chip tone="ink">문해력 모의고사</Chip></p>
      <BookTile coverText="문해력 모의고사" title="초1~6 문해력 모의고사" meta="학년별 12~24문항 · 20~45분" href="#/student/exams" />
    </div>
  </div>;
}

function RecordPreview() {
  return <div className="lp-pv lp-pv--split">
    <Card title="선생님이 남긴 말">
      <p className="lp-pv__top"><MessageCircle size={18} aria-hidden="true" /><b>물의 여행</b><Chip tone="ok">선생님 확인</Chip></p>
      <blockquote className="lp-pv__quote">‘그래서’ 앞 문장에서 수증기가 차가워졌다는 걸 찾았어요.</blockquote>
      <div className="lp-pv__note"><Avatar name="김서현" size="sm" tone="lilac" /><p>까닭을 찾은 문장을 정확히 골랐어요. 다음에는 <b>내 말로</b> 한 번 더 바꿔 써 보세요.</p></div>
    </Card>
    <Card title="이번 주 가정 리포트" aside={<Chip>학부모</Chip>}>
      <p className="lp-pv__quiet">이번 주 아이는 원인과 결과를 잇는 읽기를 연습했습니다.</p>
      <p className="lp-pv__ask"><b>집에서 이렇게 물어보세요</b>“구름이 생기는 까닭을 글에서 어떻게 찾았니?”</p>
    </Card>
  </div>;
}

/* ── 단계 ── */
const clinicHref = `#/student/clinic/${encodeURIComponent(masterData.expository_slots_96[0]?.slot_id || "")}`;
type Step = { title: string; text: string; links: { href: string; label: string }[]; caption: string; preview: React.ReactNode };
const steps: Step[] = [
  { title: "출발점 찾기", text: "세 문제로 아이가 지금 연습할 읽기 방법을 찾습니다. 점수를 매기기보다 어디에서 막히는지를 봅니다.",
    links: [{ href: "#/student/assessment/start", label: "출발점 확인 자세히 보기" }],
    caption: "예시 화면: 출발점 확인 문항과 그 결과로 정해진 연습 목표", preview: <StartPreview /> },
  { title: "나의 코스", text: "출발점에 맞춰 4주 동안 8회 수업이 정해집니다. 아이는 매번 오늘 할 수업 하나만 보면 됩니다.",
    links: [{ href: "#/student", label: "학생 홈 자세히 보기" }],
    caption: "예시 화면: 학생 홈의 오늘의 읽기와 8회 코스 중 2회를 마친 모습", preview: <CoursePreview /> },
  { title: "오늘의 수업", text: `한 편의 수업은 ${[...lessonStageLabels, lessonCloseLabel].join(", ")} 순서로 진행됩니다. 도움을 점점 줄여 아이가 스스로 읽게 합니다.`,
    links: [{ href: "#/student/library", label: "읽기 수업 자세히 보기" }],
    caption: `예시 화면: ${lessonStageLabels[1]} 단계의 지문과 생각 안내`, preview: <LessonPreview /> },
  { title: "맞춤 보충", text: "어려워한 질문은 더 쉬운 글과 힌트로 다시 연습합니다. 같은 읽기 방법을 도움을 받아 한 번 더 익힙니다.",
    links: [{ href: clinicHref, label: "맞춤 보충 자세히 보기" }],
    caption: "예시 화면: 도움 글과 힌트가 켜진 보충 문항", preview: <ClinicPreview /> },
  { title: "확인하기", text: "처음 보는 글에서 혼자 해낼 수 있는지 확인하고, 문해력 모의고사로 실전처럼 연습합니다.",
    links: [{ href: "#/student/exams", label: "모의고사 자세히 보기" }],
    caption: "예시 화면: 새 글 확인 결과와 모의고사 표지", preview: <CheckPreview /> },
  { title: "기록과 대화", text: "아이가 남긴 근거와 설명에 선생님이 피드백을 남기고, 가정에는 이번 주 요약과 함께 나눌 질문이 전해집니다.",
    links: [{ href: "#/student/record/feedback", label: "학생 기록 자세히 보기" }, { href: "#/parent", label: "학부모 화면 자세히 보기" }],
    caption: "예시 화면: 선생님 피드백 카드와 학부모에게 가는 질문 카드", preview: <RecordPreview /> },
];
const PREVIEW = { width: 720, height: 480 };

const reduceMotion = () => !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

/** 구역 너비가 넓은지(단계 목록 + 붙은 미리보기를 나란히 둘 만큼). */
function useWide(ref: React.RefObject<HTMLElement>, min: number) {
  const [wide, setWide] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const check = () => setWide(el.clientWidth >= min);
    check();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(check);
    ro.observe(el);
    return () => ro.disconnect();
  }, [ref, min]);
  return wide;
}

export function Journey() {
  const section = useRef<HTMLElement>(null);
  const wide = useWide(section, 860);
  const [active, setActive] = useState(0);
  const items = useRef<(HTMLLIElement | null)[]>([]);
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);
  const lockUntil = useRef(0);

  // 넓은 화면: 화면 가운데 띠에 들어온 단계를 켠다.
  useEffect(() => {
    if (!wide || typeof IntersectionObserver === "undefined") return;
    const seen = new Map<number, boolean>();
    const io = new IntersectionObserver(entries => {
      entries.forEach(e => seen.set(Number((e.target as HTMLElement).dataset.step), e.isIntersecting));
      if (Date.now() < lockUntil.current) return;
      const hit = steps.findIndex((_, i) => seen.get(i));
      if (hit >= 0) setActive(hit);
    }, { rootMargin: "-45% 0px -50% 0px" });
    items.current.forEach(el => el && io.observe(el));
    return () => io.disconnect();
  }, [wide]);

  const choose = (i: number, focus = false) => {
    const reduce = reduceMotion();
    setActive(i);
    lockUntil.current = Date.now() + (reduce ? 100 : 900);
    items.current[i]?.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "center" });
    if (focus) buttons.current[i]?.focus({ preventScroll: true });
  };
  const onKey = (e: React.KeyboardEvent, i: number) => {
    const next = e.key === "ArrowDown" ? i + 1 : e.key === "ArrowUp" ? i - 1 : e.key === "Home" ? 0 : e.key === "End" ? steps.length - 1 : -1;
    if (next < 0 || next >= steps.length) return;
    e.preventDefault();
    choose(next, true);
  };

  const links = (s: Step) => <p className="lp-step__links">
    {s.links.map(l => <a key={l.href} href={l.href}>{l.label}<ArrowRight size={18} aria-hidden="true" /></a>)}
  </p>;

  return <section ref={section} className="pb-section lp-journey" id="journey" aria-labelledby="journey-title" data-wide={wide || undefined}>
    <div className="pb-section__head"><div>
      <h2 id="journey-title" tabIndex={-1}>출발점에서 기록까지, 배움의 여정</h2>
      <p>진단으로 출발점을 찾고, 4주 코스로 연습하고, 새 글로 확인합니다. 그 과정은 선생님과 가정에 기록으로 전해집니다.</p>
    </div></div>

    {wide ? <div className="lp-journey__wide">
      <ol className="lp-journey__steps">
        {steps.map((s, i) => <li key={s.title} ref={el => { items.current[i] = el; }} data-step={i} className="lp-step" data-active={active === i || undefined}>
          <h3>
            <button type="button" ref={el => { buttons.current[i] = el; }} aria-current={active === i ? "step" : undefined}
              aria-controls="lp-journey-stage" onClick={() => choose(i)} onKeyDown={e => onKey(e, i)}>
              <span className="lp-step__num num" aria-hidden="true">{i + 1}</span>
              <span>{s.title}</span>
            </button>
          </h3>
          <p>{s.text}</p>
          {links(s)}
        </li>)}
      </ol>
      <div className="lp-journey__stage" id="lp-journey-stage">
        {steps.map((s, i) => <div key={s.title} className="lp-journey__slide" data-active={active === i || undefined} aria-hidden={active === i ? undefined : true}>
          <ScreenPreview description={s.caption} {...PREVIEW}>{s.preview}</ScreenPreview>
        </div>)}
      </div>
    </div> : <ol className="lp-journey__cards">
      {steps.map((s, i) => <li key={s.title} className="lp-step lp-step--card">
        <h3><span className="lp-step__num num" aria-hidden="true">{i + 1}</span><span>{s.title}</span></h3>
        <p>{s.text}</p>
        <ScreenPreview description={s.caption} {...PREVIEW}>{s.preview}</ScreenPreview>
        {links(s)}
      </li>)}
    </ol>}
  </section>;
}
