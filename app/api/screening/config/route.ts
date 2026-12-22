import { NextResponse } from 'next/server';
import { getScreeningConfig } from '@/lib/screeningConfig';

export const dynamic = 'force-dynamic';

/**
 * GET /api/screening/config -> the parts of the screening setup that the profile menu, risk card and banner
 * need on every page: the result wording per band and the roles that are asked to take the screening.
 * Public on purpose and free of personal data; the wording is shown to every reader anyway.
 */
export async function GET() {
  const { bandCopy, roles } = await getScreeningConfig();
  return NextResponse.json({ bandCopy, roles }, { headers: { 'Cache-Control': 'public, max-age=60' } });
}
