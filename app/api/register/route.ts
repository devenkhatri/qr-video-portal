import { NextRequest, NextResponse } from 'next/server';
import { getSheetsClient, SHEET_ID, RANGES } from '@/lib/sheets';
import { normalizeMobile } from '@/lib/mobile';
import { screeningFromRow, setScreeningCookies, type ScreeningStatus } from '@/lib/screeningSheet';
import { offerConsent } from '@/lib/whatsapp/consent';

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const {
      userId,
      name,
      age,
      gender,
      mobile,
      email,
      country,
      state,
      district,
      userType,
      userTypeOther,
      source,
      needsAssistance,
    } = body;

    if (!userId || !name) {
      return NextResponse.json({ error: 'Missing required fields' }, { status: 400 });
    }

    const cleanMobile = normalizeMobile(mobile);
    // Campaign tag from ?src=; sanitised again here because the client value is untrusted
    const cleanSource = String(source || '')
      .toLowerCase()
      .replace(/[^a-z0-9_-]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 40);

    // Resolve effective user type label (handle "Other" with specify text)
    const effectiveUserType =
      userType === 'Other' && userTypeOther?.trim()
        ? `Other: ${userTypeOther.trim()}`
        : userType || '';

    // Demo mode preview if Google Sheets credentials not configured
    if (!SHEET_ID || !process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL) {
      console.warn('[register] Google Sheets credentials not configured; simulated success');
      const res = NextResponse.json({ success: true, simulated: true, userId, name });
      res.cookies.set('qr_user_registered', 'true', {
        maxAge: 31536000,
        path: '/',
        sameSite: 'lax',
      });
      res.cookies.set('qr_user_id', userId, {
        maxAge: 31536000,
        path: '/',
        sameSite: 'lax',
      });
      res.cookies.set('qr_user_mobile', cleanMobile, {
        maxAge: 31536000,
        path: '/',
        sameSite: 'lax',
      });
      res.cookies.set('qr_user_name', name || '', {
        maxAge: 31536000,
        path: '/',
        sameSite: 'lax',
      });
      res.cookies.set('qr_user_role', effectiveUserType, {
        maxAge: 31536000,
        path: '/',
        sameSite: 'lax',
      });
      return res;
    }

    const sheets = getSheetsClient();

    // Check for existing registration with the same mobile number to avoid duplicate entries
    let existingRowIndex = -1;
    let existingSource = '';
    // Screening (cols N:Q) is never overwritten by re-registering; restore it on this device
    let existingScreening: ScreeningStatus | null = null;
    let effectiveUserId = userId;

    if (cleanMobile) {
      try {
        const existingData = await sheets.spreadsheets.values.get({
          spreadsheetId: SHEET_ID,
          range: RANGES.registrations,
        });

        const rows = existingData.data.values || [];
        for (let i = 0; i < rows.length; i++) {
          const row = rows[i];
          if (row[0] === 'user_id') continue;
          if (normalizeMobile(row[4]) === cleanMobile) {
            existingRowIndex = i + 1; // 1-based index for Google Sheets row
            if (row[0]) effectiveUserId = row[0];
            existingSource = row[11] || '';
            existingScreening = screeningFromRow(row);
            break;
          }
        }
      } catch (checkErr) {
        console.warn('[register] Error checking existing mobile; proceeding with append:', checkErr);
      }
    }

    const rowValues = [
      effectiveUserId,
      name || '',
      age || '',
      gender || '',
      cleanMobile || mobile || '',
      email || '',
      country || 'India',
      state || 'Gujarat',
      district || '',
      effectiveUserType,
      new Date().toISOString(),
      // First touch wins: re-registering must not erase or change the original campaign
      existingSource || cleanSource,
      // Column M: personal-assistance request, stored as Yes/No so the Sheet is easy to filter
      needsAssistance === true || needsAssistance === 'true' ? 'Yes' : 'No',
    ];

    if (existingRowIndex > 0) {
      // Update existing row rather than appending duplicate
      await sheets.spreadsheets.values.update({
        spreadsheetId: SHEET_ID,
        range: `registrations!A${existingRowIndex}:M${existingRowIndex}`,
        valueInputOption: 'USER_ENTERED',
        requestBody: {
          values: [rowValues],
        },
      });
    } else {
      // Append new registration row
      await sheets.spreadsheets.values.append({
        spreadsheetId: SHEET_ID,
        range: RANGES.registrations,
        valueInputOption: 'USER_ENTERED',
        requestBody: {
          values: [rowValues],
        },
      });
    }

    await offerConsent({ userId: effectiveUserId, name, mobile: cleanMobile });

    const res = NextResponse.json({ success: true, userId: effectiveUserId, name });
    setScreeningCookies(res, existingScreening);
    res.cookies.set('qr_user_registered', 'true', {
      maxAge: 31536000,
      path: '/',
      sameSite: 'lax',
    });
    res.cookies.set('qr_user_id', effectiveUserId, {
      maxAge: 31536000,
      path: '/',
      sameSite: 'lax',
    });
    res.cookies.set('qr_user_mobile', cleanMobile, {
      maxAge: 31536000,
      path: '/',
      sameSite: 'lax',
    });
    res.cookies.set('qr_user_name', name || '', {
      maxAge: 31536000,
      path: '/',
      sameSite: 'lax',
    });
    res.cookies.set('qr_user_role', effectiveUserType, {
      maxAge: 31536000,
      path: '/',
      sameSite: 'lax',
    });

    return res;
  } catch (error) {
    console.error('[register] Error:', error);
    return NextResponse.json({ error: 'Failed to register' }, { status: 500 });
  }
}
