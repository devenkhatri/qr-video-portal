import { NextRequest, NextResponse } from 'next/server';
import { campFail, campReply, requireStaff, SOMEONE_ELSE } from '@/lib/campAuth';
import { reportData } from '@/lib/campReportData';

export const dynamic = 'force-dynamic';

/** What a report is made from. Body: { as, scope: { campId } or { district, from, to } }. */
export async function POST(req: NextRequest) {
  try {
    const actor = await requireStaff('super_admin', 'manager', 'camp_creator');
    if (actor instanceof NextResponse) return actor;
    const body = await req.json().catch(() => null);
    if (body?.as !== actor.id) return campReply(SOMEONE_ELSE, 409);
    return campReply(await reportData(actor, body.scope));
  } catch (error) {
    return campFail(error, 'reports');
  }
}
