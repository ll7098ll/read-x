// 걸음별 기록(계획: docs/THINKING_PROCESS_REDESIGN_PLAN_2026-12-18.md 5절).
// 한 질문에 남은 제출·스스로 점검·교사 검토를 생각의 네 걸음으로 읽는다.
// 교사·학부모·학생 화면과 서버의 리포트가 이 모듈 하나로 읽으므로, 같은 기록은 어디서나 같은 칸에 놓인다.
//
// 말할 수 있는 것은 '했다 / 도움 받아 했다 / 아직'까지다. 앞의 세 걸음은 잘했는지를 말하지 않는다.
//   단서 찾기 = 풀이에 필요한 근거 문단을 골랐는가(선생님이 짚어 준 문단이면 도움 받아 함)
//   관계 연결 = '왜 여기인가요?' 한 줄이나 연결 표시(→)를 남겼는가 (있음/없음만)
//   조건 확인 = 제출 뒤 스스로 점검의 두 물음에 답했는가, '아직'이라고 답한 뒤 고쳐 냈는가
//   자기 설명 = 교사가 설명을 확인했는가(확인함 / 한 번 더 / 검토 전)
// '도움 없이'는 그 걸음을 처음 해낸 제출이 도움 없이 낸 제출(support: independent)일 때만이다.
// 같이 해보기의 질문, 쉬운 글 수준, 힌트·풀이를 본 뒤, 고쳐 낸 제출은 모두 '도움 받아'로 남는다(제출에 이미 적힌 값 그대로).
// 표시 개수·메모 길이·걸린 시간은 읽지 않는다.
import { moveOrder } from './thinking-process.mjs';
import { selfCheckState } from './guided-practice.mjs';
import { validRubric } from './report-metrics.mjs';
import { modelHasEcho, modelEchoDone } from './thinking-model.mjs';

export const moveStates = ['alone', 'helped', 'none'];
export const moveStateLabels = { alone: '도움 없이', helped: '도움 받아', none: '아직' };

/** 걸음마다 무엇을 보고 '했다'고 적는지. 화면이 칸 아래에 그대로 보여 준다. */
export const moveEvidenceWords = {
  notice: '풀이에 필요한 문단을 골랐어요',
  connect: '‘왜 여기인가요?’ 한 줄이나 연결 표시를 남겼어요',
  judge: '낸 뒤에 스스로 점검했어요',
  express: '선생님이 설명을 확인했어요'
};

const said = value => typeof value === 'string' && value.trim().length > 0;
const how = submission => (submission.support === 'independent' ? 'alone' : 'helped');

/**
 * 한 질문의 걸음별 기록. 제출이 없으면 null(센 질문에 넣지 않는다).
 * submissions: 낸 순서의 제출. selfChecks: { [제출 id]: { covers, faithful } }. review: 그 질문의 교사 검토({ outcome, rubric? }).
 */
export function moveRecord({ submissions, selfChecks, review } = {}) {
  const subs = Array.isArray(submissions) ? submissions.filter(s => s && typeof s === 'object') : [];
  if (!subs.length) return null;
  const checks = selfChecks && typeof selfChecks === 'object' ? selfChecks : {};
  const first = test => { const found = subs.find(test); return found ? how(found) : 'none'; };
  const found = subs.find(s => s.evidenceGiven === true || s.evidenceMatch === true);
  const outcome = review?.outcome === 'success' ? 'confirmed' : review?.outcome === 'needs_support' ? 'again' : 'pending';
  return {
    notice: { state: !found ? 'none' : found.evidenceGiven === true ? 'helped' : how(found), given: subs.some(s => s.evidenceGiven === true) },
    connect: { state: first(s => Object.values(s.why || {}).some(said) || (Array.isArray(s.annotations) && s.annotations.some(a => a?.kind === 'link'))) },
    judge: { state: first(s => selfCheckState(checks[s.id]).done), revised: subs.some((s, i) => i < subs.length - 1 && selfCheckState(checks[s.id]).notyet) },
    express: { state: outcome === 'confirmed' ? how(subs[subs.length - 1]) : 'none', review: outcome, ...(validRubric(review?.rubric) ? { rubric: [...review.rubric] } : {}) }
  };
}

/**
 * 질문 여러 개의 기록을 네 칸으로 모은다. 칸마다: 도움 없이 한 질문, 도움 받아 한 질문, 아직인 질문, 센 질문(total).
 * 조건 확인에는 '스스로 점검 뒤 고쳐 씀'(revised), 자기 설명에는 검토 전(pending)·한 번 더(again)의 수가 붙는다.
 */
export function moveSummary(records) {
  const rows = (records || []).filter(Boolean);
  return moveOrder.map(move => {
    const count = state => rows.filter(r => r[move].state === state).length;
    return { move, alone: count('alone'), helped: count('helped'), none: count('none'), total: rows.length,
      ...(move === 'judge' ? { revised: rows.filter(r => r.judge.revised).length } : {}),
      ...(move === 'express' ? { pending: rows.filter(r => r.express.review === 'pending').length, again: rows.filter(r => r.express.review === 'again').length } : {}) };
  });
}

/** 학부모에게 가는 네 칸: 도움 없이 한 걸음과 도움 받아 한 걸음의 수만. '아직'과 검토 상태는 보내지 않는다. */
export const moveSummaryForParent = summary => summary.map(({ move, alone, helped }) => ({ move, alone, helped }));

/** 걸음 하나를 한 번이라도 해 본 질문이 있는지(빈 칸 안내에 쓴다). */
export const moveSummaryEmpty = summary => !summary?.some(cell => cell.alone || cell.helped || cell.total);

/**
 * 시범 참여 기록(점수가 아니다). model: thinkingModel()이 돌려준 시범, run: 수업 진행 기록.
 * seen: 시범을 끝까지 넘겼는지. predicted/predictTotal: 예상하기에 답한 장 수. echoed: 따라 하기를 했는지(없는 수업은 null). reviews: 다시 본 횟수.
 */
export function modelParticipation(run, model, grade) {
  const log = run?.modelLog || {};
  const asked = (model?.steps || []).map((step, i) => (step?.predict ? i : -1)).filter(i => i >= 0);
  return {
    seen: !!run && run.phase !== 'model',
    predicted: asked.filter(i => Number.isInteger(log.predict?.[i])).length, predictTotal: asked.length,
    echoed: model && modelHasEcho(model, grade) ? modelEchoDone(log) : null,
    reviews: Math.max(0, Math.trunc(Number(log.reviews) || 0))
  };
}

/** 숫자 사전에 새로 넣은 둘(계획 5절). 시범 다시 봄: 다시 연 횟수. 스스로 점검 뒤 고쳐 씀: '아직' 뒤에 고쳐 낸 질문 수. */
export const processCounts = ({ runs = [], records = [] } = {}) => ({
  modelReview: runs.reduce((n, run) => n + Math.max(0, Math.trunc(Number(run?.modelLog?.reviews) || 0)), 0),
  revisedAfterSelfCheck: records.filter(r => r?.judge.revised).length
});
