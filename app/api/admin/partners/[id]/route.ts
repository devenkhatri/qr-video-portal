import { NextRequest, NextResponse } from 'next/server';
import { cleanPartnerInput, listPartners, PartnerError, updatePartner, type Partner, type PartnerInput } from '@/lib/partnerApi/partners';
import { logAdminAudit } from '@/lib/apiLog';
import { clientIp } from '@/lib/partnerApi/ip';
import { adminFail, NO_STORE, readJson, requireAdmin } from '@/lib/partnerApi/adminHttp';

export const dynamic = 'force-dynamic';

const FIELDS: (keyof PartnerInput)[] = [
  'name', 'contactName', 'contactEmail', 'status', 'allowedLangs', 'ratePerMin', 'ratePerDay', 'ipAllowlist', 'notes',
];

/** Field-level before/after, so the audit log says what changed rather than "updated". */
function diff(before: Partner, after: PartnerInput) {
  const out: Record<string, { from: unknown; to: unknown }> = {};
  for (const f of FIELDS) {
    if (JSON.stringify(before[f]) !== JSON.stringify(after[f])) out[f] = { from: before[f], to: after[f] };
  }
  return out;
}

export async function PUT(req: NextRequest, { params }: { params: { id: string } }) {
  const denied = await requireAdmin();
  if (denied) return denied;
  try {
    const input = cleanPartnerInput(await readJson(req));
    const before = (await listPartners()).partners.find(p => p.id === params.id);
    if (!before) throw new PartnerError('Partner not found.', 404);

    const changes = diff(before, input);
    if (Object.keys(changes).length === 0) return NextResponse.json({ ok: true, unchanged: true }, { headers: NO_STORE });

    await updatePartner(params.id, input);
    // Suspending is the action people will look for later, so it gets its own name
    const action =
      changes.status ? (input.status === 'suspended' ? 'partner.suspend' : 'partner.reactivate') : 'partner.update';
    await logAdminAudit({ action, targetType: 'partner', targetId: params.id, details: changes, ip: clientIp(req.headers) });
    return NextResponse.json({ ok: true }, { headers: NO_STORE });
  } catch (error) {
    return adminFail(error, 'PUT');
  }
}
