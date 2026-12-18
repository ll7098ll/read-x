// 시범(선생님의 생각 소리 내기) 자료를 읽는 한 곳.
// 원고에는 두 틀이 함께 있다.
//   옛 틀: model: [{ paragraph, quote, kind, thought }] × 3
//   새 틀: model: { question, skill, strategy: { name, when }, steps: [{ move, thought, paragraph?, quote?, kind?, predict? }], slip? }
// 화면·서버·묶는 스크립트는 lesson.model을 직접 읽지 않고 thinkingModel()이 돌려주는 한 모양만 읽는다.
// 이미 배정되어 서버에 저장된 수업은 옛 틀 그대로 남으므로, 옛 틀 읽기는 원고를 다 고친 뒤에도 지우지 않는다.
// 계획: docs/THINKING_PROCESS_REDESIGN_PLAN_2026-12-18.md 4.2절. 내용 규칙 5개는 scripts/check_reading_lessons.py가 본다.
import { moveByMark, moveOrder } from './thinking-process.mjs';

/** 시범이 본문에 그릴 수 있는 표시. 학생 표시 도구의 '질문(?)'은 시범에 쓰지 않는다. */
export const modelMarkKinds = ['target', 'evidence', 'link', 'condition'];
/** 새 틀의 장 수. */
export const modelStepRange = [3, 4];
/** 흔한 잘못 읽기(slip)를 넣을 수 있는 가장 낮은 학년. */
export const modelSlipFromGrade = 3;
/** 시범 뒤 '따라 하기'(빈칸 한 줄 쓰기)를 여는 가장 낮은 학년. 1·2학년은 고르는 보기가 원고에 생긴 뒤에 연다. */
export const modelEchoFromGrade = 3;
/** 따라 하기에서 쓰는 한 줄의 길이 상한. */
export const modelEchoLimit = 200;
/** 다시 본 횟수의 상한(기록이 끝없이 커지지 않게). */
export const modelReviewLimit = 99;

const said = value => (typeof value === 'string' ? value.trim() : '');

/** 옛 틀·새 틀을 같은 모양으로 돌려준다. 옛 틀의 걸음은 표시 종류에서 가져온다. */
export function thinkingModel(model) {
  if (Array.isArray(model)) {
    return { frame: 'legacy', question: '', skill: '', strategy: null, slip: null,
      steps: model.map(step => ({ ...step, move: moveByMark[step.kind] || moveOrder[0] })) };
  }
  const source = model && typeof model === 'object' ? model : {};
  const strategy = source.strategy && typeof source.strategy === 'object'
    ? { name: said(source.strategy.name), when: said(source.strategy.when) } : null;
  const slip = source.slip && typeof source.slip === 'object'
    ? { thought: said(source.slip.thought), fix: said(source.slip.fix) } : null;
  return { frame: 'steps', question: said(source.question), skill: said(source.skill), strategy, slip,
    steps: Array.isArray(source.steps) ? source.steps : [] };
}

/** 따라 하기가 있는 시범인가. 새 틀이고, 본문 표시가 하나라도 있고, 3학년 이상일 때다. */
export const modelHasEcho = (model, grade) =>
  model.frame === 'steps' && grade >= modelEchoFromGrade && model.steps.some(step => said(step?.quote));

/** 시범의 화면 수. 장 수에 따라 하기 한 화면을 더한다. 진행 기록의 modelStep은 0부터 이 수보다 작다. */
export const modelViewCount = (model, grade) => model.steps.length + (modelHasEcho(model, grade) ? 1 : 0);

/** 따라 하기에서 고를 수 있는 말(시범이 본문에 표시한 인용, 겹치면 한 번만). */
export const modelEchoQuotes = model => [...new Set(model.steps.map(step => said(step?.quote)).filter(Boolean))];

/** 따라 하기를 마쳤는가(표시 하나를 고르고 한 줄을 썼는가). */
export const modelEchoDone = log => !!(log?.echo?.quote && said(log.echo.because));

/**
 * 시범 참여 기록을 다듬는다. 점수가 아니라 '했는지'만 남긴다.
 *   predict: { [장 번호]: 고른 보기 } — 처음 고른 것을 남기고 바꾸지 않는다.
 *   echo: { quote, because } — 고친 말로 바뀐다. 빈 값으로 지우지는 않는다.
 *   reviews: 질문을 풀다가 시범을 다시 본 횟수 — 줄어들지 않는다.
 * 돌려주는 값: { log, problem }. problem이 있으면 받지 않는다. 남길 것이 없으면 log는 undefined다.
 */
export function cleanModelLog(input, previous, model, grade) {
  const before = previous && typeof previous === 'object' ? previous : {};
  if (input === undefined || input === null) return { log: Object.keys(before).length ? before : undefined };
  if (typeof input !== 'object' || Array.isArray(input)) return { problem: '시범 기록의 꼴' };
  const log = {};

  const predict = {};
  let badGuess = false;
  model.steps.forEach((step, i) => {
    if (!step?.predict) return;
    const kept = before.predict?.[i], given = input.predict?.[i];
    const fits = value => Number.isInteger(value) && value >= 0 && value < step.predict.options.length;
    // 보낸 값은 쓰이지 않더라도 꼴을 본다. 처음 고른 것이 있으면 그것을 남긴다.
    if (given !== undefined && given !== null && !fits(given)) { badGuess = true; return; }
    const value = fits(kept) ? kept : given;
    if (value === undefined || value === null) return;
    predict[i] = value;
  });
  if (badGuess) return { problem: '예상하기의 보기 번호' };
  if (Object.keys(predict).length) log.predict = predict;

  if (modelHasEcho(model, grade)) {
    const echo = input.echo === undefined || input.echo === null ? before.echo : input.echo;
    if (echo !== undefined && echo !== null) {
      if (typeof echo !== 'object' || typeof echo.because !== 'string' || echo.because.length > modelEchoLimit) return { problem: '따라 하기의 한 줄' };
      const quote = said(echo.quote);
      if (quote && !modelEchoQuotes(model).includes(quote)) return { problem: '따라 하기에서 고른 표시' };
      const next = { quote, because: echo.because };
      // 이미 남긴 것을 빈 값으로 덮지 않는다.
      const kept = before.echo && !quote && !said(next.because) ? before.echo : next;
      if (kept.quote || said(kept.because)) log.echo = kept;
    }
  }

  const seen = Number.isInteger(before.reviews) ? before.reviews : 0;
  if (input.reviews !== undefined && input.reviews !== null && (!Number.isInteger(input.reviews) || input.reviews < 0)) return { problem: '시범을 다시 본 횟수' };
  const reviews = Math.min(modelReviewLimit, Math.max(seen, input.reviews || 0));
  if (reviews) log.reviews = reviews;

  return { log: Object.keys(log).length ? log : undefined };
}

/** 틀의 꼴만 본다(빠진 칸, 없는 문단, 본문에 없는 인용). 빈 배열이면 문제가 없다. */
export function modelProblems(lesson) {
  const problems = [];
  const core = lesson?.layers?.supported || [];
  const raw = lesson?.model;
  if (!Array.isArray(raw) && !(raw && typeof raw === 'object')) return ['시범이 없음'];
  const model = thinkingModel(raw);
  const anchored = step => core.find(p => p.id === step.paragraph)?.text.includes(step.quote || '\u0000');

  if (model.frame === 'legacy') {
    if (!model.steps.length) problems.push('시범 장이 없음');
    model.steps.forEach((step, i) => {
      if (!said(step.thought)) problems.push(`${i + 1}장 생각이 비어 있음`);
      if (!(step.kind in moveByMark)) problems.push(`${i + 1}장 표시 종류 오류`);
      if (!anchored(step)) problems.push(`${i + 1}장 인용이 해당 문단에 없음`);
    });
    return problems;
  }

  if (!model.question) problems.push('시범 질문(question) 없음');
  if (!model.skill) problems.push('시범 질문의 계단(skill) 없음');
  if (!model.strategy?.name || !model.strategy?.when) problems.push('읽는 방법의 이름(strategy.name)과 쓰는 때(strategy.when) 없음');
  if (model.steps.length < modelStepRange[0] || model.steps.length > modelStepRange[1]) problems.push(`시범 ${model.steps.length}장(${modelStepRange[0]}~${modelStepRange[1]}장이어야 함)`);
  model.steps.forEach((step, i) => {
    const at = `${i + 1}장`;
    if (!step || typeof step !== 'object') { problems.push(`${at} 꼴 오류`); return; }
    if (!moveOrder.includes(step.move)) problems.push(`${at} 걸음(move) 오류`);
    if (!said(step.thought)) problems.push(`${at} 생각이 비어 있음`);
    const marked = step.paragraph !== undefined || step.quote !== undefined || step.kind !== undefined;
    if (marked) {
      if (!modelMarkKinds.includes(step.kind)) problems.push(`${at} 표시 종류 오류`);
      if (!anchored(step)) problems.push(`${at} 인용이 해당 문단에 없음`);
    } else if (step.move !== 'express') problems.push(`${at} 본문 표시 없음(자기 설명 장만 생략할 수 있음)`);
    if (step.predict !== undefined) {
      const { ask, options, answer } = step.predict || {};
      if (!said(ask) || !Array.isArray(options) || options.length < 2 || options.some(o => !said(o)) || !Number.isInteger(answer) || answer < 0 || answer >= options.length) problems.push(`${at} 예상하기(predict) 꼴 오류`);
    }
  });
  if (raw.slip !== undefined) {
    if (!model.slip?.thought || !model.slip?.fix) problems.push('흔한 잘못 읽기(slip)의 생각과 고치는 말 없음');
    if (lesson.grade < modelSlipFromGrade) problems.push(`흔한 잘못 읽기(slip)는 ${modelSlipFromGrade}학년부터`);
  }
  return problems;
}
