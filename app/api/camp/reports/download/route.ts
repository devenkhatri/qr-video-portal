import { NextRequest, NextResponse } from 'next/server';
import { campFail, campReply, requireStaff, SOMEONE_ELSE } from '@/lib/campAuth';
import { recordDownload } from '@/lib/campReportData';
import { clientIp } from '@/lib/partnerApi/ip';

export const dynamic = 'force-dynamic';

/** Record a download or print before the file is made. Body: { as, scope, kind: 'counts' | 'names' }. */
export async function POST(req: NextRequest) {
  try {
    const actor = await requireStaff('super_admin', 'manager', 'camp_creator');
    if (actor instanceof NextResponse) return actor;
    const body = await req.json().catch(() => null);
    if (body?.as !== actor.id) return campReply(SOMEONE_ELSE, 409);
    await recordDownload(actor, body.scope, body.kind, clientIp(req.headers));
    return campReply({ ok: true });
  } catch (error) {
    return campFail(error, 'reports download');
  }
}
