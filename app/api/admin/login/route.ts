import { NextRequest, NextResponse } from 'next/server';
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

export async function POST(req: NextRequest) {
  try {
    const { password } = await req.json();

    if (!password) {
      return NextResponse.json({ error: 'Password required' }, { status: 400 });
    }

    if (password !== process.env.ADMIN_PASSWORD) {
      return NextResponse.json({ error: 'Invalid password' }, { status: 401 });
    }

    const cookieStore = await cookies();
    const session = await getIronSession<SessionData>(cookieStore, sessionOptions);
    session.isAdmin = true;
    delete session.staff; // an earlier account sign-in must not decide what the password may do
    await session.save();

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('[admin/login] Error:', error);
    return NextResponse.json({ error: 'Login failed' }, { status: 500 });
  }
}

export async function DELETE() {
  const cookieStore = await cookies();
  const session = await getIronSession<SessionData>(cookieStore, sessionOptions);
  session.destroy();
  return NextResponse.json({ success: true });
}
