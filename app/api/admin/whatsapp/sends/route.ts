import { NextRequest, NextResponse } from 'next/server';
import { isAdminRequest } from '@/lib/adminAuth';
import { getSupabase } from '@/lib/supabase';
import { loadSendList } from '@/lib/whatsapp/sendList';
import type { SendStatus } from '@/lib/whatsapp/sends';

export const dynamic = 'force-dynamic';

const STATUS: Record<string, SendStatus> = { sent: 'sent', failed: 'failed', unknown: 'claimed' };

/** `?userType=&status=&page=`, newest first. */
export async function GET(req: NextRequest) {
  if (!(await isAdminRequest())) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  // Nothing can have been sent without it; `off` keeps that apart from an empty list
  if (!getSupabase()) return NextResponse.json({ rows: [], more: false, off: true });
  const query = req.nextUrl.searchParams;
  try {
    const list = await loadSendList({
      userType: query.get('userType') || undefined,
      status: STATUS[query.get('status') ?? ''],
      page: Math.max(0, Math.floor(Number(query.get('page')) || 0)),
    });
    return NextResponse.json(list, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    console.error('[admin/whatsapp/sends] Error:', error);
    return NextResponse.json({ error: 'Could not load the sends. Check that Supabase is set up.' }, { status: 500 });
  }
}
