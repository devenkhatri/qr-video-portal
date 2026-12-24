import { NextRequest, NextResponse } from 'next/server';
import { isAdminRequest } from '@/lib/adminAuth';
import { LogStoreError } from '@/lib/apiLog';
import { ContentError } from '@/lib/guideAdmin';
import { clientIp } from '@/lib/partnerApi/ip';
import { cleanTestList, listRecommendedTests, saveRecommendedTests } from '@/lib/screeningTestsAdmin';
import { isQuotaError, QUOTA_MESSAGE } from '@/lib/sheets';

export const dynamic = 'force-dynamic';

const unauthorized = () => NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

function fail(error: unknown, where: string) {
  if (error instanceof ContentError) return NextResponse.json({ error: error.message }, { status: error.status });
  if (error instanceof LogStoreError) return NextResponse.json({ error: error.message }, { status: 503 });
  console.error(`[admin/screening/tests] ${where}:`, error);
  if (isQuotaError(error)) return NextResponse.json({ error: QUOTA_MESSAGE }, { status: 429 });
  return NextResponse.json({ error: 'Something went wrong while talking to Google Sheets.' }, { status: 500 });
}

/** The recommended tests in the order readers see them. */
export async function GET() {
  if (!(await isAdminRequest())) return unauthorized();
  try {
    return NextResponse.json(await listRecommendedTests(), { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    return fail(error, 'GET');
  }
}

/** Save the whole list. Body: { tests, expected } where `expected` is the list as the admin loaded it. */
export async function PUT(req: NextRequest) {
  if (!(await isAdminRequest())) return unauthorized();
  try {
    const { tests, expected } = await req.json();
    await saveRecommendedTests(cleanTestList(tests), expected, clientIp(req.headers));
    return NextResponse.json({ success: true });
  } catch (error) {
    return fail(error, 'PUT');
  }
}
