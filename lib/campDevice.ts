/**
 * What the device keeps so that camps can be entered without internet (IndexedDB).
 * No server imports: this is part of the browser bundle.
 */
import type { Camp, CampFields } from './campFields';
import type { Role } from './staffAuth';

export type EntryState = 'waiting' | 'synced' | 'refused';

export interface DeviceCamp {
  id: string;
  camp: CampFields & Partial<Camp>;
  state: EntryState;
  /** Who saved it here, and so the only person it may be sent as */
  savedBy: string;
  savedByEmail: string;
  changedAt: number;
  /** Why the server refused it */
  reason?: string;
}

export interface DeviceUser {
  id: string;
  email: string;
  role: Role;
  district: string | null;
  signedInAt: number;
}

type MetaKey = 'lastSyncAt' | 'signOutPending';

export type SaveOutcome = 'saved' | 'signin' | 'theirs';

export interface DeviceStore {
  user(): Promise<DeviceUser | null>;
  /**
   * Unless this is the same person as before, every synced camp is dropped: it was fetched for another.
   * With `ifSignOuts`, does nothing and answers false if anyone has signed out since that was read.
   */
  setUser(user: DeviceUser, ifSignOuts?: number): Promise<boolean>;
  /** Updates the person already signed in here; false if that is no longer them. */
  refreshUser(user: DeviceUser): Promise<boolean>;
  /** How many sign-outs this device has seen */
  signOuts(): Promise<number>;
  /** Saves what `userId` typed, unless they are no longer signed in or it would replace another's unsynced camp. */
  saveCamp(userId: string, id: string, build: (before?: DeviceCamp) => DeviceCamp): Promise<SaveOutcome>;
  /** Signing out: drops the user and every synced camp. Unsynced entries are never dropped. */
  forgetUser(): Promise<void>;
  camps(): Promise<DeviceCamp[]>;
  camp(id: string): Promise<DeviceCamp | undefined>;
  putCamp(entry: DeviceCamp): Promise<void>;
  /** Writes the entry only if it was not changed since, and `userId` is still signed in here. */
  swapCamp(userId: string, entry: DeviceCamp, ifChangedAt: number): Promise<void>;
  /** Replaces the synced camps with the server's list, leaving unsynced ones, if `userId` is still signed in. */
  replaceSynced(userId: string, entries: DeviceCamp[]): Promise<void>;
  /** Marks the sign-out made at `at` as finished, unless a newer one has been made since. */
  clearSignOut(at: number): Promise<void>;
  get<T>(key: MetaKey): Promise<T | undefined>;
  set(key: MetaKey, value: unknown): Promise<void>;
}

export const OFFLINE_MS = 72 * 60 * 60 * 1000;

export const withinOfflineWindow = (user: DeviceUser | null, now: number): boolean =>
  Boolean(user) && now - user!.signedInAt < OFFLINE_MS;

function open(factory: IDBFactory): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = factory.open('camp', 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore('camps', { keyPath: 'id' });
      request.result.createObjectStore('meta');
    };
    request.onsuccess = () => {
      const db = request.result;
      // A newer version of the app is upgrading the database: step aside, and load that version
      db.onversionchange = () => {
        db.close();
        globalThis.location?.reload();
      };
      resolve(db);
    };
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(new Error('An older copy of this page is still open'));
  });
}

function dropSynced(camps: IDBObjectStore) {
  const all = camps.getAll();
  all.onsuccess = () => {
    for (const entry of all.result as DeviceCamp[]) if (entry.state === 'synced') camps.delete(entry.id);
  };
}

export async function openDeviceStore(factory?: IDBFactory): Promise<DeviceStore> {
  const db = await open(factory ?? indexedDB);

  /** Runs `work` in the same transaction as the check, so a sign-out cannot slip in between. */
  const whileSignedIn = (userId: string, meta: IDBObjectStore, work: () => void) => {
    const current = meta.get('user');
    current.onsuccess = () => {
      if (current.result?.id === userId) work();
    };
  };

  /** Resolves when the transaction has committed, so "saved" means on disk. */
  function run<T>(mode: IDBTransactionMode, work: (camps: IDBObjectStore, meta: IDBObjectStore) => IDBRequest<T> | void): Promise<T> {
    return new Promise((resolve, reject) => {
      const transaction = db.transaction(['camps', 'meta'], mode);
      const request = work(transaction.objectStore('camps'), transaction.objectStore('meta'));
      transaction.oncomplete = () => resolve(request ? request.result : (undefined as T));
      transaction.onerror = transaction.onabort = () => reject(transaction.error);
    });
  }

  const signOuts = async () => (await run<number>('readonly', (_, meta) => meta.get('signOuts'))) ?? 0;

  return {
    signOuts,
    refreshUser: async user => {
      let done = false;
      await run('readwrite', (_, meta) =>
        whileSignedIn(user.id, meta, () => {
          meta.put(user, 'user');
          done = true;
        })
      );
      return done;
    },
    saveCamp: async (userId, id, build) => {
      let outcome: SaveOutcome = 'signin';
      await run('readwrite', (camps, meta) =>
        whileSignedIn(userId, meta, () => {
          const current = camps.get(id);
          current.onsuccess = () => {
            const before: DeviceCamp | undefined = current.result;
            if (before && before.state !== 'synced' && before.savedBy !== userId) outcome = 'theirs';
            else {
              camps.put(build(before));
              outcome = 'saved';
            }
          };
        })
      );
      return outcome;
    },
    user: async () => (await run('readonly', (_, meta) => meta.get('user'))) ?? null,
    setUser: async (user, ifSignOuts) => {
      let done = false;
      await run('readwrite', (camps, meta) => {
        const count = meta.get('signOuts');
        const before = meta.get('user');
        before.onsuccess = () => {
          if (ifSignOuts !== undefined && (count.result ?? 0) !== ifSignOuts) return;
          // Also when nobody is recorded: a sync may have written after the sign-out
          if (before.result?.id !== user.id) {
            dropSynced(camps);
            meta.delete('lastSyncAt');
          }
          meta.put(user, 'user');
          done = true;
        };
      });
      return done;
    },
    forgetUser: () =>
      run('readwrite', (camps, meta) => {
        dropSynced(camps);
        meta.delete('user');
        meta.delete('lastSyncAt');
        const count = meta.get('signOuts');
        count.onsuccess = () => void meta.put((count.result ?? 0) + 1, 'signOuts');
      }),
    camps: () => run('readonly', camps => camps.getAll()),
    camp: id => run('readonly', camps => camps.get(id)),
    putCamp: async entry => void (await run('readwrite', camps => camps.put(entry))),
    swapCamp: (userId, entry, ifChangedAt) =>
      run('readwrite', (camps, meta) =>
        whileSignedIn(userId, meta, () => {
          const current = camps.get(entry.id);
          current.onsuccess = () => {
            if (current.result?.changedAt === ifChangedAt) camps.put(entry);
          };
        })
      ),
    replaceSynced: (userId, entries) =>
      run('readwrite', (camps, meta) =>
        whileSignedIn(userId, meta, () => {
          const all = camps.getAll();
          all.onsuccess = () => {
            const local = new Map((all.result as DeviceCamp[]).map(c => [c.id, c]));
            const listed = new Set(entries.map(c => c.id));
            for (const c of local.values()) if (c.state === 'synced' && !listed.has(c.id)) camps.delete(c.id);
            for (const c of entries) if ((local.get(c.id)?.state ?? 'synced') === 'synced') camps.put(c);
          };
        })
      ),
    clearSignOut: at =>
      run('readwrite', (_, meta) => {
        const pending = meta.get('signOutPending');
        pending.onsuccess = () => {
          if (pending.result === at) meta.put(0, 'signOutPending');
        };
      }),
    get: <T,>(key: MetaKey) => run<T>('readonly', (_, meta) => meta.get(key)),
    set: async (key, value) => void (await run('readwrite', (_, meta) => meta.put(value, key))),
  };
}
