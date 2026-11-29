/** Validated entry options for browser-local tools; never grants account access. */
export function readDemoOption<T extends string>(key: string, allowed: readonly T[], fallback: T): T {
  if (typeof window === 'undefined' || !window.location) return fallback;
  const query = window.location.hash.split('?')[1] || '';
  const value = new URLSearchParams(query).get(key);
  return allowed.includes(value as T) ? value as T : fallback;
}
