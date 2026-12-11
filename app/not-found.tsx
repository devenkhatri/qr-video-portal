import type { Metadata } from 'next';
import Link from 'next/link';
import { getRequestLang } from '@/lib/langServer';
import { STRINGS } from '@/lib/strings';
import SiteHeader from '@/components/SiteHeader';
import SiteFooter from '@/components/SiteFooter';
import styles from './not-found.module.css';

export const metadata: Metadata = { title: 'Page not found' };

/** Shown, with a 404 status, for any address that matches no page. */
export default async function NotFound() {
  // Next.js gives this page no ?lang=, so the saved choice decides the language
  const lang = await getRequestLang(undefined);
  const t = STRINGS[lang];

  return (
    <>
      <SiteHeader lang={lang} />
      <main id="main" className={styles.main}>
        <div className={styles.content} lang={lang}>
          <p className={styles.code} aria-hidden="true">404</p>
          <h1 className={styles.title}>{t.pageNotFound}</h1>
          <p className={styles.text}>{t.pageNotFoundText}</p>
          <Link href={`/start?lang=${lang}`} className={styles.primary}>{t.startReading}</Link>
          <Link href="/" className={styles.secondary}>{t.homepage}</Link>
        </div>
      </main>
      <SiteFooter lang={lang} />
    </>
  );
}
