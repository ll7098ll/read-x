import React, { useState } from 'react';
import { Lock, RotateCcw } from 'lucide-react';
import { Button, withBold } from '../../ui';
import type { EbsrQuestionData } from '../../types/courseware';
import '../../next/studio.css';

interface EBSRQuestionCardProps {
  data: EbsrQuestionData;
  onComplete?: (score: number, isFullyCorrect: boolean) => void;
}

/** 답을 고른 다음, 그 답을 뒷받침하는 근거 문장을 고르는 문항. 답을 골라야 근거 칸이 열린다. */
export const EBSRQuestionCard: React.FC<EBSRQuestionCardProps> = ({
  data,
  onComplete,
}) => {
  const [partAPicked, setPartAPicked] = useState<number | null>(null);
  const [partBPicked, setPartBPicked] = useState<number | null>(null);
  const [isSubmitted, setIsSubmitted] = useState<boolean>(false);

  const partACorrect = data.part_a_options.find((o) => o.is_correct)?.no;
  const partBCorrect = data.part_b_options.find((o) => o.is_correct)?.no;

  const isPartACorrect = partAPicked === partACorrect;
  const isPartBCorrect = partBPicked === partBCorrect;
  const isBothCorrect = isPartACorrect && isPartBCorrect;

  const handleSubmit = () => {
    if (partAPicked === null || partBPicked === null) return;
    setIsSubmitted(true);
    const score = isBothCorrect ? 2 : isPartACorrect ? 1 : 0;
    onComplete?.(score, isBothCorrect);
  };

  const handleReset = () => {
    setPartAPicked(null);
    setPartBPicked(null);
    setIsSubmitted(false);
  };

  const options = (list: EbsrQuestionData['part_a_options'], picked: number | null, pick: (no: number) => void, locked: boolean) =>
    <ul className="ui-options">
      {list.map((opt) => {
        const isSelected = picked === opt.no;
        const state = !isSubmitted ? undefined : opt.is_correct ? 'right' : isSelected ? 'wrong' : undefined;
        return (
          <li key={opt.no}>
            <button
              type="button"
              className="ui-option"
              aria-pressed={isSelected}
              data-state={state}
              data-strike={state === 'wrong' ? '' : undefined}
              disabled={isSubmitted || locked}
              onClick={() => pick(opt.no)}
            >
              <span className="ui-option__no" aria-hidden="true">{opt.no}</span>
              <span>{opt.text}{state === 'right' && <span className="sr-only"> (알맞은 답)</span>}</span>
            </button>
          </li>
        );
      })}
    </ul>;

  return (
    <section className="st-widget">
      <h3 className="st-widget__title">답과 근거 함께 찾기</h3>

      <fieldset className="st-block">
        <legend className="st-block__label"><i>1</i>답을 골라요</legend>
        <p className="st-widget__lead">{data.part_a_stem}</p>
        {options(data.part_a_options, partAPicked, setPartAPicked, false)}
      </fieldset>

      <fieldset className="st-block" data-locked={partAPicked === null ? '' : undefined}>
        <legend className="st-block__label"><i>2</i>그 답의 근거를 골라요</legend>
        {partAPicked === null && <p className="st-lock"><Lock size={16} aria-hidden="true" />먼저 위에서 답을 골라요.</p>}
        <p className="st-widget__lead">{data.part_b_stem}</p>
        {options(data.part_b_options, partBPicked, setPartBPicked, partAPicked === null)}
      </fieldset>

      {!isSubmitted ? (
        <div className="st-actions">
          <Button onClick={handleSubmit} disabled={partAPicked === null || partBPicked === null}>확인하기</Button>
        </div>
      ) : (
        <div className="st-result" role="status" data-tone={isBothCorrect ? 'ok' : 'retry'}>
          <b>
            {isBothCorrect
              ? '답과 근거를 모두 알맞게 찾았어요.'
              : isPartACorrect
              ? '답은 맞았어요. 근거 문장은 다시 찾아봐요.'
              : '답부터 다시 생각해 봐요.'}
          </b>
          <p>{withBold(data.explanation)}</p>
          <Button variant="secondary" onClick={handleReset}><RotateCcw size={18} />다시 풀기</Button>
        </div>
      )}
    </section>
  );
};
