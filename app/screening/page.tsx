import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import { getIronSession } from 'iron-session';
import { sessionOptions, SessionData } from '@/lib/session';
import { resolveLang } from '@/lib/languages';
import { getRawContent } from '@/lib/guide';
import { pickIntroVideo, SCREENING_INTRO_POINT_ID } from '@/lib/screening';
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

  // The intro video lives in chapter 2 of the guide; if the Sheet can't be read the card simply has no video
  let introVideo: ReturnType<typeof pickIntroVideo> = null;
  try {
    const { points } = await getRawContent();
    introVideo = pickIntroVideo(points.find(p => p.id === SCREENING_INTRO_POINT_ID)?.videos, lang);
  } catch {
    introVideo = null;
  }

  return (
    <>
      <ScreeningClient
        lang={lang}
        introVideo={introVideo}
        isAdmin={Boolean(session.isAdmin)}
        returnTo={safeReturnTo(returnTo, `/guide?lang=${lang}`)}
      />
      <SiteFooter lang={lang} />
    </>
  );
}
