/**
 * Admin-side reads and writes of the `screening_settings` tab (`key | value`). All of the editor's Sheet
 * access is here, so the move to Supabase (DRNT-40) replaces this file and nothing above it.
 *
 * - A blank value means the built-in default in lib/screening.ts.
 * - Only the cells of changed keys are written (RAW); other rows and columns stay as they are.
 * - A repeated key is updated on every row, so the reader cannot pick up the old value.
 * - Every change is written to admin_audit first. If that fails, nothing is saved.
 */
import { getSheetsClient, SHEET_ID, RANGES } from './sheets';
import { LANGUAGES } from './languages';
import { getRawContent } from './guide';
import { ContentError, cleanLangStrings, colLetter } from './guideAdmin';
import { writeRequiredAudit } from './apiLog';
import { getSupabase } from './supabase';
import { invalidateScreeningConfigCache, parseRoles } from './screeningConfig';
import { INTRO_VIDEO_KEYS } from './screening';
import { USER_TYPES } from './registrationStrings';
import type { AdminSettings, SettingsPoint } from '@/types/screeningAdmin';

const TAB = 'screening_settings';
const TEXT_LIMIT = 500;

interface Tab {
  keyColumn: number;
  valueColumn: number;
  /** Data rows with a key, with their 1-based row number. */
  rows: { key: string; value: string; rowNumber: number }[];
}

const isConfigured = () => Boolean(SHEET_ID && process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL);

/** Null when the tab is not in the Sheet or has no `key` and `value` headers. */
async function readTab(): Promise<Tab | null> {
  let values: string[][];
  try {
    const res = await getSheetsClient().spreadsheets.values.get({ spreadsheetId: SHEET_ID, range: RANGES.screeningSettings });
    values = (res.data.values ?? []) as string[][];
  } catch (err) {
    if (/unable to parse range/i.test(String((err as Error)?.message))) return null;
    throw err;
  }
  const headers = (values[0] ?? []).map(h => String(h).trim().toLowerCase());
  const keyColumn = headers.indexOf('key');
  const valueColumn = headers.indexOf('value');
  if (keyColumn < 0 || valueColumn < 0) return null;
  const rows = values
    .slice(1)
    .map((cells, i) => ({
      key: String(cells[keyColumn] ?? '').trim().toLowerCase(),
      value: String(cells[valueColumn] ?? '').trim(),
      rowNumber: i + 2,
    }))
    .filter(r => r.key);
  return { keyColumn, valueColumn, rows };
}

/** Key -> value the way the reader side resolves it: the last row with a value wins. */
const stored = (tab: Tab | null): Record<string, string> =>
  Object.fromEntries((tab?.rows ?? []).filter(r => r.value).map(r => [r.key, r.value]));

function toSettings(values: Record<string, string>): AdminSettings {
  return {
    who: Object.fromEntries(LANGUAGES.map(l => [l.code, values[`who_${l.code}`] ?? ''])) as AdminSettings['who'],
    introPoints: { male: values.intro_point_male ?? '', female: values.intro_point_female ?? '' },
    roles: parseRoles(values),
  };
}

function readOnlyReason(tab: Tab | null): string | undefined {
  if (!isConfigured()) return 'Google Sheets is not configured, so settings cannot be edited here.';
  if (!tab) {
    return `The "${TAB}" tab is missing or has no "key" and "value" columns, so readers see the built-in settings. Import docs/screening-sheet/screening_settings.csv into the Sheet first.`;
  }
  if (!getSupabase()) return 'Supabase is not configured, so changes cannot be recorded in the audit log.';
  return undefined;
}

/**
 * The active points in guide order. Hidden and deleted ones are not offered. A point in a hidden chapter
 * is, at the end, because the reader page still finds it.
 */
async function introPointChoices(): Promise<SettingsPoint[]> {
  const { chapters, points } = await getRawContent();
  const order = new Map(chapters.map((c, i) => [c.id, i]));
  const at = (chapterId: string) => order.get(chapterId) ?? chapters.length;
  return [...points]
    .sort((a, b) => at(a.chapterId) - at(b.chapterId))
    .map(p => ({
      id: p.id,
      label: p.headings.en || LANGUAGES.map(l => p.headings[l.code]).find(Boolean) || p.id,
      // Readers get their own language's video, else the Gujarati one
      hasVideo: Boolean(p.videos.gu),
    }));
}

export async function listScreeningSettings() {
  const tab = isConfigured() ? await readTab() : null;
  const reason = readOnlyReason(tab);
  return {
    settings: toSettings(stored(tab)),
    points: await introPointChoices(),
    ...(reason ? { readOnlyReason: reason } : {}),
  };
}

export function cleanSettings(value: unknown): AdminSettings {
  const { who, introPoints, roles } = (value ?? {}) as Record<string, unknown>;
  if (!Array.isArray(roles) || roles.some(r => !(USER_TYPES as readonly unknown[]).includes(r))) {
    throw new ContentError('Choose the roles from the registration user types.');
  }
  const point = (key: string) => {
    const id = (introPoints as Record<string, unknown> | undefined)?.[key];
    if (typeof id !== 'string') throw new ContentError('Choose the intro points from the list.');
    return id.trim();
  };
  return {
    who: cleanLangStrings(who, TEXT_LIMIT, '"Who should get tested"'),
    introPoints: { male: point('male'), female: point('female') },
    roles: USER_TYPES.filter(t => roles.includes(t)),
  };
}

/** The settings as `key -> cell text`, the form both the comparison and the write use. */
function toCells(s: AdminSettings): Record<string, string> {
  return {
    ...Object.fromEntries(LANGUAGES.map(l => [`who_${l.code}`, s.who?.[l.code] ?? ''])),
    intro_point_male: s.introPoints?.male ?? '',
    intro_point_female: s.introPoints?.female ?? '',
    roles: (s.roles ?? []).join(', '),
  };
}

/** Roles count as equal in any order, and no roles as the built-in ones. */
const comparable = (key: string, value: string) => (key === 'roles' ? parseRoles({ roles: value }).sort().join(', ') : value);

export async function saveScreeningSettings(next: AdminSettings, expected: unknown, ip: string | null) {
  const tab = isConfigured() ? await readTab() : null;
  const reason = readOnlyReason(tab);
  if (reason) throw new ContentError(reason, 503);
  const { keyColumn, valueColumn, rows } = tab!;

  const before = toSettings(stored(tab));
  const current = toCells(before);
  const loaded = toCells((expected ?? {}) as AdminSettings);
  if (Object.keys(current).some(k => comparable(k, current[k]) !== comparable(k, loaded[k]))) {
    throw new ContentError('The settings were changed after you opened them. Reload and try again.', 409);
  }

  const wanted = toCells(next);
  const changed = Object.keys(wanted).filter(k => comparable(k, wanted[k]) !== comparable(k, current[k]));
  if (changed.length === 0) throw new ContentError('Nothing to change.');

  // A point that was hidden after it was chosen may stay; a new choice must be on the list
  const ids = new Set((await introPointChoices()).map(p => p.id));
  for (const key of INTRO_VIDEO_KEYS) {
    const id = next.introPoints[key];
    if (id && changed.includes(`intro_point_${key}`) && !ids.has(id)) {
      throw new ContentError('Choose the intro points from the list.');
    }
  }

  await writeRequiredAudit({
    action: 'screening_settings.update',
    targetType: 'screening_settings',
    targetId: TAB,
    details: { before, after: next },
    ip,
  });

  const sheets = getSheetsClient();
  const updates: { range: string; values: string[][] }[] = [];
  const added: string[][] = [];
  for (const key of changed) {
    const matches = rows.filter(r => r.key === key);
    for (const { rowNumber } of matches) {
      updates.push({ range: `${TAB}!${colLetter(valueColumn)}${rowNumber}`, values: [[wanted[key]]] });
    }
    if (matches.length === 0 && wanted[key]) {
      const cells = Array<string>(Math.max(keyColumn, valueColumn) + 1).fill('');
      cells[keyColumn] = key;
      cells[valueColumn] = wanted[key];
      added.push(cells);
    }
  }
  try {
    if (updates.length) {
      await sheets.spreadsheets.values.batchUpdate({
        spreadsheetId: SHEET_ID,
        requestBody: { valueInputOption: 'RAW', data: updates },
      });
    }
    if (added.length) {
      await sheets.spreadsheets.values.append({
        spreadsheetId: SHEET_ID,
        range: RANGES.screeningSettings,
        valueInputOption: 'RAW',
        requestBody: { values: added },
      });
    }
  } finally {
    // Also after a failure, since the first write may have gone through
    invalidateScreeningConfigCache();
  }
}
