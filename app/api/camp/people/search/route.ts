import { NextRequest, NextResponse } from 'next/server';
import { campFail, campReply, requireStaff, SOMEONE_ELSE } from '@/lib/campAuth';
import { searchPeople } from '@/lib/campPeople';

export const dynamic = 'force-dynamic';

/** Find people by part of a name or mobile. Posted, so that neither is in an address. Body: { as, q }. */
export async function POST(req: NextRequest) {
  try {
    const actor = await requireStaff('super_admin', 'manager', 'camp_creator');
    if (actor instanceof NextResponse) return actor;
    const body = await req.json().catch(() => null);
    if (body?.as !== actor.id) return campReply(SOMEONE_ELSE, 409);
    return campReply({ people: await searchPeople(actor, body.q) });
  } catch (error) {
    return campFail(error, 'people search');
  }
}
