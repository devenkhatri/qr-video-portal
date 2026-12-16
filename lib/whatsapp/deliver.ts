/** One point to one reader, recorded around the send. Used by the daily run and by Send now. Server only. */
import type { Item } from './library';
import type { Messenger } from './messenger';
import type { Reader } from './readers';
import { istDate } from './schedule';
import { claimSend, finishSend, hasStopped, type SendKind } from './sends';

/**
 * Checks for a STOP, then claims the send before it goes out, so a second run cannot repeat it. A failed send
 * is recorded and never retried. A database failure throws.
 */
export async function deliver(
  m: Messenger,
  reader: Reader,
  item: Item,
  kind: Extract<SendKind, 'scheduled' | 'broadcast'>,
  now: Date
): Promise<'sent' | 'failed' | 'skipped' | 'stopped'> {
  if (await hasStopped(reader.mobile)) return 'stopped';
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
