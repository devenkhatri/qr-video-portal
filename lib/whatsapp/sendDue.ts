/** The daily run: each due reader gets the next point of their type's plan (DRNT-37). Server only. */
import { deliver, optOutCheck } from './deliver';
import { loadLibrary } from './library';
import type { Messenger } from './messenger';
import { listReaders } from './readers';
import { isDue, istDate, nextPoint } from './schedule';
import { historyFor, lastScheduledSince } from './sends';

const LONGEST_INTERVAL_MS = 32 * 24 * 60 * 60 * 1000;

/** `deadline` is epoch ms. Readers not reached by then stay due and are counted in `remaining`. */
export async function sendDue(
  m: Messenger,
  opts: { now?: Date; deadline?: number } = {}
): Promise<{ sent: number; failed: number; remaining: number }> {
  const now = opts.now ?? new Date();
  const today = istDate(now);
  const [readers, library, recent] = await Promise.all([
    listReaders(),
    loadLibrary(),
    // Anything older than the longest interval is due whatever its date
    lastScheduledSince(istDate(new Date(now.getTime() - LONGEST_INTERVAL_MS))),
  ]);
  // The longest waiting go first, so a run that hits its deadline does not leave the same readers out again
  const due = readers
    .map(reader => ({ reader, items: library.itemsFor(reader.userType, reader.lang), last: recent.get(reader.mobile) ?? '' }))
    .filter(d => d.items.length && isDue(d.last || null, library.frequencyFor(d.reader.userType), today))
    .sort((a, b) => a.last.localeCompare(b.last));
  const isStopped = optOutCheck();
  const counts = { sent: 0, failed: 0, remaining: 0 };

  for (const [i, { reader, items }] of due.entries()) {
    if (opts.deadline !== undefined && Date.now() >= opts.deadline) {
      counts.remaining = due.length - i;
      break;
    }
    const { sent, lastScheduled } = await historyFor(reader.mobile);
    // Read again: another run may have sent since the list above was made
    if (!isDue(lastScheduled, library.frequencyFor(reader.userType), today)) continue;
    const item = items.find(x => x.pointId === nextPoint(items.map(y => y.pointId), sent));
    if (!item) continue;

    const result = await deliver(m, reader, item, 'scheduled', now, isStopped);
    if (result === 'sent' || result === 'failed') counts[result] += 1;
  }
  return counts;
}
