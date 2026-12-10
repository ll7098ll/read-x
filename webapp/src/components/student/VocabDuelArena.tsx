import React, { useState, useEffect } from 'react';
import { RotateCcw, Volume2 } from 'lucide-react';
import { Button, Chip, Meter, Notice } from '../../ui';
import { useCoursewareStore } from '../../store/useCoursewareStore';
import { speakKoreanText } from '../../utils/ttsEngine';
import type { VocabNote } from '../../types/courseware';
import '../../next/play.css';

interface VocabDuelArenaProps {
  vocabList: VocabNote[];
  onClose: () => void;
}

interface DuelQuestion {
  word: string;
  tier: string;
  definition: string;
  options: string[];
  correctOption: string;
}

/* 낱말 종류의 내부 이름을 학생이 읽는 말로 바꾼다. */
/* 낱말 끝 글자의 받침에 맞춰 '이에요/예요'를 고른다. 괄호 속 한자나 영어는 빼고 본다. */
const copula = (word: string) => {
  const code = word.replace(/\s*\(.*?\)\s*$/, '').slice(-1).charCodeAt(0);
  return code >= 0xac00 && code <= 0xd7a3 && (code - 0xac00) % 28 === 0 ? '예요' : '이에요';
};
const tierLabel = (tier: string) => (tier.includes('교과개념') ? '교과 낱말' : tier.includes('사고어휘') ? '생각 낱말' : '');

/**
 * 낱말 맞히기: 뜻을 보고 낱말을 고르는 혼자 하는 연습. 문제 다섯 개, 한 문제에 10초.
 * 화면에는 내가 맞힌 낱말과 다시 볼 낱말만 보여 준다. 누구와 점수를 겨루지 않는다.
 */
export const VocabDuelArena: React.FC<VocabDuelArenaProps> = ({
  vocabList,
  onClose,
}) => {
  const { boostSmartScore, activeGradeIdx } = useCoursewareStore();
  const gradeNum = activeGradeIdx + 1;

  // Generate 5 rapid questions from vocab list
  const [questions, setQuestions] = useState<DuelQuestion[]>([]);
  const [currentQIdx, setCurrentQIdx] = useState<number>(0);
  const [timeLeft, setTimeLeft] = useState<number>(10);
  const [studentScore, setStudentScore] = useState<number>(0);
  const [aiScore, setAiScore] = useState<number>(0);
  const [combo, setCombo] = useState<number>(0);
  const [isGameOver, setIsGameOver] = useState<boolean>(false);
  const [feedback, setFeedback] = useState<{ isCorrect: boolean; text: string } | null>(null);
  // 화면에 보여 줄 문제별 결과(맞힌 낱말, 다시 볼 낱말)
  const [results, setResults] = useState<{ word: string; definition: string; isCorrect: boolean }[]>([]);

  // Fallback vocabulary pool if list is small
  const defaultPool: VocabNote[] = [
    { word: '알베도', tier: 'Tier 3 (교과개념)', desc: '지표면이나 물체가 태양빛을 반사하는 비율' },
    { word: '복사 평형', tier: 'Tier 3 (교과개념)', desc: '지구가 흡수하는 태양 복사열과 방출하는 지구 복사열이 같은 상태' },
    { word: '기공', tier: 'Tier 3 (교과개념)', desc: '식물 잎 뒷면에서 수증기와 공기가 드나드는 통로' },
    { word: '증산 작용', tier: 'Tier 3 (교과개념)', desc: '식물체 안의 물이 잎의 기공을 통해 기체 상태로 증발하는 현상' },
    { word: '탄력성', tier: 'Tier 2 (사고어휘)', desc: '가격이나 환경 변화에 따라 수요나 공급이 반응하는 민감도' },
    { word: '가산혼합', tier: 'Tier 3 (교과개념)', desc: '빛의 삼원색(빨강, 초록, 파랑)을 섞을수록 밝아지는 혼합 방식' },
  ];

  const pool = vocabList.length >= 4 ? vocabList : defaultPool;

  useEffect(() => {
    // Build 5 randomized questions
    const generated: DuelQuestion[] = pool.slice(0, 5).map((v, idx) => {
      // Pick 3 distractors
      const otherWords = pool.filter((o) => o.word !== v.word).map((o) => o.word);
      const distractors = otherWords.slice(0, 3);
      while (distractors.length < 3) {
        distractors.push(`개념어-${distractors.length + 1}`);
      }
      const shuffledOptions = [v.word, ...distractors].sort(() => Math.random() - 0.5);

      return {
        word: v.word,
        tier: v.tier,
        definition: v.desc,
        options: shuffledOptions,
        correctOption: v.word,
      };
    });

    setQuestions(generated);
    setCurrentQIdx(0);
    setTimeLeft(10);
    setStudentScore(0);
    setAiScore(0);
    setCombo(0);
    setIsGameOver(false);
    setResults([]);
  }, [vocabList]);

  // 10s Timer Loop
  useEffect(() => {
    if (isGameOver || questions.length === 0) return;

    if (timeLeft <= 0) {
      handleAnswer(''); // Timeout treated as wrong
      return;
    }

    const timer = setInterval(() => {
      setTimeLeft((prev) => prev - 1);
    }, 1000);

    return () => clearInterval(timer);
  }, [timeLeft, isGameOver, currentQIdx, questions.length]);

  const currentQ = questions[currentQIdx];

  const handleAnswer = (pickedWord: string) => {
    // 답을 확인하는 동안에는 같은 문제에 두 번 답하지 않게 한다(시간이 0이 되어도 한 번만 센다).
    if (!currentQ || isGameOver || feedback) return;

    const isCorrect = pickedWord === currentQ.correctOption;
    // AI has 75% random chance to be correct
    const aiCorrect = Math.random() < 0.75;

    if (isCorrect) {
      const addedPoints = 100 + combo * 20;
      setStudentScore((prev) => prev + addedPoints);
      setCombo((prev) => prev + 1);
      setFeedback({ isCorrect: true, text: `맞았어요. ‘${currentQ.correctOption}’의 뜻이에요.` });
    } else {
      setCombo(0);
      setFeedback({ isCorrect: false, text: `${pickedWord ? '' : '시간이 다 됐어요. '}이 뜻의 낱말은 ‘${currentQ.correctOption}’${copula(currentQ.correctOption)}.` });
    }
    setResults((prev) => [...prev, { word: currentQ.word, definition: currentQ.definition, isCorrect }]);

    if (aiCorrect) {
      setAiScore((prev) => prev + 90);
    }

    // Delay before next question
    setTimeout(() => {
      setFeedback(null);
      if (currentQIdx + 1 < questions.length) {
        setCurrentQIdx((prev) => prev + 1);
        setTimeLeft(10);
      } else {
        setIsGameOver(true);
        if (studentScore >= aiScore) {
          boostSmartScore(gradeNum, 10);
        }
      }
    }, 1200);
  };

  const restart = () => {
    setCurrentQIdx(0);
    setTimeLeft(10);
    setStudentScore(0);
    setAiScore(0);
    setCombo(0);
    setIsGameOver(false);
    setResults([]);
  };

  if (isGameOver) {
    const right = results.filter((r) => r.isCorrect).length;
    return (
      <section className="pl-game" aria-label="낱말 맞히기 결과">
        <div className="pl-done" role="status">
          <Chip tone="ink">연습 끝</Chip>
          <h2>낱말 {results.length}개 가운데 {right}개를 맞혔어요</h2>
          <p>{right === results.length ? '뜻을 모두 떠올렸어요.' : '다시 볼 낱말은 뜻을 한 번 더 읽어 보세요.'}</p>
        </div>
        <ul className="pl-results">
          {results.map((r) => (
            <li key={r.word}>
              <div><strong>{r.word}</strong><p>{r.definition}</p></div>
              <Chip tone={r.isCorrect ? 'ok' : 'warn'}>{r.isCorrect ? '맞힘' : '다시 볼 낱말'}</Chip>
            </li>
          ))}
        </ul>
        <div className="pl-actions">
          <Button variant="secondary" onClick={onClose}>끝내기</Button>
          <Button size="lg" onClick={restart}><RotateCcw size={20} aria-hidden="true" />한 번 더 하기</Button>
        </div>
      </section>
    );
  }

  return (
    <section className="pl-game" aria-label="낱말 맞히기">
      {currentQ && (
        <>
          <div className="pl-game__top">
            <b>문제 <span className="num">{currentQIdx + 1} / {questions.length}</span></b>
            <span className="pl-game__time" role="timer" aria-label="남은 시간" data-low={timeLeft <= 3 || undefined}>
              남은 시간 <b className="num">{Math.max(0, timeLeft)}</b>초
            </span>
          </div>
          <Meter value={Math.max(0, timeLeft)} max={10} label="남은 시간" />

          <div className="pl-game__prompt">
            {tierLabel(currentQ.tier) && <Chip>{tierLabel(currentQ.tier)}</Chip>}
            <p>{currentQ.definition}</p>
            <Button variant="ghost" onClick={() => speakKoreanText(currentQ.definition, 1.0)}>
              <Volume2 size={18} aria-hidden="true" />뜻 듣기
            </Button>
          </div>

          <p className="pl-game__ask">이 뜻을 가진 낱말은 무엇일까요?</p>
          <div className="pl-game__options">
            {currentQ.options.map((opt, oIdx) => (
              <button key={oIdx} type="button" className="pl-option" disabled={!!feedback}
                data-answer={feedback && opt === currentQ.correctOption ? '' : undefined}
                onClick={() => handleAnswer(opt)}>
                {opt}
              </button>
            ))}
          </div>

          <div className="pl-game__foot">
            {feedback
              ? <Notice tone={feedback.isCorrect ? 'ok' : 'warn'} role="status" title={feedback.text} />
              : <Button variant="ghost" onClick={onClose}>그만하기</Button>}
          </div>
        </>
      )}
    </section>
  );
};
