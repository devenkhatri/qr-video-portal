import { NextRequest, NextResponse } from 'next/server';
import { getSupabase } from '@/lib/supabase';
import { handleContent } from '@/lib/whatsapp/chat';
import { handleInbound } from '@/lib/whatsapp/consent';
import { contentConfig, msg91Config, sameSecret } from '@/lib/whatsapp/messenger';
import { msg91Messenger, parseInbound } from '@/lib/whatsapp/msg91';

export const dynamic = 'force-dynamic';

/** Replies from readers, posted by MSG91. The secret is a custom header set on the MSG91 webhook. */
export async function POST(req: NextRequest) {
  const config = msg91Config();
  if (!config) return NextResponse.json({ error: 'WhatsApp is not configured' }, { status: 503 });
  if (!sameSecret(req.headers.get('x-webhook-secret') ?? '', config.webhookSecret)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  // Always 200 from here: MSG91 pauses a webhook that returns errors, and the reader can tap again
  try {
    const payload = await req.json();
    const message = parseInbound(payload, config.number);
    // One line per reply, for tracing a conversation. No phone numbers and no typed text, only its length
    const trace: Record<string, unknown> = {
      fields: payload && typeof payload === 'object' ? Object.keys(payload).sort() : typeof payload,
      parsed: Boolean(message),
    };
    if (message) {
      Object.assign(trace, { button: message.button, textLength: message.text.length });
      const messenger = msg91Messenger(config);
      const handled = await handleInbound(messenger, message);
      trace.consentHandled = handled;
      if (!handled && contentConfig() && getSupabase()) await handleContent(messenger, message);
    }
    console.log('[whatsapp] inbound', JSON.stringify(trace));
  } catch (error) {
    console.error('[whatsapp] Could not handle a reply:', error);
  }
  return NextResponse.json({ ok: true });
}
