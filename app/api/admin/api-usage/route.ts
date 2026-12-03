import { NextRequest, NextResponse } from 'next/server';
import { getRecentCalls, getUsageSummary, pruneOldLogsDaily } from '@/lib/apiLog';
import { adminFail, NO_STORE, requireAdmin } from '@/lib/partnerApi/adminHttp';
import { getActiveAlerts } from '@/lib/partnerApi/alerts';
import { PartnerError } from '@/lib/partnerApi/partners';

export const dynamic = 'force-dynamic';

const RANGES: Record<string, number> = { '24h': 1, '7d': 7, '30d': 30, '90d': 90 };

/** ?range=24h|7d|30d|90d &partner= &status=2xx|4xx|5xx|429 &endpoint=/v1/chapters */
export async function GET(req: NextRequest) {
  const denied = await requireAdmin();
  if (denied) return denied;
  try {
    const sp = req.nextUrl.searchParams;
    const range = sp.get('range') || '7d';
    const days = RANGES[range];
    if (!days) throw new PartnerError('Unknown range.');

    const to = new Date();
    const from = new Date(to.getTime() - days * 86_400_000);
    const partnerId = sp.get('partner') || null;

    const [summary, recent, alerts] = await Promise.all([
      getUsageSummary({ from, to, partnerId }),
      getRecentCalls({
        from,
        to,
        partnerId,
        status: sp.get('status') || null,
        endpoint: sp.get('endpoint') || null,
        limit: 100,
      }),
      // A failed alert check shouldn't take the whole dashboard down; null shows as "couldn't check"
      getActiveAlerts().catch(err => {
        console.error('[api-usage] alert check failed:', err);
        return null;
      }),
      pruneOldLogsDaily().catch(() => {}),
    ]);
    return NextResponse.json({ range, from, to, summary, recent, alerts }, { headers: NO_STORE });
  } catch (error) {
    return adminFail(error, 'GET usage');
  }
}
