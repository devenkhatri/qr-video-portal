import { describe, expect, it, vi } from 'vitest';
import { POST as checkUser } from '@/app/api/check-user/route';
import { POST as register } from '@/app/api/register/route';
import { POST as trackView } from '@/app/api/track-view/route';
import { getClientTextCookie, isValidMobile, normalizeMobile } from '@/lib/mobile';
import { fakeSheet } from './helpers/fakeSheets';
import { ASHA, seedRegistrations } from './helpers/fixtures';
import { request } from './helpers/http';

describe('mobile numbers', () => {
  it.each(['9812345678', '+91 98123 45678', '098123-45678', '919812345678'])('reads %s as the same number', input => {
    expect(normalizeMobile(input)).toBe('9812345678');
  });

  it('rejects short or empty input', () => {
    expect(isValidMobile('12345')).toBe(false);
    expect(isValidMobile('')).toBe(false);
  });

  // Current behaviour: any 10 digits pass, even ones no Indian mobile starts with
  it('accepts any 10 digits', () => {
    expect(isValidMobile('1234567890')).toBe(true);
  });

  it('repairs a role cookie that was URL-encoded twice', () => {
    vi.stubGlobal('document', { cookie: 'qr_user_role=Normal%2520Person' });
    expect(getClientTextCookie('qr_user_role')).toBe('Normal Person');
    vi.unstubAllGlobals();
  });
});

const form = {
  userId: 'u-new',
  name: 'Ravi',
  age: '35',
  gender: 'Male',
  mobile: '+91 99000 11111',
  userType: 'Relative of Patient',
  source: 'Camp Ahmedabad!',
  needsAssistance: true,
};

describe('/api/register', () => {
  it('needs a name and user id', async () => {
    seedRegistrations();
    expect((await register(request('/api/register', { body: { mobile: '9900011111' } }))).status).toBe(400);
    expect(fakeSheet.writes).toEqual([]);
  });

  it('adds one row with cleaned values and sets the device cookies', async () => {
    seedRegistrations(ASHA);
    const res = await register(request('/api/register', { body: form }));

    expect(res.status).toBe(200);
    const rows = fakeSheet.rows('registrations');
    expect(rows).toHaveLength(3);
    const row = rows[2];
    expect(row.slice(0, 5)).toEqual(['u-new', 'Ravi', '35', 'Male', '9900011111']);
    expect(row.slice(6, 8)).toEqual(['India', 'Gujarat']);
    expect(row[9]).toBe('Relative of Patient');
    expect(row.slice(11, 13)).toEqual(['camp-ahmedabad', 'Yes']);
    expect(res.cookies.get('qr_user_registered')?.value).toBe('true');
    expect(res.cookies.get('qr_user_id')?.value).toBe('u-new');
    expect(res.cookies.get('qr_user_role')?.value).toBe('Relative of Patient');
  });

  it('updates the same row for a known mobile, keeping id, first campaign and screening', async () => {
    seedRegistrations(ASHA);
    const res = await register(
      request('/api/register', { body: { ...form, name: 'Asha P', mobile: '09812345678', source: 'later-campaign' } })
    );

    expect((await res.json()).userId).toBe('u-asha');
    const rows = fakeSheet.rows('registrations');
    expect(rows).toHaveLength(2);
    expect(rows[1][1]).toBe('Asha P');
    expect(rows[1][11]).toBe('camp-surat');
    expect(rows[1].slice(13)).toEqual(ASHA.slice(13));
    expect(res.cookies.get('qr_screening_band')?.value).toBe('doctor');
  });

  it('stores the text typed for "Other"', async () => {
    seedRegistrations();
    await register(request('/api/register', { body: { ...form, userType: 'Other', userTypeOther: ' Social worker ' } }));
    expect(fakeSheet.rows('registrations')[1][9]).toBe('Other: Social worker');
  });

  it('reports failure when the Sheet cannot be written', async () => {
    seedRegistrations();
    fakeSheet.down = true;
    expect((await register(request('/api/register', { body: form }))).status).toBe(500);
  });
});

describe('/api/check-user', () => {
  it('rejects an invalid number', async () => {
    expect((await checkUser(request('/api/check-user', { body: { mobile: '123' } }))).status).toBe(400);
  });

  it('signs a returning reader back in with their screening', async () => {
    seedRegistrations(ASHA);
    const res = await checkUser(request('/api/check-user', { body: { mobile: '+919812345678' } }));

    expect(await res.json()).toMatchObject({ exists: true, user: { userId: 'u-asha', name: 'Asha' } });
    expect(res.cookies.get('qr_user_id')?.value).toBe('u-asha');
    expect(res.cookies.get('qr_user_role')?.value).toBe('Normal Person');
    expect(res.cookies.get('qr_screening_score')?.value).toBe('4');
  });

  it('says an unknown number does not exist', async () => {
    seedRegistrations(ASHA);
    const res = await checkUser(request('/api/check-user', { body: { mobile: '9000000000' } }));
    expect(await res.json()).toEqual({ exists: false });
  });
});

describe('/api/track-view', () => {
  const view = { videoId: 'p1', userId: 'u-asha', language: 'gu' };

  it('records one analytics row per view', async () => {
    fakeSheet.seed('analytics', [['event_id', 'point_id', 'user_id', 'timestamp', 'language']]);
    await trackView(request('/api/track-view', { body: view }));
    const row = fakeSheet.rows('analytics')[1];
    expect([row[1], row[2], row[4]]).toEqual(['p1', 'u-asha', 'gu']);
  });

  it('never breaks the reader page when logging fails', async () => {
    fakeSheet.down = true;
    const res = await trackView(request('/api/track-view', { body: view }));
    expect(res.status).toBe(200);
  });
});
