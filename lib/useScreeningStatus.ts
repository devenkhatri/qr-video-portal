'use client';

import { useEffect, useState } from 'react';
import { getClientCookie, getClientTextCookie, setClientCookie } from './mobile';
import { isBand, needsScreening, SCREENING_COOKIES, type Band } from './screening';
import { getClientScreeningConfig, refreshClientScreeningConfig, SCREENING_UPDATED_EVENT } from './screeningClientConfig';

export { SCREENING_UPDATED_EVENT };

export interface ScreeningState {
  /** Cookies have been read (false during SSR and the first client render). */
  ready: boolean;
  /** Registered on this device, whatever the role. */
  registered: boolean;
  /** Registered on this device with a role that is asked to take the screening. */
  applicable: boolean;
  done: boolean;
  score: number | null;
  band: Band | null;
  at: string;
  /** Already sent to /screening once on this device; afterwards we only show the banner. */
  prompted: boolean;
}

const INITIAL: ScreeningState = {
  ready: false,
  registered: false,
  applicable: false,
  done: false,
  score: null,
  band: null,
  at: '',
  prompted: false,
};

export function readScreeningState(): ScreeningState {
  const registered =
    getClientCookie('qr_user_registered') === 'true' || localStorage.getItem('user_registered') === 'true';
  const role = getClientTextCookie('qr_user_role');
  const scoreRaw = getClientCookie(SCREENING_COOKIES.score);
  const bandRaw = getClientCookie(SCREENING_COOKIES.band);
  const score = scoreRaw !== null && scoreRaw !== '' ? Number(scoreRaw) : NaN;
  const done = !Number.isNaN(score) && isBand(bandRaw);
  return {
    ready: true,
    registered,
    applicable: registered && needsScreening(role, getClientScreeningConfig().roles),
    done,
    score: done ? score : null,
    band: done ? (bandRaw as Band) : null,
    at: getClientCookie(SCREENING_COOKIES.at) || '',
    prompted: getClientCookie(SCREENING_COOKIES.prompted) === '1',
  };
}

/** Remember that this device has been redirected once, so we never force it again. */
export function markScreeningPrompted() {
  setClientCookie(SCREENING_COOKIES.prompted, '1');
}

const SYNC_KEY = 'screening_synced';

/**
 * Asks the server (the Sheet) for this reader's role and saved screening, which also refreshes the cookies.
 * Needed for devices registered before the role cookie existed, and for results taken on another device.
 */
export async function syncScreeningFromServer(): Promise<boolean> {
  const uid = localStorage.getItem('user_id') || getClientCookie('qr_user_id') || '';
  const mobile = localStorage.getItem('user_mobile') || getClientCookie('qr_user_mobile') || '';
  const q = new URLSearchParams({ uid, mobile });
  try {
    const res = await fetch(`/api/screening?${q.toString()}`, { cache: 'no-store' });
    // Let other components on the page (the profile menu) re-read the refreshed cookies
    if (res.ok) window.dispatchEvent(new Event(SCREENING_UPDATED_EVENT));
    return res.ok;
  } catch {
    return false;
  }
}

export function useScreeningStatus(): ScreeningState {
  const [state, setState] = useState<ScreeningState>(INITIAL);
  useEffect(() => {
    const local = readScreeningState();
    setState(local);

    // The roles asked to take the screening can be changed in the Sheet; re-read once the live ones arrive
    let cancelled = false;
    refreshClientScreeningConfig().then(changed => {
      if (changed && !cancelled) setState(readScreeningState());
    });

    const registered =
      getClientCookie('qr_user_registered') === 'true' || localStorage.getItem('user_registered') === 'true';
    const roleKnown = Boolean(getClientTextCookie('qr_user_role'));
    // Nothing to check if not registered, or if we already know the role and the result is saved
    if (!registered || (roleKnown && (local.done || !local.applicable))) return () => { cancelled = true; };
    // At most one Sheet lookup per browser session
    if (sessionStorage.getItem(SYNC_KEY) === '1') return () => { cancelled = true; };
    sessionStorage.setItem(SYNC_KEY, '1');

    syncScreeningFromServer().then(ok => {
      if (ok && !cancelled) setState(readScreeningState());
    });
    return () => {
      cancelled = true;
    };
  }, []);
  return state;
}
