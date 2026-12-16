/** "Send now" in Admin: one chosen point to every reader of a user type (DRNT-37). Server only. */
import { isDemoMode } from '../guideAdmin';
import { USER_TYPES } from '../registrationStrings';
import { deliver, optOutCheck } from './deliver';
import { loadLibrary } from './library';
import type { Messenger } from './messenger';
import type { UserType } from './plan';
import { listReaders } from './readers';

export class BroadcastError extends Error {
  constructor(message: string, public status = 400) {
    super(message);
  }
}

export interface BroadcastChoices {
  userType: UserType;
  readers: number;
  points: { id: string; heading: string }[];
}

/** For the Admin screen: each type's reader count and plan. */
export async function broadcastChoices(): Promise<BroadcastChoices[]> {
  if (isDemoMode()) return [];
  const [readers, library] = await Promise.all([listReaders(), loadLibrary()]);
  return USER_TYPES.map(userType => ({
    userType,
    readers: readers.filter(r => r.userType === userType).length,
    points: library.itemsFor(userType, 'en').map(i => ({ id: i.pointId, heading: i.heading })),
  }));
}

/**
 * A reader gets a given point this way at most once a day, so pressing again only reaches those not yet
 * tried. `deadline` is epoch ms; readers not reached by then are counted in `remaining`.
 */
export async function broadcast(
  m: Messenger,
  userType: string,
  pointId: string,
  opts: { now?: Date; deadline?: number } = {}
): Promise<{ sent: number; failed: number; skipped: number; remaining: number }> {
  if (!USER_TYPES.includes(userType as UserType)) throw new BroadcastError('Unknown user type.');
  const now = opts.now ?? new Date();
  const [allReaders, library] = await Promise.all([listReaders(), loadLibrary()]);
  if (!library.itemsFor(userType as UserType, 'en').some(i => i.pointId === pointId)) {
    throw new BroadcastError('That point is not in this type’s plan. Refresh and try again.');
  }

  const readers = allReaders.filter(r => r.userType === userType);
  const isStopped = optOutCheck();
  const counts = { sent: 0, failed: 0, skipped: 0, remaining: 0 };
  for (const [i, reader] of readers.entries()) {
    if (opts.deadline !== undefined && Date.now() >= opts.deadline) {
      counts.remaining = readers.length - i;
      break;
    }
    const item = library.itemsFor(reader.userType, reader.lang).find(x => x.pointId === pointId)!;
    const result = await deliver(m, reader, item, 'broadcast', now, isStopped);
    if (result !== 'stopped') counts[result] += 1;
  }
  return counts;
}
