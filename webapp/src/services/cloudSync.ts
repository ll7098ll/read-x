import { create } from 'zustand';
import { collection, doc, getDocs, serverTimestamp, setDoc } from 'firebase/firestore';
import { db } from './firebase';
import { useAcademy } from '../store/useAcademy';
import { useCoursewareStore } from '../store/useCoursewareStore';
import { useLearningJourney } from '../store/useLearningJourney';
import { useReadingWorkspace } from '../store/useReadingWorkspace';
import { useStudentAssessment } from '../store/useStudentAssessment';
import { useThinkingScript } from '../store/useThinkingScript';
import type { ProgressDoc } from '../types/cloud';

/**
 * Keeps the learning stores in the signed-in account's Firestore records (users/{uid}/progress/{key}).
 *
 * Each store already saves itself to localStorage. This layer treats that saved text as the record:
 * on sign-in it replaces the local text with the account's cloud copy, and afterwards it uploads the
 * local text whenever a store changes. localStorage therefore only ever holds one account's records.
 */
interface SyncedStore {
  getInitialState: () => unknown;
  setState: (state: never, replace: true) => void;
  subscribe: (listener: () => void) => () => void;
  persist: { rehydrate: () => Promise<void> | void; getOptions: () => { name?: string } };
}
const stores = [useCoursewareStore, useLearningJourney, useReadingWorkspace, useStudentAssessment, useThinkingScript] as unknown as SyncedStore[];
const entries = stores.map(store => ({ key: store.persist.getOptions().name as string, store }));

const OWNER_KEY = 'readx_cloud_owner';
const DIRTY_KEY = 'readx_cloud_dirty';
// Uploads are grouped so that a learner who is typing costs a few writes a minute, not one per keystroke.
const UPLOAD_DELAY_MS = 20000;
const MAX_BODY = 500000;

export const useCloudSyncStatus = create<{ state: 'idle' | 'saving' | 'saved' | 'error'; message: string }>(() => ({ state: 'idle', message: '' }));

const local = {
  get: (key: string) => { try { return localStorage.getItem(key); } catch { return null; } },
  set: (key: string, value: string) => { try { localStorage.setItem(key, value); } catch { /* The stores report storage failures themselves. */ } },
  remove: (key: string) => { try { localStorage.removeItem(key); } catch { /* Same as above. */ } },
};
const readDirty = () => { try { const v = JSON.parse(local.get(DIRTY_KEY) || '[]'); return new Set<string>(Array.isArray(v) ? v : []); } catch { return new Set<string>(); } };

interface Session {
  uid: string; dirty: Set<string>; uploaded: Map<string, string>; sharedWith: Map<string, string | null>;
  timer: ReturnType<typeof setTimeout> | null; running: Promise<boolean>; stops: (() => void)[];
}
let session: Session | null = null;
// Bumped by every start and stop so a slower, superseded start does not install itself.
let generation = 0;
const superseded = () => Object.assign(new Error("superseded"), { superseded: true });

const resetStore = (store: SyncedStore) => store.setState(store.getInitialState() as never, true);
const saveDirty = (s: Session) => local.set(DIRTY_KEY, JSON.stringify([...s.dirty]));
/** The academy whose staff may read these records; unknown while membership is still loading. */
const academyNow = () => { const a = useAcademy.getState(); return a.status === 'ready' ? a.membership?.academyId ?? null : undefined; };

async function upload(s: Session): Promise<boolean> {
  let ok = true;
  for (const key of [...s.dirty]) {
    const body = local.get(key);
    const academyId = academyNow() ?? s.sharedWith.get(key) ?? null;
    if (body === null || (body === s.uploaded.get(key) && academyId === s.sharedWith.get(key))) { s.dirty.delete(key); continue; }
    if (body.length > MAX_BODY) {
      ok = false; useCloudSyncStatus.setState({ state: 'error', message: '기록이 너무 커서 계정에 저장하지 못했습니다. 이 기기에는 남아 있습니다.' });
      continue;
    }
    try {
      await setDoc(doc(db, 'users', s.uid, 'progress', key), { academyId, body, updatedAt: serverTimestamp() });
      s.uploaded.set(key, body); s.sharedWith.set(key, academyId);
      // A change made during the upload keeps the key dirty for the next round.
      if (local.get(key) === body) s.dirty.delete(key);
    } catch {
      ok = false; useCloudSyncStatus.setState({ state: 'error', message: '계정에 저장하지 못했습니다. 연결되면 다시 시도합니다.' });
    }
  }
  if (session === s) saveDirty(s);
  if (ok && session === s) useCloudSyncStatus.setState({ state: s.dirty.size ? 'saving' : 'saved', message: '' });
  return ok;
}
/** Uploads everything pending now. Calls are queued so two uploads never overlap. */
function flush(s: Session): Promise<boolean> {
  if (s.timer) { clearTimeout(s.timer); s.timer = null; }
  s.running = s.running.then(() => upload(s));
  return s.running.then(ok => { if (!ok && session === s) schedule(s); return ok; });
}
function schedule(s: Session) {
  if (!s.timer) s.timer = setTimeout(() => { s.timer = null; void flush(s); }, UPLOAD_DELAY_MS);
}
function markDirty(s: Session, key: string) {
  // The store notifies before it writes localStorage, so the comparison with the uploaded text waits for upload().
  s.dirty.add(key); saveDirty(s);
  useCloudSyncStatus.setState({ state: 'saving', message: '' });
  schedule(s);
}

/** Loads the account's records into the stores, then starts uploading changes. Rejects if the records cannot be read. */
export async function startCloudSync(uid: string): Promise<void> {
  await stopCloudSync();
  const started = ++generation;
  const cloud = new Map<string, ProgressDoc>();
  for (const d of (await getDocs(collection(db, 'users', uid, 'progress'))).docs) cloud.set(d.id, d.data() as ProgressDoc);
  if (started !== generation) throw superseded();
  // Local records are trusted only if this same account left them here.
  const mine = local.get(OWNER_KEY) === uid;
  const s: Session = { uid, dirty: mine ? readDirty() : new Set(), uploaded: new Map(), sharedWith: new Map(), timer: null, running: Promise.resolve(true), stops: [] };
  for (const { key, store } of entries) {
    const saved = cloud.get(key);
    if (saved) { s.uploaded.set(key, saved.body); s.sharedWith.set(key, saved.academyId); }
    if (mine && s.dirty.has(key)) continue; // Unsent local changes win over the cloud copy.
    if (saved) { resetStore(store); local.set(key, saved.body); await store.persist.rehydrate(); s.uploaded.set(key, local.get(key) ?? saved.body); }
    else if (mine) s.dirty.add(key); // First upload of records this account made before syncing existed.
    else { resetStore(store); local.remove(key); }
  }
  if (started !== generation) throw superseded();
  local.set(OWNER_KEY, uid); saveDirty(s);
  session = s;
  for (const { key, store } of entries) s.stops.push(store.subscribe(() => markDirty(s, key)));
  // Joining or leaving an academy changes who may read the records, so they are re-labelled.
  s.stops.push(useAcademy.subscribe(() => {
    const academyId = academyNow();
    if (academyId === undefined) return;
    for (const { key } of entries) if (s.uploaded.has(key) && s.sharedWith.get(key) !== academyId) { s.dirty.add(key); schedule(s); }
  }));
  const onHide = () => { if (document.visibilityState === 'hidden') void flush(s); };
  document.addEventListener('visibilitychange', onHide);
  s.stops.push(() => document.removeEventListener('visibilitychange', onHide));
  useCloudSyncStatus.setState({ state: s.dirty.size ? 'saving' : 'saved', message: '' });
  if (s.dirty.size) schedule(s);
}

/** Uploads pending changes and clears this browser. Call while still signed in so the upload is allowed. */
export async function stopCloudSync(): Promise<void> {
  generation++;
  const s = session;
  if (!s) return;
  session = null;
  for (const stop of s.stops) stop();
  const sent = await flush(s).catch(() => false);
  if (s.timer) { clearTimeout(s.timer); s.timer = null; }
  // If the upload failed, the unsent records stay here for this account's next sign-in.
  const kept = sent ? [] : entries.map(({ key }) => [key, local.get(key)] as const);
  for (const { store } of entries) resetStore(store);
  if (sent) { for (const { key } of entries) local.remove(key); local.remove(OWNER_KEY); local.remove(DIRTY_KEY); }
  else { for (const [key, body] of kept) if (body !== null) local.set(key, body); saveDirty(s); }
  useCloudSyncStatus.setState({ state: 'idle', message: '' });
}
