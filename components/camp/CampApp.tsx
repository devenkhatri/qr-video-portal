'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import StaffShell, { MenuButton } from '@/components/StaffShell';
import ThemeSwitch from '@/components/ThemeSwitch';
import { openDeviceStore, type DeviceCamp, type DeviceFollowUp, type DevicePerson, type DeviceStore } from '@/lib/campDevice';
import { newCamp, worksOn, type CampFields } from '@/lib/campFields';
import {
  campListKeeper, fetchAnswers, fetchCampPeople, fetchSend, findPeople, followUpOf, loadAccess, offlineReady, retryDelay, saveFollowUpOnDevice,
  saveOnDevice, saveOnDevicePerson, signOut, storedAccess, syncCamps, withFetched, type Access, type Found,
  type HeldList,
} from '@/lib/campSync';
import { normalizeDistrict } from '@/lib/district';
import type { PlaceChoice } from '@/lib/campReport';
import type { FollowUp } from '@/lib/followUp';
import type { DevicePersonData } from '@/lib/campPeople';
import { DEFAULT_LANG, type Lang } from '@/lib/languages';
import { newPerson, type PersonFields, type ScreeningSet } from '@/lib/personFields';
import AssignCreators from './AssignCreators';
import CampForm from './CampForm';
import CampList, { day } from './CampList';
import FindPerson, { searchOf } from './FindPerson';
import FollowUpForm from './FollowUpForm';
import PeopleList from './PeopleList';
import PersonForm from './PersonForm';
import Stranded, { strandedOf } from './Stranded';
import SyncStatus from './SyncStatus';
import panel from './StaffPanel.module.css';
import styles from '@/app/camp/camp.module.css';

const ROLE_NAMES = { super_admin: 'Super admin', manager: 'Manager', camp_creator: 'Camp creator' };
const LOGIN = '/admin/login';

/** The person being typed. Also what is kept as the draft, so it survives a reload or a new sign-in. */
interface PersonDraft {
  fields: PersonFields;
  isNew: boolean;
  /** As stored, for when the answers are not here */
  score?: number;
  /** The person as opened: one from another's camp is not kept on the device */
  known?: DevicePerson['person'];
  userId: string;
}

const formFields = ({ person }: DevicePerson): PersonFields => ({
  id: person.id, campId: person.campId, screeningDate: person.screeningDate, name: person.name,
  age: person.age, sex: person.sex, mobile: person.mobile, ...(person.answers ? { answers: person.answers } : {}),
});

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
  const [people, setPeople] = useState<DevicePerson[]>([]);
  const [followUps, setFollowUps] = useState<DeviceFollowUp[]>([]);
  /** The person whose follow-up is on screen, as opened, and who opened it */
  const [following, setFollowing] = useState<{ person: DevicePerson; userId: string } | null>(null);
  const [questions, setQuestions] = useState<ScreeningSet>();
  const [ready, setReady] = useState(false);
  /** The camp whose people are on screen */
  const [campId, setCampId] = useState<string | null>(null);
  /** The list of a camp someone else created, held for the screen only; null when it could not be fetched */
  const [fetched, setFetched] = useState<HeldList<DevicePersonData[]>>();
  const [list] = useState(() =>
    campListKeeper<DevicePersonData[]>(({ campId, userId }) => fetchCampPeople(fetchSend, userId, campId), setFetched)
  );
  /** The filters and last search above the camp list, and who was opened from it */
  const [choice, setChoice] = useState<PlaceChoice>({ district: '', taluka: '', phc: '' });
  const [searched, setSearched] = useState<{ userId: string; query: string; found: Found }>();
  const [first, setFirst] = useState<string>();
  /** The camp being assigned, and who opened it */
  const [assigning, setAssigning] = useState<{ camp: DeviceCamp; userId: string } | null>(null);
  const [personForm, setPersonForm] = useState<PersonDraft | null>(null);
  /** Answers fetched for the person being corrected; null when they could not be */
  const [loaded, setLoaded] = useState<{ id: string; answers: Record<number, boolean> | null }>();
  const [lang, setLang] = useState<Lang>(DEFAULT_LANG);
  const restored = useRef(false);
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
    // Once, when the person who was typing is back: after a reload or a new sign-in
    if (next.kind === 'ready' && !restored.current) {
      restored.current = true;
      const draft = await store.current!.get<PersonDraft>('draft');
      if (draft?.userId === next.user.id) {
        setPersonForm(draft);
        setCampId(draft.fields.campId);
      }
    }
  }, []);

  const refresh = useCallback(async () => {
    setCamps(await store.current!.camps());
    setPeople(await store.current!.people());
    setFollowUps(await store.current!.followUps());
    setQuestions(await store.current!.get<ScreeningSet>('screening'));
    setReady(await offlineReady(store.current!, async () => globalThis.caches?.match('/camp')));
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
      const waiting = again && (await hasWaiting(store.current));
      if (waiting) retry.current = setTimeout(() => void sync(), retryDelay(failures.current));
      // The session ended, or became someone else's: look again at who may use the device
      if (outcome === 'signin') await show(await loadAccess(store.current, fetchSend, Date.now()));
      // Before the screen drops what was just sent, or the older values would show through
      if (outcome === 'done' || outcome === 'retry') await list.refresh();
    } catch (error) {
      console.error('[camp] Sync failed:', error);
    } finally {
      await refresh();
      setSyncing(false);
    }
  }, [refresh, show, list]);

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
          await show({ ...stored, online: navigator.onLine } as Access);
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
    // The page is stored while the service worker installs, which can finish after the first sync
    void navigator.serviceWorker?.ready.then(() => {
      if (active && store.current) void refresh();
    });
    const lost = () => setOnline(false);
    // Answers that could not be fetched are asked for again once the connection is back
    const back = () => {
      setLoaded(l => (l?.answers ? l : undefined));
      void sync();
    };
    // Picking the phone up again is a good moment to send what is waiting
    const shown = async () => {
      if (document.visibilityState !== 'visible' || !store.current) return;
      if (await hasWaiting(store.current)) void sync();
    };
    window.addEventListener('online', back);
    window.addEventListener('offline', lost);
    document.addEventListener('visibilitychange', shown);
    return () => {
      active = false;
      window.removeEventListener('online', back);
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

  // Answers are not kept after syncing, so correcting them needs the server
  useEffect(() => {
    if (!personForm || personForm.isNew || personForm.fields.answers || !online) return;
    const { userId, fields } = personForm;
    // Asked once: asking again after a failure would not stop
    if (loaded?.id === fields.id) return;
    let active = true;
    void fetchAnswers(fetchSend, userId, fields.id).then(answers => {
      if (active) setLoaded({ id: fields.id, answers });
    });
    return () => {
      active = false;
    };
  }, [personForm, online, loaded]);

  const user = access?.kind === 'ready' ? access.user : undefined;
  const openCamp = camps.find(c => c.id === campId);
  const own = openCamp && (openCamp.camp.createdBy ? worksOn(openCamp.camp, user?.id ?? '') : openCamp.savedBy === user?.id);
  const othersCamp = openCamp && user && !own ? openCamp.id : null;
  // Where someone else was looking is not for the next person to sign in
  useEffect(() => {
    setChoice({ district: '', taluka: '', phc: '' });
    setFirst(undefined);
    setSearched(s => searchOf(s, user?.id ?? ''));
  }, [user?.id]);

  // A list already held stays on screen offline, with what is waiting here shown over it
  useEffect(() => {
    list.open(othersCamp && user ? { campId: othersCamp, userId: user.id } : null);
    if (online) void list.refresh();
  }, [othersCamp, user?.id, online, list]); // eslint-disable-line react-hooks/exhaustive-deps

  if (startError) {
    return (
      <Screen>
        <p className={panel.error} role="alert">{startError}</p>
      </Screen>
    );
  }
  if (!access) return <Screen><p className={panel.meta}>Loading…</p></Screen>;
  if (access.kind === 'signin') {
    const waiting = [...camps, ...people, ...followUps].filter(c => c.state !== 'synced').length;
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

  if (!user) return null;
  const ownCamps = camps.filter(c => c.savedBy === user.id);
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

  const held = fetched && fetched.campId === othersCamp && fetched.userId === user.id ? fetched : undefined;
  // With another's camp open, what the server has of it besides what is here
  const listed = withFetched(people, held?.people ?? null, user.id);
  // Another person's unsynced entries are not this one's to see, even as a duplicate-mobile warning
  const visiblePeople = listed.filter(p => p.state === 'synced' || p.savedBy === user.id);

  const editPerson = (next: PersonDraft | null) => {
    setPersonForm(next);
    setLoaded(undefined);
    void store.current!.saveDraft(user.id, next);
  };

  const addPerson = (date?: string) => {
    const fields = newPerson(new Date(), openCamp!.id, questions!);
    editPerson({ fields: date ? { ...fields, screeningDate: date } : fields, isNew: true, userId: user.id });
  };

  const savePerson = async (fields: PersonFields, consent: boolean, addNext: boolean) => {
    const saved = await saveOnDevicePerson(store.current!, personForm!.userId, fields, questions!, consent, personForm!.isNew, Date.now(), personForm!.known);
    if (!saved.ok) return saved.error;
    if (addNext) addPerson(fields.screeningDate);
    else editPerson(null);
    await refresh();
    void sync();
    return null;
  };

  // A sync can take someone off the device: the screen then keeps what it opened, not losing what is typed
  const opened = following?.userId === user.id ? following.person : undefined;
  const onDevice = listed.find(p => p.id === opened?.id);
  const followed = onDevice ?? opened;
  const followedQueue = followUps.find(f => f.id === followed?.id && f.savedBy === user.id);

  const refusal = followedQueue?.state === 'refused' ? followedQueue.reason : undefined;

  const saveFollowUp = async (chosen: FollowUp, shown: FollowUp) => {
    const saved = await saveFollowUpOnDevice(store.current!, following!.userId, followed!, chosen, shown, Date.now(), refusal);
    if (!saved.ok) return saved.error;
    await refresh();
    void sync();
    return null;
  };

  const leave = async () => {
    const unsynced = [...camps, ...people, ...followUps].filter(c => c.state !== 'synced').length;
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
    setPersonForm(null);
    setFollowing(null);
    setAssigning(null);
    setCampId(null);
    setSearched(undefined);
    setFirst(undefined);
    await refresh();
    setUnfinished(true);
    setAccess({ kind: 'signin', online: false });
    setLeaving(false);
  };

  // Only from a list: a form keeps what is typed until it is saved or cancelled
  const backToList = () => {
    if (personForm || following || form) return;
    setCampId(null);
    setFirst(undefined);
    setAssigning(null);
  };

  return (
    <StaffShell role={user.role} online={online} current="camps" onCurrent={backToList}>
      <Screen>
        <header className={styles.bar}>
          <div className={styles.lead}>
            <MenuButton />
            <div>
              <h1 className={styles.title}>Camps</h1>
              <p className={styles.muted}>
                {user.email} · {ROLE_NAMES[user.role]}
                {user.district ? ` · ${user.district}` : ''}
              </p>
            </div>
          </div>
          <div className={styles.actions}>
            <ThemeSwitch />
            <button type="button" className={styles.btn} onClick={leave} disabled={leaving}>
              {leaving ? 'Signing out…' : 'Sign out'}
            </button>
          </div>
        </header>

        <SyncStatus
          online={online}
          syncing={syncing}
          failed={failed}
          waiting={[...ownCamps, ...[...people, ...followUps].filter(p => p.savedBy === user.id)].filter(c => c.state === 'waiting').length}
          refused={[...ownCamps, ...[...people, ...followUps].filter(p => p.savedBy === user.id)].filter(c => c.state === 'refused').length}
          ready={ready}
          lastSyncAt={lastSyncAt}
          signInNeeded={signInNeeded}
          onSync={sync}
        />

        {personForm && personForm.userId === user.id && questions ? (
          <PersonForm
            key={personForm.fields.id}
            initial={personForm.fields}
            isNew={personForm.isNew}
            score={personForm.score}
            set={questions}
            lang={lang}
            loaded={loaded?.id === personForm.fields.id ? loaded.answers ?? undefined : undefined}
            answersNote={
              !online || (loaded?.id === personForm.fields.id && !loaded.answers) ? 'Answers can be changed when online.' : 'Loading answers…'
            }
            others={visiblePeople}
            onLang={setLang}
            // The draft only: putting it in state too would restart the fetch of answers on every key
            onChange={fields => void store.current!.saveDraft(user.id, { ...personForm, fields })}
            onSave={savePerson}
            onCancel={() => editPerson(null)}
          />
        ) : followed ? (
          <FollowUpForm
            key={followed.id}
            name={followed.person.name}
            sex={followed.person.sex}
            score={followed.person.score ?? 0}
            checkScore={Boolean(followed.person.checkScore)}
            initial={followUpOf(followed, followedQueue)}
            refused={refusal}
            saved={refusal && onDevice ? followUpOf(onDevice) : undefined}
            onSave={saveFollowUp}
            onClose={() => setFollowing(null)}
          />
        ) : openCamp ? (
          <PeopleList
            camp={openCamp}
            people={listed.filter(p => p.person.campId === openCamp.id)}
            followUps={followUps}
            userId={user.id}
            fetch={!othersCamp ? undefined : held?.people ? undefined : held || !online ? 'missing' : 'loading'}
            hasQuestions={Boolean(questions)}
            first={first}
            onAdd={() => addPerson()}
            onOpen={entry => editPerson({ fields: formFields(entry), isNew: false, score: entry.person.score, known: entry.person, userId: user.id })}
            onFollowUp={entry => setFollowing({ person: entry, userId: user.id })}
            onBack={() => {
              setCampId(null);
              setFirst(undefined);
            }}
          />
        ) : assigning && assigning.userId === user.id ? (
          <AssignCreators
            key={assigning.camp.id}
            userId={user.id}
            campId={assigning.camp.id}
            name={`${day(assigning.camp.camp.date)} · ${assigning.camp.camp.phc}`}
            onClose={() => setAssigning(null)}
            onSaved={() => {
              setAssigning(null);
              void sync();
            }}
          />
        ) : form && form.userId === user.id ? (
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
            <Stranded {...strandedOf(camps, people, followUps, user.id)} />
            <FindPerson
              // Nothing typed or found is carried over to someone else who signs in
              key={user.id}
              camps={camps.filter(c => c.state === 'synced' || c.savedBy === user.id)}
              choice={choice}
              onChoice={setChoice}
              onSearch={query => findPeople(fetchSend, user.id, query, people)}
              onOpen={person => {
                setCampId(person.campId);
                setFirst(person.id);
              }}
              last={searchOf(searched, user.id)}
              // Under the id of whoever asked, so that a late answer is never taken for someone else's
              onSearched={last => setSearched(last && { ...last, userId: user.id })}
            />
            <CampList
              online={online}
              choice={choice}
              camps={camps}
              userId={user.id}
              role={user.role}
              onAssign={entry => setAssigning({ camp: entry, userId: user.id })}
              onOpen={entry => setForm({ fields: entry.camp, title: 'Edit camp', userId: user.id })}
              onPeople={entry => setCampId(entry.id)}
            />
          </>
        )}
      </Screen>
    </StaffShell>
  );
}

const hasWaiting = async (store: DeviceStore) =>
  [...(await store.camps()), ...(await store.people()), ...(await store.followUps())].some(e => e.state === 'waiting');

function Screen({ children }: { children: React.ReactNode }) {
  return (
    <main className={styles.main} data-staff>
      <div className={styles.wrap}>{children}</div>
    </main>
  );
}
