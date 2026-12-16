import { NextRequest, NextResponse } from 'next/server';
import { getSupabase } from '@/lib/supabase';
import { contentConfig, sameSecret } from '@/lib/whatsapp/messenger';
import { msg91Messenger } from '@/lib/whatsapp/msg91';
import { sendDue } from '@/lib/whatsapp/sendDue';

export const dynamic = 'force-dynamic';
export const maxDuration = 300;

// Stops early enough to answer before the function is cut off
const RUN_MS = 240_000;

/** Called once a day by the schedule in vercel.json; any scheduler can call it with the same header. */
async function run(req: NextRequest) {
  const config = contentConfig();
  if (!config || !getSupabase()) return NextResponse.json({ error: 'WhatsApp content is not configured' }, { status: 503 });
  if (!sameSecret(req.headers.get('authorization') ?? '', `Bearer ${config.cronSecret}`)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  try {
    const counts = await sendDue(msg91Messenger(config), { deadline: Date.now() + RUN_MS });
    console.log('[whatsapp] Daily run:', counts);
    return NextResponse.json(counts);
  } catch (error) {
    console.error('[whatsapp] The daily run failed:', error);
    return NextResponse.json({ error: 'The run failed' }, { status: 500 });
  }
}

export const GET = run;
export const POST = run;
