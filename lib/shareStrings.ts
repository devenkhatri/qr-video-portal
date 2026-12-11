import type { Lang } from './languages';

/** Share-dialog copy, following the page language. Brand name stays in English. */
export const SHARE: Record<
  Lang,
  { share: string; shareVia: string; message: (title: string, siteName: string) => string; instagramCopied: string; failed: string;
    /** Sharing the whole site with someone (home page and dashboard) */
    shareSite: string; siteCard: string; siteMessage: (siteName: string) => string; home: string }
> = {
  gu: {
    share: 'શેર કરો',
    shareVia: 'આના દ્વારા શેર કરો',
    message: (title, siteName) => `${title}: ${siteName} પર વાંચો`,
    instagramCopied: 'લિંક કૉપિ થઈ. Instagram માં પેસ્ટ કરો.',
    failed: 'શેર કરી શકાયું નહીં',
    shareSite: 'કોઈની સાથે શેર કરો',
    siteCard: 'કેન્સર સંભાળની મફત માર્ગદર્શિકા',
    siteMessage: siteName => `કેન્સર સંભાળની મફત માર્ગદર્શિકા, ગુજરાતી, હિન્દી અને અંગ્રેજીમાં. તમને કે તમારા કોઈ ઓળખીતાને મદદરૂપ થઈ શકે છે: ${siteName}`,
    home: 'હોમ',
  },
  hi: {
    share: 'साझा करें',
    shareVia: 'इसके माध्यम से साझा करें',
    message: (title, siteName) => `${title}: ${siteName} पर पढ़ें`,
    instagramCopied: 'लिंक कॉपी हो गया। Instagram में पेस्ट करें।',
    failed: 'साझा नहीं किया जा सका',
    shareSite: 'किसी के साथ साझा करें',
    siteCard: 'कैंसर देखभाल की निःशुल्क गाइड',
    siteMessage: siteName => `कैंसर देखभाल की निःशुल्क गाइड, गुजराती, हिन्दी और अंग्रेज़ी में। यह आपके या आपके किसी परिचित के काम आ सकती है: ${siteName}`,
    home: 'होम',
  },
  en: {
    share: 'Share',
    shareVia: 'Share via',
    message: (title, siteName) => `Read “${title}” on ${siteName}`,
    instagramCopied: 'Link copied. Paste it in Instagram.',
    failed: 'Could not share',
    shareSite: 'Share with someone',
    siteCard: 'Free cancer care guide',
    siteMessage: siteName => `A free cancer care guide in Gujarati, Hindi and English. It may help you or someone you know: ${siteName}`,
    home: 'Home',
  },
};
