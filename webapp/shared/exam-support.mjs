export const supportPlan = record => ({extraMinutes:record?.extraMinutes ?? 0,readAloud:record?.readAloud === true});

export function examConditions(attempt) {
  const support=attempt?.examSupport;
  const plan=supportPlan(support);
  return {
    ...plan,
    timeLimitSec:support?.timeLimitSec ?? null,
    readingStatus:!support?'unrecorded':!plan.readAloud?'standard':support.readingDelivered===true?'provided':support.readingDelivered===false?'not_provided':'pending'
  };
}

export const conditionKey = condition => [condition.extraMinutes,condition.timeLimitSec??'legacy',condition.readingStatus].join('-');

export const readingSupportLabel = {
  unrecorded:'지문 읽기 지원 기록 없음',standard:'별도 읽기 승인 없음',pending:'지문 읽기 실시 미확인',provided:'지문 읽기 실시',not_provided:'지문 읽기 미실시'
};

export function examTimeLabel(seconds) {
  const minutes=Math.floor(seconds/60), remainder=seconds%60;
  return minutes ? `${minutes}분${remainder?` ${remainder}초`:''}` : `${remainder}초`;
}

export function examConditionLabel(condition) {
  const time=condition.timeLimitSec==null?'제공 시간 미기록':`제공 ${examTimeLabel(condition.timeLimitSec)}`;
  const extra=condition.extraMinutes?` · 승인 추가 ${condition.extraMinutes}분`:'';
  return `${time}${extra} · ${readingSupportLabel[condition.readingStatus]}`;
}
