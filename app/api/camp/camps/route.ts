import { NextRequest, NextResponse } from 'next/server';
import { campFail, campReply, requireStaff } from '@/lib/campAuth';
import { listCamps, saveCamps } from '@/lib/camps';
import { clientIp } from '@/lib/partnerApi/ip';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const actor = await requireStaff('super_admin', 'manager', 'camp_creator');
    if (actor instanceof NextResponse) return actor;
    return campReply({ camps: await listCamps(actor) });
  } catch (error) {
    return campFail(error, 'camps GET');
  }
}

/** Create or correct camps. Body: { camps: CampFields[] }; each gets its own result. */
export async function POST(req: NextRequest) {
  try {
    const actor = await requireStaff('super_admin', 'manager', 'camp_creator');
    if (actor instanceof NextResponse) return actor;
    const body = await req.json().catch(() => null);
    return campReply({ results: await saveCamps(actor, body?.camps, clientIp(req.headers)) });
  } catch (error) {
    return campFail(error, 'camps POST');
  }
}
