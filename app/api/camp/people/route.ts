import { NextRequest, NextResponse } from 'next/server';
import { campFail, campReply, requireStaff, SOMEONE_ELSE } from '@/lib/campAuth';
import { getPerson, listCampPeople, listOwnPeople, savePeopleAndList } from '@/lib/campPeople';
import { clientIp } from '@/lib/partnerApi/ip';

export const dynamic = 'force-dynamic';

/**
 * The people this device keeps. With `id`, one person including their answers, to correct them; with
 * `camp`, the people of one camp, which the device shows but does not keep.
 */
export async function GET(req: NextRequest) {
  try {
    const actor = await requireStaff('super_admin', 'manager', 'camp_creator');
    if (actor instanceof NextResponse) return actor;
    const query = req.nextUrl.searchParams;
    if (query.get('as') !== actor.id) return campReply(SOMEONE_ELSE, 409);
    const id = query.get('id');
    if (id) return campReply({ person: await getPerson(actor, id) });
    const camp = query.get('camp');
    return campReply({ people: camp ? await listCampPeople(actor, camp) : await listOwnPeople(actor) });
  } catch (error) {
    return campFail(error, 'people GET');
  }
}

/** Create or correct people. Body: { as, people }; each gets its own result. */
export async function POST(req: NextRequest) {
  try {
    const actor = await requireStaff('super_admin', 'manager', 'camp_creator');
    if (actor instanceof NextResponse) return actor;
    const body = await req.json().catch(() => null);
    if (body?.as !== actor.id) return campReply(SOMEONE_ELSE, 409);
    return campReply(await savePeopleAndList(actor, body.people, clientIp(req.headers)));
  } catch (error) {
    return campFail(error, 'people POST');
  }
}
