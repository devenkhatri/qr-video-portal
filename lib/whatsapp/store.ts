/**
 * WhatsApp consent records, one row per user in the `whatsapp_consent` tab, and the `verified`
 * column (R) of the `registrations` tab. Server only. Every write is RAW, so a reader's name is
 * never run as a formula.
 */
import { normalizeMobile } from '../mobile';
import { getSheetsClient, SHEET_ID } from '../sheets';

export type ConsentStatus = 'send_failed' | 'sent' | 'awaiting_number' | 'accepted' | 'stopped' | 'invalid';

export interface ConsentRow {
  userId: string;
  name: string;
  registeredMobile: string;
  /** The number currently being talked to. */
  consentMobile: string;
  status: ConsentStatus;
  consentText: string;
  sentAt: string;
  acceptedAt: string;
  language: string;
  languageAt: string;
  invalidTries: number;
  numbersTried: number;
  repeats: number;
  updatedAt: string;
}

const TAB = 'whatsapp_consent';
const RANGE = `${TAB}!A:N`;
const HEADERS = ['user_id', 'name', 'registered_mobile', 'consent_mobile', 'status', 'consent_text', 'sent_at', 'accepted_at', 'language', 'language_at', 'invalid_tries', 'numbers_tried', 'repeats', 'updated_at'];

// Read here, not through RANGES.registrations, so a problem with column R cannot break login
const REGISTRATIONS = 'registrations!A:R';
const VERIFIED = 17; // column R

/** The tab's rows, header included, or null when the tab does not exist yet. */
async function readRows(): Promise<string[][] | null> {
  try {
    const res = await getSheetsClient().spreadsheets.values.get({ spreadsheetId: SHEET_ID, range: RANGE });
    return (res.data.values || []) as string[][];
  } catch (error) {
    if (error instanceof Error && error.message.includes('Unable to parse range')) return null;
    throw error;
  }
}

const toRow = (r: string[]): ConsentRow => ({
  userId: r[0] ?? '',
  name: r[1] ?? '',
  registeredMobile: r[2] ?? '',
  consentMobile: r[3] ?? '',
  status: (r[4] ?? '') as ConsentStatus,
  consentText: r[5] ?? '',
  sentAt: r[6] ?? '',
  acceptedAt: r[7] ?? '',
  language: r[8] ?? '',
  languageAt: r[9] ?? '',
  invalidTries: Number(r[10]) || 0,
  numbersTried: Number(r[11]) || 0,
  repeats: Number(r[12]) || 0,
  updatedAt: r[13] ?? '',
});

const toCells = (c: ConsentRow): string[] => [
  c.userId, c.name, c.registeredMobile, c.consentMobile, c.status, c.consentText, c.sentAt, c.acceptedAt,
  c.language, c.languageAt, String(c.invalidTries), String(c.numbersTried), String(c.repeats), c.updatedAt,
];

export async function listConsents(): Promise<ConsentRow[]> {
  return ((await readRows()) ?? []).slice(1).filter(r => r[0]).map(toRow);
}

// The registration request supplies the user id, so it only identifies a person together with the mobile
const sameUser = (c: { userId: string; registeredMobile: string }, userId: string, mobile: string) =>
  c.userId === userId && c.registeredMobile === mobile;

export async function findConsent(userId: string, mobile: string): Promise<ConsentRow | undefined> {
  return (await listConsents()).find(c => sameUser(c, userId, mobile));
}

/** Adds or replaces the user's row, creating the tab on the first save. */
export async function saveConsent(consent: ConsentRow): Promise<void> {
  const sheets = getSheetsClient();
  let rows = await readRows();
  if (rows === null) {
    await sheets.spreadsheets.batchUpdate({
      spreadsheetId: SHEET_ID,
      requestBody: { requests: [{ addSheet: { properties: { title: TAB } } }] },
    });
    rows = [];
  }
  if (!rows.length) {
    await sheets.spreadsheets.values.update({
      spreadsheetId: SHEET_ID,
      range: `${TAB}!A1:N1`,
      valueInputOption: 'RAW',
      requestBody: { values: [HEADERS] },
    });
  }

  const values = [toCells({ ...consent, updatedAt: new Date().toISOString() })];
  const index = rows.findIndex((r, i) => i > 0 && sameUser(toRow(r), consent.userId, consent.registeredMobile));
  if (index > 0) {
    await sheets.spreadsheets.values.update({
      spreadsheetId: SHEET_ID,
      range: `${TAB}!A${index + 1}:N${index + 1}`,
      valueInputOption: 'RAW',
      requestBody: { values },
    });
  } else {
    await sheets.spreadsheets.values.append({
      spreadsheetId: SHEET_ID,
      range: RANGE,
      valueInputOption: 'RAW',
      requestBody: { values },
    });
  }
}

async function readRegistrations(): Promise<string[][]> {
  const res = await getSheetsClient().spreadsheets.values.get({ spreadsheetId: SHEET_ID, range: REGISTRATIONS });
  return (res.data.values || []) as string[][];
}

const isUser = (r: string[], userId: string, mobile: string) => r[0] === userId && normalizeMobile(r[4]) === mobile;

/** True once the user has accepted or rejected, or someone has typed Yes into the Sheet. */
export async function isVerified(userId: string, mobile: string): Promise<boolean> {
  return (await readRegistrations()).some(r => isUser(r, userId, mobile) && String(r[VERIFIED] ?? '').trim().toLowerCase() === 'yes');
}

export async function setVerified(userId: string, mobile: string, value: 'Yes' | 'No'): Promise<void> {
  const rows = await readRegistrations();
  const data = rows.flatMap((r, i) => (i > 0 && isUser(r, userId, mobile) ? [{ range: `registrations!R${i + 1}:R${i + 1}`, values: [[value]] }] : []));
  if (!data.length) return;
  if (!rows[0]?.[VERIFIED]) data.push({ range: 'registrations!R1:R1', values: [['verified']] });
  await getSheetsClient().spreadsheets.values.batchUpdate({
    spreadsheetId: SHEET_ID,
    requestBody: { valueInputOption: 'RAW', data },
  });
}
