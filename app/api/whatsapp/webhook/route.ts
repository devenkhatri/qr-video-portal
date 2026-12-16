import { timingSafeEqual } from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { getSupabase } from '@/lib/supabase';
import { handleContent } from '@/lib/whatsapp/chat';
import { handleInbound } from '@/lib/whatsapp/consent';
import { contentConfig, msg91Config } from '@/lib/whatsapp/messenger';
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
    if (message) {
      const messenger = msg91Messenger(config);
      const handled = await handleInbound(messenger, message);
      if (!handled && contentConfig() && getSupabase()) await handleContent(messenger, message);
    }
  } catch (error) {
    console.error('[whatsapp] Could not handle a reply:', error);
  }
  return NextResponse.json({ ok: true });
}
