import { NextRequest, NextResponse } from 'next/server';
import { campFail, campReply, requireStaff } from '@/lib/campAuth';
import { clientIp } from '@/lib/partnerApi/ip';
import { updateStaff } from '@/lib/staffManage';

export const dynamic = 'force-dynamic';

/** Change a staff account. Body: any of { fullName, mobile, role, district, disabled } */
export async function PATCH(req: NextRequest, { params }: { params: { id: string } }) {
  try {
    const actor = await requireStaff('super_admin', 'district_admin');
    if (actor instanceof NextResponse) return actor;
    const body = await req.json().catch(() => null);
    return campReply({ staff: await updateStaff(actor, params.id, body, clientIp(req.headers)) });
  } catch (error) {
    return campFail(error, 'staff PATCH');
  }
}
