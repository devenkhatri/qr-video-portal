/**
 * WhatsApp consent records, one row per user in the `whatsapp_consent` tab, the numbers that sent
 * STOP in `whatsapp_optout`, and the `verified` column (R) of the `registrations` tab. Server only. Every write is RAW, so a reader's name is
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

/** A tab's rows, header included, or null when the tab does not exist yet. */
async function readRows(range: string = RANGE): Promise<string[][] | null> {
  try {
    const res = await getSheetsClient().spreadsheets.values.get({ spreadsheetId: SHEET_ID, range });
    return (res.data.values || []) as string[][];
  } catch (error) {
    if (error instanceof Error && error.message.includes('Unable to parse range')) return null;
    throw error;
  }
}

/** The tab's rows with its header in place, creating or repairing the tab as needed. */
async function ensureTab(title: string, range: string, headerRange: string, headers: string[]): Promise<string[][]> {
  let rows = await readRows(range);
  if (rows === null) {
    try {
      await getSheetsClient().spreadsheets.batchUpdate({ spreadsheetId: SHEET_ID, requestBody: { requests: [{ addSheet: { properties: { title } } }] } });
    } catch (error) {
      // Another request may have created it a moment ago
      if (!(error instanceof Error && error.message.includes('already exists'))) throw error;
    }
    rows = (await readRows(range)) ?? [];
  }
  if (rows.length) return rows;
  await getSheetsClient().spreadsheets.values.update({ spreadsheetId: SHEET_ID, range: headerRange, valueInputOption: 'RAW', requestBody: { values: [headers] } });
  return [headers];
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
  await writeConsent(await ensureTab(TAB, RANGE, `${TAB}!A1:N1`, HEADERS), consent);
}

/** Changes the user's row as it is now in the Sheet, or `fallback` if it has gone. One read. */
export async function updateConsent(fallback: ConsentRow, change: (current: ConsentRow) => ConsentRow): Promise<void> {
  const rows = await ensureTab(TAB, RANGE, `${TAB}!A1:N1`, HEADERS);
  const current = rows.slice(1).map(toRow).find(c => sameUser(c, fallback.userId, fallback.registeredMobile));
  await writeConsent(rows, change(current ?? fallback));
}

async function writeConsent(rows: string[][], consent: ConsentRow): Promise<void> {
  const sheets = getSheetsClient();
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

const OPTOUT = 'whatsapp_optout';
const OPTOUT_RANGE = `${OPTOUT}!A:B`;

/** True when this number sent STOP and has not confirmed since, whichever user it belongs to. */
export async function isOptedOut(mobile: string): Promise<boolean> {
  return ((await readRows(OPTOUT_RANGE)) ?? []).some(r => r[0] === mobile && Boolean(r[1]));
}

export async function setOptOut(mobile: string, stopped: boolean): Promise<void> {
  // Nothing to clear if no number has ever been stopped
  if (!stopped && (await readRows(OPTOUT_RANGE)) === null) return;
  const rows = await ensureTab(OPTOUT, OPTOUT_RANGE, `${OPTOUT}!A1:B1`, ['mobile', 'stopped_at']);
  const index = rows.findIndex(r => r[0] === mobile);
  if (index < 0 && !stopped) return;
  const target = {
    spreadsheetId: SHEET_ID,
    valueInputOption: 'RAW',
    requestBody: { values: [[mobile, stopped ? new Date().toISOString() : '']] },
  };
  const values = getSheetsClient().spreadsheets.values;
  if (index >= 0) await values.update({ ...target, range: `${OPTOUT}!A${index + 1}:B${index + 1}` });
  else await values.append({ ...target, range: OPTOUT_RANGE });
}

/** Numbers that have sent STOP and not opted in again. */
export async function listOptOuts(): Promise<Set<string>> {
  const rows = (await readRows(OPTOUT_RANGE)) ?? [];
  return new Set(rows.slice(1).filter(r => r[0] && r[1]).map(r => r[0]));
}

/** Read once per request and passed to the two functions below. */
export async function readRegistrations(): Promise<string[][]> {
  const res = await getSheetsClient().spreadsheets.values.get({ spreadsheetId: SHEET_ID, range: REGISTRATIONS });
  return (res.data.values || []) as string[][];
}

const isUser = (r: string[], userId: string, mobile: string) => r[0] === userId && normalizeMobile(r[4]) === mobile;

/** True once the user has accepted or rejected, or someone has typed Yes into the Sheet. */
export function isVerified(rows: string[][], userId: string, mobile: string): boolean {
  return rows.some(r => isUser(r, userId, mobile) && String(r[VERIFIED] ?? '').trim().toLowerCase() === 'yes');
}

export async function setVerified(userId: string, mobile: string, value: 'Yes' | 'No', read?: string[][]): Promise<void> {
  const rows = read ?? (await readRegistrations());
  const data: { range: string; values: string[][] }[] = rows.flatMap((r, i) =>
    i > 0 && isUser(r, userId, mobile) && r[VERIFIED] !== value ? [{ range: `registrations!R${i + 1}:R${i + 1}`, values: [[value]] }] : []
  );
  if (!data.length) return;
  if (!rows[0]?.[VERIFIED]) data.push({ range: 'registrations!R1:R1', values: [['verified']] });
  await getSheetsClient().spreadsheets.values.batchUpdate({
    spreadsheetId: SHEET_ID,
    requestBody: { valueInputOption: 'RAW', data },
  });
}
