/**
 * Reads and saves the content plan in the `whatsapp_plan` tab, one row per user type (DRNT-36). Server only.
 * Guide content comes from the admin reader, which fails when the Sheet cannot be read. The public one
 * returns sample content instead, which would show a real plan as empty and let it be saved over.
 */
import { getAdminContent, isDemoMode } from '../guideAdmin';
import { LANGUAGES } from '../languages';
import { USER_TYPES } from '../registrationStrings';
import { getSheetsClient, SHEET_ID } from '../sheets';
import { FREQUENCIES, type Frequency, type Plan } from './planKeys';
import type { AdminContent, LangStrings } from '@/types/guideAdmin';

export type UserType = (typeof USER_TYPES)[number];

export interface PlanScreen {
  chapters: { id: string; title: string; points: { id: string; heading: string }[] }[];
  plans: Record<UserType, Plan>;
}

export class PlanError extends Error {
  constructor(message: string, public status = 400) {
    super(message);
  }
}

const TAB = 'whatsapp_plan';
const RANGE = `${TAB}!A:D`;
const HEADERS = ['user_type', 'frequency', 'point_ids', 'updated_at'];

/** The tab's rows, header included, or null when the tab does not exist yet. */
async function readRows(): Promise<string[][] | null> {
  try {
    const res = await getSheetsClient().spreadsheets.values.get({ spreadsheetId: SHEET_ID, range: RANGE });
    return (res.data.values || []) as string[][];
  } catch (error) {
    if (error instanceof Error && error.message.includes('Unable to parse range')) return null;
    throw error;
  }
}

const english = (values: LangStrings) => values.en || LANGUAGES.map(l => values[l.code]).find(Boolean) || '';

/** Chapters and points a reader can see; a point in a hidden chapter is hidden too. */
function visible(content: AdminContent): PlanScreen['chapters'] {
  return content.chapters
    .filter(c => c.active)
    .map(c => ({
      id: c.id,
      title: english(c.titles) || c.id,
      points: content.points
        .filter(p => p.active && p.chapterId === c.id)
        .map(p => ({ id: p.id, heading: english(p.headings) || p.id })),
    }));
}

const isFrequency = (v: unknown): v is Frequency => FREQUENCIES.includes(v as Frequency);
const idsOf = (chapters: PlanScreen['chapters']) => new Set(chapters.flatMap(c => c.points.map(p => p.id)));

function parseIds(cell: string, userType: string): string[] {
  if (!cell.trim()) return [];
  try {
    const ids: unknown = JSON.parse(cell);
    if (Array.isArray(ids) && ids.every(id => typeof id === 'string')) return ids;
  } catch {
    // reported below
  }
  throw new PlanError(`The saved points for "${userType}" in the "${TAB}" tab cannot be read. Fix or clear that cell.`, 500);
}

export async function loadPlanScreen(): Promise<PlanScreen> {
  const { chapters, plans } = await loadPlanWithContent();
  return { chapters, plans };
}

/** The plan screen with the guide content it was built from, so a caller reads the Sheet once. */
export async function loadPlanWithContent(): Promise<PlanScreen & { content: AdminContent }> {
  const [content, rows] = await Promise.all([getAdminContent(), isDemoMode() ? null : readRows()]);
  const chapters = visible(content);
  const known = idsOf(chapters);
  const plans = Object.fromEntries(
    USER_TYPES.map(userType => {
      const row = rows?.find((r, i) => i > 0 && r[0] === userType);
      const plan: Plan = {
        frequency: isFrequency(row?.[1]) ? row[1] : 'weekly',
        pointIds: parseIds(row?.[2] ?? '', userType).filter(id => known.has(id)),
      };
      return [userType, plan];
    })
  ) as Record<UserType, Plan>;
  return { chapters, plans, content };
}

export async function savePlan(input: unknown): Promise<Plan> {
  const { userType, frequency, pointIds } = (input ?? {}) as Record<string, unknown>;
  if (!USER_TYPES.includes(userType as UserType)) throw new PlanError('Unknown user type.');
  if (!isFrequency(frequency)) throw new PlanError('Choose how often to send.');
  if (!Array.isArray(pointIds) || !pointIds.every(id => typeof id === 'string')) throw new PlanError('Choose the points.');
  if (isDemoMode()) throw new PlanError('Google Sheets is not connected, so the plan cannot be saved.', 503);

  const content = await getAdminContent();
  const inSheet = new Set(content.points.map(p => p.id));
  if (!pointIds.every(id => inSheet.has(id))) throw new PlanError('A selected point no longer exists. Refresh and try again.');
  // A point hidden while the admin was editing is left out, not refused
  const known = idsOf(visible(content));
  const plan: Plan = { frequency, pointIds: [...new Set(pointIds)].filter(id => known.has(id)) };

  const sheets = getSheetsClient();
  let rows = await readRows();
  if (rows === null) {
    await sheets.spreadsheets.batchUpdate({ spreadsheetId: SHEET_ID, requestBody: { requests: [{ addSheet: { properties: { title: TAB } } }] } });
    rows = [];
  }
  const write = (range: string, values: string[]) =>
    sheets.spreadsheets.values.update({ spreadsheetId: SHEET_ID, range, valueInputOption: 'RAW', requestBody: { values: [values] } });
  if (!rows.length) await write(`${TAB}!A1:D1`, HEADERS);

  const cells = [userType as string, plan.frequency, JSON.stringify(plan.pointIds), new Date().toISOString()];
  const index = rows.findIndex((r, i) => i > 0 && r[0] === userType);
  if (index > 0) await write(`${TAB}!A${index + 1}:D${index + 1}`, cells);
  else {
    await sheets.spreadsheets.values.append({
      spreadsheetId: SHEET_ID,
      range: RANGE,
      valueInputOption: 'RAW',
      insertDataOption: 'INSERT_ROWS',
      requestBody: { values: [cells] },
    });
  }
  return plan;
}
