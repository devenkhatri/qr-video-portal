import { NextResponse } from 'next/server';
import { isAdminRequest } from '@/lib/adminAuth';
import { getSupabase } from '@/lib/supabase';
import { sendStatsSince } from '@/lib/whatsapp/sends';

export const dynamic = 'force-dynamic';

const DAYS = 7;

/** The figures at the top of the Sends tab: what went out in the last 7 days. */
export async function GET() {
  if (!(await isAdminRequest())) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  // Nothing can have been sent without it; `off` keeps that apart from zero sends
  if (!getSupabase()) return NextResponse.json({ off: true });
  try {
    const since = new Date(Date.now() - DAYS * 24 * 60 * 60 * 1000).toISOString();
    return NextResponse.json({ days: DAYS, ...(await sendStatsSince(since)) }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    console.error('[admin/whatsapp/sends/stats] Error:', error);
    return NextResponse.json({ error: 'Could not load the send figures. Check that Supabase is set up.' }, { status: 500 });
  }
}
