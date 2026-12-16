/** The daily run: each due reader gets the next point of their type's plan (DRNT-37). Server only. */
import { deliver, optOutCheck } from './deliver';
import { loadLibrary } from './library';
import type { Messenger } from './messenger';
import { listReaders } from './readers';
import { isDue, istDate, nextPoint } from './schedule';
import { historyFor } from './sends';

/** `deadline` is epoch ms. Readers not reached by then stay due and are counted in `remaining`. */
export async function sendDue(
  m: Messenger,
  opts: { now?: Date; deadline?: number } = {}
): Promise<{ sent: number; failed: number; remaining: number }> {
  const now = opts.now ?? new Date();
  const [readers, library] = await Promise.all([listReaders(), loadLibrary()]);
  const isStopped = optOutCheck();
  const counts = { sent: 0, failed: 0, remaining: 0 };

  for (const [i, reader] of readers.entries()) {
    if (opts.deadline !== undefined && Date.now() >= opts.deadline) {
      counts.remaining = readers.length - i;
      break;
    }
    const items = library.itemsFor(reader.userType, reader.lang);
    if (!items.length || (await isStopped(reader.mobile))) continue;

    const { sent, lastScheduled } = await historyFor(reader.mobile);
    if (!isDue(lastScheduled, library.frequencyFor(reader.userType), istDate(now))) continue;
    const item = items.find(x => x.pointId === nextPoint(items.map(y => y.pointId), sent));
    if (!item) continue;

    const result = await deliver(m, reader, item, 'scheduled', now);
    if (result !== 'skipped') counts[result] += 1;
  }
  return counts;
}
