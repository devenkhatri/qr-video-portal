'use client';

import Link from 'next/link';
import type { Lang } from '@/lib/languages';
import { STRINGS } from '@/lib/strings';
import { useSiteName } from '@/components/SiteNameProvider';
import styles from './SiteFooter.module.css';

interface SiteFooterProps {
  lang?: Lang;
}

/** Medical disclaimer on every reader page, plus the way back to the homepage and a quiet way into the admin. */
export default function SiteFooter({ lang = 'gu' }: SiteFooterProps) {
  const t = STRINGS[lang];
  const siteName = useSiteName();
  return (
    <footer className={styles.footer}>
      <div className={styles.inner}>
        <p className={styles.disclaimer} lang={lang}>{t.disclaimer}</p>
        <div className={styles.meta}>
          {/* Own row, left-grouped: the floating buttons sit over the footer's bottom corners */}
          <span className={styles.links}>
            <Link href="/" className={styles.footerLink} lang={lang}>{t.homepage}</Link>
            <Link href="/admin/login" className={styles.footerLink} lang={lang}>{t.adminLogin}</Link>
          </span>
          <span>© {new Date().getFullYear()} {siteName}</span>
          <span className={styles.credit}>
            Developed by{' '}
            <a href="https://dhimahitechnolabs.com" target="_blank" rel="noopener noreferrer">
              Dhīmahi Technolabs
            </a>
          </span>
        </div>
      </div>
    </footer>
  );
}
