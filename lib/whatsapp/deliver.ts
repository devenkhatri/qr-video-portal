/** One point to one reader, recorded around the send. Used by the daily run and by Send now. Server only. */
import type { Item } from './library';
import type { Messenger } from './messenger';
import type { Reader } from './readers';
import { istDate } from './schedule';
import { claimSend, finishSend, hasStopped, type SendKind } from './sends';
import { listOptOuts } from './store';

const OPT_OUT_AGE_MS = 30_000;

/**
 * The Sheet's stop list, read again once it is 30 seconds old. It backs up the per-send check in case a STOP
 * could not be copied to Supabase, and picks up numbers added to the tab by hand.
 */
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
 * Checks for a STOP, then claims the send before it goes out, so a second run cannot repeat it. A failed send
 * is recorded and never retried. A database failure throws.
 */
export async function deliver(
  m: Messenger,
  reader: Reader,
  item: Item,
  kind: Extract<SendKind, 'scheduled' | 'broadcast'>,
  now: Date,
  onStopList: (mobile: string) => Promise<boolean>
): Promise<'sent' | 'failed' | 'skipped' | 'stopped'> {
  if ((await hasStopped(reader.mobile)) || (await onStopList(reader.mobile))) return 'stopped';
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
