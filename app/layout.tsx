import { THEME_SCRIPT } from '@/lib/theme';
import type { Metadata, Viewport } from 'next';
import SourceCapture from '@/components/SourceCapture';
import FloatingActions from '@/components/FloatingActions';
import { Inter, Noto_Sans_Gujarati, Noto_Sans_Devanagari } from 'next/font/google';
import { Analytics } from '@vercel/analytics/next';
import { getSettings } from '@/lib/settings';
import { SITE_URL } from '@/lib/site';
import { SiteNameProvider } from '@/components/SiteNameProvider';
import './globals.css';

const inter = Inter({
  subsets: ['latin'],
  display: 'swap',
  variable: '--font-inter',
});

// Indic scripts: Inter has no Gujarati/Devanagari glyphs, so these are used as per-glyph fallbacks
const notoGujarati = Noto_Sans_Gujarati({
  subsets: ['gujarati'],
  display: 'swap',
  variable: '--font-noto-gujarati',
});

const notoDevanagari = Noto_Sans_Devanagari({
  subsets: ['devanagari'],
  display: 'swap',
  variable: '--font-noto-devanagari',
});

// Pages that are not forced dynamic pick up edited settings within a minute
export const revalidate = 60;

export async function generateMetadata(): Promise<Metadata> {
  const { site_name: name, share_title: shareTitle, site_description: description } = await getSettings();
  return {
    metadataBase: new URL(SITE_URL),
    title: {
      default: name,
      template: `%s | ${name}`,
    },
    description,
    // Google Search Console ownership of www.oncocare.co.in; removing it drops the verification
    verification: { google: 'm91STssQuxqIaMlv4zWcqEk8IJxkQ275EnrcDHmNML4' },
    // Icons come from the app/ file conventions (favicon.ico, icon.png, apple-icon.png), so Next.js
    // generates the <link> tags, with the right sizes, from the files themselves.
    openGraph: {
      title: shareTitle,
      description,
      url: SITE_URL,
      siteName: name,
      images: [
        {
          url: '/og-image.jpg',
          width: 1376,
          height: 768,
          alt: shareTitle,
        },
      ],
      locale: 'en_US',
      type: 'website',
    },
    twitter: {
      card: 'summary_large_image',
      title: shareTitle,
      description,
      images: ['/og-image.jpg'],
    },
  };
}

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 5,
};

export default async function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const { site_name: siteName } = await getSettings();

  return (
    {/* The script sets data-theme before React starts, so the server and browser differ here */}
    <html lang="en" className={inter.className} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      <body
        className={`${notoGujarati.variable} ${notoDevanagari.variable}`}
        style={{
          fontFamily:
            "var(--font-inter), var(--font-noto-gujarati), var(--font-noto-devanagari), system-ui, sans-serif",
        }}
      >
        <SiteNameProvider name={siteName}>
          <SourceCapture />
          {children}
          <FloatingActions />
        </SiteNameProvider>
        <Analytics />
      </body>
    </html>
  );
}
