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
  numberSent: string;
  tryAgain: string;
  stopped: string;
  stopFailed: string;
  resumed: string;
  resumedPending: string;
  startFailed: string;
  askLanguage: string;
  languageSaved: Record<Lang, string>;
} = {
  askNumber: 'Please type the 10-digit mobile number on which you would like to receive the content.',
  askNumberAgain: 'That does not look like a mobile number. Please type the 10 digits again.',
  numberSent: 'Thank you. We have sent a confirmation message to that number. Please confirm it there.',
  tryAgain: 'Sorry, something went wrong on our side. Please try again in a minute.',
  stopped: 'You have been unsubscribed. We will not send you any more messages from the Cancer Education & Support Program. Reply START at any time to receive them again.',
  stopFailed: 'Sorry, we could not confirm your STOP request. Please send STOP again.',
  resumed: 'Welcome back. You will receive messages from the Cancer Education & Support Program again. Reply STOP at any time to stop them.',
  resumedPending: 'Welcome back. Please confirm your number on the message below to start receiving messages again.',
  startFailed: 'Sorry, we could not restart your messages. Please send START again.',
  askLanguage: 'Please select your preferred language.',
  languageSaved: {
    en: 'Thank you. We will send your messages in English.',
    hi: 'धन्यवाद। आपके संदेश हिन्दी में भेजे जाएँगे।',
    gu: 'આભાર. તમારા સંદેશા ગુજરાતીમાં મોકલવામાં આવશે.',
  },
};

/** The words a reader can send to stop or restart the messages, in any case. A button tap is not a command. */
export function commandOf(msg: { button: string; text: string }): 'stop' | 'start' | null {
  const word = (msg.button || msg.text).trim().toLowerCase();
  if (word === 'stop') return 'stop';
  return word === 'start' || word === 'resume' ? 'start' : null;
}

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

/** The quick reply on the approved `program_update_v1` template, per language: a tap asks for the chapters. */
export const MENU_LABELS = ['Choose a topic', 'विषय चुनें', 'વિષય પસંદ કરો'] as const;

/** What the content chat says (DRNT-37). `listButton` is at most 20 characters and `more` 24. */
export const CONTENT: Record<Lang, { chooseChapter: string; choosePoint: string; listButton: string; more: string; also: string; nothing: string }> = {
  en: { chooseChapter: 'Choose a chapter.', choosePoint: 'Choose a topic.', listButton: 'View list', more: 'More', also: 'Also for you:', nothing: 'There is nothing to share yet.' },
  hi: { chooseChapter: 'एक अध्याय चुनें।', choosePoint: 'एक विषय चुनें।', listButton: 'सूची देखें', more: 'और', also: 'आपके लिए एक और:', nothing: 'अभी भेजने के लिए कुछ नहीं है।' },
  gu: { chooseChapter: 'એક પ્રકરણ પસંદ કરો.', choosePoint: 'એક વિષય પસંદ કરો.', listButton: 'યાદી જુઓ', more: 'વધુ', also: 'તમારા માટે વધુ એક:', nothing: 'હમણાં મોકલવા માટે કંઈ નથી.' },
};
