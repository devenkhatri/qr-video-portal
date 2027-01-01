/**
 * The camp's side of the `registrations` tab: each camp person is linked to a reader account, so they
 * can sign in with their mobile number.
 *
 * - One user per mobile number; with several rows, the latest, as sign-in uses it.
 * - Columns A to M of an existing row are never changed, and no row is deleted.
 * - The screening columns are filled only for a matching name, and a result the reader got
 *   themselves is never replaced.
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
  /** Fills N:Q when empty, or replaces them when they still hold `previous` */
  screen(userId: string, mobile: string, name: string, copy: ScreeningCopy | null, previous: ScreeningCopy | null): void;
  /** Empties N:Q when they still hold `copy` */
  clear(userId: string, mobile: string, copy: ScreeningCopy): void;
  write(): Promise<void>;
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

/** The band is left out: it follows the Sheet's limits, which may since have changed */
const holds = (row: string[], c: ScreeningCopy) =>
  (row[COL.score] ?? '') === String(c.score) && (row[COL.at] ?? '') === c.at && (row[COL.answers] ?? '') === c.answers;

export async function openRegistrations(now: number): Promise<Registrations> {
  const sheets = getSheetsClient();
  const res = await sheets.spreadsheets.values.get({ spreadsheetId: SHEET_ID, range: RANGES.registrations });
  const rows = ((res.data.values ?? []) as string[][]).map(row => row.map(String));
  const existing = rows.length;
  const touched = new Set<number>();

  // Row 0 is the headers
  const latest = (matches: (row: string[]) => boolean) => {
    for (let i = rows.length - 1; i > 0; i--) if (matches(rows[i])) return i;
    return -1;
  };
  // Both: the register route takes the id the browser sends, so another number can carry it
  const rowOf = (userId: string, mobile: string) => latest(row => row[0] === userId && normalizeMobile(row[MOBILE]) === mobile);

  const put = (i: number, values: string[]) => {
    const row = rows[i];
    while (row.length < COL.score) row.push('');
    row.splice(COL.score, values.length, ...values);
    if (i < existing) touched.add(i);
  };

  return {
    link(person) {
      const found = latest(row => Boolean(row[0]) && normalizeMobile(row[MOBILE]) === person.mobile);
      if (found > 0) return rows[found][0];
      const id = crypto.randomUUID();
      rows.push([
        id, person.name, String(person.age), SEX_NAMES[person.sex], person.mobile, '', person.country, person.state,
        person.district, 'Normal Person', new Date(now).toISOString(), person.campId, 'No',
      ]);
      return id;
    },

    screen(userId, mobile, name, copy, previous) {
      const i = rowOf(userId, mobile);
      if (i < 0 || !copy || !sameName(rows[i][NAME] ?? '', name)) return;
      const empty = screeningOf(rows[i]).every(cell => !cell);
      if (empty || (previous && holds(rows[i], previous))) put(i, cells(copy));
    },

    clear(userId, mobile, copy) {
      const i = rowOf(userId, mobile);
      if (i > 0 && holds(rows[i], copy)) put(i, EMPTY);
    },

    async write() {
      const added = rows.slice(existing);
      if (added.length) {
        await sheets.spreadsheets.values.append({
          spreadsheetId: SHEET_ID,
          range: RANGES.registrations,
          valueInputOption: 'RAW',
          // The default writes into the cells after the table, where another request may be writing too
          insertDataOption: 'INSERT_ROWS',
          requestBody: { values: added },
        });
      }
      if (touched.size) {
        await sheets.spreadsheets.values.batchUpdate({
          spreadsheetId: SHEET_ID,
          requestBody: {
            valueInputOption: 'RAW',
            data: [...touched].map(i => ({ range: `registrations!N${i + 1}:Q${i + 1}`, values: [screeningOf(rows[i])] })),
          },
        });
      }
    },
  };
}
