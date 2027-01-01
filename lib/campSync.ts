/**
 * Getting the device's entries to the server, and deciding whether the device may be used.
 * No server imports: this is part of the browser bundle.
 */
import { withinOfflineWindow, type DeviceCamp, type DeviceStore, type DeviceUser } from './campDevice';
import { cleanCamp, type Camp, type CampFields } from './campFields';

/** Throws when the server cannot be reached. */
export type Send = (path: string, init?: { method?: string; body?: unknown }) => Promise<{ status: number; body: any }>;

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

/** Refused needs a person to fix the entry; retry goes again by itself. */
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
    const { id, email, role, district, signedInMsAgo } = body;
    return { kind: 'user', user: { id, email, role, district, signedInAt: now - signedInMsAgo } };
  } catch {
    return { kind: 'unreachable' };
  }
}

export type SyncOutcome = 'done' | 'offline' | 'signin' | 'retry';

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
  await store.setUser(me.user);

  try {
    const waiting = (await store.camps()).filter(c => c.state === 'waiting' && c.savedBy === user.id);
    for (let i = 0; i < waiting.length; i += BATCH) {
      const batch = waiting.slice(i, i + BATCH);
      const reply = await send('/api/camp/camps', { method: 'POST', body: { camps: batch.map(c => c.camp) } });
      if (reply.status === 401) return 'signin';
      // A failure of the whole request says nothing about any one entry, so all stay waiting
      if (reply.status !== 200 || !Array.isArray(reply.body?.results)) return 'retry';
      for (const result of reply.body.results) {
        const sent = batch.find(c => c.id === result.id);
        if (!sent) continue;
        if (result.ok) {
          await store.swapCamp(user.id, { ...sent, camp: result.camp, state: 'synced', reason: undefined }, sent.changedAt);
        } else if (classify(result.status) === 'refused') {
          await store.swapCamp(user.id, { ...sent, state: 'refused', reason: result.error }, sent.changedAt);
        }
      }
    }

    const list = await send('/api/camp/camps');
    if (list.status === 401) return 'signin';
    if (list.status !== 200 || !Array.isArray(list.body?.camps)) return 'retry';
    const entries: DeviceCamp[] = (list.body.camps as Camp[]).map(camp => ({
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

export async function loadAccess(store: DeviceStore, send: Send, now: number): Promise<Access> {
  const signedOutAt = await store.get<number>('signOutPending');
  const me = await readMe(send, now);

  if (signedOutAt) {
    if (me.kind === 'unreachable' || me.kind === 'retry') return { kind: 'signin', online: me.kind === 'retry' };
    // The old session outlived a sign-out made offline; one begun since is someone signing in again
    if (me.kind === 'user' && me.user.signedInAt <= signedOutAt) {
      await tellServer(store, send);
      return { kind: 'signin', online: true };
    }
    await store.set('signOutPending', 0);
  }

  if (me.kind === 'user') {
    await store.setUser(me.user);
    return { kind: 'ready', user: me.user, online: true, signInNeeded: false };
  }
  const user = await store.user();
  const online = me.kind !== 'unreachable';
  return withinOfflineWindow(user, now)
    ? { kind: 'ready', user: user!, online, signInNeeded: me.kind === 'signin' }
    : { kind: 'signin', online };
}

const STORAGE_FAILED = 'This device could not save the entry. It is still on screen.';
const TOO_OLD = 'Sign in again to keep entering. Your saved entries are kept.';

export async function saveOnDevice(
  store: DeviceStore,
  fields: CampFields,
  now: number
): Promise<{ ok: true } | { ok: false; error: string }> {
  const checked = cleanCamp(fields);
  if ('error' in checked) return { ok: false, error: checked.error };
  try {
    const user = await store.user();
    if (!withinOfflineWindow(user, now)) return { ok: false, error: TOO_OLD };
    const before = await store.camp(checked.camp.id);
    await store.putCamp({
      id: checked.camp.id,
      camp: { ...before?.camp, ...checked.camp },
      state: 'waiting',
      savedBy: user!.id,
      savedByEmail: user!.email,
      // Later than the last change even within the same millisecond, so a sync can tell them apart
      changedAt: Math.max(now, (before?.changedAt ?? 0) + 1),
    });
    return { ok: true };
  } catch (error) {
    console.error('[campSync] Could not save on the device:', error);
    return { ok: false, error: STORAGE_FAILED };
  }
}

async function tellServer(store: DeviceStore, send: Send) {
  try {
    const { status } = await send('/api/admin/login', { method: 'DELETE' });
    if (status === 200) await store.set('signOutPending', 0);
  } catch {
    // stays pending, and is done when the connection returns
  }
}

/** The device forgets the person at once, whether or not the server can be told now. */
export async function signOut(store: DeviceStore, send: Send, now: number): Promise<void> {
  await store.forgetUser();
  await store.set('signOutPending', now);
  await tellServer(store, send);
}
