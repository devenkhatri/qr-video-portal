/** DRNT-65: which theme a staff screen opens in */
import { describe, expect, it } from 'vitest';
import { resolveTheme, THEME_SCRIPT } from '@/lib/theme';

describe('resolveTheme', () => {
  it('uses the saved choice over the phone', () => {
    expect(resolveTheme('light', false)).toBe('light');
    expect(resolveTheme('dark', true)).toBe('dark');
  });

  it('follows the phone with nothing saved', () => {
    expect(resolveTheme(null, true)).toBe('light');
    expect(resolveTheme(null, false)).toBe('dark');
  });

  it('follows the phone when the saved value makes no sense', () => {
    expect(resolveTheme('blue', true)).toBe('light');
  });
});

describe('the script that runs before the page is drawn', () => {
  const run = (getItem: () => string | null, prefersLight: boolean) => {
    const dataset: Record<string, string> = {};
    new Function('localStorage', 'matchMedia', 'document', THEME_SCRIPT)(
      { getItem }, () => ({ matches: prefersLight }), { documentElement: { dataset } });
    return dataset.theme;
  };

  it('sets the saved choice', () => {
    expect(run(() => 'dark', true)).toBe('dark');
  });

  it('follows the phone with nothing saved', () => {
    expect(run(() => null, true)).toBe('light');
  });

  it('still works when storage is blocked', () => {
    expect(run(() => { throw new Error('blocked'); }, true)).toBe('light');
  });
});
