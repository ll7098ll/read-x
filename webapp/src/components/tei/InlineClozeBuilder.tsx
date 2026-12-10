import React, { useState } from 'react';
import { Check, Lightbulb, RotateCcw } from 'lucide-react';
import { Button, Chip } from '../../ui';
import type { ClozeBlank } from '../../types/courseware';
import '../../next/studio.css';

interface InlineClozeBuilderProps {
  promptTitle: string;
  sentences: string[];
  blanks: ClozeBlank[];
  onComplete?: (allCorrect: boolean, summaryText: string) => void;
}

/** 문장 속 빈칸에 알맞은 낱말을 골라 넣는 활동. 맞는 낱말만 들어가고, 틀리면 잠깐 알려 준다. */
export const InlineClozeBuilder: React.FC<InlineClozeBuilderProps> = ({
  promptTitle,
  sentences,
  blanks,
  onComplete,
}) => {
  const [selectedValues, setSelectedValues] = useState<Record<string, string>>({});
  const [errorBlankId, setErrorBlankId] = useState<string | null>(null);
  const [isCompleted, setIsCompleted] = useState<boolean>(false);

  const handleSelectBlank = (blankId: string, value: string) => {
    const blank = blanks.find((b) => b.id === blankId);
    if (!blank) return;

    if (value === blank.correct) {
      const nextMap = { ...selectedValues, [blankId]: value };
      setSelectedValues(nextMap);
      setErrorBlankId(null);

      // Check if all blanks filled correctly
      const allFilled = blanks.every((b) => nextMap[b.id] === b.correct);
      if (allFilled) {
        setIsCompleted(true);
        const summary = sentences
          .join(' ')
          .replace(/\{(\w+)\}/g, (_, id) => nextMap[id] || `[${id}]`);
        onComplete?.(true, summary);
      }
    } else {
      setErrorBlankId(blankId);
      setTimeout(() => setErrorBlankId(null), 1200);
    }
  };

  const handleReset = () => {
    setSelectedValues({});
    setErrorBlankId(null);
    setIsCompleted(false);
  };

  const blankNo = (id: string) => blanks.findIndex((b) => b.id === id) + 1;
  const words = blanks.flatMap((b) => b.options).filter((val, idx, self) => self.indexOf(val) === idx);

  return (
    <section className="st-widget">
      <header className="st-widget__head">
        <h3 className="st-widget__title">빈칸을 채워 생각 완성하기</h3>
        {isCompleted && <Chip tone="ok"><Check size={14} strokeWidth={3} />다 채웠어요</Chip>}
      </header>

      <p className="st-hint"><Lightbulb size={20} aria-hidden="true" /><span>{promptTitle}</span></p>

      <div className="st-cloze">
        {sentences.map((sent, sIdx) => {
          const parts = sent.split(/(\{[^}]+\})/g);
          return (
            <p key={sIdx} className="st-cloze__line">
              {parts.map((part, pIdx) => {
                const match = part.match(/^\{([^}]+)\}$/);
                if (!match) return <span key={pIdx}>{part}</span>;

                const blankId = match[1];
                const blank = blanks.find((b) => b.id === blankId);
                if (!blank) return <span key={pIdx}>{part}</span>;

                const filledValue = selectedValues[blankId];
                const isError = errorBlankId === blankId;

                return filledValue ? (
                  <span key={pIdx} className="st-cloze__filled"><Check size={16} strokeWidth={3} aria-hidden="true" />{filledValue}</span>
                ) : (
                  <select
                    key={pIdx}
                    className="st-cloze__select"
                    data-error={isError ? '' : undefined}
                    aria-label={`빈칸 ${blankNo(blankId)}에 들어갈 말 고르기`}
                    aria-invalid={isError || undefined}
                    value=""
                    onChange={(e) => handleSelectBlank(blankId, e.target.value)}
                  >
                    <option value="" disabled>빈칸 {blankNo(blankId)} 고르기</option>
                    {blank.options.map((opt, oIdx) => (
                      <option key={oIdx} value={opt}>{opt}</option>
                    ))}
                  </select>
                );
              })}
            </p>
          );
        })}
      </div>
      <p className="st-cloze__msg" role="status">{errorBlankId ? '그 낱말은 맞지 않아요. 글을 다시 보고 다른 낱말을 골라 보세요.' : isCompleted ? '빈칸을 모두 알맞게 채웠어요.' : ''}</p>

      <div className="st-bank">
        <div className="st-bank__head">
          <b>고를 수 있는 낱말</b>
          {isCompleted && <Button variant="ghost" onClick={handleReset}><RotateCcw size={16} />다시 하기</Button>}
        </div>
        <ul className="st-bank__words">
          {words.map((word, wIdx) => {
            const isUsed = Object.values(selectedValues).includes(word);
            return <li key={wIdx} className="st-word" data-used={isUsed ? '' : undefined}>{word}{isUsed && <span className="sr-only"> (넣었어요)</span>}</li>;
          })}
        </ul>
      </div>
    </section>
  );
};
