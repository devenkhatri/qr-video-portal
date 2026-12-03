import type { NextResponse } from 'next/server';
import { isBand, SCREENING_COOKIES, type Band } from './screening';

/** Server-only helpers for the screening columns of the registrations tab (N..Q). */

export interface ScreeningStatus {
  score: number;
  band: Band;
  at: string;
}

/** Column indexes in a registrations row (A=0). */
export const COL = { score: 13, band: 14, at: 15, answers: 16 } as const;

/** Reads the saved screening from a registrations row, or null if not taken. */
export function screeningFromRow(row: string[] | undefined): ScreeningStatus | null {
  if (!row) return null;
  const score = parseInt(row[COL.score] ?? '', 10);
  const band = row[COL.band];
  if (Number.isNaN(score) || !isBand(band)) return null;
  return { score, band, at: row[COL.at] || '' };
}

const COOKIE_OPTS = { maxAge: 31536000, path: '/', sameSite: 'lax' as const };

/** Mirrors the Sheet's screening onto the device so the profile menu and banner can read it. */
export function setScreeningCookies(res: NextResponse, s: ScreeningStatus | null) {
  if (!s) {
    // Clear any value left by a previous person who used this device
    for (const name of [SCREENING_COOKIES.score, SCREENING_COOKIES.band, SCREENING_COOKIES.at]) {
      res.cookies.set(name, '', { ...COOKIE_OPTS, maxAge: 0 });
    }
    return;
  }
  res.cookies.set(SCREENING_COOKIES.score, String(s.score), COOKIE_OPTS);
  res.cookies.set(SCREENING_COOKIES.band, s.band, COOKIE_OPTS);
  res.cookies.set(SCREENING_COOKIES.at, s.at, COOKIE_OPTS);
}
