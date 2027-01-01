import { IDBFactory } from 'fake-indexeddb';
import { describe, expect, it } from 'vitest';
import { openDeviceStore, withinOfflineWindow, type DeviceCamp, type DeviceFollowUp, type DevicePerson, type DeviceUser, type EntryState } from '@/lib/campDevice';

const HOUR = 60 * 60 * 1000;
const ASHA: DeviceUser = { id: 'u1', email: 'asha@x.in', role: 'camp_creator', district: 'Mehsana', signedInAt: 1000 };
const RAVI: DeviceUser = { ...ASHA, id: 'u2', email: 'ravi@x.in' };

const entry = (id: string, state: EntryState): DeviceCamp => ({
  id, state, savedBy: 'u1', savedByEmail: 'asha@x.in', changedAt: 1,
  camp: { id, date: '2027-01-02', country: 'India', state: 'Gujarat', district: 'Mehsana', taluka: 'Visnagar',
    phc: 'Jagudan', village: '', campType: 'all', organiser: '', supporter: '' },
});

async function filled(factory = new IDBFactory()) {
  const store = await openDeviceStore(factory);
  await store.setUser(ASHA);
  for (const state of ['waiting', 'synced', 'refused'] as const) await store.putCamp(entry(state, state));
  return store;
}
const ids = async (store: Awaited<ReturnType<typeof openDeviceStore>>) => (await store.camps()).map(c => c.id).sort();

describe('the device store', () => {
  it('keeps camps after the store is opened again', async () => {
    const factory = new IDBFactory();
    await filled(factory);
    const again = await openDeviceStore(factory);
    expect(await ids(again)).toEqual(['refused', 'synced', 'waiting']);
    expect(await again.user()).toEqual(ASHA);
    expect(await again.camp('waiting')).toEqual(entry('waiting', 'waiting'));
  });

  it('keeps small values', async () => {
    const store = await filled();
    await store.set('lastSyncAt', 5);
    expect(await store.get('lastSyncAt')).toBe(5);
    expect(await store.get('signOutPending')).toBeUndefined();
  });

  it('drops synced camps but keeps waiting and refused ones when another person signs in', async () => {
    const store = await filled();
    await store.set('lastSyncAt', 5);
    await store.setUser(RAVI);
    expect(await ids(store)).toEqual(['refused', 'waiting']);
    expect(await store.get('lastSyncAt')).toBeUndefined();
  });

  it('keeps synced camps when the same person signs in again', async () => {
    const store = await filled();
    await store.setUser({ ...ASHA, signedInAt: 2000 });
    expect(await ids(store)).toEqual(['refused', 'synced', 'waiting']);
    expect((await store.user())?.signedInAt).toBe(2000);
  });

  it('forgetting the user keeps waiting and refused camps', async () => {
    const store = await filled();
    await store.forgetUser();
    expect(await store.user()).toBeNull();
    expect(await ids(store)).toEqual(['refused', 'waiting']);
  });

  it('drops synced camps left behind when no one is recorded as signed in', async () => {
    const store = await filled();
    await store.forgetUser();
    await store.putCamp(entry('late', 'synced'));
    await store.setUser(RAVI);
    expect(await ids(store)).toEqual(['refused', 'waiting']);
  });

  it('takes the server list only for the person still signed in', async () => {
    const store = await filled();
    await store.replaceSynced('u1', [entry('fresh', 'synced')]);
    expect(await ids(store)).toEqual(['fresh', 'refused', 'waiting']);
    await store.forgetUser();
    await store.replaceSynced('u1', [entry('late', 'synced')]);
    await store.setUser(RAVI);
    await store.replaceSynced('u1', [entry('late', 'synced')]);
    expect(await ids(store)).toEqual(['refused', 'waiting']);
  });

  it('settles a camp only if it is unchanged and the same person is signed in', async () => {
    const store = await filled();
    await store.swapCamp('u1', { ...entry('waiting', 'synced') }, 99);
    await store.swapCamp('u2', { ...entry('waiting', 'synced') }, 1);
    expect((await store.camp('waiting'))?.state).toBe('waiting');
    await store.swapCamp('u1', { ...entry('waiting', 'synced') }, 1);
    expect((await store.camp('waiting'))?.state).toBe('synced');
  });

  it('steps aside for a newer version of the database instead of blocking it', async () => {
    const factory = new IDBFactory();
    await openDeviceStore(factory);
    const opened = await new Promise(resolve => {
      const request = factory.open('camp', 4);
      request.onsuccess = () => resolve('opened');
      request.onblocked = () => resolve('blocked');
    });
    expect(opened).toBe('opened');
  });

  it('rejects when storage cannot be opened', async () => {
    const denied = { open: () => { throw new Error('denied'); } } as unknown as IDBFactory;
    await expect(openDeviceStore(denied)).rejects.toThrow('denied');
  });

  it('allows offline work for 72 hours after sign-in and no longer', () => {
    expect(withinOfflineWindow(ASHA, 1000 + 72 * HOUR - 1)).toBe(true);
    expect(withinOfflineWindow(ASHA, 1000 + 72 * HOUR)).toBe(false);
    expect(withinOfflineWindow(null, 1000)).toBe(false);
  });
});

const person = (id: string, state: EntryState): DevicePerson => ({
  id, state, savedBy: 'u1', savedByEmail: 'asha@x.in', changedAt: 1,
  person: { id, campId: 'c1', screeningDate: '2027-01-02', name: 'Test Person', age: 40, sex: 'female', mobile: '9000000001' },
});
async function withPeople() {
  const store = await filled();
  for (const state of ['waiting', 'synced', 'refused'] as const) await store.putPerson(person(state, state));
  await store.set('draft', { userId: 'u1' });
  await store.set('screening', { questions: [] });
  return store;
}
const peopleIds = async (store: Awaited<ReturnType<typeof openDeviceStore>>) => (await store.people()).map(p => p.id).sort();

describe('people on the device', () => {
  it('upgrades a version 1 database without losing waiting camps', async () => {
    const factory = new IDBFactory();
    await new Promise<void>((resolve, reject) => {
      const request = factory.open('camp', 1);
      request.onupgradeneeded = () => {
        request.result.createObjectStore('camps', { keyPath: 'id' }).put(entry('waiting', 'waiting'));
        request.result.createObjectStore('meta').put(ASHA, 'user');
      };
      request.onsuccess = () => {
        request.result.close();
        resolve();
      };
      request.onerror = () => reject(request.error);
    });
    const store = await openDeviceStore(factory);
    expect(await ids(store)).toEqual(['waiting']);
    expect(await store.user()).toEqual(ASHA);
    expect(await store.people()).toEqual([]);
  });

  it('drops synced people and the draft at sign-out, keeping unsynced people', async () => {
    const store = await withPeople();
    await store.forgetUser();
    expect(await peopleIds(store)).toEqual(['refused', 'waiting']);
    expect(await store.get('draft')).toBeUndefined();
    expect(await store.get('screening')).toEqual({ questions: [] });
  });

  it('does the same when another person signs in', async () => {
    const store = await withPeople();
    await store.setUser(RAVI);
    expect(await peopleIds(store)).toEqual(['refused', 'waiting']);
    expect(await store.get('draft')).toBeUndefined();
  });

  it('keeps synced people and the draft when the same person signs in again', async () => {
    const store = await withPeople();
    await store.setUser({ ...ASHA, signedInAt: 2000 });
    expect(await peopleIds(store)).toEqual(['refused', 'synced', 'waiting']);
    expect(await store.get('draft')).toEqual({ userId: 'u1' });
  });
});

const followUp = (id: string, state: EntryState): DeviceFollowUp => ({
  id, state, savedBy: 'u1', savedByEmail: 'asha@x.in', changedAt: 1, campId: 'c1',
  changes: { via: { value: 'normal', at: 1 } },
});
const followUpIds = async (store: Awaited<ReturnType<typeof openDeviceStore>>) => (await store.followUps()).map(f => f.id).sort();

describe('follow-up changes on the device', () => {
  async function withFollowUps() {
    const store = await filled();
    for (const state of ['waiting', 'synced', 'refused'] as const) {
      await store.saveFollowUp('u1', state, () => followUp(state, state));
    }
    return store;
  }

  it('upgrading from version 2 keeps waiting camps and people', async () => {
    const factory = new IDBFactory();
    await new Promise<void>((resolve, reject) => {
      const request = factory.open('camp', 2);
      request.onupgradeneeded = () => {
        request.result.createObjectStore('camps', { keyPath: 'id' }).put(entry('waiting', 'waiting'));
        request.result.createObjectStore('people', { keyPath: 'id' }).put(person('waiting', 'waiting'));
        request.result.createObjectStore('meta').put(ASHA, 'user');
      };
      request.onsuccess = () => {
        request.result.close();
        resolve();
      };
      request.onerror = () => reject(request.error);
    });
    const store = await openDeviceStore(factory);
    expect(await ids(store)).toEqual(['waiting']);
    expect(await peopleIds(store)).toEqual(['waiting']);
    expect(await store.followUps()).toEqual([]);
  });

  it('keeps a waiting follow-up through sign-out and a change of user', async () => {
    const store = await withFollowUps();
    await store.forgetUser();
    expect(await followUpIds(store)).toEqual(['refused', 'waiting']);
    await store.setUser(RAVI);
    expect(await followUpIds(store)).toEqual(['refused', 'waiting']);
  });

  it('does not replace another user\u2019s unsent follow-up', async () => {
    const store = await withFollowUps();
    await store.setUser(RAVI);
    expect(await store.saveFollowUp('u2', 'waiting', () => followUp('waiting', 'waiting'))).toBe('theirs');
    expect(await store.saveFollowUp('u1', 'waiting', () => followUp('waiting', 'waiting'))).toBe('signin');
  });

  it('drops the synced ones, only for the person still signed in', async () => {
    const store = await withFollowUps();
    await store.dropSyncedFollowUps('u2');
    expect(await followUpIds(store)).toEqual(['refused', 'synced', 'waiting']);
    await store.dropSyncedFollowUps('u1');
    expect(await followUpIds(store)).toEqual(['refused', 'waiting']);
  });
});
