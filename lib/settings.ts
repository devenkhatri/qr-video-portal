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
let cache: Settings | null = null;
let lastFetch = 0;

export function invalidateSettingsCache() {
  cache = null;
  lastFetch = 0;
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

/** For pages: cached, and falls back to the defaults so a Sheet outage never takes the site down. */
export async function getSettings(): Promise<Settings> {
  if (cache && Date.now() - lastFetch < CACHE_TTL_MS) return cache;
  try {
    cache = await readSettings();
    lastFetch = Date.now();
    return cache;
  } catch (error) {
    console.error('[settings] Could not read the Sheet, using defaults:', error);
    return { ...SETTING_DEFAULTS };
  }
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

  const write = (row: number, values: string[]) =>
    sheets.spreadsheets.values.update({
      spreadsheetId: SHEET_ID,
      range: `${TAB}!A${row}:C${row}`,
      valueInputOption: 'RAW',
      requestBody: { values: [values] },
    });

  if (!rows.length) {
    await write(1, HEADERS);
  } else if (HEADERS.some((h, i) => String(rows![0][i] ?? '').trim().toLowerCase() !== h)) {
    throw new SettingsError(`The "${TAB}" tab must have the header row: ${HEADERS.join(', ')}.`, 500);
  }

  const now = new Date().toISOString();
  const added: string[][] = [];
  for (const [def, value] of changes) {
    const index = rows.findIndex((r, i) => i > 0 && rowKey(r) === def.key);
    if (index > 0) await write(index + 1, [def.key, value, now]);
    else added.push([def.key, value, now]);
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
  invalidateSettingsCache();
}
