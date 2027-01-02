import { NextRequest, NextResponse } from 'next/server';
import { campFail, campReply, requireStaff, SOMEONE_ELSE } from '@/lib/campAuth';
import { assignable, assignCamp } from '@/lib/camps';
import { clientIp } from '@/lib/partnerApi/ip';

export const dynamic = 'force-dynamic';

/** Who a camp (`camp`) can be given to, and who has it. */
export async function GET(req: NextRequest) {
  try {
    const actor = await requireStaff('super_admin', 'manager');
    if (actor instanceof NextResponse) return actor;
    const query = req.nextUrl.searchParams;
    if (query.get('as') !== actor.id) return campReply(SOMEONE_ELSE, 409);
    return campReply(await assignable(actor, query.get('camp')));
  } catch (error) {
    return campFail(error, 'camps assign GET');
  }
}

/** Body: { as, campId, creators, was } — the whole list of staff ids, and the one it was changed from. */
export async function POST(req: NextRequest) {
  try {
    const actor = await requireStaff('super_admin', 'manager');
    if (actor instanceof NextResponse) return actor;
    const body = await req.json().catch(() => null);
    if (body?.as !== actor.id) return campReply(SOMEONE_ELSE, 409);
    return campReply({ assigned: await assignCamp(actor, body.campId, body.creators, clientIp(req.headers), body.was ?? null) });
  } catch (error) {
    return campFail(error, 'camps assign POST');
  }
}
