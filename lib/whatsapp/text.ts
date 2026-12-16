/**
 * What the WhatsApp consent conversation says, and how a typed number is read. No server imports.
 */
import type { Lang } from '../languages';

/** The labels are fixed in the approved `program_consent_v1` template: taps are recognised by them. */
export const BUTTONS = {
  same: { id: 'CONSENT_SAME', label: 'Confirm this number' },
  other: { id: 'CONSENT_OTHER', label: 'Other number' },
} as const;

export const LANGUAGE_BUTTONS = [
  { id: 'LANG_EN', label: 'English', lang: 'en' },
  { id: 'LANG_HI', label: 'हिन्दी', lang: 'hi' },
  { id: 'LANG_GU', label: 'ગુજરાતી', lang: 'gu' },
] as const;

export const REPLIES: {
  askNumber: string;
  askNumberAgain: string;
  askLanguage: string;
  languageSaved: Record<Lang, string>;
} = {
  askNumber: 'Please type the 10-digit mobile number on which you would like to receive the content.',
  askNumberAgain: 'That does not look like a mobile number. Please type the 10 digits again.',
  askLanguage: 'Please select your preferred language.',
  languageSaved: {
    en: 'Thank you. We will send your messages in English.',
    hi: 'धन्यवाद। आपके संदेश हिन्दी में भेजे जाएँगे।',
    gu: 'આભાર. તમારા સંદેશા ગુજરાતીમાં મોકલવામાં આવશે.',
  },
};

/**
 * A mobile number typed by the reader, as 10 digits, or null. Deliberately stricter than
 * normalizeMobile, which trims extra digits and would turn a typo into a stranger's number.
 */
export function parseTypedMobile(input: string): string | null {
  const m = /^(?:\+91|91|0)?([6-9]\d{9})$/.exec(input.replace(/[\s-]/g, ''));
  return m ? m[1] : null;
}

/** The approved template as the reader sees it. This exact text is stored as the consent record. */
export function consentText(name: string, mobile: string): string {
  return [
    `Thank you, ${name}, for registering your mobile number ${mobile} for the Cancer Education & Support Program by oncocare.co.in.`,
    'We will send you regular educational content to support you throughout your treatment journey. We do not store any of your disease or treatment data. We only send you content to help improve your knowledge.',
    'Please confirm the mobile number on which you would like to receive this content.',
    'Then select your preferred language. All further messages will be sent in that language.',
    'Reply STOP to stop these messages.',
  ].join('\n\n');
}
