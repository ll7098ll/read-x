import React, { useState } from 'react';
import { Check, Circle } from 'lucide-react';
import { GuidedResponse } from './GuidedResponse';
import type { WritingWorkbenchData, ChoiceWritingData } from '../../types/courseware';
import '../../next/studio.css';

interface WritingWorkbenchProps {
  data: WritingWorkbenchData;
  draftKey?: string;
  onChoiceSelect?: (choiceId: string, isCorrect: boolean) => void;
}

/** 조건에 맞는 문장을 골라 글을 잇는 활동. 고른 문장이 어떤 조건을 지켰는지 바로 보여 준다. */
const ChoiceWriting: React.FC<WritingWorkbenchProps & { data: ChoiceWritingData }> = ({
  data,
  onChoiceSelect,
}) => {
  const [selectedChoiceId, setSelectedChoiceId] = useState<string | null>(null);
  const [activeConditions, setActiveConditions] = useState<boolean[]>(
    data.conditions.map(() => false)
  );

  const handleSelectChoice = (choiceId: string) => {
    setSelectedChoiceId(choiceId);
    const choice = data.choices.find((c) => c.id === choiceId);
    if (choice) {
      setActiveConditions(choice.cond_check);
      onChoiceSelect?.(choiceId, choice.is_correct);
    }
  };

  return (
    <section className="st-widget">
      <h3 className="st-widget__title">{data.title}</h3>

      <div className="st-block">
        <p className="st-block__label">지켜야 할 조건 <span>문장을 고르면 지킨 조건에 표시돼요.</span></p>
        <ul className="st-conds">
          {data.conditions.map((cond, cIdx) => {
            const isSatisfied = activeConditions[cIdx];
            return (
              <li key={cIdx} data-met={isSatisfied ? '' : undefined}>
                {isSatisfied ? <Check size={18} strokeWidth={3} aria-hidden="true" /> : <Circle size={18} aria-hidden="true" />}
                <span>{cond}<span className="sr-only">{isSatisfied ? ' (지켰어요)' : selectedChoiceId ? ' (지키지 못했어요)' : ''}</span></span>
              </li>
            );
          })}
        </ul>
      </div>

      {data.draft_prefix && (
        <div className="st-frame">
          <b>글의 앞부분</b>
          <p>{data.draft_prefix}</p>
        </div>
      )}

      <div className="st-block">
        <p className="st-block__label">이어서 쓸 문장을 골라요</p>
        <ul className="ui-options">
          {data.choices.map((choice, i) => {
            const isSelected = selectedChoiceId === choice.id;
            return (
              <li key={choice.id}>
                <button
                  type="button"
                  className="ui-option"
                  aria-pressed={isSelected}
                  data-state={isSelected ? (choice.is_correct ? 'right' : 'wrong') : undefined}
                  onClick={() => handleSelectChoice(choice.id)}
                >
                  <span className="ui-option__no" aria-hidden="true">{i + 1}</span>
                  <span>{choice.text}</span>
                </button>
                {isSelected && (
                  <p className="st-opt__why" role="status" data-ok={choice.is_correct ? '' : undefined}>
                    <b>{choice.is_correct ? '조건을 모두 지켰어요.' : '다시 살펴봐요.'}</b> {choice.feedback}
                  </p>
                )}
              </li>
            );
          })}
        </ul>
      </div>
    </section>
  );
};

export const WritingWorkbench: React.FC<WritingWorkbenchProps> = props => {
  if (props.data.activityType === 'free_response') return <GuidedResponse
    title={props.data.title} instruction={props.data.guide} template={props.data.template} draftKey={props.draftKey} />;
  return <ChoiceWriting {...props} data={props.data} />;
};
