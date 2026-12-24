import { beforeEach, describe, expect, it, vi } from 'vitest';
import { GET, PUT } from '@/app/api/admin/screening/settings/route';
import { GET as getResults } from '@/app/api/admin/screening/route';
import { getScreeningConfig, invalidateScreeningConfigCache } from '@/lib/screeningConfig';
import { diffSettings } from '@/lib/screeningDiff';
import { invalidateGuideCache } from '@/lib/guide';
import type { AdminSettings, SettingsPoint } from '@/types/screeningAdmin';
import { fakeSheet } from './helpers/fakeSheets';
import { fakeSupabase } from './helpers/fakeSupabase';
import { request } from './helpers/http';

const auth = vi.hoisted(() => ({ admin: true }));
vi.mock('@/lib/adminAuth', () => ({ isAdminRequest: async () => auth.admin }));
const supabase = vi.hoisted(() => ({ configured: true }));
vi.mock('@/lib/supabase', async () => {
  const { fakeSupabase } = await import('./helpers/fakeSupabase');
  return { getSupabase: () => (supabase.configured ? fakeSupabase.client : null) };
});

const TAB = 'screening_settings';
const HEADER = ['key', 'value', 'note'];
const SEED = [
  HEADER,
  ['who_gu', 'wg', 'n1'],
  ['who_en', 'we'],
  ['intro_point_male', 'p-m'],
  ['intro_point_female', 'p-hidden'],
  ['other_key', 'keep me'],
];

beforeEach(() => {
  auth.admin = true;
  supabase.configured = true;
  fakeSupabase.reset();
  fakeSheet.seed(TAB, SEED);
  fakeSheet.seed('chapters', [['chapter_id', 'title_en'], ['c1', 'Signs']]);
  fakeSheet.seed('points', [
    ['point_id', 'chapter_id', 'heading_en', 'video_url_gu', 'active'],
    ['p-m', 'c1', 'For men', 'https://youtu.be/dQw4w9WgXcQ', ''],
    ['p-f', 'c1', 'For women', '', ''],
    ['p-hidden', 'c1', 'Old point', '', 'FALSE'],
  ]);
  invalidateGuideCache();
  invalidateScreeningConfigCache();
});

type Listed = { settings: AdminSettings; points: SettingsPoint[]; readOnlyReason?: string };
const list = async () => (await (await GET()).json()) as Listed;
const put = async (body: unknown) => {
  const res = await PUT(request('/api/admin/screening/settings', { method: 'PUT', body, headers: { 'x-forwarded-for': '1.2.3.4' } }));
  return { status: res.status, body: await res.json() };
};
/** Loads the settings, applies the change, and saves. */
const save = async (change: Partial<AdminSettings>, expected?: AdminSettings) => {
  const loaded = expected ?? (await list()).settings;
  return put({ settings: { ...loaded, ...change }, expected: loaded });
};
const rows = () => fakeSheet.rows(TAB);

describe('listing', () => {
  it('shows stored values, the roles in use, and the active points', async () => {
    expect(await list()).toEqual({
      settings: {
        who: { gu: 'wg', hi: '', en: 'we' },
        introPoints: { male: 'p-m', female: 'p-hidden' },
        roles: ['Normal Person', 'Relative of Patient'],
      },
      points: [
        { id: 'p-m', label: 'For men', hasVideo: true },
        { id: 'p-f', label: 'For women', hasVideo: false },
      ],
    });
  });

  it('needs an admin', async () => {
    auth.admin = false;
    expect((await GET()).status).toBe(401);
    expect((await put({})).status).toBe(401);
    expect(fakeSheet.writes).toEqual([]);
  });
});

describe('validation', () => {
  it.each([
    ['a line over 500 characters', { who: { gu: 'a'.repeat(501), hi: '', en: '' } }],
    ['a role that is not a user type', { roles: ['Pilot'] }],
    ['roles that are not a list', { roles: 'Other' }],
    ['a point that does not exist', { introPoints: { male: 'nope', female: 'p-hidden' } }],
    ['a hidden point that was not stored', { introPoints: { male: 'p-hidden', female: 'p-hidden' } }],
    ['no change', {}],
  ])('rejects %s without writing or auditing', async (_name, change) => {
    expect((await save(change as Partial<AdminSettings>)).status).toBe(400);
    expect(fakeSheet.writes).toEqual([]);
    expect(fakeSupabase.audit).toEqual([]);
  });

  it('treats the same roles in another order as no change', async () => {
    const res = await save({ roles: ['Relative of Patient', 'Normal Person'] });
    expect(res).toEqual({ status: 400, body: { error: 'Nothing to change.' } });
  });
});

describe('saving', () => {
  it('writes only the changed keys and leaves the rest of the tab alone', async () => {
    expect((await save({ who: { gu: 'new', hi: '', en: 'we' } })).status).toBe(200);
    expect(rows()).toEqual([HEADER, ['who_gu', 'new', 'n1'], ...SEED.slice(2)]);
    expect(fakeSheet.writes).toEqual([{ op: 'batchUpdate', range: `${TAB}!B2` }]);
  });

  it('keeps a stored hidden point while another field changes', async () => {
    expect((await save({ introPoints: { male: 'p-f', female: 'p-hidden' } })).status).toBe(200);
    expect(rows()[3]).toEqual(['intro_point_male', 'p-f']);
    expect(rows()[4]).toEqual(['intro_point_female', 'p-hidden']);
  });

  it('adds a row for a key that has none, stored as typed', async () => {
    await save({ who: { gu: 'wg', hi: '=1+1', en: 'we' } });
    expect(rows()).toContainEqual(['who_hi', '=1+1']);
  });

  it('updates every row of a repeated key, so readers cannot get the old value', async () => {
    fakeSheet.seed(TAB, [HEADER, ['who_en', 'old'], ['WHO_EN', 'older']]);
    await save({ who: { gu: '', hi: '', en: 'new' } });
    expect((await getScreeningConfig()).tests.en.who).toBe('new');
    expect(rows().slice(1).map(r => r[1])).toEqual(['new', 'new']);
  });

  it('is what readers get straight away', async () => {
    await getScreeningConfig();
    await save({ roles: ['Other', 'ASHA'] });
    expect((await getScreeningConfig()).roles).toEqual(['ASHA', 'Other']);
  });

  it('stores nothing when no role is ticked, so the built-in roles apply', async () => {
    await save({ roles: ['ASHA'] });
    await save({ roles: [] });
    expect(rows()).toContainEqual(['roles', '']);
    expect((await list()).settings.roles).toEqual(['Normal Person', 'Relative of Patient']);
  });

  it('refuses a save over settings that changed', async () => {
    const stale = (await list()).settings;
    await save({ roles: ['ASHA'] });
    const writes = fakeSheet.writes.length;
    expect((await save({ roles: ['CHO'] }, stale)).status).toBe(409);
    expect(fakeSheet.writes).toHaveLength(writes);
  });
});

describe('audit', () => {
  it('records the settings before and after', async () => {
    await save({ roles: ['ASHA'] });
    expect(fakeSupabase.audit).toHaveLength(1);
    expect(fakeSupabase.audit[0]).toMatchObject({
      action: 'screening_settings.update',
      ip: '1.2.3.4',
      details: {
        before: { roles: ['Normal Person', 'Relative of Patient'] },
        after: { roles: ['ASHA'] },
      },
    });
  });

  it('writes nothing when the audit log fails', async () => {
    fakeSupabase.down = true;
    expect((await save({ roles: ['ASHA'] })).status).toBe(503);
    expect(fakeSheet.writes).toEqual([]);
  });
});

describe('read-only', () => {
  it.each([
    ['the tab is missing', () => fakeSheet.reset()],
    ['the tab has no key and value columns', () => fakeSheet.seed(TAB, [['something']])],
    ['Supabase is not configured', () => (supabase.configured = false)],
  ])('is read-only when %s', async (_name, arrange) => {
    arrange();
    expect((await list()).readOnlyReason).toBeTruthy();
    expect((await save({ roles: ['ASHA'] })).status).toBe(503);
    expect(fakeSheet.writes).toEqual([]);
  });
});

describe('the review before saving', () => {
  const base: AdminSettings = { who: { gu: '', hi: '', en: '' }, introPoints: { male: '', female: 'gone' }, roles: ['ASHA', 'CHO'] };
  const points = [{ id: 'p-m', label: 'For men', hasVideo: true }];

  it('lists only what changed, naming points and blanks', () => {
    const after: AdminSettings = { who: { gu: '', hi: '', en: 'x' }, introPoints: { male: 'p-m', female: 'gone' }, roles: ['CHO', 'ASHA'] };
    expect(diffSettings(base, after, points)).toEqual([
      { label: '"Who should get tested" (English)', before: 'Built-in text', after: 'x' },
      { label: 'Intro point for men', before: 'Built-in point', after: 'For men' },
    ]);
  });

  it('shows role changes, and no roles as the built-in ones', () => {
    expect(diffSettings(base, { ...base, roles: [] }, points)).toEqual([
      { label: 'Asked to take the screening', before: 'ASHA, CHO', after: 'Built-in: Normal Person, Relative of Patient' },
    ]);
  });
});

describe('the results summary', () => {
  it('names the roles in use', async () => {
    fakeSheet.seed('registrations', []);
    await save({ roles: ['ASHA'] });
    expect((await (await getResults()).json()).roles).toEqual(['ASHA']);
  });
});

describe('review findings', () => {
  const base: AdminSettings = { who: { gu: '', hi: '', en: '' }, introPoints: { male: '', female: '' }, roles: ['Relative of Patient', 'Normal Person'] };

  it('sees no change when the built-in roles are all unticked, as the server does', () => {
    expect(diffSettings(base, { ...base, roles: [] }, [])).toEqual([]);
  });

  it('counts only a Gujarati video, the one every reader can fall back to', async () => {
    fakeSheet.seed('points', [
      ['point_id', 'chapter_id', 'heading_en', 'video_url_en'],
      ['p-en', 'c1', 'English only', 'https://youtu.be/dQw4w9WgXcQ'],
    ]);
    invalidateGuideCache();
    expect((await list()).points).toEqual([{ id: 'p-en', label: 'English only', hasVideo: false }]);
  });

  it('offers a point in a hidden chapter, because readers still get its video', async () => {
    fakeSheet.seed('chapters', [['chapter_id', 'title_en', 'active'], ['c1', 'Signs', ''], ['c2', 'Old', 'FALSE']]);
    fakeSheet.seed('points', [['point_id', 'chapter_id', 'heading_en'], ['in-hidden', 'c2', 'Kept'], ['p-m', 'c1', 'For men']]);
    invalidateGuideCache();
    expect((await list()).points.map(p => p.id)).toEqual(['p-m', 'in-hidden']);
  });

  it('gives readers what was written even when the second write fails', async () => {
    await getScreeningConfig();
    const append = vi.spyOn(fakeSheet.client.spreadsheets.values, 'append').mockRejectedValue(new Error('offline'));
    expect((await save({ who: { gu: 'wg', hi: 'added', en: 'changed' } })).status).toBe(500);
    append.mockRestore();
    expect((await getScreeningConfig()).tests.en.who).toBe('changed');
  });
});
