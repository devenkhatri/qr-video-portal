/** The WhatsApp content plan's choices (DRNT-36). No server imports, so the Admin screen can use it too. */

export const FREQUENCIES = ['weekly', 'fortnightly', 'monthly'] as const;
export type Frequency = (typeof FREQUENCIES)[number];

/** What one user type receives: how often, and which points in send order. */
export interface Plan {
  frequency: Frequency;
  pointIds: string[];
}

/** A newly ticked point goes to the end of the send order. */
export const togglePoint = (ids: string[], id: string): string[] =>
  ids.includes(id) ? ids.filter(x => x !== id) : [...ids, id];

export function movePoint(ids: string[], id: string, by: -1 | 1): string[] {
  const from = ids.indexOf(id);
  const to = from + by;
  if (from < 0 || to < 0 || to >= ids.length) return ids;
  const next = [...ids];
  [next[from], next[to]] = [next[to], next[from]];
  return next;
}
