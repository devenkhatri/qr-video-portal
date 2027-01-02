/** Reads colours out of stylesheets, so tests can tell what a screen looks like without a browser. */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

export const read = (file: string) => readFileSync(join(process.cwd(), file), 'utf8');

export const filesIn = (dir: string, ending: string): string[] =>
  readdirSync(join(process.cwd(), dir), { recursive: true, encoding: 'utf8' })
    .filter(f => f.endsWith(ending))
    .map(f => `${dir}/${f}`)
    .sort();

/** Every stylesheet that styles a staff screen; some are shared with public pages */
export const STAFF_CSS = [
  'components/ui.module.css',
  'components/QrModal.module.css',
  'components/FloatingActions.module.css',
  'app/admin/login/login.module.css',
  'app/camp/camp.module.css',
  ...filesIn('components/admin', '.module.css'),
  ...filesIn('components/camp', '.module.css'),
];

export type Tokens = Record<string, string>;

const withoutComments = (css: string) => css.replace(/\/\*[\s\S]*?\*\//g, '');

/** The settings declared in the block opened by exactly this selector */
export function blockTokens(css: string, selector: string): Tokens {
  const clean = withoutComments(css);
  const start = clean.indexOf(`${selector} {`);
  if (start < 0) return {};
  const body = clean.slice(clean.indexOf('{', start) + 1, clean.indexOf('}', start));
  return Object.fromEntries(
    [...body.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)].map(m => [m[1], m[2].trim()])
  );
}

export const rootTokens = (css: string) => blockTokens(css, ':root');

function substitute(value: string, tokens: Tokens): string {
  let out = value;
  for (let pass = 0; pass < 10; pass++) {
    // A setting nobody declares (--tone) is left alone
    const next = out.replace(/var\((--[\w-]+)(?:\s*,\s*([^()]*(?:\([^()]*\))?[^()]*))?\)/g,
      (whole, name: string, fallback?: string) => tokens[name] ?? fallback ?? whole);
    if (next === out) break;
    out = next;
  }
  return out.replace(/calc\(\s*([\d.]+)\s*\*\s*([\d.]+)\s*\)/g, (_, a, b) => String(Number(a) * Number(b)));
}

const COLOUR = /#[0-9a-fA-F]{8}\b|#[0-9a-fA-F]{6}\b|#[0-9a-fA-F]{3,4}\b|rgba?\([^()]*\)/g;

function normalise(colour: string): string {
  if (colour.startsWith('#')) {
    let hex = colour.slice(1);
    if (hex.length <= 4) hex = [...hex].map(c => c + c).join('');
    const [r, g, b, a = 255] = hex.match(/../g)!.map(h => parseInt(h, 16));
    return [r, g, b, Number((a / 255).toFixed(3))].join(',');
  }
  const [r, g, b, a = 1] = colour.slice(colour.indexOf('(') + 1, -1).split(/[\s,/]+/).filter(Boolean).map(Number);
  return [r, g, b, a].join(',');
}

/** Every colour the stylesheet ends up with, in order, as "r,g,b,a" */
export const resolvedColours = (css: string, tokens: Tokens): string[] =>
  (substitute(withoutComments(css), tokens).match(COLOUR) ?? []).map(normalise);

/** Colours typed in by hand, which a theme cannot change. Print rules are always black on white. */
export function typedColours(css: string): string[] {
  let clean = withoutComments(css);
  for (let at = clean.indexOf('@media print'); at >= 0; at = clean.indexOf('@media print')) {
    let depth = 0;
    let end = clean.indexOf('{', at);
    for (; end < clean.length; end++) {
      if (clean[end] === '{') depth++;
      if (clean[end] === '}' && --depth === 0) break;
    }
    clean = clean.slice(0, at) + clean.slice(end + 1);
  }
  return (clean.match(COLOUR) ?? []).filter(c => !c.includes('var('));
}
