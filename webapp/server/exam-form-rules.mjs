// 학년별 시범 시험지(shared/exam-forms) 원고의 차단 검사.
// 형식은 exam-catalog의 validateExamForm에 맡기고, 여기서는 학년별 출제표와 집필 규칙을 센다.
// 정답이 하나뿐인지, 학년에 맞는 글인지는 이 검사로 알 수 없다. 사람이 읽어 확인한다.
import { validateExamForm, hasIndependentExamSources } from './exam-catalog.mjs';

// docs/GRADE_MOCK_EXAM_FULL_PRODUCT_PLAN_2026-10-24.md 2절의 파일럿 제안값.
export const examFormSpec = {
  1: { passages: 4, items: 12, options: 3, minutes: 20, domains: { 독서: 4, 문학: 5, '언어·매체': 3 } },
  2: { passages: 4, items: 12, options: 3, minutes: 20, domains: { 독서: 4, 문학: 5, '언어·매체': 3 } },
  3: { passages: 5, items: 20, options: 4, minutes: 35, domains: { 독서: 8, 문학: 7, '언어·매체': 5 } },
  4: { passages: 5, items: 20, options: 4, minutes: 35, domains: { 독서: 8, 문학: 7, '언어·매체': 5 } },
  5: { passages: 6, items: 24, options: 5, minutes: 45, domains: { 독서: 12, 문학: 8, '언어·매체': 4 } },
  6: { passages: 6, items: 24, options: 5, minutes: 45, domains: { 독서: 12, 문학: 8, '언어·매체': 4 } },
};
export const examSkills = ['직접 확인', '정보 연결', '추론', '근거 판단', '새 상황 적용'];
// 여러 지문을 한 번에 읽는 시험이므로 수업 기준글보다 짧게 둔다. 표와 그림은 세지 않는다.
const proseRange = {
  독서: { 1: [120, 260], 2: [220, 420], 3: [380, 620], 4: [520, 820], 5: [700, 1000], 6: [800, 1150] },
  문학: { 1: [120, 260], 2: [220, 420], 3: [350, 620], 4: [480, 820], 5: [650, 1000], 6: [700, 1150] },
  '언어·매체': { 1: [80, 220], 2: [150, 380], 3: [300, 600], 4: [420, 760], 5: [600, 1000], 6: [650, 1050] },
};
const poemLines = { 1: [6, 10], 2: [8, 12], 3: [10, 14], 4: [12, 16], 5: [12, 20], 6: [12, 20] };
const absolute = /반드시|언제나|항상|절대|무조건|전혀|틀림없이|100%|어떤 경우에도|영원히|모든|모두|아무|(?:^|[\s‘“'"])늘(?=\s+(?!(?:것|수|때|줄|지|만큼|거|게|뿐|텐데)))/;
const authorSpeak = /새 보기|문항|보기에서|가상 기록|집필|출제|정답|학습용 가상|연습용 가상/;
const poemSlash = / \/ .* \/ /;
const negativePrompt = /않은 것|아닌 것|없는 것|틀린 것|않는 것|못한 것/;
const len = value => Array.from(value).length;
const isPoem = passage => passage.paragraphs.some(p => p.text.includes('\n'));
export const passageChars = passage => len(passage.paragraphs.map(p => p.text).join(' '));

function answerPattern(answers, n, where, issues) {
  const counts = Array.from({ length: n }, (_, i) => answers.filter(a => a === i).length);
  if (Math.max(...counts) - Math.min(...counts) > 1) issues.push(`${where}: 정답 위치 분포 ${counts.join('/')}(차이 1 이하)`);
  for (let i = 0; i + 2 < answers.length; i++) {
    if (answers[i] === answers[i + 1] && answers[i] === answers[i + 2]) issues.push(`${where}: ${i + 1}~${i + 3}번 정답이 모두 ${answers[i] + 1}번`);
  }
  for (let i = 0; i + 3 < answers.length; i++) for (const step of [1, n - 1]) {
    if ([1, 2, 3].every(k => answers[i + k] === (answers[i] + step * k) % n)) issues.push(`${where}: ${i + 1}~${i + 4}번 정답이 차례로 순환`);
  }
  return counts;
}

function choiceRules(item, where, issues, stats) {
  const correct = item.options[item.answer], foils = item.options.filter((_, i) => i !== item.answer);
  for (const foil of foils) if (absolute.test(foil)) issues.push(`${where}: 오답에 단정어 "${foil}"`);
  const mean = foils.reduce((sum, foil) => sum + len(foil), 0) / foils.length;
  if (len(correct) > mean * 1.3 + 3) issues.push(`${where}: 정답 선지가 오답 평균보다 지나치게 김(${len(correct)} 대 ${mean.toFixed(1)})`);
  stats.choices += 1;
  if (foils.every(foil => len(foil) < len(correct))) stats.longestCorrect += 1;
}

/**
 * @param form validateExamForm 모양의 시험지
 * @param standards 지문 id → 후보 성취기준 코드 배열
 * @param registry achievement_standards.json의 배열(없으면 코드 확인을 건너뛴다)
 */
export function auditExamForm(form, standards = {}, registry) {
  const issues = [], warnings = [], stats = { choices: 0, longestCorrect: 0, transferChoices: 0, transferLongestCorrect: 0, passages: [] };
  try { validateExamForm(structuredClone(form)); } catch (error) { return { issues: [error.message], warnings, stats }; }
  const spec = examFormSpec[form.grade], where = form.id;
  if (!new RegExp(`^g${form.grade}-0[1-9]$`).test(form.id)) issues.push(`${where}: id는 g${form.grade}-01 형식`);
  if (form.durationSec !== spec.minutes * 60) issues.push(`${where}: 시간은 ${spec.minutes}분`);
  if (form.passages.length !== spec.passages) issues.push(`${where}: 지문 묶음 ${spec.passages}개여야 함(현재 ${form.passages.length})`);
  const items = form.passages.flatMap(p => p.questions.map(item => ({ ...item, passage: p })));
  if (items.length !== spec.items) issues.push(`${where}: 문항 ${spec.items}개여야 함(현재 ${items.length})`);
  for (const [domain, count] of Object.entries(spec.domains)) {
    const found = items.filter(item => item.passage.domain === domain).length;
    if (found !== count) issues.push(`${where}: ${domain} 문항 ${count}개여야 함(현재 ${found})`);
  }
  if (!form.passages.some(isPoem)) issues.push(`${where}: 시 한 편 필요(문단 안에서 줄을 바꿔 적음)`);
  if (new Set(form.passages.map(p => p.goal)).size !== form.passages.length) issues.push(`${where}: 지문마다 서로 다른 목표`);

  for (const p of form.passages) {
    const at = `${where}.${p.id}`, body = p.paragraphs.map(row => row.text).join(' ');
    if (!Object.keys(spec.domains).includes(p.domain)) issues.push(`${at}: 영역은 독서·문학·언어·매체 중 하나`);
    if (authorSpeak.test(body) || authorSpeak.test(p.title) || (p.table && authorSpeak.test(p.table.caption))) issues.push(`${at}: 본문·제목·표 제목에 시험·집필 지칭`);
    if (/[가-힣]\d/.test(body.replace(/초\d/g, ''))) warnings.push(`${at}: 한글 뒤에 숫자가 붙은 곳(띄어쓰기 확인)`);
    if (isPoem(p)) {
      const lines = p.paragraphs.flatMap(row => row.text.split('\n')).length, [lo, hi] = poemLines[form.grade];
      stats.passages.push({ id: p.id, domain: p.domain, lines });
      if (lines < lo || lines > hi) issues.push(`${at}: 시 ${lines}행(범위 ${lo}~${hi})`);
    } else {
      const chars = passageChars(p), [lo, hi] = proseRange[p.domain]?.[form.grade] ?? [0, Infinity];
      stats.passages.push({ id: p.id, domain: p.domain, chars });
      if (chars < lo || chars > hi) issues.push(`${at}: 본문 ${chars}자(범위 ${lo}~${hi})`);
    }
    const codes = standards[p.id];
    if (!Array.isArray(codes) || !codes.length) issues.push(`${at}: 후보 성취기준 코드 필요`);
    else if (registry) for (const code of codes) {
      const row = registry.find(standard => standard.id === code);
      if (!row) issues.push(`${at}: 성취기준 ${code}가 원장에 없음`);
      else {
        if (!row.gradeBand.includes(form.grade)) issues.push(`${at}: 성취기준 ${code}의 학년군이 ${form.grade}학년과 다름`);
        for (const kw of row.excludedKeywords || []) {
          if (body.includes(kw)) issues.push(`${at}: 성취기준 ${code} 배제 내용 '${kw}' 포함`);
        }
      }
    }
    // 같은 지문 문항 간 발문·정답 단서 노출 경고
    for (const q of p.questions) {
      const key = q.options[q.answer].trim().replace(/[.?!]$/, '');
      if (len(key) >= 12) {
        for (const other of p.questions) {
          if (other.id !== q.id && (other.prompt.includes(key) || (other.scenario || '').includes(key))) {
            warnings.push(`${where}.q${other.number}: 발문·보기에 q${q.number} 정답 문자열 포함`);
          }
        }
      }
    }
  }

  for (const item of items) {
    const at = `${where}.q${item.number}`;
    if (item.options.length !== spec.options) issues.push(`${at}: 선지는 ${spec.options}개여야 함(현재 ${item.options.length})`);
    if (!examSkills.includes(item.skill)) issues.push(`${at}: 기능은 ${examSkills.join('·')} 중 하나`);
    if (/문항|출제|집필/.test(item.prompt)) issues.push(`${at}: 발문에 시험·집필 지칭`);
    if (negativePrompt.test(item.prompt)) (form.grade <= 4 ? issues : warnings).push(`${at}: 부정 발문 "${item.prompt}"`);
    if (item.reasons.some(reason => len(reason) < 8)) issues.push(`${at}: 선지 해설은 8자 이상`);
    if (len(item.explanation) < 12) issues.push(`${at}: 풀이 해설은 12자 이상`);
    if (item.passage.paragraphs.length >= 3 && item.evidence.length >= item.passage.paragraphs.length) warnings.push(`${at}: 모든 문단이 근거`);
    choiceRules(item, at, issues, stats);
  }
  stats.answers = answerPattern(items.map(item => item.answer), spec.options, where, issues);
  if (stats.longestCorrect / stats.choices > 0.35) issues.push(`${where}: 정답이 혼자 가장 긴 선지 ${stats.longestCorrect}/${stats.choices}(35% 이하)`);
  const prompts = items.reduce((map, item) => map.set(item.prompt, (map.get(item.prompt) || 0) + 1), new Map());
  for (const [prompt, count] of prompts) if (count > 2) issues.push(`${where}: 같은 발문 ${count}번 "${prompt}"`);
  const skills = items.reduce((map, item) => map.set(item.skill, (map.get(item.skill) || 0) + 1), new Map());
  stats.skills = Object.fromEntries(skills);
  if (skills.size < (form.grade <= 2 ? 3 : 4)) issues.push(`${where}: 기능이 ${skills.size}종뿐(${form.grade <= 2 ? 3 : 4}종 이상)`);
  if (Math.max(...skills.values()) / items.length > 0.45) issues.push(`${where}: 한 기능이 문항의 45%를 넘음`);
  if (form.grade >= 3 && items.filter(item => item.scenario).length < 2) issues.push(`${where}: 보기(scenario)를 쓴 문항 2개 이상`);

  const transferStats = { choices: 0, longestCorrect: 0 };
  form.transfers.forEach((t, i) => {
    const at = `${where}.transfer${i + 1}`;
    if (t.options.length !== 3) issues.push(`${at}: 새 글 확인 선지는 3개`);
    if (authorSpeak.test(t.text) || (t.table && authorSpeak.test(t.table.caption))) issues.push(`${at}: 본문·표 제목에 시험·집필 지칭`);
    if (poemSlash.test(t.text)) issues.push(`${at}: 시·줄바꿈 글을 ' / '로 이어 적음(줄바꿈 사용)`);
    if (len(t.explanation) < 12) issues.push(`${at}: 해설은 12자 이상`);
    const [lo, hi] = [40, { 1: 200, 2: 260, 3: 320, 4: 380, 5: 450, 6: 450 }[form.grade]];
    if (len(t.text) < lo || len(t.text) > hi) issues.push(`${at}: 본문 ${len(t.text)}자(범위 ${lo}~${hi})`);
    choiceRules(t, at, issues, transferStats);
  });
  stats.transferChoices = transferStats.choices;
  stats.transferLongestCorrect = transferStats.longestCorrect;
  if (transferStats.choices && transferStats.longestCorrect / transferStats.choices > 0.35) {
    issues.push(`${where}: 새 글 확인 정답이 혼자 가장 긴 선지 ${transferStats.longestCorrect}/${transferStats.choices}(35% 이하)`);
  }
  const transferAnswers = form.transfers.map(t => t.answer);
  if (new Set(transferAnswers).size < 3) issues.push(`${where}: 새 글 확인의 정답 위치가 세 자리 모두에 있어야 함(${transferAnswers.map(a => a + 1).join('')})`);
  return { issues, warnings, stats };
}

/** 회차끼리, 그리고 초5 1회와 글 계열이나 원문이 겹치지 않는지 본다. */
export const independentForms = forms => hasIndependentExamSources(forms);
