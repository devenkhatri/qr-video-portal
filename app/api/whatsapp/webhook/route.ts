import { NextRequest, NextResponse } from 'next/server';
import { getSupabase } from '@/lib/supabase';
import { handleContent } from '@/lib/whatsapp/chat';
import { handleInbound } from '@/lib/whatsapp/consent';
import { contentConfig, msg91Config, sameSecret, type Inbound } from '@/lib/whatsapp/messenger';
import { msg91Messenger, parseInbound } from '@/lib/whatsapp/msg91';
import { commandOf, REPLIES } from '@/lib/whatsapp/text';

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
      const reply = async () => {
        const handled = await handleInbound(messenger, message);
        trace.consentHandled = handled;
        if (!handled && contentConfig() && getSupabase()) await handleContent(messenger, message);
      };
      await replyWithRetry(messenger, message, reply);
    }
    console.log('[whatsapp] inbound', JSON.stringify(trace));
  } catch (error) {
    console.error('[whatsapp] Could not handle a reply:', error);
  }
  return NextResponse.json({ ok: true });
}

// Google sometimes refuses a sign-in token for a moment. It fails before anything is changed or sent, so trying again is safe
const isTokenError = (error: unknown) => /invalid_grant/i.test(error instanceof Error ? error.message : String(error));

/**
 * Handles a reply, once more after a token error, and says so when it still fails. A STOP or START that
 * failed may not have been recorded, so the reader is asked to send it again rather than left guessing.
 */
async function replyWithRetry(messenger: ReturnType<typeof msg91Messenger>, message: Inbound, reply: () => Promise<void>) {
  try {
    try {
      await reply();
    } catch (error) {
      if (!isTokenError(error)) throw error;
      await reply();
    }
  } catch (error) {
    console.error('[whatsapp] Could not handle a reply:', error);
    const command = commandOf(message);
    const apology = command === 'stop' ? REPLIES.stopFailed : command === 'start' ? REPLIES.startFailed : REPLIES.tryAgain;
    await messenger.sendText(message.from, apology).catch(e => console.error('[whatsapp] Could not send the apology:', e));
  }
}
