/**
 * Getting the device's entries to the server, and deciding whether the device may be used.
 * No server imports: this is part of the browser bundle.
 */
import {
  withinOfflineWindow, type DeviceCamp, type DeviceFollowUp, type DevicePerson, type DeviceStore, type DeviceUser, type Entry,
} from './campDevice';
import { cleanCamp, type Camp, type CampFields } from './campFields';
import type { DevicePersonData } from './campPeople';
import {
  cleanChanges, FOLLOW_FIELDS, hasResult, NO_FOLLOW_UP, overrides, RESULT_FIELDS, type FollowField, type FollowUp,
} from './followUp';
import { cleanPerson, personMatcher, scoreOf, type PersonFields, type ScreeningSet } from './personFields';
import type { Role } from './staffAuth';

/** Throws when the server cannot be reached. */
export type Send = (path: string, init?: { method?: string; body?: unknown }) => Promise<{ status: number; body: ServerBody | null }>;

interface Result {
  id: string;
  ok: boolean;
  camp?: Camp;
  person?: DevicePersonData;
  status?: number;
  error?: string;
}

/** Anything the camp APIs answer with; each field is checked where it is used */
export interface ServerBody {
  id?: string;
  email?: string;
  role?: Role;
  district?: string | null;
  signedInMsAgo?: number;
  results?: Result[];
  camps?: Camp[];
  people?: DevicePersonData[];
  person?: PersonFields;
  questions?: ScreeningSet['questions'];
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
    await keepQuestions(store, send);

    const camps = await sendWaiting<DeviceCamp, Camp>(store, send, user, now, {
      path: '/api/camp/camps',
      field: 'camps',
      waiting: (await store.camps()).filter(c => c.state === 'waiting' && c.savedBy === user.id),
      body: c => ({ ...c.camp, editedMsAgo: ago(c.changedAt, now) }),
      synced: (sent, result) => (result.camp ? { ...sent, camp: result.camp, state: 'synced', reason: undefined } : null),
      swap: store.swapCamp,
    });
    if (typeof camps === 'string') return camps;
    await store.replaceSynced(user.id, camps.map(camp => ({ id: camp.id, camp, ...fromServer(user) })));

    // A person cannot be saved before their camp has reached the server, so they wait for it
    const unsent = new Set((await store.camps()).filter(c => c.state !== 'synced' && !c.camp.createdAt).map(c => c.id));
    const people = await sendWaiting<DevicePerson, DevicePersonData>(store, send, user, now, {
      path: '/api/camp/people',
      field: 'people',
      waiting: (await store.people()).filter(p => p.state === 'waiting' && p.savedBy === user.id && !unsent.has(p.person.campId)),
      body: p => ({
        ...p.person,
        editedMsAgo: ago(p.changedAt, now),
        ...(p.consentAt === undefined ? {} : { consentMsAgo: ago(p.consentAt, now) }),
        deviceScore: p.person.score,
      }),
      // The server's copy has no answers, so none stay on the device
      synced: (sent, result) => (result.person ? { ...sent, person: result.person, state: 'synced', reason: undefined } : null),
      swap: store.swapPerson,
    });
    if (typeof people === 'string') return people;
    await keepPeople(store, user, people);

    const followed = await sendFollowUps(store, send, user, now);
    if (followed !== 'done') return followed;
  } catch (error) {
    // fetch throws a TypeError, and a timeout is a DOMException; anything else is the device failing
    if (error instanceof TypeError || (error as Error)?.name === 'TimeoutError') return 'offline';
    throw error;
  }

  await store.set('lastSyncAt', now());
  return 'done';
}

const ago = (time: number, now: () => number) => Math.max(0, now() - time);

const fromServer = (user: DeviceUser) => ({ state: 'synced' as const, savedBy: user.id, savedByEmail: user.email, changedAt: 0 });

/** Keeps the latest questions for use without internet; on any failure the copy already here stays. */
async function keepQuestions(store: DeviceStore, send: Send) {
  try {
    const { status, body } = await send('/api/camp/screening');
    if (status === 200 && body?.questions?.length) await store.set('screening', { questions: body.questions });
  } catch {
    // The rest of the sync will find out whether the server can be reached
  }
}

async function keepPeople(store: DeviceStore, user: DeviceUser, people: DevicePersonData[]) {
  await store.replaceSyncedPeople(user.id, people.map(person => ({ id: person.id, person, ...fromServer(user) })));
  await store.takeFollowUps(user.id, people);
}

/** After the people: a follow-up cannot be saved before its person has reached the server. */
async function sendFollowUps(store: DeviceStore, send: Send, user: DeviceUser, now: () => number): Promise<SyncOutcome> {
  // Any left over from being closed mid-sync would hide newer values
  await store.dropSyncedFollowUps(user.id);
  // Someone not on this device at all is sent: the server knows whether they are there
  const unsent = new Set((await store.people()).filter(p => !p.person.updatedAt).map(p => p.id));
  const waiting = (await store.followUps()).filter(f => f.state === 'waiting' && f.savedBy === user.id && !unsent.has(f.id));
  if (!waiting.length) return 'done';
  const people = await sendWaiting<DeviceFollowUp, DevicePersonData>(store, send, user, now, {
    path: '/api/camp/follow-ups',
    field: 'followUps',
    listField: 'people',
    waiting,
    body: f => ({
      id: f.id,
      campId: f.campId,
      changes: Object.fromEntries(Object.entries(f.changes).map(([field, c]) => [field, { value: c.value, msAgo: ago(c.at, now) }])),
    }),
    synced: (sent, result) => (result.person ? { ...sent, state: 'synced', reason: undefined } : null),
    swap: store.swapFollowUp,
  });
  if (typeof people === 'string') return people;
  await keepPeople(store, user, people);
  await store.dropSyncedFollowUps(user.id);
  return 'done';
}

interface Kind<E extends Entry> {
  path: string;
  field: 'camps' | 'people' | 'followUps';
  /** Where the reply holds the server's list, if not under `field` */
  listField?: 'camps' | 'people';
  waiting: E[];
  body: (entry: E) => object;
  synced: (sent: E, result: Result) => E | null;
  swap: (userId: string, entry: E, ifChangedAt: number) => Promise<void>;
}

/** Sends what is waiting and answers with the server's list, or with why it could not. */
async function sendWaiting<E extends Entry, T>(
  store: DeviceStore,
  send: Send,
  user: DeviceUser,
  now: () => number,
  kind: Kind<E>
): Promise<T[] | Exclude<SyncOutcome, 'done' | 'offline'>> {
  let list: T[] | undefined;
  const listField = kind.listField ?? (kind.field as 'camps' | 'people');
  for (let i = 0; i < kind.waiting.length; i += BATCH) {
    const batch = kind.waiting.slice(i, i + BATCH);
    // `as`: the server refuses if the session has become someone else's since we asked
    const reply = await send(kind.path, { method: 'POST', body: { as: user.id, [kind.field]: batch.map(kind.body) } });
    if (reply.status === 401 || reply.status === 409) return 'signin';
    // A failure of the whole request says nothing about any one entry, so all stay waiting
    if (reply.status !== 200 || !Array.isArray(reply.body?.results)) return 'retry';
    for (const result of reply.body.results) {
      const sent = batch.find(e => e.id === result.id);
      if (!sent) continue;
      const saved = result.ok ? kind.synced(sent, result) : null;
      if (saved) await kind.swap(user.id, saved, sent.changedAt);
      else if (!result.ok && classify(result.status ?? 0) === 'refused') {
        await kind.swap(user.id, { ...sent, state: 'refused', reason: result.error }, sent.changedAt);
      }
    }
    list = reply.body[listField] as T[] | undefined;
  }

  // The reply to a post carries the list, so the Sheet is not read twice
  if (list) return list;
  const reply = await send(`${kind.path}?as=${encodeURIComponent(user.id)}`);
  if (reply.status === 401 || reply.status === 409) return 'signin';
  const listed = reply.body?.[listField] as T[] | undefined;
  return reply.status === 200 && Array.isArray(listed) ? listed : 'retry';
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

const NO_CONSENT = 'Tick the consent box.';
const NO_ANSWERS = 'Answer the questions.';

export async function saveOnDevicePerson(
  store: DeviceStore,
  /** Who the screen was showing when this was typed */
  userId: string,
  fields: PersonFields,
  /** The questions the form was showing, to score what was answered */
  set: ScreeningSet,
  consent: boolean,
  /** The form was for someone not yet saved; only then is consent asked */
  isNew: boolean,
  now: number,
  /** What the screen knew of someone who may not be on this device: a person fetched from another's camp */
  known?: DevicePerson['person']
): Promise<{ ok: true } | { ok: false; error: string }> {
  const checked = cleanPerson(fields);
  if ('error' in checked) return { ok: false, error: checked.error };
  const { person } = checked;
  try {
    const user = await store.user();
    if (!withinOfflineWindow(user, now) || user!.id !== userId) return { ok: false, error: TOO_OLD };
    const existing = (await store.people()).find(p => p.id === person.id);
    // Not "is it on the device": a sent entry can leave the device while its correction is being typed
    if (isNew && !existing && !consent) return { ok: false, error: NO_CONSENT };
    const score = person.answers ? scoreOf(set, person.answers) : null;
    // A new person must answer everything; a correction may leave the answers as they are
    if (score === null && (isNew || person.answers)) return { ok: false, error: NO_ANSWERS };
    // Two windows can restore one half-typed form. Someone else under its id gets their own
    const taken = isNew && existing && (existing.person.name !== person.name || existing.person.mobile !== person.mobile);
    if (taken && !consent) return { ok: false, error: NO_CONSENT };
    const id = taken ? crypto.randomUUID() : person.id;
    const outcome = await store.savePerson(userId, id, before => ({
      id,
      person: { ...(before?.person ?? (id === known?.id ? known : undefined)), ...person, id, ...(score === null ? {} : { score }) },
      state: 'waiting',
      savedBy: userId,
      savedByEmail: user!.email,
      changedAt: Math.max(now, (before?.changedAt ?? 0) + 1),
      consentAt: before ? before.consentAt : isNew ? now : undefined,
    }));
    if (outcome === 'saved') return { ok: true };
    return { ok: false, error: outcome === 'theirs' ? 'Someone else has changes to this person that have not synced.' : TOO_OLD };
  } catch (error) {
    console.error('[campSync] Could not save on the device:', error);
    return { ok: false, error: STORAGE_FAILED };
  }
}

/** What to show for a person: what the server has, with what is still waiting here over it. */
export function followUpOf(person: DevicePerson, waiting?: DeviceFollowUp): FollowUp {
  const here = Object.fromEntries(Object.entries(waiting?.changes ?? {}).map(([field, c]) => [field, c.value]));
  return { ...NO_FOLLOW_UP, ...person.person.followUp, ...here };
}

export async function saveFollowUpOnDevice(
  store: DeviceStore,
  /** Who the screen was showing when this was recorded */
  userId: string,
  /** As the screen opened them */
  opened: DevicePerson,
  chosen: FollowUp,
  /** What the screen opened with: only what differs from it is sent */
  shown: FollowUp,
  now: number,
  /** The refusal the screen was showing, if any */
  seen?: string
): Promise<{ ok: true } | { ok: false; error: string }> {
  const checked = cleanChanges(chosen);
  if ('error' in checked) return { ok: false, error: checked.error };
  const next = checked.changes as FollowUp;
  if (next.followUp === 'no' && hasResult(next)) {
    return { ok: false, error: 'Set the exams, tests and opinion back to Pending to choose no follow-up.' };
  }
  try {
    const user = await store.user();
    if (!withinOfflineWindow(user, now) || user!.id !== userId) return { ok: false, error: TOO_OLD };
    const personId = opened.id;
    // A sync can take someone off the device while their follow-up is being filled in
    const person = (await store.people()).find(p => p.id === personId) ?? opened;
    const stored = overrides(next, person.person.score ?? 0);
    const changed: FollowField[] = FOLLOW_FIELDS.filter(f => next[f] !== shown[f] && stored[f] !== shown[f]);
    // A result recorded now keeps them in follow-up even if their answers are corrected later
    if (RESULT_FIELDS.some(f => changed.includes(f)) && hasResult(next) && shown.followUp !== 'yes' && !changed.includes('followUp')) {
      changed.push('followUp');
    }
    const before = (await store.followUps()).find(f => f.id === personId);
    // Saving again after seeing the refusal, even untouched, says this is right: all of it is stamped
    // afresh. Not seen, the old times stand, so a newer result is not overwritten unawares
    const again = before?.state === 'refused' && before.reason === seen;
    if (!changed.length && !again) return { ok: true };

    const outcome = await store.saveFollowUp(userId, personId, current => {
      const kept = Object.entries(current?.changes ?? {}).map(([f, c]) => [f, again ? { ...c, at: now } : c]);
      return {
        id: personId,
        campId: person.person.campId,
        changes: { ...Object.fromEntries(kept), ...Object.fromEntries(changed.map(f => [f, { value: stored[f], at: now }])) },
        state: 'waiting',
        savedBy: userId,
        savedByEmail: user!.email,
        changedAt: Math.max(now, (current?.changedAt ?? 0) + 1),
      };
    });
    if (outcome === 'saved') return { ok: true };
    return { ok: false, error: outcome === 'theirs' ? 'Someone else has changes to this person that have not synced.' : TOO_OLD };
  } catch (error) {
    console.error('[campSync] Could not save on the device:', error);
    return { ok: false, error: STORAGE_FAILED };
  }
}

/** One person's answers, to correct them; null when they cannot be fetched now. */
export async function fetchAnswers(send: Send, userId: string, personId: string): Promise<Record<number, boolean> | null> {
  try {
    const { status, body } = await send(`/api/camp/people?as=${encodeURIComponent(userId)}&id=${encodeURIComponent(personId)}`);
    return status === 200 ? body?.person?.answers ?? null : null;
  } catch {
    return null;
  }
}

/** Whether the screen would open and take a person with no internet: its page stored, and the questions here. */
export async function offlineReady(store: DeviceStore, storedPage: () => Promise<unknown>): Promise<boolean> {
  try {
    return Boolean(await store.get('screening')) && Boolean(await storedPage());
  } catch {
    return false;
  }
}

/** The people of one camp, to show and not to keep; null when they cannot be fetched now. */
export async function fetchCampPeople(send: Send, userId: string, campId: string): Promise<DevicePersonData[] | null> {
  try {
    const { status, body } = await send(`/api/camp/people?as=${encodeURIComponent(userId)}&camp=${encodeURIComponent(campId)}`);
    return status === 200 && Array.isArray(body?.people) ? body.people : null;
  } catch {
    return null;
  }
}

/** A fetched person, in the shape of one kept on the device. */
export const asEntry = (person: DevicePersonData): DevicePerson => ({
  id: person.id, person, state: 'synced', savedBy: '', savedByEmail: '', changedAt: 0,
});

/**
 * What is on this device, and what only the server has. Where both have someone, this user's unsent
 * details win, with the server's follow-up: what is still waiting of that is shown over it. Anything
 * else gives way, so that another user's unsent correction does not hide the person.
 */
export function withFetched(device: DevicePerson[], fetched: DevicePersonData[] | null, userId: string): DevicePerson[] {
  if (!fetched) return device;
  const server = new Map(fetched.map(p => [p.id, p]));
  const kept = device
    .filter(p => !server.has(p.id) || (p.state !== 'synced' && p.savedBy === userId))
    .map(p => (server.has(p.id) ? { ...p, person: { ...p.person, followUp: server.get(p.id)!.followUp } } : p));
  const here = new Set(kept.map(p => p.id));
  return [...kept, ...fetched.filter(p => !here.has(p.id)).map(asEntry)];
}

export interface WantedList {
  campId: string;
  userId: string;
}
export interface HeldList<T> extends WantedList {
  /** Null when it could not be fetched */
  people: T | null;
}

/**
 * Holds the list of the one camp on screen that the device does not keep. It is forgotten when the camp
 * is left: shown again later, it would put older follow-ups into the form.
 */
export function campListKeeper<T>(load: (want: WantedList) => Promise<T | null>, show: (held: HeldList<T> | undefined) => void) {
  let wanted: WantedList | null = null;
  let asked = 0;
  let latest: Promise<void> = Promise.resolve();
  const same = (a: WantedList | null, b: WantedList | null) => a?.campId === b?.campId && a?.userId === b?.userId;
  return {
    open(next: WantedList | null) {
      if (same(wanted, next)) return;
      wanted = next;
      show(undefined);
    },
    /** Resolves once the newest answer asked for is on screen, even if this call's was overtaken. */
    refresh(): Promise<void> {
      const want = wanted;
      if (!want) return Promise.resolve();
      const ask = ++asked;
      latest = load(want).then(people => {
        if (ask !== asked) return latest;
        if (same(want, wanted)) show({ ...want, people });
      });
      return latest;
    },
  };
}

export interface Found {
  people: DevicePerson['person'][];
  /** The server could not be asked, so only what is on this device was searched */
  onlyDevice: boolean;
}

/** Searches the server, with what is still waiting here over it; the device alone when it cannot. */
export async function findPeople(send: Send, userId: string, query: string, device: DevicePerson[]): Promise<Found> {
  const matches = personMatcher(query);
  if (!matches) return { people: [], onlyDevice: false };
  const here = device.filter(p => (p.state === 'synced' || p.savedBy === userId) && matches(p.person));
  try {
    const { status, body } = await send('/api/camp/people/search', { method: 'POST', body: { as: userId, q: query } });
    if (status === 200 && Array.isArray(body?.people)) {
      const waiting = here.filter(p => p.state !== 'synced').map(p => p.person);
      const ids = new Set(waiting.map(p => p.id));
      return { people: [...waiting, ...body.people.filter(p => !ids.has(p.id))], onlyDevice: false };
    }
  } catch {
    // Offline: the device is searched below
  }
  return { people: here.map(p => p.person), onlyDevice: true };
}
