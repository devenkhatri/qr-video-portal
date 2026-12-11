import type { Lang } from './languages';

/**
 * Where "home" points. A signed-in reader's home is the first page they see after signing in;
 * everyone else goes to the public home page.
 */
export function homeHref(signedIn: boolean, lang?: Lang): string {
  if (!signedIn) return '/';
  return lang ? `/start?lang=${lang}` : '/start';
}
