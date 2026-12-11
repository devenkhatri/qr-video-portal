'use client';

import { useCallback, useEffect, useState } from 'react';
import { v4 as uuidv4 } from 'uuid';
import { getClientCookie, setClientCookie } from '@/lib/mobile';

export type GateState = 'loading' | 'form' | 'open';

/** Fired after a visitor registers or signs in on this page. */
export const IDENTITY_CHANGED_EVENT = 'identity-changed';

/** Whether the visitor has registered on this device. Browser only. */
export function readRegistered(): boolean {
  if (getClientCookie('qr_user_registered') === 'true') return true;
  try {
    return localStorage.getItem('user_registered') === 'true';
  } catch {
    // storage blocked; the cookie is all there is
    return false;
  }
}

/** False until the page has loaded in the browser, so it matches the server-rendered HTML. */
export function useIsRegistered(): boolean {
  const [registered, setRegistered] = useState(false);

  useEffect(() => {
    const read = () => setRegistered(readRegistered());
    read();
    window.addEventListener(IDENTITY_CHANGED_EVENT, read);
    return () => window.removeEventListener(IDENTITY_CHANGED_EVENT, read);
  }, []);

  return registered;
}

/**
 * Registration gate shared by every guidebook page that needs it.
 * Uses the same cookie/localStorage convention as the original watch page, so a visitor
 * registers once and every chapter and point page stays open afterwards.
 */
export function useRegistrationGate() {
  const [state, setState] = useState<GateState>('loading');
  const [userId, setUserId] = useState('');

  useEffect(() => {
    const registered = readRegistered();

    let uid = localStorage.getItem('user_id') || getClientCookie('qr_user_id');
    if (!uid) uid = uuidv4();
    setUserId(uid);

    if (registered) {
      try {
        localStorage.setItem('user_registered', 'true');
        localStorage.setItem('user_id', uid);
      } catch {
        // storage unavailable; cookies still carry the state
      }
      setClientCookie('qr_user_registered', 'true');
      setClientCookie('qr_user_id', uid);
      setState('open');
    } else {
      setState('form');
    }
  }, []);

  const onRegistered = useCallback(() => {
    setState('open');
    // The header (profile menu) stays mounted across the form -> content switch; tell it who signed in
    window.dispatchEvent(new Event(IDENTITY_CHANGED_EVENT));
  }, []);

  return { state, userId, onRegistered };
}

/** Fire-and-forget view tracking: reading must never be blocked by analytics. */
export function trackView(id: string, userId: string, language: string) {
  const uid = localStorage.getItem('user_id') || userId;
  fetch('/api/track-view', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ videoId: id, userId: uid, language }),
  }).catch(() => {
    // ignore
  });
}
