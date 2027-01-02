/** DRNT-65: which theme a staff screen opens in */
import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import AdminShell from '@/components/admin/AdminShell';
import ThemeSwitch from '@/components/ThemeSwitch';
import { flipTheme } from '@/components/useTheme';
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

describe('the theme switch', () => {
  it('offers light while the server still assumes dark', () => {
    expect(renderToStaticMarkup(createElement(ThemeSwitch))).toContain('aria-label="Switch to light theme"');
  });

  it('is in the admin header', () => {
    const noop = () => {};
    const out = renderToStaticMarkup(createElement(AdminShell,
      { active: 'users', onTabChange: noop, onRefresh: noop, refreshing: false, onLogout: noop, children: null }));
    expect(out).toContain('aria-label="Switch to light theme"');
  });

  it.each(['components/camp/CampApp.tsx', 'app/camp/reports/page.tsx', 'app/camp/staff/page.tsx'])(
    'is in the header of %s', file => {
      expect(readFileSync(file, 'utf8')).toMatch(/<header[\s\S]*<ThemeSwitch[\s\S]*<\/header>/);
    });
});

describe('switching', () => {
  const page = (theme: string) => ({ documentElement: { dataset: { theme } } });

  it('flips the page and remembers it', () => {
    const doc = page('dark');
    const saved: string[] = [];
    flipTheme(doc, { setItem: (_k: string, v: string) => saved.push(v) });
    expect(doc.documentElement.dataset.theme).toBe('light');
    expect(saved).toEqual(['light']);
  });

  it('still flips when storage is blocked', () => {
    const doc = page('light');
    flipTheme(doc, { setItem: () => { throw new Error('blocked'); } });
    expect(doc.documentElement.dataset.theme).toBe('dark');
  });
});
