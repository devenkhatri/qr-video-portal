import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { getIronSession } from 'iron-session';
import { campFail, campReply, requireStaff } from '@/lib/campAuth';
import { sessionOptions, type SessionData } from '@/lib/session';

export const dynamic = 'force-dynamic';

/** Who is signed in, and how long ago: the device counts its 72 offline hours from that sign-in. */
export async function GET() {
  try {
    const actor = await requireStaff('super_admin', 'manager', 'camp_creator');
    if (actor instanceof NextResponse) return actor;
    const { staff } = await getIronSession<SessionData>(await cookies(), sessionOptions);
    // An age rather than a time, so a wrong device clock does not matter
    return campReply({ ...actor, signedInMsAgo: Date.now() - staff!.signedInAt });
  } catch (error) {
    return campFail(error, 'me GET');
  }
}
