import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import HomePage from '@/app/page';
import { LANGUAGES } from '@/lib/languages';
import { introVideoId, SETTING_DEFAULTS } from '@/lib/settingKeys';

vi.mock('next/headers', () => ({ cookies: async () => ({ get: () => undefined, set: () => {} }) }));
// These need a running app; only the order of the page's own sections is checked here
vi.mock('@/components/SiteHeader', () => ({ default: () => null }));
vi.mock('@/components/SiteFooter', () => ({ default: () => null }));
vi.mock('@/components/SiteShare', () => ({ default: () => null }));

describe('home page layout', () => {
  it.each(LANGUAGES.map(l => l.code))('shows the intro video after the registration area (%s)', async lang => {
    const html = renderToStaticMarkup(await HomePage({ searchParams: Promise.resolve({ lang }) }));
    const register = html.indexOf(`href="/start?lang=${lang}"`);
    const video = html.indexOf(introVideoId(SETTING_DEFAULTS, lang)!);

    expect(register).toBeGreaterThan(-1);
    expect(video).toBeGreaterThan(register);
    expect(video).toBeLessThan(html.indexOf('id="support-title"'));
  });
});
