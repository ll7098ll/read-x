import React, { useState, useEffect } from 'react';
import { ArrowRight, BookOpen, Check, Clock3, Eye, EyeOff, Flag, ListChecks, RotateCcw, X } from 'lucide-react';
import { Button, Card, Chip, Meter, Notice, PageHeader, Segmented, Stat, Tabs, useImmersive, withBold } from '../../ui';
import { useCoursewareStore } from '../../store/useCoursewareStore';
import type { GradeData, SlotLessonPackage } from '../../types/courseware';
import { StartCheckLink } from './StudentAssessmentHub';
import '../../next/assessment.css';

interface CbtMockExamStudioProps {
  gradeData: GradeData;
  gradeSlots16: SlotLessonPackage[];
}

/**
 * 1~4학년의 "혼자 풀어 보기". 도움말 없이 글을 읽고 문제를 푼 뒤 한 번에 채점한다.
 * 문항 고르기, 채점, 기록(recordAttemptLog)은 그대로이고, 시작 전 안내 화면과 풀이 중 메뉴 숨김만 더했다.
 */
export const CbtMockExamStudio: React.FC<CbtMockExamStudioProps> = ({
  gradeData,
  gradeSlots16,
}) => {
  const {
    activeSlotId,
    selectGradeAndSlot,
    recordAttemptLog,
    unlockVaccine,
  } = useCoursewareStore();

  // Select up to 3 passages (current slot + 2 adjacent slots in the grade) for a comprehensive CBT Mock Exam,
  // or allow single-passage focused CBT mode
  const [examScope, setExamScope] = useState<'single' | 'comprehensive'>('single');
  const currentSlot =
    gradeSlots16.find((s) => s.slot_id === (activeSlotId || gradeData.slot_id)) ||
    gradeSlots16[0];

  const examPassages: SlotLessonPackage[] =
    examScope === 'single' || gradeSlots16.length <= 1
      ? currentSlot
        ? [currentSlot]
        : []
      : (() => {
          const curIdx = Math.max(
            0,
            gradeSlots16.findIndex((s) => s.slot_id === currentSlot?.slot_id)
          );
          const picked: SlotLessonPackage[] = [];
          for (let i = 0; i < Math.min(3, gradeSlots16.length); i++) {
            picked.push(gradeSlots16[(curIdx + i) % gradeSlots16.length]);
          }
          return picked;
        })();

  const [activePassageIdx, setActivePassageIdx] = useState(0);
  const [omrAnswers, setOmrAnswers] = useState<Record<string, number>>({});
  const [flaggedKeys, setFlaggedKeys] = useState<Record<string, boolean>>({});
  const [isSubmitted, setIsSubmitted] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [hideTimer, setHideTimer] = useState(false);
  // 시작하기를 누르기 전에는 안내 화면을 보여 주고 시간을 재지 않는다.
  const [started, setStarted] = useState(false);

  useEffect(() => {
    setActivePassageIdx(0);
    setOmrAnswers({});
    setFlaggedKeys({});
    setIsSubmitted(false);
    setElapsedSec(0);
  }, [gradeData.grade_num, activeSlotId, examScope]);

  useEffect(() => {
    if (isSubmitted || !started) return;
    const timer = setInterval(() => {
      setElapsedSec((s) => s + 1);
    }, 1000);
    return () => clearInterval(timer);
  }, [isSubmitted, started]);

  useImmersive(started && !isSubmitted);
  useEffect(() => {
    document.getElementById('main-content')?.scrollTo?.({ top: 0 });
  }, [started, isSubmitted, activePassageIdx]);

  // Flatten all questions across examPassages for the OMR sheet
  const allExamItems = examPassages.flatMap((slot, pIdx) =>
    (slot.real_csat_test?.questions || []).map((q, qIdx) => ({
      key: `${slot.slot_id}-Q${q.q_no}`,
      globalNo: examPassages.slice(0, pIdx).reduce((n, s) => n + s.real_csat_test.questions.length, 0) + qIdx + 1,
      passageIdx: pIdx,
      slot,
      question: q,
    }))
  );

  const activePassageSlot = examPassages[activePassageIdx] || currentSlot;
  const totalQuestions = allExamItems.length;
  const answeredCount = Object.keys(omrAnswers).length;

  const formatTime = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  };

  const handleSelectOption = (itemKey: string, optNo: number) => {
    if (isSubmitted) return;
    setOmrAnswers((prev) => ({ ...prev, [itemKey]: optNo }));
  };

  const toggleFlag = (itemKey: string) => {
    if (isSubmitted) return;
    setFlaggedKeys((prev) => ({ ...prev, [itemKey]: !prev[itemKey] }));
  };

  const handleSubmitExam = () => {
    if (totalQuestions === 0 || isSubmitted) return;
    setIsSubmitted(true);

    let correctCnt = 0;
    allExamItems.forEach((item) => {
      const pickedNo = omrAnswers[item.key] || 0;
      const pickedOpt = item.question.options.find((o) => o.no === pickedNo);
      const isCorrect = Boolean(pickedOpt?.is_correct);
      if (isCorrect) correctCnt += 1;

      const trapMatch = pickedOpt?.formula?.match(/D[1-6]/);
      const trapCode = isCorrect ? 'NONE' : trapMatch ? trapMatch[0] : 'D6';

      recordAttemptLog({
        slot_id: item.slot.slot_id,
        grade_num: item.slot.grade_num,
        subskill_code: item.slot.subskill_code,
        q_no: item.question.q_no,
        selected_option: pickedNo,
        is_correct: isCorrect,
        trap_code: trapCode,
        reading_time_sec: Math.round(elapsedSec / Math.max(1, totalQuestions)),
        scaffolding_used: 0,
      });

      if (isCorrect) {
        unlockVaccine('D1');
      }
    });

    // This screen reports only responses to this practice set.
    // A practice score is not a completed assignment or a subskill mastery update.

  };

  const retry = () => {
    setOmrAnswers({});
    setFlaggedKeys({});
    setIsSubmitted(false);
    setElapsedSec(0);
  };

  const correctTotal = allExamItems.filter((item) => {
    const picked = omrAnswers[item.key];
    return item.question.options.find((o) => o.no === picked)?.is_correct;
  }).length;
  const finalScore = totalQuestions > 0 ? Math.round((correctTotal / totalQuestions) * 100) : 0;

  if (!activePassageSlot) {
    return <>
      <PageHeader title="평가" />
      <Notice tone="info" title="지금 풀 수 있는 문제가 없어요">서재에서 글을 고른 다음 다시 와 주세요.</Notice>
    </>;
  }

  const test = activePassageSlot.real_csat_test;
  const passageTabs = examPassages.length > 1 && (
    <Tabs label="글 고르기" value={String(activePassageIdx)} onChange={(v) => setActivePassageIdx(Number(v))}
      options={examPassages.map((p, idx) => ({ value: String(idx), label: `글 ${idx + 1}. ${p.real_csat_test.passage_title}` }))} />
  );

  /* ── 시작 전 안내 ── */
  if (!started && !isSubmitted) {
    return <>
      <PageHeader title="평가" sub="도움말 없이 혼자 글을 읽고 문제를 풀어 봐요." />
      <Card className="as-intro">
        <Chip tone="action">혼자 풀어 보기</Chip>
        <h2 className="as-intro__title">{currentSlot.real_csat_test.passage_title}</h2>
        <p className="as-quiet">{gradeData.grade} · {currentSlot.curriculum_concept.subject}</p>
        <Segmented label="문제 범위" value={examScope} onChange={setExamScope}
          options={[{ value: 'single', label: '글 하나' }, { value: 'comprehensive', label: '글 셋 이어서' }]} />
        <ul className="as-spec">
          <li><BookOpen size={18} aria-hidden="true" /> 글 {examPassages.length}편</li>
          <li><ListChecks size={18} aria-hidden="true" /> 문제 {totalQuestions}개</li>
          <li><Clock3 size={18} aria-hidden="true" /> 걸린 시간만 재요</li>
        </ul>
        {examPassages.length > 1 && <ul className="as-topics">
          {examPassages.map((p) => <li key={p.slot_id}><small>{p.curriculum_concept.subject}</small><b>{p.real_csat_test.passage_title}</b><span>{p.real_csat_test.questions.length}문제</span></li>)}
        </ul>}
        <ul className="as-rules">
          <li>다 풀고 채점하면 정답과 풀이를 볼 수 있어요.</li>
          <li>헷갈리는 문제는 깃발로 표시해 두고 다시 볼 수 있어요.</li>
          <li>고른 답은 이 화면을 떠나면 지워져요. 채점한 결과만 이 기기의 연습 기록에 남아요.</li>
        </ul>
        <Button size="lg" disabled={totalQuestions === 0} onClick={() => setStarted(true)}>
          {answeredCount > 0 || elapsedSec > 0 ? '이어서 풀기' : '시작하기'} <ArrowRight size={20} />
        </Button>
      </Card>
      <StartCheckLink />
      <Notice tone="sample">연습용 예시 문제예요. 점수는 수업 완료나 성적에 들어가지 않아요.</Notice>
    </>;
  }

  /* 글과 문제(풀이 중과 채점 뒤가 함께 쓴다) */
  const columns = (
    <div className="as-cols">
      <article className="as-passage">
        <p className="as-passage__meta">{examPassages.length > 1 ? `글 ${activePassageIdx + 1} / ${examPassages.length} · ` : ''}{activePassageSlot.curriculum_concept.subject}</p>
        <h2>{test.passage_title}</h2>
        {test.paragraphs.map((para, pIdx) => (
          <p className="as-para" key={pIdx}>
            <span className="as-para__no num" aria-label={`${pIdx + 1}문단`}>{pIdx + 1}</span>
            <span dangerouslySetInnerHTML={{ __html: para }} />
          </p>
        ))}
        {test.visual_html && (
          <>
            <p className="as-passage__meta">함께 보는 자료</p>
            <div className="as-figure" dangerouslySetInnerHTML={{ __html: test.visual_html }} />
          </>
        )}
      </article>

      <div className="as-questions">
        <nav className="as-omr" aria-label="답안 현황">
          {allExamItems.map((item) => {
            const picked = omrAnswers[item.key];
            const flagged = flaggedKeys[item.key];
            const isCorrect = isSubmitted && item.question.options.find((o) => o.no === picked)?.is_correct;
            return (
              <button type="button" key={item.key} onClick={() => setActivePassageIdx(item.passageIdx)}
                aria-label={`${item.globalNo}번 · ${picked ? `${picked}번 선택` : '아직 안 골랐어요'}${flagged ? ' · 다시 볼 문제' : ''}${isSubmitted ? (isCorrect ? ' · 맞았어요' : ' · 다시 살펴봐요') : ''}`}
                data-answered={!isSubmitted && !!picked} data-here={item.passageIdx === activePassageIdx || undefined}
                data-result={isSubmitted ? (isCorrect ? 'ok' : 'no') : undefined}>
                {item.globalNo}
                {isSubmitted ? (isCorrect ? <Check size={12} aria-hidden="true" /> : <X size={12} aria-hidden="true" />) : flagged && <Flag size={12} aria-hidden="true" />}
              </button>
            );
          })}
        </nav>

        {allExamItems
          .filter((it) => it.passageIdx === activePassageIdx)
          .map((item) => {
            const q = item.question;
            const pickedNo = omrAnswers[item.key];
            const isFlagged = flaggedKeys[item.key];

            return (
              <article key={item.key} className="as-q">
                <div className="as-q__top">
                  <span>문제 {item.globalNo}</span>
                  {!isSubmitted && <Button variant="ghost" aria-pressed={!!isFlagged} onClick={() => toggleFlag(item.key)}>
                    <Flag size={18} />{isFlagged ? '표시했어요' : '다시 볼래요'}
                  </Button>}
                </div>

                <div className="as-q__stem" dangerouslySetInnerHTML={{ __html: `${item.globalNo}. ${q.stem}` }} />

                {q.bogi && (
                  <div className="as-scenario">
                    <b>보기</b>
                    <div dangerouslySetInnerHTML={{ __html: q.bogi }} />
                  </div>
                )}

                <div className="ui-options">
                  {q.options.map((opt) => {
                    const isPicked = pickedNo === opt.no;
                    const mark = !isSubmitted ? undefined : opt.is_correct ? 'ok' : isPicked ? 'no' : undefined;
                    return (
                      <React.Fragment key={opt.no}>
                        <button type="button" className="ui-option" disabled={isSubmitted} aria-pressed={isPicked}
                          data-on={(!isSubmitted && isPicked) || undefined} data-mark={mark}
                          onClick={() => handleSelectOption(item.key, opt.no)}>
                          <span className="ui-option__no num">{opt.no}</span>
                          <span className="ui-option__text">{opt.text}</span>
                          {isSubmitted && opt.is_correct && <Chip tone="ok">정답</Chip>}
                          {isSubmitted && isPicked && !opt.is_correct && <Chip tone="warn">내가 고른 답</Chip>}
                        </button>
                        {/* 채점 뒤: 선택지마다 풀이 */}
                        {isSubmitted && (
                          <div className="as-why">
                            {/* 'D1', '정답'처럼 기호만 든 줄은 풀이 글과 표시가 이미 말해 주므로 따로 적지 않는다. */}
                            {!/^(정답|D[1-6])$/.test((opt.formula || '').trim()) && <small>{opt.formula}</small>}
                            <p>{withBold(opt.explanation)}</p>
                          </div>
                        )}
                      </React.Fragment>
                    );
                  })}
                </div>
              </article>
            );
          })}

        {!isSubmitted && <div className="as-exam__nav">
          <Button variant="secondary" disabled={activePassageIdx === 0} onClick={() => setActivePassageIdx(activePassageIdx - 1)}>이전 글</Button>
          {activePassageIdx < examPassages.length - 1
            ? <Button onClick={() => setActivePassageIdx(activePassageIdx + 1)}>다음 글 <ArrowRight size={18} /></Button>
            : <Button onClick={handleSubmitExam}>다 풀었어요 · 채점하기</Button>}
        </div>}
      </div>
    </div>
  );

  /* ── 채점 뒤 ── */
  if (isSubmitted) {
    const strong = finalScore >= 80;
    return <>
      <PageHeader title="채점 결과" sub={`${gradeData.grade} 혼자 풀어 보기 · ${examPassages.map((p) => p.real_csat_test.passage_title).join(', ')}`}
        aside={<Button variant="secondary" onClick={retry}><RotateCcw size={18} /> 다시 풀기</Button>} />
      <div className="ui-stats">
        <Stat value={`${correctTotal}/${totalQuestions}`} label="맞힌 문제" hint={`100점으로 바꾸면 ${finalScore}점`} />
        <Stat value={formatTime(elapsedSec)} label="걸린 시간" />
      </div>
      <Notice tone={strong ? 'ok' : 'info'} role="status"
        title={strong ? '도움말 없이도 글에서 답을 잘 찾았어요' : '헷갈린 문제가 있어요'}>
        {strong ? '아래 풀이에서 내가 고른 까닭이 맞는지 한 번 더 확인해 보세요.' : '아래 풀이를 읽고, 맞춤 보충 연습에서 한 번 더 살펴봐요.'}
      </Notice>
      <div className="as-actions">
        <Button variant={strong ? 'secondary' : 'primary'} onClick={() => selectGradeAndSlot(gradeData.grade_num, activePassageSlot.slot_id, 'clinic')}>
          이 글 맞춤 보충 연습 <ArrowRight size={18} />
        </Button>
        <Button variant={strong ? 'primary' : 'secondary'} onClick={() => selectGradeAndSlot(gradeData.grade_num, activePassageSlot.slot_id, 'portal')}>
          학습 홈으로
        </Button>
      </div>
      {passageTabs}
      {columns}
      <Notice tone="sample">연습용 예시 문제예요. 점수는 수업 완료나 성적에 들어가지 않아요.</Notice>
    </>;
  }

  /* ── 푸는 중: 메뉴 없이 글과 문제만 ── */
  return (
    <div className="as-exam">
      <header className="as-exam__bar"><div className="as-exam__barin">
        <div className="as-exam__id">
          <Button variant="ghost" onClick={() => setStarted(false)}><X size={20} /> 나가기</Button>
          <div><h1>{test.passage_title}</h1><p>{gradeData.grade} · 혼자 풀어 보기</p></div>
        </div>
        <div className="as-exam__tools">
          <strong className="as-exam__time num" role="timer" aria-label="푼 시간">
            <Clock3 size={18} aria-hidden="true" />{hideTimer ? '숨김' : formatTime(elapsedSec)}
          </strong>
          <Button variant="ghost" aria-pressed={hideTimer} onClick={() => setHideTimer(!hideTimer)}>
            {hideTimer ? <Eye size={18} /> : <EyeOff size={18} />}{hideTimer ? '시간 보기' : '시간 숨기기'}
          </Button>
          <span className="as-exam__count num">{answeredCount}/{totalQuestions} 풀었어요</span>
          <Button variant="secondary" onClick={handleSubmitExam}>채점하기</Button>
        </div>
        <Meter value={answeredCount} max={totalQuestions} label={`푼 문제 ${answeredCount}/${totalQuestions}`} />
      </div></header>
      {passageTabs}
      {columns}
    </div>
  );
};
