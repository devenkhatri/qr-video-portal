import { NextRequest, NextResponse } from 'next/server';
import { isAdminRequest } from '@/lib/adminAuth';
import { isDemoMode } from '@/lib/guideAdmin';
import { loadConsentList, type ConsentDetail, type ConsentSummary } from '@/lib/whatsapp/consentList';

export const dynamic = 'force-dynamic';

const summary = ({ userId, name, userType, maskedMobile, status, acceptedAt }: ConsentDetail): ConsentSummary => ({
  userId, name, userType, maskedMobile, status, acceptedAt,
});

/** Everyone's consent status; `?userId=` adds the numbers and consent text for that one user. */
export async function GET(req: NextRequest) {
  if (!(await isAdminRequest())) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  try {
    const all = await loadConsentList();
    const userId = req.nextUrl.searchParams.get('userId');
    const headers = { 'Cache-Control': 'no-store' };
    if (userId === null) return NextResponse.json({ users: all.map(summary), isDemoData: isDemoMode() }, { headers });
    const user = all.find(u => u.userId === userId);
    if (!user) return NextResponse.json({ error: 'User not found' }, { status: 404 });
    return NextResponse.json({ user }, { headers });
  } catch (error) {
    console.error('[admin/whatsapp/consents] Error:', error);
    return NextResponse.json({ error: 'Failed to load consents.' }, { status: 500 });
  }
}
