/**
 * The camp's side of the `registrations` tab: each camp person is linked to a reader account, so they
 * can sign in with their mobile number.
 *
 * - One user per mobile number; with several rows, the latest, as sign-in uses it.
 * - Columns A to M of an existing row are never changed, and no row is deleted.
 * - The screening columns are filled only when empty and the name matches, so a result the reader got
 *   themselves is never replaced.
 * - A copy is removed before the camp row is saved and written after it, so a failed write can leave
 *   a result missing but never a wrong one.
 * - Writes use RAW, so nothing typed is read as a formula.
 */
import type { Sex } from './personFields';
import { SEX_NAMES } from './personFields';
import { normalizeMobile } from './mobile';
import type { Band } from './screening';
import { COL } from './screeningSheet';
import { getSheetsClient, RANGES, SHEET_ID } from './sheets';

export interface Registrant {
  name: string;
  age: number;
  sex: Sex;
  mobile: string;
  country: string;
  state: string;
  district: string;
  /** Kept as a new row's source, to trace the registration to its camp */
  campId: string;
}

/** What goes into columns N to Q */
export interface ScreeningCopy {
  score: number;
  band: Band;
  at: string;
  answers: string;
}

export interface Registrations {
  /** The user id for this number, adding a row when there is none */
  link(person: Registrant): string;
  /** True when N:Q of this user's row are empty and the name matches: `fill` will write the copy */
  screen(userId: string, mobile: string, name: string, copy: ScreeningCopy): boolean;
  /** Empties N:Q of every row of this number that still holds `copy` */
  clear(mobile: string, copy: ScreeningCopy): void;
  /** New accounts and removals: before the camp rows are saved */
  save(): Promise<void>;
  /** The copies: after the camp rows are saved */
  fill(): Promise<void>;
}

const NAME = 1;
const MOBILE = 4;
const EMPTY = ['', '', '', ''];

const sameName = (a: string, b: string) => {
  const plain = (name: string) => name.trim().replace(/\s+/g, ' ').toLowerCase();
  return plain(a) === plain(b);
};

const cells = (c: ScreeningCopy) => [String(c.score), c.band, c.at, c.answers];
const screeningOf = (row: string[]) => EMPTY.map((_, i) => row[COL.score + i] ?? '');
const unscreened = (row: string[]) => screeningOf(row).every(cell => !cell);

/** The band is left out: it follows the Sheet's limits, which may since have changed */
const holds = (row: string[], c: ScreeningCopy) =>
  (row[COL.score] ?? '') === String(c.score) && (row[COL.at] ?? '') === c.at && (row[COL.answers] ?? '') === c.answers;

const put = (row: string[], values: string[]) => {
  while (row.length < COL.score) row.push('');
  row.splice(COL.score, values.length, ...values);
};

async function readRows(): Promise<string[][]> {
  const res = await getSheetsClient().spreadsheets.values.get({ spreadsheetId: SHEET_ID, range: RANGES.registrations });
  return ((res.data.values ?? []) as string[][]).map(row => row.map(String));
}

/** Row 0 is the headers */
const latest = (rows: string[][], matches: (row: string[]) => boolean) => {
  for (let i = rows.length - 1; i > 0; i--) if (matches(rows[i])) return i;
  return -1;
};

// Both: the register route takes the id the browser sends, so another number can carry it
const rowOf = (rows: string[][], userId: string, mobile: string) =>
  latest(rows, row => row[0] === userId && normalizeMobile(row[MOBILE]) === mobile);

async function writeScreening(rows: string[][], at: number[]) {
  if (!at.length) return;
  await getSheetsClient().spreadsheets.values.batchUpdate({
    spreadsheetId: SHEET_ID,
    requestBody: {
      valueInputOption: 'RAW',
      data: at.map(i => ({ range: `registrations!N${i + 1}:Q${i + 1}`, values: [screeningOf(rows[i])] })),
    },
  });
}

export async function openRegistrations(now: number): Promise<Registrations> {
  const rows = await readRows();
  const existing = rows.length;
  const cleared = new Set<number>();
  let copies: { userId: string; mobile: string; name: string; copy: ScreeningCopy }[] = [];

  return {
    link(person) {
      const found = latest(rows, row => Boolean(row[0]) && normalizeMobile(row[MOBILE]) === person.mobile);
      if (found > 0) return rows[found][0];
      const id = crypto.randomUUID();
      rows.push([
        id, person.name, String(person.age), SEX_NAMES[person.sex], person.mobile, '', person.country, person.state,
        person.district, 'Normal Person', new Date(now).toISOString(), person.campId, 'No',
      ]);
      return id;
    },

    screen(userId, mobile, name, copy) {
      const i = rowOf(rows, userId, mobile);
      if (i < 0 || !sameName(rows[i][NAME] ?? '', name) || !unscreened(rows[i])) return false;
      // Held here too, so a second entry for this user finds the row taken
      put(rows[i], cells(copy));
      copies.push({ userId, mobile, name, copy });
      return true;
    },

    clear(mobile, copy) {
      const written = cells(copy).join();
      copies = copies.filter(c => c.mobile !== mobile || cells(c.copy).join() !== written);
      rows.forEach((row, i) => {
        if (!i || normalizeMobile(row[MOBILE]) !== mobile || !holds(row, copy)) return;
        put(row, EMPTY);
        if (i < existing) cleared.add(i);
      });
    },

    async save() {
      // Without their screening, which `fill` writes once the camp rows are saved
      const added = rows.slice(existing).map(row => row.slice(0, COL.score));
      if (added.length) {
        await getSheetsClient().spreadsheets.values.append({
          spreadsheetId: SHEET_ID,
          range: RANGES.registrations,
          valueInputOption: 'RAW',
          // The default writes into the cells after the table, where another request may be writing too
          insertDataOption: 'INSERT_ROWS',
          requestBody: { values: added },
        });
      }
      // A row screened again here is written by `fill`; until then it stays empty
      const emptied = rows.map(row => [...row]);
      cleared.forEach(i => put(emptied[i], EMPTY));
      await writeScreening(emptied, [...cleared]);
    },

    async fill() {
      if (!copies.length) return;
      // Read again: a reader may have screened themselves meanwhile, and new rows have numbers only now
      const fresh = await readRows();
      const at: number[] = [];
      for (const { userId, mobile, name, copy } of copies) {
        const i = rowOf(fresh, userId, mobile);
        if (i < 0 || !sameName(fresh[i][NAME] ?? '', name) || !unscreened(fresh[i])) continue;
        put(fresh[i], cells(copy));
        at.push(i);
      }
      await writeScreening(fresh, at);
    },
  };
}
