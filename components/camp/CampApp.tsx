'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { openDeviceStore, type DeviceCamp, type DeviceStore } from '@/lib/campDevice';
import { newCamp, type CampFields } from '@/lib/campFields';
import { fetchSend, loadAccess, saveOnDevice, signOut, syncCamps, type Access } from '@/lib/campSync';
import { normalizeDistrict } from '@/lib/district';
import CampForm from './CampForm';
import CampList from './CampList';
import SyncStatus from './SyncStatus';
import panel from './StaffPanel.module.css';
import styles from '@/app/camp/camp.module.css';

const ROLE_NAMES = { super_admin: 'Super admin', manager: 'Manager', camp_creator: 'Camp creator' };
const LOGIN = '/admin/login';

/**
 * The whole camp screen. It is one page that works from what is on the device, so that one copy of it
 * is enough to keep for use without internet.
 */
export default function CampApp() {
  const store = useRef<DeviceStore | null>(null);
  const [access, setAccess] = useState<Access | null>(null);
  const [noStorage, setNoStorage] = useState(false);
  const [camps, setCamps] = useState<DeviceCamp[]>([]);
  const [lastSyncAt, setLastSyncAt] = useState<number | null>(null);
  const [online, setOnline] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [signInNeeded, setSignInNeeded] = useState(false);
  // `userId` is who opened it: what they typed must not be saved under someone who signs in later
  const [form, setForm] = useState<{ fields: CampFields; title: string; userId: string } | null>(null);

  const show = useCallback(async (next: Access) => {
    if (next.kind === 'signin' && next.online) {
      window.location.href = LOGIN;
      return;
    }
    setAccess(next);
    setOnline(next.online);
    setSignInNeeded(next.kind === 'ready' && next.signInNeeded);
  }, []);

  const refresh = useCallback(async () => {
    setCamps(await store.current!.camps());
    setLastSyncAt((await store.current!.get<number>('lastSyncAt')) ?? null);
  }, []);

  const sync = useCallback(async () => {
    if (!store.current) return;
    setSyncing(true);
    try {
      const outcome = await syncCamps(store.current, fetchSend, Date.now);
      setOnline(outcome !== 'offline');
      setSignInNeeded(outcome === 'signin');
      // The session ended, or became someone else's: look again at who may use the device
      if (outcome === 'signin') await show(await loadAccess(store.current, fetchSend, Date.now()));
    } catch (error) {
      console.error('[camp] Sync failed:', error);
    } finally {
      await refresh();
      setSyncing(false);
    }
  }, [refresh, show]);

  // So that this screen opens without internet, and installs to the home screen as the camp screen
  useEffect(() => {
    document.querySelector('link[rel="manifest"]')?.setAttribute('href', '/camp.webmanifest');
    // Not in development, where built files change under the same name
    if (process.env.NODE_ENV === 'production') {
      navigator.serviceWorker?.register('/camp-sw.js', { scope: '/camp' }).catch(error => {
        console.error('[camp] Could not set up offline use:', error);
      });
    }
  }, []);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        store.current = await openDeviceStore();
        // Otherwise the browser may clear waiting entries to free space
        await navigator.storage?.persist?.();
        const first = await loadAccess(store.current, fetchSend, Date.now());
        if (!active) return;
        await refresh();
        await show(first);
        if (first.kind === 'ready' && first.online && !first.signInNeeded) await sync();
      } catch (error) {
        console.error('[camp] Could not start:', error);
        if (active) setNoStorage(true);
      }
    })();
    const lost = () => setOnline(false);
    window.addEventListener('online', sync);
    window.addEventListener('offline', lost);
    return () => {
      active = false;
      window.removeEventListener('online', sync);
      window.removeEventListener('offline', lost);
    };
  }, [refresh, show, sync]);

  if (noStorage) {
    return (
      <Screen>
        <p className={panel.error} role="alert">
          This browser cannot keep entries on the device. Use Chrome, outside a private window, and reload.
        </p>
      </Screen>
    );
  }
  if (!access) return <Screen><p className={panel.meta}>Loading…</p></Screen>;
  if (access.kind === 'signin') {
    const waiting = camps.filter(c => c.state !== 'synced').length;
    return (
      <Screen>
        <p>Connect to the internet and <Link href={LOGIN}>sign in</Link> to use camps on this device.</p>
        {waiting > 0 && <p className={panel.meta}>Entries waiting to sync are kept: {waiting}.</p>}
      </Screen>
    );
  }

  const { user } = access;
  const own = camps.filter(c => c.savedBy === user.id);
  const districts = new Map<string, string>();
  for (const name of [user.district, ...camps.map(c => c.camp.district)]) {
    if (name && !districts.has(normalizeDistrict(name))) districts.set(normalizeDistrict(name), name);
  }

  const save = async (fields: CampFields) => {
    const saved = await saveOnDevice(store.current!, form!.userId, fields, Date.now());
    if (!saved.ok) return saved.error;
    setForm(null);
    await refresh();
    void sync();
    return null;
  };

  const leave = async () => {
    const unsynced = camps.filter(c => c.state !== 'synced').length;
    if (unsynced && !window.confirm(`${unsynced} entries have not synced. They stay on this device. Sign out?`)) return;
    await signOut(store.current!, fetchSend, Date.now());
    // Without a connection the sign-in page cannot open, so stay here
    if (navigator.onLine) window.location.href = LOGIN;
    else {
      setForm(null);
      await refresh();
      setAccess({ kind: 'signin', online: false });
    }
  };

  return (
    <Screen>
      <header className={styles.bar}>
        <div>
          <h1 className={styles.title}>Camps</h1>
          <p className={styles.muted}>
            {user.email} · {ROLE_NAMES[user.role]}
            {user.district ? ` · ${user.district}` : ''}
          </p>
        </div>
        <div className={styles.actions}>
          {user.role !== 'camp_creator' && online && <Link href="/camp/staff" className={styles.btn}>Staff</Link>}
          <button type="button" className={styles.btn} onClick={leave}>Sign out</button>
        </div>
      </header>

      <SyncStatus
        online={online}
        syncing={syncing}
        waiting={own.filter(c => c.state === 'waiting').length}
        refused={own.filter(c => c.state === 'refused').length}
        lastSyncAt={lastSyncAt}
        signInNeeded={signInNeeded}
        onSync={sync}
      />

      {form && form.userId === user.id ? (
        <CampForm
          key={form.fields.id}
          initial={form.fields}
          title={form.title}
          districts={[...districts.values()]}
          onSave={save}
          onCancel={() => setForm(null)}
        />
      ) : (
        <>
          <button
            type="button"
            className={panel.primary}
            onClick={() => setForm({ fields: newCamp(new Date(), user.district), title: 'New camp', userId: user.id })}
          >
            New camp
          </button>
          <CampList camps={camps} userId={user.id} onOpen={entry => setForm({ fields: entry.camp, title: 'Edit camp', userId: user.id })} />
        </>
      )}
    </Screen>
  );
}

function Screen({ children }: { children: React.ReactNode }) {
  return (
    <main className={styles.main}>
      <div className={styles.wrap}>{children}</div>
    </main>
  );
}
