'use client';

import { useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';
import { isLang, DEFAULT_LANG, type Lang } from '@/lib/languages';
import styles from './FloatingActions.module.css';

type BIPEvent = Event & { prompt: () => Promise<unknown> };

const TEXT: Record<Lang, { add: string; top: string; iosTitle: string; iosSteps: string; close: string }> = {
  gu: {
    add: 'હોમ સ્ક્રીન પર ઉમેરો',
    top: 'ઉપર જાઓ',
    iosTitle: 'હોમ સ્ક્રીન પર ઉમેરો',
    iosSteps: 'Safari માં શેર બટન દબાવો, પછી “Add to Home Screen” પસંદ કરો.',
    close: 'બંધ કરો',
  },
  hi: {
    add: 'होम स्क्रीन पर जोड़ें',
    top: 'ऊपर जाएं',
    iosTitle: 'होम स्क्रीन पर जोड़ें',
    iosSteps: 'Safari में शेयर बटन दबाएं, फिर “Add to Home Screen” चुनें।',
    close: 'बंद करें',
  },
  en: {
    add: 'Add to Home Screen',
    top: 'Back to top',
    iosTitle: 'Add to Home Screen',
    iosSteps: 'Tap the Share button in Safari, then choose “Add to Home Screen”.',
    close: 'Close',
  },
};

const R = 22; // progress ring radius
const C = 2 * Math.PI * R;

/**
 * Two floating buttons, bottom-right: "Add to Home Screen" (hidden once installed) and
 * "Back to top", whose border ring fills as the page is scrolled.
 */
export default function FloatingActions() {
  const pathname = usePathname();
  const [lang, setLang] = useState<Lang>(DEFAULT_LANG);
  const [progress, setProgress] = useState(0);
  const [installEvt, setInstallEvt] = useState<BIPEvent | null>(null);
  const [isIos, setIsIos] = useState(false);
  const [installed, setInstalled] = useState(true); // hidden until we know it isn't
  const [help, setHelp] = useState(false);

  useEffect(() => {
    const q = new URLSearchParams(window.location.search).get('lang');
    setLang(isLang(q) ? q : DEFAULT_LANG);
  }, [pathname]);

  useEffect(() => {
    const standalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      (navigator as Navigator & { standalone?: boolean }).standalone === true;
    setInstalled(standalone);
    setIsIos(/iphone|ipad|ipod/i.test(navigator.userAgent) && !/crios|fxios/i.test(navigator.userAgent));

    const onPrompt = (e: Event) => {
      e.preventDefault();
      setInstallEvt(e as BIPEvent);
    };
    const onInstalled = () => { setInstalled(true); setInstallEvt(null); };
    window.addEventListener('beforeinstallprompt', onPrompt);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onPrompt);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  useEffect(() => {
    let raf = 0;
    const update = () => {
      raf = 0;
      const max = document.documentElement.scrollHeight - window.innerHeight;
      setProgress(max > 0 ? Math.min(1, Math.max(0, window.scrollY / max)) : 0);
    };
    const onScroll = () => { if (!raf) raf = requestAnimationFrame(update); };
    update();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
      if (raf) cancelAnimationFrame(raf);
    };
  }, [pathname]);

  // The admin area is a desktop tool, and on camp screens these sit over the entries; don't clutter them
  if (pathname.startsWith('/admin') || pathname === '/camp' || pathname.startsWith('/camp/')) return null;

  const t = TEXT[lang];
  const canAdd = !installed && (installEvt !== null || isIos);
  // Point pages have a fixed bottom pager, so lift the buttons above it
  const hasPager = /^\/guide\/[^/]+\/[^/]+/.test(pathname);

  async function add() {
    if (installEvt) {
      await installEvt.prompt();
      setInstallEvt(null);
    } else {
      setHelp(true);
    }
  }

  return (
    <>
      <div className={`${styles.stack} ${hasPager ? styles.abovePager : ''}`}>
        {canAdd && (
          <button type="button" className={styles.fab} onClick={add} aria-label={t.add} title={t.add}>
            <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <rect x="5" y="2" width="14" height="20" rx="3" />
              <path d="M12 8v6M9 11h6" />
            </svg>
          </button>
        )}
        <button
          type="button"
          className={`${styles.fab} ${styles.top} ${progress > 0.02 ? styles.visible : ''}`}
          onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
          aria-label={t.top}
          title={t.top}
          tabIndex={progress > 0.02 ? 0 : -1}
        >
          <svg className={styles.ring} viewBox="0 0 48 48" aria-hidden="true">
            <circle cx="24" cy="24" r={R} className={styles.track} />
            <circle cx="24" cy="24" r={R} className={styles.bar} strokeDasharray={C} strokeDashoffset={C * (1 - progress)} />
          </svg>
          <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M12 19V5M5 12l7-7 7 7" />
          </svg>
        </button>
      </div>

      {help && (
        <div className={styles.backdrop} onClick={() => setHelp(false)}>
          <div className={styles.sheet} role="dialog" aria-modal="true" aria-label={t.iosTitle} onClick={e => e.stopPropagation()}>
            <h2>{t.iosTitle}</h2>
            <p>{t.iosSteps}</p>
            <button type="button" className={styles.closeBtn} onClick={() => setHelp(false)}>{t.close}</button>
          </div>
        </div>
      )}
    </>
  );
}
