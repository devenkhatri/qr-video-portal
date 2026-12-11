'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { LANGUAGES, type Lang } from '@/lib/languages';
import { STRINGS } from '@/lib/strings';
import { rememberLang } from '@/lib/langCookie';
import { useSiteName } from '@/components/SiteNameProvider';
import { homeHref } from '@/lib/homeLink';
import { useIsRegistered } from '@/lib/useRegistrationGate';
import { IconBook, IconChevron, IconGlobe, IconHome, IconQr } from './admin/icons';
import UserChip from './UserChip';
import styles from './SiteHeader.module.css';

interface SiteHeaderProps {
  /** When set, the language switcher is shown and keeps the reader on the same page. */
  lang?: Lang;
  /** Parent screen in the hierarchy (Home > Language > Chapters > Points > Point). Shown as a floating back button. */
  back?: { href: string; label: string; icon: 'home' | 'language' | 'chapters'; emoji?: string };
  /** Raise the floating back button above a fixed bottom bar (the point pager). */
  backLift?: boolean;
  /** Show a discreet link to the admin dashboard for signed-in admins. */
  isAdmin?: boolean;
}

// Short labels keep the switcher compact on small phones; the full name is the accessible label.
const SHORT: Record<Lang, string> = { gu: 'ગુ', hi: 'हि', en: 'EN' };

export default function SiteHeader({ lang, back, backLift, isAdmin }: SiteHeaderProps) {
  const pathname = usePathname();
  const t = lang ? STRINGS[lang] : null;
  const signedIn = useIsRegistered();
  const siteName = useSiteName();

  return (
    <>
    <header className={styles.header}>
      <a href="#main" className={styles.skip}>{STRINGS[lang ?? 'en'].skipToContent}</a>

      <div className={styles.inner}>
        <Link href={homeHref(signedIn, lang)} className={styles.brand} aria-label={`${siteName} home`}>
          <span className={styles.mark} aria-hidden="true">
            <IconQr size={18} />
          </span>
          <span className={styles.brandName}>{siteName}</span>
        </Link>

        <div className={styles.right}>
          {isAdmin && (
            <Link href="/admin" className={styles.adminPill}>Admin</Link>
          )}

          {lang && (
            <nav className={styles.langs} aria-label={t?.switchLanguage}>
              {LANGUAGES.map(l => (
                <Link
                  key={l.code}
                  href={`${pathname}?lang=${l.code}`}
                  className={`${styles.lang} ${l.code === lang ? styles.langActive : ''}`}
                  aria-current={l.code === lang ? 'true' : undefined}
                  aria-label={l.english}
                  title={l.english}
                  lang={l.code}
                  scroll={false}
                  onClick={() => rememberLang(l.code)}
                >
                  {SHORT[l.code]}
                </Link>
              ))}
            </nav>
          )}

          <UserChip lang={lang} />
        </div>
      </div>
    </header>

    {back && (
      <Link
        href={back.href}
        className={`${styles.floatBack} ${backLift ? styles.floatBackLift : ''}`}
        aria-label={`${t?.back ?? 'Back'}: ${back.label}`}
      >
        <IconChevron size={20} className={styles.backIcon} />
        <span className={styles.floatBackKind} aria-hidden="true">
          {back.emoji ? back.emoji : back.icon === 'home' ? <IconHome size={18} /> : back.icon === 'language' ? <IconGlobe size={18} /> : <IconBook size={18} />}
        </span>
        <span className={styles.floatBackLabel}>{back.label}</span>
      </Link>
    )}
    </>
  );
}
