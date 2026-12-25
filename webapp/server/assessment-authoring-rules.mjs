// 2026-12-10 개정 진단(g16-placement-5)·성취 확인(g16-course-4) 원고의 차단 검사.
// 겉 규격(선지 수·정답 인덱스)만이 아니라 글 분량, 교과 개념 소재, 정답 위치 순환,
// 오답의 단정어, 정답만 긴 선지, 시험·집필 지칭을 함께 센다.
import { courseOrder, lessonIdOf } from '../shared/learning-config.mjs';

export const authoredChoiceCount = { 1: 3, 2: 3, 3: 4, 4: 4, 5: 5, 6: 5 };
// 성취 확인 문단 글: 하한은 1~3학년이 도움글 하한, 4~6학년은 한 문항 과제(약 10분)에 맞춰 낮춘 값. 상한은 도움글 상한.
export const checkPassageRange = { 1: [150, 250], 2: [250, 400], 3: [400, 600], 4: [500, 800], 5: [600, 1000], 6: [700, 1200] };
export const minLongChecksPerCourse = 5;
// 진단은 한 번에 5~7편을 읽으므로 성취 확인보다 짧게 둔다.
export const diagnosticPassageRange = { 1: [60, 200], 2: [120, 320], 3: [220, 480], 4: [280, 560], 5: [330, 650], 6: [380, 750] };
export const diagnosticSkills = { 1: ['words', 'evidence', 'connect'], 2: ['words', 'evidence', 'connect'], 3: ['words', 'evidence', 'connect', 'interpret'], 4: ['words', 'evidence', 'connect', 'interpret'], 5: courseOrder, 6: courseOrder };
const absolute = /반드시|언제나|항상|절대|무조건|전혀|틀림없이|100%|어떤 경우에도|영원히|모든|모두|아무|(?:^|[\s‘“'"])늘(?=\s+(?!(?:것|수|때|줄|지|만큼|거|게|뿐|텐데)))/;
const authorSpeak = /새 보기|문항|보기에서|가상 기록|집필|출제|정답/;
const vaguePrompt = /^두 가지 이상의 정보와 근거를 연결해 설명해 주세요\.?$/;
export const charCount = paragraphs => Array.from(paragraphs.join(' ')).length;

function cyclic(answers, n) {
  const found = [];
  for (let i = 0; i + 2 < answers.length; i++) if (answers[i] === answers[i + 1] && answers[i] === answers[i + 2]) found.push(`${i}~${i + 2}번이 모두 ${answers[i] + 1}번`);
  for (let i = 0; i + 3 < answers.length; i++) for (const step of [1, n - 1]) {
    if ([1, 2, 3].every(k => answers[i + k] === (answers[i] + step * k) % n)) found.push(`${i}~${i + 3}번이 차례로 순환`);
  }
  return found;
}
const spread = (answers, n) => { const c = Array.from({ length: n }, (_, i) => answers.filter(a => a === i).length); return { counts: c, gap: Math.max(...c) - Math.min(...c) }; };
const isLongest = q => {
  const len = s => Array.from(s).length, correct = len(q.options[q.answer]);
  return q.options.every((o, i) => i === q.answer || len(o) < correct);
};

function checkQuestion(q, where, grade, paragraphs, issues, stats) {
  const n = authoredChoiceCount[grade];
  if (!q || typeof q.prompt !== 'string' || q.prompt.length < 5) { issues.push(`${where}: 발문 없음`); return; }
  if (!Array.isArray(q.options) || q.options.length !== n) issues.push(`${where}: 선지는 ${n}개여야 함(현재 ${q.options?.length})`);
  if (new Set(q.options).size !== q.options?.length) issues.push(`${where}: 같은 선지가 있음`);
  if (!Number.isInteger(q.answer) || q.answer < 0 || q.answer >= (q.options?.length || 0)) { issues.push(`${where}: answer 인덱스 오류`); return; }
  if (!Array.isArray(q.evidence) || !q.evidence.length || q.evidence.some(i => !Number.isInteger(i) || !paragraphs[i])) issues.push(`${where}: evidence 문단 번호 오류`);
  if (typeof q.explanation !== 'string' || q.explanation.length < 12) issues.push(`${where}: explanation(정답 해설) 12자 이상`);
  if (!Array.isArray(q.reasons) || q.reasons.length !== q.options.length || q.reasons.some((r, i) => i !== q.answer && (typeof r !== 'string' || r.length < 8))) issues.push(`${where}: reasons는 선지마다 하나(오답은 8자 이상, 정답 자리는 null)`);
  const correct = q.options[q.answer], foils = q.options.filter((_, i) => i !== q.answer);
  for (const f of foils) if (absolute.test(f)) issues.push(`${where}: 오답에 단정어 "${f}"`);
  const len = s => Array.from(s).length, mean = foils.reduce((s, f) => s + len(f), 0) / foils.length;
  if (len(correct) > mean * 1.3 + 3) issues.push(`${where}: 정답 선지가 오답 평균보다 지나치게 김(${len(correct)} 대 ${mean.toFixed(1)})`);
  stats.mc++; if (foils.every(f => len(f) < len(correct))) stats.longestCorrect++;
  if (/문항|출제|집필/.test(q.prompt)) issues.push(`${where}: 발문에 시험·집필 지칭`);
  stats.prompts.push(q.prompt);
}

export function auditAuthoredGrade(data, grade, { standards = [], courseGoals = {} } = {}) {
  const issues = [], warnings = [], stats = { mc: 0, longestCorrect: 0, prompts: [], checkChars: [], diagnosticChars: [] };
  const n = authoredChoiceCount[grade];
  if (!data || data.grade !== grade) return { issues: [`grade 필드가 ${grade}가 아님`], warnings, stats };
  const d = data.diagnostic || {}, perPassage = grade <= 2 ? 3 : 4, commonPassages = grade <= 2 ? 2 : 3;
  const ids = new Set();
  const passages = phase => (Array.isArray(d[phase]) ? d[phase] : []);
  for (const [phase, count] of [['common', commonPassages], ['support', 2], ['extend', 2]]) {
    if (passages(phase).length !== count) issues.push(`diagnostic.${phase}: 글 ${count}편이어야 함`);
    for (const p of passages(phase)) {
      const where = `diagnostic.${phase}.${p.id}`;
      if (!new RegExp(`^g${grade}-d5-[a-z0-9-]+$`).test(p.id || '')) issues.push(`${where}: id는 g${grade}-d5-영문소문자 형식`);
      if (ids.has(p.id)) issues.push(`${where}: id 중복`); ids.add(p.id);
      if (!p.title || !Array.isArray(p.paragraphs) || !p.paragraphs.length || p.paragraphs.some(x => typeof x !== 'string' || !x.trim())) { issues.push(`${where}: 제목·문단 오류`); continue; }
      if (authorSpeak.test(p.paragraphs.join(' '))) issues.push(`${where}: 본문에 시험·집필 지칭`);
      const chars = charCount(p.paragraphs), [lo, hi] = diagnosticPassageRange[grade]; stats.diagnosticChars.push(chars);
      if (chars < lo || chars > hi) issues.push(`${where}: 진단 글 ${chars}자(범위 ${lo}~${hi})`);
      if (!Array.isArray(p.questions) || p.questions.length !== perPassage) { issues.push(`${where}: 문항 ${perPassage}개여야 함`); continue; }
      p.questions.forEach((q, i) => { checkQuestion(q, `${where}.q${i}`, grade, p.paragraphs, issues, stats); if (!diagnosticSkills[grade].includes(q.skill)) issues.push(`${where}.q${i}: skill ${q.skill}은 ${grade}학년 진단에 쓰지 않음`); });
      if (grade <= 4) { const s = p.questions.map(q => q.skill).sort().join(); if (s !== [...diagnosticSkills[grade]].sort().join()) issues.push(`${where}: 글마다 ${diagnosticSkills[grade].join('·')}를 하나씩`); }
      if (!p.subject && phase === 'common') warnings.push(`${where}: subject(교과) 표시 없음`);
    }
  }
  if (grade >= 5) {
    const counts = Object.fromEntries(courseOrder.map(s => [s, passages('common').flatMap(p => p.questions || []).filter(q => q.skill === s).length]));
    if (Object.values(counts).some(c => c !== 2)) issues.push(`diagnostic.common: 여섯 기능을 2문항씩(${JSON.stringify(counts)})`);
  }
  const phaseQs = phase => passages(phase).flatMap(p => p.questions || []);
  const answers = phase => phaseQs(phase).map(q => q.answer);
  for (const [label, seq, qs] of [
    ['공통', answers('common'), phaseQs('common')],
    ['공통+지원', [...answers('common'), ...answers('support')], [...phaseQs('common'), ...phaseQs('support')]],
    ['공통+확장', [...answers('common'), ...answers('extend')], [...phaseQs('common'), ...phaseQs('extend')]]
  ]) {
    const s = spread(seq, n); if (s.gap > 1) issues.push(`진단 ${label}: 정답 위치 분포 ${s.counts.join('/')}(차이 1 이하)`);
    for (const c of cyclic(seq, n)) issues.push(`진단 ${label}: 정답 번호 ${c}`);
    if (label !== '공통' && qs.length) {
      const lc = qs.filter(q => Array.isArray(q.options) && q.options.length === n && isLongest(q)).length;
      if (lc / qs.length > 0.35) issues.push(`진단 ${label}: 정답이 혼자 가장 긴 선지 ${lc}/${qs.length}(35% 이하)`);
    }
  }
  const ex = d.explain || {};
  for (const b of ['support', 'extend']) {
    if (!Array.isArray(ex[b]) || ex[b].length !== 2) { issues.push(`diagnostic.explain.${b}: 2개`); continue; }
    ex[b].forEach((e, i) => {
      if (typeof e.prompt !== 'string' || e.prompt.length < 15 || vaguePrompt.test(e.prompt)) issues.push(`explain.${b}.${i}: 무엇을 설명할지 밝힌 발문`);
      if (typeof e.sample !== 'string' || e.sample.length < 6) issues.push(`explain.${b}.${i}: sample(예시 답) 필요`);
      if (typeof e.explanation !== 'string' || e.explanation.length < 12) issues.push(`explain.${b}.${i}: explanation(채점 요점) 12자 이상`);
      const targetPassage = passages(b)[i];
      if (targetPassage && typeof e.prompt === 'string') {
        for (const q of targetPassage.questions || []) {
          const ansText = (q.options?.[q.answer] || '').trim().replace(/[.?!]$/, '');
          if (Array.from(ansText).length >= 12 && e.prompt.includes(ansText)) {
            issues.push(`explain.${b}.${i}: 발문에 직전 선택형 정답 '${ansText}' 직접 노출`);
          }
        }
      }
    });
  }
  // 성취 확인
  const all = [], checkStats = { mc: 0, longestCorrect: 0, prompts: [] };
  for (const course of courseOrder) {
    const rows = data.checks?.[course];
    if (!Array.isArray(rows) || rows.length !== 8) { issues.push(`checks.${course}: 8개여야 함`); continue; }
    let long = 0;
    rows.forEach((c, i) => {
      const where = `checks.${course}.${i}`;
      if (!c.title || !Array.isArray(c.paragraphs) || !c.paragraphs.length || c.paragraphs.some(x => typeof x !== 'string' || !x.trim())) { issues.push(`${where}: 제목·문단 오류`); return; }
      const joined = c.paragraphs.join(' ');
      if (authorSpeak.test(joined)) issues.push(`${where}: 본문에 시험·집필 지칭`);
      const chars = charCount(c.paragraphs), [lo, hi] = checkPassageRange[grade]; stats.checkChars.push(chars);
      if (chars > hi) issues.push(`${where}: ${chars}자로 상한 ${hi}자 초과`);
      const isLong = chars >= lo && c.paragraphs.length >= 2;
      if (isLong) {
        long++;
        if (!c.subject || !c.concept) issues.push(`${where}: 문단 글에는 subject·concept(교과 개념) 필요`);
        const st = standards.find(s => s.id === c.standard);
        if (!st) issues.push(`${where}: standard(성취기준 코드)가 원장에 없음: ${c.standard}`);
        else {
          if (!st.gradeBand.includes(grade)) issues.push(`${where}: 성취기준 ${c.standard}의 학년군 ${st.gradeBand.join('~')}이 ${grade}학년과 다름`);
          for (const kw of st.excludedKeywords || []) {
            if (joined.includes(kw) || (c.prompt || '').includes(kw)) issues.push(`${where}: 성취기준 ${c.standard} 배제 내용 '${kw}' 포함`);
          }
        }
      }
      const goals = courseGoals[course] || [];
      if (goals.length && !goals.includes(c.goal)) issues.push(`${where}: goal ${c.goal}은 이 코스 수업 목표(${goals.join(', ')})가 아님`);
      const before = stats.longestCorrect;
      checkQuestion(c, where, grade, c.paragraphs, issues, stats);
      checkStats.mc++; if (stats.longestCorrect > before) checkStats.longestCorrect++;
      if (c.paragraphs.length >= 3 && Array.isArray(c.evidence) && c.evidence.length === c.paragraphs.length) warnings.push(`${where}: 모든 문단이 필수 근거`);
    });
    if (long < minLongChecksPerCourse) issues.push(`checks.${course}: 문단 글(${checkPassageRange[grade][0]}자 이상·2문단 이상) ${long}개, ${minLongChecksPerCourse}개 이상 필요`);
    const seq = rows.map(r => r.answer), s = spread(seq, n);
    if (Math.max(...s.counts) > 3) issues.push(`checks.${course}: 한 정답 번호가 ${Math.max(...s.counts)}번(3번 이하)`);
    for (const c of cyclic(seq, n)) issues.push(`checks.${course}: 정답 번호 ${c}`);
    all.push(...seq);
  }
  const s = spread(all, n); if (all.length === 48 && s.gap > 4) issues.push(`checks 전체: 정답 위치 분포 ${s.counts.join('/')}(차이 4 이하)`);
  if (checkStats.mc && checkStats.longestCorrect / checkStats.mc > 0.35) issues.push(`성취 확인: 정답이 혼자 가장 긴 선지 ${checkStats.longestCorrect}/${checkStats.mc}(35% 이하)`);
  if (stats.mc && stats.longestCorrect / stats.mc > 0.35) issues.push(`정답이 혼자 가장 긴 선지 ${stats.longestCorrect}/${stats.mc}(35% 이하)`);
  const repeated = Object.entries(stats.prompts.reduce((m, p) => (m[p] = (m[p] || 0) + 1, m), {})).filter(([, c]) => c > 2);
  for (const [p, c] of repeated) issues.push(`같은 발문 ${c}번: ${p}`);
  return { issues, warnings, stats: { mc: stats.mc, longestCorrect: stats.longestCorrect, checkChars: stats.checkChars, diagnosticChars: stats.diagnosticChars } };
}

export function courseGoalsFor(grade, lessons, courseLessonIds) {
  return Object.fromEntries(courseOrder.map((course, i) => [course, [...new Set(courseLessonIds[grade].slice(i * 3, i * 3 + 3).flatMap(id => lessons.find(l => l.id === lessonIdOf(id))?.goalIds || []).map(g => g.replace(/^G\d-EXP-/, '')))]]));
}

// 진단 g16-placement-6 추가 문항 검사. 5·6학년 분기 글마다 2문항, 끝났을 때 여섯 기능이 4문항씩,
// 정답 위치 분포(차이 1 이하)와 순환 없음은 추가 문항을 넣은 순서 그대로 다시 센다. 1~4학년은 추가하지 않는다.
export function auditDiagnosticAdditions(data, grade, additions) {
  const issues = [], stats = { mc: 0, longestCorrect: 0, prompts: [] }, n = authoredChoiceCount[grade], d = data?.diagnostic || {};
  const branchIds = new Set([...(d.support || []), ...(d.extend || [])].map(p => p.id));
  for (const id of Object.keys(additions)) if (id.startsWith(`g${grade}-`) && !branchIds.has(id)) issues.push(`추가 문항 ${id}: ${grade}학년 분기 글이 아님`);
  const added = p => additions[p.id] || [];
  if (grade <= 4) { for (const p of [...(d.common || []), ...(d.support || []), ...(d.extend || [])]) if (added(p).length) issues.push(`추가 문항 ${p.id}: ${grade}학년은 추가하지 않음`); return { issues, stats }; }
  for (const p of d.common || []) if (added(p).length) issues.push(`추가 문항 ${p.id}: 공통 글에는 더하지 않음`);
  for (const branch of ['support', 'extend']) {
    const passages = d[branch] || [];
    for (const p of passages) {
      if (added(p).length !== 2) issues.push(`추가 문항 ${p.id}: 2문항이어야 함(현재 ${added(p).length})`);
      added(p).forEach((q, i) => { checkQuestion(q, `추가 ${p.id}.a${i}`, grade, p.paragraphs, issues, stats); if (!diagnosticSkills[grade].includes(q.skill)) issues.push(`추가 ${p.id}.a${i}: skill ${q.skill}`); });
      const prompts = new Set(p.questions.map(q => q.prompt)); for (const q of added(p)) if (prompts.has(q.prompt)) issues.push(`추가 ${p.id}: 기존 문항과 같은 발문`);
    }
    const all = [...(d.common || []).flatMap(p => p.questions), ...passages.flatMap(p => [...p.questions, ...added(p)])];
    const counts = Object.fromEntries(courseOrder.map(s => [s, all.filter(q => q.skill === s).length]));
    if (Object.values(counts).some(c => c !== 4)) issues.push(`판본 6 ${branch}: 여섯 기능이 4문항씩이어야 함(${JSON.stringify(counts)})`);
    const seq = all.map(q => q.answer), s = spread(seq, n);
    if (s.gap > 1) issues.push(`판본 6 ${branch}: 정답 위치 분포 ${s.counts.join('/')}(차이 1 이하)`);
    for (const c of cyclic(seq, n)) issues.push(`판본 6 ${branch}: 정답 번호 ${c}`);
  }
  if (stats.mc && stats.longestCorrect / stats.mc > 0.35) issues.push(`추가 문항: 정답이 혼자 가장 긴 선지 ${stats.longestCorrect}/${stats.mc}(35% 이하)`);
  return { issues, stats };
}
