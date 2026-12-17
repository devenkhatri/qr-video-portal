import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { isDue, istDate, listPage, nextPoint } from '@/lib/whatsapp/schedule';
import { claimSend, finishSend, historyFor, listSends, recordSent, type SendRecord } from '@/lib/whatsapp/sends';
import { loadLibrary } from '@/lib/whatsapp/library';
import { listReaders } from '@/lib/whatsapp/readers';
import { saveConsent, setOptOut, type ConsentRow } from '@/lib/whatsapp/store';
import { SITE_URL } from '@/lib/site';
import { GET as broadcastOptions, POST as broadcastPost } from '@/app/api/admin/whatsapp/broadcast/route';
import { GET as sendsGet } from '@/app/api/admin/whatsapp/sends/route';
import { GET as sendStatsGet } from '@/app/api/admin/whatsapp/sends/stats/route';
import { GET as sendDueGet, POST as sendDuePost } from '@/app/api/whatsapp/send-due/route';
import { broadcast } from '@/lib/whatsapp/broadcast';
import { POST as webhook } from '@/app/api/whatsapp/webhook/route';
import { sendDue } from '@/lib/whatsapp/sendDue';
import { handleContent } from '@/lib/whatsapp/chat';
import { handleInbound } from '@/lib/whatsapp/consent';
import { contentConfig, type Inbound, type ListRow, type Messenger } from '@/lib/whatsapp/messenger';
import { msg91Messenger, parseInbound } from '@/lib/whatsapp/msg91';
import { MENU_LABELS } from '@/lib/whatsapp/text';
import { invalidateGuideCache } from '@/lib/guide';
import { fakeSheet } from './helpers/fakeSheets';
import { request } from './helpers/http';
import { seedGuide, seedRegistrations } from './helpers/fixtures';
import { fakeSupabase } from './helpers/fakeSupabase';

const admin = vi.hoisted(() => ({ signedIn: true }));
const supabase = vi.hoisted(() => ({ configured: true }));
vi.mock('@/lib/adminAuth', () => ({ isAdminRequest: async () => admin.signedIn }));

vi.mock('@/lib/supabase', async () => {
  const { fakeSupabase } = await import('./helpers/fakeSupabase');
  return { getSupabase: () => (supabase.configured ? fakeSupabase.client : null) };
});

beforeEach(() => {
  fakeSupabase.reset();
  admin.signedIn = true;
  supabase.configured = true;
});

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

interface Sent { kind: 'list' | 'text' | 'other'; to: string; body: string; rows: ListRow[] }

function chatMessenger(fail = false) {
  const sent: Sent[] = [];
  const record = async (kind: Sent['kind'], to: string, body = '', rows: ListRow[] = []) => {
    if (fail) throw new Error('MSG91 is down');
    sent.push({ kind, to, body, rows });
  };
  const m: Messenger = {
    sendConsentTemplate: to => record('other', to),
    sendText: (to, text) => record('text', to, text),
    sendButtons: to => record('other', to),
    sendList: (to, body, _button, rows) => record('list', to, body, rows),
    sendUpdate: (to, lang, heading, path) => record('other', to, `${lang}|${heading}|${path}`),
  };
  return { m, sent };
}

const READER = '9900011111';
const msg = (over: Partial<Inbound>): Inbound => ({ from: READER, text: '', button: '', ...over });

async function reply(over: Partial<Inbound>) {
  const { m, sent } = chatMessenger();
  await handleContent(m, msg(over));
  return sent;
}

const ids = (sent: Sent[]) => sent[0].rows.map(r => r.id);

describe('choosing a point in the chat', () => {
  beforeEach(async () => {
    seedGuide();
    seedRegistrations(registration('u-ravi', READER, 'ASHA'));
    fakeSheet.seed('whatsapp_plan', [PLAN_HEADER, ['ASHA', 'weekly', '["p1","p2","s1"]', '']]);
    await saveConsent(consent());
  });

  it.each([{ text: 'hello' }, ...MENU_LABELS.map(button => ({ button }))])('lists the plan’s chapters for %j', async over => {
    const sent = await reply(over);
    expect(sent).toHaveLength(1);
    expect(ids(sent)).toEqual(['CH:first', 'CH:second']);
  });

  it('lists a chapter’s planned points', async () => {
    const sent = await reply({ button: 'CH:first' });
    expect(ids(sent)).toEqual(['PT:p1', 'PT:p2']);
    expect(sent[0].rows[0]).toEqual({ id: 'PT:p1', title: 'Heading 1', description: 'Heading 1' });
  });

  it('sends the chosen point with the next one, and records both', async () => {
    const sent = await reply({ button: 'PT:p1' });
    expect(sent).toHaveLength(1);
    expect(sent[0].body).toBe(
      `Heading 1\n${SITE_URL}/guide/first/p1?lang=en\n\nAlso for you:\nHeading 2\n${SITE_URL}/guide/first/p2?lang=en`
    );
    expect(fakeSupabase.rows.map(r => [r.kind, r.point_id, r.status, r.user_type])).toEqual([
      ['selected', 'p1', 'sent', 'ASHA'], ['default', 'p2', 'sent', 'ASHA'],
    ]);
  });

  it('leaves out the extra point when the plan has no other', async () => {
    fakeSheet.seed('whatsapp_plan', [PLAN_HEADER, ['ASHA', 'weekly', '["p1"]', '']]);
    expect((await reply({ button: 'PT:p1' }))[0].body).not.toContain('Also for you');
    expect(fakeSupabase.rows).toHaveLength(1);
  });

  it.each(['PT:p3', 'PT:gone', 'CH:hidden'])('answers an old list row %s with the chapters', async button => {
    expect(ids(await reply({ button }))).toEqual(['CH:first', 'CH:second']);
  });

  it('says so when the plan is empty', async () => {
    fakeSheet.seed('whatsapp_plan', [PLAN_HEADER]);
    expect((await reply({ text: 'hi' }))[0]).toMatchObject({ kind: 'text', body: 'There is nothing to share yet.' });
  });

  it('pages a long list', async () => {
    const n = Array.from({ length: 14 }, (_, i) => i + 1);
    fakeSheet.seed('chapters', [['chapter_id', 'order', 'title_en'], ...n.map(i => [`c${i}`, i, `Chapter ${i}`])]);
    fakeSheet.seed('points', [['point_id', 'chapter_id', 'order', 'heading_en'], ...n.map(i => [`q${i}`, `c${i}`, 1, 'x'.repeat(200)])]);
    invalidateGuideCache();
    fakeSheet.seed('whatsapp_plan', [PLAN_HEADER, ['ASHA', 'weekly', JSON.stringify(n.map(i => `q${i}`)), '']]);
    const first = await reply({ text: 'hi' });
    expect(ids(first)).toEqual([...n.slice(0, 9).map(i => `CH:c${i}`), 'MORE:CH:1']);
    expect(ids(await reply({ button: 'MORE:CH:1' }))).toEqual(n.slice(9).map(i => `CH:c${i}`));
    // An old "More" tap after the list has shrunk past that page
    expect(ids(await reply({ button: 'MORE:CH:5' }))).toEqual(ids(first));
    const [row] = (await reply({ button: 'CH:c1' }))[0].rows;
    expect([row.title.length, row.description.length]).toEqual([24, 72]);
  });

  it('answers in the reader’s language', async () => {
    await saveConsent(consent({ language: 'hi' }));
    const sent = await reply({ button: 'PT:s1' });
    expect(sent[0].body).toContain('आपके लिए एक और:');
    expect(sent[0].body).toContain('/guide/second/s1?lang=hi');
  });

  it('ignores anyone who is not an accepted, opted-in reader', async () => {
    expect(await reply({ from: '9900099999', text: 'hi' })).toEqual([]);
    await setOptOut(READER, true);
    expect(await reply({ text: 'hi' })).toEqual([]);
    await setOptOut(READER, false);
    await saveConsent(consent({ status: 'sent' }));
    expect(await reply({ text: 'hi' })).toEqual([]);
  });

  it('records nothing when the message cannot be sent, or the history cannot be read', async () => {
    await expect(handleContent(chatMessenger(true).m, msg({ button: 'PT:p1' }))).rejects.toThrow('MSG91');
    expect(fakeSupabase.rows).toEqual([]);
    fakeSupabase.down = true;
    const { m, sent } = chatMessenger();
    await expect(handleContent(m, msg({ button: 'PT:p1' }))).rejects.toThrow('Supabase');
    expect(sent).toEqual([]);
  });

  it('leaves STOP and consent taps to the consent conversation', async () => {
    const { m } = chatMessenger();
    expect(await handleInbound(m, msg({ text: 'STOP' }))).toBe(true);
    expect(await handleInbound(m, msg({ from: '9900099999', text: 'stop' }))).toBe(true);
    expect(await handleInbound(m, msg({ button: 'CONSENT_SAME' }))).toBe(true);
    expect(await handleInbound(m, msg({ text: 'hello' }))).toBe(false);
    expect(await handleInbound(m, msg({ button: 'PT:p1' }))).toBe(false);
    expect(await handleInbound(m, msg({ from: '9900088888', text: 'hello' }))).toBe(false);
  });
});

const ENV = {
  MSG91_AUTH_KEY: 'key', MSG91_WHATSAPP_NUMBER: '919000000000', MSG91_CONSENT_TEMPLATE: 'program_consent_v1',
  MSG91_TEMPLATE_NAMESPACE: 'ns', MSG91_WEBHOOK_SECRET: 'hook', MSG91_CONTENT_TEMPLATE: 'program_update_v1', CRON_SECRET: 'cron',
};

describe('content over MSG91', () => {
  const calls: { url: URL; body: string }[] = [];

  beforeEach(async () => {
    calls.length = 0;
    for (const [k, v] of Object.entries(ENV)) vi.stubEnv(k, v);
    vi.stubGlobal('fetch', async (url: string | URL, init: RequestInit) => {
      calls.push({ url: new URL(url), body: String(init.body) });
      return new Response('{"status":"success"}');
    });
    seedGuide();
    seedRegistrations(registration('u-ravi', READER, 'ASHA'));
    fakeSheet.seed('whatsapp_plan', [PLAN_HEADER, ['ASHA', 'weekly', '["p1"]', '']]);
    await saveConsent(consent());
  });
  afterEach(() => vi.unstubAllEnvs());

  const post = () =>
    webhook(request('/api/whatsapp/webhook', {
      headers: { 'x-webhook-secret': 'hook' },
      body: { customerNumber: `91${READER}`, integratedNumber: '919000000000', text: 'hi' },
    }));

  it('sends a list message', async () => {
    await msg91Messenger(contentConfig()!).sendList(READER, 'Choose', 'View list', [
      { id: 'CH:first', title: 'First', description: '' },
      { id: 'MORE:CH:1', title: 'More', description: 'd' },
    ]);
    expect(calls[0].url.href).toBe('https://control.msg91.com/api/v5/whatsapp/whatsapp-outbound-message/');
    expect(JSON.parse(calls[0].body)).toEqual({
      recipient_number: `91${READER}`,
      integrated_number: '919000000000',
      content_type: 'interactive',
      interactive: {
        type: 'list',
        body: { text: 'Choose' },
        action: { button: 'View list', sections: [{ title: 'View list', rows: [{ id: 'CH:first', title: 'First' }, { id: 'MORE:CH:1', title: 'More', description: 'd' }] }] },
      },
    });
  });

  it.each(['CH:first', 'PT:p1', 'MORE:PT:1:first'])('reads a tap on list row %s', id => {
    const interactive = JSON.stringify({ type: 'list_reply', list_reply: { id, title: 'Shown title' } });
    expect(parseInbound({ customerNumber: `91${READER}`, integratedNumber: '919000000000', interactive }, '919000000000')?.button).toBe(id);
  });

  it('answers a reader through the webhook', async () => {
    expect((await post()).status).toBe(200);
    expect(JSON.parse(calls[0].body).interactive.type).toBe('list');
  });

  it('stays silent when content delivery is not set up', async () => {
    vi.stubEnv('MSG91_CONTENT_TEMPLATE', '');
    expect(contentConfig()).toBeNull();
    expect((await post()).status).toBe(200);
    expect(calls).toEqual([]);
  });
});

const SECOND = '9900022222';
const day = (d: string) => new Date(`2026-12-${d}T04:30:00Z`);

describe('the daily run', () => {
  beforeEach(async () => {
    vi.useFakeTimers();
    vi.setSystemTime(day('01'));
    seedGuide();
    seedRegistrations(registration('u-ravi', READER, 'ASHA'), registration('u-b', SECOND, 'ASHA'));
    fakeSheet.seed('whatsapp_plan', [PLAN_HEADER, ['ASHA', 'weekly', '["p1","p2","s1"]', '']]);
    await saveConsent(consent());
  });
  afterEach(() => vi.useRealTimers());

  const second = () => saveConsent(consent({ userId: 'u-b', registeredMobile: SECOND, consentMobile: SECOND }));
  async function run(on: string, m = chatMessenger()) {
    vi.setSystemTime(day(on));
    return { counts: await sendDue(m.m), sent: m.sent.map(s => `${s.to} ${s.body}`) };
  }

  it('sends each due reader their next point, once per period', async () => {
    expect(await run('01')).toEqual({ counts: { sent: 1, failed: 0, remaining: 0 }, sent: [`${READER} en|Heading 1|first/p1?lang=en`] });
    expect((await run('01')).sent).toEqual([]);
    expect((await run('07')).sent).toEqual([]);
    expect((await run('08')).sent).toEqual([`${READER} en|Heading 2|first/p2?lang=en`]);
  });

  it('sends once when two runs overlap', async () => {
    const m = chatMessenger();
    await Promise.all([sendDue(m.m), sendDue(m.m)]);
    expect(m.sent).toHaveLength(1);
  });

  it('never retries a failed send', async () => {
    expect((await run('01', chatMessenger(true))).counts).toEqual({ sent: 0, failed: 1, remaining: 0 });
    expect((await run('02')).sent).toEqual([]);
    expect((await run('08')).sent).toEqual([`${READER} en|Heading 2|first/p2?lang=en`]);
  });

  /** Runs `during` while the first message is going out; the clock does not move. */
  const afterFirstSend = (during: () => Promise<unknown>) => {
    const m = chatMessenger();
    const send = m.m.sendUpdate;
    m.m.sendUpdate = async (...args) => {
      await send(...args);
      if (m.sent.length === 1) await during();
    };
    return m;
  };

  it('honours a STOP that arrives during the run', async () => {
    await second();
    const m = afterFirstSend(() => handleInbound(chatMessenger().m, msg({ from: SECOND, text: 'STOP' })));
    expect(await sendDue(m.m)).toMatchObject({ sent: 1 });
    expect(m.sent.map(x => x.to)).toEqual([READER]);
  });

  it('honours a STOP even when the Sheet’s stop list cannot be written', async () => {
    await second();
    fakeSheet.seed('whatsapp_optout', [['mobile', 'stopped_at']]);
    const append = fakeSheet.client.spreadsheets.values.append;
    const broken = vi.spyOn(fakeSheet.client.spreadsheets.values, 'append').mockImplementation(async args => {
      if (args.range.startsWith('whatsapp_optout')) throw new Error('quota');
      return append(args);
    });
    const m = afterFirstSend(() => handleInbound(chatMessenger().m, msg({ from: SECOND, text: 'STOP' })));
    expect(await sendDue(m.m)).toMatchObject({ sent: 1 });
    expect(m.sent).toHaveLength(1);
    broken.mockRestore();
  });

  it('honours a STOP from the registered phone when content goes to another number', async () => {
    await saveConsent(consent({ userId: 'u-b', registeredMobile: SECOND, consentMobile: '9900044444' }));
    const m = afterFirstSend(() => handleInbound(chatMessenger().m, msg({ from: SECOND, text: 'STOP' })));
    expect(await sendDue(m.m)).toMatchObject({ sent: 1 });
    expect(m.sent.map(x => x.to)).toEqual([READER]);
  });

  it('sends to a reader again after STOP and then START', async () => {
    await handleInbound(chatMessenger().m, msg({ text: 'STOP' }));
    expect((await run('01')).sent).toEqual([]);
    await handleInbound(chatMessenger().m, msg({ text: 'START' }));
    expect((await run('08')).sent).toEqual([`${READER} en|Heading 1|first/p1?lang=en`]);
  });

  it('does not let one person’s STOP block another reader’s number', async () => {
    await second();
    // The first reader names that number as their "other number", then sends STOP from their own phone
    await saveConsent(consent({ consentMobile: SECOND, status: 'sent' }));
    await handleInbound(chatMessenger().m, msg({ text: 'STOP' }));
    expect((await run('01')).sent.map(x => x.split(' ')[0])).toEqual([SECOND]);
  });

  it('still sees a STOP on the Sheet’s list when the send-time copy cannot be written', async () => {
    await second();
    fakeSupabase.stopsFail = true;
    const m = afterFirstSend(async () => {
      await handleInbound(chatMessenger().m, msg({ from: SECOND, text: 'STOP' }));
      vi.setSystemTime(Date.now() + 31_000);
    });
    expect(await sendDue(m.m)).toMatchObject({ sent: 1 });
    expect(m.sent).toHaveLength(1);
  });

  it('sends again after a STOP is withdrawn by confirming', async () => {
    await handleInbound(chatMessenger().m, msg({ text: 'STOP' }));
    expect((await run('01')).sent).toEqual([]);
    await handleInbound(chatMessenger().m, msg({ button: 'CONSENT_SAME' }));
    expect((await run('01')).sent).toHaveLength(1);
  });

  it('reads histories only for due readers, the longest waiting first, and counts only them', async () => {
    await run('01');
    await second();
    vi.setSystemTime(day('02'));
    const m = chatMessenger();
    expect(await sendDue(m.m, { deadline: Date.now() - 1 })).toEqual({ sent: 0, failed: 0, remaining: 1 });
    vi.setSystemTime(day('09'));
    await sendDue(m.m);
    expect(m.sent.map(x => x.to)).toEqual([SECOND, READER]);
  });

  it('sends nothing when the history cannot be read', async () => {
    fakeSupabase.down = true;
    const m = chatMessenger();
    await expect(sendDue(m.m)).rejects.toThrow('Supabase');
    expect(m.sent).toEqual([]);
  });

  it('leaves the rest for the next run at the deadline', async () => {
    await second();
    const m = chatMessenger();
    expect(await sendDue(m.m, { deadline: Date.now() - 1 })).toEqual({ sent: 0, failed: 0, remaining: 2 });
  });
});

describe('the scheduled endpoint', () => {
  beforeEach(async () => {
    for (const [k, v] of Object.entries(ENV)) vi.stubEnv(k, v);
    seedGuide();
    seedRegistrations(registration('u-ravi', READER, 'ASHA'));
    fakeSheet.seed('whatsapp_plan', [PLAN_HEADER, ['ASHA', 'weekly', '["p1"]', '']]);
    await saveConsent(consent({ language: 'gu' }));
    vi.stubGlobal('fetch', async () => new Response('{"status":"success"}'));
  });
  afterEach(() => vi.unstubAllEnvs());

  const call = (auth?: string) => request('/api/whatsapp/send-due', { headers: auth ? { authorization: auth } : {} });

  it.each([undefined, 'Bearer wrong', 'cron'])('refuses %s', async auth => {
    expect((await sendDueGet(call(auth))).status).toBe(401);
    expect(fakeSupabase.rows).toEqual([]);
  });

  it.each([sendDueGet, sendDuePost])('runs with the secret', async handler => {
    const res = await handler(call('Bearer cron'));
    expect([res.status, await res.json()]).toEqual([200, { sent: 1, failed: 0, remaining: 0 }]);
  });

  it('is off without its settings, and reports a failed run', async () => {
    fakeSupabase.down = true;
    expect((await sendDueGet(call('Bearer cron'))).status).toBe(500);
    vi.stubEnv('CRON_SECRET', '');
    expect((await sendDueGet(call('Bearer cron'))).status).toBe(503);
  });

  it('sends the update template in the reader’s language', async () => {
    const bodies: string[] = [];
    vi.stubGlobal('fetch', async (_url: string, init: RequestInit) => {
      bodies.push(String(init.body));
      return new Response('{"status":"success"}');
    });
    await msg91Messenger(contentConfig()!).sendUpdate(READER, 'gu', 'મથાળું', 'first/p1?lang=gu');
    expect(JSON.parse(bodies[0]).payload.template).toEqual({
      name: 'program_update_v1',
      language: { code: 'gu', policy: 'deterministic' },
      namespace: 'ns',
      to_and_components: [{
        to: [`91${READER}`],
        components: { body_1: { type: 'text', value: 'મથાળું' }, button_1: { subtype: 'url', type: 'text', value: 'first/p1?lang=gu' } },
      }],
    });
  });
});

describe('send now', () => {
  beforeEach(async () => {
    vi.useFakeTimers();
    vi.setSystemTime(day('01'));
    seedGuide();
    seedRegistrations(registration('u-ravi', READER, 'ASHA'), registration('u-b', SECOND, 'ASHA'), registration('u-c', '9900033333', 'CHO'));
    fakeSheet.seed('whatsapp_plan', [PLAN_HEADER, ['ASHA', 'weekly', '["p1","p2","s1"]', '']]);
    await saveConsent(consent());
    await saveConsent(consent({ userId: 'u-b', registeredMobile: SECOND, consentMobile: SECOND, language: 'gu' }));
    await saveConsent(consent({ userId: 'u-c', registeredMobile: '9900033333', consentMobile: '9900033333' }));
  });
  afterEach(() => vi.useRealTimers());

  it('sends the chosen point to that type only, in each reader’s language', async () => {
    const m = chatMessenger();
    expect(await broadcast(m.m, 'ASHA', 'p2')).toEqual({ sent: 2, failed: 0, skipped: 0, remaining: 0 });
    expect(m.sent.map(s => `${s.to} ${s.body}`)).toEqual([
      `${READER} en|Heading 2|first/p2?lang=en`,
      `${SECOND} gu|Heading 2|first/p2?lang=gu`,
    ]);
    expect(fakeSupabase.rows.map(r => r.kind)).toEqual(['broadcast', 'broadcast']);
  });

  it('sends a point once a day however often it is pressed', async () => {
    const m = chatMessenger();
    await Promise.all([broadcast(m.m, 'ASHA', 'p2'), broadcast(m.m, 'ASHA', 'p2')]);
    expect(m.sent).toHaveLength(2);
    expect(await broadcast(m.m, 'ASHA', 'p2')).toEqual({ sent: 0, failed: 0, skipped: 2, remaining: 0 });
  });

  it('does not retry a failed send', async () => {
    expect(await broadcast(chatMessenger(true).m, 'ASHA', 'p2')).toMatchObject({ failed: 2, sent: 0 });
    const m = chatMessenger();
    expect(await broadcast(m.m, 'ASHA', 'p2')).toMatchObject({ skipped: 2 });
    expect(m.sent).toEqual([]);
  });

  it('leaves the schedule alone, and counts as sent for the next point', async () => {
    await broadcast(chatMessenger().m, 'ASHA', 'p1');
    const m = chatMessenger();
    await sendDue(m.m);
    expect(m.sent[0].body).toBe('en|Heading 2|first/p2?lang=en');
  });

  it('honours a STOP that arrives during the run', async () => {
    const m = chatMessenger();
    const first = m.m.sendUpdate;
    m.m.sendUpdate = async (...args) => {
      await first(...args);
      if (m.sent.length === 1) await handleInbound(chatMessenger().m, msg({ from: SECOND, text: 'STOP' }));
    };
    expect(await broadcast(m.m, 'ASHA', 'p2')).toMatchObject({ sent: 1 });
    expect(m.sent).toHaveLength(1);
  });

  it('says how many are left at the deadline', async () => {
    expect(await broadcast(chatMessenger().m, 'ASHA', 'p2', { deadline: Date.now() - 1 })).toMatchObject({ sent: 0, remaining: 2 });
  });

  it('refuses a point outside the type’s plan, and an unknown type', async () => {
    const m = chatMessenger();
    await expect(broadcast(m.m, 'CHO', 'p1')).rejects.toMatchObject({ status: 400 });
    await expect(broadcast(m.m, 'Alien', 'p1')).rejects.toMatchObject({ status: 400 });
    expect(m.sent).toEqual([]);
  });

  it('sends nothing when the database is down', async () => {
    fakeSupabase.down = true;
    const m = chatMessenger();
    await expect(broadcast(m.m, 'ASHA', 'p2')).rejects.toThrow('Supabase');
    expect(m.sent).toEqual([]);
  });

  describe('from Admin', () => {
    beforeEach(() => {
      for (const [k, v] of Object.entries(ENV)) vi.stubEnv(k, v);
      vi.stubGlobal('fetch', async () => new Response('{"status":"success"}'));
    });
    afterEach(() => vi.unstubAllEnvs());

    const press = (body: unknown) => broadcastPost(request('/api/admin/whatsapp/broadcast', { body }));

    it('offers each type its readers and plan', async () => {
      const body = await (await broadcastOptions()).json();
      expect(body.on).toBe(true);
      expect(body.types).toHaveLength(9);
      expect(body.types.find((t: { userType: string }) => t.userType === 'ASHA')).toEqual({
        userType: 'ASHA', readers: 2,
        points: [{ id: 'p1', heading: 'Heading 1' }, { id: 'p2', heading: 'Heading 2' }, { id: 's1', heading: 'S1' }],
      });
    });

    it('sends and returns the counts', async () => {
      const res = await press({ userType: 'ASHA', pointId: 'p2' });
      expect([res.status, await res.json()]).toEqual([200, { sent: 2, failed: 0, skipped: 0, remaining: 0 }]);
    });

    it('refuses visitors who are not signed in', async () => {
      admin.signedIn = false;
      expect((await broadcastOptions()).status).toBe(401);
      expect((await press({ userType: 'ASHA', pointId: 'p2' })).status).toBe(401);
      expect(fakeSupabase.rows).toEqual([]);
    });

    it('rejects a point outside the plan, and says when sending is off', async () => {
      expect((await press({ userType: 'CHO', pointId: 'p1' })).status).toBe(400);
      vi.stubEnv('CRON_SECRET', '');
      expect((await press({ userType: 'ASHA', pointId: 'p2' })).status).toBe(503);
      expect((await (await broadcastOptions()).json()).on).toBe(false);
    });
  });
});

describe('the sends list in Admin', () => {
  beforeEach(async () => {
    vi.useFakeTimers();
    vi.setSystemTime(day('01'));
    seedGuide();
    await saveConsent(consent({ name: 'Ravi Old' }));
    vi.setSystemTime(day('02'));
    await saveConsent(consent({ userId: 'u-new', name: 'Ravi' }));
    await recordSent([record({ kind: 'selected', pointId: 'p1' })]);
    vi.setSystemTime(day('03'));
    await recordSent([record({ kind: 'default', pointId: 'gone', userType: 'CHO' })]);
    vi.setSystemTime(day('04'));
    await claimSend(record({ kind: 'broadcast', pointId: 'p3' }));
  });
  afterEach(() => vi.useRealTimers());

  const list = async (query = '') => (await sendsGet(request(`/api/admin/whatsapp/sends${query}`))).json();

  it('shows name, masked mobile and heading, newest first', async () => {
    const body = await list();
    expect(body.more).toBe(false);
    expect(body.rows).toEqual([
      // p3 is hidden from readers but still has its heading
      { at: day('04').toISOString(), name: 'Ravi', maskedMobile: '••••••1111', userType: 'ASHA', point: 'Hidden point', kind: 'broadcast', status: 'unknown' },
      { at: day('03').toISOString(), name: 'Ravi', maskedMobile: '••••••1111', userType: 'CHO', point: 'gone', kind: 'default', status: 'sent' },
      { at: day('02').toISOString(), name: 'Ravi', maskedMobile: '••••••1111', userType: 'ASHA', point: 'Heading 1', kind: 'selected', status: 'sent' },
    ]);
    expect(JSON.stringify(body)).not.toContain(READER);
  });

  it('filters by user type and status, and pages', async () => {
    expect((await list('?userType=CHO')).rows).toHaveLength(1);
    expect((await list('?status=unknown')).rows.map((r: { kind: string }) => r.kind)).toEqual(['broadcast']);
    expect((await list('?page=1')).rows).toEqual([]);
  });

  it('refuses visitors who are not signed in', async () => {
    admin.signedIn = false;
    expect((await sendsGet(request('/api/admin/whatsapp/sends'))).status).toBe(401);
    expect((await sendStatsGet(request('/api/admin/whatsapp/sends/stats'))).status).toBe(401);
  });

  describe('the figures', () => {
    const stats = async () => (await sendStatsGet(request('/api/admin/whatsapp/sends/stats'))).json();

    it('counts the last 7 days: sent, failed, with no outcome, and the readers reached', async () => {
      const failed = await claimSend(record({ kind: 'broadcast', pointId: 'p1', mobile: '9900022222' }));
      await finishSend(failed!, 'failed');
      vi.setSystemTime(day('05'));
      // 2 sent to one reader, 1 failed to another, 1 claimed with no outcome
      expect(await stats()).toEqual({ days: 7, sent: 2, failed: 1, unknown: 1, readers: 1 });
    });

    it('leaves out sends older than 7 days', async () => {
      vi.setSystemTime(day('20'));
      expect(await stats()).toEqual({ days: 7, sent: 0, failed: 0, unknown: 0, readers: 0 });
    });

    it('says so when Supabase is not set up', async () => {
      supabase.configured = false;
      expect(await stats()).toEqual({ off: true });
    });

    it('gives an error, never zeros, when the database cannot be read', async () => {
      fakeSupabase.down = true;
      const res = await sendStatsGet(request('/api/admin/whatsapp/sends/stats'));
      expect(res.status).toBe(500);
      expect((await res.json()).sent).toBeUndefined();
    });
  });

  it('says so when Supabase is not set up', async () => {
    supabase.configured = false;
    expect(await list()).toEqual({ rows: [], more: false, off: true });
  });

  it('gives an error, never an empty list, when the database cannot be read', async () => {
    fakeSupabase.down = true;
    const res = await sendsGet(request('/api/admin/whatsapp/sends'));
    expect(res.status).toBe(500);
    expect((await res.json()).rows).toBeUndefined();
  });
});
