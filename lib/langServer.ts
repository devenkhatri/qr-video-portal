import { cookies } from 'next/headers';
import { LANG_COOKIE } from './langCookie';
import { resolveLang, type Lang } from './languages';

/** Language for this request: ?lang= first, then the saved choice, then the default. */
export async function getRequestLang(param: string | undefined): Promise<Lang> {
  const saved = (await cookies()).get(LANG_COOKIE)?.value;
  return resolveLang(param, saved);
}
