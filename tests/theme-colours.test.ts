/**
 * DRNT-65: staff screens get a light theme, and the dark theme must stay exactly as it was.
 * The snapshot holds the colours recorded before they became shared settings: never update it to
 * make a run pass.
 */
import { describe, expect, it } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import AdminShell from '@/components/admin/AdminShell';
import { blockTokens, filesIn, read, resolvedColours, rootTokens, STAFF_CSS, typedColours } from './helpers/colours';
import { DARK_CHART_COLOURS, chartColoursFrom } from '@/components/admin/useChartColours';

const tokens = () => rootTokens(read('app/globals.css'));

// Public pages use these too
const EXISTING = [
  '--color-bg', '--color-surface', '--color-surface-2', '--color-border', '--color-border-hover',
  '--color-primary', '--color-primary-dark', '--color-primary-glow', '--color-primary-subtle',
  '--color-success-subtle', '--color-accent', '--color-text', '--color-text-muted', '--color-text-dim',
  '--color-success', '--color-error', '--color-warning', '--gradient-hero', '--gradient-card',
  '--gradient-primary', '--shadow-card', '--shadow-glow',
];

describe('reading colours', () => {
  it('reads short hex', () => {
    expect(resolvedColours('a { color: #fff; }', {})).toEqual(['255,255,255,1']);
  });

  it('follows settings and works out strengths', () => {
    const t = { '--a': '1 2 3', '--k': '1' };
    expect(resolvedColours('a { color: rgb(var(--a) / calc(0.5 * var(--k))); }', t)).toEqual(['1,2,3,0.5']);
  });
});

describe('the dark theme', () => {
  it.each(STAFF_CSS)('%s keeps its dark colours', file => {
    expect(resolvedColours(read(file), tokens())).toMatchSnapshot();
  });

  it('keeps the existing shared settings', () => {
    const t = tokens();
    expect(Object.fromEntries(EXISTING.map(n => [n, resolvedColours(t[n], t)]))).toMatchSnapshot();
  });
});

describe('staff stylesheets', () => {
  it.each(STAFF_CSS)('%s has no typed colours', file => {
    expect(typedColours(read(file))).toEqual([]);
  });
});

// QrModal.tsx is left out: it draws the printed QR card, which is the same in both themes
const STAFF_TSX = [
  ...filesIn('components/admin', '.tsx'),
  ...filesIn('components/camp', '.tsx'),
  ...filesIn('app/admin', '.tsx'),
  ...filesIn('app/camp', '.tsx'),
];

describe('staff components', () => {
  it.each(STAFF_TSX)('%s has no typed colours', file => {
    // "#a1" in a URL or a label is not a colour: hex counts only when quoted or inside rgb()
    expect(read(file).match(/['"`]#[0-9a-fA-F]{3,8}\b|rgba?\(\s*\d/g) ?? []).toEqual([]);
  });
});

describe('chart colours', () => {
  it('start as the values in the stylesheet', () => {
    const t = tokens();
    expect(chartColoursFrom(name => t[name] ?? '')).toEqual(DARK_CHART_COLOURS);
  });
});

const LIGHT = ":root[data-theme='light']:has([data-staff])";
const light = () => ({ ...tokens(), ...blockTokens(read('app/globals.css'), LIGHT) });

/** WCAG contrast of two settings in the light theme */
function contrast(text: string, on: string): number {
  const t = light();
  const luminance = (name: string) => {
    const [r, g, b] = resolvedColours(t[name], t)[0].split(',').map(Number).map(v => {
      const c = v / 255;
      return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const [hi, lo] = [luminance(text), luminance(on)].sort((a, b) => b - a);
  return (hi + 0.05) / (lo + 0.05);
}

describe('the light theme', () => {
  it('has a value for every dark setting', () => {
    const dark = Object.keys(tokens()).filter(n => /^--(rgb|color|chart|gradient|glow|shadow)-/.test(n));
    const set = blockTokens(read('app/globals.css'), LIGHT);
    // Settings built only from other settings change by themselves
    const derived = (n: string) => /var\(--(rgb|color|glow|shadow)-/.test(tokens()[n]);
    expect(dark.filter(n => !set[n] && !derived(n))).toEqual([]);
  });

  it.each([
    ...['--color-text', '--color-text-muted', '--color-text-dim'].flatMap(text =>
      ['--color-bg', '--color-surface', '--color-surface-2'].map(on => [text, on])),
    ['--color-success-text', '--color-surface'],
    ['--color-warning-text', '--color-surface'],
    ['--color-error-text', '--color-surface'],
    ['--color-primary', '--color-surface'],
    ['--color-on-primary', '--color-primary'],
    ['--color-on-primary', '--color-primary-dark'],
    ['--color-on-success', '--color-success'],
  ])('%s is readable on %s', (text, on) => {
    expect(contrast(text, on)).toBeGreaterThanOrEqual(4.5);
  });

  it('never applies without a staff screen on the page', () => {
    const css = read('app/globals.css').replace(/\/\*[\s\S]*?\*\//g, '');
    const selectors = css.match(/[^{}]*\[data-theme='light'\][^{}]*(?=\{)/g) ?? [];
    expect(selectors.length).toBeGreaterThan(0);
    expect(selectors.filter(x => !x.includes(':has([data-staff])'))).toEqual([]);
  });

  it('marks the admin screen as a staff screen', () => {
    const noop = () => {};
    const out = renderToStaticMarkup(createElement(AdminShell,
      { active: 'users', onTabChange: noop, onRefresh: noop, refreshing: false, onLogout: noop, children: null }));
    expect(out).toContain('data-staff');
  });

  it.each([
    'app/admin/login/page.tsx', 'components/camp/CampApp.tsx', 'app/camp/reports/page.tsx', 'app/camp/staff/page.tsx',
  ])('%s is marked as a staff screen', file => {
    expect(read(file)).toMatch(/<main [^>]*data-staff/);
  });
});
