import { NextRequest, NextResponse } from 'next/server';
import { PartnerError, revokeToken, rotateToken } from '@/lib/partnerApi/partners';
import { logAdminAudit } from '@/lib/apiLog';
import { clientIp } from '@/lib/partnerApi/ip';
import { adminFail, NO_STORE, readJson, requireAdmin } from '@/lib/partnerApi/adminHttp';

export const dynamic = 'force-dynamic';

/** `{ action: 'revoke' }` or `{ action: 'rotate', graceDays }`. Rotation returns the new plaintext once. */
export async function PATCH(req: NextRequest, { params }: { params: { tokenId: string } }) {
  const denied = await requireAdmin();
  if (denied) return denied;
  try {
    const body = (await readJson(req)) as { action?: unknown; graceDays?: unknown };
    const ip = clientIp(req.headers);

    if (body.action === 'revoke') {
      await revokeToken(params.tokenId);
      await logAdminAudit({ action: 'token.revoke', targetType: 'token', targetId: params.tokenId, ip });
      return NextResponse.json({ ok: true }, { headers: NO_STORE });
    }

    if (body.action === 'rotate') {
      const graceDays = body.graceDays === undefined ? 7 : Number(body.graceDays);
      const { token, record, oldExpiresAt } = await rotateToken(params.tokenId, graceDays);
      await logAdminAudit({
        action: 'token.rotate',
        targetType: 'token',
        targetId: params.tokenId,
        details: { newTokenId: record.id, newPrefix: record.prefix, oldExpiresAt, graceDays },
        ip,
      });
      return NextResponse.json({ token, record, oldExpiresAt }, { headers: NO_STORE });
    }

    throw new PartnerError('Unknown action. Use "revoke" or "rotate".');
  } catch (error) {
    return adminFail(error, 'PATCH token');
  }
}
