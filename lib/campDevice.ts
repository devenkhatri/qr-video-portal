/**
 * What the device keeps so that camps can be entered without internet (IndexedDB).
 * No server imports: this is part of the browser bundle.
 */
import type { Camp, CampFields } from './campFields';
import type { DevicePersonData } from './campPeople';
import type { FollowField } from './followUp';
import type { PersonFields } from './personFields';
import type { Role } from './staffAuth';

export type EntryState = 'waiting' | 'synced' | 'refused';

/** What camps and people share: where an entry stands, and who saved it. */
export interface Entry {
  id: string;
  state: EntryState;
  /** Who saved it here, and so the only person it may be sent as */
  savedBy: string;
  savedByEmail: string;
  changedAt: number;
  /** Why the server refused it */
  reason?: string;
}

export interface DeviceCamp extends Entry {
  camp: CampFields & Partial<Camp>;
}

export interface DevicePerson extends Entry {
  /** Holds the answers only until it has synced */
  person: PersonFields & Partial<DevicePersonData>;
  /** When the consent box was ticked, for someone entered on this device */
  consentAt?: number;
}

/** Follow-up fields changed here and not yet on the server; `id` is the person's. */
export interface DeviceFollowUp extends Entry {
  campId: string;
  changes: Partial<Record<FollowField, { value: string; at: number }>>;
}

export interface DeviceUser {
  id: string;
  email: string;
  role: Role;
  district: string | null;
  signedInAt: number;
}

/** `screening`: the questions. `draft`: a person half typed, which holds health details. */
type MetaKey = 'lastSyncAt' | 'signOutPending' | 'screening' | 'draft';

export type SaveOutcome = 'saved' | 'signin' | 'theirs';

export interface DeviceStore {
  user(): Promise<DeviceUser | null>;
  /**
   * Unless this is the same person as before, synced entries and the draft are dropped: they were another's.
   * With `ifSignOuts`, does nothing and answers false if anyone has signed out since that was read.
   */
  setUser(user: DeviceUser, ifSignOuts?: number): Promise<boolean>;
  /** Updates the person already signed in here; false if that is no longer them. */
  refreshUser(user: DeviceUser): Promise<boolean>;
  /** How many sign-outs this device has seen */
  signOuts(): Promise<number>;
  /** Saves what `userId` typed, unless they are no longer signed in or it would replace another's unsynced camp. */
  saveCamp(userId: string, id: string, build: (before?: DeviceCamp) => DeviceCamp): Promise<SaveOutcome>;
  /** Signing out: drops the user, the draft and every synced entry. Unsynced entries are never dropped. */
  forgetUser(): Promise<void>;
  camps(): Promise<DeviceCamp[]>;
  camp(id: string): Promise<DeviceCamp | undefined>;
  putCamp(entry: DeviceCamp): Promise<void>;
  /** Writes the entry only if it was not changed since, and `userId` is still signed in here. */
  swapCamp(userId: string, entry: DeviceCamp, ifChangedAt: number): Promise<void>;
  /** Replaces the synced camps with the server's list, leaving unsynced ones, if `userId` is still signed in. */
  replaceSynced(userId: string, entries: DeviceCamp[]): Promise<void>;
  people(): Promise<DevicePerson[]>;
  putPerson(entry: DevicePerson): Promise<void>;
  /** As `saveCamp`, `swapCamp` and `replaceSynced`, for people. */
  savePerson(userId: string, id: string, build: (before?: DevicePerson) => DevicePerson): Promise<SaveOutcome>;
  swapPerson(userId: string, entry: DevicePerson, ifChangedAt: number): Promise<void>;
  replaceSyncedPeople(userId: string, entries: DevicePerson[]): Promise<void>;
  followUps(): Promise<DeviceFollowUp[]>;
  saveFollowUp(userId: string, id: string, build: (before?: DeviceFollowUp) => DeviceFollowUp): Promise<SaveOutcome>;
  swapFollowUp(userId: string, entry: DeviceFollowUp, ifChangedAt: number): Promise<void>;
  /** Once the server's list holds them, if `userId` is still signed in. */
  dropSyncedFollowUps(userId: string): Promise<void>;
  /**
   * Puts the server's follow-up on the people here, if `userId` is still signed in. Also on those with
   * unsent details, which stay as they are: otherwise a synced result would look lost.
   */
  takeFollowUps(userId: string, people: Pick<DevicePersonData, 'id' | 'followUp'>[]): Promise<void>;
  /** Marks the sign-out made at `at` as finished, unless a newer one has been made since. */
  clearSignOut(at: number): Promise<void>;
  /** Keeps a half-typed person, or with null drops it; ignored unless `userId` is signed in here. */
  saveDraft(userId: string, draft: object | null): Promise<void>;
  get<T>(key: MetaKey): Promise<T | undefined>;
  set(key: MetaKey, value: unknown): Promise<void>;
}

export const OFFLINE_MS = 72 * 60 * 60 * 1000;

export const withinOfflineWindow = (user: DeviceUser | null, now: number): boolean =>
  Boolean(user) && now - user!.signedInAt < OFFLINE_MS;

function open(factory: IDBFactory): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = factory.open('camp', 3);
    request.onupgradeneeded = event => {
      // Only what this device does not have yet: waiting entries must survive an upgrade
      if (event.oldVersion < 1) {
        request.result.createObjectStore('camps', { keyPath: 'id' });
        request.result.createObjectStore('meta');
      }
      if (event.oldVersion < 2) request.result.createObjectStore('people', { keyPath: 'id' });
      if (event.oldVersion < 3) request.result.createObjectStore('followUps', { keyPath: 'id' });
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

function dropSynced(entries: IDBObjectStore) {
  const all = entries.getAll();
  all.onsuccess = () => {
    for (const entry of all.result as Entry[]) if (entry.state === 'synced') entries.delete(entry.id);
  };
}

interface Stores {
  camps: IDBObjectStore;
  people: IDBObjectStore;
  followUps: IDBObjectStore;
  meta: IDBObjectStore;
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
  function run<T>(mode: IDBTransactionMode, work: (stores: Stores) => IDBRequest<T> | void): Promise<T> {
    return new Promise((resolve, reject) => {
      const transaction = db.transaction(['camps', 'people', 'followUps', 'meta'], mode);
      const request = work({
        camps: transaction.objectStore('camps'),
        people: transaction.objectStore('people'),
        followUps: transaction.objectStore('followUps'),
        meta: transaction.objectStore('meta'),
      });
      transaction.oncomplete = () => resolve(request ? request.result : (undefined as T));
      transaction.onerror = transaction.onabort = () => reject(transaction.error);
    });
  }

  type Kind = 'camps' | 'people' | 'followUps';

  async function save<E extends Entry>(kind: Kind, userId: string, id: string, build: (before?: E) => E): Promise<SaveOutcome> {
    let outcome: SaveOutcome = 'signin';
    await run('readwrite', stores =>
      whileSignedIn(userId, stores.meta, () => {
        const current = stores[kind].get(id);
        current.onsuccess = () => {
          const before: E | undefined = current.result;
          if (before && before.state !== 'synced' && before.savedBy !== userId) outcome = 'theirs';
          else {
            stores[kind].put(build(before));
            outcome = 'saved';
          }
        };
      })
    );
    return outcome;
  }

  const swap = (kind: Kind, userId: string, entry: Entry, ifChangedAt: number): Promise<void> =>
    run('readwrite', stores =>
      whileSignedIn(userId, stores.meta, () => {
        const current = stores[kind].get(entry.id);
        current.onsuccess = () => {
          if (current.result?.changedAt === ifChangedAt) stores[kind].put(entry);
        };
      })
    );

  const replace = (kind: Kind, userId: string, entries: Entry[]): Promise<void> =>
    run('readwrite', stores =>
      whileSignedIn(userId, stores.meta, () => {
        const all = stores[kind].getAll();
        all.onsuccess = () => {
          const local = new Map((all.result as Entry[]).map(e => [e.id, e]));
          const listed = new Set(entries.map(e => e.id));
          for (const e of local.values()) if (e.state === 'synced' && !listed.has(e.id)) stores[kind].delete(e.id);
          for (const e of entries) if ((local.get(e.id)?.state ?? 'synced') === 'synced') stores[kind].put(e);
        };
      })
    );

  const signOuts = async () => (await run<number>('readonly', ({ meta }) => meta.get('signOuts'))) ?? 0;

  return {
    signOuts,
    refreshUser: async user => {
      let done = false;
      await run('readwrite', ({ meta }) =>
        whileSignedIn(user.id, meta, () => {
          meta.put(user, 'user');
          done = true;
        })
      );
      return done;
    },
    saveCamp: (userId, id, build) => save('camps', userId, id, build),
    savePerson: (userId, id, build) => save('people', userId, id, build),
    user: async () => (await run('readonly', ({ meta }) => meta.get('user'))) ?? null,
    setUser: async (user, ifSignOuts) => {
      let done = false;
      await run('readwrite', ({ camps, people, followUps, meta }) => {
        const count = meta.get('signOuts');
        const before = meta.get('user');
        before.onsuccess = () => {
          if (ifSignOuts !== undefined && (count.result ?? 0) !== ifSignOuts) return;
          // Also when nobody is recorded: a sync may have written after the sign-out
          if (before.result?.id !== user.id) {
            dropSynced(camps);
            dropSynced(people);
            dropSynced(followUps);
            meta.delete('lastSyncAt');
            // Nobody recorded is also how an ended sign-in looks; their own draft is kept for them
            const draft = meta.get('draft');
            draft.onsuccess = () => {
              if (draft.result && draft.result.userId !== user.id) meta.delete('draft');
            };
          }
          meta.put(user, 'user');
          done = true;
        };
      });
      return done;
    },
    forgetUser: () =>
      run('readwrite', ({ camps, people, followUps, meta }) => {
        dropSynced(camps);
        dropSynced(people);
        dropSynced(followUps);
        meta.delete('user');
        meta.delete('lastSyncAt');
        meta.delete('draft');
        const count = meta.get('signOuts');
        count.onsuccess = () => void meta.put((count.result ?? 0) + 1, 'signOuts');
      }),
    camps: () => run('readonly', ({ camps }) => camps.getAll()),
    camp: id => run('readonly', ({ camps }) => camps.get(id)),
    putCamp: async entry => void (await run('readwrite', ({ camps }) => camps.put(entry))),
    people: () => run('readonly', ({ people }) => people.getAll()),
    putPerson: async entry => void (await run('readwrite', ({ people }) => people.put(entry))),
    swapCamp: (userId, entry, ifChangedAt) => swap('camps', userId, entry, ifChangedAt),
    swapPerson: (userId, entry, ifChangedAt) => swap('people', userId, entry, ifChangedAt),
    replaceSynced: (userId, entries) => replace('camps', userId, entries),
    replaceSyncedPeople: (userId, entries) => replace('people', userId, entries),
    followUps: () => run('readonly', ({ followUps }) => followUps.getAll()),
    saveFollowUp: (userId, id, build) => save('followUps', userId, id, build),
    swapFollowUp: (userId, entry, ifChangedAt) => swap('followUps', userId, entry, ifChangedAt),
    dropSyncedFollowUps: userId => replace('followUps', userId, []),
    takeFollowUps: (userId, list) =>
      run('readwrite', ({ people, meta }) =>
        whileSignedIn(userId, meta, () => {
          for (const { id, followUp } of list) {
            const current = people.get(id);
            current.onsuccess = () => {
              const entry: DevicePerson | undefined = current.result;
              if (entry) people.put({ ...entry, person: { ...entry.person, followUp } });
            };
          }
        })
      ),
    clearSignOut: at =>
      run('readwrite', ({ meta }) => {
        const pending = meta.get('signOutPending');
        pending.onsuccess = () => {
          if (pending.result === at) meta.put(0, 'signOutPending');
        };
      }),
    saveDraft: (userId, draft) =>
      run('readwrite', ({ meta }) =>
        whileSignedIn(userId, meta, () => {
          if (draft) meta.put(draft, 'draft');
          else meta.delete('draft');
        })
      ),
    get: <T,>(key: MetaKey) => run<T>('readonly', ({ meta }) => meta.get(key)),
    set: async (key, value) => void (await run('readwrite', ({ meta }) => meta.put(value, key))),
  };
}
