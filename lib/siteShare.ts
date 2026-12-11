import type { QrTarget } from '@/components/QrModal';
import type { Lang } from './languages';
import { SHARE } from './shareStrings';

/** The QR card and share message for passing the home page on, in the sharer's language. */
export function siteShareTarget(origin: string, lang: Lang, siteName: string): QrTarget {
  return {
    key: `home-${lang}`,
    title: siteName,
    url: `${origin}/?lang=${lang}`,
    subtext: SHARE[lang].siteCard,
    shareMessage: SHARE[lang].siteMessage(siteName),
  };
}
