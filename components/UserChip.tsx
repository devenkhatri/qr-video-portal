'use client';

import { useEffect, useRef, useState } from 'react';
import type { Lang } from '@/lib/languages';
import Link from 'next/link';
import { getClientCookie, getClientTextCookie } from '@/lib/mobile';
import { IDENTITY_CHANGED_EVENT } from '@/lib/useRegistrationGate';
import { BANDS, SCREENING_COOKIES, SCREENING_UI } from '@/lib/screening';
import { readScreeningState, SCREENING_UPDATED_EVENT, type ScreeningState } from '@/lib/useScreeningStatus';
import { USER_TYPES, regStrings } from '@/lib/registrationStrings';
import styles from './UserChip.module.css';

const TEXT: Record<Lang, { hi: (n: string) => string; notYou: string; account: string }> = {
  gu: { hi: n => `નમસ્તે, ${n}`, notYou: 'તમે નથી? સાઇન આઉટ', account: 'તમારું ખાતું' },
  hi: { hi: n => `नमस्ते, ${n}`, notYou: 'आप नहीं हैं? साइन आउट', account: 'आपका खाता' },
  en: { hi: n => `Hi, ${n}`, notYou: 'Not you? Sign out', account: 'Your account' },
};

const STORAGE_KEYS = ['user_registered', 'user_id', 'user_mobile', 'user_name'];
const COOKIE_KEYS = [
  'qr_user_registered',
  'qr_user_id',
  'qr_user_mobile',
  'qr_user_name',
  'qr_user_role',
  ...Object.values(SCREENING_COOKIES),
];

/** Shows who is signed in on this device, with a way out for shared phones. */
export default function UserChip({ lang = 'en' }: { lang?: Lang }) {
  const [name, setName] = useState<string | null>(null);
  const [role, setRole] = useState('');
  const [open, setOpen] = useState(false);
  const [screening, setScreening] = useState<ScreeningState | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  const t = TEXT[lang];
  const s = SCREENING_UI[lang];

  useEffect(() => {
    // Re-read on mount, after signing in on this page, and when the role/score is restored from the Sheet
    const read = () => {
      const registered =
        getClientCookie('qr_user_registered') === 'true' ||
        localStorage.getItem('user_registered') === 'true';
      const saved = getClientTextCookie('qr_user_name') || localStorage.getItem('user_name') || '';
      setRole(getClientTextCookie('qr_user_role'));
      setName(registered && saved.trim() ? saved.trim() : null);
      setScreening(readScreeningState());
    };
    read();
    window.addEventListener(IDENTITY_CHANGED_EVENT, read);
    window.addEventListener(SCREENING_UPDATED_EVENT, read);
    return () => {
      window.removeEventListener(IDENTITY_CHANGED_EVENT, read);
      window.removeEventListener(SCREENING_UPDATED_EVENT, read);
    };
  }, []);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent | TouchEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', onDown);
    document.addEventListener('touchstart', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('touchstart', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  if (!name) return null;

  // Reading progress and text size are left alone; only the identity is cleared.
  const signOut = () => {
    STORAGE_KEYS.forEach(k => localStorage.removeItem(k));
    COOKIE_KEYS.forEach(n => {
      document.cookie = `${n}=; path=/; max-age=0; SameSite=Lax`;
    });
    // Let the next person on this device get a fresh role/screening lookup
    sessionStorage.removeItem('screening_synced');
    // Full page load (not client navigation) so no screen keeps the previous person's state
    window.location.assign('/');
  };

  // Stored in English; shown in the page language. "Other: x" keeps the specified text.
  const known = USER_TYPES.find(u => u === role);
  const roleLabel = known
    ? regStrings(lang).userTypes[known]
    : role.startsWith('Other: ')
      ? `${regStrings(lang).userTypes.Other}: ${role.slice(7)}`
      : role;

  const initial = Array.from(name)[0]?.toUpperCase() ?? '?';

  return (
    <div className={styles.wrap} ref={ref}>
      <button
        type="button"
        className={styles.avatar}
        onClick={() => setOpen(o => !o)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`${t.account}: ${name}`}
        title={name}
      >
        {initial}
      </button>
      {open && (
        <div className={styles.menu} role="menu">
          <p className={styles.hello}>{t.hi(name)}</p>
          {roleLabel && <p className={styles.role}>{roleLabel}</p>}
          {/* Wait until the role is known (old devices get it from the Sheet) so the wording is never wrong */}
          {screening?.registered && (role || screening.done) && (
            <div className={styles.screening}>
              {(screening.applicable || screening.done) && (
                <p className={styles.screeningText}>
                  {screening.done && screening.band !== null && screening.score !== null
                    ? s.menuScore(screening.score, BANDS[screening.band][lang].title)
                    : s.menuNotTaken}
                </p>
              )}
              <Link href={`/screening?lang=${lang}`} role="menuitem" className={styles.screeningLink} onClick={() => setOpen(false)}>
                {screening.done ? s.menuRetake : screening.applicable ? s.menuTake : s.menuOptional}
              </Link>
            </div>
          )}
          <button type="button" role="menuitem" className={styles.signOut} onClick={signOut}>
            {t.notYou}
          </button>
        </div>
      )}
    </div>
  );
}
