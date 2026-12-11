import { describe, expect, it } from 'vitest';
import { LANGUAGES, resolveLang } from '@/lib/languages';
import { HOME } from '@/lib/homeContent';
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

describe('Home page copy', () => {
  const langs = LANGUAGES.map(l => l.code);
  const strings = (v: unknown): string[] =>
    typeof v === 'string' ? [v] : Array.isArray(v) ? v.flatMap(strings) : v && typeof v === 'object' ? Object.values(v).flatMap(strings) : [];

  it('exists in every supported language', () => {
    for (const l of langs) expect(HOME[l], l).toBeDefined();
  });
  it('has no empty text in any language', () => {
    for (const l of langs) for (const s of strings(HOME[l])) expect(s.trim(), `${l}: empty text`).not.toBe('');
  });
  it('has the same number of stats, audiences, highlights and supporters in every language', () => {
    for (const l of langs) {
      expect(HOME[l].stats).toHaveLength(HOME.en.stats.length);
      expect(HOME[l].audiences).toHaveLength(HOME.en.audiences.length);
      expect(HOME[l].highlights).toHaveLength(HOME.en.highlights.length);
      expect(HOME[l].supportedBy).toHaveLength(HOME.en.supportedBy.length);
    }
  });
  it("uses the client's title and tagline in Gujarati and Hindi (DRNT-1)", () => {
    expect(HOME.gu.title).toBe('કેન્સરની સારવારની અસરકારકતા વધારવા માટેનો એજ્યુકેશન અને સપોર્ટ પ્રોગ્રામ');
    expect(HOME.gu.tagline).toBe('બધા માટે - ગમે ત્યાં!');
    expect(HOME.hi.title).toBe('कैंसर के इलाज को ज़्यादा असरदार बनाने के लिए एजुकेशन और सपोर्ट प्रोग्राम');
    expect(HOME.hi.tagline).toBe('सबके लिए - कहीं भी!');
  });
  it('does not use the formal words the client replaced', () => {
    const replaced = { gu: ['પુનર્વસન', 'ઉપશામક', 'એસએમએસ'], hi: ['पुनर्वास', 'उपशामक', 'एसएमएस'] } as const;
    for (const l of ['gu', 'hi'] as const)
      for (const word of replaced[l])
        expect(strings(HOME[l]).filter(s => s.includes(word)), `${l}: ${word}`).toEqual([]);
  });
  it('keeps the helpline and the figures identical in every language', () => {
    for (const l of langs) {
      expect(HOME[l].helpline.tel).toBe(HOME.en.helpline.tel);
      expect(HOME[l].helpline.number).toBe(HOME.en.helpline.number);
      expect(HOME[l].stats.map(s => s.value)).toEqual(HOME.en.stats.map(s => s.value));
      expect(HOME[l].audiences.map(a => a.accent)).toEqual(HOME.en.audiences.map(a => a.accent));
    }
  });
});
