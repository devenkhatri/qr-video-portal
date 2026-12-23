/** What the admin is shown before a screening question is saved. Safe to use in the browser. */
import { LANGUAGES } from './languages';
import type { QuestionInput } from '@/types/screeningAdmin';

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
