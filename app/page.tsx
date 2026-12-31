import type { Metadata } from 'next';
import Link from 'next/link';
import { cookies } from 'next/headers';
import { getIronSession } from 'iron-session';
import { isSignedIn, sessionOptions, SessionData } from '@/lib/session';
import { homeCopy, introVideoId } from '@/lib/settingKeys';
import { getSettings } from '@/lib/settings';
import IntroVideo from '@/components/IntroVideo';
import ChapterOutline from '@/components/ChapterOutline';
import { getOutline } from '@/lib/guide';
import { getRequestLang } from '@/lib/langServer';
import SiteHeader from '@/components/SiteHeader';
import SiteFooter from '@/components/SiteFooter';
import SiteShare from '@/components/SiteShare';
import { IconCheck, IconChevron } from '@/components/admin/icons';
import styles from './page.module.css';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  const { site_name: name } = await getSettings();
  return {
    title: `${name}: Capacity Building Program to Bridge Gaps in Cancer Care`,
    description:
      'A free, multilingual cancer education and support program for patients, families, health workers, hospitals and districts. Read the guidebook in Gujarati, Hindi or English.',
  };
}

interface HomePageProps {
  searchParams: Promise<{ lang?: string }>;
}

export default async function HomePage({ searchParams }: HomePageProps) {
  const { lang: langParam } = await searchParams;
  const lang = await getRequestLang(langParam);
  const settings = await getSettings();
  const copy = homeCopy(lang, settings);
  const outline = await getOutline(lang);
  const videoId = introVideoId(settings, lang);
  const cookieStore = await cookies();
  const session = await getIronSession<SessionData>(cookieStore, sessionOptions);

  return (
    <>
      <SiteHeader lang={lang} isAdmin={isSignedIn(session)} />

      <main id="main" className={styles.main} lang={lang}>
        {/* 1. Hero: what this is, and the two things most visitors need */}
        <section className={styles.hero} aria-labelledby="hero-title">
          <div className={styles.container}>
            {copy.helpline.number && (
              <span className={styles.eyebrow}>
                <span aria-hidden="true">📞</span> {copy.helpline.label}: {copy.helpline.number}
              </span>
            )}
            <h1 id="hero-title" className={styles.title}>{copy.title}</h1>
            <h2 className={styles.tagline}>{copy.tagline}</h2>
            <div className={styles.heroActions}>
              <SiteShare lang={lang} />
            </div>
          </div>
        </section>

        {/* 5. What the program offers */}
        <section className={styles.container} aria-labelledby="offer-title">
          <div className={styles.sectionHead}>
            <h2 id="offer-title" className={styles.h2}>{copy.highlightsTitle}</h2>
          </div>
          <ul className={styles.highlights}>
            {copy.highlights.map(h => (
              <li key={h}>
                <span className={styles.tick} aria-hidden="true"><IconCheck size={14} /></span>
                <span>{h}</span>
              </li>
            ))}
          </ul>
        </section>

        {/* Everything the guidebook covers: titles only, read-only (DRNT-41) */}
        {outline.length > 0 && (
          <section className={styles.container} aria-labelledby="outline-title">
            <ChapterOutline chapters={outline} lang={lang} copy={copy.outline} />
          </section>
        )}

        {/* 4. Who it is for */}
        <section className={styles.container} aria-labelledby="who-title">
          <div className={styles.sectionHead}>
            <h2 id="who-title" className={styles.h2}>{copy.audiencesTitle}</h2>
            <p className={styles.lead}>{copy.audiencesLead}</p>
          </div>

          <ul className={styles.audiences}>
            {copy.audiences.map(a => (
              <li key={a.title} className={styles.audience} style={{ ['--accent' as string]: a.accent }}>
                <span className={styles.audienceIcon} aria-hidden="true">{a.icon}</span>
                <h3 className={styles.audienceTitle}>{a.title}</h3>
                <p className={styles.audienceProgram}>{a.program}</p>
                <p className={styles.audienceText}>{a.text}</p>
              </li>
            ))}
          </ul>
        </section>

        {/* 2. Proof */}
        <section className={styles.container} aria-label={copy.impactLabel}>
          <ul className={styles.stats}>
            {copy.stats.map(s => (
              <li key={s.label} className={styles.stat}>
                <strong>{s.value}</strong>
                <span>{s.label}</span>
              </li>
            ))}
          </ul>
        </section>

        {/* 6. Starting point: leads to /start (registration, then language choice) */}
        <section className={styles.container} aria-labelledby="help-title">
          <div className={styles.helpBand}>
            <div>
              <h2 id="help-title" className={styles.helpTitle}>{copy.journeyTitle}</h2>
              <p className={styles.helpText}>{copy.journeyText}</p>
            </div>
            <div className={styles.helpActions}>
              <Link href={`/start?lang=${lang}`} className={styles.primaryBtn}>
                {copy.registerCta} <IconChevron size={18} />
              </Link>
            </div>
          </div>
        </section>

        {/* Intro video: follows the registration area */}
        {videoId && (
          <section className={styles.container} aria-label={copy.videoLabel}>
            {/* key: a new video (language change) starts from its thumbnail again */}
            <IntroVideo key={videoId} youtubeId={videoId} label={copy.videoLabel} />
          </section>
        )}

        {/* 7. Credits */}
        {copy.supportedBy.length > 0 && (
          <section className={`${styles.container} ${styles.supporters}`} aria-labelledby="support-title">
            <h2 id="support-title" className={styles.supportTitle}>{copy.supportedByTitle}</h2>
            <ul className={styles.supportList}>
              {copy.supportedBy.map(s => <li key={s}>{s}</li>)}
            </ul>
          </section>
        )}
      </main>

      <SiteFooter lang={lang} />
    </>
  );
}
