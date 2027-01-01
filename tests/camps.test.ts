import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanCamp, localDate, newCamp, type CampFields } from '@/lib/campFields';
import { listCamps, saveCamps } from '@/lib/camps';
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
