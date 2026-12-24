/** What the admin is shown before a screening question is saved. Safe to use in the browser. */
import { LANGUAGES } from './languages';
import { SCREENING_ROLES } from './screening';
import type { AdminSettings, AdminTest, QuestionInput, SettingsPoint } from '@/types/screeningAdmin';

export interface ChangeRow {
  label: string;
  before: string;
  after: string;
}

type Diffable = Omit<QuestionInput, 'weight'> & { weight: number | string };

function fields(q: Diffable): [label: string, value: string][] {
  return [
    ['Weight', String(q.weight)],
    ...LANGUAGES.map((l): [string, string] => [`Question (${l.english})`, (q.text[l.code] ?? '').trim()]),
    ['"Learn more" point', q.pointId],
    ['Show only the point’s pictures', q.imagesOnly ? 'Yes' : ''],
    ...LANGUAGES.map((l): [string, string] => [`Images (${l.english})`, (q.imageUrls[l.code] ?? []).join('\n')]),
    ...LANGUAGES.map((l): [string, string] => [`Video (${l.english})`, (q.videoUrls[l.code] ?? '').trim()]),
  ];
}

/** The fields that differ. For a new question (`before` is null), every filled field. */
export function diffQuestion(before: Diffable | null, after: Diffable): ChangeRow[] {
  const old = before ? fields(before) : [];
  return fields(after)
    .map(([label, value], i) => ({ label, before: old[i]?.[1] ?? '', after: value }))
    .filter(row => row.before !== row.after);
}

/**
 * Extra cautions to show in the confirm step for a change that deserves a second look.
 * `before` is null for a new question. None are defined yet; which changes are risky is a clinical call.
 */
// eslint-disable-next-line @typescript-eslint/no-unused-vars
export function changeWarnings(before: Diffable | null, after: Diffable): string[] {
  return [];
}

/** The old and new numbered list of recommended tests, for each language whose list differs. */
export function diffTests(before: AdminTest[], after: AdminTest[]): ChangeRow[] {
  return LANGUAGES.flatMap(({ code, english }) => {
    // A language with no text in either list is not worth a row of dashes
    if (![...before, ...after].some(t => t.text[code]?.trim())) return [];
    const list = (tests: AdminTest[]) => tests.map((t, i) => `${i + 1}. ${t.text[code]?.trim() || '—'}`).join('\n');
    const row = { label: `Tests (${english})`, before: list(before), after: list(after) };
    return row.before === row.after ? [] : [row];
  });
}

/** The settings that differ, with points named and blanks shown as the built-in they stand for. */
export function diffSettings(before: AdminSettings, after: AdminSettings, points: SettingsPoint[]): ChangeRow[] {
  const point = (id: string) =>
    id ? (points.find(p => p.id === id)?.label ?? `${id} (hidden or deleted)`) : 'Built-in point';
  const roles = (list: string[]) =>
    list.length ? [...list].sort().join(', ') : `Built-in: ${SCREENING_ROLES.join(', ')}`;
  // No roles ticked means the built-in ones, so going between the two is not a change
  const inUse = (list: string[]) => [...(list.length ? list : SCREENING_ROLES)].sort().join(', ');
  const sameRoles = inUse(before.roles) === inUse(after.roles);
  const fields = (s: AdminSettings): [label: string, value: string][] => [
    ...LANGUAGES.map((l): [string, string] => [`"Who should get tested" (${l.english})`, s.who[l.code]?.trim() || 'Built-in text']),
    ['Intro point for men', point(s.introPoints.male)],
    ['Intro point for women', point(s.introPoints.female)],
    ['Asked to take the screening', roles(s.roles)],
  ];
  const old = fields(before);
  return fields(after)
    .map(([label, value], i) => ({ label, before: old[i][1], after: value }))
    .filter(row => row.before !== row.after && !(sameRoles && row.label === 'Asked to take the screening'));
}
