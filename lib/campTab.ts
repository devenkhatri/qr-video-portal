/**
 * A tab of the camp data in the Google Sheet. The camps and the people in them are read and written the
 * same way:
 *
 * - A row is written by the id its device made, so sending it again updates the same row.
 * - A Sheet cannot enforce uniqueness, so reads keep only the newest row of each id.
 * - Columns are matched by header name; missing ones are added, and unknown ones stay with their row.
 * - Writes use RAW, so nothing typed is read as a formula.
 */
import { colLetter } from './guideAdmin';
import { getSheetsClient, SHEET_ID } from './sheets';

export interface TabSpec {
  tab: string;
  range: string;
  idColumn: string;
  columns: string[];
}

export interface Row {
  /** 1-based row number in the tab */
  at: number;
  /** By lower-cased header name */
  values: Record<string, string>;
}

export interface Tab {
  /** Lower-cased header names */
  headers: string[];
  /** The newest row of each id */
  rows: Map<string, Row>;
}

/** Null when the tab is not in the Sheet. */
export async function readTab(spec: TabSpec): Promise<Tab | null> {
  let values: string[][];
  try {
    const res = await getSheetsClient().spreadsheets.values.get({ spreadsheetId: SHEET_ID, range: spec.range });
    values = (res.data.values ?? []) as string[][];
  } catch (error) {
    if (/unable to parse range/i.test(String((error as Error)?.message))) return null;
    throw error;
  }
  const headers = (values[0] ?? []).map(h => String(h).trim().toLowerCase());
  const rows = new Map<string, Row>();
  values.slice(1).forEach((cells, i) => {
    const row = { at: i + 2, values: Object.fromEntries(headers.map((h, c) => [h, String(cells[c] ?? '')])) };
    const id = row.values[spec.idColumn];
    if (!id) return;
    const seen = rows.get(id);
    if (!seen || (row.values.updated_at ?? '') >= (seen.values.updated_at ?? '')) rows.set(id, row);
  });
  return { headers, rows };
}

/** The tab with every column the app writes, creating what is missing. */
export async function readyTab(spec: TabSpec): Promise<Tab> {
  const sheets = getSheetsClient();
  let tab = await readTab(spec);
  if (!tab) {
    try {
      await sheets.spreadsheets.batchUpdate({
        spreadsheetId: SHEET_ID,
        requestBody: { requests: [{ addSheet: { properties: { title: spec.tab } } }] },
      });
    } catch (error) {
      // Another request made it first
      if (!/already exists/i.test(String((error as Error)?.message))) throw error;
    }
    tab = (await readTab(spec))!;
  }
  const missing = spec.columns.filter(column => !tab.headers.includes(column));
  if (missing.length) {
    await widen(spec.tab, tab.headers.length + missing.length);
    await sheets.spreadsheets.values.update({
      spreadsheetId: SHEET_ID,
      range: `${spec.tab}!${colLetter(tab.headers.length)}1`,
      valueInputOption: 'RAW',
      requestBody: { values: [missing] },
    });
    tab.headers.push(...missing);
  }
  return tab;
}

/** A new tab has 26 columns, and a write past the edge of the grid is refused. */
async function widen(title: string, columns: number) {
  const sheets = getSheetsClient();
  const { data } = await sheets.spreadsheets.get({ spreadsheetId: SHEET_ID, fields: 'sheets.properties' });
  const properties = data.sheets?.find(s => s.properties?.title === title)?.properties;
  const length = columns - (properties?.gridProperties?.columnCount ?? columns);
  if (length <= 0) return;
  await sheets.spreadsheets.batchUpdate({
    spreadsheetId: SHEET_ID,
    requestBody: { requests: [{ appendDimension: { sheetId: properties!.sheetId, dimension: 'COLUMNS', length } }] },
  });
}

export interface Change {
  /** By column name. A column not named here is left as it is in an existing row. */
  values: Record<string, string>;
  /** The row being changed; without one, a row is added */
  row?: Row;
}

export async function writeRows(spec: TabSpec, headers: string[], changes: Change[]) {
  // null leaves a cell as it is: writing back what was read would turn a formula into text
  const cellsFor = ({ values, row }: Change) => headers.map(header => values[header] ?? (row ? null : ''));
  const sheets = getSheetsClient();
  const added = changes.filter(c => !c.row);
  const updated = changes.filter(c => c.row);
  if (updated.length) {
    await sheets.spreadsheets.values.batchUpdate({
      spreadsheetId: SHEET_ID,
      requestBody: {
        valueInputOption: 'RAW',
        data: updated.map(c => ({ range: `${spec.tab}!A${c.row!.at}`, values: [cellsFor(c)] })),
      },
    });
  }
  if (added.length) {
    await sheets.spreadsheets.values.append({
      spreadsheetId: SHEET_ID,
      range: spec.range,
      valueInputOption: 'RAW',
      // The default writes into the cells after the table, where another request may be writing too
      insertDataOption: 'INSERT_ROWS',
      requestBody: { values: added.map(cellsFor) },
    });
  }
}

/** When the edit was made, from how long ago the device says it was: its clock may be wrong. */
export function timeAgo(msAgo: unknown, now: number): string {
  const ago = Number(msAgo);
  return new Date(now - (ago > 0 ? ago : 0)).toISOString();
}
