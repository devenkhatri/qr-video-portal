import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import { getIronSession } from 'iron-session';
import { isSignedIn, sessionOptions, SessionData } from '@/lib/session';
import { getAvailableLanguages } from '@/lib/guide';
import { LANGUAGES } from '@/lib/languages';
import { getRequestLang } from '@/lib/langServer';
import { STRINGS } from '@/lib/strings';
import SiteFooter from '@/components/SiteFooter';
import StartClient from './StartClient';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Read the guidebook',
  robots: { index: false },
};

interface StartPageProps {
  searchParams: Promise<{ lang?: string }>;
}

export default async function StartPage({ searchParams }: StartPageProps) {
  const { lang: langParam } = await searchParams;
  const lang = await getRequestLang(langParam);
  const cookieStore = await cookies();
  const session = await getIronSession<SessionData>(cookieStore, sessionOptions);

  const available = await getAvailableLanguages();
  const languages = LANGUAGES.filter(l => available.includes(l.code));

  return (
    <>
      <StartClient
        isAdmin={isSignedIn(session)}
        languages={languages.map(({ code, label, english }) => ({ code, label, english }))}
        lang={lang}
        hint={STRINGS[lang].chooseLanguageHint}
      />
      <SiteFooter lang={lang} />
    </>
  );
}
