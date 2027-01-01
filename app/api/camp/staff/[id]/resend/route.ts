import { NextRequest, NextResponse } from 'next/server';
import { campFail, campReply, requireStaff } from '@/lib/campAuth';
import { clientIp } from '@/lib/partnerApi/ip';
import { resendInvite } from '@/lib/staffManage';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  try {
    const actor = await requireStaff('super_admin', 'district_admin');
    if (actor instanceof NextResponse) return actor;
    await resendInvite(actor, params.id, clientIp(req.headers));
    return campReply({ ok: true });
  } catch (error) {
    return campFail(error, 'staff resend');
  }
}
