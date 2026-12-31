import { NextResponse } from 'next/server';
import { getIronSession } from 'iron-session';
import { sessionOptions, SessionData } from '@/lib/session';
import { cookies } from 'next/headers';
import { getStaff } from '@/lib/staffAuth';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    // The dashboard polls this, so it must not reset the idle clock
    return NextResponse.json({ isAdmin: (await getStaff({ touch: false })) !== null });
  } catch (error) {
    console.error('[admin/login GET] Error:', error);
    return NextResponse.json({ isAdmin: false });
  }
}

export async function DELETE() {
  const cookieStore = await cookies();
  const session = await getIronSession<SessionData>(cookieStore, sessionOptions);
  session.destroy();
  return NextResponse.json({ success: true });
}
