import { NextRequest, NextResponse } from 'next/server';
import { isAdminRequest } from '@/lib/adminAuth';
import { LogStoreError } from '@/lib/apiLog';
import { ContentError } from '@/lib/guideAdmin';
import { clientIp } from '@/lib/partnerApi/ip';
import { cleanSettings, listScreeningSettings, saveScreeningSettings } from '@/lib/screeningSettingsAdmin';
import { isQuotaError, QUOTA_MESSAGE } from '@/lib/sheets';

export const dynamic = 'force-dynamic';

const unauthorized = () => NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

function fail(error: unknown, where: string) {
  if (error instanceof ContentError) return NextResponse.json({ error: error.message }, { status: error.status });
  if (error instanceof LogStoreError) return NextResponse.json({ error: error.message }, { status: 503 });
  console.error(`[admin/screening/settings] ${where}:`, error);
  if (isQuotaError(error)) return NextResponse.json({ error: QUOTA_MESSAGE }, { status: 429 });
  return NextResponse.json({ error: 'Something went wrong while talking to Google Sheets.' }, { status: 500 });
}

/** The screening settings as stored, and the points the intro can be set to. */
export async function GET() {
  if (!(await isAdminRequest())) return unauthorized();
  try {
    return NextResponse.json(await listScreeningSettings(), { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    return fail(error, 'GET');
  }
}

/** Save the form. Body: { settings, expected } where `expected` is what the admin loaded. */
export async function PUT(req: NextRequest) {
  if (!(await isAdminRequest())) return unauthorized();
  try {
    const { settings, expected } = await req.json();
    await saveScreeningSettings(cleanSettings(settings), expected, clientIp(req.headers));
    return NextResponse.json({ success: true });
  } catch (error) {
    return fail(error, 'PUT');
  }
}
