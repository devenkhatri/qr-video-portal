import { NextRequest, NextResponse } from 'next/server';
import { campFail, campReply, requireStaff, SOMEONE_ELSE } from '@/lib/campAuth';
import { saveFollowUpsAndList } from '@/lib/campPeople';
import { clientIp } from '@/lib/partnerApi/ip';

export const dynamic = 'force-dynamic';

/** Record exams, tests, opinion and outcome. Body: { as, followUps }; each gets its own result. */
export async function POST(req: NextRequest) {
  try {
    const actor = await requireStaff('super_admin', 'manager', 'camp_creator');
    if (actor instanceof NextResponse) return actor;
    const body = await req.json().catch(() => null);
    if (body?.as !== actor.id) return campReply(SOMEONE_ELSE, 409);
    return campReply(await saveFollowUpsAndList(actor, body.followUps, clientIp(req.headers)));
  } catch (error) {
    return campFail(error, 'follow-ups POST');
  }
}
