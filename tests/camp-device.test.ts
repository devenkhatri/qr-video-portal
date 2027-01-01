import { IDBFactory } from 'fake-indexeddb';
import { describe, expect, it } from 'vitest';
import { openDeviceStore, withinOfflineWindow, type DeviceCamp, type DeviceUser, type EntryState } from '@/lib/campDevice';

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

  it('removes one camp and keeps small values', async () => {
    const store = await filled();
    await store.removeCamp('synced');
    await store.set('lastSyncAt', 5);
    expect(await ids(store)).toEqual(['refused', 'waiting']);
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
