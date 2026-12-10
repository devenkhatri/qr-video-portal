import type { Lang } from './languages';
import { SITE_NAME } from './site';

/** Share-dialog copy, following the page language. Brand name stays in English. */
export const SHARE: Record<
  Lang,
  { share: string; shareVia: string; message: (title: string) => string; emailSubject: string; instagramCopied: string; failed: string;
    /** Sharing the whole site with someone (home page and dashboard) */
    shareSite: string; siteCard: string; siteMessage: string; home: string }
> = {
  gu: {
    share: 'શેર કરો',
    shareVia: 'આના દ્વારા શેર કરો',
    message: title => `${title}: ${SITE_NAME} પર વાંચો`,
    emailSubject: SITE_NAME,
    instagramCopied: 'લિંક કૉપિ થઈ. Instagram માં પેસ્ટ કરો.',
    failed: 'શેર કરી શકાયું નહીં',
    shareSite: 'કોઈની સાથે શેર કરો',
    siteCard: 'કેન્સર સંભાળની મફત માર્ગદર્શિકા',
    siteMessage: `કેન્સર સંભાળની મફત માર્ગદર્શિકા, ગુજરાતી, હિન્દી અને અંગ્રેજીમાં. તમને કે તમારા કોઈ ઓળખીતાને મદદરૂપ થઈ શકે છે: ${SITE_NAME}`,
    home: 'હોમ',
  },
  hi: {
    share: 'साझा करें',
    shareVia: 'इसके माध्यम से साझा करें',
    message: title => `${title}: ${SITE_NAME} पर पढ़ें`,
    emailSubject: SITE_NAME,
    instagramCopied: 'लिंक कॉपी हो गया। Instagram में पेस्ट करें।',
    failed: 'साझा नहीं किया जा सका',
    shareSite: 'किसी के साथ साझा करें',
    siteCard: 'कैंसर देखभाल की निःशुल्क गाइड',
    siteMessage: `कैंसर देखभाल की निःशुल्क गाइड, गुजराती, हिन्दी और अंग्रेज़ी में। यह आपके या आपके किसी परिचित के काम आ सकती है: ${SITE_NAME}`,
    home: 'होम',
  },
  en: {
    share: 'Share',
    shareVia: 'Share via',
    message: title => `Read “${title}” on ${SITE_NAME}`,
    emailSubject: SITE_NAME,
    instagramCopied: 'Link copied. Paste it in Instagram.',
    failed: 'Could not share',
    shareSite: 'Share with someone',
    siteCard: 'Free cancer care guide',
    siteMessage: `A free cancer care guide in Gujarati, Hindi and English. It may help you or someone you know: ${SITE_NAME}`,
    home: 'Home',
  },
};
