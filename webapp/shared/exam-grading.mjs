import {allItems} from './g5-01.mjs';

const fail = (status, message) => { throw Object.assign(Error(message), {status}); };
const pct = (n, d) => d ? Math.round(n / d * 1000) / 10 : null;

export function gradingState(revisions = []) {
  const overrides = new Map();
  for (const revision of revisions) {
    for (const change of revision.changes) {
      if (change.kind === 'original') overrides.delete(change.questionId);
      else overrides.set(change.questionId, change);
    }
  }
  return {overrides, version:revisions.at(-1)?.version ?? 1};
}

export function examItemRules(form, grading = gradingState()) {
  return allItems(form).map(item => {
    const change = grading.overrides.get(item.id);
    return {
      item,
      excluded:change?.kind === 'void',
      accepted:change?.kind === 'answers' ? change.answers : change?.kind === 'void' ? [] : [item.answer],
      correction:change?.explanation ?? null
    };
  });
}

const outcome = (rule, choice) => {
  if (rule.excluded) return 'excluded';
  if (choice == null) return 'unanswered';
  return rule.accepted.includes(choice) ? 'correct' : 'wrong';
};

export function scoreAttempt(attempt, form, revisions = []) {
  const grading = gradingState(revisions);
  const rows = examItemRules(form, grading).map(rule => {
    const choice = attempt.answers[rule.item.id] ?? null;
    return {
      ...rule.item, choice, outcome:outcome(rule, choice),
      answer:rule.accepted[0] ?? null, acceptedAnswers:rule.accepted,
      ...(rule.correction ? {correction:rule.correction,reasons:[],evidence:[],explanation:rule.correction} : {})
    };
  });
  const valid = rows.filter(row => row.outcome !== 'excluded');
  const correct = valid.filter(row => row.outcome === 'correct').length;
  const summarize = key => [...new Set(valid.map(row => row[key]))].map(label => {
    const items = valid.filter(row => row[key] === label);
    const n = items.filter(row => row.outcome === 'correct').length;
    return {label,correct:n,total:items.length,percent:pct(n,items.length)};
  });
  const latest = revisions.at(-1);
  return {
    correct,total:valid.length,excluded:rows.length-valid.length,
    unanswered:valid.filter(row => row.outcome === 'unanswered').length,
    percent:pct(correct,valid.length),wrong:valid.filter(row => row.outcome === 'wrong').length,
    rows,domains:summarize('domain'),skills:summarize('skill'),goals:summarize('goal'),
    version:grading.version,correction:latest ? {at:latest.at,notice:latest.notice} : null,
    elapsedSec:Math.max(0, Math.round((attempt.submittedAt - attempt.startedAt) / 1000))
  };
}

export function planCorrection(assignment, body) {
  const revisions = assignment.gradingRevisions ?? [];
  const {overrides,version} = gradingState(revisions);
  if (body.version !== version) fail(409,'채점 버전이 바뀌었습니다. 최신 결과를 확인해 주세요.');
  const items = new Map(allItems(assignment.form).map(item => [item.id,item]));
  const notice = typeof body.notice === 'string' && body.notice.trim();
  const reference = typeof body.reference === 'string' && body.reference.trim();
  if (!notice || notice.length > 1000 || !reference || !/^[A-Za-z0-9][A-Za-z0-9._:/-]{2,99}$/.test(reference)) {
    fail(400,'변경 안내와 검토 문서 번호를 입력해 주세요.');
  }
  if (!Array.isArray(body.changes) || !body.changes.length || body.changes.length > items.size) {
    fail(400,'정정할 문항과 기준을 선택해 주세요.');
  }
  const ids = new Set();
  const changes = body.changes.map(change => {
    const item = change && items.get(change.questionId);
    if (!item || ids.has(item.id)) fail(400,'정정 문항의 번호와 중복을 확인해 주세요.');
    ids.add(item.id);
    if (change.kind === 'original') {
      if (!overrides.has(item.id)) fail(400,'현재 정정된 문항만 최초 기준으로 되돌릴 수 있습니다.');
      return {questionId:item.id,kind:'original'};
    }
    const explanation = typeof change.explanation === 'string' && change.explanation.trim();
    if (!explanation || explanation.length > 1800) fail(400,'문항별 변경 설명을 입력해 주세요.');
    let rule;
    if (change.kind === 'void') rule = {questionId:item.id,kind:'void',explanation};
    else if (change.kind === 'answers') {
      const {answers} = change;
      if (!Array.isArray(answers) || !answers.length || new Set(answers).size !== answers.length ||
        answers.some(answer => !Number.isInteger(answer) || answer < 0 || answer >= item.options.length)) {
        fail(400,'이 문항에서 인정할 보기를 선택해 주세요.');
      }
      const accepted = [...answers].sort((a,b)=>a-b);
      if (!overrides.has(item.id) && accepted.length === 1 && accepted[0] === item.answer) {
        fail(400,'기존 정답과 같은 경우 변경할 문항에서 제외해 주세요.');
      }
      rule = {questionId:item.id,kind:'answers',answers:accepted,explanation};
    } else fail(400,'정답 변경, 문항 무효 또는 최초 기준 복원을 선택해 주세요.');
    if (JSON.stringify(overrides.get(item.id)) === JSON.stringify(rule)) {
      fail(400,'이미 적용된 내용입니다. 변경할 문항만 선택해 주세요.');
    }
    return rule;
  }).sort((a,b)=>items.get(a.questionId).number-items.get(b.questionId).number);
  return {version:version+1,notice,reference,changes};
}

export function correctionImpact(assignment, correction, attempts) {
  const base = assignment.gradingRevisions ?? [];
  const before = examItemRules(assignment.form,gradingState(base));
  const after = examItemRules(assignment.form,gradingState([...base,correction]));
  const tally = (rules, attempt) => {
    const scored = rules.filter(rule => !rule.excluded);
    return pct(scored.filter(rule => outcome(rule,attempt.answers[rule.item.id]) === 'correct').length,scored.length);
  };
  const diffs = attempts.map(attempt => [tally(before,attempt),tally(after,attempt)]);
  return {
    submitted:attempts.length,
    percentChanged:diffs.filter(([a,b]) => a !== b).length,
    previouslyScored:before.filter(rule=>!rule.excluded).length,
    nextScored:after.filter(rule=>!rule.excluded).length
  };
}
