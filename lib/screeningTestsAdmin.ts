/**
 * Admin-side reads and writes of the `screening_tests` tab. All of the editor's Sheet access is here,
 * so the move to Supabase (DRNT-40) replaces this file and nothing above it.
 *
 * - The list is saved as a whole: a row's position is its order, and nothing refers to a test by id.
 * - Columns are matched by header name; missing language columns are added on save.
 * - Columns the editor does not know stay with their row, and a row holding only those is kept at the end.
 * - Writes use RAW, in one call, so a shorter list leaves nothing behind.
 * - Every change is written to admin_audit first. If that fails, nothing is saved.
 */
import { getSheetsClient, SHEET_ID, RANGES } from './sheets';
import { LANGUAGES } from './languages';
import { ContentError, cleanLangStrings, colLetter } from './guideAdmin';
import { writeRequiredAudit } from './apiLog';
import { getSupabase } from './supabase';
import { invalidateScreeningConfigCache } from './screeningConfig';
import type { AdminTest } from '@/types/screeningAdmin';

const TAB = 'screening_tests';
const TEXT_LIMIT = 500;
const column = (code: string) => `test_${code}`;

interface Tab {
  values: string[][];
  /** Lower-cased header names. */
  headers: string[];
  /** Rows with test text, in the order readers see them. */
  rows: { cells: string[]; test: AdminTest }[];
  /** Rows that only hold other columns. */
  others: string[][];
}

const isConfigured = () => Boolean(SHEET_ID && process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL);

const textOf = (cells: string[], headers: string[]) =>
  Object.fromEntries(
    LANGUAGES.map(l => [l.code, String(cells[headers.indexOf(column(l.code))] ?? '').trim()])
  ) as AdminTest['text'];

/** Null when the tab is not in the Sheet. */
async function readTab(): Promise<Tab | null> {
  let values: string[][];
  try {
    const res = await getSheetsClient().spreadsheets.values.get({ spreadsheetId: SHEET_ID, range: RANGES.screeningTests });
    values = (res.data.values ?? []) as string[][];
  } catch (err) {
    if (/unable to parse range/i.test(String((err as Error)?.message))) return null;
    throw err;
  }
  const headers = (values[0] ?? []).map(h => String(h).trim().toLowerCase());
  const rows: Tab['rows'] = [];
  const others: string[][] = [];
  for (const cells of values.slice(1)) {
    const text = textOf(cells, headers);
    if (Object.values(text).some(Boolean)) rows.push({ cells, test: { text, source: rows.length } });
    else if (cells.some(c => String(c ?? '').trim())) others.push(cells);
  }
  return { values, headers, rows, others };
}

function readOnlyReason(tab: Tab | null): string | undefined {
  if (!isConfigured()) return 'Google Sheets is not configured, so tests cannot be edited here.';
  if (!tab || !LANGUAGES.some(l => tab.headers.includes(column(l.code)))) {
    return `The "${TAB}" tab is missing or has no test columns, so readers see the built-in tests. Import docs/screening-sheet/screening_tests.csv into the Sheet first.`;
  }
  if (!getSupabase()) return 'Supabase is not configured, so changes cannot be recorded in the audit log.';
  return undefined;
}

export async function listRecommendedTests(): Promise<{ tests: AdminTest[]; readOnlyReason?: string }> {
  const tab = isConfigured() ? await readTab() : null;
  const reason = readOnlyReason(tab);
  return { tests: tab?.rows.map(r => r.test) ?? [], ...(reason ? { readOnlyReason: reason } : {}) };
}

export function cleanTestList(value: unknown): AdminTest[] {
  if (!Array.isArray(value)) throw new ContentError('Send the list of tests.');
  const used = new Set<number>();
  return value.map((item, i) => {
    const { text: raw, source } = (item ?? {}) as { text?: unknown; source?: unknown };
    const text = cleanLangStrings(raw, TEXT_LIMIT, `Test ${i + 1}`);
    if (!LANGUAGES.some(l => text[l.code])) throw new ContentError(`Enter test ${i + 1} in at least one language.`);
    if (source === undefined) return { text };
    if (typeof source !== 'number' || !Number.isInteger(source) || source < 0 || used.has(source)) {
      throw new ContentError('The list is out of date. Reload and try again.');
    }
    used.add(source);
    return { text, source };
  });
}

/** Just the wording, in order: what a stale-save check compares and the audit log keeps. */
const wording = (tests: unknown) =>
  (Array.isArray(tests) ? (tests as Partial<AdminTest>[]) : []).map(t =>
    Object.fromEntries(LANGUAGES.map(l => [l.code, t?.text?.[l.code] ?? '']))
  );

/** A write past the edge of the tab's grid is refused, so add the missing rows and columns first. */
async function growGrid(rows: number, columns: number) {
  const sheets = getSheetsClient();
  const { data } = await sheets.spreadsheets.get({ spreadsheetId: SHEET_ID, fields: 'sheets.properties' });
  const tab = data.sheets?.find(s => s.properties?.title === TAB)?.properties;
  const short = [
    { dimension: 'ROWS', length: rows - (tab?.gridProperties?.rowCount ?? rows) },
    { dimension: 'COLUMNS', length: columns - (tab?.gridProperties?.columnCount ?? columns) },
  ].filter(d => d.length > 0);
  if (short.length === 0) return;
  await sheets.spreadsheets.batchUpdate({
    spreadsheetId: SHEET_ID,
    requestBody: { requests: short.map(d => ({ appendDimension: { sheetId: tab!.sheetId, ...d } })) },
  });
}

export async function saveRecommendedTests(tests: AdminTest[], expected: unknown, ip: string | null) {
  const tab = isConfigured() ? await readTab() : null;
  const reason = readOnlyReason(tab);
  if (reason) throw new ContentError(reason, 503);
  const { values, headers, rows, others } = tab!;

  const before = wording(rows.map(r => r.test));
  if (JSON.stringify(before) !== JSON.stringify(wording(expected))) {
    throw new ContentError('The list was changed after you opened it. Reload and try again.', 409);
  }
  if (tests.some(t => t.source !== undefined && t.source >= rows.length)) {
    throw new ContentError('The list is out of date. Reload and try again.');
  }
  const after = wording(tests);
  if (JSON.stringify(before) === JSON.stringify(after)) throw new ContentError('Nothing to change.');

  // New columns go past the widest row, so they never land on data that has no header
  const used = Math.max(...values.map(r => r.length));
  const header = Array.from({ length: used }, (_, i) => values[0][i] ?? '');
  const names = Array.from({ length: used }, (_, i) => headers[i] ?? '');
  for (const { code } of LANGUAGES) {
    if (!names.includes(column(code))) {
      names.push(column(code));
      header.push(column(code));
    }
  }

  const written = tests.map(test => {
    const cells = test.source === undefined ? [] : [...rows[test.source].cells];
    for (const { code } of LANGUAGES) cells[names.indexOf(column(code))] = test.text[code] ?? '';
    return cells;
  });
  const grid = [header, ...written, ...others];
  // Pad over what was there, so leftovers are cleared by the same write
  const height = Math.max(grid.length, values.length);
  // Before the audit entry, so a failure here is not recorded as a change
  await growGrid(height, header.length);
  await writeRequiredAudit({
    action: 'screening_tests.update',
    targetType: 'screening_tests',
    targetId: TAB,
    details: { before, after },
    ip,
  });

  await getSheetsClient().spreadsheets.values.update({
    spreadsheetId: SHEET_ID,
    range: `${TAB}!A1:${colLetter(header.length - 1)}${height}`,
    valueInputOption: 'RAW',
    requestBody: {
      values: Array.from({ length: height }, (_, r) => Array.from({ length: header.length }, (_, c) => grid[r]?.[c] ?? '')),
    },
  });
  invalidateScreeningConfigCache();
}
