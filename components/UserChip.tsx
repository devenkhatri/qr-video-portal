'use client';

import { useEffect, useRef, useState } from 'react';
import { LANGUAGES, type Lang } from '@/lib/languages';
import { rememberLang } from '@/lib/langCookie';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { getClientCookie, getClientTextCookie } from '@/lib/mobile';
import { IDENTITY_CHANGED_EVENT } from '@/lib/useRegistrationGate';
import { SCREENING_COOKIES, SCREENING_UI } from '@/lib/screening';
import { useScreeningClientConfig } from '@/lib/screeningClientConfig';
import { readScreeningState, SCREENING_UPDATED_EVENT, type ScreeningState } from '@/lib/useScreeningStatus';
import { USER_TYPES, regStrings } from '@/lib/registrationStrings';
import styles from './UserChip.module.css';

const TEXT: Record<Lang, { hi: (n: string) => string; signOut: string; account: string; language: string }> = {
  gu: { hi: n => `નમસ્તે, ${n}`, signOut: 'સાઇન આઉટ', account: 'તમારું ખાતું', language: 'ભાષા' },
  hi: { hi: n => `नमस्ते, ${n}`, signOut: 'साइन आउट', account: 'आपका खाता', language: 'भाषा' },
  en: { hi: n => `Hi, ${n}`, signOut: 'Sign out', account: 'Your account', language: 'Language' },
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
  const pathname = usePathname();
  const t = TEXT[lang];
  const s = SCREENING_UI[lang];
  const { bandCopy } = useScreeningClientConfig();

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

  // First letter of the first and last words ("Deven Goratela" -> "DG"); one word gives one letter
  const words = name.trim().split(/\s+/).filter(Boolean);
  const first = (w: string) => Array.from(w)[0]?.toUpperCase() ?? '';
  const initial = (words.length > 1 ? first(words[0]) + first(words[words.length - 1]) : first(words[0] ?? '')) || '?';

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
              {screening.done && screening.band !== null && screening.score !== null ? (
                // Result on file: the score line itself opens the result page (no separate retake link)
                <Link
                  href={`/screening?lang=${lang}`}
                  role="menuitem"
                  className={`${styles.resultLink} ${styles[`band_${screening.band}`]}`}
                  onClick={() => setOpen(false)}
                >
                  <span className={styles.bandDot} aria-hidden="true" />
                  <span className={styles.resultText}>{s.menuScore(screening.score, bandCopy[screening.band][lang].title)}</span>
                  <svg className={styles.resultChevron} width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="m9 18 6-6-6-6" />
                  </svg>
                </Link>
              ) : (
                <>
                  {screening.applicable && <p className={styles.screeningText}>{s.menuNotTaken}</p>}
                  <Link href={`/screening?lang=${lang}`} role="menuitem" className={styles.screeningLink} onClick={() => setOpen(false)}>
                    {screening.done ? s.menuRetake : screening.applicable ? s.menuTake : s.menuOptional}
                  </Link>
                </>
              )}
            </div>
          )}
          <div className={styles.language} role="group" aria-label={t.language}>
            <span className={styles.languageLabel}>{t.language}</span>
            <div className={styles.languageOptions}>
              {LANGUAGES.map(l => (
                <Link
                  key={l.code}
                  href={`${pathname}?lang=${l.code}`}
                  role="menuitemradio"
                  aria-checked={l.code === lang}
                  className={`${styles.languageOption} ${l.code === lang ? styles.languageOptionActive : ''}`}
                  lang={l.code}
                  scroll={false}
                  onClick={() => { rememberLang(l.code); setOpen(false); }}
                >
                  {l.label}
                </Link>
              ))}
            </div>
          </div>
          <button type="button" role="menuitem" className={styles.signOut} onClick={signOut}>
            <svg className={styles.signOutIcon} width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9" />
            </svg>
            <span>{t.signOut}</span>
          </button>
        </div>
      )}
    </div>
  );
}
