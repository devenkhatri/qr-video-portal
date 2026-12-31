import { NextRequest, NextResponse } from 'next/server';
import { isAdminRequest } from '@/lib/adminAuth';
import { logAdminAudit } from '@/lib/apiLog';
import { clientIp } from '@/lib/partnerApi/ip';
import { getSupabase } from '@/lib/supabase';
import { broadcast, BroadcastError, broadcastChoices } from '@/lib/whatsapp/broadcast';
import { contentConfig } from '@/lib/whatsapp/messenger';
import { msg91Messenger } from '@/lib/whatsapp/msg91';

export const dynamic = 'force-dynamic';
export const maxDuration = 300;

// Stops early enough to answer before the function is cut off
const RUN_MS = 240_000;

const unauthorized = () => NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

function fail(error: unknown, where: string) {
  if (error instanceof BroadcastError) return NextResponse.json({ error: error.message }, { status: error.status });
  console.error(`[admin/whatsapp/broadcast] ${where}:`, error);
  return NextResponse.json({ error: 'Something went wrong. Check the Sends list before trying again.' }, { status: 500 });
}

export async function GET() {
  if (!(await isAdminRequest())) return unauthorized();
  try {
    const on = Boolean(contentConfig() && getSupabase());
    return NextResponse.json({ on, types: await broadcastChoices() }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    return fail(error, 'GET');
  }
}

/** Body: { userType, pointId } */
export async function POST(req: NextRequest) {
  if (!(await isAdminRequest())) return unauthorized();
  const config = contentConfig();
  if (!config || !getSupabase()) return NextResponse.json({ error: 'WhatsApp content is not set up yet.' }, { status: 503 });
  try {
    const { userType, pointId } = await req.json();
    const counts = await broadcast(msg91Messenger(config), String(userType), String(pointId), { deadline: Date.now() + RUN_MS });
    console.log('[whatsapp] Send now:', userType, pointId, counts);
    // Counts only: reader numbers stay out of the audit log
    await logAdminAudit({
      action: 'whatsapp.broadcast',
      targetType: 'whatsapp',
      targetId: String(pointId),
      details: { userType: String(userType), ...counts },
      ip: clientIp(req.headers),
    });
    return NextResponse.json(counts);
  } catch (error) {
    return fail(error, 'POST');
  }
}
