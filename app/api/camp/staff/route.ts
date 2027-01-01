import { NextRequest, NextResponse } from 'next/server';
import { campFail, campReply, requireStaff } from '@/lib/campAuth';
import { clientIp } from '@/lib/partnerApi/ip';
import { inviteStaff, listStaff } from '@/lib/staffManage';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const actor = await requireStaff('super_admin', 'district_admin');
    if (actor instanceof NextResponse) return actor;
    return campReply(await listStaff(actor));
  } catch (error) {
    return campFail(error, 'staff GET');
  }
}

/** Invite someone. Body: { email, fullName, mobile?, role, district? } */
export async function POST(req: NextRequest) {
  try {
    const actor = await requireStaff('super_admin', 'district_admin');
    if (actor instanceof NextResponse) return actor;
    const body = await req.json().catch(() => null);
    return campReply({ staff: await inviteStaff(actor, body, clientIp(req.headers)) });
  } catch (error) {
    return campFail(error, 'staff POST');
  }
}
