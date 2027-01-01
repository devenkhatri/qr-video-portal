'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { openDeviceStore, type DeviceCamp, type DeviceStore } from '@/lib/campDevice';
import { newCamp, type CampFields } from '@/lib/campFields';
import {
  fetchSend, loadAccess, retryDelay, saveOnDevice, signOut, storedAccess, syncCamps, type Access,
} from '@/lib/campSync';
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
  const [startError, setStartError] = useState('');
  const [failed, setFailed] = useState(false);
  const [leaving, setLeaving] = useState(false);
  /** A sign-out the server has not confirmed: the session on this browser is still live */
  const [unfinished, setUnfinished] = useState(false);
  const failures = useRef(0);
  const retry = useRef<ReturnType<typeof setTimeout>>();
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
    setUnfinished(next.kind === 'signin' && Boolean(await store.current!.get<number>('signOutPending')));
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
    clearTimeout(retry.current);
    setSyncing(true);
    try {
      const outcome = await syncCamps(store.current, fetchSend, Date.now);
      setOnline(outcome !== 'offline');
      setSignInNeeded(outcome === 'signin');
      const again = outcome === 'offline' || outcome === 'retry';
      setFailed(again);
      failures.current = again ? failures.current + 1 : 0;
      // A weak signal can fail a request without ever firing the `online` event
      const waiting = again && (await store.current.camps()).some(c => c.state === 'waiting');
      if (waiting) retry.current = setTimeout(() => void sync(), retryDelay(failures.current));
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
        // Show what is here before asking the server, which can take long on a weak signal
        const stored = await storedAccess(store.current, Date.now());
        if (stored && active) {
          await refresh();
          setOnline(navigator.onLine);
          setAccess(stored);
        }
        const first = await loadAccess(store.current, fetchSend, Date.now());
        if (!active) return;
        await refresh();
        await show(first);
        if (first.kind === 'ready' && first.online && !first.signInNeeded) await sync();
      } catch (error) {
        console.error('[camp] Could not start:', error);
        if (!active) return;
        setStartError(
          (error as Error)?.name === 'VersionError'
            ? 'This app has been updated. Close every Camps tab and window, then open it again.'
            : 'This browser cannot keep entries on the device. Use Chrome, outside a private window, and reload.'
        );
      }
    })();
    const lost = () => setOnline(false);
    // Picking the phone up again is a good moment to send what is waiting
    const shown = async () => {
      if (document.visibilityState !== 'visible' || !store.current) return;
      if ((await store.current.camps()).some(c => c.state === 'waiting')) void sync();
    };
    window.addEventListener('online', sync);
    window.addEventListener('offline', lost);
    document.addEventListener('visibilitychange', shown);
    return () => {
      active = false;
      window.removeEventListener('online', sync);
      window.removeEventListener('offline', lost);
      document.removeEventListener('visibilitychange', shown);
      clearTimeout(retry.current);
    };
  }, [refresh, show, sync]);

  // Keeps finishing a sign-out that the server has not confirmed
  const finish = useCallback(async () => {
    if (store.current) await show(await loadAccess(store.current, fetchSend, Date.now()));
  }, [show]);
  useEffect(() => {
    if (!unfinished) return;
    const timer = setInterval(finish, 15_000);
    return () => clearInterval(timer);
  }, [unfinished, finish]);

  if (startError) {
    return (
      <Screen>
        <p className={panel.error} role="alert">{startError}</p>
      </Screen>
    );
  }
  if (!access) return <Screen><p className={panel.meta}>Loading…</p></Screen>;
  if (access.kind === 'signin') {
    const waiting = camps.filter(c => c.state !== 'synced').length;
    return (
      <Screen>
        {unfinished ? (
          <>
            <p className={panel.error} role="alert">
              Signing out is not finished: the server could not be reached, so this browser is still signed in.
              Keep this page open until the connection returns.
            </p>
            <button type="button" className={panel.btn} onClick={finish}>Try again</button>
          </>
        ) : (
          <p>Connect to the internet and <Link href={LOGIN}>sign in</Link> to use camps on this device.</p>
        )}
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
    setLeaving(true);
    clearTimeout(retry.current);
    const done = await signOut(store.current!, fetchSend, Date.now());
    // Only once the server has ended the session does leaving the page mean being signed out
    if (done) {
      window.location.href = LOGIN;
      return;
    }
    setForm(null);
    await refresh();
    setUnfinished(true);
    setAccess({ kind: 'signin', online: false });
    setLeaving(false);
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
          <button type="button" className={styles.btn} onClick={leave} disabled={leaving}>
            {leaving ? 'Signing out…' : 'Sign out'}
          </button>
        </div>
      </header>

      <SyncStatus
        online={online}
        syncing={syncing}
        failed={failed}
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
