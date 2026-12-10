import type { QrTarget } from '@/components/QrModal';
import type { Lang } from './languages';
import { SHARE } from './shareStrings';
import { SITE_NAME } from './site';

/** The QR card and share message for passing the home page on, in the sharer's language. */
export function siteShareTarget(origin: string, lang: Lang): QrTarget {
  return {
    key: `home-${lang}`,
    title: SITE_NAME,
    url: `${origin}/?lang=${lang}`,
    subtext: SHARE[lang].siteCard,
    shareMessage: SHARE[lang].siteMessage,
  };
}
