import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import NotFound from '@/app/not-found';
import { STRINGS } from '@/lib/strings';

const saved = vi.hoisted(() => ({ lang: undefined as string | undefined }));

vi.mock('next/headers', () => ({
  cookies: async () => ({ get: () => (saved.lang ? { value: saved.lang } : undefined) }),
}));
// The shared header and footer need a running app; this page's own content is what's checked here
vi.mock('@/components/SiteHeader', () => ({ default: () => null }));
vi.mock('@/components/SiteFooter', () => ({ default: () => null }));

async function pageFor(lang: string | undefined) {
  saved.lang = lang;
  return renderToStaticMarkup(await NotFound());
}

describe('page not found', () => {
  it.each(['gu', 'hi', 'en'] as const)('speaks the saved language (%s)', async lang => {
    const html = await pageFor(lang);
    expect(html).toContain(STRINGS[lang].pageNotFound);
    expect(html).toContain(STRINGS[lang].pageNotFoundText);
    expect(html).toContain(`href="/start?lang=${lang}"`);
    expect(html).toContain('href="/"');
  });

  it('uses Gujarati when no language has been chosen', async () => {
    expect(await pageFor(undefined)).toContain(STRINGS.gu.pageNotFound);
  });
});
