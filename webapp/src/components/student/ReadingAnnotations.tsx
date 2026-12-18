import React, { useEffect, useRef, useState } from "react";
import { ArrowRight, Check, PenLine, Undo2, X } from "lucide-react";
import { Button, Field, FilterChips, IconButton, Select, TextArea } from "../../ui";
import { annotationKinds, type JourneyAnnotation } from "../../services/learningJourney";
import { makeTextAnchor, resolveMarkRange, validAnnotation, type TextAnchor } from "../../services/annotations";
import type { JourneyPassage } from "../../data/learningJourney";
import "../../next/reading.css";

/** 글 안에서 풀이를 볼 수 있는 낱말. start는 문장 안의 자리다. */
export type GlossWord = { word: string; meaning: string; start: number };

/**
 * 표시(marks)를 입힌 문장. 표시 종류마다 `lj-mark-<종류>` 클래스가 붙는다(모양은 reading.css).
 * words를 주면 그 낱말을 누를 수 있는 낱말 풀이 버튼으로 그린다. 글자는 원문 그대로다.
 */
export function MarkedSentence({ text, marks, words, onWord }: {
  text: string; marks: { quote: string; kind: string; anchor?: TextAnchor }[];
  words?: GlossWord[]; onWord?: (word: GlossWord) => void;
}) {
  const ranges = marks.flatMap(m => { const range = resolveMarkRange(text, m); return range ? [{ ...m, ...range }] : []; });
  const gloss = onWord ? words || [] : [];
  const points = [...new Set([0, text.length, ...ranges.flatMap(r => [r.start, r.end]), ...gloss.flatMap(w => [w.start, w.start + w.word.length])])].sort((a, b) => a - b);
  return <>{points.slice(0, -1).map((start, i) => {
    const end = points[i + 1];
    const active = ranges.filter(r => r.start <= start && r.end >= end);
    const part = text.slice(start, end);
    const word = gloss.find(w => w.start === start && w.start + w.word.length === end);
    const inner = word
      ? <button type="button" className="rd-word" aria-label={`낱말 풀이: ${part}`} onClick={e => { e.stopPropagation(); onWord!(word); }}>{part}</button>
      : part;
    return active.length ? <mark key={start} className={active.map(a => `lj-mark-${a.kind}`).join(" ")} title={active.map(a => annotationKinds[a.kind as keyof typeof annotationKinds]?.label).join(" · ")}>{inner}</mark> : <React.Fragment key={start}>{inner}</React.Fragment>;
  })}</>;
}

export function selectedTextAnchor(container: HTMLElement, sentenceId: string, text: string): TextAnchor | null {
  const selection = window.getSelection();
  if (!selection?.rangeCount || selection.isCollapsed) return null;
  const range = selection.getRangeAt(0);
  if (!container.contains(range.startContainer) || !container.contains(range.endContainer)) return null;
  const before = document.createRange();
  before.selectNodeContents(container); before.setEnd(range.startContainer, range.startOffset);
  return makeTextAnchor(sentenceId, text, before.toString().length, before.toString().length + range.toString().length);
}

function RangePicker({ text, sentenceId, value, onChange, label }: { text: string; sentenceId: string; value: TextAnchor; onChange: (anchor: TextAnchor) => void; label: string }) {
  const tokens = [...text.matchAll(/\S+\s*/g)].map(m => ({ text: m[0], start: m.index!, end: m.index! + m[0].trimEnd().length }));
  const change = (start: number, end: number) => { const a = makeTextAnchor(sentenceId, text, start, end); if (a) onChange(a); };
  // 범위는 글에서 끌어서 고른 것을 그대로 쓴다. 어절 목록은 고치고 싶을 때만 연다.
  const [open, setOpen] = useState(false);
  return <div className="rd-range">
    <p className="rd-range__quote"><span>{label}</span><q>{text.slice(value.start, value.end)}</q></p>
    <Button variant="ghost" size="sm" className="rd-range__edit" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? "범위 목록 닫기" : "범위 고치기"}</Button>
    {open && <><div className="ui-form__row">
      <Field label="시작 어절"><Select value={tokens.findIndex(t => t.start <= value.start && t.end >= value.start)} onChange={e => { const t = tokens[+e.target.value]; change(t.start, Math.max(t.end, value.end)); }}>{tokens.map((t, i) => <option key={t.start} value={i}>{i + 1}. {t.text.trim()}</option>)}</Select></Field>
      <Field label="끝 어절"><Select value={tokens.findIndex(t => t.start < value.end && t.end >= value.end)} onChange={e => { const t = tokens[+e.target.value]; change(Math.min(value.start, t.start), t.end); }}>{tokens.map((t, i) => <option key={t.start} value={i}>{i + 1}. {t.text.trim()}</option>)}</Select></Field>
    </div>
    <p className="rd-quiet">시작과 끝 어절로 범위를 맞춰요. 글에서 다시 끌어서 골라도 돼요.</p></>}
  </div>;
}

export function AnnotationEditor({ passage, sentenceId, onSave, onClose, guided, initialAnchor, annotation, kinds }: {
  passage: JourneyPassage; sentenceId: string; onSave: (a: JourneyAnnotation) => void; onClose: () => void; guided: boolean;
  initialAnchor?: TextAnchor; annotation?: JourneyAnnotation; kinds?: JourneyAnnotation["kind"][];
}) {
  const sentences = passage.paragraphs.flatMap(p => p.sentences);
  const sentence = sentences.find(s => s.id === sentenceId)!;
  const [kind, setKind] = useState<JourneyAnnotation["kind"]>(annotation?.kind || (!kinds?.length || kinds.includes("evidence") ? "evidence" : kinds[0]));
  const [anchor, setAnchor] = useState<TextAnchor>(() => annotation?.anchor || initialAnchor || makeTextAnchor(sentenceId, sentence.text, 0, sentence.text.length)!);
  const [note, setNote] = useState(annotation?.note || "");
  const [linkedId, setLinkedId] = useState(annotation?.linkedAnchor?.sentenceId || annotation?.linkedSentenceId || sentenceId);
  const [linkedAnchor, setLinkedAnchor] = useState<TextAnchor | undefined>(annotation?.linkedAnchor);
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => { title.current?.focus(); }, []);
  const target = sentences.find(s => s.id === linkedId)!;
  const destination = linkedAnchor || makeTextAnchor(linkedId, target.text, 0, target.text.length)!;
  // 표시 종류는 수업이 정한 2~3개만 보여 준다. 예전에 다른 종류로 남긴 표시는 고칠 때 그 종류가 함께 보인다.
  const basic: JourneyAnnotation["kind"][] = kinds?.length ? kinds : guided ? ["target", "evidence", "link"] : ["evidence", "condition", "link"];
  const tools = [...new Set([...basic, ...(annotation ? [annotation.kind] : [])])];
  const draft: JourneyAnnotation = { id: annotation?.id || "draft", passageId: passage.id, passageVersion: passage.version, sentenceId, quote: anchor.quote, kind, note: note.trim(), anchor, author: "student", ...(kind === "link" ? { linkedSentenceId: linkedId, linkedAnchor: destination } : {}) };
  return <section className="rd-noteform" aria-label="내 생각 표시 편집">
    <header className="rd-noteform__head">
      <h3 tabIndex={-1} ref={title}>{annotation ? "내 표시와 생각 고치기" : "이 구절에서 시작한 내 생각"}</h3>
      <IconButton label="생각 표시 닫기" onClick={onClose}><X size={20} /></IconButton>
    </header>
    <RangePicker text={sentence.text} sentenceId={sentenceId} value={anchor} onChange={setAnchor} label="내가 고른 구절" />
    <div className="rd-noteform__kinds">
      <FilterChips label="표시 종류" value={kind} onChange={setKind}
        options={tools.map(k => ({ value: k, label: `${annotationKinds[k].symbol} ${annotationKinds[k].label}` }))} />
    </div>
    {kind === "link" && <div className="rd-noteform__link">
      <Field label="이어 읽을 문장"><Select value={linkedId} onChange={e => { setLinkedId(e.target.value); setLinkedAnchor(undefined); }}>{sentences.map((s, i) => <option key={s.id} value={s.id}>{i + 1}. {s.text}</option>)}</Select></Field>
      <RangePicker text={target.text} sentenceId={linkedId} value={destination} onChange={setLinkedAnchor} label="연결할 다른 구절" />
      <p className="rd-relation">“{anchor.quote}” <ArrowRight size={16} aria-hidden="true" /> “{destination.quote}”</p>
    </div>}
    <Field label={annotationKinds[kind].prompt}>
      <TextArea rows={2} value={note} onChange={e => setNote(e.target.value)} placeholder={guided ? "나는 이 말을 보고 ___라고 생각했어. 왜냐하면 ___." : "먼저 말해 보고, 짧게 남겨도 괜찮아요."} />
    </Field>
    <div className="rd-noteform__actions">
      <Button variant="ghost" onClick={onClose}>취소</Button>
      <Button variant="secondary" disabled={!validAnnotation(passage, draft)} onClick={() => {
        const at = new Date().toISOString();
        onSave({ ...draft, id: annotation?.id || crypto.randomUUID(), createdAt: annotation?.createdAt || at, updatedAt: at, revisions: annotation ? [...(annotation.revisions || []), { quote: annotation.quote, kind: annotation.kind, note: annotation.note, anchor: annotation.anchor, linkedAnchor: annotation.linkedAnchor, at: annotation.updatedAt || at }] : [] });
        onClose();
      }}><Check size={18} aria-hidden="true" />{annotation ? "고친 생각 남기기" : "표시와 생각 남기기"}</Button>
    </div>
  </section>;
}

export function AnnotationNotes({ annotations, passage, onRemove, onEdit, onUse }: { annotations: JourneyAnnotation[]; passage: JourneyPassage; onRemove?: (id: string) => void; onEdit?: (a: JourneyAnnotation) => void; onUse?: (a: JourneyAnnotation) => void }) {
  if (!annotations.length) return null;
  return <div className="rd-notes">{annotations.map(a => <article className="rd-note" data-kind={a.kind} key={a.id}>
    <p className="rd-note__kind"><span>내 생각 · {annotationKinds[a.kind].symbol} {annotationKinds[a.kind].label}</span>{!!a.revisions?.length && <span>생각 수정 {a.revisions.length}회</span>}</p>
    <q>{a.quote}</q>
    {a.linkedSentenceId && <p className="rd-relation"><ArrowRight size={16} aria-hidden="true" />{a.linkedAnchor?.quote || passage.paragraphs.flatMap(p => p.sentences).find(s => s.id === a.linkedSentenceId)?.text || "연결 구절의 원문 확인 필요"}</p>}
    <p className="rd-note__text">{a.note}</p>
    {!!a.revisions?.length && <details className="rd-note__before"><summary>처음 생각과 비교</summary>{a.revisions.map((r, i) => <blockquote key={`${r.at}-${i}`}><small>{i === 0 ? "처음 생각" : "고치기 전"} · “{r.quote}”</small><p>{r.note}</p></blockquote>)}</details>}
    {(onUse || onEdit || onRemove) && <div className="rd-note__actions no-print">
      {onUse && <Button variant="soft" size="sm" onClick={() => onUse(a)}>내 설명에 가져오기<ArrowRight size={16} aria-hidden="true" /></Button>}
      {onEdit && <Button variant="ghost" size="sm" onClick={() => onEdit(a)} aria-label={`표시 고치기: ${a.quote}`}><PenLine size={16} aria-hidden="true" />고치기</Button>}
      {onRemove && <Button variant="ghost" size="sm" onClick={() => onRemove(a.id)} aria-label={`표시 삭제: ${a.quote}`}>지우기</Button>}
    </div>}
  </article>)}</div>;
}

export function AnnotationUndo({ available, onUndo }: { available: boolean; onUndo: () => void }) {
  return <Button variant="ghost" size="sm" className="rd-undo no-print" disabled={!available} onClick={onUndo}><Undo2 size={16} aria-hidden="true" />마지막 표시 작업 되돌리기</Button>;
}
