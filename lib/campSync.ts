/**
 * Getting the device's entries to the server, and deciding whether the device may be used.
 * No server imports: this is part of the browser bundle.
 */
import { withinOfflineWindow, type DeviceCamp, type DeviceStore, type DeviceUser } from './campDevice';
import { cleanCamp, type Camp, type CampFields } from './campFields';
import type { Role } from './staffAuth';

/** Throws when the server cannot be reached. */
export type Send = (path: string, init?: { method?: string; body?: unknown }) => Promise<{ status: number; body: ServerBody | null }>;

/** Anything the camp APIs answer with; each field is checked where it is used */
export interface ServerBody {
  id?: string;
  email?: string;
  role?: Role;
  district?: string | null;
  signedInMsAgo?: number;
  results?: { id: string; ok: boolean; camp?: Camp; status?: number; error?: string }[];
  camps?: Camp[];
}

const TIMEOUT_MS = 20_000;
const BATCH = 50;

export const fetchSend: Send = async (path, init) => {
  const res = await fetch(path, {
    method: init?.method ?? 'GET',
    headers: init?.body ? { 'Content-Type': 'application/json' } : undefined,
    body: init?.body ? JSON.stringify(init.body) : undefined,
    cache: 'no-store',
    // A weak signal can leave a request hanging for ever
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  return { status: res.status, body: await res.json().catch(() => null) };
};

export type Reply = 'synced' | 'refused' | 'signin' | 'retry';

/** Refused needs a person to fix the entry; retry is sent again later without anyone doing anything. */
export function classify(status: number): Reply {
  if (status >= 200 && status < 300) return 'synced';
  if (status === 401) return 'signin';
  if ([400, 403, 404, 409].includes(status)) return 'refused';
  return 'retry';
}

type Me = { kind: 'user'; user: DeviceUser } | { kind: 'signin' | 'retry' | 'unreachable' };

async function readMe(send: Send, now: number): Promise<Me> {
  try {
    const { status, body } = await send('/api/camp/me');
    if (status === 401) return { kind: 'signin' };
    // A 200 without an id is not our server, e.g. the sign-in page of a public Wi-Fi
    if (status !== 200 || typeof body?.id !== 'string') return { kind: 'retry' };
    const { id, email, role, district, signedInMsAgo } = body as Required<ServerBody>;
    return { kind: 'user', user: { id, email, role, district, signedInAt: now - signedInMsAgo } };
  } catch {
    return { kind: 'unreachable' };
  }
}

export type SyncOutcome = 'done' | 'offline' | 'signin' | 'retry';

/** How long to wait before trying again, after this many failures in a row. */
export const retryDelay = (failures: number) => Math.min(15_000 * 2 ** (failures - 1), 300_000);

export function syncCamps(store: DeviceStore, send: Send, now: () => number): Promise<SyncOutcome> {
  const run = () => sync(store, send, now);
  // So that two tabs do not send at once
  const locks = (globalThis.navigator as { locks?: LockManager } | undefined)?.locks;
  return locks ? locks.request('camp-sync', run).then(outcome => outcome) : run();
}

async function sync(store: DeviceStore, send: Send, now: () => number): Promise<SyncOutcome> {
  const user = await store.user();
  if (!user) return 'signin';

  // The session may have become someone else's in another tab: their name must not go on these entries
  const me = await readMe(send, now());
  if (me.kind === 'unreachable') return 'offline';
  if (me.kind !== 'user') return me.kind;
  if (me.user.id !== user.id) return 'signin';
  // Not setUser: someone may have signed out while we were asking
  if (!(await store.refreshUser(me.user))) return 'signin';

  try {
    const waiting = (await store.camps()).filter(c => c.state === 'waiting' && c.savedBy === user.id);
    for (let i = 0; i < waiting.length; i += BATCH) {
      const batch = waiting.slice(i, i + BATCH);
      // `as`: the server refuses if the session has become someone else's since we asked
      const camps = batch.map(c => ({ ...c.camp, editedMsAgo: Math.max(0, now() - c.changedAt) }));
      const reply = await send('/api/camp/camps', { method: 'POST', body: { as: user.id, camps } });
      if (reply.status === 401 || reply.status === 409) return 'signin';
      // A failure of the whole request says nothing about any one entry, so all stay waiting
      if (reply.status !== 200 || !Array.isArray(reply.body?.results)) return 'retry';
      for (const result of reply.body.results) {
        const sent = batch.find(c => c.id === result.id);
        if (!sent) continue;
        if (result.ok && result.camp) {
          await store.swapCamp(user.id, { ...sent, camp: result.camp, state: 'synced', reason: undefined }, sent.changedAt);
        } else if (classify(result.status ?? 0) === 'refused') {
          await store.swapCamp(user.id, { ...sent, state: 'refused', reason: result.error }, sent.changedAt);
        }
      }
    }

    const list = await send(`/api/camp/camps?as=${encodeURIComponent(user.id)}`);
    if (list.status === 401 || list.status === 409) return 'signin';
    if (list.status !== 200 || !Array.isArray(list.body?.camps)) return 'retry';
    const entries: DeviceCamp[] = list.body.camps.map(camp => ({
      id: camp.id, camp, state: 'synced', savedBy: user.id, savedByEmail: user.email, changedAt: 0,
    }));
    await store.replaceSynced(user.id, entries);
  } catch (error) {
    // fetch throws a TypeError, and a timeout is a DOMException; anything else is the device failing
    if (error instanceof TypeError || (error as Error)?.name === 'TimeoutError') return 'offline';
    throw error;
  }

  await store.set('lastSyncAt', now());
  return 'done';
}

export type Access =
  | { kind: 'ready'; user: DeviceUser; online: boolean; signInNeeded: boolean }
  | { kind: 'signin'; online: boolean };

/** What the device can show at once, without asking the server; null if it must ask first. */
export async function storedAccess(store: DeviceStore, now: number): Promise<Access | null> {
  if (await store.get<number>('signOutPending')) return null;
  const user = await store.user();
  return withinOfflineWindow(user, now) ? { kind: 'ready', user: user!, online: true, signInNeeded: false } : null;
}

export async function loadAccess(store: DeviceStore, send: Send, now: number): Promise<Access> {
  const signedOutAt = await store.get<number>('signOutPending');
  const signOuts = await store.signOuts();
  const me = await readMe(send, now);

  if (signedOutAt) {
    if (me.kind === 'unreachable' || me.kind === 'retry') return { kind: 'signin', online: me.kind === 'retry' };
    // The old session outlived a sign-out made offline; one begun since is someone signing in again
    // Not "online" unless the server confirmed: the sign-in page must not be opened over a live session
    if (me.kind === 'user' && me.user.signedInAt <= signedOutAt) {
      return { kind: 'signin', online: await tellServer(store, send, signedOutAt) };
    }
    await store.clearSignOut(signedOutAt);
  }

  // Not "online" while a sign-out is unconfirmed: opening the sign-in page would cut the request off
  const mustSignIn = async (online: boolean): Promise<Access> => ({
    kind: 'signin',
    online: online && !(await store.get<number>('signOutPending')),
  });

  if (me.kind === 'user') {
    // Signed out while we were asking
    if (!(await store.setUser(me.user, signOuts))) return mustSignIn(true);
    return { kind: 'ready', user: me.user, online: true, signInNeeded: false };
  }
  const user = await store.user();
  const online = me.kind !== 'unreachable';
  return withinOfflineWindow(user, now)
    ? { kind: 'ready', user: user!, online, signInNeeded: me.kind === 'signin' }
    : mustSignIn(online);
}

const STORAGE_FAILED = 'This device could not save the entry. It is still on screen.';
const TOO_OLD = 'Sign in again to keep entering. Your saved entries are kept.';
const THEIRS = 'Someone else has changes to this camp that have not synced.';

export async function saveOnDevice(
  store: DeviceStore,
  /** Who the screen was showing when this was typed */
  userId: string,
  fields: CampFields,
  now: number
): Promise<{ ok: true } | { ok: false; error: string }> {
  const checked = cleanCamp(fields);
  if ('error' in checked) return { ok: false, error: checked.error };
  try {
    const user = await store.user();
    if (!withinOfflineWindow(user, now) || user!.id !== userId) return { ok: false, error: TOO_OLD };
    const outcome = await store.saveCamp(userId, checked.camp.id, before => ({
      id: checked.camp.id,
      camp: { ...before?.camp, ...checked.camp },
      state: 'waiting',
      savedBy: userId,
      savedByEmail: user!.email,
      // Later than the last change even within the same millisecond, so a sync can tell them apart
      changedAt: Math.max(now, (before?.changedAt ?? 0) + 1),
    }));
    if (outcome === 'saved') return { ok: true };
    return { ok: false, error: outcome === 'theirs' ? THEIRS : TOO_OLD };
  } catch (error) {
    console.error('[campSync] Could not save on the device:', error);
    return { ok: false, error: STORAGE_FAILED };
  }
}

/** False leaves the sign-out pending, to be done when the connection returns. */
async function tellServer(store: DeviceStore, send: Send, signedOutAt: number): Promise<boolean> {
  try {
    const { status } = await send('/api/admin/login', { method: 'DELETE' });
    if (status !== 200) return false;
    await store.clearSignOut(signedOutAt);
    return true;
  } catch {
    return false;
  }
}

/**
 * The device forgets the person at once, whether or not the server can be told now. True once the
 * server has ended the session too.
 */
export async function signOut(store: DeviceStore, send: Send, now: number): Promise<boolean> {
  // Marked first, so anything that finds the user gone also finds the sign-out unfinished
  await store.set('signOutPending', now);
  await store.forgetUser();
  return tellServer(store, send, now);
}
