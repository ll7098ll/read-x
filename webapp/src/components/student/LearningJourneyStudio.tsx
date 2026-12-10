import React, { useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Check,
  CircleHelp,
  CloudAlert,
  CloudCheck,
  Eye,
  Lightbulb,
  Link2,
  MessageCircle,
  PenLine,
  RotateCcw,
  Sparkles,
  X,
} from "lucide-react";
import {
  journeyStages,
  getJourneyPassages,
  journeyTasks,
  modelSteps,
  JOURNEY_GOAL,
  JOURNEY_SLOT,
  getSentence,
  isTaskStage,
  type JourneyStage,
} from "../../data/learningJourney";
import { emptyResponse, responseChanged, type JourneyAnnotation } from "../../services/learningJourney";
import type { TextAnchor } from "../../services/annotations";
import { useLearningJourney } from "../../store/useLearningJourney";
import {
  useReadingWorkspace,
  useReadingStorageStatus,
} from "../../store/useReadingWorkspace";
import { useCoursewareStore } from "../../store/useCoursewareStore";
import { LearningEvidenceReport } from "../common/LearningEvidenceReport";
import { AnnotationEditor, AnnotationNotes, MarkedSentence, AnnotationUndo, selectedTextAnchor } from "./ReadingAnnotations";
import { assessPassage, readingLevels, readingLevelLabels } from "../../data/readingPolicy";
import { journeyVocabulary } from "../../data/journeyTextExtensions";
import { useModelScript } from "../../store/useThinkingScript";
import { Busy, Button, Card, Checkbox, Chip, Disclosure, IconButton, Notice, Segmented, Stages, TextArea, type StageState } from "../../ui";
import { Cover, SceneDone, coverFor } from "../../ui/art";
import { usePrefs } from "../../next/shell";
import "../../next/journey.css";

/**
 * 생각 과정 수업. 틀(나가기, 제목)은 StudioFrame이 그리고, 여기서는 그 아래 본문만 그린다.
 * 단계 이동, 저장, 제출 기록은 기존 저장소(useLearningJourney)를 그대로 쓴다.
 */

/* 큰 세 단계(시범 → 같이 → 스스로)와 그 안의 과정들 */
const phases: { label: string; stages: JourneyStage[] }[] = [
  { label: "시범", stages: ["start", "model"] },
  { label: "같이 해보기", stages: ["guided", "faded", "writing"] },
  { label: "스스로 해보기", stages: ["independent", "transfer", "reflection"] },
];
const levelNotes = { supported: "짧은 설명 · 쉬운 예", standard: "비교 · 조건 함께 읽기", challenge: "반례 · 설명의 범위 살피기" } as const;
const scales = [1, 1.15, 1.3];
const introSteps = [
  { Icon: Eye, title: "생각하는 방법을 보고", text: "선생님이 어디를 왜 읽는지 따라가요." },
  { Icon: PenLine, title: "직접 찾고 설명하고", text: "내가 고른 근거가 나의 문장으로 이어져요." },
  { Icon: Sparkles, title: "다른 글에도 사용해요", text: "과학에서 생활, 사회로 주제를 넓혀 봐요." },
];

export function LearningJourneyStudio() {
  const store = useLearningJourney();
  const modelScript = useModelScript();
  const attempt = store.attempts.find((a) => a.id === store.activeId);
  const failed = useReadingStorageStatus((s) => s.failed);
  const grade = useCoursewareStore((s) => s.activeGradeIdx) + 1;
  const [prefs, updatePrefs] = usePrefs();
  const [pane, setPane] = useState<"text" | "activity">("activity");
  const [preview, setPreview] = useState<string | null>(null);
  const [focusQuote, setFocusQuote] = useState("");
  const [annotating, setAnnotating] = useState("");
  const [markMode, setMarkMode] = useState(true);
  const [editingAnnotation, setEditingAnnotation] = useState<JourneyAnnotation>();
  const [initialAnchor, setInitialAnchor] = useState<TextAnchor>();
  const [modelTrail, setModelTrail] = useState(true);
  const selectedRange = useRef<TextAnchor | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const feedback = useRef<HTMLDivElement>(null);
  const quoteRefs = useRef<Record<string, HTMLElement | null>>({});
  useEffect(() => {
    if (!useLearningJourney.getState().activeId)
      useLearningJourney.getState().start();
    useReadingWorkspace.getState().visit(JOURNEY_SLOT);
  }, []);
  useEffect(() => {
    if (focusQuote) {
      quoteRefs.current[focusQuote]?.focus();
      quoteRefs.current[focusQuote]?.scrollIntoView({
        block: "center",
        behavior: "auto",
      });
    }
  }, [focusQuote, preview, pane]);
  useEffect(() => {
    if (attempt?.stage !== "model") return;
    const frame = requestAnimationFrame(() => quoteRefs.current[modelScript[attempt.modelStep].anchor]?.scrollIntoView({ block: "center", behavior: "auto" }));
    return () => cancelAnimationFrame(frame);
  }, [attempt?.stage, attempt?.modelStep]);
  if (!attempt) return <Busy label="생각하는 수업을 준비하고 있어요." />;
  const index = journeyStages.findIndex((s) => s.id === attempt.stage);
  const journeyPassages = getJourneyPassages(attempt);
  const step = journeyStages[index];
  const taskId = isTaskStage(attempt.stage) ? attempt.stage : null;
  const task = taskId ? journeyTasks[taskId] : null;
  const response = taskId
    ? attempt.responses[taskId] || emptyResponse()
    : emptyResponse();
  const check = taskId === "independent" || taskId === "transfer";
  const latest = response.submissions.slice(-1)[0];
  const taskAnnotations = (attempt.annotations || []).filter(a => task && a.passageId === journeyPassages[task.passage].id);
  const dirty = responseChanged(response, taskAnnotations);
  const passageKey = preview || task?.passage || "solution";
  const passage = journeyPassages[passageKey];
  const level = attempt.readingLevel || "standard";
  const metrics = assessPassage(passage.paragraphs.map(p => p.sentences.map(s => s.text).join(" ")), 5, level);
  const annotations = (attempt.annotations || []).filter(a => a.passageId === passage.id);
  const selectable = !!taskId && task?.passage === passageKey;
  const showReader =
    !["start", "reflection", "writing"].includes(attempt.stage) || !!preview;
  const model = modelScript[attempt.modelStep];
  const go = (stage: JourneyStage) => {
    store.navigate(stage);
    setPreview(null);
    setFocusQuote("");
    setAnnotating("");
    setMarkMode(true);
    setPane("activity");
    requestAnimationFrame(() => {
      heading.current?.focus();
      heading.current?.scrollIntoView({ block: "start" });
    });
  };
  const next = () =>
    go(journeyStages[Math.min(index + 1, journeyStages.length - 1)].id);
  const source = (id: string) => {
    const key = Object.entries(journeyPassages).find(([, p]) =>
      p.paragraphs.some((x) => x.sentences.some((s) => s.id === id)),
    )?.[0];
    if (key) {
      setPreview(key);
      setFocusQuote(id);
      setPane("text");
    }
  };
  const openAnnotation = (id: string, annotation?: JourneyAnnotation, anchor?: TextAnchor) => {
    setEditingAnnotation(annotation); setInitialAnchor(anchor); setAnnotating(id);
    selectedRange.current = null;
  };
  const useThought = (a: JourneyAnnotation) => {
    if (!taskId) return;
    store.edit(taskId, { reason: response.reason.includes(a.note) ? response.reason : [response.reason, a.note].filter(Boolean).join("\n"), evidence: [...new Set([...response.evidence, a.sentenceId, ...(a.linkedSentenceId ? [a.linkedSentenceId] : [])])] });
    setPane("activity");
  };
  const allEvidence = [
    ...new Set(
      ["guided", "faded"].flatMap(
        (t) => attempt.responses[t as "guided" | "faded"]?.evidence || [],
      ),
    ),
  ];
  const previousRevision = attempt.revisions.slice(-1)[0];
  const evidenceChanged =
    previousRevision &&
    JSON.stringify(previousRevision.evidence) !== JSON.stringify(allEvidence);
  const incomplete = !response.evidence.length || !response.answer.trim() || !response.reason.trim();
  const traced = Object.entries(attempt.responses).filter(([, r]) => r.evidence.length || r.answer);
  const trace = (expanded = false) => (
    <Disclosure
      className="jn-trace"
      open={expanded || undefined}
      summary={<span className="jn-inline"><Link2 size={18} aria-hidden="true" />내 생각의 흔적</span>}
      aside={<span className="jn-quiet">근거에서 설명까지</span>}
    >
      {traced.length ? (
        traced.map(([id, r]) => (
          <article className="jn-trace__item" key={id}>
            <p className="jn-trace__when">
              {journeyStages.find((s) => s.id === id)?.label} · 내가 남긴 생각
            </p>
            {r.evidence.map((e) => (
              <button type="button" className="jn-source" key={e} onClick={() => source(e)}>
                <Link2 size={16} aria-hidden="true" />
                <span>{getSentence(e, attempt)?.text}</span>
              </button>
            ))}
            <p>{r.answer || "아직 설명을 쓰지 않았어요."}</p>
            {r.reason && <p className="jn-quiet">고른 이유 · {r.reason}</p>}
            {(attempt.annotations || []).filter(a => a.passageId === journeyPassages[journeyTasks[id as keyof typeof journeyTasks].passage].id).map(a => (
              <div className="jn-trace__note" key={a.id}>
                <button type="button" className="jn-source" onClick={() => source(a.sentenceId)}>
                  <PenLine size={16} aria-hidden="true" />
                  <span>{a.quote}</span>
                </button>
                <p>{a.note}</p>
              </div>
            ))}
          </article>
        ))
      ) : (
        <p className="jn-quiet">직접 고른 근거와 쓴 설명이 이곳에 이어져요.</p>
      )}
    </Disclosure>
  );

  const phaseAt = phases.findIndex((p) => p.stages.includes(attempt.stage));
  const phaseState = (i: number): StageState => (i < phaseAt ? "done" : i === phaseAt ? "now" : "todo");
  const vocabulary = journeyVocabulary.filter(v => readingLevels.indexOf(v.level) <= readingLevels.indexOf(level) && passage.paragraphs.some(p => p.sentences.some(s => s.text.includes(v.word))));
  const shelf = Object.entries(journeyPassages).map(([key, p]) => ({
    key, p, cover: coverFor(`${p.subject} ${p.title}`, p.title),
    when: journeyStages.filter(s => (s.id === "model" && key === "solution") || (isTaskStage(s.id) && journeyTasks[s.id].passage === key)).map(s => s.label).join(" · "),
  }));

  return (
    <div className="jn">
      <header className="jn-head">
        <div className="jn-head__text">
          <p className="jn-eyebrow">생각을 배우는 읽기 · 정의·세부 정보</p>
          <h1>{JOURNEY_GOAL}</h1>
        </div>
        <div className="jn-head__aside">
          <span className="jn-save" data-failed={failed || undefined} role="status">
            {failed ? <CloudAlert size={20} aria-hidden="true" /> : <CloudCheck size={20} aria-hidden="true" />}
            {failed
              ? "기기 저장 실패 · 창을 닫기 전 내용을 복사해 주세요"
              : "이 기기에 자동 저장"}
          </span>
          <Stages label="세 단계 읽기" steps={phases.map((p, i) => ({
            label: p.label, state: phaseState(i),
            detail: i === phaseAt ? `${p.stages.indexOf(attempt.stage) + 1}/${p.stages.length}` : undefined,
          }))} />
        </div>
      </header>

      {attempt.version === 1 && (
        <Notice tone="warn" title="이전 분량으로 저장된 수업이에요"
          action={<Button variant="secondary" onClick={() => { store.start(); setPreview(null); }}>기록을 보관하고 새 지문 시작</Button>}>
          더 긴 글과 수준 선택을 사용하려면 새 연습을 시작해요.
        </Notice>
      )}

      <Disclosure className="jn-outline" summary="전체 과정 살펴보기"
        aside={<span className="jn-quiet num">{String(index + 1).padStart(2, "0")} / 08 · {step.label}</span>}>
        <nav aria-label="수업 과정">
          <ol className="jn-steps">
            {journeyStages.map((s, i) => (
              <li key={s.id}>
                <button
                  type="button"
                  disabled={i > attempt.reached}
                  aria-current={s.id === attempt.stage ? "step" : undefined}
                  onClick={(e) => { e.currentTarget.closest("details")?.removeAttribute("open"); go(s.id); }}
                >
                  <i className="num" aria-hidden="true">{i + 1}</i>
                  {s.label}
                </button>
              </li>
            ))}
          </ol>
        </nav>
      </Disclosure>

      <section className="jn-step">
        <div>
          <p className="jn-eyebrow">
            {step.label} <span className="num">· {String(index + 1).padStart(2, "0")} / 08</span>
          </p>
          <h2 ref={heading} tabIndex={-1}>
            {step.title}
          </h2>
          <p>{step.description}</p>
        </div>
        {index > 0 && (
          <Button variant="ghost" onClick={() => go(journeyStages[index - 1].id)}>
            <ArrowLeft size={18} aria-hidden="true" /> 이전 과정
          </Button>
        )}
      </section>

      {attempt.stage === "start" ? (
        <div className="jn-intro">
          <Card className="jn-intro__main">
            <p className="jn-eyebrow">오늘 배울 읽기 방법</p>
            <h3 className="jn-intro__title">
              무엇을 설명하는 말인지 <em>정확히 연결해 봐요.</em>
            </h3>
            <p>
              뜻을 묻는 낱말을 확인하고, 글에서 설명을 찾고, 내 말이 원문과 맞는지
              비교해요.
            </p>

            <div className="jn-block">
              <p className="jn-block__title">이 수업에서 읽는 글 <span className="num">{shelf.length}편</span></p>
              <ul className="jn-shelf">
                {shelf.map(({ key, p, cover, when }) => (
                  <li key={key}>
                    <Cover text={`${p.subject} ${p.title}`} title={p.title} className="jn-shelf__cover" />
                    <Chip tone={cover.subject}>{p.subject.split(" · ")[0]}</Chip>
                    <b>{p.title}</b>
                    <small>{when}</small>
                  </li>
                ))}
              </ul>
            </div>

            <fieldset className="jn-block jn-levels">
              <legend className="jn-block__title">5학년 · 오늘 읽을 글</legend>
              <p className="jn-quiet">읽기 목표는 같고, 분량과 추가 개념이 달라요.</p>
              {grade !== 5 && (
                <Notice tone="info">
                  이 수업은 5학년 글로 만들었어요. {grade < 5 ? "어렵게 느껴지면 도움글부터 읽어 봐요." : "더 깊이 읽고 싶으면 도전글을 골라 봐요."}
                </Notice>
              )}
              <div className="jn-levels__list">
                {readingLevels.map(l => (
                  <button key={l} type="button" className="jn-level" aria-pressed={level === l && attempt.version === 2}
                    onClick={() => { if (l !== level || attempt.version === 1) store.start(l); }}>
                    <b>{readingLevelLabels[l]}</b>
                    <small>{levelNotes[l]}</small>
                  </button>
                ))}
              </div>
              <p className="jn-quiet">글을 바꾸면 새 연습 기록을 만들어요. 같은 소재를 다시 읽은 기록은 남아요.</p>
            </fieldset>

            <div className="jn-intro__actions">
              <Button size="lg" onClick={() => go("model")}>
                생각하는 방법부터 보기 <ArrowRight size={22} aria-hidden="true" />
              </Button>
              <Button variant="ghost" onClick={() => go("independent")}>
                방법을 알고 있어요. 혼자 먼저 해볼래요
              </Button>
            </div>
          </Card>
          <aside className="jn-intro__aside">
            <p className="jn-eyebrow">작은 도움에서, 스스로 읽기까지</p>
            <ol className="jn-path">
              {introSteps.map(({ Icon, title, text }, i) => (
                <li key={title}>
                  <span className="jn-path__icon" aria-hidden="true"><Icon size={22} /></span>
                  <div>
                    <small className="num">0{i + 1}</small>
                    <h3>{title}</h3>
                    <p>{text}</p>
                  </div>
                </li>
              ))}
            </ol>
            <p className="jn-quiet">
              어려울 때는 도움을 펼쳐도 괜찮아요. 도움을 받은 부분도 소중한 학습
              기록이에요.
            </p>
          </aside>
        </div>
      ) : (
        <>
          {showReader && (
            <div className="jn-switch">
              <Segmented label="학습 화면 전환" value={pane} onChange={setPane} options={[
                { value: "text", label: <span className="jn-inline"><BookOpen size={18} aria-hidden="true" />글 읽기{response.evidence.length > 0 && ` · 근거 ${response.evidence.length}`}</span> },
                { value: "activity", label: <span className="jn-inline"><PenLine size={18} aria-hidden="true" />{step.label}</span> },
              ]} />
              {pane === "text" && task && <p className="jn-switch__q">{task.prompt}</p>}
            </div>
          )}
          <div className="jn-work" data-reader={showReader ? "" : undefined} data-pane={pane}>
            {showReader && (
              <section className="jn-reader" aria-label="읽기 본문"
                style={{ "--passage-scale": scales[prefs.scale] } as React.CSSProperties}>
                <div className="jn-reader__top">
                  <Chip>{passage.subject}</Chip>
                  <Segmented label="글자 크기" value={String(prefs.scale)} onChange={v => updatePrefs({ scale: Number(v) as 0 | 1 | 2 })}
                    options={[13, 16, 19].map((size, i) => ({ value: String(i), label: <span style={{ fontSize: size }} aria-label={["글자 보통", "글자 크게", "글자 아주 크게"][i]}>가</span> }))} />
                </div>
                <h2 className="jn-reader__title">{passage.title}</h2>
                <p className="jn-quiet num">5학년 · {attempt.version === 1 ? "이전 짧은 글" : readingLevelLabels[level]} · {metrics.chars.toLocaleString()}자 · {metrics.words}어절 · {metrics.paragraphs}문단</p>
                <p className="jn-legend"><b>{attempt.stage === "model" ? "선생님 시범" : "내 생각 표시"}</b><span>□ 대상</span><span>밑줄 · 근거</span><span>→ 연결</span></p>
                {selectable && (
                  <div className="jn-tools">
                    <Segmented label="본문을 누르면 할 일" value={markMode ? "mark" : "pick"}
                      onChange={v => { if (v === "pick") { setMarkMode(false); setAnnotating(""); } else setMarkMode(true); }}
                      options={[{ value: "pick", label: "문장을 근거로 고르기" }, { value: "mark", label: "구절에 생각 표시하기" }]} />
                    <AnnotationUndo available={!!attempt.annotationHistory?.length} onUndo={store.undoAnnotation} />
                  </div>
                )}
                <p className="jn-quiet">
                  {selectable
                    ? markMode ? "구절을 드래그하거나 문장을 눌러 표시해요. 선택한 이유는 내 설명으로 가져올 수 있어요." : "근거로 쓸 문장을 눌러 선택해요. 다시 누르면 해제돼요."
                    : attempt.stage === "model"
                      ? "시범에서 살펴보는 구절을 본문과 함께 읽어요."
                      : "내가 고른 근거를 원문에서 다시 확인해요."}
                </p>
                <div className="jn-passage" data-pickable={selectable ? "" : undefined}>
                  {passage.paragraphs.map((p, i) => (
                    <div className="jn-para" key={p.id}>
                      <span className="jn-para__no num" aria-label={`${i + 1}문단`}>
                        {i + 1}
                      </span>
                      <p>
                        {p.sentences.map((s) => (
                          <React.Fragment key={s.id}>
                            <span
                              role="button"
                              tabIndex={0}
                              ref={(el) => {
                                quoteRefs.current[s.id] = el;
                              }}
                              className="jn-sent"
                              onKeyDown={(e) => { if (e.target === e.currentTarget && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); e.currentTarget.click(); } }}
                              data-picked={response.evidence.includes(s.id) ? "" : undefined}
                              data-model={attempt.stage === "model" && model.anchor === s.id ? "" : undefined}
                              data-focused={focusQuote === s.id ? "" : undefined}
                              aria-pressed={
                                selectable && !markMode
                                  ? response.evidence.includes(s.id)
                                  : undefined
                              }
                              aria-label={
                                selectable
                                  ? markMode ? `${s.text} 생각 표시` : `${s.text} 근거 ${response.evidence.includes(s.id) ? "해제" : "선택"}`
                                  : s.text
                              }
                              onMouseUp={(e) => { const text = e.currentTarget.querySelector<HTMLElement>(".jn-sent__text"); selectedRange.current = text && selectable ? selectedTextAnchor(text, s.id, s.text) : null; }}
                              onTouchEnd={(e) => { const text = e.currentTarget.querySelector<HTMLElement>(".jn-sent__text"); const range = text && selectable ? selectedTextAnchor(text, s.id, s.text) : null; if (range) { setMarkMode(true); openAnnotation(s.id, undefined, range); } }}
                              onClick={() => {
                                if (selectable && (markMode || selectedRange.current)) openAnnotation(s.id, undefined, selectedRange.current || undefined);
                                else if (taskId && selectable)
                                  store.edit(taskId, {
                                    evidence: response.evidence.includes(s.id)
                                      ? response.evidence.filter(
                                          (id) => id !== s.id,
                                        )
                                      : [...response.evidence, s.id],
                                  });
                                else setFocusQuote(s.id);
                              }}
                            >
                              <span className="jn-sent__text"><MarkedSentence text={s.text} marks={attempt.stage === "model" ? (modelTrail ? modelSteps.slice(0, attempt.modelStep + 1) : [model]).filter(m => m.anchor === s.id).map(m => m.marking) : annotations.filter(a => a.sentenceId === s.id)} /></span>
                              {response.evidence.includes(s.id) && (
                                <Check size={16} strokeWidth={3} aria-label="선택한 근거" />
                              )}
                            </span>{" "}
                          </React.Fragment>
                        ))}
                      </p>
                      {attempt.stage === "model" && p.sentences.some(s => s.id === model.anchor) && (
                        <aside className="jn-think">
                          <b>{model.marking.label} · 선생님 생각</b>
                          <p>“{model.thought}”</p>
                          {attempt.modelStep === 2 && <p className="jn-think__rel">□ 용질 → 녹는 물질 → 예: 소금</p>}
                        </aside>
                      )}
                      <AnnotationNotes annotations={annotations.filter(a => p.sentences.some(s => s.id === a.sentenceId))} passage={passage} onRemove={selectable ? store.removeAnnotation : undefined} onEdit={selectable ? a => openAnnotation(a.sentenceId, a) : undefined} onUse={selectable ? useThought : undefined} />
                      {selectable && p.sentences.some(s => s.id === annotating) && <AnnotationEditor key={`${attempt.id}-${annotating}-${editingAnnotation?.id || initialAnchor?.start || "new"}`} passage={passage} sentenceId={annotating} annotation={editingAnnotation} initialAnchor={initialAnchor} guided={attempt.stage === "guided"} onSave={store.annotate} onClose={() => setAnnotating("")} />}
                    </div>
                  ))}
                </div>
                {!check && !!vocabulary.length && (
                  <Disclosure summary="읽기를 돕는 낱말">
                    <dl className="jn-vocab">
                      {vocabulary.map(v => <div key={v.word}><dt>{v.word}</dt><dd>{v.meaning}</dd></div>)}
                    </dl>
                  </Disclosure>
                )}
                <p className="jn-reader__foot">
                  {attempt.stage === "model"
                    ? "밑줄 · 선생님이 살펴보는 부분"
                    : response.evidence.length
                      ? `내가 고른 근거 ${response.evidence.length}개`
                      : "글을 다시 읽어도 괜찮아요"}
                </p>
                {preview && (
                  <Button
                    variant="soft"
                    onClick={() => {
                      setPreview(null);
                      setFocusQuote("");
                      setPane("activity");
                    }}
                  >
                    내 작업으로 돌아가기 <ArrowRight size={18} aria-hidden="true" />
                  </Button>
                )}
              </section>
            )}

            <div className="jn-activity">
              {attempt.stage === "model" && (
                <Card className="jn-model">
                  <p className="jn-eyebrow">
                    <Lightbulb size={18} aria-hidden="true" /> 선생님의 생각{" "}
                    <span className="num">시범 {attempt.modelStep + 1} / 3</span>
                  </p>
                  <h3>{model.label}</h3>
                  <blockquote className="jn-quote">“{model.quote}”</blockquote>
                  <p>본문 옆의 생각 말풍선을 읽고, 표시한 까닭을 자신의 말로 따라 해 봐요.</p>
                  <Segmented label="시범 순서" value={String(attempt.modelStep)} onChange={v => store.model(Number(v))}
                    options={modelSteps.map((m, i) => ({ value: String(i), label: <span aria-label={`${i + 1}. ${m.label}`}>{i + 1}</span> }))} />
                  <p className="jn-quiet">
                    본문의 표시된 부분과 선생님의 생각을 비교해 봐요.
                  </p>
                  <Checkbox label="앞에서 살핀 표시도 함께 보기" checked={modelTrail} onChange={e => setModelTrail(e.target.checked)} />
                  <Button
                    size="lg"
                    block
                    onClick={() =>
                      attempt.modelStep < 2
                        ? store.model(attempt.modelStep + 1)
                        : next()
                    }
                  >
                    {attempt.modelStep < 2
                      ? "다음 생각 보기"
                      : "이제 같이 해보기"}{" "}
                    <ArrowRight size={22} aria-hidden="true" />
                  </Button>
                </Card>
              )}

              {taskId && task && (
                <Card className="jn-task">
                  <p className="jn-eyebrow">
                    <PenLine size={18} aria-hidden="true" /> 내가 해볼 일{" "}
                    <Chip>
                      {check
                        ? response.helpLevel
                          ? "도움과 함께 연습"
                          : "혼자 확인해요"
                        : step.label}
                    </Chip>
                  </p>
                  <h3>{task.prompt}</h3>
                  {check && (
                    <p className="jn-quiet">
                      {attempt.exposures[
                        `${journeyPassages[task.passage].id}@${journeyPassages[task.passage].version}`
                      ] === "practiced"
                        ? "전에 열어본 글이에요. 이번 응답은 다시 연습한 기록으로 남아요."
                        : "설명은 선생님이 근거와 함께 확인해요. 도움을 펼치면 도움을 받은 연습으로 남아요."}
                    </p>
                  )}
                  <div className="jn-field">
                    <p className="jn-field__label"><i className="num">1</i>글에서 고른 근거</p>
                    {response.evidence.length ? (
                      <ul className="jn-picked">
                        {response.evidence.map((id) => (
                          <li key={id}>
                            <button
                              type="button"
                              className="jn-source"
                              onClick={() => {
                                setFocusQuote(id);
                                setPane("text");
                              }}
                            >
                              <Link2 size={16} aria-hidden="true" />
                              <span>{getSentence(id, attempt)?.text}</span>
                            </button>
                            <IconButton
                              label={`근거 삭제: ${getSentence(id, attempt)?.text}`}
                              onClick={() =>
                                store.edit(taskId, {
                                  evidence: response.evidence.filter(
                                    (x) => x !== id,
                                  ),
                                })
                              }
                            >
                              <X size={20} />
                            </IconButton>
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <Button
                        variant="soft"
                        className="jn-wrapbtn"
                        onClick={() => {
                          setPane("text");
                          requestAnimationFrame(() =>
                            quoteRefs.current[
                              passage.paragraphs[0].sentences[0].id
                            ]?.focus(),
                          );
                        }}
                      >
                        <BookOpen size={18} aria-hidden="true" /> 본문에서 설명하는 문장을 골라요{" "}
                        <ArrowRight size={18} aria-hidden="true" />
                      </Button>
                    )}
                  </div>
                  <label className="jn-field">
                    <span className="jn-field__label"><i className="num">2</i>{task.target}의 뜻을 내 말로 설명해요</span>
                    <TextArea
                      rows={3}
                      value={response.answer}
                      onChange={(e) =>
                        store.edit(taskId, { answer: e.target.value })
                      }
                      placeholder="고른 근거와 연결해 설명해 보세요."
                    />
                    {attempt.version >= 2 && <span className="jn-quiet">뜻을 찾은 뒤에는 다른 문단의 예와 비교해 보세요. 정의를 뒷받침하는 사례도 근거로 함께 고를 수 있어요.</span>}
                  </label>
                  <label className="jn-field">
                    <span className="jn-field__label"><i className="num">3</i>이 구절을 고른 이유는 무엇인가요?</span>
                    <TextArea
                      rows={2}
                      value={response.reason}
                      onChange={(e) =>
                        store.edit(taskId, { reason: e.target.value })
                      }
                      placeholder="이 구절이 내 설명의 근거가 되는 이유를 적어요."
                    />
                  </label>
                  {!!taskAnnotations.length && (
                    <div className="jn-bring">
                      <p className="jn-quiet">표시하며 남긴 이유를 가져와 다듬어요.</p>
                      {taskAnnotations.map(a => (
                        <Button variant="soft" className="jn-wrapbtn" key={a.id} onClick={() => useThought(a)}>
                          “{a.quote}”의 생각 가져오기 <ArrowRight size={18} aria-hidden="true" />
                        </Button>
                      ))}
                    </div>
                  )}
                  {taskId === "guided" && <p className="jn-say">먼저 소리 내어 말해 봐요. “나는 ___에 표시했어. 이 말이 ___을 설명하니까 ___라고 생각해.”</p>}
                  <div className="jn-help">
                    <Button
                      variant="soft"
                      className="jn-wrapbtn"
                      onClick={() =>
                        store.edit(taskId, {
                          helpLevel: Math.min(3, response.helpLevel + 1),
                        })
                      }
                      disabled={response.helpLevel === 3}
                    >
                      <CircleHelp size={18} aria-hidden="true" />
                      {response.helpLevel === 0
                        ? check
                          ? "도움을 받고 연습하기"
                          : "생각을 돕는 질문 보기"
                        : response.helpLevel < 3
                          ? "조금 더 도움받기"
                          : "도움 질문을 모두 펼쳤어요"}
                      <span className="num">{response.helpLevel}/3</span>
                    </Button>
                    {response.helpLevel > 0 && (
                      <ol className="jn-hints" aria-live="polite" aria-label="생각을 돕는 질문">
                        {task.hints.slice(0, response.helpLevel).map((hint, i) => (
                          <li key={hint}>
                            <i className="num">{i + 1}</i>
                            {hint}
                          </li>
                        ))}
                      </ol>
                    )}
                  </div>
                  {dirty && (
                    <Button
                      size="lg"
                      block
                      className="jn-wrapbtn"
                      disabled={incomplete || !dirty}
                      onClick={() => {
                        store.submit(taskId);
                        requestAnimationFrame(() => feedback.current?.focus());
                      }}
                    >
                      {latest
                        ? "고친 설명으로 다시 확인하기"
                        : "근거와 설명 함께 확인하기"}{" "}
                      <ArrowRight size={22} aria-hidden="true" />
                    </Button>
                  )}
                  {incomplete && (
                    <p className="jn-quiet">
                      근거, 내 설명, 고른 이유를 남기면 함께 확인할 수 있어요.
                    </p>
                  )}
                  {latest && (
                    <div
                      className="jn-feedback"
                      data-tone={latest.evidenceMatch ? "ok" : "retry"}
                      role="status"
                      ref={feedback}
                      tabIndex={-1}
                    >
                      <p className="jn-eyebrow">원문과 비교하기</p>
                      <h4>
                        {latest.evidenceMatch
                          ? "뜻을 직접 설명하는 구절을 골랐어요."
                          : "고른 구절이 낱말의 뜻을 직접 설명하는지 살펴봐요."}
                      </h4>
                      {latest.review && (
                        <div className="jn-teacher">
                          <MessageCircle size={18} aria-hidden="true" />
                          <div><b>선생님이 남긴 다음 질문</b><p>{latest.review.note}</p></div>
                        </div>
                      )}
                      <p>{task.feedback}</p>
                      <p className="jn-quiet">
                        근거 위치를 비교한 안내예요. 내 설명과 이유는 교사
                        검토가 필요해요.
                        {dirty && " 수정 중인 내용은 다시 확인해 주세요."}
                      </p>
                      <Button
                        size="lg"
                        className="jn-wrapbtn"
                        disabled={dirty}
                        onClick={next}
                      >
                        {taskId === "guided"
                          ? "도움을 줄여서 해보기"
                          : taskId === "faded"
                            ? "내 생각을 문장으로 잇기"
                            : taskId === "independent"
                              ? "다른 주제에 사용해 보기"
                              : "내 학습 돌아보기"}{" "}
                        <ArrowRight size={22} aria-hidden="true" />
                      </Button>
                    </div>
                  )}
                </Card>
              )}

              {attempt.stage === "writing" && (
                <Card className="jn-writing">
                  <p className="jn-eyebrow">
                    <PenLine size={18} aria-hidden="true" /> 내 생각을 잇는 작업 공간{" "}
                    <Chip>읽기 → 쓰기</Chip>
                  </p>
                  <div className="jn-writing__grid">
                    <div>{trace(true)}</div>
                    <div className="jn-writing__form">
                      <h3>용매와 증발을 처음 듣는 친구에게 설명해 볼까요?</h3>
                      <p>
                        앞에서 읽은 두 글을 떠올리며 각각의 뜻을 정리해요. 내가
                        고른 근거와 설명이 맞는지도 살펴봐요.
                      </p>
                      {evidenceChanged && (
                        <Notice tone="warn" role="status">
                          앞에서 고른 근거가 바뀌었어요. 저장한 설명도 맞는지
                          확인해 봐요.
                        </Notice>
                      )}
                      <label className="jn-field">
                        <span className="jn-field__label">나의 설명</span>
                        <TextArea
                          rows={8}
                          value={attempt.writing}
                          onChange={(e) => store.write(e.target.value)}
                          placeholder="용매는 …&#10;증발은 …&#10;이렇게 설명한 근거는 …"
                        />
                      </label>
                      <Button
                        variant="secondary"
                        disabled={
                          !attempt.writing.trim() ||
                          (previousRevision?.text === attempt.writing &&
                            !evidenceChanged)
                        }
                        onClick={store.saveRevision}
                      >
                        <Check size={18} aria-hidden="true" />
                        {attempt.revisions.length
                          ? "고친 문장 남기기"
                          : "첫 문장 남기기"}
                      </Button>
                      {attempt.revisions.length > 0 && (
                        <Disclosure summary={<>처음 문장과 수정 기록 · <span className="num">{attempt.revisions.length}개</span></>}>
                          {attempt.revisions.map((r, i) => (
                            <blockquote className="jn-revision" key={`${i}-${r.at}`}>
                              <small>
                                {i === 0 ? "처음 쓴 문장" : `${i}번째 수정`}
                              </small>
                              <p>{r.text}</p>
                            </blockquote>
                          ))}
                        </Disclosure>
                      )}
                      <div className="jn-selfcheck">
                        <h4>원문과 나란히 확인해요</h4>
                        <ul>
                          <li>낱말의 뜻을 바꾸지 않았나요?</li>
                          <li>예시만 쓰지 않고 뜻을 설명했나요?</li>
                          <li>내가 고른 구절이 설명을 뒷받침하나요?</li>
                        </ul>
                      </div>
                      <Button
                        size="lg"
                        block
                        disabled={!attempt.writing.trim()}
                        onClick={() => {
                          store.saveRevision();
                          next();
                        }}
                      >
                        이제 혼자 확인해 보기 <ArrowRight size={22} aria-hidden="true" />
                      </Button>
                    </div>
                  </div>
                </Card>
              )}

              {attempt.stage === "reflection" && (
                <section className="jn-reflect">
                  <div className="jn-done">
                    <SceneDone />
                    <div>
                      <h3>고른 근거가, 나만의 설명으로 이어졌어요.</h3>
                      <p>
                        과정을 마친 것과 읽기 능력을 확인한 것은 달라요. 남긴
                        설명은 선생님이 함께 살펴봅니다.
                      </p>
                    </div>
                  </div>
                  <LearningEvidenceReport
                    audience="student"
                    attemptId={attempt.id}
                  />
                  <Card>
                    <label className="jn-field">
                      <span className="jn-field__label">다음 글에서도 기억하고 싶은 읽기 방법</span>
                      <TextArea
                        rows={2}
                        value={attempt.reflection}
                        onChange={(e) => store.reflect(e.target.value)}
                        placeholder="다음에는 어떤 부분을 먼저 살펴볼까요?"
                      />
                    </label>
                  </Card>
                  <div className="jn-finish">
                    <Button
                      variant="secondary"
                      onClick={() => {
                        store.start(level);
                        setPreview(null);
                      }}
                    >
                      <RotateCcw size={18} aria-hidden="true" /> 같은 수업 다시 연습
                    </Button>
                    <Button
                      size="lg"
                      onClick={() =>
                        useCoursewareStore.getState().setStudentMode("portal")
                      }
                    >
                      배움터로 돌아가기 <ArrowRight size={22} aria-hidden="true" />
                    </Button>
                  </div>
                  <p className="jn-quiet">
                    이전 기록은 보존됩니다. 다시 열어본 글은 새 글 확인으로
                    계산하지 않아요.
                  </p>
                </section>
              )}
              {!["writing", "reflection"].includes(attempt.stage) && trace()}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
