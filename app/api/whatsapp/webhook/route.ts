import { timingSafeEqual } from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { handleInbound } from '@/lib/whatsapp/consent';
import { msg91Config } from '@/lib/whatsapp/messenger';
import { msg91Messenger, parseInbound } from '@/lib/whatsapp/msg91';

export const dynamic = 'force-dynamic';

function sameSecret(given: string, expected: string) {
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

/** Replies from readers, posted by MSG91. The secret is a custom header set on the MSG91 webhook. */
export async function POST(req: NextRequest) {
  const config = msg91Config();
  if (!config) return NextResponse.json({ error: 'WhatsApp is not configured' }, { status: 503 });
  if (!sameSecret(req.headers.get('x-webhook-secret') ?? '', config.webhookSecret)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  // Always 200 from here: MSG91 pauses a webhook that returns errors, and the reader can tap again
  try {
    const message = parseInbound(await req.json(), config.number);
    if (message) await handleInbound(msg91Messenger(config), message);
  } catch (error) {
    console.error('[whatsapp] Could not handle a reply:', error);
  }
  return NextResponse.json({ ok: true });
}
