import React, { useState } from 'react';
import { ArrowLeft, ArrowRight } from 'lucide-react';
import { Button, Card, Chip, KeyValues, Notice, PageHeader } from '../../ui';
import { Cover, coverFor } from '../../ui/art';
import { findLesson } from '../../data/lessonCatalog';
import { revisedLessonForSlot } from '../../data/corpusReading';
import { useCoursewareStore } from '../../store/useCoursewareStore';
import '../../next/play.css';

interface GalaxyExpeditionMapProps {
  onClose: () => void;
}

/* 지도에 올려 둔 수업 아홉 편. 교과·제목·개념은 수업 자료에서 읽어 온다. */
const mapSlots = ['G6-EXP-V2-2', 'G6-EXP-V1-1', 'G6-EXP-V3-1', 'G5-EXP-V1-3', 'G5-EXP-V2-1', 'G3-EXP-V1-3', 'G4-EXP-V1-2', 'G5-EXP-V1-2', 'G6-EXP-V3-2'];
const plainSubject = (subject: string) => subject.replace(/\(.*?\)/g, '').split('/')[0].trim();

/**
 * 교과 지도: 여러 학년의 교과 수업 아홉 편을 한 화면에서 고른다.
 * 고르면 그 수업의 학년으로 옮겨 수업을 연다. 해 본 수업 표시는 이 기기의 실제 기록이다.
 */
export const GalaxyExpeditionMap: React.FC<GalaxyExpeditionMapProps> = ({ onClose }) => {
  const { selectGradeAndSlot, completedSlots, customSlotsById } = useCoursewareStore();

  const stops = mapSlots.flatMap((slotId) => {
    const lesson = findLesson(slotId);
    if (!lesson || !('real_csat_test' in lesson)) return [];
    const title = customSlotsById[slotId] ? lesson.real_csat_test.passage_title : revisedLessonForSlot(slotId)?.title || lesson.real_csat_test.passage_title;
    const coverText = `${lesson.curriculum_concept.subject} ${lesson.curriculum_concept.concept} ${title}`;
    return [{
      slotId, title, coverText, grade: lesson.grade_num, subject: plainSubject(lesson.curriculum_concept.subject),
      tone: coverFor(coverText).subject, concept: lesson.curriculum_concept.concept,
      done: !!completedSlots[slotId],
    }];
  });

  const [selectedId, setSelectedId] = useState<string>(stops[0]?.slotId || '');
  const selected = stops.find((s) => s.slotId === selectedId) || stops[0];

  // 수업으로 옮겨 가면 이 화면은 닫힌다.
  const handleLaunchExpedition = (stop: typeof stops[number]) => {
    selectGradeAndSlot(stop.grade, stop.slotId, 'studio');
  };

  return (
    <>
      <PageHeader title="교과 지도" sub="여러 교과의 글을 한자리에 모았어요. 읽어 보고 싶은 글을 골라요."
        aside={<Button variant="secondary" onClick={onClose}><ArrowLeft size={18} aria-hidden="true" />연습으로 돌아가기</Button>} />
      <Notice>여기 있는 글은 3~6학년 수업이에요. 글을 고르면 그 학년의 수업이 열려요.</Notice>
      {selected ? (
        <div className="pl-map">
          <ul className="pl-map__grid" aria-label="교과 글 고르기">
            {stops.map((stop) => (
              <li key={stop.slotId}>
                <button type="button" className="pl-stop" aria-pressed={stop.slotId === selected.slotId} onClick={() => setSelectedId(stop.slotId)}>
                  <Cover text={stop.coverText} title={stop.title} className="pl-stop__cover" />
                  <span className="pl-stop__text">
                    <small>{stop.subject} · {stop.grade}학년</small>
                    <strong>{stop.title}</strong>
                  </span>
                  {stop.done && <Chip tone="ok">해 본 수업</Chip>}
                </button>
              </li>
            ))}
          </ul>

          <Card className="pl-map__detail" aria-live="polite">
            <p className="pl-map__chips"><Chip tone={selected.tone}>{selected.subject}</Chip><Chip>{selected.grade}학년 글</Chip>{selected.done && <Chip tone="ok">해 본 수업</Chip>}</p>
            <h2 className="ui-section-title">{selected.title}</h2>
            <KeyValues items={[{ k: '배우는 내용', v: selected.concept }]} />
            <Button size="lg" block onClick={() => handleLaunchExpedition(selected)}>
              {selected.done ? '다시 읽으러 가기' : '이 글 읽으러 가기'}<ArrowRight size={20} aria-hidden="true" />
            </Button>
          </Card>
        </div>
      ) : (
        <Notice tone="warn" title="지금은 고를 수 있는 글이 없어요">서재에서 다른 글을 골라 보세요.</Notice>
      )}
    </>
  );
};
