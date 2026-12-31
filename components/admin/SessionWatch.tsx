'use client';

import { useEffect } from 'react';

const EVERY_MS = 60_000;

/**
 * Sends an admin whose session has ended back to the sign-in page. The status check does not count
 * as activity, so an open but unused tab still times out.
 */
export default function SessionWatch() {
  useEffect(() => {
    const check = async () => {
      try {
        const res = await fetch('/api/admin/login', { cache: 'no-store' });
        if (res.ok && !(await res.json()).isAdmin) window.location.href = '/admin/login';
      } catch {
        // Offline; try again next time
      }
    };
    const timer = setInterval(check, EVERY_MS);
    window.addEventListener('focus', check);
    return () => {
      clearInterval(timer);
      window.removeEventListener('focus', check);
    };
  }, []);

  return null;
}
