// 문항별 머문 시간(2026-12-16 계획 4-6). 파일럿과 같은 방식: 화면이 앞에 있고 창에 초점이 있을 때 브라우저가
// 5초마다 알리고, 서버가 앞선 알림과의 간격을 더한다. 간격이 15초를 넘으면 더하지 않으므로 창을 떠난 시간과
// 긴 연결 중단은 들어가지 않는다. 한 화면(lease)만 시간을 쌓는다. 읽기 속도나 집중력이라고 부르지 않는다.
export const activeTimePolicy = { version: 'active-time-1', heartbeatGapMs: 15000 };
const uuid = v => typeof v === 'string' && /^[0-9a-f-]{36}$/i.test(v);

/** 알림 한 번을 기록에 반영한다. record.timing = { times: { [itemKey]: ms }, pulse }. 잘못된 요청은 null. */
export function applyPulse(record, { itemKey, lease, active }, at) {
  if (!uuid(lease) || typeof active !== 'boolean' || typeof itemKey !== 'string') return null;
  const t = record.timing ||= { times: {}, pulse: null };
  const last = t.pulse, gap = last ? at - last.at : null;
  if (last && last.lease !== lease && gap < activeTimePolicy.heartbeatGapMs) return { times: t.times, leaseBusy: true };
  if (last?.lease === lease && last.active && gap >= 0 && gap <= activeTimePolicy.heartbeatGapMs) t.times[last.itemKey] = (t.times[last.itemKey] || 0) + gap;
  t.pulse = { lease, itemKey, active, at };
  return { times: t.times };
}

/** 가운데값. 값이 없으면 null. */
export function median(values) {
  const v = values.filter(x => Number.isFinite(x)).sort((a, b) => a - b);
  if (!v.length) return null;
  const m = Math.floor(v.length / 2);
  return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2;
}
