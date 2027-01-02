import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanCamp, localDate, newCamp, type CampFields } from '@/lib/campFields';
import { assignCamp, assignable, listCamps, saveCamps } from '@/lib/camps';
import type { Staff } from '@/lib/staffAuth';
import { fakeSheet } from './helpers/fakeSheets';
import { fakeSupabase } from './helpers/fakeSupabase';

vi.mock('@/lib/supabase', async () => {
  const { fakeSupabase } = await import('./helpers/fakeSupabase');
  return { getSupabase: () => fakeSupabase.client };
});

const CREATOR: Staff = { id: 'u-creator', email: 'creator@x.in', role: 'camp_creator', district: 'Mehsana' };
const OTHER: Staff = { ...CREATOR, id: 'u-other', email: 'other@x.in' };
const MANAGER: Staff = { id: 'u-manager', email: 'manager@x.in', role: 'manager', district: null };

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const camp = (n: number, change: Partial<CampFields> = {}): CampFields => ({
  id: id(n), date: '2027-01-02', country: 'India', state: 'Gujarat', district: 'Mehsana', taluka: 'Visnagar',
  phc: 'Jagudan', village: '', campType: 'all', organiser: '', supporter: '', ...change,
});
const rows = () => fakeSheet.rows('camps');

beforeEach(() => fakeSupabase.reset());

describe('camp fields', () => {
  it('accepts a full camp and trims extra spaces', () => {
    const result = cleanCamp(camp(1, { district: '  Mehsana  ', phc: 'Jagudan   North' }));
    expect(result).toEqual({ camp: camp(1, { district: 'Mehsana', phc: 'Jagudan North' }) });
  });

  it('names the missing required field', () => {
    expect(cleanCamp(camp(1, { taluka: ' ' }))).toEqual({ error: 'Enter the taluka.' });
    expect(cleanCamp(camp(1, { phc: '' }))).toEqual({ error: 'Enter the PHC.' });
  });

  it('limits the length of each field', () => {
    expect(cleanCamp(camp(1, { district: 'x'.repeat(61) }))).toEqual({ error: 'Keep the district to 60 characters.' });
    expect(cleanCamp(camp(1, { organiser: 'x'.repeat(101) }))).toEqual({ error: 'Keep the organiser to 100 characters.' });
  });

  it('refuses an impossible date', () => {
    for (const date of ['2027-02-30', '02-01-2027', '']) {
      expect(cleanCamp(camp(1, { date }))).toEqual({ error: 'Enter a valid date.' });
    }
  });

  it('refuses an id that is not a UUID and an unknown camp type', () => {
    expect(cleanCamp(camp(1, { id: 'camp-1' }))).toHaveProperty('error');
    expect(cleanCamp(camp(1, { campType: 'children' as CampFields['campType'] }))).toEqual({ error: 'Choose a camp type.' });
    expect(cleanCamp(null)).toHaveProperty('error');
  });

  describe('in India', () => {
    const zone = process.env.TZ;
    beforeEach(() => void (process.env.TZ = 'Asia/Kolkata'));
    afterEach(() => void (process.env.TZ = zone));

    it('dates a camp by the local day just after midnight', () => {
      expect(localDate(new Date('2027-01-01T19:00:00Z'))).toBe('2027-01-02');
      expect(newCamp(new Date('2027-01-01T19:00:00Z'), 'Mehsana')).toMatchObject({
        date: '2027-01-02', country: 'India', state: 'Gujarat', district: 'Mehsana', campType: 'all',
      });
    });
  });
});

describe('saving camps', () => {
  it('creates the tab and one row on the first save', async () => {
    const [result] = await saveCamps(CREATOR, [camp(1)], null);
    expect(result).toMatchObject({ id: id(1), ok: true, camp: { createdBy: 'u-creator', phc: 'Jagudan' } });
    expect(rows()).toHaveLength(2);
    expect(rows()[0][0]).toBe('camp_id');
  });

  it('updates the same row when the same camp is sent again', async () => {
    const [first] = await saveCamps(CREATOR, [camp(1)], null);
    await saveCamps(CREATOR, [camp(1, { village: 'Jagudan' })], null);
    const [saved] = await listCamps(CREATOR);
    expect(rows()).toHaveLength(2);
    expect(saved.village).toBe('Jagudan');
    expect(first.ok && saved.createdAt === first.camp.createdAt).toBe(true);
  });

  it('records nothing and writes nothing when nothing changed', async () => {
    await saveCamps(CREATOR, [camp(1)], null);
    const writes = fakeSheet.writes.length;
    const audited = fakeSupabase.audit.length;
    const [again] = await saveCamps(CREATOR, [camp(1)], null);
    expect(again.ok).toBe(true);
    expect(fakeSheet.writes).toHaveLength(writes);
    expect(fakeSupabase.audit).toHaveLength(audited);
  });

  it('records a create and a later change in the audit log', async () => {
    await saveCamps(CREATOR, [camp(1)], '10.0.0.1');
    await saveCamps(CREATOR, [camp(1, { village: 'Jagudan' })], '10.0.0.1');
    expect(fakeSupabase.audit.map(a => [a.action, a.target_type, a.target_id, a.actor_email])).toEqual([
      ['camp.create', 'camp', id(1), 'creator@x.in'],
      ['camp.update', 'camp', id(1), 'creator@x.in'],
    ]);
  });

  it('saves nothing when the change cannot be recorded', async () => {
    fakeSupabase.auditFails = true;
    await expect(saveCamps(CREATOR, [camp(1)], null)).rejects.toThrow('could not be recorded');
    expect(rows().slice(1)).toEqual([]);
  });

  it('keeps the creator when a manager corrects a camp', async () => {
    await saveCamps(CREATOR, [camp(1)], null);
    await saveCamps(MANAGER, [camp(1, { taluka: 'Kadi' })], null);
    expect(await listCamps(CREATOR)).toMatchObject([{ taluka: 'Kadi', createdBy: 'u-creator' }]);
  });

  it("refuses a camp creator changing another's camp", async () => {
    await saveCamps(CREATOR, [camp(1)], null);
    const results = await saveCamps(OTHER, [camp(1, { taluka: 'Kadi' })], null);
    expect(results).toEqual([{ id: id(1), ok: false, status: 404, error: 'No such camp.' }]);
    expect((await listCamps(CREATOR))[0].taluka).toBe('Visnagar');
  });

  it('saves the good camps when one in the batch is wrong', async () => {
    const results = await saveCamps(CREATOR, [camp(1), camp(2, { district: '' })], null);
    expect(results).toMatchObject([{ id: id(1), ok: true }, { id: id(2), ok: false, status: 400, error: 'Enter the district.' }]);
    expect(rows()).toHaveLength(2);
  });

  it('refuses more than 50 at once, and anything that is not a list', async () => {
    const many = Array.from({ length: 51 }, (_, i) => camp(i));
    await expect(saveCamps(CREATOR, many, null)).rejects.toMatchObject({ status: 400, message: 'Send up to 50 camps at a time.' });
    await expect(saveCamps(CREATOR, camp(1), null)).rejects.toMatchObject({ status: 400 });
  });

  it('keeps a column the app does not know', async () => {
    await saveCamps(CREATOR, [camp(1)], null);
    const [header, row] = rows();
    fakeSheet.seed('camps', [[...header, 'notes'], [...row, ...Array(header.length - row.length).fill(''), 'bring forms']]);
    await saveCamps(CREATOR, [camp(1, { village: 'Jagudan' })], null);
    expect(rows()[1][header.length]).toBe('bring forms');
    expect(rows()[1][header.indexOf('village')]).toBe('Jagudan');
  });

  it('adds a column that someone removed', async () => {
    fakeSheet.seed('camps', [['camp_id', 'date']]);
    await saveCamps(CREATOR, [camp(1)], null);
    expect(rows()[0]).toContain('supporter');
    expect(await listCamps(CREATOR)).toMatchObject([{ phc: 'Jagudan' }]);
  });

  it('stores a value that looks like a formula as text', async () => {
    await saveCamps(CREATOR, [camp(1)], null);
    const append = vi.spyOn(fakeSheet.client.spreadsheets.values, 'append');
    await saveCamps(CREATOR, [camp(2, { organiser: '=1+1' })], null);
    expect(append.mock.calls[0][0]).toMatchObject({ valueInputOption: 'RAW' });
    expect((await listCamps(CREATOR)).find(c => c.id === id(2))?.organiser).toBe('=1+1');
    append.mockRestore();
  });
});

describe('two people changing one camp', () => {
  const edited = (ago: number, change: Partial<CampFields>) => ({ ...camp(1, change), editedMsAgo: ago });
  const DAY = 24 * 60 * 60 * 1000;

  it('does not let an edit made before the newest change overwrite it', async () => {
    await saveCamps(CREATOR, [camp(1)], null);
    await saveCamps(MANAGER, [camp(1, { phc: 'Kadi' })], null);
    const [result] = await saveCamps(CREATOR, [edited(DAY, { village: 'Typed yesterday' })], null);
    expect(result).toMatchObject({ ok: false, status: 409 });
    expect(!result.ok && result.error).toContain('PHC is now "Kadi"');
    expect(await listCamps(MANAGER)).toMatchObject([{ phc: 'Kadi', village: '' }]);
  });

  it('takes an edit made after it', async () => {
    await saveCamps(CREATOR, [edited(DAY, {})], null);
    const [result] = await saveCamps(MANAGER, [edited(0, { phc: 'Kadi' })], null);
    expect(result.ok).toBe(true);
  });

  it('dates a change by when it was made, not when it arrived', async () => {
    const before = Date.now();
    const [result] = await saveCamps(CREATOR, [edited(3_600_000, {})], null);
    const updated = result.ok ? Date.parse(result.camp.updatedAt) : 0;
    expect(before - updated).toBeGreaterThan(3_590_000);
    expect(before - updated).toBeLessThan(3_610_000);
  });
});

describe('writing to the Sheet', () => {
  it('sends nothing for a column it does not know, so a formula there survives', async () => {
    await saveCamps(CREATOR, [camp(1)], null);
    const [header, row] = rows();
    fakeSheet.seed('camps', [[...header, 'count'], [...row, ...Array(header.length - row.length).fill(''), '=1+1']]);
    const update = vi.spyOn(fakeSheet.client.spreadsheets.values, 'batchUpdate');
    await saveCamps(CREATOR, [camp(1, { village: 'Jagudan' })], null);
    const sent = update.mock.calls[0][0].requestBody.data[0].values[0];
    expect(sent[header.length]).toBeNull();
    update.mockRestore();
  });

  it('adds new camps as new rows, never over what follows the table', async () => {
    await saveCamps(CREATOR, [camp(1)], null);
    const append = vi.spyOn(fakeSheet.client.spreadsheets.values, 'append');
    await saveCamps(CREATOR, [camp(2)], null);
    expect(append.mock.calls[0][0]).toMatchObject({ insertDataOption: 'INSERT_ROWS' });
    append.mockRestore();
  });
});

describe('listing camps', () => {
  it('shows a camp creator only their own camps', async () => {
    await saveCamps(CREATOR, [camp(1)], null);
    await saveCamps(OTHER, [camp(2)], null);
    expect((await listCamps(CREATOR)).map(c => c.id)).toEqual([id(1)]);
  });

  it('shows a manager every camp, newest date first', async () => {
    await saveCamps(CREATOR, [camp(1)], null);
    await saveCamps(OTHER, [camp(2, { date: '2027-03-01' })], null);
    expect((await listCamps(MANAGER)).map(c => c.id)).toEqual([id(2), id(1)]);
  });

  it('shows only the newest row when an id appears twice', async () => {
    await saveCamps(CREATOR, [camp(1)], null);
    const [header, row] = rows();
    const older = [...row];
    older[header.indexOf('taluka')] = 'Old';
    older[header.indexOf('updated_at')] = '2026-01-01T00:00:00.000Z';
    fakeSheet.seed('camps', [header, row, older]);
    expect(await listCamps(MANAGER)).toMatchObject([{ taluka: 'Visnagar' }]);
  });

  it('is empty before the tab exists', async () => {
    expect(await listCamps(MANAGER)).toEqual([]);
  });
});

describe('sharing a camp with more camp creators', () => {
  const profile = (who: Staff, change: Record<string, unknown> = {}) =>
    ({ id: who.id, email: who.email, full_name: who.id, role: who.role, district: who.district, disabled_at: null, updated_at: '', ...change });
  const THIRD: Staff = { ...CREATOR, id: 'u-third', email: 'third@x.in' };
  const GONE: Staff = { ...CREATOR, id: 'u-gone', email: 'gone@x.in' };
  const assign = (ids: unknown, actor: Staff = MANAGER) => assignCamp(actor, id(1), ids, null);

  beforeEach(async () => {
    fakeSupabase.profiles = [CREATOR, OTHER, THIRD, MANAGER].map(p => profile(p));
    fakeSupabase.profiles.push(profile(GONE, { disabled_at: '2027-01-01T00:00:00.000Z' }));
    await saveCamps(CREATOR, [camp(1)], null);
  });

  it('shows the camp to everyone assigned, and still to its creator', async () => {
    await assign([OTHER.id, THIRD.id]);
    for (const who of [CREATOR, OTHER, THIRD]) {
      expect(await listCamps(who)).toMatchObject([{ id: id(1), assignedTo: [OTHER.id, THIRD.id] }]);
    }
  });

  it('takes the camp away from someone no longer assigned', async () => {
    await assign([OTHER.id, THIRD.id]);
    await assign([THIRD.id]);
    expect(await listCamps(OTHER)).toEqual([]);
    expect(await listCamps(THIRD)).toHaveLength(1);
    await assign([]);
    expect(await listCamps(THIRD)).toEqual([]);
    expect(await listCamps(CREATOR)).toHaveLength(1);
  });

  it('does not let someone assigned change the camp itself', async () => {
    await assign([OTHER.id]);
    const results = await saveCamps(OTHER, [camp(1, { taluka: 'Kadi' })], null);
    expect(results).toMatchObject([{ ok: false, status: 403, error: 'Only a manager or whoever created this camp can change it.' }]);
    expect((await listCamps(CREATOR))[0].taluka).toBe('Visnagar');
  });

  it('keeps who is assigned when the camp is corrected', async () => {
    await assign([OTHER.id]);
    await saveCamps(CREATOR, [camp(1, { taluka: 'Kadi' })], null);
    expect(await listCamps(OTHER)).toMatchObject([{ taluka: 'Kadi', assignedTo: [OTHER.id] }]);
  });

  it('is for a manager or super admin only', async () => {
    await expect(assign([OTHER.id], CREATOR)).rejects.toMatchObject({ status: 403 });
    expect(await listCamps(OTHER)).toEqual([]);
    await assign([OTHER.id], { ...MANAGER, role: 'super_admin' });
    expect(await listCamps(OTHER)).toHaveLength(1);
  });

  it('takes only active camp creators, and drops the camp creator from the list', async () => {
    for (const bad of [MANAGER.id, GONE.id, 'u-nobody']) {
      await expect(assign([bad])).rejects.toMatchObject({ status: 400, message: 'Choose from the active camp creators.' });
    }
    await expect(assign('u-other')).rejects.toMatchObject({ status: 400 });
    await assign([CREATOR.id, OTHER.id, OTHER.id]);
    expect((await listCamps(MANAGER))[0].assignedTo).toEqual([OTHER.id]);
  });

  it('lets someone disabled since stay on the list, so the others can still be changed', async () => {
    await assign([OTHER.id]);
    fakeSupabase.profiles.find(p => p.id === OTHER.id)!.disabled_at = '2027-01-01T00:00:00.000Z';
    await assign([OTHER.id, THIRD.id]);
    expect((await listCamps(MANAGER))[0].assignedTo).toEqual([OTHER.id, THIRD.id]);
    const { creators } = await assignable(MANAGER, id(1));
    expect(creators.map(c => c.id).sort()).toEqual([OTHER.id, THIRD.id]);
  });

  it('records who was added and removed, and saves nothing if it cannot', async () => {
    await assign([OTHER.id]);
    await assign([THIRD.id]);
    expect(fakeSupabase.audit.at(-1)).toMatchObject({
      action: 'camp.assign', target_id: id(1), actor_id: MANAGER.id, details: { added: [THIRD.id], removed: [OTHER.id] },
    });
    fakeSupabase.auditFails = true;
    await expect(assign([OTHER.id])).rejects.toThrow('could not be recorded');
    expect(await listCamps(THIRD)).toHaveLength(1);
  });

  it('lists who can be chosen, without the camp creator', async () => {
    const { creators, assigned } = await assignable(MANAGER, id(1));
    expect(creators.map(c => c.id).sort()).toEqual([OTHER.id, THIRD.id]);
    expect(assigned).toEqual([]);
    await expect(assignable(CREATOR, id(1))).rejects.toMatchObject({ status: 403 });
    await expect(assignable(MANAGER, id(2))).rejects.toMatchObject({ status: 404, message: 'No such camp.' });
    await expect(assignCamp(MANAGER, id(2), [], null)).rejects.toMatchObject({ status: 404 });
  });
});
