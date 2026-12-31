import { NextRequest, NextResponse } from 'next/server';
import { getIronSession } from 'iron-session';
import { cookies } from 'next/headers';
import { clientIp } from '@/lib/partnerApi/ip';
import { sessionOptions, type SessionData } from '@/lib/session';
import { LoginError, verifyCode } from '@/lib/staffLogin';

export const dynamic = 'force-dynamic';

/** Check the emailed code and start the session. Body: { email, code } */
export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => null);
    const { id, email } = await verifyCode(body?.email, body?.code, clientIp(req.headers));

    const session = await getIronSession<SessionData>(await cookies(), sessionOptions);
    const now = Date.now();
    session.staff = { id, email, signedInAt: now, lastSeenAt: now };
    delete session.isAdmin; // the account now decides what this browser may do
    await session.save();

    return NextResponse.json({ success: true });
  } catch (error) {
    if (error instanceof LoginError) return NextResponse.json({ error: error.message }, { status: error.status });
    console.error('[admin/login/verify] Error:', error);
    return NextResponse.json({ error: 'Something went wrong. Please try again.' }, { status: 500 });
  }
}
