import { NextRequest, NextResponse } from 'next/server';
import { isAdminRequest } from '@/lib/adminAuth';
import { logAdminAudit } from '@/lib/apiLog';
import { clientIp } from '@/lib/partnerApi/ip';
import { isSettingsDemoMode, readSettings, saveSettings, SettingsError } from '@/lib/settings';

export const dynamic = 'force-dynamic';

const unauthorized = () => NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

function fail(error: unknown, where: string) {
  if (error instanceof SettingsError) {
    return NextResponse.json({ error: error.message }, { status: error.status });
  }
  console.error(`[admin/settings] ${where}:`, error);
  return NextResponse.json({ error: 'Something went wrong while talking to Google Sheets.' }, { status: 500 });
}

/** The settings as the site uses them now, read fresh from the sheet. */
export async function GET() {
  if (!(await isAdminRequest())) return unauthorized();
  try {
    return NextResponse.json(
      { settings: await readSettings(), isDemoData: isSettingsDemoMode() },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (error) {
    return fail(error, 'GET');
  }
}

export async function PUT(req: NextRequest) {
  if (!(await isAdminRequest())) return unauthorized();
  try {
    const body = await req.json().catch(() => null);
    await saveSettings(body?.values);
    await logAdminAudit({
      action: 'settings.update',
      targetType: 'settings',
      targetId: 'settings',
      details: { values: body?.values },
      ip: clientIp(req.headers),
    });
    return NextResponse.json({ settings: await readSettings() });
  } catch (error) {
    return fail(error, 'PUT');
  }
}
