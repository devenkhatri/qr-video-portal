/**
 * Reads and saves the site-wide settings in the `settings` tab of the Google Sheet (key, value, updated_at).
 * Server only.
 */
import { getSheetsClient, SHEET_ID, RANGES } from './sheets';
import { isValidSetting, resolveSetting, SETTING_DEFAULTS, SETTING_DEFS, type SettingDef, type Settings } from './settingKeys';

export class SettingsError extends Error {
  constructor(message: string, public status = 400) {
    super(message);
  }
}

const TAB = 'settings';
const HEADERS = ['key', 'value', 'updated_at'];

// Same 60s cache as the guide content, to stay under the Sheets API rate limits
const CACHE_TTL_MS = 60 * 1000;
let cache: Settings | null = null; // the last values read successfully
let freshUntil = 0;

/** Forgets everything, including the last good values. */
export function invalidateSettingsCache() {
  cache = null;
  freshUntil = 0;
}

export function isSettingsDemoMode() {
  return !SHEET_ID || !process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL;
}

/** The tab's rows, header included, or null when the tab does not exist yet. */
async function readRows(): Promise<string[][] | null> {
  try {
    const res = await getSheetsClient().spreadsheets.values.get({ spreadsheetId: SHEET_ID, range: RANGES.settings });
    return (res.data.values || []) as string[][];
  } catch (error) {
    if (error instanceof Error && error.message.includes('Unable to parse range')) return null;
    throw error;
  }
}

const rowKey = (row: string[]) => String(row[0] ?? '').trim();

function toSettings(rows: string[][]): Settings {
  const stored = new Map<string, string>();
  for (const row of rows.slice(1)) {
    if (!stored.has(rowKey(row))) stored.set(rowKey(row), String(row[1] ?? ''));
  }
  return Object.fromEntries(SETTING_DEFS.map(d => [d.key, resolveSetting(d, stored.get(d.key))])) as Settings;
}

/** Fresh from the Sheet; throws if it cannot be read. For the admin, who must not edit stand-in values. */
export async function readSettings(): Promise<Settings> {
  if (isSettingsDemoMode()) return { ...SETTING_DEFAULTS };
  return toSettings((await readRows()) ?? []);
}

/**
 * For pages: cached. If the Sheet cannot be read, keeps the last good values (the defaults if there are none yet),
 * so an outage never takes the site down or brings back something the admin removed.
 */
export async function getSettings(): Promise<Settings> {
  if (Date.now() >= freshUntil) {
    try {
      cache = await readSettings();
    } catch (error) {
      console.error('[settings] Could not read the Sheet:', error);
    }
    // Also after a failure, so an outage is not retried on every page view
    freshUntil = Date.now() + CACHE_TTL_MS;
  }
  return cache ?? { ...SETTING_DEFAULTS };
}

function clean(input: unknown): [SettingDef, string][] {
  if (!input || typeof input !== 'object' || Array.isArray(input) || !Object.keys(input).length) {
    throw new SettingsError('Nothing to save.');
  }
  return Object.entries(input).map(([key, raw]) => {
    const def = SETTING_DEFS.find(d => d.key === key);
    if (!def) throw new SettingsError(`Unknown setting "${key}".`);
    if (typeof raw !== 'string') throw new SettingsError(`${def.label}: enter text.`);
    const value = raw.trim();
    if (value.length > def.max) throw new SettingsError(`${def.label} is too long (max ${def.max} characters).`);
    if (!isValidSetting(def, value)) {
      throw new SettingsError(
        def.kind === 'youtube' ? `${def.label}: not a valid YouTube link.` : `${def.label}: not a valid phone number.`
      );
    }
    return [def, value];
  });
}

export async function saveSettings(input: unknown): Promise<void> {
  const changes = clean(input);
  if (isSettingsDemoMode()) throw new SettingsError('Google Sheets is not connected, so settings cannot be saved.');

  const sheets = getSheetsClient();
  let rows = await readRows();
  if (rows === null) {
    await sheets.spreadsheets.batchUpdate({
      spreadsheetId: SHEET_ID,
      requestBody: { requests: [{ addSheet: { properties: { title: TAB } } }] },
    });
    rows = [];
  }

  const updates: { range: string; values: string[][] }[] = [];
  const write = (row: number, values: string[]) => updates.push({ range: `${TAB}!A${row}:C${row}`, values: [values] });

  if (!rows.length) {
    write(1, HEADERS);
  } else if (HEADERS.some((h, i) => String(rows![0][i] ?? '').trim().toLowerCase() !== h)) {
    throw new SettingsError(`The "${TAB}" tab must have the header row: ${HEADERS.join(', ')}.`, 500);
  }

  const now = new Date().toISOString();
  const added: string[][] = [];
  for (const [def, value] of changes) {
    const index = rows.findIndex((r, i) => i > 0 && rowKey(r) === def.key);
    if (index > 0) write(index + 1, [def.key, value, now]);
    else added.push([def.key, value, now]);
  }
  // One request for the existing rows, so a rate limit cannot leave half of them saved
  if (updates.length) {
    await sheets.spreadsheets.values.batchUpdate({
      spreadsheetId: SHEET_ID,
      requestBody: { valueInputOption: 'RAW', data: updates },
    });
  }
  if (added.length) {
    await sheets.spreadsheets.values.append({
      spreadsheetId: SHEET_ID,
      range: RANGES.settings,
      valueInputOption: 'RAW',
      insertDataOption: 'INSERT_ROWS',
      requestBody: { values: added },
    });
  }
  freshUntil = 0; // read again now, still keeping the old copy in case that read fails
}
