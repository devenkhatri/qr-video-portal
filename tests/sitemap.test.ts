import { afterEach, describe, expect, it, vi } from 'vitest';

async function urlsFor(appUrl: string) {
  vi.stubEnv('NEXT_PUBLIC_APP_URL', appUrl);
  vi.resetModules();
  const { default: sitemap } = await import('@/app/sitemap');
  return sitemap().map(entry => entry.url);
}

afterEach(() => vi.unstubAllEnvs());

describe('sitemap', () => {
  it('lists the home page in each language and the partner API docs', async () => {
    expect(await urlsFor('https://example.org')).toEqual([
      'https://example.org/',
      'https://example.org/?lang=hi',
      'https://example.org/?lang=en',
      'https://example.org/developers',
    ]);
  });

  it('does not double the slash when the site address ends with one', async () => {
    expect((await urlsFor('https://example.org/'))[0]).toBe('https://example.org/');
  });
});
