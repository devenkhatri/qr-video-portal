import { beforeEach, describe, expect, it, vi } from 'vitest';
import { GET, PATCH, POST, PUT } from '@/app/api/admin/screening/questions/route';
import { GET as getResults } from '@/app/api/admin/screening/route';
import { diffQuestion } from '@/lib/screeningDiff';
import { getScreeningConfig, invalidateScreeningConfigCache } from '@/lib/screeningConfig';
import type { AdminScreeningQuestion } from '@/types/screeningAdmin';
import { fakeSheet } from './helpers/fakeSheets';
import { fakeSupabase } from './helpers/fakeSupabase';
import { seedGuide } from './helpers/fixtures';
import { request } from './helpers/http';

vi.mock('next/headers', () => ({ cookies: () => ({ get: () => undefined }) }));
vi.mock('@/lib/adminAuth', () => ({ isAdminRequest: async () => true }));
const supabase = vi.hoisted(() => ({ configured: true }));
vi.mock('@/lib/supabase', async () => {
  const { fakeSupabase } = await import('./helpers/fakeSupabase');
  return { getSupabase: () => (supabase.configured ? fakeSupabase.client : null) };
});

const TAB = 'screening_questions';
// The tab as it is today: no order or active columns
const HEADER = ['id', 'weight', 'text_gu', 'text_hi', 'text_en', 'image_urls_gu', 'image_urls_hi', 'image_urls_en',
  'video_url_gu', 'video_url_hi', 'video_url_en', 'point_id', 'images_only'];
const row = (id: string, weight: string, en: string) => [id, weight, '', '', en, '', '', '', '', '', '', '', ''];

beforeEach(() => {
  supabase.configured = true;
  fakeSupabase.reset();
  seedGuide();
  fakeSheet.seed(TAB, [HEADER, row('1', '1', 'First'), row('2', '4', 'Second')]);
  invalidateScreeningConfigCache();
});

const send = async (handler: typeof POST, method: string, body: unknown) => {
  const res = await handler(request('/api/admin/screening/questions', { method, body, headers: { 'x-forwarded-for': '1.2.3.4' } }));
  return { status: res.status, body: await res.json() };
};
const list = async () => (await (await GET()).json()) as { questions: AdminScreeningQuestion[]; readOnlyReason?: string };
const find = async (id: number) => (await list()).questions.find(q => q.id === id)!;
const cell = (id: string, column: string) => {
  const [header, ...rows] = fakeSheet.rows(TAB);
  return rows.find(r => r[0] === id)?.[header.indexOf(column)] ?? '';
};
const data = (over: Record<string, unknown> = {}) => ({ weight: 4, text: { en: 'New question' }, ...over });
const create = (over?: Record<string, unknown>) => send(POST, 'POST', { data: data(over) });
const edit = async (id: number, over: Record<string, unknown>) =>
  send(PUT, 'PUT', { id, data: data(over), expected: await find(id) });
const toggle = async (id: number, active: boolean) => send(PATCH, 'PATCH', { id, active, expected: await find(id) });
const asked = async () => (await getScreeningConfig()).questions.map(q => q.id);

describe('validation', () => {
  it.each([
    ['a weight of 0', { weight: 0 }],
    ['a fractional weight', { weight: 1.5 }],
    ['no text', { text: {} }],
    ['a point that does not exist', { pointId: 'nope' }],
    ['a video that is not on YouTube', { videoUrls: { en: 'https://example.com/v' } }],
    ['an image link with a space', { imageUrls: { en: ['https://x.test/a b.png'] } }],
  ])('rejects %s without writing or auditing', async (_name, over) => {
    expect((await create(over)).status).toBe(400);
    expect(fakeSheet.writes).toEqual([]);
    expect(fakeSupabase.audit).toEqual([]);
  });
});

describe('adding and editing', () => {
  it('stores every column, adds the missing headers and shows readers at once', async () => {
    expect(await asked()).toEqual([1, 2]);
    const res = await create({
      text: { gu: 'ગુ', hi: 'हि', en: '=1+1' },
      pointId: 'p1',
      imagesOnly: true,
      imageUrls: { en: ['https://x.test/a.png', 'https://x.test/b.png'] },
      videoUrls: { en: 'https://youtu.be/dQw4w9WgXcQ' },
    });
    expect(res.status).toBe(200);
    const id = String(res.body.id);
    expect(fakeSheet.rows(TAB)[0]).toEqual([...HEADER, 'active']);
    expect(cell(id, 'text_en')).toBe('=1+1');
    expect(cell(id, 'text_gu')).toBe('ગુ');
    expect(cell(id, 'point_id')).toBe('p1');
    expect(cell(id, 'images_only')).toBe('TRUE');
    expect(cell(id, 'image_urls_en')).toBe('https://x.test/a.png\nhttps://x.test/b.png');
    expect(cell(id, 'video_url_en')).toBe('https://youtu.be/dQw4w9WgXcQ');
    expect(cell(id, 'active')).toBe('TRUE');
    expect(await asked()).toEqual([1, 2, Number(id)]);
  });

  it('never reuses an id, including the built-in ones', async () => {
    const first = (await create()).body.id;
    expect(first).toBe(14);
    await toggle(first, false);
    expect((await create()).body.id).toBe(15);
  });

  it('keeps columns it does not know about, and other rows', async () => {
    fakeSheet.seed(TAB, [[...HEADER, 'note'], [...row('1', '1', 'First'), 'keep me'], [...row('2', '4', 'Second'), 'and me']]);
    expect((await edit(1, { weight: 2, text: { en: 'Changed' } })).status).toBe(200);
    expect(cell('1', 'note')).toBe('keep me');
    expect(cell('1', 'weight')).toBe('2');
    expect(cell('2', 'text_en')).toBe('Second');
  });

  it('refuses a save over a question that changed since it was opened', async () => {
    const stale = await find(1);
    await edit(1, { text: { en: 'Someone else' } });
    const writes = fakeSheet.writes.length;
    const res = await send(PUT, 'PUT', { id: 1, data: data(), expected: stale });
    expect(res.status).toBe(409);
    expect(fakeSheet.writes).toHaveLength(writes);
  });

  it('gives 404 for an unknown id', async () => {
    expect((await send(PUT, 'PUT', { id: 99, data: data(), expected: await find(1) })).status).toBe(404);
  });
});

describe('on and off', () => {
  it('offers no way to reorder', async () => {
    const res = await send(PATCH, 'PATCH', { id: 2, direction: 'up', expectedIds: [1, 2] });
    expect(res.status).toBe(400);
    expect(fakeSheet.writes).toEqual([]);
    expect(await asked()).toEqual([1, 2]);
  });

  it('turns a question off and on again', async () => {
    await toggle(1, false);
    expect(await asked()).toEqual([2]);
    await toggle(1, true);
    expect(await asked()).toEqual([1, 2]);
  });

  it('keeps the last question on', async () => {
    await toggle(1, false);
    expect((await toggle(2, false)).status).toBe(409);
    expect(await asked()).toEqual([2]);
  });
});

describe('rows readers skip', () => {
  it('lists bad and repeated rows with the reason instead of dropping them', async () => {
    fakeSheet.seed(TAB, [HEADER, row('1', '1', 'Fine'), row('2', '0', 'No weight'), row('3', '1', 'A'), row('3', '1', 'B'), row('x', '1', 'No id')]);
    const { questions } = await list();
    expect(questions).toHaveLength(5);
    expect(questions[1]).toMatchObject({ id: 2, problem: expect.stringMatching(/weight/i) });
    expect(questions[1].locked).toBeFalsy();
    expect(questions.filter(q => q.id === 3).every(q => q.locked && /twice|used/i.test(q.problem!))).toBe(true);
    expect(questions[4]).toMatchObject({ locked: true });
    // A bad row can be repaired here
    expect((await edit(2, {})).status).toBe(200);
  });

  it.each([
    ['missing', null],
    ['empty', [HEADER]],
  ])('is read-only when the tab is %s', async (_name, rows) => {
    fakeSheet.reset();
    seedGuide();
    if (rows) fakeSheet.seed(TAB, rows);
    expect((await list()).readOnlyReason).toBeTruthy();
    expect((await create()).status).toBe(503);
    expect(fakeSheet.writes).toEqual([]);
  });
});

describe('audit', () => {
  it('records who it came from, and the question before and after', async () => {
    await edit(1, { text: { en: 'Changed' } });
    expect(fakeSupabase.audit).toHaveLength(1);
    expect(fakeSupabase.audit[0]).toMatchObject({
      action: 'screening_question.update',
      target_type: 'screening_question',
      target_id: '1',
      ip: '1.2.3.4',
      details: { before: { text: { en: 'First' } }, after: { text: { en: 'Changed' } } },
    });
  });

  it('names each kind of change', async () => {
    const id = (await create()).body.id;
    await toggle(id, false);
    await toggle(id, true);
    expect(fakeSupabase.audit.map(a => a.action)).toEqual(
      ['create', 'off', 'on'].map(a => `screening_question.${a}`)
    );
  });

  it.each([
    ['fails', () => (fakeSupabase.down = true)],
    ['is not set up', () => (supabase.configured = false)],
  ])('saves nothing when the audit %s', async (_name, breakIt) => {
    const expected = await find(1);
    breakIt();
    const res = await send(PUT, 'PUT', { id: 1, data: data(), expected });
    expect(res.status).toBe(503);
    expect(fakeSheet.writes).toEqual([]);
  });
});

describe('what the confirm step shows', () => {
  const langs = { gu: '', hi: '', en: '' };
  const q = {
    weight: 1,
    text: { ...langs, en: 'First' },
    pointId: '',
    imagesOnly: false,
    imageUrls: { gu: [], hi: [], en: [] },
    videoUrls: { ...langs },
  };

  it('lists only what changed, language by language', () => {
    const after = { ...q, weight: 4, text: { ...q.text, gu: 'નવું' } };
    expect(diffQuestion(q, after)).toEqual([
      { label: 'Weight', before: '1', after: '4' },
      { label: 'Question (Gujarati)', before: '', after: 'નવું' },
    ]);
    expect(diffQuestion(q, q)).toEqual([]);
  });

  it('lists every filled field of a new question', () => {
    expect(diffQuestion(null, q).map(r => r.label)).toEqual(['Weight', 'Question (English)']);
  });
});

describe('when Google refuses reads for a minute', () => {
  const overQuota = () =>
    vi.spyOn(fakeSheet.client.spreadsheets.values, 'get').mockRejectedValue(Object.assign(new Error('Quota exceeded'), { code: 429 }));

  it.each([
    ['results', getResults],
    ['questions', GET],
  ])('says so on the %s screen', async (_name, handler) => {
    const spy = overQuota();
    const res = await handler();
    expect(res.status).toBe(429);
    expect((await res.json()).error).toMatch(/wait a minute/i);
    spy.mockRestore();
  });
});
