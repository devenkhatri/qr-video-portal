/**
 * DRNT-65: staff screens get a light theme, and the dark theme must stay exactly as it was.
 * The snapshot holds the colours recorded before they became shared settings: never update it to
 * make a run pass.
 */
import { describe, expect, it } from 'vitest';
import { filesIn, read, resolvedColours, rootTokens, STAFF_CSS, typedColours } from './helpers/colours';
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
