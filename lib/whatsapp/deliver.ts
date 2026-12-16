/** One point to one reader, recorded around the send. Used by the daily run and by Send now. Server only. */
import type { Item } from './library';
import type { Messenger } from './messenger';
import type { Reader } from './readers';
import { istDate } from './schedule';
import { claimSend, finishSend, type SendKind } from './sends';
import { listOptOuts } from './store';

const OPT_OUT_AGE_MS = 30_000;

/** A STOP can arrive during a long run, so the stop list is read again once it is 30 seconds old. */
export function optOutCheck(): (mobile: string) => Promise<boolean> {
  let stopped = new Set<string>();
  let readAt = 0;
  return async mobile => {
    if (Date.now() - readAt > OPT_OUT_AGE_MS) {
      stopped = await listOptOuts();
      readAt = Date.now();
    }
    return stopped.has(mobile);
  };
}

/**
 * Claims the send before it goes out, so a second run cannot repeat it. A failed send is recorded and never
 * retried. 'skipped' means it was already claimed. A database failure throws.
 */
export async function deliver(
  m: Messenger,
  reader: Reader,
  item: Item,
  kind: Extract<SendKind, 'scheduled' | 'broadcast'>,
  now: Date
): Promise<'sent' | 'failed' | 'skipped'> {
  const id = await claimSend({
    mobile: reader.mobile, userId: reader.userId, userType: reader.userType, pointId: item.pointId, kind, sendDate: istDate(now),
  });
  if (id === null) return 'skipped';
  try {
    await m.sendUpdate(reader.mobile, reader.lang, item.heading, item.path);
  } catch (error) {
    console.error('[whatsapp] Could not send a content message:', error);
    await finishSend(id, 'failed');
    return 'failed';
  }
  await finishSend(id, 'sent');
  return 'sent';
}
