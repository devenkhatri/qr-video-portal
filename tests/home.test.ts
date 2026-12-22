import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import HomePage from '@/app/page';
import { LANGUAGES } from '@/lib/languages';
import { homeCopy, introVideoId, SETTING_DEFAULTS } from '@/lib/settingKeys';
import { seedGuide } from './helpers/fixtures';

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

describe('home page chapter outline (DRNT-41)', () => {
  beforeEach(seedGuide);

  const render = async (lang: string) =>
    renderToStaticMarkup(await HomePage({ searchParams: Promise.resolve({ lang }) }));
  /** Just the outline section, so other homepage text can't satisfy these checks. */
  const outlineOf = (html: string) => {
    const start = html.indexOf('aria-labelledby="outline-title"');
    return html.slice(start, html.indexOf('</section>', start));
  };

  it('hides the chapters behind one collapsed toggle, then one collapsed card per visible chapter', async () => {
    const outline = outlineOf(await render('en'));
    expect(outline.match(/<details/g)).toHaveLength(3); // the toggle + one per chapter
    expect(outline).not.toContain(' open');
    expect(outline.indexOf('Show all chapters')).toBeGreaterThan(-1);
    expect(outline.indexOf('Show all chapters')).toBeLessThan(outline.indexOf('<ol'));
    for (const text of ['First', '2 points', 'Heading 1', 'Heading 2', 'Second', '1 point', 'S1']) expect(outline).toContain(text);
    expect(outline).toContain('2 Chapters · 3 points');
    expect(outline).toContain('Expand all');
    expect(outline).not.toContain('Hidden');
  });

  it('is read-only: no links into chapters or points', async () => {
    const html = await render('en');
    expect(outlineOf(html)).not.toContain('<a ');
    expect(html).not.toContain('/guide/');
  });

  it.each(LANGUAGES.map(l => l.code))("shows the heading, buttons and titles in the visitor's language (%s)", async lang => {
    const outline = outlineOf(await render(lang));
    const copy = homeCopy(lang as 'en' | 'hi' | 'gu', SETTING_DEFAULTS).outline;
    expect(outline).toContain(copy.title);
    expect(outline).toContain(copy.show);
    expect(outline).toContain(copy.expandAll);
    expect(outline).toContain(`>${{ en: 'S1', hi: 'ब', gu: 'બ' }[lang as 'en' | 'hi' | 'gu']}<`);
  });
});
