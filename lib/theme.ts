/** Light or dark on staff screens. Public pages ignore this: the light settings need a staff marker. */
export type Theme = 'light' | 'dark';

export const THEME_KEY = 'theme';

export function resolveTheme(saved: string | null, prefersLight: boolean): Theme {
  if (saved === 'light' || saved === 'dark') return saved;
  return prefersLight ? 'light' : 'dark';
}

/**
 * The same rule as resolveTheme, as text for <head>: it must run before anything is drawn, and be part
 * of the page so the camp screen saved on a phone has it without internet.
 */
export const THEME_SCRIPT = `(function () {
  var saved = null;
  try { saved = localStorage.getItem('${THEME_KEY}'); } catch (e) {}
  if (saved !== 'light' && saved !== 'dark') saved = matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
  document.documentElement.dataset.theme = saved;
})();`;
