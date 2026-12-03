import { NextRequest, NextResponse } from 'next/server';
import { createToken } from '@/lib/partnerApi/partners';
import { logAdminAudit } from '@/lib/apiLog';
import { clientIp } from '@/lib/partnerApi/ip';
import { adminFail, NO_STORE, readJson, requireAdmin } from '@/lib/partnerApi/adminHttp';

export const dynamic = 'force-dynamic';

/**
 * Issues a new token. The response is the only place the plaintext ever exists: it is not
 * stored, logged or audited, and the response is marked no-store.
 */
export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  const denied = await requireAdmin();
  if (denied) return denied;
  try {
    const body = (await readJson(req)) as { label?: unknown; expiresAt?: unknown };
    const label = typeof body.label === 'string' ? body.label : '';
    const expiresAt = typeof body.expiresAt === 'string' && body.expiresAt ? body.expiresAt : null;

    const { token, record } = await createToken(params.id, label, expiresAt);
    await logAdminAudit({
      action: 'token.create',
      targetType: 'token',
      targetId: record.id,
      details: { partnerId: params.id, label: record.label, prefix: record.prefix, expiresAt: record.expiresAt },
      ip: clientIp(req.headers),
    });
    return NextResponse.json({ token, record }, { status: 201, headers: NO_STORE });
  } catch (error) {
    return adminFail(error, 'POST token');
  }
}
