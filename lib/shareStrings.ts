import type { Lang } from './languages';
import { SITE_NAME } from './site';

/** Share-dialog copy, following the page language. Brand name stays in English. */
export const SHARE: Record<
  Lang,
  { share: string; shareVia: string; message: (title: string) => string; emailSubject: string; instagramCopied: string; failed: string }
> = {
  gu: {
    share: 'શેર કરો',
    shareVia: 'આના દ્વારા શેર કરો',
    message: title => `${title}: ${SITE_NAME} પર વાંચો`,
    emailSubject: SITE_NAME,
    instagramCopied: 'લિંક કૉપિ થઈ. Instagram માં પેસ્ટ કરો.',
    failed: 'શેર કરી શકાયું નહીં',
  },
  hi: {
    share: 'साझा करें',
    shareVia: 'इसके माध्यम से साझा करें',
    message: title => `${title}: ${SITE_NAME} पर पढ़ें`,
    emailSubject: SITE_NAME,
    instagramCopied: 'लिंक कॉपी हो गया। Instagram में पेस्ट करें।',
    failed: 'साझा नहीं किया जा सका',
  },
  en: {
    share: 'Share',
    shareVia: 'Share via',
    message: title => `Read “${title}” on ${SITE_NAME}`,
    emailSubject: SITE_NAME,
    instagramCopied: 'Link copied. Paste it in Instagram.',
    failed: 'Could not share',
  },
};
