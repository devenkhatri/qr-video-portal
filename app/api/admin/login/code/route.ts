import { NextRequest, NextResponse } from 'next/server';
import { clientIp } from '@/lib/partnerApi/ip';
import { LoginError, sendCode } from '@/lib/staffLogin';

export const dynamic = 'force-dynamic';

/** Email a sign-in code. Body: { email } */
export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => null);
    await sendCode(body?.email, clientIp(req.headers));
    return NextResponse.json({ ok: true });
  } catch (error) {
    if (error instanceof LoginError) return NextResponse.json({ error: error.message }, { status: error.status });
    console.error('[admin/login/code] Error:', error);
    return NextResponse.json({ error: 'Something went wrong. Please try again.' }, { status: 500 });
  }
}
