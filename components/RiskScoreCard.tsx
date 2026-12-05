'use client';

import Link from 'next/link';
import type { Lang } from '@/lib/languages';
import { BANDS, SCREENING_UI } from '@/lib/screening';
import { useScreeningStatus } from '@/lib/useScreeningStatus';
import styles from './RiskScoreCard.module.css';

const LOCALE: Record<Lang, string> = { gu: 'gu-IN', hi: 'hi-IN', en: 'en-IN' };

/**
 * "Your risk score" card for the chapter list: the saved self-screening result, or a prompt to take it.
 * Hidden until the reader is registered on this device (and until the role/result lookup has settled).
 */
export default function RiskScoreCard({ lang }: { lang: Lang }) {
  const status = useScreeningStatus();
  const t = SCREENING_UI[lang];

  if (!status.ready || !status.registered) return null;

  const href = `/screening?lang=${lang}`;
  const done = status.done && status.score !== null && status.band !== null;

  if (!done) {
    return (
      <Link href={href} className={`${styles.card} ${styles.pending}`} lang={lang}>
        <span className={styles.eyebrow}>{t.riskTitle}</span>
        <span className={styles.pendingText}>{t.riskPending}</span>
        <span className={styles.cta}>{t.riskTake}</span>
      </Link>
    );
  }

  const band = status.band!;
  const date = status.at ? new Date(status.at) : null;
  return (
    <Link href={href} className={`${styles.card} ${styles[`band_${band}`]}`} lang={lang}>
      <span className={styles.eyebrow}>{t.riskTitle}</span>
      <span className={styles.row}>
        <span className={styles.score}>{status.score}</span>
        <span className={styles.bandTitle}>{BANDS[band][lang].title}</span>
      </span>
      {date && !Number.isNaN(date.getTime()) && (
        <span className={styles.date}>
          {date.toLocaleDateString(LOCALE[lang], { day: 'numeric', month: 'short', year: 'numeric' })}
        </span>
      )}
      <span className={styles.cta}>{t.riskView}</span>
    </Link>
  );
}
