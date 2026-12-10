import React, { useState } from 'react';
import { Check, RotateCcw, X } from 'lucide-react';
import { Button, Notice } from '../../ui';
import type { GraphicOrganizerData, CardSortOrganizerData, ReferenceNode } from '../../types/courseware';
import '../../next/studio.css';

interface GraphicOrganizerBuilderProps {
  data: GraphicOrganizerData;
  onComplete?: (isFullyCorrect: boolean) => void;
}

/** 낱말 카드를 골라 글의 짜임 칸에 놓는 활동. 카드를 누른 다음 놓을 칸을 누른다. */
const CardSortOrganizer: React.FC<GraphicOrganizerBuilderProps & { data: CardSortOrganizerData }> = ({
  data,
  onComplete,
}) => {
  const [placedItems, setPlacedItems] = useState<Record<string, string>>({});
  const [selectedWord, setSelectedWord] = useState<string | null>(null);
  const [isSubmitted, setIsSubmitted] = useState<boolean>(false);

  const handleSlotClick = (slotId: string) => {
    if (isSubmitted) return;
    if (selectedWord) {
      setPlacedItems((prev) => ({ ...prev, [slotId]: selectedWord }));
      setSelectedWord(null);
    } else if (placedItems[slotId]) {
      // Remove item back to bank
      const next = { ...placedItems };
      delete next[slotId];
      setPlacedItems(next);
    }
  };

  const handleWordBankClick = (word: string) => {
    if (isSubmitted) return;
    setSelectedWord(selectedWord === word ? null : word);
  };

  const isAllFilled = data.nodes.every((n) => placedItems[n.slot_id]);

  const handleSubmit = () => {
    setIsSubmitted(true);
    const allCorrect = data.nodes.every(
      (n) => placedItems[n.slot_id] === n.correct
    );
    onComplete?.(allCorrect);
  };

  const handleReset = () => {
    setPlacedItems({});
    setSelectedWord(null);
    setIsSubmitted(false);
  };

  const allCorrect = data.nodes.every((n) => placedItems[n.slot_id] === n.correct);

  return (
    <section className="st-widget">
      <h3 className="st-widget__title">{data.title || '글의 짜임 정리하기'}</h3>
      <p className="st-widget__lead">{data.instruction || '아래 낱말 카드에서 알맞은 것을 골라 빈칸에 놓아 보세요.'}</p>

      <ul className="st-slots">
        {data.nodes.map((node) => {
          const placed = placedItems[node.slot_id];
          const isCorrect = isSubmitted && placed === node.correct;
          const isWrong = isSubmitted && placed !== node.correct;
          const state = isCorrect ? 'right' : isWrong ? 'wrong' : placed ? 'filled' : selectedWord ? 'ready' : undefined;

          return (
            <li key={node.slot_id}>
              <button
                type="button"
                className="st-slot"
                data-state={state}
                disabled={isSubmitted}
                aria-label={`${node.header} 칸. ${placed ? `놓은 낱말: ${placed}. 누르면 뺄 수 있어요.` : selectedWord ? `누르면 ‘${selectedWord}’ 카드를 놓아요.` : '비어 있어요.'}`}
                onClick={() => handleSlotClick(node.slot_id)}
              >
                <b className="st-slot__head">{node.header}</b>
                <span className="st-slot__sub">{node.sub}</span>
                <span className="st-slot__put">
                  {placed
                    ? <>{isCorrect && <Check size={18} strokeWidth={3} aria-hidden="true" />}{isWrong && <X size={18} strokeWidth={3} aria-hidden="true" />}<strong>{placed}</strong></>
                    : <em>{selectedWord ? '여기에 놓기' : '빈칸'}</em>}
                </span>
                {isWrong && <span className="st-slot__answer">알맞은 낱말: {node.correct}</span>}
                {placed && !isSubmitted && <span className="st-slot__undo">다시 누르면 빼요</span>}
              </button>
            </li>
          );
        })}
      </ul>

      <div className="st-bank">
        <div className="st-bank__head">
          <b>낱말 카드</b>
          <span>카드를 누른 다음, 놓을 칸을 눌러요.</span>
        </div>
        <div className="st-bank__words">
          {data.word_bank.map((word, wIdx) => {
            const isPlaced = Object.values(placedItems).includes(word);
            const isSelected = selectedWord === word;

            return (
              <button
                key={wIdx}
                type="button"
                className="st-word"
                data-used={isPlaced ? '' : undefined}
                aria-pressed={isSelected}
                disabled={isPlaced || isSubmitted}
                onClick={() => handleWordBankClick(word)}
              >
                {word}
              </button>
            );
          })}
        </div>
      </div>

      {!isSubmitted ? (
        <div className="st-actions">
          {!isAllFilled && <p className="st-fine">칸을 모두 채우면 확인할 수 있어요.</p>}
          <Button onClick={handleSubmit} disabled={!isAllFilled}>다 놓았어요, 확인하기</Button>
        </div>
      ) : (
        <Notice tone={allCorrect ? 'ok' : 'warn'} role="status"
          title={allCorrect ? '모든 칸에 알맞은 낱말을 놓았어요.' : '알맞지 않은 칸이 있어요.'}
          action={<Button variant="secondary" onClick={handleReset}><RotateCcw size={18} />다시 놓기</Button>}>
          {allCorrect ? '글의 짜임을 잘 정리했어요.' : '위에 표시한 알맞은 낱말을 보고, 글에서 그 까닭을 찾아보세요.'}
        </Notice>
      )}
    </section>
  );
};

function ReferenceOutline({ nodes }: { nodes: ReferenceNode[] }) {
  return <ul className="st-outline">{nodes.map((node, i) => <li key={i}>
    <b>{node.label}</b>
    {node.text && <p>{node.text}</p>}
    {node.children && <ReferenceOutline nodes={node.children} />}
  </li>)}</ul>;
}

export const GraphicOrganizerBuilder: React.FC<GraphicOrganizerBuilderProps> = props => {
  if (props.data.activityType === 'reference') return <section className="st-widget">
    <h3 className="st-widget__title">{props.data.title}</h3>
    <p className="st-widget__lead">함께 읽는 생각 정리 자료예요. 본문의 어느 부분을 연결했는지 짚고, 내 말로 설명해 보세요.</p>
    <ReferenceOutline nodes={props.data.sections} />
  </section>;
  return <CardSortOrganizer {...props} data={props.data} />;
};
