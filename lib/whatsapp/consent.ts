/** The rules of the WhatsApp consent conversation (DRNT-35). Server only. */
import { msg91Config, type Inbound, type Messenger } from './messenger';
import { msg91Messenger } from './msg91';
import { findConsent, isVerified, listConsents, saveConsent, setVerified, type ConsentRow } from './store';
import { BUTTONS, consentText, LANGUAGE_BUTTONS, parseTypedMobile, REPLIES } from './text';

const MAX_REPEATS = 3;
const MAX_OTHER_NUMBERS = 3;

const tapped = (msg: Inbound, button: { id: string; label: string }) => msg.button === button.id || msg.button === button.label;
const newestFirst = (a: ConsentRow, b: ConsentRow) => b.updatedAt.localeCompare(a.updatedAt);

/** Saves what is about to be sent, then sends it. `sentAt` is only set by a send that succeeded. */
async function sendTemplate(m: Messenger, row: ConsentRow): Promise<'sent' | 'failed'> {
  const repeat = Boolean(row.sentAt);
  const pending: ConsentRow = { ...row, status: 'send_failed', consentText: consentText(row.name, row.consentMobile) };
  await saveConsent(pending);
  try {
    await m.sendConsentTemplate(row.consentMobile, row.name);
  } catch (error) {
    console.error('[whatsapp] Could not send the consent message:', error);
    return 'failed';
  }
  // A reply (STOP above all) may have arrived while the message was going out: keep what it set
  const latest = (await findConsent(row.userId, row.registeredMobile)) ?? pending;
  await saveConsent({
    ...latest,
    status: latest.status === 'send_failed' ? 'sent' : latest.status,
    sentAt: new Date().toISOString(),
    repeats: row.repeats + (repeat ? 1 : 0),
  });
  return 'sent';
}

/** Called at login and registration: sends the consent message to a user who has not answered it. */
export async function requestConsent(
  m: Messenger,
  user: { userId: string; name: string; mobile: string }
): Promise<'sent' | 'skipped' | 'failed'> {
  const mobile = parseTypedMobile(user.mobile);
  if (!mobile || (await isVerified(user.userId, mobile))) return 'skipped';

  const row = await findConsent(user.userId, mobile);
  if (!row) {
    await setVerified(user.userId, mobile, 'No');
    return sendTemplate(m, {
      userId: user.userId, name: user.name, registeredMobile: mobile, consentMobile: mobile, status: 'send_failed',
      consentText: '', sentAt: '', acceptedAt: '', language: '', languageAt: '',
      invalidTries: 0, numbersTried: 0, repeats: 0, updatedAt: '',
    });
  }
  if (row.status === 'accepted' || row.status === 'stopped') {
    await setVerified(user.userId, mobile, 'Yes');
    return 'skipped';
  }
  if (row.sentAt && row.repeats >= MAX_REPEATS) return 'skipped';
  return sendTemplate(m, { ...row, invalidTries: 0 });
}

/** For the login and registration routes: does nothing when WhatsApp is off, and never fails the request. */
export async function offerConsent(user: { userId: string; name: string; mobile: string }): Promise<void> {
  const config = msg91Config();
  if (!config) return;
  try {
    await requestConsent(msg91Messenger(config), user);
  } catch (error) {
    console.error('[whatsapp] Could not offer consent:', error);
  }
}

export async function handleInbound(m: Messenger, msg: Inbound): Promise<void> {
  const all = (await listConsents()).sort(newestFirst);
  const talking = all.filter(c => c.consentMobile === msg.from);
  // The registered phone can still answer after another number was given
  const mine = talking.length ? talking : all.filter(c => c.registeredMobile === msg.from);
  const row = mine[0];
  if (!row) return;
  const fromRegistered = !talking.length;
  const text = msg.text.trim();

  if ((msg.button || text).toLowerCase() === 'stop') {
    for (const c of mine) {
      await saveConsent({ ...c, status: 'stopped' });
      await setVerified(c.userId, c.registeredMobile, 'Yes');
    }
    return;
  }

  if (tapped(msg, BUTTONS.same)) {
    if (row.status === 'accepted') return;
    await saveConsent({
      ...row,
      consentMobile: msg.from,
      consentText: fromRegistered ? consentText(row.name, msg.from) : row.consentText,
      status: 'accepted',
      acceptedAt: new Date().toISOString(),
      language: 'en',
      languageAt: '',
    });
    await setVerified(row.userId, row.registeredMobile, 'Yes');
    await m.sendButtons(msg.from, REPLIES.askLanguage, LANGUAGE_BUTTONS);
    return;
  }

  if (tapped(msg, BUTTONS.other)) {
    const open = fromRegistered ? row.status !== 'accepted' && row.status !== 'stopped' && row.status !== 'awaiting_number' : row.status === 'sent' || row.status === 'invalid';
    if (!open || row.numbersTried >= MAX_OTHER_NUMBERS) return;
    await saveConsent({ ...row, status: 'awaiting_number', invalidTries: 0 });
    await m.sendText(msg.from, REPLIES.askNumber);
    return;
  }

  const language = LANGUAGE_BUTTONS.find(b => tapped(msg, b))?.lang;
  if (language) {
    if (row.status !== 'accepted' || fromRegistered || (row.languageAt && row.language === language)) return;
    await saveConsent({ ...row, language, languageAt: new Date().toISOString() });
    await m.sendText(msg.from, REPLIES.languageSaved[language]);
    return;
  }

  if (row.status !== 'awaiting_number' || !text) return;
  const number = parseTypedMobile(text);
  if (number) {
    // A first send to a new number, so not counted as a repeat
    await sendTemplate(m, { ...row, consentMobile: number, sentAt: '', numbersTried: row.numbersTried + 1, invalidTries: 0 });
  } else if (row.invalidTries === 0) {
    await saveConsent({ ...row, invalidTries: 1 });
    await m.sendText(msg.from, REPLIES.askNumberAgain);
  } else {
    await saveConsent({ ...row, status: 'invalid' });
  }
}
