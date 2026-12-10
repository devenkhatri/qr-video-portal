export const LANGUAGES = [
  { code: 'gu', label: 'ગુજરાતી', english: 'Gujarati' },
  { code: 'hi', label: 'हिन्दी', english: 'Hindi' },
  { code: 'en', label: 'English', english: 'English' },
] as const;

export type Lang = (typeof LANGUAGES)[number]['code'];
export const DEFAULT_LANG: Lang = 'gu';

export function isLang(v: unknown): v is Lang {
  return LANGUAGES.some(l => l.code === v);
}

/** The URL choice wins, then the reader's saved choice, then the default. */
export function resolveLang(v: string | undefined, saved?: string): Lang {
  if (isLang(v)) return v;
  if (isLang(saved)) return saved;
  return DEFAULT_LANG;
}
