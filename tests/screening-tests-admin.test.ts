import { beforeEach, describe, expect, it, vi } from 'vitest';
import { GET, PUT } from '@/app/api/admin/screening/tests/route';
import { getRecentAudit } from '@/lib/apiLog';
import { DEFAULT_SCREENING_CONFIG } from '@/lib/screening';
import { diffTests } from '@/lib/screeningDiff';
import { getScreeningConfig, invalidateScreeningConfigCache } from '@/lib/screeningConfig';
import type { AdminTest } from '@/types/screeningAdmin';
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

const TAB = 'screening_tests';
const HEADER = ['test_gu', 'test_hi', 'test_en', 'note'];
const FIRST = ['g1', 'h1', 'e1', 'n1'];
const SECOND = ['g2', '', 'e2', 'n2'];

beforeEach(() => {
  auth.admin = true;
  supabase.configured = true;
  fakeSupabase.reset();
  fakeSheet.seed(TAB, [HEADER, FIRST, SECOND]);
  invalidateScreeningConfigCache();
});

const list = async () => (await (await GET()).json()) as { tests: AdminTest[]; readOnlyReason?: string };
const put = async (body: unknown) => {
  const res = await PUT(request('/api/admin/screening/tests', { method: 'PUT', body, headers: { 'x-forwarded-for': '1.2.3.4' } }));
  return { status: res.status, body: await res.json() };
};
const save = async (tests: unknown, expected?: unknown) => put({ tests, expected: expected ?? (await list()).tests });
const t = (en: string, source?: number) => ({ text: { gu: '', hi: '', en }, ...(source === undefined ? {} : { source }) });
const readerTests = async () => (await getScreeningConfig()).tests;
/** What the Sheet API would return: trailing blank cells and rows trimmed. */
const read = async () => (await fakeSheet.client.spreadsheets.values.get({ range: `${TAB}!A:Z` })).data.values;

describe('listing', () => {
  it('lists tests in Sheet order with blank cells left blank', async () => {
    expect(await list()).toEqual({
      tests: [
        { text: { gu: 'g1', hi: 'h1', en: 'e1' }, source: 0 },
        { text: { gu: 'g2', hi: '', en: 'e2' }, source: 1 },
      ],
    });
  });

  it('needs an admin', async () => {
    auth.admin = false;
    expect((await GET()).status).toBe(401);
    expect((await put({ tests: [], expected: [] })).status).toBe(401);
    expect(fakeSheet.writes).toEqual([]);
  });
});

describe('validation', () => {
  it.each([
    ['text blank in every language', [t('  ')]],
    ['text over 500 characters', [t('a'.repeat(501))]],
    ['tests that are not a list', 'nope'],
    ['a source that was not loaded', [t('x', 9)]],
    ['the same source twice', [t('x', 0), t('y', 0)]],
  ])('rejects %s without writing or auditing', async (_name, tests) => {
    expect((await save(tests)).status).toBe(400);
    expect(fakeSheet.writes).toEqual([]);
    expect(fakeSupabase.audit).toEqual([]);
  });

  it('rejects an unchanged list', async () => {
    expect((await save((await list()).tests)).status).toBe(400);
    expect(fakeSupabase.audit).toEqual([]);
  });
});

describe('saving', () => {
  it('reorders, edits, adds and removes in one write, keeping extra columns with their row', async () => {
    await readerTests();
    const [a, b] = (await list()).tests;
    const res = await save([b, { ...a, text: { ...a.text, en: 'changed' } }, t('new')]);
    expect(res.status).toBe(200);
    expect(await read()).toEqual([HEADER, SECOND, ['g1', 'h1', 'changed', 'n1'], ['', '', 'new']]);
    expect(fakeSheet.writes).toHaveLength(1);
    expect((await readerTests()).hi.tests).toEqual(['g2', 'h1', 'new']);
  });

  it('leaves nothing behind when the list gets shorter', async () => {
    fakeSheet.seed(TAB, [HEADER, FIRST, ['', '', '', ''], SECOND]);
    const [, b] = (await list()).tests;
    expect((await save([b])).status).toBe(200);
    expect(await read()).toEqual([HEADER, SECOND]);
  });

  it('keeps a row that only has a note', async () => {
    fakeSheet.seed(TAB, [HEADER, ['', '', '', 'remember'], FIRST]);
    const [a] = (await list()).tests;
    expect((await save([t('new'), a])).status).toBe(200);
    expect(await read()).toEqual([HEADER, ['', '', 'new'], FIRST, ['', '', '', 'remember']]);
  });

  it('saves an empty list, and readers get the built-in tests', async () => {
    expect((await save([])).status).toBe(200);
    expect(await read()).toEqual([HEADER]);
    expect(await readerTests()).toEqual(DEFAULT_SCREENING_CONFIG.tests);
  });

  it('stores text starting with = as typed', async () => {
    await save([t('=1+1')]);
    expect(fakeSheet.rows(TAB)[1][2]).toBe('=1+1');
  });

  it('adds the missing language columns after the existing ones', async () => {
    fakeSheet.seed(TAB, [['test_en'], ['e1']]);
    const [a] = (await list()).tests;
    await save([{ ...a, text: { ...a.text, gu: 'g1' } }]);
    expect(await read()).toEqual([['test_en', 'test_gu', 'test_hi'], ['e1', 'g1']]);
  });

  it('grows a tab that has no spare rows or columns', async () => {
    fakeSheet.seed(TAB, [['test_en'], ['e1']]);
    fakeSheet.limit(TAB, 2, 1);
    const [a] = (await list()).tests;
    expect((await save([a, t('e2')])).status).toBe(200);
    expect(await read()).toEqual([['test_en', 'test_gu', 'test_hi'], ['e1'], ['e2']]);
  });

  it('refuses a save over a list that changed', async () => {
    const stale = (await list()).tests;
    await save([t('someone else')]);
    const writes = fakeSheet.writes.length;
    expect((await save([t('mine')], stale)).status).toBe(409);
    expect(fakeSheet.writes).toHaveLength(writes);
  });
});

describe('audit', () => {
  it('records the list before and after', async () => {
    await save([t('only', 0)]);
    expect(fakeSupabase.audit).toHaveLength(1);
    expect(fakeSupabase.audit[0]).toMatchObject({
      action: 'screening_tests.update',
      ip: '1.2.3.4',
      details: {
        before: [{ gu: 'g1', hi: 'h1', en: 'e1' }, { gu: 'g2', hi: '', en: 'e2' }],
        after: [{ gu: '', hi: '', en: 'only' }],
      },
    });
  });

  it('stays off the Partners screen, which lists partner and token changes only', async () => {
    await save([t('x')]);
    fakeSupabase.audit.push({ target_type: 'partner', action: 'partner.create' });
    expect((await getRecentAudit()).map(a => (a as { action: string }).action)).toEqual(['partner.create']);
  });

  it('writes nothing when the audit log fails', async () => {
    fakeSupabase.down = true;
    expect((await save([t('x')])).status).toBe(503);
    expect(fakeSheet.writes).toEqual([]);
  });
});

describe('read-only', () => {
  it.each([
    ['the tab is missing', () => fakeSheet.reset()],
    ['the tab has no test columns', () => fakeSheet.seed(TAB, [['something']])],
    ['Supabase is not configured', () => (supabase.configured = false)],
  ])('is read-only when %s', async (_name, arrange) => {
    arrange();
    expect((await list()).readOnlyReason).toBeTruthy();
    expect((await save([t('x')], [])).status).toBe(503);
    expect(fakeSheet.writes).toEqual([]);
  });

  it('is editable with headers and no rows', async () => {
    fakeSheet.seed(TAB, [HEADER]);
    expect(await list()).toEqual({ tests: [] });
    expect((await save([t('first')])).status).toBe(200);
  });
});

describe('the review before saving', () => {
  const test = (gu: string, en: string) => ({ text: { gu, hi: '', en } });

  it('shows the old and new numbered list for each language that changed', () => {
    const [a, b] = [test('g1', 'e1'), test('g2', 'e2')];
    expect(diffTests([a, b], [b, a])).toEqual([
      { label: 'Tests (Gujarati)', before: '1. g1\n2. g2', after: '1. g2\n2. g1' },
      { label: 'Tests (English)', before: '1. e1\n2. e2', after: '1. e2\n2. e1' },
    ]);
  });

  it('marks a blank among filled ones', () => {
    expect(diffTests([test('g1', 'e1')], [test('g1', 'e1'), test('', 'e2')])).toEqual([
      { label: 'Tests (Gujarati)', before: '1. g1', after: '1. g1\n2. —' },
      { label: 'Tests (English)', before: '1. e1', after: '1. e1\n2. e2' },
    ]);
  });

  it('shows an emptied list as empty', () => {
    expect(diffTests([test('', 'e1')], [])).toEqual([{ label: 'Tests (English)', before: '1. e1', after: '' }]);
  });
});
