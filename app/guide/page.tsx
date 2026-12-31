import type { Metadata } from 'next';
import Link from 'next/link';
import { cookies } from 'next/headers';
import { getIronSession } from 'iron-session';
import { isSignedIn, sessionOptions, SessionData } from '@/lib/session';
import { getChapters } from '@/lib/guide';
import { getRequestLang } from '@/lib/langServer';
import { STRINGS } from '@/lib/strings';
import { SHARE } from '@/lib/shareStrings';
import SiteHeader from '@/components/SiteHeader';
import SiteFooter from '@/components/SiteFooter';
import SiteShare from '@/components/SiteShare';
import { IconHome } from '@/components/admin/icons';
import ScreeningBanner from '@/components/ScreeningBanner';
import ChapterCards from '@/components/ChapterCards';
import ContinueReading from '@/components/ContinueReading';
import RiskScoreCard from '@/components/RiskScoreCard';
import styles from './guide.module.css';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Chapters',
  robots: { index: false },
};

interface GuidePageProps {
  searchParams: Promise<{ lang?: string }>;
}

export default async function GuidePage({ searchParams }: GuidePageProps) {
  const cookieStore = await cookies();
  const session = await getIronSession<SessionData>(cookieStore, sessionOptions);
  const { lang: langParam } = await searchParams;
  const lang = await getRequestLang(langParam);
  const t = STRINGS[lang];
  const chapters = await getChapters(lang);

  return (
    <>
      <SiteHeader lang={lang} isAdmin={isSignedIn(session)} back={{ href: `/start?lang=${lang}`, label: t.language, icon: 'language' }} />
      <ScreeningBanner lang={lang} />

      <main id="main" className={styles.main}>
        <div className={styles.wrap} lang={lang}>
          <div className={styles.heading}>
            <div className={styles.headingText}>
              <h1 className={styles.title}>{t.chapters}</h1>
              <p className={styles.hint}>{t.chaptersHint}</p>
            </div>
            <div className={styles.headingActions}>
              <Link href={`/?lang=${lang}`} className={styles.homeLink}>
                <IconHome size={18} /> {SHARE[lang].home}
              </Link>
              <SiteShare lang={lang} />
            </div>
          </div>

          <div className={styles.cards}>
            <div className={styles.risk}>
              <RiskScoreCard lang={lang} />
            </div>
            <div className={styles.continue}>
              <ContinueReading lang={lang} />
            </div>
          </div>

          <ChapterCards chapters={chapters} lang={lang} />
        </div>
      </main>

      <SiteFooter lang={lang} />
    </>
  );
}
