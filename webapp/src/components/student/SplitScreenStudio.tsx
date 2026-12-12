import React, { useState, useEffect, useRef } from 'react';
import { ArrowLeft, ArrowRight, BookOpen, Bookmark, Check, CloudAlert, CloudCheck, Lightbulb, PanelRight, Slash, SlidersHorizontal, Square, StickyNote, Trash2, Volume2, X } from 'lucide-react';
import { Button, Checkbox, Chip, Disclosure, Drawer, IconButton, Notice, Popover, Segmented, TextInput, useToast, withBold } from '../../ui';

/* 자료의 해설은 원래 HTML로 들어오므로 **강조** 표시만 굵은 글자 태그로 바꾼다. */
const boldHtml = (html?: string) => (html || '').replace(/\*\*(.+?)\*\*/g, '<b>$1</b>');
import { usePracticeState, useReadingWorkspace, useReadingStorageStatus } from '../../store/useReadingWorkspace';
import { useCoursewareStore } from '../../store/useCoursewareStore';
import { ClinicDrill } from './ClinicActivities';
import { speakKoreanText, stopKoreanSpeech } from '../../utils/ttsEngine';
import type { GradeData, VocabNote, HighlightColorType, ClueNoteItem } from '../../types/courseware';
import { GraphicOrganizerBuilder, WritingWorkbench } from '../tei';
import '../../next/studio.css';
import { goalDisplayName } from '../../data/goalNames';

interface SplitScreenStudioProps {
  gradeData: GradeData;
}

// Helper to inject syntactic slash (/) chunking for Korean expository sentences
function applySyntacticChunking(html: string): string {
  return html
    .split(/(<[^>]+>)/g)
    .map((segment) => {
      if (segment.startsWith('<')) return segment;
      return segment
        .replace(/(은|는|이|가|에서|에게|으로|로|에는|에도)\s+/g, '$1 <span class="st-slash">/</span> ')
        .replace(/(고,|며,|지만,|거나,|아서|어서|므로|면)\s+/g, '$1 <span class="st-slash" data-long>//</span> ');
    })
    .join('');
}

export const SplitScreenStudio: React.FC<SplitScreenStudioProps> = ({ gradeData }) => {
  const storageFailed = useReadingStorageStatus(s=>s.failed);
  const {
    readerTheme,
    setReaderTheme,
    fontSize,
    setFontSize,
    showParaNumbers,
    toggleParaNumbers,
    showSlashChunking,
    toggleSlashChunking,
    showFocusRuler,
    toggleFocusRuler,
    activeHighlightColor,
    setActiveHighlightColor,
    ttsRate,
    setTtsRate,
    isTwoColumnMode,
    toggleTwoColumnMode,
    savedVocab,
    saveVocabWord,
    removeVocabWord,
    boostSmartScore,
    unlockVaccine,
    markStepComplete,
    setStudentMode,
  } = useCoursewareStore();

  const csat = gradeData.real_csat_test;
  const comm = gradeData.commercial;
  const ebsr = comm.ebsr_question;
  const wb = comm.writing_workbench;

  // Active right-pane tab: 'csat' | 'ebsr' | 'organizer' | 'cloze' | 'writing'
  const [rightTab, setRightTab] = usePracticeState<'evidence' | 'csat' | 'ebsr' | 'organizer' | 'cloze' | 'writing'>(gradeData.slot_id, 'tab', 'evidence');
  const [mobilePane, setMobilePane] = useState<'passage' | 'activity'>('passage');
  const [selectedParagraphs, setSelectedParagraphs] = usePracticeState<number[]>(gradeData.slot_id, 'paragraphs', []);
  const [currentClues, setCurrentClues] = usePracticeState<ClueNoteItem[]>(gradeData.slot_id, 'notes', []);
  const addClueNote = (_grade: number, text: string, color: HighlightColorType, tag: string) => {
    setCurrentClues(notes => notes.some(note => note.text === text) ? notes : [...notes, {id: crypto.randomUUID(), text, color, tag, createdAt: new Date().toISOString()}]);
  };
  const removeClueNote = (_grade: number, id: string) => setCurrentClues(notes => notes.filter(note => note.id !== id));

  // Question solving state
  const [wrongAttempts, setWrongAttempts] = usePracticeState<Record<number, number>>(gradeData.slot_id, 'wrongAttempts', {});
  const [pickedHistory, setPickedHistory] = usePracticeState<Record<number, number[]>>(gradeData.slot_id, 'pickedHistory', {});
  const [solvedMap, setSolvedMap] = usePracticeState<Record<number, boolean>>(gradeData.slot_id, 'solvedMap', {});
  const [activeQuestionIdx, setActiveQuestionIdx] = usePracticeState<number>(gradeData.slot_id, 'question', 0);

  // Spotlight paragraph index triggered by scaffolding
  const [spotlightState, setSpotlightState] = useState<{
    paraIdx: number;
    quote: string;
    qNo: number;
  } | null>(null);

  // Active Focused Paragraph (for Focus Line Ruler mode)
  const [focusedParaIdx, setFocusedParaIdx] = useState<number>(0);

  // Active Vocab Popover
  const [activeVocab, setActiveVocab] = useState<VocabNote | null>(null);

  // Drawer & Popover UI toggles
  const [showClueDrawer, setShowClueDrawer] = useState<boolean>(false);
  const [showSettingsPopover, setShowSettingsPopover] = useState<boolean>(false);
  const [customClueInput, setCustomClueInput] = useState<string>('');

  // TTS state
  const [isSpeaking, setIsSpeaking] = useState<boolean>(false);
  const [speechMessage, setSpeechMessage] = useState('');
  const [toast, showToast] = useToast();

  // EBSR (TEI-2) state
  const [ebsrPartA, setEbsrPartA] = usePracticeState<number | null>(gradeData.slot_id, 'ebsrA', null);
  const [ebsrPartB, setEbsrPartB] = usePracticeState<number | null>(gradeData.slot_id, 'ebsrB', null);

  const paraRefs = useRef<Record<number, HTMLDivElement | null>>({});
  const passageRef = useRef<HTMLDivElement>(null);

  // Resume practice on this device; official assessment records are separate.
  useEffect(() => {
    stopKoreanSpeech();
    setIsSpeaking(false);
    useReadingWorkspace.getState().visit(gradeData.slot_id);
    const top = useReadingWorkspace.getState().sessions[gradeData.slot_id]?.scrollTop;
    if(passageRef.current && typeof top === 'number') passageRef.current.scrollTop = top;
    return () => stopKoreanSpeech();
  }, [gradeData.id, gradeData.slot_id]);

  const handleToggleTts = () => {
    if (isSpeaking) {
      stopKoreanSpeech();
      setIsSpeaking(false);
    } else {
      if (!('speechSynthesis' in window)) { setSpeechMessage('이 브라우저는 지문 듣기를 지원하지 않아요. 다른 브라우저에서 이용해 주세요.'); return; }
      setSpeechMessage('');
      setIsSpeaking(true);
      const text = `${csat.passage_title}. ${csat.paragraphs.join(' ')}`;
      speakKoreanText(text, ttsRate, () => setIsSpeaking(false), () => setSpeechMessage('지문을 재생하지 못했어요. 기기의 음성 설정을 확인하고 다시 시도해 주세요.'));
    }
  };

  // Drag text selection handler to save clue note
  const handlePassageMouseUp = () => {
    if (typeof window === 'undefined') return;
    const sel = window.getSelection()?.toString().trim();
    if (sel && sel.length >= 2 && sel.length <= 120) {
      const tagLabel =
        activeHighlightColor === 'yellow'
          ? '중심 문장'
          : activeHighlightColor === 'blue'
          ? '구조 표지'
          : '핵심 어휘';
      if (!currentClues.some(note => note.text === sel)) showToast(`‘${tagLabel}’ 단서로 담았어요.`);
      addClueNote(gradeData.grade_num, sel, activeHighlightColor, tagLabel);
    }
  };

  // Option selection handler
  const handleSelectCsatOption = (qNo: number, optNo: number, isCorrect: boolean, formula: string) => {
    if (solvedMap[qNo]) return;
    const prevPicks = pickedHistory[qNo] || [];
    if (!prevPicks.includes(optNo)) {
      setPickedHistory((prev) => ({ ...prev, [qNo]: [...prevPicks, optNo] }));
    }

    const scaff = comm.question_scaffolding.find((s) => s.q_no === qNo);

    if (isCorrect) {
      setSolvedMap((prev) => ({ ...prev, [qNo]: true }));
      const prevWrong = wrongAttempts[qNo] || 0;
      const delta = prevWrong === 0 ? 8 : prevWrong === 1 ? 5 : 3;
      boostSmartScore(gradeData.grade_num, delta);


      const qObj = csat.questions.find((q) => q.q_no === qNo);
      qObj?.options.forEach((o) => {
        const m = o.formula.match(/D[1-6]/);
        if (m) unlockVaccine(m[0]);
      });
    } else {
      const nextWrong = (wrongAttempts[qNo] || 0) + 1;
      setWrongAttempts((prev) => ({ ...prev, [qNo]: nextWrong }));

      const m = formula.match(/D[1-6]/);
      if (m) unlockVaccine(m[0]);

      if (scaff) {
        setSpotlightState({
          paraIdx: scaff.target_para_idx,
          quote: scaff.spotlight_quote,
          qNo,
        });
        setFocusedParaIdx(scaff.target_para_idx);
        const el = paraRefs.current[scaff.target_para_idx];
        if (el) {
          el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }
      }
    }
  };

  const currentQuestion = csat.questions[activeQuestionIdx] || csat.questions[0];

  const pens = [
    { id: 'yellow', label: '중심', tag: '중심 문장' },
    { id: 'blue', label: '구조', tag: '구조 표지' },
    { id: 'pink', label: '어휘', tag: '핵심 어휘' },
  ] as const;
  const steps = [
    { id: 'evidence', label: '근거 찾기' },
    { id: 'csat', label: '판단하기' },
    { id: 'ebsr', label: '답과 근거' },
    { id: 'organizer', label: '관계 연결' },
    { id: 'cloze', label: '생각 연습' },
    { id: 'writing', label: '내 말로 쓰기' },
  ] as const;
  const saveCustomClue = () => {
    if (customClueInput.trim()) {
      addClueNote(gradeData.grade_num, customClueInput.trim(), activeHighlightColor, '직접 메모');
      setCustomClueInput('');
    }
  };
  /* 글에서 단서 문단을 보여 준다. 좁은 화면에서는 글 쪽으로 바꾼 다음 그 문단으로 옮긴다. */
  const showClueParagraph = (paraIdx: number, quote: string, qNo: number) => {
    setSpotlightState({ paraIdx, quote, qNo });
    setMobilePane('passage');
    requestAnimationFrame(() => paraRefs.current[paraIdx]?.scrollIntoView({ behavior: 'smooth', block: 'center' }));
  };
  const ebsrAOk = ebsr.part_a_options.find((a) => a.no === ebsrPartA)?.is_correct;
  const ebsrBOk = ebsr.part_b_options.find((b) => b.no === ebsrPartB)?.is_correct;

  return (
    <div className="st-split" data-pane={mobilePane} data-font={fontSize}>
      {toast}
      {storageFailed && <Notice tone="danger" title="기기에 연습 내용을 저장하지 못했어요">이 창을 닫기 전에 중요한 내용은 따로 복사해 주세요.</Notice>}

      <div className="st-panes">
        <Segmented block label="읽기 화면 전환" value={mobilePane} onChange={setMobilePane} options={[
          { value: 'passage', label: <><BookOpen size={20} />글 읽기</> },
          { value: 'activity', label: <><PanelRight size={20} />생각 활동{selectedParagraphs.length > 0 && <span className="num">근거 {selectedParagraphs.length}개</span>}</> },
        ]} />
      </div>

      {/* 두 칸 모두 그대로 두어, 화면을 바꿔도 쓰던 답과 읽던 자리가 남는다. */}
      <div className="st-split__grid">
        <article className="st-passage" aria-label="읽을 글">
          <div className="st-tools">
            <button type="button" className="st-tool" aria-pressed={showSlashChunking} onClick={toggleSlashChunking}
              title="문장을 뜻 덩어리마다 빗금(/)으로 끊어서 보여 줘요">
              <Slash size={18} /><span>끊어 읽기</span>
            </button>
            <button type="button" className="st-tool" aria-pressed={isSpeaking} onClick={handleToggleTts}>
              {isSpeaking ? <Square size={18} /> : <Volume2 size={18} />}<span>{isSpeaking ? '그만 듣기' : '글 듣기'}</span>
            </button>
            <button type="button" className="st-tool" aria-haspopup="dialog" aria-expanded={showSettingsPopover}
              onClick={() => setShowSettingsPopover(!showSettingsPopover)}>
              <SlidersHorizontal size={18} /><span>보기 설정</span>
            </button>
            <span className="st-tools__save" role="status" data-failed={storageFailed || undefined}
              title={storageFailed ? '기기에 저장하지 못했어요' : '연습한 내용은 이 기기에 저장돼요'}>
              {storageFailed ? <CloudAlert size={20} /> : <CloudCheck size={20} />}
              <span>{storageFailed ? '저장 공간을 확인해 주세요' : '이 기기의 연습 기록'}</span>
            </span>
            <Popover open={showSettingsPopover} onClose={() => setShowSettingsPopover(false)} label="보기 설정">
              <div className="st-sethead">
                <span>글 보기 설정</span>
                <IconButton label="보기 설정 닫기" onClick={() => setShowSettingsPopover(false)}><X size={20} /></IconButton>
              </div>
              <div className="st-set">
                <b>글자 크기</b>
                <Segmented label="글자 크기" value={fontSize} onChange={setFontSize}
                  options={[{ value: 'sm', label: '작게' }, { value: 'md', label: '보통' }, { value: 'lg', label: '크게' }]} />
              </div>
              <div className="st-set">
                <b>종이 색</b>
                <Segmented label="종이 색" value={readerTheme} onChange={setReaderTheme}
                  options={[{ value: 'paper', label: '흰색' }, { value: 'sepia', label: '미색' }, { value: 'dark', label: '어둡게' }]} />
              </div>
              <div className="st-checks">
                <Checkbox label="문단 번호 보기" checked={showParaNumbers} onChange={toggleParaNumbers} />
                <Checkbox label="누른 문단만 또렷하게 보기" checked={showFocusRuler} onChange={toggleFocusRuler} />
                <Checkbox label="글을 두 단으로 보기" checked={isTwoColumnMode} onChange={toggleTwoColumnMode} />
              </div>
            </Popover>
          </div>
          {speechMessage && <p role="status" className="st-tools__msg">{speechMessage}</p>}

          <div ref={passageRef} onScroll={e => useReadingWorkspace.getState().save(gradeData.slot_id, 'scrollTop', e.currentTarget.scrollTop)}
            className="st-paper" data-theme={readerTheme} data-pen={activeHighlightColor}>
            <header className="st-paper__head">
              <p>{gradeData.curriculum_concept.subject} · {csat.paragraphs.length}개 문단</p>
              <h1>{csat.passage_title}</h1>
            </header>

            {spotlightState && (
              <div className="st-spot" role="status">
                <Lightbulb size={20} aria-hidden="true" />
                <p>
                  <b>{spotlightState.qNo}번 문제의 단서가 있는 {spotlightState.paraIdx + 1}문단을 표시했어요.</b>
                  그 문단을 천천히 다시 읽고 문제를 풀어 보세요.
                </p>
                <IconButton label="단서 표시 닫기" onClick={() => setSpotlightState(null)}><X size={20} /></IconButton>
              </div>
            )}

            <div onMouseUp={handlePassageMouseUp} className="st-text" data-cols={isTwoColumnMode ? '' : undefined}>
              {csat.paragraphs.map((paraText, idx) => {
                const isSpotlighted = spotlightState?.paraIdx === idx;
                const isFocused = focusedParaIdx === idx;
                const isDimmed = showFocusRuler && !isFocused;
                const isPicked = selectedParagraphs.includes(idx);

                // Apply syntactic slash chunking if toggled
                const renderedContent = showSlashChunking
                  ? applySyntacticChunking(paraText)
                  : paraText;

                return (
                  <div
                    key={idx}
                    ref={(el) => {
                      paraRefs.current[idx] = el;
                    }}
                    onClick={() => setFocusedParaIdx(idx)}
                    className="st-para"
                    data-numbered={showParaNumbers ? '' : undefined}
                    data-picked={isPicked ? '' : undefined}
                    data-spot={isSpotlighted ? '' : undefined}
                    data-focus={isFocused && showFocusRuler ? '' : undefined}
                    data-dim={isDimmed ? '' : undefined}
                  >
                    {showParaNumbers && <span className="st-para__no" aria-hidden="true">{idx + 1}</span>}
                    <div className="st-para__body">
                      <p className="st-para__text">
                        <span className="sr-only">{idx + 1}문단. </span>
                        <span dangerouslySetInnerHTML={{ __html: renderedContent }} />
                      </p>
                      <button type="button" className="st-keep" aria-pressed={isPicked}
                        aria-label={`${idx + 1}문단 ${isPicked ? '근거 해제' : '근거로 담기'}`}
                        onClick={() => setSelectedParagraphs(prev => prev.includes(idx) ? prev.filter(p => p !== idx) : [...prev, idx])}>
                        {isPicked ? <Check size={18} strokeWidth={3} /> : <Bookmark size={18} />}{isPicked ? '근거에 담았어요' : '근거로 담기'}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            {csat.vocab_notes && csat.vocab_notes.length > 0 && (
              <section className="st-vocab" aria-label="글에서 만난 핵심 낱말">
                <h2>글에서 만난 핵심 낱말</h2>
                <ul>
                  {csat.vocab_notes.map((vn) => {
                    const saved = savedVocab.some(v => v.word === vn.word);
                    return (
                      <li key={vn.word}>
                        <b>{vn.word}</b>
                        <small>{vn.tier}</small>
                        <p>{vn.desc}</p>
                        <button type="button" className="st-keep" aria-pressed={saved}
                          onClick={() => saved ? removeVocabWord(vn.word) : saveVocabWord(vn, gradeData.grade)}>
                          {saved ? <Check size={18} strokeWidth={3} /> : <Bookmark size={18} />}{saved ? '낱말장에 담았어요' : '낱말장에 담기'}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </section>
            )}
          </div>

          <div className="st-tray">
            <div className="st-pens" role="group" aria-label="형광펜 고르기">
              <span className="st-pens__label" aria-hidden="true">형광펜</span>
              {pens.map((pen) => (
                <button key={pen.id} type="button" className="st-pen" data-pen={pen.id}
                  aria-pressed={activeHighlightColor === pen.id}
                  aria-label={`${pen.tag} 형광펜`}
                  title={`${pen.tag}: 글을 끌어서 고르면 이 색으로 단서에 담겨요`}
                  onClick={() => setActiveHighlightColor(pen.id)}>
                  <i aria-hidden="true" />{pen.label}
                </button>
              ))}
            </div>
            <button type="button" className="st-tool" aria-haspopup="dialog" onClick={() => setShowClueDrawer(!showClueDrawer)}>
              <StickyNote size={18} /><span>내 단서</span><b className="num">{currentClues.length}</b>
            </button>
          </div>
        </article>

        <section className="st-activity" aria-label="생각 활동">
          <div className="st-goal">
            <p className="st-eyebrow">오늘 연습할 생각</p>
            <h2>{goalDisplayName(gradeData.slot_id, gradeData.sub_skill_name)}</h2>
            <p>글에서 단서를 찾고, 그렇게 생각한 이유를 내 말로 설명해 봐요.</p>
            <Disclosure summary="함께 생각하는 안내 보기">
              <ol className="st-guide">
                <li>{withBold(gradeData.prototype_step1_2.step1_mission)}</li>
                <li>{withBold(gradeData.prototype_step1_2.step2_mission)}</li>
                <li>찾은 근거와 연결한 이유를 내 문장으로 설명해 보세요.</li>
              </ol>
              <p className="st-fine">안내를 보고 한 연습과 혼자 한 확인은 구분해서 살펴봐요.</p>
            </Disclosure>
          </div>

          <div className="st-steps" role="group" aria-label="생각 활동 선택">
            {steps.map((step, i) => (
              <button key={step.id} type="button" aria-pressed={rightTab === step.id} onClick={() => setRightTab(step.id)}>
                <i aria-hidden="true">{i + 1}</i>{step.label}
              </button>
            ))}
          </div>

          {rightTab === 'evidence' && (
            <section className="st-widget">
              <p className="st-eyebrow">첫 번째 생각</p>
              <h2 className="st-widget__title">어디에서 찾았나요?</h2>
              <p className="st-widget__lead">내 생각을 뒷받침하는 문단은 어디일까요? 글에서 단서를 찾아 보세요.</p>
              <p className="st-hint"><Bookmark size={20} aria-hidden="true" /><span>글을 읽고 필요한 문단의 ‘근거로 담기’를 눌러 보세요. 담은 근거를 아래에서 다시 볼 수 있어요.</span></p>
              <div aria-live="polite">
                {selectedParagraphs.length === 0
                  ? <p className="st-fine">아직 담은 근거가 없어요.</p>
                  : <ul className="st-picked">{selectedParagraphs.map(idx => (
                    <li key={idx}>
                      <b>{idx + 1}문단</b>
                      <p>{csat.paragraphs[idx]?.replace(/<[^>]*>/g, '')}</p>
                      <Button variant="ghost" onClick={() => setSelectedParagraphs(prev => prev.filter(p => p !== idx))}>근거에서 빼기</Button>
                    </li>
                  ))}</ul>}
              </div>
              <div className="st-actions">
                <Button onClick={() => setRightTab('cloze')}>생각 연결해 보기<ArrowRight size={18} /></Button>
              </div>
              <p className="st-fine">담은 문단은 연습용 근거입니다. 선택만으로 정답이나 숙련을 판정하지 않아요.</p>
            </section>
          )}

          {rightTab === 'csat' && (
            <section className="st-widget">
              <div className="st-qnav">
                <ol aria-label="문제 번호">
                  {csat.questions.map((q, idx) => {
                    const isSolved = solvedMap[q.q_no];
                    const isCurrent = activeQuestionIdx === idx;
                    return (
                      <li key={q.q_no}>
                        <button type="button" aria-current={isCurrent ? 'true' : undefined} data-solved={isSolved ? '' : undefined}
                          aria-label={`${q.q_no}번 문제${isSolved ? ' (맞혔어요)' : ''}`} onClick={() => setActiveQuestionIdx(idx)}>
                          {q.q_no}
                          {isSolved && <Check size={12} strokeWidth={4} aria-hidden="true" />}
                        </button>
                      </li>
                    );
                  })}
                </ol>
                <span className="num">맞힌 문제 {Object.keys(solvedMap).length} / {csat.questions.length}</span>
              </div>

              {currentQuestion && (() => {
                const q = currentQuestion;
                const attempts = wrongAttempts[q.q_no] || 0;
                const pickedList = pickedHistory[q.q_no] || [];
                const isSolved = solvedMap[q.q_no] || false;
                const scaff = comm.question_scaffolding.find((s) => s.q_no === q.q_no);

                return (
                  <>
                    <p className="st-eyebrow">
                      {isSolved ? <Chip tone="ok"><Check size={14} strokeWidth={3} />맞혔어요</Chip>
                        : attempts > 0 ? <Chip tone="warn">힌트 보는 중 · {attempts}번 시도</Chip> : null}
                      <span>{q.archetype}</span>
                    </p>
                    <h2 className="st-stem" dangerouslySetInnerHTML={{ __html: `[${q.q_no}번] ${q.stem}` }} />

                    {q.bogi && <div className="st-frame" data-pre="" dangerouslySetInnerHTML={{ __html: q.bogi }} />}

                    {!isSolved && attempts >= 1 && scaff && (
                      <div className="st-hintbox" role="status">
                        <b><Lightbulb size={18} aria-hidden="true" />힌트: 글의 {scaff.target_para_idx + 1}문단과 이어져요</b>
                        <p>{scaff.step1_hint}</p>
                        <Button variant="secondary" onClick={() => showClueParagraph(scaff.target_para_idx, scaff.spotlight_quote, q.q_no)}>
                          글에서 단서 문단 보기
                        </Button>
                      </div>
                    )}

                    <ul className="ui-options">
                      {q.options.map((opt) => {
                        const wasPicked = pickedList.includes(opt.no);
                        const isThisCorrect = opt.is_correct;
                        const state = wasPicked && isThisCorrect ? 'right' : wasPicked ? 'wrong' : isSolved && isThisCorrect ? 'right' : undefined;

                        return (
                          <li key={opt.no}>
                            <button type="button" className="ui-option" data-state={state} data-strike={state === 'wrong' ? '' : undefined}
                              onClick={() => handleSelectCsatOption(q.q_no, opt.no, opt.is_correct, opt.formula)}>
                              <span className="ui-option__no" aria-hidden="true">{opt.no}</span>
                              <span>{opt.text}{state && <span className="sr-only">{state === 'right' ? ' (알맞은 답)' : ' (알맞지 않은 답)'}</span>}</span>
                            </button>

                            {(wasPicked || isSolved) && (
                              <p className="st-opt__why" data-ok={opt.is_correct ? '' : undefined}>
                                <b>[{opt.formula}]</b>{' '}
                                <span dangerouslySetInnerHTML={{ __html: boldHtml(opt.explanation) }} />
                              </p>
                            )}
                          </li>
                        );
                      })}
                    </ul>

                    <div className="st-actions" data-split="">
                      <Button variant="ghost" disabled={activeQuestionIdx === 0}
                        onClick={() => setActiveQuestionIdx(Math.max(0, activeQuestionIdx - 1))}>
                        <ArrowLeft size={18} />이전 문제
                      </Button>
                      {activeQuestionIdx < csat.questions.length - 1
                        ? <Button onClick={() => setActiveQuestionIdx(activeQuestionIdx + 1)}>다음 문제<ArrowRight size={18} /></Button>
                        : <Button onClick={() => setRightTab('ebsr')}>답과 근거 찾으러 가기<ArrowRight size={18} /></Button>}
                    </div>
                  </>
                );
              })()}
            </section>
          )}

          {rightTab === 'ebsr' && (
            <section className="st-widget">
              <p className="st-eyebrow">{ebsr.archetype}</p>
              <h2 className="st-widget__title">답과 근거 함께 찾기</h2>
              <p className="st-widget__lead">답을 고르고, 그 답을 뒷받침하는 글의 근거도 함께 골라요.</p>

              <fieldset className="st-block">
                <legend className="st-block__label">{ebsr.part_a_stem}</legend>
                <ul className="ui-options">
                  {ebsr.part_a_options.map((opt) => {
                    const picked = ebsrPartA === opt.no;
                    return (
                      <li key={opt.no}>
                        <button type="button" className="ui-option" aria-pressed={picked}
                          data-state={picked ? (opt.is_correct ? 'right' : 'wrong') : undefined}
                          onClick={() => setEbsrPartA(opt.no)}>
                          <span className="ui-option__no" aria-hidden="true">{opt.no}</span>
                          <span>{opt.text}{picked && <span className="sr-only">{opt.is_correct ? ' (알맞은 답)' : ' (알맞지 않은 답)'}</span>}</span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </fieldset>

              <fieldset className="st-block">
                <legend className="st-block__label">{ebsr.part_b_stem}</legend>
                <ul className="ui-options">
                  {ebsr.part_b_options.map((opt) => {
                    const picked = ebsrPartB === opt.no;
                    return (
                      <li key={opt.no}>
                        <button type="button" className="ui-option" aria-pressed={picked}
                          data-state={picked ? (opt.is_correct ? 'right' : 'wrong') : undefined}
                          onClick={() => {
                            setEbsrPartB(opt.no);
                            const aOk = ebsr.part_a_options.find((a) => a.no === ebsrPartA)?.is_correct;
                            if (aOk && opt.is_correct) {
                              boostSmartScore(gradeData.grade_num, 5);
                            }
                          }}>
                          <span className="ui-option__no" aria-hidden="true">{opt.no}</span>
                          <span>{opt.text}{picked && <span className="sr-only">{opt.is_correct ? ' (알맞은 근거)' : ' (알맞지 않은 근거)'}</span>}</span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </fieldset>

              {ebsrPartA !== null && ebsrPartB !== null && (
                <div className="st-result" role="status" data-tone={ebsrAOk && ebsrBOk ? 'ok' : 'retry'}>
                  <div dangerouslySetInnerHTML={{ __html: boldHtml(ebsr.explanation) }} />
                </div>
              )}
            </section>
          )}

          {rightTab === 'cloze' && <ClinicDrill key={gradeData.slot_id} drill={gradeData.prescription_clinic.step1_2_drill} draftKey={`${gradeData.slot_id}:clinic`} />}
          {rightTab === 'writing' && <WritingWorkbench key={gradeData.slot_id} data={wb} draftKey={`${gradeData.slot_id}:writing`} />}
          {rightTab === 'organizer' && comm.graphic_organizer && (
            <GraphicOrganizerBuilder
              data={comm.graphic_organizer}
              onComplete={(allCorrect) => {
                if (allCorrect) {
                  boostSmartScore(gradeData.grade_num, 8);

                }
              }}
            />
          )}
        </section>
      </div>

      <Drawer open={showClueDrawer} onClose={() => setShowClueDrawer(false)} title="내가 모은 단서">
        <p className="st-fine">글에서 문장을 끌어서 고르면, 지금 고른 형광펜 색으로 여기에 담겨요. 직접 적어 둘 수도 있어요.</p>
        <div className="st-clueform">
          <TextInput
            type="text"
            aria-label="이 수업의 단서 메모"
            value={customClueInput}
            onChange={(e) => setCustomClueInput(e.target.value)}
            placeholder="기억할 단서나 내 생각을 적어요"
            onKeyDown={(e) => {
              if (e.key === 'Enter' && customClueInput.trim()) {
                addClueNote(gradeData.grade_num, customClueInput.trim(), activeHighlightColor, '직접 메모');
                setCustomClueInput('');
              }
            }}
          />
          <Button variant="soft" onClick={saveCustomClue}>담기</Button>
        </div>
        {currentClues.length === 0 ? (
          <p className="st-fine">아직 담은 단서가 없어요. 글에서 문장을 끌어서 고르거나 위 칸에 적어 보세요.</p>
        ) : (
          <ul className="st-clues">
            {currentClues.map((c) => (
              <li key={c.id} className="st-clue" data-pen={c.color}>
                <i aria-hidden="true" />
                <span><small>{c.tag}</small>{c.text}</span>
                <IconButton label={`${c.text} 메모 삭제`} onClick={() => removeClueNote(gradeData.grade_num, c.id)}><Trash2 size={20} /></IconButton>
              </li>
            ))}
          </ul>
        )}
      </Drawer>
    </div>
  );
};

export default SplitScreenStudio;
