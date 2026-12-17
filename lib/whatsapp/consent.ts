/** The rules of the WhatsApp consent conversation (DRNT-35). Server only. */
import { getSupabase } from '../supabase';
import { msg91Config, type Inbound, type Messenger } from './messenger';
import { msg91Messenger } from './msg91';
import { clearStopped, markStopped } from './sends';
import { findConsent, isOptedOut, isVerified, listConsents, readRegistrations, saveConsent, setOptOut, setVerified, updateConsent, type ConsentRow } from './store';
import { BUTTONS, commandOf, consentText, LANGUAGE_BUTTONS, parseTypedMobile, REPLIES } from './text';

const MAX_REPEATS = 3;
const MAX_OTHER_NUMBERS = 3;

const tapped = (msg: Inbound, button: { id: string; label: string }) => msg.button === button.id || msg.button === button.label;
const newestFirst = (a: ConsentRow, b: ConsentRow) => b.updatedAt.localeCompare(a.updatedAt);

/**
 * The name comes from an open form and is sent from our business number, so only letters and basic
 * punctuation are kept. The space after each dot stops it being turned into a link.
 */
function safeName(name: string): string {
  const clean = String(name)
    .replace(/[^\p{L}\p{M} .'-]/gu, ' ')
    .replace(/\./g, '. ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 40)
    .trim();
  return /\p{L}/u.test(clean) ? clean : 'there';
}

/** Saves what is about to be sent, then sends it. `sentAt` is only set by a send that succeeded. */
async function sendTemplate(m: Messenger, row: ConsentRow): Promise<'sent' | 'skipped' | 'failed'> {
  if (await isOptedOut(row.consentMobile)) return 'skipped';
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
  await updateConsent(pending, latest => ({
    ...latest,
    status: latest.status === 'send_failed' ? 'sent' : latest.status,
    sentAt: new Date().toISOString(),
    repeats: row.repeats + (repeat ? 1 : 0),
  }));
  return 'sent';
}

// Numbers being worked on. It only covers one server instance: the Sheet has no atomic update
const inFlight = new Set<string>();

/** Called at login and registration: sends the consent message to a user who has not answered it. */
export async function requestConsent(
  m: Messenger,
  user: { userId: string; name: string; mobile: string }
): Promise<'sent' | 'skipped' | 'failed'> {
  const mobile = parseTypedMobile(user.mobile);
  if (!mobile || inFlight.has(mobile)) return 'skipped';
  inFlight.add(mobile);
  try {
    return await offer(m, user, mobile);
  } finally {
    inFlight.delete(mobile);
  }
}

async function offer(
  m: Messenger,
  user: { userId: string; name: string },
  mobile: string
): Promise<'sent' | 'skipped' | 'failed'> {
  const registrations = await readRegistrations();
  if (isVerified(registrations, user.userId, mobile)) return 'skipped';

  const row = await findConsent(user.userId, mobile);
  if (row?.status === 'accepted' || row?.status === 'stopped') {
    await setVerified(user.userId, mobile, 'Yes', registrations);
    return 'skipped';
  }
  if (row?.sentAt && row.repeats >= MAX_REPEATS) return 'skipped';

  if (!row) await setVerified(user.userId, mobile, 'No', registrations);
  const next: ConsentRow = row ? { ...row, invalidTries: 0 } : {
    userId: user.userId, name: safeName(user.name), registeredMobile: mobile, consentMobile: mobile, status: 'send_failed',
    consentText: '', sentAt: '', acceptedAt: '', language: '', languageAt: '',
    invalidTries: 0, numbersTried: 0, repeats: 0, updatedAt: '',
  };
  const result = await sendTemplate(m, next);
  // Skipped means the number sent STOP. For the user's own number, that is their answer
  if (result === 'skipped' && next.consentMobile === mobile) await setVerified(user.userId, mobile, 'Yes');
  return result;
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

/** Keeps the send-time STOP list in step. The Sheet is the record, so a failure here never stops the reply. */
async function mirrorStop(change: () => Promise<void>): Promise<void> {
  if (!getSupabase()) return;
  await change().catch(error => console.error('[whatsapp] Could not update the send-time STOP list:', error));
}

/**
 * START or RESUME from a phone that stopped: undoes what STOP did. A reader who had confirmed is put back as
 * they were. One who stopped before confirming is asked to confirm again, as consent is never made up for them.
 * Returns false when nothing was stopped, which leaves the message to the content chat.
 */
async function resume(m: Messenger, from: string, mine: ConsentRow[], all: ConsentRow[]): Promise<boolean> {
  const stopped = mine.filter(c => c.status === 'stopped');
  await setOptOut(from, false);
  await mirrorStop(() => clearStopped(from));
  if (!stopped.length) return false;

  // Numbers the STOP also blocked, unless another reader's own STOP still holds them
  const held = (number: string) => all.some(c => c.status === 'stopped' && c.consentMobile === number && !stopped.includes(c));
  for (const number of new Set(stopped.map(c => c.consentMobile))) {
    if (number !== from && !held(number)) await mirrorStop(() => clearStopped(number));
  }

  let confirmed = false;
  for (const c of stopped) {
    if (c.acceptedAt) {
      confirmed = true;
      await saveConsent({ ...c, status: 'accepted' });
      await setVerified(c.userId, c.registeredMobile, 'Yes');
    } else {
      await setVerified(c.userId, c.registeredMobile, 'No');
    }
  }
  if (confirmed) {
    await m.sendText(from, REPLIES.resumed);
    return true;
  }
  await m.sendText(from, REPLIES.resumedPending);
  for (const c of stopped) await sendTemplate(m, { ...c, status: 'sent' });
  return true;
}

/** True when the consent conversation (or STOP) dealt with the message; false leaves it to the content chat. */
export async function handleInbound(m: Messenger, msg: Inbound): Promise<boolean> {
  const text = msg.text.trim();
  const command = commandOf(msg);
  const stop = command === 'stop';
  // Recorded first: a number we no longer have a row for must still be able to opt out
  if (stop) {
    await mirrorStop(() => markStopped([msg.from]));
    // The user's own row is still marked stopped below if this write fails
    await setOptOut(msg.from, true).catch(error => console.error('[whatsapp] Could not record a STOP:', error));
  }

  const all = (await listConsents()).sort(newestFirst);
  // Newest delivered message first: a row whose message never went out must not take the reply
  const talking = all.filter(c => c.consentMobile === msg.from).sort((a, b) => b.sentAt.localeCompare(a.sentAt));
  // The registered phone can still answer after another number was given
  const mine = talking.length ? talking : all.filter(c => c.registeredMobile === msg.from);
  const row = mine[0];
  // Said after the STOP is recorded, to the phone that sent it. A failed send must not undo the STOP
  const confirmStop = () => m.sendText(msg.from, REPLIES.stopped).catch(error => console.error('[whatsapp] Could not confirm a STOP:', error));
  if (!row) {
    if (stop) await confirmStop();
    // A START from a number with no record only undoes its own STOP
    if (command === 'start') return resume(m, msg.from, [], all);
    return stop;
  }
  const fromRegistered = !talking.length;

  if (stop) {
    // Content may go to another number than the phone that sent STOP. A number someone else has accepted on
    // is left alone: anyone can type it as their "other number", and must not be able to block it
    const theirs = (number: string) => all.some(c => c.status === 'accepted' && c.consentMobile === number && !mine.includes(c));
    const numbers = mine.map(c => c.consentMobile).filter(n => !theirs(n));
    if (numbers.length) await mirrorStop(() => markStopped(numbers));
    for (const c of mine) {
      await saveConsent({ ...c, status: 'stopped' });
      await setVerified(c.userId, c.registeredMobile, 'Yes');
    }
    await confirmStop();
    return true;
  }

  if (command === 'start') return resume(m, msg.from, mine, all);

  if (tapped(msg, BUTTONS.same)) {
    await setOptOut(msg.from, false); // a confirm from this phone is a fresh opt-in
    await mirrorStop(() => clearStopped(msg.from));
    if (row.status === 'accepted') return true;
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
    return true;
  }

  if (tapped(msg, BUTTONS.other)) {
    const open = fromRegistered ? row.status !== 'accepted' && row.status !== 'stopped' && row.status !== 'awaiting_number' : row.status === 'sent' || row.status === 'invalid';
    if (!open || row.numbersTried >= MAX_OTHER_NUMBERS) return true;
    await saveConsent({ ...row, status: 'awaiting_number', invalidTries: 0 });
    await m.sendText(msg.from, REPLIES.askNumber);
    return true;
  }

  // MSG91 delivers a tap on our reply buttons as plain text (the label), not in the button field
  const language = LANGUAGE_BUTTONS.find(b => tapped(msg, b) || text === b.label)?.lang;
  if (language) {
    if (row.status !== 'accepted' || fromRegistered || (row.languageAt && row.language === language)) return true;
    await saveConsent({ ...row, language, languageAt: new Date().toISOString() });
    await m.sendText(msg.from, REPLIES.languageSaved[language]);
    return true;
  }

  if (row.status !== 'awaiting_number' || !text) return false;
  const number = parseTypedMobile(text);
  if (number) {
    // A first send to a new number, so not counted as a repeat
    const result = await sendTemplate(m, { ...row, consentMobile: number, sentAt: '', numbersTried: row.numbersTried + 1, invalidTries: 0 });
    // Tell the reader where the confirmation went. Not for a number that opted out or a send that failed
    if (result === 'sent') await m.sendText(msg.from, REPLIES.numberSent);
  } else if (row.invalidTries === 0) {
    await saveConsent({ ...row, invalidTries: 1 });
    await m.sendText(msg.from, REPLIES.askNumberAgain);
  } else {
    await saveConsent({ ...row, status: 'invalid' });
  }
  return true;
}
