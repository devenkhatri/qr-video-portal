/**
 * Server-side reads and writes of the `camps` tab. All of the camps' Sheet access is here, so the move
 * to Supabase (DRNT-40) replaces this file and nothing above it.
 *
 * - A camp is written by the id its device made: sending it again updates the same row.
 * - The later edit wins, not the later sync: `updated_at` is when the change was made on the device.
 * - A Sheet cannot enforce uniqueness, so reads keep only the newest row of each id.
 * - Columns are matched by header name; missing ones are added, and unknown ones stay with their row.
 * - Writes use RAW, so nothing typed is read as a formula.
 * - Every change is written to admin_audit first. If that fails, nothing is saved.
 */
import { writeRequiredAudit } from './apiLog';
import { cleanCamp, type Camp, type CampFields } from './campFields';
import { colLetter } from './guideAdmin';
import { getSheetsClient, RANGES, SHEET_ID } from './sheets';
import type { Staff } from './staffAuth';
import { StaffError } from './staffManage';

const TAB = 'camps';
export const MAX_BATCH = 50;

export type SaveResult =
  | { id: string; ok: true; camp: Camp }
  | { id: string; ok: false; status: number; error: string };

const FIELD_COLUMNS: Record<keyof CampFields, string> = {
  id: 'camp_id', date: 'date', country: 'country', state: 'state', district: 'district', taluka: 'taluka',
  phc: 'phc', village: 'village', campType: 'camp_type', organiser: 'organiser', supporter: 'supporter',
};
const COLUMNS = [...Object.values(FIELD_COLUMNS), 'created_by', 'created_by_email', 'created_at', 'updated_at'];

interface Row {
  /** 1-based row number in the tab */
  at: number;
  cells: string[];
  camp: Camp;
}

interface Tab {
  /** Lower-cased header names */
  headers: string[];
  /** The newest row of each camp id */
  camps: Map<string, Row>;
}

/** Null when the tab is not in the Sheet. */
async function readTab(): Promise<Tab | null> {
  let values: string[][];
  try {
    const res = await getSheetsClient().spreadsheets.values.get({ spreadsheetId: SHEET_ID, range: RANGES.camps });
    values = (res.data.values ?? []) as string[][];
  } catch (error) {
    if (/unable to parse range/i.test(String((error as Error)?.message))) return null;
    throw error;
  }
  const headers = (values[0] ?? []).map(h => String(h).trim().toLowerCase());
  const camps = new Map<string, Row>();
  values.slice(1).forEach((cells, i) => {
    const cell = (column: string) => String(cells[headers.indexOf(column)] ?? '');
    const id = cell('camp_id');
    if (!id) return;
    const camp = {
      ...(Object.fromEntries(Object.entries(FIELD_COLUMNS).map(([field, column]) => [field, cell(column)])) as unknown as CampFields),
      createdBy: cell('created_by'),
      createdAt: cell('created_at'),
      updatedAt: cell('updated_at'),
    };
    const seen = camps.get(id);
    if (!seen || camp.updatedAt >= seen.camp.updatedAt) camps.set(id, { at: i + 2, cells, camp });
  });
  return { headers, camps };
}

/** The tab with every column the app writes, creating what is missing. */
async function readyTab(): Promise<Tab> {
  const sheets = getSheetsClient();
  let tab = await readTab();
  if (!tab) {
    try {
      await sheets.spreadsheets.batchUpdate({
        spreadsheetId: SHEET_ID,
        requestBody: { requests: [{ addSheet: { properties: { title: TAB } } }] },
      });
    } catch (error) {
      // Another request made it first
      if (!/already exists/i.test(String((error as Error)?.message))) throw error;
    }
    tab = (await readTab())!;
  }
  const missing = COLUMNS.filter(column => !tab.headers.includes(column));
  if (missing.length) {
    await sheets.spreadsheets.values.update({
      spreadsheetId: SHEET_ID,
      range: `${TAB}!${colLetter(tab.headers.length)}1`,
      valueInputOption: 'RAW',
      requestBody: { values: [missing] },
    });
    tab.headers.push(...missing);
  }
  return tab;
}

const mayChange = (actor: Staff, camp: Camp) => actor.role !== 'camp_creator' || camp.createdBy === actor.id;

/** Every camp for a manager or super admin; a camp creator's own otherwise. Newest date first. */
export async function listCamps(actor: Staff): Promise<Camp[]> {
  const tab = await readTab();
  return [...(tab?.camps.values() ?? [])]
    .map(row => row.camp)
    .filter(camp => mayChange(actor, camp))
    .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt));
}

const differing = (before: Camp, after: CampFields) =>
  (Object.keys(FIELD_COLUMNS) as (keyof CampFields)[]).filter(field => before[field] !== after[field]);

/** Names what the newer change holds, so the person can decide without losing what they typed. */
function newerMessage(current: Camp, fields: CampFields) {
  const values = differing(current, fields).map(f => `${f === 'phc' ? 'PHC' : FIELD_COLUMNS[f].replace('_', ' ')} is now "${current[f]}"`);
  return `Someone saved a newer change to this camp (${values.join(', ')}). Open it, check and save again.`;
}

/** When the edit was made, from how long ago the device says it was: its clock may be wrong. */
function editedAt(input: unknown, now: number): string {
  const ago = Number((input as { editedMsAgo?: unknown } | null)?.editedMsAgo);
  return new Date(now - (ago > 0 ? ago : 0)).toISOString();
}

export async function saveCamps(actor: Staff, inputs: unknown, ip: string | null): Promise<SaveResult[]> {
  if (!Array.isArray(inputs)) throw new StaffError('Send the camps to save.', 400);
  if (inputs.length > MAX_BATCH) throw new StaffError(`Send up to ${MAX_BATCH} camps at a time.`, 400);

  const checked = inputs.map(input => ({ input, result: cleanCamp(input) }));
  if (!checked.some(c => 'camp' in c.result)) {
    return checked.map(c => refused(c.input, (c.result as { error: string }).error));
  }

  const tab = await readyTab();
  const now = new Date().toISOString();
  const changed = new Map<string, { camp: Camp; row?: Row }>();
  const results: SaveResult[] = checked.map(({ input, result }) => {
    if ('error' in result) return refused(input, result.error);
    const fields = result.camp;
    const row = tab.camps.get(fields.id);
    // The same answer for "not yours" and "not there"
    if (row && !mayChange(actor, row.camp)) return { id: fields.id, ok: false, status: 404, error: 'No such camp.' };
    if (row && !differing(row.camp, fields).length) return { id: fields.id, ok: true, camp: row.camp };
    const edited = editedAt(input, Date.parse(now));
    if (row && row.camp.updatedAt > edited) {
      return { id: fields.id, ok: false, status: 409, error: newerMessage(row.camp, fields) };
    }
    const camp: Camp = {
      ...fields,
      createdBy: row?.camp.createdBy ?? actor.id,
      createdAt: row?.camp.createdAt ?? now,
      updatedAt: edited,
    };
    changed.set(camp.id, { camp, row });
    return { id: camp.id, ok: true, camp };
  });

  await write(actor, tab.headers, [...changed.values()], ip);
  return results;
}

const refused = (input: unknown, error: string): SaveResult => ({
  id: String((input as { id?: unknown } | null)?.id ?? ''),
  ok: false,
  status: 400,
  error,
});

async function write(actor: Staff, headers: string[], changes: { camp: Camp; row?: Row }[], ip: string | null) {
  for (const { camp, row } of changes) {
    await writeRequiredAudit({
      action: row ? 'camp.update' : 'camp.create',
      targetType: 'camp',
      targetId: camp.id,
      details: { date: camp.date, district: camp.district, taluka: camp.taluka, phc: camp.phc },
      ip,
      actor: { actorId: actor.id, actorEmail: actor.email },
    });
  }

  const cellsFor = (camp: Camp, row?: Row) => {
    const values: Record<string, string> = {
      ...Object.fromEntries(Object.entries(FIELD_COLUMNS).map(([field, column]) => [column, camp[field as keyof CampFields]])),
      created_by: camp.createdBy,
      created_at: camp.createdAt,
      updated_at: camp.updatedAt,
      // Only for people reading the Sheet; access goes by created_by
      ...(row ? {} : { created_by_email: actor.email }),
    };
    // null leaves a cell as it is: writing back what was read would turn a formula into text
    return headers.map(header => values[header] ?? (row ? null : ''));
  };

  const sheets = getSheetsClient();
  const added = changes.filter(c => !c.row);
  const updated = changes.filter(c => c.row);
  if (updated.length) {
    await sheets.spreadsheets.values.batchUpdate({
      spreadsheetId: SHEET_ID,
      requestBody: {
        valueInputOption: 'RAW',
        data: updated.map(c => ({ range: `${TAB}!A${c.row!.at}`, values: [cellsFor(c.camp, c.row)] })),
      },
    });
  }
  if (added.length) {
    await sheets.spreadsheets.values.append({
      spreadsheetId: SHEET_ID,
      range: RANGES.camps,
      valueInputOption: 'RAW',
      // The default writes into the cells after the table, where another request may be writing too
      insertDataOption: 'INSERT_ROWS',
      requestBody: { values: added.map(c => cellsFor(c.camp)) },
    });
  }
}
