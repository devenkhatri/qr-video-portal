import { NextRequest, NextResponse } from 'next/server';
import { getSheetsClient, SHEET_ID, RANGES } from '@/lib/sheets';
import { normalizeMobile } from '@/lib/mobile';
import { needsScreening, scoreAnswers, serializeAnswers, SCREENING_QUESTIONS } from '@/lib/screening';
import { screeningFromRow, setScreeningCookies } from '@/lib/screeningSheet';

export const dynamic = 'force-dynamic';

const ROLE_COOKIE = 'qr_user_role';
const COOKIE_OPTS = { maxAge: 31536000, path: '/', sameSite: 'lax' as const };

/**
 * The reader is identified by the cookies set at registration/sign-in.
 * Devices registered before those cookies existed may only have the ids in localStorage,
 * so GET also accepts them as query params (user_id AND mobile must still match one row).
 */
function identity(req: NextRequest, allowQuery = false) {
  const q = allowQuery ? req.nextUrl.searchParams : null;
  const uid = (req.cookies.get('qr_user_id')?.value || q?.get('uid') || '').slice(0, 64);
  const mobile = normalizeMobile(req.cookies.get('qr_user_mobile')?.value || q?.get('mobile') || '');
  return { uid, mobile };
}

const demoMode = () => !SHEET_ID || !process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL;

/** Finds this reader's registrations row. Both user_id and mobile must match. Returns 0-based index or -1. */
async function findRow(uid: string, mobile: string) {
  const sheets = getSheetsClient();
  const res = await sheets.spreadsheets.values.get({ spreadsheetId: SHEET_ID, range: RANGES.registrations });
  const rows = (res.data.values || []) as string[][];
  // Latest registration wins, matching check-user
  for (let i = rows.length - 1; i > 0; i--) {
    if (rows[i][0] === uid && normalizeMobile(rows[i][4]) === mobile) return { rows, index: i };
  }
  return { rows, index: -1 };
}

/** GET /api/screening -> the reader's role + saved screening (also refreshes the device cookies). */
export async function GET(req: NextRequest) {
  try {
    const { uid, mobile } = identity(req, true);
    if (!uid || !mobile) return NextResponse.json({ error: 'Not registered' }, { status: 401 });
    if (demoMode()) return NextResponse.json({ screening: null, simulated: true });

    const { rows, index } = await findRow(uid, mobile);
    if (index === -1) return NextResponse.json({ error: 'Registration not found' }, { status: 404 });

    const row = rows[index];
    const screening = screeningFromRow(row);
    const role = row[9] || '';
    const res = NextResponse.json({ screening, role }, { headers: { 'Cache-Control': 'no-store' } });
    setScreeningCookies(res, screening);
    // Next.js URL-encodes cookie values itself; don't encode again
    res.cookies.set(ROLE_COOKIE, role, COOKIE_OPTS);
    res.cookies.set('qr_user_id', uid, COOKIE_OPTS);
    res.cookies.set('qr_user_mobile', mobile, COOKIE_OPTS);
    return res;
  } catch (error) {
    console.error('[screening] GET error:', error);
    return NextResponse.json({ error: 'Failed to load screening' }, { status: 500 });
  }
}

/**
 * POST /api/screening { answers: { "1": true, ... } }
 * Scores on the server and overwrites columns N:Q of the reader's registrations row.
 */
export async function POST(req: NextRequest) {
  try {
    const { uid, mobile } = identity(req);
    if (!uid || !mobile) return NextResponse.json({ error: 'Not registered' }, { status: 401 });

    const body = await req.json().catch(() => ({}));
    const raw = (body?.answers ?? {}) as Record<string, unknown>;
    const answers: Record<number, boolean> = {};
    for (const q of SCREENING_QUESTIONS) {
      const v = raw[String(q.id)];
      if (typeof v === 'boolean') answers[q.id] = v;
    }

    const result = scoreAnswers(answers);
    if (!result) return NextResponse.json({ error: 'Please answer every question' }, { status: 400 });

    const screening = { ...result, at: new Date().toISOString() };

    if (!demoMode()) {
      const { rows, index } = await findRow(uid, mobile);
      if (index === -1) return NextResponse.json({ error: 'Registration not found' }, { status: 404 });
      // Only Normal Person / Relative of Patient take the self-screening
      if (!needsScreening(rows[index][9])) {
        return NextResponse.json({ error: 'Self-screening is not available for this role' }, { status: 403 });
      }

      const rowNumber = index + 1;
      await getSheetsClient().spreadsheets.values.update({
        spreadsheetId: SHEET_ID,
        range: `registrations!N${rowNumber}:Q${rowNumber}`,
        valueInputOption: 'RAW',
        requestBody: { values: [[screening.score, screening.band, screening.at, serializeAnswers(answers)]] },
      });
    }

    const res = NextResponse.json({ success: true, screening, simulated: demoMode() || undefined });
    setScreeningCookies(res, screening);
    return res;
  } catch (error) {
    console.error('[screening] POST error:', error);
    return NextResponse.json({ error: 'Failed to save screening' }, { status: 500 });
  }
}
