'use client';

import Link from 'next/link';
import type { Lang } from '@/lib/languages';
import { SCREENING_UI } from '@/lib/screening';
import { useScreeningClientConfig } from '@/lib/screeningClientConfig';
import { useScreeningStatus } from '@/lib/useScreeningStatus';
import styles from './RiskScoreCard.module.css';

const LOCALE: Record<Lang, string> = { gu: 'gu-IN', hi: 'hi-IN', en: 'en-IN' };

/**
 * "Your risk score" card for the chapter list: the saved self-screening result, or a prompt to take it.
 * Hidden until the reader is registered on this device (and until the role/result lookup has settled).
 */
export default function RiskScoreCard({ lang }: { lang: Lang }) {
  const status = useScreeningStatus();
  const { bandCopy } = useScreeningClientConfig();
  const t = SCREENING_UI[lang];

  if (!status.ready || !status.registered) return null;

  const href = `/screening?lang=${lang}`;
  const done = status.done && status.score !== null && status.band !== null;

  const chevron = (
    <svg className={styles.chevron} width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="m9 18 6-6-6-6" />
    </svg>
  );

  if (!done) {
    return (
      <Link href={href} className={`${styles.chip} ${styles.pending}`} lang={lang}>
        <span className={styles.dot} aria-hidden="true" />
        <span className={styles.text}>
          <span className={styles.label}>{t.riskPending}</span>
          <span className={styles.cta}>{t.riskTake}</span>
        </span>
        {chevron}
      </Link>
    );
  }

  const band = status.band!;
  const date = status.at ? new Date(status.at) : null;
  const dateText =
    date && !Number.isNaN(date.getTime())
      ? date.toLocaleDateString(LOCALE[lang], { day: 'numeric', month: 'short', year: 'numeric' })
      : undefined;
  return (
    <Link href={href} className={`${styles.chip} ${styles[`band_${band}`]}`} lang={lang} title={dateText}>
      <span className={styles.dot} aria-hidden="true" />
      <span className={styles.text}>
        <span className={styles.label}>{t.riskTitle}</span>
        <span className={styles.result}>
          <strong className={styles.score}>{status.score}</strong>
          <span className={styles.bandTitle}>{bandCopy[band][lang].title}</span>
        </span>
      </span>
      {chevron}
    </Link>
  );
}
