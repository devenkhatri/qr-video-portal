import { NextRequest, NextResponse } from 'next/server';
import { campFail, campReply, requireStaff, SOMEONE_ELSE } from '@/lib/campAuth';
import { listCamps, saveCampsAndList } from '@/lib/camps';
import { clientIp } from '@/lib/partnerApi/ip';

export const dynamic = 'force-dynamic';

// `as` is who the device thinks is signed in: the session may have changed in another tab
export async function GET(req: NextRequest) {
  try {
    const actor = await requireStaff('super_admin', 'manager', 'camp_creator');
    if (actor instanceof NextResponse) return actor;
    if (req.nextUrl.searchParams.get('as') !== actor.id) return campReply(SOMEONE_ELSE, 409);
    return campReply({ camps: await listCamps(actor) });
  } catch (error) {
    return campFail(error, 'camps GET');
  }
}

/** Create or correct camps. Body: { as, camps: CampFields[] }; each gets its own result. */
export async function POST(req: NextRequest) {
  try {
    const actor = await requireStaff('super_admin', 'manager', 'camp_creator');
    if (actor instanceof NextResponse) return actor;
    const body = await req.json().catch(() => null);
    if (body?.as !== actor.id) return campReply(SOMEONE_ELSE, 409);
    return campReply(await saveCampsAndList(actor, body.camps, clientIp(req.headers)));
  } catch (error) {
    return campFail(error, 'camps POST');
  }
}
