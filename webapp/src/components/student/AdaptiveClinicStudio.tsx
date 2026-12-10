import React from 'react';
import { BookOpenText, Lightbulb } from 'lucide-react';
import { Button, Notice, withBold } from '../../ui';
import { useCoursewareStore } from '../../store/useCoursewareStore';
import type { GradeData } from '../../types/courseware';
import { GraphicOrganizerBuilder } from '../tei/GraphicOrganizerBuilder';
import { ChoicePractice, ClinicDrill, VaccinePractice } from './ClinicActivities';
import '../../next/studio.css';

export const AdaptiveClinicStudio: React.FC<{ gradeData: GradeData }> = ({ gradeData }) => {
  const setStudentMode = useCoursewareStore(s => s.setStudentMode);
  const rx = gradeData.prescription_clinic;
  const step0 = rx.step0_remedial;
  return <article className="st-sheet">
    <header className="st-head">
      <p className="st-eyebrow">목표에 맞춰 생각 연습하기</p>
      <h1>{rx.rx_title}</h1>
      <p>{withBold(rx.rx_reason)}</p>
      <Button variant="secondary" onClick={() => setStudentMode('studio')}><BookOpenText size={18} />글 읽기로 돌아가기</Button>
    </header>
    <section className="st-step">
      <h2><i>1</i>필요한 생각 떠올리기</h2>
      <div className="st-widget">
        <Notice icon={<Lightbulb size={20} />}>{withBold(step0.activityType === 'rule' ? step0.rule : step0.rule_box)}</Notice>
        {step0.activityType === 'choice' && <ChoicePractice question={step0.mini_question} choices={step0.choices} correct={step0.correct} feedback={step0.feedback} />}
      </div>
    </section>
    <section className="st-step">
      <h2><i>2</i>단서를 찾아 관계 연결하기</h2>
      <ClinicDrill key={gradeData.slot_id} drill={rx.step1_2_drill} draftKey={`${gradeData.slot_id}:clinic`} />
      <GraphicOrganizerBuilder key={`${gradeData.slot_id}:organizer`} data={gradeData.commercial.graphic_organizer} />
    </section>
    <section className="st-step">
      <h2><i>3</i>내 판단과 글의 근거 확인하기</h2>
      <div className="st-widget">
        <p className="st-widget__lead">{rx.step3_vaccine.desc}</p>
        <VaccinePractice items={rx.step3_vaccine.items} />
      </div>
    </section>
  </article>;
};
