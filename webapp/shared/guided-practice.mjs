// 같이 해보기의 '반쯤 푼 문제'와, 근거에 붙이는 한 줄의 규칙.
// 화면(src)과 서버(server)가 같은 규칙으로 읽고 검사한다. 계획: docs/THINKING_PROCESS_REDESIGN_PLAN_2026-12-18.md 4.4절.

/** '왜 여기인가요?' 한 줄의 가장 긴 길이. */
export const whyLimit = 200;
/** 반쯤 푼 문제에서 고를 수 있는 문장 수. */
export const clueLimit = 4;

/**
 * 수업의 첫 질문은 '반쯤 푼 문제'로 연다: 근거 문단은 선생님이 짚어 주고, 학생은 그 안에서 문장을 고른다.
 * 근거 문단은 질문 원고의 evidence라 새 원고가 필요 없다.
 */
export const isWorkedQuestion = index => index === 0;

const said = value => (typeof value === 'string' ? value.trim() : '');

/**
 * 문단을 문장으로 나눈다. 마침표·물음표·느낌표 뒤에 빈칸이 올 때만 끊으므로 3.5 같은 수는 끊기지 않는다.
 * '1.' 처럼 너무 짧은 조각은 다음 문장에 붙인다. 돌려주는 start·end는 문단 글 안의 자리다.
 */
export function paragraphSentences(text) {
  if (typeof text !== 'string') return [];
  const out = [];
  let from = -1;
  for (const match of text.matchAll(/\S[^]*?(?:[.!?…]+["'”’」』)\]]*(?=\s|$)|$)/g)) {
    const start = from < 0 ? match.index : from;
    const end = match.index + match[0].trimEnd().length;
    if (end - start < 6 && end < text.trimEnd().length) { from = start; continue; }
    out.push({ text: text.slice(start, end), start, end });
    from = -1;
  }
  return out;
}

/**
 * 반쯤 푼 문제에서 학생이 고른 문장을 다듬는다.
 * given: 선생님이 짚어 준 문단 [{ id, text }]. 그 문단의 문장이 아닌 것은 받지 않는다.
 * @returns {{ clues: { paragraph: string, quote: string }[], problem?: string }}
 */
export function cleanClues(input, given) {
  if (input === undefined || input === null) return { clues: [] };
  if (!Array.isArray(input) || input.length > clueLimit) return { clues: [], problem: '고른 문장의 수' };
  const clues = [];
  for (const item of input) {
    const paragraph = given.find(p => p.id === item?.paragraph);
    if (!paragraph || typeof item.quote !== 'string' || !paragraphSentences(paragraph.text).some(s => s.text === item.quote)) return { clues: [], problem: '짚어 준 문단에 없는 문장' };
    if (!clues.some(c => c.paragraph === item.paragraph && c.quote === item.quote)) clues.push({ paragraph: item.paragraph, quote: item.quote });
  }
  // 글에 나온 순서로 둔다. 고른 순서는 뜻이 없다.
  const order = c => given.findIndex(p => p.id === c.paragraph) * 1e6 + given.find(p => p.id === c.paragraph).text.indexOf(c.quote);
  return { clues: clues.sort((a, b) => order(a) - order(b)) };
}

/**
 * 근거 문단마다 붙인 '왜 여기인가요?' 한 줄을 다듬는다. 비워도 되는 칸이다.
 * allowed: 붙일 수 있는 문단 id. used를 주면 그 문단의 줄만, 앞뒤 빈칸을 떼고 남긴다(제출용).
 * @returns {{ why?: Record<string, string>, problem?: string }}
 */
export function cleanWhy(input, allowed, used) {
  if (input === undefined || input === null) return {};
  if (typeof input !== 'object' || Array.isArray(input)) return { problem: '한 줄의 꼴' };
  const why = {};
  for (const [id, line] of Object.entries(input)) {
    if (!allowed.includes(id) || typeof line !== 'string' || line.length > whyLimit) return { problem: '한 줄의 문단이나 길이' };
    if (used ? used.includes(id) && said(line) : line) why[id] = used ? said(line) : line;
  }
  return Object.keys(why).length ? { why } : {};
}

// ── 제출 뒤 스스로 점검(계획 4.5절) ──
// 예시 설명과 내 설명을 나란히 본 뒤 학생이 스스로 답하는 두 물음. 채점 4기준 가운데 '조건 확인'과 '자기 설명'의 말로 묻는다.
// 답은 점수가 아니다. 화면은 이 답으로 "맞았다"고 말하지 않고, '아직'이면 고쳐 쓰기로 이어 준다.
export const selfCheckItems = [
  { id: 'covers', move: 'judge', ask: '내 설명에 질문이 물은 것이 모두 들어 있나요?', askYoung: '물어본 것을 빠짐없이 답했나요?' },
  { id: 'faithful', move: 'express', ask: '글에 없는 말을 보태지 않았나요?', askYoung: '글에 나온 말로 답했나요?' },
];
export const selfCheckAnswers = ['yes', 'notyet'];
export const selfCheckAnswerLabels = { yes: '예', notyet: '아직' };

/** 한 제출의 점검이 끝났는지(두 물음에 모두 답했는지)와 '아직'이 있는지. */
export const selfCheckState = check => {
  const answered = selfCheckItems.filter(item => selfCheckAnswers.includes(check?.[item.id]));
  return { done: answered.length === selfCheckItems.length, notyet: answered.some(item => check[item.id] === 'notyet') };
};

/**
 * 스스로 점검 기록을 다듬는다. 꼴: { [제출 id]: { covers?: 'yes'|'notyet', faithful?: 'yes'|'notyet' } }.
 * submissionIds: 그 질문의 제출 id(낸 순서). 마지막 제출의 답은 바꿀 수 있고,
 * 그 뒤에 고쳐 낸 제출이 있는 앞 제출의 답은 처음 남긴 것(previous)을 지킨다 — '아직 → 고쳐 씀'의 기록이 뒤에 바뀌지 않게.
 * @returns {{ checks?: Record<string, Record<string, string>>, problem?: string }}
 */
export function cleanSelfChecks(input, previous, submissionIds) {
  const before = previous && typeof previous === 'object' ? previous : {};
  if (input !== undefined && input !== null && (typeof input !== 'object' || Array.isArray(input))) return { problem: '스스로 점검의 꼴' };
  const given = input || {};
  if (Object.keys(given).some(id => !submissionIds.includes(id))) return { problem: '없는 제출의 스스로 점검' };
  const checks = {};
  for (const [index, id] of submissionIds.entries()) {
    const sent = given[id], kept = before[id], frozen = index < submissionIds.length - 1;
    if (sent !== undefined && sent !== null && (typeof sent !== 'object' || Array.isArray(sent))) return { problem: '스스로 점검의 꼴' };
    const check = {};
    for (const item of selfCheckItems) {
      const answer = sent?.[item.id];
      if (answer !== undefined && answer !== null && !selfCheckAnswers.includes(answer)) return { problem: '스스로 점검의 답' };
      const value = frozen && kept?.[item.id] ? kept[item.id] : answer || kept?.[item.id];
      if (value) check[item.id] = value;
    }
    if (Object.keys(check).length) checks[id] = check;
  }
  return Object.keys(checks).length ? { checks } : {};
}
