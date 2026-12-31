import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import { getIronSession } from 'iron-session';
import { isSignedIn, sessionOptions, SessionData } from '@/lib/session';
import { getRequestLang } from '@/lib/langServer';
import { getRawContent } from '@/lib/guide';
import { getScreeningConfig } from '@/lib/screeningConfig';
import {
  pickIntroVideo,
  pickQuestionInfo,
  questionInfoFor,
  INTRO_VIDEO_KEYS,
  type IntroVideo,
  type QuestionInfo,
} from '@/lib/screening';
import SiteFooter from '@/components/SiteFooter';
import type { RawPoint } from '@/types/guide';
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
  const lang = await getRequestLang(langParam);
  const cookieStore = await cookies();
  const session = await getIronSession<SessionData>(cookieStore, sessionOptions);
  // The questions are edited in the Sheet; the built-in set is used if the tabs are missing
  const { questions, bandCopy, tests, introPoints } = await getScreeningConfig();

  // The intro videos (men / women) live in chapter 2 of the guide; if the Sheet can't be read the card simply has none
  let introVideos: IntroVideo[] = [];
  // Each question's guide point (text + images); if the guide can't be read, only the question's own media shows
  let points: RawPoint[] = [];
  try {
    points = (await getRawContent()).points;
    for (const key of INTRO_VIDEO_KEYS) {
      const v = pickIntroVideo(points.find(p => p.id === introPoints[key])?.videos, lang);
      if (v) introVideos.push({ key, ...v });
    }
  } catch {
    introVideos = [];
    points = [];
  }

  // "Learn more" under each question: its own pictures / video from the screening_questions tab over the guide point's
  const questionInfo: Record<number, QuestionInfo> = {};
  for (const q of questions) {
    const fromPoint = q.pointId ? pickQuestionInfo(points.find(p => p.id === q.pointId), lang, q.imagesOnly) : null;
    const info = questionInfoFor(q, fromPoint, lang);
    if (info) questionInfo[q.id] = info;
  }

  return (
    <>
      <ScreeningClient
        lang={lang}
        questions={questions}
        bandCopy={bandCopy}
        tests={tests}
        introVideos={introVideos}
        questionInfo={questionInfo}
        isAdmin={isSignedIn(session)}
        returnTo={safeReturnTo(returnTo, `/guide?lang=${lang}`)}
      />
      <SiteFooter lang={lang} />
    </>
  );
}
