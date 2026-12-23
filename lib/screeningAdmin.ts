/**
 * Admin-side reads and writes of the `screening_questions` tab. All of the editor's Sheet access is here,
 * so the move to Supabase (DRNT-40) replaces this file and nothing above it.
 *
 * - Columns are matched by header name; `active` is added on the first save.
 * - Writes use RAW, and columns the editor does not know are kept.
 * - Ids are never edited or reused: saved answers are matched to questions by id.
 * - Every change is written to admin_audit first. If that fails, nothing is saved.
 */
import { getSheetsClient, SHEET_ID, RANGES } from './sheets';
import { LANGUAGES } from './languages';
import { isActive } from './guide';
import { ContentError, cleanImageUrls, cleanLangStrings, cleanVideoUrls, colLetter } from './guideAdmin';
import { writeRequiredAudit } from './apiLog';
import { getSupabase } from './supabase';
import { SCREENING_QUESTIONS } from './screening';
import { invalidateScreeningConfigCache, parseQuestions } from './screeningConfig';
import type { AdminScreeningQuestion, QuestionInput } from '@/types/screeningAdmin';

const TAB = 'screening_questions';
const COLUMNS = [
  'id', 'weight',
  ...['text', 'image_urls', 'video_url'].flatMap(p => LANGUAGES.map(l => `${p}_${l.code}`)),
  'point_id', 'images_only', 'active',
];
const TEXT_LIMIT = 500;

type Cells = Record<string, string>;
interface Row {
  rowNumber: number;
  cells: Cells;
  question: AdminScreeningQuestion;
}
interface Tab {
  headers: string[];
  /** In Sheet order, which is the order readers are asked. */
  rows: Row[];
  values: string[][];
}

const wholeNumber = (v: string) => (/^\d+$/.test(v) ? parseInt(v, 10) : 0);
const perLang = (cells: Cells, prefix: string) =>
  Object.fromEntries(LANGUAGES.map(l => [l.code, cells[`${prefix}_${l.code}`] ?? ''])) as Record<string, string>;

function toQuestion(cells: Cells, idCount: Map<number, number>): AdminScreeningQuestion {
  const id = wholeNumber(cells.id);
  const text = perLang(cells, 'text') as AdminScreeningQuestion['text'];
  const repeated = id > 0 && idCount.get(id)! > 1;
  const problem = !id
    ? 'Needs a whole-number id.'
    : repeated
      ? `Id ${id} is used twice.`
      : !wholeNumber(cells.weight)
        ? 'Needs a weight above 0.'
        : !Object.values(text).some(Boolean)
          ? 'Needs question text.'
          : undefined;
  return {
    id,
    active: isActive(cells.active),
    weight: cells.weight ?? '',
    text,
    pointId: cells.point_id ?? '',
    imagesOnly: /^(true|yes|1)$/i.test(cells.images_only ?? ''),
    imageUrls: Object.fromEntries(
      LANGUAGES.map(l => [l.code, (cells[`image_urls_${l.code}`] ?? '').split(/[\n,]+/).map(u => u.trim()).filter(Boolean)])
    ) as AdminScreeningQuestion['imageUrls'],
    videoUrls: perLang(cells, 'video_url') as AdminScreeningQuestion['videoUrls'],
    ...(problem ? { problem } : {}),
    ...(!id || repeated ? { locked: true } : {}),
  };
}

const isConfigured = () => Boolean(SHEET_ID && process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL);

/** Null when the tab is not in the Sheet. */
async function readTab(): Promise<Tab | null> {
  let values: string[][];
  try {
    const res = await getSheetsClient().spreadsheets.values.get({ spreadsheetId: SHEET_ID, range: RANGES.screeningQuestions });
    values = (res.data.values ?? []) as string[][];
  } catch (err) {
    if (/unable to parse range/i.test(String((err as Error)?.message))) return null;
    throw err;
  }
  const headers = (values[0] ?? []).map(h => String(h).trim().toLowerCase());
  const data = values
    .slice(1)
    .map((row, i) => ({
      rowNumber: i + 2,
      cells: Object.fromEntries(headers.map((h, c) => [h, String(row[c] ?? '').trim()])) as Cells,
    }))
    .filter(r => Object.values(r.cells).some(Boolean));

  const idCount = new Map<number, number>();
  for (const r of data) idCount.set(wholeNumber(r.cells.id), (idCount.get(wholeNumber(r.cells.id)) ?? 0) + 1);
  const rows = data.map(r => ({ ...r, question: toQuestion(r.cells, idCount) }));
  return { headers, rows, values };
}

function readOnlyReason(tab: Tab | null): string | undefined {
  if (!isConfigured()) return 'Google Sheets is not configured, so questions cannot be edited here.';
  if (!tab || tab.rows.length === 0) {
    return `The "${TAB}" tab is missing or empty, so readers see the built-in questions. Import docs/screening-sheet/screening_questions.csv into the Sheet first.`;
  }
  return undefined;
}

export async function listScreeningQuestions(): Promise<{ questions: AdminScreeningQuestion[]; readOnlyReason?: string }> {
  const tab = isConfigured() ? await readTab() : null;
  const reason =
    readOnlyReason(tab) ??
    (getSupabase() ? undefined : 'Supabase is not configured, so changes cannot be recorded in the audit log.');
  return { questions: tab?.rows.map(r => r.question) ?? [], ...(reason ? { readOnlyReason: reason } : {}) };
}

/** The tab, ready to be changed. */
async function writableTab(): Promise<Tab> {
  const tab = isConfigured() ? await readTab() : null;
  const reason = readOnlyReason(tab);
  if (reason) throw new ContentError(reason, 503);
  return tab!;
}

export function cleanQuestionInput(body: unknown, pointIds: Set<string>): QuestionInput {
  const b = (body ?? {}) as Record<string, unknown>;
  const weight = typeof b.weight === 'string' && b.weight.trim() ? Number(b.weight) : b.weight;
  if (typeof weight !== 'number' || !Number.isInteger(weight) || weight <= 0) {
    throw new ContentError('Weight must be a whole number above 0.');
  }
  const text = cleanLangStrings(b.text, TEXT_LIMIT, 'Question');
  if (!LANGUAGES.some(l => text[l.code])) throw new ContentError('Enter the question in at least one language.');
  const pointId = typeof b.pointId === 'string' ? b.pointId.trim() : '';
  if (pointId && !pointIds.has(pointId)) throw new ContentError('Choose a point from the list for "Learn more".');
  return {
    weight,
    text,
    pointId,
    imagesOnly: Boolean(pointId) && b.imagesOnly === true,
    imageUrls: cleanImageUrls(b.imageUrls, 'question'),
    videoUrls: cleanVideoUrls(b.videoUrls),
  };
}

function inputCells(input: QuestionInput): Cells {
  return {
    weight: String(input.weight),
    point_id: input.pointId,
    images_only: input.imagesOnly ? 'TRUE' : '',
    ...Object.fromEntries(
      LANGUAGES.flatMap(({ code }) => [
        [`text_${code}`, input.text[code] ?? ''],
        [`image_urls_${code}`, (input.imageUrls[code] ?? []).join('\n')],
        [`video_url_${code}`, input.videoUrls[code] ?? ''],
      ])
    ),
  };
}

/** The editable state of a question: what a stale-save check compares and the audit log keeps. */
function snapshot(q: Partial<AdminScreeningQuestion> | QuestionInput & { active: boolean }) {
  const langs = <T>(value: Partial<Record<string, T>> | undefined, empty: T) =>
    Object.fromEntries(LANGUAGES.map(l => [l.code, value?.[l.code] ?? empty]));
  return {
    weight: String(q.weight ?? ''),
    active: q.active !== false,
    text: langs<string>(q.text, ''),
    pointId: q.pointId ?? '',
    imagesOnly: Boolean(q.imagesOnly),
    imageUrls: langs<string[]>(q.imageUrls, []),
    videoUrls: langs<string>(q.videoUrls, ''),
  };
}

function findUnchanged(tab: Tab, id: number, expected: unknown): Row {
  const row = tab.rows.find(r => r.question.id === id);
  if (!row || id <= 0) throw new ContentError('Question not found.', 404);
  if (row.question.locked) throw new ContentError(`${row.question.problem} Fix it in the Sheet first.`, 409);
  const seen = snapshot((expected ?? {}) as Partial<AdminScreeningQuestion>);
  if (JSON.stringify(snapshot(row.question)) !== JSON.stringify(seen)) {
    throw new ContentError('This question was changed after you opened it. Reload and try again.', 409);
  }
  return row;
}

/** Adds any column the editor writes that the header row does not have yet. */
async function ensureHeaders(tab: Tab): Promise<string[]> {
  const missing = COLUMNS.filter(c => !tab.headers.includes(c));
  if (missing.length === 0) return tab.headers;
  // Keep the header cells as they are typed; only new ones are appended
  const header = [...tab.values[0], ...missing];
  await getSheetsClient().spreadsheets.values.update({
    spreadsheetId: SHEET_ID,
    range: `${TAB}!A1:${colLetter(header.length - 1)}1`,
    valueInputOption: 'RAW',
    requestBody: { values: [header] },
  });
  return [...tab.headers, ...missing];
}

async function updateRow(tab: Tab, row: Row, updates: Cells) {
  const headers = await ensureHeaders(tab);
  const merged = { ...row.cells, ...updates };
  await getSheetsClient().spreadsheets.values.update({
    spreadsheetId: SHEET_ID,
    range: `${TAB}!A${row.rowNumber}:${colLetter(headers.length - 1)}${row.rowNumber}`,
    valueInputOption: 'RAW',
    requestBody: { values: [headers.map(h => merged[h] ?? '')] },
  });
  invalidateScreeningConfigCache();
}

const audit = (action: string, id: number, before: unknown, after: unknown, ip: string | null) =>
  writeRequiredAudit({
    action: `screening_question.${action}`,
    targetType: 'screening_question',
    targetId: String(id),
    details: { before, after },
    ip,
  });

export async function createScreeningQuestion(input: QuestionInput, ip: string | null): Promise<number> {
  const tab = await writableTab();
  const id = 1 + Math.max(0, ...SCREENING_QUESTIONS.map(q => q.id), ...tab.rows.map(r => r.question.id));
  await audit('create', id, null, snapshot({ ...input, active: true }), ip);

  const headers = await ensureHeaders(tab);
  const cells: Cells = { ...inputCells(input), id: String(id), active: 'TRUE' };
  await getSheetsClient().spreadsheets.values.append({
    spreadsheetId: SHEET_ID,
    range: `${TAB}!A:A`,
    valueInputOption: 'RAW',
    insertDataOption: 'INSERT_ROWS',
    requestBody: { values: [headers.map(h => cells[h] ?? '')] },
  });
  invalidateScreeningConfigCache();
  return id;
}

export async function updateScreeningQuestion(id: number, input: QuestionInput, expected: unknown, ip: string | null) {
  const tab = await writableTab();
  const row = findUnchanged(tab, id, expected);
  await audit('update', id, snapshot(row.question), snapshot({ ...input, active: row.question.active }), ip);
  await updateRow(tab, row, inputCells(input));
}

export async function setScreeningQuestionActive(id: number, active: boolean, expected: unknown, ip: string | null) {
  const tab = await writableTab();
  const row = findUnchanged(tab, id, expected);
  if (!active) {
    // With nothing left on, readers would get the built-in questions back
    const asked = parseQuestions(tab.values);
    if (asked.length <= 1 && asked.some(q => q.id === id)) {
      throw new ContentError('This is the only question that is on. Turn another one on first.', 409);
    }
  }
  const before = snapshot(row.question);
  await audit(active ? 'on' : 'off', id, before, { ...before, active }, ip);
  await updateRow(tab, row, { active: active ? 'TRUE' : 'FALSE' });
}
