import { beforeEach, describe, expect, it, vi } from 'vitest';
import { GET, PUT } from '@/app/api/admin/whatsapp/plan/route';
import { loadPlanScreen, savePlan } from '@/lib/whatsapp/plan';
import { movePoint, togglePoint } from '@/lib/whatsapp/planKeys';
import { fakeSheet } from './helpers/fakeSheets';
import { seedGuide } from './helpers/fixtures';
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
