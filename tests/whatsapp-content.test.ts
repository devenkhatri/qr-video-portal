import { beforeEach, describe, expect, it, vi } from 'vitest';
import { isDue, istDate, listPage, nextPoint } from '@/lib/whatsapp/schedule';
import { claimSend, finishSend, historyFor, listSends, recordSent, type SendRecord } from '@/lib/whatsapp/sends';
import { loadLibrary } from '@/lib/whatsapp/library';
import { listReaders } from '@/lib/whatsapp/readers';
import { saveConsent, setOptOut, type ConsentRow } from '@/lib/whatsapp/store';
import { SITE_URL } from '@/lib/site';
import { fakeSheet } from './helpers/fakeSheets';
import { seedGuide, seedRegistrations } from './helpers/fixtures';
import { fakeSupabase } from './helpers/fakeSupabase';

vi.mock('@/lib/supabase', async () => {
  const { fakeSupabase } = await import('./helpers/fakeSupabase');
  return { getSupabase: () => fakeSupabase.client };
});

beforeEach(() => fakeSupabase.reset());

describe('the send schedule', () => {
  it('dates a run by India time', () => {
    expect(istDate(new Date('2026-12-16T18:31:00Z'))).toBe('2026-12-17');
  });

  it('is due at once, then after the type’s interval', () => {
    expect(isDue(null, 'weekly', '2026-12-16')).toBe(true);
    expect(isDue('2026-12-10', 'weekly', '2026-12-16')).toBe(false);
    expect(isDue('2026-12-09', 'weekly', '2026-12-16')).toBe(true);
    expect(isDue('2026-12-03', 'fortnightly', '2026-12-16')).toBe(false);
    expect(isDue('2026-12-02', 'fortnightly', '2026-12-16')).toBe(true);
  });

  it('counts a month by the calendar, ending on the last day of a short month', () => {
    expect(isDue('2026-01-31', 'monthly', '2026-02-27')).toBe(false);
    expect(isDue('2026-01-31', 'monthly', '2026-02-28')).toBe(true);
    expect(isDue('2026-11-16', 'monthly', '2026-12-15')).toBe(false);
    expect(isDue('2026-12-16', 'monthly', '2027-01-16')).toBe(true);
  });
});

const sent = (pointId: string, day: number) => ({ pointId, at: `2026-12-0${day}T00:00:00.000Z` });

describe('the next point for a reader', () => {
  it('is the first in the plan not sent yet, skipping the one just chosen', () => {
    expect(nextPoint(['a', 'b', 'c'], [sent('a', 1)])).toBe('b');
    expect(nextPoint(['a', 'b', 'c'], [sent('a', 1)], 'b')).toBe('c');
  });

  it('repeats the plan, the one sent longest ago first', () => {
    expect(nextPoint(['a', 'b'], [sent('b', 1), sent('a', 2)])).toBe('b');
    expect(nextPoint(['a', 'b'], [sent('a', 1), sent('b', 2), sent('a', 3)])).toBe('b');
  });

  it('is nothing when the plan offers no other point', () => {
    expect(nextPoint(['a'], [sent('a', 1)], 'a')).toBeNull();
    expect(nextPoint([], [])).toBeNull();
  });
});

const range = (n: number) => Array.from({ length: n }, (_, i) => i);

describe('list pages', () => {
  it('shows ten rows without "More", else nine and "More"', () => {
    expect(listPage(range(10), 0)).toEqual({ rows: range(10), more: false });
    expect(listPage(range(14), 0)).toEqual({ rows: range(9), more: true });
    expect(listPage(range(14), 1)).toEqual({ rows: [9, 10, 11, 12, 13], more: false });
  });
});

const record = (over: Partial<SendRecord> = {}): SendRecord => ({
  mobile: '9900011111', userId: 'u-ravi', userType: 'ASHA', pointId: 'p1', kind: 'scheduled', sendDate: '2026-12-16', ...over,
});

describe('the send records', () => {
  it('lets one scheduled send be claimed per date', async () => {
    expect(await claimSend(record())).toEqual(expect.any(Number));
    expect(await claimSend(record({ pointId: 'p2' }))).toBeNull();
    expect(await claimSend(record({ sendDate: '2026-12-23' }))).toEqual(expect.any(Number));
  });

  it('lets a point be broadcast to a reader once a day', async () => {
    expect(await claimSend(record({ kind: 'broadcast' }))).toEqual(expect.any(Number));
    expect(await claimSend(record({ kind: 'broadcast' }))).toBeNull();
    expect(await claimSend(record({ kind: 'broadcast', pointId: 'p2' }))).toEqual(expect.any(Number));
  });

  it('keeps a failed send in the history', async () => {
    const id = await claimSend(record());
    await finishSend(id!, 'failed');
    expect(await historyFor('9900011111')).toEqual({ sent: [{ pointId: 'p1', at: expect.any(String) }], lastScheduled: '2026-12-16' });
    expect(fakeSupabase.rows[0].status).toBe('failed');
  });

  it('does not count a chat send as a scheduled one', async () => {
    await recordSent([record({ kind: 'selected' }), record({ kind: 'default', pointId: 'p2' })]);
    const history = await historyFor('9900011111');
    expect(history.sent.map(s => s.pointId)).toEqual(['p1', 'p2']);
    expect(history.lastScheduled).toBeNull();
  });

  it('reads more than 1,000 records for one reader', async () => {
    await recordSent(Array.from({ length: 1500 }, (_, i) => record({ kind: 'selected', pointId: `p${i}` })));
    expect((await historyFor('9900011111')).sent).toHaveLength(1500);
  });

  it('lists the newest first, 50 to a page, filtered by type and status', async () => {
    await recordSent(Array.from({ length: 59 }, (_, i) => record({ kind: 'selected', pointId: `p${i}` })));
    await recordSent([record({ kind: 'selected', pointId: 'last', userType: 'CHO' })]);
    const first = await listSends({ page: 0 });
    expect(first.rows).toHaveLength(50);
    expect(first.more).toBe(true);
    expect(first.rows[0]).toMatchObject({ pointId: 'last', userType: 'CHO', status: 'sent', createdAt: expect.any(String) });
    const second = await listSends({ page: 1 });
    expect([second.rows.length, second.more]).toEqual([10, false]);
    expect((await listSends({ page: 0, userType: 'CHO' })).rows).toHaveLength(1);
    expect((await listSends({ page: 0, status: 'failed' })).rows).toHaveLength(0);
  });

  it('fails loudly when the database cannot be read or written', async () => {
    fakeSupabase.down = true;
    await expect(historyFor('9900011111')).rejects.toThrow('Supabase is down');
    await expect(claimSend(record())).rejects.toThrow('Supabase is down');
    await expect(recordSent([record()])).rejects.toThrow('Supabase is down');
    await expect(listSends({ page: 0 })).rejects.toThrow('Supabase is down');
  });
});

const consent = (over: Partial<ConsentRow> = {}): ConsentRow => ({
  userId: 'u-ravi', name: 'Ravi', registeredMobile: '9900011111', consentMobile: '9900011111', status: 'accepted',
  consentText: 'text', sentAt: '2026-12-01T00:00:00.000Z', acceptedAt: '2026-12-01T00:00:00.000Z', language: '', languageAt: '',
  invalidTries: 0, numbersTried: 0, repeats: 0, updatedAt: '', ...over,
});
const registration = (userId: string, mobile: string, userType: string) =>
  [userId, userId, '40', 'Male', mobile, '', 'India', 'Gujarat', 'Surat', userType];

describe('who receives content', () => {
  beforeEach(() => seedRegistrations(registration('u-ravi', '9900011111', 'ASHA')));

  it('is only accepted numbers that have not sent STOP', async () => {
    await saveConsent(consent({ language: 'hi' }));
    await saveConsent(consent({ userId: 'u-b', registeredMobile: '9900022222', consentMobile: '9900022222', status: 'sent' }));
    await saveConsent(consent({ userId: 'u-c', registeredMobile: '9900033333', consentMobile: '9900033333', status: 'stopped' }));
    await saveConsent(consent({ userId: 'u-d', registeredMobile: '9900044444', consentMobile: '9900044444' }));
    await setOptOut('9900044444', true);
    expect(await listReaders()).toEqual([{ mobile: '9900011111', userId: 'u-ravi', userType: 'ASHA', lang: 'hi' }]);
  });

  it('takes the newest record when a number is shared', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-01T00:00:00Z'));
    await saveConsent(consent());
    vi.setSystemTime(new Date('2026-12-02T00:00:00Z'));
    await saveConsent(consent({ userId: 'u-new', language: 'gu' }));
    vi.useRealTimers();
    expect(await listReaders()).toEqual([expect.objectContaining({ userId: 'u-new', lang: 'gu' })]);
  });

  it('finds the type after a new user id, and counts "Other: …" as Other', async () => {
    seedRegistrations(registration('u-again', '9900011111', 'Other: Volunteer'));
    await saveConsent(consent());
    expect(await listReaders()).toEqual([expect.objectContaining({ userType: 'Other', lang: 'en' })]);
  });
});

const PLAN_HEADER = ['user_type', 'frequency', 'point_ids', 'updated_at'];

describe('what a type receives', () => {
  beforeEach(() => {
    seedGuide();
    fakeSheet.seed('whatsapp_plan', [PLAN_HEADER, ['ASHA', 'monthly', '["s1","p3","p1"]', '']]);
  });

  it('follows the plan order, leaving out hidden points', async () => {
    const library = await loadLibrary();
    expect(library.frequencyFor('ASHA')).toBe('monthly');
    expect(library.itemsFor('ASHA', 'hi')).toEqual([
      { pointId: 's1', chapterId: 'second', chapterTitle: 'दूसरा', heading: 'ब', path: 'second/s1?lang=hi', url: `${SITE_URL}/guide/second/s1?lang=hi` },
      expect.objectContaining({ pointId: 'p1', chapterId: 'first', heading: 'મથાળું ૧' }),
    ]);
    expect(library.itemsFor('ASHA', 'en').map(i => i.heading)).toEqual(['S1', 'Heading 1']);
    expect(library.itemsFor('CHO', 'en')).toEqual([]);
  });

  it('puts a heading on one line', async () => {
    const points = fakeSheet.rows('points');
    points[1][6] = 'Line one\nline   two';
    fakeSheet.seed('points', points);
    expect((await loadLibrary()).itemsFor('ASHA', 'en')[1].heading).toBe('Line one line two');
  });

  it('fails when the Sheet cannot be read', async () => {
    fakeSheet.down = true;
    await expect(loadLibrary()).rejects.toThrow('Sheets is down');
  });
});
