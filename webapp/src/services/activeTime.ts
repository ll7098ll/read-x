import { useEffect, useRef } from "react";
import { examApi } from "./examApi";

/**
 * 문항별 머문 시간 알림(계획 4-6). 화면이 보이고 창에 초점이 있으면 5초마다 '활동 중'을, 아니면 '쉬는 중'을 알린다.
 * 시간은 서버가 쌓는다(server/active-time.mjs). 알림이 실패해도 답 저장과는 상관없으므로 조용히 넘긴다.
 * 학생에게 시간을 보여 주지 않는다. 읽기 속도나 집중력으로 부르지 않는다.
 */
export function useActiveTime(path: string | null, body: Record<string, unknown>, deps: unknown[]) {
  const lease = useRef("");
  if (!lease.current) lease.current = typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : "00000000-0000-4000-8000-" + String(Date.now()).padStart(12, "0").slice(-12);
  useEffect(() => {
    if (!path || typeof document === "undefined") return;
    const send = (active: boolean) => { void examApi(path, { ...body, lease: lease.current, active }).catch(() => undefined); };
    const tick = () => send(document.visibilityState === "visible" && document.hasFocus());
    tick();
    const timer = setInterval(tick, 5000);
    document.addEventListener("visibilitychange", tick); window.addEventListener("focus", tick); window.addEventListener("blur", tick);
    return () => { clearInterval(timer); document.removeEventListener("visibilitychange", tick); window.removeEventListener("focus", tick); window.removeEventListener("blur", tick); send(false); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [path, ...deps]);
}
