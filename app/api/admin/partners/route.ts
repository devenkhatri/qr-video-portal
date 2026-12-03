import { NextRequest, NextResponse } from 'next/server';
import { cleanPartnerInput, createPartner, listPartners } from '@/lib/partnerApi/partners';
import { getRecentAudit, getTokenLastUsed, logAdminAudit } from '@/lib/apiLog';
import { getSupabase } from '@/lib/supabase';
import { clientIp } from '@/lib/partnerApi/ip';
import { adminFail, NO_STORE, readJson, requireAdmin } from '@/lib/partnerApi/adminHttp';

export const dynamic = 'force-dynamic';

/** Partners, their tokens (never hashes) with last-used times, and recent admin actions. */
export async function GET() {
  const denied = await requireAdmin();
  if (denied) return denied;
  try {
    const [{ partners, tokens }, lastUsed, audit] = await Promise.all([listPartners(), getTokenLastUsed(), getRecentAudit()]);
    return NextResponse.json(
      {
        partners,
        tokens: tokens.map(t => ({ ...t, lastUsedAt: lastUsed[t.id] ?? null })),
        audit,
        loggingEnabled: Boolean(getSupabase()),
      },
      { headers: NO_STORE }
    );
  } catch (error) {
    return adminFail(error, 'GET');
  }
}

export async function POST(req: NextRequest) {
  const denied = await requireAdmin();
  if (denied) return denied;
  try {
    const input = cleanPartnerInput(await readJson(req));
    const partner = await createPartner(input);
    await logAdminAudit({
      action: 'partner.create',
      targetType: 'partner',
      targetId: partner.id,
      details: { name: partner.name, status: partner.status, allowedLangs: partner.allowedLangs },
      ip: clientIp(req.headers),
    });
    return NextResponse.json({ partner }, { status: 201, headers: NO_STORE });
  } catch (error) {
    return adminFail(error, 'POST');
  }
}
