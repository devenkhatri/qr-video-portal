'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import type { Lang } from '@/lib/languages';
import { SCREENING_UI, withCount } from '@/lib/screening';
import { useScreeningClientConfig } from '@/lib/screeningClientConfig';
import { markScreeningPrompted, useScreeningStatus } from '@/lib/useScreeningStatus';
import styles from './ScreeningBanner.module.css';

/** Builds the /screening link that brings the reader back to where they were. */
export function screeningHref(lang: Lang, returnTo?: string) {
  const q = new URLSearchParams({ lang });
  if (returnTo) q.set('returnTo', returnTo);
  return `/screening?${q.toString()}`;
}

/**
 * Self-screening nudge for Normal Person / Relative readers on guide pages.
 * Render it only where the reader is registered and the content is visible.
 * - First time on a device: redirects once to /screening (they can tap "Later").
 * - Until they complete it: a non-dismissible banner.
 */
export default function ScreeningBanner({ lang }: { lang: Lang }) {
  const status = useScreeningStatus();
  const { questionCount } = useScreeningClientConfig();
  const router = useRouter();
  const t = SCREENING_UI[lang];
  const [href, setHref] = useState(() => screeningHref(lang));
  const pending = status.ready && status.applicable && !status.done;

  useEffect(() => {
    if (!pending) return;
    const target = screeningHref(lang, window.location.pathname + window.location.search);
    setHref(target);
    if (status.prompted) return;
    markScreeningPrompted();
    router.replace(target);
  }, [pending, status.prompted, lang, router]);

  if (!pending) return null;

  return (
    <aside className={styles.banner} role="status" lang={lang}>
      <span className={styles.icon} aria-hidden="true">🩺</span>
      <div className={styles.text}>
        <p className={styles.title}>{t.bannerTitle}</p>
        <p className={styles.sub}>{withCount(t.bannerText, questionCount)}</p>
      </div>
      <Link href={href} className={styles.cta}>{t.bannerCta}</Link>
    </aside>
  );
}
