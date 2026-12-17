import { beforeEach, describe, expect, it, vi } from 'vitest';
import { GET, PUT } from '@/app/api/admin/whatsapp/plan/route';
import { GET as consents } from '@/app/api/admin/whatsapp/consents/route';
import { maskMobile } from '@/lib/userAnalytics';
import { loadPlanScreen, savePlan } from '@/lib/whatsapp/plan';
import { consentStats } from '@/lib/whatsapp/consentStats';
import type { ListStatus } from '@/lib/whatsapp/consentList';
import { matchesSearch } from '@/lib/whatsapp/consentSearch';
import { movePoint, togglePoint } from '@/lib/whatsapp/planKeys';
import { fakeSheet } from './helpers/fakeSheets';
import { ASHA, seedGuide, seedRegistrations } from './helpers/fixtures';
import { request } from './helpers/http';

// Signed in here; admin.test.ts checks that every admin route refuses visitors who are not
vi.mock('@/lib/adminAuth', () => ({ isAdminRequest: async () => true }));

const HEADER = ['user_type', 'frequency', 'point_ids', 'updated_at'];

describe('content plan', () => {
  beforeEach(() => seedGuide());

  it('starts empty and weekly, without creating the tab', async () => {
    const { plans, chapters } = await loadPlanScreen();
    expect(Object.keys(plans)).toHaveLength(9);
    expect(plans.ASHA).toEqual({ frequency: 'weekly', pointIds: [] });
    expect(chapters.map(c => c.id)).toEqual(['first', 'second']); // hidden chapter left out
    expect(chapters[0].points.map(p => p.id)).toEqual(['p1', 'p2']); // hidden p3 left out
    expect(fakeSheet.writes).toEqual([]);
  });

  it('saves one user type in the given order and leaves the others alone', async () => {
    await savePlan({ userType: 'ASHA', frequency: 'monthly', pointIds: ['s1', 'p1', 's1'] });
    await savePlan({ userType: 'CHO', frequency: 'weekly', pointIds: ['p2'] });
    await savePlan({ userType: 'ASHA', frequency: 'fortnightly', pointIds: ['p1', 's1'] });
    expect(fakeSheet.rows('whatsapp_plan')).toHaveLength(3);
    const { plans } = await loadPlanScreen();
    expect(plans.ASHA).toEqual({ frequency: 'fortnightly', pointIds: ['p1', 's1'] });
    expect(plans.CHO.pointIds).toEqual(['p2']);
  });

  it('drops hidden points on read and on save', async () => {
    fakeSheet.seed('whatsapp_plan', [HEADER, ['ASHA', 'weekly', '["p3","p1","gone"]', '']]);
    expect((await loadPlanScreen()).plans.ASHA.pointIds).toEqual(['p1']);
    expect((await savePlan({ userType: 'ASHA', frequency: 'weekly', pointIds: ['p3', 'p2'] })).pointIds).toEqual(['p2']);
  });

  it.each([
    [{ userType: 'Alien', frequency: 'weekly', pointIds: [] }],
    [{ userType: 'ASHA', frequency: 'daily', pointIds: [] }],
    [{ userType: 'ASHA', frequency: 'weekly', pointIds: ['nope'] }],
    [{ userType: 'ASHA', frequency: 'weekly', pointIds: 'p1' }],
    [null],
  ])('rejects %j without writing', async input => {
    await expect(savePlan(input)).rejects.toMatchObject({ status: 400 });
    expect(fakeSheet.writes).toEqual([]);
  });

  it('reports a damaged cell and falls back to weekly for an unknown frequency', async () => {
    fakeSheet.seed('whatsapp_plan', [HEADER, ['ASHA', 'sometimes', '["p1"]', '']]);
    expect((await loadPlanScreen()).plans.ASHA.frequency).toBe('weekly');
    fakeSheet.seed('whatsapp_plan', [HEADER, ['ASHA', 'weekly', 'p1, p2', '']]);
    await expect(loadPlanScreen()).rejects.toThrow(/ASHA/);
  });

  it('adds and reorders ticked points', () => {
    expect(togglePoint(['a'], 'b')).toEqual(['a', 'b']);
    expect(togglePoint(['a', 'b'], 'a')).toEqual(['b']);
    expect(movePoint(['a', 'b', 'c'], 'c', -1)).toEqual(['a', 'c', 'b']);
    expect(movePoint(['a', 'b'], 'a', -1)).toEqual(['a', 'b']);
  });
});

describe('plan route', () => {
  beforeEach(() => seedGuide());
  const put = (body: unknown) => PUT(request('/api/admin/whatsapp/plan', { method: 'PUT', body }));

  it('saves and returns the plan', async () => {
    const res = await put({ userType: 'ASHA', frequency: 'weekly', pointIds: ['p1'] });
    expect(await res.json()).toEqual({ success: true, plan: { frequency: 'weekly', pointIds: ['p1'] } });
    expect((await (await GET()).json()).plans.ASHA.pointIds).toEqual(['p1']);
  });

  it('answers 400 for bad input', async () => {
    expect((await put({ userType: 'Alien' })).status).toBe(400);
  });

  it('answers 500 and writes nothing when the Sheet is down', async () => {
    fakeSheet.down = true;
    expect((await GET()).status).toBe(500);
    expect((await put({ userType: 'ASHA', frequency: 'weekly', pointIds: [] })).status).toBe(500);
    expect(fakeSheet.writes).toEqual([]);
  });
});

const HEADERS = ['user_id', 'name', 'registered_mobile', 'consent_mobile', 'status', 'consent_text', 'sent_at', 'accepted_at',
  'language', 'language_at', 'invalid_tries', 'numbers_tried', 'repeats', 'updated_at'];
const consent = (over: Record<string, string>) => {
  const row: Record<string, string> = {
    user_id: 'u-asha', name: 'Asha', registered_mobile: '9812345678', consent_mobile: '9812345678', status: 'sent',
    consent_text: 'text', sent_at: '2026-12-16T00:00:00.000Z', invalid_tries: '0', numbers_tried: '0', repeats: '0',
    updated_at: '2026-12-16T00:00:00.000Z', ...over,
  };
  return HEADERS.map(h => row[h] ?? '');
};
const seedConsents = (...rows: string[][]) => fakeSheet.seed('whatsapp_consent', [HEADERS, ...rows]);
const get = (query = '') => consents(request(`/api/admin/whatsapp/consents${query}`));
const list = async () => (await (await get()).json()).users;
/** Column R, `verified`, set by hand. */
const verified = (row: string[]) => Array.from({ length: 18 }, (_, i) => (i === 17 ? 'Yes' : row[i] ?? ''));

describe('consent list', () => {
  beforeEach(() => seedRegistrations(ASHA));

  it('shows a user who was never asked', async () => {
    expect(await list()).toEqual([
      { key: expect.any(String), userId: 'u-asha', name: 'Asha', userType: 'Normal Person', maskedMobile: maskMobile('9812345678'), status: 'not_asked', acceptedAt: '', language: '' },
    ]);
  });

  it.each(['send_failed', 'sent', 'awaiting_number', 'accepted', 'stopped', 'invalid'])('shows %s', async status => {
    seedConsents(consent({ status }));
    expect((await list())[0].status).toBe(status);
  });

  it('shows Stopped for an opted-out number, whatever the record says', async () => {
    seedConsents(consent({ status: 'accepted', consent_mobile: '9900000000' }));
    fakeSheet.seed('whatsapp_optout', [['mobile', 'stopped_at'], ['9900000000', '2026-12-16T01:00:00.000Z']]);
    expect((await list())[0].status).toBe('stopped');
  });

  it('ignores a cleared opt-out', async () => {
    seedConsents(consent({ status: 'accepted' }));
    fakeSheet.seed('whatsapp_optout', [['mobile', 'stopped_at'], ['9812345678', '']]);
    expect((await list())[0].status).toBe('accepted');
  });

  it('shows a hand-marked user as verified in the Sheet', async () => {
    seedRegistrations(verified(ASHA));
    expect((await list())[0].status).toBe('verified_sheet');
  });

  it('shows an unrecognised status as unknown', async () => {
    seedConsents(consent({ status: 'maybe' }));
    expect((await list())[0].status).toBe('unknown');
  });

  it('merges two registrations of one mobile, keeping the answer', async () => {
    seedRegistrations(ASHA, ['u-new', ...ASHA.slice(1, 10), '2026-02-01T00:00:00.000Z']);
    seedConsents(consent({ status: 'accepted' }));
    expect(await list()).toMatchObject([{ userId: 'u-new', status: 'accepted' }]);
  });

  it('keeps apart two people who registered from one device', async () => {
    // Same user id, different mobiles: only the first one has accepted
    seedRegistrations(ASHA, ['u-asha', 'Meena', '50', 'Female', '9900000001', '', 'India', 'Gujarat', 'Surat', 'ASHA', '2026-02-01T00:00:00.000Z']);
    seedConsents(consent({ status: 'accepted' }));
    const [meena, asha] = await list();
    expect([meena.status, asha.status]).toEqual(['not_asked', 'accepted']);
    expect(meena.key).not.toBe(asha.key);
    const opened = await (await get(`?key=${asha.key}`)).json();
    expect(opened.user).toMatchObject({ name: 'Asha', registeredMobile: '9812345678' });
  });

  it('gives full numbers only for one opened user', async () => {
    seedConsents(consent({ status: 'accepted', consent_mobile: '9900000000', language: 'gu' }));
    expect(JSON.stringify(await list())).not.toContain('9900000000');
    const [{ key }] = await list();
    expect((await (await get(`?key=${key}`)).json()).user).toMatchObject({
      registeredMobile: '9812345678', consentMobile: '9900000000', consentText: 'text', language: 'gu',
    });
    expect((await get('?key=nobody')).status).toBe(404);
  });

  it('lists the language each person chose, and none for someone who has not', async () => {
    seedRegistrations(ASHA, ['u-new', 'Meena', '50', 'Female', '9900000001', '', 'India', 'Gujarat', 'Surat', 'ASHA', '2026-02-01T00:00:00.000Z']);
    seedConsents(consent({ status: 'accepted', language: 'hi' }));
    const [meena, asha] = await list();
    expect([meena.language, asha.language]).toEqual(['', 'hi']);
  });

  it('errors instead of listing everyone as not asked when the Sheet is down', async () => {
    fakeSheet.down = true;
    expect((await get()).status).toBe(500);
  });
});

describe('consent search', () => {
  const person = { name: 'Asha Patel', maskedMobile: maskMobile('9812345678') };

  it.each(['', 'asha', ' PATEL ', '5678', '9812345678', '+91 98123 45678'])('finds by %j', q => {
    expect(matchesSearch(person, q)).toBe(true);
  });

  it.each(['meena', '1234', '9812345679'])('does not find by %j', q => {
    expect(matchesSearch(person, q)).toBe(false);
  });
});

describe('consent figures', () => {
  const people = (...rows: [ListStatus, string][]) => rows.map(([status, language]) => ({ status, language }));

  it('counts accepted, awaiting, stopped and the languages of those who accepted', () => {
    const stats = consentStats(people(
      ['accepted', 'gu'], ['accepted', 'gu'], ['accepted', 'hi'], ['accepted', 'en'],
      ['sent', ''], ['awaiting_number', ''], ['stopped', 'hi'], ['not_asked', ''], ['send_failed', ''],
    ));
    expect(stats).toMatchObject({ total: 9, accepted: 4, awaiting: 2, stopped: 1 });
    expect(stats.acceptedPercent).toBe(44);
    // English and Hindi tie: they keep the order of the language buttons
    expect(stats.languages).toEqual([{ lang: 'gu', count: 2 }, { lang: 'en', count: 1 }, { lang: 'hi', count: 1 }]);
  });

  it('puts the most chosen language first and leaves out unknown ones and those who did not accept', () => {
    const { languages } = consentStats(people(['accepted', 'hi'], ['accepted', 'hi'], ['accepted', 'en'], ['accepted', ''], ['accepted', 'xx'], ['stopped', 'gu']));
    expect(languages).toEqual([{ lang: 'hi', count: 2 }, { lang: 'en', count: 1 }]);
  });

  it('has no percentage, and no language, with nobody listed', () => {
    expect(consentStats([])).toEqual({ total: 0, accepted: 0, acceptedPercent: 0, awaiting: 0, stopped: 0, languages: [] });
  });
});
