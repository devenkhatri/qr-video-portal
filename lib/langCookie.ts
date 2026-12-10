import type { Lang } from './languages';

/** Remembers the reader's language choice. The cookie holds only a language code. */
export const LANG_COOKIE = 'qr_lang';
const ONE_YEAR = 60 * 60 * 24 * 365;

export function langCookieString(code: Lang): string {
  return `${LANG_COOKIE}=${code}; Path=/; Max-Age=${ONE_YEAR}; SameSite=Lax`;
}

/** Browser only: call when the reader explicitly picks a language. */
export function rememberLang(code: Lang): void {
  document.cookie = langCookieString(code);
}
