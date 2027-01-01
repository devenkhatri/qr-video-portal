import { IDBFactory } from 'fake-indexeddb';
import { beforeEach, describe, expect, it } from 'vitest';
import { openDeviceStore, type DeviceCamp, type DevicePerson, type DeviceStore, type DeviceUser } from '@/lib/campDevice';
import type { CampFields } from '@/lib/campFields';
import type { DevicePersonData } from '@/lib/campPeople';
import type { PersonFields, ScreeningSet } from '@/lib/personFields';
import { NO_FOLLOW_UP, type FollowUp } from '@/lib/followUp';
import { classify, loadAccess, retryDelay, fetchAnswers, offlineReady, saveOnDevice, saveOnDevicePerson, saveFollowUpOnDevice, followUpOf, signOut, storedAccess, syncCamps, fetchCampPeople, withFetched, findPeople, campListKeeper, type HeldList, type Send, type ServerBody } from '@/lib/campSync';

const HOUR = 60 * 60 * 1000;
const NOW = 100 * HOUR;
const ASHA: DeviceUser = { id: 'u1', email: 'asha@x.in', role: 'camp_creator', district: 'Mehsana', signedInAt: NOW - HOUR };

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const fields = (n: number, change: Partial<CampFields> = {}): CampFields => ({
  id: id(n), date: '2027-01-02', country: 'India', state: 'Gujarat', district: 'Mehsana', taluka: 'Visnagar',
  phc: 'Jagudan', village: '', campType: 'all', organiser: '', supporter: '', ...change,
});
const stored = (n: number, change: Partial<DeviceCamp> = {}): DeviceCamp => ({
  id: id(n), camp: fields(n), state: 'waiting', savedBy: 'u1', savedByEmail: 'asha@x.in', changedAt: 1, ...change,
});
const onServer = (n: number, change: Partial<CampFields> = {}) => ({
  ...fields(n, change), createdBy: 'u1', createdAt: '2027-01-01T00:00:00.000Z', updatedAt: '2027-01-01T00:00:00.000Z',
});

type Reply = { status: number; body?: unknown } | 'unreachable';
interface Server {
  me?: Reply;
  post?: Reply | ((camps: CampFields[]) => Reply | Promise<Reply>);
  list?: Reply;
  signOut?: Reply;
  postPeople?: Reply | ((people: PersonFields[]) => Reply);
  people?: Reply;
  screening?: Reply;
  postFollowUps?: Reply;
}
const QUESTIONS: ScreeningSet = { questions: [{ id: 1, weight: 4, text: { gu: 'પ્ર', hi: 'प्र', en: 'Q' } }] };
const personData = ({ answers: _, ...p }: PersonFields) => ({ ...p, score: 4, checkScore: false, updatedAt: '2027-01-01T00:00:00.000Z' });
const ME: Reply = { status: 200, body: { id: 'u1', email: 'asha@x.in', role: 'camp_creator', district: 'Mehsana', signedInMsAgo: HOUR } };
const allSaved = (camps: CampFields[]): Reply => ({
  status: 200, body: { results: camps.map(c => ({ id: c.id, ok: true, camp: { ...onServer(0), ...c } })) },
});

type SentFollowUp = { id: string; campId: string; changes: Record<string, { value: string; msAgo: number }> };

/** A server that answers as told, and remembers what it was asked. */
function server(answers: Server = {}) {
  const calls: string[] = [];
  const posted: CampFields[][] = [];
  const expected: string[] = [];
  const postedPeople: PersonFields[][] = [];
  const postedFollowUps: SentFollowUp[][] = [];
  const send: Send = async (path, init) => {
    const method = init?.method ?? 'GET';
    calls.push(`${method} ${path}`);
    let reply: Reply;
    if (path === '/api/camp/me') reply = answers.me ?? ME;
    else if (path === '/api/admin/login') reply = answers.signOut ?? { status: 200, body: {} };
    else if (path === '/api/camp/screening') reply = answers.screening ?? { status: 200, body: QUESTIONS };
    else if (path === '/api/camp/follow-ups') {
      const sent = (init!.body as { followUps: SentFollowUp[] }).followUps;
      postedFollowUps.push(sent);
      const people = postedPeople.flat().map(p => ({
        ...personData(p),
        followUp: { ...NO_FOLLOW_UP, ...Object.fromEntries(sent.flatMap(f => Object.entries(f.changes).map(([k, c]) => [k, c.value]))) },
      }));
      reply = answers.postFollowUps ?? {
        status: 200, body: { results: sent.map((f, i) => ({ id: f.id, ok: true, person: people[i] })), people },
      };
    } else if (method === 'POST' && path === '/api/camp/people') {
      const people = (init!.body as { people: PersonFields[] }).people;
      postedPeople.push(people);
      reply = typeof answers.postPeople === 'function' ? answers.postPeople(people) : answers.postPeople ?? {
        status: 200,
        body: { results: people.map(p => ({ id: p.id, ok: true, person: personData(p) })), people: people.map(personData) },
      };
    } else if (path.startsWith('/api/camp/people')) {
      reply = answers.people ?? { status: 200, body: { people: postedPeople.flat().map(personData) } };
    } else if (method === 'POST') {
      expected.push((init!.body as { as: string }).as);
      const camps = (init!.body as { camps: CampFields[] }).camps;
      posted.push(camps);
      reply = typeof answers.post === 'function' ? await answers.post(camps) : answers.post ?? allSaved(camps);
    } else reply = answers.list ?? { status: 200, body: { camps: posted.flat().map(c => onServer(0, c)) } };
    if (reply === 'unreachable') throw new TypeError('Failed to fetch');
    return { status: reply.status, body: (reply.body ?? null) as ServerBody | null };
  };
  return { send, calls, posted, expected, postedPeople, postedFollowUps };
}

let store: DeviceStore;
beforeEach(async () => {
  store = await openDeviceStore(new IDBFactory());
  await store.setUser(ASHA);
});
const sync = (send: Send) => syncCamps(store, send, () => NOW);
const stateOf = async (n: number) => (await store.camp(id(n)))?.state;

describe('replies', () => {
  it('tells what to do with each kind', () => {
    expect([200, 201].map(classify)).toEqual(['synced', 'synced']);
    expect([400, 403, 404, 409].map(classify)).toEqual(['refused', 'refused', 'refused', 'refused']);
    expect(classify(401)).toBe('signin');
    expect([0, 302, 408, 429, 500, 503].map(classify)).toEqual(Array(6).fill('retry'));
  });
});

describe('syncing', () => {
  it('sends waiting camps and marks them synced', async () => {
    await store.putCamp(stored(1));
    await store.putCamp(stored(2));
    const api = server();
    expect(await sync(api.send)).toBe('done');
    expect(api.posted.map(b => b.length)).toEqual([2]);
    // The server refuses these if the session is not this person's
    expect(api.expected).toEqual(['u1']);
    expect(api.calls).toContain('GET /api/camp/camps?as=u1');
    expect([await stateOf(1), await stateOf(2)]).toEqual(['synced', 'synced']);
  });

  it('says how long ago each camp was edited', async () => {
    await store.putCamp(stored(1, { changedAt: NOW - 5000 }));
    const api = server();
    await sync(api.send);
    expect(api.posted[0][0]).toMatchObject({ id: id(1), editedMsAgo: 5000 });
  });

  it('waits longer after each failure, up to five minutes', () => {
    expect([1, 2, 3, 4, 20].map(retryDelay)).toEqual([15_000, 30_000, 60_000, 120_000, 300_000]);
  });

  it('sends more than 50 in several requests', async () => {
    for (let n = 1; n <= 51; n++) await store.putCamp(stored(n));
    const api = server();
    expect(await sync(api.send)).toBe('done');
    expect(api.posted.map(b => b.length)).toEqual([50, 1]);
  });

  it('keeps camps waiting when the server cannot be reached', async () => {
    await store.putCamp(stored(1));
    expect(await sync(server({ me: 'unreachable' }).send)).toBe('offline');
    expect(await sync(server({ post: 'unreachable' }).send)).toBe('offline');
    expect(await stateOf(1)).toBe('waiting');
  });

  it('keeps camps waiting and asks for sign-in on 401', async () => {
    await store.putCamp(stored(1));
    expect(await sync(server({ me: { status: 401 } }).send)).toBe('signin');
    expect(await sync(server({ post: { status: 401 } }).send)).toBe('signin');
    expect(await stateOf(1)).toBe('waiting');
  });

  it('keeps camps waiting on 429, 500 and a page that is not the app', async () => {
    await store.putCamp(stored(1));
    // The last is what a sign-in page of a public Wi-Fi looks like
    for (const post of [{ status: 429 }, { status: 500 }, { status: 200 }]) {
      expect(await sync(server({ post }).send)).toBe('retry');
    }
    expect(await stateOf(1)).toBe('waiting');
  });

  it('marks a refused camp with the reason and sends the others', async () => {
    await store.putCamp(stored(1));
    await store.putCamp(stored(2));
    const post = (camps: CampFields[]): Reply => ({
      status: 200,
      body: { results: [{ id: camps[0].id, ok: false, status: 400, error: 'Enter the district.' }, { id: camps[1].id, ok: true, camp: onServer(2) }] },
    });
    expect(await sync(server({ post, list: { status: 200, body: { camps: [onServer(2)] } } }).send)).toBe('done');
    expect(await store.camp(id(1))).toMatchObject({ state: 'refused', reason: 'Enter the district.' });
    expect(await stateOf(2)).toBe('synced');
  });

  it('leaves a camp waiting when it was changed while being sent', async () => {
    await store.putCamp(stored(1));
    const post = async (camps: CampFields[]) => {
      await saveOnDevice(store, 'u1', fields(1, { village: 'Added while sending' }), NOW);
      return allSaved(camps);
    };
    await sync(server({ post }).send);
    expect(await store.camp(id(1))).toMatchObject({ state: 'waiting', camp: { village: 'Added while sending' } });
  });

  it("does not send or delete another person's waiting camp", async () => {
    await store.putCamp(stored(1, { savedBy: 'u9', savedByEmail: 'ravi@x.in' }));
    const api = server();
    expect(await sync(api.send)).toBe('done');
    expect(api.posted).toEqual([]);
    expect(await stateOf(1)).toBe('waiting');
  });

  it('sends nothing when someone else is now signed in on the server', async () => {
    await store.putCamp(stored(1));
    const api = server({ me: { status: 200, body: { id: 'u9', email: 'ravi@x.in', role: 'manager', district: null, signedInMsAgo: 0 } } });
    expect(await sync(api.send)).toBe('signin');
    expect(api.posted).toEqual([]);
    expect(await stateOf(1)).toBe('waiting');
  });

  it('asks for sign-in when the server says the session is someone else, and keeps the camp', async () => {
    await store.putCamp(stored(1));
    expect(await sync(server({ post: { status: 409 } }).send)).toBe('signin');
    expect(await sync(server({ list: { status: 409 } }).send)).toBe('signin');
  });

  it('does not sign the device back in when someone signs out during a sync', async () => {
    await store.putCamp(stored(1));
    const api = server();
    const send: Send = async (path, init) => {
      const reply = await api.send(path, init);
      if (path === '/api/camp/me') await store.forgetUser();
      return reply;
    };
    expect(await sync(send)).toBe('signin');
    expect(await store.user()).toBeNull();
    expect(api.posted).toEqual([]);
  });

  it('does not overwrite a waiting camp with the server copy, and drops synced camps that are gone', async () => {
    await store.putCamp(stored(1, { savedBy: 'u9', camp: fields(1, { village: 'Mine' }) }));
    await store.putCamp(stored(2, { state: 'synced' }));
    await sync(server({ list: { status: 200, body: { camps: [onServer(1, { village: 'Server' }), onServer(3)] } } }).send);
    expect(await store.camp(id(1))).toMatchObject({ state: 'waiting', camp: { village: 'Mine' } });
    expect(await store.camp(id(2))).toBeUndefined();
    expect(await stateOf(3)).toBe('synced');
  });

  it('records the last sync only after a full success', async () => {
    await store.putCamp(stored(1));
    expect(await sync(server({ list: { status: 500 } }).send)).toBe('retry');
    expect(await store.get('lastSyncAt')).toBeUndefined();
    expect(await sync(server().send)).toBe('done');
    expect(await store.get('lastSyncAt')).toBe(NOW);
  });
});

describe('access', () => {
  it('signs in from the server and remembers it on the device', async () => {
    await store.forgetUser();
    const access = await loadAccess(store, server().send, NOW);
    expect(access).toEqual({ kind: 'ready', online: true, signInNeeded: false, user: { ...ASHA, signedInAt: NOW - HOUR } });
    expect(await store.user()).toEqual({ ...ASHA, signedInAt: NOW - HOUR });
  });

  it('keeps working from the device when the session is over, within 72 hours', async () => {
    expect(await loadAccess(store, server({ me: { status: 401 } }).send, NOW))
      .toEqual({ kind: 'ready', online: true, signInNeeded: true, user: ASHA });
    expect(await loadAccess(store, server({ me: 'unreachable' }).send, NOW))
      .toEqual({ kind: 'ready', online: false, signInNeeded: false, user: ASHA });
  });

  it('asks for sign-in after 72 hours', async () => {
    const later = ASHA.signedInAt + 72 * HOUR;
    expect(await loadAccess(store, server({ me: 'unreachable' }).send, later)).toEqual({ kind: 'signin', online: false });
    expect(await loadAccess(store, server({ me: { status: 401 } }).send, later)).toEqual({ kind: 'signin', online: true });
  });

  it('does not sign the device back in when someone signs out while access is being checked', async () => {
    const api = server();
    const send: Send = async (path, init) => {
      const reply = await api.send(path, init);
      if (path === '/api/camp/me') await store.forgetUser();
      return reply;
    };
    expect(await loadAccess(store, send, NOW)).toEqual({ kind: 'signin', online: true });
    expect(await store.user()).toBeNull();
  });

  it('can show what is on the device before the server has answered', async () => {
    expect(await storedAccess(store, NOW)).toEqual({ kind: 'ready', online: true, signInNeeded: false, user: ASHA });
    expect(await storedAccess(store, ASHA.signedInAt + 72 * HOUR)).toBeNull();
    await signOut(store, server({ signOut: 'unreachable' }).send, NOW);
    expect(await storedAccess(store, NOW)).toBeNull();
  });

  it('does not call a sign-out finished while the server has not confirmed it', async () => {
    await signOut(store, server({ signOut: 'unreachable' }).send, NOW);
    const api = server({ signOut: 'unreachable' });
    expect(await loadAccess(store, api.send, NOW)).toEqual({ kind: 'signin', online: false });
    expect(await store.get('signOutPending')).toBe(NOW);
  });

  it('does not send anyone to the sign-in page while a sign-out is still unconfirmed', async () => {
    // Signed out while the startup check was in the air; whatever that check answers, the session may be live
    for (const me of [ME, { status: 500 }] as const) {
      await store.setUser(ASHA);
      await store.set('signOutPending', 0);
      const api = server({ me });
      const send: Send = async (path, init) => {
        const reply = await api.send(path, init);
        if (path === '/api/camp/me') await signOut(store, server({ signOut: 'unreachable' }).send, NOW);
        return reply;
      };
      expect(await loadAccess(store, send, NOW)).toEqual({ kind: 'signin', online: false });
    }
  });

  it('keeps the mark of a newer sign-out made while an older one was being settled', async () => {
    await signOut(store, server({ signOut: 'unreachable' }).send, NOW - 2 * HOUR);
    await store.setUser(ASHA); // signed in again since
    const api = server();
    const send: Send = async (path, init) => {
      const reply = await api.send(path, init);
      if (path === '/api/camp/me') await signOut(store, server({ signOut: 'unreachable' }).send, NOW);
      return reply;
    };
    expect(await loadAccess(store, send, NOW)).toEqual({ kind: 'signin', online: false });
    expect(await store.get('signOutPending')).toBe(NOW);
  });

  it('signs out at once and tells the server', async () => {
    await store.putCamp(stored(1));
    const api = server();
    await signOut(store, api.send, NOW);
    expect(api.calls).toContain('DELETE /api/admin/login');
    expect(await store.user()).toBeNull();
    expect(await stateOf(1)).toBe('waiting');
    expect(await store.get('signOutPending')).toBeFalsy();
  });

  it('says whether the server confirmed the sign-out', async () => {
    expect(await signOut(store, server().send, NOW)).toBe(true);
    for (const reply of ['unreachable', { status: 500 }] as const) {
      expect(await signOut(store, server({ signOut: reply }).send, NOW)).toBe(false);
    }
  });

  it('completes a sign-out made offline before anything else', async () => {
    await signOut(store, server({ signOut: 'unreachable' }).send, NOW);
    expect(await loadAccess(store, server({ me: 'unreachable' }).send, NOW)).toEqual({ kind: 'signin', online: false });
    // The old session is still there when the connection returns
    const api = server();
    expect(await loadAccess(store, api.send, NOW + HOUR)).toEqual({ kind: 'signin', online: true });
    expect(api.calls).toContain('DELETE /api/admin/login');
    expect(await store.user()).toBeNull();
  });

  it('does not sign out someone who has signed in again since', async () => {
    await signOut(store, server({ signOut: 'unreachable' }).send, NOW - 2 * HOUR);
    const api = server(); // signed in one hour ago, after that sign-out
    expect(await loadAccess(store, api.send, NOW)).toMatchObject({ kind: 'ready' });
    expect(api.calls).not.toContain('DELETE /api/admin/login');
    expect(await store.get('signOutPending')).toBeFalsy();
  });
});

describe('saving on the device', () => {
  it('saves a checked camp as waiting', async () => {
    expect(await saveOnDevice(store, 'u1', fields(1, { district: ' Mehsana ' }), NOW)).toEqual({ ok: true });
    expect(await store.camp(id(1))).toMatchObject({ state: 'waiting', savedBy: 'u1', camp: { district: 'Mehsana' } });
  });

  it('clears the refusal when a refused camp is corrected', async () => {
    await store.putCamp(stored(1, { state: 'refused', reason: 'Enter the district.' }));
    await saveOnDevice(store, 'u1', fields(1), NOW);
    expect(await store.camp(id(1))).toMatchObject({ state: 'waiting' });
    expect((await store.camp(id(1)))?.reason).toBeUndefined();
  });

  it('does not save over another person\'s unsynced camp', async () => {
    await store.putCamp(stored(1, { savedBy: 'u9', savedByEmail: 'ravi@x.in' }));
    expect(await saveOnDevice(store, 'u1', fields(1, { village: 'Mine' }), NOW)).toEqual({
      ok: false, error: 'Someone else has changes to this camp that have not synced.',
    });
    expect(await store.camp(id(1))).toMatchObject({ savedBy: 'u9', camp: { village: '' } });
  });

  it('does not save under a person who signed in after the screen was opened', async () => {
    await store.setUser({ ...ASHA, id: 'u9', email: 'ravi@x.in' });
    expect(await saveOnDevice(store, 'u1', fields(1), NOW)).toMatchObject({ ok: false });
    expect(await store.camps()).toEqual([]);
  });

  it('says what is wrong and saves nothing', async () => {
    expect(await saveOnDevice(store, 'u1', fields(1, { taluka: '' }), NOW)).toEqual({ ok: false, error: 'Enter the taluka.' });
    expect(await store.camps()).toEqual([]);
  });

  it('says so when the device cannot store', async () => {
    const full = { ...store, saveCamp: () => Promise.reject(new Error('QuotaExceededError')) };
    expect(await saveOnDevice(full, 'u1', fields(1), NOW)).toEqual({
      ok: false, error: 'This device could not save the entry. It is still on screen.',
    });
  });

  it('refuses to save after 72 hours', async () => {
    expect(await saveOnDevice(store, 'u1', fields(1), ASHA.signedInAt + 72 * HOUR)).toEqual({
      ok: false, error: 'Sign in again to keep entering. Your saved entries are kept.',
    });
  });
});

const personFields = (n: number, change: Partial<PersonFields> = {}): PersonFields => ({
  id: id(100 + n), campId: id(1), screeningDate: '2027-01-02', name: 'Test Person', age: 40, sex: 'female',
  mobile: '9000000001', answers: { 1: true }, ...change,
});
const personAt = async (n: number) => (await store.people()).find(p => p.id === id(100 + n));
const save = (n: number, change: Partial<PersonFields> = {}, consent = true, now = NOW, isNew = true) =>
  saveOnDevicePerson(store, 'u1', personFields(n, change), QUESTIONS, consent, isNew, now);

describe('people', () => {
  beforeEach(async () => {
    await store.putCamp(stored(1, { state: 'synced', camp: onServer(1) }));
  });
  const listing = { list: { status: 200, body: { camps: [onServer(1)] } } };

  it('needs consent for a new person, and scores them on the device', async () => {
    expect(await save(1, {}, false)).toEqual({ ok: false, error: 'Tick the consent box.' });
    expect(await save(1, { answers: {} })).toEqual({ ok: false, error: 'Answer the questions.' });
    expect(await save(1)).toEqual({ ok: true });
    expect(await personAt(1)).toMatchObject({ state: 'waiting', savedBy: 'u1', consentAt: NOW, person: { score: 4 } });
    // Correcting someone already here does not ask again
    expect(await save(1, { age: 41 }, false, NOW, false)).toEqual({ ok: true });
    expect(await personAt(1)).toMatchObject({ consentAt: NOW, person: { age: 41 } });
  });

  it('saves a correction of someone the sync has since taken off the device', async () => {
    // A manager's entry in another's camp leaves the device once sent, with the form still open
    const { answers: _, ...bare } = personFields(1, { age: 41 });
    expect(await saveOnDevicePerson(store, 'u1', bare, QUESTIONS, false, false, NOW)).toEqual({ ok: true });
    const api = server(listing);
    await sync(api.send);
    expect(api.postedPeople[0][0]).toMatchObject({ id: id(101), age: 41 });
    expect(api.postedPeople[0][0]).not.toHaveProperty('consentMsAgo');
  });

  it('never replaces one person with another typed as new under the same id', async () => {
    // Two windows restore the same half-typed form
    await save(1);
    expect(await save(1, { name: 'Second Person', mobile: '9000000002' })).toEqual({ ok: true });
    const names = (await store.people()).map(p => p.person.name).sort();
    expect(names).toEqual(['Second Person', 'Test Person']);
    // The same person saved again from the other window is still one entry
    expect(await save(1)).toEqual({ ok: true });
    expect(await store.people()).toHaveLength(2);
  });

  it('sends camps before people, with how long ago and the score the device showed', async () => {
    await store.putCamp(stored(1));
    await save(1, {}, true, NOW - 5000);
    const api = server();
    expect(await sync(api.send)).toBe('done');
    const posts = api.calls.filter(c => c.startsWith('POST'));
    expect(posts).toEqual(['POST /api/camp/camps', 'POST /api/camp/people']);
    expect(api.postedPeople[0][0]).toMatchObject({ editedMsAgo: 5000, consentMsAgo: 5000, deviceScore: 4, answers: { 1: true } });
  });

  it('holds people whose camp has not reached the server', async () => {
    await store.putCamp(stored(1));
    await save(1);
    const post: Reply = { status: 200, body: { results: [{ id: id(1), ok: false, status: 400, error: 'Enter the district.' }] } };
    const api = server({ post, list: { status: 200, body: { camps: [] } } });
    await sync(api.send);
    expect(api.postedPeople).toEqual([]);
    expect((await personAt(1))?.state).toBe('waiting');
  });

  it('keeps no answers once a person has synced', async () => {
    await save(1);
    await sync(server(listing).send);
    expect(await personAt(1)).toMatchObject({ state: 'synced', person: { score: 4 } });
    expect((await personAt(1))!.person).not.toHaveProperty('answers');
  });

  it('keeps answers on a refused person', async () => {
    await save(1);
    const postPeople: Reply = { status: 200, body: { results: [{ id: id(101), ok: false, status: 409, error: 'Newer.' }], people: [] } };
    await sync(server({ ...listing, postPeople }).send);
    expect(await personAt(1)).toMatchObject({ state: 'refused', reason: 'Newer.', person: { answers: { 1: true } } });
  });

  it('asks for a list only when nothing was posted', async () => {
    await save(1);
    const posting = server(listing);
    await sync(posting.send);
    expect(posting.calls).toContain('GET /api/camp/camps?as=u1');
    expect(posting.calls).not.toContain('GET /api/camp/people?as=u1');
    const idle = server(listing);
    await sync(idle.send);
    expect(idle.calls).toContain('GET /api/camp/people?as=u1');

    await store.putCamp(stored(2));
    const post = (camps: CampFields[]): Reply => ({
      status: 200, body: { results: camps.map(c => ({ id: c.id, ok: true, camp: onServer(2) })), camps: [onServer(1), onServer(2)] },
    });
    const withList = server({ post });
    await sync(withList.send);
    expect(withList.calls).not.toContain('GET /api/camp/camps?as=u1');
  });

  it('stores the screening questions, and keeps the old copy when the fetch fails', async () => {
    await sync(server(listing).send);
    expect(await store.get('screening')).toEqual(QUESTIONS);
    for (const screening of ['unreachable', { status: 500 }, { status: 200, body: { questions: [] } }] as Reply[]) {
      expect(await sync(server({ ...listing, screening }).send)).toBe('done');
      expect(await store.get('screening')).toEqual(QUESTIONS);
    }
  });
});

describe('what the screens rely on', () => {
  it('is ready for offline use only with the page stored and the questions here', async () => {
    const page = async () => ({});
    expect(await offlineReady(store, page)).toBe(false);
    await store.set('screening', QUESTIONS);
    expect(await offlineReady(store, async () => undefined)).toBe(false);
    expect(await offlineReady(store, async () => Promise.reject(new Error('no caches')))).toBe(false);
    expect(await offlineReady(store, page)).toBe(true);
  });

  it('fetches the answers of one person, or nothing when it cannot', async () => {
    const answer = (reply: Reply) => server({ people: reply }).send;
    expect(await fetchAnswers(answer({ status: 200, body: { person: personFields(1) } }), 'u1', id(101))).toEqual({ 1: true });
    for (const reply of ['unreachable', { status: 401 }, { status: 404 }] as Reply[]) {
      expect(await fetchAnswers(answer(reply), 'u1', id(101))).toBeNull();
    }
  });

  it('keeps a half-typed person only for who is signed in', async () => {
    await store.saveDraft('u1', { userId: 'u1' });
    expect(await store.get('draft')).toEqual({ userId: 'u1' });
    await store.saveDraft('u1', null);
    expect(await store.get('draft')).toBeUndefined();
    await store.forgetUser();
    await store.saveDraft('u1', { userId: 'u1' });
    expect(await store.get('draft')).toBeUndefined();
  });
});

describe('follow-up', () => {
  beforeEach(async () => {
    await store.putCamp(stored(1, { state: 'synced', camp: onServer(1) }));
    await save(1);
  });
  const listing = { list: { status: 200, body: { camps: [onServer(1)] } } };
  const PERSON_ID = id(101);
  const chosen = (x: Partial<FollowUp>): FollowUp => ({ ...NO_FOLLOW_UP, ...x });
  const record = async (next: FollowUp, shown = NO_FOLLOW_UP, now = NOW, seen?: string) =>
    saveFollowUpOnDevice(store, 'u1', (await personAt(1))!, next, shown, now, seen);
  const queued = async () => (await store.followUps())[0];
  const shownNow = async () => followUpOf((await personAt(1))!, await queued());

  it('queues only the fields that were changed', async () => {
    expect(await record(chosen({ via: 'normal' }))).toEqual({ ok: true });
    expect(await queued()).toMatchObject({ id: PERSON_ID, campId: id(1), state: 'waiting', savedBy: 'u1' });
    // The person has a score of 4, so follow-up is already what the score suggests, but a result pins it
    expect((await queued()).changes).toEqual({ via: { value: 'normal', at: NOW }, followUp: { value: 'yes', at: NOW } });
  });

  it('queues nothing when what is chosen is what the score suggests', async () => {
    expect(await record(chosen({ followUp: 'yes', outcome: 'pending' }))).toEqual({ ok: true });
    expect(await store.followUps()).toEqual([]);
  });

  it('a second change before syncing keeps the first', async () => {
    await record(chosen({ via: 'normal' }));
    await record(chosen({ ...(await shownNow()), breast: 'abnormal' }), await shownNow(), NOW + 1000);
    expect((await queued()).changes).toMatchObject({ via: { value: 'normal', at: NOW }, breast: { value: 'abnormal', at: NOW + 1000 } });
    expect(await shownNow()).toMatchObject({ via: 'normal', breast: 'abnormal', followUp: 'yes' });
  });

  it('will not record no follow-up beside a result', async () => {
    expect(await record(chosen({ followUp: 'no', via: 'normal' }))).toEqual({
      ok: false, error: 'Set the exams, tests and opinion back to Pending to choose no follow-up.',
    });
  });

  it('holds a follow-up until its person has reached the server, then sends both in one sync', async () => {
    await record(chosen({ via: 'normal' }));
    const refusing = server({ ...listing, postPeople: { status: 503 } });
    await sync(refusing.send);
    expect(refusing.postedFollowUps).toEqual([]);
    const api = server(listing);
    expect(await sync(api.send)).toBe('done');
    expect(api.calls.indexOf('POST /api/camp/people')).toBeLessThan(api.calls.indexOf('POST /api/camp/follow-ups'));
    expect(await store.followUps()).toEqual([]);
  });

  it('sends how long ago each field was changed, and shows the server\u2019s values once synced', async () => {
    await record(chosen({ oral: 'not_done' }), NO_FOLLOW_UP, NOW - 60_000);
    const api = server(listing);
    await sync(api.send);
    expect(api.postedFollowUps[0][0]).toMatchObject({
      id: PERSON_ID, campId: id(1), changes: { oral: { value: 'not_done', msAgo: 60_000 } },
    });
    expect(await store.followUps()).toEqual([]);
    expect((await personAt(1))!.person.followUp).toMatchObject({ oral: 'not_done' });
  });

  it('asks nothing about follow-ups when none are waiting', async () => {
    const api = server(listing);
    await sync(api.send);
    expect(api.calls).not.toContain('POST /api/camp/follow-ups');
  });

  it('keeps a refused follow-up with its reason, and sends it all afresh when saved again', async () => {
    await record(chosen({ via: 'normal' }));
    const people = [personData(personFields(1))];
    const refused = { status: 200, body: { results: [{ id: PERSON_ID, ok: false, status: 409, error: 'Newer.' }], people } };
    await sync(server({ ...listing, postFollowUps: refused }).send);
    expect(await queued()).toMatchObject({ state: 'refused', reason: 'Newer.' });
    // Saving without changing anything says "mine is right"
    expect(await record(await shownNow(), await shownNow(), NOW + 5000, 'Newer.')).toEqual({ ok: true });
    expect(await queued()).toMatchObject({ state: 'waiting', changes: { via: { value: 'normal', at: NOW + 5000 } } });
    expect((await queued()).reason).toBeUndefined();
  });

  it('offline leaves it waiting', async () => {
    await record(chosen({ via: 'normal' }));
    expect(await sync(server({ me: 'unreachable' }).send)).toBe('offline');
    expect(await queued()).toMatchObject({ state: 'waiting' });
  });

  it('refuses after the 72 hours, as person entry does', async () => {
    expect(await record(chosen({ via: 'normal' }), NO_FOLLOW_UP, NOW + 72 * HOUR)).toMatchObject({ ok: false });
    expect(await store.followUps()).toEqual([]);
  });
});

describe('follow-up for someone who has left the device', () => {
  // A manager's entry in another's camp is not kept once it has synced, and that can happen mid-typing
  it('is still saved and sent', async () => {
    await store.putCamp(stored(1, { state: 'synced', camp: onServer(1) }));
    await save(1);
    const opened = (await personAt(1))!;
    await sync(server({ list: { status: 200, body: { camps: [onServer(1)] } }, postPeople: { status: 200, body: { results: [{ id: id(101), ok: true, person: personData(personFields(1)) }], people: [] } } }).send);
    expect(await personAt(1)).toBeUndefined();
    const next = { ...NO_FOLLOW_UP, via: 'normal' };
    expect(await saveFollowUpOnDevice(store, 'u1', opened, next, NO_FOLLOW_UP, NOW)).toEqual({ ok: true });
    const api = server({ list: { status: 200, body: { camps: [onServer(1)] } } });
    await sync(api.send);
    expect(api.postedFollowUps[0][0]).toMatchObject({ id: id(101), campId: id(1) });
  });
});

describe('another creator’s camp', () => {
  const theirs = personData({ id: id(101), campId: id(1), screeningDate: '2027-01-02', name: 'Fetched Person', age: 40, sex: 'female', mobile: '9000000001' }) as DevicePersonData;

  it('fetches a camp’s people without storing them', async () => {
    const api = server({ people: { status: 200, body: { people: [theirs] } } });
    expect(await fetchCampPeople(api.send, 'u1', id(1))).toEqual([theirs]);
    expect(api.calls).toEqual([`GET /api/camp/people?as=u1&camp=${id(1)}`]);
    expect(await store.people()).toEqual([]);
  });

  it('answers null when offline or refused', async () => {
    for (const people of ['unreachable', { status: 409 }, { status: 200, body: {} }] as const) {
      expect(await fetchCampPeople(server({ people }).send, 'u1', id(1))).toBeNull();
    }
  });

  it('lets an unsent entry on the device win over the fetched one', () => {
    const here = { id: id(101), person: { ...theirs, name: 'Corrected Here' }, state: 'waiting' as const, savedBy: 'u1', savedByEmail: 'asha@x.in', changedAt: 5 };
    const other = { ...theirs, id: id(102), name: 'Second Person' };
    const list = withFetched([here], [theirs, other], 'u1');
    expect(list.map(p => [p.id, p.person.name, p.state])).toEqual([[id(101), 'Corrected Here', 'waiting'], [id(102), 'Second Person', 'synced']]);
    expect(withFetched([here], null, 'u1')).toEqual([here]);
  });

  const onDevice = (change: Partial<DevicePerson>): DevicePerson =>
    ({ id: id(101), person: theirs, state: 'waiting', savedBy: 'u1', savedByEmail: 'asha@x.in', changedAt: 5, ...change });

  it('shows the server’s follow-up on a person whose correction is still on the device', () => {
    const recorded = { ...theirs, followUp: { ...NO_FOLLOW_UP, via: 'abnormal' } };
    const [shown] = withFetched([onDevice({ state: 'refused', person: { ...theirs, name: 'Corrected Here' } })], [recorded], 'u1');
    expect(shown).toMatchObject({ state: 'refused', person: { name: 'Corrected Here', followUp: { via: 'abnormal' } } });
  });

  it('does not let another user’s unsent correction hide the person', () => {
    const list = withFetched([onDevice({ savedBy: 'u9', person: { ...theirs, name: 'Their Correction' } })], [theirs], 'u1');
    expect(list.map(p => [p.person.name, p.state])).toEqual([['Fetched Person', 'synced']]);
    // With nothing fetched it stays, to say that it is waiting
    expect(withFetched([onDevice({ savedBy: 'u9' })], null, 'u1')).toHaveLength(1);
  });

  it('keeps what is known of a fetched person when their details are corrected offline', async () => {
    const { score: _, checkScore: __, updatedAt: ___, ...bare } = theirs;
    const known = { ...theirs, followUp: { ...NO_FOLLOW_UP, via: 'normal' } };
    expect(await saveOnDevicePerson(store, 'u1', { ...bare, name: 'Corrected' }, QUESTIONS, false, false, NOW, known)).toEqual({ ok: true });
    const [saved] = await store.people();
    expect(saved).toMatchObject({ state: 'waiting', person: { name: 'Corrected', score: 4, followUp: { via: 'normal' } } });
    expect(saved.consentAt).toBeUndefined();
  });
});

describe('finding a person', () => {
  const found = (n: number, name: string, mobile: string) =>
    personData({ id: id(n), campId: id(1), screeningDate: '2027-01-02', name, age: 40, sex: 'female', mobile }) as DevicePersonData;
  const here = (n: number, name: string, mobile: string, change: Partial<DevicePerson> = {}): DevicePerson => ({
    id: id(n), person: found(n, name, mobile), state: 'synced', savedBy: 'u1', savedByEmail: 'asha@x.in', changedAt: 0, ...change,
  });
  const names = (r: { people: { name: string }[] }) => r.people.map(p => p.name);

  it('searches the server, by post so the text is in no address', async () => {
    const calls: [string, unknown][] = [];
    const send: Send = async (path, init) => {
      calls.push([path, init?.body]);
      return { status: 200, body: { people: [found(101, 'Asha Example', '9000000011')] } };
    };
    const result = await findPeople(send, 'u1', 'asha', []);
    expect([names(result), result.onlyDevice]).toEqual([['Asha Example'], false]);
    expect(calls).toEqual([['/api/camp/people/search', { as: 'u1', q: 'asha' }]]);
  });

  it('puts what is still waiting on this device first, over the server’s copy', async () => {
    const send: Send = async () => ({ status: 200, body: { people: [found(101, 'Asha Old', '9000000011')] } });
    const result = await findPeople(send, 'u1', 'asha', [
      here(101, 'Asha Corrected', '9000000011', { state: 'waiting' }),
      here(102, 'Asha Unsent', '9000000012', { state: 'waiting' }),
      here(103, 'Asha Synced', '9000000013'),
    ]);
    expect(names(result)).toEqual(['Asha Corrected', 'Asha Unsent']);
  });

  it('searches the device when offline, and says so', async () => {
    const device = [
      here(101, 'Asha Example', '9000000011'),
      here(102, 'Bina Example', '9000000022'),
      here(103, 'Asha Secret', '9000000033', { state: 'waiting', savedBy: 'u9' }),
    ];
    const result = await findPeople(async () => { throw new TypeError('Failed to fetch'); }, 'u1', 'asha', device);
    expect([names(result), result.onlyDevice]).toEqual([['Asha Example'], true]);
    const byMobile = await findPeople(async () => ({ status: 429, body: null }), 'u1', '+91 90000 00022', device);
    expect([names(byMobile), byMobile.onlyDevice]).toEqual([['Bina Example'], true]);
  });
});

describe('the list held for another creator’s camp', () => {
  const want = { campId: 'c1', userId: 'u1' };
  function keeper() {
    const answers: ((people: string[] | null) => void)[] = [];
    let held: HeldList<string[]> | undefined;
    const keep = campListKeeper<string[]>(() => new Promise(resolve => answers.push(resolve)), next => { held = next; });
    return { keep, answers, held: () => held };
  }
  const settle = () => new Promise(resolve => setTimeout(resolve, 0));

  it('is forgotten once its camp is left, so an older one is never shown again', async () => {
    const { keep, answers, held } = keeper();
    keep.open(want);
    const first = keep.refresh();
    answers[0](['old']);
    await first;
    keep.open(want);
    expect(held()?.people).toEqual(['old']);
    keep.open(null);
    expect(held()).toBeUndefined();
    keep.open(want);
    expect(held()).toBeUndefined();
  });

  it('is not called fetched until the newest answer is in', async () => {
    const { keep, answers, held } = keeper();
    keep.open(want);
    let done = false;
    void keep.refresh().then(() => { done = true; });
    void keep.refresh();
    answers[0](['older']);
    await settle();
    expect([done, held()]).toEqual([false, undefined]);
    answers[1](['newer']);
    await settle();
    expect([done, held()?.people]).toEqual([true, ['newer']]);
  });

  it('ignores an answer for a camp since left, and asks nothing with none open', async () => {
    const { keep, answers, held } = keeper();
    keep.open(want);
    const first = keep.refresh();
    keep.open({ campId: 'c2', userId: 'u1' });
    answers[0](['other camp']);
    await first;
    expect(held()).toBeUndefined();
    keep.open(null);
    await keep.refresh();
    expect(answers).toHaveLength(1);
  });
});
