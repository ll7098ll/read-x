import { EXPECTED_ACCOUNT_HEADER } from './http-response.mjs';

const accountQueryKeys = new Map([
  ['/tuition', new Set(['period', 'expired', 'before'])],
  ['/tuition/guardian', new Set(['before'])],
  ['/tuition/settlement', new Set(['job', 'offset'])],
  ['/privacy/sms/review', new Set(['after'])],
]);
const assignmentQuery = /^assignment=[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const notificationQuery = /^before=[0-9a-f]{64}$/;
const queryParameter = /^[a-z]+=(?:[a-z0-9_.~+-]|%[a-f0-9]{2})+$/i;

function validRequestPath(path, body) {
  if (typeof path !== 'string') return false;
  const separator = path.indexOf('?');
  const pathname = separator < 0 ? path : path.slice(0, separator);
  if (!/^\/[a-z0-9/:_-]+$/i.test(pathname)) return false;
  if (separator < 0) return true;
  if (body !== undefined) return false;
  const query = path.slice(separator + 1);
  if (pathname === '/notifications') return notificationQuery.test(query);
  if (pathname === '/learning/dashboard') return assignmentQuery.test(query);
  const allowed = accountQueryKeys.get(pathname);
  if (!allowed || !query.split('&').every(pair => queryParameter.test(pair))) return false;
  const params = new URLSearchParams(query);
  return [...params.keys()].every(key => allowed.has(key) && params.getAll(key).length === 1);
}

// No local grading or fallback: a successful response means the server accepted it.
export function createHttpExamClient({ fetcher = (...args) => fetch(...args), timeoutMs = 15000 } = {}) {
  return async (path, body, expectedAccount) => {
    if (!validRequestPath(path, body)) throw new Error('요청 경로를 확인해 주세요.');
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await fetcher(`/api/exam${path}`, {
        method: body === undefined ? 'GET' : 'POST', credentials: 'same-origin', cache: 'no-store',
        signal: controller.signal,
        headers: {
          ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
          ...(expectedAccount ? { [EXPECTED_ACCOUNT_HEADER]: expectedAccount } : {}),
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      });
      let data;
      try { data = await response.json(); }
      catch { throw Object.assign(new Error('서버 응답을 확인하지 못했습니다. 연결 상태를 확인한 뒤 다시 시도해 주세요.'), { status: response.ok ? 502 : response.status }); }
      if (!response.ok) throw Object.assign(new Error(data.error || '요청을 처리하지 못했습니다.'), { status: response.status, code: data.code });
      return data;
    } catch (error) {
      if (error.status) throw error;
      throw Object.assign(new Error('서버에 연결하지 못했습니다. 답안 저장은 확인되지 않았습니다. 연결 후 다시 시도해 주세요.'), { status: 503 });
    } finally { clearTimeout(timer); }
  };
}
