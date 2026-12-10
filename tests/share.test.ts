import { describe, expect, it } from 'vitest';
import { LANGUAGES } from '@/lib/languages';
import { SITE_NAME } from '@/lib/site';
import { siteShareTarget } from '@/lib/siteShare';

const ORIGIN = 'https://example.org';

describe('sharing the home page', () => {
  it.each(LANGUAGES.map(l => l.code))('links to the home page in %s', lang => {
    const target = siteShareTarget(ORIGIN, lang);
    expect(target.url).toBe(`${ORIGIN}/?lang=${lang}`);
    expect(target.key).toBe(`home-${lang}`);
    expect(target.title).toBe(SITE_NAME);
    expect(target.shareMessage).toContain(SITE_NAME);
  });

  it('writes the message and the card line in each language', () => {
    const targets = LANGUAGES.map(l => siteShareTarget(ORIGIN, l.code));
    expect(new Set(targets.map(t => t.shareMessage)).size).toBe(LANGUAGES.length);
    expect(new Set(targets.map(t => t.subtext)).size).toBe(LANGUAGES.length);
  });
});
