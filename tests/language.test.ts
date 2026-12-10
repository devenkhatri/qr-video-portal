import { describe, expect, it } from 'vitest';
import { resolveLang } from '@/lib/languages';
import { langCookieString, LANG_COOKIE } from '@/lib/langCookie';

describe('resolveLang: URL, then saved choice, then default', () => {
  it('prefers the URL over the saved choice', () => {
    expect(resolveLang('hi', 'en')).toBe('hi');
  });
  it('uses the saved choice when the URL has none', () => {
    expect(resolveLang(undefined, 'en')).toBe('en');
  });
  it('ignores an invalid URL value and uses the saved choice', () => {
    expect(resolveLang('xx', 'hi')).toBe('hi');
  });
  it('falls back to the default when the saved value is unknown, empty or missing', () => {
    expect(resolveLang(undefined, 'fr')).toBe('gu');
    expect(resolveLang(undefined, '')).toBe('gu');
    expect(resolveLang(undefined, undefined)).toBe('gu');
  });
});

describe('language cookie', () => {
  it('is named qr_lang and lasts a year for the whole site', () => {
    expect(LANG_COOKIE).toBe('qr_lang');
    const c = langCookieString('hi');
    expect(c).toContain('qr_lang=hi');
    expect(c).toContain('Path=/');
    expect(c).toContain('SameSite=Lax');
    expect(c).toContain('Max-Age=31536000');
  });
});
