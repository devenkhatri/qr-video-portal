import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import { getIronSession } from 'iron-session';
import { sessionOptions, SessionData } from '@/lib/session';
import { resolveLang } from '@/lib/languages';
import { getRawContent } from '@/lib/guide';
import { pickIntroVideo, SCREENING_INTRO_POINTS, type IntroVideo } from '@/lib/screening';
import SiteFooter from '@/components/SiteFooter';
import ScreeningClient from './ScreeningClient';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Cancer self-screening',
  robots: { index: false },
};

interface ScreeningPageProps {
  searchParams: Promise<{ lang?: string; returnTo?: string }>;
}

/** Only same-site paths are allowed, so the link can't be used as an open redirect. */
function safeReturnTo(v: string | undefined, fallback: string) {
  if (!v || !v.startsWith('/') || v.startsWith('//') || v.startsWith('/\\')) return fallback;
  return v;
}

export default async function ScreeningPage({ searchParams }: ScreeningPageProps) {
  const { lang: langParam, returnTo } = await searchParams;
  const lang = resolveLang(langParam);
  const cookieStore = await cookies();
  const session = await getIronSession<SessionData>(cookieStore, sessionOptions);

  // The intro videos (men / women) live in chapter 2 of the guide; if the Sheet can't be read the card simply has none
  let introVideos: IntroVideo[] = [];
  try {
    const { points } = await getRawContent();
    for (const { key, pointId } of SCREENING_INTRO_POINTS) {
      const v = pickIntroVideo(points.find(p => p.id === pointId)?.videos, lang);
      if (v) introVideos.push({ key, ...v });
    }
  } catch {
    introVideos = [];
  }

  return (
    <>
      <ScreeningClient
        lang={lang}
        introVideos={introVideos}
        isAdmin={Boolean(session.isAdmin)}
        returnTo={safeReturnTo(returnTo, `/guide?lang=${lang}`)}
      />
      <SiteFooter lang={lang} />
    </>
  );
}
