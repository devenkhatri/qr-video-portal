/** The rules for WhatsApp content (DRNT-37): when a reader is due, what comes next, list pages. No server imports. */
import type { Frequency } from './planKeys';

export interface SentPoint {
  pointId: string;
  /** ISO time */
  at: string;
}

const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

/** The calendar day (YYYY-MM-DD) in India. */
export const istDate = (now: Date): string => new Date(now.getTime() + IST_OFFSET_MS).toISOString().slice(0, 10);

/** The same day next month, or that month's last day when it is shorter. */
function monthAfter(date: string): string {
  const [y, m, d] = date.split('-').map(Number);
  const lastDay = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  return new Date(Date.UTC(y, m, Math.min(d, lastDay))).toISOString().slice(0, 10);
}

/** `lastDate` is the last scheduled send; both dates are India dates. */
export function isDue(lastDate: string | null, frequency: Frequency, today: string): boolean {
  if (!lastDate) return true;
  if (frequency === 'monthly') return today >= monthAfter(lastDate);
  const days = (Date.parse(today) - Date.parse(lastDate)) / DAY_MS;
  return days >= (frequency === 'weekly' ? 7 : 14);
}

/**
 * The point to send a reader next, or null when there is none.
 *
 * planIds: the point ids of the reader's plan, in the admin's send order.
 * history: every send to this reader, in no particular order. A point can appear more than once.
 * skip:    a point to leave out, because the reader has just chosen it.
 *
 * Rules (from the design): the first point in plan order that has never been sent; once all have
 * been sent, the plan repeats, so the one whose LATEST send is oldest comes next.
 */
export function nextPoint(planIds: string[], history: SentPoint[], skip?: string): string | null {
  const offered = planIds.filter(id => id !== skip);
  const lastSent = new Map<string, string>();
  for (const s of history) {
    if (s.at > (lastSent.get(s.pointId) ?? '')) lastSent.set(s.pointId, s.at);
  }
  const unsent = offered.find(id => !lastSent.has(id));
  if (unsent) return unsent;
  // The sort is stable, so points sent at the same moment stay in plan order
  return offered.sort((a, b) => lastSent.get(a)!.localeCompare(lastSent.get(b)!))[0] ?? null;
}

/** WhatsApp lists hold 10 rows: past that, 9 are shown with a "More" row. */
export const PAGE = 9;

export function listPage<T>(items: T[], page: number): { rows: T[]; more: boolean } {
  if (items.length <= PAGE + 1) return { rows: items, more: false };
  const rows = items.slice(page * PAGE, (page + 1) * PAGE);
  return { rows, more: items.length > (page + 1) * PAGE };
}
