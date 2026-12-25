// 확인용 새 글 192편(data/curriculum_2022/check_passages) 코스 보조 평가 어댑터.
// 독립 확인(B)과 새 맥락 전이(C) 원고를 힌트 없는 코스 보조 확인 풀로 읽어 들인다.
// 교사 검토 전 초안(draft · unpublished)은 기본 라이브 풀에서 자동 제외하고,
// 교사 미리보기·시범 풀({ includeUnpublished: true })에서만 노출한다.
import { readFileSync } from 'node:fs';
import { courseOrder } from '../shared/learning-config.mjs';
import { skillForGoal } from '../shared/taxonomy.mjs';

const GRADES = [1, 2, 3, 4, 5, 6];
const PACKS = ['reading_a', 'reading_b_writing'];

let cachedPassages = null;

function normalizeItem(item) {
  const base = {
    id: item.id,
    skill: item.skill,
    responseKind: item.responseKind,
    prompt: item.prompt,
    evidence: (item.evidence || []).map(ev => ({ ...ev })),
    feedback: item.feedback?.afterResponse || '',
    noHint: true,
  };
  if (item.responseKind === 'choice') {
    return {
      ...base,
      options: [...(item.options || [])],
      answer: item.answer,
      optionReasons: (item.optionReasons || []).map(reason => ({ ...reason })),
    };
  }
  const acc = item.acceptance || {};
  const normalizedAcceptance = {
    requiredMeaning: acc.requiredMeaning || '',
    acceptedExamples: Array.isArray(acc.acceptedExamples) ? [...acc.acceptedExamples] : acc.acceptedExamples ? [acc.acceptedExamples] : [],
    partial: Array.isArray(acc.partial) ? [...acc.partial] : acc.partial ? [acc.partial] : [],
    notAccepted: Array.isArray(acc.notAccepted) ? [...acc.notAccepted] : acc.notAccepted ? [acc.notAccepted] : [],
    followUpQuestion: acc.followUpQuestion || '',
  };
  return {
    ...base,
    options: [],
    answer: -1,
    acceptance: normalizedAcceptance,
    ...(item.rubric ? { rubric: item.rubric.map(row => ({ ...row, levels: { ...(row.levels || {}) } })) } : {}),
  };
}

function normalizePassage(raw, sourceFile) {
  const course = skillForGoal(raw.goalId, raw.grade);
  return {
    id: raw.id,
    version: raw.version,
    grade: raw.grade,
    goalId: raw.goalId,
    course,
    purpose: raw.purpose,
    formKind: raw.purpose === 'independent_check' ? 'B' : raw.purpose === 'transfer_check' ? 'C' : null,
    subject: raw.subject,
    standardIds: [...(raw.standardIds || [])],
    title: raw.title,
    paragraphs: (raw.paragraphs || []).map(p => ({ id: p.id, text: p.text })),
    table: raw.table ? {
      ...(raw.table.caption ? { caption: raw.table.caption } : {}),
      columns: [...(raw.table.columns || [])],
      rows: (raw.table.rows || []).map(row => [...row]),
    } : null,
    noHint: true,
    review: {
      state: raw.review?.state || 'draft',
      publication: raw.review?.publication || 'unpublished',
    },
    sourceFile,
    items: (raw.items || []).map(normalizeItem),
  };
}

/**
 * 1~6학년 확인용 새 글 192편 전체를 읽어 정규화된 배열로 반환한다.
 */
export function loadCheckPassages({ reload = false } = {}) {
  if (cachedPassages && !reload) return cachedPassages;
  const loaded = [];
  for (const grade of GRADES) {
    for (const pack of PACKS) {
      const filename = `g${grade}_${pack}.json`;
      const url = new URL(`../../data/curriculum_2022/check_passages/${filename}`, import.meta.url);
      const data = JSON.parse(readFileSync(url, 'utf8'));
      for (const passage of data.passages || []) {
        loaded.push(normalizePassage(passage, filename));
      }
    }
  }
  cachedPassages = loaded;
  return loaded;
}

/**
 * 학생 응시 중 노출해도 되는 공개 문항 보기만 남긴다(정답·채점 기준·풀이 제외).
 */
export function publicCheckPassage(passage) {
  return {
    id: passage.id,
    version: passage.version,
    grade: passage.grade,
    goalId: passage.goalId,
    course: passage.course,
    purpose: passage.purpose,
    formKind: passage.formKind,
    subject: passage.subject,
    title: passage.title,
    paragraphs: passage.paragraphs.map(p => ({ ...p })),
    table: passage.table ? structuredClone(passage.table) : null,
    noHint: true,
    items: passage.items.map(item => ({
      id: item.id,
      skill: item.skill,
      responseKind: item.responseKind,
      prompt: item.prompt,
      noHint: true,
      ...(item.responseKind === 'choice' ? { options: [...item.options] } : {}),
    })),
  };
}

/**
 * 학년·코스별 보조 확인 글 풀을 반환한다.
 * 기본값(includeUnpublished=false)은 교사 검토·게시 승인된 자료만 반환하며,
 * 초안 시범 확인이 필요할 때에만 includeUnpublished: true를 명시한다.
 */
export function supplementaryCheckPool(grade, course, { purpose = null, includeUnpublished = false } = {}) {
  if (!GRADES.includes(grade) || !courseOrder.includes(course)) {
    throw new Error(`지원하지 않는 학년·코스입니다: grade=${grade}, course=${course}`);
  }
  return loadCheckPassages().filter(p =>
    p.grade === grade &&
    p.course === course &&
    (!purpose || p.purpose === purpose) &&
    (includeUnpublished || p.review.publication === 'published')
  );
}
