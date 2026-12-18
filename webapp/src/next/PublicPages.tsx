import React, { useEffect, useState } from "react";
import { ArrowRight, BookOpen, Building2, Download, GraduationCap, HeartHandshake, Layers, Printer } from "lucide-react";
import { Brand, Busy, Button, Card, Chip, Disclosure, EmptyState, Field, FilterChips, Meter, Notice, PageHeader, PublicShell, SearchField, Segmented, Stages, Stat, Tabs, TextInput } from "../ui";
import { Cover, SceneDone, SceneShelf } from "../ui/art";
import { masterData } from "../data/lessonCatalog";
import { PublicPrivacyNotice } from "../components/admin/PrivacyPanel";
import "./public.css";
import { lessonStageLabels } from "../../shared/thinking-process.mjs";

/** 로그인 없이 보는 화면: 첫 화면, 전체 기능, 개인정보 안내, 디자인 가이드. */

export { Landing } from "./Landing";

/* ── 전체 기능 ── */
type Audience = "all" | "student" | "teacher" | "parent" | "director" | "content";
type Tool = { title: string; description: string; href: string };
const firstCommon = masterData.common_slots_36[0];
const firstLesson = masterData.expository_slots_96[0];
const groups: { id: Exclude<Audience, "all">; title: string; icon: typeof BookOpen; tools: Tool[] }[] = [
  { id: "student", title: "학생의 배움", icon: BookOpen, tools: [
    { title: "학년별 읽기 수업", description: "초1~6 글을 고르고 시범 보기·같이 해보기·스스로 읽기를 시작해요.", href: "#/student/library" },
    { title: "읽는 방법 연습", description: "본문의 근거와 내 판단을 연결하는 단계별 읽기예요.", href: "#/student/progressive" },
    { title: "생각 과정 수업", description: "근거 표시·사고구술·도해·쓰기를 한 흐름으로 연습해요.", href: "#/student/journey" },
    { title: "교과 글 찾기", description: "학년·교과·세부목표에 맞는 지문과 수준별 글을 찾아요.", href: "#/student/library/all" },
    { title: "공통 기초 활동", description: "읽기와 표현에 필요한 기초 활동을 연습해요.", href: `#/student/common/${encodeURIComponent(firstCommon.code)}` },
    { title: "맞춤 보충 연습", description: "읽기에서 어려웠던 부분을 도움을 받으며 다시 살펴요.", href: `#/student/clinic/${encodeURIComponent(firstLesson.slot_id)}` },
    { title: "읽기 출발점 확인", description: "세 문제로 지금 연습할 읽기 목표를 살펴봐요(예시).", href: "#/student/assessment/start" },
    { title: "문해력 모의고사", description: "초1~6 학년별 시험지로 답안 저장·제출·성적·해설을 확인해요.", href: "#/student/exams" },
    { title: "초5·6 미니 모의고사", description: "짧은 평가와 보충학습, 새로운 글의 확인을 이어가요.", href: "#/student/assessment?view=exams" },
    { title: "목표와 새 글 확인", description: "읽기 목표별 증거와 다음에 확인할 새 글을 살펴요.", href: "#/student/assessment?view=goals" },
    { title: "나의 성적과 학습이력", description: "평가 결과와 날짜별 활동을 돌아보고 내보낼 수 있어요.", href: "#/student/assessment?view=history" },
    { title: "생각 기록과 피드백", description: "내가 남긴 근거·설명·생각의 변화를 모아 봐요.", href: "#/student/record/feedback" },
    { title: "내 단어장", description: "읽으며 모은 낱말을 다시 살펴봐요.", href: "#/student/words/saved" },
    { title: "낱말 맞히기", description: "읽은 글의 낱말 뜻을 혼자 맞혀 보며 익혀요.", href: "#/student/words/game" },
    { title: "교과 지도", description: "교과별 수업을 지도에서 골라 열어요.", href: "#/student/library/map" },
  ] },
  { id: "teacher", title: "선생님의 수업실", icon: GraduationCap, tools: [
    { title: "수업 준비와 기기 내 배정", description: "지문과 활동을 검토하고 같은 브라우저의 체험 과제에 연결해요.", href: "#/teacher/assign" },
    { title: "학생 응답 검토", description: "이 기기에 남긴 답과 근거를 읽고 검토 메모를 남겨요.", href: "#/teacher/responses" },
    { title: "학습 리포트", description: "생각 과정 기록과 가상 학급의 리포트를 확인해요.", href: "#/teacher/reports" },
    { title: "우리 반 관리 체험", description: "가상 학급의 명단과 수업 흐름을 살펴봐요.", href: "#/teacher/class" },
    { title: "모의고사 운영 체험", description: "시험지 검토·기기 내 배정·문항 분석·보충학습을 열어요.", href: "#/teacher/exams" },
    { title: "교과 자료실", description: "교과 글과 읽기 수준 검토 자료를 찾아요.", href: "#/teacher/library/curriculum" },
  ] },
  { id: "parent", title: "가정에서 함께", icon: HeartHandshake, tools: [
    { title: "배움 요약", description: "이 기기의 학습 기록과 가상 리포트를 살펴봐요.", href: "#/parent" },
    { title: "아이의 생각 기록", description: "근거와 설명을 보며 배움의 과정을 이해해요.", href: "#/parent/notes" },
    { title: "함께 나눌 질문", description: "읽은 글에서 대화를 시작할 질문을 찾아요.", href: "#/parent/talk" },
    { title: "모의고사 리포트", description: "이 브라우저에서 공개한 체험 결과를 확인해요.", href: "#/parent/exams" },
  ] },
  { id: "director", title: "학원 운영 체험", icon: Building2, tools: [
    { title: "학원 현황", description: "가상 학원의 수업과 검토·리포트 현황을 살펴봐요.", href: "#/director" },
    { title: "반·학생 현황", description: "가상 반과 학생을 선택해 배움의 흐름을 비교해요.", href: "#/director/classes" },
    { title: "학습·리포트 관리", description: "가상 학급의 검토와 결과 공개 과정을 살펴봐요.", href: "#/director/reports" },
    { title: "학습 분석", description: "가상 학원의 목표별 학습 현황을 확인해요.", href: "#/director/analytics" },
    { title: "상담 일정과 메모", description: "가상 상담 일정을 보고 이 기기에 메모를 보관해요.", href: "#/director/consult" },
  ] },
  { id: "content", title: "콘텐츠와 디자인", icon: Layers, tools: [
    { title: "문항·지문 편집", description: "교과 수업의 지문과 문항을 살펴보고 고쳐요.", href: "#/admin/items" },
    { title: "생각 시범 대본", description: "사고구술 시범의 대본을 고치고 미리 봐요.", href: "#/admin/script" },
    { title: "좌석 관리 예시", description: "학원 좌석과 원생 명단 예시를 살펴요.", href: "#/admin/billing" },
    { title: "디자인 가이드", description: "Read X의 색, 글자, 화면 부품을 살펴봐요.", href: "#/brand" },
  ] },
];
type Workbook = { id: string; title: string; scope: string; sets: number; files: { title: string; href: string; audience: string }[] };
type Workbooks = { batches: Workbook[]; files: number };

export function Features() {
  const [audience, setAudience] = useState<Audience>("all"), [query, setQuery] = useState("");
  const [workbooks, setWorkbooks] = useState<Workbooks | null>(null), [error, setError] = useState("");
  const [shown, setShown] = useState(9);
  /* #/features?section=<구역 id>로 오면 그 구역으로 내려간다(첫 화면의 '문제집·해설집·듣기 자료' 카드).
     자료 목록이 불러와진 뒤 페이지 길이가 바뀌므로 그때 한 번 더 맞춘다. */
  useEffect(() => {
    const section = new URLSearchParams(window.location.hash.split("?")[1] || "").get("section");
    if (section) requestAnimationFrame(() => document.getElementById(section)?.scrollIntoView({ block: "start" }));
  }, [!!workbooks || !!error]);
  useEffect(() => {
    const controller = new AbortController();
    fetch(`${import.meta.env.BASE_URL}workbooks/index.json`, { signal: controller.signal })
      .then(r => { if (!r.ok) throw Error("수업 자료 목록을 불러오지 못했습니다."); return r.json(); })
      .then(setWorkbooks).catch(e => { if (e.name !== "AbortError") setError(e.message); });
    return () => controller.abort();
  }, []);
  const matches = (text: string) => text.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase());
  const selected = groups.filter(g => audience === "all" || g.id === audience)
    .map(g => ({ ...g, tools: g.tools.filter(t => matches(`${t.title} ${t.description}`)) })).filter(g => g.tools.length);
  const batches = (workbooks?.batches || []).filter(b => matches(`${b.title} ${b.scope} ${b.files.map(f => f.title).join(" ")}`));
  return <PublicShell actions={<>
    <a className="ui-btn ui-btn--ghost pb-wide-only" href="#workbook-library" onClick={e => { e.preventDefault(); document.getElementById("workbook-library")?.scrollIntoView({ behavior: "smooth" }); }}>수업 자료</a>
    <a className="ui-btn ui-btn--secondary" href="#/student">나의 배움터</a>
  </>}>
    <PageHeader title="모든 배움을 한곳에서" sub="읽기부터 평가, 수업 준비와 가정의 대화까지. 로그인 없이 원하는 기능을 바로 열어 보세요." />
    <Notice tone="sample" title="기록은 지금 사용하는 브라우저에 보관돼요.">다른 기기·사용자와 자동으로 공유되지 않습니다. 명단·상담·요금은 가상 체험이며 실제 학생의 이름이나 연락처는 입력하지 마세요.</Notice>
    <div className="pb-toolbar">
      <SearchField label="기능과 수업 자료 검색" placeholder="무엇을 해 볼까요?" value={query} onChange={setQuery} />
      <FilterChips label="사용자별 기능" value={audience} onChange={setAudience}
        options={[{ value: "all", label: "전체" }, { value: "student", label: "학생" }, { value: "teacher", label: "선생님" }, { value: "parent", label: "학부모" }, { value: "director", label: "원장" }, { value: "content", label: "콘텐츠" }]} />
    </div>
    {selected.map(group => <section className="pb-group" key={group.id} aria-labelledby={`group-${group.id}`}>
      <h2 id={`group-${group.id}`} className="ui-section-title"><group.icon size={22} aria-hidden="true" />{group.title}<span className="num">{group.tools.length}</span></h2>
      <ul className="pb-tools">
        {group.tools.map(tool => <li key={tool.title}><a className="pb-tool" href={tool.href}><strong>{tool.title}</strong><span>{tool.description}</span><ArrowRight size={18} aria-hidden="true" /></a></li>)}
      </ul>
    </section>)}
    {!selected.length && <EmptyState art={<SceneShelf />} title="검색한 기능이 없어요">다른 낱말로 찾아보세요.</EmptyState>}

    <section className="pb-group" id="workbook-library" aria-labelledby="workbook-title">
      <div className="pb-section__head">
        <div><h2 id="workbook-title" className="ui-section-title"><Printer size={22} aria-hidden="true" />문제집 · 해설집 · 듣기 자료</h2>
          <p>학년과 단계로 골라 풀고, 답안을 기기에 저장하거나 인쇄할 수 있어요. 자료에 표시된 교사 검토 상태를 확인하세요. 듣기는 재생 버튼을 누르면 시작됩니다.</p></div>
        {workbooks && <span className="pb-quiet num">{workbooks.batches.length}개 제작 묶음 · {workbooks.files}개 자료</span>}
      </div>
      {error && <Notice tone="danger">{error} 페이지를 새로고침해 주세요.</Notice>}
      {!workbooks && !error && <Busy label="수업 자료를 불러오고 있어요." />}
      <ul className="pb-workbooks">
        {batches.slice(0, query.trim() ? batches.length : shown).map(batch => <li key={batch.id}><Card>
          <Chip tone={batch.id === "pilot-v2" ? "action" : undefined}>{batch.id === "pilot-v2" ? "대표 자료" : `확장 ${batch.id.split("-").pop()}`}</Chip>
          <h3>{batch.title}</h3>
          <p className="pb-quiet num">{batch.sets}개 자료 · {batch.files.length}개 파일</p>
          <ul className="pb-files">{batch.files.map(file => <li key={file.href}><a target="_blank" rel="noopener noreferrer" href={`${import.meta.env.BASE_URL}workbooks/${file.href}`}>{file.title}</a></li>)}</ul>
        </Card></li>)}
      </ul>
      {!query.trim() && batches.length > shown && <div className="pb-more">
        <Button variant="secondary" onClick={() => setShown(n => n + 18)}>자료 묶음 더 보기 <span className="num">({batches.length - shown}개 남음)</span></Button>
      </div>}
    </section>
  </PublicShell>;
}

/* ── 개인정보 처리방침과 이용조건 ── */
export function Legal() {
  return <PublicShell narrow actions={<a className="ui-btn ui-btn--ghost" href="#/">첫 화면으로</a>}>
    <PageHeader title="개인정보 처리방침과 이용조건" />
    <PublicPrivacyNotice standalone />
  </PublicShell>;
}

/* ── 디자인 가이드 ── */
const swatches: { name: string; token: string; use: string; dark?: boolean }[] = [
  { name: "잉크", token: "--ink-800", use: "제목, 본문, 어른 화면의 메뉴", dark: true },
  { name: "파랑", token: "--action", use: "누를 수 있는 것, 지금 단계", dark: true },
  { name: "라임", token: "--today", use: "오늘 할 일, 성취의 순간" },
  { name: "바탕", token: "--bg", use: "화면 바탕" },
  { name: "근거 노랑", token: "--evidence", use: "고른 근거, 지문 표시" },
  { name: "잘됨", token: "--ok-soft", use: "맞음, 저장됨" },
  { name: "주의", token: "--warn-soft", use: "도움, 확인 필요" },
  { name: "문제", token: "--danger-soft", use: "오류, 되돌릴 수 없는 일" },
];
const subjects = [["science", "과학"], ["social", "사회"], ["math", "수학"], ["art", "실과·예술"], ["lang", "국어"]] as const;
const typeScale = [["40", "첫 화면의 큰 제목"], ["32", "화면 제목"], ["24", "어른 화면 제목"], ["20", "카드 제목"], ["17", "본문"], ["15", "작은 본문"], ["13", "덧붙임"]] as const;
const downloads = [
  ["readx-symbol.svg", "심볼"], ["readx-symbol-mono.svg", "심볼(한 색)"], ["read-x-wordmark.svg", "워드마크"], ["read-x-wordmark-reverse.svg", "워드마크(짙은 바탕)"],
] as const;

export function DesignGuide() {
  const [tab, setTab] = useState<"a" | "b" | "c">("a");
  const [seg, setSeg] = useState<"show" | "hide">("show");
  const [chip, setChip] = useState<"all" | "doing" | "done">("all");
  const base = `${import.meta.env.BASE_URL || "/"}brand/`;
  return <PublicShell actions={<a className="ui-btn ui-btn--ghost" href="#/">첫 화면으로</a>}>
    <PageHeader title="Read X 디자인 가이드" sub="모든 화면이 함께 쓰는 로고, 색, 글자, 부품입니다. 화면은 이 부품만 조립해서 만듭니다." />

    <Card title="로고">
      <div className="pb-logos">
        <div className="pb-logo"><Brand height={40} /></div>
        <div className="pb-logo" data-on="ink"><Brand reverse height={40} /></div>
        <div className="pb-logo" data-on="lime"><Brand height={40} /></div>
      </div>
      <ul className="pb-files">{downloads.map(([file, label]) => <li key={file}><a href={`${base}${file}`} download><Download size={16} aria-hidden="true" />{label}</a></li>)}</ul>
    </Card>

    <Card title="색">
      <p className="pb-quiet">로고의 세 색(잉크, 파랑, 라임)에서 출발합니다. 화면에서는 색 값이 아니라 역할 이름으로 씁니다.</p>
      <ul className="pb-swatches">
        {swatches.map(s => <li key={s.token}><span style={{ background: `var(${s.token})` }} data-dark={s.dark || undefined}>{s.name}</span><code>{s.token}</code><small>{s.use}</small></li>)}
      </ul>
      <p className="pb-quiet">교과 색은 표지와 작은 표시에만 씁니다.</p>
      <p className="pb-chips">{subjects.map(([tone, label]) => <Chip key={tone} tone={tone}>{label}</Chip>)}</p>
    </Card>

    <Card title="글자">
      <ul className="pb-type">
        {typeScale.map(([size, use]) => <li key={size}><span style={{ fontSize: `var(--fs-${size})`, fontWeight: Number(size) >= 20 ? 800 : 500 }}>읽는 방법부터</span><small className="num">{size}px · {use}</small></li>)}
      </ul>
    </Card>

    <Card title="버튼과 표시">
      <div className="pb-row"><Button>주요 버튼</Button><Button variant="secondary">보조 버튼</Button><Button variant="soft">부드러운 버튼</Button><Button variant="ghost">글자 버튼</Button><Button variant="danger">위험한 행동</Button><Button disabled>쓸 수 없음</Button></div>
      <div className="pb-row"><Chip>기본</Chip><Chip tone="action">진행 중</Chip><Chip tone="ok">다 읽음</Chip><Chip tone="warn">도움 필요</Chip><Chip tone="danger">문제</Chip><Chip tone="ink">오늘의 읽기</Chip><Chip tone="sample">예시</Chip></div>
      <p className="pb-quiet">한 화면에서 채운 파랑 버튼은 하나만 씁니다.</p>
    </Card>

    <Card title="전환과 거르기">
      <Tabs label="탭 보기" value={tab} onChange={setTab} options={[{ value: "a", label: "진행 중", count: 2 }, { value: "b", label: "마감됨", count: 3 }, { value: "c", label: "모두" }]} />
      <div className="pb-row">
        <Segmented label="보기 전환" value={seg} onChange={setSeg} options={[{ value: "show", label: "뜻 보기" }, { value: "hide", label: "뜻 가리기" }]} />
        <FilterChips label="거르기" value={chip} onChange={setChip} options={[{ value: "all", label: "모든 글", count: 24 }, { value: "doing", label: "읽는 중", count: 2 }, { value: "done", label: "다 읽음", count: 5 }]} />
      </div>
    </Card>

    <Card title="입력과 안내">
      <div className="ui-form__row">
        <Field label="이름" hint="화면에 보이는 이름이에요."><TextInput placeholder="예: 김하늘" /></Field>
        <Field label="아이디" error="아이디를 입력해 주세요."><TextInput aria-invalid="true" /></Field>
      </div>
      <Notice title="알림">저장한 내용은 이 기기에만 남아요.</Notice>
      <Notice tone="ok" title="저장했어요">다음 글로 넘어갈 수 있어요.</Notice>
      <Notice tone="warn" title="확인이 필요해요">근거 문단을 하나 이상 골라 주세요.</Notice>
      <Notice tone="danger" title="저장하지 못했어요">연결을 확인하고 다시 눌러 주세요.</Notice>
    </Card>

    <Card title="숫자와 진행">
      <div className="ui-stats"><Stat value="12" label="끝까지 읽은 글" /><Stat value="3" label="검토 대기" tone="warn" /><Stat value="5" label="오늘 읽을 글" tone="today" /></div>
      <Stages steps={lessonStageLabels.map((label, i) => ({ label, state: (["done", "now", "todo"] as const)[i] }))} />
      <Meter value={11} max={24} label="24명 중 11명 끝냄" />
    </Card>

    <Card title="그림">
      <p className="pb-quiet">글마다 교과 색 타일 위에 소재 오브제 하나를 올립니다. 빈 화면과 완료 순간에는 상황 그림을 씁니다.</p>
      <div className="pb-covers">
        {["초5 과학 · 용액", "초4 사회 · 지도", "초3 수학 · 분수", "초6 실과 · 식물", "초2 국어 · 문단"].map(text => <Cover key={text} text={text} />)}
        <div className="pb-scene"><SceneShelf /></div>
        <div className="pb-scene"><SceneDone /></div>
      </div>
    </Card>

    <Disclosure summary="화면을 만들 때 지키는 것">
      <ul className="pb-rules">
        <li>파랑은 누를 수 있는 것에만, 라임은 오늘 할 일과 성취의 순간에만 씁니다.</li>
        <li>모든 조작은 48px 이상으로 만듭니다. 학생의 주요 버튼은 더 큽니다.</li>
        <li>읽기 수업과 시험 화면은 흰 면, 잉크 글자, 근거 노랑, 파랑 버튼만 씁니다.</li>
        <li>순위, 백분위, 연속 출석 압박은 넣지 않습니다.</li>
        <li>글꼴과 그림은 모두 저장소 안의 파일을 씁니다.</li>
      </ul>
    </Disclosure>
  </PublicShell>;
}
