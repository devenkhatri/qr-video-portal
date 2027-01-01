import { NextRequest, NextResponse } from 'next/server';
import { isAdminRequest } from '@/lib/adminAuth';
import { listCampVisits } from '@/lib/campPeople';
import { getGuideIndex } from '@/lib/guide';
import { getStaff } from '@/lib/staffAuth';
import { buildUserRows, buildUsersCsv, loadAnalyticsData } from '@/lib/userAnalytics';

export const dynamic = 'force-dynamic';

/** GET /api/admin/users            -> directory rows (mobile numbers masked)
 *  GET /api/admin/users?format=csv -> full export for the admin (unmasked) */
export async function GET(req: NextRequest) {
  try {
    if (!(await isAdminRequest())) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    const [data, guide] = await Promise.all([loadAnalyticsData(), getGuideIndex()]);
    // Demo data has no camps, and no Sheet to read them from
    const visits = data.isDemo ? [] : await listCampVisits((await getStaff())!);

    if (req.nextUrl.searchParams.get('format') === 'csv') {
      const stamp = new Date().toISOString().slice(0, 10);
      return new NextResponse('\uFEFF' + buildUsersCsv(data, guide, visits), {
        headers: {
          'Content-Type': 'text/csv; charset=utf-8',
          'Content-Disposition': `attachment; filename="users-${stamp}.csv"`,
          'Cache-Control': 'no-store',
        },
      });
    }

    return NextResponse.json(
      { users: buildUserRows(data, guide, visits), isDemoData: data.isDemo },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (error) {
    console.error('[admin/users] Error:', error);
    return NextResponse.json({ error: 'Failed to load users' }, { status: 500 });
  }
}
