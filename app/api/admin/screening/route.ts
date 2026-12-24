import { NextResponse } from 'next/server';
import { isAdminRequest } from '@/lib/adminAuth';
import { getSheetsClient, isQuotaError, QUOTA_MESSAGE, SHEET_ID, RANGES } from '@/lib/sheets';
import { needsScreening, parseAnswers, type Band, type BandThresholds, type ScreeningQuestion } from '@/lib/screening';
import { getScreeningConfig } from '@/lib/screeningConfig';
import { COL, screeningFromRow } from '@/lib/screeningSheet';

export const dynamic = 'force-dynamic';

export interface ScreeningRow {
  name: string;
  mobile: string;
  district: string;
  userType: string;
  score: number;
  band: Band;
  at: string;
  /** question id -> true if answered Yes */
  answers: Record<number, boolean>;
}

export interface ScreeningSummary {
  /** Registered with one of `roles` (the people asked to take it). */
  eligible: number;
  roles: string[];
  eligibleTaken: number;
  /** Everyone with a saved result, any role. */
  taken: number;
  bands: Record<Band, number>;
  /** Every completed result, newest first. The admin UI filters by band. */
  results: ScreeningRow[];
  /** The live questions and band cut-offs (from the Sheet), so the screen labels answers and bands correctly. */
  questions: ScreeningQuestion[];
  thresholds: BandThresholds;
  isDemoData?: boolean;
}

/**
 * GET /api/admin/screening -> band counts + all completed results (newest first).
 * Full mobile numbers are shown on purpose so the foundation can call people back.
 */
export async function GET() {
  try {
    if (!(await isAdminRequest())) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const config = await getScreeningConfig();
    const empty: ScreeningSummary = {
      questions: config.allQuestions,
      thresholds: config.thresholds,
      roles: config.roles,
      eligible: 0,
      eligibleTaken: 0,
      taken: 0,
      bands: { none: 0, screen: 0, doctor: 0 },
      results: [],
    };

    if (!SHEET_ID || !process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL) {
      return NextResponse.json({ ...empty, isDemoData: true });
    }

    const res = await getSheetsClient().spreadsheets.values.get({
      spreadsheetId: SHEET_ID,
      range: RANGES.registrations,
    });
    const rows = ((res.data.values || []) as string[][]).filter(r => r[0] && r[0] !== 'user_id');

    const summary = empty;
    for (const r of rows) {
      const s = screeningFromRow(r);
      const eligible = needsScreening(r[9], config.roles);
      if (eligible) summary.eligible++;
      if (!s) continue;
      summary.taken++;
      if (eligible) summary.eligibleTaken++;
      summary.bands[s.band]++;
      summary.results.push({
        name: r[1] || '',
        mobile: r[4] || '',
        district: r[8] || '',
        userType: r[9] || '',
        score: s.score,
        band: s.band,
        at: s.at,
        answers: parseAnswers(r[COL.answers], config.allQuestions),
      });
    }
    summary.results.sort((a, b) => (b.at || '').localeCompare(a.at || ''));

    return NextResponse.json(summary, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    console.error('[admin/screening] Error:', error);
    if (isQuotaError(error)) return NextResponse.json({ error: QUOTA_MESSAGE }, { status: 429 });
    return NextResponse.json({ error: 'Failed to load screening data' }, { status: 500 });
  }
}
