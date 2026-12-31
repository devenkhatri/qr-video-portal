import { NextRequest, NextResponse } from 'next/server';
import { isAdminRequest } from '@/lib/adminAuth';
import { logAdminAudit } from '@/lib/apiLog';
import { clientIp } from '@/lib/partnerApi/ip';
import { isDemoMode } from '@/lib/guideAdmin';
import { loadPlanScreen, PlanError, savePlan } from '@/lib/whatsapp/plan';

export const dynamic = 'force-dynamic';

const unauthorized = () => NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

function fail(error: unknown, where: string) {
  if (error instanceof PlanError) return NextResponse.json({ error: error.message }, { status: error.status });
  console.error(`[admin/whatsapp/plan] ${where}:`, error);
  return NextResponse.json({ error: 'Something went wrong while talking to Google Sheets.' }, { status: 500 });
}

export async function GET() {
  if (!(await isAdminRequest())) return unauthorized();
  try {
    return NextResponse.json(
      { ...(await loadPlanScreen()), isDemoData: isDemoMode() },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (error) {
    return fail(error, 'GET');
  }
}

/** Body: { userType, frequency, pointIds } */
export async function PUT(req: NextRequest) {
  if (!(await isAdminRequest())) return unauthorized();
  try {
    const body = await req.json();
    const plan = await savePlan(body);
    await logAdminAudit({
      action: 'whatsapp_plan.update',
      targetType: 'whatsapp_plan',
      targetId: String(body.userType),
      details: { ...plan },
      ip: clientIp(req.headers),
    });
    return NextResponse.json({ success: true, plan });
  } catch (error) {
    return fail(error, 'PUT');
  }
}
