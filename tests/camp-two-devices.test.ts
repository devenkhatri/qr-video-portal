/** Two phones with one sign-in, each with its own store, against the real server functions and a faked Sheet. */
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { openDeviceStore, type DeviceStore } from '@/lib/campDevice';
import { listOwnPeople, saveFollowUpsAndList, savePeople, savePeopleAndList } from '@/lib/campPeople';
import { listCamps, saveCamps } from '@/lib/camps';
import { followUpOf, saveFollowUpOnDevice, saveOnDevicePerson, syncCamps, type Send, type ServerBody } from '@/lib/campSync';
import type { FollowUp } from '@/lib/followUp';
import { SCREENING_QUESTIONS } from '@/lib/screening';
import type { Staff } from '@/lib/staffAuth';
import { fakeSheet } from './helpers/fakeSheets';
import { fakeSupabase } from './helpers/fakeSupabase';
import { seedRegistrations } from './helpers/registrations';

vi.mock('@/lib/supabase', async () => {
  const { fakeSupabase } = await import('./helpers/fakeSupabase');
  return { getSupabase: () => fakeSupabase.client };
});

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const ASHA: Staff = { id: 'u1', email: 'asha@x.in', role: 'camp_creator', district: 'Mehsana' };
const camp = {
  id: id(900), date: '2027-01-02', country: 'India', state: 'Gujarat', district: 'Mehsana', taluka: 'Visnagar',
  phc: 'Jagudan', village: '', campType: 'all', organiser: '', supporter: '',
};
const questions = SCREENING_QUESTIONS.map(q => ({ id: q.id, weight: q.weight, text: q.text }));
const answers = Object.fromEntries(SCREENING_QUESTIONS.map(q => [q.id, q.id === 4]));
const details = {
  id: id(101), campId: id(900), screeningDate: '2027-01-02', name: 'Test Person', age: 40, sex: 'female' as const,
  mobile: '9000000001', answers,
};

const send: Send = async (path, init) => {
  const body = init?.body as { camps?: unknown; people?: unknown; followUps?: unknown } | undefined;
  const post = init?.method === 'POST';
  const ok = (value: unknown) => ({ status: 200, body: JSON.parse(JSON.stringify(value)) as ServerBody });
  if (path === '/api/camp/me') return ok({ ...ASHA, signedInMsAgo: 1000 });
  if (path === '/api/camp/screening') return ok({ questions });
  if (path.startsWith('/api/camp/camps')) return ok({ camps: await listCamps(ASHA) });
  if (path === '/api/camp/follow-ups') return ok(await saveFollowUpsAndList(ASHA, body!.followUps, null));
  return ok(post ? await savePeopleAndList(ASHA, body!.people, null) : { people: await listOwnPeople(ASHA) });
};

const START = Date.parse('2027-01-02T04:00:00.000Z');
const at = (minutes: number) => vi.setSystemTime(START + minutes * 60_000);

async function phone() {
  const store = await openDeviceStore(new IDBFactory());
  await store.setUser({ ...ASHA, signedInAt: Date.now() });
  await sync(store);
  return store;
}
const sync = (store: DeviceStore) => syncCamps(store, send, () => Date.now());
const personOn = async (store: DeviceStore) => (await store.people()).find(p => p.id === id(101))!;
const queuedOn = async (store: DeviceStore) => (await store.followUps())[0];
const shownOn = async (store: DeviceStore) => followUpOf(await personOn(store), await queuedOn(store));
async function record(store: DeviceStore, change: Partial<FollowUp>, seen?: string) {
  const shown = await shownOn(store);
  return saveFollowUpOnDevice(store, 'u1', await personOn(store), { ...shown, ...change }, shown, Date.now(), seen);
}
const sheet = () => {
  const [head, row] = fakeSheet.rows('camp_people');
  return Object.fromEntries(head.map((h, i) => [h, row[i] ?? '']));
};

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  at(0);
  fakeSheet.reset();
  fakeSupabase.reset();
  seedRegistrations();
  await saveCamps(ASHA, [camp], null);
  await savePeople(ASHA, [{ ...details, editedMsAgo: 0, consentMsAgo: 0, deviceScore: 4 }], null);
});
afterEach(() => vi.useRealTimers());

describe('two phones recording the same person', () => {
  async function refusedOnA() {
    const a = await phone();
    const b = await phone();
    at(1);
    await record(a, { via: 'abnormal' });
    at(2);
    await record(b, { via: 'normal' });
    await sync(b);
    at(3);
    await sync(a);
    expect(await queuedOn(a)).toMatchObject({ state: 'refused' });
    return a;
  }

  it('a save by someone who has not seen the refusal does not overwrite the newer result', async () => {
    const a = await refusedOnA();
    at(4);
    // The outcome question, still on screen from before the sync
    await record(a, { outcome: 'pre_cancer' });
    await sync(a);
    expect(sheet().via_exam).toBe('normal');
    expect(await queuedOn(a)).toMatchObject({ state: 'refused' });
  });

  it('a save after seeing the refusal sends this phone\u2019s values as new', async () => {
    const a = await refusedOnA();
    at(4);
    await record(a, {}, (await queuedOn(a)).reason);
    await sync(a);
    expect(sheet().via_exam).toBe('abnormal');
    expect(await a.followUps()).toEqual([]);
  });

  it('the same value entered later still counts as the latest', async () => {
    at(0);
    await saveFollowUpsAndList(ASHA, [{ id: id(101), campId: id(900), changes: { via: { value: 'normal', msAgo: 0 } } }], null);
    const a = await phone();
    at(5);
    await record(a, { via: 'abnormal' });
    at(10);
    await saveFollowUpsAndList(ASHA, [{ id: id(101), campId: id(900), changes: { via: { value: 'normal', msAgo: 0 } } }], null);
    await sync(a);
    expect(sheet().via_exam).toBe('normal');
    expect(await queuedOn(a)).toMatchObject({ state: 'refused' });
  });

  it('shows a synced result even when that person\u2019s details correction was refused', async () => {
    const a = await phone();
    const b = await phone();
    const correct = async (store: DeviceStore, name: string) => {
      const { answers: _, ...bare } = details;
      await saveOnDevicePerson(store, 'u1', { ...bare, name }, { questions }, false, false, Date.now());
    };
    at(1);
    await correct(a, 'Older Name');
    at(2);
    await correct(b, 'Newer Name');
    await sync(b);
    at(3);
    await sync(a);
    expect(await personOn(a)).toMatchObject({ state: 'refused' });
    await record(a, { breast: 'abnormal' });
    await sync(a);
    expect(sheet().breast_exam).toBe('abnormal');
    expect((await shownOn(a)).breast).toBe('abnormal');
    // Their own unsent correction is still there
    expect((await personOn(a)).person.name).toBe('Older Name');
  });

  it('drops a synced entry left behind, so it cannot hide newer values', async () => {
    const a = await phone();
    await record(a, { via: 'abnormal' });
    const drop = vi.spyOn(a, 'dropSyncedFollowUps').mockResolvedValueOnce(undefined);
    await sync(a);
    drop.mockRestore();
    await sync(a);
    expect(await a.followUps()).toEqual([]);
  });
});
