import React, { useState, useEffect } from 'react';
import { ArrowLeft, ArrowRight, Download, RotateCcw, Save } from 'lucide-react';
import {
  Button, Card, Chip, EmptyState, Field, FilterChips, Notice, PageHeader, SearchField, Segmented, TextArea, TextInput, withBold,
} from '../../ui';
import { SceneShelf } from '../../ui/art';
import { useCoursewareStore } from '../../store/useCoursewareStore';
import { validateSlotPackage, exportFirestoreBundleJson } from '../../services/firebaseDbService';
import type {
  CommercialMasterData,
  SlotLessonPackage,
  CommonRemedialSlot,
} from '../../types/courseware';
import '../../next/admin.css';
import { goalDisplayName } from '../../data/goalNames';

interface ItemBankAdminStudioProps {
  data: CommercialMasterData;
}

const domainOptions = [
  { value: 'ALL', label: '모든 영역' },
  { value: 'V1', label: '사실적 읽기' },
  { value: 'V2', label: '추론적 읽기' },
  { value: 'V3', label: '비판적 읽기' },
  { value: 'W', label: '쓰기·고쳐쓰기' },
];

/** 문항 편집: 수업 자료 목록에서 하나를 골라 살펴보거나 고친다. 고친 초안은 이 기기의 체험 저장소에만 남는다. */
export const ItemBankAdminStudio: React.FC<ItemBankAdminStudioProps> = ({ data }) => {
  const {
    customSlotsById,
    saveCustomSlotToDb,
    deleteCustomSlotFromDb,
    selectGradeAndSlot,
  } = useCoursewareStore();

  const [collectionTab, setCollectionTab] = useState<'expository' | 'common'>('expository');
  const [gradeFilter, setGradeFilter] = useState<number | 'ALL'>('ALL');
  const [domainFilter, setDomainFilter] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState<string>('');
  /* 좁은 화면에서는 목록과 상세 가운데 하나만 보인다. */
  const [pane, setPane] = useState<'list' | 'detail'>('list');

  // Merge base 96 slots with custom DB overrides
  const allExpositorySlots: SlotLessonPackage[] = (data.expository_slots_96 || []).map(
    (s) => customSlotsById[s.slot_id] || s
  );
  const allCommonSlots: CommonRemedialSlot[] = data.common_slots_36 || [];

  const filteredExp = allExpositorySlots.filter((s) => {
    if (gradeFilter !== 'ALL' && s.grade_num !== gradeFilter) return false;
    if (domainFilter !== 'ALL' && !s.subskill_code.startsWith(domainFilter)) return false;
    if (searchQuery.trim()) {
      const q = searchQuery.trim().toLowerCase();
      const hay = `${s.slot_id} ${s.sub_skill_name} ${goalDisplayName(s.slot_id, s.sub_skill_name)} ${s.real_csat_test?.passage_title || ''} ${s.curriculum_concept?.concept || ''} ${s.curriculum_concept?.subject || ''}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const filteredCom = allCommonSlots.filter((c) => {
    if (gradeFilter !== 'ALL' && c.grade_num !== gradeFilter) return false;
    if (searchQuery.trim()) {
      const q = searchQuery.trim().toLowerCase();
      const hay = `${c.code} ${c.title} ${c.sub_skill_name} ${c.rule_box}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const [selectedSlotId, setSelectedSlotId] = useState<string>(
    allExpositorySlots[0]?.slot_id || 'G5-EXP-V3-2'
  );
  const [selectedCommonCode, setSelectedCommonCode] = useState<string>(
    allCommonSlots[0]?.code || 'G1-COM-A1'
  );
  const [rightMode, setRightMode] = useState<'inspect' | 'editor'>('inspect');
  const [saveBanner, setSaveBanner] = useState<string | null>(null);
  const [saveFailed, setSaveFailed] = useState(false);

  const activeExpSlot =
    allExpositorySlots.find((s) => s.slot_id === selectedSlotId) ||
    allExpositorySlots[0];
  const activeComSlot =
    allCommonSlots.find((c) => c.code === selectedCommonCode) ||
    allCommonSlots[0];

  // Editable draft state for the Authoring Workbench
  const [draftSlot, setDraftSlot] = useState<SlotLessonPackage | null>(
    activeExpSlot ? JSON.parse(JSON.stringify(activeExpSlot)) : null
  );

  useEffect(() => {
    if (activeExpSlot) {
      setDraftSlot(JSON.parse(JSON.stringify(activeExpSlot)));
    }
  }, [selectedSlotId, customSlotsById]);

  const qaResult = draftSlot ? validateSlotPackage(draftSlot) : { isValid: true, errors: [], warnings: [] };

  const handleSaveToDb = () => {
    if (!draftSlot) return;
    if (!qaResult.isValid || !saveCustomSlotToDb(draftSlot)) {
      setSaveFailed(true);
      setSaveBanner('저장하지 않았습니다. 데이터 검증 오류와 수업 코드를 확인해 주세요.');
      return;
    }
    setSaveFailed(false);
    setSaveBanner(
      `[${draftSlot.slot_id}] 수업 초안을 이 기기의 체험 저장소에 저장했습니다. 서버에는 전송되지 않았습니다.`
    );
    setTimeout(() => setSaveBanner(null), 4000);
  };

  const handleExportFirestoreJson = () => {
    const jsonStr = exportFirestoreBundleJson(data, customSlotsById);
    const blob = new Blob([jsonStr], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `firestore_seed_132_item_bank_${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const openExp = (id: string) => { setSelectedSlotId(id); setSaveBanner(null); setPane('detail'); };
  const openCom = (code: string) => { setSelectedCommonCode(code); setPane('detail'); };
  const resetFilters = () => { setGradeFilter('ALL'); setDomainFilter('ALL'); setSearchQuery(''); };
  const shownCount = collectionTab === 'expository' ? filteredExp.length : filteredCom.length;
  const editedCount = Object.keys(customSlotsById).length;

  /* 문항 한 칸을 고친 초안을 만든다. 저장되는 모양은 그대로다. */
  const setQuestions = (questions: SlotLessonPackage['real_csat_test']['questions']) => draftSlot && setDraftSlot({
    ...draftSlot,
    real_csat_test: { ...draftSlot.real_csat_test, questions },
  });

  return (
    <>
      <PageHeader title="문항 편집"
        sub="초기 보관 슬롯(132건)을 살펴보고, 고친 초안을 이 기기에 저장하거나 파일로 내보내요."
        aside={<Button variant="secondary" onClick={handleExportFirestoreJson}><Download size={18} aria-hidden="true" />자료 파일 내보내기</Button>} />

      <Notice tone="warn" title="보관 자료(초기 132슬롯)예요">
        현재 학생 정규 수업은 2022 개정 교육과정 정규 지문 294편을 사용해요. 이 화면의 초기 슬롯은 과거 구조 참고 및 보관용 자료예요.
      </Notice>

      <div className="ui-ld am-bank" data-view={pane}>
        <Card className="ui-ld__list am-bank__list">
          <Segmented label="자료 종류" value={collectionTab} onChange={setCollectionTab} options={[
            { value: 'expository', label: `설명문 수업 ${allExpositorySlots.length}` },
            { value: 'common', label: `기초 다지기 ${allCommonSlots.length}` },
          ]} />
          <SearchField label="콘텐츠 자료 검색" value={searchQuery} onChange={setSearchQuery} placeholder="수업 코드, 제목, 교과 개념" />
          <FilterChips label="학년" value={String(gradeFilter)} onChange={(v) => setGradeFilter(v === 'ALL' ? 'ALL' : Number(v))}
            options={[{ value: 'ALL', label: '모든 학년' }, ...[1, 2, 3, 4, 5, 6].map((g) => ({ value: String(g), label: `${g}학년` }))]} />
          {collectionTab === 'expository' && (
            <FilterChips label="읽기 영역" value={domainFilter} onChange={setDomainFilter} options={domainOptions} />
          )}
          <p className="am-bank__count" role="status">
            <span className="num">{shownCount}개</span>
            {editedCount > 0 && <Chip tone="warn">이 기기에서 고친 수업 {editedCount}</Chip>}
          </p>

          {shownCount ? (
            <ul className="am-bank__items">
              {collectionTab === 'expository'
                ? filteredExp.map((slot) => (
                  <li key={slot.slot_id}>
                    <button type="button" className="am-item"
                      aria-current={slot.slot_id === activeExpSlot?.slot_id ? 'true' : undefined}
                      onClick={() => openExp(slot.slot_id)}>
                      <span className="am-item__top">
                        <span className="am-item__code num">{slot.slot_id}</span>
                        {customSlotsById[slot.slot_id] && <Chip tone="warn">고침</Chip>}
                        <span className="am-item__level">초{slot.grade_num} · 보관</span>
                      </span>
                      <b>{slot.real_csat_test?.passage_title}</b>
                      <small>{slot.curriculum_concept?.subject} · {goalDisplayName(slot.slot_id, slot.sub_skill_name)}</small>
                    </button>
                  </li>
                ))
                : filteredCom.map((com) => (
                  <li key={com.code}>
                    <button type="button" className="am-item"
                      aria-current={com.code === activeComSlot?.code ? 'true' : undefined}
                      onClick={() => openCom(com.code)}>
                      <span className="am-item__top">
                        <span className="am-item__code num">{com.code}</span>
                        <span className="am-item__level">{com.grade} 기초</span>
                      </span>
                      <b>{com.title}</b>
                      <small>{com.layer}</small>
                    </button>
                  </li>
                ))}
            </ul>
          ) : (
            <div className="am-bank__none">
              <p>조건에 맞는 자료가 없어요.</p>
              <Button variant="soft" onClick={resetFilters}>모든 자료 보기</Button>
            </div>
          )}
        </Card>

        <section className="ui-ld__detail am-bank__detail" aria-label="고른 수업 자료">
          <Button variant="ghost" size="sm" className="ui-ld__back" onClick={() => setPane('list')}>
            <ArrowLeft size={18} aria-hidden="true" />목록
          </Button>

          {collectionTab === 'expository' && activeExpSlot && draftSlot ? (
            <>
              <header className="am-detail__head">
                <div>
                  <p className="am-detail__meta">
                    <Chip tone="action">{activeExpSlot.slot_id}</Chip>
                    {customSlotsById[activeExpSlot.slot_id] && <Chip tone="warn">이 기기에서 고침</Chip>}
                    <span>{activeExpSlot.grade_band} · {activeExpSlot.domain} · {activeExpSlot.curriculum_concept.subject} ({activeExpSlot.curriculum_concept.unit})</span>
                  </p>
                  <h2>{activeExpSlot.real_csat_test.passage_title}</h2>
                </div>
                <Button variant="secondary"
                  onClick={() => selectGradeAndSlot(activeExpSlot.grade_num, activeExpSlot.slot_id, 'studio')}>
                  학생 화면에서 열기<ArrowRight size={18} aria-hidden="true" />
                </Button>
              </header>

              <Segmented label="보기" value={rightMode} onChange={setRightMode} options={[
                { value: 'inspect', label: '살펴보기' },
                { value: 'editor', label: '고치기' },
              ]} />

              <Notice tone={qaResult.isValid ? 'ok' : 'danger'} role={qaResult.isValid ? 'status' : undefined}
                title={qaResult.isValid
                  ? '데이터 형식·참조 검사 통과 · 교육내용·출처·난도 검수는 별도 필요'
                  : `검수 오류 ${qaResult.errors.length}건 · 저장하기 전에 아래 항목을 확인하세요`}>
                {activeExpSlot.real_csat_test.passage_spec}
              </Notice>
              {qaResult.errors.length > 0 && (
                <ul role="alert" className="am-issues am-issues--danger">{qaResult.errors.map((error, i) => <li key={i}>{error}</li>)}</ul>
              )}
              {qaResult.warnings.length > 0 && (
                <ul className="am-issues am-issues--warn">{qaResult.warnings.map((warning, i) => <li key={i}>{warning}</li>)}</ul>
              )}

              {rightMode === 'inspect' ? (
                <>
                  <section className="am-block">
                    <h3 className="am-h">수업 목표</h3>
                    <p>{goalDisplayName(activeExpSlot.slot_id, activeExpSlot.sub_skill_name)}</p>
                    <p className="am-fine">초기 제작 목표문(기록): {withBold(activeExpSlot.mager_goal)}</p>
                    <ol className="am-steps">
                      <li><b>1단계 · 단서 찾기</b>{withBold(activeExpSlot.prototype_step1_2.step1_mission)}</li>
                      <li><b>2단계 · 구조 잇기</b>{withBold(activeExpSlot.prototype_step1_2.step2_mission)}</li>
                      <li><b>3단계 · 되짚어 보충하기</b>먼저 배울 내용 {activeExpSlot.prereq_com_code || '공통기초'} · 보충 3단계 포함</li>
                    </ol>
                  </section>

                  <section className="am-block">
                    <h3 className="am-h">
                      지문 ({activeExpSlot.real_csat_test.paragraphs.length}문단)
                      <Chip>표시할 단서 {activeExpSlot.commercial.Interactive_hottext_cues.length}개</Chip>
                    </h3>
                    <div className="am-passage">
                      {activeExpSlot.real_csat_test.paragraphs.map((p, idx) => (
                        <p key={idx}>
                          <span className="am-passage__no num">{idx + 1}</span>
                          <span dangerouslySetInnerHTML={{ __html: p }} />
                        </p>
                      ))}
                    </div>
                    {activeExpSlot.real_csat_test.visual_html && (
                      <div className="am-visual"
                        dangerouslySetInnerHTML={{ __html: activeExpSlot.real_csat_test.visual_html }} />
                    )}
                  </section>

                  <section className="am-block">
                    <h3 className="am-h">문항 {activeExpSlot.real_csat_test.questions.length}개와 단계별 도움</h3>
                    {activeExpSlot.real_csat_test.questions.map((q, qIdx) => {
                      const sc = activeExpSlot.commercial.question_scaffolding?.[qIdx];
                      return (
                        <article key={q.q_no} className="am-q">
                          <p className="am-q__meta">
                            <b>문항 {q.q_no}</b>
                            <span>{q.archetype}</span>
                            {sc && <Chip tone="lang">근거 {sc.target_para_idx + 1}문단</Chip>}
                          </p>
                          <div className="am-q__stem" dangerouslySetInnerHTML={{ __html: q.stem }} />
                          {q.bogi && <div className="am-q__bogi" dangerouslySetInnerHTML={{ __html: q.bogi }} />}
                          <ol className="am-q__options">
                            {q.options.map((opt) => (
                              <li key={opt.no} data-correct={opt.is_correct ? '' : undefined}>
                                <p>
                                  <span className="num">{opt.no}.</span> {opt.text}
                                  {opt.is_correct && <Chip tone="ok">정답</Chip>}
                                </p>
                                <small className="am-q__formula">{opt.formula}</small>
                                <small>{withBold(opt.explanation)}</small>
                              </li>
                            ))}
                          </ol>
                          {sc && (
                            <dl className="am-q__help">
                              <div><dt>근거 문장</dt><dd>“{sc.spotlight_quote}”</dd></div>
                              <div><dt>첫 번째 힌트</dt><dd>{sc.step1_hint}</dd></div>
                              <div><dt>두 번째 힌트</dt><dd>{sc.step2_hint}</dd></div>
                            </dl>
                          )}
                        </article>
                      );
                    })}
                  </section>
                </>
              ) : (
                <form className="ui-form" onSubmit={(e) => e.preventDefault()}>
                  <div className="ui-form__row">
                    <Field label="지문 제목">
                      <TextInput type="text" value={draftSlot.real_csat_test.passage_title}
                        onChange={(e) =>
                          setDraftSlot({
                            ...draftSlot,
                            real_csat_test: {
                              ...draftSlot.real_csat_test,
                              passage_title: e.target.value,
                            },
                          })
                        } />
                    </Field>
                    <Field label="연계 교과와 핵심 개념">
                      <TextInput type="text" value={draftSlot.curriculum_concept.concept}
                        onChange={(e) =>
                          setDraftSlot({
                            ...draftSlot,
                            curriculum_concept: {
                              ...draftSlot.curriculum_concept,
                              concept: e.target.value,
                            },
                          })
                        } />
                    </Field>
                  </div>

                  <Field label="지문 문단" hint="문단 사이에 빈 줄을 하나 넣어 나눠요.">
                    <TextArea rows={8} value={draftSlot.real_csat_test.paragraphs.join('\n\n')}
                      onChange={(e) =>
                        setDraftSlot({
                          ...draftSlot,
                          real_csat_test: {
                            ...draftSlot.real_csat_test,
                            paragraphs: e.target.value
                              .split(/\n\s*\n/)
                              .map((p) => p.trim())
                              .filter(Boolean),
                          },
                        })
                      } />
                  </Field>

                  {draftSlot.real_csat_test.questions.map((q, qIdx) => (
                    <fieldset key={q.q_no} className="am-edit-q">
                      <legend>문항 {q.q_no}</legend>
                      <Field label="발문">
                        <TextInput type="text" value={q.stem}
                          onChange={(e) => {
                            const nextQs = [...draftSlot.real_csat_test.questions];
                            nextQs[qIdx] = { ...q, stem: e.target.value };
                            setQuestions(nextQs);
                          }} />
                      </Field>
                      <div className="am-edit-q__options" role="group" aria-label={`문항 ${q.q_no} 선택지와 오답 유형`}>
                        <p className="am-edit-q__cols" aria-hidden="true"><span>선택지</span><span>정답·오답 유형 설명</span></p>
                        {q.options.map((opt, oIdx) => (
                          <div key={opt.no} className="am-edit-q__option">
                            <span className="am-edit-q__no num">{opt.no}번{opt.is_correct && <Chip tone="ok">정답</Chip>}</span>
                            <TextInput type="text" aria-label={`${opt.no}번 선택지`} value={opt.text}
                              onChange={(e) => {
                                const nextQs = [...draftSlot.real_csat_test.questions];
                                const nextOpts = [...q.options];
                                nextOpts[oIdx] = { ...opt, text: e.target.value };
                                nextQs[qIdx] = { ...q, options: nextOpts };
                                setQuestions(nextQs);
                              }} />
                            <TextInput type="text" aria-label={`${opt.no}번 정답·오답 유형 설명`} value={opt.formula}
                              placeholder="예: D1 인과 역전 함정"
                              onChange={(e) => {
                                const nextQs = [...draftSlot.real_csat_test.questions];
                                const nextOpts = [...q.options];
                                nextOpts[oIdx] = { ...opt, formula: e.target.value };
                                nextQs[qIdx] = { ...q, options: nextOpts };
                                setQuestions(nextQs);
                              }} />
                          </div>
                        ))}
                      </div>
                    </fieldset>
                  ))}

                  {saveBanner && (
                    <Notice tone={saveFailed ? 'danger' : 'ok'} role={saveFailed ? 'alert' : 'status'}>{saveBanner}</Notice>
                  )}
                  <div className="ui-form__actions am-edit__actions">
                    {customSlotsById[draftSlot.slot_id] && (
                      <Button variant="ghost" onClick={() => { deleteCustomSlotFromDb(draftSlot.slot_id); setSaveBanner(null); }}>
                        <RotateCcw size={18} aria-hidden="true" />처음 자료로 되돌리기
                      </Button>
                    )}
                    <Button onClick={handleSaveToDb}><Save size={18} aria-hidden="true" />이 기기에 저장</Button>
                  </div>
                  <p className="am-fine">저장한 초안은 이 브라우저의 체험 저장소에만 남고, 학생 화면에서 바로 열어 볼 수 있어요. 서버에는 보내지 않아요.</p>
                </form>
              )}
            </>
          ) : activeComSlot ? (
            <>
              <header className="am-detail__head">
                <div>
                  <p className="am-detail__meta">
                    <Chip tone="action">{activeComSlot.code}</Chip>
                    <span>{activeComSlot.layer} · {activeComSlot.curriculum_basis}</span>
                  </p>
                  <h2>{activeComSlot.title}</h2>
                </div>
              </header>

              <section className="am-block">
                <h3 className="am-h">핵심 원리</h3>
                <p className="am-rule">{withBold(activeComSlot.rule_box)}</p>
              </section>

              <section className="am-block">
                <h3 className="am-h">예문과 확인 문항</h3>
                <p className="am-passage am-passage--snippet">{activeComSlot.passage_snippet}</p>
                <p className="am-q__stem">{withBold(activeComSlot.mini_question)}</p>
                <ul className="am-choices">
                  {activeComSlot.choices.map((ch) => (
                    <li key={ch} data-correct={ch === activeComSlot.correct ? '' : undefined}>
                      {ch}{ch === activeComSlot.correct && <Chip tone="ok">정답</Chip>}
                    </li>
                  ))}
                </ul>
                <p className="am-fine">{activeComSlot.feedback}</p>
              </section>
              <p className="am-fine">기초 다지기 자료는 살펴보기만 할 수 있어요.</p>
            </>
          ) : (
            <EmptyState art={<SceneShelf />} title="보여 줄 자료가 없어요" />
          )}
        </section>
      </div>
    </>
  );
};
