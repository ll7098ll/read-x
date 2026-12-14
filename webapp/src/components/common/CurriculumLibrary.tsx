import React, { useEffect, useState } from "react";
import { ArrowLeft, ArrowRight, ExternalLink } from "lucide-react";
import { Busy, Button, Chip, EmptyState, Field, FilterChips, Notice, PageHeader, SearchField, Select, Stat, TableWrap, TextArea } from "../../ui";
import { Cover, SceneShelf, coverFor } from "../../ui/art";
import { ReadingLevelReview } from "./ReadingLevelReview";
import { CorpusReadingStudio } from "../student/CorpusReadingStudio";
import { corpusLessonByPassage } from "../../data/corpusReading";
import { assessPassage, readingLevelLabels, type ReadingLevel } from "../../data/readingPolicy";
import {
  usePracticeState,
  useReadingStorageStatus,
} from "../../store/useReadingWorkspace";
import "../../next/admin.css";
import { goalDisplayName } from "../../data/goalNames";
import { LessonFigures } from "./LessonFigures";

export interface CatalogPassage {
  id: string;
  version: number;
  title: string;
  grade: number;
  semester?: number;
  subject: string;
  conceptNames: string[];
  goalIds: string[];
  paragraphs: string[];
  origin: string;
  purpose: string;
  pairId?: string;
  goalName?: string;
  reviewState: string;
  table?: { caption: string; headers: string[]; rows: (string | number)[][] };
  teacherThinkingModel?: { evidenceQuote: string; reasoning: string };
  independentCheck?: {
    prompt: string;
    expectedAnswer: string;
    evidenceQuote: string;
  };
  writingPrompt?: string;
  diagnostic?: { items: unknown[] };
  revisedLessonId?: string;
  readingVariants?: Record<ReadingLevel,string[]>;
}
export const catalogSubjects = [
  "국어",
  "수학",
  "사회",
  "과학",
  "통합",
  "슬기로운 생활",
  "바른 생활",
  "즐거운 생활",
  "실과",
  "음악",
  "미술",
  "체육",
  "도덕",
];
export function subjectLabels(subject: string) {
  return catalogSubjects.filter((s) => subject.includes(s));
}
export function filterCatalog(
  passages: CatalogPassage[],
  query: string,
  grade: string,
  subject: string,
  collection: string,
) {
  const needle = query.trim().toLocaleLowerCase();
  return passages.filter(
    (p) =>
      (!grade || p.grade === +grade) &&
      (!subject || subjectLabels(p.subject).includes(subject)) &&
      (collection !== "new" || p.origin === "신규 집필") &&
      (collection !== "activity" || !!p.diagnostic) &&
      (!needle ||
        [p.title, p.subject, ...p.conceptNames, ...p.goalIds, ...p.paragraphs]
          .join(" ")
          .toLocaleLowerCase()
          .includes(needle)),
  );
}
const base = "./curriculum/";

function PassageView({
  passage: p,
  pair,
  onBack,
  onPair,
  onWorkshop,
  pageTitle,
}: {
  pageTitle?: string;
  passage: CatalogPassage;
  pair?: CatalogPassage;
  onBack: () => void;
  onPair: () => void;
  onWorkshop: () => void;
}) {
  const [answer, setAnswer] = usePracticeState(
    p.id,
    `catalog-answer-v${p.version}`,
    "",
  );
  const [evidence, setEvidence] = usePracticeState(
    p.id,
    `catalog-evidence-v${p.version}`,
    "",
  );
  const [writing, setWriting] = usePracticeState(
    p.id,
    `catalog-writing-v${p.version}`,
    "",
  );
  const [modelSeen, setModelSeen] = usePracticeState(
    p.id,
    `catalog-model-seen-v${p.version}`,
    false,
  );
  const failed = useReadingStorageStatus((s) => s.failed);
  return (
    <section className="am-cur">
      {pageTitle && <PageHeader title={pageTitle} />}
      <div className="am-cur__toolbar">
        <Button variant="ghost" onClick={onBack}>
          <ArrowLeft size={18} aria-hidden="true" />지문 목록
        </Button>
        <Chip>
          검토용 초안 · {p.grade}학년 {p.semester ? `${p.semester}학기` : ""}
        </Chip>
      </div>
      <div className="am-cur-read">
        <article className="am-cur-paper">
          <p className="am-h">
            {p.subject} · {p.conceptNames.join(" · ")}
          </p>
          <h2>{p.title}</h2>
          {p.paragraphs.map((text, i) => (
            <div key={i}>
              <p className="am-cur-paper__para">
                <small className="num">{String(i + 1).padStart(2, "0")}</small>
                <span>{text.replace(/<[^>]*>/g, "")}</span>
              </p>
              <LessonFigures text={text} />
            </div>
          ))}
          {p.table && (
            <TableWrap label={p.table.caption}>
              <table className="ui-table">
                <caption>{p.table.caption}</caption>
                <thead>
                  <tr>
                    {p.table.headers.map((h, i) => (
                      <th scope="col" key={i}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {p.table.rows.map((r, i) => (
                    <tr key={i}>
                      {r.map((v, j) => (
                        <td key={j}>{v}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </TableWrap>
          )}
        </article>
        <aside className="am-cur-side">
          <div>
            <p className="am-h">이 글에서 연습할 읽기</p>
            <h3>{goalDisplayName(p.goalIds[0], p.goalName || "본문의 근거를 찾아 설명하기")}</h3>
            <p className="am-fine">{p.goalIds.join(" · ")}</p>
          </div>
          {p.diagnostic ? (
            <>
              <h3>읽기 사고 과정을 함께 따라가요</h3>
              <p>
                혼자 쓴 답과 근거를 먼저 남기고, 생각 시범과 단계별 힌트를
                살펴보세요. 짝 지문에서 새로 적용한 기록도 구분해 보관합니다.
              </p>
              <Button onClick={onWorkshop}>
                진단·사고 과정 활동 열기<ArrowRight size={18} aria-hidden="true" />
              </Button>
              <p className="am-fine">
                {p.diagnostic.items.length}개 관찰 문항 · 교사 검토용 체험
              </p>
            </>
          ) : p.independentCheck ? (
            <>
              <h3>{p.independentCheck.prompt}</h3>
              <Field label="내가 생각한 답">
                <TextArea
                  value={answer}
                  onChange={(e) => setAnswer(e.target.value)}
                  rows={3}
                />
              </Field>
              <Field label="본문에서 찾은 근거">
                <TextArea
                  value={evidence}
                  onChange={(e) => setEvidence(e.target.value)}
                  rows={3}
                />
              </Field>
              {p.teacherThinkingModel && (
                <details
                  className="ui-disc"
                  onToggle={(e) => {
                    if (e.currentTarget.open) setModelSeen(true);
                  }}
                >
                  <summary><span className="ui-disc__title">생각하는 방법 살펴보기</span></summary>
                  <div className="ui-disc__body">
                    <blockquote>
                      {p.teacherThinkingModel.evidenceQuote}
                    </blockquote>
                    <p>{p.teacherThinkingModel.reasoning}</p>
                    <p className="am-fine">
                      시범을 열어 본 이후의 연습입니다.
                    </p>
                  </div>
                </details>
              )}
              <h3>내 말로 정리하기</h3>
              <p>{p.writingPrompt}</p>
              <Field label="나의 설명">
                <TextArea
                  value={writing}
                  onChange={(e) => setWriting(e.target.value)}
                  rows={4}
                />
              </Field>
              <p className="am-fine" role="status">
                {failed
                  ? "이 브라우저에서 저장할 수 없습니다. 작성한 내용을 따로 복사해 주세요."
                  : "응답은 이 브라우저에 자동 보관됩니다."}{" "}
                {modelSeen
                  ? "생각 시범 열람 이력이 있습니다."
                  : "자동 채점은 하지 않습니다."}
              </p>
            </>
          ) : (
            <p>
              기존 수업 자료의 본문입니다. 수업 자료 메뉴에서 해당 목표의 활동을
              확인할 수 있습니다.
            </p>
          )}
          {pair && (
            <button type="button" className="am-cur-pair" onClick={onPair}>
              <span>
                같은 목표, 다른 글
                <b>{pair.title}</b>
              </span>
              <ArrowRight size={18} aria-hidden="true" />
            </button>
          )}
        </aside>
      </div>
    </section>
  );
}

/** 교과 글 자료실. pageTitle을 주면 화면 제목(h1)까지 그린다. 다른 화면의 탭 안에 넣을 때는 주지 않는다. */
export function CurriculumLibrary({ pageTitle }: { pageTitle?: string } = {}) {
  const [passages, setPassages] = useState<CatalogPassage[]>([]),
    [error, setError] = useState("");
  const [query, setQuery] = useState(""),
    [grade, setGrade] = useState(""),
    [subject, setSubject] = useState(""),
    [collection, setCollection] = useState("all");
  const [selected, setSelected] = useState<string | null>(null),
    [frame, setFrame] = useState<{ url: string; title: string } | null>(null);
  const [retry, setRetry] = useState(0);
  const [readingLevel, setReadingLevel] = useState<ReadingLevel>("standard");
  useEffect(() => {
    const controller = new AbortController();
    setError("");
    fetch(`${base}passages.json`, { signal: controller.signal })
      .then((r) => {
        if (!r.ok) throw new Error();
        return r.json();
      })
      .then((data) => {
        if (!Array.isArray(data.passages)) throw new Error();
        setPassages(data.passages);
      })
      .catch((e) => {
        if (e.name !== "AbortError")
          setError("자료를 불러오지 못했습니다. 다시 시도해 주세요.");
      });
    return () => controller.abort();
  }, [retry]);
  const p = passages.find((x) => x.id === selected),
    pair = p?.pairId
      ? passages.find((x) => x.pairId === p.pairId && x.id !== p.id)
      : undefined;
  const filtered = filterCatalog(passages, query, grade, subject, collection);
  const readingPassages = passages.map(p=>({...p,paragraphs:p.readingVariants?.[readingLevel] || p.paragraphs}));
  const revisedLesson = p ? corpusLessonByPassage.get(p.id) : undefined;
  if (p && revisedLesson && !frame) return <CorpusReadingStudio key={p.id} lesson={revisedLesson} initialLevel={readingLevel} onBack={()=>setSelected(null)}/>;
  if (frame)
    return (
      <section className="am-cur">
        {pageTitle && <PageHeader title={pageTitle} sub={frame.title} />}
        <div className="am-cur__toolbar">
          <Button variant="ghost" onClick={() => setFrame(null)}>
            <ArrowLeft size={18} aria-hidden="true" />자료실로 돌아가기
          </Button>
          <a
            className="ui-btn ui-btn--ghost"
            href={frame.url}
            target="_blank"
            rel="noreferrer"
          >
            새 창에서 보기<ExternalLink size={18} aria-hidden="true" />
          </a>
        </div>
        <iframe className="am-cur-frame" title={frame.title} src={frame.url} />
      </section>
    );
  if (p)
    return (
      <PassageView
        key={p.id}
        pageTitle={pageTitle}
        passage={p}
        pair={pair}
        onBack={() => setSelected(null)}
        onPair={() => setSelected(pair?.id || null)}
        onWorkshop={() =>
          setFrame({
            url: `${base}reading-workshop.html#${encodeURIComponent(p.id)}`,
            title: "교과 읽기 진단과 사고 과정 활동",
          })
        }
      />
    );
  const subjects = [...new Set(passages.flatMap((p) => subjectLabels(p.subject)))].sort();
  const resetFilters = () => { setQuery(""); setGrade(""); setSubject(""); setCollection("all"); };
  const ledgerButton = (
    <Button
      variant="secondary"
      onClick={() =>
        setFrame({
          url: `${base}curriculum-library.html`,
          title: "교과 개념 지도와 교육과정 원장",
        })
      }
    >
      개념·교육과정 원장<ArrowRight size={18} aria-hidden="true" />
    </Button>
  );
  return (
    <section className="am-cur">
      {pageTitle
        ? <PageHeader title={pageTitle} sub="학년과 교과를 골라 글을 만나고, 같은 읽기 목표를 다른 글에 적용해 보세요." aside={ledgerButton} />
        : <header className="am-cur__head">
          <div>
            <h2>교과의 개념이, 읽기의 재료로.</h2>
            <p>
              학년과 교과를 골라 글을 만나고, 같은 읽기 목표를 다른 글에 적용해
              보세요.
            </p>
          </div>
          {ledgerButton}
        </header>}
      <div className="ui-stats">
        <Stat value={passages.length || "—"} label="전체 지문" />
        <Stat value={passages.filter((p) => p.revisedLessonId).length || "—"} label="개정 지문" />
        <Stat
          value={passages.reduce((n, p) => n + (p.diagnostic?.items.length || 0), 0) || "—"}
          label="사고 과정 문항"
        />
      </div>
      <Notice tone="sample">교사 검수·학생 난도 보정 전의 체험 자료입니다.</Notice>
      <div className="am-cur__filters">
        <div className="am-cur__bar">
          <SearchField
            label="지문 검색"
            placeholder="제목, 교과 개념, 본문, 목표 검색"
            value={query}
            onChange={setQuery}
          />
          <Select
            aria-label="자료 구성"
            value={collection}
            onChange={(e) => setCollection(e.target.value)}
          >
            <option value="all">전체 지문</option>
            <option value="new">신규 집필 48편</option>
            <option value="activity">단계별 읽기 활동 포함</option>
          </Select>
        </div>
        <FilterChips
          label="자료 학년"
          value={grade}
          onChange={setGrade}
          options={[{ value: "", label: "모든 학년" }, ...[1, 2, 3, 4, 5, 6].map((g) => ({ value: String(g), label: `${g}학년` }))]}
        />
        <FilterChips
          label="자료 교과"
          value={subject}
          onChange={setSubject}
          options={[{ value: "", label: "모든 교과" }, ...subjects.map((s) => ({ value: s, label: s }))]}
        />
      </div>
      <ReadingLevelReview passages={readingPassages} grade={grade} level={readingLevel} onLevel={setReadingLevel} />
      {error ? (
        <Notice
          tone="danger"
          action={<Button variant="secondary" onClick={() => setRetry((x) => x + 1)}>다시 불러오기</Button>}
        >
          {error}
        </Notice>
      ) : passages.length ? (
        <p className="am-cur__result" role="status">{`${filtered.length}편의 글을 찾았어요.`}</p>
      ) : (
        <Busy label="자료를 불러오고 있어요." />
      )}
      {filtered.length > 0 && <ul className="am-cur__grid">
        {filtered.map((original) => {const p={...original,paragraphs:original.readingVariants?.[readingLevel] || original.paragraphs};
          const coverText = `${p.subject} ${p.conceptNames.join(" ")} ${p.title}`;
          const assessed = assessPassage(p.paragraphs, p.grade, readingLevel);
          return (
          <li key={p.id}>
            <button
              type="button"
              className="am-cur-card"
              onClick={() => setSelected(p.id)}
            >
              <Cover text={coverText} title={p.title} className="am-cur-card__cover" />
              <span className="am-cur-card__body">
                <span className="am-cur-card__chips">
                  <Chip>{p.grade}학년</Chip>
                  <Chip tone={coverFor(coverText).subject}>{subjectLabels(p.subject).join(" · ") || p.subject}</Chip>
                </span>
                <strong>{p.title}</strong>
                <small>{p.conceptNames.join(" · ")}</small>
                <small className="num">{assessed.chars}자 · {p.paragraphs.length}문단 · {readingLevelLabels[readingLevel]} 대비 {assessed.lengthLabel}</small>
                <span className="am-cur-card__foot">
                  {p.diagnostic
                    ? "시범 · 함께 · 스스로 읽기"
                    : p.origin === "신규 집필"
                      ? "읽기 · 자기 설명 활동"
                      : "기존 읽기 자료"}
                  <ArrowRight size={18} aria-hidden="true" />
                </span>
              </span>
            </button>
          </li>
        );})}
      </ul>}
      {!error && passages.length > 0 && !filtered.length && (
        <EmptyState
          art={<SceneShelf />}
          title="검색 조건에 맞는 글이 없어요"
          action={<Button variant="soft" onClick={resetFilters}>모든 글 보기</Button>}
        >
          다른 낱말이나 학년을 골라 보세요.
        </EmptyState>
      )}
    </section>
  );
}
